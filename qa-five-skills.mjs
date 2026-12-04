import assert from 'node:assert/strict';
import { BOARD, createClockGame, getClockActionState, getClockSkillState,
  getClockTargets, getClockGroundTargets, getClockMoves, getClockFields, getClockTimeline,
  previewClockSkill, executeClockAction, executeClockMove, waitClockActor, chooseClockAIAction, aiClockStep,
} from './dist/clock-engine.js';

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('PASS', name); };
const unit = (s, id) => s.units.find(u => u.id === id);
const game = (player = ['aoxue', 'zixia', 'lijing'], enemy = ['yijin', 'huajian', 'yunchang']) =>
  createClockGame('standard', { playerLineup: player, enemyLineup: enemy });
const place = (s, id, x, y) => Object.assign(unit(s, id), { x, y });
function activate(s, id, tick = s.tick) {
  s.tick = tick; s.side = unit(s, id).side; s.activeActor = null; s.moved = false; unit(s, id).readyAt = tick;
}
function cast(s, id, skillId, target = id) {
  const result = executeClockAction(s, { actorId: id, skillId, ...(typeof target === 'object' ? { targetPoint: target } : { targetId: target }) });
  assert.ok(result.ok, result.error); return result;
}
function isolate(s, id) { s.units.forEach(u => { u.readyAt = 90; }); activate(s, id); }
function advance(s, id, to) {
  let cap = 60;
  while (s.tick < to && cap-- > 0 && !s.winner) assert.ok(waitClockActor(s, id).ok);
  assert.ok(cap > 0); assert.equal(s.tick, to);
}
function rejectsUnchanged(s, id, skillId, target) {
  const before = structuredClone(s);
  assert.equal(previewClockSkill(s, id, skillId, target).ok, false); assert.deepEqual(s, before);
  const result = executeClockAction(s, { actorId: id, skillId, ...(typeof target === 'object' ? { targetPoint: target } : { targetId: target }) });
  assert.equal(result.ok, false); assert.deepEqual(s, before);
}
function invariant(s) {
  const cells = new Set();
  for (const u of s.units) {
    assert.ok(Number.isFinite(u.hp) && u.hp >= 0 && u.hp <= u.maxHp); assert.ok(Number.isInteger(u.readyAt));
    if (!u.hp) continue;
    const cell = `${u.x},${u.y}`; assert.ok(!cells.has(cell), `overlap ${cell}`); cells.add(cell);
    assert.ok(Number.isInteger(u.x) && u.x >= 0 && u.x < BOARD.width && Number.isInteger(u.y) && u.y >= 0 && u.y < BOARD.height);
    assert.ok(!BOARD.pillars.some(p => p.x === u.x && p.y === u.y));
  }
}

test('new caster bursts agree with preview, receive field bonuses, and separate recovery from cooldown', () => {
  for (const [role, skillId] of [['zixia', 'zixia_liangyi'], ['bingxin', 'bingxin_jianpo']]) {
    const s = game([role, 'taixu', 'lijing']), actor = unit(s, `p-${role}`), target = unit(s, 'e-yijin');
    place(s, target.id, 4, 2); target.hp = target.maxHp = 200; isolate(s, actor.id);
    const snapshot = structuredClone(s), p = previewClockSkill(s, actor.id, skillId, target.id);
    assert.equal(p.amount, 44); assert.equal(p.cost, 3); assert.equal(p.cooldown, 6); assert.deepEqual(s, snapshot);
    const hp = target.hp; cast(s, actor.id, skillId, target.id); assert.equal(hp - target.hp, p.amount);
    assert.equal(s.tick, 3); assert.equal(getClockActionState(s, actor.id).ready, true);
    assert.equal(getClockSkillState(s, actor.id, skillId).remaining, 3);
    advance(s, actor.id, 6); assert.equal(getClockSkillState(s, actor.id, skillId).ready, true);
  }
  const s = game(['zixia', 'bingxin', 'lijing']); place(s, 'e-yijin', 4, 2);
  activate(s, 'p-zixia'); cast(s, 'p-zixia', 'zixia_pocangqiong', { x: 2, y: 2 });
  for (const [id, skillId] of [['p-zixia', 'zixia_liangyi'], ['p-bingxin', 'bingxin_jianpo']]) {
    activate(s, id); assert.equal(previewClockSkill(s, id, skillId, 'e-yijin').rawAmount, 54);
  }
});

test('Juzhen fills the immediate-healing gap, respects antiheal, and cannot overheal', () => {
  for (const [start, blocked, expected] of [[20, false, 46], [80, false, 90], [20, true, 20]]) {
    const s = game(), target = unit(s, 'p-aoxue'); target.hp = start;
    if (blocked) target.statuses.noHeal = { name: '禁疗', sourceId: 'e-yijin', expiresAt: 4 };
    activate(s, 'p-lijing'); const before = structuredClone(s), p = previewClockSkill(s, 'p-lijing', 'lijing_juzhen', target.id);
    assert.equal(p.amount, expected - start); assert.deepEqual(s, before);
    cast(s, 'p-lijing', 'lijing_juzhen', target.id); assert.equal(target.hp, expected);
    assert.equal(unit(s, 'p-lijing').readyAt, 2); assert.equal(unit(s, 'p-lijing').cooldowns.lijing_juzhen, undefined);
  }
  const s = game(); activate(s, 'p-lijing'); rejectsUnchanged(s, 'p-lijing', 'lijing_juzhen', 'p-aoxue');
});

test('Yunchang can break control only once her personal recovery is over, matching Bingxin', () => {
  for (const role of ['yunchang', 'bingxin']) {
    const s = game([role, 'aoxue', 'lijing']), actor = unit(s, `p-${role}`), skillId = `${role}_quetazhi`;
    actor.readyAt = 2; actor.statuses.stunned = { sourceId: 'e-yijin', expiresAt: 5 };
    actor.statuses.sealed = { sourceId: 'e-yijin', extraTime: 2, expiresAt: 6 };
    actor.statuses.noHeal = { sourceId: 'e-yijin', expiresAt: 6 }; s.side = 'player';
    rejectsUnchanged(s, actor.id, skillId, actor.id);
    assert.equal(getClockTimeline(s).find(u => u.id === actor.id).at, 2);
    activate(s, actor.id, 2); assert.equal(getClockActionState(s, actor.id).ready, true); assert.deepEqual(getClockMoves(s, actor.id), []);
    assert.equal(getClockTimeline(s).find(u => u.id === actor.id).at, 2);
    const p = previewClockSkill(s, actor.id, skillId, actor.id); assert.equal(p.cost, 1);
    cast(s, actor.id, skillId); assert.equal(actor.readyAt, 3);
    for (const key of ['stunned', 'sealed']) assert.equal(actor.statuses[key], undefined);
    assert.equal(actor.statuses.noHeal.expiresAt, 6, 'breaking control must preserve anti-healing');
    assert.equal(actor.statuses.immune.expiresAt, 6); assert.equal(actor.statuses.evasion.power, 35);
  }
});

test('control-break forecasts respect original recovery and individual cooldowns, while Nieyun never substitutes for a break', () => {
  for (const [role, escape] of [['bingxin', 'bingxin_quetazhi'], ['yunchang', 'yunchang_quetazhi'], ['huajian', 'huajian_taiyin']]) {
    for (const [readyAt, cooldownAt, expected] of [[2, 0, 2], [2, 3, 3], [2, 5, 5], [2, 6, 5], [6, 0, 6]]) {
      const s = game([role, 'aoxue', 'lijing']), actor = unit(s, `p-${role}`);
      actor.readyAt = readyAt; actor.statuses.stunned = { sourceId: 'e-yijin', expiresAt: 5 }; actor.cooldowns[escape] = cooldownAt;
      const before = structuredClone(s), entry = getClockTimeline(s).find(u => u.id === actor.id);
      assert.equal(entry.at, expected, `${role} recovery ${readyAt}, escape ${cooldownAt}`); assert.deepEqual(s, before);
      assert.equal(entry.ready, false);
    }
  }
  const s = game(), actor = unit(s, 'p-zixia'); actor.readyAt = 2; actor.statuses.stunned = { sourceId: 'e-yijin', expiresAt: 5 };
  assert.equal(getClockTimeline(s).find(u => u.id === actor.id).at, 2, 'Shanhe can break control after personal recovery');
  actor.cooldowns.zixia_zhenshanhe = 6;
  assert.equal(getClockTimeline(s).find(u => u.id === actor.id).at, 5);
});

test('shared Nieyun moves up to four cells, recovers in one tick, and has its own eight-tick cooldown', () => {
  const s = game(['huajian', 'aoxue', 'lijing']), actor = unit(s, 'p-huajian'); isolate(s, actor.id);
  const point = { x: 0, y: 4 }, before = structuredClone(s), p = previewClockSkill(s, actor.id, 'shared_nieyun', point);
  assert.equal(p.ok, true); assert.equal(p.cost, 1); assert.equal(p.cooldown, 8); assert.deepEqual(p.retreatTo, point); assert.deepEqual(p.removedControls, []);
  assert.ok(getClockGroundTargets(s, actor.id, 'shared_nieyun').some(cell => cell.x === point.x && cell.y === point.y));
  rejectsUnchanged(s, actor.id, 'shared_nieyun', { x: 0, y: 5 }); assert.deepEqual(s, before);
  const r = cast(s, actor.id, 'shared_nieyun', point); assert.equal(s.tick, 1); assert.equal(actor.readyAt, 1);
  assert.deepEqual([actor.x, actor.y], [0, 4]); assert.deepEqual(r.events.find(e => e.type === 'displace').to, point);
  assert.equal(actor.cooldowns.shared_nieyun, 8); assert.equal(getClockSkillState(s, actor.id, 'shared_nieyun').remaining, 7);
  assert.equal(getClockSkillState(s, actor.id, 'huajian_taiyin').ready, true);
  cast(s, actor.id, 'huajian_taiyin', { x: 0, y: 2 }); assert.equal(actor.cooldowns.huajian_taiyin, 7); assert.equal(actor.cooldowns.shared_nieyun, 8);
  advance(s, actor.id, 7); assert.equal(getClockSkillState(s, actor.id, 'huajian_taiyin').ready, true);
  assert.equal(getClockSkillState(s, actor.id, 'shared_nieyun').remaining, 1);
  advance(s, actor.id, 8); assert.equal(getClockSkillState(s, actor.id, 'shared_nieyun').ready, true); invariant(s);
});

test('Nieyun cannot break a stun, pays the normal seal penalty, and leaves DOT and antiheal intact', () => {
  for (const role of ['huajian', 'zixia']) {
    const s = game([role, 'aoxue', 'lijing']), actor = unit(s, `p-${role}`); actor.statuses.stunned = { sourceId: 'e-yijin', expiresAt: 5 };
    activate(s, actor.id); rejectsUnchanged(s, actor.id, 'shared_nieyun', { x: 0, y: 2 });
    assert.deepEqual(getClockGroundTargets(s, actor.id, 'shared_nieyun'), []);
    assert.ok(actor.statuses.stunned);
  }
  const s = game(['huajian', 'aoxue', 'lijing']), actor = unit(s, 'p-huajian'); activate(s, actor.id);
  actor.statuses.sealed = { sourceId: 'e-yijin', extraTime: 2, expiresAt: 6 };
  actor.statuses.noHeal = { sourceId: 'e-yijin', expiresAt: 6 };
  actor.statuses.shangyang = { sourceId: 'e-huajian', skillId: 'huajian_shangyang', power: 10, ticks: 4, nextTick: 5 };
  const before = structuredClone(s), statuses = structuredClone(actor.statuses), p = previewClockSkill(s, actor.id, 'shared_nieyun', { x: 0, y: 2 });
  assert.equal(p.cost, 3); assert.deepEqual(p.removedControls, []); assert.deepEqual(s, before);
  cast(s, actor.id, 'shared_nieyun', { x: 0, y: 2 }); assert.equal(actor.readyAt, 3);
  assert.equal(actor.statuses.sealed, undefined, 'the seal is consumed after imposing its normal two-tick penalty');
  assert.deepEqual(actor.statuses.noHeal, statuses.noHeal); assert.deepEqual(actor.statuses.shangyang, statuses.shangyang);
  assert.equal(actor.statuses.immune, undefined); invariant(s);
});

test('Nieyun crosses characters but not pillars, cannot stay in place, and retains the normal movement recovery floor', () => {
  const s = game(['huajian', 'aoxue', 'lijing']), actor = unit(s, 'p-huajian'); place(s, actor.id, 3, 1); activate(s, actor.id);
  actor.statuses.sealed = { sourceId: 'e-yijin', extraTime: 2, expiresAt: 5 };
  for (const point of [{ x: 3, y: 1 }, { x: 4, y: 1 }, { x: 5, y: 1 }, { x: 3, y: 3 }, { x: -1, y: 1 }, { x: 3.5, y: 1 }]) {
    rejectsUnchanged(s, actor.id, 'shared_nieyun', point);
  }
  assert.ok(getClockGroundTargets(s, actor.id, 'shared_nieyun').some(p => p.x === 4 && p.y === 2));
  const t = game(['huajian', 'aoxue', 'lijing']); place(t, 'p-aoxue', 3, 2); activate(t, 'p-huajian');
  cast(t, 'p-huajian', 'shared_nieyun', { x: 4, y: 2 }); assert.deepEqual([unit(t, 'p-huajian').x, unit(t, 'p-huajian').y], [4, 2]); invariant(t);
  const u = game(['huajian', 'aoxue', 'lijing']); activate(u, 'p-huajian'); assert.ok(executeClockMove(u, 'p-huajian', { x: 1, y: 2 }).ok);
  const p = previewClockSkill(u, 'p-huajian', 'shared_nieyun', { x: 0, y: 4 }); assert.equal(p.cost, 2);
  cast(u, 'p-huajian', 'shared_nieyun', { x: 0, y: 4 }); assert.equal(unit(u, 'p-huajian').readyAt, 2); invariant(u);
});

test('Yu blocks exactly one direct hit, preserves other shields, and then exposes the next attack', () => {
  const s = game(), target = unit(s, 'p-aoxue'); place(s, 'e-huajian', 4, 3);
  target.statuses.barrier = { name: '护盾', sourceId: target.id, amount: 10, expiresAt: 6 };
  activate(s, target.id); cast(s, target.id, 'aoxue_yu'); activate(s, 'e-huajian');
  const before = structuredClone(s), p = previewClockSkill(s, 'e-huajian', 'huajian_yangming', target.id);
  assert.equal(p.amount, 0); assert.equal(p.blockedByYu, true); assert.deepEqual(s, before);
  const r = cast(s, 'e-huajian', 'huajian_yangming', target.id);
  assert.equal(target.hp, 90); assert.equal(target.statuses.yushou, undefined); assert.equal(target.statuses.barrier.amount, 10);
  assert.ok(r.events.some(e => e.type === 'damage' && e.blockedByYu));
  activate(s, 'e-huajian'); cast(s, 'e-huajian', 'huajian_yangming', target.id);
  assert.equal(target.hp, 78); assert.equal(target.statuses.barrier, undefined);
});

test('Yu ignores periodic and reflected damage, while blocked attacks still apply DOT and seal', () => {
  const s = game(), actor = unit(s, 'p-aoxue'); place(s, 'e-yijin', 4, 3);
  activate(s, actor.id); cast(s, actor.id, 'aoxue_yu'); activate(s, 'e-yijin'); cast(s, 'e-yijin', 'yijin_luohan');
  activate(s, actor.id); cast(s, actor.id, 'aoxue_chuanyun', 'e-yijin');
  assert.equal(actor.hp, 80); assert.equal(actor.statuses.yushou.charges, 1);
  actor.statuses.shangyang = { name: '商阳指', sourceId: 'e-huajian', skillId: 'huajian_shangyang', power: 10, ticks: 1, every: 2, nextTick: 2 };
  isolate(s, 'p-lijing'); advance(s, 'p-lijing', 2); assert.equal(actor.hp, 70); assert.equal(actor.statuses.yushou.charges, 1);
  for (const [enemy, skillId, status] of [['huajian', 'huajian_shangyang', 'shangyang'], ['bingxin', 'bingxin_jianxin', 'sealed']]) {
    const t = game(undefined, ['yijin', enemy, 'yunchang']); place(t, `e-${enemy}`, 4, 3);
    activate(t, 'p-aoxue'); cast(t, 'p-aoxue', 'aoxue_yu'); activate(t, `e-${enemy}`);
    cast(t, `e-${enemy}`, skillId, 'p-aoxue'); assert.equal(unit(t, 'p-aoxue').hp, 90);
    assert.ok(unit(t, 'p-aoxue').statuses[status]); assert.equal(unit(t, 'p-aoxue').statuses.yushou, undefined);
  }
});

test('Yu protects against one area hit and expires before actions at its boundary', () => {
  const s = game(undefined, ['taixu', 'huajian', 'yunchang']);
  place(s, 'e-taixu', 4, 3); activate(s, 'e-taixu'); cast(s, 'e-taixu', 'taixu_shengtaiji');
  activate(s, 'p-aoxue'); cast(s, 'p-aoxue', 'aoxue_yu'); activate(s, 'e-taixu');
  const p = previewClockSkill(s, 'e-taixu', 'taixu_renjian', 'e-taixu'); assert.equal(p.hits.find(h => h.targetId === 'p-aoxue').amount, 0);
  cast(s, 'e-taixu', 'taixu_renjian'); assert.equal(unit(s, 'p-aoxue').hp, 90); assert.equal(unit(s, 'p-aoxue').statuses.yushou, undefined);
  assert.ok(unit(s, 'p-aoxue').statuses.stunned);
  const t = game(); activate(t, 'p-aoxue'); cast(t, 'p-aoxue', 'aoxue_yu'); isolate(t, 'p-lijing');
  advance(t, 'p-lijing', 3); assert.ok(unit(t, 'p-aoxue').statuses.yushou);
  advance(t, 'p-lijing', 4); assert.equal(unit(t, 'p-aoxue').statuses.yushou, undefined);
  place(t, 'e-huajian', 4, 3); activate(t, 'e-huajian'); assert.equal(previewClockSkill(t, 'e-huajian', 'huajian_yangming', 'p-aoxue').amount, 22);
});

test('Tunriyue placement and two-tick pulses each remove one defense in priority order without touching other systems', () => {
  const s = game(['taixu', 'zixia', 'lijing'], ['aoxue', 'zixia', 'yunchang']), target = unit(s, 'e-aoxue');
  place(s, target.id, 4, 3); const expiresAt = 60;
  target.statuses = {
    yushou: { name: '御', charges: 1, sourceId: target.id, expiresAt },
    chunni: { name: '春泥护花', power: 60, sourceId: target.id, expiresAt },
    fengxiu: { name: '风袖低昂', power: 40, sourceId: target.id, expiresAt },
    barrier: { name: '护盾', amount: 30, sourceId: target.id, expiresAt },
    mounted: { name: '骑乘', moveRange: 5, sourceId: target.id, expiresAt },
    immune: { name: '免控', sourceId: target.id, expiresAt },
    xiangluan: { name: '翔鸾舞柳', power: 12, ticks: 3, every: 2, nextTick: 50, sourceId: 'e-yunchang' },
  };
  s.fields = [{ id: 1, skillId: 'zixia_zhenshanhe', sourceId: 'e-zixia', side: 'enemy', x: 4, y: 3, radius: 1, reduction: 65, expiresAt }];
  const keep = structuredClone({ mounted: target.statuses.mounted, immune: target.statuses.immune, hot: target.statuses.xiangluan, field: s.fields[0] });
  activate(s, 'p-taixu'); const before = structuredClone(s);
  const p = previewClockSkill(s, 'p-taixu', 'taixu_tunriyue', { x: 4, y: 3 });
  assert.deepEqual(p.dispels.map(d => [d.targetId, d.dispelledKey]), [[target.id, 'yushou']]);
  assert.ok(p.dispels[0].dispelledName); assert.deepEqual(s, before);
  cast(s, 'p-taixu', 'taixu_tunriyue', { x: 4, y: 3 }); isolate(s, 'p-lijing');
  for (const [index, key] of ['yushou', 'chunni', 'fengxiu', 'barrier'].entries()) {
    if (index) advance(s, 'p-lijing', index * 2);
    assert.equal(target.statuses[key], undefined); assert.equal(Object.keys(target.statuses).length, 6 - index);
    assert.deepEqual({ mounted: target.statuses.mounted, immune: target.statuses.immune, hot: target.statuses.xiangluan, field: s.fields.find(f => f.id === 1) }, keep);
    assert.equal(getClockFields(s).filter(f => f.skillId === 'taixu_tunriyue').length, 1);
  }
  activate(s, 'p-taixu'); assert.deepEqual(getClockTargets(s, 'p-taixu', 'taixu_tunriyue'), []);
  assert.deepEqual(previewClockSkill(s, 'p-taixu', 'taixu_tunriyue', { x: 4, y: 3 }).dispels, []);
  cast(s, 'p-taixu', 'taixu_tunriyue', { x: 4, y: 3 });
  assert.equal(getClockFields(s).filter(f => f.skillId === 'taixu_tunriyue').length, 1, 'an empty refresh replaces the old field');
});

test('Taiyin breaks only control, moves exactly to its preview, and cannot bypass personal recovery', () => {
  const s = game(['huajian', 'aoxue', 'lijing']), actor = unit(s, 'p-huajian');
  actor.readyAt = 2; actor.statuses.stunned = { sourceId: 'e-yijin', expiresAt: 6 };
  actor.statuses.sealed = { sourceId: 'e-yijin', extraTime: 2, expiresAt: 7 };
  actor.statuses.noHeal = { sourceId: 'e-yijin', expiresAt: 7 };
  actor.statuses.shangyang = { sourceId: 'e-huajian', skillId: 'huajian_shangyang', power: 10, ticks: 4, nextTick: 5 };
  rejectsUnchanged(s, actor.id, 'huajian_taiyin', { x: 0, y: 2 });
  activate(s, actor.id, 2); assert.equal(getClockActionState(s, actor.id).ready, true); assert.deepEqual(getClockMoves(s, actor.id), []);
  const before = structuredClone(s), p = previewClockSkill(s, actor.id, 'huajian_taiyin', { x: 0, y: 2 });
  assert.equal(p.ok, true); assert.equal(p.cost, 1); assert.deepEqual(p.retreatTo, { x: 0, y: 2 });
  assert.deepEqual(new Set(p.removedControls), new Set(['stunned', 'sealed'])); assert.deepEqual(s, before);
  const r = cast(s, actor.id, 'huajian_taiyin', { x: 0, y: 2 });
  assert.deepEqual({ x: actor.x, y: actor.y }, p.retreatTo); assert.equal(actor.readyAt, 3);
  assert.equal(actor.statuses.stunned, undefined); assert.equal(actor.statuses.sealed, undefined);
  assert.deepEqual(actor.statuses.noHeal, before.units.find(u => u.id === actor.id).statuses.noHeal);
  assert.deepEqual(actor.statuses.shangyang, before.units.find(u => u.id === actor.id).statuses.shangyang);
  assert.deepEqual(r.events.find(e => e.type === 'displace').to, p.retreatTo); invariant(s);
});

test('Taiyin validates terrain and occupancy, supports in-place escape only under control, and respects move recovery', () => {
  const s = game(['huajian', 'aoxue', 'lijing']), actor = unit(s, 'p-huajian'); place(s, actor.id, 3, 1); activate(s, actor.id);
  for (const point of [{ x: 4, y: 1 }, { x: 5, y: 1 }, { x: 3, y: 3 }, { x: -1, y: 1 }, { x: 8, y: 1 }, { x: 3.5, y: 1 }, { x: 3, y: 1 }]) {
    assert.ok(!getClockGroundTargets(s, actor.id, 'huajian_taiyin').some(p => p.x === point.x && p.y === point.y));
    rejectsUnchanged(s, actor.id, 'huajian_taiyin', point);
  }
  assert.ok(getClockGroundTargets(s, actor.id, 'huajian_taiyin').some(p => p.x === 4 && p.y === 2), '45-degree pillar-edge escape remains legal');
  actor.statuses.sealed = { sourceId: 'e-yijin', expiresAt: 4, extraTime: 2 };
  assert.equal(previewClockSkill(s, actor.id, 'huajian_taiyin', { x: 3, y: 1 }).cost, 1);
  cast(s, actor.id, 'huajian_taiyin', { x: 3, y: 1 }); assert.equal(actor.statuses.sealed, undefined); assert.deepEqual([actor.x, actor.y], [3, 1]);
  const t = game(['huajian', 'aoxue', 'lijing']); activate(t, 'p-huajian');
  assert.ok(executeClockMove(t, 'p-huajian', { x: 1, y: 2 }).ok);
  const p = previewClockSkill(t, 'p-huajian', 'huajian_taiyin', { x: 0, y: 2 }); assert.equal(p.cost, 2);
  cast(t, 'p-huajian', 'huajian_taiyin', { x: 0, y: 2 }); assert.equal(unit(t, 'p-huajian').readyAt, 2); invariant(t);
});

function pullSetup(enemy = ['aoxue', 'huajian', 'yunchang']) {
  const s = game(['yijin', 'zixia', 'lijing'], enemy);
  place(s, 'p-yijin', 1, 3); place(s, `e-${enemy[0]}`, 5, 3); activate(s, 'p-yijin'); return s;
}
test('Zhuoying follows its preview path, stops beside the caster, and preserves enemy recovery', () => {
  const s = pullSetup(), target = unit(s, 'e-aoxue'); target.readyAt = 4;
  const before = structuredClone(s), p = previewClockSkill(s, 'p-yijin', 'yijin_zhuoying', target.id);
  assert.equal(p.ok, true); assert.equal(p.pullDistance, 3); assert.deepEqual(p.pullTo, { x: 2, y: 3 }); assert.deepEqual(s, before);
  const r = cast(s, 'p-yijin', 'yijin_zhuoying', target.id);
  assert.deepEqual({ x: target.x, y: target.y }, p.pullTo); assert.equal(target.readyAt, 4); assert.equal(target.hp, target.maxHp);
  const event = r.events.find(e => e.type === 'displace'); assert.deepEqual(event.path, p.pullPath); assert.deepEqual(event.to, p.pullTo);
  activate(s, 'p-yijin', 6); rejectsUnchanged(s, 'p-yijin', 'yijin_zhuoying', target.id); invariant(s);
});

test('Zhuoying cannot cross pillars or occupied cells, while grazing pillar corners is legal', () => {
  const s = pullSetup(); place(s, 'p-zixia', 3, 3);
  const p = previewClockSkill(s, 'p-yijin', 'yijin_zhuoying', 'e-aoxue'); assert.equal(p.pullDistance, 1); assert.deepEqual(p.pullTo, { x: 4, y: 3 });
  cast(s, 'p-yijin', 'yijin_zhuoying', 'e-aoxue'); invariant(s);
  const t = pullSetup(); place(t, 'p-yijin', 3, 1); place(t, 'e-aoxue', 5, 1);
  rejectsUnchanged(t, 'p-yijin', 'yijin_zhuoying', 'e-aoxue');
  const u = pullSetup(); place(u, 'p-yijin', 3, 1); place(u, 'e-aoxue', 5, 3);
  const q = previewClockSkill(u, 'p-yijin', 'yijin_zhuoying', 'e-aoxue'); assert.equal(q.ok, true); assert.deepEqual(q.pullTo, { x: 4, y: 2 });
  cast(u, 'p-yijin', 'yijin_zhuoying', 'e-aoxue'); invariant(u);
});

test('Zhuoying respects individual immunity but not Shengtaiji field immunity', () => {
  const s = pullSetup(), target = unit(s, 'e-aoxue'); target.statuses.immune = { sourceId: target.id, expiresAt: 6 };
  const p = previewClockSkill(s, 'p-yijin', 'yijin_zhuoying', target.id); assert.equal(p.controlBlocked, true); rejectsUnchanged(s, 'p-yijin', 'yijin_zhuoying', target.id);
  const t = pullSetup(['taixu', 'huajian', 'yunchang']); activate(t, 'e-taixu'); cast(t, 'e-taixu', 'taixu_shengtaiji'); activate(t, 'p-yijin');
  const q = previewClockSkill(t, 'p-yijin', 'yijin_zhuoying', 'e-taixu'); assert.equal(q.ok, true); assert.equal(q.controlBlocked, false);
  cast(t, 'p-yijin', 'yijin_zhuoying', 'e-taixu'); assert.deepEqual([unit(t, 'e-taixu').x, unit(t, 'e-taixu').y], [2, 3]); assert.equal(getClockFields(t).length, 1); invariant(t);
});

test('4+2 AI plays finite legal matches spanning all eight identities and uses the added actions', () => {
  const pairs = [
    [['aoxue', 'zixia', 'lijing'], ['taixu', 'huajian', 'yunchang']],
    [['yijin', 'bingxin', 'yunchang'], ['aoxue', 'zixia', 'lijing']],
    [['taixu', 'bingxin', 'lijing'], ['yijin', 'huajian', 'yunchang']],
    [['huajian', 'zixia', 'yunchang'], ['aoxue', 'yijin', 'lijing']],
  ];
  const used = new Set(), identities = new Set();
  for (const [player, enemy] of pairs) {
    [...player, ...enemy].forEach(role => identities.add(role)); const s = game(player, enemy); let count = 0;
    while (!s.winner && count < 260) {
      const before = structuredClone(s), choice = chooseClockAIAction(s); assert.ok(choice); assert.deepEqual(s, before);
      const result = aiClockStep(s); assert.ok(result.ok, result.error); count++; invariant(s);
      result.events.filter(e => e.type === 'skill').forEach(e => used.add(e.skillId));
    }
    assert.ok(s.winner, `unfinished ${player} vs ${enemy}`); assert.ok(['elimination', 'healers_only'].includes(s.endReason));
    console.log(`  ${player.join('/')} vs ${enemy.join('/')}: ${count} actions, T${s.tick}, ${s.winner}`);
  }
  assert.equal(identities.size, 8);
  const additions = ['zixia_liangyi', 'taixu_tunriyue', 'aoxue_yu', 'huajian_taiyin', 'lijing_juzhen', 'bingxin_jianpo', 'yunchang_quetazhi', 'yijin_zhuoying', 'shared_nieyun'];
  const exercised = additions.filter(id => used.has(id)); console.log('  new actions:', exercised.join(', '));
  assert.deepEqual(exercised, additions, 'all added school skills and shared mobility must participate in actual matches');
});

console.log(`Skill loadouts: ${passed} checks passed.`);

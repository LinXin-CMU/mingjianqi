import assert from 'node:assert/strict';
import { BOARD, CLOCK_RULES, CLOCK_ROLES, XINFA_ROLES, XINFA_SKILLS, XINFA_ORDER, DEFAULT_LINEUP,
  createClockGame, getClockActionState, getClockSkillState, getClockTargets, getClockMoveRange, getClockMoves, getClockFields,
  getClockTimeline, getClockGroundTargets, getClockFieldCells, pointInClockField, previewClockSkill, executeClockAction, executeClockMove, waitClockActor, aiClockStep,
  chooseClockAIAction, hasLineOfSight } from './dist/clock-engine.js';

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('PASS', name); };
const unit = (s, id) => s.units.find(u => u.id === id);
const game = (playerLineup = DEFAULT_LINEUP, enemyLineup = ['yijin', 'bingxin', 'yunchang']) => createClockGame('standard', { playerLineup, enemyLineup });
const place = (s, id, x, y) => Object.assign(unit(s, id), { x, y });
// Unit-test setup chooses the next legal actor without running unrelated AI.
function activate(s, id, tick = s.tick) {
  s.tick = tick; s.side = unit(s, id).side; s.activeActor = null; s.moved = false; unit(s, id).readyAt = tick;
}
function cast(s, actorId, skillId, targetId = actorId) {
  const result = executeClockAction(s, { actorId, skillId, targetId }); assert.ok(result.ok, result.error); return result;
}
function isolate(s, id, tick = s.tick) {
  s.units.forEach(u => { u.readyAt = 90; }); activate(s, id, tick);
}
function advance(s, id, tick) {
  let cap = 60;
  while (!s.winner && s.tick < tick && cap-- > 0) { const r = waitClockActor(s, id); assert.ok(r.ok, r.error); }
  assert.ok(cap > 0); assert.equal(s.tick, tick);
}
function invariant(s) {
  const cells = new Set();
  for (const u of s.units) {
    assert.ok(Number.isFinite(u.hp) && u.hp >= 0 && u.hp <= u.maxHp);
    assert.ok(Number.isInteger(u.readyAt));
    if (!u.hp) continue;
    const key = `${u.x},${u.y}`; assert.ok(!cells.has(key), `overlap: ${key}`); cells.add(key);
    assert.ok(u.x >= 0 && u.x < BOARD.width && u.y >= 0 && u.y < BOARD.height);
    assert.ok(!BOARD.pillars.some(p => p.x === u.x && p.y === u.y));
  }
  for (const field of getClockFields(s)) assert.ok(field.expiresAt > s.tick && unit(s, field.sourceId).hp > 0);
}

test('eight selectable identities have four normal skills, one burst, and shared mobility; lineups are validated', () => {
  assert.equal(XINFA_ORDER.length, 8); assert.equal(Object.keys(XINFA_SKILLS).length, 41);
  const bursts = new Set(Object.values(XINFA_ROLES).map(role => role.burstSkill));
  const slots = Object.values(XINFA_ROLES).flatMap(role => role.skills);
  assert.equal(slots.length, 48); assert.equal(new Set(slots).size, 41);
  for (const role of Object.values(XINFA_ROLES)) {
    assert.equal(role.skills.length, 6); assert.equal(new Set(role.skills).size, 6);
    assert.ok(role.skills.slice(0, 4).every(id => !bursts.has(id) && id !== 'shared_nieyun'));
    assert.equal(role.skills[4], role.burstSkill); assert.equal(role.skills[5], role.mobilitySkill);
    assert.equal(role.mobilitySkill, 'shared_nieyun'); assert.ok(['vanguard', 'mage', 'healer'].includes(role.kind));
    for (const id of role.skills) { const skill = XINFA_SKILLS[id]; assert.ok(skill.name && skill.summary && skill.description && skill.motionId); }
  }
  const s = game(['lijing', 'yunchang', 'aoxue']);
  assert.equal(s.units.length, 6); assert.equal(s.units.filter(u => u.side === 'player' && u.kind === 'healer').length, 2);
  assert.deepEqual(s.lineups.player, ['lijing', 'yunchang', 'aoxue']); invariant(s);
  for (const bad of [[], ['zixia'], ['zixia', 'zixia', 'lijing'], ['zixia', 'mage', 'lijing'], ['zixia', 'taixu', 'lijing', 'yijin'], null]) {
    assert.throws(() => game(bad));
  }
  assert.throws(() => createClockGame('standard', { playerLineup: DEFAULT_LINEUP }));
  assert.deepEqual(createClockGame('standard').units.filter(u => u.side === 'player').map(u => u.role), ['vanguard', 'mage', 'healer']);
});

test('Zixia fields stay at their cast cell, update benefits on movement, and vanish when the caster dies', () => {
  const s = game(['zixia', 'taixu', 'lijing']); place(s, 'e-bingxin', 4, 2);
  activate(s, 'p-zixia'); cast(s, 'p-zixia', 'zixia_pocangqiong', 'p-taixu');
  activate(s, 'p-zixia'); assert.equal(previewClockSkill(s, 'p-zixia', 'zixia_sixiang', 'e-bingxin').rawAmount, 34);
  assert.ok(executeClockMove(s, 'p-zixia', { x: 0, y: 2 }).ok);
  assert.equal(previewClockSkill(s, 'p-zixia', 'zixia_sixiang', 'e-bingxin').rawAmount, 24);
  assert.deepEqual(getClockFields(s).map(f => [f.x, f.y]), [[3, 3]]);
  activate(s, 'p-zixia'); cast(s, 'p-zixia', 'zixia_zhenshanhe', 'p-taixu');
  activate(s, 'e-bingxin'); assert.equal(previewClockSkill(s, 'e-bingxin', 'bingxin_jianqi', 'p-taixu').amount, 10);
  activate(s, 'p-taixu'); assert.ok(executeClockMove(s, 'p-taixu', { x: 1, y: 3 }).ok);
  activate(s, 'e-bingxin'); assert.equal(previewClockSkill(s, 'e-bingxin', 'bingxin_jianqi', 'p-taixu').amount, 26);
  unit(s, 'p-zixia').hp = 1; cast(s, 'e-bingxin', 'bingxin_jianqi', 'p-zixia');
  assert.equal(unit(s, 'p-zixia').hp, 0); assert.equal(getClockFields(s).length, 0); invariant(s);
});

test('field expiration removes protection before that tick periodic damage', () => {
  const s = game();
  activate(s, 'p-zixia'); cast(s, 'p-zixia', 'zixia_zhenshanhe', 'p-aoxue');
  assert.equal(getClockFields(s)[0].expiresAt, 3);
  const target = unit(s, 'p-aoxue'); target.statuses.shangyang = { name: '商阳指', sourceId: 'e-bingxin', skillId: 'huajian_shangyang', power: 10, ticks: 1, nextTick: 3 };
  isolate(s, 'p-lijing'); advance(s, 'p-lijing', 2); assert.equal(getClockFields(s).length, 1);
  advance(s, 'p-lijing', 3);
  assert.equal(target.hp, 80); assert.equal(getClockFields(s).length, 0);
  assert.ok(s.events.some(e => e.type === 'field' && e.action === 'expire'));
});

test('damage and control fields last twelve full ticks and expire exactly at twelve', () => {
  for (const [actorId, skillId] of [['p-zixia', 'zixia_pocangqiong'], ['p-taixu', 'taixu_shengtaiji']]) {
    const s = game(['zixia', 'taixu', 'lijing']); activate(s, actorId); cast(s, actorId, skillId);
    assert.equal(getClockFields(s)[0].expiresAt, 12);
    isolate(s, 'p-lijing'); advance(s, 'p-lijing', 11); assert.equal(getClockFields(s).length, 1);
    advance(s, 'p-lijing', 12); assert.equal(getClockFields(s).length, 0);
    assert.ok(s.events.some(e => e.type === 'field' && e.action === 'expire'));
  }
});

test('round field footprint, buffs and ground targeting share the same diagonal boundaries', () => {
  const center = { x: 2, y: 3, radius: 2 }, cells = getClockFieldCells(center);
  assert.equal(cells.length, 21);
  assert.deepEqual([1, 2, 3, 4, 5].map(y => cells.filter(p => p.y === y).length), [3, 5, 5, 5, 3]);
  assert.equal(pointInClockField({ x: 4, y: 4 }, center), true);
  assert.equal(pointInClockField({ x: 4, y: 5 }, center), false);
  assert.equal(getClockFieldCells({ x: 0, y: 0, radius: 2 }).length, 8);
  const acrossPillars = getClockFieldCells({ x: 4, y: 3, radius: 2 });
  assert.equal(acrossPillars.length, 21);
  assert.deepEqual([1, 2, 3, 4, 5].map(y => acrossPillars.filter(p => p.y === y).length), [3, 5, 5, 5, 3]);
  for (const pillar of BOARD.pillars) assert.ok(acrossPillars.some(p => p.x === pillar.x && p.y === pillar.y));
  const small = getClockFieldCells({ x: 4, y: 2, radius: 1 });
  assert.equal(small.length, 9); assert.ok(small.some(p => p.x === 4 && p.y === 1));
  const s = game(['zixia', 'taixu', 'lijing']);
  place(s, 'p-zixia', 1, 3); place(s, 'p-taixu', 4, 4); place(s, 'e-yijin', 5, 4);
  activate(s, 'p-zixia');
  assert.ok(getClockGroundTargets(s, 'p-zixia', 'zixia_pocangqiong').some(p => p.x === 2 && p.y === 3));
  assert.deepEqual(getClockTargets(s, 'p-zixia', 'zixia_pocangqiong'), []);
  const before = structuredClone(s), preview = previewClockSkill(s, 'p-zixia', 'zixia_pocangqiong', { x: 2, y: 3 });
  assert.equal(preview.ok, true); assert.equal(preview.fieldCells.length, 21); assert.ok(preview.affectedIds.includes('p-taixu'));
  assert.deepEqual(s, before);
  const r = executeClockAction(s, { actorId: 'p-zixia', skillId: 'zixia_pocangqiong', targetPoint: { x: 2, y: 3 } });
  assert.ok(r.ok, r.error); assert.deepEqual(r.events.find(e => e.type === 'field').targetPoint, { x: 2, y: 3 });
  assert.deepEqual(getClockFields(s).map(f => [f.x, f.y]), [[2, 3]]);
  activate(s, 'p-taixu'); assert.equal(previewClockSkill(s, 'p-taixu', 'taixu_sanhuan', 'e-yijin').rawAmount, 36);
  place(s, 'p-taixu', 0, 5); place(s, 'e-yijin', 1, 5);
  assert.equal(previewClockSkill(s, 'p-taixu', 'taixu_sanhuan', 'e-yijin').rawAmount, 26);
  activate(s, 'p-zixia', 8); const current = structuredClone(s);
  for (const targetPoint of [{ x: 4, y: 1 }, { x: 8, y: 6 }, { x: 2.5, y: 3 }, { x: -1, y: 3 }]) {
    assert.equal(executeClockAction(s, { actorId: 'p-zixia', skillId: 'zixia_pocangqiong', targetPoint }).ok, false);
    assert.deepEqual(s, current);
  }
});

test('ground-field centers obey line of sight while occupied legal cells can be targeted', () => {
  const s = game(); place(s, 'p-zixia', 3, 1); activate(s, 'p-zixia');
  assert.equal(getClockGroundTargets(s, 'p-zixia', 'zixia_pocangqiong').some(p => p.x === 5 && p.y === 1), false);
  assert.equal(previewClockSkill(s, 'p-zixia', 'zixia_pocangqiong', { x: 5, y: 1 }).ok, false);
  place(s, 'p-zixia', 2, 3); place(s, 'e-yijin', 4, 3);
  assert.equal(previewClockSkill(s, 'p-zixia', 'zixia_pocangqiong', { x: 4, y: 3 }).ok, true);
});

function knockbackSetup(enemyLineup = ['yijin', 'bingxin', 'yunchang']) {
  const s = game(['zixia', 'taixu', 'lijing'], enemyLineup);
  place(s, 'p-zixia', 2, 3); place(s, 'p-taixu', 1, 5); place(s, 'p-lijing', 0, 6);
  place(s, 'e-' + enemyLineup[0], 3, 3); place(s, 'e-bingxin', 8, 0); place(s, 'e-yunchang', 8, 6);
  activate(s, 'p-zixia'); return s;
}
test('Jiuzhuan deals its small hit, then pushes three cells using the exact preview path', () => {
  const s = knockbackSetup(), before = structuredClone(s);
  const p = previewClockSkill(s, 'p-zixia', 'zixia_jiuzhuan', 'e-yijin');
  assert.equal(p.amount, 12); assert.equal(p.cost, 2); assert.equal(p.cooldownReadyAt, 6);
  assert.deepEqual(p.pushPath, [{ x: 4, y: 3 }, { x: 5, y: 3 }, { x: 6, y: 3 }]); assert.equal(p.pushDistance, 3);
  assert.deepEqual(s, before);
  const r = cast(s, 'p-zixia', 'zixia_jiuzhuan', 'e-yijin');
  assert.equal(unit(s, 'e-yijin').hp, 78); assert.equal(unit(s, 'e-yijin').x, 6);
  assert.deepEqual(r.events.find(e => e.type === 'displace').path, p.pushPath);
  assert.equal(unit(s, 'e-yijin').statuses.stunned, undefined); invariant(s);
  const lethal = knockbackSetup(); unit(lethal, 'e-yijin').hp = 10;
  const preview = previewClockSkill(lethal, 'p-zixia', 'zixia_jiuzhuan', 'e-yijin');
  assert.equal(preview.amount, 10); assert.equal(preview.pushTo, null);
  const knockout = cast(lethal, 'p-zixia', 'zixia_jiuzhuan', 'e-yijin');
  assert.equal(knockout.events.some(e => e.type === 'displace'), false);
});

test('Jiuzhuan stops before a pillar, another actor, or the board edge without collision effects', () => {
  for (const kind of ['pillar', 'actor', 'edge']) {
    const s = knockbackSetup();
    if (kind === 'pillar') { place(s, 'p-zixia', 2, 1); place(s, 'e-yijin', 3, 1); }
    if (kind === 'actor') place(s, 'p-taixu', 5, 3);
    if (kind === 'edge') { place(s, 'p-zixia', 6, 3); place(s, 'e-yijin', 7, 3); }
    const p = previewClockSkill(s, 'p-zixia', 'zixia_jiuzhuan', 'e-yijin');
    assert.equal(p.pushDistance, kind === 'pillar' ? 0 : 1); assert.ok(p.blockedReason);
    const from = { x: unit(s, 'e-yijin').x, y: unit(s, 'e-yijin').y };
    cast(s, 'p-zixia', 'zixia_jiuzhuan', 'e-yijin');
    assert.equal(unit(s, 'e-yijin').hp, 78);
    assert.deepEqual({ x: unit(s, 'e-yijin').x, y: unit(s, 'e-yijin').y }, p.pushTo || from);
    assert.equal(unit(s, 'e-yijin').statuses.stunned, undefined); invariant(s);
  }
});

test('individual immunity stops Jiuzhuan displacement but Shengtaiji field immunity does not', () => {
  const s = knockbackSetup(); unit(s, 'e-yijin').statuses.immune = { expiresAt: 4, sourceId: 'e-yijin' };
  const p = previewClockSkill(s, 'p-zixia', 'zixia_jiuzhuan', 'e-yijin');
  assert.equal(p.controlBlocked, true); assert.equal(p.pushTo, null); assert.equal(p.amount, 12);
  cast(s, 'p-zixia', 'zixia_jiuzhuan', 'e-yijin'); assert.equal(unit(s, 'e-yijin').x, 3); assert.equal(unit(s, 'e-yijin').hp, 78);
  const t = knockbackSetup(['taixu', 'bingxin', 'yunchang']);
  activate(t, 'e-taixu'); cast(t, 'e-taixu', 'taixu_shengtaiji'); activate(t, 'p-zixia');
  const q = previewClockSkill(t, 'p-zixia', 'zixia_jiuzhuan', 'e-taixu');
  assert.equal(q.controlBlocked, false); assert.equal(q.pushDistance, 3); assert.equal(q.amount, 9);
  cast(t, 'p-zixia', 'zixia_jiuzhuan', 'e-taixu'); assert.equal(unit(t, 'e-taixu').x, 6); invariant(t);
});

test('Huajian can apply both DOTs in two stationary ticks, while moving still takes two ticks', () => {
  const s = game(['huajian', 'taixu', 'lijing']); place(s, 'e-yijin', 4, 3);
  isolate(s, 'p-huajian');
  const first = cast(s, 'p-huajian', 'huajian_shangyang', 'e-yijin');
  assert.equal(first.events.find(e => e.type === 'skill').cost, 1); assert.equal(s.tick, 1);
  const second = cast(s, 'p-huajian', 'huajian_lancui', 'e-yijin');
  assert.equal(second.events.find(e => e.type === 'skill').cost, 1); assert.equal(s.tick, 2);
  assert.ok(unit(s, 'e-yijin').statuses.shangyang); assert.ok(unit(s, 'e-yijin').statuses.lancui);
  const t = game(['huajian', 'taixu', 'lijing']); place(t, 'e-yijin', 4, 3);
  activate(t, 'p-huajian'); assert.ok(executeClockMove(t, 'p-huajian', { x: 3, y: 2 }).ok);
  assert.equal(previewClockSkill(t, 'p-huajian', 'huajian_shangyang', 'e-yijin').cost, 2);
  assert.equal(previewClockSkill(t, 'p-huajian', 'huajian_lancui', 'e-yijin').cost, 2);
});

test('healer-only survivors draw immediately without waiting for future DOTs', () => {
  const s = game(['lijing', 'yunchang', 'aoxue'], ['lijing', 'yunchang', 'yijin']);
  for (const u of s.units.filter(u => u.kind !== 'healer')) { u.hp = 0; u.eliminated = true; }
  isolate(s, 'p-lijing');
  unit(s, 'e-lijing').statuses.shangyang = { sourceId: 'p-aoxue', power: 10, ticks: 1, nextTick: 2 };
  assert.ok(waitClockActor(s, 'p-lijing').ok); assert.equal(s.winner, 'draw'); assert.equal(s.endReason, 'healers_only');
  assert.equal(unit(s, 'e-lijing').hp, 82); assert.equal(s.tick, 0);
  assert.equal(unit(s, 'e-lijing').statuses.shangyang.ticks, 1);
  assert.equal(s.events.some(event => event.type === 'dot'), false);
});

test('Taixu requires a field underfoot and detonates its covered enemies once with damage and control', () => {
  const s = game(['taixu', 'zixia', 'lijing']); place(s, 'e-yijin', 4, 3); place(s, 'e-bingxin', 4, 2);
  activate(s, 'p-taixu'); assert.equal(getClockSkillState(s, 'p-taixu', 'taixu_renjian').ready, false);
  cast(s, 'p-taixu', 'taixu_shengtaiji');
  activate(s, 'e-bingxin'); assert.ok(!getClockTargets(s, 'e-bingxin', 'bingxin_dican').includes('p-zixia'));
  activate(s, 'p-taixu'); const p = previewClockSkill(s, 'p-taixu', 'taixu_renjian', 'p-taixu');
  assert.equal(p.hits.length, 2); const r = cast(s, 'p-taixu', 'taixu_renjian');
  assert.equal(unit(s, 'e-yijin').hp, 62); assert.equal(unit(s, 'e-bingxin').hp, 48);
  assert.equal(unit(s, 'e-yijin').statuses.stunned.expiresAt, 2); assert.equal(getClockFields(s).length, 0);
  assert.ok(r.events.some(e => e.type === 'field' && e.action === 'consume'));
  activate(s, 'e-yijin'); assert.equal(getClockActionState(s, 'e-yijin').ready, false);
  assert.equal(getClockTimeline(s).find(u => u.id === 'e-yijin').at, 2);
});

test('Aoxue mounts for five-cell movement and remains mounted through its charge and Dragon Fang combo', () => {
  const s = game(['aoxue', 'huajian', 'yunchang']); place(s, 'p-aoxue', 2, 3); place(s, 'e-yijin', 6, 3);
  activate(s, 'p-aoxue'); assert.equal(getClockSkillState(s, 'p-aoxue', 'aoxue_duanhun').ready, false);
  cast(s, 'p-aoxue', 'aoxue_renchicheng'); activate(s, 'p-aoxue');
  assert.equal(Math.max(...getClockMoves(s, 'p-aoxue').map(p => p.distance)), 5);
  const p = previewClockSkill(s, 'p-aoxue', 'aoxue_duanhun', 'e-yijin'); assert.deepEqual(p.chargeTo, { x: 5, y: 3 });
  cast(s, 'p-aoxue', 'aoxue_duanhun', 'e-yijin');
  assert.equal(unit(s, 'p-aoxue').x, 5); assert.equal(unit(s, 'e-yijin').hp, 64);
  assert.equal(unit(s, 'e-yijin').statuses.charged.sourceId, 'p-aoxue');
  activate(s, 'p-aoxue', 2); assert.equal(previewClockSkill(s, 'p-aoxue', 'aoxue_longya', 'e-yijin').rawAmount, 60);
  cast(s, 'p-aoxue', 'aoxue_longya', 'e-yijin'); assert.equal(unit(s, 'e-yijin').hp, 4); assert.equal(unit(s, 'e-yijin').statuses.charged, undefined);
  activate(s, 'p-aoxue', 8); assert.equal(previewClockSkill(s, 'p-aoxue', 'aoxue_longya', 'e-yijin').rawAmount, 40);
  assert.equal(Math.max(...getClockMoves(s, 'p-aoxue').map(p => p.distance)), 2); invariant(s);
});

test('mounting lasts eight ticks, survives movement and combat, expires, and can be renewed after dismounting', () => {
  const s = game(['aoxue', 'huajian', 'lijing']), actor = unit(s, 'p-aoxue');
  activate(s, actor.id); assert.equal(getClockMoveRange(s, actor.id), 2);
  assert.equal(Math.max(...getClockMoves(s, actor.id).map(p => p.distance)), 2);
  const r = cast(s, actor.id, 'aoxue_renchicheng');
  assert.equal(r.events.find(e => e.type === 'skill').cost, 1); assert.equal(actor.readyAt, 1);
  assert.equal(actor.cooldowns.aoxue_renchicheng, 1); assert.equal(actor.statuses.mounted.expiresAt, 8);
  assert.equal(actor.statuses.mounted.moveRange, 5); assert.equal(getClockMoveRange(s, actor.id), 5);
  activate(s, actor.id, 1); assert.equal(getClockSkillState(s, actor.id, 'aoxue_renchicheng').reason, '已经在马上。');
  const destination = getClockMoves(s, actor.id).find(p => p.distance === 5); assert.ok(destination);
  assert.ok(executeClockMove(s, actor.id, destination).ok);
  const waited = waitClockActor(s, actor.id); assert.ok(waited.ok); assert.equal(waited.events.find(e => e.type === 'wait').cost, 2);
  place(s, actor.id, 2, 3); place(s, 'e-bingxin', 4, 2);
  activate(s, 'e-bingxin'); cast(s, 'e-bingxin', 'bingxin_dican', actor.id);
  assert.ok(actor.statuses.stunned); assert.ok(actor.statuses.mounted);
  isolate(s, 'p-lijing'); advance(s, 'p-lijing', 3); activate(s, actor.id);
  assert.equal(actor.statuses.stunned, undefined); assert.equal(getClockMoveRange(s, actor.id), 5);
  assert.equal(Math.max(...getClockMoves(s, actor.id).map(p => p.distance)), 5);
  activate(s, 'e-bingxin'); cast(s, 'e-bingxin', 'bingxin_jianqi', actor.id);
  assert.equal(actor.hp, 64); assert.equal(actor.statuses.mounted.expiresAt, 8);
  isolate(s, 'p-lijing'); advance(s, 'p-lijing', 7); assert.equal(getClockMoveRange(s, actor.id), 5);
  advance(s, 'p-lijing', 8); assert.equal(actor.statuses.mounted, undefined); assert.equal(getClockMoveRange(s, actor.id), 2);
  activate(s, actor.id); assert.equal(getClockSkillState(s, actor.id, 'aoxue_duanhun').ready, false);
  const before = structuredClone(s);
  assert.equal(executeClockAction(s, { actorId: actor.id, skillId: 'aoxue_duanhun', targetId: 'e-yijin' }).ok, false); assert.deepEqual(s, before);
  cast(s, actor.id, 'aoxue_renchicheng'); assert.equal(actor.statuses.mounted.expiresAt, 16);
  assert.equal(actor.readyAt, 9); assert.equal(getClockMoveRange(s, actor.id), 5);
  actor.hp = 1; place(s, 'e-yijin', 3, 3); activate(s, 'e-yijin'); cast(s, 'e-yijin', 'yijin_pudu', actor.id);
  assert.equal(actor.hp, 0); assert.equal(actor.statuses.mounted, undefined); invariant(s);
  const t = game(); activate(t, 'p-aoxue'); assert.ok(executeClockMove(t, 'p-aoxue', { x: 3, y: 4 }).ok);
  assert.equal(previewClockSkill(t, 'p-aoxue', 'aoxue_renchicheng', 'p-aoxue').cost, 2);
  assert.equal(cast(t, 'p-aoxue', 'aoxue_renchicheng').events.find(e => e.type === 'skill').cost, 2);
});

test('a charge cannot land behind a pillar even when the target itself is visible', () => {
  const s = game();
  place(s, 'p-aoxue', 3, 0); place(s, 'e-yijin', 5, 0); place(s, 'p-zixia', 4, 0); place(s, 'e-bingxin', 6, 0);
  place(s, 'p-lijing', 0, 6); place(s, 'e-yunchang', 8, 6);
  activate(s, 'p-aoxue'); cast(s, 'p-aoxue', 'aoxue_renchicheng'); activate(s, 'p-aoxue');
  assert.equal(hasLineOfSight(unit(s, 'p-aoxue'), unit(s, 'e-yijin')), true);
  assert.equal(hasLineOfSight(unit(s, 'p-aoxue'), { x: 5, y: 1 }), false);
  assert.equal(previewClockSkill(s, 'p-aoxue', 'aoxue_duanhun', 'e-yijin').ok, false);
  const before = structuredClone(s);
  assert.equal(executeClockAction(s, { actorId: 'p-aoxue', skillId: 'aoxue_duanhun', targetId: 'e-yijin' }).ok, false);
  assert.deepEqual(s, before);
});

test('Huajian refreshes independent DOTs without delaying them and detonates only its own remaining damage', () => {
  const s = game(['huajian', 'taixu', 'lijing']); const target = unit(s, 'e-yijin'); place(s, target.id, 4, 3); target.hp = target.maxHp = 200;
  activate(s, 'p-huajian'); assert.equal(getClockTargets(s, 'p-huajian', 'huajian_yushi').includes(target.id), false);
  cast(s, 'p-huajian', 'huajian_shangyang', target.id);
  activate(s, 'p-huajian', 1); cast(s, 'p-huajian', 'huajian_lancui', target.id);
  activate(s, 'p-huajian'); cast(s, 'p-huajian', 'huajian_shangyang', target.id);
  assert.equal(target.statuses.shangyang.nextTick, 2); assert.equal(target.statuses.lancui.nextTick, 3);
  assert.equal(target.statuses.shangyang.ticks, 4); assert.equal(target.statuses.lancui.ticks, 4);
  activate(s, 'p-huajian'); const p = previewClockSkill(s, 'p-huajian', 'huajian_yushi', target.id);
  assert.equal(p.detonation, 96); assert.equal(p.rawAmount, 110);
  cast(s, 'p-huajian', 'huajian_yushi', target.id); assert.equal(target.hp, 70);
  assert.equal(target.statuses.shangyang, undefined); assert.equal(target.statuses.lancui, undefined);
  target.statuses.shangyang = { sourceId: 'p-taixu', power: 10, ticks: 3, nextTick: 2 };
  activate(s, 'p-huajian', 9); assert.equal(getClockTargets(s, 'p-huajian', 'huajian_yushi').includes(target.id), false);
});

test('Huajian DOTs jump at ticks two, four, six and eight, then end without a fifth jump', () => {
  for (const [skillId, key, direct, power] of [['huajian_shangyang', 'shangyang', 6, 10], ['huajian_lancui', 'lancui', 8, 14]]) {
    const s = game(['huajian', 'taixu', 'lijing']), target = unit(s, 'e-yijin');
    place(s, target.id, 4, 3); target.hp = target.maxHp = 200;
    activate(s, 'p-huajian'); cast(s, 'p-huajian', skillId, target.id);
    assert.equal(target.hp, 200 - direct); isolate(s, 'p-lijing');
    for (let tick = 1; tick <= 10; tick++) {
      advance(s, 'p-lijing', tick);
      const jumps = Math.min(4, Math.floor(tick / 2));
      assert.equal(target.hp, 200 - direct - jumps * power);
      const dots = s.events.filter(e => e.type === 'dot' && e.targetId === target.id);
      assert.equal(dots.length, tick <= 8 && tick % 2 === 0 ? 1 : 0);
      if (dots.length) {
        assert.equal(dots[0].skillId, skillId); assert.equal(dots[0].amount, power);
        assert.equal(dots[0].remainingTicks, 4 - jumps);
      }
      if (tick < 8) assert.equal(target.statuses[key].ticks, 4 - jumps);
      else assert.equal(target.statuses[key], undefined);
    }
  }
});

test('the normal one-tick Huajian setup detonates remaining DOT damage consistently with its preview', () => {
  const s = game(['huajian', 'taixu', 'lijing']), target = unit(s, 'e-yijin');
  place(s, target.id, 4, 3); target.hp = target.maxHp = 200; isolate(s, 'p-huajian');
  cast(s, 'p-huajian', 'huajian_shangyang', target.id); assert.equal(s.tick, 1);
  cast(s, 'p-huajian', 'huajian_lancui', target.id); assert.equal(s.tick, 2);
  assert.equal(target.hp, 176); assert.equal(target.statuses.shangyang.ticks, 3); assert.equal(target.statuses.lancui.ticks, 4);
  const preview = previewClockSkill(s, 'p-huajian', 'huajian_yushi', target.id);
  assert.equal(preview.detonation, 86); assert.equal(preview.amount, 100);
  const before = target.hp; cast(s, 'p-huajian', 'huajian_yushi', target.id);
  assert.equal(before - target.hp, preview.amount); assert.equal(200 - target.hp, 124);
  assert.equal(target.statuses.shangyang, undefined); assert.equal(target.statuses.lancui, undefined);
});

test('two simultaneous DOTs share one shield; Li Zhen cleanses both plus control and anti-healing', () => {
  const s = game(['huajian', 'taixu', 'lijing'], ['yijin', 'bingxin', 'lijing']); const target = unit(s, 'e-yijin'); place(s, target.id, 4, 3);
  activate(s, 'p-huajian'); cast(s, 'p-huajian', 'huajian_shangyang', target.id);
  activate(s, 'p-huajian'); cast(s, 'p-huajian', 'huajian_lancui', target.id);
  target.statuses.barrier = { sourceId: target.id, amount: 15, expiresAt: 6 };
  isolate(s, 'p-lijing', 1); advance(s, 'p-lijing', 2);
  assert.equal(target.hp, 67); assert.equal(target.statuses.barrier, undefined);
  assert.equal(target.statuses.shangyang.ticks, 3); assert.equal(target.statuses.lancui.ticks, 3);
  target.statuses.noHeal = { sourceId: 'p-taixu', expiresAt: 4 }; target.statuses.stunned = { sourceId: 'p-taixu', expiresAt: 4 };
  activate(s, 'e-lijing'); cast(s, 'e-lijing', 'lijing_lizhen', target.id);
  assert.equal(target.hp, 90);
  for (const key of ['shangyang', 'lancui', 'noHeal', 'stunned']) assert.equal(target.statuses[key], undefined);
  assert.equal(target.statuses.immune.expiresAt, 4);
});

test('Li Jing transfers conserved health under anti-heal, then applies the separate affected healing', () => {
  const s = game(['lijing', 'yunchang', 'aoxue']); const healer = unit(s, 'p-lijing'), target = unit(s, 'p-aoxue');
  healer.hp = 70; target.hp = 10; target.statuses.noHeal = { name: '禁疗', sourceId: 'e-yijin', expiresAt: 2 };
  activate(s, healer.id); assert.ok(!getClockTargets(s, healer.id, 'lijing_tingfeng').includes(healer.id));
  const p = previewClockSkill(s, healer.id, 'lijing_tingfeng', target.id);
  assert.equal(p.outcomes.reduce((sum, out) => sum + out.sharedHp, 0), 80);
  assert.equal(p.outcomes.find(out => out.targetId === target.id).healing, 0);
  const r = cast(s, healer.id, 'lijing_tingfeng', target.id);
  assert.equal(healer.hp, 56); assert.equal(target.hp, 42); assert.equal(healer.hp + target.hp, 98);
  assert.equal(r.events.filter(e => e.type === 'heal' && e.balanced).length, 2);
  activate(s, healer.id); cast(s, healer.id, 'lijing_chunni', target.id);
  activate(s, 'e-bingxin'); assert.equal(previewClockSkill(s, 'e-bingxin', 'bingxin_jianqi', target.id).amount, 11);
});

test('Wozhen can be applied at full health, has no immediate heal, and heals twelve on each of the next four ticks', () => {
  const s = game(['aoxue', 'yunchang', 'lijing']), target = unit(s, 'p-aoxue');
  activate(s, 'p-lijing'); assert.ok(getClockTargets(s, 'p-lijing', 'lijing_wozhen').includes(target.id));
  const p = previewClockSkill(s, 'p-lijing', 'lijing_wozhen', target.id);
  assert.equal(p.amount, 0); assert.equal(p.cost, 1); assert.equal(p.cooldown, 0);
  assert.deepEqual(p.hot, { name: '握针', key: 'wozhen', power: 12, ticks: 4, every: 1, total: 48, nextTick: 1 });
  const r = cast(s, 'p-lijing', 'lijing_wozhen', target.id);
  assert.equal(target.hp, target.maxHp); assert.equal(r.events.some(e => e.type === 'heal'), false);
  assert.ok(r.events.some(e => e.type === 'status' && e.status === 'wozhen' && e.message.includes('握针')));
  target.hp = 30; isolate(s, 'p-lijing');
  for (let tick = 1; tick <= 4; tick++) {
    advance(s, 'p-lijing', tick); assert.equal(target.hp, 30 + tick * 12);
    const periodic = s.events.filter(e => e.type === 'heal' && e.periodic);
    assert.equal(periodic.length, 1); assert.equal(periodic[0].amount, 12);
    assert.equal(periodic[0].skillId, 'lijing_wozhen'); assert.equal(periodic[0].name, '握针'); assert.equal(periodic[0].statusKey, 'wozhen');
    assert.equal(periodic[0].remainingTicks, 4 - tick);
  }
  assert.equal(target.statuses.wozhen, undefined); advance(s, 'p-lijing', 5); assert.equal(target.hp, 78);
  activate(s, 'p-lijing'); assert.ok(executeClockMove(s, 'p-lijing', { x: 1, y: 4 }).ok);
  assert.equal(previewClockSkill(s, 'p-lijing', 'lijing_wozhen', target.id).cost, 2);
});

test('Wozhen refresh preserves the next tick, coexists with Xiangluan, and obeys anti-heal and healing reduction each tick', () => {
  const s = game(['aoxue', 'yunchang', 'lijing']), target = unit(s, 'p-aoxue'); target.hp = 20; target.maxHp = 200;
  activate(s, 'p-lijing'); cast(s, 'p-lijing', 'lijing_wozhen', target.id);
  activate(s, 'p-yunchang'); cast(s, 'p-yunchang', 'yunchang_xiangluan', target.id); assert.equal(target.hp, 30);
  isolate(s, 'p-lijing'); advance(s, 'p-lijing', 1); assert.equal(target.hp, 42);
  unit(s, 'p-yunchang').readyAt = 1;
  cast(s, 'p-lijing', 'lijing_wozhen', target.id);
  assert.equal(target.hp, 42); assert.equal(target.statuses.wozhen.nextTick, 2); assert.equal(target.statuses.wozhen.ticks, 4);
  assert.equal(target.statuses.xiangluan.nextTick, 2);
  target.statuses.noHeal = { sourceId: 'e-yijin', expiresAt: 3 };
  target.statuses.breached = { sourceId: 'e-yijin', expiresAt: 4 };
  isolate(s, 'p-lijing'); advance(s, 'p-lijing', 2); assert.equal(target.hp, 42);
  assert.deepEqual(s.events.filter(e => e.type === 'heal' && e.periodic).map(e => [e.statusKey, e.amount, e.blocked]),
    [['xiangluan', 0, true], ['wozhen', 0, true]]);
  advance(s, 'p-lijing', 3); assert.equal(target.hp, 48);
  assert.ok(s.events.some(e => e.statusKey === 'wozhen' && e.periodic && e.amount === 6 && e.reduced));
  advance(s, 'p-lijing', 4); assert.equal(target.hp, 72);
  assert.deepEqual(s.events.filter(e => e.type === 'heal' && e.periodic).map(e => [e.statusKey, e.amount, e.reduced]),
    [['xiangluan', 12, false], ['wozhen', 12, false]]);
  advance(s, 'p-lijing', 5); assert.equal(target.hp, 84); assert.equal(target.statuses.wozhen, undefined);
  advance(s, 'p-lijing', 6); assert.equal(target.hp, 96); assert.equal(target.statuses.xiangluan, undefined);
});

test('an applied Wozhen continues after its healer is defeated', () => {
  const s = game(['aoxue', 'yunchang', 'lijing']), target = unit(s, 'p-aoxue'), healer = unit(s, 'p-lijing'); target.hp = 30;
  activate(s, healer.id); cast(s, healer.id, 'lijing_wozhen', target.id);
  healer.hp = 1; place(s, 'e-bingxin', 4, 4); activate(s, 'e-bingxin'); cast(s, 'e-bingxin', 'bingxin_jianqi', healer.id);
  assert.equal(healer.hp, 0); assert.ok(target.statuses.wozhen);
  isolate(s, 'p-yunchang'); advance(s, 'p-yunchang', 4); assert.equal(target.hp, 78); assert.equal(target.statuses.wozhen, undefined); invariant(s);
});

test('Yun Chang combines immediate and periodic healing; refresh does not delay a tick and anti-heal blocks only active ticks', () => {
  const s = game(['aoxue', 'yunchang', 'lijing']); const target = unit(s, 'p-aoxue'); target.hp = 30;
  activate(s, 'p-yunchang'); cast(s, 'p-yunchang', 'yunchang_xiangluan', target.id); assert.equal(target.hp, 40);
  activate(s, 'p-yunchang', 1); cast(s, 'p-yunchang', 'yunchang_xiangluan', target.id); assert.equal(target.hp, 50);
  assert.equal(target.statuses.xiangluan.nextTick, 2);
  isolate(s, 'p-lijing', 1); advance(s, 'p-lijing', 2); assert.equal(target.hp, 62);
  assert.ok(s.events.some(e => e.type === 'heal' && e.periodic && e.name === '翔鸾舞柳'));
  target.statuses.noHeal = { sourceId: 'e-yijin', expiresAt: 5 };
  advance(s, 'p-lijing', 4); assert.equal(target.hp, 62);
  advance(s, 'p-lijing', 6); assert.equal(target.hp, 74); assert.equal(target.statuses.xiangluan, undefined);
  target.hp = 20; activate(s, 'p-yunchang', 6); const quick = cast(s, 'p-yunchang', 'yunchang_wangmu', target.id);
  assert.equal(target.hp, 64); assert.equal(quick.events.find(e => e.type === 'skill').cost, 1);
  activate(s, 'p-yunchang', 6); cast(s, 'p-yunchang', 'yunchang_fengxiu', target.id);
  assert.equal(target.hp, 90); assert.equal(target.statuses.fengxiu.power, 40);
});

test('Bing Xin can break control while preserving DOT and blocking a new seal', () => {
  const s = game(['bingxin', 'taixu', 'lijing']); place(s, 'p-bingxin', 3, 2); place(s, 'e-bingxin', 4, 2);
  activate(s, 'e-bingxin'); cast(s, 'e-bingxin', 'bingxin_dican', 'p-bingxin');
  const target = unit(s, 'p-bingxin'); target.statuses.shangyang = { sourceId: 'e-bingxin', power: 10, ticks: 3, nextTick: 2 };
  activate(s, target.id); assert.equal(getClockActionState(s, target.id).ready, true); assert.equal(getClockActionState(s, target.id).canMove, false);
  assert.equal(getClockSkillState(s, target.id, 'bingxin_jianqi').ready, false);
  const dot = structuredClone(target.statuses.shangyang);
  cast(s, target.id, 'bingxin_quetazhi'); assert.equal(target.statuses.stunned, undefined); assert.deepEqual(target.statuses.shangyang, dot);
  assert.equal(target.statuses.immune.expiresAt, 4); assert.equal(target.statuses.evasion.power, 35);
  activate(s, 'e-bingxin'); const r = cast(s, 'e-bingxin', 'bingxin_jianxin', target.id);
  assert.equal(target.statuses.sealed, undefined); assert.ok(r.events.some(e => e.type === 'status' && e.resisted));
});

test('ordinary stun postpones action and naturally ending it grants a short anti-chain-control window', () => {
  const s = game(['taixu', 'huajian', 'lijing']); place(s, 'e-bingxin', 4, 2);
  activate(s, 'e-bingxin'); cast(s, 'e-bingxin', 'bingxin_dican', 'p-taixu');
  isolate(s, 'p-lijing'); unit(s, 'p-taixu').readyAt = 0;
  assert.equal(getClockActionState(s, 'p-taixu').ready, false);
  advance(s, 'p-lijing', 2); assert.equal(unit(s, 'p-taixu').statuses.stunned, undefined);
  assert.equal(unit(s, 'p-taixu').statuses.immune.expiresAt, 4);
  assert.equal(getClockTimeline(s).find(u => u.id === 'p-taixu').at, 2);
});

test('Yi Jin reflects direct HP damage once, never DOT, and Guarding Strike blocks healing', () => {
  const s = game(['yijin', 'huajian', 'lijing']); place(s, 'e-yijin', 4, 3);
  activate(s, 'p-yijin'); cast(s, 'p-yijin', 'yijin_luohan');
  activate(s, 'e-yijin'); cast(s, 'e-yijin', 'yijin_luohan');
  activate(s, 'p-yijin'); const r = cast(s, 'p-yijin', 'yijin_pudu', 'e-yijin');
  assert.equal(unit(s, 'e-yijin').hp, 70); assert.equal(unit(s, 'p-yijin').hp, 82);
  assert.equal(r.events.filter(e => e.type === 'damage').length, 2); assert.equal(r.events.filter(e => e.reflected).length, 1);
  const source = unit(s, 'p-huajian'); const before = source.hp;
  unit(s, 'e-yijin').statuses.shangyang = { name: '商阳指', sourceId: source.id, skillId: 'huajian_shangyang', power: 10, ticks: 1, nextTick: 2 };
  isolate(s, 'p-lijing', 1); advance(s, 'p-lijing', 2);
  assert.equal(source.hp, before); assert.equal(unit(s, 'e-yijin').hp, 62); assert.equal(s.events.some(e => e.reflected), false);
  activate(s, 'p-yijin', 2); cast(s, 'p-yijin', 'yijin_shouque', 'e-yijin');
  activate(s, 'e-yunchang'); assert.equal(previewClockSkill(s, 'e-yunchang', 'yunchang_wangmu', 'e-yijin').amount, 0);
  const hp = unit(s, 'e-yijin').hp; cast(s, 'e-yunchang', 'yunchang_wangmu', 'e-yijin'); assert.equal(unit(s, 'e-yijin').hp, hp);
});

test('quick stun and anti-heal leave one stationary follow-up before the two-tick effect ends', () => {
  for (const [role, opener, followup, status] of [
    ['bingxin', 'bingxin_dican', 'bingxin_jianqi', 'stunned'],
    ['yijin', 'yijin_shouque', 'yijin_weituo', 'noHeal'],
  ]) {
    const s = game([role, 'zixia', 'lijing']), actorId = `p-${role}`, target = unit(s, 'e-yijin');
    place(s, target.id, 4, 3); isolate(s, actorId);
    cast(s, actorId, opener, target.id);
    assert.equal(s.tick, 1); assert.equal(getClockActionState(s, actorId).ready, true);
    assert.equal(target.statuses[status].expiresAt, 2);
    assert.equal(getClockSkillState(s, actorId, opener).ready, false);
    assert.equal(getClockSkillState(s, actorId, opener).remaining, 5);
    const hp = target.hp, r = cast(s, actorId, followup, target.id);
    assert.equal(r.events.find(e => e.type === 'skill').tick, 1);
    assert.ok(target.hp < hp); assert.equal(target.statuses[status], undefined);
    assert.equal(getClockSkillState(s, actorId, opener).ready, false, 'effect ending must not reset its skill cooldown');
    invariant(s);
  }
});

test('moving before a quick control, heal or self-protection still takes two ticks', () => {
  for (const [role, skillId, targetId] of [
    ['bingxin', 'bingxin_jianxin', 'e-yijin'],
    ['bingxin', 'bingxin_dican', 'e-yijin'],
    ['yunchang', 'yunchang_xiangluan', 'p-zixia'],
    ['yijin', 'yijin_luohan', 'p-yijin'],
    ['yijin', 'yijin_shouque', 'e-yijin'],
  ]) {
    const s = game([role, 'zixia', 'lijing']), actorId = `p-${role}`;
    place(s, actorId, 0, 3); place(s, 'e-yijin', 2, 3); unit(s, 'p-zixia').hp -= 20;
    isolate(s, actorId); assert.equal(previewClockSkill(s, actorId, skillId, targetId).cost, 1);
    assert.ok(executeClockMove(s, actorId, { x: 1, y: 3 }).ok);
    assert.equal(previewClockSkill(s, actorId, skillId, targetId).cost, 2);
    const r = cast(s, actorId, skillId, targetId);
    assert.equal(r.events.find(e => e.type === 'skill').cost, 2);
    assert.equal(unit(s, actorId).readyAt, 2); invariant(s);
  }
});

test('melee bursts allow an ordinary follow-up while their six-tick cooldown is still running', () => {
  for (const [role, burst, followup] of [
    ['taixu', 'taixu_wuwo', 'taixu_sanhuan'], ['yijin', 'yijin_weituo', 'yijin_pudu'],
  ]) {
    const s = game([role, 'zixia', 'lijing']), actorId = `p-${role}`;
    place(s, 'e-yijin', 4, 3); isolate(s, actorId);
    cast(s, actorId, burst, 'e-yijin'); assert.equal(s.tick, 3);
    assert.equal(getClockActionState(s, actorId).ready, true);
    assert.equal(getClockSkillState(s, actorId, burst).remaining, 3);
    cast(s, actorId, followup, 'e-yijin'); assert.equal(unit(s, 'e-yijin').hp, 16);
    assert.equal(s.tick, 5); assert.equal(getClockSkillState(s, actorId, burst).ready, false);
    assert.ok(waitClockActor(s, actorId).ok); assert.equal(s.tick, 6);
    assert.equal(getClockSkillState(s, actorId, burst).ready, true); invariant(s);
  }
});

test('Luohan protection ends before it can be recast, leaving two unprotected ticks', () => {
  const s = game(['yijin', 'zixia', 'lijing']), actor = unit(s, 'p-yijin');
  isolate(s, actor.id); cast(s, actor.id, 'yijin_luohan');
  assert.equal(s.tick, 1); assert.equal(getClockActionState(s, actor.id).ready, true);
  assert.ok(actor.statuses.reflecting); advance(s, actor.id, 4);
  assert.equal(actor.statuses.reflecting, undefined);
  assert.equal(getClockSkillState(s, actor.id, 'yijin_luohan').remaining, 2);
  assert.equal(getClockSkillState(s, actor.id, 'yijin_luohan').ready, false);
  advance(s, actor.id, 6); assert.equal(getClockSkillState(s, actor.id, 'yijin_luohan').ready, true);
  cast(s, actor.id, 'yijin_luohan'); assert.equal(actor.statuses.reflecting.expiresAt, 10); invariant(s);
});

test('mixed and double-healer lineups run legal finite AI matches with all core effect families', () => {
  const pairs = [
    [DEFAULT_LINEUP, ['taixu', 'huajian', 'yunchang']],
    [['yijin', 'bingxin', 'yunchang'], DEFAULT_LINEUP],
    [['lijing', 'yunchang', 'zixia'], ['aoxue', 'taixu', 'yijin']],
    [['taixu', 'bingxin', 'lijing'], ['yijin', 'huajian', 'yunchang']],
  ];
  const skills = new Set();
  for (const [playerLineup, enemyLineup] of pairs) {
    const s = game(playerLineup, enemyLineup); let actions = 0;
    const before = structuredClone(s); assert.ok(chooseClockAIAction(s)); assert.deepEqual(s, before);
    while (!s.winner && actions < 220) {
      const previous = s.actions, r = aiClockStep(s); assert.ok(r.ok, r.error); actions++;
      assert.equal(s.actions, previous + 1); invariant(s);
      for (const e of r.events) if (e.type === 'skill') skills.add(e.skillId);
    }
    assert.ok(s.winner); assert.ok(actions < 220); assert.ok(['elimination', 'healers_only'].includes(s.endReason));
    console.log(`  ${playerLineup.join('/')} vs ${enemyLineup.join('/')}: ${actions} actions, T${s.tick}, ${s.winner}`);
  }
  assert.ok(skills.size >= 14, 'mixed matchups exercise varied skills');
});

console.log(`Xinfa engine: ${passed} checks passed.`);

import assert from 'node:assert/strict';
import {
  XINFA_SKILLS, createClockGame, getClockActionState, getClockSkillState,
  getClockTargets, getClockGroundTargets, getClockMoves, getClockFields,
  getClockFieldCells, pointInClockField, getClockTimeline, previewClockSkill,
  executeClockAction, executeClockMove, waitClockActor,
} from './dist/clock-engine.js';

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('PASS', name); };
const unit = (s, id) => s.units.find(u => u.id === id);
const game = (player = ['taixu', 'zixia', 'lijing'], enemy = ['zixia', 'yijin', 'bingxin']) =>
  createClockGame('standard', { playerLineup: player, enemyLineup: enemy });
const place = (s, id, x, y) => Object.assign(unit(s, id), { x, y });
const position = u => ({ x: u.x, y: u.y });
function activate(s, id, tick = s.tick) {
  s.tick = tick; s.side = unit(s, id).side; s.activeActor = null; s.moved = false;
  unit(s, id).readyAt = tick;
}
function intent(actorId, skillId, target) {
  return { actorId, skillId, ...(typeof target === 'object' ? { targetPoint: target } : { targetId: target }) };
}
function cast(s, id, skillId, target = id) {
  const result = executeClockAction(s, intent(id, skillId, target));
  assert.ok(result.ok, result.error); return result;
}
function field(s, id, skillId, point) {
  activate(s, id); return cast(s, id, skillId, point);
}
function isolate(s, id = 'p-lijing') {
  s.units.forEach(u => { u.readyAt = 90; }); activate(s, id);
}
function advance(s, to, id = 'p-lijing') {
  const events = []; let cap = 60;
  while (s.tick < to && !s.winner && cap-- > 0) {
    const result = waitClockActor(s, id); assert.ok(result.ok, result.error);
    events.push(...result.events);
  }
  assert.ok(cap > 0); assert.equal(s.tick, to); return events;
}
function rejected(s, actorId, skillId, target) {
  const before = structuredClone(s);
  assert.equal(previewClockSkill(s, actorId, skillId, target).ok, false);
  assert.deepEqual(s, before);
  assert.equal(executeClockAction(s, intent(actorId, skillId, target)).ok, false);
  assert.deepEqual(s, before);
}
const ward = (s, id, key = 'barrier', extras = {}) => {
  unit(s, id).statuses[key] = { sourceId: id, expiresAt: 60, ...(key === 'barrier' ? { amount: 30 } : key === 'yushou' ? { charges: 1 } : {}), ...extras };
};
const pulseEvents = events => events.filter(e => e.type === 'field' && e.action === 'pulse');

test('all four fields share legal four-cell ground placement and preserve the 9/21-cell footprint', () => {
  for (const [role, skillId, radius, duration] of [
    ['zixia', 'zixia_pocangqiong', 2, 12], ['zixia', 'zixia_zhenshanhe', 1, 3],
    ['taixu', 'taixu_shengtaiji', 2, 12], ['taixu', 'taixu_tunriyue', 2, 12],
  ]) {
    const s = game(), id = `p-${role}`, skill = XINFA_SKILLS[skillId];
    place(s, id, 2, 3); place(s, 'e-zixia', 6, 3); activate(s, id);
    assert.equal(skill.target, 'ground'); assert.equal(skill.range, 4);
    assert.equal(skill.radius, radius); assert.equal(skill.duration, duration);
    assert.deepEqual(getClockTargets(s, id, skillId), []);
    assert.ok(getClockGroundTargets(s, id, skillId).some(p => p.x === 6 && p.y === 3), 'occupied range-four cell is legal');
    for (const point of [{ x: 7, y: 3 }, { x: 4, y: 1 }, { x: 2.5, y: 3 }, { x: -1, y: 3 }]) rejected(s, id, skillId, point);
    const before = structuredClone(s), p = previewClockSkill(s, id, skillId, { x: 6, y: 3 });
    assert.equal(p.ok, true); assert.equal(p.fieldCells.length, radius === 1 ? 9 : 21); assert.deepEqual(s, before);
    cast(s, id, skillId, { x: 6, y: 3 });
    const placed = getClockFields(s).find(f => f.skillId === skillId);
    assert.deepEqual(position(placed), { x: 6, y: 3 }); assert.equal(placed.expiresAt, duration);
    assert.deepEqual(getClockFieldCells(placed), p.fieldCells);
    const blocked = game(); place(blocked, id, 3, 1); activate(blocked, id);
    rejected(blocked, id, skillId, { x: 5, y: 1 });
  }
  assert.equal(getClockFieldCells({ x: 0, y: 0, radius: 2 }).length, 8);
  assert.equal(pointInClockField({ x: 6, y: 4 }, { x: 4, y: 3, radius: 2 }), true);
  assert.equal(pointInClockField({ x: 6, y: 5 }, { x: 4, y: 3, radius: 2 }), false);
});

test('Tunriyue dispels every current enemy once per pulse and rechecks movement instead of caching targets', () => {
  const s = game(['taixu', 'zixia', 'lijing'], ['aoxue', 'zixia', 'yunchang']);
  place(s, 'p-taixu', 2, 3); place(s, 'p-zixia', 3, 2);
  place(s, 'e-aoxue', 4, 3); place(s, 'e-zixia', 5, 3); place(s, 'e-yunchang', 7, 4);
  for (const id of ['p-zixia', 'e-aoxue', 'e-zixia', 'e-yunchang']) { ward(s, id, 'yushou'); ward(s, id); }
  activate(s, 'p-taixu'); const before = structuredClone(s), p = previewClockSkill(s, 'p-taixu', 'taixu_tunriyue', { x: 4, y: 3 });
  assert.deepEqual(new Set(p.affectedIds), new Set(['e-aoxue', 'e-zixia']));
  assert.deepEqual(p.dispels.map(d => [d.targetId, d.dispelledKey]), [['e-aoxue', 'yushou'], ['e-zixia', 'yushou']]);
  assert.deepEqual(s, before);
  const initial = cast(s, 'p-taixu', 'taixu_tunriyue', { x: 4, y: 3 });
  assert.equal(pulseEvents(initial.events).length, 1); assert.equal(pulseEvents(initial.events)[0].initial, true);
  assert.deepEqual(pulseEvents(initial.events)[0].dispels, p.dispels);
  assert.ok(unit(s, 'p-zixia').statuses.yushou); assert.ok(unit(s, 'e-yunchang').statuses.yushou);
  isolate(s); assert.deepEqual(pulseEvents(advance(s, 1)), []);
  for (const [id, point] of [['e-zixia', { x: 7, y: 3 }], ['e-yunchang', { x: 6, y: 3 }]]) {
    activate(s, id); assert.equal(executeClockMove(s, id, point).ok, true); assert.ok(waitClockActor(s, id).ok);
  }
  isolate(s); const events = advance(s, 2), pulses = pulseEvents(events);
  assert.equal(pulses.length, 1); assert.equal(pulses[0].initial, false); assert.equal(pulses[0].tick, 2);
  assert.deepEqual(pulses[0].dispels.map(d => [d.targetId, d.dispelledKey]), [['e-aoxue', 'barrier'], ['e-yunchang', 'yushou']]);
  assert.ok(unit(s, 'e-zixia').statuses.barrier); assert.ok(unit(s, 'p-zixia').statuses.barrier);
  assert.equal(getClockFields(s)[0].nextDispelAt, 4);
});

test('empty Tunriyue placement stays legal and expires before a would-be pulse at tick twelve', () => {
  const s = game(); place(s, 'p-taixu', 1, 3);
  place(s, 'e-zixia', 7, 3); place(s, 'e-yijin', 8, 0); place(s, 'e-bingxin', 8, 6);
  activate(s, 'p-taixu'); const p = previewClockSkill(s, 'p-taixu', 'taixu_tunriyue', { x: 3, y: 3 });
  assert.equal(p.ok, true); assert.deepEqual(p.affectedIds, []); assert.deepEqual(p.dispels, []);
  const initial = cast(s, 'p-taixu', 'taixu_tunriyue', { x: 3, y: 3 }), pulses = pulseEvents(initial.events);
  assert.equal(getClockFields(s)[0].dispelEvery, 2); assert.equal(getClockFields(s)[0].nextDispelAt, 2);
  assert.equal(unit(s, 'p-taixu').readyAt, 2); assert.equal(unit(s, 'p-taixu').cooldowns.taixu_tunriyue, 6);
  isolate(s); advance(s, 1); activate(s, 'e-zixia');
  assert.ok(executeClockMove(s, 'e-zixia', { x: 5, y: 3 }).ok); assert.ok(waitClockActor(s, 'e-zixia').ok); isolate(s);
  let last = [];
  for (let tick = 2; tick <= 12; tick += 2) {
    ward(s, 'e-zixia'); last = advance(s, tick); pulses.push(...pulseEvents(last));
    assert.equal(Boolean(unit(s, 'e-zixia').statuses.barrier), tick === 12);
  }
  assert.deepEqual(pulses.map(e => e.tick), [0, 2, 4, 6, 8, 10]);
  assert.equal(getClockFields(s).length, 0);
  assert.ok(last.some(e => e.type === 'field' && e.action === 'expire' && e.tick === 12));
});

test('field dispel resolves before same-tick damage and healing', () => {
  const s = game(), target = unit(s, 'e-zixia'); place(s, target.id, 4, 3); target.hp = 60;
  ward(s, target.id, 'yushou'); ward(s, target.id);
  target.statuses.shangyang = { sourceId: 'p-zixia', power: 10, ticks: 1, every: 2, nextTick: 2 };
  target.statuses.wozhen = { sourceId: target.id, power: 5, ticks: 1, every: 1, nextTick: 2 };
  field(s, 'p-taixu', 'taixu_tunriyue', { x: 3, y: 3 }); isolate(s);
  const events = advance(s, 2), pulse = events.findIndex(e => e.type === 'field' && e.action === 'pulse');
  const dot = events.findIndex(e => e.type === 'dot' && e.targetId === target.id);
  const hot = events.findIndex(e => e.type === 'heal' && e.periodic && e.targetId === target.id);
  assert.ok(pulse >= 0 && dot > pulse && hot > dot); assert.equal(target.hp, 55);
  assert.equal(target.statuses.barrier, undefined);
});

test('source death and Renjian consumption both stop subsequent Tunriyue pulses', () => {
  for (const ending of ['death', 'detonation']) {
    const s = game(); place(s, 'p-taixu', 3, 3);
    place(s, 'e-zixia', 6, 3); place(s, 'e-yijin', 8, 0); place(s, 'e-bingxin', 8, 6);
    field(s, 'p-taixu', 'taixu_tunriyue', { x: 3, y: 3 }); isolate(s); advance(s, 2);
    ward(s, 'e-zixia');
    if (ending === 'death') {
      unit(s, 'p-taixu').hp = 1; activate(s, 'e-zixia'); cast(s, 'e-zixia', 'zixia_sixiang', 'p-taixu');
      assert.equal(unit(s, 'p-taixu').hp, 0);
    } else {
      activate(s, 'p-taixu'); const p = previewClockSkill(s, 'p-taixu', 'taixu_renjian', 'p-taixu');
      assert.equal(p.ok, true); assert.deepEqual(p.hits, []); cast(s, 'p-taixu', 'taixu_renjian');
    }
    assert.equal(getClockFields(s).length, 0); activate(s, 'e-zixia');
    assert.ok(executeClockMove(s, 'e-zixia', { x: 5, y: 3 }).ok); assert.ok(waitClockActor(s, 'e-zixia').ok);
    isolate(s); assert.deepEqual(pulseEvents(advance(s, 4)), []); assert.equal(unit(s, 'e-zixia').statuses.barrier.amount, 30);
  }
});

test('Shanhe waits for original recovery then only cleanses covered allies and preserves DOT and antiheal', () => {
  const s = game(), actor = unit(s, 'p-zixia');
  place(s, actor.id, 2, 3); place(s, 'p-taixu', 3, 3); place(s, 'p-lijing', 7, 6); place(s, 'e-bingxin', 3, 4);
  for (const id of [actor.id, 'p-taixu', 'p-lijing', 'e-bingxin']) {
    const statuses = unit(s, id).statuses;
    statuses.stunned = { sourceId: 'e-yijin', expiresAt: 9 };
    statuses.sealed = { sourceId: 'e-yijin', extraTime: 2, expiresAt: 9 };
    statuses.noHeal = { sourceId: 'e-yijin', expiresAt: 9 };
    statuses.shangyang = { sourceId: 'e-yijin', power: 10, ticks: 4, every: 2, nextTick: 8 };
  }
  actor.readyAt = 2; s.side = 'player'; rejected(s, actor.id, 'zixia_zhenshanhe', { x: 2, y: 3 });
  assert.equal(getClockTimeline(s).find(u => u.id === actor.id).at, 2);
  activate(s, actor.id, 2); assert.equal(getClockActionState(s, actor.id).ready, true); assert.deepEqual(getClockMoves(s, actor.id), []);
  const before = structuredClone(s), p = previewClockSkill(s, actor.id, 'zixia_zhenshanhe', { x: 2, y: 3 });
  assert.equal(p.cost, 2); assert.deepEqual(s, before);
  assert.deepEqual(new Map(p.clearedControls.map(c => [c.targetId, c.removedControls])), new Map([
    [actor.id, ['stunned', 'sealed']], ['p-taixu', ['stunned', 'sealed']],
  ]));
  cast(s, actor.id, 'zixia_zhenshanhe', { x: 2, y: 3 });
  for (const id of [actor.id, 'p-taixu']) {
    const statuses = unit(s, id).statuses;
    assert.equal(statuses.stunned, undefined); assert.equal(statuses.sealed, undefined);
    assert.equal(statuses.immune.expiresAt, 4); assert.ok(statuses.noHeal); assert.ok(statuses.shangyang);
  }
  for (const id of ['p-lijing', 'e-bingxin']) { assert.ok(unit(s, id).statuses.stunned); assert.ok(unit(s, id).statuses.sealed); }
  const placed = getClockFields(s)[0];
  assert.equal(placed.reduction, 65); assert.equal(placed.radius, 1); assert.equal(placed.expiresAt, 5);
  assert.equal(placed.immune, true); assert.equal(placed.displacementImmune, true);
});

test('remote Shanhe does not cleanse its caster and an uncovered seal still adds its normal action cost', () => {
  const s = game(), actor = unit(s, 'p-zixia'); place(s, actor.id, 1, 3); place(s, 'p-taixu', 4, 3);
  for (const id of [actor.id, 'p-taixu']) {
    unit(s, id).statuses.stunned = { sourceId: 'e-yijin', expiresAt: 8 };
    unit(s, id).statuses.sealed = { sourceId: 'e-yijin', extraTime: 2, expiresAt: 8 };
  }
  actor.readyAt = 2; s.side = 'player'; rejected(s, actor.id, 'zixia_zhenshanhe', { x: 4, y: 3 });
  activate(s, actor.id, 2); const p = previewClockSkill(s, actor.id, 'zixia_zhenshanhe', { x: 4, y: 3 });
  assert.equal(p.cost, 4); assert.deepEqual(p.clearedControls.map(c => c.targetId), ['p-taixu']);
  cast(s, actor.id, 'zixia_zhenshanhe', { x: 4, y: 3 });
  assert.ok(actor.statuses.stunned); assert.equal(actor.statuses.immune, undefined); assert.equal(actor.readyAt, 6);
  assert.equal(actor.statuses.sealed, undefined, 'seal is consumed by the action after charging its extra recovery');
  assert.equal(unit(s, 'p-taixu').statuses.stunned, undefined); assert.equal(unit(s, 'p-taixu').statuses.sealed, undefined);
});

function shanheSetup() {
  const s = game(); place(s, 'p-taixu', 3, 3); place(s, 'p-zixia', 2, 2); place(s, 'p-lijing', 1, 6);
  place(s, 'e-zixia', 6, 3); place(s, 'e-yijin', 5, 1); place(s, 'e-bingxin', 5, 4);
  field(s, 'p-zixia', 'zixia_zhenshanhe', { x: 3, y: 3 }); return s;
}

test('Shanhe blocks stun, seal, knockback and pull while retaining the normal 65 percent reduction', () => {
  for (const [id, skillId] of [
    ['e-zixia', 'zixia_jiuzhuan'], ['e-yijin', 'yijin_zhuoying'],
    ['e-bingxin', 'bingxin_dican'], ['e-bingxin', 'bingxin_jianxin'],
  ]) {
    const s = shanheSetup(), target = unit(s, 'p-taixu'); activate(s, id);
    const p = previewClockSkill(s, id, skillId, target.id);
    if (skillId === 'bingxin_dican' || skillId === 'yijin_zhuoying') {
      rejected(s, id, skillId, target.id); if (skillId === 'yijin_zhuoying') assert.equal(p.controlBlocked, true);
    } else {
      assert.equal(p.amount, 5); if (skillId === 'zixia_jiuzhuan') { assert.equal(p.controlBlocked, true); assert.equal(p.pushTo, null); }
      cast(s, id, skillId, target.id); assert.equal(target.hp, 85); assert.deepEqual(position(target), { x: 3, y: 3 });
      assert.equal(target.statuses.sealed, undefined); assert.equal(target.statuses.stunned, undefined);
    }
  }
});

test('leaving, expiring or detonating Shanhe ends its field immunity without creating personal immunity', () => {
  for (const ending of ['leave', 'expire', 'detonate']) {
    const s = shanheSetup(), target = unit(s, 'p-taixu');
    if (ending === 'leave') { activate(s, target.id); assert.ok(executeClockMove(s, target.id, { x: 5, y: 3 }).ok); }
    if (ending === 'expire') { isolate(s); advance(s, 3); }
    if (ending === 'detonate') { activate(s, target.id); cast(s, target.id, 'taixu_renjian'); }
    assert.equal(target.statuses.immune, undefined);
    activate(s, 'e-zixia'); const push = previewClockSkill(s, 'e-zixia', 'zixia_jiuzhuan', target.id);
    assert.equal(push.ok, true); assert.equal(push.amount, 12); assert.equal(push.controlBlocked, false); assert.ok(push.pushDistance > 0);
    activate(s, 'e-yijin'); const pull = previewClockSkill(s, 'e-yijin', 'yijin_zhuoying', target.id);
    assert.equal(pull.ok, true); assert.equal(pull.controlBlocked, false); assert.ok(pull.pullDistance > 0);
    activate(s, 'e-bingxin'); assert.ok(getClockTargets(s, 'e-bingxin', 'bingxin_dican').includes(target.id));
    cast(s, 'e-bingxin', 'bingxin_jianxin', target.id); assert.ok(target.statuses.sealed);
  }
});

test('entering an existing Shanhe does not retroactively cleanse control, and natural break protection remains separate', () => {
  const s = shanheSetup(), target = unit(s, 'p-taixu'); place(s, target.id, 5, 3);
  target.statuses.stunned = { sourceId: 'e-bingxin', expiresAt: 9 };
  target.statuses.sealed = { sourceId: 'e-bingxin', extraTime: 2, expiresAt: 9 };
  activate(s, 'e-zixia'); cast(s, 'e-zixia', 'zixia_jiuzhuan', target.id);
  assert.ok(pointInClockField(target, getClockFields(s)[0])); assert.ok(target.statuses.stunned); assert.ok(target.statuses.sealed);
  const t = shanheSetup(), ally = unit(t, 'p-taixu');
  ally.statuses.stunned = { sourceId: 'e-bingxin', expiresAt: 9 };
  unit(t, 'p-zixia').cooldowns.zixia_zhenshanhe = 0;
  field(t, 'p-zixia', 'zixia_zhenshanhe', { x: 3, y: 3 });
  activate(t, ally.id); cast(t, ally.id, 'taixu_renjian');
  assert.equal(getClockFields(t).length, 0); assert.equal(ally.statuses.immune.expiresAt, 2);
  activate(t, 'e-bingxin'); rejected(t, 'e-bingxin', 'bingxin_dican', ally.id);
  isolate(t); advance(t, 2); activate(t, 'e-bingxin');
  assert.ok(getClockTargets(t, 'e-bingxin', 'bingxin_dican').includes(ally.id));
});

test('Renjian selects every friendly or hostile field underfoot and hits each enemy once after removing their effects', () => {
  const s = game(undefined, ['taixu', 'zixia', 'bingxin']);
  place(s, 'p-taixu', 3, 3); place(s, 'p-zixia', 2, 2); place(s, 'p-lijing', 1, 6);
  place(s, 'e-taixu', 4, 2); place(s, 'e-zixia', 4, 3); place(s, 'e-bingxin', 5, 3);
  field(s, 'p-zixia', 'zixia_pocangqiong', { x: 3, y: 3 });
  field(s, 'p-taixu', 'taixu_shengtaiji', { x: 3, y: 2 });
  field(s, 'e-zixia', 'zixia_zhenshanhe', { x: 4, y: 3 });
  field(s, 'e-taixu', 'taixu_tunriyue', { x: 4, y: 4 });
  ward(s, 'e-taixu', 'yushou'); ward(s, 'e-zixia', 'chunni', { power: 60 });
  unit(s, 'e-zixia').statuses.immune = { sourceId: 'e-zixia', expiresAt: 30 };
  activate(s, 'p-taixu'); const before = structuredClone(s), fields = getClockFields(s);
  const p = previewClockSkill(s, 'p-taixu', 'taixu_renjian', 'p-taixu'); assert.deepEqual(s, before);
  assert.deepEqual(new Set(p.fieldIds), new Set(fields.map(f => f.id))); assert.deepEqual(p.fields, fields);
  assert.equal(p.hits.length, 3); assert.equal(new Set(p.hits.map(h => h.targetId)).size, 3);
  assert.ok(p.hits.every(h => h.rawAmount === 28), 'the consumed Pocangqiong does not boost the explosion');
  assert.deepEqual(p.hits.map(h => [h.targetId, h.amount, h.controlBlocked]), [
    ['e-taixu', 0, false], ['e-zixia', 12, true], ['e-bingxin', 28, false],
  ]);
  const result = cast(s, 'p-taixu', 'taixu_renjian'); assert.equal(getClockFields(s).length, 0);
  const firstHit = result.events.findIndex(e => e.type === 'damage');
  const consumes = result.events.map((e, index) => ({ e, index })).filter(({ e }) => e.type === 'field' && e.action === 'consume');
  assert.equal(consumes.length, 4); assert.ok(consumes.every(({ index }) => index < firstHit));
  assert.equal(result.events.filter(e => e.type === 'damage' && e.skillId === 'taixu_renjian').length, 3);
  for (const hit of p.hits) {
    const target = unit(s, hit.targetId);
    assert.equal(target.hp, unit(before, hit.targetId).hp - hit.amount);
    assert.equal(Boolean(target.statuses.stunned), !hit.controlBlocked);
  }
  assert.equal(unit(s, 'e-taixu').statuses.yushou, undefined);
});

test('Renjian leaves remote fields intact and their protection still applies to enemies inside the explosion union', () => {
  const s = game(undefined, ['zixia', 'taixu', 'bingxin']);
  place(s, 'p-taixu', 2, 3); place(s, 'p-zixia', 2, 2);
  place(s, 'e-zixia', 5, 3); place(s, 'e-taixu', 7, 3); place(s, 'e-bingxin', 7, 4);
  field(s, 'p-zixia', 'zixia_pocangqiong', { x: 3, y: 3 });
  field(s, 'e-zixia', 'zixia_zhenshanhe', { x: 5, y: 3 });
  const remote = getClockFields(s).find(f => f.sourceId === 'e-zixia');
  activate(s, 'p-taixu'); const p = previewClockSkill(s, 'p-taixu', 'taixu_renjian', 'p-taixu');
  assert.equal(p.fieldIds.length, 1); assert.ok(!p.fieldIds.includes(remote.id));
  assert.deepEqual(p.hits.map(h => [h.targetId, h.amount, h.controlBlocked]), [['e-zixia', 10, true]]);
  cast(s, 'p-taixu', 'taixu_renjian'); assert.deepEqual(getClockFields(s), [remote]);
  assert.equal(unit(s, 'e-zixia').hp, 66); assert.equal(unit(s, 'e-zixia').statuses.stunned, undefined);
  assert.equal(unit(s, 'e-taixu').hp, 90); assert.equal(unit(s, 'e-bingxin').hp, 76);
});

test('Renjian availability follows the exact underfoot boundary and updates when the actor moves in or out', () => {
  for (const [from, to, expected] of [
    [{ x: 3, y: 1 }, { x: 3, y: 2 }, true],
    [{ x: 3, y: 2 }, { x: 3, y: 1 }, false],
  ]) {
    const s = game(); place(s, 'p-taixu', from.x, from.y); place(s, 'e-zixia', 6, 3);
    field(s, 'e-zixia', 'zixia_pocangqiong', { x: 5, y: 3 }); activate(s, 'p-taixu');
    assert.equal(getClockSkillState(s, 'p-taixu', 'taixu_renjian').ready, !expected);
    if (expected) rejected(s, 'p-taixu', 'taixu_renjian', 'p-taixu');
    assert.ok(executeClockMove(s, 'p-taixu', to).ok);
    assert.equal(getClockSkillState(s, 'p-taixu', 'taixu_renjian').ready, expected);
    assert.equal(previewClockSkill(s, 'p-taixu', 'taixu_renjian', 'p-taixu').ok, expected);
    if (expected) {
      cast(s, 'p-taixu', 'taixu_renjian'); assert.equal(getClockFields(s).length, 0);
      assert.equal(unit(s, 'e-zixia').hp, 48, 'a purely hostile field can be consumed and damage its owner');
    } else {
      rejected(s, 'p-taixu', 'taixu_renjian', 'p-taixu'); assert.equal(getClockFields(s).length, 1);
    }
  }
});

test('one Renjian explosion keeps previewed simultaneous damage and control if its first hit kills a remote-field source', () => {
  const s = game(undefined, ['zixia', 'taixu', 'bingxin']);
  place(s, 'p-taixu', 2, 3); place(s, 'p-zixia', 2, 2); place(s, 'p-lijing', 1, 6);
  place(s, 'e-zixia', 4, 3); place(s, 'e-taixu', 5, 3); place(s, 'e-bingxin', 8, 6);
  field(s, 'p-zixia', 'zixia_pocangqiong', { x: 3, y: 3 });
  field(s, 'e-zixia', 'zixia_zhenshanhe', { x: 5, y: 3 }); unit(s, 'e-zixia').hp = 5;
  activate(s, 'p-taixu'); const p = previewClockSkill(s, 'p-taixu', 'taixu_renjian', 'p-taixu');
  assert.deepEqual(p.hits.map(h => [h.targetId, h.amount, h.controlBlocked]), [['e-zixia', 5, true], ['e-taixu', 10, true]]);
  cast(s, 'p-taixu', 'taixu_renjian');
  assert.equal(unit(s, 'e-zixia').hp, 0); assert.equal(unit(s, 'e-taixu').hp, 80); assert.equal(unit(s, 'e-taixu').statuses.stunned, undefined);
  assert.equal(getClockFields(s).length, 0); activate(s, 'p-zixia');
  assert.equal(previewClockSkill(s, 'p-zixia', 'zixia_sixiang', 'e-taixu').amount, 24, 'later actions lose the dead source protection');
});

console.log(`Field mechanics: ${passed} checks passed.`);

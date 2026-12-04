import assert from 'node:assert/strict';
import { ACTION_POINTS, BOARD, MOVE_RANGE, ROLES, SKILLS, createGame, getActionState, getSkillState, getMoves, previewAction, executeAction, endAction, aiStep } from './dist/engine.js';
const unit = (s, id) => s.units.find(u => u.id === id);
const run = (s, actorId, skillId, targetId = actorId, move) => executeAction(s, { actorId, skillId, targetId, ...(move ? { move } : {}) });
let count = 0;
function test(name, fn) { fn(); count++; console.log('PASS', name); }
function passRound(s) {
  const round = s.round;
  let guard = 0;
  while (!s.winner && s.round === round && guard++ < 12) {
    const actor = unit(s, s.activeActor) || s.units.find(u => u.side === s.side && u.hp > 0 && !u.acted);
    const result = endAction(s, actor.id); assert.ok(result.ok, result.error);
  }
  assert.ok(guard < 12);
}

test('original map and unified per-character skill costs', () => {
  assert.deepEqual([BOARD.width, BOARD.height, MOVE_RANGE, ACTION_POINTS], [9, 7, 2, 3]);
  assert.deepEqual(BOARD.pillars, [{ x: 4, y: 1 }, { x: 4, y: 5 }]);
  for (const role of Object.values(ROLES)) {
    assert.equal(role.skills.length, 5); assert.equal(role.tactics, undefined);
    for (const id of role.skills) assert.equal(SKILLS[id].tactical, undefined);
  }
  const s = createGame(); assert.equal(s.resources, undefined); assert.equal(s.activeActor, null);
  assert.equal(getActionState(s, 'p-vanguard').points, 3);
});

test('preview is pure; first cost locks one actor until its remaining budget is used', () => {
  const s = createGame('joint'), snapshot = structuredClone(s);
  const intent = { actorId: 'p-vanguard', skillId: 'ironwall', targetId: 'p-vanguard' };
  const preview = previewAction(s, intent); assert.ok(preview.ok); assert.deepEqual(s, snapshot);
  assert.equal(preview.state.activeActor, 'p-vanguard'); assert.equal(unit(preview.state, 'p-vanguard').ap, 2);
  const result = executeAction(s, intent); assert.ok(result.ok);
  assert.deepEqual(result.events.map(e => e.type), ['activation-start', 'skill-start', 'effect']);
  assert.equal(s.side, 'player'); assert.equal(unit(s, 'p-vanguard').acted, false);
  const failed = structuredClone(s); assert.equal(run(s, 'p-healer', 'guard', 'p-vanguard').ok, false); assert.deepEqual(s, failed);
  assert.ok(run(s, 'p-vanguard', 'heavy', 'e-vanguard').ok);
  assert.equal(s.side, 'enemy'); assert.equal(s.activeActor, null); assert.equal(unit(s, 'p-vanguard').ap, 0);
  assert.equal(unit(s, 'p-vanguard').acted, true); assert.equal(unit(s, 'e-vanguard').hp, 90 - SKILLS.heavy.power);
});

test('two-fee burst leaves one follow-up fee; ending early discards its own AP', () => {
  const s = createGame('joint'); assert.ok(run(s, 'p-vanguard', 'heavy', 'e-vanguard').ok);
  assert.equal(s.side, 'player'); assert.equal(unit(s, 'p-vanguard').ap, 1);
  assert.ok(run(s, 'p-vanguard', 'strike', 'e-vanguard').ok);
  assert.equal(s.side, 'enemy'); assert.equal(unit(s, 'p-vanguard').cooldowns.heavy, 3);
  const other = createGame('joint'); assert.ok(run(other, 'p-vanguard', 'ironwall').ok);
  const result = endAction(other, 'p-vanguard'); assert.ok(result.ok);
  assert.equal(result.events.find(e => e.type === 'activation-end').unusedPoints, 2);
  assert.equal(unit(other, 'p-mage').ap, 0); assert.equal(getActionState(other, 'p-mage').points, 3);
});

test('move and first skill commit atomically; later movement rejected', () => {
  const s = createGame('standard'), before = structuredClone(s);
  const invalid = run(s, 'p-vanguard', 'heavy', 'e-vanguard', { x: 1, y: 3 });
  assert.equal(invalid.ok, false); assert.deepEqual(s, before);
  const first = run(s, 'p-vanguard', 'ironwall', 'p-vanguard', { x: 4, y: 3 }); assert.ok(first.ok);
  assert.deepEqual(first.events.map(e => e.type), ['activation-start', 'move', 'skill-start', 'effect']);
  assert.equal(getMoves(s, 'p-vanguard').length, 0);
  const locked = structuredClone(s); assert.equal(run(s, 'p-vanguard', 'strike', 'e-vanguard', { x: 5, y: 2 }).ok, false); assert.deepEqual(s, locked);
  assert.ok(run(s, 'p-vanguard', 'strike', 'e-vanguard').ok);
});

test('guard survives the round and ends exactly when its healer starts next activation', () => {
  const s = createGame('joint');
  assert.ok(run(s, 'p-healer', 'guard', 'p-vanguard').ok);
  assert.deepEqual(unit(s, 'p-vanguard').statuses.guarded, { sourceId: 'p-healer', untilActivation: 2 });
  assert.ok(run(s, 'p-healer', 'heal', 'p-vanguard').ok);
  passRound(s); assert.equal(s.round, 2); assert.ok(unit(s, 'p-vanguard').statuses.guarded);
  assert.ok(endAction(s, 'e-vanguard').ok); assert.equal(s.side, 'player');
  const result = endAction(s, 'p-healer'); assert.ok(result.ok);
  assert.equal(unit(s, 'p-vanguard').statuses.guarded, undefined);
  const start = result.events.findIndex(e => e.type === 'activation-start');
  const expiry = result.events.findIndex(e => e.type === 'status-end' && e.status === 'guarded');
  assert.ok(start >= 0 && expiry > start);
});

test('seal changes initial AP without banning 2-cost special skills', () => {
  const s = createGame('joint'); unit(s, 'p-vanguard').statuses.sealed = true;
  assert.equal(getActionState(s, 'p-vanguard').points, 2); assert.equal(getSkillState(s, 'p-vanguard', 'heavy').ready, true);
  const result = run(s, 'p-vanguard', 'heavy', 'e-vanguard'); assert.ok(result.ok);
  assert.equal(result.events.find(e => e.type === 'activation-start').sealedPenalty, 1);
  assert.equal(unit(s, 'p-vanguard').statuses.sealed, undefined); assert.equal(s.side, 'enemy');
});

test('zero-cost clarity refunds the sealed AP once and enables burst plus defense', () => {
  const s = createGame('standard'); unit(s, 'p-mage').statuses.sealed = true;
  assert.equal(SKILLS.clarity.cost, 0); assert.equal(getSkillState(s, 'p-mage', 'burst').ready, true);
  const result = run(s, 'p-mage', 'clarity'); assert.ok(result.ok);
  assert.equal(unit(s, 'p-mage').ap, 3); assert.equal(unit(s, 'p-mage').sealedPenalty, 0);
  assert.equal(unit(s, 'p-mage').statuses.clarity, undefined); assert.equal(unit(s, 'p-mage').statuses.sealed, undefined);
  assert.equal(result.events.find(e => e.type === 'effect').apAfter, 3);
  assert.equal(getSkillState(s, 'p-mage', 'clarity').ready, false);
  assert.ok(run(s, 'p-mage', 'burst', 'e-vanguard').ok); assert.equal(s.side, 'player');
  assert.equal(unit(s, 'p-mage').ap, 1);
  assert.ok(run(s, 'p-mage', 'barrier', 'p-mage').ok); assert.equal(s.side, 'enemy');
});

test('DOT stays deferred, refreshes and can be cleansed', () => {
  const s = createGame('standard'); assert.ok(run(s, 'p-mage', 'bolt', 'e-vanguard').ok);
  assert.equal(unit(s, 'e-vanguard').hp, 90 - SKILLS.bolt.power); assert.equal(unit(s, 'e-vanguard').statuses.burning.ticks, 2);
  assert.ok(endAction(s, 'p-mage').ok);
  assert.ok(run(s, 'e-healer', 'cleanse', 'e-vanguard').ok);
  assert.equal(unit(s, 'e-vanguard').statuses.burning, undefined);
  assert.equal(unit(s, 'e-vanguard').hp, 90);
});

test('round DOT is simultaneous even if the guard source dies earlier in event order', () => {
  const s = createGame('standard'); s.units.forEach(u => { u.acted = true; });
  const v = unit(s, 'p-vanguard'), h = unit(s, 'p-healer');
  v.acted = false; v.hp = 10; h.hp = SKILLS.bolt.dotPower; h.activationCount = 1;
  v.statuses.guarded = { sourceId: h.id, untilActivation: 2 };
  for (const actor of [v, h]) actor.statuses.burning = { sourceId: 'e-mage', power: SKILLS.bolt.dotPower, ticks: SKILLS.bolt.dotTicks };
  s.units.sort((a, b) => Number(b.id === 'p-healer') - Number(a.id === 'p-healer'));
  const result = endAction(s, v.id); assert.ok(result.ok);
  assert.equal(unit(s, 'p-healer').hp, 0); assert.equal(unit(s, 'p-vanguard').hp, 10 - Math.ceil(SKILLS.bolt.dotPower * 0.4));
  assert.equal(unit(s, 'p-vanguard').statuses.guarded, undefined);
  assert.equal(result.events.filter(e => e.type === 'dot').length, 2);
});

test('one AI call completes only one character activation and never waits on a reaction', () => {
  const s = createGame('joint'); assert.ok(endAction(s, 'p-vanguard').ok);
  const result = aiStep(s); assert.ok(result.ok, result.error);
  const starts = result.events.filter(e => e.type === 'activation-start');
  const ends = result.events.filter(e => e.type === 'activation-end');
  assert.equal(starts.length, 1); assert.equal(ends.length, 1);
  assert.ok(result.events.filter(e => e.type === 'skill-start').every(e => e.actorId === starts[0].actorId));
  assert.equal(s.activeActor, null); assert.equal(s.pendingReaction, null);
  assert.equal(result.events.some(e => e.type.startsWith('joint') || e.type === 'reaction'), false);
});
console.log(`Cost engine: ${count} focused checks passed.`);

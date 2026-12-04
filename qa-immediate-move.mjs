import assert from 'node:assert/strict';
import { SKILLS, createGame, executeMove, executeAction, endAction, getMoves } from './dist/engine.js';
import { applyVisualEvent } from './dist/combat-state.js';
const unit = (state, id) => state.units.find(actor => actor.id === id);
let checks = 0;
function test(name, run) { run(); checks++; console.log('PASS', name); }

test('movement commits position, activation and full AP immediately without handing off', () => {
  const state = createGame('standard');
  const result = executeMove(state, 'p-vanguard', { x: 4, y: 3 });
  assert.ok(result.ok, result.error);
  assert.deepEqual([unit(state, 'p-vanguard').x, unit(state, 'p-vanguard').y], [4, 3]);
  assert.equal(unit(state, 'p-vanguard').ap, 3);
  assert.equal(unit(state, 'p-vanguard').acted, false);
  assert.equal(unit(state, 'p-vanguard').activationCount, 1);
  assert.deepEqual(unit(state, 'p-vanguard').cooldowns, {});
  assert.equal(state.activeActor, 'p-vanguard');
  assert.equal(state.lockedActor, 'p-vanguard');
  assert.equal(state.side, 'player');
  assert.deepEqual(result.events.map(event => event.type), ['activation-start', 'move']);
});

test('subsequent skill uses new position without replaying movement or starting again', () => {
  const state = createGame('standard');
  assert.ok(executeMove(state, 'p-vanguard', { x: 4, y: 3 }).ok);
  const result = executeAction(state, { actorId: 'p-vanguard', skillId: 'strike', targetId: 'e-vanguard' });
  assert.ok(result.ok, result.error);
  assert.deepEqual(result.events.map(event => event.type), ['skill-start', 'damage']);
  assert.equal(unit(state, 'p-vanguard').activationCount, 1);
  assert.equal(unit(state, 'p-vanguard').ap, 3 - SKILLS.strike.cost);
  assert.equal(unit(state, 'e-vanguard').hp, unit(state, 'e-vanguard').maxHp - SKILLS.strike.power);
  assert.equal(state.side, 'player');
  assert.deepEqual(getMoves(state, 'p-vanguard'), []);
});

test('invalid moves, same-square confirmation and retries are atomic', () => {
  const state = createGame('standard');
  for (const [actorId, to] of [
    ['p-vanguard', { x: 3, y: 3 }],
    ['p-vanguard', { x: 4, y: 1 }],
    ['p-vanguard', { x: 5, y: 3 }],
    ['p-vanguard', { x: 8, y: 6 }],
    ['e-vanguard', { x: 4, y: 3 }],
  ]) {
    const before = structuredClone(state);
    assert.equal(executeMove(state, actorId, to).ok, false);
    assert.deepEqual(state, before);
  }
  assert.ok(executeMove(state, 'p-vanguard', { x: 4, y: 3 }).ok);
  for (const actorId of ['p-vanguard', 'p-mage']) {
    const before = structuredClone(state);
    assert.equal(executeMove(state, actorId, { x: 3, y: 3 }).ok, false);
    assert.deepEqual(state, before);
  }
});

test('movement may be followed directly by ending and handing off', () => {
  const state = createGame('standard');
  assert.ok(executeMove(state, 'p-vanguard', { x: 4, y: 3 }).ok);
  const result = endAction(state, 'p-vanguard');
  assert.ok(result.ok, result.error);
  assert.equal(result.events.find(event => event.type === 'activation-end').unusedPoints, 3);
  assert.equal(result.events.some(event => event.type === 'move' || event.type === 'activation-start'), false);
  assert.equal(unit(state, 'p-vanguard').acted, true);
  assert.equal(state.activeActor, null);
  assert.equal(state.side, 'enemy');
});

test('movement applies seal and expires source protection once; later skill does neither again', () => {
  const state = createGame('standard');
  const mage = unit(state, 'p-mage');
  mage.statuses.sealed = true;
  mage.activationCount = 1;
  mage.statuses.ironwall = { sourceId: mage.id, untilActivation: 2 };
  unit(state, 'p-vanguard').statuses.guarded = { sourceId: mage.id, untilActivation: 2 };
  const movement = executeMove(state, mage.id, { x: 3, y: 2 });
  assert.ok(movement.ok, movement.error);
  assert.equal(unit(state, mage.id).ap, 2);
  assert.equal(unit(state, mage.id).sealedPenalty, 1);
  assert.equal(unit(state, mage.id).activationCount, 2);
  assert.equal(unit(state, mage.id).statuses.ironwall, undefined);
  assert.equal(unit(state, 'p-vanguard').statuses.guarded, undefined);
  assert.deepEqual(movement.events.map(event => event.type), ['activation-start', 'status-end', 'status-end', 'move']);
  const clarity = executeAction(state, { actorId: mage.id, skillId: 'clarity', targetId: mage.id });
  assert.ok(clarity.ok, clarity.error);
  assert.equal(unit(state, mage.id).ap, 3);
  assert.equal(unit(state, mage.id).activationCount, 2);
  assert.equal(clarity.events.some(event => ['activation-start', 'move', 'status-end'].includes(event.type)), false);
});

test('visible replay commits the independent move before the following skill', () => {
  const state = createGame('standard'), visible = structuredClone(state);
  const movement = executeMove(state, 'p-vanguard', { x: 4, y: 3 });
  assert.ok(movement.ok);
  for (const event of movement.events) {
    if (event.type === 'move') assert.equal(unit(visible, 'p-vanguard').x, 3);
    applyVisualEvent(visible, event, state);
  }
  for (const field of ['activeActor', 'lockedActor', 'moved', 'side', 'moveOrigin']) assert.deepEqual(visible[field], state[field]);
  assert.deepEqual(unit(visible, 'p-vanguard'), unit(state, 'p-vanguard'));
  const skill = executeAction(state, { actorId: 'p-vanguard', skillId: 'strike', targetId: 'e-vanguard' });
  assert.ok(skill.ok);
  assert.equal(skill.events.some(event => ['move', 'activation-start'].includes(event.type)), false);
  for (const event of skill.events) applyVisualEvent(visible, event, state);
  assert.deepEqual(unit(visible, 'p-vanguard'), unit(state, 'p-vanguard'));
  assert.deepEqual(unit(visible, 'e-vanguard'), unit(state, 'e-vanguard'));
  for (const field of ['activeActor', 'lockedActor', 'moved', 'side']) assert.equal(visible[field], state[field]);
});

console.log(`Immediate movement: ${checks} focused scenarios passed.`);

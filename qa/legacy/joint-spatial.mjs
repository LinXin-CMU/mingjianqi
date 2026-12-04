import assert from 'node:assert/strict';
import {
  BOARD, MOVE_RANGE, createGame, getMoves, moveUnit, undoMove, getSkillState,
  act, getPositionPreview, previewJoint, executeJoint, getPlanningState, getReactionOptions,
} from './dist/engine.js';

const unit = (state, id) => state.units.find(item => item.id === id);
const checks = [];
function check(name, test) { test(); checks.push(name); }

check('all openings have six legal independent positions and no pending response', () => {
  assert.deepEqual([BOARD.width, BOARD.height, MOVE_RANGE], [9, 7, 2]);
  assert.deepEqual(BOARD.pillars, [{ x: 4, y: 1 }, { x: 4, y: 5 }]);
  for (const mode of ['guided', 'standard', 'joint', 'dodge']) {
    const state = createGame(mode), positions = new Set();
    for (const item of state.units) {
      assert(item.x >= 0 && item.x < BOARD.width && item.y >= 0 && item.y < BOARD.height);
      assert(!BOARD.pillars.some(p => p.x === item.x && p.y === item.y));
      positions.add(item.x + ',' + item.y);
    }
    assert.equal(positions.size, 6);
    assert.equal(state.pendingReaction, null);
    assert.deepEqual(getReactionOptions(state), []);
  }
});

check('ordinary movement is two steps and undo restores position and ownership', () => {
  const state = createGame('standard');
  assert(getMoves(state, 'p-vanguard').some(p => p.x === 4 && p.y === 2));
  assert(!getMoves(state, 'p-vanguard').some(p => p.x === 6 && p.y === 3));
  assert.equal(moveUnit(state, 'p-vanguard', 6, 3).ok, false);
  assert(moveUnit(state, 'p-vanguard', 4, 2).ok);
  assert.deepEqual(state.moveOrigin, { actorId: 'p-vanguard', x: 3, y: 3 });
  assert(undoMove(state, 'p-vanguard').ok);
  assert.deepEqual([unit(state, 'p-vanguard').x, unit(state, 'p-vanguard').y], [3, 3]);
  assert.equal(state.moved, false);
  assert.equal(state.lockedActor, null);
  assert.equal(state.moveOrigin, null);
  assert(getMoves(state, 'p-mage').length > 0);
});

check('a tactic draft projects protection but requires a different ordinary actor to submit', () => {
  const state = createGame('joint');
  const guard = { actorId: 'p-healer', skillId: 'guard', targetId: 'p-vanguard' };
  const before = JSON.stringify(state);
  assert.equal(previewJoint(state, [guard]).ok, false);
  assert.equal(getPlanningState(state, [guard]).units.find(item => item.id === 'p-vanguard').statuses.guarded, 1);
  assert.equal(JSON.stringify(state), before);
  const result = executeJoint(state, [guard, { actorId: 'p-vanguard', skillId: 'heavy', targetId: 'e-vanguard' }]);
  assert(result.ok);
  assert.equal(state.resources.player, 1);
  assert.equal(unit(state, 'p-healer').acted, false);
  assert.equal(unit(state, 'p-vanguard').acted, true);
  assert.equal(unit(state, 'e-vanguard').hp, 52);
  assert.equal(state.side, 'enemy');
  assert.equal(state.pendingReaction, null);
  assert.deepEqual(result.events.map(event => event.type), ['joint-start', 'joint-step', 'guard', 'joint-step', 'damage', 'activation-end', 'joint-end']);
});

check('a later attack invalidated by the first push rejects the entire plan atomically', () => {
  const state = createGame('guided');
  const plan = [
    { actorId: 'p-vanguard', skillId: 'breach', targetId: 'e-vanguard', move: { x: 4, y: 3 } },
    { actorId: 'p-mage', skillId: 'burst', targetId: 'e-vanguard' },
  ];
  const before = JSON.stringify(state);
  assert.equal(executeJoint(state, plan).ok, false);
  assert.equal(JSON.stringify(state), before);
  plan[1].move = { x: 3, y: 2 };
  assert(executeJoint(state, plan).ok);
  assert.deepEqual([unit(state, 'e-vanguard').x, unit(state, 'e-vanguard').y], [6, 3]);
});

check('pushes cannot enter occupied cells, the pillar or the field boundary', () => {
  for (const setup of [
    state => { unit(state, 'e-mage').x = 5; unit(state, 'e-mage').y = 3; },
    state => { unit(state, 'p-vanguard').x = 7; unit(state, 'e-vanguard').x = 8; },
  ]) {
    const state = createGame('joint'); setup(state);
    const result = act(state, 'p-vanguard', 'breach', 'e-vanguard');
    assert(result.ok);
    assert(!result.events.some(event => event.type === 'displace'));
  }
  const state = createGame('joint');
  unit(state, 'p-vanguard').x = 2; unit(state, 'p-vanguard').y = 1;
  unit(state, 'e-vanguard').x = 3; unit(state, 'e-vanguard').y = 1;
  assert(act(state, 'p-vanguard', 'breach', 'e-vanguard').ok);
  assert.deepEqual([unit(state, 'e-vanguard').x, unit(state, 'e-vanguard').y], [3, 1]);
});

check('recover converts an action to limited team resources and obeys healing reduction', () => {
  const state = createGame('standard');
  unit(state, 'p-vanguard').hp = 60;
  unit(state, 'p-vanguard').statuses.breached = 1;
  state.resources.player = 0;
  assert(act(state, 'p-vanguard', 'recover', 'p-vanguard').ok);
  assert.equal(unit(state, 'p-vanguard').hp, 64);
  assert.equal(state.resources.player, 1);
  assert.equal(state.recoveryUsed.player, true);
  assert.equal(unit(state, 'p-vanguard').acted, true);
  state.side = 'player';
  assert.equal(getSkillState(state, 'p-mage', 'recover').ready, false);
});

check('recovery resets on a new round and never exceeds the two-point cap', () => {
  const state = createGame('standard');
  for (const item of state.units) item.acted = item.id !== 'p-healer';
  state.recoveryUsed.player = true;
  assert(act(state, 'p-healer', 'wait', 'p-healer').ok);
  assert.equal(state.round, 2);
  assert.equal(state.recoveryUsed.player, false);
  assert.equal(state.resources.player, 2);
});

check('sealed healers retain basic healing while cleansing remains unavailable', () => {
  const state = createGame('standard');
  unit(state, 'p-healer').statuses.sealed = true;
  unit(state, 'p-vanguard').hp = 50;
  assert.equal(getSkillState(state, 'p-healer', 'heal').ready, true);
  assert.equal(getSkillState(state, 'p-healer', 'cleanse').ready, false);
  assert(act(state, 'p-healer', 'heal', 'p-vanguard').ok);
  assert.equal(unit(state, 'p-vanguard').hp, 72);
});

check('position previews expose lost rescue and gained attack links without mutation', () => {
  const state = createGame('standard');
  unit(state, 'p-healer').y = 5;
  unit(state, 'e-vanguard').x = 6;
  const before = JSON.stringify(state);
  const current = getPositionPreview(state, 'p-vanguard', 3, 3);
  const ahead = getPositionPreview(state, 'p-vanguard', 5, 3);
  assert.equal(current.supported, true);
  assert.equal(ahead.supported, false);
  assert(ahead.attackable.includes('e-vanguard'));
  assert.equal(JSON.stringify(state), before);
});

check('a fresh DOT ticks at this round end and persists after its source dies', () => {
  const state = createGame('standard');
  for (const item of state.units) item.acted = item.id !== 'p-mage';
  assert(executeJoint(state, [{ actorId: 'p-mage', skillId: 'bolt', targetId: 'e-vanguard', move: { x: 3, y: 2 } }]).ok);
  assert.equal(unit(state, 'e-vanguard').hp, 76);
  assert.equal(unit(state, 'e-vanguard').statuses.burning.ticks, 1);
  unit(state, 'p-mage').hp = 0;
  for (const item of state.units) item.acted = item.id !== 'p-healer';
  state.side = 'player';
  assert(act(state, 'p-healer', 'wait', 'p-healer').ok);
  assert.equal(unit(state, 'e-vanguard').hp, 68);
  assert.equal(unit(state, 'e-vanguard').statuses.burning, undefined);
});

console.log(JSON.stringify({ passed: checks.length, checks }, null, 2));

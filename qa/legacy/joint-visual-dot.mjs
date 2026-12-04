import assert from 'node:assert/strict';
import * as E from './dist/engine.js';
import { applyVisualEvent } from './dist/combat-state.js';

const results = [];
const unit = (state, id) => state.units.find(value => value.id === id);
const pos = (state, id) => ({ x: unit(state, id).x, y: unit(state, id).y });
const step = (actorId, skillId, targetId = actorId, move) => ({ actorId, skillId, targetId, ...(move ? { move } : {}) });
const ok = result => { assert.equal(result.ok, true, result.error); return result; };
const play = (state, ...plan) => ok(E.executeJoint(state, plan));

// These close-range formations isolate combat rules from the game's default
// opening. Geometry tests and match simulations separately use the real map.
function combatFixture(mode = 'standard') {
  const state = E.createGame(mode);
  const positions = {
    'p-vanguard': [1, 0], 'p-mage': [0, 1], 'p-healer': [0, 2],
    'e-vanguard': [mode === 'guided' ? 2 : 3, 0], 'e-mage': [5, 1], 'e-healer': [4, 2],
  };
  for (const actor of state.units) {
    const [x, y] = positions[actor.id];
    Object.assign(actor, { x, y });
    assert(x < E.BOARD.width && y < E.BOARD.height);
    assert(!E.BOARD.pillars.some(pillar => pillar.x === x && pillar.y === y));
  }
  return state;
}
const viewOf = state => ({
  round: state.round, resources: state.resources, guardUsed: state.guardUsed,
  recoveryUsed: state.recoveryUsed, moved: state.moved, moveOrigin: state.moveOrigin,
  lockedActor: state.lockedActor, pendingReaction: state.pendingReaction,
  units: state.units.map(({ id, hp, x, y, acted, cooldowns, statuses }) => ({ id, hp, x, y, acted, cooldowns, statuses })),
  winner: state.winner,
});
function test(name, fn) {
  try { fn(); results.push({ name, ok: true }); }
  catch (error) { results.push({ name, ok: false, error: error.stack }); }
}
function waitOne(state) {
  const actor = state.units.find(value => value.side === state.side && value.hp > 0 && !value.acted);
  assert(actor);
  return play(state, step(actor.id, 'wait'));
}
function reachRound(state, round) {
  const events = [];
  let limit = 80;
  while (!state.winner && state.round < round) { assert(--limit > 0); events.push(...waitOne(state).events); }
  assert.equal(state.round, round);
  return events;
}
function replay(before, result, after, inspect = () => {}) {
  const view = structuredClone(before);
  for (const event of result.events) {
    applyVisualEvent(view, event, after);
    inspect(view, event);
  }
  assert.deepEqual(viewOf(view), viewOf(after));
  return view;
}
function burningFixture(targetId = 'p-vanguard') {
  const state = combatFixture('standard');
  Object.assign(unit(state, 'e-mage'), { x: 0, y: 0 });
  state.side = 'enemy';
  play(state, step('e-mage', 'bolt', targetId));
  return state;
}

test('Joint replay spends one fee first and reveals each actor effect and activation in order', () => {
  const state = combatFixture('standard'), before = structuredClone(state);
  const result = play(state, step('p-vanguard', 'heavy', 'e-vanguard', { x: 2, y: 0 }), step('p-mage', 'bolt', 'e-vanguard', { x: 0, y: 0 }));
  let attacks = 0, endedActors = 0;
  replay(before, result, state, (view, event) => {
    if (event.type === 'joint-start') {
      assert.equal(view.resources.player, 1);
      assert.equal(unit(view, 'e-vanguard').hp, 90);
      assert(view.units.filter(actor => actor.side === 'player').every(actor => !actor.acted));
    }
    if (event.type === 'damage') {
      attacks++;
      if (attacks === 1) {
        assert.equal(unit(view, 'e-vanguard').hp, 52);
        assert.equal(unit(view, 'p-mage').acted, false);
        assert.deepEqual(pos(view, 'p-mage'), { x: 0, y: 1 });
      }
    }
    if (event.type === 'activation-end') {
      endedActors++;
      assert.equal(unit(view, event.actorId).acted, true);
      if (endedActors === 1) assert.equal(unit(view, 'p-mage').acted, false);
    }
    assert.equal(view.round, 1);
    assert.equal(view.side, 'player', 'Visual control must not jump to the opponent midway through a group');
  });
  assert.equal(attacks, 2);
  assert.equal(endedActors, 2);
});

test('Breach impact appears before its push without consuming the displaced defender activation', () => {
  const state = combatFixture('guided'), before = structuredClone(state);
  const result = play(state, step('p-vanguard', 'breach', 'e-vanguard'));
  let sawDamage = false, sawPush = false;
  replay(before, result, state, (view, event) => {
    if (event.type === 'damage') {
      sawDamage = true;
      assert.equal(unit(view, 'e-vanguard').hp, 36);
      assert.deepEqual(pos(view, 'e-vanguard'), { x: 2, y: 0 });
    }
    if (event.type === 'displace') {
      assert(sawDamage); sawPush = true;
      assert.deepEqual(pos(view, 'e-vanguard'), { x: 3, y: 0 });
      assert.equal(unit(view, 'e-vanguard').acted, false);
    }
  });
  assert(sawDamage && sawPush);
});

test('Recovery in the final group shows its own gain before the later round regeneration', () => {
  const state = combatFixture('standard');
  for (const actor of state.units) actor.acted = !['p-vanguard', 'p-mage'].includes(actor.id);
  state.resources.player = 1;
  unit(state, 'p-vanguard').hp = 50;
  const before = structuredClone(state), result = play(state, step('p-vanguard', 'recover'), step('p-mage', 'wait'));
  let recovered = false, groupEnded = false;
  replay(before, result, state, (view, event) => {
    if (event.type === 'joint-start') assert.equal(view.resources.player, 0);
    if (event.type === 'recover') {
      recovered = true;
      assert.equal(view.round, 1);
      assert.equal(unit(view, 'p-vanguard').hp, 58);
      assert.equal(view.resources.player, 1);
      assert.equal(view.recoveryUsed.player, true);
      assert.equal(unit(view, 'p-vanguard').acted, false);
      assert.equal(unit(view, 'p-mage').acted, false);
    }
    if (event.type === 'joint-end') groupEnded = true;
    if (event.type === 'round') {
      assert(recovered && groupEnded);
      assert.equal(view.round, 2);
      assert.equal(view.resources.player, 2);
      assert.equal(view.recoveryUsed.player, false);
    }
  });
});

test('Move undo restores projected geometry and ordinary action ownership', () => {
  const state = combatFixture('standard'), before = structuredClone(state);
  const moved = ok(E.moveUnit(state, 'p-vanguard', 2, 0));
  const view = replay(before, moved, state);
  const undone = ok(E.undoMove(state, 'p-vanguard'));
  for (const event of undone.events) applyVisualEvent(view, event, state);
  assert.deepEqual(viewOf(view), viewOf(state));
  assert.deepEqual(pos(state, 'p-vanguard'), pos(before, 'p-vanguard'));
  assert.equal(state.moved, false);
  assert.equal(state.lockedActor, null);
});

test('A basic DoT hit deals its direct component immediately and exactly two later round ticks', () => {
  const state = burningFixture();
  assert.equal(unit(state, 'p-vanguard').hp, 90 - E.SKILLS.bolt.power);
  assert.deepEqual(unit(state, 'p-vanguard').statuses.burning, { sourceId: 'e-mage', power: 8, ticks: 2 });
  const first = reachRound(state, 2).filter(event => event.type === 'dot');
  assert.equal(first.length, 1);
  assert.equal(first[0].amount, 8);
  assert.equal(unit(state, 'p-vanguard').hp, 90 - E.SKILLS.bolt.power - 8);
  assert.equal(unit(state, 'p-vanguard').statuses.burning.ticks, 1);
  const second = reachRound(state, 3).filter(event => event.type === 'dot');
  assert.equal(second.length, 1);
  assert.equal(unit(state, 'p-vanguard').hp, 90 - E.SKILLS.bolt.power - 16);
  assert.equal(unit(state, 'p-vanguard').statuses.burning, undefined);
  assert.equal(reachRound(state, 4).filter(event => event.type === 'dot').length, 0);
});

test('Refreshing a DoT resets it to two remaining ticks without stacking a second copy', () => {
  const state = burningFixture();
  reachRound(state, 2);
  assert.equal(state.side, 'enemy');
  play(state, step('e-mage', 'bolt', 'p-vanguard'));
  assert.equal(unit(state, 'p-vanguard').statuses.burning.ticks, 2);
  const refreshed = reachRound(state, 3).filter(event => event.type === 'dot');
  assert.equal(refreshed.length, 1);
  assert.equal(refreshed[0].amount, 8);
  assert.equal(unit(state, 'p-vanguard').statuses.burning.ticks, 1);
});

test('Cleanse removes burning before healing, and attached DoT survives source death or loss of sight', () => {
  const cleaned = burningFixture();
  play(cleaned, step('p-healer', 'cleanse', 'p-vanguard'));
  assert.equal(unit(cleaned, 'p-vanguard').statuses.burning, undefined);
  assert.equal(reachRound(cleaned, 2).filter(event => event.type === 'dot').length, 0);
  const lingering = burningFixture();
  unit(lingering, 'e-mage').hp = 0;
  Object.assign(unit(lingering, 'p-vanguard'), { x: 8, y: 2 });
  assert.equal(E.hasLineOfSight(unit(lingering, 'e-mage'), unit(lingering, 'p-vanguard')), false);
  const ticks = reachRound(lingering, 2).filter(event => event.type === 'dot');
  assert.equal(ticks.length, 1);
  assert.equal(ticks[0].amount, 8);
  assert.equal(unit(lingering, 'p-vanguard').hp, 90 - E.SKILLS.bolt.power - 8);
});

test('DoT resolves before protection expiry, uses shield after reduction, and ignores rally or late-round damage bonuses', () => {
  const state = combatFixture('standard');
  state.round = 5;
  unit(state, 'e-mage').statuses.rallied = 5;
  unit(state, 'p-mage').statuses = { burning: { sourceId: 'e-mage', power: 8, ticks: 2 }, guarded: 5, barrier: 2, barrierExpires: 6 };
  const events = reachRound(state, 6), dot = events.find(event => event.type === 'dot');
  assert(dot);
  assert.equal(dot.rawAmount, 8);
  assert.equal(dot.absorbed, 2);
  assert.equal(dot.amount, 2, 'ceil(8 * 0.4) - 2-point shield');
  assert.equal(unit(state, 'p-mage').hp, 66);
  assert.equal(unit(state, 'p-mage').statuses.guarded, undefined);
  assert.equal(unit(state, 'p-mage').statuses.barrier, undefined);
  assert(events.findIndex(event => event.type === 'dot') < events.findIndex(event => event.type === 'status-end' && event.status === 'guarded'));
});

test('All end-of-round DoTs settle before winner selection, including when their sources die in the same tick batch', () => {
  const state = combatFixture('standard');
  for (const actor of state.units) if (!['p-vanguard', 'e-vanguard'].includes(actor.id)) actor.hp = 0;
  unit(state, 'p-vanguard').hp = 8;
  unit(state, 'e-vanguard').hp = 8;
  unit(state, 'p-vanguard').statuses.burning = { sourceId: 'e-vanguard', power: 8, ticks: 2 };
  unit(state, 'e-vanguard').statuses.burning = { sourceId: 'p-vanguard', power: 8, ticks: 2 };
  waitOne(state);
  const before = structuredClone(state), result = waitOne(state);
  assert.equal(result.events.filter(event => event.type === 'dot').length, 2);
  assert.equal(state.winner, 'draw');
  assert.equal(unit(state, 'p-vanguard').hp, 0);
  assert.equal(unit(state, 'e-vanguard').hp, 0);
  assert(result.events.findLastIndex(event => event.type === 'dot') < result.events.findIndex(event => event.type === 'end'));
  replay(before, result, state);
});

test('The visible end-of-round DoT changes health once at its event and then matches the new round state', () => {
  const state = combatFixture('standard');
  unit(state, 'p-vanguard').statuses.burning = { sourceId: 'e-mage', power: 8, ticks: 2 };
  for (let i = 0; i < 5; i++) waitOne(state);
  const before = structuredClone(state), result = waitOne(state);
  let ticks = 0;
  replay(before, result, state, (view, event) => {
    if (event.type === 'dot') {
      ticks++;
      assert.equal(unit(view, 'p-vanguard').hp, 82);
      assert.equal(view.round, 1);
      assert.equal(unit(view, 'p-vanguard').statuses.burning.ticks, 1);
    } else if (!ticks) {
      assert.equal(unit(view, 'p-vanguard').hp, 90, 'Future DoT cannot reduce HP before the tick animation');
    }
  });
  assert.equal(ticks, 1);
  assert.equal(state.round, 2);
  assert.equal(unit(state, 'p-vanguard').hp, 82);
});

console.log(JSON.stringify({ passed: results.filter(result => result.ok).length, failed: results.filter(result => !result.ok).length, results }, null, 2));
process.exitCode = results.some(result => !result.ok) ? 1 : 0;

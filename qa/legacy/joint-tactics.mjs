import assert from 'node:assert/strict';
import * as E from './dist/engine.js';

const results = [];
const unit = (state, id) => state.units.find(value => value.id === id);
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
function test(name, fn) {
  try { results.push({ name, ok: true, detail: fn() }); }
  catch (error) { results.push({ name, ok: false, error: error.stack }); }
}
function rejectWithoutMutation(state, plan) {
  const exact = JSON.stringify(state);
  assert.equal(E.executeJoint(state, plan).ok, false);
  assert.equal(JSON.stringify(state), exact, 'Rejected plans cannot clear events, spend points, move, damage, or change turns');
}
function waitOne(state) {
  const actor = state.units.find(value => value.side === state.side && value.hp > 0 && !value.acted);
  assert(actor, 'A nonterminal side must have an available ordinary actor');
  return play(state, step(actor.id, 'wait'));
}
function reachRound(state, round) {
  let remaining = 80;
  while (!state.winner && state.round < round) { assert(--remaining > 0); waitOne(state); }
  assert.equal(state.round, round);
}

test('Invalid group structure, repeated actors, wrong role ownership and wrong-side actors reject atomically', () => {
  const state = combatFixture('standard');
  for (const plan of [
    [],
    [step('p-vanguard', 'ironwall')],
    [step('p-vanguard', 'ironwall'), step('p-mage', 'barrier')],
    [step('p-vanguard', 'wait'), step('p-mage', 'wait'), step('p-healer', 'wait')],
    [step('p-vanguard', 'wait'), step('p-vanguard', 'wait')],
    [step('p-vanguard', 'ironwall'), step('p-vanguard', 'wait')],
    [step('p-healer', 'ironwall'), step('p-vanguard', 'wait')],
    [step('p-vanguard', 'ironwall', 'p-mage'), step('p-mage', 'wait')],
    [step('p-mage', 'barrier', 'p-mage', { x: 0, y: 0 }), step('p-vanguard', 'wait')],
    [step('e-vanguard', 'wait')],
  ]) rejectWithoutMutation(state, plan);
  unit(state, 'p-vanguard').hp = 0;
  rejectWithoutMutation(state, [step('p-vanguard', 'wait')]);
  state.winner = 'enemy';
  rejectWithoutMutation(state, [step('p-mage', 'wait')]);
});

test('Two distinct normal actors pay one group fee and both finish before the opponent gets control', () => {
  const state = combatFixture('standard');
  const plan = [step('p-vanguard', 'heavy', 'e-vanguard', { x: 2, y: 0 }), step('p-mage', 'bolt', 'e-vanguard', { x: 0, y: 0 })];
  const exact = JSON.stringify(state), preview = E.previewJoint(state, plan);
  assert.equal(preview.ok, true, preview.error);
  assert.equal(preview.cost, 1);
  assert.equal(JSON.stringify(state), exact, 'Preview must be pure');
  assert.equal(preview.state.side, 'player', 'Preview projects the group but does not advance control');
  const result = play(state, ...plan);
  assert.equal(state.resources.player, 1);
  assert.equal(state.resources.enemy, 2, 'No automatic reactive skill can spend enemy resources');
  assert.equal(state.side, 'enemy');
  assert.equal(state.round, 1);
  assert.equal(unit(state, 'p-vanguard').acted, true);
  assert.equal(unit(state, 'p-mage').acted, true);
  assert.equal(unit(state, 'p-healer').acted, false);
  assert(state.units.filter(actor => actor.side === 'enemy').every(actor => !actor.acted));
  assert.equal(unit(state, 'e-vanguard').hp, 90 - E.SKILLS.heavy.power - E.SKILLS.bolt.power);
  assert.equal(state.pendingReaction, null);
  assert.deepEqual(E.getReactionOptions(state), []);
  const start = result.events.findIndex(event => event.type === 'joint-start');
  const end = result.events.findIndex(event => event.type === 'joint-end');
  assert.equal(start, 0);
  assert(end > result.events.findLastIndex(event => event.type === 'activation-end'));
  assert.equal(result.events.filter(event => event.type === 'activation-end').length, 2);
  assert(!result.events.some(event => event.type === 'reaction'));
});

test('Single ordinary actions are free and a two-step group cannot fund itself with recovery', () => {
  const state = combatFixture('standard');
  state.resources.player = 0;
  rejectWithoutMutation(state, [step('p-vanguard', 'recover'), step('p-mage', 'wait')]);
  rejectWithoutMutation(state, [step('p-vanguard', 'wait'), step('p-mage', 'wait')]);
  const result = play(state, step('p-vanguard', 'wait'));
  assert.equal(state.resources.player, 0);
  assert.equal(result.events.find(event => event.type === 'joint-start').cost, 0);
  const funded = combatFixture('standard');
  funded.resources.player = 1;
  play(funded, step('p-vanguard', 'recover'), step('p-mage', 'wait'));
  assert.equal(funded.resources.player, 1, 'Upfront fee is spent before recovery returns one point');
});

test('Already-acted roles can provide a tactical step but cannot take another normal activation', () => {
  const state = combatFixture('standard');
  unit(state, 'p-healer').acted = true;
  unit(state, 'p-vanguard').hp = 50;
  rejectWithoutMutation(state, [step('p-healer', 'heal', 'p-vanguard')]);
  play(state, step('p-healer', 'firstaid', 'p-vanguard'), step('p-vanguard', 'wait'));
  assert.equal(unit(state, 'p-vanguard').hp, 64);
  assert.equal(unit(state, 'p-healer').acted, true);
  assert.equal(unit(state, 'p-vanguard').acted, true);
  assert.equal(unit(state, 'p-mage').acted, false);
  assert.equal(state.resources.player, 1, 'A tactic in a joint group is not charged a second fee');
  assert.equal(unit(state, 'p-healer').cooldowns.firstaid, 3);
});

test('Guard-before-advance works; moving out of healing range before guard rejects the entire reordered group', () => {
  const first = step('p-healer', 'guard', 'p-vanguard');
  const advance = step('p-vanguard', 'heavy', 'e-vanguard', { x: 2, y: 0 });
  const bad = combatFixture('standard');
  Object.assign(unit(bad, 'p-healer'), { x: 0, y: 3 });
  rejectWithoutMutation(bad, [advance, first]);
  assert.equal(unit(bad, 'e-vanguard').hp, 90, 'The first attack of an invalid reordered group must not leak through');
  const good = combatFixture('standard');
  Object.assign(unit(good, 'p-healer'), { x: 0, y: 3 });
  const result = play(good, first, advance);
  assert.equal(unit(good, 'p-vanguard').statuses.guarded, 1);
  assert.equal(unit(good, 'e-vanguard').hp, 52);
  assert.equal(good.resources.player, 1);
  assert(result.events.findIndex(event => event.type === 'guard') < result.events.findIndex(event => event.type === 'damage'));
});

test('A first-step push that invalidates the second shot rejects atomically, while an appropriate second move restores legality', () => {
  const state = combatFixture('guided');
  Object.assign(unit(state, 'p-mage'), { x: 0, y: 2 });
  Object.assign(unit(state, 'p-healer'), { x: 0, y: 3 });
  rejectWithoutMutation(state, [step('p-vanguard', 'breach', 'e-vanguard'), step('p-mage', 'bolt', 'e-vanguard')]);
  assert.equal(unit(state, 'e-vanguard').hp, 48);
  assert.deepEqual({ x: unit(state, 'e-vanguard').x, y: unit(state, 'e-vanguard').y }, { x: 2, y: 0 });
  const result = play(state, step('p-vanguard', 'breach', 'e-vanguard'), step('p-mage', 'bolt', 'e-vanguard', { x: 0, y: 0 }));
  assert.equal(unit(state, 'e-vanguard').hp, 48 - E.SKILLS.breach.power - E.SKILLS.bolt.power);
  assert.equal(unit(state, 'e-vanguard').x, 3);
  assert(result.events.some(event => event.type === 'displace' && event.kind === 'push'));
});

test('Ordinary attacks finish without defensive pauses and old respond calls cannot mutate the state', () => {
  const state = combatFixture('standard');
  Object.assign(unit(state, 'e-mage'), { x: 0, y: 0 });
  state.side = 'enemy';
  play(state, step('e-mage', 'burst', 'p-vanguard'));
  assert.equal(unit(state, 'p-vanguard').hp, 56);
  assert.equal(state.pendingReaction, null);
  assert.equal(state.side, 'player');
  const exact = JSON.stringify(state);
  assert.equal(E.respond(state, true).ok, false);
  assert.equal(JSON.stringify(state), exact);
  assert.deepEqual(E.getReactionOptions(state), []);
});

test('Percentage defenses select the stronger effect and shields absorb after damage reduction', () => {
  const state = combatFixture('standard');
  Object.assign(unit(state, 'e-mage'), { x: 0, y: 0 });
  unit(state, 'p-vanguard').statuses.ironwall = 1;
  play(state, step('p-healer', 'guard', 'p-vanguard'), step('p-vanguard', 'wait'));
  play(state, step('e-mage', 'burst', 'p-vanguard'));
  assert.equal(unit(state, 'p-vanguard').hp, 76);
  const shield = combatFixture('standard');
  Object.assign(unit(shield, 'e-mage'), { x: 0, y: 0 });
  play(shield, step('p-mage', 'barrier'), step('p-vanguard', 'wait'));
  play(shield, step('e-vanguard', 'wait'));
  play(shield, step('p-healer', 'guard', 'p-mage'), step('p-mage', 'wait'));
  const hit = play(shield, step('e-mage', 'burst', 'p-mage')).events.find(event => event.type === 'damage');
  assert.equal(hit.absorbed, 14);
  assert.equal(hit.amount, 0);
  assert.equal(unit(shield, 'p-mage').statuses.barrier, 4);
  reachRound(shield, 2);
  assert.equal(unit(shield, 'p-mage').statuses.barrier, 4);
  assert.equal(unit(shield, 'p-mage').statuses.guarded, undefined);
  reachRound(shield, 3);
  assert.equal(unit(shield, 'p-mage').statuses.barrier, undefined);
  assert.equal(unit(shield, 'p-mage').statuses.barrierExpires, undefined);
});

test('Rally persists through a teammate activation, adds damage once, and cannot grant its owner another normal turn', () => {
  const state = combatFixture('standard');
  play(state, step('p-vanguard', 'rally'), step('p-mage', 'wait'));
  assert.equal(unit(state, 'p-vanguard').acted, false);
  play(state, step('e-healer', 'wait'));
  const result = play(state, step('p-vanguard', 'heavy', 'e-vanguard', { x: 2, y: 0 }), step('p-healer', 'wait'));
  assert.equal(result.events.find(event => event.type === 'damage').rawAmount, 48);
  assert.equal(unit(state, 'e-vanguard').hp, 42);
  assert.equal(unit(state, 'p-vanguard').statuses.rallied, undefined);
  assert.equal(unit(state, 'p-vanguard').acted, true);
  play(state, step('e-mage', 'wait'));
  if (state.side === 'player') rejectWithoutMutation(state, [step('p-vanguard', 'strike', 'e-vanguard')]);
  reachRound(state, 2);
  assert.equal(E.previewSkill(state, 'p-vanguard', 'strike', 'e-vanguard').rawAmount, 18);
});

test('Seal preserves basic healing but blocks special healing and tactics; clarity prevents resealing until its owner acts', () => {
  const healer = combatFixture('standard');
  unit(healer, 'p-healer').statuses.sealed = true;
  unit(healer, 'p-healer').hp = 40;
  rejectWithoutMutation(healer, [step('p-healer', 'cleanse', 'p-healer')]);
  rejectWithoutMutation(healer, [step('p-healer', 'guard', 'p-vanguard'), step('p-vanguard', 'wait')]);
  play(healer, step('p-healer', 'heal', 'p-healer'));
  assert.equal(unit(healer, 'p-healer').hp, 62);
  assert.equal(unit(healer, 'p-healer').statuses.sealed, undefined);
  const mage = combatFixture('standard');
  Object.assign(unit(mage, 'e-mage'), { x: 0, y: 0 });
  unit(mage, 'p-mage').statuses.sealed = true;
  rejectWithoutMutation(mage, [step('p-mage', 'barrier'), step('p-vanguard', 'wait')]);
  play(mage, step('p-mage', 'clarity'), step('p-vanguard', 'wait'));
  assert.equal(unit(mage, 'p-mage').statuses.sealed, undefined);
  play(mage, step('e-mage', 'seal', 'p-mage'));
  assert.equal(unit(mage, 'p-mage').hp, 60);
  assert.equal(unit(mage, 'p-mage').statuses.sealed, undefined);
  assert.equal(unit(mage, 'p-mage').statuses.clarity, true);
  play(mage, step('p-mage', 'burst', 'e-mage'));
  assert.equal(unit(mage, 'p-mage').statuses.clarity, undefined);
});

test('Healing reduction and cleanse order remain distinct, and rescue checks real range and pillar visibility', () => {
  const state = combatFixture('standard');
  unit(state, 'p-vanguard').hp = 40;
  unit(state, 'p-vanguard').statuses = { breached: 1, sealed: true };
  assert.equal(E.previewSkill(state, 'p-healer', 'heal', 'p-vanguard').amount, 11);
  assert.equal(E.previewSkill(state, 'p-healer', 'cleanse', 'p-vanguard').amount, 12);
  play(state, step('p-healer', 'cleanse', 'p-vanguard'));
  assert.equal(unit(state, 'p-vanguard').hp, 52);
  assert.equal(unit(state, 'p-vanguard').statuses.breached, undefined);
  assert.equal(unit(state, 'p-vanguard').statuses.sealed, undefined);
  const blocked = combatFixture('standard');
  Object.assign(unit(blocked, 'e-healer'), { x: 7, y: 4 });
  Object.assign(unit(blocked, 'p-healer'), { x: 4, y: 0 });
  Object.assign(unit(blocked, 'p-mage'), { x: 4, y: 2, hp: 30 });
  rejectWithoutMutation(blocked, [step('p-healer', 'firstaid', 'p-mage'), step('p-vanguard', 'wait')]);
  const full = combatFixture('standard');
  rejectWithoutMutation(full, [step('p-healer', 'firstaid', 'p-mage'), step('p-vanguard', 'wait')]);
});

test('Cooldowns, one recovery per team per round, and shared resource cap survive group boundaries', () => {
  const state = combatFixture('guided');
  state.resources.player = 0;
  unit(state, 'p-mage').hp = 40;
  play(state, step('p-mage', 'recover'));
  assert.equal(state.resources.player, 1);
  assert.equal(unit(state, 'p-mage').hp, 48);
  play(state, step('e-healer', 'wait'));
  rejectWithoutMutation(state, [step('p-vanguard', 'recover')]);
  play(state, step('p-vanguard', 'heavy', 'e-vanguard'));
  assert.equal(unit(state, 'p-vanguard').cooldowns.heavy, 3);
  reachRound(state, 2);
  assert.equal(state.recoveryUsed.player, false);
  assert.equal(state.resources.player, 2);
  waitOne(state);
  assert.equal(E.getSkillState(state, 'p-vanguard', 'heavy').ready, false);
  reachRound(state, 3);
  assert.equal(E.getSkillState(state, 'p-vanguard', 'heavy').ready, true);
  assert.equal(state.resources.player, 2);
});

test('A terminal first step skips later effects and activations while retaining the upfront group fee', () => {
  const state = combatFixture('guided');
  unit(state, 'e-vanguard').hp = 5;
  unit(state, 'e-mage').hp = 0;
  unit(state, 'e-healer').hp = 0;
  const result = play(state, step('p-vanguard', 'strike', 'e-vanguard'), step('p-mage', 'burst', 'e-vanguard'));
  assert.equal(state.winner, 'player');
  assert.equal(state.resources.player, 1);
  assert.equal(unit(state, 'p-vanguard').acted, true);
  assert.equal(unit(state, 'p-mage').acted, false);
  assert.equal(unit(state, 'p-mage').cooldowns.burst, undefined);
  assert.equal(result.events.filter(event => event.type === 'damage').length, 1);
  assert.equal(result.events.filter(event => event.type === 'activation-end').length, 1);
  assert(result.events.findIndex(event => event.type === 'joint-end') < result.events.findIndex(event => event.type === 'end'));
  rejectWithoutMutation(state, [step('p-healer', 'wait')]);
});

console.log(JSON.stringify({ passed: results.filter(result => result.ok).length, failed: results.filter(result => !result.ok).length, results }, null, 2));
process.exitCode = results.some(result => !result.ok) ? 1 : 0;

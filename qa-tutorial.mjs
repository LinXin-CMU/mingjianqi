import assert from 'node:assert/strict';
import {
  createTutorialGame, getTutorialView, validateTutorialIntent,
  executeTutorialIntent, stepTutorialOpponent, advanceTutorial,
} from './dist/tutorial-engine.js';
import {
  createClockGame, getClockActionState, getClockSkillState,
  getClockMoves, executeClockAction, executeClockMove, waitClockActor,
} from './dist/clock-engine.js';
import { getTutorialPlaybackPause } from './dist/tutorial-playback.js';

const playerId = 'p-zixia';
const opponentId = 'e-bingxin';
const unit = (state, id = playerId) => state.units.find(value => value.id === id);
const move = (state, to) => executeTutorialIntent(state, { type: 'move', actorId: playerId, to });
const cast = (state, skillId) => executeTutorialIntent(state, { type: 'skill', actorId: playerId, skillId, targetId: opponentId });
const wait = state => executeTutorialIntent(state, { type: 'wait', actorId: playerId });
const expectOK = result => { assert.equal(result.ok, true, result.error); return result; };
const firstTurn = () => { const state = advanceTutorial(createTutorialGame()); assert.ok(state); return state; };
function secondTurn(destination) {
  const state = firstTurn();
  if (destination) expectOK(move(state, destination));
  expectOK(cast(state, 'zixia_liangyi'));
  expectOK(stepTutorialOpponent(state));
  return state;
}
function assertRejected(state, intent) {
  const before = structuredClone(state);
  assert.equal(validateTutorialIntent(state, intent).ok, false);
  assert.deepEqual(state, before, 'validation must not change the fight');
  assert.equal(executeTutorialIntent(state, intent).ok, false);
  assert.deepEqual(state, before, 'rejected commands must not change the fight');
}
let passed = 0;
function test(name, run) { run(); passed++; console.log('PASS', name); }

test('introduction shows a single untalented character and cannot start combat until continued', () => {
  const state = createTutorialGame(), before = structuredClone(state);
  const view = getTutorialView(state);
  assert.equal(state.mode, 'standard');
  assert.equal(state.pve, undefined);
  assert.equal(state.controlledId, playerId);
  assert.deepEqual(state.units.map(value => value.id).sort(), [opponentId, playerId]);
  assert.ok(state.units.every(value => !value.talents));
  assert.ok(!state.talentsEnabled);
  assert.deepEqual([unit(state).x, unit(state).y], [2, 3]);
  assert.deepEqual([unit(state, opponentId).x, unit(state, opponentId).y], [4, 3]);
  assert.equal(state.tick, 0);
  assert.equal(unit(state, opponentId).readyAt, 1);
  assert.equal(view.index, 0);
  assert.equal(view.total, 4);
  assert.ok(view.title && view.instruction);
  assert.deepEqual(state, before);
  assertRejected(state, { type: 'move', actorId: playerId, to: { x: 3, y: 3 } });
  assertRejected(state, { type: 'skill', actorId: playerId, skillId: 'zixia_liangyi', targetId: opponentId });
  assertRejected(state, { type: 'wait', actorId: playerId });
  assert.equal(stepTutorialOpponent(state).ok, false);
  assert.deepEqual(state, before);
  const next = advanceTutorial(state);
  assert.ok(next);
  assert.equal(getTutorialView(next).index, 1);
  assert.equal(next.tick, 0);
  assert.deepEqual(state, before, 'continuing must preserve the introduction checkpoint');
  unit(next).hp--;
  assert.equal(unit(state).hp, unit(before).hp, 'the continued fight must be an independent clone');
});

test('all first-turn legal movement destinations remain playable and movement is optional', () => {
  const opening = firstTurn();
  const destinations = getClockMoves(opening, playerId).filter(point => point.distance > 0);
  assert.ok(destinations.length > 1);
  for (const destination of [null, ...destinations]) {
    const state = firstTurn(), tick = state.tick, actions = state.actions;
    if (destination) {
      const result = expectOK(move(state, destination));
      assert.deepEqual([unit(state).x, unit(state).y], [destination.x, destination.y]);
      assert.equal(state.tick, tick);
      assert.equal(state.actions, actions);
      assert.equal(state.activeActor, playerId);
      assert.equal(state.moved, true);
      assert.equal(getClockActionState(state, playerId).canMove, false);
      const event = result.events.find(value => value.type === 'move');
      assert.deepEqual([unit(event.snapshot).x, unit(event.snapshot).y], [destination.x, destination.y]);
      assert.equal(result.events.some(value => value.type === 'time'), false);
      assertRejected(state, { type: 'move', actorId: playerId, to: { x: 2, y: 3 } });
    }
    expectOK(cast(state, 'zixia_liangyi'));
    assert.equal(getTutorialView(state).index, 2);
    assert.equal(state.tick, 1);
    assert.equal(state.side, 'enemy');
    assert.equal(unit(state).readyAt, 3);
    assert.equal(unit(state).cooldowns.zixia_liangyi, 6);
    assert.equal(state.activeActor, null);
    assert.equal(state.moved, false);
  }
});

test('first attack exposes real tick-zero damage and tick-one opponent timing', () => {
  const state = firstTurn(), targetHp = unit(state, opponentId).hp;
  const result = expectOK(cast(state, 'zixia_liangyi'));
  const skill = result.events.find(event => event.type === 'skill');
  assert.equal(skill.actorId, playerId);
  assert.equal(skill.targetId, opponentId);
  assert.equal(skill.tick, 0);
  assert.equal(skill.cost, 3);
  assert.equal(skill.nextReadyAt, 3);
  assert.equal(skill.cooldownReadyAt, 6);
  assert.equal(unit(skill.snapshot, opponentId).hp, targetHp, 'announcement cannot display future damage');
  const damage = result.events.find(event => event.type === 'damage');
  assert.equal(damage.tick, 0);
  assert.equal(damage.amount, 44);
  assert.equal(unit(damage.snapshot, opponentId).hp, targetHp - 44);
  const time = result.events.find(event => event.type === 'time');
  assert.equal(time.tick, 1);
  assert.equal(time.snapshot.tick, 1);
  assert.equal(unit(time.snapshot).readyAt, 3);
  assert.equal(unit(time.snapshot).cooldowns.zixia_liangyi, 6);
  assert.equal(getClockActionState(state, playerId).ready, false);
  assert.equal(getClockSkillState(state, playerId, 'zixia_liangyi').remaining, 5);
  assert.equal(advanceTutorial(state), null, 'watch phase advances through actual combat events');
});

test('opponent attacks at tick one and real tick-two/tick-three snapshots distinguish recovery from cooldown', () => {
  const state = firstTurn();
  expectOK(cast(state, 'zixia_liangyi'));
  const playerHp = unit(state).hp;
  const result = expectOK(stepTutorialOpponent(state));
  const skill = result.events.find(event => event.type === 'skill');
  assert.equal(skill.skillId, 'bingxin_jianqi');
  assert.equal(skill.actorId, opponentId);
  assert.equal(skill.targetId, playerId);
  assert.equal(skill.tick, 1);
  assert.equal(skill.nextReadyAt, 3);
  assert.equal(unit(skill.snapshot).hp, playerHp);
  const damage = result.events.find(event => event.type === 'damage');
  assert.equal(damage.tick, 1);
  assert.equal(damage.amount, 26);
  assert.equal(unit(damage.snapshot).hp, playerHp - 26);
  const times = result.events.filter(event => event.type === 'time');
  assert.deepEqual(times.map(event => event.tick), [2, 3]);
  const atTwo = times[0].snapshot;
  assert.equal(unit(atTwo).readyAt, 3);
  assert.equal(getClockActionState(atTwo, playerId).ready, false);
  assert.equal(getClockSkillState(atTwo, playerId, 'zixia_liangyi').remaining, 4);
  const atThree = times[1].snapshot;
  assert.equal(atThree.tick, 3);
  assert.equal(unit(atThree).readyAt, 3);
  assert.equal(unit(atThree, opponentId).readyAt, 3);
  assert.equal(state.tick, 3);
  assert.equal(state.side, 'player', 'both recover together; player follows the opponent in ordinary PvP order');
  assert.equal(getTutorialView(state).index, 3);
  assert.equal(getClockActionState(state, playerId).ready, true);
  assert.equal(getClockSkillState(state, playerId, 'zixia_liangyi').remaining, 3);
  assert.equal(getClockSkillState(state, playerId, 'zixia_liangyi').ready, false);
  assert.equal(getClockSkillState(state, playerId, 'zixia_sixiang').ready, true);
  assert.equal(unit(state).hp, playerHp - 26);
  assertRejected(state, { type: 'skill', actorId: playerId, skillId: 'zixia_liangyi', targetId: opponentId });
});

test('second-turn movement only offers continuable positions and still permits exactly one move', () => {
  const state = secondTurn({ x: 0, y: 3 });
  assertRejected(state, { type: 'move', actorId: playerId, to: { x: 0, y: 1 } });
  const legal = getClockMoves(state, playerId).filter(point => point.distance > 0);
  let playable = 0;
  for (const destination of legal) {
    const copy = structuredClone(state);
    const intent = { type: 'move', actorId: playerId, to: destination };
    if (!validateTutorialIntent(copy, intent).ok) {
      assertRejected(copy, intent);
      continue;
    }
    playable++;
    expectOK(move(copy, destination));
    assert.equal(copy.tick, 3);
    assert.equal(getClockActionState(copy, playerId).canMove, false);
    expectOK(cast(copy, 'zixia_sixiang'));
    assert.equal(getTutorialView(copy).phase, 'passed');
  }
  assert.ok(playable > 0, 'at least one guided movement must remain available');
});

test('second attack completes the continuous lesson without killing either unit or allowing more AI', () => {
  for (const destination of [null, { x: 3, y: 2 }]) {
    const state = secondTurn(destination);
    const targetHp = unit(state, opponentId).hp;
    const result = expectOK(cast(state, 'zixia_sixiang'));
    const skill = result.events.find(event => event.type === 'skill');
    assert.equal(skill.tick, 3);
    assert.equal(skill.cost, 2);
    assert.equal(skill.nextReadyAt, 5);
    assert.equal(unit(state, opponentId).hp, targetHp - 24);
    assert.ok(state.units.every(value => value.hp > 0));
    assert.equal(state.winner, null);
    assert.equal(getTutorialView(state).phase, 'passed');
    assert.equal(advanceTutorial(state), null);
    const before = structuredClone(state);
    assert.equal(stepTutorialOpponent(state).ok, false);
    assert.equal(wait(state).ok, false);
    assert.equal(cast(state, 'zixia_sixiang').ok, false);
    assert.deepEqual(state, before, 'completing the lesson stops the otherwise ready opponent');
  }
});

test('wrong targets, actors, skills, waits and out-of-order actions never alter tutorial state', () => {
  const factories = [firstTurn, () => { const state = firstTurn(); expectOK(cast(state, 'zixia_liangyi')); return state; }, secondTurn];
  for (const factory of factories) {
    const state = factory();
    for (const intent of [
      null,
      { type: 'unknown', actorId: playerId },
      { type: 'move', actorId: opponentId, to: { x: 3, y: 3 } },
      { type: 'move', actorId: playerId, to: { x: NaN, y: 3 } },
      { type: 'move', actorId: playerId, to: { x: 40, y: 3 } },
      { type: 'skill', actorId: opponentId, skillId: 'bingxin_jianqi', targetId: playerId },
      { type: 'skill', actorId: playerId, skillId: 'zixia_sixiang', targetId: playerId },
      { type: 'skill', actorId: playerId, skillId: 'zixia_zhenshanhe', targetPoint: { x: 3, y: 3 } },
      { type: 'wait', actorId: playerId },
    ]) assertRejected(state, intent);
    assert.equal(advanceTutorial(state), null);
  }
  assertRejected(firstTurn(), { type: 'skill', actorId: playerId, skillId: 'zixia_sixiang', targetId: opponentId });
  const watching = firstTurn();
  expectOK(cast(watching, 'zixia_liangyi'));
  assertRejected(watching, { type: 'skill', actorId: playerId, skillId: 'zixia_liangyi', targetId: opponentId });
  for (const state of [createTutorialGame(), firstTurn(), secondTurn()]) {
    const before = structuredClone(state);
    assert.equal(stepTutorialOpponent(state).ok, false);
    assert.deepEqual(state, before);
  }
});

test('restart creates a clean introduction, and tutorial wrappers do not affect ordinary PvP or PvE', () => {
  const completed = secondTurn();
  expectOK(cast(completed, 'zixia_sixiang'));
  const fresh = createTutorialGame();
  assert.equal(getTutorialView(fresh).index, 0);
  assert.equal(fresh.tick, 0);
  assert.equal(fresh.winner, null);
  assert.ok(fresh.units.every(value => value.hp === value.maxHp));
  assert.deepEqual(unit(fresh).cooldowns, {});
  assert.deepEqual(unit(fresh).statuses, {});
  for (const mode of ['standard', 'pve']) {
    const state = mode === 'standard' ? createClockGame(mode) : createClockGame(mode, { playerRole: 'zixia', seed: 1 });
    const before = structuredClone(state);
    assert.equal(state.tutorial, undefined);
    assert.equal(getTutorialView(state), null);
    assert.equal(advanceTutorial(state), null);
    assert.equal(stepTutorialOpponent(state).ok, false);
    assert.equal(executeTutorialIntent(state, { type: 'wait', actorId: state.controlledId || 'p-vanguard' }).ok, false);
    assert.deepEqual(state, before);
    if (mode === 'standard') {
      assert.equal(state.units.length, 6);
      expectOK(executeClockMove(state, 'p-vanguard', { x: 4, y: 3 }));
      expectOK(waitClockActor(state, 'p-vanguard'));
      assert.equal(unit(state, 'p-vanguard').readyAt, 2);
    } else {
      assert.equal(state.units.filter(value => value.side === 'player').length, 3);
      expectOK(executeClockAction(state, { actorId: playerId, skillId: 'zixia_sixiang', targetId: 'e-censhang' }));
      assert.equal(unit(state).readyAt, 2);
    }
  }
});

test('teaching pauses read real recovery and cooldown values at each visible clock boundary', () => {
  const state = firstTurn(), beforeAttack = structuredClone(state);
  const attack = expectOK(cast(state, 'zixia_liangyi'));
  const beforeWatch = structuredClone(state);
  const response = expectOK(stepTutorialOpponent(state));
  const untouchedAttack = structuredClone(attack), untouchedResponse = structuredClone(response);
  const attackPauses = attack.events.map(event => getTutorialPlaybackPause(beforeAttack, event)).filter(Boolean);
  assert.deepEqual(attackPauses.map(pause => [pause.key, pause.tick, pause.remaining, pause.cooldown]), [
    ['recovery-start', 0, 3, 6],
  ]);
  const responsePauses = response.events.map(event => getTutorialPlaybackPause(beforeWatch, event)).filter(Boolean);
  assert.deepEqual(responsePauses.map(pause => [pause.key, pause.tick, pause.remaining, pause.cooldown]), [
    ['opponent-acted', 1, 2, 5],
    ['recovery-one', 2, 1, 4],
    ['recovery-ready', 3, 0, 3],
  ]);
  const timeThree = response.events.find(event => event.type === 'time' && event.tick === 3);
  assert.ok(timeThree);
  assert.equal(getTutorialPlaybackPause(beforeWatch, timeThree), null, 'T3 must first settle whose turn it is');
  const playerTurn = response.events.find(event => event.type === 'turn' && event.side === 'player' && event.tick === 3);
  assert.ok(playerTurn);
  assert.equal(getTutorialPlaybackPause(beforeWatch, { ...playerTurn, side: 'enemy' }), null);
  assert.deepEqual(attack, untouchedAttack);
  assert.deepEqual(response, untouchedResponse);
  assert.deepEqual(beforeAttack, firstTurn());
  assert.equal(beforeWatch.tick, 1);
  assert.equal(beforeWatch.tutorial.stage, 'watch');
});

test('movement, second attacks and ordinary games never trigger a tutorial playback pause', () => {
  const moving = firstTurn(), beforeMove = structuredClone(moving);
  const movement = expectOK(move(moving, { x: 3, y: 3 }));
  assert.ok(movement.events.length);
  assert.ok(movement.events.every(event => getTutorialPlaybackPause(beforeMove, event) === null));
  const state = secondTurn(), beforeSecond = structuredClone(state);
  const attack = expectOK(cast(state, 'zixia_sixiang'));
  assert.ok(attack.events.every(event => getTutorialPlaybackPause(beforeSecond, event) === null));
  const event = attack.events.find(value => value.type === 'damage');
  assert.equal(getTutorialPlaybackPause(null, event), null);
  assert.equal(getTutorialPlaybackPause(createClockGame('standard'), event), null);
  assert.equal(getTutorialPlaybackPause(createClockGame('pve'), event), null);
  assert.equal(getTutorialPlaybackPause(beforeSecond, null), null);
  assert.equal(getTutorialPlaybackPause(beforeSecond, { type: 'damage' }), null);
});

console.log(`Tutorial QA: ${passed} groups passed.`);

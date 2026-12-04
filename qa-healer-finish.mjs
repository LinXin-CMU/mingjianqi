import assert from 'node:assert/strict';
import { CLOCK_ROLES, CLOCK_SKILLS, createClockGame, executeClockAction,
  getClockActionState, waitClockActor, aiClockStep } from './dist/clock-engine.js';

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('PASS', name); };
const unit = (s, id) => s.units.find(u => u.id === id);
const other = side => side === 'player' ? 'enemy' : 'player';
const id = (side, role) => `${side === 'player' ? 'p' : 'e'}-${role}`;
const game = (playerLineup = ['aoxue', 'lijing', 'yunchang'], enemyLineup = playerLineup) =>
  createClockGame('standard', { playerLineup, enemyLineup });
const remove = u => Object.assign(u, { hp: 0, eliminated: true, statuses: {} });
function activate(s, actorId, tick = s.tick) {
  s.tick = tick; s.side = unit(s, actorId).side; s.activeActor = null; s.moved = false;
  unit(s, actorId).readyAt = tick;
}
function pair(s, actorId, targetId) {
  Object.assign(unit(s, actorId), { x: 3, y: 3 });
  Object.assign(unit(s, targetId), { x: 4, y: 3, hp: 1 });
  activate(s, actorId);
}
function cast(s, actorId, skillId, targetId = actorId) {
  const result = executeClockAction(s, { actorId, skillId, targetId });
  assert.ok(result.ok, result.error); return result;
}
function expectEnd(s, result, winner, reason, tick) {
  assert.ok(result.ok, result.error);
  assert.equal(s.winner, winner); assert.equal(s.endReason, reason); assert.equal(s.tick, tick);
  assert.equal(s.activeActor, null); assert.equal(s.moved, false);
  assert.equal(result.events.filter(e => e.type === 'end').length, 1);
  const end = result.events.at(-1);
  assert.equal(end.type, 'end'); assert.equal(end.winner, winner); assert.equal(end.reason, reason);
  assert.equal(end.tick, tick); assert.equal(end.snapshot.winner, winner); assert.equal(end.snapshot.endReason, reason);
  for (const event of result.events.slice(0, -1)) assert.equal(event.snapshot.winner, null, 'finish the whole effect before declaring a winner');
}
function expectNoAdvance(result) {
  assert.equal(result.events.some(e => e.type === 'time' || e.type === 'turn'), false);
}

test('either side loses immediately with only Li Jing, Yun Chang, or both healers surviving', () => {
  for (const losingSide of ['player', 'enemy']) for (const survivors of [['lijing'], ['yunchang'], ['lijing', 'yunchang']]) {
    const s = game(), winningSide = other(losingSide);
    for (const u of s.units.filter(u => u.side === losingSide && u.kind === 'healer' && !survivors.includes(u.role))) remove(u);
    const actorId = id(winningSide, 'aoxue'), targetId = id(losingSide, 'aoxue');
    pair(s, actorId, targetId);
    const result = cast(s, actorId, 'aoxue_chuanyun', targetId);
    expectEnd(s, result, winningSide, 'healers_only', 0); expectNoAdvance(result);
    assert.deepEqual(s.units.filter(u => u.side === losingSide && u.hp > 0).map(u => u.role), survivors);
    assert.equal(result.events.filter(e => e.type === 'death').length, 1);
    const finished = structuredClone(s);
    assert.equal(getClockActionState(s, id(losingSide, survivors[0])).ready, false);
    assert.equal(waitClockActor(s, id(losingSide, survivors[0])).ok, false);
    assert.equal(aiClockStep(s).ok, false); assert.deepEqual(s, finished, 'ended games reject further actions without changing state');
  }
});

test('legacy healer roles count as healers even with an attack skill and a missing cached kind', () => {
  const s = createClockGame('guided');
  assert.ok(CLOCK_ROLES.healer.skills.some(skillId => CLOCK_SKILLS[skillId].type === 'attack'));
  remove(unit(s, 'e-mage')); delete unit(s, 'e-healer').kind;
  pair(s, 'p-vanguard', 'e-vanguard');
  const result = cast(s, 'p-vanguard', 'strike', 'e-vanguard');
  expectEnd(s, result, 'player', 'healers_only', 0); expectNoAdvance(result);
  assert.ok(unit(s, 'e-healer').hp > 0);
});

test('one surviving non-healer on either side keeps the game running', () => {
  for (const losingSide of ['player', 'enemy']) {
    const s = game(['aoxue', 'zixia', 'lijing']), actorId = id(other(losingSide), 'aoxue'), targetId = id(losingSide, 'aoxue');
    pair(s, actorId, targetId);
    const result = cast(s, actorId, 'aoxue_chuanyun', targetId);
    assert.equal(unit(s, targetId).hp, 0); assert.ok(unit(s, id(losingSide, 'zixia')).hp > 0);
    assert.equal(s.winner, null); assert.equal(s.endReason, undefined);
    assert.equal(result.events.some(e => e.type === 'end'), false);
  }
});

test('a future lethal DOT cannot postpone a healer-only finish or change the winner', () => {
  const s = game(), actorId = 'p-aoxue', targetId = 'e-aoxue';
  pair(s, actorId, targetId); activate(s, actorId, 7);
  unit(s, actorId).hp = 1;
  const dot = { sourceId: targetId, power: 100, ticks: 1, nextTick: 8 };
  unit(s, actorId).statuses.burning = { ...dot };
  const result = cast(s, actorId, 'aoxue_chuanyun', targetId);
  expectEnd(s, result, 'player', 'healers_only', 7); expectNoAdvance(result);
  assert.equal(unit(s, actorId).hp, 1); assert.deepEqual(unit(s, actorId).statuses.burning, dot);
  assert.equal(result.events.some(e => e.type === 'dot'), false);
});

test('one full DOT batch decides healer draws and team wipes independently of unit order', () => {
  const outcomes = [
    { remainingHealers: ['player', 'enemy'], winner: 'draw', reason: 'healers_only' },
    { remainingHealers: ['player'], winner: 'player', reason: 'elimination' },
    { remainingHealers: ['enemy'], winner: 'enemy', reason: 'elimination' },
    { remainingHealers: [], winner: 'draw', reason: 'elimination' },
  ];
  for (const { remainingHealers, winner, reason } of outcomes) for (const reversed of [false, true]) {
    const s = game(['huajian', 'lijing', 'yunchang']);
    for (const u of s.units) u.readyAt = 90;
    activate(s, 'p-lijing', 1);
    const targets = s.units.filter(u => u.kind !== 'healer' || !remainingHealers.includes(u.side));
    for (const u of targets) {
      u.hp = 10;
      u.statuses.shangyang = { sourceId: id(other(u.side), 'huajian'), skillId: 'huajian_shangyang', power: 10, ticks: 1, nextTick: 2 };
    }
    if (reversed) s.units.reverse();
    const result = waitClockActor(s, 'p-lijing');
    expectEnd(s, result, winner, reason, 2);
    assert.equal(result.events.filter(e => e.type === 'dot').length, targets.length);
    assert.equal(result.events.filter(e => e.type === 'death').length, targets.length);
    assert.ok(targets.every(u => u.hp === 0 && u.eliminated));
    assert.deepEqual([...new Set(s.units.filter(u => u.hp > 0).map(u => u.side))].sort(), [...remainingHealers].sort());
    assert.equal(result.events.some(e => e.type === 'turn'), false);
  }
});

test('a strike and its reflection both resolve before a healer-only draw', () => {
  for (const actorSide of ['player', 'enemy']) {
    const s = game(['yijin', 'lijing', 'yunchang']);
    const actorId = id(actorSide, 'yijin'), targetId = id(other(actorSide), 'yijin');
    pair(s, actorId, targetId); unit(s, actorId).hp = 1;
    unit(s, targetId).statuses.reflecting = { sourceId: targetId, power: 25, reflect: 50, expiresAt: 4 };
    const result = cast(s, actorId, 'yijin_pudu', targetId);
    expectEnd(s, result, 'draw', 'healers_only', 0); expectNoAdvance(result);
    assert.equal(unit(s, actorId).hp, 0); assert.equal(unit(s, targetId).hp, 0);
    assert.equal(result.events.filter(e => e.type === 'damage').length, 2);
    assert.equal(result.events.filter(e => e.reflected).length, 1);
    assert.equal(result.events.filter(e => e.type === 'death').length, 2);
  }
});

test('an explosion finishes its healer targets after defeating the last non-healer', () => {
  const s = game(['taixu', 'zixia', 'lijing'], ['aoxue', 'lijing', 'yunchang']);
  for (const [targetId, y] of [['e-aoxue', 3], ['e-lijing', 2], ['e-yunchang', 4]]) Object.assign(unit(s, targetId), { x: 4, y, hp: 1 });
  cast(s, 'p-taixu', 'taixu_shengtaiji'); activate(s, 'p-taixu');
  const result = cast(s, 'p-taixu', 'taixu_renjian');
  expectEnd(s, result, 'player', 'elimination', 0); expectNoAdvance(result);
  assert.deepEqual(result.events.filter(e => e.type === 'death').map(e => e.targetId), ['e-aoxue', 'e-lijing', 'e-yunchang']);
  assert.equal(result.events.filter(e => e.type === 'damage').length, 3);
});

console.log(`Healer-only finish: ${passed} checks passed.`);

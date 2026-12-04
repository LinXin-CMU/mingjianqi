import assert from 'node:assert/strict';
import { createGame, executeAction, endAction, SKILLS } from './dist/engine.js';
import { applyVisualEvent } from './dist/combat-state.js';

const results = [];
function test(name, run) { try { results.push({ name, ok: true, detail: run() }); } catch (error) { results.push({ name, ok: false, error: error.stack }); } }
const DOT_POWER = SKILLS.bolt.dotPower, DOT_TICKS = SKILLS.bolt.dotTicks;
const unit = (s, id) => s.units.find(u => u.id === id);
const ok = r => { assert.equal(r.ok, true, r.error); return r; };
const cast = (s, actorId, skillId, targetId) => ok(executeAction(s, { actorId, skillId, targetId }));
const visible = s => ({ round: s.round, winner: s.winner, activeActor: s.activeActor, lockedActor: s.lockedActor,
  units: s.units.map(({ id, hp, x, y, ap, acted, activationCount, sealedPenalty, cooldowns, statuses }) =>
    ({ id, hp, x, y, ap, acted, activationCount, sealedPenalty, cooldowns, statuses })) });
function replay(before, after, events) {
  const view = structuredClone(before);
  for (const event of events) {
    const hpBefore = new Map(view.units.map(u => [u.id, u.hp]));
    applyVisualEvent(view, event, after);
    if (event.type === 'dot' || event.type === 'damage') assert.equal(unit(view, event.targetId).hp, Math.max(0, hpBefore.get(event.targetId) - event.amount));
    else if (!['heal', 'effect', 'death'].includes(event.type)) for (const u of view.units) assert.equal(u.hp, hpBefore.get(u.id), `${event.type} leaked future HP`);
  }
  assert.deepEqual(visible(view), visible(after), 'sequential events must reconstruct all visible unit state');
}
function pass(s, id = s.activeActor || s.units.find(u => u.side === s.side && u.hp > 0 && !u.acted)?.id) {
  const before = structuredClone(s), r = ok(endAction(s, id)); replay(before, s, r.events); return r;
}
function finishRound(s) {
  const round = s.round, events = [];
  for (let i = 0; i < 8 && !s.winner && s.round === round; i++) events.push(...pass(s).events);
  assert.ok(s.winner || s.round === round + 1);
  return events;
}
function burned() {
  const s = createGame('standard'); s.side = 'enemy';
  Object.assign(unit(s, 'e-mage'), { x: 5, y: 2 });
  const before = structuredClone(s), r = cast(s, 'e-mage', 'bolt', 'p-mage'); replay(before, s, r.events);
  pass(s, 'e-mage'); return s;
}
function lastActor(s, id) {
  for (const u of s.units) u.acted = u.id !== id;
  s.side = unit(s, id).side; s.activeActor = null; s.lockedActor = null;
}

test('Direct damage is immediate and exactly two DOT ticks occur at consecutive round ends', () => {
  const s = burned(), initial = unit(s, 'p-mage').maxHp;
  assert.equal(unit(s, 'p-mage').hp, initial - SKILLS.bolt.power);
  assert.deepEqual(unit(s, 'p-mage').statuses.burning, { sourceId: 'e-mage', power: DOT_POWER, ticks: DOT_TICKS });
  const first = finishRound(s).filter(e => e.type === 'dot');
  assert.equal(first.length, 1); assert.equal(first[0].amount, DOT_POWER); assert.equal(first[0].remainingTicks, 1);
  assert.equal(unit(s, 'p-mage').hp, initial - SKILLS.bolt.power - DOT_POWER);
  const second = finishRound(s).filter(e => e.type === 'dot');
  assert.equal(second.length, 1); assert.equal(second[0].amount, DOT_POWER); assert.equal(second[0].remainingTicks, 0);
  assert.ok(!unit(s, 'p-mage').statuses.burning);
  assert.equal(finishRound(s).filter(e => e.type === 'dot').length, 0);
  assert.equal(unit(s, 'p-mage').hp, initial - SKILLS.bolt.power - DOT_POWER * DOT_TICKS);
});

test('Reapplication refreshes two remaining ticks without stacking or instant extra damage', () => {
  const s = burned(); finishRound(s);
  assert.equal(unit(s, 'p-mage').statuses.burning.ticks, 1);
  const hp = unit(s, 'p-mage').hp;
  const r = cast(s, 'e-mage', 'bolt', 'p-mage');
  assert.equal(unit(s, 'p-mage').hp, hp - SKILLS.bolt.power);
  assert.equal(unit(s, 'p-mage').statuses.burning.ticks, 2);
  assert.equal(r.events.filter(e => e.type === 'dot').length, 0);
  pass(s, 'e-mage');
  assert.equal(finishRound(s).filter(e => e.type === 'dot').length, 1);
  assert.equal(finishRound(s).filter(e => e.type === 'dot').length, 1);
  assert.equal(finishRound(s).filter(e => e.type === 'dot').length, 0);
});

test('Cleanse removes seal, healing reduction and DOT before healing', () => {
  const s = createGame('standard'), target = unit(s, 'p-vanguard');
  target.hp = 30; target.statuses = { sealed: true, breached: 1, burning: { sourceId: 'e-mage', power: DOT_POWER, ticks: DOT_TICKS } };
  const before = structuredClone(s), r = cast(s, 'p-healer', 'cleanse', target.id); replay(before, s, r.events);
  assert.equal(unit(s, target.id).hp, 30 + SKILLS.cleanse.power);
  assert.deepEqual(unit(s, target.id).statuses, {});
  assert.deepEqual(new Set(r.events.find(e => e.type === 'heal').removedStatuses), new Set(['sealed', 'breached', 'burning']));
  assert.equal(finishRound(s).filter(e => e.type === 'dot').length, 0);
});

test('Basic healing and one-fee first aid still respect current-round healing reduction', () => {
  for (const skillId of ['heal', 'firstaid']) {
    const s = createGame('standard'), target = unit(s, 'p-vanguard');
    target.hp = 30; target.statuses.breached = s.round;
    cast(s, 'p-healer', skillId, target.id);
    assert.equal(unit(s, target.id).hp, 30 + Math.ceil(SKILLS[skillId].power / 2));
    assert.equal(unit(s, 'p-healer').ap, 3 - SKILLS[skillId].cost);
  }
});

test('An attached DOT persists after its source dies and its target moves out of sight', () => {
  const s = burned();
  unit(s, 'e-mage').hp = 0;
  Object.assign(unit(s, 'p-mage'), { x: 0, y: 0 });
  const hp = unit(s, 'p-mage').hp;
  const first = finishRound(s).find(e => e.type === 'dot');
  assert.equal(first.actorId, 'e-mage'); assert.equal(first.amount, DOT_POWER);
  assert.equal(unit(s, 'p-mage').hp, hp - DOT_POWER);
  const second = finishRound(s).find(e => e.type === 'dot');
  assert.equal(second.amount, DOT_POWER);
});

test('DOT uses protection then shield, before round expiry, with no rally or late-round bonus', () => {
  const s = createGame('standard'); s.round = 5;
  const target = unit(s, 'p-mage'), source = unit(s, 'p-healer');
  source.activationCount = 1;
  target.statuses = { burning: { sourceId: 'e-mage', power: DOT_POWER, ticks: DOT_TICKS },
    guarded: { sourceId: source.id, untilActivation: 2 },
    ironwall: { sourceId: 'p-vanguard', untilActivation: 2 }, barrier: 2, barrierExpires: 5 };
  unit(s, 'e-mage').statuses.rallied = true;
  lastActor(s, 'e-vanguard');
  const hp = target.hp, before = structuredClone(s), r = ok(endAction(s, 'e-vanguard')); replay(before, s, r.events);
  const tick = r.events.find(e => e.type === 'dot');
  assert.equal(tick.rawAmount, DOT_POWER); assert.equal(tick.guarded, true); assert.equal(tick.reduction, 0.6);
  assert.equal(tick.absorbed, 2); assert.equal(tick.amount, Math.ceil(DOT_POWER * 0.4) - 2);
  assert.equal(unit(s, 'p-mage').hp, hp - (Math.ceil(DOT_POWER * 0.4) - 2));
  assert.ok(unit(s, 'p-mage').statuses.guarded);
  assert.ok(!unit(s, 'p-mage').statuses.barrier);
  assert.ok(r.events.findIndex(e => e.type === 'dot') < r.events.findIndex(e => e.type === 'round'));
});

test('All simultaneous DOT mitigation is snapshotted before an earlier tick kills its guarding source', () => {
  const s = createGame('standard'), source = unit(s, 'p-healer'), target = unit(s, 'p-mage');
  source.hp = 1; source.activationCount = 1;
  source.statuses.burning = { sourceId: 'e-mage', power: DOT_POWER, ticks: 1 };
  target.hp = 20; target.statuses = { burning: { sourceId: 'e-mage', power: DOT_POWER, ticks: 1 }, guarded: { sourceId: source.id, untilActivation: 2 } };
  s.units = [source, ...s.units.filter(u => u.id !== source.id)];
  lastActor(s, 'e-vanguard');
  const before = structuredClone(s), r = ok(endAction(s, 'e-vanguard')); replay(before, s, r.events);
  assert.equal(unit(s, source.id).hp, 0);
  const targetTick = r.events.find(e => e.type === 'dot' && e.targetId === target.id);
  assert.equal(targetTick.guarded, true); assert.equal(targetTick.amount, Math.ceil(DOT_POWER * 0.4));
  assert.equal(unit(s, target.id).hp, 20 - Math.ceil(DOT_POWER * 0.4));
  assert.ok(!unit(s, target.id).statuses.guarded);
  assert.ok(r.events.findIndex(e => e.type === 'death' && e.targetId === source.id) < r.events.indexOf(targetTick));
});

test('Both lethal round-end ticks resolve before deciding a simultaneous draw', () => {
  const s = createGame('standard');
  for (const u of s.units) { u.hp = ['p-vanguard', 'e-vanguard'].includes(u.id) ? DOT_POWER : 0; u.acted = true; }
  for (const id of ['p-vanguard', 'e-vanguard']) unit(s, id).statuses.burning = { sourceId: id === 'p-vanguard' ? 'e-mage' : 'p-mage', power: DOT_POWER, ticks: 1 };
  lastActor(s, 'p-vanguard');
  const before = structuredClone(s), r = ok(endAction(s, 'p-vanguard')); replay(before, s, r.events);
  assert.equal(s.winner, 'draw'); assert.equal(s.round, 1);
  const tickIndexes = r.events.map((e, i) => e.type === 'dot' ? i : -1).filter(i => i >= 0);
  assert.equal(tickIndexes.length, 2);
  assert.ok(tickIndexes.every(i => i < r.events.findIndex(e => e.type === 'end')));
  assert.equal(unit(s, 'p-vanguard').hp, 0); assert.equal(unit(s, 'e-vanguard').hp, 0);
});

console.log(JSON.stringify({ suite: 'dot-and-event-review', passed: results.filter(r => r.ok).length,
  failed: results.filter(r => !r.ok).length, results }, null, 2));
process.exitCode = results.some(r => !r.ok) ? 1 : 0;

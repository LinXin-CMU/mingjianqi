import assert from 'node:assert/strict';
import {
  ACTION_POINTS, ROLES, SKILLS, createGame, executeAction, previewAction,
  executeMove, endAction, aiStep, getActionState, getSkillState, getMoves, getReactionOptions, respond,
} from './dist/engine.js';

const results = [];
function test(name, run) {
  try { results.push({ name, ok: true, detail: run() }); }
  catch (error) { results.push({ name, ok: false, error: error.stack }); }
}
const unit = (s, id) => s.units.find(u => u.id === id);
const ok = result => { assert.equal(result.ok, true, result.error); return result; };
const cast = (s, actorId, skillId, targetId, move) => ok(executeAction(s, { actorId, skillId, targetId, ...(move ? { move } : {}) }));
function fixture() {
  const s = createGame('standard');
  Object.assign(unit(s, 'e-vanguard'), { x: 4, y: 3 });
  return s;
}
function rejectUnchanged(s, action) {
  const before = structuredClone(s), result = action();
  assert.equal(result.ok, false, 'command should be rejected');
  assert.deepEqual(s, before, 'a rejected command changed live state');
}
function pass(s, actorId = s.activeActor || s.units.find(u => u.side === s.side && u.hp > 0 && !u.acted)?.id) {
  return ok(endAction(s, actorId));
}
function finishRound(s) {
  const round = s.round;
  for (let i = 0; i < 8 && s.round === round && !s.winner; i++) pass(s);
  assert.ok(s.winner || s.round === round + 1, 'passing remaining actors must finish this round');
}

test('All fifteen unified skills deduct their declared personal fee', () => {
  assert.equal(ACTION_POINTS, 3);
  const expected = { strike: 1, heavy: 2, breach: 1, ironwall: 1, rally: 1,
    bolt: 1, burst: 2, seal: 1, barrier: 1, clarity: 0,
    staff: 1, heal: 1, cleanse: 1, guard: 1, firstaid: 1 };
  const powers = { strike: 24, heavy: 52, breach: 20, ironwall: 40, rally: 28,
    bolt: 10, burst: 46, seal: 14, barrier: 30, clarity: 0,
    staff: 16, heal: 34, cleanse: 26, guard: 60, firstaid: 42 };
  assert.equal(Object.keys(SKILLS).length, 15);
  assert.equal(SKILLS.bolt.dotPower, 12);
  assert.equal(SKILLS.bolt.dotTicks, 2);
  for (const role of Object.values(ROLES)) {
    assert.equal(role.skills.length, 5);
    assert.equal(new Set(role.skills).size, 5);
    assert.ok(!role.tactics?.length, 'support skills must use the unified kit');
    for (const skillId of role.skills) {
      const s = fixture(), actorId = `p-${role.id}`, skill = SKILLS[skillId];
      unit(s, 'p-vanguard').hp = 45;
      if (skillId === 'clarity') unit(s, actorId).statuses.sealed = true;
      const targetId = skill.type === 'attack' ? 'e-vanguard' : skill.target === 'self' ? actorId : 'p-vanguard';
      assert.equal(skill.cost, expected[skillId], `${skillId} declared cost`);
      assert.equal(skill.power, powers[skillId], `${skillId} declared power`);
      const r = cast(s, actorId, skillId, targetId);
      const start = r.events.find(e => e.type === 'activation-start');
      const paid = r.events.find(e => e.type === 'skill-start');
      assert.equal(start.apAfter, skillId === 'clarity' ? 2 : 3);
      assert.equal(paid.cost, expected[skillId]);
      assert.equal(paid.apAfter, start.apAfter - skill.cost);
      assert.equal(unit(s, actorId).ap, skillId === 'clarity' ? 3 : 3 - skill.cost);
      assert.equal(s.activeActor, actorId);
      assert.equal(unit(s, actorId).acted, false);
      assert.equal(s.side, 'player');
      assert.ok(s.units.filter(u => u.id !== actorId).every(u => u.ap === 0));
      if (skill.cooldown) assert.equal(unit(s, actorId).cooldowns[skillId], 1 + skill.cooldown);
    }
  }
  return '15 skills, independent fees and cooldown writes';
});

test('One active actor owns the budget and wrong-actor commands are atomic', () => {
  const s = fixture();
  cast(s, 'p-vanguard', 'ironwall', 'p-vanguard');
  assert.equal(unit(s, 'p-vanguard').ap, 2);
  for (const action of [
    () => executeAction(s, { actorId: 'p-mage', skillId: 'barrier', targetId: 'p-mage' }),
    () => executeAction(s, { actorId: 'e-vanguard', skillId: 'strike', targetId: 'p-vanguard' }),
    () => endAction(s, 'p-healer'),
  ]) rejectUnchanged(s, action);
  cast(s, 'p-vanguard', 'strike', 'e-vanguard');
  assert.equal(unit(s, 'p-vanguard').ap, 1);
  rejectUnchanged(s, () => executeAction(s, { actorId: 'p-vanguard', skillId: 'heavy', targetId: 'e-vanguard' }));
  assert.equal(s.lockedActor, 'p-vanguard');
  assert.equal(getActionState(s, 'p-mage').ready, false);
});

test('A one-fee buff plus a two-fee burst uses one activation and then hands off', () => {
  const s = fixture(), hp = unit(s, 'e-vanguard').hp;
  const first = cast(s, 'p-vanguard', 'rally', 'p-vanguard');
  assert.equal(first.events.filter(e => e.type === 'activation-start').length, 1);
  assert.ok(!first.events.some(e => e.type === 'activation-end'));
  assert.equal(s.side, 'player');
  const second = cast(s, 'p-vanguard', 'heavy', 'e-vanguard');
  assert.equal(hp - unit(s, 'e-vanguard').hp, SKILLS.heavy.power + SKILLS.rally.power);
  assert.ok(!second.events.some(e => e.type === 'activation-start'));
  assert.equal(second.events.filter(e => e.type === 'activation-end').length, 1);
  assert.equal(unit(s, 'p-vanguard').activationCount, 1);
  assert.equal(unit(s, 'p-vanguard').ap, 0);
  assert.equal(s.activeActor, null);
  assert.equal(s.side, 'enemy');
  assert.ok(!unit(s, 'p-vanguard').statuses.rallied);
});

test('A two-fee burst allows one-fee defense, then cannot borrow another activation', () => {
  const s = fixture();
  cast(s, 'p-vanguard', 'heavy', 'e-vanguard');
  assert.equal(unit(s, 'p-vanguard').ap, 1);
  assert.equal(s.side, 'player');
  cast(s, 'p-vanguard', 'ironwall', 'p-vanguard');
  assert.equal(unit(s, 'p-vanguard').ap, 0);
  assert.equal(s.side, 'enemy');
  rejectUnchanged(s, () => executeAction(s, { actorId: 'p-vanguard', skillId: 'ironwall', targetId: 'p-vanguard' }));
  pass(s, 'e-healer');
  assert.equal(s.side, 'player');
  rejectUnchanged(s, () => executeAction(s, { actorId: 'p-vanguard', skillId: 'ironwall', targetId: 'p-vanguard' }));
  assert.equal(getActionState(s, 'p-mage').points, 3);
});

test('First skill closes movement and invalid second movement never spends AP', () => {
  const s = fixture();
  cast(s, 'p-vanguard', 'ironwall', 'p-vanguard', { x: 3, y: 2 });
  assert.equal(getActionState(s, 'p-vanguard').canMove, false);
  assert.deepEqual(getMoves(s, 'p-vanguard'), []);
  rejectUnchanged(s, () => executeAction(s, { actorId: 'p-vanguard', skillId: 'strike', targetId: 'e-vanguard', move: { x: 4, y: 2 } }));
  rejectUnchanged(s, () => endAction(s, 'p-vanguard', { x: 3, y: 3 }));
  assert.equal(unit(s, 'p-vanguard').ap, 2);
});

test('Passing discards fees, clears transient buffs, and teammates start with their own three', () => {
  const s = fixture();
  cast(s, 'p-vanguard', 'rally', 'p-vanguard');
  const r = pass(s, 'p-vanguard');
  assert.equal(r.events.find(e => e.type === 'activation-end').unusedPoints, 2);
  assert.equal(unit(s, 'p-vanguard').ap, 0);
  assert.ok(!unit(s, 'p-vanguard').statuses.rallied);
  pass(s, 'e-vanguard');
  assert.equal(getActionState(s, 'p-mage').points, 3);
  cast(s, 'p-mage', 'barrier', 'p-mage');
  assert.equal(unit(s, 'p-mage').ap, 2);
  assert.equal(unit(s, 'p-vanguard').ap, 0);
});

test('An unused actor can move and pass, consuming its one activation without a free skill', () => {
  const s = fixture(), hp = unit(s, 'e-vanguard').hp;
  const r = ok(endAction(s, 'p-vanguard', { x: 3, y: 2 }));
  assert.deepEqual([unit(s, 'p-vanguard').x, unit(s, 'p-vanguard').y], [3, 2]);
  assert.equal(unit(s, 'p-vanguard').acted, true);
  assert.equal(unit(s, 'p-vanguard').ap, 0);
  assert.equal(r.events.find(e => e.type === 'activation-end').unusedPoints, 3);
  assert.ok(!r.events.some(e => e.type === 'skill-start'));
  assert.equal(unit(s, 'e-vanguard').hp, hp);
});

test('Preview after independent movement includes exact payment, auto-handoff and cooldown', () => {
  const s = createGame('standard');
  ok(executeMove(s, 'p-vanguard', { x: 4, y: 3 }));
  cast(s, 'p-vanguard', 'ironwall', 'p-vanguard');
  const before = structuredClone(s);
  const intent = { actorId: 'p-vanguard', skillId: 'heavy', targetId: 'e-vanguard' };
  const p = ok(previewAction(s, intent));
  assert.deepEqual(s, before);
  assert.equal(p.cost, 2);
  const r = ok(executeAction(s, intent));
  assert.deepEqual(s, p.state);
  assert.deepEqual(r.events, p.events);
  assert.equal(s.side, 'enemy');
  assert.equal(unit(s, 'p-vanguard').cooldowns.heavy, 3);
});

test('Cooldown rejection does not start an activation or prematurely expire protection', () => {
  const s = fixture();
  cast(s, 'p-vanguard', 'ironwall', 'p-vanguard');
  pass(s, 'p-vanguard'); finishRound(s);
  if (s.side === 'enemy') pass(s);
  assert.equal(s.round, 2);
  assert.equal(getSkillState(s, 'p-vanguard', 'ironwall').ready, false);
  const protection = structuredClone(unit(s, 'p-vanguard').statuses.ironwall);
  rejectUnchanged(s, () => executeAction(s, { actorId: 'p-vanguard', skillId: 'ironwall', targetId: 'p-vanguard' }));
  assert.deepEqual(unit(s, 'p-vanguard').statuses.ironwall, protection);
  pass(s, 'p-vanguard'); finishRound(s);
  if (s.side === 'enemy') pass(s);
  assert.equal(s.round, 3);
  assert.equal(getSkillState(s, 'p-vanguard', 'ironwall').ready, true);
});

test('Seal leaves two AP and still permits an affordable two-fee burst', () => {
  const s = fixture();
  s.side = 'enemy';
  Object.assign(unit(s, 'e-mage'), { x: 5, y: 2 });
  cast(s, 'e-mage', 'seal', 'p-mage'); pass(s, 'e-mage');
  assert.equal(getActionState(s, 'p-mage').points, 2);
  assert.equal(getSkillState(s, 'p-mage', 'burst').ready, true);
  const r = cast(s, 'p-mage', 'burst', 'e-vanguard');
  assert.equal(r.events.find(e => e.type === 'activation-start').sealedPenalty, 1);
  assert.equal(r.events.find(e => e.type === 'skill-start').apAfter, 0);
  assert.equal(unit(s, 'p-mage').ap, 0);
  assert.equal(unit(s, 'p-mage').sealedPenalty, 0);
  assert.ok(!unit(s, 'p-mage').statuses.sealed);
});

test('Zero-fee clarity refunds exactly the seal penalty and enables burst plus defense', () => {
  const s = fixture();
  rejectUnchanged(s, () => executeAction(s, { actorId: 'p-mage', skillId: 'clarity', targetId: 'p-mage' }));
  unit(s, 'p-mage').statuses.sealed = true;
  const r = cast(s, 'p-mage', 'clarity', 'p-mage');
  assert.equal(r.events.find(e => e.type === 'activation-start').apAfter, 2);
  assert.equal(r.events.find(e => e.type === 'skill-start').apAfter, 2);
  assert.equal(r.events.find(e => e.type === 'effect').apAfter, 3);
  assert.equal(unit(s, 'p-mage').sealedPenalty, 0);
  assert.ok(!unit(s, 'p-mage').statuses.sealed);
  assert.ok(!unit(s, 'p-mage').statuses.clarity, 'clarity is not immunity');
  rejectUnchanged(s, () => executeAction(s, { actorId: 'p-mage', skillId: 'clarity', targetId: 'p-mage' }));
  cast(s, 'p-mage', 'burst', 'e-vanguard');
  assert.equal(unit(s, 'p-mage').ap, 1);
  assert.equal(s.side, 'player');
  cast(s, 'p-mage', 'barrier', 'p-mage');
  assert.equal(unit(s, 'p-mage').ap, 0);
  assert.equal(unit(s, 'p-mage').acted, true);
  assert.equal(unit(s, 'p-mage').cooldowns.clarity, 4);
});

test('Clarity after a one-fee shield restores one point without exceeding three', () => {
  const s = fixture(); unit(s, 'p-mage').statuses.sealed = true;
  cast(s, 'p-mage', 'barrier', 'p-mage');
  assert.equal(unit(s, 'p-mage').ap, 1);
  cast(s, 'p-mage', 'clarity', 'p-mage');
  assert.equal(unit(s, 'p-mage').ap, 2);
  cast(s, 'p-mage', 'bolt', 'e-vanguard');
  assert.equal(unit(s, 'p-mage').ap, 1);
  cast(s, 'p-mage', 'bolt', 'e-vanguard');
  assert.equal(unit(s, 'p-mage').ap, 0);
  assert.equal(unit(s, 'p-mage').activationCount, 1);
});

test('Three one-fee basic attacks remain one activation and end only after the third', () => {
  const s = fixture(), hp = unit(s, 'e-vanguard').hp, events = [];
  for (let i = 1; i <= 3; i++) {
    const result = cast(s, 'p-vanguard', 'strike', 'e-vanguard');
    events.push(...result.events);
    assert.equal(unit(s, 'p-vanguard').ap, 3 - i);
    assert.equal(unit(s, 'e-vanguard').hp, hp - SKILLS.strike.power * i);
    assert.equal(unit(s, 'p-vanguard').acted, i === 3);
    assert.equal(s.side, i === 3 ? 'enemy' : 'player');
  }
  assert.equal(events.filter(e => e.type === 'activation-start').length, 1);
  assert.equal(events.filter(e => e.type === 'activation-end').length, 1);
  assert.equal(unit(s, 'p-vanguard').activationCount, 1);
});

test('Late-round direct damage scales with the skill fee, preserving two-fee burst value', () => {
  const s = fixture(); s.round = 6;
  const hp = unit(s, 'e-vanguard').hp;
  const burst = cast(s, 'p-vanguard', 'heavy', 'e-vanguard');
  const followUp = cast(s, 'p-vanguard', 'strike', 'e-vanguard');
  const bonusPerFee = (s.round - 4) * 2;
  assert.equal(burst.events.find(e => e.type === 'damage').rawAmount, SKILLS.heavy.power + bonusPerFee * SKILLS.heavy.cost);
  assert.equal(followUp.events.find(e => e.type === 'damage').rawAmount, SKILLS.strike.power + bonusPerFee * SKILLS.strike.cost);
  assert.equal(unit(s, 'e-vanguard').hp, hp - SKILLS.heavy.power - SKILLS.strike.power - bonusPerFee * 3);
  assert.equal(s.side, 'enemy');
});

test('AI completes zero-fee clarity plus three one-fee bolts without borrowing another actor', () => {
  const s = fixture(); s.side = 'enemy';
  for (const actor of s.units.filter(u => u.side === 'enemy')) actor.acted = actor.id !== 'e-mage';
  Object.assign(unit(s, 'e-mage'), { x: 4, y: 2, cooldowns: { burst: 4, seal: 4, barrier: 4 }, statuses: { sealed: true } });
  const before = structuredClone(s), r = ok(aiStep(s));
  const starts = r.events.filter(e => e.type === 'activation-start');
  const payments = r.events.filter(e => e.type === 'skill-start');
  assert.equal(starts.length, 1); assert.equal(starts[0].actorId, 'e-mage'); assert.equal(starts[0].apAfter, 2);
  assert.equal(payments.length, 4);
  assert.equal(payments.filter(e => e.skillId === 'clarity').length, 1);
  assert.equal(payments.filter(e => e.skillId === 'bolt').length, 3);
  assert.ok(payments.every(e => e.actorId === 'e-mage'));
  assert.equal(payments.reduce((sum, e) => sum + e.cost, 0), 3);
  assert.equal(r.events.filter(e => e.type === 'activation-end').length, 1);
  assert.equal(unit(s, 'e-mage').activationCount, 1);
  assert.equal(unit(s, 'e-mage').ap, 0); assert.equal(unit(s, 'e-mage').acted, true);
  assert.equal(s.activeActor, null); assert.equal(s.side, 'player');
  for (const id of ['e-vanguard', 'e-healer']) {
    assert.equal(unit(s, id).activationCount, unit(before, id).activationCount);
    assert.equal(unit(s, id).ap, 0);
  }
});

test('Guard survives a round and expires only when its source next activates', () => {
  const s = fixture();
  cast(s, 'p-healer', 'guard', 'p-vanguard'); pass(s, 'p-healer');
  const protection = structuredClone(unit(s, 'p-vanguard').statuses.guarded);
  assert.deepEqual(protection, { sourceId: 'p-healer', untilActivation: 2 });
  finishRound(s);
  assert.deepEqual(unit(s, 'p-vanguard').statuses.guarded, protection);
  const hp = unit(s, 'p-vanguard').hp;
  cast(s, 'e-vanguard', 'heavy', 'p-vanguard');
  assert.equal(hp - unit(s, 'p-vanguard').hp, Math.ceil(SKILLS.heavy.power * 0.4));
  pass(s, 'e-vanguard');
  rejectUnchanged(s, () => executeAction(s, { actorId: 'p-healer', skillId: 'guard', targetId: 'p-vanguard' }));
  const r = cast(s, 'p-healer', 'heal', 'p-vanguard');
  assert.ok(!unit(s, 'p-vanguard').statuses.guarded);
  const start = r.events.findIndex(e => e.type === 'activation-start');
  const expires = r.events.findIndex(e => e.type === 'status-end' && e.status === 'guarded');
  const payment = r.events.findIndex(e => e.type === 'skill-start');
  assert.ok(start < expires && expires < payment);
});

test('Ironwall survives other turns and rounds, then expires at its own next start', () => {
  const s = fixture();
  cast(s, 'p-vanguard', 'ironwall', 'p-vanguard'); cast(s, 'p-vanguard', 'strike', 'e-vanguard');
  finishRound(s);
  assert.ok(unit(s, 'p-vanguard').statuses.ironwall);
  if (s.side === 'enemy') pass(s);
  const r = cast(s, 'p-vanguard', 'strike', 'e-vanguard');
  assert.ok(!unit(s, 'p-vanguard').statuses.ironwall);
  assert.ok(r.events.findIndex(e => e.type === 'status-end' && e.status === 'ironwall') < r.events.findIndex(e => e.type === 'damage'));
});

test('Death of a guarding caster immediately removes their protection', () => {
  const s = fixture();
  unit(s, 'p-healer').hp = 10;
  Object.assign(unit(s, 'e-vanguard'), { x: 3, y: 4 });
  cast(s, 'p-healer', 'guard', 'p-vanguard'); pass(s, 'p-healer');
  const r = cast(s, 'e-vanguard', 'heavy', 'p-healer');
  assert.equal(unit(s, 'p-healer').hp, 0);
  assert.ok(!unit(s, 'p-vanguard').statuses.guarded);
  const deathIndex = r.events.findIndex(e => e.type === 'death');
  assert.ok(r.events.findIndex(e => e.type === 'status-end' && e.status === 'guarded') > deathIndex);
  assert.equal(getActionState(s, 'p-healer').ready, false);
});

test('Terminal actions do not leave fees, allow revivals, or open a reaction window', () => {
  const s = fixture();
  unit(s, 'e-mage').hp = 0; unit(s, 'e-healer').hp = 0; unit(s, 'e-vanguard').hp = 1;
  cast(s, 'p-vanguard', 'strike', 'e-vanguard');
  assert.equal(s.winner, 'player');
  assert.equal(s.activeActor, null);
  assert.equal(unit(s, 'p-vanguard').ap, 0);
  assert.equal(s.pendingReaction, null);
  assert.deepEqual(getReactionOptions(s), []);
  rejectUnchanged(s, () => respond(s, 'guard'));
  rejectUnchanged(s, () => executeAction(s, { actorId: 'p-healer', skillId: 'heal', targetId: 'e-mage' }));
  rejectUnchanged(s, () => endAction(s, 'p-mage'));
});

console.log(JSON.stringify({ suite: 'personal-cost-review', passed: results.filter(r => r.ok).length,
  failed: results.filter(r => !r.ok).length, results }, null, 2));
process.exitCode = results.some(r => !r.ok) ? 1 : 0;

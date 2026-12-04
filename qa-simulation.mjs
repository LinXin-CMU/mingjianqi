import assert from 'node:assert/strict';
import { BOARD, MAX_ROUNDS, ACTION_POINTS, ROLES, SKILLS, createGame, executeAction, previewAction, endAction, aiStep, getMoves, getTargets, getSkillState, previewSkill, hasLineOfSight } from './dist/engine.js';
import { applyVisualEvent, walkPath } from './dist/combat-state.js';

const results = [];
const allAiTimes = [];
function test(name, run) { try { results.push({ name, ok: true, detail: run() }); } catch (error) { results.push({ name, ok: false, error: error.stack }); } }
const unit = (s, id) => s.units.find(u => u.id === id);
const ok = r => { assert.equal(r.ok, true, r.error); return r; };
const distance = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const pickState = s => ({ round: s.round, activeActor: s.activeActor, lockedActor: s.lockedActor, winner: s.winner,
  units: s.units.map(({ id, hp, x, y, ap, acted, activationCount, sealedPenalty, statuses, cooldowns }) => ({ id, hp, x, y, ap, acted, activationCount, sealedPenalty, statuses, cooldowns })) });
function random(seed) { let x = seed >>> 0; return () => { x = (1664525 * x + 1013904223) >>> 0; return x / 4294967296; }; }
function validState(s, dead) {
  const occupied = new Set();
  assert.ok(s.round >= 1 && s.round <= MAX_ROUNDS);
  assert.equal(s.pendingReaction, null);
  for (const u of s.units) {
    assert.ok(Number.isFinite(u.hp) && u.hp >= 0 && u.hp <= u.maxHp, `${u.id} invalid HP`);
    assert.ok(Number.isInteger(u.ap) && u.ap >= 0 && u.ap <= ACTION_POINTS, `${u.id} invalid AP`);
    if (s.activeActor !== u.id) assert.equal(u.ap, 0, `${u.id} holds another actor's AP`);
    if (dead.has(u.id)) assert.equal(u.hp, 0, `${u.id} resurrected`);
    if (u.hp <= 0) { dead.add(u.id); continue; }
    assert.ok(Number.isInteger(u.x) && Number.isInteger(u.y) && u.x >= 0 && u.x < BOARD.width && u.y >= 0 && u.y < BOARD.height);
    assert.ok(!BOARD.pillars.some(p => p.x === u.x && p.y === u.y));
    const key = `${u.x},${u.y}`; assert.ok(!occupied.has(key), `overlap at ${key}`); occupied.add(key);
  }
  assert.equal(s.lockedActor, s.activeActor);
}
function audit(before, after, events, stats, ai) {
  const view = structuredClone(before), starts = events.filter(e => e.type === 'activation-start'), ends = events.filter(e => e.type === 'activation-end');
  const actorId = before.activeActor || starts[0]?.actorId;
  if (ai) { assert.equal(starts.length, 1, 'one aiStep must begin exactly one actor'); assert.equal(ends.length, 1, 'one aiStep must finish that actor'); }
  let lastId = before.eventId;
  for (const e of events) {
    assert.ok(e.id > lastId, 'event IDs must remain causal'); lastId = e.id;
    if (['activation-start', 'skill-start', 'activation-end', 'move'].includes(e.type)) assert.equal(e.actorId, actorId, 'a command spent two characters\' activations');
    if (e.type === 'activation-start') {
      const actor = unit(view, e.actorId), key = `${e.round}:${e.actorId}`;
      assert.equal(actor.acted, false); assert.ok(!stats.activations.has(key), `${key} activated twice`); stats.activations.add(key);
      assert.equal(e.apAfter, 3 - (actor.statuses.sealed ? 1 : 0));
      assert.equal(e.activationCount, actor.activationCount + 1);
    }
    if (e.type === 'move') {
      const actor = unit(view, e.actorId), path = walkPath(view, actor.id, e.to);
      assert.deepEqual(e.from, { x: actor.x, y: actor.y }); assert.ok(path.length >= 1 && path.length <= 3, 'illegal movement path');
      assert.equal(stats.currentSkillActor, null, 'movement after a skill');
    }
    if (e.type === 'skill-start') {
      const actor = unit(view, e.actorId), skill = SKILLS[e.skillId], target = unit(view, e.targetId);
      assert.equal(view.activeActor, actor.id);
      assert.equal(getSkillState(view, actor.id, skill.id).ready, true, `AI used unavailable ${skill.id}`);
      assert.ok(getTargets(view, actor.id, skill.id).includes(target.id), `illegal ${skill.id} target`);
      assert.ok(distance(actor, target) <= skill.range && hasLineOfSight(actor, target), `${skill.id} through a pillar or beyond range`);
      assert.equal(e.cost, skill.cost); assert.equal(e.apAfter, actor.ap - skill.cost); assert.ok(e.apAfter >= 0);
      stats.skillCounts[skill.id] = (stats.skillCounts[skill.id] || 0) + 1; stats.currentSkillActor = actor.id;
    }
    if (e.type === 'effect' && e.skillId === 'clarity') {
      const actor = unit(view, e.actorId); assert.equal(e.apAfter, actor.ap + actor.sealedPenalty); assert.equal(e.sealedPenalty, 0);
    }
    if (e.type === 'activation-end') {
      assert.equal(e.unusedPoints, unit(view, e.actorId).ap); stats.currentSkillActor = null; stats.completed++;
    }
    if (e.type === 'dot') stats.dots++;
    applyVisualEvent(view, e, after);
  }
  assert.deepEqual(pickState(view), pickState(after), 'event stream and engine state differ');
}
function candidates(s) {
  const options = [];
  for (const actor of s.units.filter(u => u.side === s.side && u.hp > 0 && !u.acted && (!s.activeActor || s.activeActor === u.id))) {
    const moves = s.activeActor ? [{ x: actor.x, y: actor.y }] : getMoves(s, actor.id);
    for (const to of moves) {
      const relocated = { ...actor, x: to.x, y: to.y }, view = { ...s, units: s.units.map(u => u.id === actor.id ? relocated : u) };
      for (const skillId of ROLES[actor.role].skills) for (const targetId of getTargets(view, actor.id, skillId)) {
        const target = unit(view, targetId), skill = SKILLS[skillId], p = previewSkill(view, actor.id, skillId, targetId);
        let score = p.type === 'attack' ? p.amount + (p.amount >= target.hp ? 100 : 0) + (skillId === 'bolt' && !target.statuses.burning ? SKILLS.bolt.dotPower : 0)
          : p.type === 'heal' ? p.amount * (target.hp / target.maxHp < 0.5 ? 1.4 : 0.8)
          : skillId === 'clarity' ? 20 : skillId === 'guard' ? 8 : skillId === 'barrier' ? 7 : skillId === 'rally' ? 9 : 6;
        score += (4 - Math.min(...s.units.filter(u => u.side !== actor.side && u.hp > 0).map(u => distance(relocated, u)))) * 0.1;
        const moved = to.x !== actor.x || to.y !== actor.y;
        options.push({ intent: { actorId: actor.id, skillId, targetId, ...(moved ? { move: { x: to.x, y: to.y } } : {}) }, score });
      }
    }
  }
  return options.sort((a, b) => b.score - a.score);
}
function playerStep(s, rng, policy) {
  const options = candidates(s);
  if (options.length) {
    const index = policy === 'pressure' ? 0 : Math.floor(rng() * Math.min(12, options.length));
    const intent = options[index].intent, before = structuredClone(s), p = ok(previewAction(s, intent));
    assert.deepEqual(s, before, 'preview mutated state'); const r = ok(executeAction(s, intent)); assert.deepEqual(s, p.state); return r;
  }
  const actor = s.activeActor ? unit(s, s.activeActor) : s.units.find(u => u.side === s.side && u.hp > 0 && !u.acted);
  assert.ok(actor, 'player turn has no selectable actor');
  const moves = s.activeActor ? [] : getMoves(s, actor.id);
  const move = moves.length ? moves[Math.floor(rng() * moves.length)] : undefined;
  return ok(endAction(s, actor.id, move));
}

test('Every team member activates once per round and twelve pass-only rounds terminate', () => {
  const s = createGame('standard'), used = new Set(); let count = 0;
  while (!s.winner && count < 80) {
    const actor = s.units.find(u => u.side === s.side && u.hp > 0 && !u.acted);
    assert.ok(actor); const key = `${s.round}:${actor.id}`; assert.ok(!used.has(key)); used.add(key);
    ok(endAction(s, actor.id)); count++;
  }
  assert.equal(count, 72); assert.equal(s.round, 12); assert.equal(s.winner, 'draw');
  assert.ok(s.units.every(u => u.ap === 0 && u.activationCount === 12));
  const before = structuredClone(s); assert.equal(aiStep(s).ok, false); assert.deepEqual(s, before);
  assert.equal(endAction(s, 'p-vanguard').ok, false); assert.deepEqual(s, before);
  return { activations: count, rounds: s.round, winner: s.winner };
});

for (const [modeIndex, mode] of ['guided', 'standard', 'joint'].entries()) for (const [policyIndex, policy] of ['pressure', 'varied'].entries()) {
  test(`${mode}: complete match with ${policy} player policy`, () => {
    const seed = 701 + modeIndex * 19 + policyIndex * 113, rng = random(seed), s = createGame(mode), dead = new Set();
    const stats = { activations: new Set(), completed: 0, currentSkillActor: null, dots: 0, skillCounts: {} }; let commands = 0, aiCalls = 0;
    const aiTimes = [];
    validState(s, dead);
    while (!s.winner && commands < 240) {
      const before = structuredClone(s), ai = s.side === 'enemy';
      const started = performance.now();
      const r = ai ? ok(aiStep(s)) : playerStep(s, rng, policy);
      if (ai) { aiCalls++; const elapsed = performance.now() - started; aiTimes.push(elapsed); allAiTimes.push(elapsed); }
      audit(before, s, r.events, stats, ai); validState(s, dead); commands++;
    }
    assert.ok(s.winner, 'simulation got stuck or exceeded its finite command budget');
    assert.equal(s.activeActor, null); assert.ok(s.units.every(u => u.ap === 0));
    const summary = { mode, policy, seed, winner: s.winner, rounds: s.round, commands, aiCalls,
      aiAverageMs: Number((aiTimes.reduce((sum, ms) => sum + ms, 0) / aiTimes.length).toFixed(2)),
      aiMaximumMs: Number(Math.max(...aiTimes).toFixed(2)),
      activations: stats.completed, dotTicks: stats.dots, skillCounts: stats.skillCounts };
    console.log(JSON.stringify({ match: summary })); return summary;
  });
}
console.log(JSON.stringify({ suite: 'activation-simulation',
  aiTiming: { calls: allAiTimes.length,
    averageMs: Number((allAiTimes.reduce((sum, ms) => sum + ms, 0) / allAiTimes.length).toFixed(2)),
    maximumMs: Number(Math.max(...allAiTimes).toFixed(2)) },
  passed: results.filter(r => r.ok).length,
  failed: results.filter(r => !r.ok).length, results }, null, 2));
process.exitCode = results.some(r => !r.ok) ? 1 : 0;

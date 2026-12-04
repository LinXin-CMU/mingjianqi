import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const source = await readFile(new URL('./dist/engine.js', import.meta.url), 'utf8');
const E = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
const { BOARD, MAX_ROUNDS, MOVE_RANGE, SKILLS, ROLES, createGame, hasLineOfSight, getMoves,
  getTargets, getSkillState, getTacticTargets, getPositionPreview, getPlanningState,
  previewSkill, previewJoint, executeJoint, moveUnit, undoMove, aiStep } = E;
const results = [];
const unit = (s, id) => s.units.find(u => u.id === id);
const living = u => u.hp > 0;
const key = p => p.x + ',' + p.y;
const pillar = p => BOARD.pillars.some(q => key(p) === key(q));
const distance = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const ok = result => { assert.equal(result.ok, true, result.error); return result; };
const step = (actorId, skillId, targetId = actorId, move) => ({ actorId, skillId, targetId, ...(move ? { move } : {}) });
function test(name, fn) {
  try { results.push({ name, ok: true, detail: fn() }); }
  catch (error) { results.push({ name, ok: false, error: error.stack }); }
}
function waitOne(s) {
  const actor = s.units.find(u => u.side === s.side && living(u) && !u.acted);
  assert(actor, 'An unfinished side must have an available ordinary actor');
  return ok(executeJoint(s, [step(actor.id, 'wait')]));
}
function finishWaiting(s) {
  let groups = 0;
  while (!s.winner) { assert(++groups <= 72); waitOne(s); }
  return groups;
}
function invariant(s) {
  assert(s.round >= 1 && s.round <= MAX_ROUNDS);
  const cells = new Set();
  for (const u of s.units) {
    assert(u.hp >= 0 && u.hp <= u.maxHp && Number.isFinite(u.hp));
    assert(Number.isInteger(u.x) && Number.isInteger(u.y));
    assert(u.x >= 0 && u.x < BOARD.width && u.y >= 0 && u.y < BOARD.height);
    if (living(u)) {
      assert(!pillar(u));
      assert(!cells.has(key(u)), 'Living units overlap');
      cells.add(key(u));
    }
    if (u.statuses.burning) assert(u.statuses.burning.ticks >= 1 && u.statuses.burning.ticks <= 2);
  }
  for (const resource of Object.values(s.resources)) assert(Number.isInteger(resource) && resource >= 0 && resource <= 2);
  assert.equal(s.pendingReaction, null, 'Joint combat must never pause for a reactive choice');
  assert.deepEqual(E.getReactionOptions(s), []);
  if (!s.winner) assert(s.units.some(u => u.side === s.side && living(u) && !u.acted));
}

// Independent segment-versus-closed-cell geometry, rather than reproducing the engine ray walk.
function segmentHitsCell(a, b, cell) {
  let lo = 0, hi = 1;
  for (const axis of ['x', 'y']) {
    const origin = a[axis], delta = b[axis] - origin;
    const lower = cell[axis] - 0.5, upper = cell[axis] + 0.5;
    if (!delta) { if (origin < lower || origin > upper) return false; }
    else {
      let entry = (lower - origin) / delta, exit = (upper - origin) / delta;
      if (entry > exit) [entry, exit] = [exit, entry];
      lo = Math.max(lo, entry); hi = Math.min(hi, exit);
      if (lo > hi + 1e-9) return false;
    }
  }
  return lo <= hi + 1e-9;
}
function referenceMoves(s, actor) {
  const blocked = new Set([...BOARD.pillars, ...s.units.filter(u => living(u) && u.id !== actor.id)].map(key));
  const queue = [{ x: actor.x, y: actor.y, distance: 0 }];
  const found = new Set([key(actor)]);
  for (const q of queue) {
    if (q.distance === MOVE_RANGE) continue;
    for (const d of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const p = { x: q.x + d[0], y: q.y + d[1], distance: q.distance + 1 };
      if (p.x < 0 || p.y < 0 || p.x >= BOARD.width || p.y >= BOARD.height || blocked.has(key(p)) || found.has(key(p))) continue;
      found.add(key(p)); queue.push(p);
    }
  }
  return found;
}

test('Restored battlefield, default formations, and reach match the previous larger arena', () => {
  assert.equal(BOARD.width, 9);
  assert.equal(BOARD.height, 7);
  assert.deepEqual(BOARD.pillars, [{ x: 4, y: 1 }, { x: 4, y: 5 }]);
  assert.equal(MOVE_RANGE, 2);
  for (const id of ['bolt', 'burst', 'seal', 'staff', 'heal', 'cleanse', 'guard', 'firstaid']) assert.equal(SKILLS[id].range, 4);
  for (const mode of ['standard', 'guided', 'joint']) {
    const state = createGame(mode);
    const expected = {
      'p-vanguard': [3, 3], 'p-mage': [2, 2], 'p-healer': [2, 4],
      'e-vanguard': [mode === 'joint' ? 4 : 5, 3], 'e-mage': [6, 2], 'e-healer': [6, 4],
    };
    for (const actor of state.units) assert.deepEqual([actor.x, actor.y], expected[actor.id]);
    assert.equal(unit(state, 'e-vanguard').hp, mode === 'guided' ? 48 : 90);
    assert.equal(unit(state, 'p-vanguard').hp, mode === 'joint' ? 44 : 90);
    invariant(state);
  }
});

test('Sight agrees with independent closed-cell geometry and is symmetric on all legal positions', () => {
  const squares = [];
  for (let x = 0; x < BOARD.width; x++) for (let y = 0; y < BOARD.height; y++) if (!pillar({ x, y })) squares.push({ x, y });
  for (const a of squares) for (const b of squares) {
    const expected = !BOARD.pillars.some(p => segmentHitsCell(a, b, p));
    assert.equal(hasLineOfSight(a, b), expected, key(a) + ' -> ' + key(b));
    assert.equal(hasLineOfSight(a, b), hasLineOfSight(b, a));
  }
  return { directedPairs: squares.length ** 2 };
});

test('Two-step movement respects walls, occupation, action locks, dead-unit passability, and undo', () => {
  const s = createGame('standard');
  assert.deepEqual(new Set(getMoves(s, 'p-vanguard').map(key)), referenceMoves(s, unit(s, 'p-vanguard')));
  for (const [x, y] of [[-1, 3], [9, 3], [5, 3], [4, 1], [0, 3]]) {
    const before = JSON.stringify({ ...s, events: [] });
    assert.equal(moveUnit(s, 'p-vanguard', x, y).ok, false);
    assert.equal(JSON.stringify({ ...s, events: [] }), before);
  }
  ok(moveUnit(s, 'p-vanguard', 4, 3));
  assert.equal(moveUnit(s, 'p-mage', 3, 2).ok, false);
  ok(undoMove(s, 'p-vanguard'));
  assert.equal(unit(s, 'p-vanguard').x, 3);
  assert.equal(s.lockedActor, null);
  assert.equal(s.moved, false);
  const corpse = createGame('standard');
  unit(corpse, 'e-mage').hp = 0;
  Object.assign(unit(corpse, 'p-mage'), { x: 5, y: 2 });
  assert(getMoves(corpse, 'p-mage').some(p => p.x === 7 && p.y === 2));
});

test('Position preview exposes selective support and remains pure', () => {
  const s = createGame('standard');
  // Explicit range-boundary formation, distinct from the default opening.
  Object.assign(unit(s, 'p-healer'), { x: 0, y: 3 });
  Object.assign(unit(s, 'e-vanguard'), { x: 6, y: 3 });
  const exact = JSON.stringify(s);
  const safe = getPositionPreview(s, 'p-vanguard', 3, 3);
  const advanced = getPositionPreview(s, 'p-vanguard', 5, 3);
  assert.equal(safe.supported, true);
  assert.equal(advanced.supported, false);
  assert(advanced.attackable.includes('e-vanguard'));
  assert.equal(JSON.stringify(s), exact);
});

test('Twelve-round expiry terminates all waiting matches and prioritizes survivors over health ratio', () => {
  const s = createGame('standard');
  assert.equal(finishWaiting(s), 72);
  assert.equal(s.round, 12);
  assert.equal(s.winner, 'draw');
  assert.equal(executeJoint(s, [step('p-vanguard', 'wait')]).ok, false);
  assert.equal(aiStep(s).ok, false);
  const counted = createGame('standard');
  for (const actor of counted.units.filter(u => u.side === 'player')) actor.hp = 1;
  unit(counted, 'e-healer').hp = 0;
  finishWaiting(counted);
  assert.equal(counted.winner, 'player');
});

function seeded(seed) {
  return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t ^= t + Math.imul(t ^ t >>> 7, 61 | t); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
function candidates(s, excluded = new Set(), ordinaryOnly = false) {
  const choices = [];
  for (const actor of s.units.filter(u => u.side === s.side && living(u) && !excluded.has(u.id))) {
    if (!actor.acted) {
      for (const square of getMoves(s, actor.id)) {
        const clone = structuredClone(s), copy = unit(clone, actor.id);
        Object.assign(copy, { x: square.x, y: square.y });
        for (const skillId of [...ROLES[actor.role].skills, 'recover', 'wait']) {
          for (const targetId of getTargets(clone, actor.id, skillId)) {
            const target = unit(clone, targetId), p = previewSkill(clone, actor.id, skillId, targetId);
            let score = p.amount || 0;
            if (p.type === 'attack' && p.amount >= target.hp) score += 150;
            if (p.type === 'heal') score *= 0.9;
            if (skillId === 'bolt') score += target.statuses.burning ? 4 : 13;
            if (skillId === 'recover') score += p.resourceGain * 7;
            if (skillId === 'wait') score = -Math.min(...clone.units.filter(u => u.side !== actor.side && living(u)).map(u => distance(copy, u))) / 2;
            score -= square.distance * 0.05;
            choices.push({ step: step(actor.id, skillId, targetId, key(square) !== key(actor) ? { x: square.x, y: square.y } : undefined), score });
          }
        }
      }
    }
    if (!ordinaryOnly) for (const skillId of ROLES[actor.role].tactics) {
      for (const targetId of getTacticTargets(s, actor.id, skillId)) {
        const target = unit(s, targetId);
        const score = skillId === 'firstaid' ? previewSkill(s, actor.id, skillId, targetId).amount : skillId === 'clarity' ? target.statuses.sealed ? 14 : 2 : skillId === 'rally' ? 10 : 9;
        choices.push({ step: step(actor.id, skillId, targetId), score });
      }
    }
  }
  return choices;
}
function takeDiverse(choices, rng, count = 10) {
  // Include different roles and ordinary/tactical choices, so one high-damage
  // actor cannot suppress every legal pair from the simulation policy.
  const groups = new Map();
  for (const choice of choices) {
    const id = choice.step.actorId + ':' + Boolean(SKILLS[choice.step.skillId].tactical);
    const values = groups.get(id) || [];
    values.push(choice); groups.set(id, values);
  }
  const selected = [];
  for (const values of groups.values()) {
    values.sort((a, b) => b.score - a.score);
    selected.push(values[0]);
    if (values.length > 1) selected.push(values[1 + Math.floor(rng() * (values.length - 1))]);
  }
  return selected.slice(0, count);
}
function choosePlayerPlan(s, rng, policy) {
  const first = candidates(s), choices = [];
  for (const item of first.filter(value => !SKILLS[value.step.skillId].tactical)) {
    const preview = previewJoint(s, [item.step]);
    if (preview.ok) choices.push({ plan: [item.step], score: item.score });
  }
  if (s.resources.player >= 1) {
    for (const item of takeDiverse(first, rng)) {
      const projected = getPlanningState(s, [item.step]);
      const second = candidates(projected, new Set([item.step.actorId]), !!SKILLS[item.step.skillId].tactical);
      for (const next of takeDiverse(second, rng, 6)) {
        const plan = [item.step, next.step], preview = previewJoint(s, plan);
        if (preview.ok) choices.push({ plan, score: item.score + next.score - 6 });
      }
    }
  }
  assert(choices.length, 'A player turn always needs a legal plan');
  if (policy === 'mixed') for (const choice of choices) choice.score += rng() * 18;
  return policy === 'random' ? choices[Math.floor(rng() * choices.length)].plan : choices.sort((a, b) => b.score - a.score)[0].plan;
}

// Independent event-level audit: geometry is updated only when its movement
// event occurs; costs and ordinary activations are checked at their own events.
function auditGroup(before, result, after, summary) {
  const view = structuredClone(before), points = { ...before.resources };
  const actors = new Set(), normals = new Set();
  let ended = false, starts = 0, index = -1;
  assert(!result.events.some(event => event.type === 'reaction'));
  for (const event of result.events) {
    const actor = unit(view, event.actorId), target = unit(view, event.targetId);
    if (event.type === 'joint-start') {
      starts++;
      assert.equal(event.side, before.side);
      assert.equal(event.cost, event.actorIds.length - 1);
      assert(points[event.side] >= event.cost);
      points[event.side] -= event.cost;
      assert.equal(event.resourceAfter, points[event.side]);
      summary.groups[event.cost ? 'joint' : 'single']++;
    }
    if (event.type === 'joint-step') {
      assert(!ended);
      assert.equal(event.index, ++index);
      assert(!actors.has(actor.id), 'A group cannot repeat an actor');
      actors.add(actor.id);
      assert.equal(actor.side, before.side);
      assert(living(actor));
      assert(!actor.acted || event.tactical, 'Only tactics can use an already-acted role');
    }
    if (event.type === 'move') {
      assert(referenceMoves(view, actor).has(key(event.to)), 'Normal movement must use an available route within the movement budget');
      Object.assign(actor, event.to);
    }
    if (event.type === 'displace') {
      assert.equal(distance(actor, event.to), 1);
      assert(event.to.x >= 0 && event.to.x < BOARD.width && event.to.y >= 0 && event.to.y < BOARD.height);
      assert(!pillar(event.to));
      assert(!view.units.some(u => living(u) && u.id !== actor.id && key(u) === key(event.to)));
      const source = unit(view, event.sourceId);
      assert.equal(distance(source, actor), 1);
      assert.equal(event.to.x, actor.x + Math.sign(actor.x - source.x));
      assert.equal(event.to.y, actor.y + Math.sign(actor.y - source.y));
      Object.assign(actor, event.to);
      summary.pushes++;
    }
    if (event.type === 'damage') {
      assert(actor && target && actor.side !== target.side && living(actor) && living(target));
      assert(distance(actor, target) <= SKILLS[event.skillId].range, 'Damage cannot ignore range');
      assert(hasLineOfSight(actor, target), 'Damage cannot pass through the pillar');
      target.hp = Math.max(0, target.hp - event.amount);
    }
    if (event.type === 'dot') {
      assert(ended, 'DoT belongs to end-of-round resolution after the joint group');
      assert(target && living(target));
      target.hp = Math.max(0, target.hp - event.amount);
      summary.dots++;
      // DoT is already attached; no current range, sight, or living-source requirement.
    }
    if (event.type === 'guard' || event.type === 'tactic') {
      assert(ROLES[actor.role].tactics.includes(event.skillId));
      assert(target && living(target) && target.side === actor.side);
      assert(distance(actor, target) <= SKILLS[event.skillId].range && hasLineOfSight(actor, target));
      assert((actor.cooldowns[event.skillId] || 0) <= event.round);
      assert(!actor.statuses.sealed || event.skillId === 'clarity');
      assert.equal(event.cost, 0, 'The upfront joint fee includes its tactical step');
      assert.equal(event.resourceAfter, points[actor.side]);
      if (event.skillId === 'firstaid') target.hp = Math.min(target.maxHp, target.hp + event.amount);
      summary.tactics++;
    }
    if (event.type === 'heal') {
      assert(distance(actor, target) <= SKILLS[event.skillId].range && hasLineOfSight(actor, target));
      target.hp = Math.min(target.maxHp, target.hp + event.amount);
    }
    if (event.type === 'recover') {
      actor.hp = Math.min(actor.maxHp, actor.hp + event.amount);
      points[actor.side] = Math.min(2, points[actor.side] + 1);
      assert.equal(event.resourceAfter, points[actor.side]);
      summary.recoveries++;
    }
    if (event.type === 'activation-end') {
      assert(!ended);
      assert(!normals.has(actor.id)); normals.add(actor.id);
      actor.acted = true;
    }
    if (event.type === 'joint-end') { ended = true; assert(normals.size >= 1); }
    if (event.type === 'round') {
      assert(ended, 'Round refresh must follow the whole group');
      for (const side of ['player', 'enemy']) points[side] = Math.min(2, points[side] + 1);
    }
    if (event.type === 'end') assert(ended);
  }
  assert.equal(starts, 1);
  assert(ended);
  assert.deepEqual(points, after.resources);
}

test('Twelve seeded joint matches cover all modes and policies without illegal geometry, resource use, or reaction pauses', () => {
  const summary = { matches: 0, player: 0, enemy: 0, draw: 0, minRound: 12, maxRound: 0, groups: { single: 0, joint: 0 }, tactics: 0, recoveries: 0, pushes: 0, dots: 0 };
  for (let i = 1; i <= 12; i++) {
    const state = createGame(['guided', 'standard', 'joint'][(i - 1) % 3]);
    const rng = seeded(i), policy = ['random', 'mixed', 'greedy'][Math.floor((i - 1) / 3) % 3];
    let groups = 0;
    while (!state.winner) {
      assert(++groups <= 90, 'Match stalled'); invariant(state);
      const before = structuredClone(state);
      const result = state.side === 'enemy' ? ok(aiStep(state)) : ok(executeJoint(state, choosePlayerPlan(state, rng, policy)));
      auditGroup(before, result, state, summary);
    }
    invariant(state); summary.matches++; summary[state.winner]++;
    summary.minRound = Math.min(summary.minRound, state.round); summary.maxRound = Math.max(summary.maxRound, state.round);
  }
  assert(summary.groups.single > 0 && summary.groups.joint > 0);
  assert(summary.tactics > 0 && summary.recoveries > 0);
  return summary;
});

console.log(JSON.stringify({ engineSha256: createHash('sha256').update(source).digest('hex'), pillars: BOARD.pillars, passed: results.filter(result => result.ok).length, failed: results.filter(result => !result.ok).length, results }, null, 2));
process.exitCode = results.some(result => !result.ok) ? 1 : 0;

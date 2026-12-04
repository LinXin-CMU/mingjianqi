import assert from 'node:assert/strict';
import { BOARD, MOVE_RANGE, SKILLS, createGame, executeAction, previewAction, endAction, getMoves, getTargets, getPositionPreview, hasLineOfSight } from './dist/engine.js';
import { walkPath } from './dist/combat-state.js';

const results = [];
function test(name, run) { try { results.push({ name, ok: true, detail: run() }); } catch (error) { results.push({ name, ok: false, error: error.stack }); } }
const unit = (s, id) => s.units.find(u => u.id === id);
const ok = r => { assert.equal(r.ok, true, r.error); return r; };
const command = (s, actorId, skillId, targetId, move) => executeAction(s, { actorId, skillId, targetId, ...(move ? { move } : {}) });

test('All three openings retain the existing large map and six distinct legal positions', () => {
  assert.deepEqual([BOARD.width, BOARD.height, MOVE_RANGE], [9, 7, 2]);
  assert.deepEqual(BOARD.pillars, [{ x: 4, y: 1 }, { x: 4, y: 5 }]);
  for (const mode of ['standard', 'guided', 'joint']) {
    const s = createGame(mode), occupied = new Set();
    for (const u of s.units) {
      assert.ok(Number.isInteger(u.x) && Number.isInteger(u.y));
      assert.ok(u.x >= 0 && u.x < BOARD.width && u.y >= 0 && u.y < BOARD.height);
      assert.ok(!BOARD.pillars.some(p => p.x === u.x && p.y === u.y));
      occupied.add(`${u.x},${u.y}`); assert.equal(u.ap, 0);
    }
    assert.equal(occupied.size, 6); assert.equal(s.activeActor, null); assert.equal(s.pendingReaction, null);
  }
});

test('Opening movement choices have real unobstructed paths of at most two steps', () => {
  const s = createGame('standard'), before = structuredClone(s);
  for (const actor of s.units.filter(u => u.side === 'player')) for (const to of getMoves(s, actor.id)) {
    const path = walkPath(s, actor.id, to);
    assert.ok(path.length >= 1 && path.length <= MOVE_RANGE + 1);
    assert.deepEqual(path[0], { x: actor.x, y: actor.y });
    assert.deepEqual(path.at(-1), { x: to.x, y: to.y });
    for (let i = 1; i < path.length; i++) assert.equal(Math.abs(path[i].x - path[i - 1].x) + Math.abs(path[i].y - path[i - 1].y), 1);
  }
  assert.deepEqual(s, before);
  assert.ok(getMoves(s, 'p-vanguard').some(p => p.x === 4 && p.y === 2));
  assert.ok(!getMoves(s, 'p-vanguard').some(p => p.x === 6 && p.y === 3));
});

test('Forged first moves fail atomically before activation, fees or cooldowns change', () => {
  const s = createGame('standard');
  for (const move of [{ x: -1, y: 3 }, { x: 9, y: 3 }, { x: 4, y: 1 }, { x: 2, y: 2 }, { x: 5, y: 3 }, { x: 6, y: 3 }, { x: 3.5, y: 3 }, { x: NaN, y: 3 }]) {
    const before = structuredClone(s);
    assert.equal(command(s, 'p-vanguard', 'ironwall', 'p-vanguard', move).ok, false);
    assert.deepEqual(s, before);
    assert.equal(endAction(s, 'p-vanguard', move).ok, false); assert.deepEqual(s, before);
  }
});

test('First-move previews use the new position while staying pure and match execution', () => {
  const s = createGame('standard'), before = structuredClone(s);
  assert.ok(!getTargets(s, 'p-vanguard', 'heavy').includes('e-vanguard'));
  const intent = { actorId: 'p-vanguard', skillId: 'heavy', targetId: 'e-vanguard', move: { x: 4, y: 3 } };
  const p = ok(previewAction(s, intent)); assert.deepEqual(s, before);
  ok(executeAction(s, intent)); assert.deepEqual(s, p.state);
  assert.equal(unit(s, 'e-vanguard').hp, unit(before, 'e-vanguard').hp - SKILLS.heavy.power);
});

test('Pillars block attack and rescue, while adjacent open lanes remain usable', () => {
  const s = createGame('standard');
  Object.assign(unit(s, 'p-mage'), { x: 3, y: 1 });
  Object.assign(unit(s, 'e-mage'), { x: 5, y: 1 });
  assert.equal(hasLineOfSight(unit(s, 'p-mage'), unit(s, 'e-mage')), false);
  assert.ok(!getTargets(s, 'p-mage', 'burst').includes('e-mage'));
  const before = structuredClone(s);
  assert.equal(command(s, 'p-mage', 'burst', 'e-mage').ok, false); assert.deepEqual(s, before);
  Object.assign(unit(s, 'p-mage'), { x: 3, y: 2 }); Object.assign(unit(s, 'e-mage'), { x: 5, y: 2 });
  assert.ok(getTargets(s, 'p-mage', 'burst').includes('e-mage'));
  Object.assign(unit(s, 'p-healer'), { x: 3, y: 5 }); Object.assign(unit(s, 'p-vanguard'), { x: 5, y: 5 });
  for (const skillId of ['heal', 'cleanse', 'guard', 'firstaid']) assert.ok(!getTargets(s, 'p-healer', skillId).includes('p-vanguard'));
});

test('Breach pushes one cell only when free and still pays its fee when a push is blocked', () => {
  const setups = [
    { label: 'open', expect: [5, 3], setup: () => {} },
    { label: 'occupied', expect: [4, 3], setup: s => Object.assign(unit(s, 'e-mage'), { x: 5, y: 3 }) },
    { label: 'pillar', expect: [3, 1], setup: s => { Object.assign(unit(s, 'p-vanguard'), { x: 2, y: 1 }); Object.assign(unit(s, 'e-vanguard'), { x: 3, y: 1 }); } },
    { label: 'boundary', expect: [8, 3], setup: s => { Object.assign(unit(s, 'p-vanguard'), { x: 7, y: 3 }); Object.assign(unit(s, 'e-vanguard'), { x: 8, y: 3 }); } },
  ];
  for (const sample of setups) {
    const s = createGame('standard'); Object.assign(unit(s, 'e-vanguard'), { x: 4, y: 3 }); sample.setup(s);
    const hp = unit(s, 'e-vanguard').hp, r = ok(command(s, 'p-vanguard', 'breach', 'e-vanguard'));
    assert.deepEqual([unit(s, 'e-vanguard').x, unit(s, 'e-vanguard').y], sample.expect, sample.label);
    assert.equal(r.events.filter(e => e.type === 'displace').length, sample.label === 'open' ? 1 : 0);
    assert.equal(unit(s, 'e-vanguard').hp, hp - SKILLS.breach.power);
    assert.equal(unit(s, 'e-vanguard').statuses.breached, s.round);
    assert.equal(unit(s, 'p-vanguard').ap, 3 - SKILLS.breach.cost); assert.equal(unit(s, 'p-vanguard').cooldowns.breach, 3);
  }
});

test('Position previews expose attack reach and loss of healer support without mutations', () => {
  const s = createGame('standard');
  unit(s, 'p-healer').y = 5; unit(s, 'e-vanguard').x = 6;
  const before = structuredClone(s), current = getPositionPreview(s, 'p-vanguard', 3, 3), ahead = getPositionPreview(s, 'p-vanguard', 5, 3);
  assert.equal(current.supported, true); assert.equal(ahead.supported, false);
  assert.ok(ahead.attackable.includes('e-vanguard')); assert.deepEqual(s, before);
});

test('Dead units cease blocking paths and can never be healed or selected for an activation', () => {
  const s = createGame('standard'); unit(s, 'p-mage').hp = 0;
  assert.ok(getMoves(s, 'p-vanguard').some(p => p.x === 2 && p.y === 2));
  assert.ok(!getTargets(s, 'p-healer', 'heal').includes('p-mage'));
  const before = structuredClone(s);
  assert.equal(command(s, 'p-healer', 'heal', 'p-mage').ok, false);
  assert.equal(endAction(s, 'p-mage').ok, false); assert.deepEqual(s, before);
});

console.log(JSON.stringify({ suite: 'spatial-integration', passed: results.filter(r => r.ok).length,
  failed: results.filter(r => !r.ok).length, results }, null, 2));
process.exitCode = results.some(r => !r.ok) ? 1 : 0;

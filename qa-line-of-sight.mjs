import assert from 'node:assert/strict';
import { BOARD, hasLineOfSight } from './dist/engine.js';
import { hasLineOfSight as clockSight, createClockGame, getClockTargets, getClockGroundTargets,
  getClockMoves, previewClockSkill, executeClockAction } from './dist/clock-engine.js';

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('PASS', name); };
const point = (x, y) => ({ x, y });
const unit = (s, id) => s.units.find(u => u.id === id);
const place = (s, id, x, y) => Object.assign(unit(s, id), { x, y });
const game = () => createClockGame('standard', {
  playerLineup: ['aoxue', 'zixia', 'lijing'], enemyLineup: ['yijin', 'bingxin', 'yunchang'],
});
const cast = (s, actorId, skillId, targetId) => executeClockAction(s, { actorId, skillId, targetId });

test('the clock engine and the shared engine use the same sight rule', () => {
  assert.equal(clockSight, hasLineOfSight);
});

test('all four 45-degree corner grazes pass in both directions at either pillar', () => {
  for (const p of BOARD.pillars) {
    const neighbors = [point(p.x - 1, p.y), point(p.x, p.y - 1), point(p.x + 1, p.y), point(p.x, p.y + 1)];
    for (let i = 0; i < neighbors.length; i++) {
      const a = neighbors[i], b = neighbors[(i + 1) % neighbors.length];
      assert.equal(hasLineOfSight(a, b), true);
      assert.equal(hasLineOfSight(b, a), true);
    }
  }
});

test('long and shallow tangents pass, while actual interior crossings stay blocked', () => {
  const cases = [
    [point(2, 0), point(5, 3), true],
    [point(2, 1), point(5, 2), true],
    [point(2, 5), point(5, 4), true],
    [point(2, 1), point(6, 2), false],
    [point(3, 0), point(5, 2), false],
    [point(3, 2), point(5, 0), false],
    [point(3, 4), point(5, 6), false],
    [point(3, 1), point(5, 1), false],
    [point(4, 0), point(4, 2), false],
    [point(4, 0), point(4, 6), false],
    [point(3, 2), point(5, 2), true],
    [point(3, 0), point(3, 6), true],
  ];
  for (const [a, b, expected] of cases) {
    assert.equal(hasLineOfSight(a, b), expected, JSON.stringify({ a, b }));
    assert.equal(hasLineOfSight(b, a), expected, JSON.stringify({ a: b, b: a }));
  }
});

test('sight is symmetric for every board-cell pair and rejects pillar endpoints', () => {
  const cells = Array.from({ length: BOARD.width * BOARD.height }, (_, i) => point(i % BOARD.width, Math.floor(i / BOARD.width)));
  for (const a of cells) for (const b of cells) assert.equal(hasLineOfSight(a, b), hasLineOfSight(b, a));
  for (const p of BOARD.pillars) for (const cell of cells) {
    assert.equal(hasLineOfSight(p, cell), false);
    assert.equal(hasLineOfSight(cell, p), false);
  }
  assert.equal(hasLineOfSight(point(0, 0), point(0, 0)), true);
  assert.equal(hasLineOfSight(point(8, 6), point(8, 6)), true);
});

test('malformed, off-board and noninteger endpoints fail without stepping a ray', () => {
  for (const invalid of [null, undefined, {}, point(NaN, 1), point(Infinity, 1), point(1, -Infinity),
    point(-1, 0), point(9, 0), point(0, 7), point(1.5, 2), point(2, 1.5), point('1', 2)]) {
    assert.equal(hasLineOfSight(invalid, point(2, 2)), false);
    assert.equal(hasLineOfSight(point(2, 2), invalid), false);
  }
});

test('attack targeting, preview and execution accept a corner graze but reject a through-pillar shot', () => {
  const s = game(); place(s, 'p-zixia', 3, 1); place(s, 'e-bingxin', 4, 2);
  assert.ok(getClockTargets(s, 'p-zixia', 'zixia_sixiang').includes('e-bingxin'));
  assert.equal(previewClockSkill(s, 'p-zixia', 'zixia_sixiang', 'e-bingxin').ok, true);
  const r = cast(s, 'p-zixia', 'zixia_sixiang', 'e-bingxin'); assert.ok(r.ok, r.error);
  assert.equal(unit(s, 'e-bingxin').hp, unit(s, 'e-bingxin').maxHp - 24);
  const blocked = game(); place(blocked, 'p-zixia', 3, 1); place(blocked, 'e-bingxin', 5, 1);
  assert.equal(getClockTargets(blocked, 'p-zixia', 'zixia_sixiang').includes('e-bingxin'), false);
  assert.equal(previewClockSkill(blocked, 'p-zixia', 'zixia_sixiang', 'e-bingxin').ok, false);
  const before = structuredClone(blocked);
  assert.equal(cast(blocked, 'p-zixia', 'zixia_sixiang', 'e-bingxin').ok, false);
  assert.deepEqual(blocked, before);
});

test('healing and ground-field placement share the new corner rule', () => {
  const s = game(); place(s, 'p-lijing', 3, 1); place(s, 'p-aoxue', 4, 2); unit(s, 'p-aoxue').hp = 40;
  assert.ok(getClockTargets(s, 'p-lijing', 'lijing_lizhen').includes('p-aoxue'));
  const r = cast(s, 'p-lijing', 'lijing_lizhen', 'p-aoxue'); assert.ok(r.ok, r.error);
  assert.equal(unit(s, 'p-aoxue').hp, 64);
  const fields = game(); place(fields, 'p-zixia', 3, 1);
  const targets = getClockGroundTargets(fields, 'p-zixia', 'zixia_pocangqiong');
  assert.ok(targets.some(p => p.x === 4 && p.y === 2));
  assert.equal(targets.some(p => p.x === 5 && p.y === 1), false);
  assert.equal(targets.some(p => p.x === 4 && p.y === 1), false);
  const field = executeClockAction(fields, { actorId: 'p-zixia', skillId: 'zixia_pocangqiong', targetPoint: point(4, 2) });
  assert.ok(field.ok, field.error);
});

test('charge landings and diagonal knockbacks can graze a pillar corner', () => {
  const s = game(); place(s, 'p-aoxue', 3, 1); place(s, 'e-yijin', 4, 3);
  unit(s, 'p-aoxue').statuses.mounted = { name: '骑乘', sourceId: 'p-aoxue', moveRange: 5 };
  const charge = previewClockSkill(s, 'p-aoxue', 'aoxue_duanhun', 'e-yijin');
  assert.equal(charge.ok, true); assert.deepEqual(charge.chargeTo, point(4, 2));
  assert.ok(cast(s, 'p-aoxue', 'aoxue_duanhun', 'e-yijin').ok);
  assert.deepEqual(point(unit(s, 'p-aoxue').x, unit(s, 'p-aoxue').y), point(4, 2));
  const pushed = game(); place(pushed, 'e-yijin', 3, 1);
  const knockback = previewClockSkill(pushed, 'p-zixia', 'zixia_jiuzhuan', 'e-yijin');
  assert.equal(knockback.ok, true); assert.deepEqual(knockback.pushPath, [point(4, 0)]);
  assert.ok(cast(pushed, 'p-zixia', 'zixia_jiuzhuan', 'e-yijin').ok);
  assert.deepEqual(point(unit(pushed, 'e-yijin').x, unit(pushed, 'e-yijin').y), point(4, 0));
});

test('movement still cannot enter pillars and diagonal neighbors still cost two steps', () => {
  const s = game(); place(s, 'p-aoxue', 3, 1);
  const moves = getClockMoves(s, 'p-aoxue');
  assert.equal(moves.some(p => p.x === 4 && p.y === 1), false);
  assert.equal(moves.find(p => p.x === 4 && p.y === 2)?.distance, 2);
  assert.equal(moves.find(p => p.x === 4 && p.y === 0)?.distance, 2);
});

console.log(`Line of sight: ${passed} checks passed.`);

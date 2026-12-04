import assert from 'node:assert/strict';
import { BOARD, CLOCK_RULES, CLOCK_SKILLS, CLOCK_ROLES, createClockGame, getClockActionState,
  getClockMoves, getClockTargets, getClockSkillState, previewClockSkill, executeClockMove,
  executeClockAction, waitClockActor, aiClockStep, getClockControl, getClockTimeline } from './dist/clock-engine.js';

const unit = (s, id) => s.units.find(u => u.id === id);
const cast = (s, actorId, skillId, targetId = actorId) => executeClockAction(s, { actorId, skillId, targetId });
let passed = 0;
function test(name, fn) { fn(); passed++; console.log('PASS', name); }
function isolatedAt(tick = 0, actorId = 'p-healer') {
  const s = createClockGame('standard'); s.tick = tick; s.side = unit(s, actorId).side;
  s.units.forEach(u => { u.readyAt = 90; });
  unit(s, actorId).readyAt = tick;
  return s;
}
function advanceTo(s, tick, actorId = 'p-healer') {
  let cap = 100;
  while (s.tick < tick && !s.winner && cap-- > 0) {
    const r = waitClockActor(s, actorId); assert.ok(r.ok, r.error);
  }
  assert.ok(cap > 0); assert.equal(s.tick, tick);
}
function invariant(s) {
  assert.ok(Number.isInteger(s.tick) && s.tick >= 0);
  const cells = new Set();
  for (const u of s.units) {
    assert.ok(u.hp >= 0 && u.hp <= u.maxHp);
    assert.ok(Number.isInteger(u.readyAt));
    if (u.hp > 0) {
      const cell = `${u.x},${u.y}`;
      assert.ok(!cells.has(cell), 'overlapping living units'); cells.add(cell);
      assert.ok(u.x >= 0 && u.x < BOARD.width && u.y >= 0 && u.y < BOARD.height);
      assert.ok(!BOARD.pillars.some(p => p.x === u.x && p.y === u.y));
    } else assert.equal(u.respawnAt, null);
  }
  if (!s.winner) assert.ok(s.units.some(u => getClockActionState(s, u.id).ready));
}

test('fixed original board, full-health openings, personal clocks and five skills per role', () => {
  assert.deepEqual(BOARD.pillars, [{ x: 4, y: 1 }, { x: 4, y: 5 }]);
  const s = createClockGame(); assert.equal(s.tick, 0); assert.equal(s.side, 'player');
  assert.equal(unit(s, 'e-vanguard').x, 4);
  assert.equal(s.resources, undefined);
  for (const u of s.units) { assert.equal(u.hp, u.maxHp); assert.equal(u.readyAt, 0); assert.equal(u.ap, undefined); }
  for (const role of ['vanguard', 'mage', 'healer']) assert.equal(CLOCK_ROLES[role].skills.length, 5);
  for (const skill of Object.values(CLOCK_SKILLS)) assert.ok(skill.timeCost >= 1);
});

test('tempo lesson lets a short strike secure a second action before the enemy is ready', () => {
  const s = createClockGame('tempo');
  assert.equal(s.mode, 'tempo'); assert.equal(s.tick, 10); assert.equal(s.lastScoreTick, 10);
  assert.equal(getClockControl(s).nextScoreAt, null);
  assert.deepEqual(s.events[0].readyIds, ['p-vanguard']);
  assert.equal(unit(s, 'p-vanguard').hp, 40); assert.equal(unit(s, 'e-vanguard').hp, 70);
  for (const u of s.units.filter(u => u.role !== 'vanguard')) {
    assert.equal(u.readyAt, 14); assert.equal(u.hp, u.maxHp);
  }
  const first = cast(s, 'p-vanguard', 'strike', 'e-vanguard'); assert.ok(first.ok, first.error);
  assert.equal(first.events.some(e => e.type === 'score'), false);
  assert.equal(s.tick, 12); assert.equal(s.side, 'player'); assert.equal(s.winner, null);
  assert.equal(unit(s, 'e-vanguard').hp, 46); assert.equal(unit(s, 'e-vanguard').readyAt, 13);
  assert.equal(getClockSkillState(s, 'p-vanguard', 'heavy').ready, true);
  const second = cast(s, 'p-vanguard', 'heavy', 'e-vanguard'); assert.ok(second.ok, second.error);
  assert.equal(s.winner, 'player'); assert.equal(s.endReason, 'lesson'); assert.equal(s.tick, 12);
  assert.deepEqual(s.scores, { player: 0, enemy: 0 }); assert.equal(s.actions, 2);
  assert.equal(second.events.at(-1).type, 'end'); assert.equal(second.events.at(-1).reason, 'lesson');
  assert.equal(second.events.some(e => e.type === 'time' || e.type === 'turn'), false);
  assert.equal(aiClockStep(s).ok, false);
  invariant(s);
});

test('tempo lesson AI punishes opening heavy and stops on the knockout without advancing to T14', () => {
  const s = createClockGame('tempo');
  const first = cast(s, 'p-vanguard', 'heavy', 'e-vanguard'); assert.ok(first.ok, first.error);
  assert.equal(first.events.some(e => e.type === 'score'), false);
  assert.equal(s.tick, 13); assert.equal(s.side, 'enemy'); assert.equal(s.winner, null);
  assert.equal(unit(s, 'e-vanguard').hp, 18); assert.equal(unit(s, 'p-vanguard').readyAt, 14);
  const reply = aiClockStep(s); assert.ok(reply.ok, reply.error);
  const castEvent = reply.events.find(e => e.type === 'skill');
  assert.equal(castEvent.actorId, 'e-vanguard'); assert.equal(castEvent.skillId, 'heavy');
  assert.equal(castEvent.targetId, 'p-vanguard'); assert.equal(unit(s, 'p-vanguard').hp, 0);
  assert.equal(s.winner, 'enemy'); assert.equal(s.endReason, 'lesson'); assert.equal(s.tick, 13);
  assert.deepEqual(s.scores, { player: 0, enemy: 0 }); assert.equal(s.actions, 2);
  assert.equal(reply.events.at(-1).reason, 'lesson');
  assert.equal(reply.events.some(e => e.type === 'time' || e.type === 'turn'), false);
  invariant(s);
});

test('preview and invalid commands never mutate combat or history', () => {
  const s = createClockGame(), before = structuredClone(s);
  const p = previewClockSkill(s, 'p-vanguard', 'heavy', 'e-vanguard');
  assert.equal(p.amount, 52); assert.equal(p.cost, 4); assert.equal(p.nextReadyAt, 4);
  assert.deepEqual(s, before);
  for (const intent of [null, { actorId: 'p-vanguard', skillId: 'heal', targetId: 'p-vanguard' },
    { actorId: 'p-vanguard', skillId: 'heavy', targetId: 'e-healer' },
    { actorId: 'e-vanguard', skillId: 'heavy', targetId: 'p-vanguard' }]) {
    assert.equal(executeClockAction(s, intent).ok, false); assert.deepEqual(s, before);
  }
  assert.equal(executeClockMove(s, 'p-vanguard', { x: 4, y: 1 }).ok, false); assert.deepEqual(s, before);
});

test('confirmed movement immediately changes position and locks exactly that actor', () => {
  const s = createClockGame('standard');
  const r = executeClockMove(s, 'p-vanguard', { x: 4, y: 3 }); assert.ok(r.ok);
  assert.equal(unit(s, 'p-vanguard').x, 4); assert.equal(s.tick, 0); assert.equal(s.side, 'player');
  assert.equal(s.activeActor, 'p-vanguard'); assert.equal(s.moved, true);
  assert.equal(r.events[0].snapshot.units.find(u => u.id === 'p-vanguard').x, 4);
  const moved = structuredClone(s);
  assert.equal(executeClockMove(s, 'p-vanguard', { x: 4, y: 4 }).ok, false); assert.deepEqual(s, moved);
  assert.equal(waitClockActor(s, 'p-mage').ok, false); assert.deepEqual(s, moved);
  assert.equal(getClockMoves(s, 'p-vanguard').length, 0);
  const done = waitClockActor(s, 'p-vanguard'); assert.ok(done.ok);
  assert.equal(done.events[0].cost, 2); assert.equal(unit(s, 'p-vanguard').readyAt, 2);
  assert.equal(s.activeActor, null); assert.equal(s.side, 'enemy');
});

test('no-move waits take one tick; one-tick skills after movement take at least two', () => {
  const s = createClockGame(); assert.ok(waitClockActor(s, 'p-vanguard').ok); assert.equal(unit(s, 'p-vanguard').readyAt, 1);
  const t = createClockGame(); unit(t, 'p-vanguard').hp = 20;
  assert.ok(executeClockMove(t, 'p-healer', { x: 3, y: 4 }).ok);
  const p = previewClockSkill(t, 'p-healer', 'firstaid', 'p-vanguard');
  assert.equal(p.cost, 2); assert.equal(p.amount, 42);
  assert.ok(cast(t, 'p-healer', 'firstaid', 'p-vanguard').ok); assert.equal(unit(t, 'p-healer').readyAt, 2);
});

test('heavy immediately hands control away; personal recovery and skill cooldown differ', () => {
  const s = createClockGame(); assert.ok(cast(s, 'p-vanguard', 'heavy', 'e-vanguard').ok);
  assert.equal(unit(s, 'e-vanguard').hp, 38); assert.equal(s.side, 'enemy'); assert.equal(s.tick, 0);
  assert.equal(unit(s, 'p-vanguard').readyAt, 4); assert.equal(unit(s, 'p-vanguard').cooldowns.heavy, 8);
  assert.equal(unit(s, 'p-healer').readyAt, 0);
  s.tick = 4; s.side = 'player';
  assert.equal(getClockActionState(s, 'p-vanguard').ready, true);
  assert.equal(getClockSkillState(s, 'p-vanguard', 'heavy').remaining, 4);
  assert.equal(getClockSkillState(s, 'p-vanguard', 'strike').ready, true);
  s.tick = 8; assert.equal(getClockSkillState(s, 'p-vanguard', 'heavy').ready, true);
});

test('equal clocks alternate sides; a sole ready side can act again after time advances', () => {
  const s = createClockGame();
  for (const id of ['p-vanguard', 'e-vanguard', 'p-mage', 'e-mage', 'p-healer', 'e-healer']) {
    assert.equal(s.side, unit(s, id).side); assert.ok(waitClockActor(s, id).ok);
  }
  assert.equal(s.tick, 1); assert.equal(s.side, 'player');
  const t = isolatedAt(0, 'p-mage');
  assert.ok(waitClockActor(t, 'p-mage').ok); assert.equal(t.tick, 1); assert.equal(t.side, 'player');
  assert.ok(waitClockActor(t, 'p-mage').ok); assert.equal(t.tick, 2);
});

test('seal adds recovery once, while clarity removes negatives before its own recovery', () => {
  const s = createClockGame(); const v = unit(s, 'p-vanguard');
  v.statuses.sealed = { sourceId: 'e-mage', extraTime: 2, expiresAt: 6 };
  assert.equal(previewClockSkill(s, v.id, 'heavy', 'e-vanguard').cost, 6);
  assert.ok(cast(s, v.id, 'heavy', 'e-vanguard').ok); assert.equal(v.readyAt, 6); assert.equal(v.statuses.sealed, undefined);
  const t = createClockGame(); const m = unit(t, 'p-mage');
  m.statuses.sealed = { sourceId: 'e-mage', extraTime: 2, expiresAt: 6 };
  m.statuses.burning = { sourceId: 'e-mage', power: 12, ticks: 2, nextTick: 2 };
  m.statuses.breached = { sourceId: 'e-vanguard', expiresAt: 4 };
  assert.equal(getClockSkillState(t, m.id, 'clarity').cost, 1);
  assert.ok(cast(t, m.id, 'clarity').ok); assert.equal(m.readyAt, 1); assert.deepEqual(m.statuses, {});
});

test('a fixed protection expires exactly at the boundary before periodic damage', () => {
  const s = isolatedAt(3, 'p-healer'), v = unit(s, 'p-vanguard'); v.hp = 50;
  v.statuses.guarded = { sourceId: 'p-healer', power: 60, expiresAt: 4 };
  v.statuses.burning = { sourceId: 'e-mage', power: 12, ticks: 1, nextTick: 4 };
  advanceTo(s, 4); assert.equal(v.statuses.guarded, undefined); assert.equal(v.hp, 38);
  assert.equal(s.events.filter(e => e.type === 'dot').length, 1);
});

test('source death immediately ends protection but existing DOT survives its caster', () => {
  const s = createClockGame(); const h = unit(s, 'e-healer'), v = unit(s, 'e-vanguard');
  h.x = 3; h.y = 2; h.hp = 10;
  v.statuses.guarded = { sourceId: h.id, power: 60, expiresAt: 4 };
  unit(s, 'p-vanguard').statuses.burning = { sourceId: h.id, power: 12, ticks: 2, nextTick: 2 };
  assert.ok(cast(s, 'p-mage', 'bolt', h.id).ok);
  assert.equal(h.hp, 0); assert.equal(v.statuses.guarded, undefined);
  assert.ok(unit(s, 'p-vanguard').statuses.burning);
});

test('DOT refresh replenishes two ticks without postponing the next scheduled hit', () => {
  const s = createClockGame(); const v = unit(s, 'e-vanguard');
  v.statuses.burning = { sourceId: 'p-mage', power: 12, ticks: 1, nextTick: 1 };
  assert.ok(cast(s, 'p-mage', 'bolt', v.id).ok);
  assert.equal(v.statuses.burning.nextTick, 1); assert.equal(v.statuses.burning.ticks, 2);
  assert.equal(v.hp, 80);
});

test('cleanse removes heal reduction before healing and cancels future DOT/control', () => {
  const s = createClockGame(); const v = unit(s, 'p-vanguard'); v.hp = 30;
  v.statuses.breached = { sourceId: 'e-vanguard', expiresAt: 4 };
  v.statuses.sealed = { sourceId: 'e-mage', extraTime: 2, expiresAt: 6 };
  v.statuses.burning = { sourceId: 'e-mage', power: 12, ticks: 2, nextTick: 2 };
  assert.equal(previewClockSkill(s, 'p-healer', 'heal', v.id).amount, 17);
  assert.equal(previewClockSkill(s, 'p-healer', 'cleanse', v.id).amount, 26);
  assert.ok(cast(s, 'p-healer', 'cleanse', v.id).ok); assert.equal(v.hp, 56); assert.deepEqual(v.statuses, {});
});

test('rally persists across its own activation and is consumed by the next direct attack', () => {
  const s = createClockGame(); assert.ok(cast(s, 'p-vanguard', 'rally').ok);
  const v = unit(s, 'p-vanguard'); assert.equal(v.statuses.rallied.power, 28);
  s.tick = 2; s.side = 'player';
  assert.equal(previewClockSkill(s, v.id, 'heavy', 'e-vanguard').rawAmount, 80);
  assert.ok(cast(s, v.id, 'heavy', 'e-vanguard').ok); assert.equal(v.statuses.rallied, undefined);
});

test('simultaneous DOT can eliminate both last survivors before deciding a draw', () => {
  const s = isolatedAt(1, 'p-vanguard');
  for (const u of s.units) if (u.role !== 'vanguard') { u.hp = 0; u.eliminated = true; }
  for (const [id, sourceId] of [['p-vanguard', 'e-mage'], ['e-vanguard', 'p-mage']]) {
    const v = unit(s, id); v.hp = 12; v.statuses.burning = { sourceId, power: 12, ticks: 1, nextTick: 2 };
  }
  const r = waitClockActor(s, 'p-vanguard'); assert.ok(r.ok);
  assert.equal(s.winner, 'draw'); assert.equal(s.endReason, 'elimination');
  assert.deepEqual(s.scores, { player: 0, enemy: 0 });
  assert.equal(r.events.filter(e => e.type === 'death').length, 2);
  assert.equal(r.events.at(-1).type, 'end');
});

test('DOT mitigation is computed for the whole batch before its protection source dies', () => {
  const s = isolatedAt(1, 'p-mage'), v = unit(s, 'p-vanguard'), h = unit(s, 'p-healer');
  h.hp = 12; v.hp = 20;
  v.statuses.guarded = { sourceId: h.id, power: 60, expiresAt: 5 };
  for (const u of [h, v]) u.statuses.burning = { sourceId: 'e-mage', power: 12, ticks: 1, nextTick: 2 };
  s.units.sort((a, b) => Number(b.id === h.id) - Number(a.id === h.id));
  assert.ok(waitClockActor(s, 'p-mage').ok);
  assert.equal(h.hp, 0); assert.equal(v.hp, 15); assert.equal(v.statuses.guarded, undefined);
});

test('standing in the former center never scores, including beyond the old time limit', () => {
  const s = isolatedAt(49, 'p-healer');
  unit(s, 'p-vanguard').x = 4; unit(s, 'p-vanguard').y = 3;
  unit(s, 'e-vanguard').x = 7;
  const events = [];
  while (s.tick < 55) { const r = waitClockActor(s, 'p-healer'); assert.ok(r.ok, r.error); events.push(...r.events); }
  assert.equal(s.winner, null); assert.deepEqual(s.scores, { player: 0, enemy: 0 });
  assert.equal(events.some(e => ['score', 'respawn'].includes(e.type)), false);
  assert.equal(getClockControl(s).nextScoreAt, null);
});

test('one defeat is permanent, while a full team wipe ends immediately', () => {
  const s = createClockGame(); const enemy = unit(s, 'e-vanguard'); enemy.hp = 1;
  assert.ok(cast(s, 'p-vanguard', 'strike', enemy.id).ok);
  assert.equal(s.winner, null); assert.equal(enemy.hp, 0); assert.equal(enemy.respawnAt, null);
  assert.equal(getClockActionState(s, enemy.id).ready, false);
  assert.equal(getClockTimeline(s).find(u => u.id === enemy.id).at, Infinity);
  assert.equal(getClockTimeline(s).find(u => u.id === enemy.id).respawning, false);
  s.units.forEach(u => { u.readyAt = 90; }); s.side = 'player'; unit(s, 'p-healer').readyAt = s.tick;
  advanceTo(s, 7); assert.equal(enemy.hp, 0); assert.equal(s.events.some(e => e.type === 'respawn'), false);
  assert.equal(getClockTargets(s, 'p-healer', 'heal').includes(enemy.id), false);
  for (const u of s.units.filter(u => u.side === 'enemy')) { u.hp = 0; u.eliminated = true; }
  assert.ok(waitClockActor(s, 'p-healer').ok); assert.equal(s.winner, 'player'); assert.equal(s.endReason, 'elimination');
  assert.equal(s.events.at(-1).type, 'end');
});

test('healing and attacks obey pillar LOS; displacement cannot overlap another actor', () => {
  const s = createClockGame(); const m = unit(s, 'p-mage'), e = unit(s, 'e-mage');
  m.x = 3; m.y = 1; e.x = 5; e.y = 1;
  assert.ok(!getClockTargets(s, m.id, 'burst').includes(e.id));
  unit(s, 'e-healer').x = 5; unit(s, 'e-healer').y = 3;
  const p = previewClockSkill(s, 'p-vanguard', 'breach', 'e-vanguard');
  assert.equal(p.pushTo, null); assert.ok(cast(s, 'p-vanguard', 'breach', 'e-vanguard').ok);
  assert.equal(unit(s, 'e-vanguard').x, 4);
});

test('event snapshots stay independent, reveal immediate effects, and contain no nested logs/events', () => {
  const s = createClockGame(); const r = cast(s, 'p-vanguard', 'heavy', 'e-vanguard');
  assert.ok(r.ok); const skill = r.events.find(e => e.type === 'skill'), hit = r.events.find(e => e.type === 'damage');
  assert.equal(skill.snapshot.units.find(u => u.id === 'e-vanguard').hp, 90);
  assert.equal(hit.snapshot.units.find(u => u.id === 'e-vanguard').hp, 38);
  assert.equal(skill.snapshot.units.find(u => u.id === 'p-vanguard').readyAt, 4);
  for (const event of r.events) { assert.equal(event.snapshot.events, undefined); assert.equal(event.snapshot.log, undefined); }
  unit(s, 'e-vanguard').hp = 1; assert.equal(hit.snapshot.units.find(u => u.id === 'e-vanguard').hp, 38);
});

test('both opening modes finish naturally under legal AI with one activation per call', () => {
  for (const mode of ['guided', 'standard']) {
    const s = createClockGame(mode); let steps = 0, deaths = 0, dots = 0, scores = 0;
    while (!s.winner && steps < 240) {
      const oldActions = s.actions, r = aiClockStep(s); assert.ok(r.ok, r.error);
      assert.equal(s.actions, oldActions + 1);
      const skillActors = new Set(r.events.filter(e => ['skill', 'wait'].includes(e.type)).map(e => e.actorId));
      assert.equal(skillActors.size, 1); deaths += r.events.filter(e => e.type === 'death').length;
      dots += r.events.filter(e => e.type === 'dot').length; scores += r.events.filter(e => e.type === 'score' && e.points).length;
      invariant(s); steps++;
    }
    assert.ok(s.winner); assert.ok(steps < 240); assert.ok(deaths > 0); assert.ok(dots > 0); assert.equal(scores, 0);
    console.log(`  ${mode}: ${steps} activations, T${s.tick}, ${s.winner}, ${deaths} knockouts, ${dots} DOT hits`);
    const timeline = getClockTimeline(s); assert.equal(timeline.length, 6);
  }
});

console.log(`Clock engine: ${passed} checks passed.`);

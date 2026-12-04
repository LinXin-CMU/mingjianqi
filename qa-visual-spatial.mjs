import assert from 'node:assert/strict';
import { ACTION_POINTS, SKILLS, createGame, executeAction, previewAction, endAction } from './dist/engine.js';
import { applyVisualEvent } from './dist/combat-state.js';

const byId = (state, id) => state.units.find(unit => unit.id === id);
let checks = 0;

// Each cast exposes only its own costs and effects. Low-cost protection keeps
// the actor active; neither the teammate nor the follow-up damage is advanced.
{
  const before = createGame('standard');
  const intent = { actorId: 'p-vanguard', skillId: 'ironwall', targetId: 'p-vanguard', move: { x: 4, y: 3 } };
  const original = structuredClone(before);
  const preview = previewAction(before, intent);
  assert.ok(preview.ok, preview.error);
  assert.deepEqual(before, original);
  const after = structuredClone(before), view = structuredClone(before);
  const result = executeAction(after, intent);
  assert.ok(result.ok, result.error);
  let started = false, paid = false, protectedNow = false;
  for (const event of result.events) {
    if (event.type === 'skill-start') {
      assert.equal(byId(view, 'p-vanguard').ap, 3);
      assert.equal(byId(view, 'p-vanguard').statuses.ironwall, undefined);
    }
    applyVisualEvent(view, event, after);
    if (event.type === 'activation-start') {
      started = true;
      assert.equal(view.activeActor, 'p-vanguard');
      assert.equal(byId(view, 'p-vanguard').x, 3);
      assert.equal(byId(view, 'p-vanguard').ap, 3);
    }
    if (event.type === 'skill-start') {
      paid = true;
      assert.equal(byId(view, 'p-vanguard').ap, 2);
      assert.equal(byId(view, 'p-vanguard').cooldowns.ironwall, 3);
    }
    if (event.type === 'effect') {
      protectedNow = true;
      assert.ok(byId(view, 'p-vanguard').statuses.ironwall);
    }
    assert.equal(byId(view, 'e-vanguard').hp, 90);
    assert.equal(byId(view, 'p-mage').ap, byId(before, 'p-mage').ap);
    assert.equal(byId(view, 'p-vanguard').acted, false);
  }
  assert.ok(started && paid && protectedNow);
  assert.equal(result.events.some(event => event.type === 'activation-end'), false);
  assert.equal(after.side, 'player');
  assert.equal(after.activeActor, 'p-vanguard');
  assert.equal(byId(after, 'p-vanguard').ap, 2);

  let strikeState = structuredClone(after);
  for (let attack = 1; attack <= 2; attack++) {
    const beforeStrike = structuredClone(strikeState), strikeAfter = structuredClone(strikeState), strikeView = structuredClone(strikeState);
    const hpBefore = byId(beforeStrike, 'e-vanguard').hp;
    const strike = executeAction(strikeAfter, { actorId: 'p-vanguard', skillId: 'strike', targetId: 'e-vanguard' });
    assert.ok(strike.ok, strike.error);
    assert.equal(strike.events.some(event => event.type === 'activation-start'), false);
    for (const event of strike.events) {
      if (event.type === 'damage') {
        assert.equal(byId(strikeView, 'e-vanguard').hp, hpBefore);
        assert.equal(byId(strikeView, 'p-vanguard').acted, false);
      }
      applyVisualEvent(strikeView, event, strikeAfter);
      if (event.type === 'damage') {
        assert.equal(byId(strikeView, 'e-vanguard').hp, hpBefore - SKILLS.strike.power);
        assert.equal(byId(strikeView, 'p-vanguard').ap, ACTION_POINTS - SKILLS.ironwall.cost - attack * SKILLS.strike.cost);
        assert.equal(byId(strikeView, 'p-vanguard').acted, false);
      }
      if (event.type === 'activation-end') {
        assert.equal(attack, 2);
        assert.equal(byId(strikeView, 'p-vanguard').acted, true);
        assert.equal(strikeView.activeActor, null);
      }
    }
    assert.equal(strike.events.some(event => event.type === 'activation-end'), attack === 2);
    assert.equal(byId(beforeStrike, 'e-vanguard').hp, hpBefore);
    assert.equal(byId(strikeView, 'e-vanguard').hp, byId(strikeAfter, 'e-vanguard').hp);
    assert.equal(strikeAfter.side, attack === 2 ? 'enemy' : 'player');
    assert.equal(strikeAfter.activeActor, attack === 2 ? null : 'p-vanguard');
    assert.equal(byId(strikeView, 'p-mage').acted, false);
    strikeState = strikeAfter;
  }
  checks++;
}

// Zero-cost clarity recovers the lost AP only when its effect becomes
// visible, not at activation start or at the skill announcement.
{
  const before = createGame('standard');
  byId(before, 'p-mage').statuses.sealed = true;
  const view = structuredClone(before), after = structuredClone(before);
  const result = executeAction(after, { actorId: 'p-mage', skillId: 'clarity', targetId: 'p-mage' });
  assert.ok(result.ok, result.error);
  for (const event of result.events) {
    if (event.type === 'effect') assert.equal(byId(view, 'p-mage').ap, 2);
    applyVisualEvent(view, event, after);
    if (event.type === 'activation-start' || event.type === 'skill-start') {
      assert.equal(byId(view, 'p-mage').ap, 2);
      assert.ok(byId(view, 'p-mage').statuses.sealed);
    }
    if (event.type === 'effect') {
      assert.equal(byId(view, 'p-mage').ap, 3);
      assert.equal(byId(view, 'p-mage').statuses.sealed, undefined);
      assert.equal(byId(view, 'p-mage').cooldowns.clarity, 4);
    }
  }
  assert.equal(after.activeActor, 'p-mage');
  assert.equal(after.side, 'player');
  checks++;
}

// Round-end DOT is its own hit. Protection tied to a healer's next activation
// must survive the global round transition, with no premature HP changes.
{
  const before = createGame('standard');
  before.units.forEach(unit => { unit.acted = true; unit.ap = 0; });
  const mage = byId(before, 'p-mage');
  mage.hp = 40;
  mage.statuses.burning = { sourceId: 'e-mage', power: SKILLS.bolt.dotPower, ticks: SKILLS.bolt.dotTicks };
  mage.statuses.guarded = { sourceId: 'p-healer', untilActivation: 2 };
  byId(before, 'p-healer').activationCount = 1;
  byId(before, 'p-vanguard').acted = false;
  byId(before, 'p-vanguard').ap = ACTION_POINTS;
  const view = structuredClone(before), after = structuredClone(before);
  const result = endAction(after, 'p-vanguard');
  assert.ok(result.ok, result.error);
  let ticks = 0;
  for (const event of result.events) {
    if (event.type === 'dot') {
      assert.equal(byId(view, 'p-mage').hp, 40);
      assert.ok(byId(view, 'p-mage').statuses.guarded);
      assert.equal(view.round, 1);
    }
    applyVisualEvent(view, event, after);
    if (event.type === 'dot') {
      ticks++;
      assert.equal(byId(view, 'p-mage').hp, 40 - Math.ceil(SKILLS.bolt.dotPower * 0.4));
      assert.equal(byId(view, 'p-mage').statuses.burning.ticks, 1);
    }
  }
  assert.equal(ticks, 1);
  assert.equal(view.round, 2);
  assert.ok(byId(view, 'p-mage').statuses.guarded);
  assert.equal(byId(view, 'p-mage').hp, byId(after, 'p-mage').hp);
  assert.equal(view.activeActor, null);
  assert.equal(byId(view, 'p-vanguard').ap, 0);
  checks++;
}

console.log(`Personal-cost visual playback: ${checks} causal scenarios passed.`);

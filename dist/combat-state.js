/**
 * Presentation-only state helpers for sequential combat playback.
 * The engine resolves a command on a separate `after` snapshot. These helpers
 * reveal only events already played; the UI commits the full `after` snapshot
 * when playback finishes. They never execute a combat command or choose a turn.
 */
import { BOARD, MOVE_RANGE, SKILLS, ACTION_POINTS } from './engine.js';

const byId = (view, id) => view.units.find(unit => unit.id === id);
const positionKey = (x, y) => x + ',' + y;
const withinBoard = (x, y, board = BOARD) => Number.isInteger(x) && Number.isInteger(y)
  && x >= 0 && y >= 0 && x < board.width && y < board.height;
const pillarAt = (x, y, board = BOARD) => board.pillars.some(pillar => pillar.x === x && pillar.y === y);
const otherSide = side => side === 'player' ? 'enemy' : 'player';

/**
 * Call before applying the move event. Includes both start and destination.
 * Four-way shortest path, using the normal move budget and neighbor order from
 * the engine. Living units and pillars obstruct movement; corpses do not.
 * Returns [] for invalid/unreachable destinations and never mutates `view`.
 */
export function walkPath(view, actorId, to, moveRange = MOVE_RANGE) {
  const actor = byId(view, actorId);
  const board = view.board || BOARD;
  if (!actor || actor.hp <= 0 || !to || !withinBoard(to.x, to.y, board)) return [];
  const occupied = new Set(view.units
    .filter(unit => unit.hp > 0 && unit.id !== actorId)
    .map(unit => positionKey(unit.x, unit.y)));
  if (pillarAt(to.x, to.y, board) || occupied.has(positionKey(to.x, to.y))) return [];
  const start = { x: actor.x, y: actor.y };
  const queue = [{ x: start.x, y: start.y, path: [start] }];
  const visited = new Set([positionKey(start.x, start.y)]);
  for (let cursor = 0; cursor < queue.length; cursor++) {
    const square = queue[cursor];
    if (square.x === to.x && square.y === to.y) return square.path;
    if (square.path.length > moveRange) continue;
    for (const [dx, dy] of [[1, 0], [0, -1], [0, 1], [-1, 0]]) {
      const x = square.x + dx, y = square.y + dy, key = positionKey(x, y);
      if (!withinBoard(x, y, board) || pillarAt(x, y, board) || occupied.has(key) || visited.has(key)) continue;
      visited.add(key);
      queue.push({ x, y, path: [...square.path, { x, y }] });
    }
  }
  return [];
}

function setVisibleCooldown(view, event) {
  const actor = byId(view, event.actorId), skill = SKILLS[event.skillId];
  if (!actor || !skill?.cooldown) return;
  actor.cooldowns ||= {};
  actor.cooldowns[event.skillId] = event.readyRound ?? ((event.round ?? view.round) + skill.cooldown);
}

function clearRoundEffects(view) {
  for (const unit of view.units) {
    unit.statuses ||= {};
    delete unit.statuses.breached;
    // Guard and ironwall end at their source's next activation. The engine
    // emits status-end for them; global round changes cannot remove them.
    if (unit.statuses.barrierExpires <= view.round) {
      delete unit.statuses.barrier;
      delete unit.statuses.barrierExpires;
    }
  }
}

function applyStatusChanges(target, event) {
  if (!target) return;
  target.statuses ||= {};
  for (const status of event.removedStatuses || []) delete target.statuses[status];
  for (const [status, value] of Object.entries(event.statusChanges || {})) {
    if (value == null || value === false) delete target.statuses[status];
    else target.statuses[status] = structuredClone(value);
  }
}

function applyBarrier(target, event) {
  if (!target || !Number.isFinite(event.remainingBarrier)) return;
  target.statuses ||= {};
  if (event.remainingBarrier > 0) target.statuses.barrier = event.remainingBarrier;
  else { delete target.statuses.barrier; delete target.statuses.barrierExpires; }
}

/**
 * Reveal precisely one engine event. `after` is read only for a terminal
 * winner fallback, never for units, costs, cooldowns, turns or statuses.
 */
export function applyVisualEvent(view, event, after) {
  if (!event) return view;
  const actor = byId(view, event.actorId);
  const target = byId(view, event.targetId);
  const eventRound = event.round ?? view.round;
  switch (event.type) {
    case 'activation-start':
      if (actor) {
        view.activeActor = actor.id;
        view.lockedActor = actor.id;
        view.side = event.side ?? actor.side;
        actor.ap = event.apAfter ?? ACTION_POINTS;
        actor.activationCount = event.activationCount ?? (actor.activationCount || 0) + 1;
        actor.acted = false;
        actor.sealedPenalty = event.sealedPenalty ?? 0;
        view.moved = false;
        view.moveOrigin = null;
      }
      break;
    case 'skill-start':
      if (actor) {
        if (Number.isFinite(event.apAfter)) actor.ap = event.apAfter;
        view.activeActor = actor.id;
        view.lockedActor = actor.id;
        view.lastAction = { actorId: actor.id, targetId: event.targetId, skillId: event.skillId, round: eventRound };
      }
      setVisibleCooldown(view, event);
      break;
    case 'activation-end':
      finishVisibleAction(view, event);
      break;
    case 'move':
      if (actor && event.to) {
        view.moveOrigin = event.from ? { actorId: actor.id, x: event.from.x, y: event.from.y } : null;
        actor.x = event.to.x;
        actor.y = event.to.y;
        view.lockedActor = actor.id;
        view.activeActor = actor.id;
        view.moved = true;
      }
      break;
    case 'displace':
      if (actor && event.to) { actor.x = event.to.x; actor.y = event.to.y; }
      break;
    case 'effect':
      applyStatusChanges(target, event);
      if (target && Number.isFinite(event.amount)) target.hp = Math.min(target.maxHp, target.hp + Math.max(0, event.amount));
      if (actor && Number.isFinite(event.apAfter)) actor.ap = event.apAfter;
      if (actor && Number.isFinite(event.sealedPenalty)) actor.sealedPenalty = event.sealedPenalty;
      setVisibleCooldown(view, event);
      break;
    case 'damage':
      if (target) target.hp = Math.max(0, target.hp - Math.max(0, event.amount || 0));
      applyBarrier(target, event);
      if (actor?.statuses && event.rallyConsumed) delete actor.statuses.rallied;
      // Zero-HP units remain in view until their death animation finishes.
      break;
    case 'dot':
      if (target) {
        target.hp = Math.max(0, target.hp - Math.max(0, event.amount || 0));
        target.statuses ||= {};
        applyBarrier(target, event);
        if (event.remainingTicks > 0 && target.statuses.burning) {
          target.statuses.burning = { ...target.statuses.burning, ticks: event.remainingTicks };
        } else if (event.remainingTicks === 0) delete target.statuses.burning;
      }
      break;
    case 'heal':
      if (target) {
        applyStatusChanges(target, event);
        target.hp = Math.min(target.maxHp, target.hp + Math.max(0, event.amount || 0));
      }
      break;
    case 'status':
      if (target && event.status) {
        target.statuses ||= {};
        target.statuses[event.status] = event.statusValue !== undefined ? structuredClone(event.statusValue)
          : event.status === 'breached' ? eventRound : true;
      }
      break;
    case 'status-end':
      if (target?.statuses) {
        if (event.status) delete target.statuses[event.status];
        for (const status of event.removedStatuses || []) delete target.statuses[status];
      }
      break;
    case 'death':
      if (target) { target.hp = 0; target.ap = 0; }
      break;
    case 'round':
      clearRoundEffects(view);
      view.round = event.round ?? view.round + 1;
      view.roundStarter = event.side ?? otherSide(view.roundStarter);
      view.side = view.roundStarter;
      for (const unit of view.units) { unit.acted = false; unit.ap = 0; unit.sealedPenalty = 0; }
      view.activeActor = null;
      view.lockedActor = null;
      view.moved = false;
      view.moveOrigin = null;
      break;
    case 'end':
      view.winner = event.winner ?? after?.winner ?? null;
      view.activeActor = null;
      view.lockedActor = null;
      view.moved = false;
      view.moveOrigin = null;
      if (Number.isFinite(event.playerRatio) && Number.isFinite(event.enemyRatio)) clearRoundEffects(view);
      break;
    default:
      break;
  }
  if (event.message) {
    view.log ||= [];
    view.log.push(event.message);
  }
  return view;
}

/** End only this actor; round and handoff events remain independently visible. */
export function finishVisibleAction(view, event) {
  if (!event?.actorId) return view;
  const actor = byId(view, event.actorId);
  if (actor) { actor.acted = true; actor.ap = 0; actor.sealedPenalty = 0; }
  view.activeActor = null;
  view.lockedActor = null;
  view.moved = false;
  view.moveOrigin = null;
  return view;
}

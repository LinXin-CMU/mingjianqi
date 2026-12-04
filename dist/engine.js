/** Deterministic 3v3 arena: alternate one character, spend its own 3 AP, then hand off. */
export const BOARD = Object.freeze({ width: 9, height: 7, pillars: Object.freeze([{ x: 4, y: 1 }, { x: 4, y: 5 }]) });
export const MAX_ROUNDS = 12;
export const MOVE_RANGE = 2;
export const ACTION_POINTS = 3;
export const GUARD_COST = 1;

export const SKILLS = Object.freeze({
  strike: { id: 'strike', name: '斩击', role: 'vanguard', type: 'attack', basic: true, cost: 1, power: 24, range: 1, cooldown: 0, description: '1费，对邻接敌人造成24点伤害。' },
  heavy: { id: 'heavy', name: '重击', role: 'vanguard', type: 'attack', cost: 2, power: 52, range: 1, cooldown: 2, description: '2费，对邻接敌人造成52点伤害。冷却2轮。' },
  breach: { id: 'breach', name: '破势', role: 'vanguard', type: 'attack', cost: 1, power: 20, range: 1, cooldown: 2, effect: 'breached', description: '1费，造成20点伤害，目标本轮受治疗减半；沿攻击方向推退1格，落点受阻则留在原处。冷却2轮。' },
  ironwall: { id: 'ironwall', name: '铁衣', role: 'vanguard', type: 'effect', target: 'self', cost: 1, power: 40, range: 0, cooldown: 2, description: '1费，自身减伤40%，持续至自身下次行动开始。与护持取较高减伤。冷却2轮。' },
  rally: { id: 'rally', name: '战意', role: 'vanguard', type: 'effect', target: 'self', cost: 1, power: 28, range: 0, cooldown: 3, description: '1费，本次行动下一次攻击伤害提高28点；结束行动时失效。冷却3轮。' },
  bolt: { id: 'bolt', name: '蚀灵', role: 'mage', type: 'attack', basic: true, cost: 1, power: 10, dotPower: 12, dotTicks: 2, range: 4, cooldown: 0, effect: 'burning', description: '1费，命中10点伤害，并从本轮末起每轮12点，持续2跳。重复命中刷新，不叠加；净化可解除。射程4格。' },
  burst: { id: 'burst', name: '炎爆', role: 'mage', type: 'attack', cost: 2, power: 46, range: 4, cooldown: 2, description: '2费，对4格内可见敌人造成46点伤害。冷却2轮。' },
  seal: { id: 'seal', name: '封招', role: 'mage', type: 'attack', cost: 1, power: 14, range: 4, cooldown: 3, effect: 'sealed', description: '1费，造成14点伤害。目标下次行动起始费用减少1点，仍可使用所有付得起费用的技能。冷却3轮。' },
  barrier: { id: 'barrier', name: '灵盾', role: 'mage', type: 'effect', target: 'self', cost: 1, power: 30, range: 0, cooldown: 2, description: '1费，自身获得30点吸收盾，先减伤再吸收；余量保留至下轮结束。冷却2轮。' },
  clarity: { id: 'clarity', name: '归元', role: 'mage', type: 'effect', target: 'self', cost: 0, power: 0, range: 0, cooldown: 3, description: '0费，仅被封招时可用。解除封招，返还本次被扣的1点费用。冷却3轮。' },
  staff: { id: 'staff', name: '杖击', role: 'healer', type: 'attack', basic: true, cost: 1, power: 16, range: 4, cooldown: 0, description: '1费，对4格内可见敌人造成16点伤害。' },
  heal: { id: 'heal', name: '治疗', role: 'healer', type: 'heal', cost: 1, power: 34, range: 4, cooldown: 0, description: '1费，恢复4格内可见队友34点生命，可治疗自己。' },
  cleanse: { id: 'cleanse', name: '净化', role: 'healer', type: 'heal', cost: 1, power: 26, range: 4, cooldown: 2, effect: 'cleanse', description: '1费，先解除4格内可见队友的封招、破势与蚀灵，再恢复26点生命。冷却2轮。' },
  guard: { id: 'guard', name: '护持', role: 'healer', type: 'effect', target: 'ally', cost: 1, power: 60, range: 4, cooldown: 3, description: '1费，为4格内可见队友施加60%减伤，可给自己。持续至医师下次行动开始或倒下。与铁衣取较高减伤。冷却3轮。' },
  firstaid: { id: 'firstaid', name: '急救', role: 'healer', type: 'effect', target: 'ally', cost: 1, power: 42, range: 4, cooldown: 2, description: '1费，立即为4格内可见队友恢复42点生命，可给自己，受减疗影响。冷却2轮。' },
});
export const ROLES = Object.freeze({
  vanguard: { id: 'vanguard', name: '先锋', label: '突击', maxHp: 90, move: MOVE_RANGE, skills: ['strike', 'heavy', 'breach', 'ironwall', 'rally'], description: '重击接斩击，或铁衣后连续压制。' },
  mage: { id: 'mage', name: '术士', label: '控制', maxHp: 68, move: MOVE_RANGE, skills: ['bolt', 'burst', 'seal', 'barrier', 'clarity'], description: '灵盾配蚀灵持续压血，炎爆集中出伤。' },
  healer: { id: 'healer', name: '医师', label: '治疗', maxHp: 76, move: MOVE_RANGE, skills: ['staff', 'heal', 'cleanse', 'guard', 'firstaid'], description: '护持配治疗；净化处理持续伤害。' },
});

const other = side => side === 'player' ? 'enemy' : 'player';
const sideName = side => side === 'player' ? '我方' : '敌方';
const alive = unit => !!unit && unit.hp > 0;
const distance = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const byId = (state, id) => state.units.find(unit => unit.id === id);
const inBounds = (x, y) => Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < BOARD.width && y < BOARD.height;
const isPillar = (x, y) => BOARD.pillars.some(p => p.x === x && p.y === y);
const unitName = unit => sideName(unit.side) + unit.name;
const failure = error => ({ ok: false, error, pending: false, events: [] });
function emit(state, type, message, details = {}) {
  const event = { id: ++state.eventId, type, round: state.round, ...details };
  if (message) { event.message = message; state.log.push(message); }
  state.events.push(event);
  return event;
}
function success(state) { return { ok: true, pending: false, events: state.events.slice() }; }

/** Tile-center sight: only entering a pillar's interior blocks the segment.
 * Touching its boundary or a corner is clear; characters do not block sight. */
export function hasLineOfSight(a, b) {
  if (!a || !b || !inBounds(a.x, a.y) || !inBounds(b.x, b.y)) return false;
  for (const pillar of BOARD.pillars) {
    let enter = 0, leave = 1;
    for (const axis of ['x', 'y']) {
      const delta = b[axis] - a[axis], low = pillar[axis] - 0.5, high = pillar[axis] + 0.5;
      if (delta === 0) {
        if (a[axis] <= low || a[axis] >= high) { leave = -1; break; }
      } else {
        const first = (low - a[axis]) / delta, last = (high - a[axis]) / delta;
        enter = Math.max(enter, Math.min(first, last));
        leave = Math.min(leave, Math.max(first, last));
      }
    }
    // A single common point is a tangent, not a passage through the pillar.
    if (enter < leave) return false;
  }
  return true;
}

export function createGame(mode = 'guided') {
  if (mode === 'dodge') mode = 'joint';
  mode = ['standard', 'joint'].includes(mode) ? mode : 'guided';
  const positions = {
    player: { vanguard: [3, 3], mage: [2, 2], healer: [2, 4] },
    enemy: { vanguard: [mode === 'joint' ? 4 : 5, 3], mage: [6, 2], healer: [6, 4] },
  };
  const state = {
    mode, round: 1, side: 'player', roundStarter: 'player', maxRounds: MAX_ROUNDS,
    units: [], log: [], events: [], eventId: 0, winner: null, pendingReaction: null,
    activeActor: null, lockedActor: null, moved: false, moveOrigin: null, lastAction: null,
  };
  for (const side of ['player', 'enemy']) for (const [role, spec] of Object.entries(ROLES)) {
    const [x, y] = positions[side][role];
    state.units.push({ id: (side === 'player' ? 'p-' : 'e-') + role, side, role, name: spec.name,
      hp: mode === 'joint' && side === 'player' && role === 'vanguard' ? 44 : mode === 'guided' && side === 'enemy' && role === 'vanguard' ? 48 : spec.maxHp,
      maxHp: spec.maxHp, x, y, acted: false, ap: 0, activationCount: 0, sealedPenalty: 0,
      cooldowns: {}, statuses: {} });
  }
  emit(state, 'start', mode === 'joint' ? '费用练习：先锋受伤且与敌人贴身。试试铁衣1费接两次斩击，或重击2费接斩击1费。' : mode === 'guided' ? '引导对局：敌方先锋已受伤。每次只操作一名角色，用他的3费决定保护、压制或爆发。' : '完整对局：双方满血。双方交替选一人行动，每人当次独享3费；一轮每人行动一次。');
  emit(state, 'round', '第1轮：我方先手。选一人行动，费用由本人独享。', { round: 1, side: 'player' });
  return state;
}

function activationError(state, unit) {
  if (state.winner) return '对局已经结束。';
  if (!alive(unit)) return '该角色无法行动。';
  if (unit.side !== state.side) return '尚未轮到这一方。';
  if (unit.acted) return '该角色本轮已经行动。';
  if (state.activeActor && state.activeActor !== unit.id) return '先完成当前角色的行动，费用不能转给队友。';
  return null;
}
export function getActionState(state, unitId) {
  const unit = byId(state, unitId), reason = activationError(state, unit);
  const active = !!unit && state.activeActor === unit.id;
  const points = !alive(unit) || unit.acted ? 0 : active ? unit.ap : ACTION_POINTS - (unit.statuses.sealed ? 1 : 0);
  return { ready: !reason, reason, points, maxPoints: ACTION_POINTS, active, acted: !!unit?.acted,
    canMove: !reason && !state.activeActor && !state.moved };
}
function reachable(state, actor) {
  const occupied = new Set(state.units.filter(unit => alive(unit) && unit.id !== actor.id).map(unit => `${unit.x},${unit.y}`));
  const result = [{ x: actor.x, y: actor.y, distance: 0 }], seen = new Set([`${actor.x},${actor.y}`]);
  for (let i = 0; i < result.length; i++) {
    const square = result[i];
    if (square.distance >= MOVE_RANGE) continue;
    for (const [dx, dy] of [[1, 0], [0, -1], [0, 1], [-1, 0]]) {
      const x = square.x + dx, y = square.y + dy, key = `${x},${y}`;
      if (!inBounds(x, y) || isPillar(x, y) || occupied.has(key) || seen.has(key)) continue;
      seen.add(key); result.push({ x, y, distance: square.distance + 1 });
    }
  }
  return result;
}
export function getMoves(state, unitId) {
  return getActionState(state, unitId).canMove ? reachable(state, byId(state, unitId)) : [];
}
export function getPositionPreview(state, unitId, x, y) {
  const original = byId(state, unitId), empty = { attackable: [], healable: [], supported: false, supportReason: '不可站立', threatenedBy: [] };
  if (!alive(original) || !inBounds(x, y) || isPillar(x, y) || state.units.some(u => alive(u) && u.id !== unitId && u.x === x && u.y === y)) return empty;
  const actor = { ...original, x, y }, units = state.units.map(u => u.id === unitId ? actor : u).filter(alive);
  const inRange = (a, b, range) => distance(a, b) <= range && hasLineOfSight(a, b);
  const healer = units.find(u => u.side === actor.side && u.role === 'healer');
  const supported = !!healer && inRange(healer, actor, SKILLS.heal.range);
  const basicRange = role => SKILLS[ROLES[role].skills.find(id => SKILLS[id].basic)].range;
  return {
    attackable: units.filter(u => u.side !== actor.side && inRange(actor, u, basicRange(actor.role))).map(u => u.id),
    healable: actor.role === 'healer' ? units.filter(u => u.side === actor.side && inRange(actor, u, SKILLS.heal.range)).map(u => u.id) : [],
    supported, supportReason: !healer ? '医师已倒下' : supported ? '治疗可达' : distance(healer, actor) > SKILLS.heal.range ? '超出治疗距离' : '柱子阻断治疗视线',
    threatenedBy: units.filter(u => u.side !== actor.side && inRange(u, actor, basicRange(u.role))).map(u => u.id),
  };
}
function barrierAmount(state, unit) { return unit?.statuses.barrierExpires >= state.round ? Math.max(0, unit.statuses.barrier || 0) : 0; }
function protectionActive(state, value, prospectiveActor = null) {
  if (!value) return false;
  if (typeof value !== 'object') return true;
  const source = byId(state, value.sourceId);
  return alive(source) && (source.activationCount + (prospectiveActor === source.id && !state.activeActor ? 1 : 0)) < value.untilActivation;
}
export function getSkillState(state, unitId, skillId) {
  const unit = byId(state, unitId), skill = SKILLS[skillId], action = getActionState(state, unitId);
  const readyRound = unit?.cooldowns[skillId] || 0;
  let reason = action.reason;
  if (!reason && (!skill || !ROLES[unit.role].skills.includes(skillId))) reason = '该角色没有此技能。';
  if (!reason && readyRound > state.round) reason = `第${readyRound}轮恢复。`;
  if (!reason && skill.cost > action.points) reason = `费用不足：需要${skill.cost}点，当前${action.points}点。`;
  if (!reason && skillId === 'ironwall' && (protectionActive(state, unit.statuses.ironwall, unit.id) || protectionActive(state, unit.statuses.guarded, unit.id))) reason = '已有同等或更强减伤。';
  if (!reason && skillId === 'rally' && unit.statuses.rallied) reason = '战意已生效。';
  if (!reason && skillId === 'barrier' && barrierAmount(state, unit) > 0) reason = '灵盾尚未耗尽。';
  if (!reason && skillId === 'clarity' && !unit.statuses.sealed) reason = '仅被封招时可用。';
  return { ready: !reason, reason, cost: skill?.cost ?? 0, points: action.points, readyRound,
    remaining: Math.max(0, readyRound - state.round), cooldown: skill?.cooldown || 0 };
}
function legalTargets(state, actor, skill) {
  return state.units.filter(target => {
    if (!alive(target)) return false;
    if (skill.type === 'attack' ? target.side === actor.side : target.side !== actor.side) return false;
    if (skill.target === 'self' && target.id !== actor.id) return false;
    if (distance(actor, target) > skill.range || !hasLineOfSight(actor, target)) return false;
    if (skill.id === 'guard' && protectionActive(state, target.statuses.guarded, actor.id)) return false;
    if (skill.id === 'firstaid' && target.hp >= target.maxHp) return false;
    return true;
  }).map(target => target.id);
}
export function getTargets(state, unitId, skillId) {
  const actor = byId(state, unitId), skill = SKILLS[skillId];
  return getSkillState(state, unitId, skillId).ready ? legalTargets(state, actor, skill) : [];
}
function clearCell(state, id, x, y) { return inBounds(x, y) && !isPillar(x, y) && !state.units.some(u => alive(u) && u.id !== id && u.x === x && u.y === y); }
function pushDestination(state, actor, target) {
  const to = { x: target.x + Math.sign(target.x - actor.x), y: target.y + Math.sign(target.y - actor.y) };
  return distance(actor, target) === 1 && clearCell(state, target.id, to.x, to.y) ? to : null;
}
function damageValues(state, target, rawAmount) {
  const guarded = protectionActive(state, target.statuses.guarded), ironwall = protectionActive(state, target.statuses.ironwall);
  const reduction = guarded ? 0.6 : ironwall ? 0.4 : 0, reduced = Math.ceil(rawAmount * (1 - reduction));
  const shield = barrierAmount(state, target), absorbed = Math.min(shield, reduced);
  return { amount: Math.min(target.hp, Math.max(0, reduced - absorbed)), rawAmount, reduction, guarded, ironwall,
    mitigated: rawAmount - reduced, absorbed, remainingBarrier: shield - absorbed };
}
export function previewSkill(state, actorId, skillId, targetId) {
  const actor = byId(state, actorId), target = byId(state, targetId), skill = SKILLS[skillId];
  if (!actor || !skill || !alive(target)) return { amount: 0, type: 'invalid', note: '无效技能或目标' };
  if (skill.type === 'heal' || skillId === 'firstaid') {
    const reduced = target.statuses.breached === state.round && skill.effect !== 'cleanse';
    const rawAmount = Math.ceil(skill.power * (reduced ? 0.5 : 1));
    return { amount: Math.min(target.maxHp - target.hp, rawAmount), rawAmount, type: 'heal', note: skill.effect === 'cleanse' ? '先净化，再治疗' : reduced ? '破势：治疗减半' : '恢复生命' };
  }
  if (skill.type === 'effect') return { amount: 0, type: 'effect', note: skill.description };
  const bonus = Math.max(0, state.round - 4) * 2 * skill.cost, rallyBonus = actor.statuses.rallied ? SKILLS.rally.power : 0;
  const values = damageValues(state, target, skill.power + bonus + rallyBonus);
  return { ...values, type: 'attack', rallyConsumed: rallyBonus > 0,
    note: [values.guarded ? '护持减伤60%' : values.ironwall ? '铁衣减伤40%' : '命中伤害', values.absorbed ? `灵盾吸收${values.absorbed}` : '', rallyBonus ? `战意伤害+${rallyBonus}` : '', bonus ? `决胜阶段伤害+${bonus}` : ''].filter(Boolean).join('；'),
    ...(skill.effect === 'burning' ? { dot: { power: skill.dotPower, ticks: skill.dotTicks, total: skill.dotPower * skill.dotTicks } } : {}),
    pushTo: skill.effect === 'breached' ? pushDestination(state, actor, target) : null,
    responsePossible: false, guardPossible: false };
}
function expireStatus(state, unit, status, removedStatuses = [status]) {
  if (!removedStatuses.some(key => Object.hasOwn(unit.statuses, key))) return;
  for (const key of removedStatuses) delete unit.statuses[key];
  const labels = { guarded: '护持', ironwall: '铁衣', breached: '破势', sealed: '封招', rallied: '战意', barrier: '灵盾', clarity: '归元' };
  emit(state, 'status-end', `${unitName(unit)}的${labels[status] || status}结束。`, { targetId: unit.id, status, removedStatuses });
}
function expireSourceProtections(state, source, died = false) {
  for (const target of state.units) for (const status of ['guarded', 'ironwall']) {
    const value = target.statuses[status];
    if (value?.sourceId === source.id && (died || value.untilActivation <= source.activationCount)) expireStatus(state, target, status);
  }
}
function startActivation(state, actor) {
  actor.activationCount = (actor.activationCount || 0) + 1;
  actor.sealedPenalty = actor.statuses.sealed ? 1 : 0;
  actor.ap = ACTION_POINTS - actor.sealedPenalty;
  state.activeActor = actor.id; state.lockedActor = actor.id; state.moved = false; state.moveOrigin = null;
  emit(state, 'activation-start', `${unitName(actor)}开始行动：${actor.ap}费${actor.sealedPenalty ? '（封招扣除1费）' : ''}。`, {
    actorId: actor.id, side: actor.side, apAfter: actor.ap, maxAp: ACTION_POINTS,
    activationCount: actor.activationCount, sealedPenalty: actor.sealedPenalty,
  });
  expireSourceProtections(state, actor);
}
function moveInternal(state, actor, move) {
  const from = { x: actor.x, y: actor.y }, to = { x: move.x, y: move.y };
  state.moveOrigin = { actorId: actor.id, ...from };
  actor.x = to.x; actor.y = to.y; state.moved = true;
  if (from.x !== to.x || from.y !== to.y) emit(state, 'move', `${unitName(actor)}移动至${String.fromCharCode(65 + to.x)}${to.y + 1}。`, { actorId: actor.id, from, to });
}
function applyDamage(state, target, preview) {
  target.hp = Math.max(0, target.hp - preview.amount);
  if (preview.absorbed > 0) {
    if (preview.remainingBarrier > 0) target.statuses.barrier = preview.remainingBarrier;
    else { delete target.statuses.barrier; delete target.statuses.barrierExpires; }
  }
}
function death(state, target, reason = '') {
  emit(state, 'death', `${unitName(target)}${reason}倒下。`, { targetId: target.id });
  expireSourceProtections(state, target, true);
}
function resolveSkill(state, actor, skill, target) {
  const preview = previewSkill(state, actor.id, skill.id, target.id);
  actor.ap -= skill.cost;
  if (skill.cooldown) actor.cooldowns[skill.id] = state.round + skill.cooldown;
  emit(state, 'skill-start', '', { actorId: actor.id, targetId: target.id, skillId: skill.id,
    cost: skill.cost, apAfter: actor.ap, readyRound: actor.cooldowns[skill.id] || state.round });
  const cdText = skill.cooldown ? `；第${actor.cooldowns[skill.id]}轮恢复` : '';
  if (skill.type === 'attack') {
    applyDamage(state, target, preview);
    if (preview.rallyConsumed) delete actor.statuses.rallied;
    emit(state, 'damage', `${unitName(actor)}使用${skill.name}，对${unitName(target)}造成${preview.amount}伤害${preview.mitigated || preview.absorbed || preview.rallyConsumed ? `（${preview.note}）` : ''}${cdText}。`, {
      actorId: actor.id, targetId: target.id, skillId: skill.id, amount: preview.amount, rawAmount: preview.rawAmount,
      guarded: preview.guarded, ironwall: preview.ironwall, reduction: preview.reduction, mitigated: preview.mitigated,
      absorbed: preview.absorbed, remainingBarrier: preview.remainingBarrier, rallyConsumed: preview.rallyConsumed,
    });
    if (alive(target) && skill.effect === 'breached') {
      target.statuses.breached = state.round;
      emit(state, 'status', `${unitName(target)}受到破势：本轮受治疗减半。`, { targetId: target.id, status: 'breached', statusValue: state.round });
      const to = pushDestination(state, actor, target);
      if (to) {
        const from = { x: target.x, y: target.y }; target.x = to.x; target.y = to.y;
        emit(state, 'displace', `${unitName(actor)}将${unitName(target)}推退1格。`, { actorId: target.id, targetId: target.id, sourceId: actor.id, skillId: skill.id, from, to, kind: 'push' });
      }
    }
    if (alive(target) && skill.effect === 'sealed') {
      target.statuses.sealed = true;
      emit(state, 'status', `${unitName(target)}被封招：下次行动起始费用减少1点。`, { targetId: target.id, status: 'sealed', statusValue: true });
    }
    if (alive(target) && skill.effect === 'burning') {
      target.statuses.burning = { sourceId: actor.id, power: skill.dotPower, ticks: skill.dotTicks };
      emit(state, 'status', `${unitName(target)}受到蚀灵：从本轮末起${skill.dotPower}点伤害，共${skill.dotTicks}跳；重复施加刷新。`, { targetId: target.id, status: 'burning', statusValue: { ...target.statuses.burning } });
    }
    if (!alive(target)) death(state, target);
  } else if (skill.type === 'heal') {
    const removedStatuses = [];
    if (skill.effect === 'cleanse') for (const status of ['sealed', 'breached', 'burning']) {
      if (Object.hasOwn(target.statuses, status)) removedStatuses.push(status);
      delete target.statuses[status];
    }
    target.hp = Math.min(target.maxHp, target.hp + preview.amount);
    emit(state, 'heal', `${unitName(actor)}使用${skill.name}，为${unitName(target)}恢复${preview.amount}生命${skill.effect === 'cleanse' ? '并解除封招、破势与蚀灵' : preview.note.includes('减半') ? '（破势减疗）' : ''}${cdText}。`, {
      actorId: actor.id, targetId: target.id, skillId: skill.id, amount: preview.amount, removedStatuses,
    });
  } else {
    const statusChanges = {}, removedStatuses = [];
    let amount = 0, effectText = '';
    if (skill.id === 'guard' || skill.id === 'ironwall') {
      const status = skill.id === 'guard' ? 'guarded' : 'ironwall';
      statusChanges[status] = { sourceId: actor.id, untilActivation: actor.activationCount + 1 };
      effectText = `减伤${skill.power}%，持续至${actor.name}下次行动开始`;
    } else if (skill.id === 'rally') { statusChanges.rallied = true; effectText = `本次行动下一次攻击伤害+${skill.power}`; }
    else if (skill.id === 'barrier') {
      statusChanges.barrier = skill.power; statusChanges.barrierExpires = state.round + 1;
      effectText = `获得${skill.power}点吸收盾，余量保留至下轮末`;
    } else if (skill.id === 'clarity') {
      if (target.statuses.sealed) { delete target.statuses.sealed; removedStatuses.push('sealed'); }
      const refund = actor.sealedPenalty || 0;
      actor.ap = Math.min(ACTION_POINTS, actor.ap + refund); actor.sealedPenalty = 0;
      effectText = `解除封招${refund ? '，返还1费' : ''}`;
    } else if (skill.id === 'firstaid') {
      amount = preview.amount; target.hp = Math.min(target.maxHp, target.hp + amount);
      effectText = `恢复${amount}生命${target.statuses.breached === state.round ? '（破势减疗）' : ''}`;
    }
    Object.assign(target.statuses, statusChanges);
    emit(state, 'effect', `${unitName(actor)}使用${skill.name}${target.id !== actor.id ? `援助${target.name}` : ''}：${effectText}${cdText}。`, {
      actorId: actor.id, targetId: target.id, skillId: skill.id, amount, statusChanges, removedStatuses,
      apAfter: actor.ap, sealedPenalty: actor.sealedPenalty, readyRound: actor.cooldowns[skill.id],
    });
  }
  state.moveOrigin = null;
  state.lastAction = { actorId: actor.id, targetId: target.id, skillId: skill.id, round: state.round };
}
function checkWinner(state) {
  const p = state.units.some(u => u.side === 'player' && alive(u)), e = state.units.some(u => u.side === 'enemy' && alive(u));
  if (p && e) return false;
  state.winner = p ? 'player' : e ? 'enemy' : 'draw';
  state.activeActor = null; state.lockedActor = null; state.moved = false; state.moveOrigin = null;
  emit(state, 'end', state.winner === 'draw' ? '双方全部倒下：平局。' : `${sideName(state.winner)}获胜：对方全部倒下。`, { winner: state.winner });
  return true;
}
function resolveRoundDots(state) {
  const ticks = state.units.filter(u => alive(u) && u.statuses.burning?.ticks > 0).map(u => ({
    targetId: u.id, burning: { ...u.statuses.burning }, preview: damageValues(state, u, u.statuses.burning.power),
  }));
  for (const tick of ticks) {
    const target = byId(state, tick.targetId), preview = tick.preview;
    applyDamage(state, target, preview);
    const remainingTicks = tick.burning.ticks - 1;
    if (remainingTicks > 0) target.statuses.burning = { ...tick.burning, ticks: remainingTicks };
    else delete target.statuses.burning;
    emit(state, 'dot', `${unitName(target)}在轮末受到蚀灵${preview.amount}伤害${remainingTicks ? `，还剩${remainingTicks}跳。` : '，蚀灵结束。'}`, {
      actorId: tick.burning.sourceId, targetId: target.id, skillId: 'bolt', ...preview, remainingTicks,
    });
    if (!alive(target)) death(state, target, '因蚀灵');
  }
}
function advance(state, previousSide) {
  if (checkWinner(state)) return;
  const unused = side => state.units.some(u => u.side === side && alive(u) && !u.acted);
  if (unused('player') || unused('enemy')) { state.side = unused(other(previousSide)) ? other(previousSide) : previousSide; return; }
  resolveRoundDots(state);
  if (checkWinner(state)) return;
  for (const unit of state.units) {
    expireStatus(state, unit, 'breached');
    if (unit.statuses.barrierExpires <= state.round) expireStatus(state, unit, 'barrier', ['barrier', 'barrierExpires']);
  }
  if (state.round >= MAX_ROUNDS) {
    const ratio = side => { const team = state.units.filter(u => u.side === side); return team.reduce((sum, u) => sum + u.hp, 0) / team.reduce((sum, u) => sum + u.maxHp, 0); };
    const p = ratio('player'), e = ratio('enemy');
    const ps = state.units.filter(u => u.side === 'player' && alive(u)).length, es = state.units.filter(u => u.side === 'enemy' && alive(u)).length;
    state.winner = ps !== es ? (ps > es ? 'player' : 'enemy') : Math.abs(p - e) < 1e-9 ? 'draw' : p > e ? 'player' : 'enemy';
    emit(state, 'end', `12轮结束，先比较存活人数，再比较总生命比例：我方${ps}人/${Math.round(p * 100)}%，敌方${es}人/${Math.round(e * 100)}%。${state.winner === 'draw' ? '平局。' : sideName(state.winner) + '获胜。'}`, {
      winner: state.winner, playerRatio: p, enemyRatio: e, playerSurvivors: ps, enemySurvivors: es,
    });
    return;
  }
  state.round++; state.roundStarter = other(state.roundStarter); state.side = state.roundStarter;
  for (const unit of state.units) { unit.acted = false; unit.ap = 0; unit.sealedPenalty = 0; }
  emit(state, 'round', `第${state.round}轮：${sideName(state.side)}先手，每名角色的行动机会刷新。${state.round >= 5 ? `决胜阶段：直接攻击每费增伤${(state.round - 4) * 2}点。` : ''}`, { round: state.round, side: state.side });
}
function finishActivation(state, actor) {
  const unusedPoints = actor.ap;
  actor.acted = true; actor.ap = 0; actor.sealedPenalty = 0;
  state.activeActor = null; state.lockedActor = null; state.moved = false; state.moveOrigin = null;
  emit(state, 'activation-end', `${unitName(actor)}结束行动${unusedPoints ? `，放弃剩余${unusedPoints}费` : ''}。`, { actorId: actor.id, side: actor.side, unusedPoints });
  for (const status of ['sealed', 'rallied', 'clarity']) expireStatus(state, actor, status);
  advance(state, actor.side);
}
function simulateAction(state, intent, ending = false) {
  if (!intent || typeof intent !== 'object') return failure('行动格式无效。');
  const original = byId(state, intent.actorId), error = activationError(state, original);
  if (error) return failure(error);
  if (intent.move != null) {
    if (state.activeActor) return failure('第一招出手后不能再移动。');
    if (!intent.move || !getMoves(state, original.id).some(p => p.x === intent.move.x && p.y === intent.move.y)) return failure('移动位置不可达。');
  }
  if (!ending) {
    const availability = getSkillState(state, original.id, intent.skillId);
    if (!availability.ready) return failure(availability.reason);
  }
  const projected = structuredClone(state); projected.events = []; projected.pendingReaction = null;
  const actor = byId(projected, original.id);
  if (!projected.activeActor) startActivation(projected, actor);
  if (intent.move != null) moveInternal(projected, actor, intent.move);
  if (ending) finishActivation(projected, actor);
  else {
    const skill = SKILLS[intent.skillId], targetId = intent.targetId ?? (skill.target === 'self' ? actor.id : null);
    if (!getSkillState(projected, actor.id, skill.id).ready || !legalTargets(projected, actor, skill).includes(targetId)) return failure('目标不合法：检查费用、射程、柱子、生命与状态。');
    resolveSkill(projected, actor, skill, byId(projected, targetId));
    if (actor.ap === 0 || !projected.units.some(u => u.side !== actor.side && alive(u))) finishActivation(projected, actor);
  }
  return { ok: true, pending: false, cost: ending ? 0 : SKILLS[intent.skillId].cost, events: projected.events.slice(), state: projected };
}
export function previewAction(state, intent) { return simulateAction(state, intent); }
/** Confirm movement as its own atomic command; the same actor keeps all skill AP. */
export function executeMove(state, actorId, position) {
  const action = getActionState(state, actorId), original = byId(state, actorId);
  if (!action.ready) return failure(action.reason);
  if (!action.canMove) return failure('本次行动已经移动或出招，不能再次移动。');
  if (!position || (position.x === original.x && position.y === original.y)) return failure('请选择不同的可达落点。');
  if (!getMoves(state, actorId).some(p => p.distance > 0 && p.x === position.x && p.y === position.y)) return failure('移动位置不可达。');
  const projected = structuredClone(state); projected.events = []; projected.pendingReaction = null;
  const actor = byId(projected, actorId);
  startActivation(projected, actor);
  moveInternal(projected, actor, position);
  Object.assign(state, projected);
  return success(state);
}
export function executeAction(state, intent) {
  const result = simulateAction(state, intent);
  if (!result.ok) return result;
  Object.assign(state, result.state); return success(state);
}
export function endAction(state, actorId, move) {
  const result = simulateAction(state, { actorId, ...(move != null ? { move } : {}) }, true);
  if (!result.ok) return result;
  Object.assign(state, result.state); return success(state);
}

function incomingPressure(state, target) {
  let total = 0;
  for (const enemy of state.units.filter(u => u.side !== target.side && alive(u) && !u.acted)) {
    const active = state.activeActor === enemy.id;
    let points = active ? enemy.ap : ACTION_POINTS - (enemy.statuses.sealed ? 1 : 0);
    // Clarity is free and can recover the one point lost to seal, once.
    if (enemy.statuses.sealed && ROLES[enemy.role].skills.includes('clarity') && (enemy.cooldowns.clarity || 0) <= state.round) {
      points = Math.min(ACTION_POINTS, points + (active ? enemy.sealedPenalty || 0 : 1));
    }
    const moves = state.activeActor === enemy.id ? [enemy] : reachable(state, enemy);
    const attacks = ROLES[enemy.role].skills.map(id => SKILLS[id]).filter(skill => skill.type === 'attack'
      && skill.cost > 0 && skill.cost <= points && (enemy.cooldowns[skill.id] || 0) <= state.round
      && moves.some(p => distance(p, target) <= skill.range && hasLineOfSight(p, target)));
    const canRally = ROLES[enemy.role].skills.includes('rally') && !enemy.statuses.rallied
      && (enemy.cooldowns.rally || 0) <= state.round;
    const rallyBit = 1 << attacks.length, memo = new Map();
    const escalation = Math.max(0, state.round - 4) * 2;
    // Small AP budget: enumerate affordable direct-damage combinations.
    // Cooldown skills cannot repeat. Ignore push displacement and reductions
    // for a conservative upper bound used only to value proactive protection.
    const bestDamage = (remaining, used, bonus) => {
      const key = `${remaining}:${used}:${bonus}`;
      if (memo.has(key)) return memo.get(key);
      let best = 0;
      for (let index = 0; index < attacks.length; index++) {
        const skill = attacks[index], bit = 1 << index;
        if (skill.cost > remaining || (skill.cooldown && (used & bit))) continue;
        const damage = skill.power + escalation * skill.cost + bonus;
        best = Math.max(best, damage + bestDamage(remaining - skill.cost, skill.cooldown ? used | bit : used, 0));
      }
      if (canRally && !bonus && !(used & rallyBit) && SKILLS.rally.cost <= remaining) {
        best = Math.max(best, bestDamage(remaining - SKILLS.rally.cost, used | rallyBit, SKILLS.rally.power));
      }
      memo.set(key, best); return best;
    };
    total += bestDamage(points, 0, enemy.statuses.rallied ? SKILLS.rally.power : 0);
  }
  return total;
}
function spatialScore(state, actor) {
  const position = getPositionPreview(state, actor.id, actor.x, actor.y);
  const opponents = state.units.filter(u => u.side !== actor.side && alive(u));
  const nearest = Math.min(...opponents.map(u => distance(actor, u)));
  const optimal = actor.role === 'vanguard' ? 1 : 3;
  return (position.supported ? 2 : -3) - position.threatenedBy.length * (actor.hp / actor.maxHp < 0.4 ? 2.5 : 0.5)
    - Math.abs(nearest - optimal) * 0.65 + (actor.role === 'healer' ? position.healable.filter(id => id !== actor.id).length : 0);
}
function skillScore(state, actor, skill, target) {
  const preview = previewSkill(state, actor.id, skill.id, target.id);
  if (skill.type === 'attack') {
    let score = preview.amount + (preview.amount >= target.hp ? 160 : 0);
    if (skill.id === 'bolt') score += Math.max(0, skill.dotTicks - (target.statuses.burning?.ticks || 0)) * skill.dotPower * 0.75;
    if (skill.id === 'seal' && !target.statuses.sealed) score += target.role === 'healer' ? 9 : 7;
    if (skill.id === 'breach' && target.statuses.breached !== state.round) score += 4;
    if (preview.pushTo) {
      const before = getPositionPreview(state, target.id, target.x, target.y), after = getPositionPreview(state, target.id, preview.pushTo.x, preview.pushTo.y);
      if (before.supported && !after.supported) score += 8;
    }
    return score + (1 - target.hp / target.maxHp) * 3;
  }
  if (skill.type === 'heal' || skill.id === 'firstaid') {
    let score = preview.amount * (target.hp / target.maxHp < 0.5 ? 1.35 : 1);
    if (skill.id === 'cleanse') score += (target.statuses.burning?.ticks || 0) * (target.statuses.burning?.power || 0) * 0.75 + (target.statuses.sealed ? 8 : 0) + (target.statuses.breached ? 3 : 0);
    return score;
  }
  const pressure = incomingPressure(state, target);
  if (skill.id === 'guard') return pressure * skill.power / 100 - 4;
  if (skill.id === 'ironwall') return pressure * skill.power / 100 - 3;
  if (skill.id === 'barrier') return Math.min(skill.power, pressure + (target.statuses.burning?.power || 0) * (target.statuses.burning?.ticks || 0)) - 3;
  if (skill.id === 'rally') {
    const points = state.activeActor === actor.id ? actor.ap : ACTION_POINTS - (actor.statuses.sealed ? 1 : 0);
    const canFollow = ROLES[actor.role].skills.map(id => SKILLS[id]).some(attack => attack.type === 'attack'
      && attack.cost <= points - skill.cost && (actor.cooldowns[attack.id] || 0) <= state.round
      && legalTargets(state, actor, attack).length);
    return canFollow ? skill.power * 0.8 : -6;
  }
  if (skill.id === 'clarity') return 7;
  return 0;
}
function actionCandidates(state, actorId = null) {
  const list = [];
  for (const actor of state.units.filter(u => u.side === state.side && alive(u) && !u.acted && (!actorId || u.id === actorId) && (!state.activeActor || state.activeActor === u.id))) {
    const movements = state.activeActor ? [{ x: actor.x, y: actor.y, distance: 0 }] : getMoves(state, actor.id);
    for (const movement of movements) {
      const movedActor = { ...actor, x: movement.x, y: movement.y };
      const view = { ...state, units: state.units.map(u => u.id === actor.id ? movedActor : u) };
      for (const skillId of ROLES[actor.role].skills) {
        if (!getSkillState(view, actor.id, skillId).ready) continue;
        const skill = SKILLS[skillId];
        for (const targetId of legalTargets(view, movedActor, skill)) {
          const move = movement.x !== actor.x || movement.y !== actor.y ? { x: movement.x, y: movement.y } : null;
          list.push({ intent: { actorId: actor.id, skillId, targetId, ...(move ? { move } : {}) },
            score: skillScore(view, movedActor, skill, byId(view, targetId)) + spatialScore(view, movedActor) - movement.distance * 0.05 });
        }
      }
    }
  }
  const unique = new Map();
  for (const candidate of list) {
    const key = [candidate.intent.actorId, candidate.intent.skillId, candidate.intent.targetId].join(':');
    if (!unique.has(key) || unique.get(key).score < candidate.score) unique.set(key, candidate);
  }
  return [...unique.values()].sort((a, b) => b.score - a.score);
}
function bestActivation(state) {
  let best = null;
  const initial = actionCandidates(state).slice(0, 15);
  const visit = (view, actorId, steps, total, depth) => {
    if (!best || total > best.score + 1e-9) best = { steps, actorId, score: total };
    if (!view.activeActor || view.winner || depth >= 4) return;
    for (const candidate of actionCandidates(view, actorId).slice(0, 8)) {
      const result = previewAction(view, candidate.intent);
      if (!result.ok) continue;
      visit(result.state, actorId, [...steps, candidate.intent], total + candidate.score - spatialScore(view, byId(view, actorId)), depth + 1);
    }
  };
  for (const candidate of initial) {
    const result = previewAction(state, candidate.intent);
    if (result.ok) visit(result.state, candidate.intent.actorId, [candidate.intent], candidate.score, 1);
  }
  return best;
}
/** One AI call completes exactly one character's activation, never a teammate's. */
export function aiStep(state) {
  if (state.winner) return failure('对局已经结束。');
  if (state.side !== 'enemy') return failure('当前是我方行动。');
  const before = structuredClone(state), chosen = bestActivation(before), combined = [];
  let actorId = chosen?.actorId || state.activeActor;
  if (chosen) {
    for (const intent of chosen.steps) {
      if (before.winner || (combined.length && before.activeActor !== actorId)) break;
      const result = executeAction(before, intent);
      if (!result.ok) return failure(result.error);
      combined.push(...result.events);
    }
  } else {
    const actors = before.units.filter(u => u.side === 'enemy' && alive(u) && !u.acted && (!actorId || u.id === actorId));
    let landing = null;
    for (const actor of actors) for (const move of before.activeActor ? [{ x: actor.x, y: actor.y, distance: 0 }] : getMoves(before, actor.id)) {
      const view = { ...before, units: before.units.map(u => u.id === actor.id ? { ...u, x: move.x, y: move.y } : u) };
      const score = spatialScore(view, byId(view, actor.id)) - move.distance * 0.05;
      if (!landing || score > landing.score) landing = { actorId: actor.id, move, score };
    }
    actorId = landing?.actorId;
    if (!actorId) return failure('敌方没有可行动角色。');
    const result = endAction(before, actorId, before.activeActor ? undefined : landing.move);
    if (!result.ok) return result;
    combined.push(...result.events);
  }
  if (!before.winner && before.activeActor === actorId) {
    const result = endAction(before, actorId);
    if (!result.ok) return result;
    combined.push(...result.events);
  }
  before.events = combined; Object.assign(state, before);
  return success(state);
}

// Import compatibility only. Removed coordination/reaction rules cannot execute.
export const getTacticState = getSkillState;
export const getTacticTargets = getTargets;
export function getGuardState(state, side) { const healer = state.units.find(u => u.side === side && u.role === 'healer'); return { ...getSkillState(state, healer?.id, 'guard'), healerId: healer?.id || null }; }
export function act(state, actorId, skillId, targetId) { return executeAction(state, { actorId, skillId, targetId }); }
export function useTactic(state, actorId, skillId, targetId) { return executeAction(state, { actorId, skillId, targetId }); }
export function getReactionOptions() { return []; }
export function respond() { return failure('保护请在自己的行动中主动使用。'); }
export function executeJoint() { return failure('现在每次只操作一名角色，请使用个人费用行动。'); }
export function previewJoint() { return failure('现在每次只操作一名角色，请使用个人费用行动。'); }
export function getPlanningState(state) { return structuredClone(state); }
export function moveUnit() { return failure('请选择落点并确认移动，确认后立即生效。'); }
export function undoMove() { return failure('已确认的移动不能撤销；确认前可取消落点。'); }

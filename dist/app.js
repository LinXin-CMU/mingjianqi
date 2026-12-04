import { BOARD, MOVE_RANGE, ACTION_POINTS, ROLES, SKILLS, createGame, getMoves, getTargets, getPositionPreview, hasLineOfSight, previewAction, executeMove, executeAction, endAction, aiStep, getActionState, getSkillState, previewSkill } from './engine.js';
import { createCombatMotion } from './combat-motion.js';
import { walkPath, applyVisualEvent } from './combat-state.js';

const $ = id => document.getElementById(id);
const icons = {
  vanguard: '<path d="M16 3l5 0 0 5-10 10-5-5z"/><path d="M5 12l7 7M4 20l4-4M2 22l3-3M17 4l3 3"/>',
  mage: '<path d="M12 2l3.5 6.5L22 12l-6.5 3.5L12 22l-3.5-6.5L2 12l6.5-3.5z"/><path d="M12 7v10M7 12h10"/>',
  healer: '<path d="M12 21C4 18 2 12 4 9c4 0 6 3 8 8 2-5 4-8 8-8 2 3 0 9-8 12z"/><path d="M12 17C7 12 8 5 12 2c4 3 5 10 0 15z"/>',
  guard: '<path d="M12 2l8 4v6c0 5-5 8-8 10-3-2-8-5-8-10V6z"/><path d="M8 12l3 3 5-6"/>',
  heavy: '<path d="M5 4l12 12M3 3l5 1-4 4zM14 14l4-4M11 17l6-6M17 17l4 4M17 21l4-4"/><path d="M18 3l1 3 3 1M3 15l3 1 1 3"/>',
  seal: '<rect x="5" y="3" width="14" height="18" rx="3"/><path d="M9 7h6M8 11h8M12 7v10M9 17l6-3"/>',
  heal: '<path d="M12 3v18M3 12h18"/><path d="M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>',
  cleanse: '<path d="M12 2l2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5z"/>',
  breach: '<path d="M12 2l8 4v6c0 5-5 8-8 10-3-2-8-5-8-10V6z"/><path d="M14 5l-4 7h5l-4 7"/>',
  burst: '<path d="M12 2c3 5 7 7 7 13a7 7 0 01-14 0c0-4 2-7 4-9 0 5 2 5 3 6 2-2 2-6 0-10z"/>',
  trophy: '<path d="M8 4h8v6c0 4-2 6-4 6s-4-2-4-6zM8 5H4v4c0 3 2 4 5 4M16 5h4v4c0 3-2 4-5 4M12 16v5M7 22h10"/>',
  ironwall: '<path d="M5 4h14v8c0 4-4 8-7 10-3-2-7-6-7-10zM8 7v7M12 7v10M16 7v7"/>',
  rally: '<path d="M13 2L5 13h6l-1 9 9-13h-7z"/>',
  barrier: '<circle cx="12" cy="12" r="9"/><path d="M12 5l5 7-5 7-5-7z"/>',
  clarity: '<path d="M12 2l3 7 7 3-7 3-3 7-3-7-7-3 7-3zM5 3L3 5M19 21l2-2"/>',
  firstaid: '<path d="M12 21C5 16 2 12 3 7c1-5 7-5 9-1 2-4 8-4 9 1 1 5-2 9-9 14zM12 9v7M8.5 12.5h7"/>',
};
const svg = (name, extra = '') => `<svg viewBox="0 0 24 24" aria-hidden="true" ${extra}>${icons[name] || icons.mage}</svg>`;
const escapeHTML = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const unitById = id => game.units.find(u => u.id === id);
const sideName = side => side === 'player' ? '我方' : '敌方';

let game = createGame('guided');
let selectedId = 'p-vanguard';
let selectedSkill = null;
let targetId = null;
let pendingMove = null;
let hoverPosition = null;
let moving = true;
let planningGame = game;
let showLinks = true;
let inspectId = null;
let aiTimer = null;
let session = 0;
let endShown = false;
let soundEnabled = false;
let audioContext = null;
let toastTimer = null;
let animationBusy = false;
let currentAction = null;
let animationSpeed = 1;
let stats = freshStats();
const dyingIds = new Set();
const compactViewport = window.matchMedia('(max-width: 760px)');
const isCompact = () => compactViewport.matches;
const modalOpen = () => !!document.querySelector('dialog[open]');
const motion = createCombatMotion({
  board: $('board'), layer: $('motion-layer'), cue: $('combat-cue'),
  roundOverlay: $('round-overlay'), ribbon: $('action-ribbon'), svg,
  getSpeed: () => animationSpeed,
});
const coordinate = position => `${String.fromCharCode(65 + position.x)}${position.y + 1}`;
const plannedUnit = id => planningGame.units.find(unit => unit.id === id);
const namesFor = ids => ids.map(id => unitById(id)?.name || '').filter(Boolean).join('、');
const effectLabels = { ironwall: `铁衣 · −${SKILLS.ironwall.power}%`, rally: `战意 · +${SKILLS.rally.power}`, barrier: `灵盾 · ${SKILLS.barrier.power}`, clarity: '归元', guard: `护持 · −${SKILLS.guard.power}%`, firstaid: '急救' };

function freshStats() { return { skills: 0, spent: 0, pushes: 0, dotDamage: 0, saved: 0, dealt: 0 }; }
function controllable() { return !animationBusy && !game.winner && game.side === 'player'; }
function selectable(unit) { return !!unit && controllable() && unit.side === 'player' && getActionState(game, unit.id).ready; }
function refreshPlanningState() {
  planningGame = structuredClone(game);
}
function toast(message) { $('toast').textContent = message; $('toast').classList.add('visible'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('visible'), 3000); }
function beep(kind = 'select') {
  if (!soundEnabled) return;
  try {
    audioContext ||= new (window.AudioContext || window.webkitAudioContext)();
    audioContext.resume();
    const oscillator = audioContext.createOscillator(), gain = audioContext.createGain();
    oscillator.connect(gain); gain.connect(audioContext.destination); oscillator.type = 'sine';
    const frequency = kind === 'damage' ? 160 : kind === 'heal' ? 530 : kind === 'guard' ? 340 : 680;
    oscillator.frequency.setValueAtTime(frequency, audioContext.currentTime);
    oscillator.frequency.exponentialRampToValueAtTime(frequency * (kind === 'damage' ? .6 : 1.3), audioContext.currentTime + .13);
    gain.gain.setValueAtTime(.035, audioContext.currentTime); gain.gain.exponentialRampToValueAtTime(.0001, audioContext.currentTime + .18);
    oscillator.start(); oscillator.stop(audioContext.currentTime + .2);
  } catch { /* Sound is optional. */ }
}
function clearChoice() { selectedSkill = null; targetId = null; pendingMove = null; hoverPosition = null; }
function reset(mode = game.mode) {
  session++; motion.cancel(); clearTimeout(aiTimer); aiTimer = null; animationBusy = false; currentAction = null; dyingIds.clear();
  if ($('end-dialog').open) $('end-dialog').close();
  game = createGame(mode); selectedId = 'p-vanguard'; clearChoice(); moving = true; inspectId = null; stats = freshStats(); endShown = false;
  $('floating-effects').innerHTML = ''; beep(); announceOpening();
}
function chooseUnit(id) {
  if (animationBusy) return;
  const unit = unitById(id); if (!unit) return;
  if (unit.side === 'enemy') { if (isCompact()) openMobileInfo('unit', id); else { inspectId = inspectId === id ? null : id; renderRosters(); } return; }
  if (!selectable(unit)) { toast(getActionState(game, id).reason || '等待当前角色结束行动。'); return; }
  selectedId = id; clearChoice(); moving = getActionState(game, id).canMove; beep(); render();
}
function chooseSkill(id) {
  if (!selectable(unitById(selectedId)) || !SKILLS[id]) return;
  const availability = getSkillState(planningGame, selectedId, id);
  if (!availability.ready) { toast(availability.reason); return; }
  selectedSkill = selectedSkill === id ? null : id; targetId = null; pendingMove = null; hoverPosition = null; moving = false;
  if (selectedSkill && SKILLS[selectedSkill].target === 'self') targetId = selectedId;
  beep(); render();
}
function onCell(x, y) {
  if (animationBusy) return;
  const unit = planningGame.units.find(u => (u.hp > 0 || dyingIds.has(u.id)) && u.x === x && u.y === y);
  if (selectedSkill && controllable()) {
    const targets = getTargets(planningGame, selectedId, selectedSkill);
    if (unit && targets.includes(unit.id)) { targetId = unit.id; beep(); render(); return; }
    if (unit?.side === 'enemy') { inspectId = unit.id; renderRosters(); toast('此目标不在技能范围内。'); return; }
    if (unit?.side === 'player' && SKILLS[selectedSkill].type === 'attack') { chooseUnit(unit.id); return; }
    if (unit) { toast('此目标无法使用当前技能。'); return; }
  }
  if (unit) { chooseUnit(unit.id); return; }
  if (!moving || !selectable(unitById(selectedId))) return;
  if (!getMoves(game, selectedId).some(point => point.x === x && point.y === y && point.distance > 0)) {
    toast(`第一招前可沿通路移动 ${MOVE_RANGE} 格，请选择高亮落点。`); return;
  }
  pendingMove = { x, y }; hoverPosition = null; beep(); render();
}
function commitMove() {
  if (!pendingMove || !selectable(unitById(selectedId))) return;
  const actorId = selectedId, destination = { ...pendingMove };
  runCommand(state => executeMove(state, actorId, destination));
}
function intentFor(skillId = selectedSkill, destinationId = targetId) {
  return { actorId: selectedId, skillId, targetId: destinationId };
}
function commitSkill() {
  if (!selectedSkill || !targetId || !controllable()) return;
  const intent = intentFor(), preview = previewAction(game, intent);
  if (!preview.ok) { toast(preview.error); return; }
  runCommand(state => executeAction(state, intent));
}
function finishAction() {
  if (!selectable(unitById(selectedId))) return;
  if (pendingMove) { toast('请先确认移动，或取消落点。'); return; }
  const actorId = selectedId;
  runCommand(state => endAction(state, actorId));
}
function scheduleAI() {
  clearTimeout(aiTimer);
  if (animationBusy || game.winner || game.side !== 'enemy' || modalOpen()) return;
  const version = session;
  aiTimer = setTimeout(() => {
    if (version !== session || animationBusy || game.winner || game.side !== 'enemy' || modalOpen()) return;
    runCommand(state => aiStep(state));
  }, 420);
}
function phase({ actorId = null, targetId = null, side = 'neutral', title, subtitle = '', kind = 'action' }) {
  currentAction = { actorId, targetId, side, title, subtitle, kind }; motion.message(currentAction); renderTopbar(); renderMobileControls(); motion.focus(actorId, targetId);
}
function steadyMessage() {
  const actor = unitById(game.activeActor);
  if (game.winner) motion.message({ side: game.winner === 'draw' ? 'neutral' : game.winner, title: '对局结束', subtitle: '查看交锋记录，或再来一局', kind: 'end' });
  else if (actor && game.side === 'player') motion.message({ side: 'player', title: `${actor.name} · ${coordinate(actor)} · 继续行动`, subtitle: `剩余 ${actor.ap} 费 · 继续施放，或结束行动`, kind: 'idle' });
  else motion.message({ side: game.side, title: game.side === 'player' ? '选择一名角色行动' : '对手正在行动', subtitle: game.side === 'player' ? `每人本次 ${ACTION_POINTS} 费 · 用完或结束后交棒` : '观察对手的技能与剩余费用', kind: 'idle' });
}
async function announceOpening() {
  const token = session; animationBusy = true;
  currentAction = { side: game.side, title: game.mode === 'joint' ? `费用练习 · ${ACTION_POINTS} 费怎么用` : '第 1 轮 · 我方先手', subtitle: `选择一人，每次行动独立获得 ${ACTION_POINTS} 费`, kind: 'round' };
  render(); await motion.round({ number: 1, side: game.side });
  if (token !== session) return; animationBusy = false; currentAction = null; render(); steadyMessage();
}

// Resolve on a private copy; reveal AP, cooldowns, positions and damage only
// when the matching event is played. A cast with AP left keeps the same actor.
async function runCommand(command) {
  if (animationBusy) return;
  clearTimeout(aiTimer);
  const token = session, before = structuredClone(game), after = structuredClone(game);
  const result = command(after);
  if (!result.ok) { toast(result.error || '这次行动无法执行。'); render(); return; }
  animationBusy = true; game = before; clearChoice(); moving = false; currentAction = null; render();
  const boardRect = $('board').getBoundingClientRect();
  if (!isCompact() && (boardRect.top < 0 || boardRect.bottom > window.innerHeight - 25)) $('board').scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  const active = () => token === session;
  try {
    for (const event of result.events) {
      if (!active()) return;
      if (event.type === 'activation-start') {
        applyVisualEvent(game, event, after); render();
        const actor = unitById(event.actorId);
        phase({ actorId: actor.id, side: actor.side, title: `${sideName(actor.side)}${actor.name} · 开始行动`, subtitle: `本次可用 ${event.apAfter} 费${event.sealedPenalty ? ` · 封招扣除 ${event.sealedPenalty} 费` : ''}`, kind: 'announce' });
        await motion.hold(340);
      } else if (event.type === 'skill-start') {
        applyVisualEvent(game, event, after); processEvent(event); render();
        const actor = unitById(event.actorId), target = unitById(event.targetId), skill = SKILLS[event.skillId];
        phase({ actorId: actor.id, targetId: target?.id, side: actor.side, title: `${actor.name} · ${skill.name}`, subtitle: `消耗 ${event.cost} 费 · 剩余 ${event.apAfter} 费`, kind: 'announce' });
        await motion.announce({ actor, target, skill, prefix: `${event.cost} 费 · ` });
      } else if (event.type === 'move' || event.type === 'displace') {
        const actor = unitById(event.actorId), displaced = event.type === 'displace';
        phase({ actorId: actor.id, side: actor.side, title: `${sideName(actor.side)}${actor.name} · ${displaced ? '被推退' : '移动'}`, subtitle: `${coordinate(event.from)} → ${coordinate(event.to)}${displaced ? '' : ` · 剩余 ${actor.ap} 费`}`, kind: 'move' });
        const path = displaced ? [event.from, event.to] : walkPath(game, actor.id, event.to);
        await motion.move(actor, path, { kind: displaced ? 'push' : 'move' });
        if (!active()) return; applyVisualEvent(game, event, after); processEvent(event); render();
      } else if (event.type === 'effect') {
        const actor = unitById(event.actorId), target = unitById(event.targetId), skill = SKILLS[event.skillId];
        phase({ actorId: actor.id, targetId: target.id, side: actor.side, title: `${sideName(actor.side)}${actor.name} · ${skill.name}`, subtitle: target.id === actor.id ? '作用于自身' : `作用于${sideName(target.side)}${target.name}`, kind: 'effect' });
        await motion.cast({ actor, target, skill });
        if (!active()) return; applyVisualEvent(game, event, after); processEvent(event); render();
        const healing = skill.id === 'firstaid'; beep(healing ? 'heal' : 'guard');
        await motion.hit({ target: unitById(target.id), type: healing ? 'heal' : ['ironwall', 'barrier', 'guard'].includes(skill.id) ? 'guard' : 'status', amount: healing ? event.amount : undefined, label: effectLabels[skill.id] || skill.name });
      } else if (event.type === 'damage' || event.type === 'heal') {
        const actor = unitById(event.actorId), target = unitById(event.targetId), skill = SKILLS[event.skillId];
        phase({ actorId: actor.id, targetId: target.id, side: actor.side, title: `${sideName(actor.side)}${actor.name} · ${skill.name}`, subtitle: `${event.type === 'heal' ? '治疗' : '命中'}${sideName(target.side)}${target.name}`, kind: event.type });
        await motion.cast({ actor, target, skill });
        if (!active()) return;
        if (event.type === 'damage' && target.hp <= event.amount) dyingIds.add(target.id);
        applyVisualEvent(game, event, after); processEvent(event); render(); beep(event.type);
        await motion.hit({ target: unitById(target.id), type: event.type, amount: event.amount, guarded: event.guarded || event.ironwall || event.absorbed > 0, label: skill.id === 'cleanse' ? '净化' : undefined });
      } else if (event.type === 'activation-end') {
        applyVisualEvent(game, event, after); render(); const actor = unitById(event.actorId);
        phase({ actorId: actor.id, side: actor.side, title: `${sideName(actor.side)}${actor.name} · 行动结束`, subtitle: event.unusedPoints ? `剩余 ${event.unusedPoints} 费不保留` : '本次费用已用完', kind: 'complete' });
        await motion.hit({ target: actor, type: 'status', label: '行动结束' });
      } else if (event.type === 'dot') {
        const target = unitById(event.targetId);
        phase({ targetId: target.id, side: 'neutral', title: '轮末 · 蚀灵跳伤', subtitle: `${sideName(target.side)}${target.name} · ${event.amount} 伤害 · ${event.remainingTicks ? '还剩 ' + event.remainingTicks + ' 跳' : '效果结束'}`, kind: 'dot' });
        if (target.hp <= event.amount) dyingIds.add(target.id);
        applyVisualEvent(game, event, after); processEvent(event); render(); beep('damage');
        await motion.hit({ target: unitById(target.id), type: 'dot', amount: event.amount });
      } else if (event.type === 'death') {
        const target = unitById(event.targetId);
        phase({ targetId: target.id, side: target.side, title: `${sideName(target.side)}${target.name} · 倒下`, subtitle: '失去后续行动', kind: 'death' });
        await motion.hit({ target, type: 'death', label: '倒下' });
        if (!active()) return; dyingIds.delete(target.id); applyVisualEvent(game, event, after); render();
      } else if (event.type === 'round') {
        applyVisualEvent(game, event, after);
        currentAction = { side: event.side, title: `第 ${event.round} 轮 · ${sideName(event.side)}先手`, subtitle: '每名角色重新获得一次行动机会', kind: 'round' };
        render(); await motion.round({ number: event.round, side: event.side });
      } else {
        applyVisualEvent(game, event, after); render();
        if (event.type === 'status') {
          const label = event.status === 'sealed' ? '封招 · 下次少 1 费' : event.status === 'burning' ? `蚀灵 · ${event.statusValue.power} × ${event.statusValue.ticks} 跳` : '治疗减半';
          await motion.hit({ target: unitById(event.targetId), type: 'status', label });
        }
      }
      if (!active()) return;
    }
    game = after;
    if (!game.winner && before.side !== after.side && !result.events.some(event => event.type === 'round')) {
      currentAction = { side: game.side, title: game.side === 'player' ? '轮到你选人行动' : '轮到对手行动', subtitle: '上一名角色的行动已结束', kind: 'turn' };
      render(); await motion.turn({ side: game.side });
    }
  } catch (error) {
    if (!active()) return; console.error('Combat animation interrupted', error); motion.cancel(); game = after; toast('动作展示已跳过，可以继续对局。');
  } finally {
    if (active()) {
      game = after; animationBusy = false; currentAction = null; dyingIds.clear(); moving = !game.activeActor;
      motion.clearFocus(); render(); steadyMessage(); scheduleAI();
    }
  }
}
function processEvent(event) {
  const actor = unitById(event.actorId), target = unitById(event.targetId);
  if (event.type === 'skill-start' && actor?.side === 'player') { stats.skills++; stats.spent += event.cost || 0; }
  if (event.type === 'displace' && unitById(event.sourceId)?.side === 'player') stats.pushes++;
  if (event.type === 'damage' || event.type === 'dot') {
    if (actor?.side === 'player') { stats.dealt += event.amount; if (event.type === 'dot') stats.dotDamage += event.amount; }
    if (target?.side === 'player') stats.saved += (event.mitigated || 0) + (event.absorbed || 0);
  }
}
function ensureSelection() {
  if (!controllable()) return;
  const active = unitById(game.activeActor);
  if (active?.side === 'player' && selectedId !== active.id) { selectedId = active.id; clearChoice(); }
  if (!selectable(unitById(selectedId))) { selectedId = game.units.find(unit => selectable(unit))?.id || null; clearChoice(); moving = !!selectedId && getActionState(game, selectedId).canMove; }
}
function render() {
  ensureSelection(); refreshPlanningState(); renderTopbar(); renderBoard(); renderActions(); renderRosters(); renderLog(); renderCoach(); renderPositionPreview(); renderDialogs(); renderMobileControls();
  $('rules-button').disabled = animationBusy;
  document.querySelector('.action-panel').classList.toggle('is-resolving', animationBusy);
  if (animationBusy && currentAction) motion.focus(currentAction.actorId, currentAction.targetId);
  for (const mode of ['guided', 'joint', 'standard']) { $('mode-' + mode).classList.toggle('active', game.mode === mode); $('mode-' + mode).setAttribute('aria-pressed', String(game.mode === mode)); }
  requestAnimationFrame(renderConnections);
}
function renderTopbar() {
  const actor = unitById(game.activeActor), left = game.units.filter(unit => unit.side === 'player' && !unit.acted && unit.hp > 0).length;
  $('round-number').textContent = String(game.round).padStart(2, '0');
  $('turn-label').textContent = animationBusy && currentAction ? currentAction.title : game.winner ? '对局结束' : game.side === 'enemy' ? '对手行动' : actor ? `${actor.name}继续行动` : '你的行动';
  $('turn-label').parentElement.classList.toggle('enemy', (animationBusy && currentAction ? currentAction.side : game.side) === 'enemy');
  $('turn-label').classList.toggle('thinking-pulse', !animationBusy && game.side === 'enemy' && !game.winner);
  $('turn-detail').textContent = animationBusy && currentAction ? currentAction.subtitle : game.winner ? '查看冷却与交锋记录' : game.side === 'enemy' ? '等待这名角色结束，然后由你选人' : actor ? `剩余 ${actor.ap} 费 · 继续施放或结束` : `本轮还有 ${left} 人可行动 · 每人独立 ${ACTION_POINTS} 费`;
  $('activation-track').innerHTML = ['player','enemy'].map(side => `<div class="track-team">${game.units.filter(unit => unit.side === side).map(unit => `<span class="activation-dot ${side} ${game.activeActor === unit.id ? 'current' : ''} ${unit.acted ? 'spent' : ''} ${unit.hp <= 0 ? 'dead' : ''}" title="${sideName(side)}${unit.name}：${unit.hp <= 0 ? '已倒下' : unit.acted ? '已行动' : game.activeActor === unit.id ? '剩余' + unit.ap + '费' : '尚未行动'}">${unit.name[0]}</span>`).join('')}</div>`).join('<span class="track-separator">/</span>');
}
function statusLabels(unit) {
  return [unit.statuses.sealed ? '封招·少1费' : '', unit.statuses.guarded ? `护持${SKILLS.guard.power}%` : '', unit.statuses.ironwall ? `铁衣${SKILLS.ironwall.power}%` : '', unit.statuses.barrier > 0 ? `盾${unit.statuses.barrier}` : '', unit.statuses.rallied ? `战意+${SKILLS.rally.power}` : '', unit.statuses.breached === game.round ? '减疗' : '', unit.statuses.burning ? `蚀灵${unit.statuses.burning.power}·剩${unit.statuses.burning.ticks}跳` : ''].filter(Boolean);
}
function effectSummary(skill, target, state = planningGame) {
  if (skill.type === 'attack' || skill.type === 'heal' || skill.id === 'firstaid') {
    const preview = previewSkill(state, selectedId, skill.id, target.id);
    return `${skill.type === 'attack' ? '预计伤害' : '预计恢复'} ${preview.amount}${preview.dot ? ` · 轮末 ${preview.dot.power} × ${preview.dot.ticks} 跳` : ''}`;
  }
  return effectLabels[skill.id] || skill.name;
}
function renderBoard() {
  const view = planningGame, moves = controllable() && moving && selectedId ? getMoves(game, selectedId) : [];
  const moveSet = new Set(moves.filter(point => point.distance > 0).map(point => `${point.x},${point.y}`));
  const targets = controllable() && selectedSkill && selectedId ? getTargets(view, selectedId, selectedSkill) : [];
  const friendly = !!selectedSkill && SKILLS[selectedSkill].type !== 'attack';
  const board = $('board'); board.innerHTML = ''; board.setAttribute('aria-rowcount', BOARD.height); board.setAttribute('aria-colcount', BOARD.width);
  for (let y = 0; y < BOARD.height; y++) for (let x = 0; x < BOARD.width; x++) {
    const unit = view.units.find(item => (item.hp > 0 || dyingIds.has(item.id)) && item.x === x && item.y === y);
    const pillar = BOARD.pillars.some(point => point.x === x && point.y === y), targetable = unit && targets.includes(unit.id);
    const cell = document.createElement('button');
    cell.className = 'cell' + (unit ? ' has-unit' : ' coord') + (pillar ? ' pillar' : '') + (moveSet.has(`${x},${y}`) ? ' reachable' : '') + (targetable ? ' targetable' : '') + (targetable && friendly ? ' heal-target' : '') + (unit?.id === targetId ? ' chosen-target' : '') + (pendingMove?.x === x && pendingMove?.y === y ? ' move-preview' : '');
    cell.dataset.x = x; cell.dataset.y = y; cell.dataset.coordinate = coordinate({x,y}); cell.setAttribute('role', 'gridcell'); cell.setAttribute('aria-rowindex', y + 1); cell.setAttribute('aria-colindex', x + 1);
    let label = coordinate({x,y});
    if (pillar) { cell.innerHTML = '<span class="pillar-art" aria-hidden="true"></span>'; label += '，石柱，阻挡移动和视线'; cell.disabled = true; }
    else if (unit) {
      const statuses = statusLabels(unit), support = unit.role !== 'healer' ? getPositionPreview(view, unit.id, unit.x, unit.y) : null;
      const badge = statuses[0]?.replace(/^(护持|铁衣|战意|蚀灵).*/, '$1') || '';
      cell.innerHTML = `<span data-unit-id="${unit.id}" class="pawn ${unit.side} ${unit.id === selectedId && controllable() ? 'selected' : ''} ${unit.acted ? 'spent' : ''} ${unit.statuses.guarded ? 'guarded' : ''} ${unit.statuses.ironwall ? 'ironwall' : ''} ${unit.statuses.barrier > 0 ? 'barrier' : ''} ${unit.statuses.rallied ? 'empowered' : ''}">${svg(unit.role)}<span class="pawn-name">${unit.name}</span><span class="pawn-health"><i style="width:${unit.hp/unit.maxHp*100}%"></i></span><span class="pawn-hp-text">${unit.hp}</span>${badge ? `<span class="pawn-badge">${badge}</span>` : ''}</span>${support && !support.supported ? '<span class="support-status disconnected">断援</span>' : ''}`;
      label += `，${sideName(unit.side)}${unit.name}，生命${unit.hp}/${unit.maxHp}，${unit.acted ? '已行动' : '未行动'}${statuses.length ? '，' + statuses.join('，') : ''}`;
      if (targetable) {
        const skill = SKILLS[selectedSkill], summary = effectSummary(skill, unit, view), preview = previewSkill(view, selectedId, skill.id, unit.id);
        const floating = skill.type === 'attack' ? '−' + preview.amount : skill.type === 'heal' || skill.id === 'firstaid' ? '+' + preview.amount : skill.name;
        cell.innerHTML += `<span class="damage-preview ${friendly ? 'heal' : ''}">${floating}</span>`; label += `，${skill.name}：${summary}`;
      }
    } else if (moveSet.has(`${x},${y}`)) label += '，可移动';
    cell.setAttribute('aria-label', label); cell.addEventListener('click', () => onCell(x,y));
    if (!pillar) {
      const show = () => { if (!controllable() || !moving || pendingMove || !moveSet.has(`${x},${y}`)) return; hoverPosition = {x,y}; renderPositionPreview(); renderConnections(); };
      const clear = () => { if (!pendingMove) { hoverPosition = null; renderPositionPreview(); renderConnections(); } };
      cell.addEventListener('pointerenter', show); cell.addEventListener('focus', show); cell.addEventListener('pointerleave', clear); cell.addEventListener('blur', clear);
    }
    board.append(cell);
  }
  $('legend-context').textContent = selectedSkill ? '可选技能目标' : moving ? '可移动位置' : '点击角色查看';
}
function renderPositionPreview() {
  const unit = plannedUnit(selectedId), panel = $('position-preview');
  if (!unit || unit.hp <= 0) { panel.innerHTML = '<span>点击角色，查看站位与技能。</span>'; return; }
  if (animationBusy) { panel.innerHTML = '<span>交锋进行中 · 留意落点与治疗连线</span>'; return; }
  const destination = pendingMove || hoverPosition || unit, preview = getPositionPreview(planningGame, unit.id, destination.x, destination.y);
  const support = unit.role === 'healer' ? `可治疗：${preview.healable?.length ? namesFor(preview.healable) : '暂无'}` : preview.supported ? '治疗可达' : `断援 · ${preview.supportReason || '距离或视线受阻'}`;
  panel.innerHTML = `<div class="position-copy"><strong>${unit.name} · ${pendingMove || hoverPosition ? '落点 ' : ''}${coordinate(destination)}</strong><span class="${unit.role !== 'healer' && !preview.supported ? 'position-warning' : 'position-support'}">${escapeHTML(support)}</span><span>可攻击：${preview.attackable?.length ? namesFor(preview.attackable) : '暂无'}</span></div>${pendingMove ? '<div class="position-buttons"><button id="cancel-move" class="text-button">取消</button><button id="confirm-move" class="primary-button">确认移动</button></div>' : ''}`;
  if (pendingMove) { $('confirm-move').addEventListener('click', commitMove); $('cancel-move').addEventListener('click', () => { pendingMove = null; hoverPosition = null; render(); }); }
}
function renderConnections() {
  const layer = $('connection-layer'), board = $('board'); layer.replaceChildren();
  if (!showLinks || animationBusy) return;
  const frame = layer.getBoundingClientRect(); if (!frame.width || !frame.height) return;
  layer.setAttribute('viewBox', `0 0 ${frame.width} ${frame.height}`);
  const units = planningGame.units.map(unit => unit.id === selectedId && (pendingMove || hoverPosition) ? {...unit, ...(pendingMove || hoverPosition)} : unit);
  const point = unit => { const cell = board.querySelector(`[data-x="${unit.x}"][data-y="${unit.y}"]`); if (!cell) return null; const rect = cell.getBoundingClientRect(); return {x:rect.left-frame.left+rect.width/2,y:rect.top-frame.top+rect.height/2}; };
  const line = (from,to,className) => {
    const a=point(from),b=point(to); if (!a || !b) return; const dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy); if (length<1) return; const inset=Math.min(30,length*.25);
    const node=document.createElementNS('http://www.w3.org/2000/svg','line'); node.setAttribute('x1',a.x+dx/length*inset);node.setAttribute('y1',a.y+dy/length*inset);node.setAttribute('x2',b.x-dx/length*inset);node.setAttribute('y2',b.y-dy/length*inset);node.setAttribute('class',className);layer.append(node);
  };
  for (const side of ['player','enemy']) {
    const healer=units.find(unit=>unit.side===side&&unit.role==='healer'&&unit.hp>0); if (!healer) continue;
    for (const ally of units.filter(unit=>unit.side===side&&unit.role!=='healer'&&unit.hp>0)) {
      const connected=Math.abs(healer.x-ally.x)+Math.abs(healer.y-ally.y)<=SKILLS.heal.range&&hasLineOfSight(healer,ally);
      if (connected) line(healer,ally,`support-link ${side}`); else if (ally.id===selectedId) line(healer,ally,'support-link broken');
    }
  }
  const selected=units.find(unit=>unit.id===selectedId&&unit.hp>0);
  if (selected&&controllable()) {
    const targetIds=selectedSkill?getTargets(planningGame,selected.id,selectedSkill):getPositionPreview(planningGame,selected.id,selected.x,selected.y).attackable||[];
    for (const id of targetIds) { const target=units.find(unit=>unit.id===id); if (target&&target.side!==selected.side) line(selected,target,'attack-link'); }
  }
}
function shortDescription(skill) {
  const power=skill.power+(skill.type==='attack'?Math.max(0,game.round-4)*2*skill.cost:0);
  const copy={
    bolt:`命中 ${power} · 轮末 ${skill.dotPower} × ${skill.dotTicks}`, breach:`${power} 伤害 · 击退 · 减疗`, seal:`${power} 伤害 · 下次少 1 费`,
    cleanse:`净化负面 · 治疗 ${skill.power}`, ironwall:`自身减伤 ${skill.power}%`, rally:`本次下一击 +${skill.power}`, barrier:`吸收 ${skill.power} 伤害`, clarity:'解封 · 返还被扣费用', guard:`队友减伤 ${skill.power}%`, firstaid:`恢复 ${skill.power} 生命`,
  };
  return copy[skill.id] || (skill.type==='heal'?`恢复 ${skill.power} 生命`:`造成 ${power} 伤害`);
}
function renderActions() {
  const unit=plannedUnit(selectedId), canAct=selectable(unit), state=unit?getActionState(game,unit.id):{points:0,maxPoints:ACTION_POINTS,canMove:false,active:false};
  $('actor-tabs').innerHTML=game.units.filter(actor=>actor.side==='player').map(actor=>`<button class="actor-tab ${actor.id===selectedId?'active':''}" data-actor="${actor.id}" ${!selectable(actor)?'disabled':''} aria-pressed="${actor.id===selectedId}"><span>${actor.name}</span><small>${actor.hp<=0?'已倒下':actor.acted?'已结束':game.activeActor===actor.id?`${actor.ap} 费`:'可行动'}</small></button>`).join('');
  $('actor-tabs').querySelectorAll('[data-actor]').forEach(button=>button.addEventListener('click',()=>chooseUnit(button.dataset.actor)));
  $('selected-identity').innerHTML=unit?`<span class="role-icon">${svg(unit.role)}</span><span><strong>${unit.name}</strong><small>${state.active?'当前行动角色':'选择此人出招'}</small></span>`:'<strong>等待下一次行动</strong>';
  $('points-label').textContent=state.active?'剩余费用':'本次可用';
  $('points-value').textContent=`${state.points} / ${ACTION_POINTS}`;
  $('points-pips').innerHTML=Array.from({length:ACTION_POINTS},(_,index)=>`<i class="${index<state.points?'full':''}"></i>`).join('');
  $('points-meter').setAttribute('aria-label',`${unit?.name||'角色'}${state.active?'剩余':'本次可用'}${state.points}费，上限${ACTION_POINTS}`);
  $('move-button').disabled=!canAct||!state.canMove; $('move-button').classList.toggle('active',moving&&canAct);
  $('move-button').textContent=state.active?(game.moved?'已移动':'移动已结束'):`移动 · ${MOVE_RANGE} 格`;
  $('end-action-button').disabled=!canAct||!!pendingMove; $('end-action-button').textContent=state.active?`结束行动 · 余 ${state.points} 费`:'结束此人行动';
  $('end-action-button').title='结束后交给对手，未使用的费用不保留。';
  const list=$('skill-list');list.innerHTML='';
  if (unit) for (const id of ROLES[unit.role].skills) {
    const skill=SKILLS[id],available=getSkillState(planningGame,unit.id,id),readyRound=unit.cooldowns[id]||0,cooling=readyRound>game.round;
    const button=document.createElement('button');button.className='skill-card'+(selectedSkill===id?' active':'');button.dataset.skill=id;button.disabled=!canAct||(!available.ready&&!isCompact());button.classList.toggle('unavailable',!available.ready);button.setAttribute('aria-disabled',String(!canAct||!available.ready));
    const cd=cooling?`剩 ${readyRound-game.round} 轮`:skill.cooldown?`CD ${skill.cooldown} 轮`:'无冷却';
    button.setAttribute('aria-pressed',String(selectedSkill===id));button.setAttribute('aria-label',`${skill.name}，${skill.cost}费，${cd}，${shortDescription(skill)}${!available.ready?'，'+available.reason:''}`);
    button.title=available.reason||skill.description;
    button.innerHTML=`<div class="skill-top"><span class="skill-icon">${svg(icons[id]?id:unit.role)}</span><strong>${skill.name}</strong><span class="skill-cost">${skill.cost}<small>费</small></span></div><p><span class="desktop-brief">${shortDescription(skill)}</span><span class="mobile-brief">${mobileSkillBrief(skill)}</span></p><div class="skill-meta"><span class="${cooling?'cooling':''}">${cd}</span><span>${!available.ready&&canAct?escapeHTML(available.reason):skill.range?`射程 ${skill.range}`:'自身'}</span></div>`;
    button.addEventListener('click',()=>chooseSkill(id));list.append(button);
  }
  $('action-hint').textContent=animationBusy?'动作结算中…':game.winner?'对局结束，可以查看战报。':game.side==='enemy'?'对手行动中，完成后轮到你。':state.active?`${unit.name}位于 ${coordinate(unit)}，剩 ${state.points} 费。继续施放或结束行动。`:pendingMove?'确认后立即移动，并开启此人的本次行动。':`先选一人，再选技能。第一招前可免费移动 ${MOVE_RANGE} 格。`;
  renderPreview();
}
function renderPreview() {
  const panel=$('target-preview'),unit=plannedUnit(selectedId),skill=SKILLS[selectedSkill];
  if (!skill||!unit||animationBusy||game.winner) { panel.hidden=true;$('selection-empty').hidden=!!skill||animationBusy||!!game.winner;return; }
  $('selection-empty').hidden=true;panel.hidden=false;
  const targets=controllable()?getTargets(planningGame,unit.id,skill.id):[],target=plannedUnit(targetId),transaction=target?previewAction(game,intentFor()):null;
  const range=skill.target==='self'?'自身':`射程 ${skill.range} 格 · 需要视线`;
  const result=target?effectSummary(skill,target):targets.length?'在下方或地图上选择目标':getActionState(game,unit.id).canMove?'当前没有合法目标，可以取消选招后移动。':'当前没有合法目标，可选择其他技能或结束行动。';
  const ending=transaction?.events?.some(event=>event.type==='activation-end'&&event.actorId===unit.id);
  panel.innerHTML=`<div class="preview-heading"><strong>${skill.name}</strong><button id="cancel-target" class="text-button" aria-label="取消技能选择">取消</button></div><p class="skill-description">${escapeHTML(skill.description)}</p><div class="detail-meta">${skill.cost} 费 · ${skill.cooldown?`CD ${skill.cooldown} 轮`:'无冷却'} · ${range}</div><div class="target-options" aria-label="选择技能目标">${targets.map(id=>{const candidate=plannedUnit(id);return `<button data-target="${id}" class="target-option ${targetId===id?'active':''}" aria-pressed="${targetId===id}">${sideName(candidate.side)}${candidate.name}<small>${candidate.hp}/${candidate.maxHp}</small></button>`;}).join('')}</div><div class="cast-result ${transaction&&!transaction.ok?'invalid':''}"><strong>${target?`${sideName(target.side)}${target.name} · `:''}${escapeHTML(transaction&&!transaction.ok?transaction.error:result)}</strong>${target&&transaction?.ok?`<span>${ending?'施放后结束此人的行动':'施放后仍可使用此人的剩余费用'}</span>`:''}</div><button id="commit-skill" class="primary-button full-width" ${!controllable()||!transaction?.ok?'disabled':''}>施放 ${skill.name} · ${skill.cost} 费</button>`;
  panel.querySelectorAll('[data-target]').forEach(button=>button.addEventListener('click',()=>{targetId=button.dataset.target;beep();render();}));
  $('cancel-target').addEventListener('click',()=>{clearChoice();moving=getActionState(game,selectedId).canMove;render();});
  $('commit-skill').addEventListener('click',commitSkill);
}
function renderRosters() {
  for (const side of ['player','enemy']) {
    const roster=$(side+'-roster');roster.innerHTML='';
    for (const unit of game.units.filter(actor=>actor.side===side)) {
      const button=document.createElement('button');button.className=`unit-card ${side} ${unit.id===selectedId&&controllable()?'selected':''} ${unit.id===inspectId?'inspect':''} ${unit.hp<=0?'dead':''}`;
      const status=unit.hp<=0?'已倒下':unit.acted?'已行动':game.activeActor===unit.id?`剩 ${unit.ap} 费`:'待行动';
      button.setAttribute('aria-label',`${sideName(side)}${unit.name}，生命${unit.hp}/${unit.maxHp}，${status}${side==='enemy'?'，查看技能':''}`);
      const states=statusLabels(unit).join(' · ');
      button.innerHTML=`<span class="unit-card-icon">${svg(unit.role)}</span><div class="unit-card-info"><div class="unit-card-top"><strong>${unit.name}</strong><small>${status}</small></div><div class="unit-card-health"><i style="width:${unit.hp/unit.maxHp*100}%"></i></div><div class="unit-card-foot"><span class="hp-label">${unit.hp}/${unit.maxHp}</span>${states?`<span class="mini-status">${states}</span>`:''}</div></div>`;
      button.addEventListener('click',()=>chooseUnit(unit.id));roster.append(button);
    }
  }
  const inspect=unitById(inspectId),panel=$('enemy-inspect');panel.hidden=!inspect;
  if (inspect) panel.innerHTML=`<header><strong>敌方${inspect.name} · 技能与冷却</strong><button id="close-inspect" class="text-button">收起</button></header>${ROLES[inspect.role].skills.map(id=>{const skill=SKILLS[id],ready=inspect.cooldowns[id]||0;return `<div class="inspect-skill"><strong>${skill.name}<small>${skill.cost} 费 · ${ready>game.round?'剩 '+(ready-game.round)+' 轮':skill.cooldown?'CD '+skill.cooldown+' 轮':'无冷却'}</small></strong><p>${escapeHTML(shortDescription(skill))}</p></div>`;}).join('')}`;
  if (inspect) $('close-inspect').addEventListener('click',()=>{inspectId=null;renderRosters();});
}
function renderLog() {
  $('battle-log').innerHTML=game.log.slice(-35).reverse().map(entry=>`<div class="log-entry ${/^第\d+轮/.test(entry)?'round-log':entry.includes('倒下')?'kill-log':''}">${escapeHTML(entry)}</div>`).join('');
  $('log-count').textContent=`${game.log.length} 条`;
}
function renderCoach() {
  const actor=unitById(game.activeActor); let title,text;
  if (game.winner) {title='费用怎么花，决定这次交换。';text='回看减伤、爆发与持续伤害的使用时机。';}
  else if (actor?.side==='player') {title=`${actor.name}还剩 ${actor.ap} 费。`;text='可以继续施放，也可以结束行动。费用仅属于这名角色，不带到下一次。';}
  else if (game.mode==='joint') {title=`铁衣 ${SKILLS.ironwall.cost} 费＋重击 ${SKILLS.heavy.cost} 费。`;text=`用减伤配合爆发，或用战意让下一击多 ${SKILLS.rally.power} 伤害；也可以连续使用 ${Math.floor(ACTION_POINTS/SKILLS.strike.cost)} 次斩击。`;}
  else {title=`一人 ${ACTION_POINTS} 费，连续出招。`;text=`用 ${Math.floor(ACTION_POINTS/SKILLS.strike.cost)} 次 ${SKILLS.strike.cost} 费技能，或用 ${SKILLS.heavy.cost} 费爆发配 ${ACTION_POINTS-SKILLS.heavy.cost} 费补刀、保护。费用用完后交棒。`;}
  $('coach-title').textContent=title;$('coach-text').textContent=text;
}
function renderRules() {
  $('rules-intro').textContent=`每次只控制一名角色。此人获得${ACTION_POINTS}费，技能用统一的费用和冷却表示。可以使用多个技能，费用耗尽或主动结束后，轮到对手选择一人。`;
  $('rules-budget-title').textContent=`一人的${ACTION_POINTS}费`;
  $('rules-cost-title').textContent=`${Math.floor(ACTION_POINTS/SKILLS.strike.cost)}次${SKILLS.strike.cost}费，或${SKILLS.heavy.cost}＋${ACTION_POINTS-SKILLS.heavy.cost}`;
  $('rules-cost-copy').textContent=`斩击、蚀灵、治疗等消耗${SKILLS.strike.cost}费；重击消耗${SKILLS.heavy.cost}费、造成${SKILLS.heavy.power}伤害，炎爆消耗${SKILLS.burst.cost}费、造成${SKILLS.burst.power}伤害。可以连续出招，也可以爆发后补刀或保护。每招按自己的冷却恢复；归元${SKILLS.clarity.cost}费，仅被封招时可用。`;
  $('rules-movement-copy').textContent=`第一招前可免费沿通路移动最多${MOVE_RANGE}格。点选落点后可取消；确认移动会立即改变位置，并开启、锁定此人的本次行动。确认后不能撤销或再次移动，剩余费用可用于施放技能，也可以直接结束行动。`;
  $('rules-protection-copy').textContent=`铁衣减伤${SKILLS.ironwall.power}%，护持减伤${SKILLS.guard.power}%，取较高者，持续到施法者下次行动开始。灵盾吸收${SKILLS.barrier.power}伤害，余量保留至下轮末。战意使本人本次行动的下一击增加${SKILLS.rally.power}伤害。`;
  $('rules-control-copy').textContent=`封招使目标下一次行动少1费，归元解封并返还本次被扣的费用。净化清除封招、减疗与蚀灵，并恢复${SKILLS.cleanse.power}生命。治疗恢复${SKILLS.heal.power}生命；急救恢复${SKILLS.firstaid.power}生命，冷却${SKILLS.firstaid.cooldown}轮。`;
  $('rules-dot-copy').textContent=`蚀灵命中${SKILLS.bolt.power}点，再在${SKILLS.bolt.dotTicks}次轮末各造成${SKILLS.bolt.dotPower}点伤害。重复施加刷新，不叠层；跳伤受减伤与护盾影响，可以净化。炎爆用于集中爆发。`;
  $('rules-range-copy').textContent=`E2与E6是石柱，阻挡移动和视线。远程、治疗与援护射程${SKILLS.bolt.range}格。实线表示医师可以治疗的位置，断援时可以后撤或让医师靠近。`;
  $('rules-finale-copy').textContent=`击倒全部对手获胜。从第5轮开始，直接攻击每轮增加“2×技能费用”点伤害。第${game.maxRounds}轮末按存活人数和队伍生命比例决胜。`;
}
function renderDialogs() {
  if (animationBusy||!game.winner||endShown) return;
  endShown=true;clearTimeout(aiTimer);$('result-icon').innerHTML=svg(game.winner==='player'?'trophy':'vanguard');
  $('result-title').textContent=game.winner==='player'?'这一局，你赢了。':game.winner==='enemy'?'这一局，对手赢了。':'双方平分秋色。';
  const survivors=game.units.filter(unit=>unit.side==='player'&&unit.hp>0).length;
  $('result-subtitle').textContent=`交锋持续 ${game.round} 轮，我方 ${survivors} 人仍在场。`;
  $('result-stats').innerHTML=`<div class="stat-box"><strong>${stats.skills}</strong><span>施放技能</span></div><div class="stat-box"><strong>${stats.dotDamage}</strong><span>持续伤害</span></div><div class="stat-box"><strong>${stats.saved}</strong><span>减免与吸收</span></div>`;
  $('result-lesson').textContent=`本局造成 ${stats.dealt} 总伤害，使用 ${stats.spent} 费。试试 ${Math.floor(ACTION_POINTS/SKILLS.strike.cost)} 次 ${SKILLS.strike.cost} 费连招，或用 ${SKILLS.heavy.cost} 费爆发配 ${ACTION_POINTS-SKILLS.heavy.cost} 费补刀、保护；净化可以解除持续伤害。`;
  $('end-dialog').showModal();
}

function mobileSkillBrief(skill) {
  const power=skill.power+(skill.type==='attack'?Math.max(0,game.round-4)*2*skill.cost:0);
  return ({bolt:`${power}＋${skill.dotPower}×${skill.dotTicks}跳`,breach:`${power} · 推1 · 减疗`,seal:`${power} · 扣1费`,cleanse:`${skill.power}＋净化`,ironwall:`减伤${skill.power}%`,rally:`下一击＋${skill.power}`,barrier:`护盾${skill.power}`,clarity:'解封 · 返1费',guard:`减伤${skill.power}%`,firstaid:`治疗${skill.power}`})[skill.id] || (skill.type==='heal'?`治疗${skill.power}`:`伤害${power}`);
}
function mobileUnitStatus(unit) {
  if(!unit)return '';
  const status=unit.statuses;
  return [`${unit.hp}/${unit.maxHp}`,status.burning?`蚀灵${status.burning.power}×${status.burning.ticks}跳`:'',status.guarded?`护持${SKILLS.guard.power}%`:status.ironwall?`铁衣${SKILLS.ironwall.power}%`:'',status.barrier>0?`盾${status.barrier}`:'',status.sealed?'封招−1费':'',status.breached===game.round?'减疗':'',status.rallied?`下击＋${SKILLS.rally.power}`:''].filter(Boolean).join(' · ');
}
function renderMobileControls() {
  const unit=plannedUnit(selectedId)||unitById(selectedId),action=unit?getActionState(game,unit.id):{points:0,active:false,canMove:false},canAct=selectable(unit),skill=SKILLS[selectedSkill],target=plannedUnit(targetId);
  const summary=$('mobile-selection-summary'),primary=$('mobile-primary-button'),move=$('mobile-move-button'),end=$('mobile-end-button');
  let heading='',detail='',valid=false,invalid=false;
  const viewed=animationBusy?unitById(currentAction?.targetId)||unitById(currentAction?.actorId)||unit:target||unit;
  if(animationBusy){heading=currentAction?.title||'招式结算中';detail=viewed?mobileUnitStatus(viewed):currentAction?.subtitle||'请稍候';}
  else if(game.winner){heading='对局结束';detail='队伍、战报与设置仍可查看';}
  else if(game.side==='enemy'){heading='对手行动中';detail=viewed?`${viewed.name} · ${mobileUnitStatus(viewed)}`:'观察对手的招式';}
  else if(pendingMove&&unit){
    const preview=getPositionPreview(planningGame,unit.id,pendingMove.x,pendingMove.y);
    heading=`移动至 ${coordinate(pendingMove)}？${preview.supported||unit.role==='healer'?' · 治疗可达':' · 断援'}`;detail=mobileUnitStatus(unit);valid=true;
  }else if(skill&&unit){
    const targets=getTargets(planningGame,unit.id,skill.id);
    if(target){
      const transaction=previewAction(game,intentFor());valid=transaction.ok;invalid=!transaction.ok;
      const actual=previewSkill(planningGame,unit.id,skill.id,target.id);
      const effect=skill.type==='attack'?`即刻${actual.amount}${actual.dot?`＋轮末${actual.dot.power}×${actual.dot.ticks}`:''}`:skill.type==='heal'||skill.id==='firstaid'?`治疗${actual.amount}`:effectLabels[skill.id]||skill.name;
      heading=transaction.ok?`${skill.name} · ${target.side==='enemy'?'敌':''}${target.name} · ${effect}`:transaction.error;
      detail=mobileUnitStatus(target);
    }else{heading=`${skill.name} ${skill.cost}费 · ${targets.length?'点击高亮目标':'当前无合法目标'}`;detail=mobileUnitStatus(unit);}
  }else if(unit){heading=action.active?`${unit.name} · ${coordinate(unit)} · 剩 ${action.points} 费`:moving?'点选落点，或直接选技能':`${unit.name} · 选择技能`;detail=mobileUnitStatus(unit);}
  else{heading='等待下一次行动';detail=`每人每轮一次，个人独立${ACTION_POINTS}费`;}
  summary.classList.toggle('invalid',invalid);summary.innerHTML=`<strong>${escapeHTML(heading)}</strong><span>${escapeHTML(detail)}</span>`;
  primary.disabled=!canAct||!valid;primary.textContent=animationBusy?'结算中':game.side==='enemy'?'对手行动':pendingMove?'确认移动':skill?target?`施放 ${skill.name} · ${skill.cost}费`:'点选目标':'选择技能';
  move.disabled=!canAct||(!pendingMove&&!action.canMove);move.textContent=pendingMove?'取消落点':action.active&&game.moved?'已移动':'移动';
  end.disabled=!canAct||!!pendingMove;end.textContent=action.active?`结束 · ${action.points}费`:'结束';
  $('mobile-clear-selection').hidden=!skill||animationBusy;$('mobile-clear-selection').disabled=!canAct;
  $('mobile-skill-info').disabled=!unit||animationBusy;
  $('mobile-round-hint').textContent=game.mode==='joint'?'费用练习':game.mode==='standard'?'完整对局':'引导对局';
  for(const id of ['mobile-team-button','mobile-log-button','mobile-menu-button']) $(id).disabled=animationBusy;
  $('mobile-speed-button').textContent=animationSpeed===1?'动画：标准':'动画：快速';
  $('mobile-sound-button').textContent='音效：'+(soundEnabled?'开':'关');
  $('mobile-links-button').textContent=showLinks?'治疗连线：开':'治疗连线：关';
  document.querySelectorAll('[data-mobile-mode]').forEach(button=>{button.classList.toggle('active',button.dataset.mobileMode===game.mode);button.setAttribute('aria-pressed',String(button.dataset.mobileMode===game.mode));});
}
function mobileSkillInfo(unit,skillId) {
  const skill=SKILLS[skillId],ready=unit.cooldowns[skillId]||0,availability=getSkillState(game,unit.id,skillId);
  return `<div class="mobile-info-skill"><strong>${skill.name}<small>${skill.cost}费 · ${ready>game.round?'剩'+(ready-game.round)+'轮':skill.cooldown?'CD'+skill.cooldown+'轮':'无冷却'}</small></strong><p>${escapeHTML(skill.description)}</p>${unit.side===game.side&&!availability.ready?`<p class="skill-unavailable">${escapeHTML(availability.reason)}</p>`:''}</div>`;
}
function openMobileInfo(kind,id) {
  if(animationBusy)return;
  clearTimeout(aiTimer);
  const dialog=$('mobile-info-dialog'),content=$('mobile-info-content');
  if(kind==='log'){$('mobile-info-title').textContent='交锋记录';content.innerHTML=game.log.slice(-50).reverse().map(line=>`<div class="log-entry">${escapeHTML(line)}</div>`).join('');}
  else if(kind==='skill'){
    const actor=unitById(selectedId);if(!actor)return;
    $('mobile-info-title').textContent=selectedSkill?`${actor.name} · ${SKILLS[selectedSkill].name}`:`${actor.name} · 技能说明`;
    content.innerHTML=`<p class="mobile-info-status">${escapeHTML(mobileUnitStatus(actor))}</p>`+(selectedSkill?[selectedSkill]:ROLES[actor.role].skills).map(skillId=>mobileSkillInfo(actor,skillId)).join('');
  }else{
    const units=kind==='unit'?game.units.filter(unit=>unit.id===id):game.units;
    $('mobile-info-title').textContent=kind==='unit'?`${sideName(units[0].side)}${units[0].name}`:'双方队伍';
    content.innerHTML=units.map(unit=>`<section class="mobile-unit-info"><strong>${sideName(unit.side)}${unit.name}<small>${unit.hp<=0?'已倒下':unit.acted?'已行动':game.activeActor===unit.id?'剩'+unit.ap+'费':'待行动'}</small></strong><p>${escapeHTML(mobileUnitStatus(unit))}</p>${kind==='unit'?ROLES[unit.role].skills.map(skillId=>mobileSkillInfo(unit,skillId)).join(''):`<details><summary>技能与冷却</summary>${ROLES[unit.role].skills.map(skillId=>mobileSkillInfo(unit,skillId)).join('')}</details>`}</section>`).join('');
  }
  if(!dialog.open)dialog.showModal();
}
function showMobileMenu(){if(animationBusy)return;clearTimeout(aiTimer);renderMobileControls();$('mobile-menu-dialog').showModal();}
function mobileMove(){
  if(!selectable(unitById(selectedId)))return;
  if(pendingMove){pendingMove=null;hoverPosition=null;moving=true;render();return;}
  if(!getActionState(game,selectedId).canMove)return;
  clearChoice();moving=true;beep();render();
}
$('mobile-move-button').addEventListener('click',mobileMove);
$('mobile-primary-button').addEventListener('click',()=>{if(pendingMove)commitMove();else commitSkill();});
$('mobile-end-button').addEventListener('click',()=>{if(!pendingMove)finishAction();});
$('mobile-clear-selection').addEventListener('click',()=>{if(!controllable())return;clearChoice();moving=getActionState(game,selectedId).canMove;render();});
$('mobile-skill-info').addEventListener('click',()=>openMobileInfo('skill'));
$('mobile-team-button').addEventListener('click',()=>openMobileInfo('teams'));
$('mobile-log-button').addEventListener('click',()=>openMobileInfo('log'));
$('mobile-menu-button').addEventListener('click',showMobileMenu);
$('mobile-speed-button').addEventListener('click',()=>{$('motion-speed-button').click();renderMobileControls();});
$('mobile-sound-button').addEventListener('click',()=>{$('sound-button').click();renderMobileControls();});
$('mobile-links-button').addEventListener('click',()=>{$('links-button').click();renderMobileControls();});
$('mobile-rules-button').addEventListener('click',()=>{$('mobile-menu-dialog').close();clearTimeout(aiTimer);$('rules-dialog').showModal();});
$('mobile-restart-button').addEventListener('click',()=>{$('mobile-menu-dialog').close();reset();});
document.querySelectorAll('[data-mobile-mode]').forEach(button=>button.addEventListener('click',()=>{$('mobile-menu-dialog').close();reset(button.dataset.mobileMode);}));
document.querySelectorAll('[data-close-dialog]').forEach(button=>button.addEventListener('click',()=>$(button.dataset.closeDialog).close()));
for(const id of ['mobile-menu-dialog','mobile-info-dialog'])$(id).addEventListener('close',scheduleAI);
compactViewport.addEventListener('change',()=>{render();renderConnections();});

for(const mode of ['guided','joint','standard']) $('mode-'+mode).addEventListener('click',()=>reset(mode));
$('restart-button').addEventListener('click',()=>reset());
$('rules-button').addEventListener('click',()=>{clearTimeout(aiTimer);$('rules-dialog').showModal();});
$('close-rules').addEventListener('click',()=>$('rules-dialog').close());$('rules-dialog').addEventListener('close',scheduleAI);
$('move-button').addEventListener('click',()=>{if(!selectable(unitById(selectedId))||!getActionState(game,selectedId).canMove)return;moving=!moving;clearChoice();beep();render();});
$('end-action-button').addEventListener('click',finishAction);
$('links-button').addEventListener('click',()=>{showLinks=!showLinks;$('links-button').textContent=showLinks?'治疗连线：开':'治疗连线：关';$('links-button').setAttribute('aria-pressed',String(showLinks));renderConnections();});
$('play-again').addEventListener('click',()=>reset());$('review-game').addEventListener('click',()=>$('end-dialog').close());
$('motion-speed-button').addEventListener('click',()=>{animationSpeed=animationSpeed===1?1.8:1;$('motion-speed-button').textContent=animationSpeed===1?'动画：标准':'动画：快速';$('motion-speed-button').setAttribute('aria-pressed',String(animationSpeed>1));});
$('sound-button').addEventListener('click',()=>{soundEnabled=!soundEnabled;$('sound-button').textContent='音效：'+(soundEnabled?'开':'关');$('sound-button').setAttribute('aria-pressed',String(soundEnabled));beep();});
document.addEventListener('keydown',event=>{
  if(animationBusy||modalOpen())return;
  if(event.key==='Escape'){clearChoice();moving=false;render();}
  if(/^[1-5]$/.test(event.key)&&controllable()){const unit=unitById(selectedId);if(unit)chooseSkill(ROLES[unit.role].skills[Number(event.key)-1]);}
});
new ResizeObserver(renderConnections).observe($('board'));
renderRules();render();announceOpening();

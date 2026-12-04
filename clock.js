import {
  CLOCK_ROLES, CLOCK_SKILLS,
  createClockGame, getClockActionState, getClockSkillState, getClockMoves, getClockMoveRange,
  getClockTargets, previewClockSkill, executeClockMove, executeClockAction,
  waitClockActor, aiClockStep, getClockTimeline,
  XINFA_ROLES, XINFA_ORDER, DEFAULT_LINEUP, getClockFields,
  getClockGroundTargets, getClockFieldCells, pointInClockField,
  matchPveTeam, isPvePlayerTurn, aiPveStep, getPveDangerCells, getPveForecast,
  getClockBoard, getClockLineOfSight, getClockSkill,
} from './clock-engine.js';
import { createCombatMotion } from './combat-motion.js';
import { walkPath } from './combat-state.js';
import { SKILL_ICONS, XINFA_ICONS, SOURCES } from './jx3box-resources.js';
import { createArenaScene, positionStatusIcons } from './arena-scene.js';
import { figurinePortrait, warmFigurinePortraits } from './figurine-portraits.js';
import { getStatusBadges } from './status-badges.js';
import { loadTalentChoices, createTalentEditor, talentInfoMarkup } from './talent-ui.js';
import { createTutorialGame, getTutorialView, validateTutorialIntent, executeTutorialIntent, stepTutorialOpponent, advanceTutorial } from './tutorial-engine.js';
import { renderTutorialUI } from './tutorial-ui.js';
import { getTutorialPlaybackPause } from './tutorial-playback.js';

const $ = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sideName = side => side === 'player' ? '我方' : side === 'enemy' ? '敌方' : '战场';
const pos = unit => String.fromCharCode(65 + unit.x) + (unit.y + 1);
const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const paths = {
  vanguard: '<path d="M16 3h5v5L11 18l-5-5zM5 12l7 7M4 20l4-4M2 22l3-3M17 4l3 3"/>',
  mage: '<path d="M12 2l3.5 6.5L22 12l-6.5 3.5L12 22l-3.5-6.5L2 12l6.5-3.5zM12 7v10M7 12h10"/>',
  healer: '<path d="M12 21C4 18 2 12 4 9c4 0 6 3 8 8 2-5 4-8 8-8 2 3 0 9-8 12zM12 17C7 12 8 5 12 2c4 3 5 10 0 15z"/>',
  guard: '<path d="M12 2l8 4v6c0 5-5 8-8 10-3-2-8-5-8-10V6zM8 12l3 3 5-6"/>',
};
const svg = name => XINFA_ICONS[name] ? '<img class="xinfa-icon" src="' + XINFA_ICONS[name] + '" alt="" draggable="false">' : '<svg viewBox="0 0 24 24" aria-hidden="true">' + (paths[name] || paths.mage) + '</svg>';
let chosenLineup = [...DEFAULT_LINEUP];
let rosterMode = 'standard';
let chosenPveRole = DEFAULT_LINEUP[0];
let pveSeed = Math.floor(Math.random() * 2147483646) + 1;
let talentChoices = loadTalentChoices();
let game = createClockGame('standard', { playerLineup: chosenLineup, enemyLineup: ['yijin','huajian','yunchang'], talentsEnabled: true, playerTalents: talentChoices });
let selectedId = game.units.find(unit => unit.side === 'player').id;
let skillId = null;
let targetId = null;
let targetPoint = null;
let pendingMove = null;
let moving = true;
let busy = false;
let tutorialPause = null;
let tutorialResume = null;
let session = 0;
let aiTimer = null;
let speed = 1;
let quickInput = true;
let toastTimer = null;
let ended = false;
const dyingIds = new Set();
let visibleLog = game.log.slice();
let stats = { skills: 0, dealt: 0, restored: 0 };
let actionHistory = [];
const motion = createCombatMotion({ board: $('board'), layer: $('motion-layer'), cue: $('combat-cue'), roundOverlay: $('round-overlay'), ribbon: $('action-ribbon'), svg, getSpeed: () => speed, profile: 'compact' });
const arenaScene = createArenaScene({ board: $('board'), shell: $('board').parentElement, onCell, getSpeed: () => speed,
  onViewChange: () => requestAnimationFrame(renderTutorialGuide) });
const talentEditor = createTalentEditor({
  getChoices: () => talentChoices,
  onSave: choices => { talentChoices = choices; renderRoster(); },
  onClose: () => showDialog('roster-dialog'),
});

const byId = id => game.units.find(unit => unit.id === id);
const skillFor = (id, unitId = selectedId) => id ? getClockSkill(game, unitId, id) || CLOCK_SKILLS[id] : null;
const unitKind = unit => unit.kind || CLOCK_ROLES[unit.role]?.kind || unit.role;
const unitReadyAt = unit => getClockActionState(game, unit.id).readyAt;
const later = at => Math.max(0, Math.ceil(at - game.tick));
const actionLabel = unit => unit.hp <= 0 ? '已倒下' : later(unitReadyAt(unit)) ? later(unitReadyAt(unit)) + (game.mode === 'pve' ? '刻后出招' : '刻后') : game.mode === 'pve' ? '可出招' : '可行动';
const timingIcon = kind => '<svg class="ui-icon" viewBox="0 0 20 20" aria-hidden="true">' + (kind === 'clock' ? '<circle cx="10" cy="10" r="7.5"/><path d="M10 5.5V10l3 2"/>' : '<path d="M16.5 7A7 7 0 1 0 17 12M16.5 3.5V7h-3.5"/>') + '</svg>';
function plainMessage(message) {
  const readable = String(message || '').replace(/^恢复\d+刻(?:，CD\d+刻)?。/, '').replace('；出招后需要队友接应。','。').replace(/T(\d+)/g, '第$1刻').replace(/再次就绪|再次行动/g, '再行动').replace(/就绪/g, '可行动').replace(/返场/g, '复活').replace(/拟移动的位置/g, '移动位置').replace(/落点/g, '位置').replace(/结算中/g, '行动中').replace('需要先施放任驰骋进入骑乘。','先用任驰骋上马。').replace('移动已经确认，请完成当前角色的一招或结束行动。','先用当前角色出招，或结束行动。');
  return game.mode === 'pve' ? readable.replace(/可再行动/g, '可再出招') : readable;
}
const hasXinfa = () => game.units.some(unit => !!XINFA_ROLES[unit.role]);
const isPve = () => game.mode === 'pve';
const tutorialView = () => game.tutorial ? getTutorialView(game) : null;
const hasDialog = () => !!document.querySelector('dialog[open]');
const controllable = () => !busy && !game.winner && (!game.tutorial || game.tutorial.phase === 'active' && ['first_turn','second_turn'].includes(game.tutorial.stage)) && (isPve() ? isPvePlayerTurn(game) : game.side === 'player');
const available = unit => !!unit && controllable() && (!isPve() || unit.id === game.controlledId) && getClockActionState(game, unit.id).ready;
const movable = unit => !!unit && controllable() && (!isPve() || unit.id === game.controlledId) && (!game.tutorial || tutorialView().canMove) && getClockActionState(game, unit.id).canMove;
const canDecide = unit => !!unit && controllable() && (!isPve() || unit.id === game.controlledId) && (isPve() ? getClockActionState(game, unit.id).decisionReady : getClockActionState(game, unit.id).ready);
function toast(text) {
  $('toast').textContent = plainMessage(text);
  $('toast').classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('visible'), 3000);
}
function clearChoice() { skillId = null; targetId = null; targetPoint = null; pendingMove = null; }
const aliveCount = side => game.units.filter(unit => unit.side === side && unit.hp > 0).length;
const chosenTarget = () => skillFor(skillId)?.target === 'ground' ? targetPoint : targetId;
const pureHot = skill => skill?.effect === 'hot' && skill.power === 0;
const hotInterval = hot => hot.every === 1 ? '每刻' : '每' + hot.every + '刻';
const hotSummary = hot => hotInterval(hot) + '治疗' + hot.power + '，共' + hot.ticks + '次';
function selectedIntent() {
  return { actorId: selectedId, skillId, ...(skillFor(skillId)?.target === 'ground' ? { targetPoint: targetPoint && {...targetPoint} } : { targetId }) };
}
function playerCommand(intent) {
  return runCommand(state => {
    if (state.tutorial) return executeTutorialIntent(state, intent);
    if (intent.type === 'move') return executeClockMove(state, intent.actorId, intent.to);
    if (intent.type === 'wait') return waitClockActor(state, intent.actorId);
    return executeClockAction(state, intent);
  });
}
function ensureSelection() {
  if (isPve() || game.tutorial) { selectedId = game.controlledId; return; }
  if (game.activeActor && byId(game.activeActor)?.side === 'player') selectedId = game.activeActor;
  else if (game.side === 'player' && !getClockActionState(game, selectedId).ready) {
    const unit = game.units.find(unit => unit.side === 'player' && getClockActionState(game, unit.id).ready);
    if (unit) selectedId = unit.id;
  }
}
function showDialog(id) { clearTimeout(aiTimer); const el = $(id); if (!el.open) el.showModal(); renderTutorialGuide(); }
function closeDialog(id) { $(id).close(); renderTutorialGuide(); scheduleAI(); }
function renderRoster() {
  const pve = rosterMode === 'pve';
  $('roster-dialog').dataset.mode = rosterMode;
  $('roster-title').textContent = pve ? '选一个心法' : '选3人';
  $('roster-grid').setAttribute('aria-label', pve ? '选择你操控的心法' : '选择三种心法');
  $('pve-roster-boss').hidden = !pve;
  $('reroll-team-button').hidden = !pve;
  $('roster-hint').textContent = pve ? '你操控1人，队友自动行动' : '';
  for (const button of document.querySelectorAll('[data-roster-mode]')) {
    button.setAttribute('aria-selected', String(button.dataset.rosterMode === rosterMode));
  }
  $('roster-grid').innerHTML = XINFA_ORDER.map(id => {
    const spec = XINFA_ROLES[id], selected = pve ? chosenPveRole === id : chosenLineup.includes(id);
    const portrait = figurinePortrait(id);
    return '<button class="roster-card' + (selected ? ' selected' : '') + '" data-xinfa="' + id + '" data-sect="' + esc(spec.sect) + '" aria-pressed="' + selected + '"><span class="roster-figurine">' + svg(id) + '<img data-portrait="' + id + '"' + (portrait ? ' src="' + portrait + '"' : ' hidden') + ' alt="" draggable="false"></span><span class="sect">' + esc(spec.sect) + ' · ' + (spec.kind === 'healer' ? '治疗' : spec.kind === 'vanguard' ? '近战' : '远程') + '</span><strong>' + esc(spec.fullName || spec.name) + '</strong><p class="short-role">' + esc(spec.description) + '</p></button>';
  }).join('');
  if (pve) {
    $('roster-slots').innerHTML = matchPveTeam(chosenPveRole, pveSeed).map((id, index) => '<div class="roster-slot filled pve-slot' + (!index ? ' controlled' : '') + '">' + svg(id) + '<strong>' + XINFA_ROLES[id].name + '</strong><small>' + (!index ? '你' : XINFA_ROLES[id].kind === 'healer' ? '治疗队友' : '队友') + '</small></div>').join('');
  } else $('roster-slots').innerHTML = Array.from({length:3}, (_, index) => {
    const id = chosenLineup[index], spec = XINFA_ROLES[id];
    return spec ? '<div class="roster-slot filled">' + svg(id) + '<strong>' + esc(spec.name) + '</strong><button data-remove-xinfa="' + id + '" aria-label="移除' + esc(spec.fullName || spec.name) + '">×</button></div>' : '<div class="roster-slot empty" aria-label="空位"><span aria-hidden="true">＋</span></div>';
  }).join('');
  $('roster-note').textContent = '';
  $('configure-talents-button').disabled = !pve && chosenLineup.length === 0;
  $('start-match-button').disabled = !pve && chosenLineup.length !== 3;
  $('start-match-button').textContent = pve ? '挑战岑伤' : chosenLineup.length === 3 ? '开始战斗' : '还差' + (3 - chosenLineup.length) + '人';
}
function openRoster(mode = rosterMode) {
  rosterMode = mode === 'pve' ? 'pve' : 'standard';
  session++; cancelTutorialPause(); clearTimeout(aiTimer); motion.cancel(); arenaScene?.cancel(); busy = false; dyingIds.clear(); clearChoice();
  for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
  renderRoster(); showDialog('roster-dialog');
}
function startMatch() {
  if (rosterMode === 'pve') { reset('pve', { playerRole: chosenPveRole, seed: pveSeed }); return; }
  if (chosenLineup.length !== 3) return;
  const opponents = [['yijin','huajian','yunchang'], ['taixu','bingxin','lijing'], ['aoxue','zixia','yunchang'], ['yijin','bingxin','lijing']];
  const enemyLineup = opponents[Math.floor(Math.random() * opponents.length)];
  reset('standard', {playerLineup:[...chosenLineup], enemyLineup});
}
function skillSummary(skill) {
  if (isPve() && skill.id === 'shared_nieyun') return '位移' + skill.range + '格 · 脱玄冥锁';
  if (skill.summary) return skill.summary;
  if (skill.id === 'bolt') return '伤害' + skill.power + ' · 持续' + (skill.dotPower || 12) + '×2';
  if (skill.id === 'seal') return '伤害' + skill.power + ' · 封招';
  if (skill.id === 'breach') return '伤害' + skill.power + ' · 推退减疗';
  if (skill.id === 'guard' || skill.id === 'ironwall') return '减伤' + skill.power + '% · 4刻';
  if (skill.id === 'barrier') return skill.power + '点吸收盾';
  if (skill.id === 'rally') return '下一击 +' + skill.power;
  if (skill.id === 'clarity') return '解除自身负面';
  if (skill.id === 'cleanse') return '净化 · 治疗' + skill.power;
  if (skill.type === 'heal' || skill.id === 'firstaid') return '治疗 ' + skill.power;
  return '伤害 ' + skill.power;
}
function compactSkillSummary(skill) {
  if (isPve() && skill.id === 'shared_nieyun') return '移' + skill.range + '格 · 脱锁';
  const effect = skill.effect;
  if (effect === 'dot') return '伤' + skill.power + '＋' + skill.dotPower + '×' + skill.dotTicks;
  if (effect === 'detonate') return skill.amplifyDotsRefreshTicks ? '毒伤×' + skill.amplifyDotsRatio + '·续' + skill.amplifyDotsRefreshTicks + '跳' : skill.amplifyDotsRatio ? '伤' + skill.power + ' · 毒伤×' + skill.amplifyDotsRatio : '伤' + skill.power + '＋剩余毒伤';
  if (effect === 'field') {
    if (skill.dispelEvery) return '每' + skill.dispelEvery + '刻驱散';
    if (skill.damageBonus && skill.reduction) return '增伤' + skill.damageBonus + '·减伤' + skill.reduction + '%';
    if (skill.breaksControl) return '解免控·减' + skill.reduction + '%';
    return skill.immune ? '免控·减' + skill.reduction + '%' : (skill.damageBonus ? '增伤' + skill.damageBonus : '减伤' + skill.reduction + '%') + '·' + skill.duration + '刻';
  }
  if (effect === 'explode') return '群伤' + skill.power + '·晕' + skill.stun + '刻';
  if (effect === 'mount') return '骑乘' + skill.duration + '刻 · ' + skill.moveRange + '格';
  if (effect === 'charge') return '突进' + skill.power + ' · 标记';
  if (effect === 'chargeFinish') return '伤害' + skill.power + '＋' + skill.bonus;
  if (effect === 'knockback') return '伤' + skill.power + ' · 推' + skill.pushDistance + '格';
  if (effect === 'retreat') return (skill.breaksControl ? '解控 · 移' : '轻功移') + skill.range + '格';
  if (effect === 'pull') return '拉近' + skill.pullDistance + '格';
  if (effect === 'dispel') return '驱散1个保护';
  if (effect === 'block') return '挡1击 · ' + skill.duration + '刻';
  if (effect === 'balance') return '平衡血量＋' + skill.power;
  if (effect === 'cleanse') return '净化＋治疗' + skill.power;
  if (effect === 'hot') return skill.power ? '治疗' + skill.power + '＋' + skill.hotPower + '×' + skill.hotTicks : '每刻＋' + skill.hotPower + ' · ' + skill.hotTicks + '次';
  if (effect === 'guard') return '减伤' + skill.power + '% · ' + skill.duration + '刻';
  if (effect === 'healGuard') return '治疗' + skill.power + ' · 减伤';
  if (effect === 'evasion') return '解控·免控·减伤';
  if (effect === 'reflect') return '反弹' + skill.reflect + '% · 减伤';
  if (effect === 'seal') return '伤害' + skill.power + ' · 封招';
  if (effect === 'antiheal') return '伤害' + skill.power + ' · 禁疗';
  return skillSummary(skill);
}
function skillDescription(skill) {
  const description = isPve() ? skill.description.replace(/再次行动/g, '再次出招').replace(/可再行动/g, '可再出招') : skill.description;
  return description + (isPve() && skill.id === 'shared_nieyun' && !description.includes('玄冥锁') ? '\n可以挣脱岑伤的玄冥锁。' : '');
}
function displacementPreview(spec) {
  if (!spec || !skillId) return null;
  if (spec.effect === 'retreat' && targetPoint) return previewClockSkill(game, selectedId, skillId, targetPoint);
  return ['knockback', 'pull'].includes(spec.effect) && targetId ? previewClockSkill(game, selectedId, skillId, targetId) : null;
}
function groundSummary(skill, preview) {
  if (skill.effect === 'retreat') return preview?.ok ? (preview.retreatTo.x === byId(selectedId).x && preview.retreatTo.y === byId(selectedId).y ? '原地解控' : (skill.breaksControl ? '脱身至' : '轻功至') + pos(preview.retreatTo)) : '点高亮空地移动';
  if (!preview?.ok) return '点地块选择气场位置';
  if (skill.dispelEvery) return '敌方' + preview.affectedIds.length + '人 · 驱散' + preview.dispels.length + '人 · 每' + skill.dispelEvery + '刻';
  if (skill.breaksControl) return '解控' + preview.clearedControls.length + '人 · 免控保护' + preview.affectedIds.length + '人';
  return '覆盖' + preview.fieldCells.length + '格 · 我方' + preview.affectedIds.length + '人';
}
function explosionSummary(preview, compact = false) {
  const count = preview.fields?.length ?? preview.fieldIds?.length ?? 0;
  const hits = preview.hits?.length || 0;
  if (!hits) return '清除脚下' + count + '场' + (compact ? '' : ' · 无敌人受伤');
  return '引爆' + count + '场 · ' + hits + '人' + (compact ? '' : ' · 共' + preview.amount + '伤');
}
function fieldDescription(field) {
  const effects = [];
  if (field.dispelEvery) {
    effects.push('场内' + sideName(field.side === 'player' ? 'enemy' : 'player') + '每人每' + field.dispelEvery + '刻失去1个防护');
    if (Number.isFinite(field.nextDispelAt)) effects.push(field.nextDispelAt >= field.expiresAt ? '到期前不再触发' : later(field.nextDispelAt) ? later(field.nextDispelAt) + '刻后驱散' : '本刻驱散');
  } else {
    effects.push('只对' + sideName(field.side) + '生效');
    if (field.damageBonus) effects.push('直接伤害+' + field.damageBonus);
    if (field.reduction) effects.push('减伤' + field.reduction + '%');
    if (field.immune) effects.push('免疫眩晕和封招');
    if (field.displacementImmune) effects.push('免疫击退和牵引');
    else if (field.immune) effects.push('不免疫击退和牵引');
  }
  return sideName(field.side) + field.name + '，' + [...effects, '剩' + later(field.expiresAt) + '刻'].join('，');
}
function renderHeader() {
  const lesson = game.mode === 'tempo';
  const pve = isPve(), boss = pve ? byId(game.pve.bossId) : null;
  $('clock-app').dataset.mode = game.mode;
  $('clock-app').dataset.tutorial = String(!!game.tutorial);
  $('clock-app').dataset.lineup = hasXinfa() ? 'xinfa' : 'legacy';
  $('mode-name').textContent = lesson ? '练习' : '';
  $('goal-note').textContent = game.tutorial ? '新手教程' : pve ? '九老洞' : lesson ? '先击倒先锋' : '击倒敌方输出';
  $('tick-value').textContent = '第' + Math.floor(game.tick) + '刻';
  for (const side of ['player','enemy']) {
    $(side + '-score').textContent = pve && side === 'enemy' ? Math.ceil(boss.hp / boss.maxHp * 100) + '%' : aliveCount(side) + '人';
    const team = document.querySelector('.score-team.' + side);
    team?.style.setProperty('--score', (pve && side === 'enemy' ? boss.hp / boss.maxHp : aliveCount(side) / 3) * 100 + '%');
    team?.setAttribute('aria-label', pve && side === 'enemy' ? '岑伤生命' + boss.hp + '/' + boss.maxHp : sideName(side) + '存活' + aliveCount(side) + '人');
  }
  $('enemy-team-name').textContent = pve ? '岑伤' : '敌方';
  $('timeline').setAttribute('aria-label', game.tutorial ? '双方行动顺序' : '行动顺序');
  renderPveIntent();
  $('score-note').textContent = '';
  $('score-note').hidden = true;
  if ($('zone-caption')) $('zone-caption').textContent = '';
  $('turn-label').textContent = game.winner ? '对局结束' : tutorialPause ? tutorialPause.remaining ? '你正在恢复' : '你已恢复' : pve ? isPvePlayerTurn(game) ? '你的行动' : game.side === 'enemy' ? '岑伤行动' : '队友行动' : game.side === 'player' ? '你的行动' : '对手行动';
  $('turn-label').dataset.side = game.side;
  const preview = skillId ? getClockSkillState(game, selectedId, skillId) : null;
  const forecasting = preview?.ready && available(byId(selectedId));
  const targetPreview = forecasting && chosenTarget() ? previewClockSkill(game, selectedId, skillId, chosenTarget()) : null;
  const projectedReadyAt = targetPreview?.ok ? targetPreview.nextReadyAt : preview?.nextReadyAt;
  const knockedOut = targetPreview?.ok && skillFor(skillId).type === 'attack' && targetPreview.amount >= byId(targetId)?.hp ? targetId : null;
  const timeline = getClockTimeline(game).map((unit, index) => ({ ...unit, index, projected: forecasting && unit.id === selectedId,
    projectedOut: unit.id === knockedOut, displayAt: unit.id === knockedOut ? Infinity : forecasting && unit.id === selectedId ? projectedReadyAt : unit.at }));
  timeline.sort((a, b) => a.displayAt - b.displayAt || a.index - b.index);
  $('timeline-title').textContent = forecasting ? '出招后' : '行动顺序';
  $('timeline-note').textContent = '';
  const groups = new Map();
  for (const unit of timeline) {
    const at = Math.max(game.tick,unit.displayAt);
    if (!groups.has(at)) groups.set(at,[]);
    groups.get(at).push(unit);
  }
  $('timeline').innerHTML = [...groups].map(([at,units]) => {
    const groupLabel = !Number.isFinite(at) ? '击倒' : at <= game.tick ? '现在' : later(at) + '刻后';
    return '<div class="timeline-group" data-delay="' + (Number.isFinite(at) ? later(at) : 'out') + '" style="--count:' + units.length + '"><span class="timeline-group-time">' + groupLabel + '</span><div class="timeline-group-units">' + units.map(unit => {
      const ready = unit.hp > 0 && unit.displayAt <= game.tick;
      return '<button class="timeline-unit ' + unit.side + (ready ? ' ready' : '') + (unit.id === selectedId ? ' selected' : '') + (unit.projected ? ' projected' : '') + (unit.projectedOut ? ' projected-out' : '') + (unit.hp <= 0 ? ' dead' : '') + '" data-unit="' + unit.id + '" aria-label="' + sideName(unit.side) + unit.name + '，' + (unit.projectedOut ? '预计击倒' : unit.hp <= 0 ? '已倒下' : ready ? '现在可行动' : (unit.projected ? '出招后，' : '') + later(at) + '刻后行动') + '">' + svg(unit.role) + '<span class="timeline-name">' + unit.name + '</span></button>';
    }).join('') + '</div></div>';
  }).join('');
}
function renderPveIntent() {
  const panel = $('pve-intent');
  panel.hidden = !isPve();
  if (!isPve()) return;
  const cast = game.pve.wave || game.pve.cast;
  const wave = game.pve.wave;
  const newMoon = game.pve.vulnerableUntil > game.tick;
  const forecast = game.winner ? [] : getPveForecast(game);
  const upcomingLock = forecast.find(next => next.kind === 'lock');
  const next = forecast[0];
  const followup = cast?.followup;
  panel.dataset.kind = cast?.kind || (newMoon ? 'newmoon' : 'idle');
  $('pve-intent-name').textContent = game.winner ? '战斗结束' : cast?.name || (newMoon ? '新月' : '岑伤');
  $('pve-intent-time').textContent = game.winner ? '' : wave ? '扩散 ' + wave.index + '/' + wave.count : cast ? later(cast.resolveAt) + (cast.kind === 'safe' ? '刻后扩散' : '刻后') : newMoon ? '剩' + later(game.pve.vulnerableUntil) + '刻' : '';
  const hint = wave ? '圆环扩散中，留在安全区'
    : cast?.kind === 'spread' && followup ? '先分散，随后集合'
    : cast?.kind === 'ground' ? '离开红格'
    : cast?.kind === 'lock' ? '用蹑云脱锁，离开红圈'
    : cast?.kind === 'stack' ? '至少' + cast.requiredCount + '人集合 · 已到' + cast.stackCount + '人'
    : cast?.kind === 'safe' ? '进入青绿安全区'
    : cast?.hint || (newMoon ? '伤害提高50%，抓紧输出' : '每刻走位，首领按时出招');
  $('pve-intent-hint').textContent = game.winner ? game.winner === 'player' ? '已击败岑伤' : '本次挑战结束' : hint;
  const nextLabel = game.winner ? '' : followup ? '虚线圈 · 第' + followup.resolveAt + '刻分摊'
    : upcomingLock ? (upcomingLock.startsAt <= game.tick ? '本刻' : '第' + upcomingLock.startsAt + '刻') + '玄冥锁 · 留蹑云'
    : next ? (next.startsAt <= game.tick ? '本刻：' : '第' + next.startsAt + '刻：') + next.name : '';
  $('pve-intent-next').textContent = nextLabel;
  $('pve-intent-next').hidden = !nextLabel;
  $('pve-intent-next').dataset.kind = followup ? 'stack' : upcomingLock ? 'lock' : next?.kind || '';
}
function fieldOutlinePath(field) {
  // Only the outline is circular; the engine still determines covered tiles.
  const x = field.x + .5, y = field.y + .5, radius = field.radius + .5;
  return 'M' + (x - radius) + ',' + y
    + 'A' + radius + ',' + radius + ' 0 1 0 ' + (x + radius) + ',' + y
    + 'A' + radius + ',' + radius + ' 0 1 0 ' + (x - radius) + ',' + y + 'Z';
}
function fieldLayerMarkup(fields, previewField) {
  const BOARD = getClockBoard(game);
  const outlines = fields.map(field => ({ path: fieldOutlinePath(field), style: field.side }));
  if (previewField) outlines.push({ path: fieldOutlinePath(previewField), style: 'preview' });
  if (!outlines.length) return '';
  // Draw all underlays first so one field cannot erase another field's boundary.
  return '<svg class="field-layer" viewBox="0 0 ' + BOARD.width + ' ' + BOARD.height + '" preserveAspectRatio="none" style="overflow:hidden" aria-hidden="true" focusable="false">'
    + outlines.map(({path}) => '<path class="field-outline-shadow" d="' + path + '"/>').join('')
    + outlines.map(({path,style}) => '<path class="field-outline ' + style + '" d="' + path + '"/>').join('') + '</svg>';
}
function futureAreaMarkup(followup) {
  if (!followup?.safeCells?.length) return '';
  const BOARD = getClockBoard(game), cells = followup.safeCells;
  const occupied = new Set(cells.map(point => point.x + ',' + point.y));
  const segments = [];
  for (const {x,y} of cells) {
    if (!occupied.has((x - 1) + ',' + y)) segments.push('M' + x + ',' + y + 'v1');
    if (!occupied.has((x + 1) + ',' + y)) segments.push('M' + (x + 1) + ',' + y + 'v1');
    if (!occupied.has(x + ',' + (y - 1))) segments.push('M' + x + ',' + y + 'h1');
    if (!occupied.has(x + ',' + (y + 1))) segments.push('M' + x + ',' + (y + 1) + 'h1');
  }
  return '<svg class="field-layer pve-future-layer" viewBox="0 0 ' + BOARD.width + ' ' + BOARD.height + '" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path class="pve-future-outline" d="' + segments.join('') + '"/></svg>';
}
function statusIconMarkup(badge) {
  return '<span class="status-icon ' + badge.kind + (badge.remaining === 1 ? ' expiring' : '') + '" title="' + esc(badge.name + '：' + badge.description) + '"><img src="' + esc(badge.icon) + '" alt="" draggable="false">' + (badge.label ? '<b>' + esc(badge.label) + '</b>' : '') + '</span>';
}
function renderHeadStatuses() {
  $('status-layer').innerHTML = game.units.map(unit => {
    const badges = getStatusBadges(game, unit);
    if (!badges.length) return '';
    // Keep urgent restrictions visible even under several defensive buffs.
    // The complete list remains available in the existing character details.
    const urgent = ['stunned','noHeal','sealed','breached'].flatMap(id => badges.filter(badge => badge.id === id));
    const limit = unit.id === selectedId || unit.id === targetId ? 2 : 1;
    const visible = [...urgent, ...badges.filter(badge => !urgent.includes(badge))].slice(0,limit);
    const hidden = badges.filter(badge => !visible.includes(badge));
    const hiddenDebuff = hidden.some(badge => badge.kind === 'debuff');
    return '<button type="button" class="unit-status-icons" data-status-unit="' + unit.id + '" aria-label="' + esc(sideName(unit.side) + unit.name + '的状态：' + badges.map(b => b.name).join('、') + '。点击查看') + '">' + visible.map(statusIconMarkup).join('') + (hidden.length ? '<span class="status-icon status-more' + (hiddenDebuff ? ' has-debuff' : '') + '" title="另有' + hidden.length + '个状态' + (hiddenDebuff ? '，含负面状态' : '') + '">+' + hidden.length + '</span>' : '') + '</button>';
  }).join('');
}
function renderBoard() {
  const BOARD = getClockBoard(game);
  $('board').style.setProperty('--board-columns', BOARD.width);
  $('board').style.setProperty('--board-rows', BOARD.height);
  $('board').setAttribute('aria-label', isPve() ? '九列九行无柱副本场地' : '九列七行双柱竞技场');
  document.querySelector('.arena').setAttribute('aria-label', isPve() ? '九老洞' : '双柱竞技场');
  const selected = byId(selectedId);
  const lesson = tutorialView();
  const spec = skillFor(skillId);
  const moves = moving && movable(selected) ? getClockMoves(game, selectedId).filter(point => !lesson || validateTutorialIntent(game, { type: 'move', actorId: selectedId, to: point }).ok) : [];
  const targets = skillId && available(selected) ? getClockTargets(game, selectedId, skillId) : [];
  const groundTargets = skillId && available(selected) ? getClockGroundTargets(game, selectedId, skillId) : [];
  const fields = getClockFields(game);
  const explosion = spec?.effect === 'explode' && targets.includes(selectedId) ? previewClockSkill(game, selectedId, skillId, selectedId) : null;
  const explosionHits = new Map((explosion?.hits || []).map(hit => [hit.targetId, hit]));
  const fieldPoint = spec?.effect === 'field' && getClockSkillState(game, selectedId, skillId).ready ? (spec.target === 'ground' ? targetPoint : byId(targetId)) : null;
  const previewField = fieldPoint ? { ...fieldPoint, radius: spec.radius, side: selected.side, name: spec.name } : null;
  const previewCells = previewField ? getClockFieldCells(previewField, game) : [];
  const dangerCells = isPve() ? getPveDangerCells(game) : [];
  const safeCells = (game.pve?.wave || game.pve?.cast)?.safeCells || [];
  const followup = isPve() ? game.pve?.cast?.followup : null;
  const displacement = displacementPreview(spec);
  const displacementPath = displacement?.pushPath || displacement?.pullPath || [];
  const displacementTo = displacement?.pushTo || displacement?.pullTo || displacement?.retreatTo;
  const sameCell = (a, b) => a?.x === b.x && a?.y === b.y;
  let html = '';
  for (let y = 0; y < BOARD.height; y++) for (let x = 0; x < BOARD.width; x++) {
    const unit = game.units.find(unit => (unit.hp > 0 || dyingIds.has(unit.id)) && unit.x === x && unit.y === y);
    const pillar = BOARD.pillars.some(p => p.x === x && p.y === y);
    const reachable = !unit && moves.some(p => p.x === x && p.y === y && p.distance !== 0);
    const targetable = !!unit && targets.includes(unit.id);
    const pending = pendingMove?.x === x && pendingMove?.y === y;
    const ground = fields.filter(field => pointInClockField({x,y}, field));
    const previewed = previewCells.some(point => sameCell(point,{x,y}));
    const groundTarget = groundTargets.some(point => sameCell(point,{x,y}));
    const center = (previewField && sameCell(previewField,{x,y})) || ground.some(field => sameCell(field,{x,y}));
    const fieldTip = ground.map(fieldDescription).join('；');
    const destination = displacementTo && sameCell(displacementTo,{x,y});
    const danger = dangerCells.some(point => sameCell(point,{x,y}));
    const safe = safeCells.some(point => sameCell(point,{x,y}));
    const future = followup?.safeCells?.some(point => sameCell(point,{x,y}));
    const tutorialCell = !busy && lesson?.phase === 'active' && (moving && sameCell(lesson.highlightCells?.[0],{x,y}) || unit && unit.id === lesson.highlightTargetId && skillId);
    const cls = ['cell', tutorialCell && 'tutorial-cell', pillar && 'pillar', reachable && 'reachable', targetable && 'targetable', unit && 'occupied', pending && 'pending', unit?.id === targetId && 'selected-target', ground.some(field => field.side === 'player') && 'field-player', ground.some(field => field.side === 'enemy') && 'field-enemy', groundTarget && 'ground-target', groundTarget && spec?.effect === 'retreat' && 'retreat-target', previewed && 'field-preview', center && 'field-center', displacementPath.some(point => sameCell(point,{x,y})) && 'push-path', destination && 'push-destination'].filter(Boolean).join(' ');
    html += '<button class="' + cls + (danger ? ' pve-danger' : '') + (safe ? ' pve-safe' : '') + (future ? ' pve-future' : '') + '" data-x="' + x + '" data-y="' + y + '" data-field-tip="' + esc(fieldTip) + '" title="' + esc(fieldTip) + '" role="gridcell" aria-label="' + pos({x,y}) + (pillar ? '石柱' : unit ? ' ' + sideName(unit.side) + unit.name + ' 生命' + unit.hp + '/' + unit.maxHp : ' 空地') + (fieldTip ? ' ' + esc(fieldTip) : '') + (danger ? ' 危险区' : '') + (safe ? ' 安全区' : '') + (future ? ' 稍后集合区，第' + followup.resolveAt + '刻分摊' : '') + (previewed ? ' 气场覆盖' : '') + (groundTarget ? spec?.effect === 'retreat' ? ' 可用' + spec.name + '移动' : ' 可放置气场' : '') + (destination ? ' 位移终点' : '') + '">';
    if (reachable) html += '<span class="move-marker" aria-hidden="true"></span>';
    if (center) html += '<span class="field-origin" aria-hidden="true"></span>';
    if (pillar) html += '<span class="pillar-art" aria-hidden="true"><i></i></span>';
    else if (unit) {
      const at = unitReadyAt(unit), ready = at <= game.tick;
      const guarded = !!(unit.statuses.guarded || unit.statuses.ironwall || unit.statuses.chunni || unit.statuses.fengxiu || unit.statuses.evasion || unit.statuses.yushou || ground.some(field => field.side === unit.side && field.reduction));
      const states = ['mounted','stunned','reflecting'].filter(key => unit.statuses[key]).join(' ');
      html += '<span class="pawn ' + unit.side + ' ' + states + (unit.statuses.noHeal ? ' no-heal' : '') + (unit.id === selectedId ? ' selected' : '') + (!ready ? ' recovering' : '') + (guarded ? ' guarded' : '') + '" data-unit-id="' + unit.id + '" data-xinfa="' + unit.role + '" data-sect="' + esc(CLOCK_ROLES[unit.role]?.sect || '') + '">' + svg(unit.role) + '<span class="pawn-name">' + unit.name + '</span><span class="pawn-time" aria-label="' + actionLabel(unit) + '">' + (unit.statuses.stunned ? '眩晕' : ready ? '●' : later(at) + '刻') + '</span><span class="pawn-hpbar"><i style="width:' + (unit.hp / unit.maxHp * 100) + '%"></i></span><span class="pawn-health-number">' + unit.hp + '</span></span>';
    }
    const explosionHit = unit && explosionHits.get(unit.id);
    if (targetable || explosionHit) {
      const effect = explosionHit || explosion || previewClockSkill(game, selectedId, skillId, unit.id);
      const beneficial = spec.type !== 'attack' && spec.target !== 'enemy' && spec.effect !== 'explode' && effect.amount >= 0;
      const numeric = effect.ok && (spec.type === 'attack' || spec.type === 'heal');
      const label = explosionHit ? (effect.blockedByYu ? '御抵挡' : '−' + effect.amount) + (effect.amount >= unit.hp ? ' · 击倒' : effect.controlBlocked ? ' · 免晕' : ' · 晕' + spec.stun + '刻') : pureHot(spec) ? spec.name : spec.effect === 'dispel' ? '驱散' : spec.effect === 'pull' ? '拉' + effect.pullDistance + '格' : spec.effect === 'explode' ? explosionSummary(effect, true) : spec.effect === 'balance' ? (effect.amount >= 0 ? '+' : '−') + Math.abs(effect.amount) : numeric ? (effect.blockedByYu ? '御抵挡' : effect.blocked ? '无法治疗' : (beneficial ? '+' : '−') + effect.amount) : spec.target === 'self' ? '自己' : beneficial ? '施放' : '眩晕';
      html += '<span class="target-preview' + (beneficial ? ' beneficial' : '') + '">' + label + '</span>';
    }
    html += '<span class="cell-coordinate" aria-hidden="true">' + pos({x,y}) + '</span></button>';
  }
  $('board').innerHTML = html + fieldLayerMarkup(fields, previewField) + futureAreaMarkup(followup);
  renderHeadStatuses();
  arenaScene?.sync({ board: getClockBoard(game), units: game.units, fields, previewField, selectedId, targetId, dyingIds, pveTelegraph: game.pve?.wave || game.pve?.cast });
  renderConnections();
  $('board-note').textContent = '';
}
function renderConnections() {
  if (arenaScene?.enabled) { $('connection-layer').innerHTML = ''; return; }
  const shell = $('board').parentElement.getBoundingClientRect();
  const board = $('board');
  positionStatusIcons(board.parentElement, [...board.querySelectorAll('.pawn')].map(pawn => {
    const r = pawn.getBoundingClientRect();
    return { id: pawn.dataset.unitId, x: r.left - shell.left + r.width / 2, y: r.top - shell.top };
  }));
  const center = unit => {
    const cell = board.querySelector('[data-x="' + unit.x + '"][data-y="' + unit.y + '"]');
    if (!cell) return null;
    const r = cell.getBoundingClientRect();
    return {x:r.left - shell.left + r.width/2,y:r.top - shell.top + r.height/2};
  };
  $('connection-layer').setAttribute('viewBox', '0 0 ' + shell.width + ' ' + shell.height);
  let lines = '';
  for (const healer of game.units.filter(u => u.hp > 0 && unitKind(u) === 'healer')) {
    for (const ally of game.units.filter(u => u.hp > 0 && u.side === healer.side && u.id !== healer.id)) {
      if (dist(healer, ally) > 4 || !getClockLineOfSight(game, healer, ally)) continue;
      const a = center(healer), b = center(ally);
      if (a && b) lines += '<line x1="' + a.x + '" y1="' + a.y + '" x2="' + b.x + '" y2="' + b.y + '" class="' + healer.side + '"/>';
    }
  }
  const displacement = displacementPreview(skillFor(skillId));
  if (displacement?.ok) {
    const from = skillFor(skillId).effect === 'retreat' ? byId(selectedId) : byId(targetId);
    const to = displacement.retreatTo || displacement.pullTo || displacement.pushTo;
    if (from && to && (from.x !== to.x || from.y !== to.y)) {
      const a = center(from), b = center(to);
      if (a && b) lines += '<line x1="' + a.x + '" y1="' + a.y + '" x2="' + b.x + '" y2="' + b.y + '" class="displacement-trace"/>';
    }
  }
  $('connection-layer').innerHTML = lines;
}
function renderControls() {
  const actor = byId(selectedId);
  const role = CLOCK_ROLES[actor.role];
  const lesson = tutorialView();
  const shownSkills = lesson ? ['zixia_sixiang', 'zixia_liangyi'] : role.skills;
  const groundChoice = skillFor(skillId)?.target === 'ground';
  document.querySelector('.command-panel').classList.toggle('ground-choice', groundChoice);
  document.querySelector('.command-panel').classList.remove('quick-targets');
  $('actor-tabs').innerHTML = game.units.filter(unit => unit.side === 'player').map(unit => {
    const state = getClockActionState(game, unit.id);
    const label = isPve() ? unit.id === game.controlledId ? '你' : '队友' : '';
    const subtitle = isPve() ? label + ' · ' + unit.hp : actionLabel(unit);
    return '<button class="actor-tab' + (unit.id === selectedId ? ' selected' : '') + (state.ready ? ' ready' : ' unavailable') + '" data-unit="' + unit.id + '" aria-pressed="' + (unit.id === selectedId) + '" aria-label="' + label + unit.name + '，生命' + unit.hp + '/' + unit.maxHp + '，' + actionLabel(unit) + '"><span>' + svg(unit.role) + unit.name + '</span><span class="actor-hp" aria-hidden="true"><i style="width:' + (100 * unit.hp / unit.maxHp) + '%"></i></span><small class="actor-ready">' + subtitle + '</small></button>';
  }).join('');
  $('selected-name').textContent = actor.name;
  $('selected-state').textContent = actor.hp + '/' + actor.maxHp + ' · ' + actionLabel(actor);
  $('skill-list').dataset.count = shownSkills.length;
  const recoverVerb = isPve() ? '出招' : '行动';
  $('skill-list').innerHTML = shownSkills.map(id => {
    const skill = skillFor(id, actor.id), state = getClockSkillState(game, actor.id, id);
    const slot = id === role.burstSkill ? 'burst' : id === role.mobilitySkill ? 'mobility' : 'normal';
    const slotLabel = slot === 'burst' ? (unitKind(actor) === 'healer' ? '救急' : '爆发') : '';
    const chosenPreview = id === skillId && chosenTarget() ? previewClockSkill(game, actor.id, id, chosenTarget()) : null;
    const cost = chosenPreview?.ok ? chosenPreview.cost : state.cost ?? state.timeCost ?? skill.timeCost;
    const icon = XINFA_ROLES[actor.role] ? '<img class="skill-art" src="' + (SKILL_ICONS[skill.name] || XINFA_ICONS[actor.role]) + '" alt="" draggable="false">' : '';
    const riding = skill.effect === 'mount' && actor.statuses.mounted;
    const blocking = skill.effect === 'block' && actor.statuses.yushou;
    const summary = (slotLabel ? slotLabel + ' · ' : '') + (blocking ? '抵挡' + blocking.charges + '次直伤 · 剩' + later(blocking.expiresAt) + '刻' : skillSummary(skill));
    const detonateSummary = skill.amplifyDotsRefreshTicks ? '续毒' + skill.amplifyDotsRefreshTicks + '跳' : skill.amplifyDotsRatio ? '毒伤×' + skill.amplifyDotsRatio : '引爆＋' + skill.power;
    const compactSummary = (slotLabel ? slotLabel + ' · ' : '') + (blocking ? '挡' + blocking.charges + '击 · 余' + later(blocking.expiresAt) + '刻' : slotLabel && skill.effect === 'balance' ? '均血＋' + skill.power : slotLabel && skill.effect === 'detonate' ? detonateSummary : compactSkillSummary(skill));
    const cooldown = riding ? '剩' + later(riding.expiresAt) + '刻' : state.remaining ? '还需' + Math.ceil(state.remaining) + '刻' : skill.cooldown ? '冷却' + skill.cooldown : '无冷却';
    const cooldownTitle = riding ? '骑乘还剩' + later(riding.expiresAt) + '刻' : '技能冷却' + skill.cooldown + '刻';
    return '<button class="skill-card skill-' + slot + (id === skillId ? ' selected' : '') + (!state.ready || !controllable() ? ' unavailable' : '') + (state.remaining ? ' cooling' : '') + '" data-skill="' + id + '" data-slot="' + slot + '" aria-pressed="' + (id === skillId) + '" aria-label="' + skill.name + '，' + summary + '，出招后' + cost + '刻可' + recoverVerb + '，' + (riding ? '骑乘' : '') + cooldown + '" title="' + esc(!state.ready ? plainMessage(state.reason) : skillDescription(skill)) + '">' + icon + '<span class="skill-top"><span class="skill-name">' + skill.name + '</span></span><span class="skill-summary"><span class="skill-summary-full">' + summary + '</span><span class="skill-summary-compact">' + compactSummary + '</span></span><span class="skill-timings"><span class="time-chip" title="出招后' + cost + '刻可' + recoverVerb + '">' + timingIcon('clock') + '<span>' + cost + '刻后<span class="time-word">' + recoverVerb + '</span></span></span><span class="cooldown-chip" title="' + cooldownTitle + '">' + timingIcon('cooldown') + '<span>' + cooldown + '</span></span></span></button>';
  }).join('');
  if (lesson) for (const button of $('skill-list').querySelectorAll('[data-skill]')) {
    const id = button.dataset.skill;
    button.disabled = !controllable() || !lesson.allowedSkills.includes(id) || !getClockSkillState(game, actor.id, id).ready;
    button.classList.toggle('tutorial-locked', !lesson.allowedSkills.includes(id));
    if (!lesson.allowedSkills.includes(id)) button.title = lesson.instruction;
  }
  const action = getClockActionState(game, selectedId);
  const moved = isPve() ? action.moved : game.moved;
  $('move-button').disabled = groundChoice ? false : !movable(actor);
  $('move-button').classList.toggle('selected', moving);
  $('move-button').textContent = groundChoice ? '取消' : moved ? '已移动' : actor.statuses.mounted ? '移动' + getClockMoveRange(game, actor.id) + '格' : '移动';
  $('wait-button').hidden = groundChoice;
  $('wait-button').disabled = isPve() ? !canDecide(actor) || !action.canWait : !available(actor) || (actor.statuses.stunned?.expiresAt || 0) > game.tick;
  if (lesson && !lesson.canWait) $('wait-button').disabled = true;
  $('wait-button').textContent = isPve() ? '下一刻' : moved ? '结束行动' : '等待';
  $('wait-button').title = isPve() ? '结束本刻，技能恢复和冷却继续计算。' : moved ? '本次不出招，2刻后再行动；封招会再多等2刻' : '本次不出招，1刻后再行动；封招会再多等2刻';
  $('cancel-button').hidden = !skillId && !pendingMove;
  $('info-button').disabled = false;
  $('confirm-button').disabled = true;
  $('confirm-button').hidden = !skillId && !pendingMove;
  document.querySelector('.selection-row').hidden = groundChoice || (!skillId && !pendingMove);
  document.querySelector('.selection-row').classList.remove('has-target-options');
  $('target-options').hidden = true;
  $('target-options').innerHTML = '';
  $('selection-summary').textContent = '';
  if (pendingMove) {
    $('confirm-button').textContent = '确认移动';
    $('confirm-button').disabled = !movable(actor);
    $('selection-summary').innerHTML = '<strong>' + (available(actor) ? '移动后仍可出招' : '出招还需' + later(unitReadyAt(actor)) + '刻') + '</strong><span>' + (isPve() ? '每刻可移动一次' : '本次只能操作' + actor.name) + '</span>';
  } else if (skillId) {
    const skill = skillFor(skillId), state = getClockSkillState(game, selectedId, skillId);
    const ground = skill.target === 'ground', target = byId(targetId);
    const preview = chosenTarget() ? previewClockSkill(game, selectedId, skillId, chosenTarget()) : null;
    const legal = state.ready && preview?.ok;
    const targets = ground ? getClockGroundTargets(game, selectedId, skillId) : getClockTargets(game, selectedId, skillId);
    const value = preview?.amount;
    const numeric = preview?.ok && Number.isFinite(value) && (skill.type === 'attack' || skill.type === 'heal' || skill.id === 'firstaid');
    const effect = skill.effect === 'dispel' && preview?.ok ? '驱散' + preview.dispelledName : skill.effect === 'pull' && preview?.ok ? '拉近' + preview.pullDistance + '格至' + pos(preview.pullTo) : pureHot(skill) && preview?.hot ? hotSummary(preview.hot) : preview?.outcomes ? preview.outcomes.map(outcome => byId(outcome.targetId).name + ' ' + outcome.beforeHp + '→' + outcome.afterHp).join(' / ') : preview?.hits ? explosionSummary(preview) : numeric ? ((preview.blockedByYu ? '被御抵挡' : preview.blocked ? '无法治疗' : (skill.type === 'heal' || skill.id === 'firstaid' ? '治疗 ' : '伤害 ') + value) + (skill.amplifyDotsRatio ? ' · 毒伤×' + skill.amplifyDotsRatio : '') + (skill.amplifyDotsRefreshTicks ? ' · 续毒' + skill.amplifyDotsRefreshTicks + '跳' : '')) : skillSummary(skill);
    $('selection-summary').innerHTML = !state.ready ? '<strong>' + esc(plainMessage(state.reason || '暂时不能用')) + '</strong>' : !targets.length ? '<strong>范围内没有可用目标</strong>' : ground ? '<strong>' + groundSummary(skill, preview) + '</strong>' : target ? '<strong>' + (preview?.outcomes || preview?.hits ? '' : target.name + ' · ') + effect + '</strong>' : '';
    if (!ground && targets.length && controllable()) {
      $('target-options').hidden = false;
      $('target-options').style.setProperty('--target-count', targets.length);
      document.querySelector('.selection-row').classList.add('has-target-options');
      document.querySelector('.command-panel').classList.toggle('quick-targets', quickInput);
      $('target-options').innerHTML = targets.map(id => {
        const unit = byId(id), value = previewClockSkill(game, selectedId, skillId, id);
        const number = pureHot(skill) ? hotInterval(value.hot) + '+' + value.hot.power : value.blockedByYu ? '御抵挡' : value.blocked ? '无法治疗' : skill.type === 'heal' ? (value.amount < 0 ? '−' : '+') + Math.abs(value.amount) : skill.type === 'attack' ? '−' + value.amount : skill.effect === 'explode' ? value.hits.length + '个目标' : skill.effect === 'stun' ? '眩晕' + skill.stun + '刻' : skill.effect === 'block' ? '抵挡1击' : '施放';
        const detail = skill.effect === 'explode' ? explosionSummary(value, true) : skill.effect === 'dispel' ? '驱散' + value.dispelledName : skill.effect === 'pull' ? '拉近' + value.pullDistance + '格' : skill.effect === 'knockback' ? (value.amount >= unit.hp ? '击倒' : value.controlBlocked ? '免推' : value.pushDistance ? '推' + value.pushDistance + '格' : '受阻') + ' ' + number : number;
        const targetNote = skill.effect === 'explode' ? explosionSummary(value) : pureHot(skill) ? hotSummary(value.hot) + (value.blocked ? '；禁疗期间不回血' : '') : value.ok ? detail + (skill.effect === 'pull' && value.pullTo ? '，移至' + pos(value.pullTo) : '') : value.blockedReason || detail;
        const targetName = skill.effect === 'explode' ? value.hits.length ? '引爆脚下气场' : '清除脚下气场' : unit.name;
        return '<button class="target-option ' + unit.side + (id === targetId ? ' selected' : '') + '" data-target="' + id + '" aria-label="' + targetName + (skill.effect === 'explode' ? '' : '，生命' + unit.hp) + '，' + esc(targetNote) + '" title="' + esc(targetNote) + '">' + svg(unit.role) + '<span>' + targetName + '</span><small>' + detail + '</small></button>';
      }).join('');
    }
    $('confirm-button').textContent = skill.effect === 'explode' && preview?.ok ? preview.hits.length ? '引爆' : '清场' : '施放';
    $('confirm-button').disabled = !controllable() || !legal;
  }
}
function renderSteady() {
  if (busy) return;
  const actor = byId(selectedId);
  let title = '选技能，或点空地移动';
  if (game.tutorial?.phase === 'passed') title = '教程完成，可以开始对战';
  else if (game.tutorial?.stage === 'intro') title = '跟着亮起的位置操作';
  else if (game.winner) title = '对局结束';
  else if (isPve() && actor.hp <= 0) title = '你已倒下，队友继续战斗';
  else if (isPve() && !isPvePlayerTurn(game)) title = game.side === 'enemy' ? '岑伤行动' : '队友行动';
  else if (game.side === 'enemy') title = '对手行动';
  else if (pendingMove) title = '确认移动';
  else if (skillId) {
    const skill = skillFor(skillId);
    title = getClockSkillState(game,selectedId,skillId).ready ? (skill.target === 'ground' ? skill.effect === 'retreat' && quickInput ? '点高亮空地移动' : '点地块选位置，再点施放' : skill.target === 'self' ? '点自己或下方目标施放' : quickInput ? '点高亮角色或下方目标出招' : '选目标，再点施放') : '换一个技能';
    if (skill.target === 'ground' && targetPoint) {
      const preview = previewClockSkill(game,selectedId,skillId,targetPoint);
      if (preview.ok) title = groundSummary(skill, preview) + (skill.effect === 'retreat' ? quickInput ? ' · 点地块移动' : ' · 点地块调整' : '');
    } else if (skill.effect === 'explode') {
      const preview = previewClockSkill(game, selectedId, skillId, selectedId);
      if (preview.ok) title = explosionSummary(preview);
    }
  }
  else if (actor.statuses.stunned) title = '被控制了，可以使用解控技能';
  else if (isPve() && !available(actor)) title = '出招还需' + later(unitReadyAt(actor)) + '刻' + (movable(actor) ? '，可先移动' : ' · 下一刻');
  else if (isPve() && getClockActionState(game, actor.id).moved) title = '已移动 · 选技能或下一刻';
  else if (game.moved) title = actor.name + ' · 选技能或结束行动';
  else if (!moving) title = '选技能';
  motion.message({side:game.winner ? 'neutral' : game.side,title,subtitle:'',kind:'idle'});
}
function render() {
  renderHeader(); renderBoard(); renderControls(); renderSteady();
  renderTutorialGuide();
}
function renderTutorialGuide() {
  renderTutorialUI({ game, view: tutorialView(), busy, skillId, targetId, pendingMove, quickInput, moving,
    pause: tutorialPause, onCell, project: (point, elevation = 0) => {
      if (arenaScene?.enabled) {
        const rect = document.querySelector('.arena-canvas').getBoundingClientRect();
        const projected = arenaScene.project(point, elevation);
        return { x: rect.left + projected.x, y: rect.top + projected.y };
      }
      const rect = $('board').querySelector(`[data-x="${Math.round(point.x)}"][data-y="${Math.round(point.y)}"]`)?.getBoundingClientRect();
      return rect ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : null;
    } });
}
function cancelTutorialPause() {
  const resume = tutorialResume;
  tutorialPause = null; tutorialResume = null;
  resume?.(false);
}
function pauseTutorialPlayback(pause, token) {
  if (token !== session) return Promise.resolve(false);
  return new Promise(resolve => {
    tutorialPause = pause;
    tutorialResume = resolve;
    motion.message({ side: 'player', title: pause.title, subtitle: pause.remaining ? `还需${pause.remaining}刻` : '可再次行动', kind: 'wait' });
    render();
  });
}
function chooseUnit(id) {
  if (busy) return;
  const unit = byId(id); if (!unit) return;
  if (isPve() && skillId && controllable() && getClockTargets(game, selectedId, skillId).includes(id)) { chooseTarget(id); return; }
  if (isPve() && id !== game.controlledId) { openInfo(id, null); return; }
  if (unit.side === 'enemy' || unit.hp <= 0) { openInfo(unit.id); return; }
  if (!canDecide(unit)) { toast(getClockActionState(game, id).reason || '这个角色还不能行动。'); return; }
  selectedId = id; clearChoice(); moving = getClockActionState(game, id).canMove; render();
}
function chooseSkill(id) {
  if (busy || !CLOCK_ROLES[byId(selectedId).role].skills.includes(id)) return;
  if (game.tutorial && !tutorialView().allowedSkills.includes(id)) { toast(tutorialView().instruction); return; }
  if (!available(byId(selectedId))) { openInfo(selectedId, id); return; }
  skillId = skillId === id ? null : id; targetId = null; targetPoint = null; pendingMove = null; moving = false;
  if (skillId && skillFor(skillId).target === 'self') targetId = selectedId;
  else if (skillId && skillFor(skillId).target === 'ground') {
    const actor = byId(selectedId);
    if (getClockGroundTargets(game,selectedId,skillId).some(point => point.x === actor.x && point.y === actor.y)) targetPoint = {x:actor.x,y:actor.y};
  }
  else if (skillId) {
    const targets = getClockTargets(game, selectedId, skillId);
    if (targets.length === 1 || ['knockback', 'pull'].includes(skillFor(skillId).effect)) targetId = targets[0] || null;
  }
  render();
}
function chooseTarget(id) {
  if (!skillId || !controllable() || !getClockTargets(game,selectedId,skillId).includes(id)) return;
  targetId = id;
  if (quickInput) playerCommand({ type: 'skill', ...selectedIntent() });
  else render();
}
function onCell(x, y) {
  if (busy) return;
  const unit = game.units.find(u => u.hp > 0 && u.x === x && u.y === y);
  if (skillId && controllable()) {
    if (skillFor(skillId).target === 'ground') {
      if (!getClockGroundTargets(game,selectedId,skillId).some(point => point.x === x && point.y === y)) { toast('请选择高亮地块。'); return; }
      targetPoint = {x,y};
      if (quickInput && skillFor(skillId).effect === 'retreat') {
        playerCommand({ type: 'skill', ...selectedIntent() });
      } else render();
      return;
    }
    if (unit && getClockTargets(game, selectedId, skillId).includes(unit.id)) {
      chooseTarget(unit.id);
      return;
    }
    if (unit) { toast('请选择高亮目标。'); return; }
  }
  if (unit) { chooseUnit(unit.id); return; }
  if (!moving || !movable(byId(selectedId))) return;
  if (game.tutorial) {
    const valid = validateTutorialIntent(game, { type: 'move', actorId: selectedId, to: { x, y } });
    if (!valid.ok) { toast(valid.error); return; }
  }
  if (!getClockMoves(game, selectedId).some(p => p.x === x && p.y === y && p.distance !== 0)) { toast('只能移动到高亮空地。'); return; }
  if (quickInput) playerCommand({ type: 'move', actorId: selectedId, to: { x, y } });
  else { pendingMove = {x,y}; render(); }
}
function scheduleAI() {
  clearTimeout(aiTimer);
  if (busy || game.winner || game.tutorial && (game.tutorial.phase !== 'active' || game.tutorial.stage !== 'watch') || (isPve() ? isPvePlayerTurn(game) : game.side !== 'enemy') || hasDialog()) return;
  const token = session;
  aiTimer = setTimeout(() => { if (token === session && !busy && !hasDialog()) runCommand(state => state.tutorial ? stepTutorialOpponent(state) : state.mode === 'pve' ? aiPveStep(state) : aiClockStep(state)); }, 100);
}
function reveal(event) {
  if (event.snapshot) game = { ...game, ...structuredClone(event.snapshot) };
  if (event.message) visibleLog.push(event.message);
}
function motionSkill(skillId, actor) {
  const skill = getClockSkill(game, actor?.id, skillId) || CLOCK_SKILLS[skillId];
  return skill ? { ...skill, isBurst:XINFA_ROLES[actor?.role]?.burstSkill === skill.id } : undefined;
}
function playFieldMotion(event) {
  // The first dispel pulse also draws Tunriyue landing, so it only opens once.
  if (event.action === 'create' && event.field?.dispelEvery) return;
  const visual = arenaScene?.enabled ? arenaScene : motion;
  return visual.field({ action:event.action, field:event.field, initial:!!event.initial,
    actor:byId(event.action === 'consume' ? event.targetId : event.actorId) });
}
async function runCommand(command) {
  if (busy) return;
  clearTimeout(aiTimer);
  const token = session, before = structuredClone(game), after = structuredClone(game);
  const result = command(after);
  if (!result.ok) { toast(result.error || '这次操作无法执行。'); return; }
  busy = true; game = before; clearChoice(); moving = false; render();
  try {
    const events = result.events || [];
    for (let eventIndex = 0; eventIndex < events.length; eventIndex++) {
      const event = events[eventIndex];
      if (token !== session) return;
      const actor = byId(event.actorId), target = byId(event.targetId), skill = motionSkill(event.skillId, actor);
      if (event.type === 'move' || event.type === 'displace') {
        const mover = actor || target;
        if (mover && event.to) {
          const charging = event.skillId === 'aoxue_duanhun', retreating = event.retreat || skill?.effect === 'retreat', pulled = event.pulled || skill?.effect === 'pull';
          motion.message({side:mover.side,title:mover.name + (charging ? ' · 冲锋' : retreating ? ' · ' + (skill?.name || '轻功移动') : pulled ? ' · 被拉近' : event.type === 'displace' ? ' · 被推退' : ' · 移动'),subtitle:'',kind:'move'});
          const path = event.type === 'displace' ? [event.from || mover,...(event.path || [event.to])] : walkPath(game,mover.id,event.to,getClockMoveRange(game,mover.id));
          const movement = {kind:retreating ? 'evade' : event.type === 'displace' && !charging ? 'push' : 'move',skill,charging,pulled};
          await (arenaScene?.enabled ? arenaScene.move(mover,path,movement) : motion.move(mover,path,movement));
          if (token !== session) return;
        }
        reveal(event); render();
      } else if (event.type === 'telegraph') {
        reveal(event); render();
        motion.message({side:'enemy',title:event.cast?.name || '岑伤',subtitle:event.cast?.hint || '',kind:'action'});
        if (arenaScene?.enabled && arenaScene.telegraph && !(event.action === 'resolve' && event.cast?.kind === 'safe')) await arenaScene.telegraph({cast:event.cast,action:event.action});
      } else if (event.type === 'phase') {
        reveal(event); render();
        if (actor) {
          motion.message({side:'enemy',title:event.name || '阶段变化',subtitle:event.message || '',kind:'status'});
          const detail = {actor,target:actor,type:'status',label:event.phase === 2 ? '新月 · 易伤' : '满月'};
          await Promise.all([motion.hit(detail),arenaScene?.enabled ? arenaScene.hit(detail) : null]);
        }
      } else if (event.type === 'skill' || event.type === 'skill-start') {
        if (actor && skill) {
          const cost = event.cost ?? event.timeCost ?? skill.timeCost;
          const at = event.nextReadyAt ?? event.readyAt ?? game.tick + cost;
          actionHistory.push({ tick:event.tick, actorId:actor.id, actorName:sideName(actor.side) + actor.name, skillId:skill.id, skillName:skill.name, nextReadyAt:at });
          motion.message({side:actor.side,title:actor.name + ' · ' + skill.name,subtitle:cost + (isPve() ? '刻后再出招' : '刻后再行动'),kind:'action'});
          motion.focus(actor.id,target?.id);
          const visualSkill = {...skill, skillId:skill.id, id:skill.motionId || skill.id};
          await motion.announce({actor,target:target || actor,skill:visualSkill,prefix:''});
          if (token !== session) return;
          // Movement skills are performed by the following displacement event.
          // They never fire a projectile at their own destination first.
          if (skill.effect !== 'retreat') {
            const castTarget = event.targetPoint ? { ...event.targetPoint, side:actor.side, name:skill.name } : target || actor;
            if (arenaScene?.enabled) await arenaScene.cast({actor,target:castTarget,skill});
            else await motion.cast({actor,target:castTarget,skill:visualSkill});
          }
          if (token !== session) return;
          if (actor.side === 'player' && (!isPve() || actor.id === game.controlledId)) stats.skills++;
        }
        reveal(event); render();
      } else if (['damage','heal','dot'].includes(event.type)) {
        const batch = [event];
        const periodic = event.type === 'dot' || event.periodic;
        if (periodic) while (['damage','heal','dot'].includes(events[eventIndex + 1]?.type)
          && (events[eventIndex + 1].type === 'dot' || events[eventIndex + 1].periodic) && events[eventIndex + 1].tick === event.tick) batch.push(events[++eventIndex]);
        if (event.type === 'heal' && event.balanced) while (events[eventIndex + 1]?.type === 'heal'
          && events[eventIndex + 1].balanced && events[eventIndex + 1].tick === event.tick
          && events[eventIndex + 1].actorId === event.actorId && events[eventIndex + 1].skillId === event.skillId) batch.push(events[++eventIndex]);
        const effects = [];
        for (const hit of batch) {
          const victim = byId(hit.targetId);
          if (victim && hit.type !== 'heal' && victim.hp <= hit.amount) dyingIds.add(victim.id);
          reveal(hit);
          if (!victim) continue;
          if (hit.type === 'heal' && hit.periodic && hit.amount === 0 && !hit.blocked) continue;
          const transferredAway = hit.balanced && hit.signedAmount < 0;
          effects.push({targetId:victim.id,actor:byId(hit.actorId),skill:motionSkill(hit.skillId, byId(hit.actorId)),skillId:hit.skillId,
            periodic:hit.type === 'dot' || !!hit.periodic,reflected:!!hit.reflected,blockedByYu:!!hit.blockedByYu,statusKey:hit.statusKey,
            type:hit.blockedByYu ? 'guard' : transferredAway ? 'status' : hit.type,amount:hit.blockedByYu || transferredAway ? null : hit.amount,
            label:hit.blockedByYu ? '御 · 抵挡' : transferredAway ? '转出' + Math.abs(hit.signedAmount) : hit.name || '',
            guarded:!!hit.blockedByYu || !!hit.guarded || !!hit.ironwall || hit.absorbed > 0 || hit.mitigated > 0});
          if (hit.type === 'heal' && victim.side === 'player') stats.restored += (hit.balanced ? hit.healing : hit.amount) || 0;
          if (hit.type !== 'heal' && victim.side === 'enemy') stats.dealt += hit.amount || 0;
        }
        // Attached effects belong to the same hit; reveal their icons with it.
        while (events[eventIndex + 1]?.type === 'status' && !events[eventIndex + 1].ended && events[eventIndex + 1].tick === event.tick
          && events[eventIndex + 1].actorId === event.actorId && events[eventIndex + 1].skillId === event.skillId) reveal(events[++eventIndex]);
        render();
        if (periodic && effects.length) motion.message({side:'neutral',title:effects.map(hit => byId(hit.targetId).name + (hit.type === 'heal' ? ' +' : ' −') + hit.amount).join(' · '),subtitle:'',kind:'dot'});
        await Promise.all(effects.flatMap(hit => {
          const detail = {...hit,target:byId(hit.targetId)};
          return [motion.hit(detail), arenaScene?.enabled ? arenaScene.hit(detail) : null];
        }));
      } else if (event.type === 'field') {
        reveal(event);
        const changed = new Set(), field = event.field, fieldEvents = [event];
        if (event.action === 'consume') {
          // One Renjian consumes several overlapping circles at once. Use the
          // actual event snapshots, including hostile circles, after removal.
          while (events[eventIndex + 1]?.type === 'field' && events[eventIndex + 1].action === 'consume'
            && events[eventIndex + 1].tick === event.tick && events[eventIndex + 1].targetId === event.targetId) {
            const consumed = events[++eventIndex];
            fieldEvents.push(consumed); reveal(consumed);
          }
        }
        if (event.action === 'pulse') {
          const dispels = new Map((event.dispels || []).map(dispel => [dispel.targetId, dispel.dispelledKey]));
          while (events[eventIndex + 1]?.type === 'status' && events[eventIndex + 1].ended
            && events[eventIndex + 1].tick === event.tick
            && events[eventIndex + 1].removedStatuses?.includes(dispels.get(events[eventIndex + 1].targetId))) {
            const removed = events[++eventIndex];
            changed.add(removed.targetId); reveal(removed);
          }
        } else if (event.action === 'create' && skill?.breaksControl) {
          const covered = new Set(game.units.filter(unit => unit.hp > 0 && unit.side === field.side && pointInClockField(unit, field)).map(unit => unit.id));
          while (events[eventIndex + 1]?.type === 'status' && events[eventIndex + 1].tick === event.tick) {
            const next = events[eventIndex + 1];
            const removed = next.ended && covered.has(next.targetId) && next.removedStatuses?.some(key => key === 'stunned' || key === 'sealed');
            const protection = !next.ended && changed.has(next.targetId) && next.status === 'immune';
            if (!removed && !protection) break;
            if (removed) changed.add(next.targetId);
            reveal(events[++eventIndex]);
          }
        }
        // Remove protection/control icons together before their result flashes.
        render();
        const visualEffects = fieldEvents.map(playFieldMotion);
        if (changed.size) {
          const dispelling = event.action === 'pulse', label = dispelling ? '驱散' : '解控';
          motion.message({side:field.side,title:field.name + ' · ' + label + changed.size + '人',subtitle:dispelling ? event.initial ? '落地生效' : '每' + field.dispelEvery + '刻触发' : '',kind:'status'});
          visualEffects.push(...[...changed].flatMap(id => {
            const detail = {actor,target:byId(id),skill,skillId:event.skillId,type:dispelling ? 'status' : 'guard',label};
            return [motion.hit(detail), arenaScene?.enabled ? arenaScene.hit(detail) : null];
          }));
        }
        // Empty pulses still communicate the field's cadence. All simultaneous
        // circles and cleanses finish together rather than adding serial waits.
        await Promise.all(visualEffects);
      } else if (event.type === 'death') {
        if (target) { motion.message({side:target.side,title:target.name + '被击倒',subtitle:'',kind:'death'}); await Promise.all([motion.hit({target,type:'death',label:'倒下'}), arenaScene?.enabled ? arenaScene.hit({target,type:'death'}) : null]); }
        if (token !== session) return;
        dyingIds.delete(event.targetId);
        reveal(event); render();
      } else if (event.type === 'status' || event.type === 'effect') {
        reveal(event); render();
        const unit = byId(event.targetId || event.actorId);
        const label = (getStatusBadges(game, unit).find(badge => badge.id === event.status)?.name || event.name || skill?.name || '状态') + (event.ended ? '结束' : '');
        if (unit && !event.ended) {
          const detail = {actor,target:unit,skill,skillId:event.skillId,statusKey:event.status,
            type:['guarded','ironwall','barrier','yushou'].includes(event.status) ? 'guard' : 'status',label};
          await Promise.all([motion.hit(detail),arenaScene?.enabled ? arenaScene.hit(detail) : null]);
        }
        else if (unit && event.removedStatuses?.includes('mounted')) {
          motion.message({side:unit.side,title:unit.name + ' · 骑乘结束',subtitle:'',kind:'status'});
          await motion.hit({target:unit,type:'status',label:'下马'});
        }
      } else if (event.type === 'wait') {
        reveal(event); render();
        if (isPve()) continue;
        if (actor) {
          motion.message({side:actor.side,title:actor.name + (event.moved ? '结束行动' : '等待'),subtitle:event.cost + '刻后再行动',kind:'wait'});
          await motion.hit({target:actor,type:'status',label:event.moved ? '结束行动' : '等待'});
        }
      } else {
        reveal(event); render();
      }
      if (token !== session) return;
      const pause = getTutorialPlaybackPause(before, event);
      if (pause && !await pauseTutorialPlayback(pause, token)) return;
    }
  } finally {
    if (token === session) {
      game = after; visibleLog = game.log.slice(); busy = false; ensureSelection(); moving = !game.tutorial && !!getClockActionState(game,selectedId).canMove; render();
      if (game.winner && !game.tutorial && !ended) showResult();
      else scheduleAI();
    }
  }
}
function reset(mode = game.mode, lineups = null) {
  if (mode === 'tutorial') { startTutorial(); return; }
  if (['standard','pve'].includes(mode) && !lineups) { openRoster(mode); return; }
  session++; cancelTutorialPause(); clearTimeout(aiTimer); motion.cancel(); arenaScene?.cancel(); busy = false; ended = false; dyingIds.clear();
  for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
  game = createClockGame(mode, { talentsEnabled: true, playerTalents: talentChoices, ...(lineups || {}) }); selectedId = game.controlledId || game.units.find(unit => unit.side === 'player').id; clearChoice(); moving = true; stats = {skills:0,dealt:0,restored:0}; actionHistory = []; visibleLog = game.log.slice();
  render(); scheduleAI();
}
function loadTutorial(state) {
  session++; cancelTutorialPause(); clearTimeout(aiTimer); clearTimeout(toastTimer); motion.cancel(); arenaScene?.cancel(); busy = false; ended = false; dyingIds.clear();
  for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
  $('toast').classList.remove('visible');
  game = state; selectedId = state.controlledId; clearChoice(); moving = false;
  stats = { skills: 0, dealt: 0, restored: 0 }; actionHistory = []; visibleLog = game.log.slice();
  render(); scheduleAI();
}
function startTutorial() { loadTutorial(createTutorialGame()); }
function openInfo(id = selectedId, selectedSkill = skillId) {
  const unit = byId(id); if (!unit) return;
  $('info-title').textContent = sideName(unit.side) + ' · ' + (CLOCK_ROLES[unit.role].fullName || unit.name);
  const skills = selectedSkill && CLOCK_ROLES[unit.role].skills.includes(selectedSkill) ? [selectedSkill] : CLOCK_ROLES[unit.role].skills;
  const statuses = getStatusBadges(game, unit);
  const statusDetails = statuses.length ? '<div class="info-status-list" aria-label="当前状态">' + statuses.map(badge => '<article class="info-status-row">' + statusIconMarkup(badge) + '<div><strong>' + esc(badge.name) + '</strong><p>' + esc(badge.description) + '</p></div></article>').join('') + '</div>' : '';
  $('info-content').innerHTML = '<div class="info-unit"><span>' + svg(unit.role) + '<strong>' + unit.hp + ' / ' + unit.maxHp + '</strong><small>生命</small></span><span>' + actionLabel(unit) + '</span></div>' + statusDetails + talentInfoMarkup(unit.role, unit.talents) + skills.map(id => {
    const s = skillFor(id,unit.id), state = getClockSkillState(game,unit.id,id);
    return '<article class="info-skill"><h3>' + (SKILL_ICONS[s.name] ? '<img class="xinfa-icon" src="' + SKILL_ICONS[s.name] + '" alt=""> ' : '') + s.name + '</h3><div class="info-metrics"><span><small>' + (isPve() ? '再次出招' : '再次行动') + '</small><strong>' + (state.cost ?? s.timeCost) + '刻后</strong></span><span><small>技能冷却</small><strong>' + s.cooldown + '刻</strong></span><span><small>距离</small><strong>' + (s.range ? s.range + '格' : '自己') + '</strong></span></div><p>' + esc(plainMessage(skillDescription(s))) + '</p>' + (state.remaining ? '<p class="info-unavailable">还需' + Math.ceil(state.remaining) + '刻才能使用</p>' : '') + '</article>';
  }).join('');
  showDialog('info-dialog');
}
function openLog() {
  $('log-content').innerHTML = visibleLog.slice(-100).reverse().map(line => '<p>' + esc(plainMessage(typeof line === 'string' ? line : line.message || '')) + '</p>').join('') || '<p>还没有战斗记录。</p>';
  showDialog('log-dialog');
}
function showResult() {
  ended = true;
  const lesson = game.mode === 'tempo' && game.endReason === 'lesson';
  document.querySelector('#result-dialog .eyebrow').textContent = lesson ? '练习结束' : '本局结束';
  $('result-stats').classList.toggle('lesson-history', lesson);
  $('replay-button').textContent = lesson ? '再试一次' : '再玩一局';
  $('review-button').textContent = lesson ? '开始战斗' : '查看棋盘';
  if (lesson) {
    const own = actionHistory.filter(action => action.actorId === 'p-vanguard');
    const fastWin = game.winner === 'player' && own.length === 2 && own[0].tick === 10 && own[0].skillId === 'strike' && own[1].tick === 12 && own[1].skillId === 'heavy';
    const slowLoss = game.winner === 'enemy' && own.length === 1 && own[0].tick === 10 && own[0].skillId === 'heavy';
    $('result-title').textContent = game.winner === 'player' ? '胜利' : game.winner === 'enemy' ? '失败' : '平局';
    $('result-text').textContent = fastWin ? '先用斩击，你比对手更早出第二招。' : slowLoss ? '重击没能击倒对手，对手先出手了。' : '试试另一种出招顺序。';
    $('result-stats').innerHTML = actionHistory.slice(-6).map(action => '<div><span>第' + action.tick + '刻 · ' + action.actorName + '</span><strong>' + action.skillName + '</strong><span>' + (action.nextReadyAt - action.tick) + '刻后再行动</span></div>').join('');
    showDialog('result-dialog');
    return;
  }
  $('result-title').textContent = game.winner === 'player' ? '胜利' : game.winner === 'enemy' ? '失败' : '平局';
  if (isPve()) {
    $('result-title').textContent = game.winner === 'player' ? '挑战成功' : game.winner === 'draw' ? '同归于尽' : '挑战失败';
    $('result-text').textContent = game.winner === 'player' ? '岑伤已被击败，队伍剩余' + aliveCount('player') + '人。' : game.winner === 'draw' ? '岑伤与你们同时倒下。' : '队伍全部倒下，再试一次。';
  } else if (game.endReason === 'healers_only') {
    $('result-text').textContent = game.winner === 'player' ? '敌方只剩治疗心法，我方获胜。' : game.winner === 'enemy' ? '我方只剩治疗心法，本局落败。' : '双方只剩治疗心法，本局平局。';
  } else {
    $('result-text').textContent = game.winner === 'player' ? '敌方全部倒下，我方剩余' + aliveCount('player') + '人。' : game.winner === 'enemy' ? '我方全部倒下，敌方剩余' + aliveCount('enemy') + '人。' : game.endReason === 'stalemate' ? '双方只剩治疗，已无法分出胜负。' : '双方同时倒下。';
  }
  $('result-stats').innerHTML = '<div><strong>' + stats.skills + '</strong><span>' + (isPve() ? '你的出招' : '我方出招') + '</span></div><div><strong>' + stats.dealt + '</strong><span>队伍伤害</span></div><div><strong>' + stats.restored + '</strong><span>恢复生命</span></div>';
  showDialog('result-dialog');
}
function buildRules() {
  const talentHelp = '<section><h3>开战前配奇穴</h3><p>每个心法独立选择一个核心、三个混池奇穴。选人页点“奇穴”调整；开战后可在角色详情查看本局搭配。</p></section>';
  if (isPve()) {
    $('help-content').innerHTML = talentHelp + '<section><h3>三人挑战</h3><p>你只操作自己，两名队友自动行动。击败岑伤获胜，队伍全灭则失败。</p></section><section><h3>每刻都能移动</h3><p>每刻可普通移动一次，技能恢复期间也能移动。点“下一刻”继续；思考时不会走表。首领预警按显示的刻数结算，不等角色恢复。</p><p>技能上的“2刻后出招”表示何时能再放技能，冷却单独计算。恢复中移动不改变等待时间；本刻先移动再出招，仍至少等待2刻。</p></section><section><h3>岑伤的招式</h3><ul><li>游龙荡影：小红圈只打所在的一格，锁定后走开，留意第二波。</li><li>玄冥锁、摧云斩波：提前留好蹑云，被拉近后用它离开红圈，普通移动无效。留意顶部预告，出招后必须赶得及恢复。</li><li>星灿：每人带着半径2.5格的红圈，别站进队友圈内。虚线标出之后的集合区；星灿结束两刻后，需要至少两人进去分摊。</li><li>山环月辉：圆环会在一刻内向外扫过；提前进入幻影旁的青绿安全区。</li><li>剑分幽明：至少两人进入青绿区域，分担伤害。</li><li>新月：岑伤受到的伤害提高，把爆发留到这里。</li></ul></section><details class="help-details"><summary>资料与改编</summary><p>依据 yunmoer 的九老洞攻略，改编为三人回合战。人数、伤害、距离和刻数为本作设计。</p><p><a href="https://www.jx3box.com/fb/66234" target="_blank" rel="noopener noreferrer">JX3BOX · yunmoer 九老洞攻略</a></p></details>';
    return;
  }
  const lesson = game.mode === 'tempo';
  const winning = lesson ? '<section><h3>怎么赢</h3><p>先击倒敌方先锋。试试斩击和重击，看看哪一种能让你更早出第二招。</p></section>' : '<section><h3>怎么赢</h3><p>击倒敌方所有输出角色，即可获胜。倒下的角色退出本局。</p></section>';
  $('help-content').innerHTML = talentHelp + '<section><h3>怎么操作</h3><div class="help-steps"><span>选角色</span><span>选技能</span><span>点目标</span></div><p>出招前可先点高亮空地移动。移动后，要用这个角色完成行动。</p></section>' +
    winning +
    '<section><h3>什么时候能再出招</h3><p>看上方的行动顺序。技能上的“2刻后行动”表示这次出招后要等多久；“冷却”表示同一技能多久后能再用。每个人分别计算。</p><p>不用赶时间，可以慢慢想。</p></section>' +
    '<details class="help-details"><summary>更多规则</summary><ul><li>双方都有人可以行动时，轮流出招；只有一方有人可行动时，可以连续出招。</li><li>一次行动只能移动一次、出一招。移动后至少等2刻，原地等待只需1刻。</li><li>石柱会挡住攻击和治疗。点技能后，可点高亮角色或下方目标按钮。</li><li>点“视角”可旋转、俯仰或复位；单指从棋盘外起拖可转视角，划过棋盘也不会中断；右键或双指可从棋盘任意位置起拖。</li>' + (lesson ? '' : '<li>气场先点地块预览，再点施放。落地后固定在原处，覆盖格就是生效范围。</li><li>一方只剩治疗心法时立即结束，不等待后续持续伤害。双方同时全灭，或同时只剩治疗心法时，判为平局。</li>') + '</ul></details>' +
    '<details class="help-details"><summary>资料与图标</summary><p>取材于JX3BOX，数值和部分效果经过改编。生太极的队伍保护、镇山河的减伤、利针的治疗和守缺的禁疗以本游戏说明为准。</p><ul class="source-links">' + SOURCES.map(source => '<li><a href="' + esc(source.url) + '" target="_blank" rel="noopener noreferrer">' + esc(source.title) + '</a></li>').join('') + '</ul><a class="legacy-link" href="./cost.html">旧版试玩</a></details>';
}

$('status-layer').addEventListener('click', event => {
  event.stopPropagation();
  const button = event.target.closest('[data-status-unit]');
  if (button && !busy) openInfo(button.dataset.statusUnit, null);
});
$('board').parentElement.addEventListener('click', event => {
  if (busy) return;
  if (arenaScene?.enabled && event.target.closest('.arena-canvas')) return;
  // Raised pawns retain their own cell; taps in the 1px gutters snap to a cell.
  let cell = event.target.closest('.pawn')?.closest('.cell') || event.target.closest('.cell');
  if (!cell && event.detail !== 0) {
    const candidates = [...$('board').querySelectorAll('.cell')].map(element => {
      const r = element.getBoundingClientRect();
      const gap = Math.hypot(Math.max(r.left - event.clientX,0,event.clientX - r.right),Math.max(r.top - event.clientY,0,event.clientY - r.bottom));
      return {element,gap,center:Math.hypot(event.clientX - r.left - r.width/2,event.clientY - r.top - r.height/2)};
    }).filter(value => value.gap <= 9).sort((a,b) => a.gap - b.gap || a.center - b.center);
    cell = candidates[0]?.element;
  }
  if (cell) onCell(Number(cell.dataset.x),Number(cell.dataset.y));
});
$('target-options').addEventListener('click', event => { const button = event.target.closest('[data-target]'); if (button) chooseTarget(button.dataset.target); });
for (const id of ['actor-tabs','timeline']) $(id).addEventListener('click', event => { const button = event.target.closest('[data-unit]'); if (button) chooseUnit(button.dataset.unit); });
$('skill-list').addEventListener('click', event => { const button = event.target.closest('[data-skill]'); if (button) chooseSkill(button.dataset.skill); });
$('move-button').addEventListener('click', () => {
  if (skillFor(skillId)?.target === 'ground') { clearChoice(); moving = getClockActionState(game,selectedId).canMove; render(); return; }
  if (!movable(byId(selectedId))) return; clearChoice(); moving = !moving; render();
});
$('cancel-button').addEventListener('click', () => { clearChoice(); moving = getClockActionState(game,selectedId).canMove; render(); });
$('confirm-button').addEventListener('click', () => {
  if (pendingMove) playerCommand({ type: 'move', actorId: selectedId, to: { ...pendingMove } });
  else if (skillId && chosenTarget()) playerCommand({ type: 'skill', ...selectedIntent() });
});
$('wait-button').addEventListener('click', () => { if (pendingMove) { toast('先确认或取消移动。'); return; } playerCommand({ type: 'wait', actorId: selectedId }); });
$('tutorial-start-button').addEventListener('click', () => startTutorial());
$('tutorial-retry-button').addEventListener('click', () => { if (game.tutorial) startTutorial(); });
$('tutorial-exit-button').addEventListener('click', () => openRoster('standard'));
$('tutorial-next-button').addEventListener('click', () => {
  if (tutorialResume) {
    const resume = tutorialResume;
    tutorialPause = null; tutorialResume = null; render(); resume(true);
    return;
  }
  if (busy || !game.tutorial) return;
  if (game.tutorial.phase === 'passed') { openRoster('standard'); return; }
  if (game.tutorial.stage !== 'intro') return;
  const next = advanceTutorial(game);
  if (next) { game = next; clearChoice(); moving = false; render(); }
});
$('info-button').addEventListener('click', () => openInfo());
$('rules-button').addEventListener('click', () => { buildRules(); showDialog('help-dialog'); });
$('menu-button').addEventListener('click', () => showDialog('menu-dialog'));
$('log-button').addEventListener('click', openLog);
$('restart-button').addEventListener('click', () => reset());
$('replay-button').addEventListener('click', () => reset());
$('review-button').addEventListener('click', () => { if (game.mode === 'tempo' && game.endReason === 'lesson') reset('standard'); else closeDialog('result-dialog'); });
$('roster-grid').addEventListener('click', event => {
  const card = event.target.closest('[data-xinfa]'); if (!card) return;
  const id = card.dataset.xinfa;
  if (rosterMode === 'pve') { chosenPveRole = id; renderRoster(); return; }
  if (chosenLineup.includes(id)) chosenLineup = chosenLineup.filter(key => key !== id);
  else if (chosenLineup.length < 3) chosenLineup.push(id);
  else { $('roster-note').textContent = '先移除一人，再换人。'; return; }
  renderRoster();
});
$('roster-slots').addEventListener('click', event => {
  const slot = event.target.closest('[data-remove-xinfa]'); if (!slot) return;
  chosenLineup = chosenLineup.filter(id => id !== slot.dataset.removeXinfa); renderRoster();
});
$('configure-talents-button').addEventListener('click', () => {
  const roles = rosterMode === 'pve' ? matchPveTeam(chosenPveRole,pveSeed) : [...chosenLineup];
  talentEditor.open(rosterMode === 'pve' ? chosenPveRole : roles[0],roles);
});
$('start-match-button').addEventListener('click', startMatch);
$('reroll-team-button').addEventListener('click', () => { pveSeed = Math.floor(Math.random() * 2147483646) + 1; renderRoster(); });
for (const button of document.querySelectorAll('[data-roster-mode]')) button.addEventListener('click', () => { rosterMode = button.dataset.rosterMode; renderRoster(); });
$('roster-dialog').addEventListener('cancel', event => event.preventDefault());
$('speed-button').addEventListener('click', () => { speed = speed === 1 ? 1.5 : speed === 1.5 ? .75 : 1; $('speed-button').textContent = '动画：' + (speed === 1 ? '正常' : speed === 1.5 ? '快速' : '慢速'); });
$('input-mode-button').addEventListener('click', () => {
  quickInput = !quickInput; clearChoice(); moving = !!getClockActionState(game, selectedId).canMove;
  $('input-mode-button').textContent = quickInput ? '点目标就出招' : '确认后出招';
  render();
});
document.addEventListener('click', event => {
  const close = event.target.closest('[data-close]'); if (close) closeDialog(close.dataset.close);
  const mode = event.target.closest('.mode-option[data-mode]'); if (mode) reset(mode.dataset.mode);
});
for (const dialog of document.querySelectorAll('dialog')) dialog.addEventListener('close', () => { renderTutorialGuide(); scheduleAI(); });
window.addEventListener('resize', () => requestAnimationFrame(() => { renderConnections(); renderTutorialGuide(); }));
buildRules(); render(); openRoster();
warmFigurinePortraits((role,src) => {
  for (const img of document.querySelectorAll('[data-portrait="' + role + '"]')) { img.src=src;img.hidden=false; }
});

/** Personal-clock arena. Logical ticks advance only after all ready actors finish. */
import { BOARD, hasLineOfSight, SKILLS as BASE_SKILLS, ROLES as BASE_ROLES } from './engine.js';
import { XINFA_ROLES, XINFA_SKILLS, XINFA_ORDER, DEFAULT_LINEUP } from './xinfa-data.js';
import { TALENT_BOOKS, TALENTS, getDefaultTalentLoadout, normalizeTalentLoadout, validateTalentLoadout, getTalentDefinitions } from './talent-data.js';
import { CENSHANG, CENSHANG_ROTATION, PVE_SKILLS, CENSHANG_SOURCE } from './pve-data.js';
export { BOARD, hasLineOfSight };
export { TALENT_BOOKS, TALENTS, getDefaultTalentLoadout, normalizeTalentLoadout, validateTalentLoadout, getTalentDefinitions };
export { XINFA_ROLES, XINFA_SKILLS, XINFA_ORDER, DEFAULT_LINEUP };

export const PVE_BOARD = Object.freeze({ width: 9, height: 9, pillars: Object.freeze([]) });
export function getClockBoard(state) { return state?.board || (state?.mode === 'pve' ? PVE_BOARD : BOARD); }
export function getClockLineOfSight(state, a, b) {
  if (!a || !b || !inside(state, a.x, a.y) || !inside(state, b.x, b.y)) return false;
  for (const obstacle of getClockBoard(state).pillars) {
    let enter = 0, leave = 1;
    for (const axis of ['x', 'y']) {
      const delta = b[axis] - a[axis], low = obstacle[axis] - 0.5, high = obstacle[axis] + 0.5;
      if (delta === 0) { if (a[axis] <= low || a[axis] >= high) { leave = -1; break; } }
      else { const first = (low - a[axis]) / delta, last = (high - a[axis]) / delta; enter = Math.max(enter, Math.min(first, last)); leave = Math.min(leave, Math.max(first, last)); }
    }
    if (enter < leave) return false;
  }
  return true;
}

export const CLOCK_RULES = Object.freeze({ moveRange: 2 });
const definitions = {
  strike: [2, 0, '恢复2刻。对邻接敌人造成24伤害。'],
  heavy: [4, 8, '恢复4刻，CD8刻。对邻接敌人造成52伤害；出招后需要队友接应。'],
  breach: [3, 6, '恢复3刻，CD6刻。造成20伤害，推退1格，4刻内受治疗减半。'],
  ironwall: [2, 8, '恢复2刻，CD8刻。自身减伤40%，持续4刻；与护持取较高值。'],
  rally: [2, 8, '恢复2刻，CD8刻。6刻内下一次直接攻击额外造成28伤害。'],
  bolt: [2, 0, '恢复2刻。命中10伤害，之后每2刻造成12伤害，共2跳；刷新不叠加，也不推迟下一跳。'],
  burst: [4, 8, '恢复4刻，CD8刻。对4格内可见敌人造成46伤害。'],
  seal: [3, 8, '恢复3刻，CD8刻。造成14伤害，目标下一次行动额外恢复2刻，6刻内有效。'],
  barrier: [2, 8, '恢复2刻，CD8刻。自身获得30吸收盾，最多保留6刻。'],
  clarity: [1, 8, '原地恢复1刻，移动后2刻；CD8刻。解除自身封招、破势和蚀灵，本次不受封招加时。'],
  staff: [2, 0, '恢复2刻。对4格内可见敌人造成16伤害。'],
  heal: [2, 0, '恢复2刻。为4格内可见队友恢复34生命，可以治疗自己。'],
  cleanse: [2, 6, '恢复2刻，CD6刻。先解除封招、破势与蚀灵，再恢复26生命。'],
  guard: [2, 8, '恢复2刻，CD8刻。为队友施加60%减伤，持续4刻；施法者倒下时提前结束。'],
  firstaid: [1, 8, '原地恢复1刻，移动后2刻；CD8刻。立即恢复42生命，受减疗影响。'],
};
export const CLOCK_SKILLS = Object.freeze({ ...Object.fromEntries(Object.entries(definitions).map(([id, [timeCost, cooldown, description]]) => [id, Object.freeze({ ...BASE_SKILLS[id], cost: timeCost, timeCost, cooldown, description })])), ...XINFA_SKILLS, ...PVE_SKILLS });
export const CLOCK_ROLES = Object.freeze({
  vanguard: { ...BASE_ROLES.vanguard, kind: 'vanguard', description: '贴近敌人，用重击打出高伤害。' },
  mage: { ...BASE_ROLES.mage, kind: 'mage', description: '持续伤害压血，封招拖慢敌人。' },
  healer: { ...BASE_ROLES.healer, kind: 'healer', description: '减伤、净化和治疗，保护队友。' },
  ...XINFA_ROLES, censhang: CENSHANG,
});

const other = side => side === 'player' ? 'enemy' : 'player';
const sideName = side => side === 'player' ? '我方' : '敌方';
const unitName = unit => sideName(unit.side) + unit.name;
const byId = (state, id) => state.units.find(unit => unit.id === id);
const kindOf = unit => unit.kind || CLOCK_ROLES[unit.role]?.kind || unit.role;
const alive = unit => !!unit && unit.hp > 0;
const distance = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const inside = (state, x, y) => Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < getClockBoard(state).width && y < getClockBoard(state).height;
const pillar = (state, x, y) => getClockBoard(state).pillars.some(p => p.x === x && p.y === y);
const activeStatus = (state, value) => !!value && (value.expiresAt == null || value.expiresAt > state.tick);
const negativeKeys = ['sealed', 'breached', 'burning', 'shangyang', 'lancui', 'stunned', 'noHeal', 'charged'];
const dotKeys = ['burning', 'shangyang', 'lancui'];
const hotKeys = ['xiangluan', 'wozhen'];
const protectionKeys = ['guarded', 'ironwall', 'chunni', 'fengxiu', 'evasion', 'reflecting', 'talentGuard'];
const controlKeys = ['stunned', 'sealed'];
const breaksControl = skill => skill?.effect === 'evasion' || !!skill?.breaksControl;
function selectedTalents(unit) {
  return unit?.talents ? getTalentDefinitions(unit.role, unit.talents) : [];
}
function talentEffects(unit, key) {
  return selectedTalents(unit).filter(def => def.effect?.[key]).map(def => ({ ...def.effect[key], talentId: def.id, talentName: def.name }));
}
function conditionalPowerBonus(state, actor, target, skill) {
  if (!target?.id) return 0;
  return talentEffects(actor, 'conditionalPower').filter(effect => effect.skill === skill.id
    && (effect.below == null || target.hp / target.maxHp < effect.below)
    && (!effect.controlled || controlKeys.some(key => activeStatus(state, target.statuses[key]))))
    .reduce((sum, effect) => sum + effect.power, 0);
}
function talentFollowups(state, actor, target, skill, primary = null) {
  const outcome = { splash: [], healSplash: [], healAfter: [], shields: [], guards: [], amplifiedDots: [], dotSplash: [], cooldownRefunds: [] };
  const healedHp = new Map();
  if (skill.effect === 'balance' && target?.id) {
    const total = actor.hp + target.hp, actorHp = Math.max(1, Math.min(total - 1, Math.floor(total * actor.maxHp / (actor.maxHp + target.maxHp))));
    for (const [recipient, shared] of [[actor, actorHp], [target, total - actorHp]]) healedHp.set(recipient.id, shared + healingValues(state, recipient, skill.power, false, shared).amount);
  } else if (skill.type === 'heal' && target?.id) {
    healedHp.set(target.id, target.hp + healingValues(state, target, skill.power + hotBurstBonus(state, actor, target, skill) + conditionalPowerBonus(state, actor, target, skill), skill.effect === 'cleanse').amount);
  }
  const extraHeal = (recipient, power) => {
    const hp = healedHp.get(recipient.id) ?? recipient.hp, values = hp > 0 ? healingValues(state, recipient, power, false, hp) : { amount: 0, rawAmount: 0, blocked: true, reduced: false };
    healedHp.set(recipient.id, hp + values.amount); return values;
  };
  for (const effect of talentEffects(actor, 'splash')) if (effect.skill === skill.id && target?.id && target.side !== actor.side) {
    for (const unit of state.units.filter(unit => alive(unit) && unit.id !== target.id && unit.side !== actor.side && distance(unit, target) <= effect.radius && getClockLineOfSight(state, target, unit))) {
      outcome.splash.push({ targetId: unit.id, ...damageValues(state, unit, effect.power, true), talentId: effect.talentId, talentName: effect.talentName });
    }
  }
  if (primary && skill.type === 'attack') {
    const shadow = { ...actor, statuses: structuredClone(actor.statuses) };
    const hits = [...(primary.hits || (target?.id ? [{ targetId: target.id, amount: primary.amount }] : [])), ...outcome.splash];
    for (const hit of hits) {
      const victim = byId(state, hit.targetId), reflecting = victim && protection(state, victim, 'reflecting');
      if (reflecting && hit.amount > 0 && alive(shadow) && victim.id !== actor.id) applyDamage(state, shadow, damageValues(state, shadow, Math.ceil(hit.amount * reflecting.reflect / 100)));
    }
    healedHp.set(actor.id, shadow.hp);
  }
  for (const effect of talentEffects(actor, 'healSplash')) if (effect.skill === skill.id && target?.id && target.side === actor.side) {
    for (const unit of state.units.filter(unit => alive(unit) && unit.id !== target.id && unit.side === actor.side && distance(unit, target) <= effect.radius && getClockLineOfSight(state, target, unit))) {
      outcome.healSplash.push({ targetId: unit.id, ...extraHeal(unit, effect.power), talentId: effect.talentId, talentName: effect.talentName });
    }
  }
  for (const effect of talentEffects(actor, 'healAfter')) if (effect.skill === skill.id) {
    const unit = effect.target === 'self' ? actor : target;
    if (unit?.id && unit.side === actor.side) outcome.healAfter.push({ targetId: unit.id, ...extraHeal(unit, effect.power), talentId: effect.talentId, talentName: effect.talentName });
  }
  for (const effect of talentEffects(actor, 'shield')) if (effect.skill === skill.id) {
    const unit = effect.target === 'self' ? actor : target;
    if (unit?.id && unit.side === actor.side) outcome.shields.push({ targetId: unit.id, power: effect.power, duration: effect.duration, talentId: effect.talentId, talentName: effect.talentName });
  }
  for (const effect of talentEffects(actor, 'guardAfter')) if (effect.skill === skill.id) {
    const unit = effect.target === 'self' ? actor : target;
    if (unit?.id && unit.side === actor.side) outcome.guards.push({ targetId: unit.id, power: effect.power, duration: effect.duration, talentId: effect.talentId, talentName: effect.talentName });
  }
  for (const effect of talentEffects(actor, 'amplifyDots')) if (effect.skill === skill.id && target?.id && target.side !== actor.side) {
    for (const key of ownedDots(state, actor, target)) {
      const dot = target.statuses[key], basePower = dot.basePower ?? dot.power;
      outcome.amplifiedDots.push({ targetId: target.id, key, basePower, power: Math.ceil(basePower * effect.ratio), beforePower: dot.power,
        beforeTicks: dot.ticks, ticks: Math.max(dot.ticks, effect.refreshTicks || 0), nextTick: dot.nextTick, talentId: effect.talentId, talentName: effect.talentName });
    }
  }
  for (const effect of talentEffects(actor, 'dotSplash')) if (effect.skill === skill.id && skill.effect === 'dot' && target?.id && target.side !== actor.side) {
    for (const unit of state.units.filter(unit => alive(unit) && unit.id !== target.id && unit.side !== actor.side && distance(unit, target) <= effect.radius && getClockLineOfSight(state, target, unit))) {
      outcome.dotSplash.push({ targetId: unit.id, key: skill.dotKey, power: skill.dotPower, ticks: skill.dotTicks,
        every: skill.dotEvery, nextTick: Math.min(unit.statuses[skill.dotKey]?.nextTick ?? Infinity, state.tick + skill.dotEvery), talentId: effect.talentId, talentName: effect.talentName });
    }
  }
  for (const effect of talentEffects(actor, 'cooldownRefund')) if (effect.trigger === skill.id) {
    const beforeReadyAt = actor.cooldowns[effect.skill] || 0;
    const readyAt = Math.max(state.tick, beforeReadyAt - effect.amount);
    if (beforeReadyAt > state.tick) outcome.cooldownRefunds.push({ skillId: effect.skill, beforeReadyAt, readyAt,
      amount: beforeReadyAt - readyAt, talentId: effect.talentId, talentName: effect.talentName });
  }
  return outcome;
}
function hotBurstBonus(state, actor, target, skill) {
  if (!target?.statuses || !hotKeys.some(key => activeStatus(state, target.statuses[key]) && target.statuses[key].ticks > 0 && target.statuses[key].sourceId === actor.id)) return 0;
  return talentEffects(actor, 'hotBurst').filter(effect => effect.skill === skill.id).reduce((sum, effect) => sum + effect.power, 0);
}
function usefulTalentHealing(state, actor, target, skill) {
  if (!actor.talents) return false;
  const effects = talentFollowups(state, actor, target, skill);
  return [...effects.healSplash, ...effects.healAfter].some(value => value.amount > 0) || effects.shields.some(value => value.power > (activeStatus(state, byId(state, value.targetId).statuses.barrier) ? byId(state, value.targetId).statuses.barrier.amount : 0)) || effects.guards.some(value => value.power > currentReduction(state, byId(state, value.targetId)));
}

function talentSkillText(skill) {
  const timing = `再次行动需${skill.timeCost}刻，冷却${skill.cooldown}刻。`;
  let summary, description;
  switch (skill.effect) {
    case 'dot': summary = `伤害${skill.power} · 持续${skill.dotPower}×${skill.dotTicks}`; description = `先造成${skill.power}伤害，再每${skill.dotEvery}刻造成${skill.dotPower}伤害，共${skill.dotTicks}次。刷新只补足次数，不叠加，也不推迟下一次伤害。`; break;
    case 'hot': summary = skill.power ? `治疗${skill.power}＋后续${skill.hotPower}×${skill.hotTicks}` : `每${skill.hotEvery}刻治疗${skill.hotPower} · 共${skill.hotTicks}次`; description = `${skill.power ? `立即治疗${skill.power}，再` : ''}每${skill.hotEvery}刻恢复${skill.hotPower}生命，共${skill.hotTicks}次。刷新只补足次数，不叠加，也不推迟下一次治疗。`; break;
    case 'field': {
      const gains = [skill.damageBonus ? `增伤${skill.damageBonus}` : '', skill.reduction ? `减伤${skill.reduction}%` : '', skill.immune ? '免控' : '', skill.displacementImmune ? '免击退牵引' : ''].filter(Boolean);
      summary = skill.dispelEvery ? `落地及每${skill.dispelEvery}刻驱散 · ${skill.duration}刻` : `${skill.breaksControl ? '范围解控 · ' : ''}${gains.join(' · ') || '布置气场'} · ${skill.duration}刻`;
      description = `选择${skill.range}格内地块放置气场，持续${skill.duration}刻。${skill.dispelEvery ? `落地及每${skill.dispelEvery}刻移除场内每个敌人的一个防护，不驱散气场、骑乘、免控或持续治疗。` : [skill.damageBonus ? `场内我方直接攻击额外造成${skill.damageBonus}伤害。` : '', skill.reduction ? `场内我方减伤${skill.reduction}%。` : '', skill.immune ? `免疫眩晕和封招${skill.displacementImmune ? '、击退和牵引' : '，但仍会受到击退和牵引'}。` : '', '离开后失去场内增益。', skill.breaksControl ? '落地解除场内我方眩晕和封招，受控时也可施放。' : ''].join('')}`;
      break;
    }
    case 'explode': summary = `炸脚下气场 · 伤害${skill.power} · 晕${skill.stun}刻`; description = `引爆覆盖自身的全部敌我气场，再对其覆盖的每个敌人造成${skill.power}伤害和${skill.stun}刻眩晕；重叠不重复命中，远处气场保留。`; break;
    case 'mount': summary = `骑乘${skill.duration}刻 · 移动${skill.moveRange}格`; description = `上马后${skill.duration}刻内每次最多移动${skill.moveRange}格，可以使用断魂刺。移动、受击或出招不会提前下马，骑乘时不能重复上马。`; break;
    case 'charge': summary = `突进${skill.power}伤害 · 标记${skill.duration}刻`; description = `上马后冲至${skill.range}格内敌人身旁，造成${skill.power}伤害并标记${skill.duration}刻。不能隔着石柱或落在被占用的格子。`; break;
    case 'chargeFinish': summary = `伤害${skill.power} · 标记＋${skill.bonus}`; description = `造成${skill.power}伤害；目标带有自己施加的断魂刺标记时额外造成${skill.bonus}伤害，并消耗标记。`; break;
    case 'block': summary = `挡${skill.charges}次直伤 · ${skill.duration}刻`; description = `${skill.duration}刻内抵挡${skill.charges}次直接攻击伤害。持续伤害和反弹不消耗抵挡，攻击附带的控制等效果仍会生效。`; break;
    case 'detonate': {
      const renewal = skill.amplifyDotsRefreshTicks ? `，剩余次数补至至少${skill.amplifyDotsRefreshTicks}跳` : '';
      summary = skill.amplifyDotsRatio ? `伤害${skill.power} · 毒伤×${skill.amplifyDotsRatio}${skill.amplifyDotsRefreshTicks ? ' · 续至' + skill.amplifyDotsRefreshTicks + '跳' : ''}` : `伤害${skill.power}＋${skill.detonateRatio != null && skill.detonateRatio !== 1 ? Math.round(skill.detonateRatio * 100) + '%' : ''}剩余持续伤害`;
      description = `${skill.amplifyDotsRatio ? `使自己已有的商阳和兰摧每次伤害提高${Math.round((skill.amplifyDotsRatio - 1) * 100)}%${renewal}。重复强化不叠加，不推迟下一跳，也不会补回已消失的毒；` : `兑现自己施加的商阳和兰摧剩余基础伤害的${Math.round((skill.detonateRatio ?? 1) * 100)}%，`}再造成${skill.power}伤害。${skill.keepDots ? '原有持续伤害保留。' : '持续伤害随后消失。'}目标至少带有其中一种持续伤害。`; break;
    }
    case 'retreat': summary = `位移${skill.range}格${skill.breaksControl ? ' · 解控' : ''}`; description = `移至${skill.range}格内可见空地，不穿柱。${skill.breaksControl ? '解除自身眩晕和封招；受控时可原地解控，不清除持续伤害或禁疗。' : '不能解除普通控制，PVE中可挣脱岑伤的玄冥锁。'}普通移动后接此招至少等待2刻。`; break;
    case 'knockback': summary = `伤害${skill.power} · 击退${skill.pushDistance}格`; description = `造成${skill.power}伤害，向远离自己的方向击退最多${skill.pushDistance}格。柱子、角色与边界阻挡位移，目标自身免控与镇山河可以抵挡击退。`; break;
    case 'pull': summary = `拉近最多${skill.pullDistance}格`; description = `牵引${skill.range}格内敌人，最多拉近${skill.pullDistance}格。柱子、角色与自己身前阻挡位移；目标免控或镇山河可抵挡牵引。`; break;
    case 'guard': summary = `减伤${skill.power}% · ${skill.duration}刻`; description = `使自己或队友减伤${skill.power}%，持续${skill.duration}刻。多种减伤只取最高值，施放者倒下后结束。`; break;
    case 'healGuard': summary = `治疗${skill.power} · 减伤${skill.reduction}%`; description = `立即恢复${skill.power}生命，随后${skill.duration}刻内减伤${skill.reduction}%。多种减伤只取最高值。`; break;
    case 'cleanse': summary = `清除负面 · 治疗${skill.power}`; description = `先清除目标身上的普通负面状态，再恢复${skill.power}生命。首领的内力震荡不属于可净化状态。`; break;
    case 'balance': summary = `平衡血量 · 各治疗${skill.power}`; description = `将自己与队友的现有生命按最大生命比例重新分配，再各治疗${skill.power}。生命转移不受禁疗影响，后续治疗仍受禁疗和减疗影响；不能对自己使用。`; break;
    case 'seal': summary = `伤害${skill.power} · 出招后多等2刻`; description = `造成${skill.power}伤害。目标下次行动后额外等待2刻，${skill.duration}刻内未触发则消失；免控可抵挡封招。`; break;
    case 'stun': summary = `眩晕${skill.stun}刻`; description = `令目标眩晕${skill.stun}刻，可被净化解除。解除后获得2刻免控；不能控制免控目标，也不会延长已有眩晕。`; break;
    case 'evasion': summary = `解控免控 · 减伤${skill.power}%`; description = `解除自身眩晕和封招，获得${skill.duration}刻免控与${skill.power}%减伤。持续伤害、禁疗、减疗和冲锋标记保留。`; break;
    case 'reflect': summary = `减伤${skill.reduction}% · 反弹${skill.reflect}%`; description = `${skill.duration}刻内减伤${skill.reduction}%，受到直接攻击后反弹实际扣血的${skill.reflect}%。持续伤害不触发，反弹不能再次反弹。`; break;
    case 'antiheal': summary = `伤害${skill.power} · 禁疗${skill.duration}刻`; description = `造成${skill.power}伤害，使目标${skill.duration}刻内无法接受治疗。禁疗可被净化解除。`; break;
    default: summary = skill.type === 'heal' ? `治疗${skill.power}` : `伤害${skill.power}`; description = skill.type === 'heal' ? `立即恢复${skill.power}生命，可以治疗自己。` : `造成${skill.power}伤害。`;
  }
  return { summary, description: description + timing };
}
/** The only skill derivation path used by cards, targeting, preview, execution and AI. */
export function getClockSkill(state, unitId, skillId) {
  const base = CLOCK_SKILLS[skillId], unit = byId(state, unitId);
  if (!base || !unit?.talents || !XINFA_SKILLS[skillId]) return base;
  const defs = selectedTalents(unit), skill = { ...base }, notes = [];
  for (const def of defs) {
    for (const [key, value] of Object.entries(def.skillMods?.[skillId] || {})) skill[key] = (skill[key] || 0) + value;
    Object.assign(skill, def.skillSet?.[skillId] || {});
    const effect = def.effect || {};
    if (effect.keepDots) skill.keepDots = true;
    if (effect.amplifyDots?.skill === skillId) {
      skill.amplifyDotsRatio = effect.amplifyDots.ratio;
      skill.amplifyDotsRefreshTicks = effect.amplifyDots.refreshTicks || 0;
    }
    if (def.skillMods?.[skillId] || def.skillSet?.[skillId] || Object.values(effect).some(value => value && typeof value === 'object' && (value.skill === skillId || value.trigger === skillId)) || (effect.keepDots && skill.effect === 'detonate') || (effect.blockCounter && skill.effect === 'block')) notes.push(`${def.name}：${def.description}`);
  }
  const combo = unit.statuses.talentCombo;
  if (activeStatus(state, combo) && combo.skillId === skillId) {
    skill.power += combo.power || 0;
    if (combo.timeCost != null) skill.timeCost = combo.timeCost;
    skill.comboConsumed = true;
  }
  skill.power = Math.max(0, skill.power || 0); skill.timeCost = Math.max(1, skill.timeCost || 1); skill.cost = skill.timeCost;
  skill.cooldown = Math.max(0, skill.cooldown || 0);
  skill.range = Math.max(0, skill.range || 0);
  for (const key of ['duration', 'dotTicks', 'dotEvery', 'hotTicks', 'hotEvery', 'dispelEvery', 'charges']) if (skill[key] != null) skill[key] = Math.max(1, skill[key]);
  const text = talentSkillText(skill);
  skill.summary = text.summary + (skill.comboConsumed ? ' · 奇穴强化' : '');
  skill.description = text.description + (notes.length ? '\n' + notes.join('\n') : '');
  skill.talentNotes = notes; skill.appliedTalentIds = defs.map(def => def.id);
  return skill;
}
function initializeClockTalents(state, options) {
  if (!options.talentsEnabled && !options.playerTalents && !options.enemyTalents) return;
  state.talentsEnabled = true;
  for (const unit of state.units) if (XINFA_ROLES[unit.role]) {
    const input = (unit.side === 'player' ? options.playerTalents : options.enemyTalents)?.[unit.role];
    unit.talents = structuredClone(input == null ? getDefaultTalentLoadout(unit.role) : validateTalentLoadout(unit.role, input));
  }
}

function hasNegative(state, unit) { return negativeKeys.some(key => activeStatus(state, unit.statuses[key])); }
function liveFields(state) { return (state.fields || []).filter(field => field.expiresAt > state.tick && alive(byId(state, field.sourceId))); }
export function getClockFields(state) { return structuredClone(liveFields(state)); }
// Half-width of each row, indexed by distance from the center row.
// Pillars remain part of the footprint; only the board edge clips its outline.
const fieldRows = { 1: [1, 1], 2: [2, 2, 1] };
export function pointInClockField(point, field, state = null) {
  state ||= field?.board ? { board: field.board } : null;
  if (!point || !field || !inside(state, point.x, point.y)) return false;
  const dx = Math.abs(point.x - field.x), dy = Math.abs(point.y - field.y);
  return dx <= (fieldRows[field.radius]?.[dy] ?? -1);
}
export function getClockFieldCells(field, state = null) {
  state ||= field?.board ? { board: field.board } : null;
  const cells = [];
  for (let y = 0; y < getClockBoard(state).height; y++) for (let x = 0; x < getClockBoard(state).width; x++) {
    if (pointInClockField({ x, y }, field, state)) cells.push({ x, y });
  }
  return cells;
}
function fieldsAt(state, unit) { return liveFields(state).filter(field => field.side === unit.side && pointInClockField(unit, field, state)); }
function isImmune(state, unit) { return (state.mode === 'pve' && unit.role === 'censhang') || activeStatus(state, unit.statuses.immune) || fieldsAt(state, unit).some(field => field.immune); }
function isDisplacementImmune(state, unit) { return (state.mode === 'pve' && unit.role === 'censhang') || activeStatus(state, unit.statuses.immune) || fieldsAt(state, unit).some(field => field.displacementImmune); }
function fieldsToExplode(state, actor) { return liveFields(state).filter(field => pointInClockField(actor, field, state)); }
function breakStunReadyAt(state, unit) {
  if (!alive(unit) || !activeStatus(state, unit.statuses.stunned)) return Infinity;
  let earliest = Infinity;
  for (const id of CLOCK_ROLES[unit.role].skills) {
    const skill = getClockSkill(state, unit.id, id);
    if (!breaksControl(skill)) continue;
    const at = Math.max(state.tick, unit.readyAt, unit.cooldowns[id] || 0);
    if (at >= unit.statuses.stunned.expiresAt || at >= earliest) continue;
    const future = { ...state, tick: at };
    if (skill.target === 'ground') {
      // Check actual legal destinations at the predicted time. Taiyin can also
      // stay in its own cell when clearing a control, even if surrounded.
      let hasDestination = false;
      for (let y = 0; y < getClockBoard(state).height && !hasDestination; y++) for (let x = 0; x < getClockBoard(state).width; x++) {
        if (groundTargetAllowed(future, unit, skill, { x, y })) { hasDestination = true; break; }
      }
      if (!hasDestination) continue;
    } else if (!targetAllowed(future, unit, skill, unit)) continue;
    earliest = at;
  }
  return earliest;
}
function canBreakStun(state, unit) {
  return breakStunReadyAt(state, unit) <= state.tick;
}
function effectiveReadyAt(state, unit) {
  const ordinary = Math.max(unit.readyAt, activeStatus(state, unit.statuses.stunned) ? unit.statuses.stunned.expiresAt : 0);
  return Math.min(ordinary, breakStunReadyAt(state, unit));
}
function snapshot(state) {
  const { events, log, ...value } = state;
  return structuredClone(value);
}
function emit(state, type, message, details = {}) {
  if (state.mode === 'pve') refreshPveCast(state);
  const event = { id: ++state.eventId, type, tick: state.tick, ...(state.mode === 'pve' ? { at: state.tick } : {}),
    ...(state.pve?.wave ? { at: state.tick, subtick: state.pve.wave.subtick, pulseIndex: state.pve.wave.index } : {}), ...details };
  if (message) { event.message = message; state.log.push(message); }
  event.snapshot = snapshot(state);
  state.events.push(event);
  return event;
}
const failure = error => ({ ok: false, error, events: [] });
const success = state => ({ ok: true, events: state.events.slice() });
function clearEvents(state) { state.events = []; }

export function validateClockLineup(lineup, label = '阵容') {
  if (!Array.isArray(lineup) || lineup.length !== 3) throw new Error(`${label}必须选择三个心法。`);
  if (new Set(lineup).size !== 3) throw new Error(`${label}不能重复选择同一心法。`);
  if (lineup.some(id => typeof id !== 'string' || !Object.hasOwn(XINFA_ROLES, id))) throw new Error(`${label}包含未支持的心法。`);
  return [...lineup];
}
export function createClockGame(mode = 'guided', options = {}) {
  if (mode === 'pve') return createPveGame(options);
  mode = ['standard', 'tempo'].includes(mode) ? mode : 'guided';
  const lesson = mode === 'tempo';
  if (!options || typeof options !== 'object' || Array.isArray(options)) throw new Error('阵容选项必须是对象。');
  const custom = mode === 'standard' && (Object.hasOwn(options, 'playerLineup') || Object.hasOwn(options, 'enemyLineup'));
  const lineups = custom ? { player: validateClockLineup(options.playerLineup, '我方阵容'), enemy: validateClockLineup(options.enemyLineup, '敌方阵容') }
    : { player: ['vanguard', 'mage', 'healer'], enemy: ['vanguard', 'mage', 'healer'] };
  const positions = {
    player: { vanguard: [3, 3], mage: [2, 2], healer: [2, 4] },
    enemy: { vanguard: [mode === 'standard' ? 5 : 4, 3], mage: [6, 2], healer: [6, 4] },
  };
  const state = { mode, board: structuredClone(BOARD), tick: lesson ? 10 : 0, side: 'player', lastSide: null, activeActor: null, moved: false,
    units: [], scores: { player: 0, enemy: 0 }, winner: null, log: [], events: [], eventId: 0,
    lastAction: null, lastScoreTick: lesson ? 10 : 0, actions: 0, fields: [], fieldId: 0, lineups, customLineups: custom };
  for (const side of ['player', 'enemy']) {
    const ordered = [...lineups[side]].sort((a, b) => ['vanguard', 'mage', 'healer'].indexOf(CLOCK_ROLES[a].kind) - ['vanguard', 'mage', 'healer'].indexOf(CLOCK_ROLES[b].kind));
    for (const role of lineups[side]) {
      const spec = CLOCK_ROLES[role], slot = ['vanguard', 'mage', 'healer'][ordered.indexOf(role)];
      const [x, y] = positions[side][custom ? slot : role];
      const hp = spec.maxHp;
      state.units.push({ id: `${side === 'player' ? 'p' : 'e'}-${role}`, side, role, kind: spec.kind, name: spec.name,
        hp, maxHp: spec.maxHp, x, y, spawnRow: y, readyAt: lesson ? 14 : 0, respawnAt: null, cooldowns: {}, statuses: {} });
    }
  }
  initializeClockTalents(state, options);
  if (lesson) {
    Object.assign(byId(state, 'p-vanguard'), { hp: 40, readyAt: 10 });
    Object.assign(byId(state, 'e-vanguard'), { hp: 70, readyAt: 13 });
  }
  emit(state, 'turn', lesson
    ? '抢先手练习：T10开始，我方先锋40血，敌方先锋70血、T13就绪；其余角色T14就绪。任一先锋倒下即结束，这不是完整对局。'
    : mode === 'guided'
    ? '时钟练习：双方先锋贴身。选一人移动、出一招；恢复时间决定下次出手机会。'
    : '敌方全灭或只剩治疗心法时获胜。每人出招后分别等待，倒下后不能复活。', { side: 'player', readyIds: state.units.filter(u => u.side === 'player' && u.readyAt <= state.tick).map(u => u.id) });
  return state;
}

function actionError(state, unit, ignoreStun = false, pveDecision = false) {
  if (state.winner) return '对局已经结束。';
  if (state.mode === 'pve' && state.pve?.wave) return '圆环正在扩散，结束后再行动。';
  if (!unit) return '找不到这名角色。';
  if (!alive(unit)) return '该角色已倒下。';
  if (state.mode === 'pve' && unit.side === 'player' && unit.pveDecidedAt === state.tick) return '本刻已经行动，下一刻再选择。';
  if (!pveDecision && unit.readyAt > state.tick) return `正在恢复，T${unit.readyAt}可再次行动。`;
  if (!ignoreStun && activeStatus(state, unit.statuses.stunned)) return `受到控制，T${unit.statuses.stunned.expiresAt}解除。`;
  if (unit.side !== state.side) return '尚未轮到这一方。';
  if (state.activeActor && state.activeActor !== unit.id) return '移动已经确认，请完成当前角色的一招或结束行动。';
  return null;
}
export function getClockActionState(state, unitId) {
  const unit = byId(state, unitId), reason = actionError(state, unit, unit && canBreakStun(state, unit));
  const readyAt = unit ? effectiveReadyAt(state, unit) : 0;
  const pveMember = state.mode === 'pve' && unit?.side === 'player';
  const decisionReason = pveMember ? actionError(state, unit, true, true) : reason;
  const moved = state.activeActor === unitId && state.moved || pveMember && unit.pveMovedAt === state.tick;
  return { ready: !reason, reason, decisionReady: !decisionReason, decisionReason, canWait: !decisionReason,
    active: state.activeActor === unitId, canMove: !decisionReason && !moved && !activeStatus(state, unit.statuses.stunned) && !activeStatus(state, unit.statuses.xuanming),
    readyAt, remaining: unit ? Math.max(0, readyAt - state.tick) : 0,
    respawnAt: unit?.respawnAt ?? null, moved: !!moved };
}
export function getClockMoveRange(state, unitId) {
  const actor = byId(state, unitId);
  if (!actor) return 0;
  const mounted = actor.statuses.mounted;
  return activeStatus(state, mounted) ? (mounted.moveRange ?? CLOCK_SKILLS.aoxue_renchicheng.moveRange) : CLOCK_RULES.moveRange;
}
function reachable(state, actor) {
  const occupied = new Set(state.units.filter(unit => alive(unit) && unit.id !== actor.id).map(unit => `${unit.x},${unit.y}`));
  const result = [{ x: actor.x, y: actor.y, distance: 0 }], visited = new Set([`${actor.x},${actor.y}`]), moveRange = getClockMoveRange(state, actor.id);
  for (let index = 0; index < result.length; index++) {
    const point = result[index];
    if (point.distance >= moveRange) continue;
    for (const [dx, dy] of [[1, 0], [0, -1], [0, 1], [-1, 0]]) {
      const x = point.x + dx, y = point.y + dy, key = `${x},${y}`;
      if (!inside(state, x, y) || pillar(state, x, y) || occupied.has(key) || visited.has(key)) continue;
      visited.add(key); result.push({ x, y, distance: point.distance + 1 });
    }
  }
  return result;
}
export function getClockMoves(state, unitId) {
  const actor = byId(state, unitId);
  return getClockActionState(state, unitId).canMove ? reachable(state, actor) : [];
}
function actionTime(state, actor, base, ignoreSeal = false) {
  const moved = state.activeActor === actor.id && state.moved;
  const sealExtra = !ignoreSeal && activeStatus(state, actor.statuses.sealed) ? actor.statuses.sealed.extraTime : 0;
  return Math.max(base, moved ? 2 : 1) + (sealExtra || 0);
}
function talentGuardValue(state, value) {
  if (!value) return null;
  const entries = (value.entries || [value]).filter(entry => entry.expiresAt > state.tick && alive(byId(state, entry.sourceId)));
  if (!entries.length) return null;
  const best = [...entries].sort((a, b) => b.power - a.power || b.expiresAt - a.expiresAt)[0];
  return { name: best.name, sourceId: best.sourceId, power: best.power, expiresAt: Math.max(...entries.map(entry => entry.expiresAt)), entries };
}
function refreshTalentGuard(state, unit) {
  const old = unit.statuses.talentGuard; if (!old?.entries) return;
  const current = talentGuardValue(state, old);
  if (!current) { removeStatuses(state, unit, ['talentGuard'], `${unitName(unit)}的奇穴保护结束。`); return; }
  if (current.entries.length !== old.entries.length || current.power !== old.power || current.sourceId !== old.sourceId) {
    unit.statuses.talentGuard = current;
    emit(state, 'status', `${unitName(unit)}的奇穴保护更新为减伤${current.power}%。`, { targetId: unit.id, status: 'talentGuard', name: current.name, statusValue: structuredClone(current) });
  }
}

function protection(state, unit, key) {
  const value = unit.statuses[key];
  if (key === 'talentGuard') return talentGuardValue(state, value);
  return activeStatus(state, value) && alive(byId(state, value.sourceId)) ? value : null;
}
export function getClockSkillState(state, unitId, skillId) {
  const actor = byId(state, unitId), skill = getClockSkill(state, unitId, skillId);
  const cleansesSelf = skillId === 'clarity' || breaksControl(skill);
  let reason = actionError(state, actor, breaksControl(skill));
  if (!reason && (!skill || !CLOCK_ROLES[actor.role].skills.includes(skillId))) reason = '该角色没有此技能。';
  const readyAt = actor?.cooldowns[skillId] || 0, remaining = Math.max(0, readyAt - state.tick);
  if (!reason && activeStatus(state, actor.statuses.xuanming) && skillId !== 'shared_nieyun') reason = '玄冥锁中只能使用蹑云逐月脱身。';
  if (!reason && remaining) reason = `技能冷却中，T${readyAt}恢复。`;
  if (!reason && skillId === 'ironwall' && (protection(state, actor, 'ironwall') || protection(state, actor, 'guarded'))) reason = '已有同等或更强减伤。';
  if (!reason && skillId === 'barrier' && activeStatus(state, actor.statuses.barrier) && actor.statuses.barrier.amount > 0) reason = '灵盾仍在生效。';
  if (!reason && skillId === 'rally' && activeStatus(state, actor.statuses.rallied)) reason = '战意尚未消耗。';
  if (!reason && skillId === 'clarity' && !hasNegative(state, actor)) reason = '没有需要解除的负面效果。';
  if (!reason && skill?.effect === 'mount' && activeStatus(state, actor.statuses.mounted)) reason = '已经在马上。';
  if (!reason && skill?.effect === 'block' && protection(state, actor, 'yushou')?.charges > 0) reason = '御仍在保护中。';
  if (!reason && skill?.effect === 'charge' && !activeStatus(state, actor.statuses.mounted)) reason = '需要先施放任驰骋进入骑乘。';
  if (!reason && skill?.effect === 'explode') {
    if (!fieldsToExplode(state, actor).length) reason = '需要有气场覆盖自身。';
  }
  const cost = actor && skill ? actionTime(state, actor, skill.timeCost, cleansesSelf) : 0;
  return { ready: !reason, reason, cost, timeCost: cost, baseTime: skill?.timeCost || 0, remaining,
    readyAt, cooldown: skill?.cooldown || 0, nextReadyAt: state.tick + cost,
    sealExtra: actor && !cleansesSelf && activeStatus(state, actor.statuses.sealed) ? 2 : 0 };
}
function targetAllowed(state, actor, skill, target) {
  if (skill.target === 'ground') return groundTargetAllowed(state, actor, skill, target);
  if (!alive(target)) return false;
  const hostile = skill.type === 'attack' || skill.type === 'control';
  if (hostile ? target.side === actor.side : target.side !== actor.side) return false;
  if (skill.target === 'self' && target.id !== actor.id) return false;
  if (distance(actor, target) > skill.range || !getClockLineOfSight(state, actor, target)) return false;
  if (skill.id === 'guard' && protection(state, target, 'guarded')) return false;
  if (['heal', 'firstaid'].includes(skill.id) && target.hp >= target.maxHp) return false;
  if (skill.id === 'cleanse' && target.hp >= target.maxHp && !hasNegative(state, target)) return false;
  if (skill.effect === 'detonate' && !ownedDots(state, actor, target).length) return false;
  if (skill.effect === 'charge' && !chargeDestination(state, actor, target)) return false;
  if (skill.effect === 'stun' && (isImmune(state, target) || activeStatus(state, target.statuses.stunned))) return false;
  if (skill.effect === 'dispel' && !dispelCandidate(state, target)) return false;
  if (skill.effect === 'pull' && !pullPreview(state, actor, target, skill.pullDistance).pullTo) return false;
  if (skill.effect === 'balance' && (target.id === actor.id || (target.hp >= target.maxHp && actor.hp >= actor.maxHp))) return false;
  if (XINFA_SKILLS[skill.id] && skill.type === 'heal' && !['hot', 'healGuard', 'balance'].includes(skill.effect)
    && target.hp >= target.maxHp && !(skill.effect === 'cleanse' && hasNegative(state, target)) && !usefulTalentHealing(state, actor, target, skill)) return false;
  return true;
}
export function getClockTargets(state, unitId, skillId) {
  if (!getClockSkillState(state, unitId, skillId).ready) return [];
  const actor = byId(state, unitId), skill = getClockSkill(state, unitId, skillId);
  if (skill.target === 'ground') return [];
  return state.units.filter(target => targetAllowed(state, actor, skill, target)).map(target => target.id);
}
function groundTargetAllowed(state, actor, skill, point) {
  if (!point || !inside(state, point.x, point.y) || pillar(state, point.x, point.y)
    || distance(actor, point) > skill.range || !getClockLineOfSight(state, actor, point)) return false;
  if (skill.effect !== 'retreat') return true;
  if (point.x === actor.x && point.y === actor.y) return !!skill.breaksControl && controlKeys.some(key => activeStatus(state, actor.statuses[key]));
  return clearCell(state, point.x, point.y);
}
export function getClockGroundTargets(state, unitId, skillId) {
  if (!getClockSkillState(state, unitId, skillId).ready) return [];
  const actor = byId(state, unitId), skill = getClockSkill(state, unitId, skillId);
  if (skill.target !== 'ground') return [];
  const cells = [];
  for (let y = 0; y < getClockBoard(state).height; y++) for (let x = 0; x < getClockBoard(state).width; x++) {
    if (groundTargetAllowed(state, actor, skill, { x, y })) cells.push({ x, y });
  }
  return cells;
}
function damageValues(state, target, rawAmount, direct = false) {
  if (state.mode === 'pve' && target.id === state.pve?.bossId && state.pve.vulnerableUntil > state.tick) rawAmount = Math.ceil(rawAmount * 1.5);
  const guarded = protection(state, target, 'guarded'), ironwall = protection(state, target, 'ironwall');
  const reduction = Math.max(0, ...protectionKeys.map(key => protection(state, target, key)?.power || 0), ...fieldsAt(state, target).map(field => field.reduction || 0)) / 100;
  const reduced = Math.ceil(rawAmount * (1 - reduction));
  const shield = activeStatus(state, target.statuses.barrier) ? target.statuses.barrier.amount : 0;
  const blockedByYu = direct && rawAmount > 0 && protection(state, target, 'yushou')?.charges > 0;
  if (blockedByYu) return { amount: 0, rawAmount, reduction, mitigated: rawAmount, absorbed: 0,
    remainingBarrier: shield, guarded: !!guarded, ironwall: !!ironwall, blockedByYu: true };
  const absorbed = Math.min(shield, reduced);
  return { amount: Math.min(target.hp, reduced - absorbed), rawAmount, reduction, mitigated: rawAmount - reduced,
    absorbed, remainingBarrier: shield - absorbed, guarded: !!guarded, ironwall: !!ironwall, blockedByYu: false };
}
function dispelCandidate(state, target) {
  const block = protection(state, target, 'yushou');
  if (block?.charges > 0) return { key: 'yushou', name: block.name || '御', value: block };
  const candidates = protectionKeys.map(key => ({ key, value: protection(state, target, key) }))
    .filter(entry => entry.value?.power > 0);
  const barrier = target.statuses.barrier;
  const strongest = candidates.sort((a, b) => b.value.power - a.value.power)[0]
    || (activeStatus(state, barrier) && barrier.amount > 0 ? { key: 'barrier', value: barrier } : null);
  if (!strongest) return null;
  const names = { guarded: '护持', ironwall: '铁衣', chunni: '春泥护花', fengxiu: '风袖低昂', evasion: '鹊踏枝', reflecting: '罗汉金身', barrier: '护盾' };
  return { ...strongest, name: strongest.value.name || names[strongest.key] };
}
function fieldDispels(state, field) {
  return state.units.filter(unit => alive(unit) && unit.side !== field.side && pointInClockField(unit, field, state))
    .flatMap(unit => {
      const candidate = dispelCandidate(state, unit);
      return candidate ? [{ targetId: unit.id, dispelledKey: candidate.key, dispelledName: candidate.name }] : [];
    });
}
function healingValues(state, target, power, cleansed = false, hp = target.hp) {
  const blocked = !cleansed && activeStatus(state, target.statuses.noHeal);
  const reduced = !cleansed && activeStatus(state, target.statuses.breached);
  const rawAmount = blocked ? 0 : Math.ceil(power * (reduced ? 0.5 : 1));
  return { amount: Math.min(target.maxHp - hp, rawAmount), rawAmount, blocked, reduced };
}
function ownedDots(state, actor, target) {
  return ['shangyang', 'lancui'].filter(key => activeStatus(state, target.statuses[key]) && target.statuses[key].sourceId === actor.id && target.statuses[key].ticks > 0);
}
function directBonus(state, actor) { return Math.max(0, ...fieldsAt(state, actor).map(field => field.damageBonus || 0)); }
function clearCell(state, x, y) { return inside(state, x, y) && !pillar(state, x, y) && !state.units.some(unit => alive(unit) && unit.x === x && unit.y === y); }
function chargeDestination(state, actor, target) {
  return [[-1, 0], [0, -1], [0, 1], [1, 0]].map(([dx, dy]) => ({ x: target.x + dx, y: target.y + dy }))
    .filter(p => ((p.x === actor.x && p.y === actor.y) || clearCell(state, p.x, p.y)) && getClockLineOfSight(state, actor, p))
    .sort((a, b) => distance(a, actor) - distance(b, actor) || a.y - b.y || a.x - b.x)[0] || null;
}
function pushDestination(state, actor, target) {
  if (isDisplacementImmune(state, target)) return null;
  const x = target.x + Math.sign(target.x - actor.x), y = target.y + Math.sign(target.y - actor.y);
  return distance(actor, target) === 1 && clearCell(state, x, y) ? { x, y } : null;
}
function knockbackPreview(state, actor, target, steps) {
  const path = [], from = { x: target.x, y: target.y };
  const immune = isDisplacementImmune(state, target);
  if (immune) return { pushTo: null, pushPath: path, pushDistance: 0, controlBlocked: true, blockedReason: '目标免疫击退' };
  const dx = target.x - actor.x, dy = target.y - actor.y, scale = Math.max(Math.abs(dx), Math.abs(dy));
  let blockedReason = '';
  for (let i = 1; i <= steps; i++) {
    const point = { x: from.x + Math.round(dx / scale * i), y: from.y + Math.round(dy / scale * i) };
    const previous = path.at(-1) || from;
    if (!inside(state, point.x, point.y)) blockedReason = '已到棋盘边缘';
    else if (pillar(state, point.x, point.y) || !getClockLineOfSight(state, previous, point)) blockedReason = '被石柱挡住';
    else if (!clearCell(state, point.x, point.y)) blockedReason = '被其他角色挡住';
    if (blockedReason) break;
    path.push(point);
  }
  return { pushTo: path.at(-1) || null, pushPath: path, pushDistance: path.length, controlBlocked: false, blockedReason };
}
function pullPreview(state, actor, target, steps) {
  const path = [], from = { x: target.x, y: target.y };
  if (isDisplacementImmune(state, target)) return { pullTo: null, pullPath: path, pullDistance: 0, controlBlocked: true, blockedReason: '目标免疫牵引' };
  const dx = actor.x - target.x, dy = actor.y - target.y, scale = Math.max(Math.abs(dx), Math.abs(dy));
  let blockedReason = '';
  for (let i = 1; i <= Math.min(steps, scale); i++) {
    const point = { x: from.x + Math.round(dx / scale * i), y: from.y + Math.round(dy / scale * i) };
    const previous = path.at(-1) || from;
    if (point.x === actor.x && point.y === actor.y) { blockedReason = '已到身旁'; break; }
    if (!inside(state, point.x, point.y) || pillar(state, point.x, point.y) || !getClockLineOfSight(state, previous, point)) blockedReason = '被石柱挡住';
    else if (!clearCell(state, point.x, point.y)) blockedReason = '被其他角色挡住';
    if (blockedReason) break;
    path.push(point);
  }
  return { pullTo: path.at(-1) || null, pullPath: path, pullDistance: path.length, controlBlocked: false, blockedReason };
}
function previewClockSkillBase(state, actorId, skillId, targetInput) {
  const actor = byId(state, actorId), skill = getClockSkill(state, actorId, skillId);
  const target = skill?.target === 'ground' && typeof targetInput === 'object' && targetInput ? targetInput : byId(state, targetInput);
  const targetId = target?.id || null;
  const availability = getClockSkillState(state, actorId, skillId);
  if (!availability.ready) return { ok: false, error: availability.reason, amount: 0, type: 'invalid', ...availability };
  if (!targetAllowed(state, actor, skill, target)) {
    const pull = skill.effect === 'pull' && alive(target) && target.side !== actor.side
      && distance(actor, target) <= skill.range && getClockLineOfSight(state, actor, target) ? pullPreview(state, actor, target, skill.pullDistance) : null;
    return { ok: false, error: pull?.blockedReason || '目标不在范围或视线内，或无需此效果。', amount: 0, type: 'invalid', ...availability, ready: false, ...pull };
  }
  const base = { ok: true, ...availability, actorId, targetId, skillId, amount: 0, type: skill.type,
    note: skill.description, nextReadyAt: state.tick + availability.cost, cooldownReadyAt: state.tick + skill.cooldown,
    talentEffects: { splash: [], healSplash: [], healAfter: [], shields: [], guards: [], amplifiedDots: [], dotSplash: [], cooldownRefunds: [] } };
  if (skill.effect === 'field') {
    const targetPoint = { x: target.x, y: target.y }, field = { ...targetPoint, radius: skill.radius, board: getClockBoard(state) };
    const affected = state.units.filter(u => alive(u) && (skill.dispelEvery ? u.side !== actor.side : u.side === actor.side) && pointInClockField(u, field, state));
    const dispels = skill.dispelEvery ? fieldDispels(state, { ...field, side: actor.side }) : [];
    const clearedControls = skill.breaksControl ? affected.map(unit => ({ targetId: unit.id,
      removedControls: controlKeys.filter(key => activeStatus(state, unit.statuses[key])) })).filter(value => value.removedControls.length) : [];
    // A remote Shanhe does not cleanse its caster. Their seal still costs time
    // and is consumed by the action in the same way as an ordinary skill.
    const cleansesActor = skill.breaksControl && pointInClockField(actor, field, state);
    const cost = actionTime(state, actor, skill.timeCost, cleansesActor);
    return { ...base, cost, timeCost: cost, nextReadyAt: state.tick + cost,
      sealExtra: !cleansesActor && activeStatus(state, actor.statuses.sealed) ? actor.statuses.sealed.extraTime || 0 : 0,
      targetPoint, fieldCells: getClockFieldCells(field), affectedIds: affected.map(u => u.id), dispels, clearedControls };
  }
  if (skill.effect === 'retreat') {
    const targetPoint = { x: target.x, y: target.y };
    return { ...base, targetPoint, retreatTo: targetPoint, removedControls: skill.breaksControl ? controlKeys.filter(key => activeStatus(state, actor.statuses[key])) : [] };
  }
  if (skill.effect === 'pull') return { ...base, ...pullPreview(state, actor, target, skill.pullDistance) };
  if (skill.effect === 'dispel') {
    const protection = dispelCandidate(state, target);
    return { ...base, dispelledKey: protection.key, dispelledName: protection.name };
  }
  if (skill.effect === 'balance') {
    const total = actor.hp + target.hp, actorHp = Math.max(1, Math.min(total - 1, Math.floor(total * actor.maxHp / (actor.maxHp + target.maxHp))));
    const shared = [{ unit: actor, hp: actorHp }, { unit: target, hp: total - actorHp }];
    const outcomes = shared.map(({ unit, hp }) => {
      const heal = healingValues(state, unit, skill.power, false, hp);
      return { targetId: unit.id, beforeHp: unit.hp, sharedHp: hp, afterHp: hp + heal.amount, healing: heal.amount, amount: hp + heal.amount - unit.hp };
    });
    return { ...base, outcomes, amount: outcomes.find(value => value.targetId === target.id).amount,
      totalHealing: outcomes.reduce((sum, value) => sum + value.healing, 0), note: '先均衡现有生命，再分别治疗；总生命转移守恒' };
  }
  if (skill.type === 'heal' || skillId === 'firstaid') {
    const cleanse = skillId === 'cleanse' || skill.effect === 'cleanse';
    const bonus = hotBurstBonus(state, actor, target, skill) + conditionalPowerBonus(state, actor, target, skill);
    const values = healingValues(state, target, skill.power + bonus, cleanse);
    return { ...base, type: 'heal', ...values, talentBonus: bonus,
      ...(skill.effect === 'hot' ? { hot: { name: skill.name, key: skill.hotKey, power: skill.hotPower, ticks: skill.hotTicks,
        every: skill.hotEvery, total: skill.hotPower * skill.hotTicks,
        nextTick: Math.min(target.statuses[skill.hotKey]?.nextTick ?? Infinity, state.tick + skill.hotEvery) } } : {}),
      note: cleanse ? '先净化，再治疗' : values.blocked ? '禁疗：本次治疗为0' : values.reduced ? '破势：受治疗减半' : skill.description };
  }
  if (skill.effect === 'explode') {
    const fields = fieldsToExplode(state, actor), fieldIds = fields.map(field => field.id), consumed = new Set(fieldIds);
    const after = { ...state, fields: (state.fields || []).filter(field => !consumed.has(field.id)) };
    const hits = state.units.filter(u => alive(u) && u.side !== actor.side && fields.some(field => pointInClockField(u, field, state)))
      .map(u => ({ targetId: u.id, ...damageValues(after, u, skill.power + directBonus(after, actor), true),
        controlBlocked: isImmune(after, u) || activeStatus(after, u.statuses.stunned) }));
    return { ...base, type: 'attack', amount: hits.reduce((sum, hit) => sum + hit.amount, 0), hits,
      fields: structuredClone(fields), fieldIds, fieldId: fieldIds[0], note: skill.description };
  }
  if (skill.type === 'attack') {
    const rallyBonus = activeStatus(state, actor.statuses.rallied) ? actor.statuses.rallied.power : 0;
    const dotKeys = skill.effect === 'detonate' ? ownedDots(state, actor, target) : [];
    const detonation = Math.ceil(dotKeys.reduce((sum, key) => sum + target.statuses[key].power * target.statuses[key].ticks, 0) * (skill.detonateRatio ?? 1));
    const chargeBonus = skill.effect === 'chargeFinish' && activeStatus(state, target.statuses.charged) && target.statuses.charged.sourceId === actor.id ? skill.bonus : 0;
    const chargeTo = skill.effect === 'charge' ? chargeDestination(state, actor, target) : null;
    const damage = damageValues(state, target, skill.power + conditionalPowerBonus(state, actor, target, skill) + rallyBonus + directBonus(state, chargeTo ? { ...actor, ...chargeTo } : actor) + detonation + chargeBonus, true);
    const knockback = skill.effect === 'knockback' ? damage.amount >= target.hp
      ? { pushTo: null, pushPath: [], pushDistance: 0, controlBlocked: false, blockedReason: '目标将被击倒' }
      : knockbackPreview(state, actor, target, skill.pushDistance) : null;
    return { ...base, ...damage, rallyConsumed: !!rallyBonus,
      detonation, consumedDots: skill.keepDots ? [] : dotKeys, chargeBonus, chargeTo,
      ...(knockback || { pushTo: skillId === 'breach' ? pushDestination(state, actor, target) : null }),
      ...(skillId === 'bolt' || skill.effect === 'dot' ? { dot: { power: skill.dotPower, ticks: skill.dotTicks, total: skill.dotPower * skill.dotTicks,
        nextTick: Math.min(target.statuses[skill.dotKey || 'burning']?.nextTick ?? Infinity, state.tick + (skill.dotEvery || 2)) } } : {}) };
  }
  return base;
}

export function previewClockSkill(state, actorId, skillId, targetInput) {
  const preview = previewClockSkillBase(state, actorId, skillId, targetInput);
  if (!preview.ok) return preview;
  const actor = byId(state, actorId), skill = getClockSkill(state, actorId, skillId);
  const target = skill.target === 'ground' ? preview.targetPoint : byId(state, preview.targetId);
  preview.talentEffects = talentFollowups(state, actor, target, skill, preview);
  return preview;
}

export function getClockControl(state) {
  // Compatibility for old consumers; pure PvP has no control objective.
  return { player: [], enemy: [], count: { player: 0, enemy: 0 }, counts: { player: 0, enemy: 0 },
    owner: null, contested: false, tied: true, zone: null, nextScoreAt: null };
}
export function getClockTimeline(state) {
  return state.units.map(unit => ({ ...unit, statuses: structuredClone(unit.statuses), cooldowns: { ...unit.cooldowns },
    at: alive(unit) ? Math.max(state.tick, effectiveReadyAt(state, unit)) : Infinity,
    delay: alive(unit) ? Math.max(0, effectiveReadyAt(state, unit) - state.tick) : Infinity, respawning: false, eliminated: !alive(unit),
    ready: alive(unit) && effectiveReadyAt(state, unit) <= state.tick, active: state.activeActor === unit.id }))
    .sort((a, b) => a.at - b.at || Number(b.side === state.side) - Number(a.side === state.side) || a.id.localeCompare(b.id));
}

function removeStatuses(state, target, keys, message) {
  const removedStatuses = keys.filter(key => Object.hasOwn(target.statuses, key));
  if (!removedStatuses.length) return;
  removedStatuses.forEach(key => delete target.statuses[key]);
  emit(state, 'status', message, { targetId: target.id, removedStatuses, status: removedStatuses[0], ended: true });
  if (removedStatuses.includes('stunned') && alive(target)) applyStatus(state, target, 'immune',
    { name: '脱控保护', sourceId: target.id, expiresAt: state.tick + 2 }, target.id, null, `${unitName(target)}解除控制，获得2刻免控。`);
}
function applyStatus(state, target, key, value, actorId, skillId, message) {
  const statusValue = { name: value.name || CLOCK_SKILLS[skillId]?.name || key, ...value };
  target.statuses[key] = statusValue;
  emit(state, 'status', message, { actorId, targetId: target.id, skillId, status: key, name: statusValue.name, statusValue: structuredClone(statusValue) });
}
function applyControl(state, actor, target, skill, key = 'stunned', blocked = null) {
  const alreadyControlled = key === 'stunned' && activeStatus(state, target.statuses.stunned);
  const immune = isImmune(state, target);
  if (blocked ?? (immune || alreadyControlled)) {
    emit(state, 'status', `${unitName(target)}${alreadyControlled && !immune ? '已受控制，本次不延长' : '免疫控制'}。`,
      { actorId: actor.id, targetId: target.id, skillId: skill.id, status: key, name: skill.name, resisted: true });
    return false;
  }
  const duration = key === 'stunned' ? skill.stun : skill.duration || 6;
  applyStatus(state, target, key, { sourceId: actor.id, name: key === 'stunned' ? '控制' : '封招', expiresAt: state.tick + duration,
    ...(key === 'sealed' ? { extraTime: 2 } : {}) }, actor.id, skill.id,
  key === 'stunned' ? `${unitName(target)}被控制${duration}刻，T${state.tick + duration}解除。` : `${unitName(target)}下次行动额外恢复2刻。`);
  return true;
}
function removeFields(state, predicate, action, targetId = null) {
  const removed = (state.fields || []).filter(predicate);
  state.fields = (state.fields || []).filter(field => !predicate(field));
  for (const field of removed) emit(state, 'field', `${field.name}气场${action === 'consume' ? '被引爆' : '结束'}。`,
    { actorId: field.sourceId, targetId: targetId || field.sourceId, skillId: field.skillId, field: structuredClone(field), action, ended: true });
}
function pulseField(state, field, initial = false) {
  if (!field.dispelEvery || field.expiresAt <= state.tick || !alive(byId(state, field.sourceId))) return;
  field.nextDispelAt = state.tick + field.dispelEvery;
  const dispels = fieldDispels(state, field);
  emit(state, 'field', `${field.name}气场${initial ? '落下' : '脉动'}，驱散${dispels.length}名敌人的防护。`,
    { actorId: field.sourceId, skillId: field.skillId, targetPoint: { x: field.x, y: field.y },
      field: structuredClone(field), action: 'pulse', initial, dispels });
  for (const dispel of dispels) {
    const target = byId(state, dispel.targetId);
    removeStatuses(state, target, [dispel.dispelledKey], `${field.name}移除了${unitName(target)}的${dispel.dispelledName}。`);
  }
}
function processFieldPulses(state) {
  for (const field of liveFields(state)) {
    if (field.dispelEvery && field.nextDispelAt <= state.tick) pulseField(state, field);
  }
}
function createField(state, actor, target, skill) {
  removeFields(state, f => f.sourceId === actor.id && f.skillId === skill.id, 'remove', target.id);
  const field = { id: `field-${++state.fieldId}`, x: target.x, y: target.y, radius: skill.radius, board: getClockBoard(state), side: actor.side, sourceId: actor.id,
    skillId: skill.id, name: skill.name, expiresAt: state.tick + skill.duration, damageBonus: skill.damageBonus || 0,
    reduction: skill.reduction || 0, immune: !!skill.immune, displacementImmune: !!skill.displacementImmune,
    ...(skill.dispelEvery ? { dispelEvery: skill.dispelEvery, nextDispelAt: state.tick + skill.dispelEvery } : {}) };
  state.fields.push(field);
  emit(state, 'field', `${unitName(actor)}布置${skill.name}，固定在${String.fromCharCode(65 + field.x)}${field.y + 1}，持续${skill.duration}刻。`,
    { actorId: actor.id, targetId: target.id || null, targetPoint: { x: target.x, y: target.y }, skillId: skill.id, field: structuredClone(field), action: 'create' });
  if (skill.breaksControl) for (const ally of state.units.filter(unit => alive(unit) && unit.side === actor.side && pointInClockField(unit, field, state))) {
    removeStatuses(state, ally, controlKeys.filter(key => activeStatus(state, ally.statuses[key])), `${skill.name}解除${unitName(ally)}的眩晕和封招。`);
  }
  if (skill.dispelEvery) pulseField(state, field, true);
}
function applyDamage(state, target, preview) {
  target.hp = Math.max(0, target.hp - preview.amount);
  if (preview.absorbed) {
    if (preview.remainingBarrier) target.statuses.barrier.amount = preview.remainingBarrier;
    else delete target.statuses.barrier;
  }
}
function die(state, target, sourceId) {
  if (target.eliminated) return;
  target.hp = 0; target.respawnAt = null; target.eliminated = true; target.statuses = {};
  emit(state, 'death', `${unitName(target)}倒下。`, { actorId: sourceId, targetId: target.id, eliminated: true });
  removeFields(state, field => field.sourceId === target.id, 'remove');
  for (const unit of state.units) for (const key of protectionKeys) {
    if (key === 'talentGuard') { refreshTalentGuard(state, unit); continue; }
    if (unit.statuses[key]?.sourceId === target.id) removeStatuses(state, unit, [key], `${unitName(unit)}的保护随施法者倒下而结束。`);
  }
}
function checkWinner(state) {
  if (state.winner) return true;
  if (state.mode === 'pve') {
    const bossAlive = alive(byId(state, state.pve.bossId));
    const teamAlive = state.units.some(unit => unit.side === 'player' && alive(unit));
    if (bossAlive && teamAlive) return false;
    state.winner = !bossAlive && teamAlive ? 'player' : bossAlive ? 'enemy' : 'draw';
    state.endReason = !bossAlive ? 'boss_defeated' : 'party_defeated';
    state.activeActor = null; state.moved = false; state.pve.cast = null;
    emit(state, 'end', state.winner === 'player' ? '岑伤倒下，挑战成功。' : state.winner === 'enemy' ? '队伍全部倒下，挑战失败。' : '岑伤与队伍同时倒下。',
      { winner: state.winner, reason: state.endReason });
    return true;
  }
  if (state.mode === 'tempo') {
    const playerDown = !alive(byId(state, 'p-vanguard'));
    const enemyDown = !alive(byId(state, 'e-vanguard'));
    if (playerDown || enemyDown) {
      state.winner = playerDown && enemyDown ? 'draw' : enemyDown ? 'player' : 'enemy';
      state.endReason = 'lesson';
      state.activeActor = null; state.moved = false;
      emit(state, 'end', `抢先手练习结束：${state.winner === 'draw' ? '双方先锋同时倒下' : playerDown ? '我方先锋先倒下' : '敌方先锋先倒下'}。`,
        { winner: state.winner, reason: 'lesson' });
      return true;
    }
    return false;
  }
  const living = state.units.filter(alive);
  const playerAlive = living.some(unit => unit.side === 'player'), enemyAlive = living.some(unit => unit.side === 'enemy');
  let reason = 'elimination';
  if (!playerAlive || !enemyAlive) state.winner = playerAlive ? 'player' : enemyAlive ? 'enemy' : 'draw';
  else {
    const playerHasDamageRole = living.some(unit => unit.side === 'player' && kindOf(unit) !== 'healer');
    const enemyHasDamageRole = living.some(unit => unit.side === 'enemy' && kindOf(unit) !== 'healer');
    if (playerHasDamageRole && enemyHasDamageRole) return false;
    state.winner = playerHasDamageRole ? 'player' : enemyHasDamageRole ? 'enemy' : 'draw';
    reason = 'healers_only';
  }
  state.endReason = reason;
  state.activeActor = null; state.moved = false;
  const message = reason === 'healers_only'
    ? state.winner === 'draw' ? '双方只剩治疗心法，本局平局。' : `${sideName(other(state.winner))}只剩治疗心法，${sideName(state.winner)}获胜。`
    : state.winner === 'draw' ? '双方同时全部倒下，平局。' : `${sideName(other(state.winner))}全部倒下，${sideName(state.winner)}获胜。`;
  emit(state, 'end', message, { winner: state.winner, reason });
  return true;
}
function expireStatuses(state) {
  for (const unit of state.units) {
    refreshTalentGuard(state, unit);
    if (unit.statuses.mounted?.expiresAt <= state.tick) removeStatuses(state, unit, ['mounted'], `${unitName(unit)}的骑乘到期，下马后移动范围恢复2格。`);
    const expired = Object.entries(unit.statuses).filter(([, value]) => value.expiresAt != null && value.expiresAt <= state.tick).map(([key]) => key);
    if (expired.length) removeStatuses(state, unit, expired, `${unitName(unit)}的限时状态结束。`);
  }
  removeFields(state, field => field.expiresAt <= state.tick, 'expire');
}
function processDots(state) {
  // Compute the whole batch before any source dies, so mitigation is simultaneous.
  // A per-target shadow consumes shields between its simultaneous DOTs without
  // removing a dying protection source before other targets have been evaluated.
  const hits = [], deaths = new Map();
  for (const target of state.units.filter(alive)) {
    const shadow = { ...target, statuses: structuredClone(target.statuses) };
    for (const key of dotKeys) if (alive(shadow) && target.statuses[key]?.nextTick <= state.tick) {
      const dot = { ...target.statuses[key] }, values = damageValues(state, shadow, dot.power);
      hits.push({ target, key, dot, values }); applyDamage(state, shadow, values);
    }
  }
  for (const { target, key, dot, values } of hits) {
    applyDamage(state, target, values);
    const remainingTicks = dot.ticks - 1;
    const nextTick = remainingTicks ? state.tick + (dot.every || 2) : null;
    if (remainingTicks > 0) target.statuses[key] = { ...dot, ticks: remainingTicks, nextTick };
    else delete target.statuses[key];
    const name = dot.name || '蚀灵';
    emit(state, 'dot', `${unitName(target)}受到${values.amount}${name}伤害${remainingTicks ? `，T${nextTick}再跳一次` : '，效果结束'}。`,
      { actorId: dot.sourceId, targetId: target.id, skillId: dot.skillId || 'bolt', name, statusKey: key, ...values, remainingTicks, nextTick });
    if (!alive(target) && !deaths.has(target.id)) deaths.set(target.id, dot.sourceId);
  }
  for (const [id, sourceId] of deaths) die(state, byId(state, id), sourceId);
}
function processHots(state) {
  for (const target of state.units.filter(alive)) for (const key of hotKeys) {
    const hot = target.statuses[key];
    if (!hot || hot.nextTick > state.tick) continue;
    const values = healingValues(state, target, hot.power), ticks = hot.ticks - 1;
    target.hp += values.amount;
    if (ticks) target.statuses[key] = { ...hot, ticks, nextTick: state.tick + (hot.every || 2) };
    else delete target.statuses[key];
    emit(state, 'heal', `${unitName(target)}获得${hot.name}持续治疗${values.amount}。`,
      { actorId: hot.sourceId, targetId: target.id, skillId: hot.skillId, statusKey: key, name: hot.name, ...values,
        periodic: true, remainingTicks: ticks, nextTick: ticks ? state.tick + (hot.every || 2) : null });
  }
}
function settleSchedule(state) {
  while (!state.winner) {
    if (checkWinner(state)) return;
    if (state.mode === 'pve') {
      const pending = state.units.filter(unit => alive(unit) && unit.side === 'player' && unit.pveDecidedAt !== state.tick);
      if (pending.length) {
        state.side = 'player';
        emit(state, 'turn', `T${state.tick}：选择移动、可用技能或等待。`, { side: 'player', readyIds: pending.map(unit => unit.id) });
        return;
      }
    }
    const ready = state.units.filter(unit => alive(unit) && effectiveReadyAt(state, unit) <= state.tick && (state.mode !== 'pve' || unit.side === 'enemy'));
    if (ready.length) {
      const preferred = state.lastSide ? other(state.lastSide) : 'player';
      const controlledReady = state.mode === 'pve' && ready.some(unit => unit.id === state.controlledId);
      state.side = controlledReady ? 'player' : ready.some(unit => unit.side === preferred) ? preferred : other(preferred);
      emit(state, 'turn', `T${state.tick}：${sideName(state.side)}选择已就绪角色。`, { side: state.side, readyIds: ready.filter(unit => unit.side === state.side).map(unit => unit.id) });
      return;
    }
    state.tick++;
    emit(state, 'time', `时间推进至T${state.tick}。`, { time: state.tick });
    expireStatuses(state);
    processFieldPulses(state);
    processDots(state);
    processHots(state);
    if (state.mode === 'pve') processPveOngoing(state);
    if (checkWinner(state)) return;
  }
}
function completeAction(state, actor, skillId, targetId, recovery, targetPoint = null) {
  if (state.mode === 'pve' && actor.side === 'player') actor.pveDecidedAt = state.tick;
  state.lastAction = { actorId: actor.id, skillId, targetId, ...(targetPoint ? { targetPoint } : {}), tick: state.tick, cost: recovery, readyAt: actor.readyAt };
  state.actions++; state.lastSide = actor.side; state.activeActor = null; state.moved = false;
  if (!checkWinner(state)) settleSchedule(state);
}

export function executeClockMove(state, actorId, destination) {
  const actor = byId(state, actorId), availability = getClockActionState(state, actorId);
  if (!availability.decisionReady) return failure(availability.decisionReason);
  if (!availability.canMove) return failure('本次已经移动过了。');
  if (!destination || !getClockMoves(state, actorId).some(p => p.distance > 0 && p.x === destination.x && p.y === destination.y)) return failure(`请选择${getClockMoveRange(state, actorId)}格内可到达的空地。`);
  clearEvents(state);
  const from = { x: actor.x, y: actor.y }, to = { x: destination.x, y: destination.y };
  actor.x = to.x; actor.y = to.y; state.activeActor = actorId; state.moved = true;
  if (state.mode === 'pve' && actor.side === 'player') actor.pveMovedAt = state.tick;
  emit(state, 'move', `${unitName(actor)}移至${String.fromCharCode(65 + to.x)}${to.y + 1}；位置立即生效，${state.mode === 'pve' ? '可用技能或结束本刻。' : '请继续出招或以2刻结束。'}`, { actorId, from, to });
  return success(state);
}
function dealDirectDamage(state, actor, target, skill, values) {
  const reflecting = protection(state, target, 'reflecting');
  if (values.blockedByYu) {
    const block = target.statuses.yushou;
    if (block.charges > 1) {
      block.charges--;
      emit(state, 'status', `${unitName(target)}的御抵挡了${skill.name}，还可抵挡${block.charges}次。`, { actorId: target.id, targetId: target.id, skillId: 'aoxue_yu', status: 'yushou', name: '御', statusValue: structuredClone(block) });
    } else removeStatuses(state, target, ['yushou'], `${unitName(target)}的御抵挡了${skill.name}的伤害。`);
    for (const effect of talentEffects(target, 'blockCounter')) grantTalentCombo(state, target, effect);
  }
  applyDamage(state, target, values);
  emit(state, 'damage', `${unitName(target)}受到${values.amount}点${skill.name}伤害。`,
    { actorId: actor.id, targetId: target.id, skillId: skill.id, name: skill.name, amount: values.amount, rawAmount: values.rawAmount,
      guarded: values.guarded, ironwall: values.ironwall, absorbed: values.absorbed, mitigated: values.mitigated, blockedByYu: !!values.blockedByYu,
      remainingBarrier: values.remainingBarrier, rallyConsumed: values.rallyConsumed, detonation: values.detonation || 0, chargeBonus: values.chargeBonus || 0 });
  if (reflecting && values.amount > 0 && alive(actor) && actor.id !== target.id) {
    const reflection = damageValues(state, actor, Math.ceil(values.amount * reflecting.reflect / 100));
    applyDamage(state, actor, reflection);
    emit(state, 'damage', `${unitName(target)}的罗汉金身反弹${reflection.amount}伤害。`,
      { actorId: target.id, targetId: actor.id, skillId: 'yijin_luohan', name: '罗汉反弹', reflected: true, ...reflection });
  }
  if (!alive(target)) die(state, target, actor.id);
  if (!alive(actor)) die(state, actor, target.id);
}
function executeXinfaEffect(state, actor, target, skill, preview) {
  const expiresAt = state.tick + (skill.duration || 4);
  if (skill.effect === 'field') { createField(state, actor, target, skill); return; }
  if (skill.effect === 'explode') {
    const consumed = new Set(preview.fieldIds);
    removeFields(state, field => consumed.has(field.id), 'consume', actor.id);
    for (const hit of preview.hits) {
      const victim = byId(state, hit.targetId);
      dealDirectDamage(state, actor, victim, skill, hit);
      // Damage and control share the same explosion snapshot, even when an
      // earlier hit defeats the source of a surviving, distant aura.
      if (alive(victim)) applyControl(state, actor, victim, skill, 'stunned', hit.controlBlocked);
    }
    return;
  }
  if (skill.effect === 'mount') {
    applyStatus(state, actor, 'mounted', { name: '骑乘', sourceId: actor.id, moveRange: skill.moveRange, expiresAt }, actor.id, skill.id,
      `${unitName(actor)}上马，${skill.duration}刻内移动范围提升至${skill.moveRange}格。`); return;
  }
  if (skill.effect === 'block') {
    applyStatus(state, actor, 'yushou', { name: '御', sourceId: actor.id, charges: skill.charges || 1, expiresAt }, actor.id, skill.id,
      `${unitName(actor)}获得御，${skill.duration}刻内抵挡${skill.charges || 1}次直接攻击伤害。`); return;
  }
  if (skill.effect === 'dispel') {
    removeStatuses(state, target, [preview.dispelledKey], `${unitName(actor)}的吞日月移除了${unitName(target)}的${preview.dispelledName}。`); return;
  }
  if (skill.effect === 'retreat') {
    if (skill.id === 'shared_nieyun' && activeStatus(state, actor.statuses.xuanming)) removeStatuses(state, actor, ['xuanming'], `${unitName(actor)}以蹑云挣脱玄冥锁。`);
    const from = { x: actor.x, y: actor.y }, to = { ...preview.retreatTo };
    if (from.x !== to.x || from.y !== to.y) {
      actor.x = to.x; actor.y = to.y;
      emit(state, 'displace', `${unitName(actor)}施展${skill.name}，移至${String.fromCharCode(65 + to.x)}${to.y + 1}。`,
        { actorId: actor.id, sourceId: actor.id, targetId: actor.id, skillId: skill.id, from, to, retreat: true });
    }
    return;
  }
  if (skill.effect === 'pull') {
    const from = { x: target.x, y: target.y }, to = { ...preview.pullTo };
    target.x = to.x; target.y = to.y;
    emit(state, 'displace', `${unitName(target)}被捉影式拉近${preview.pullDistance}格。`,
      { actorId: target.id, sourceId: actor.id, targetId: target.id, skillId: skill.id, from, to,
        path: preview.pullPath, pullDistance: preview.pullDistance, pulled: true, displaced: true }); return;
  }
  if (skill.effect === 'evasion') {
    applyStatus(state, actor, 'immune', { name: skill.name + '免控', sourceId: actor.id, skillId: skill.id, evasion: true, expiresAt }, actor.id, skill.id, `${unitName(actor)}获得${skill.duration}刻免控。`);
    applyStatus(state, actor, 'evasion', { name: skill.name, sourceId: actor.id, power: skill.power, expiresAt }, actor.id, skill.id, `${unitName(actor)}获得${skill.power}%减伤。`); return;
  }
  if (skill.effect === 'reflect') {
    applyStatus(state, actor, 'reflecting', { name: skill.name, sourceId: actor.id, power: skill.reduction, reflect: skill.reflect, expiresAt }, actor.id, skill.id,
      `${unitName(actor)}进入罗汉金身：减伤${skill.reduction}%，反弹受到的直接伤害的${skill.reflect}%。`); return;
  }
  if (skill.effect === 'guard') {
    applyStatus(state, target, 'chunni', { name: skill.name, sourceId: actor.id, power: skill.power, expiresAt }, actor.id, skill.id, `${unitName(target)}获得春泥护花，减伤${skill.power}%。`); return;
  }
  if (skill.effect === 'stun') { applyControl(state, actor, target, skill); return; }
  if (skill.effect === 'balance') {
    for (const outcome of preview.outcomes) byId(state, outcome.targetId).hp = outcome.afterHp;
    for (const outcome of preview.outcomes) emit(state, 'heal', `${unitName(byId(state, outcome.targetId))}经听风均衡与治疗，生命${outcome.beforeHp}→${outcome.afterHp}。`,
      { actorId: actor.id, targetId: outcome.targetId, skillId: skill.id, name: skill.name, amount: Math.max(0, outcome.amount), signedAmount: outcome.amount,
        balanced: true, sharedHp: outcome.sharedHp, beforeHp: outcome.beforeHp, afterHp: outcome.afterHp, healing: outcome.healing });
    return;
  }
  if (skill.type === 'heal') {
    if (skill.effect === 'cleanse') removeStatuses(state, target, negativeKeys, `${unitName(target)}的负面效果被${skill.name}净化。`);
    if (skill.power > 0 || preview.talentBonus > 0 || skill.effect !== 'hot') {
      target.hp = Math.min(target.maxHp, target.hp + preview.amount);
      emit(state, 'heal', `${unitName(target)}获得${skill.name}治疗${preview.amount}。`, { actorId: actor.id, targetId: target.id, skillId: skill.id, name: skill.name,
        amount: preview.amount, blocked: preview.blocked, reduced: preview.reduced });
    }
    if (skill.effect === 'hot') applyStatus(state, target, skill.hotKey, { name: skill.name, sourceId: actor.id, skillId: skill.id,
      power: skill.hotPower, ticks: skill.hotTicks, every: skill.hotEvery, nextTick: Math.min(target.statuses[skill.hotKey]?.nextTick ?? Infinity, state.tick + skill.hotEvery) },
    actor.id, skill.id, `${unitName(target)}获得${skill.name}，之后每${skill.hotEvery}刻恢复${skill.hotPower}生命，共${skill.hotTicks}次。`);
    if (skill.effect === 'healGuard') applyStatus(state, target, 'fengxiu', { name: skill.name, sourceId: actor.id, power: skill.reduction, expiresAt },
      actor.id, skill.id, `${unitName(target)}获得风袖保护，减伤${skill.reduction}%。`);
    return;
  }
  if (skill.type === 'attack') {
    if (preview.chargeTo && (preview.chargeTo.x !== actor.x || preview.chargeTo.y !== actor.y)) {
      const from = { x: actor.x, y: actor.y }; actor.x = preview.chargeTo.x; actor.y = preview.chargeTo.y;
      emit(state, 'displace', `${unitName(actor)}冲锋至${unitName(target)}身旁。`,
        { actorId: actor.id, sourceId: actor.id, targetId: actor.id, focusId: target.id, skillId: skill.id, from, to: preview.chargeTo, charge: true });
    }
    if (preview.consumedDots?.length) removeStatuses(state, target, preview.consumedDots, `${unitName(target)}的持续伤害被玉石俱焚兑现。`);
    if (preview.chargeBonus) removeStatuses(state, target, ['charged'], `${unitName(target)}的冲锋标记被龙牙消耗。`);
    if (preview.rallyConsumed) delete actor.statuses.rallied;
    dealDirectDamage(state, actor, target, skill, preview);
    if (!alive(target)) return;
    if (skill.effect === 'knockback') {
      if (preview.pushTo) {
        const from = { x: target.x, y: target.y };
        target.x = preview.pushTo.x; target.y = preview.pushTo.y;
        emit(state, 'displace', `${unitName(target)}被九转归一击退${preview.pushDistance}格。`,
          { actorId: target.id, sourceId: actor.id, targetId: target.id, skillId: skill.id, from, to: preview.pushTo,
            path: preview.pushPath, pushDistance: preview.pushDistance, displaced: true });
      } else if (preview.blockedReason) emit(state, 'status', `${unitName(target)}${preview.blockedReason}。`,
        { actorId: actor.id, targetId: target.id, skillId: skill.id, name: '九转归一', resisted: preview.controlBlocked, blocked: true });
    }
    if (skill.effect === 'dot') applyStatus(state, target, skill.dotKey, { name: skill.name, sourceId: actor.id, skillId: skill.id,
      power: skill.dotPower, ticks: skill.dotTicks, every: skill.dotEvery,
      nextTick: Math.min(target.statuses[skill.dotKey]?.nextTick ?? Infinity, state.tick + skill.dotEvery) }, actor.id, skill.id, `${unitName(target)}受到${skill.name}持续伤害。`);
    if (skill.effect === 'seal') applyControl(state, actor, target, skill, 'sealed');
    if (skill.effect === 'antiheal') applyStatus(state, target, 'noHeal', { name: '禁疗', sourceId: actor.id, expiresAt }, actor.id, skill.id, `${unitName(target)}被禁疗${skill.duration}刻。`);
    if (skill.effect === 'charge') applyStatus(state, target, 'charged', { name: '冲锋标记', sourceId: actor.id, expiresAt }, actor.id, skill.id, `${unitName(target)}被断魂刺标记，龙牙可额外造成${getClockSkill(state, actor.id, 'aoxue_longya').bonus}伤害。`);
  }
}
function grantTalentCombo(state, actor, effect) {
  if (!alive(actor)) return;
  applyStatus(state, actor, 'talentCombo', { name: effect.talentName, sourceId: actor.id, talentId: effect.talentId,
    skillId: effect.skill, power: effect.power || 0, ...(effect.timeCost != null ? { timeCost: effect.timeCost } : {}),
    expiresAt: state.tick + (effect.duration || 6) }, actor.id, effect.skill,
    `${unitName(actor)}触发${effect.talentName}，下一次${CLOCK_SKILLS[effect.skill]?.name || '出招'}强化。`);
}
function executeTalentFollowups(state, actor, target, skill, preview) {
  if (!actor.talents) return;
  for (const refund of preview.talentEffects?.cooldownRefunds || []) {
    if (!alive(actor)) continue;
    actor.cooldowns[refund.skillId] = refund.readyAt;
    emit(state, 'cooldown', `${unitName(actor)}触发${refund.talentName}，${CLOCK_SKILLS[refund.skillId].name}的剩余冷却缩短${refund.amount}刻。`,
      { actorId: actor.id, targetId: actor.id, skillId: skill.id, cooldownSkillId: refund.skillId, beforeReadyAt: refund.beforeReadyAt,
        readyAt: refund.readyAt, amount: refund.amount, name: refund.talentName, talent: true });
  }
  for (const hit of preview.talentEffects?.splash || []) {
    const victim = byId(state, hit.targetId);
    if (alive(victim)) dealDirectDamage(state, actor, victim, { ...skill, name: hit.talentName }, hit);
  }
  for (const heal of [...preview.talentEffects?.healSplash || [], ...preview.talentEffects?.healAfter || []]) {
    const recipient = byId(state, heal.targetId); if (!alive(recipient) || !alive(actor)) continue;
    const amount = Math.min(recipient.maxHp - recipient.hp, heal.amount); recipient.hp += amount;
    emit(state, 'heal', `${unitName(recipient)}获得${heal.talentName}治疗${amount}。`, { actorId: actor.id, targetId: recipient.id, skillId: skill.id, name: heal.talentName, ...heal, amount, talent: true });
  }
  for (const shield of preview.talentEffects?.shields || []) {
    const recipient = byId(state, shield.targetId); if (!alive(recipient) || !alive(actor)) continue;
    const current = activeStatus(state, recipient.statuses.barrier) ? recipient.statuses.barrier : null;
    const amount = Math.max(shield.power, current?.amount || 0), expiresAt = Math.max(state.tick + shield.duration, current?.expiresAt || 0);
    applyStatus(state, recipient, 'barrier', { name: shield.talentName, sourceId: actor.id, amount, expiresAt }, actor.id, skill.id,
      `${unitName(recipient)}获得${shield.talentName}，护盾${amount}，持续至T${expiresAt}。`);
  }
  for (const guard of preview.talentEffects?.guards || []) {
    const recipient = byId(state, guard.targetId); if (!alive(recipient) || !alive(actor)) continue;
    const previous = talentGuardValue(state, recipient.statuses.talentGuard);
    const entries = (previous?.entries || []).filter(entry => entry.sourceId !== actor.id || entry.talentId !== guard.talentId);
    entries.push({ name: guard.talentName, sourceId: actor.id, talentId: guard.talentId, power: guard.power, expiresAt: state.tick + guard.duration });
    applyStatus(state, recipient, 'talentGuard', talentGuardValue(state, { entries }), actor.id, skill.id,
      `${unitName(recipient)}获得${guard.talentName}，${guard.duration}刻内减伤${guard.power}%；多种减伤只取最高值。`);
  }
  for (const dot of preview.talentEffects?.amplifiedDots || []) {
    const recipient = byId(state, dot.targetId), current = recipient?.statuses[dot.key];
    if (!alive(recipient) || current?.sourceId !== actor.id) continue;
    current.basePower = dot.basePower; current.power = dot.power; current.ticks = dot.ticks;
    emit(state, 'status', `${unitName(recipient)}的${current.name}被${dot.talentName}强化至每次${dot.power}伤害，剩余${dot.ticks}跳。`, { actorId: actor.id, targetId: recipient.id, skillId: skill.id, status: dot.key, name: dot.talentName, statusValue: structuredClone(current), talent: true });
  }
  for (const dot of preview.talentEffects?.dotSplash || []) {
    const recipient = byId(state, dot.targetId); if (!alive(recipient)) continue;
    applyStatus(state, recipient, dot.key, { name: skill.name, sourceId: actor.id, skillId: skill.id,
      power: dot.power, ticks: dot.ticks, every: dot.every, nextTick: dot.nextTick }, actor.id, skill.id,
      `${unitName(recipient)}受到${dot.talentName}传来的${skill.name}持续伤害。`);
  }
  if (skill.comboConsumed && actor.statuses.talentCombo?.skillId === skill.id) removeStatuses(state, actor, ['talentCombo'], `${unitName(actor)}消耗奇穴强化。`);
  for (const effect of talentEffects(actor, 'combo')) if (effect.trigger === skill.id) grantTalentCombo(state, actor, effect);
}

export function executeClockAction(state, intent) {
  if (!intent) return failure('请选择角色、技能和目标。');
  const { actorId, skillId } = intent;
  const input = intent.targetPoint || intent.targetId;
  const preview = previewClockSkill(state, actorId, skillId, input);
  if (!preview.ok) return failure(preview.error || preview.reason);
  const targetId = preview.targetId;
  const actor = byId(state, actorId), skill = getClockSkill(state, actorId, skillId);
  const target = skill.target === 'ground' ? preview.targetPoint : byId(state, targetId);
  clearEvents(state); state.activeActor = actorId;
  actor.readyAt = state.tick + preview.cost;
  if (skill.cooldown) actor.cooldowns[skillId] = state.tick + skill.cooldown;
  emit(state, 'skill', `${unitName(actor)}施放${skill.name}，恢复${preview.cost}刻，T${actor.readyAt}再次行动。`,
    { actorId, targetId, ...(preview.targetPoint ? { targetPoint: preview.targetPoint } : {}), skillId, cost: preview.cost, timeCost: preview.cost, nextReadyAt: actor.readyAt, readyAt: actor.readyAt, cooldownReadyAt: actor.cooldowns[skillId] || state.tick });
  if (skillId === 'clarity') removeStatuses(state, actor, negativeKeys, `${unitName(actor)}施放${skill.name}，解除负面效果。`);
  else if (breaksControl(skill) && skill.effect !== 'field') removeStatuses(state, actor, controlKeys, `${unitName(actor)}施放${skill.name}，解除眩晕和封招。`);
  else if (activeStatus(state, actor.statuses.sealed) && (!skill.breaksControl || preview.sealExtra)) removeStatuses(state, actor, ['sealed'], `${unitName(actor)}的封招已计入本次恢复时间。`);
  if (XINFA_SKILLS[skillId]) executeXinfaEffect(state, actor, target, skill, preview);
  else if (skill.type === 'attack') {
    if (preview.rallyConsumed) delete actor.statuses.rallied;
    dealDirectDamage(state, actor, target, skill, preview);
    if (alive(target) && skillId === 'bolt') applyStatus(state, target, 'burning', { sourceId: actorId, power: skill.dotPower, ticks: skill.dotTicks,
      nextTick: Math.min(target.statuses.burning?.nextTick ?? Infinity, state.tick + 2) }, actorId, skillId, `${unitName(target)}染上蚀灵，之后每2刻持续掉血。`);
    else if (alive(target) && skillId === 'seal') applyControl(state, actor, target, { ...skill, duration: 6 }, 'sealed');
    else if (alive(target) && skillId === 'breach') {
      applyStatus(state, target, 'breached', { sourceId: actorId, expiresAt: state.tick + 4 }, actorId, skillId, `${unitName(target)}受治疗减半，持续4刻。`);
      if (preview.pushTo) {
        const from = { x: target.x, y: target.y }; target.x = preview.pushTo.x; target.y = preview.pushTo.y;
        emit(state, 'displace', `${unitName(target)}被推退1格。`, { actorId: target.id, sourceId: actorId, targetId, skillId, from, to: preview.pushTo, displaced: true });
      }
    }
  } else if (skill.type === 'heal' || skillId === 'firstaid') {
    if (skillId === 'cleanse') removeStatuses(state, target, negativeKeys, `${unitName(target)}的负面状态被净化。`);
    target.hp = Math.min(target.maxHp, target.hp + preview.amount);
    emit(state, 'heal', `${unitName(target)}恢复${preview.amount}生命。`, { actorId, targetId, skillId, amount: preview.amount });
  } else if (skillId === 'ironwall' || skillId === 'guard') {
    const key = skillId === 'guard' ? 'guarded' : 'ironwall';
    applyStatus(state, target, key, { sourceId: actorId, power: skill.power, expiresAt: state.tick + 4 }, actorId, skillId,
      `${unitName(target)}获得${skill.power}%减伤，至T${state.tick + 4}结束。`);
  } else if (skillId === 'rally') applyStatus(state, actor, 'rallied', { sourceId: actorId, power: skill.power, expiresAt: state.tick + 6 }, actorId, skillId, `${unitName(actor)}积蓄战意，下一次直接攻击+${skill.power}。`);
  else if (skillId === 'barrier') applyStatus(state, actor, 'barrier', { sourceId: actorId, amount: skill.power, expiresAt: state.tick + 6 }, actorId, skillId, `${unitName(actor)}获得${skill.power}灵盾。`);
  executeTalentFollowups(state, actor, target, skill, preview);
  completeAction(state, actor, skillId, targetId, preview.cost, preview.targetPoint);
  return success(state);
}
export function waitClockActor(state, actorId) {
  const actor = byId(state, actorId), availability = getClockActionState(state, actorId);
  if (state.mode === 'pve' && actor?.side === 'player') {
    if (!availability.canWait) return failure(availability.decisionReason);
    const moved = availability.moved;
    clearEvents(state); actor.readyAt = Math.max(actor.readyAt, state.tick + 1);
    emit(state, 'wait', `${unitName(actor)}${moved ? '完成移动' : '原地等待'}，结束本刻。`, { actorId, cost: 1, timeCost: 1, moved, nextReadyAt: actor.readyAt, readyAt: actor.readyAt });
    completeAction(state, actor, 'wait', actorId, 1);
    return success(state);
  }
  if (!availability.ready) return failure(availability.reason);
  if (activeStatus(state, actor.statuses.stunned)) return failure('受到控制，只能使用可用的解控技能。');
  const cost = actionTime(state, actor, 1), moved = state.moved;
  clearEvents(state); actor.readyAt = state.tick + cost;
  if (activeStatus(state, actor.statuses.sealed)) removeStatuses(state, actor, ['sealed'], `${unitName(actor)}的封招已计入本次恢复时间。`);
  emit(state, 'wait', `${unitName(actor)}${moved ? '完成移动' : '原地等待'}，T${actor.readyAt}再次行动。`, { actorId, cost, timeCost: cost, moved, nextReadyAt: actor.readyAt, readyAt: actor.readyAt });
  completeAction(state, actor, 'wait', actorId, cost);
  return success(state);
}

function incomingPressure(state, target) {
  return state.units.filter(unit => alive(unit) && unit.side !== target.side).reduce((sum, unit) => {
    const range = kindOf(unit) === 'vanguard' ? 1 : 4;
    const near = distance(unit, target) <= range + getClockMoveRange(state, unit.id);
    if (!near || effectiveReadyAt(state, unit) > state.tick + 4) return sum;
    return sum + (kindOf(unit) === 'vanguard' ? 30 : kindOf(unit) === 'mage' ? 28 : 12);
  }, 0);
}
function positionScore(state, original, actor) {
  const allies = state.units.filter(unit => alive(unit) && unit.side === actor.side && unit.id !== actor.id);
  const enemies = state.units.filter(unit => alive(unit) && unit.side !== actor.side);
  const nearest = point => enemies.reduce((min, unit) => Math.min(min, distance(unit, point)), getClockBoard(state).width + getClockBoard(state).height);
  const melee = kindOf(actor) === 'vanguard', healerRole = kindOf(actor) === 'healer';
  let value = healerRole ? 0 : (nearest(original) - nearest(actor)) * (melee ? 3.5 : 1.2);
  const attackRange = melee ? 1 : 4;
  const hittable = point => enemies.filter(enemy => distance(enemy, point) <= attackRange && getClockLineOfSight(state, point, enemy)).length;
  if (!healerRole) value += (hittable(actor) - hittable(original)) * 4;
  const healer = allies.find(unit => kindOf(unit) === 'healer');
  if (healer && kindOf(actor) !== 'healer' && actor.hp < actor.maxHp * 0.7 && (distance(healer, actor) > 4 || !getClockLineOfSight(state, healer, actor))) value -= 13;
  if (healerRole) {
    value += allies.filter(unit => distance(unit, actor) <= 4 && getClockLineOfSight(state, unit, actor)).length * 3;
    value -= enemies.filter(unit => kindOf(unit) === 'vanguard' && distance(unit, actor) <= 2).length * 13;
  }
  if (actor.hp < actor.maxHp * 0.35) value -= incomingPressure(state, actor) * 0.12;
  value += fieldsAt(state, actor).reduce((sum, field) => sum + (field.damageBonus || 0) * 0.35 + (field.reduction || 0) * 0.05, 0);
  if (state.mode === 'pve') value -= pvePositionRisk(state, actor) * 5;
  return value;
}
function negativeValue(state, target) {
  return dotKeys.reduce((sum, key) => sum + (target.statuses[key]?.power || 0) * (target.statuses[key]?.ticks || 0) * 0.65, 0)
    + (activeStatus(state, target.statuses.stunned) ? 24 : 0) + (activeStatus(state, target.statuses.noHeal) ? 18 : 0)
    + (activeStatus(state, target.statuses.sealed) ? 8 : 0) + (activeStatus(state, target.statuses.breached) ? 8 : 0);
}
function currentReduction(state, target) {
  return Math.max(0, ...protectionKeys.map(key => protection(state, target, key)?.power || 0), ...fieldsAt(state, target).map(field => field.reduction || 0));
}
function remainingHotHealing(state, target, hot) {
  if (!hot) return 0;
  const every = hot.every || 2, nextTick = Math.max(state.tick + 1, hot.nextTick ?? state.tick + every);
  let total = 0;
  for (let index = 0; index < hot.ticks; index++) {
    total += healingValues({ tick: nextTick + index * every }, target, hot.power).rawAmount;
  }
  return total;
}
function dispelScore(state, target, key) {
  const removed = target.statuses[key];
  if (!removed) return 0;
  if (key === 'yushou') return 32;
  if (key === 'barrier') return Math.min(48, removed.amount) * 0.8;
  const after = { ...target, statuses: { ...target.statuses } }; delete after.statuses[key];
  return incomingPressure(state, target) * Math.max(0, currentReduction(state, target) - currentReduction(state, after)) / 100 * 0.8
    + (key === 'reflecting' ? 12 : 0);
}
function xinfaSkillScore(state, actor, skill, target, preview) {
  let value = -preview.cost * 2.7;
  value += (preview.talentEffects?.splash || []).reduce((sum, hit) => sum + hit.amount, 0);
  value += [...preview.talentEffects?.healSplash || [], ...preview.talentEffects?.healAfter || []].reduce((sum, heal) => sum + heal.amount, 0);
  value += (preview.talentEffects?.shields || []).reduce((sum, shield) => sum + Math.min(shield.power, incomingPressure(state, byId(state, shield.targetId))) * 0.4, 0);
  value += (preview.talentEffects?.dotSplash || []).reduce((sum, dot) => sum + dot.power * dot.ticks * 0.55, 0);
  value += (preview.talentEffects?.amplifiedDots || []).reduce((sum, dot) => sum + Math.max(0, dot.power * dot.ticks - dot.beforePower * dot.beforeTicks) * 0.7, 0);
  value += (preview.talentEffects?.cooldownRefunds || []).reduce((sum, refund) => sum + refund.amount * 6, 0);
  value += (preview.talentEffects?.guards || []).reduce((sum, guard) => sum + incomingPressure(state, byId(state, guard.targetId)) * Math.max(0, guard.power - currentReduction(state, byId(state, guard.targetId))) / 100 * 0.7, 0);
  if (skill.effect === 'retreat') {
    const escaped = { ...actor, ...preview.retreatTo };
    const meleeThreats = state.units.filter(unit => alive(unit) && unit.side !== actor.side && kindOf(unit) === 'vanguard');
    const separation = point => Math.min(4, ...meleeThreats.map(enemy => distance(enemy, point)));
    const gainedSpace = separation(escaped) - separation(actor);
    const recovery = (state.mode === 'pve' && skill.id === 'shared_nieyun' && activeStatus(state, actor.statuses.xuanming) ? 120 : 0) + (skill.breaksControl ? (activeStatus(state, actor.statuses.stunned) ? 100 : 0) + (activeStatus(state, actor.statuses.sealed) ? 10 : 0) : 0);
    const lowHealth = actor.hp < actor.maxHp * 0.55;
    const wantsSpace = lowHealth || kindOf(actor) !== 'vanguard';
    const nextLock = state.mode === 'pve' && skill.id === 'shared_nieyun' && !activeStatus(state, actor.statuses.xuanming)
      ? getPveForecast(state).find(cast => cast.kind === 'lock') : null;
    const lightnessReserve = nextLock && state.tick + preview.cooldown > nextLock.resolveAt ? 100 : 0;
    return value + recovery - lightnessReserve + positionScore(state, actor, escaped) + (wantsSpace ? gainedSpace * (lowHealth ? 12 : 6) : 0)
      + (wantsSpace ? Math.max(0, incomingPressure(state, actor) - incomingPressure(state, escaped)) * 0.6 : 0);
  }
  if (skill.effect === 'block') return value + Math.min(48, incomingPressure(state, actor)) * (actor.hp < actor.maxHp * 0.55 ? 0.95 : 0.35);
  if (skill.effect === 'dispel') return value + dispelScore(state, target, preview.dispelledKey);
  if (skill.effect === 'pull') {
    const after = { ...target, ...preview.pullTo }, friends = state.units.filter(unit => alive(unit) && unit.side === actor.side);
    const inRange = (unit, point) => distance(unit, point) <= (kindOf(unit) === 'vanguard' ? 1 : 4) && getClockLineOfSight(state, unit, point);
    const newAttacks = friends.filter(unit => kindOf(unit) !== 'healer' && !inRange(unit, target) && inRange(unit, after)).length;
    const enemyHealer = state.units.find(unit => alive(unit) && unit.side === target.side && kindOf(unit) === 'healer' && unit.id !== target.id);
    const cutsHealing = enemyHealer && inRange(enemyHealer, target) && !inRange(enemyHealer, after);
    return value + preview.pullDistance * 4 + newAttacks * 14 + (cutsHealing ? 18 : 0) + (kindOf(target) === 'healer' ? 8 : 0);
  }
  if (skill.effect === 'explode') {
    const consumed = new Set(preview.fieldIds), after = { ...state, fields: (state.fields || []).filter(field => !consumed.has(field.id)) };
    for (const hit of preview.hits) {
      const victim = byId(state, hit.targetId);
      value += hit.amount + (hit.amount >= victim.hp ? 48 : hit.controlBlocked ? 0 : Math.max(0, state.tick + skill.stun - effectiveReadyAt(state, victim)) * 10);
    }
    for (const unit of state.units.filter(alive)) {
      const protectionLost = incomingPressure(state, unit) * Math.max(0, currentReduction(state, unit) - currentReduction(after, unit)) / 100 * 0.35;
      const damageLost = Math.max(0, directBonus(state, unit) - directBonus(after, unit)) * 0.8;
      value += (unit.side === actor.side ? -1 : 1) * (protectionLost + damageLost);
    }
    return value;
  }
  if (skill.type === 'attack') {
    value += preview.amount * (kindOf(target) === 'healer' ? 1.08 : 1);
    if (preview.amount >= target.hp) value += 48;
    if (skill.effect === 'dot') {
      const old = target.statuses[skill.dotKey];
      const remaining = old?.sourceId === actor.id ? old.power * old.ticks : 0;
      value += Math.max(0, skill.dotPower * skill.dotTicks - remaining) * 0.7;
    }
    if (skill.effect === 'charge') value += 8;
    if (skill.effect === 'knockback' && preview.pushTo) {
      const exposed = state.units.filter(u => alive(u) && u.side === actor.side && (kindOf(u) === 'healer' || u.hp < u.maxHp * 0.55));
      for (const ally of exposed) if (kindOf(target) === 'vanguard' && distance(target, ally) <= 2 && distance(preview.pushTo, ally) > 2) value += 20;
      if (kindOf(target) === 'vanguard' && distance(actor, target) <= 2 && distance(actor, preview.pushTo) > 2) value += 14;
      const enemyHealer = state.units.find(u => alive(u) && u.side === target.side && kindOf(u) === 'healer');
      if (enemyHealer && distance(enemyHealer, target) <= 4 && (distance(enemyHealer, preview.pushTo) > 4 || !getClockLineOfSight(state, enemyHealer, preview.pushTo))) value += 14;
    }
    if (skill.effect === 'seal' && !isImmune(state, target) && !activeStatus(state, target.statuses.sealed)) value += kindOf(target) === 'healer' ? 16 : 10;
    if (skill.effect === 'antiheal' && !activeStatus(state, target.statuses.noHeal)) value += target.hp < target.maxHp * 0.7 ? 22 : 6;
    const reflector = protection(state, target, 'reflecting');
    if (reflector) value -= Math.ceil(preview.amount * reflector.reflect / 100) * (actor.hp < actor.maxHp * 0.5 ? 1.3 : 0.6);
    return value;
  }
  if (skill.effect === 'balance') {
    for (const outcome of preview.outcomes) {
      const recipient = byId(state, outcome.targetId), urgency = recipient.hp < recipient.maxHp * 0.4 ? 1.55 : 0.8;
      value += Math.max(0, outcome.amount) * urgency;
      if (outcome.amount < 0) value += outcome.amount * (recipient.hp < recipient.maxHp * 0.6 ? 1.2 : 0.5);
    }
    return value;
  }
  if (skill.type === 'heal') {
    value += preview.amount * (target.hp <= target.maxHp * 0.45 ? 1.45 : 0.9);
    if (skill.effect === 'cleanse') value += negativeValue(state, target);
    if (skill.effect === 'hot') {
      const oldRemaining = remainingHotHealing(state, target, target.statuses[skill.hotKey]);
      const otherHealing = hotKeys.filter(key => key !== skill.hotKey).reduce((sum, key) => sum + remainingHotHealing(state, target, target.statuses[key]), 0);
      const needed = Math.max(0, target.maxHp - target.hp - preview.amount + incomingPressure(state, target) * 0.4 - otherHealing);
      value += Math.max(0, Math.min(remainingHotHealing(state, target, preview.hot), needed) - Math.min(oldRemaining, needed)) * 0.65;
    }
    if (skill.effect === 'healGuard') value += incomingPressure(state, target) * Math.max(0, skill.reduction - currentReduction(state, target)) / 100 * 0.7;
    return value;
  }
  if (skill.effect === 'field') {
    const field = { x: target.x, y: target.y, radius: skill.radius, board: getClockBoard(state) };
    if (skill.dispelEvery) {
      // Covering an unprotected enemy is not a dispel. Only count protections
      // the field can actually remove instead of inventing future buffs.
      return value + preview.dispels.reduce((sum, dispel) => sum + dispelScore(state, byId(state, dispel.targetId), dispel.dispelledKey), 0);
    }
    const friends = state.units.filter(u => alive(u) && u.side === actor.side && pointInClockField(u, field, state));
    for (const ally of friends) {
      if (skill.damageBonus && kindOf(ally) !== 'healer') value += Math.max(0, skill.damageBonus - directBonus(state, ally)) * 1.6;
      value += incomingPressure(state, ally) * Math.max(0, (skill.reduction || 0) - currentReduction(state, ally)) / 100 * 0.8;
      // A three-tick Shanhe prevents fewer future controls than a twelve-tick
      // Shengtaiji; neither adds immunity while the ally is already protected.
      if (skill.immune && !isImmune(state, ally)) value += 4 * Math.min(1, skill.duration / 12);
    }
    for (const cleared of preview.clearedControls) {
      if (cleared.removedControls.includes('stunned')) value += cleared.targetId === actor.id ? 100 : 32;
      if (cleared.removedControls.includes('sealed')) value += 10;
    }
    if (skill.id === 'taixu_shengtaiji' && pointInClockField(actor, field, state)) value += state.units.filter(u => alive(u) && u.side !== actor.side && pointInClockField(u, field, state)).length * 9;
    return value;
  }
  if (skill.effect === 'stun') {
    const delay = Math.max(0, state.tick + skill.stun - effectiveReadyAt(state, target));
    return value + delay * 12 + (kindOf(target) === 'healer' ? 6 : 0);
  }
  if (skill.effect === 'mount') {
    const enemies = state.units.filter(u => alive(u) && u.side !== actor.side);
    return value + (enemies.some(u => distance(u, actor) > 1 && distance(u, actor) <= 5) ? 30 : 10);
  }
  if (skill.effect === 'guard') return value + incomingPressure(state, target) * Math.max(0, skill.power - currentReduction(state, target)) / 100 * (target.hp < target.maxHp * 0.65 ? 1.2 : 0.75);
  if (skill.effect === 'reflect') return value + incomingPressure(state, actor) * 0.45;
  if (skill.effect === 'evasion') {
    const controlRelief = (activeStatus(state, actor.statuses.stunned) ? 24 : 0) + (activeStatus(state, actor.statuses.sealed) ? 8 : 0);
    return value + controlRelief + incomingPressure(state, actor) * 0.25 + (activeStatus(state, actor.statuses.stunned) ? 100 : 0);
  }
  return value;
}
function skillScore(state, actor, skill, target, preview) {
  if (XINFA_SKILLS[skill.id]) return xinfaSkillScore(state, actor, skill, target, preview);
  let value = -preview.cost * 2.7;
  if (preview.type === 'attack') {
    value += preview.amount * (target.role === 'healer' ? 1.08 : 1);
    if (preview.amount >= target.hp) value += 48;
    if (skill.id === 'bolt') {
      const existing = target.statuses.burning ? target.statuses.burning.power * target.statuses.burning.ticks : 0;
      value += Math.max(0, 24 - existing) * 0.6;
    }
    if (skill.id === 'seal' && !activeStatus(state, target.statuses.sealed)) value += target.role === 'healer' ? 9 : 5;
    if (skill.id === 'breach' && preview.pushTo) value += state.units.filter(u => alive(u) && u.side === actor.side && kindOf(u) === 'healer' && distance(u, target) <= 2 && distance(u, preview.pushTo) > 2).length * 12;
  } else if (preview.type === 'heal') {
    const urgency = target.hp <= target.maxHp * 0.45 ? 1.38 : 0.9;
    value += preview.amount * urgency;
    if (skill.id === 'cleanse' && hasNegative(state, target)) value += (target.statuses.burning?.ticks || 0) * 9 + (target.statuses.sealed ? 5 : 0) + (target.statuses.breached ? 8 : 0);
    if (target.hp < 25 && incomingPressure(state, target) > 0) value += 12;
  } else if (skill.id === 'guard' || skill.id === 'ironwall') {
    const existing = Math.max(protection(state, target, 'guarded')?.power || 0, protection(state, target, 'ironwall')?.power || 0);
    value += Math.min(target.hp, incomingPressure(state, target)) * Math.max(0, skill.power - existing) / 100 * (target.hp < target.maxHp * 0.6 ? 1.1 : 0.65);
  } else if (skill.id === 'barrier') value += Math.min(30, incomingPressure(state, target)) * (target.hp < target.maxHp * 0.65 ? 1.05 : 0.55);
  else if (skill.id === 'clarity') value += (target.statuses.burning?.ticks || 0) * 10 + (target.statuses.sealed ? 8 : 0) + (target.statuses.breached ? 5 : 0);
  else if (skill.id === 'rally') value += state.units.some(unit => alive(unit) && unit.side !== actor.side && distance(actor, unit) <= 3) ? 15 : 4;
  return value;
}
/** Deterministic bounded evaluation: choose one actor, one move and one skill. */
export function chooseClockAIAction(state, options = {}) {
  if (state.winner) return null;
  let best = null;
  for (const original of state.units) {
    if (options.actorIds && !options.actorIds.includes(original.id)) continue;
    const availability = getClockActionState(state, original.id);
    if (!availability.decisionReady) continue;
    const moves = availability.canMove ? getClockMoves(state, original.id) : [{ x: original.x, y: original.y, distance: 0 }];
    for (const point of moves) {
      const moved = point.x !== original.x || point.y !== original.y;
      const view = { ...state, units: state.units.map(unit => unit.id === original.id ? { ...unit, x: point.x, y: point.y } : unit),
        activeActor: moved ? original.id : state.activeActor, moved: moved || state.moved };
      const actor = byId(view, original.id), position = positionScore(view, original, actor);
      const move = moved ? { x: point.x, y: point.y } : undefined;
      const waitScore = position - (state.mode === 'pve' ? 1 : actionTime(view, actor, 1)) * 3 - 7;
      if ((state.mode === 'pve' || !activeStatus(view, actor.statuses.stunned)) && (!best || waitScore > best.score)) best = { actorId: actor.id, skillId: 'wait', targetId: actor.id, move, score: waitScore };
      for (const skillId of CLOCK_ROLES[actor.role].skills) {
        const skill = getClockSkill(view, actor.id, skillId), ground = skill.target === 'ground';
        const targets = ground ? getClockGroundTargets(view, actor.id, skillId) : getClockTargets(view, actor.id, skillId);
        for (const input of targets) {
          const target = ground ? input : byId(view, input), preview = previewClockSkill(view, actor.id, skillId, input);
          const score = position + skillScore(view, actor, skill, target, preview);
          if (!best || score > best.score + 0.00001) best = { actorId: actor.id, skillId, ...(ground ? { targetPoint: input } : { targetId: input }), move, score };
        }
      }
    }
  }
  return best;
}
export function aiClockStep(state, options = {}) {
  const intent = chooseClockAIAction(state, options);
  if (!intent) return failure(state.winner ? '对局已经结束。' : '没有可行动角色。');
  const events = [];
  if (intent.move) {
    const moved = executeClockMove(state, intent.actorId, intent.move);
    if (!moved.ok) return moved;
    events.push(...moved.events);
  }
  const result = intent.skillId === 'wait' ? waitClockActor(state, intent.actorId) : executeClockAction(state, intent);
  if (!result.ok) return result;
  state.events = [...events, ...result.events];
  return success(state);
}

// PvE shares player skills, movement, mitigation and event playback with the arena.
// Only encounter scheduling, boss mechanics and teammate ownership live here.
export function matchPveTeam(playerRole, seed = 1) {
  if (!Object.hasOwn(XINFA_ROLES, playerRole)) throw new Error('请选择一个已支持的心法。');
  let randomState = (Number(seed) >>> 0) || 1;
  const random = () => { randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0; return randomState / 4294967296; };
  const shuffle = values => {
    const result = [...values];
    for (let i = result.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [result[i], result[j]] = [result[j], result[i]]; }
    return result;
  };
  const healers = XINFA_ORDER.filter(id => XINFA_ROLES[id].kind === 'healer');
  const damage = shuffle(XINFA_ORDER.filter(id => XINFA_ROLES[id].kind !== 'healer' && id !== playerRole));
  return XINFA_ROLES[playerRole].kind === 'healer'
    ? [playerRole, ...damage.slice(0, CENSHANG.partySize - 1)]
    : [playerRole, ...damage.slice(0, CENSHANG.partySize - 2), shuffle(healers)[0]];
}
function createPveGame(options = {}) {
  if (!options || typeof options !== 'object' || Array.isArray(options)) throw new Error('心法选项必须是对象。');
  const playerRole = options.playerRole || DEFAULT_LINEUP[0], seed = (Number(options.seed) >>> 0) || 1;
  const lineup = matchPveTeam(playerRole, seed), bossId = 'e-censhang';
  const state = {
    mode: 'pve', board: structuredClone(PVE_BOARD), tick: 0, side: 'player', lastSide: null, activeActor: null, moved: false,
    units: [], scores: { player: 0, enemy: 0 }, winner: null, log: [], events: [], eventId: 0,
    lastAction: null, lastScoreTick: 0, actions: 0, fields: [], fieldId: 0,
    lineups: { player: lineup, enemy: ['censhang'] }, customLineups: true, controlledId: `p-${playerRole}`,
    pve: { bossId, seed, phase: 1, phaseName: '满月', cast: null, resolvingCast: null, nextStack: null, cycle: 0, round: 1,
      vulnerableUntil: 0, enrageAt: 100, mistakes: 0, resolvedMechanics: 0,
      source: { ...CENSHANG_SOURCE } },
  };
  const slots = { vanguard: [[4, 3], [5, 2], [5, 4]], mage: [[2, 2], [2, 4], [3, 2]], healer: [[3, 4]] };
  const used = { vanguard: 0, mage: 0, healer: 0 };
  for (const role of lineup) {
    const spec = XINFA_ROLES[role], [x, y] = slots[spec.kind][used[spec.kind]++];
    state.units.push({ id: `p-${role}`, side: 'player', role, kind: spec.kind, name: spec.name,
      hp: spec.maxHp, maxHp: spec.maxHp, x, y, spawnRow: y, readyAt: 0, respawnAt: null,
      cooldowns: {}, statuses: {}, ai: role !== playerRole, pveDecidedAt: -1, pveMovedAt: -1 });
  }
  state.units.push({ id: bossId, side: 'enemy', role: 'censhang', kind: 'boss', name: '岑伤',
    hp: CENSHANG.maxHp, maxHp: CENSHANG.maxHp, x: 5, y: 3, spawnRow: 3, readyAt: 0, respawnAt: null,
    cooldowns: {}, statuses: {}, ai: true, boss: true });
  initializeClockTalents(state, options);
  emit(state, 'turn', `你操控${XINFA_ROLES[playerRole].name}，两名队友自动行动。每刻可移动，技能恢复后才能出招。击败岑伤即可获胜。`,
    { side: 'player', readyIds: [state.controlledId] });
  return state;
}
export function isPvePlayerTurn(state) {
  return state.mode === 'pve' && !state.winner && getClockActionState(state, state.controlledId).decisionReady;
}
const pveParty = state => state.units.filter(unit => unit.side === 'player' && alive(unit));
const samePveCell = (a, b) => a.x === b.x && a.y === b.y;
const pveRadiusContains = (point, center, radius) => (point.x - center.x) ** 2 + (point.y - center.y) ** 2 <= radius ** 2;
function pveNextStart(cast, cycle) {
  const endAt = cast.resolveAt + (cast.kind === 'safe' ? 1 : 0);
  return endAt + (cycle === CENSHANG_ROTATION.length - 1 ? 6 : CENSHANG_ROTATION[cycle].nextDelay ?? 1);
}
export function getPveForecast(state, count = 3) {
  if (state.mode !== 'pve' || state.winner || !alive(byId(state, state.pve?.bossId))) return [];
  let cycle = state.pve.cycle;
  const current = state.pve.wave || state.pve.cast || state.pve.resolvingCast;
  let startsAt = Math.max(state.tick, byId(state, state.pve.bossId).readyAt);
  if (current) {
    startsAt = pveNextStart(current, cycle);
    cycle = (cycle + 1) % CENSHANG_ROTATION.length;
  }
  const result = [], limit = Math.max(0, Math.min(12, Math.floor(Number(count) || 0)));
  for (let index = 0; index < limit; index++) {
    const spec = CENSHANG_ROTATION[cycle], skill = PVE_SKILLS[spec.id];
    const cast = { skillId: spec.id, name: spec.kind === 'lock' ? '玄冥锁' : skill.name,
      kind: spec.kind, startsAt, resolveAt: startsAt + spec.windup };
    result.push(cast);
    startsAt = pveNextStart(cast, cycle);
    cycle = (cycle + 1) % CENSHANG_ROTATION.length;
  }
  return result;
}
function pveCircleCells(state, center, radius) {
  const cells = [];
  for (let y = 0; y < getClockBoard(state).height; y++) for (let x = 0; x < getClockBoard(state).width; x++) {
    if (!pillar(state, x, y) && pveRadiusContains({ x, y }, center, radius)) cells.push({ x, y });
  }
  return cells;
}
function pveOutside(state, cells) {
  const result = [];
  for (let y = 0; y < getClockBoard(state).height; y++) for (let x = 0; x < getClockBoard(state).width; x++) {
    if (!pillar(state, x, y) && !cells.some(cell => samePveCell(cell, { x, y }))) result.push({ x, y });
  }
  return result;
}
function uniquePveCells(cells) { return [...new Map(cells.map(cell => [`${cell.x},${cell.y}`, cell])).values()]; }
function refreshPveCast(state) {
  const cast = state.pve?.cast;
  if (!cast) return;
  if (cast.kind === 'spread') {
    const targets = pveParty(state).filter(unit => cast.targetIds.includes(unit.id));
    cast.centers = targets.map(unit => ({ x: unit.x, y: unit.y, targetId: unit.id }));
    cast.cells = uniquePveCells(cast.centers.flatMap(center => pveCircleCells(state, center, cast.radius)));
  }
  if (cast.kind === 'stack') {
    cast.stackCount = pveParty(state).filter(unit => cast.safeCells.some(cell => samePveCell(cell, unit))).length;
    cast.requiredCount = CENSHANG.stackRequired;
  }
}
export function getPveDangerCells(state) { return structuredClone(state.mode === 'pve' ? (state.pve?.wave || state.pve?.cast)?.cells || [] : []); }
function pveWalkingDistance(state, actor, cells) {
  const blocked = new Set(state.units.filter(unit => alive(unit) && unit.id !== actor.id).map(unit => `${unit.x},${unit.y}`));
  const goals = new Set(cells.filter(cell => !blocked.has(`${cell.x},${cell.y}`)).map(cell => `${cell.x},${cell.y}`));
  const queue = [{ x: actor.x, y: actor.y, distance: 0 }], visited = new Set([`${actor.x},${actor.y}`]);
  for (let index = 0; index < queue.length; index++) {
    const point = queue[index];
    if (goals.has(`${point.x},${point.y}`)) return point.distance;
    for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const x = point.x + dx, y = point.y + dy, key = `${x},${y}`;
      if (!inside(state, x, y) || pillar(state, x, y) || blocked.has(key) || visited.has(key)) continue;
      visited.add(key); queue.push({ x, y, distance: point.distance + 1 });
    }
  }
  return getClockBoard(state).width + getClockBoard(state).height;
}
function pvePositionRisk(state, actor) {
  const cast = state.pve?.cast;
  if (!cast || actor.side !== 'player') return 0;
  if (cast.kind === 'spread') {
    const overlap = pveParty(state).filter(unit => unit.id !== actor.id && pveRadiusContains(actor, unit, cast.radius)).length * 55;
    const next = cast.followup;
    if (!next?.safeCells.length) return overlap;
    const travel = pveWalkingDistance(state, actor, next.safeCells);
    const afterMoves = Math.max(0, next.resolveAt - cast.resolveAt) * CLOCK_RULES.moveRange;
    // Spread first; among safe options, stay close enough to rejoin on foot.
    return overlap + Math.min(28, Math.max(0, travel - afterMoves) * 7) + travel * .7;
  }
  if (cast.kind === 'safe' || cast.kind === 'stack') {
    if (cast.safeCells.some(cell => samePveCell(cell, actor))) return 0;
    return 55 + pveWalkingDistance(state, actor, cast.safeCells) * 18;
  }
  return cast.cells.some(cell => samePveCell(cell, actor)) ? 65 : 0;
}
function emitPveSkill(state, boss, skill, target, cost = 0) {
  emit(state, 'skill', `岑伤施展${skill.name}。`, { actorId: boss.id, targetId: target?.id || null,
    skillId: skill.id, cost, timeCost: cost, nextReadyAt: boss.readyAt, readyAt: boss.readyAt,
    cooldownReadyAt: state.tick });
}
function addPveResonance(state, targets, skillId) {
  if (!targets.length) return;
  state.pve.mistakes++;
  for (const target of targets.filter(alive)) {
    const old = target.statuses.neili;
    applyStatus(state, target, 'neili', { name: '内力震荡', sourceId: state.pve.bossId,
      skillId: 'censhang_zhen', stacks: Math.min(6, (old?.stacks || 0) + 1), nextTick: old?.nextTick ?? state.tick + 2 },
      state.pve.bossId, skillId, `${target.name}的内力震荡增加一层。`);
  }
}
function processPveOngoing(state) {
  if (state.tick >= state.pve.enrageAt) {
    const boss = byId(state, state.pve.bossId);
    emit(state, 'telegraph', '岑伤狂暴，队伍被击溃。', { actorId: boss.id, action: 'enrage' });
    for (const target of pveParty(state)) {
      const values = damageValues(state, target, 1000000);
      applyDamage(state, target, values);
      emit(state, 'damage', `${target.name}被狂暴击倒。`, { actorId: boss.id, targetId: target.id, skillId: 'censhang_zhen', name: '狂暴', ...values });
    }
    for (const target of state.units.filter(unit => unit.side === 'player' && !alive(unit))) die(state, target, boss.id);
    return;
  }
  const hits = pveParty(state).filter(unit => unit.statuses.neili?.nextTick <= state.tick)
    .map(target => ({ target, values: damageValues(state, target, target.statuses.neili.stacks * 2) }));
  for (const { target, values } of hits) {
    target.statuses.neili.nextTick = state.tick + 2; applyDamage(state, target, values);
    emit(state, 'dot', `${target.name}受到${values.amount}点内力震荡伤害。`, { actorId: state.pve.bossId,
      targetId: target.id, skillId: 'censhang_zhen', statusKey: 'neili', name: '内力震荡', ...values });
  }
  for (const { target } of hits) if (!alive(target)) die(state, target, state.pve.bossId);
}
function pullPveParty(state, boss, cast) {
  emitPveSkill(state, boss, PVE_SKILLS.censhang_xuanming, null);
  const candidates = [[-1, 0], [0, -1], [0, 1], [1, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]]
    .map(([dx, dy]) => ({ x: boss.x + dx, y: boss.y + dy })).filter(cell => inside(state, cell.x, cell.y) && !pillar(state, cell.x, cell.y));
  const party = pveParty(state), destinations = new Map(), reserved = new Set();
  // Keep already-near units in place, so sequential visual snapshots never
  // temporarily put a pulled teammate on top of another living unit.
  for (const unit of party) {
    const point = candidates.find(cell => samePveCell(cell, unit));
    if (point) { destinations.set(unit.id, point); reserved.add(`${point.x},${point.y}`); }
  }
  for (const unit of party) if (!destinations.has(unit.id)) {
    const point = candidates.find(cell => !reserved.has(`${cell.x},${cell.y}`));
    destinations.set(unit.id, point); reserved.add(`${point.x},${point.y}`);
  }
  for (const target of party) {
    const from = { x: target.x, y: target.y }, to = destinations.get(target.id);
    // An encounter pull ignores ordinary player collision during the simultaneous relocation.
    target.x = to.x; target.y = to.y;
    emit(state, 'displace', `${target.name}被玄冥锁拉到岑伤身旁。`, { actorId: target.id, sourceId: boss.id,
      targetId: target.id, skillId: 'censhang_xuanming', from, to: { ...to }, displaced: true, pulled: true });
    applyStatus(state, target, 'xuanming', { name: '玄冥锁', sourceId: boss.id, expiresAt: cast.resolveAt + 1 },
      boss.id, 'censhang_xuanming', `${target.name}被玄冥锁锁住，只能使用蹑云。`);
  }
}
function beginPveCast(state, boss) {
  if (state.pve.phase === 2) {
    state.pve.phase = 1; state.pve.phaseName = '满月'; state.pve.round++;
    emit(state, 'phase', '新月结束，岑伤再次施展皓月功。', { actorId: boss.id, name: '满月', phase: 1 });
  }
  const spec = CENSHANG_ROTATION[state.pve.cycle], skill = PVE_SKILLS[spec.id];
  const controlled = byId(state, state.controlledId);
  const resolveAt = state.tick + spec.windup;
  const cast = { id: `${spec.id}-${state.pve.round}-${state.pve.cycle}`, skillId: spec.id,
    name: skill.name, kind: spec.kind, startedAt: state.tick, resolveAt, hint: spec.hint,
    cells: [], safeCells: [], targetIds: [], ...(skill.radius !== undefined ? { radius: skill.radius } : {}), ...(spec.wave ? { wave: spec.wave } : {}) };
  boss.readyAt = resolveAt;
  // Routine sword damage keeps healing relevant between avoidable mechanics.
  const ordinary = [...pveParty(state)].sort((a, b) => distance(a, boss) - distance(b, boss) || a.id.localeCompare(b.id))[0];
  if (ordinary) {
    emitPveSkill(state, boss, PVE_SKILLS.censhang_attack, ordinary, resolveAt - state.tick);
    dealDirectDamage(state, boss, ordinary, PVE_SKILLS.censhang_attack, damageValues(state, ordinary, PVE_SKILLS.censhang_attack.power, true));
    if (checkWinner(state)) return;
  }
  if (spec.kind === 'ground') {
    const all = pveParty(state), selected = [controlled, ...all.filter(unit => unit.id !== state.controlledId)].filter(alive).slice(0, CENSHANG.youlongTargets);
    cast.targetIds = selected.map(unit => unit.id);
    cast.centers = selected.map(unit => ({ x: unit.x, y: unit.y }));
    cast.cells = uniquePveCells(cast.centers.flatMap(center => pveCircleCells(state, center, 0)));
  } else if (spec.kind === 'lock') {
    cast.center = { x: boss.x, y: boss.y }; cast.cells = pveCircleCells(state, boss, 2.5);
    pullPveParty(state, boss, cast);
  } else if (spec.kind === 'spread') {
    cast.targetIds = pveParty(state).map(unit => unit.id);
    const next = CENSHANG_ROTATION[state.pve.cycle + 1], nextSkill = PVE_SKILLS[next.id];
    const center = { x: boss.x - 1, y: boss.y }, startsAt = pveNextStart(cast, state.pve.cycle);
    cast.followup = { skillId: next.id, name: nextSkill.name, kind: next.kind,
      startsAt, resolveAt: startsAt + next.windup, center, radius: nextSkill.radius,
      safeCells: pveCircleCells(state, center, nextSkill.radius), requiredCount: CENSHANG.stackRequired };
    state.pve.nextStack = structuredClone(cast.followup);
  } else if (spec.kind === 'safe') {
    // The phantom is a ground mechanic, never an extra attackable combatant.
    cast.center = state.pve.round % 2 ? { x: 3, y: 3 } : { x: 6, y: 3 };
    cast.safeCells = pveCircleCells(state, cast.center, 1.5); cast.cells = pveOutside(state, cast.safeCells);
    cast.phantom = { ...cast.center, name: '幻念剑影' };
  } else if (spec.kind === 'stack') {
    const planned = state.pve.nextStack?.skillId === skill.id && state.pve.nextStack.startsAt === state.tick ? state.pve.nextStack : null;
    cast.center = planned ? { ...planned.center } : { x: boss.x - 1, y: boss.y };
    cast.safeCells = planned ? structuredClone(planned.safeCells) : pveCircleCells(state, cast.center, skill.radius);
    cast.cells = pveOutside(state, cast.safeCells); cast.requiredCount = CENSHANG.stackRequired;
    state.pve.nextStack = null;
  }
  state.pve.cast = cast; refreshPveCast(state);
  emit(state, 'telegraph', `${skill.name}：${cast.hint} 第${resolveAt}刻${cast.kind === 'safe' ? '开始扩散' : '结算'}。`,
    { actorId: boss.id, skillId: skill.id, action: 'warn', cast: structuredClone(cast) });
  completeAction(state, boss, skill.id, null, resolveAt - state.tick);
}
function resolvePveWave(state, boss, cast, skill) {
  const startTick = state.tick, count = 4, inner = 1.5;
  const center = cast.center;
  const outer = Math.ceil(Math.hypot(Math.max(center.x, getClockBoard(state).width - 1 - center.x), Math.max(center.y, getClockBoard(state).height - 1 - center.y)));
  const hitIds = new Set(), hitTargets = [];
  for (let index = 1; index <= count; index++) {
    const subtick = index / count, innerRadius = inner + (outer - inner) * (index - 1) / count;
    const outerRadius = inner + (outer - inner) * index / count;
    const waveCells = cast.cells.filter(cell => !pveRadiusContains(cell, center, innerRadius) && pveRadiusContains(cell, center, outerRadius));
    const pulse = { index, count, innerRadius, outerRadius };
    const pulseCast = { ...cast, cells: waveCells, pulse };
    state.tick = startTick + subtick;
    state.pve.wave = { ...pulseCast, castId: cast.id, index, count, subtick, at: state.tick, innerRadius, outerRadius,
      startedAt: startTick, endsAt: startTick + 1 };
    // This action genuinely consumes one logical tick. Apply its crossed
    // integer boundary before the final wave instead of skipping DOTs, HoTs,
    // expiration or field pulses and then allowing actions in the past.
    if (index === count) {
      emit(state, 'time', `时间推进至T${state.tick}。`, { time: state.tick });
      expireStatuses(state); processFieldPulses(state); processDots(state); processHots(state); processPveOngoing(state);
    }
    emit(state, 'telegraph', `山环月辉第${index}圈向外扩散。`, { actorId: boss.id, skillId: skill.id,
      action: 'pulse', at: state.tick, subtick, cast: pulseCast });
    const hits = pveParty(state).filter(target => !hitIds.has(target.id) && waveCells.some(cell => samePveCell(cell, target)))
      .map(target => ({ target, preview: damageValues(state, target, skill.power, true) }));
    for (const { target, preview } of hits) {
      hitIds.add(target.id); hitTargets.push(target);
      dealDirectDamage(state, boss, target, skill, preview);
    }
  }
  state.tick = startTick + 1; state.pve.wave = null;
  return hitTargets;
}
function resolvePveCast(state, boss) {
  refreshPveCast(state);
  const cast = structuredClone(state.pve.cast), skill = PVE_SKILLS[cast.skillId], party = pveParty(state);
  state.pve.resolvingCast = cast;
  state.pve.cast = null;
  emit(state, 'telegraph', `${cast.name}落下。`, { actorId: boss.id, skillId: skill.id, action: 'resolve', cast });
  let hits = [], failures = [];
  if (cast.kind === 'ground' || cast.kind === 'lock') {
    hits = party.filter(unit => cast.cells.some(cell => samePveCell(cell, unit))).map(target => ({ target, power: skill.power }));
    if (cast.kind === 'lock') failures = hits.map(hit => hit.target);
  } else if (cast.kind === 'spread') {
    hits = party.map(target => ({ target, power: party.some(otherUnit => otherUnit.id !== target.id && pveRadiusContains(target, otherUnit, cast.radius)) ? 36 : skill.power }));
    if (hits.some(hit => hit.power > skill.power)) failures = party;
  } else if (cast.kind === 'safe') {
    failures = resolvePveWave(state, boss, cast, skill);
  } else if (cast.kind === 'stack') {
    const sharing = party.filter(unit => cast.safeCells.some(cell => samePveCell(cell, unit)));
    const enough = sharing.length >= CENSHANG.stackRequired;
    hits = sharing.map(target => ({ target, power: Math.ceil(skill.power / sharing.length) }));
    if (!enough) {
      failures = party;
      for (const target of party) {
        const existing = hits.find(hit => hit.target.id === target.id);
        if (existing) existing.power += 32; else hits.push({ target, power: 32 });
      }
    }
    emit(state, 'mechanic', enough ? `${sharing.length}人共同分担剑分幽明。` : `仅${sharing.length}人承伤，剑分幽明波及全队。`,
      { actorId: boss.id, skillId: skill.id, name: cast.name, participants: sharing.map(unit => unit.id), requiredCount: CENSHANG.stackRequired, success: enough });
  }
  // Compute the full area hit before source deaths remove protection. AOE and
  // reflection finish as one encounter action; victory is checked afterwards.
  const values = hits.map(hit => ({ ...hit, preview: damageValues(state, hit.target, hit.power, true) }));
  for (const hit of values) if (alive(hit.target)) dealDirectDamage(state, boss, hit.target, skill, hit.preview);
  if (alive(boss)) addPveResonance(state, failures, skill.id);
  for (const target of party) if (target.statuses.xuanming) removeStatuses(state, target, ['xuanming'], `${target.name}的玄冥锁结束。`);
  const nextStart = pveNextStart(cast, state.pve.cycle);
  state.pve.resolvingCast = null;
  state.pve.resolvedMechanics++; state.pve.cycle++;
  if (state.pve.cycle >= CENSHANG_ROTATION.length) {
    state.pve.cycle = 0; state.pve.phase = 2; state.pve.phaseName = '新月';
    state.pve.vulnerableUntil = state.tick + 6; boss.readyAt = state.pve.vulnerableUntil;
    emit(state, 'phase', '岑伤进入新月，6刻内受到的伤害提高50%。', { actorId: boss.id, phase: 2, name: '新月', expiresAt: state.pve.vulnerableUntil });
  } else boss.readyAt = nextStart;
  completeAction(state, boss, skill.id, null, boss.readyAt - state.tick);
}
export function aiPveStep(state) {
  if (state.mode !== 'pve') return failure('当前不是首领挑战。');
  if (state.winner) return failure('对局已经结束。');
  if (state.pve.wave) return failure('圆环正在扩散，结束后再行动。');
  if (isPvePlayerTurn(state)) return failure('轮到你行动。');
  if (state.side === 'enemy') {
    const boss = byId(state, state.pve.bossId);
    if (!getClockActionState(state, boss.id).ready) return failure('首领尚未就绪。');
    clearEvents(state);
    if (state.pve.cast) resolvePveCast(state, boss); else beginPveCast(state, boss);
    return success(state);
  }
  const actorIds = pveParty(state).filter(unit => unit.id !== state.controlledId).map(unit => unit.id);
  return aiClockStep(state, { actorIds });
}

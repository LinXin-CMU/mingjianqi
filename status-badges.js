import { CLOCK_SKILLS, getClockSkill, getClockFields, pointInClockField } from './clock-engine.js';
import { SKILL_ICONS } from './jx3box-resources.js';

// Generic conditions are not attributed to a particular sect's skill art.
const glyph = (path, color = '#e3d8b5', background = '#273d51') => 'data:image/svg+xml,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="5" fill="${background}"/><g fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${path}</g></svg>`
);
const GENERIC = Object.freeze({
  immune: glyph('<path d="M16 4 25 8v7c0 6-4 10-9 13-5-3-9-7-9-13V8Z"/><path d="m11 16 3 3 7-7"/>', '#b9eadf'),
  stunned: glyph('<path d="m16 4 2.8 6.2 6.7.8-4.9 4.6 1.3 6.6-5.9-3.4-5.9 3.4 1.3-6.6L6.5 11l6.7-.8Z"/><path d="M6 26h20"/>', '#ffe2a2', '#593e47'),
  sealed: glyph('<circle cx="16" cy="16" r="10"/><path d="M16 10v6l4 3M7 6l19 20"/>', '#eec6df', '#49374f'),
  shield: glyph('<path d="M16 4 25 8v7c0 6-4 10-9 13-5-3-9-7-9-13V8Z"/><path d="M16 9v13M11 15h10"/>', '#b9dfed'),
  rally: glyph('<path d="m8 25 4-8 9-12 3 3-12 9-8 4M9 16l7 7M19 23l5-5M21 27l6-6"/>', '#f0cf92'),
  breached: glyph('<path d="M13 5h6v8h8v6h-8v8h-6v-8H5v-6h8Z"/><path d="M5 5l22 22"/>', '#ffd1b9', '#563b3f'),
  burning: glyph('<path d="M18 4c2 7-5 7-2 13 2-1 4-3 5-5 6 8 5 15-5 16-9-1-12-8-7-15 0 4 2 5 3 5-2-6 4-8 6-14Z"/>', '#edc7ef', '#4a3957'),
  xuanming: glyph('<path d="m11 20-2 2a5 5 0 0 1-7-7l6-6a5 5 0 0 1 7 0m2 3 2-2a5 5 0 0 1 7 7l-6 6a5 5 0 0 1-7 0M11 21l10-10"/>', '#f9c1d1', '#563847'),
  neili: glyph('<path d="M4 18h5l3-10 5 17 4-11 3 4h4"/>', '#f4b89f', '#5b3b3c'),
  newmoon: glyph('<path d="M22 5A12 12 0 1 0 27 23 12 12 0 0 1 22 5Z"/>', '#f4d797', '#51445b'),
});

const PROTECTIONS = new Set(['yushou', 'reflecting', 'chunni', 'fengxiu', 'evasion', 'guarded', 'ironwall', 'talentGuard']);
const PERIODIC = Object.freeze({
  shangyang: { name: '商阳指', skill: 'huajian_shangyang', kind: 'debuff', every: 2, priority: 72 },
  lancui: { name: '兰摧玉折', skill: 'huajian_lancui', kind: 'debuff', every: 2, priority: 73 },
  burning: { name: '蚀灵', skill: 'bolt', kind: 'debuff', every: 2, priority: 71, icon: GENERIC.burning },
  wozhen: { name: '握针', skill: 'lijing_wozhen', kind: 'buff', every: 1, priority: 67 },
  xiangluan: { name: '翔鸾舞柳', skill: 'yunchang_xiangluan', kind: 'buff', every: 2, priority: 66 },
});
const FIELD_NAMES = Object.freeze({
  zixia_pocangqiong: '破苍穹',
  taixu_shengtaiji: '生太极',
  zixia_zhenshanhe: '镇山河',
  taixu_tunriyue: '吞日月',
});

const finite = value => Number.isFinite(value);
const positive = value => finite(value) && value > 0;
const remainingAt = (value, tick) => finite(value?.expiresAt) ? Math.max(0, Math.ceil(value.expiresAt - tick)) : null;
const timeText = remaining => remaining == null ? '' : `剩${remaining}刻`;
const timeLabel = remaining => remaining == null ? '' : String(remaining);
const sentence = (...parts) => parts.filter(Boolean).join('；') + '。';

/**
 * Current, effective statuses only. Pure: neither the state nor the unit changes.
 *
 * Returns {id,name,icon,kind,priority,remaining,label,description}[] in descending
 * priority order. `remaining` is ticks until expiry (or the last periodic tick),
 * null only for a legacy status without an expiry. `label` is presentation-ready:
 * remaining duration, or ×remaining periodic ticks. It is not a timer source.
 */
export function getStatusBadges(state, unit) {
  if (!state || !unit || !(unit.hp > 0)) return [];
  const tick = finite(state.tick) ? state.tick : 0;
  const statuses = unit.statuses || {}, units = Array.isArray(state.units) ? state.units : [];
  const badges = [];
  const active = key => {
    let value = statuses[key];
    if (key === 'talentGuard' && Array.isArray(value?.entries)) {
      value = value.entries.filter(entry => entry.expiresAt > tick && units.some(source => source.id === entry.sourceId && source.hp > 0))
        .sort((a, b) => b.power - a.power || b.expiresAt - a.expiresAt)[0];
    }
    if (!value || typeof value !== 'object') return null;
    if (value.expiresAt != null && (!finite(value.expiresAt) || value.expiresAt <= tick)) return null;
    for (const count of ['ticks', 'charges', 'stacks', 'layers']) {
      if (value[count] != null && (!finite(value[count]) || value[count] <= 0)) return null;
    }
    if (key === 'barrier' && !positive(value.amount)) return null;
    if (key === 'yushou' && !positive(value.charges)) return null;
    if (PROTECTIONS.has(key) && !units.some(source => source.id === value.sourceId && source.hp > 0)) return null;
    return value;
  };
  function add(id, name, icon, kind, priority, value, text) {
    const remaining = remainingAt(value, tick);
    badges.push({ id, name, icon, kind, priority, remaining,
      label: timeLabel(remaining), description: sentence(text, timeText(remaining)) });
  }

  if (state.mode === 'pve') {
    const lock = active('xuanming'), resonance = active('neili');
    if (lock) add('xuanming', '玄冥锁', GENERIC.xuanming, 'debuff', 105, lock, '不能普通移动或施放门派技能，用蹑云逐月脱身');
    if (resonance) badges.push({id:'neili',name:'内力震荡',icon:GENERIC.neili,kind:'debuff',priority:81,remaining:null,label:'×' + resonance.stacks,description:`每2刻受到${resonance.stacks * 2}点基础伤害，持续到战斗结束。`});
    if (unit.id === state.pve?.bossId && state.pve.vulnerableUntil > tick) add('newmoon', '新月', GENERIC.newmoon, 'debuff', 102, {expiresAt:state.pve.vulnerableUntil}, '受到伤害提高50%');
  }

  const evasion = active('evasion'), immune = active('immune');
  const combo = active('talentCombo');
  if (combo) {
    const skill = CLOCK_SKILLS[combo.skillId];
    const changes = [combo.power > 0 && `额外${combo.power}点${skill?.type === 'heal' ? '治疗' : '伤害'}`,
      combo.timeCost != null && `出招后${combo.timeCost}刻可再行动`].filter(Boolean).join('，');
    add('talentCombo', combo.name || '奇穴强化', SKILL_ICONS[skill?.name] || GENERIC.rally, 'buff', 82, combo,
      `下一次${skill?.name || '出招'}${changes ? '：' + changes : '获得强化'}，使用后消耗`);
  }
  const talentGuard = active('talentGuard');
  if (talentGuard && positive(talentGuard.power)) add('talentGuard', talentGuard.name || '奇穴保护', GENERIC.shield, 'buff', 89, talentGuard,
    `减伤${talentGuard.power}%，与其他减伤取最高值`);
  const evasionImmune = !!immune && (immune.evasion || immune.name === '鹊踏枝免控' || CLOCK_SKILLS[immune.skillId]?.effect === 'evasion');
  const evasionName = evasion?.name || CLOCK_SKILLS[immune?.skillId]?.name || '鹊踏枝';
  const evasionIcon = SKILL_ICONS[evasionName] || GENERIC.immune;
  const combinedEvasion = !!evasion && positive(evasion.power) && evasionImmune
    && immune.sourceId === evasion.sourceId && immune.expiresAt === evasion.expiresAt;

  for (const [key, meta] of Object.entries(PERIODIC)) {
    const value = active(key);
    if (!value || !positive(value.ticks) || !positive(value.power)) continue;
    const every = positive(value.every) ? value.every : meta.every;
    const next = finite(value.nextTick) ? Math.max(0, Math.ceil(value.nextTick - tick)) : every;
    const remaining = Math.max(0, next + (value.ticks - 1) * every);
    const effect = meta.kind === 'debuff' ? `每次基础伤害${value.power}` : `每次基础治疗${value.power}`;
    const nextText = next ? `${next}刻后触发` : '本刻触发';
    const blockedHeal = meta.kind === 'buff' ? active('noHeal') ? '禁疗期间无法回血' : active('breached') ? '减疗期间治疗减半' : '' : '';
    badges.push({ id: key, name: meta.name, icon: meta.icon || SKILL_ICONS[meta.name], kind: meta.kind,
      priority: meta.priority, remaining, label: `×${value.ticks}`,
      description: sentence(effect, `剩${value.ticks}次，${nextText}`, blockedHeal) });
  }

  for (const key of ['stunned', 'sealed', 'yushou', 'immune', 'evasion', 'chunni', 'fengxiu',
    'guarded', 'ironwall', 'barrier', 'reflecting', 'noHeal', 'breached', 'charged', 'rallied', 'mounted']) {
    const value = active(key);
    if (!value) continue;
    if (key === 'stunned') add(key, '眩晕', GENERIC.stunned, 'debuff', 100, value, '无法正常行动，可用解控技能提前解除');
    else if (key === 'sealed') add(key, '封招', GENERIC.sealed, 'debuff', 97, value, `下次出招或等待后，多等${value.extraTime || 2}刻`);
    else if (key === 'yushou') add(key, '御', SKILL_ICONS['御'], 'buff', 96, value,
      `抵挡${value.charges}次直接伤害，持续伤害和反弹不会消耗`);
    else if (key === 'immune') {
      if (!combinedEvasion) add(key, evasionImmune ? value.name || evasionName + '免控' : '免控', evasionImmune ? evasionIcon : GENERIC.immune,
        'buff', 95, value, '免疫眩晕、封招、九转击退和捉影牵引');
    } else if (key === 'evasion') {
      if (positive(value.power)) add(key, evasionName, evasionIcon, 'buff', combinedEvasion ? 95 : 89, value,
        (combinedEvasion ? '免疫眩晕、封招、九转击退和捉影牵引；' : '') + `减伤${value.power}%`);
    } else if (['chunni', 'fengxiu', 'guarded', 'ironwall'].includes(key)) {
      if (!positive(value.power)) continue;
      const name = { chunni: '春泥护花', fengxiu: '风袖低昂', guarded: '护持', ironwall: '铁衣' }[key];
      add(key, name, SKILL_ICONS[name] || GENERIC.shield, 'buff', value.power >= 50 ? 94 : 89, value, `减伤${value.power}%`);
    } else if (key === 'barrier') add(key, '护盾', GENERIC.shield, 'buff', 90, value, `还能吸收${value.amount}伤害`);
    else if (key === 'reflecting') {
      if (!positive(value.reflect) && !positive(value.power)) continue;
      const effects = [positive(value.reflect) && `直接受击扣血后，按扣血的${value.reflect}%反弹`,
        positive(value.reflect) && '持续伤害和反弹伤害不触发', positive(value.power) && `减伤${value.power}%`].filter(Boolean).join('；');
      add(key, '罗汉金身', SKILL_ICONS['罗汉金身'], 'buff', 88, value, effects);
    } else if (key === 'noHeal') add(key, '禁疗', SKILL_ICONS['守缺式'], 'debuff', 91, value, '无法接受治疗');
    else if (key === 'breached') add(key, '减疗', GENERIC.breached, 'debuff', 86, value, '受到的治疗减半');
    else if (key === 'charged') add(key, '冲锋标记', SKILL_ICONS['断魂刺'], 'debuff', 75, value,
      `施加标记的天策用龙牙时，额外造成${getClockSkill(state, value.sourceId, 'aoxue_longya').bonus}伤害`);
    else if (key === 'rallied' && positive(value.power)) add(key, '战意', GENERIC.rally, 'buff', 55, value, `下次直接攻击增加${value.power}伤害`);
    else if (key === 'mounted') add(key, '骑乘', SKILL_ICONS['任驰骋'], 'buff', 50, value,
      `每次可移动${positive(value.moveRange) ? value.moveRange : 5}格，可用断魂刺`);
  }

  // Fields are taken from the live engine state, never from the targeting
  // preview. Equal effects share a badge, their longest duration and their
  // earliest remaining dispel pulse; protection never crosses team lines.
  const fields = new Map();
  for (const field of getClockFields({ ...state, tick, units })) {
    if (!pointInClockField(unit, field)) continue;
    const name = FIELD_NAMES[field.skillId];
    if (!name) continue;
    const dispelEvery = positive(field.dispelEvery) ? field.dispelEvery : 0;
    const hostile = field.side !== unit.side;
    if (hostile ? !dispelEvery : dispelEvery) continue;
    const reduction = positive(field.reduction) ? field.reduction : 0;
    const damageBonus = positive(field.damageBonus) ? field.damageBonus : 0;
    if (!dispelEvery && !reduction && !damageBonus && !field.immune && !field.displacementImmune) continue;
    const key = `${field.skillId}:${reduction}:${damageBonus}:${!!field.immune}:${!!field.displacementImmune}:${dispelEvery}`;
    const nextDispelAt = dispelEvery && finite(field.nextDispelAt) && field.nextDispelAt < field.expiresAt
      ? Math.max(tick, field.nextDispelAt) : Infinity;
    const previous = fields.get(key);
    if (!previous) fields.set(key, { ...field, count: 1, nextDispelAt });
    else {
      previous.expiresAt = Math.max(previous.expiresAt, field.expiresAt);
      previous.nextDispelAt = Math.min(previous.nextDispelAt, nextDispelAt);
      previous.count++;
    }
  }
  for (const [key, field] of fields) {
    const name = FIELD_NAMES[field.skillId], remaining = field.expiresAt - tick;
    if (positive(field.dispelEvery)) {
      const next = finite(field.nextDispelAt) ? field.nextDispelAt - tick : null;
      const nextText = next == null ? '到期前不再触发' : next > 0 ? `${next}刻后再次驱散` : '本刻驱散';
      const effect = (field.count > 1 ? '每个气场' : '') + `每${field.dispelEvery}刻移除1个防护`;
      badges.push({ id: `field:${key}`, name, icon: SKILL_ICONS[name], kind: 'debuff', priority: 84,
        remaining, label: timeLabel(remaining), description: sentence(effect, nextText,
          field.count > 1 && `当前重叠${field.count}场`, timeText(remaining), '离开气场即不受影响') });
      continue;
    }
    const effects = [field.immune && '免疫眩晕和封招', positive(field.reduction) && `减伤${field.reduction}%`,
      field.displacementImmune && '免疫击退和牵引', positive(field.damageBonus) && `直接攻击增加${field.damageBonus}伤害`].filter(Boolean).join('，');
    const priority = field.immune || field.displacementImmune ? 95 : field.reduction >= 50 ? 94 : field.reduction > 0 ? 89 : 56;
    badges.push({ id: `field:${key}`, name, icon: SKILL_ICONS[name], kind: 'buff', priority,
      remaining, label: timeLabel(remaining), description: sentence(effects, field.immune && !field.displacementImmune && '仍可被击退和牵引', timeText(remaining), '离开气场即失效') });
  }
  return badges.sort((a, b) => b.priority - a.priority || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

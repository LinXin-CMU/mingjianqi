/** JX3-inspired identities; every combat number below is a turn-based demo adaptation. */
import { SKILL_ICONS } from './jx3box-resources.js';
const skill = (id, name, type, range, target, power, timeCost, cooldown, summary, description, extra = {}) => Object.freeze({
  id, name, type, range, target, power, timeCost, cost: timeCost, cooldown, summary, description,
  icon: SKILL_ICONS[name], motionId: type === 'heal' ? 'heal' : type === 'attack' ? 'strike' : 'guard', ...extra,
});

export const XINFA_SKILLS = Object.freeze(Object.fromEntries([
  skill('zixia_sixiang', '四象轮回', 'attack', 4, 'enemy', 24, 2, 0, '伤害24', '造成24伤害。', { motionId: 'bolt' }),
  skill('zixia_liangyi', '两仪化形', 'attack', 4, 'enemy', 44, 3, 6, '伤害44', '造成44伤害。站在破苍穹中时同样获得增伤。', { motionId: 'burst' }),
  skill('zixia_jiuzhuan', '九转归一', 'attack', 3, 'enemy', 12, 2, 6, '伤害12 · 击退3格', '造成12伤害，并向远离自己的方向击退最多3格。遇到石柱、角色或边界提前停下。目标身上的免控或镇山河气场可抵挡击退，生太极气场不能。', { effect: 'knockback', pushDistance: 3, motionId: 'breach' }),
  skill('zixia_pocangqiong', '破苍穹', 'field', 4, 'ground', 10, 2, 8, '气场增伤10 · 12刻', '选择地块放置21格气场，持续12刻。范围为5×5去掉四角，石柱不改变气场形状。场内我方每次直接攻击多造成10伤害，离开范围就失去加成。棋盘外的部分不生效。', { effect: 'field', radius: 2, duration: 12, damageBonus: 10, motionId: 'rally' }),
  skill('zixia_zhenshanhe', '镇山河', 'field', 4, 'ground', 65, 2, 10, '范围解控 · 免控减伤65% · 3刻', '选择4格内地块放置气场，持续3刻。落地解除场内我方的眩晕和封招，场内我方免控、免击退和牵引，并减伤65%。受控时也可施放。离开范围就失去气场保护。', { effect: 'field', radius: 1, duration: 3, reduction: 65, immune: true, displacementImmune: true, breaksControl: true, motionId: 'guard' }),

  skill('taixu_sanhuan', '三环套月', 'attack', 1, 'enemy', 26, 2, 0, '伤害26', '对相邻敌人造成26伤害。'),
  skill('taixu_wuwo', '无我无剑', 'attack', 1, 'enemy', 48, 3, 6, '伤害48', '对相邻敌人造成48伤害。', { motionId: 'heavy' }),
  skill('taixu_shengtaiji', '生太极', 'field', 4, 'ground', 25, 2, 8, '免控减伤25% · 12刻', '选择4格内地块放置气场，持续12刻。场内我方免疫眩晕和封招，并减伤25%，仍会受到击退和牵引。离开范围就失去保护。', { effect: 'field', radius: 2, duration: 12, reduction: 25, immune: true, motionId: 'ironwall' }),
  skill('taixu_renjian', '人剑合一', 'field', 0, 'self', 28, 2, 6, '引爆脚下气场 · 伤害28 · 眩晕2刻', '引爆所有覆盖自身的气场，包括敌我双方的气场。先移除这些气场，再对其覆盖的每个敌人造成28伤害和2刻眩晕；重叠不重复命中。场内没有敌人时也可清场，远处气场保留。', { effect: 'explode', stun: 2, motionId: 'burst' }),
  skill('taixu_tunriyue', '吞日月', 'field', 4, 'ground', 0, 2, 6, '落地及每2刻驱散 · 12刻', '选择4格内地块放置气场，持续12刻。落地及此后每2刻，移除场内每个敌人的1个防护：优先御，其次最强减伤，最后护盾。气场、骑乘、免控和持续治疗不受影响。', { effect: 'field', radius: 2, duration: 12, dispelEvery: 2, motionId: 'cleanse' }),

  skill('aoxue_chuanyun', '穿云', 'attack', 1, 'enemy', 26, 2, 0, '伤害26', '对相邻敌人造成26伤害。'),
  skill('aoxue_renchicheng', '任驰骋', 'buff', 0, 'self', 0, 1, 1, '骑乘8刻 · 移动5格', '上马后8刻内每次最多移动5格，并能使用断魂刺。到期下马，移动回到2格；移动、受击或出招不会提前下马。骑乘期间不能重复上马，到期后可重新施放。', { effect: 'mount', duration: 8, moveRange: 5, motionId: 'rally' }),
  skill('aoxue_duanhun', '断魂刺', 'attack', 4, 'enemy', 26, 2, 6, '突进26伤害 · 标记', '上马后才能使用。冲到目标身旁的空地，造成26伤害并标记6刻。落点不能被角色占据，也不能隔着石柱。', { effect: 'charge', duration: 6, motionId: 'breach' }),
  skill('aoxue_longya', '龙牙', 'attack', 1, 'enemy', 40, 3, 6, '伤害40 · 有标记+20', '对相邻敌人造成40伤害。若目标带有你施加的断魂刺标记，本次伤害额外增加20，并移除标记。', { effect: 'chargeFinish', bonus: 20, motionId: 'heavy' }),
  skill('aoxue_yu', '御', 'buff', 0, 'self', 0, 1, 6, '挡1次直伤 · 4刻', '4刻内抵挡下一次直接攻击的伤害，抵挡后消失。持续伤害和反弹伤害不会触发；攻击附带的上毒、控制等效果仍会生效。', { effect: 'block', duration: 4, charges: 1, motionId: 'guard' }),

  skill('huajian_yangming', '阳明指', 'attack', 4, 'enemy', 22, 2, 0, '伤害22', '造成22伤害。', { motionId: 'bolt' }),
  skill('huajian_shangyang', '商阳指', 'attack', 4, 'enemy', 6, 1, 0, '伤害6 · 持续10×4', '先造成6伤害，再每2刻造成10伤害，共4次，持续8刻。原地施放后1刻可再行动，移动后为2刻。再次施放会补满4次，不会叠加，也不会推迟下一次伤害。', { effect: 'dot', dotKey: 'shangyang', dotPower: 10, dotTicks: 4, dotEvery: 2, motionId: 'bolt' }),
  skill('huajian_lancui', '兰摧玉折', 'attack', 4, 'enemy', 8, 1, 6, '伤害8 · 持续14×4', '先造成8伤害，再每2刻造成14伤害，共4次，持续8刻。原地施放后1刻可再行动，移动后为2刻。再次施放会补满4次，不推迟下一次伤害。可与商阳同时存在，可被净化解除。', { effect: 'dot', dotKey: 'lancui', dotPower: 14, dotTicks: 4, dotEvery: 2, motionId: 'bolt' }),
  skill('huajian_yushi', '玉石俱焚', 'attack', 4, 'enemy', 14, 3, 8, '伤害14＋剩余持续伤害', '把自己施加的商阳和兰摧的剩余基础伤害一次打出，再加14伤害。两种持续伤害随即消失；目标至少要带有其中一种。', { effect: 'detonate', motionId: 'burst' }),
  skill('huajian_taiyin', '太阴指', 'buff', 3, 'ground', 0, 1, 6, '位移3格 · 解控', '解除自身眩晕和封招，移至3格内可见空地，不能穿过石柱。受控时也可原地解控，但仍须等到自己恢复行动。不会清除持续伤害或禁疗。', { effect: 'retreat', breaksControl: true, motionId: 'clarity' }),

  skill('lijing_juzhen', '局针', 'heal', 4, 'ally', 26, 2, 0, '治疗26', '立即恢复26生命。可治疗自己。'),
  skill('lijing_wozhen', '握针', 'heal', 4, 'ally', 0, 1, 0, '每刻治疗12 · 共4次', '给自己或队友挂上握针，从下一刻起每刻恢复12生命，共4次。可以提前给满血目标使用。再次施放补满4次，不叠加，也不推迟下一次治疗。', { effect: 'hot', hotKey: 'wozhen', hotPower: 12, hotTicks: 4, hotEvery: 1 }),
  skill('lijing_chunni', '春泥护花', 'buff', 4, 'ally', 60, 2, 8, '减伤60% · 持续4刻', '让自己或队友受到的伤害减少60%，持续4刻。多种减伤只取最高值；施放者倒下后保护结束。', { effect: 'guard', duration: 4, motionId: 'guard' }),
  skill('lijing_lizhen', '利针', 'heal', 4, 'ally', 24, 2, 6, '清除负面 · 治疗24', '先清除目标身上的负面效果，再恢复24生命。眩晕、禁疗、持续伤害和冲锋标记都能清除。', { effect: 'cleanse', motionId: 'cleanse' }),
  skill('lijing_tingfeng', '听风吹雪', 'heal', 4, 'ally', 18, 2, 8, '平衡血量 · 各治疗18', '把你和队友的现有生命加在一起，按各自最大生命的比例重新分配，然后各治疗18。生命转移不受禁疗影响，后续治疗仍受禁疗和减疗影响。不能对自己使用。', { effect: 'balance', motionId: 'firstaid' }),

  skill('bingxin_jianqi', '剑气长江', 'attack', 4, 'enemy', 26, 2, 0, '伤害26', '造成26伤害。', { motionId: 'bolt' }),
  skill('bingxin_jianpo', '剑破虚空', 'attack', 4, 'enemy', 44, 3, 6, '伤害44', '造成44伤害。', { motionId: 'burst' }),
  skill('bingxin_jianxin', '剑心通明', 'attack', 4, 'enemy', 12, 1, 6, '伤害12 · 出招后多等2刻', '造成12伤害。目标下次行动后的等待时间增加2刻；6刻内未触发则消失，对免疫控制的目标不生效。', { effect: 'seal', duration: 6, motionId: 'seal' }),
  skill('bingxin_dican', '帝骖龙翔', 'control', 3, 'enemy', 0, 1, 6, '眩晕2刻', '让目标2刻内无法行动，可被净化解除。解除后，目标2刻内免疫控制。对免疫控制的目标无效。', { effect: 'stun', stun: 2, motionId: 'seal' }),
  skill('bingxin_quetazhi', '鹊踏枝', 'buff', 0, 'self', 35, 1, 8, '解控、免控 · 减伤35%', '解除自身眩晕和封招，4刻内免疫控制并减伤35%。被控时也能用，但仍要等到原本能行动的时间。持续伤害、禁疗、减疗和冲锋标记保留。', { effect: 'evasion', duration: 4, motionId: 'clarity' }),

  skill('yunchang_huixue', '回雪飘摇', 'heal', 4, 'ally', 32, 2, 0, '治疗32', '恢复32生命。可治疗自己。'),
  skill('yunchang_xiangluan', '翔鸾舞柳', 'heal', 4, 'ally', 10, 1, 0, '治疗10＋后续12×3', '立即治疗10，再每2刻治疗12，共3次。再次施放会补满3次，不会叠加，也不会推迟下一次治疗。', { effect: 'hot', hotKey: 'xiangluan', hotPower: 12, hotTicks: 3, hotEvery: 2 }),
  skill('yunchang_wangmu', '王母挥袂', 'heal', 4, 'ally', 44, 1, 6, '治疗44', '立即恢复44生命。原地施放后等1刻可再行动，移动后施放则等2刻。', { motionId: 'firstaid' }),
  skill('yunchang_fengxiu', '风袖低昂', 'heal', 4, 'ally', 34, 2, 8, '治疗34 · 减伤40%', '立即恢复34生命，随后4刻内受到的伤害减少40%。多种减伤只取最高值。', { effect: 'healGuard', reduction: 40, duration: 4, motionId: 'guard' }),
  skill('yunchang_quetazhi', '鹊踏枝', 'buff', 0, 'self', 35, 1, 8, '解控、免控 · 减伤35%', '解除自身眩晕和封招，4刻内免疫控制并减伤35%。被控时也能用，但仍要等到原本能行动的时间。持续伤害、禁疗、减疗和冲锋标记保留。', { effect: 'evasion', duration: 4, motionId: 'clarity' }),

  skill('yijin_pudu', '普渡四方', 'attack', 1, 'enemy', 26, 2, 0, '伤害26', '对相邻敌人造成26伤害。'),
  skill('yijin_weituo', '韦陀献杵', 'attack', 1, 'enemy', 48, 3, 6, '伤害48', '对相邻敌人造成48伤害。', { motionId: 'heavy' }),
  skill('yijin_luohan', '罗汉金身', 'buff', 0, 'self', 25, 1, 6, '减伤25% · 反弹50%', '4刻内减伤25%。受到直接攻击后，把实际扣除生命的50%伤害反弹给攻击者。持续伤害不触发，反弹伤害也不会再次反弹。', { effect: 'reflect', reduction: 25, reflect: 50, duration: 4, motionId: 'ironwall' }),
  skill('yijin_shouque', '守缺式', 'attack', 1, 'enemy', 20, 1, 6, '伤害20 · 禁疗2刻', '造成20伤害，让目标2刻内无法接受治疗。禁疗可以被净化解除。', { effect: 'antiheal', duration: 2, motionId: 'breach' }),
  skill('yijin_zhuoying', '捉影式', 'control', 4, 'enemy', 0, 2, 6, '拉近最多3格', '将敌人向自己拉近最多3格，遇到石柱、角色或自己身前时停下。目标身上的免控或镇山河气场可抵挡牵引，生太极气场不能。不会推迟目标的行动时间。', { effect: 'pull', pullDistance: 3, motionId: 'breach' }),

  skill('shared_nieyun', '蹑云逐月', 'buff', 4, 'ground', 0, 1, 8, '位移4格', '移至4格内可见空地，不能穿过石柱。蹑云不能解除控制：眩晕时不可使用，封招仍会增加出招后的等待时间。先移动再用蹑云，出招后至少等待2刻。', { effect: 'retreat', motionId: 'evade' }),
].map(value => [value.id, value])));

const role = (id, name, fullName, sect, kind, description, tags, skills, burstSkill) => Object.freeze({
  id, name, fullName, sect, kind, maxHp: kind === 'vanguard' ? 90 : kind === 'healer' ? 82 : 76,
  description, tags: Object.freeze(tags), icon: `./assets/xinfa/${id}.png`,
  burstSkill, mobilitySkill: 'shared_nieyun', skills: Object.freeze([...skills, burstSkill, 'shared_nieyun']),
});
export const XINFA_ROLES = Object.freeze(Object.fromEntries([
  role('zixia', '紫霞', '紫霞功', '纯阳', 'mage', '气场增益，两仪爆发，九转推人', ['气场', '击退', '爆发'], ['zixia_sixiang', 'zixia_jiuzhuan', 'zixia_pocangqiong', 'zixia_zhenshanhe'], 'zixia_liangyi'),
  role('taixu', '太虚', '太虚剑意', '纯阳', 'vanguard', '气场保护，引爆群控，驱散防护', ['近战', '气场', '驱散'], ['taixu_sanhuan', 'taixu_shengtaiji', 'taixu_renjian', 'taixu_tunriyue'], 'taixu_wuwo'),
  role('aoxue', '傲血', '傲血战意', '天策', 'vanguard', '上马突进，标记爆发，御挡重击', ['骑乘', '突进', '连招'], ['aoxue_chuanyun', 'aoxue_renchicheng', 'aoxue_duanhun', 'aoxue_yu'], 'aoxue_longya'),
  role('huajian', '花间', '花间游', '万花', 'mage', '持续掉血，玉石引爆，太阴脱身', ['持续伤害', '引爆', '脱身'], ['huajian_yangming', 'huajian_shangyang', 'huajian_lancui', 'huajian_taiyin'], 'huajian_yushi'),
  role('lijing', '离经', '离经易道', '万花', 'healer', '局针抬血，握针续航，减伤净化', ['持续治疗', '净化', '生命转移'], ['lijing_juzhen', 'lijing_wozhen', 'lijing_chunni', 'lijing_lizhen'], 'lijing_tingfeng'),
  role('bingxin', '冰心', '冰心诀', '七秀', 'mage', '控制接爆发，解控保护自己', ['远程', '控制', '爆发'], ['bingxin_jianqi', 'bingxin_jianxin', 'bingxin_dican', 'bingxin_quetazhi'], 'bingxin_jianpo'),
  role('yunchang', '云裳', '云裳心经', '七秀', 'healer', '持续回血，快速救急，解控自保', ['治疗', '急救', '解控'], ['yunchang_huixue', 'yunchang_xiangluan', 'yunchang_fengxiu', 'yunchang_quetazhi'], 'yunchang_wangmu'),
  role('yijin', '易筋', '易筋经', '少林', 'vanguard', '捉影拉人，禁疗爆发，反弹自保', ['牵引', '反弹', '禁疗'], ['yijin_pudu', 'yijin_luohan', 'yijin_shouque', 'yijin_zhuoying'], 'yijin_weituo'),
].map(value => [value.id, value])));
export const XINFA_ORDER = Object.freeze(['zixia', 'taixu', 'aoxue', 'huajian', 'lijing', 'bingxin', 'yunchang', 'yijin']);
export const DEFAULT_LINEUP = Object.freeze(['aoxue', 'zixia', 'lijing']);

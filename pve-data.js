/** Three-player adaptation of yunmoer's 九老洞 guide. All numbers/grid timings are demo rules. */
const bossSkill = (id, name, power, extra = {}) => Object.freeze({
  id, name, type: 'attack', target: 'enemy', range: 16, power,
  timeCost: 2, cost: 2, cooldown: 0, motionId: 'heavy',
  summary: `伤害${power}`, description: `岑伤造成${power}伤害。`, ...extra,
});
export const PVE_SKILLS = Object.freeze({
  censhang_attack: bossSkill('censhang_attack', '泉映千山剑法', 18),
  censhang_youlong: bossSkill('censhang_youlong', '游龙荡影', 48, { motionId: 'burst', description: '锁定队员当前所在的一格，蓄力后击中该格。连续释放两次，离开红格即可躲开。' }),
  censhang_xuanming: bossSkill('censhang_xuanming', '玄冥锁', 0, { motionId: 'seal', description: '将队员拉到岑伤身边。锁住时不能普通移动或使用门派技能，只能用蹑云逐月脱身。' }),
  censhang_cuiyun: bossSkill('censhang_cuiyun', '摧云斩波', 56, { motionId: 'burst', description: '玄冥锁后蓄力，击中岑伤身边的红圈。用蹑云离开；命中后增加内力震荡。' }),
  censhang_xingcan: bossSkill('censhang_xingcan', '星灿', 12, { radius: 2.5, motionId: 'burst', description: '每人携带半径2.5格的红圈，随角色移动。结算时，圈内有队友则受到36伤害，并增加内力震荡；彼此不在对方圈内时受到12伤害。分散结算后两刻，进入提前标出的集合圈分摊剑分幽明。' }),
  censhang_shanhuan: bossSkill('censhang_shanhuan', '山环月辉', 60, { motionId: 'burst', description: '进入幻影脚下的绿色安全区。圆环在一刻内向外扩散四段，每经过一圈真实结算一次，区外每名队员最多受到60伤害并增加内力震荡。' }),
  censhang_jianfen: bossSkill('censhang_jianfen', '剑分幽明', 60, { radius: 1.5, motionId: 'burst', description: '星灿结束后两刻结算。至少2人进入提前标出的绿色剑气圈，分担60伤害。三人一起分摊时每人20伤害；人数不足时，圈内仍需承担伤害，全队再受32伤害。首版只保留抱团分摊分支。' }),
  censhang_zhen: bossSkill('censhang_zhen', '内力震荡', 2, { motionId: 'bolt', description: '未正确应对机制时累加，每2刻受到每层2点伤害，持续到战斗结束。' }),
  censhang_haoyue: bossSkill('censhang_haoyue', '皓月功', 0, { type: 'buff', target: 'self', motionId: 'rally', description: '一轮招式结束后进入6刻新月，受到的所有伤害提高50%。' }),
});
export const CENSHANG = Object.freeze({
  id: 'censhang', name: '岑伤', fullName: '岑伤', sect: '九老洞', kind: 'boss', maxHp: 1150,
  partySize: 3, youlongTargets: 2, stackRequired: 2,
  description: '九老洞首领。躲游龙、蹑云脱锁、星灿分散后剑分集合、月辉入圈。',
  tags: Object.freeze(['首领', '机制']), skills: Object.freeze(Object.keys(PVE_SKILLS)),
});
export const CENSHANG_ROTATION = Object.freeze([
  { id: 'censhang_youlong', kind: 'ground', windup: 3, hint: '离开红格；每个落点只打一格。', wave: 1 },
  { id: 'censhang_youlong', kind: 'ground', windup: 3, hint: '第二次游龙：再次离开点名格。', wave: 2 },
  { id: 'censhang_cuiyun', kind: 'lock', windup: 3, hint: '被玄冥锁拉住了：用蹑云离开红圈。' },
  { id: 'censhang_xingcan', kind: 'spread', windup: 4, nextDelay: 0, hint: '先分散，随后集合；别站进队友的红圈。' },
  { id: 'censhang_jianfen', kind: 'stack', windup: 2, hint: '至少2人进入绿色圈；三人分摊更轻。' },
  { id: 'censhang_shanhuan', kind: 'safe', windup: 4, hint: '进入幻影脚下的绿色安全圈。' },
]);
export const CENSHANG_SOURCE = Object.freeze({
  title: '九老洞 · 岑伤', author: 'yunmoer', url: 'https://www.jx3box.com/fb/66234',
});

/** Read-only teaching pauses over real PvP event snapshots. */
export function getTutorialPlaybackPause(before, event) {
  if (!before?.tutorial || before.tutorial.phase !== 'active' || !event?.snapshot) return null;
  const state = event.snapshot;
  const player = state.units.find(unit => unit.id === before.controlledId);
  if (!player) return null;
  const remaining = Math.max(0, player.readyAt - state.tick);
  const cooldown = Math.max(0, (player.cooldowns.zixia_liangyi || 0) - state.tick);
  const common = { remaining, cooldown, tick: state.tick };

  if (before.tutorial.stage === 'first_turn' && event.type === 'damage'
    && event.actorId === player.id && event.skillId === 'zixia_liangyi') {
    return { ...common, key: 'recovery-start', title: '你正在恢复',
      instruction: `出招结束，${remaining}刻后才能再次行动。`,
      detail: '刻是双方共用的计时单位。恢复期间，不能移动或出招。',
      nextLabel: '看陪练出招' };
  }
  if (before.tutorial.stage !== 'watch') return null;
  if (event.type === 'damage' && event.targetId === player.id && state.tick === 1) {
    return { ...common, key: 'opponent-acted', title: '第1刻 · 陪练出招',
      instruction: `陪练已经反击，你还要恢复${remaining}刻。`,
      detail: '等待恢复时，对手也在行动。双方用的是同一个时钟。',
      nextLabel: '看第2刻' };
  }
  if (event.type === 'time' && state.tick === 2) {
    return { ...common, key: 'recovery-one', title: '第2刻 · 继续恢复',
      instruction: `还差${remaining}刻，暂时不能移动或出招。`,
      detail: '这里只为演示逐刻停顿；实战会自动推进到下个能行动的人。',
      nextLabel: '看第3刻' };
  }
  if (event.type === 'turn' && event.side === 'player' && state.tick === 3) {
    return { ...common, key: 'recovery-ready', title: '第3刻 · 又轮到你',
      instruction: `你已恢复，两仪还要冷却${cooldown}刻。`,
      detail: '角色恢复和技能冷却分别计算。接下来用可用的四象出招。',
      nextLabel: '继续出招' };
  }
  return null;
}

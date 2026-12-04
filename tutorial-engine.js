import {
  createClockGame, getClockActionState, getClockSkillState, getClockMoves,
  previewClockSkill, executeClockMove, executeClockAction,
} from './clock-engine.js';

const PLAYER_ID = 'p-zixia';
const OPPONENT_ID = 'e-bingxin';
const BASIC = 'zixia_sixiang';
const BURST = 'zixia_liangyi';
const TOTAL = 4;
const PREFERRED_CELL = Object.freeze({ x: 3, y: 2 });
const STAGES = Object.freeze(['intro', 'first_turn', 'watch', 'second_turn', 'complete']);
const failure = error => ({ ok: false, error, events: [] });
const unit = (state, id) => state.units.find(value => value.id === id);
const sameCell = (a, b) => a?.x === b?.x && a?.y === b?.y;

function lesson(state) {
  const current = state?.tutorial;
  return current && STAGES.includes(current.stage) ? current : null;
}

function canAttackAfterMove(state, point, skillId) {
  const after = structuredClone(state);
  const moved = executeClockMove(after, PLAYER_ID, point);
  return moved.ok && previewClockSkill(after, PLAYER_ID, skillId, OPPONENT_ID).ok;
}

function guidedMoves(state) {
  if (!getClockActionState(state, PLAYER_ID).canMove) return [];
  const secondTurn = state.tutorial.stage === 'second_turn';
  const moves = getClockMoves(state, PLAYER_ID).filter(point => point.distance > 0
    && (!secondTurn || canAttackAfterMove(state, point, BASIC)));
  return moves.map(({ x, y }) => ({ x, y })).sort((a, b) => Number(sameCell(b, PREFERRED_CELL)) - Number(sameCell(a, PREFERRED_CELL)));
}

/** One uninterrupted duel using standard PvP rules, without saved talents. */
export function createTutorialGame() {
  // Keep normal lineup validation unchanged, then retain only the two actual
  // participants. C4 and E4 are close enough that every legal first move keeps
  // both characters within their ordinary four-cell attack ranges.
  const state = createClockGame('standard', {
    playerLineup: ['zixia', 'aoxue', 'lijing'],
    enemyLineup: ['yijin', 'bingxin', 'yunchang'],
  });
  state.units = state.units.filter(value => value.id === PLAYER_ID || value.id === OPPONENT_ID);
  state.lineups = { player: ['zixia'], enemy: ['bingxin'] };
  state.controlledId = PLAYER_ID;
  state.tutorial = { index: 0, total: TOTAL, phase: 'active', stage: 'intro' };
  Object.assign(unit(state, PLAYER_ID), { name: '气纯', x: 2, y: 3, readyAt: 0, ai: false });
  Object.assign(unit(state, OPPONENT_ID), { name: '陪练', x: 4, y: 3, readyAt: 1, ai: true });
  // Discard only factory events that still refer to the unused teammates.
  state.events = [];
  state.log = [];
  state.eventId = 0;
  return state;
}

export function getTutorialView(state) {
  const current = lesson(state);
  if (!current) return null;
  const { index, phase, stage } = current;
  const availability = getClockActionState(state, PLAYER_ID);
  const view = {
    index, total: TOTAL, phase, stage, title: '', instruction: '', detail: '',
    allowedSkills: [], highlightSkills: [], highlightCells: [], highlightTargetId: null,
    highlightWait: false, highlightTimeline: stage === 'intro' || stage === 'watch' || stage === 'second_turn',
    canMove: false, canWait: false,
    nextLabel: stage === 'intro' ? '开始操作' : phase === 'passed' ? '开始对战' : '继续',
  };
  if (stage === 'intro') {
    view.title = '回合与刻';
    view.instruction = '轮到你时，可先移动一次，再出一招。';
    view.detail = '刻是行动时间，不是秒；思考不走表。';
  } else if (stage === 'first_turn') {
    view.title = '轮到你出手';
    view.instruction = availability.moved ? '已移动，接着用两仪攻击陪练。' : '可先移动，再用两仪攻击陪练。';
    view.detail = availability.moved ? '位置立即变化，时间仍是第0刻。' : '也可以原地出招，移动只限一次。';
    view.allowedSkills = [BURST];
    view.highlightSkills = [BURST];
    view.highlightTargetId = OPPONENT_ID;
    view.canMove = availability.canMove;
    view.highlightCells = guidedMoves(state);
  } else if (stage === 'watch') {
    const remaining = Math.max(0, unit(state, PLAYER_ID).readyAt - state.tick);
    view.title = '等到恢复';
    view.instruction = remaining ? '你正在恢复，还需' + remaining + '刻。' : '恢复结束，准备再次出招。';
    view.detail = '恢复期间不能移动或出招。';
    view.allowedSkills = [BASIC, BURST];
  } else if (stage === 'second_turn') {
    const cooldown = getClockSkillState(state, PLAYER_ID, BURST).remaining;
    view.title = '再次轮到你';
    view.instruction = availability.moved ? '已移动，用四象轮回攻击陪练。' : '现在可以直接用四象攻击陪练。';
    view.detail = '你已恢复，两仪还在冷却' + cooldown + '刻。';
    // The burst remains visible for the cooldown comparison, but only the
    // basic attack is permitted in this guided action.
    view.allowedSkills = [BASIC, BURST];
    view.highlightSkills = [BASIC];
    view.highlightTargetId = OPPONENT_ID;
    view.canMove = availability.canMove;
    view.highlightCells = guidedMoves(state);
  } else {
    view.title = '教程完成';
    view.instruction = '先恢复的角色先出手。';
    view.detail = '角色恢复和技能冷却各自计算。';
  }
  return view;
}

export function validateTutorialIntent(state, intent) {
  const current = lesson(state);
  if (!current) return { ok: false, error: '当前不在教程中。' };
  if (current.phase === 'passed' || state.winner) return { ok: false, error: '教程已完成。' };
  if (current.stage === 'intro') return { ok: false, error: '先看完提示，再开始操作。' };
  if (current.stage === 'watch') return { ok: false, error: '先看完这次恢复与反击。' };
  if (!intent || intent.actorId !== PLAYER_ID) return { ok: false, error: '教程只操作你的气纯。' };
  if (state.side !== 'player') return { ok: false, error: '现在轮到陪练。' };
  if (!['first_turn', 'second_turn'].includes(current.stage)) return { ok: false, error: '先完成当前提示。' };
  if (intent.type === 'move') {
    const available = getClockActionState(state, PLAYER_ID);
    if (!available.canMove) return { ok: false, error: available.reason || '本次行动已经移动过，接着出招。' };
    if (!getClockMoves(state, PLAYER_ID).some(point => point.distance > 0 && sameCell(point, intent.to))) return { ok: false, error: '请选择高亮范围内的空地。' };
    if (current.stage === 'second_turn' && !canAttackAfterMove(state, intent.to, BASIC)) return { ok: false, error: '这次先走到还能攻击陪练的位置。' };
    return { ok: true };
  }
  if (intent.type === 'skill') {
    const wanted = current.stage === 'first_turn' ? BURST : BASIC;
    if (intent.skillId !== wanted) return { ok: false, error: wanted === BASIC ? '两仪还在冷却，这次用四象。' : '这次先用两仪化形。' };
    if (intent.targetId !== OPPONENT_ID || intent.targetPoint) return { ok: false, error: '点选陪练作为目标。' };
    const preview = previewClockSkill(state, PLAYER_ID, wanted, OPPONENT_ID);
    return preview.ok ? { ok: true } : { ok: false, error: preview.error };
  }
  return { ok: false, error: '本次可选择移动，然后出招。' };
}

export function executeTutorialIntent(state, intent) {
  const validation = validateTutorialIntent(state, intent);
  if (!validation.ok) return failure(validation.error);
  if (intent.type === 'move') return executeClockMove(state, PLAYER_ID, intent.to);
  const stage = state.tutorial.stage;
  const result = executeClockAction(state, { actorId: PLAYER_ID, skillId: intent.skillId, targetId: OPPONENT_ID });
  if (!result.ok) return result;
  if (stage === 'first_turn') {
    state.tutorial.stage = 'watch';
    state.tutorial.index = 2;
  } else {
    state.tutorial.stage = 'complete';
    state.tutorial.phase = 'passed';
  }
  // Preserve the engine's original event snapshots. The UI can pause their
  // playback to show recovery without inserting waits or changing the clock.
  return result;
}

export function stepTutorialOpponent(state) {
  const current = lesson(state);
  if (!current || current.phase !== 'active' || current.stage !== 'watch' || state.winner) return failure('陪练暂时不出招。');
  if (state.side !== 'enemy') return failure('还没轮到陪练。');
  const result = executeClockAction(state, { actorId: OPPONENT_ID, skillId: 'bingxin_jianqi', targetId: PLAYER_ID });
  if (result.ok) {
    state.tutorial.stage = 'second_turn';
    state.tutorial.index = 3;
  }
  return result;
}

export function advanceTutorial(state) {
  const current = lesson(state);
  if (!current || current.phase !== 'active' || current.stage !== 'intro') return null;
  const next = structuredClone(state);
  next.tutorial = { index: 1, total: TOTAL, phase: 'active', stage: 'first_turn' };
  next.events = [];
  return next;
}

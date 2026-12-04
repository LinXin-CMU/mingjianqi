import assert from 'node:assert/strict';
import {
  BOARD, XINFA_ORDER, XINFA_ROLES, CLOCK_ROLES, createClockGame, matchPveTeam,
  isPvePlayerTurn, aiPveStep, aiClockStep, executeClockAction, executeClockMove,
  waitClockActor, getClockMoves, getClockGroundTargets, getClockSkillState,
  previewClockSkill, getPveDangerCells, getPveForecast, getClockBoard, getClockLineOfSight, getClockActionState,
} from './dist/clock-engine.js';
let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('PASS', name); };
const unit = (s, id) => s.units.find(u => u.id === id);
const boss = s => unit(s, s.pve.bossId);
const player = s => unit(s, s.controlledId);
const party = s => s.units.filter(u => u.side === 'player' && u.hp > 0);
const same = (a, b) => a.x === b.x && a.y === b.y;
const down = u => Object.assign(u, { hp: 0, eliminated: true, statuses: {} });
const cells = s => {
  const BOARD = getClockBoard(s);
  const out = [];
  for (let y = 0; y < BOARD.height; y++) for (let x = 0; x < BOARD.width; x++)
    if (!BOARD.pillars.some(p => same(p, { x, y })) && !same(boss(s), { x, y })) out.push({ x, y });
  return out;
};
function start(cycle, role = 'zixia', positions = null, tick = 0) {
  const s = createClockGame('pve', { playerRole: role, seed: 1 });
  if (positions) place(s, positions);
  s.tick = tick; boss(s).readyAt = tick;
  s.pve.cycle = cycle; player(s).readyAt = tick + 2; player(s).pveDecidedAt = s.tick; s.side = 'enemy';
  const result = aiPveStep(s); assert.ok(result.ok, result.error);
  assert.ok(s.pve.cast); for (const u of party(s)) { u.hp = u.maxHp; u.pveDecidedAt = s.tick - 1; }
  return s;
}
function resolve(s) {
  s.tick = s.pve.cast.resolveAt; s.side = 'enemy'; s.activeActor = null; s.moved = false; boss(s).readyAt = s.tick;
  for (const u of party(s)) { u.readyAt = s.tick + 10; u.pveDecidedAt = s.tick; }
  const ally = party(s).find(u => u.id !== s.controlledId); if (ally) { ally.readyAt = s.tick; ally.pveDecidedAt = s.tick - 1; }
  return aiPveStep(s);
}
function place(s, positions) { party(s).forEach((u, index) => Object.assign(u, positions[index])); }
function invariant(s) {
  const BOARD = getClockBoard(s);
  const occupied = new Set();
  for (const u of s.units) {
    assert.ok(CLOCK_ROLES[u.role]); assert.ok(u.hp >= 0 && u.hp <= u.maxHp);
    if (u.hp <= 0) continue;
    const key = `${u.x},${u.y}`; assert.ok(!occupied.has(key), `overlap ${key}`); occupied.add(key);
    assert.ok(u.x >= 0 && u.x < BOARD.width && u.y >= 0 && u.y < BOARD.height);
    assert.ok(!BOARD.pillars.some(p => same(p, u)));
  }
}

test('every heart matches two different teammates, exactly two damage and one healer', () => {
  for (const role of XINFA_ORDER) for (const seed of [1, 47, 901]) {
    const lineup = matchPveTeam(role, seed); assert.equal(lineup.length, 3); assert.equal(lineup[0], role);
    assert.equal(new Set(lineup).size, 3); assert.equal(lineup.filter(id => XINFA_ROLES[id].kind === 'healer').length, 1);
    assert.deepEqual(lineup, matchPveTeam(role, seed));
    const s = createClockGame('pve', { playerRole: role, seed });
    assert.equal(s.units.length, 4); assert.equal(s.controlledId, `p-${role}`);
    assert.equal(s.units.filter(u => u.ai && u.side === 'player').length, 2);
    assert.equal(boss(s).maxHp, 1150);
    assert.equal(player(s).ai, false); assert.equal(boss(s).role, 'censhang'); invariant(s);
  }
  assert.throws(() => matchPveTeam('missing')); assert.throws(() => createClockGame('pve', { playerRole: 'missing' }));
});

test('PvE is a 9 by 9 open square while PvP retains its two pillars', () => {
  const s = createClockGame('pve', {playerRole:'zixia', seed:1});
  assert.deepEqual(getClockBoard(s), {width:9,height:9,pillars:[]});
  Object.assign(player(s), {x:4,y:2});
  assert.ok(getClockMoves(s,s.controlledId).some(p=>p.x===4&&p.y===1));
  assert.equal(getClockLineOfSight(s,{x:4,y:0},{x:4,y:8}),true);
  const p = createClockGame('standard', {playerLineup:['zixia','aoxue','lijing'],enemyLineup:['taixu','bingxin','yunchang']});
  assert.deepEqual(getClockBoard(p),BOARD);
  assert.equal(getClockLineOfSight(p,{x:4,y:0},{x:4,y:2}),false);
  assert.equal(getClockLineOfSight(p,{x:3,y:1},{x:4,y:2}),true,'diagonal grazing stays legal');
});

test('automatic steps never act for the player or move time during a decision', () => {
  const s = createClockGame('pve', { playerRole: 'zixia' }), before = structuredClone(s);
  assert.ok(isPvePlayerTurn(s)); assert.equal(aiPveStep(s).ok, false); assert.deepEqual(s, before);
  const r = executeClockAction(s, { actorId: s.controlledId, skillId: 'zixia_sixiang', targetId: s.pve.bossId });
  assert.ok(r.ok); assert.equal(s.side, 'player'); assert.equal(s.tick, 0);
  for (let i = 0; i < 4 && !s.pve.cast; i++) { const step = aiPveStep(s); assert.ok(step.ok, step.error); }
  assert.ok(s.pve.cast);
  assert.equal(s.pve.cast.resolveAt, 3, 'the first Youlong keeps its three-tick deadline after a two-tick skill');
  const expected = structuredClone(player(s));
  for (let i = 0; i < 12 && !isPvePlayerTurn(s); i++) {
    const r = aiPveStep(s); assert.ok(r.ok, r.error);
    assert.ok(r.events.filter(e => e.type === 'skill' || e.type === 'move' || e.type === 'wait').every(e => e.actorId !== s.controlledId));
    assert.equal(player(s).x, expected.x); assert.equal(player(s).y, expected.y);
  }
  assert.ok(isPvePlayerTurn(s)); const stopped = structuredClone(s);
  assert.equal(s.tick, 1, 'a two-tick recovery still stops for the intervening movement decision');
  assert.equal(getClockActionState(s,s.controlledId).ready,false);
  assert.equal(getClockActionState(s,s.controlledId).canMove,true);
  assert.equal(aiPveStep(s).ok, false); assert.deepEqual(s, stopped);
});

test('boss deadlines stay fixed when the player recovery is extended', () => {
  for (const readyAt of [0, 2, 20]) {
    const s = createClockGame('pve', { playerRole: 'zixia' });
    player(s).readyAt = readyAt; player(s).pveDecidedAt = s.tick; s.side = 'enemy';
    const warned = aiPveStep(s); assert.ok(warned.ok, warned.error);
    assert.equal(s.pve.cast.startedAt, 0); assert.equal(s.pve.cast.resolveAt, 3);
    assert.equal(boss(s).readyAt, 3); assert.equal(player(s).readyAt, readyAt);
  }
});

test('the opening forecast announces the real first lock at tick eight and its strike at tick eleven', () => {
  const s = createClockGame('pve', { playerRole: 'zixia' }), before = structuredClone(s);
  const opening = getPveForecast(s);
  assert.deepEqual(opening.map(c => [c.kind,c.startsAt,c.resolveAt]), [['ground',0,3],['ground',4,7],['lock',8,11]]);
  assert.equal(getPveForecast(s, 2).length, 2); assert.deepEqual(s, before, 'reading the forecast is pure');
  let firstGroundSeen = false, lockWarned = null, lockResolved = null;
  for (let steps = 0; steps < 100 && !lockResolved; steps++) {
    const result = isPvePlayerTurn(s) ? aiClockStep(s, {actorIds:[s.controlledId]}) : aiPveStep(s);
    assert.ok(result.ok, result.error);
    for (const event of result.events) {
      if (event.type !== 'telegraph') continue;
      if (!firstGroundSeen && event.action === 'warn' && event.cast.kind === 'ground') {
        firstGroundSeen = true;
        const forecast = getPveForecast(event.snapshot).find(c => c.kind === 'lock');
        assert.ok(forecast); assert.equal(forecast.startsAt, 8); assert.equal(forecast.resolveAt, 11);
      }
      if (event.cast?.kind === 'lock' && event.action === 'warn') lockWarned = event;
      if (event.cast?.kind === 'lock' && event.action === 'resolve') lockResolved = event;
    }
  }
  assert.ok(firstGroundSeen); assert.ok(lockWarned); assert.ok(lockResolved);
  assert.equal(lockWarned.tick, 8); assert.equal(lockWarned.cast.resolveAt, 11); assert.equal(lockResolved.tick, 11);
});

test('casting the four-tick Liudu burst at tick eight cannot delay the announced tick-eleven lock strike', () => {
  const s = createClockGame('pve', { playerRole:'yijin', seed:1, talentsEnabled:true });
  assert.equal(player(s).talents.core, 'yijin_44405');
  s.tick = 4; s.pve.cycle = 1; s.side = 'enemy'; boss(s).readyAt = 4;
  for (const u of party(s)) u.pveDecidedAt = 4;
  const opening = aiPveStep(s); assert.ok(opening.ok, opening.error);
  const warning = opening.events.find(e => e.type === 'telegraph' && e.action === 'warn');
  const lock = getPveForecast(warning.snapshot).find(c => c.kind === 'lock');
  assert.deepEqual([lock.startsAt,lock.resolveAt], [8,11]);
  for (let steps = 0; !(isPvePlayerTurn(s) && s.tick === 8) && steps < 60; steps++) {
    if (isPvePlayerTurn(s)) {
      if (s.pve.cast?.kind === 'ground' && getPveDangerCells(s).some(p => same(p,player(s)))) {
        const safe = getClockMoves(s,s.controlledId).find(p => Math.abs(p.x-boss(s).x)+Math.abs(p.y-boss(s).y) === 1
          && !getPveDangerCells(s).some(c => same(c,p)));
        assert.ok(safe); const moved = executeClockMove(s,s.controlledId,safe); assert.ok(moved.ok,moved.error);
      }
      assert.ok(waitClockActor(s,s.controlledId).ok);
    } else {
      const result = aiPveStep(s); assert.ok(result.ok,result.error);
    }
    assert.ok(s.tick <= 8);
  }
  assert.equal(s.tick,8); assert.ok(isPvePlayerTurn(s));
  const preview = previewClockSkill(s,s.controlledId,'yijin_weituo',s.pve.bossId);
  assert.ok(preview.ok,preview.error); assert.equal(preview.cost,4);
  const cast = executeClockAction(s,{actorId:s.controlledId,skillId:'yijin_weituo',targetId:s.pve.bossId});
  assert.ok(cast.ok,cast.error); assert.equal(player(s).readyAt,12);
  let locked = false, struck = null;
  for (let steps = 0; !struck && steps < 60; steps++) {
    let result;
    if (isPvePlayerTurn(s)) {
      assert.ok(s.tick >= 9 && s.tick <= 11);
      assert.equal(player(s).readyAt,12);
      assert.equal(getClockSkillState(s,s.controlledId,'shared_nieyun').ready,false);
      const before = structuredClone(s), escaped = executeClockAction(s,{actorId:s.controlledId,skillId:'shared_nieyun',targetPoint:{x:1,y:3}});
      assert.equal(escaped.ok,false); assert.match(escaped.error,/T12/); assert.deepEqual(s,before);
      result = waitClockActor(s,s.controlledId);
    } else result = aiPveStep(s);
    assert.ok(result.ok,result.error);
    for (const event of result.events) {
      if (event.type === 'telegraph' && event.action === 'warn' && event.cast.kind === 'lock') {
        locked = true; assert.equal(event.tick,8); assert.equal(event.cast.resolveAt,11);
      }
      if (event.type === 'damage' && event.skillId === 'censhang_cuiyun' && event.targetId === s.controlledId) struck = event;
    }
  }
  assert.ok(locked); assert.ok(struck); assert.equal(struck.tick,11); assert.equal(struck.rawAmount,56);
});

test('every recovery tick permits one move and wait without changing skill recovery or cooldown', () => {
  const s=createClockGame('pve',{playerRole:'zixia',seed:1}), actor=player(s);
  const automatic=()=>{let steps=0;while(!s.winner&&!isPvePlayerTurn(s)&&steps++<12){const result=aiPveStep(s);assert.ok(result.ok,result.error);}assert.ok(isPvePlayerTurn(s));};
  const opening=executeClockAction(s,{actorId:actor.id,skillId:'zixia_liangyi',targetId:s.pve.bossId});assert.ok(opening.ok,opening.error);
  assert.equal(actor.readyAt,3);assert.equal(actor.cooldowns.zixia_liangyi,6);assert.equal(getClockActionState(s,actor.id).canWait,false);
  for(const tick of [1,2]) {
    automatic();assert.equal(s.tick,tick);const action=getClockActionState(s,actor.id);
    assert.equal(action.decisionReady,true);assert.equal(action.ready,false);assert.equal(action.canMove,true);assert.equal(action.canWait,true);
    const destination=getClockMoves(s,actor.id).find(point=>point.distance===1);assert.ok(destination);
    assert.ok(executeClockMove(s,actor.id,destination).ok);assert.equal(s.tick,tick);assert.equal(actor.readyAt,3);assert.equal(actor.cooldowns.zixia_liangyi,6);
    assert.equal(getClockActionState(s,actor.id).canMove,false);assert.equal(getClockActionState(s,actor.id).canWait,true);
    const before=structuredClone(s);assert.equal(executeClockMove(s,actor.id,{x:actor.x+1,y:actor.y}).ok,false);
    assert.equal(executeClockAction(s,{actorId:actor.id,skillId:'zixia_sixiang',targetId:s.pve.bossId}).ok,false);assert.deepEqual(s,before);
    assert.ok(waitClockActor(s,actor.id).ok);assert.equal(actor.readyAt,3);assert.equal(actor.pveDecidedAt,tick);
    assert.equal(getClockActionState(s,actor.id).decisionReady,false);assert.equal(getClockActionState(s,actor.id).canWait,false);
  }
  automatic();assert.equal(s.tick,3);assert.equal(getClockActionState(s,actor.id).ready,true);
  const destination=getClockMoves(s,actor.id).find(point=>point.distance===1);assert.ok(executeClockMove(s,actor.id,destination).ok);
  const lightness=getClockGroundTargets(s,actor.id,'shared_nieyun')[0];assert.ok(lightness);
  const preview=previewClockSkill(s,actor.id,'shared_nieyun',lightness);assert.equal(preview.cost,2,'move then one-tick skill retains the two-tick recovery floor');
  assert.ok(executeClockAction(s,{actorId:actor.id,skillId:'shared_nieyun',targetPoint:lightness}).ok);assert.equal(actor.readyAt,5);assert.equal(actor.cooldowns.shared_nieyun,11);
  automatic();assert.equal(s.tick,4);assert.equal(getClockActionState(s,actor.id).canMove,true);assert.equal(actor.readyAt,5);
});

test('PvE waiting consumes the tick, preserves seal for the next skill, and controlled recovery never skips input', () => {
  const s=createClockGame('pve',{playerRole:'zixia'}), actor=player(s);
  actor.statuses.sealed={sourceId:s.pve.bossId,expiresAt:9,extraTime:2};
  const destination=getClockMoves(s,actor.id).find(point=>point.distance===1);assert.ok(executeClockMove(s,actor.id,destination).ok);
  assert.ok(waitClockActor(s,actor.id).ok);assert.equal(actor.readyAt,1);assert.ok(actor.statuses.sealed);assert.equal(actor.pveDecidedAt,0);
  const before=structuredClone(s);assert.equal(waitClockActor(s,actor.id).ok,false);assert.deepEqual(s,before);
});

test('recovering teammates can leave a red tile on its resolution tick before the boss hits', () => {
  const s=start(0), marked=party(s).find(u=>u.id!==s.controlledId&&s.pve.cast.targetIds.includes(u.id));assert.ok(marked);
  s.tick=s.pve.cast.resolveAt;s.side='player';s.activeActor=null;s.moved=false;boss(s).readyAt=s.tick;
  for(const u of party(s))u.pveDecidedAt=s.tick;marked.pveDecidedAt=s.tick-1;marked.readyAt=s.tick+10;
  const recovery=marked.readyAt, oldCell={x:marked.x,y:marked.y};assert.equal(getClockActionState(s,marked.id).ready,false);
  const step=aiPveStep(s);assert.ok(step.ok,step.error);assert.ok(step.events.some(e=>e.type==='move'&&e.actorId===marked.id));
  assert.equal(step.events.some(e=>e.type==='skill'&&e.actorId===marked.id),false);assert.equal(marked.readyAt,recovery);assert.ok(!same(marked,oldCell));
  assert.equal(s.side,'enemy');const resolved=aiPveStep(s);assert.ok(resolved.ok,resolved.error);
  assert.equal(resolved.events.some(e=>e.type==='damage'&&e.skillId==='censhang_youlong'&&e.targetId===marked.id),false);
});

test('fixed Youlong circles remain at the warned cells when a targeted player moves', () => {
  const s = start(0), cast = structuredClone(s.pve.cast);
  assert.equal(cast.cells.length, cast.centers.length, 'each warned red circle occupies exactly one tile');
  assert.equal(cast.targetIds.length, 2, 'three-person Youlong marks two players');
  assert.ok(cast.cells.every(cell => cast.centers.some(center => same(cell,center))));
  s.side = 'player'; player(s).readyAt = s.tick;
  const safe = getClockMoves(s, s.controlledId).find(p => p.distance > 0 && !cast.cells.some(c => same(c, p)));
  assert.ok(safe); assert.ok(executeClockMove(s, s.controlledId, safe).ok);
  assert.deepEqual(s.pve.cast.cells, cast.cells);
  const before = player(s).hp; const r = resolve(s); assert.ok(r.ok);
  assert.equal(player(s).hp, before); assert.ok(r.events.some(e => e.type === 'telegraph' && e.action === 'resolve'));
  assert.equal(r.events.some(e => e.type === 'damage' && e.targetId === s.controlledId), false);
});

test('Xuanming locks ordinary actions and sect lightness, while Nieyun moves and unlocks', () => {
  const s = start(2, 'huajian'); assert.equal(s.pve.cast.kind, 'lock');
  s.side = 'player'; player(s).readyAt = s.tick;
  assert.ok(player(s).statuses.xuanming); assert.deepEqual(getClockMoves(s, s.controlledId), []);
  assert.equal(getClockSkillState(s, s.controlledId, 'huajian_yangming').ready, false);
  assert.equal(getClockSkillState(s, s.controlledId, 'huajian_taiyin').ready, false);
  const escape = getClockGroundTargets(s, s.controlledId, 'shared_nieyun').find(p => !s.pve.cast.cells.some(c => same(c, p)));
  assert.ok(escape); const r = executeClockAction(s, { actorId: s.controlledId, skillId: 'shared_nieyun', targetPoint: escape });
  assert.ok(r.ok, r.error); assert.equal(player(s).statuses.xuanming, undefined); assert.ok(same(player(s), escape));
  for (const event of r.events) invariant(event.snapshot);
  const before = player(s).hp; resolve(s); assert.equal(player(s).hp, before);
});

test('remaining in Cuiyun takes damage and persistent Inner Resonance is not a normal cleanse', () => {
  const s = start(2, 'lijing'), target = player(s); const before = target.hp;
  const r = resolve(s); assert.ok(r.ok); assert.equal(target.hp, before - 56); assert.equal(target.statuses.neili.stacks, 1);
  s.side = 'player'; s.activeActor = null; target.readyAt = s.tick; target.pveDecidedAt=s.tick-1;
  const cleansed = executeClockAction(s, { actorId: target.id, skillId: 'lijing_lizhen', targetId: target.id });
  assert.ok(cleansed.ok, cleansed.error); assert.ok(target.statuses.neili);
});

test('Star warnings cover 21-cell radius-2.5 circles, clip at board edges and stop following fallen targets', () => {
  const s = start(3, 'zixia', [{x:0,y:0},{x:8,y:0},{x:8,y:8}]);
  assert.equal(s.pve.cast.radius, 2.5);
  const warned = getPveDangerCells(s).map(p => `${p.x},${p.y}`).sort();
  const expected = ['0,0','1,0','2,0','0,1','1,1','2,1','0,2','1,2',
    '8,0','7,0','6,0','8,1','7,1','6,1','8,2','7,2',
    '8,8','7,8','6,8','8,7','7,7','6,7','8,6','7,6'].sort();
  assert.deepEqual(warned, expected, 'three corner circles contain exactly their clipped footprints');
  assert.equal(new Set(warned).size, warned.length);
  const fallen = party(s)[2]; down(fallen);
  assert.ok(waitClockActor(s, s.controlledId).ok);
  assert.equal(s.pve.cast.centers.some(center => center.targetId === fallen.id), false);
  assert.equal(getPveDangerCells(s).some(p => same(p, {x:8,y:8})), false);
  const middle = start(3, 'zixia', [{x:4,y:4},{x:0,y:0},{x:8,y:0}]);
  party(middle).filter(u => u.id !== middle.controlledId).forEach(down);
  assert.ok(waitClockActor(middle, middle.controlledId).ok);
  assert.equal(getPveDangerCells(middle).length, 21);
  assert.ok(getPveDangerCells(middle).some(p => same(p, {x:6,y:5})));
  assert.equal(getPveDangerCells(middle).some(p => same(p, {x:6,y:6})), false);
});

test('Star punishes distance two and diagonal (2,1), while (2,2) and axial distance three are safe', () => {
  for (const [neighbor, damage] of [[{x:2,y:0},36],[{x:2,y:1},36],[{x:2,y:2},12],[{x:3,y:0},12]]) {
    const s = start(3, 'zixia', [{x:0,y:0},neighbor,{x:8,y:8}]);
    const r = resolve(s); assert.ok(r.ok, r.error);
    const hits = r.events.filter(e => e.type === 'damage' && e.skillId === 'censhang_xingcan');
    assert.equal(hits.length, 3, 'each marked player receives only one Star hit');
    assert.equal(new Set(hits.map(hit => hit.targetId)).size, 3);
    assert.deepEqual(party(s).map(u => u.maxHp-u.hp), [damage,damage,12]);
    assert.equal(s.pve.mistakes, damage === 36 ? 1 : 0);
    assert.ok(party(s).every(u => damage === 36 ? u.statuses.neili?.stacks === 1 : !u.statuses.neili));
  }
});

test('Star warning circles follow an actual move and the resolution uses the same new positions', () => {
  const s = start(3, 'zixia', [{x:0,y:0},{x:4,y:0},{x:8,y:8}]);
  const followup = structuredClone(s.pve.cast.followup);
  assert.ok(followup); assert.equal(followup.skillId, 'censhang_jianfen');
  assert.ok(getPveDangerCells(s).some(p => same(p, {x:0,y:2})));
  assert.equal(getPveDangerCells(s).some(p => same(p, {x:2,y:2})), false);
  const moved = executeClockMove(s, s.controlledId, {x:2,y:0}); assert.ok(moved.ok, moved.error);
  assert.equal(getPveDangerCells(s).some(p => same(p, {x:0,y:2})), false);
  assert.ok(getPveDangerCells(s).some(p => same(p, {x:2,y:2})));
  assert.deepEqual(s.pve.cast.followup, followup, 'the future stack point and deadline do not follow the moving Star circle');
  assert.deepEqual(s.pve.cast.centers.map(c => ({x:c.x,y:c.y})), party(s).map(u => ({x:u.x,y:u.y})));
  const before = structuredClone(s.pve.cast), r = resolve(s); assert.ok(r.ok, r.error);
  const resolved = r.events.find(e => e.type === 'telegraph' && e.action === 'resolve').cast;
  assert.deepEqual(resolved.cells, before.cells); assert.deepEqual(resolved.centers, before.centers);
  assert.deepEqual(party(s).map(u => u.maxHp-u.hp), [36,36,12]);
  for (const event of [...moved.events, ...r.events]) invariant(event.snapshot);
});

test('a recovering healer teammate leaves the newly dangerous diagonal (2,1) Star position before impact', () => {
  const s = start(3, 'huajian', [{x:0,y:0},{x:8,y:8},{x:2,y:1}]);
  const healer = party(s).find(u => XINFA_ROLES[u.role].kind === 'healer');
  assert.ok(healer); assert.ok(same(healer, {x:2,y:1}));
  s.tick = s.pve.cast.resolveAt; s.side = 'player'; s.activeActor = null; s.moved = false;
  boss(s).readyAt = s.tick;
  for (const u of party(s)) u.pveDecidedAt = s.tick;
  healer.pveDecidedAt = s.tick - 1; healer.readyAt = s.tick + 10;
  const readyAt = healer.readyAt, step = aiPveStep(s); assert.ok(step.ok, step.error);
  assert.ok(step.events.some(e => e.type === 'move' && e.actorId === healer.id));
  assert.equal(step.events.some(e => e.type === 'skill' && e.actorId === healer.id), false);
  assert.equal(healer.readyAt, readyAt);
  assert.ok(Math.hypot(healer.x-player(s).x, healer.y-player(s).y) > 2.5);
  assert.equal(s.side, 'enemy'); const resolved = aiPveStep(s); assert.ok(resolved.ok, resolved.error);
  assert.ok(party(s).every(u => u.hp === u.maxHp-12 && !u.statuses.neili));
});

test('the future stack preview neither protects players early nor replaces the active Star danger', () => {
  const s = start(3, 'zixia', [{x:4,y:3},{x:3,y:2},{x:8,y:8}], 12);
  assert.deepEqual(s.pve.cast.safeCells, []);
  assert.ok(s.pve.cast.followup.safeCells.some(p => same(p, player(s))));
  assert.ok(getPveDangerCells(s).some(p => same(p, player(s))));
  const result = resolve(s); assert.ok(result.ok, result.error);
  assert.equal(player(s).hp, player(s).maxHp - 36);
  assert.equal(result.events.find(e => e.type === 'damage' && e.targetId === s.controlledId && e.skillId === 'censhang_xingcan').rawAmount, 36);
});

test('Star resolves at sixteen and starts its exact forecast stack immediately, leaving both seventeen and eighteen to move', () => {
  const s = start(3, 'zixia', [{x:0,y:3},{x:4,y:0},{x:7,y:3}], 12);
  const next = structuredClone(s.pve.cast.followup);
  assert.equal(s.pve.cast.resolveAt, 16);
  assert.deepEqual([next.startsAt,next.resolveAt,next.radius,next.requiredCount], [16,18,1.5,2]);
  assert.deepEqual(next.center, {x:4,y:3}); assert.equal(next.safeCells.length, 9);
  assert.deepEqual(getPveForecast(s)[0], {skillId:'censhang_jianfen',name:'剑分幽明',kind:'stack',startsAt:16,resolveAt:18});
  s.tick = 16; s.side = 'enemy'; s.activeActor = null; s.moved = false; boss(s).readyAt = 16;
  for (const u of party(s)) { u.readyAt = 100; u.pveDecidedAt = 16; }
  const star = aiPveStep(s); assert.ok(star.ok, star.error);
  assert.equal(s.tick, 16); assert.equal(s.side, 'enemy'); assert.equal(boss(s).readyAt, 16);
  assert.ok(star.events.filter(e => e.type === 'damage' && e.skillId === 'censhang_xingcan').every(e => e.rawAmount === 12));
  const startStack = aiPveStep(s); assert.ok(startStack.ok, startStack.error);
  const warning = startStack.events.find(e => e.type === 'telegraph' && e.action === 'warn' && e.cast.kind === 'stack');
  assert.ok(warning); assert.equal(warning.tick, 16); assert.equal(warning.cast.startedAt, 16);
  assert.equal(warning.cast.resolveAt, 18); assert.deepEqual(warning.cast.center, next.center);
  assert.deepEqual(warning.cast.safeCells, next.safeCells);
  const events = [...star.events, ...startStack.events];
  for (const tick of [17,18]) {
    for (let steps = 0; !isPvePlayerTurn(s) && steps < 20; steps++) {
      const result = aiPveStep(s); assert.ok(result.ok, result.error); events.push(...result.events);
    }
    assert.ok(isPvePlayerTurn(s)); assert.equal(s.tick, tick);
    assert.equal(getClockActionState(s, s.controlledId).ready, false);
    assert.equal(getClockActionState(s, s.controlledId).canMove, true);
    const point = tick === 17 ? {x:2,y:3} : getClockMoves(s,s.controlledId).find(p => next.safeCells.some(c => same(c,p)));
    assert.ok(point); const move = executeClockMove(s,s.controlledId,point); assert.ok(move.ok,move.error);
    events.push(...move.events); assert.equal(player(s).readyAt, 100);
    assert.equal(next.safeCells.some(c => same(c,player(s))), tick === 18);
    const waited = waitClockActor(s,s.controlledId); assert.ok(waited.ok,waited.error); events.push(...waited.events);
  }
  for (let steps = 0; !events.some(e => e.type === 'mechanic' && e.skillId === 'censhang_jianfen') && steps < 20; steps++) {
    const result = aiPveStep(s); assert.ok(result.ok, result.error); events.push(...result.events);
  }
  const shared = events.find(e => e.type === 'mechanic' && e.skillId === 'censhang_jianfen');
  assert.ok(shared); assert.equal(shared.tick, 18); assert.equal(shared.success, true);
  assert.ok(shared.participants.includes(s.controlledId));
  assert.equal(events.some(e => e.type === 'time' && e.tick > 16 && e.tick < 17), false);
  for (const event of events) invariant(event.snapshot);
});

test('automatic teammates spread out for Star while retaining a route to its immediate stack', () => {
  const s = start(3, 'huajian', [{x:4,y:3},{x:3,y:3},{x:4,y:4}], 12), events = [];
  for (let steps = 0; steps < 100 && !events.some(e => e.type === 'mechanic' && e.skillId === 'censhang_jianfen'); steps++) {
    const result = isPvePlayerTurn(s) ? aiClockStep(s, {actorIds:[s.controlledId]}) : aiPveStep(s);
    assert.ok(result.ok,result.error); events.push(...result.events);
  }
  const starHits = events.filter(e => e.type === 'damage' && e.skillId === 'censhang_xingcan');
  assert.equal(starHits.length, 3); assert.ok(starHits.every(e => e.rawAmount === 12));
  const shared = events.find(e => e.type === 'mechanic' && e.skillId === 'censhang_jianfen');
  assert.ok(shared); assert.equal(shared.tick, 18); assert.equal(shared.success, true);
  const spread = events.find(e => e.type === 'telegraph' && e.action === 'resolve' && e.cast.kind === 'spread');
  assert.ok(spread); assert.equal(spread.tick, 16);
  for (const ally of party(spread.snapshot).filter(u => u.id !== s.controlledId)) {
    const remaining = Math.min(...spread.cast.followup.safeCells.map(p => Math.abs(p.x-ally.x)+Math.abs(p.y-ally.y)));
    assert.ok(remaining <= 4, `${ally.name} left too far to return in two ordinary moves`);
  }
});

test('Shanhuan hurts only players outside the phantom safe zone', () => {
  const s = start(5), safe = s.pve.cast.safeCells.filter(p => !same(p, boss(s)));
  place(s, [safe[0], ...cells(s).filter(p => !safe.some(c => same(c, p))).slice(0, 2)]);
  const r = resolve(s); assert.ok(r.ok); assert.equal(player(s).hp, player(s).maxHp);
  assert.ok(party(s).filter(u => u.id !== s.controlledId).every(u => u.hp === u.maxHp - 60 && u.statuses.neili.stacks === 1));
});

test('a recovering caster walks around occupied safe-zone entrances in two moves without spending Nieyun', () => {
  const s = start(5, 'zixia', [{x:5,y:2},{x:4,y:3},{x:4,y:2}], 19), actor = player(s);
  assert.deepEqual(s.pve.cast.center,{x:3,y:3}); assert.equal(s.pve.cast.resolveAt,23);
  s.tick = 20; s.side = 'player'; s.activeActor = null; s.moved = false;
  for (const u of party(s)) { u.readyAt = 100; u.pveDecidedAt = 20; }
  actor.pveDecidedAt = 19; actor.cooldowns.shared_nieyun = 100;
  for (const tick of [20,21]) {
    assert.equal(s.tick,tick);
    const result = aiClockStep(s,{actorIds:[actor.id]}); assert.ok(result.ok,result.error);
    assert.ok(result.events.some(e => e.type === 'move' && e.actorId === actor.id));
    assert.equal(result.events.some(e => e.type === 'skill' && e.actorId === actor.id),false);
    assert.equal(actor.readyAt,100); assert.equal(actor.cooldowns.shared_nieyun,100);
    assert.equal(s.pve.cast.resolveAt,23);
    if (tick === 20) {
      assert.equal(actor.y,1,'the first move takes the open northern detour');
      assert.equal(s.pve.cast.safeCells.some(p => same(p,actor)),false);
    }
  }
  assert.ok(s.pve.cast.safeCells.some(p => same(p,actor)));
  const hp = actor.hp, wave = resolve(s); assert.ok(wave.ok,wave.error); assert.equal(actor.hp,hp);
  assert.equal(wave.events.some(e => e.type === 'damage' && e.skillId === 'censhang_shanhuan' && e.targetId === actor.id),false);
});

test('expanding rings really hit four ordered sub-ticks once each and process the integer boundary once', () => {
  const s = start(5), origin = s.pve.cast.resolveAt;
  place(s, [{x:3,y:3},{x:5,y:4},{x:8,y:8}]);
  const team = party(s), inner = team[1], outer = team[2];
  for (const target of [inner, outer]) target.statuses.chunni = { sourceId: target.id, power: 60, expiresAt: origin + 1 };
  team[0].hp -= 20; team[0].statuses.wozhen = { name: '握针', sourceId: team[0].id, skillId: 'lijing_wozhen', power: 10, ticks: 1, every: 1, nextTick: origin + 1 };
  boss(s).statuses.shangyang = { name: '商阳', sourceId: team[0].id, skillId: 'huajian_shangyang', power: 10, ticks: 1, every: 2, nextTick: origin + 1 };
  boss(s).statuses.barrier = { sourceId: boss(s).id, amount: 40, expiresAt: origin + 5 };
  s.fields.push({ id:'test-tun', sourceId:team[0].id, side:'player', skillId:'taixu_tunriyue', name:'吞日月', x:5, y:3, radius:2, expiresAt:origin+5, dispelEvery:2, nextDispelAt:origin+1 });
  const beforeBoss = boss(s).hp, r = resolve(s); assert.ok(r.ok);
  const pulses = r.events.filter(e => e.type === 'telegraph' && e.action === 'pulse');
  assert.equal(pulses.length, 4);
  assert.deepEqual(pulses.map(e => e.at), [.25,.5,.75,1].map(delta => origin + delta));
  assert.deepEqual(pulses.map(e => e.cast.pulse.index), [1,2,3,4]);
  assert.ok(pulses.every(e => e.snapshot.pve.wave && !isPvePlayerTurn(e.snapshot)));
  for (const e of pulses) {
    const snapshot = structuredClone(e.snapshot), before = structuredClone(snapshot);
    assert.deepEqual(getPveDangerCells(snapshot), e.cast.cells);
    assert.equal(getPveForecast(snapshot)[0].startsAt, origin + 7, 'all four ring snapshots forecast the same next rotation after New Moon');
    assert.equal(aiPveStep(snapshot).ok, false); assert.deepEqual(snapshot, before);
    assert.equal(waitClockActor(snapshot, snapshot.controlledId).ok, false);
  }
  const hits = r.events.filter(e => e.type === 'damage' && e.skillId === 'censhang_shanhuan');
  assert.equal(hits.length, 2); assert.equal(new Set(hits.map(e => e.targetId)).size, 2);
  assert.deepEqual(hits.map(e => e.at), [pulses[0].at,pulses[3].at]);
  assert.equal(hits[0].amount, 24, 'inner ring arrives before protection expires');
  assert.equal(hits[1].amount, 60, 'outer ring arrives after protection expires');
  assert.equal(team[0].hp, team[0].maxHp - 10, 'safe player receives exactly one boundary HOT');
  assert.equal(boss(s).hp, beforeBoss - 10, 'boundary field pulse removes the shield before one DOT');
  assert.equal(r.events.filter(e => e.type === 'dot' && e.targetId === boss(s).id).length, 1);
  assert.equal(r.events.filter(e => e.type === 'field' && e.action === 'pulse').length, 1);
  assert.equal(r.events.filter(e => e.type === 'heal' && e.periodic).length, 1);
  const times = r.events.map(e => e.at); assert.deepEqual(times, [...times].sort((a,b) => a-b));
  assert.equal(s.tick, origin + 1); assert.equal(Number.isInteger(s.tick), true); assert.equal(s.pve.wave, null);
  assert.equal(isPvePlayerTurn(s),true,'wave completion opens the next integer movement decision even while recovering');
  assert.ok(r.events.filter(e => e.type === 'turn').every(e => e.at >= origin + 1));
});

test('Jianfen needs two players, rewards a full trio and still fails with only one participant', () => {
  const s = start(4), safe = s.pve.cast.safeCells.filter(p => !same(p, boss(s)));
  place(s, safe.slice(0, 3)); const r = resolve(s); assert.ok(r.ok);
  assert.ok(party(s).every(u => u.hp === u.maxHp - 20));
  const result = r.events.find(e => e.type === 'mechanic'); assert.equal(result.success, true); assert.equal(result.participants.length, 3);
  const t = start(4), z = t.pve.cast.safeCells.filter(p => !same(p, boss(t)));
  place(t, [z[0],z[1],{x:0,y:0}]); const rr = resolve(t); assert.ok(rr.ok);
  const resolved = rr.events.find(e => e.type === 'telegraph' && e.action === 'resolve').cast;
  assert.equal(resolved.requiredCount, 2); assert.equal(rr.events.find(e => e.type === 'mechanic').success, true);
  assert.ok(party(t).slice(0,2).every(u=>u.hp===u.maxHp-30));assert.equal(party(t)[2].hp,party(t)[2].maxHp);
  const lone = start(4), loneSafe=lone.pve.cast.safeCells.filter(p=>!same(p,boss(lone)));
  place(lone,[loneSafe[0],{x:0,y:0},{x:8,y:8}]);const failed=resolve(lone);assert.ok(failed.ok);
  assert.equal(failed.events.find(e=>e.type==='mechanic').success,false);
  assert.equal(failed.events.find(e=>e.type==='mechanic').requiredCount,2);
});

test('the final Shanhuan wave opens a six-tick New Moon bonus for direct damage and DOTs', () => {
  const s = start(5), safe = s.pve.cast.safeCells.filter(p => !same(p, boss(s))); place(s, safe.slice(0,3)); resolve(s);
  assert.equal(s.pve.phase, 2); assert.equal(s.pve.vulnerableUntil, s.tick + 6);
  s.side = 'player'; player(s).readyAt = s.tick; player(s).pveDecidedAt=s.tick-1; Object.assign(player(s), {x:3,y:3});
  const p = previewClockSkill(s, s.controlledId, 'zixia_sixiang', s.pve.bossId); assert.ok(p.ok); assert.equal(p.amount, 36);
  const plain = structuredClone(s); plain.pve.vulnerableUntil = plain.tick;
  assert.equal(previewClockSkill(plain, plain.controlledId, 'zixia_sixiang', plain.pve.bossId).amount, 24);
  boss(s).statuses.shangyang = { sourceId:s.controlledId, skillId:'huajian_shangyang', power:10, ticks:1, nextTick:s.tick+1 };
  for (const u of s.units) { u.readyAt = s.tick + 4; if(u.side==='player')u.pveDecidedAt=s.tick; } player(s).readyAt = s.tick;player(s).pveDecidedAt=s.tick-1;
  const r = waitClockActor(s, s.controlledId); assert.ok(r.ok);
  assert.equal(r.events.find(e => e.type === 'dot' && e.targetId === s.pve.bossId).amount, 15);
});

test('boss immunity prevents PvP displacement and stun without blocking ordinary damage', () => {
  const s = createClockGame('pve', { playerRole: 'zixia' }); Object.assign(player(s), {x:4,y:3});
  const p = previewClockSkill(s, s.controlledId, 'zixia_jiuzhuan', s.pve.bossId);
  assert.ok(p.ok); assert.equal(p.controlBlocked, true); assert.equal(p.pushTo, null); assert.equal(p.amount, 12);
  const t = createClockGame('pve', { playerRole: 'bingxin' }); Object.assign(player(t), {x:3,y:3});
  assert.equal(getClockSkillState(t, t.controlledId, 'bingxin_dican').ready, true);
  assert.equal(previewClockSkill(t, t.controlledId, 'bingxin_dican', t.pve.bossId).ok, false);
});

test('only-healer PvE survivors keep fighting; player death allows teammates to finish', () => {
  const s = createClockGame('pve', { playerRole: 'lijing' }); party(s).filter(u => u.id !== s.controlledId).forEach(down);
  assert.ok(waitClockActor(s, s.controlledId).ok); assert.equal(s.winner, null); assert.equal(s.side, 'enemy');
  const t = createClockGame('pve', { playerRole: 'zixia' }); down(player(t)); boss(t).hp = 1;
  const r = aiPveStep(t); assert.ok(r.ok, r.error); assert.equal(t.winner, 'player'); assert.equal(t.endReason, 'boss_defeated');
  const ended = structuredClone(t); assert.equal(aiPveStep(t).ok, false); assert.deepEqual(t, ended);
});

test('all eight hearts can complete the encounter while every automatic snapshot stays legal', () => {
  for (const role of XINFA_ORDER) {
    const s = createClockGame('pve', {playerRole: role, seed: 1}); let actions = 0, newMoonSeen = false; const seen = new Set();
    while (!s.winner && actions++ < 350) {
      const manual = isPvePlayerTurn(s);
      const r = manual ? aiClockStep(s, { actorIds: [s.controlledId] }) : aiPveStep(s);
      assert.ok(r.ok, `${role}: ${r.error}`); invariant(s);
      for (const event of r.events) {
        invariant(event.snapshot);
        if (event.type === 'telegraph' && event.action === 'warn') seen.add(event.cast.kind);
        if (event.type === 'phase' && event.phase === 2) newMoonSeen = true;
        if (!manual && ['skill','move','wait'].includes(event.type)) assert.notEqual(event.actorId, s.controlledId);
      }
    }
    assert.equal(s.winner, 'player', `${role} failed at tick ${s.tick}`);
    assert.ok(seen.size >= 5, `${role} skipped mechanic classes`);
    assert.ok(newMoonSeen, `${role} should reach New Moon`);
    console.log(`  ${role}: ${actions} actions, T${s.tick}, ${s.pve.mistakes} mechanic mistakes`);
  }
});
console.log(`PvE engine: ${passed} checks passed.`);

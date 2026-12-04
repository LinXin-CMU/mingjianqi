import { getStatusBadges } from './dist/status-badges.js';
import assert from 'node:assert/strict';
import {
  BOARD, XINFA_ORDER, XINFA_ROLES, XINFA_SKILLS, TALENT_BOOKS, TALENTS,
  getDefaultTalentLoadout, normalizeTalentLoadout, validateTalentLoadout, getTalentDefinitions,
  createClockGame, getClockSkill, getClockSkillState, previewClockSkill, executeClockAction,
  getClockBoard, getClockLineOfSight, getClockMoves, getClockGroundTargets, getClockFieldCells,
  executeClockMove, waitClockActor, chooseClockAIAction, aiClockStep, aiPveStep, isPvePlayerTurn,
} from './dist/clock-engine.js';
let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('PASS', name); };
const unit = (state, id) => state.units.find(value => value.id === id);
const alive = value => value.hp > 0;
const allPools = role => TALENT_BOOKS[role].pool;
const roleEntries = role => [...TALENT_BOOKS[role].core,...TALENT_BOOKS[role].pool];
const loadout = (role, core = TALENT_BOOKS[role].core[0], selected = allPools(role).slice(0,3)) => ({core:core.id,pool:selected.map(value=>value.id)});
function selectedEntry(role, entry) {
  return TALENT_BOOKS[role].core.some(value=>value.id===entry.id) ? loadout(role,entry) : loadout(role,TALENT_BOOKS[role].core[0],[entry,...allPools(role).filter(value=>value.id!==entry.id).slice(0,2)]);
}
function fixture(role, selected = getDefaultTalentLoadout(role), enemyLineup = ['yijin','bingxin','yunchang']) {
  const playerLineup = [role,...['aoxue','zixia','lijing'].filter(value=>value!==role)].slice(0,3);
  const state = createClockGame('standard',{playerLineup,enemyLineup,talentsEnabled:true,playerTalents:{[role]:selected}});
  const players = state.units.filter(value=>value.side==='player'), enemies = state.units.filter(value=>value.side==='enemy');
  [[2,3],[1,3],[1,4]].forEach(([x,y],i)=>Object.assign(players[i],{x,y,hp:600,maxHp:1000,readyAt:900,statuses:{}}));
  [[3,3],[3,4],[8,6]].forEach(([x,y],i)=>Object.assign(enemies[i],{x,y,hp:1000,maxHp:1000,readyAt:900,statuses:{}}));
  players[0].readyAt=0;
  return {state,actor:players[0],friend:players[1],secondFriend:players[2],target:enemies[0],secondTarget:enemies[1]};
}
function activate(state, actor) { state.side=actor.side; state.activeActor=null; state.moved=false; actor.readyAt=state.tick; }
function prepare(f, skillId) {
  const {state,actor,target}=f, skill=getClockSkill(state,actor.id,skillId);
  activate(state,actor); delete actor.cooldowns[skillId];
  if (skill.effect==='charge') actor.statuses.mounted={sourceId:actor.id,moveRange:5,expiresAt:state.tick+90};
  if (skill.effect==='explode') state.fields=[{id:'fixture-field',skillId:'taixu_shengtaiji',name:'生太极',side:actor.side,sourceId:actor.id,x:actor.x,y:actor.y,radius:2,expiresAt:state.tick+40}];
  if (skill.effect==='detonate') {
    target.statuses.shangyang={name:'商阳指',sourceId:actor.id,skillId:'huajian_shangyang',power:10,ticks:3,nextTick:state.tick+90,every:2};
    target.statuses.lancui={name:'兰摧玉折',sourceId:actor.id,skillId:'huajian_lancui',power:14,ticks:3,nextTick:state.tick+90,every:2};
  }
  if (skill.effect==='mount') delete actor.statuses.mounted;
  if (skill.effect==='pull') Object.assign(target,{x:4,y:3});
  return skill;
}
function targetFor(f, skill) {
  return skill.target==='ground' ? (skill.effect==='retreat'?{x:2,y:2}:{x:2,y:3}) : skill.target==='self'?f.actor.id:skill.target==='ally'?f.friend.id:f.target.id;
}
function cast(f, skillId) {
  const skill=prepare(f,skillId), input=targetFor(f,skill), before=structuredClone(f.state);
  const preview=previewClockSkill(f.state,f.actor.id,skillId,input);
  assert.equal(preview.ok,true,`${f.actor.role}/${skillId}: ${preview.error}`);
  assert.deepEqual(f.state,before,'preview is pure');
  const result=executeClockAction(f.state,{actorId:f.actor.id,skillId,...(skill.target==='ground'?{targetPoint:input}:{targetId:input})});
  assert.equal(result.ok,true,result.error);
  assert.equal(result.events.find(event=>event.type==='skill').nextReadyAt,before.tick+preview.cost);
  return {preview,result,skill,before};
}

test('all eight roles have independent 3+9 choices and reject foreign, duplicate or incomplete selections',()=>{
  assert.equal(Object.keys(TALENTS).length,96);
  for(const role of XINFA_ORDER) {
    const book=TALENT_BOOKS[role]; assert.equal(book.core.length,3);assert.equal(book.pool.length,9);
    const defaults=getDefaultTalentLoadout(role);assert.equal(getTalentDefinitions(role,defaults).length,4);
    assert.deepEqual(validateTalentLoadout(role,defaults),defaults);
    const restored=normalizeTalentLoadout(role,{core:'invalid',pool:[book.pool[0].id,book.pool[0].id,'foreign']});
    assert.equal(validateTalentLoadout(role,restored).pool.length,3);
    assert.throws(()=>validateTalentLoadout(role,{...defaults,pool:defaults.pool.slice(0,2)}));
    assert.throws(()=>validateTalentLoadout(role,{...defaults,pool:[defaults.pool[0],defaults.pool[0],defaults.pool[1]]}));
    const foreign=XINFA_ORDER.find(value=>value!==role);assert.throws(()=>validateTalentLoadout(role,getDefaultTalentLoadout(foreign)));
  }
});

test('every core and every 9-choose-3 loadout produces finite positive timing without mutating global skills',()=>{
  const baseline=JSON.stringify(XINFA_SKILLS);let builds=0;
  for(const role of XINFA_ORDER) for(const core of TALENT_BOOKS[role].core) {
    const pool=allPools(role);
    for(let a=0;a<7;a++)for(let b=a+1;b<8;b++)for(let c=b+1;c<9;c++) {
      const f=fixture(role,loadout(role,core,[pool[a],pool[b],pool[c]]));
      for(const id of XINFA_ROLES[role].skills) {
        const skill=getClockSkill(f.state,f.actor.id,id);
        assert.ok(skill.summary&&skill.description);assert.ok(Number.isInteger(skill.timeCost)&&skill.timeCost>=1);
        assert.ok(Number.isInteger(skill.cooldown)&&skill.cooldown>=0);assert.ok(Number.isFinite(skill.power)&&skill.power>=0);
        assert.ok(Number.isInteger(skill.range)&&skill.range>=0);
      }
      builds++;
    }
  }
  assert.equal(builds,2016);assert.equal(JSON.stringify(XINFA_SKILLS),baseline);
});

test('each data modifier reaches the actual cast, preview, cooldown and status values',()=>{
  for(const role of XINFA_ORDER) for(const entry of roleEntries(role)) {
    const f=fixture(role,selectedEntry(role,entry));
    const affected=[...new Set([...Object.keys(entry.skillMods||{}),...Object.keys(entry.skillSet||{})])];
    if (!affected.length) { assert.ok(entry.effect,entry.id+' must have a real effect'); continue; }
    for(const id of affected) {
      const {preview,result,skill,before}=cast(f,id);
      assert.equal(preview.cooldown,skill.cooldown);assert.equal(preview.baseTime,skill.timeCost);
      if(skill.cooldown)assert.equal(unit(result.events.find(event=>event.type==='skill').snapshot,f.actor.id).cooldowns[id],before.tick+skill.cooldown);
      const event=result.events.find(value=>value.skillId===id&&value.targetId===preview.targetId&&['damage','heal'].includes(value.type)&&!value.reflected&&!value.talent&&!value.periodic);
      if(event&&!event.balanced)assert.equal(event.amount,preview.amount,`${entry.id}/${id} preview must match initial effect`);
      if(skill.effect==='field') {
        const field=result.events.find(value=>value.type==='field'&&value.action==='create').field;
        assert.equal(field.expiresAt,before.tick+skill.duration);assert.equal(field.damageBonus,skill.damageBonus||0);assert.equal(field.reduction,skill.reduction||0);
      }
      if(skill.effect==='mount')assert.equal(result.events.find(value=>value.status==='mounted').statusValue.moveRange,skill.moveRange);
      if(skill.effect==='dot')assert.equal(result.events.find(value=>value.status===skill.dotKey).statusValue.ticks,skill.dotTicks);
      if(skill.effect==='hot')assert.equal(result.events.find(value=>value.status===skill.hotKey).statusValue.ticks,skill.hotTicks);
      if(skill.effect==='reflect')assert.equal(result.events.find(value=>value.status==='reflecting').statusValue.reflect,skill.reflect);
    }
  }
});

test('core combo, splash, healing, shielding, guard and retained-DOT hooks have observable outcomes',()=>{
  const seen=new Set();
  for(const role of XINFA_ORDER)for(const core of roleEntries(role)) {
    const f=fixture(role,selectedEntry(role,core)), effect=core.effect||{};
    if(effect.combo) {
      cast(f,effect.combo.trigger);const combo=f.actor.statuses.talentCombo;assert.ok(combo,core.id);assert.equal(combo.skillId,effect.combo.skill);
      const skill=getClockSkill(f.state,f.actor.id,combo.skillId);assert.equal(skill.comboConsumed,true);
      if(effect.combo.timeCost!=null)assert.equal(skill.timeCost,effect.combo.timeCost);
      cast(f,combo.skillId);assert.equal(f.actor.statuses.talentCombo,undefined);seen.add('combo');
    }
    for(const kind of ['splash','healSplash','healAfter','shield','guardAfter'])if(effect[kind]) {
      const {preview,result}=cast(f,effect[kind].skill), list=preview.talentEffects[{splash:'splash',healSplash:'healSplash',healAfter:'healAfter',shield:'shields',guardAfter:'guards'}[kind]];
      assert.ok(list.length,core.id+' targets');
      for(const outcome of list)assert.ok(result.events.some(event=>event.targetId===outcome.targetId&&
        (kind==='splash'?event.type==='damage'&&event.amount===outcome.amount:['healSplash','healAfter'].includes(kind)?event.type==='heal'&&event.talent:kind==='shield'?event.status==='barrier':event.status==='talentGuard')),core.id+' resolved');
      seen.add(kind);
    }
    if(effect.dotSplash) {
      const {preview,result,skill}=cast(f,effect.dotSplash.skill);assert.ok(preview.talentEffects.dotSplash.length,core.id);
      for(const spread of preview.talentEffects.dotSplash) { const event=result.events.find(value=>value.targetId===spread.targetId&&value.status===skill.dotKey);assert.ok(event,core.id);assert.equal(event.statusValue.power,skill.dotPower);assert.equal(event.statusValue.ticks,skill.dotTicks); }
      seen.add('dotSplash');
    }
    if(effect.amplifyDots) {
      const {preview,result}=cast(f,effect.amplifyDots.skill);assert.equal(preview.talentEffects.amplifiedDots.length,2);
      for(const changed of preview.talentEffects.amplifiedDots) { const event=result.events.find(value=>value.status===changed.key&&value.talent);assert.ok(event,core.id);assert.equal(event.statusValue.power,changed.power);assert.equal(changed.beforeTicks,3);assert.equal(event.statusValue.ticks,Math.max(3,effect.amplifyDots.refreshTicks||0));assert.equal(event.statusValue.basePower,changed.basePower);assert.equal(event.statusValue.nextTick,changed.nextTick); }
      seen.add('amplifyDots');
    }
    if(effect.cooldownRefund) {
      const refund=effect.cooldownRefund, beforeReadyAt=f.state.tick+refund.amount+3;
      f.actor.cooldowns[refund.skill]=beforeReadyAt;
      const {preview}=cast(f,refund.trigger), change=preview.talentEffects.cooldownRefunds.find(value=>value.skillId===refund.skill);
      assert.ok(change,core.id+' cooldown preview');assert.equal(change.beforeReadyAt,beforeReadyAt);assert.equal(change.amount,refund.amount);
      assert.equal(change.readyAt,beforeReadyAt-refund.amount);assert.equal(f.actor.cooldowns[refund.skill],change.readyAt);seen.add('cooldownRefund');
    }
    if(effect.conditionalPower) {
      const effectSkill=prepare(f,effect.conditionalPower.skill), recipient=effectSkill.target==='ally'?f.friend:f.target;
      const input=targetFor(f,effectSkill), baseline=previewClockSkill(f.state,f.actor.id,effectSkill.id,input);
      if(effect.conditionalPower.below!=null)recipient.hp=Math.floor(recipient.maxHp*effect.conditionalPower.below/2);
      if(effect.conditionalPower.controlled)recipient.statuses.sealed={sourceId:f.actor.id,expiresAt:f.state.tick+8,extraTime:2};
      const modified=previewClockSkill(f.state,f.actor.id,effectSkill.id,input);assert.equal(modified.rawAmount-baseline.rawAmount,effect.conditionalPower.power,core.id); const resolved=executeClockAction(f.state,{actorId:f.actor.id,skillId:effectSkill.id,targetId:input});assert.equal(resolved.ok,true,resolved.error);const hit=resolved.events.find(value=>['damage','heal'].includes(value.type)&&value.targetId===recipient.id&&value.skillId===effectSkill.id&&!value.periodic&&!value.talent&&!value.reflected);assert.ok(hit,core.id+' actual conditional result');assert.equal(hit.amount,modified.amount);seen.add('conditionalPower');
    }
    if(effect.hotBurst) {
      const key=role==='lijing'?'wozhen':'xiangluan';f.friend.statuses[key]={sourceId:f.actor.id,power:12,ticks:3,nextTick:99};
      const {preview,skill}=cast(f,effect.hotBurst.skill);assert.equal(preview.talentBonus,effect.hotBurst.power);assert.equal(preview.rawAmount,skill.power+effect.hotBurst.power);seen.add('hotBurst');
    }
    if(effect.keepDots) {
      const {preview,result,skill}=cast(f,'huajian_yushi');assert.deepEqual(preview.consumedDots,[]);assert.equal(preview.detonation,Math.ceil(72*(skill.detonateRatio??1)));
      const hit=result.events.find(event=>event.type==='damage'&&event.skillId==='huajian_yushi');assert.ok(unit(hit.snapshot,f.target.id).statuses.shangyang);seen.add('keepDots');
    }
  }
  const expected=new Set(XINFA_ORDER.flatMap(role=>roleEntries(role).flatMap(entry=>Object.keys(entry.effect||{}))).filter(kind=>kind!=='blockCounter'));
  for(const kind of expected)assert.ok(seen.has(kind),kind+' exercised');
});

test('Feibai sustains the real double-DOT opening at eight- and five-tick cooldowns without multiplying damage or duration',()=>{
  const core=TALENT_BOOKS.huajian.core.find(value=>value.effect?.amplifyDots), pool=allPools('huajian').filter(value=>!value.skillMods?.huajian_yushi&&!value.skillSet?.huajian_yushi).slice(0,3);
  const shortPool=[...allPools('huajian').filter(value=>value.name==='流离'||value.name==='春寒'),allPools('huajian').find(value=>value.name==='兰舟')];
  for(const [cooldown,choices] of [[8,pool],[5,shortPool]]) {
  const f=fixture('huajian',loadout('huajian',core,choices)), {state,actor,target}=f;
  const castNow=skillId=>{
    const before=structuredClone(state),preview=previewClockSkill(state,actor.id,skillId,target.id);
    assert.equal(preview.ok,true,preview.error);assert.deepEqual(state,before,'Feibai preview is pure');
    const result=executeClockAction(state,{actorId:actor.id,skillId,targetId:target.id});assert.equal(result.ok,true,result.error);
    return {preview,result};
  };
  const waitUntil=tick=>{while(state.tick<tick) {const result=waitClockActor(state,actor.id);assert.equal(result.ok,true,result.error);}assert.equal(state.tick,tick);};
  assert.equal(getClockSkill(state,actor.id,'huajian_yushi').cooldown,cooldown);
  castNow('huajian_shangyang');assert.equal(state.tick,1);
  castNow('huajian_lancui');assert.equal(state.tick,2);
  const powers={shangyang:target.statuses.shangyang.power,lancui:target.statuses.lancui.power};
  for(const tick of [2,2+cooldown,2+cooldown*2]) {
    waitUntil(tick);
    assert.ok(target.statuses.shangyang&&target.statuses.lancui,'both poisons survive until the next legal Yushi');
    const nextTicks={shangyang:target.statuses.shangyang.nextTick,lancui:target.statuses.lancui.nextTick};
    if(tick>2) {
      if(cooldown===8) {assert.equal(target.statuses.shangyang.ticks,1);assert.equal(target.statuses.lancui.ticks,1);}
      else {assert.ok(target.statuses.shangyang.ticks<=3);assert.ok(target.statuses.lancui.ticks<=3);}
      assert.equal(chooseClockAIAction(state,{actorIds:[actor.id]}).skillId,'huajian_yushi','AI values renewing already amplified poison');
    }
    const {preview,result}=castNow('huajian_yushi');
    assert.equal(actor.cooldowns.huajian_yushi,tick+cooldown);
    for(const change of preview.talentEffects.amplifiedDots) {
      const event=result.events.find(value=>value.talent&&value.status===change.key), status=event?.statusValue;
      assert.ok(status);assert.equal(status.ticks,5);assert.equal(status.nextTick,nextTicks[change.key]);
      assert.equal(status.basePower,powers[change.key]);assert.equal(status.power,Math.ceil(powers[change.key]*1.5));
      assert.equal(change.ticks,5);assert.equal(change.power,status.power);assert.equal(change.nextTick,status.nextTick);
      const badge=getStatusBadges(event.snapshot,unit(event.snapshot,target.id)).find(value=>value.id===change.key);assert.equal(badge.label,'×5');
    }
    assert.ok(result.events.some(value=>value.type==='dot'&&value.statusKey==='lancui'&&value.tick===nextTicks.lancui),'the scheduled next tick still happens during recovery');
  }
  const expectedNext=target.statuses.shangyang.nextTick, reapplied=castNow('huajian_shangyang').result.events.find(value=>value.status==='shangyang'&&!value.talent);
  assert.equal(reapplied.statusValue.power,powers.shangyang,'reapplication starts from ordinary poison power');
  assert.equal(reapplied.statusValue.basePower,undefined,'reapplication clears the old amplification base');
  assert.equal(reapplied.statusValue.nextTick,expectedNext,'ordinary reapplication still preserves the earlier next tick');
  }
});

test('Feibai renews only living owned poison, preserves a last imminent tick, and never revives cleansed poison',()=>{
  const core=TALENT_BOOKS.huajian.core.find(value=>value.effect?.amplifyDots), selected=selectedEntry('huajian',core);
  const f=fixture('huajian',selected);
  f.target.statuses.shangyang={name:'商阳指',sourceId:f.actor.id,skillId:'huajian_shangyang',power:10,ticks:1,nextTick:1,every:2};
  const preview=previewClockSkill(f.state,f.actor.id,'huajian_yushi',f.target.id);assert.equal(preview.ok,true);assert.equal(preview.talentEffects.amplifiedDots.length,1);
  assert.equal(preview.talentEffects.amplifiedDots[0].nextTick,1);assert.equal(preview.talentEffects.amplifiedDots[0].ticks,5);
  const result=executeClockAction(f.state,{actorId:f.actor.id,skillId:'huajian_yushi',targetId:f.target.id});assert.equal(result.ok,true,result.error);
  assert.equal(f.target.statuses.lancui,undefined,'a missing second poison is not created');
  const firstTick=result.events.find(value=>value.type==='dot'&&value.statusKey==='shangyang');assert.equal(firstTick.tick,1);assert.equal(firstTick.amount,15);
  const foreign=fixture('huajian',selected);
  foreign.target.statuses.shangyang={name:'商阳指',sourceId:foreign.actor.id,skillId:'huajian_shangyang',power:10,ticks:7,nextTick:20,every:2};
  foreign.target.statuses.lancui={name:'兰摧玉折',sourceId:foreign.friend.id,skillId:'huajian_lancui',power:14,ticks:4,nextTick:20,every:2};
  const oldForeign=structuredClone(foreign.target.statuses.lancui), changed=executeClockAction(foreign.state,{actorId:foreign.actor.id,skillId:'huajian_yushi',targetId:foreign.target.id});assert.equal(changed.ok,true,changed.error);
  assert.equal(foreign.target.statuses.shangyang.ticks,7,'a longer existing poison is not shortened or extended again');
  assert.deepEqual(foreign.target.statuses.lancui,oldForeign,'another caster poison is neither amplified nor renewed');
  const cleansed=fixture('huajian',selected,['yijin','lijing','yunchang']);
  cleansed.target.statuses.shangyang={name:'商阳指',sourceId:cleansed.actor.id,skillId:'huajian_shangyang',power:15,basePower:10,ticks:5,nextTick:20,every:2};
  activate(cleansed.state,cleansed.secondTarget);
  assert.equal(executeClockAction(cleansed.state,{actorId:cleansed.secondTarget.id,skillId:'lijing_lizhen',targetId:cleansed.target.id}).ok,true);
  assert.equal(cleansed.target.statuses.shangyang,undefined);
  const before=structuredClone(cleansed.state);
  assert.equal(previewClockSkill(cleansed.state,cleansed.actor.id,'huajian_yushi',cleansed.target.id).ok,false);
  assert.equal(executeClockAction(cleansed.state,{actorId:cleansed.actor.id,skillId:'huajian_yushi',targetId:cleansed.target.id}).ok,false);
  assert.deepEqual(cleansed.state,before,'rejected Yushi does not recreate removed poison or spend cooldown');
});

test('Chaolu refunds only the caster Nieyun cooldown and never changes recovery or Quetazhi cooldown',()=>{
  const talent=TALENT_BOOKS.bingxin.pool.find(value=>value.name==='朝露');assert.ok(talent.effect?.cooldownRefund);
  const {trigger,skill,amount}=talent.effect.cooldownRefund;assert.equal(trigger,'bingxin_quetazhi');assert.equal(skill,'shared_nieyun');assert.equal(amount,2);
  for(const remaining of [7,1,0]) {
    const f=fixture('bingxin',selectedEntry('bingxin',talent)), {state,actor,friend,target}=f;
    if(remaining)actor.cooldowns[skill]=state.tick+remaining;
    actor.cooldowns.bingxin_jianpo=17;friend.cooldowns[skill]=12;target.cooldowns[skill]=13;
    const before=structuredClone(state), triggerSkill=getClockSkill(state,actor.id,trigger), preview=previewClockSkill(state,actor.id,trigger,actor.id);
    assert.equal(preview.ok,true,preview.error);assert.deepEqual(state,before,'cooldown preview does not spend or refund anything');
    const changes=preview.talentEffects.cooldownRefunds, effective=Math.min(remaining,amount);
    assert.equal(changes.length,remaining?1:0,'a ready Nieyun generates no refund');
    if(remaining) {assert.equal(changes[0].skillId,skill);assert.equal(changes[0].beforeReadyAt,before.tick+remaining);assert.equal(changes[0].readyAt,before.tick+remaining-effective);assert.equal(changes[0].amount,effective);}
    const result=executeClockAction(state,{actorId:actor.id,skillId:trigger,targetId:actor.id});assert.equal(result.ok,true,result.error);
    assert.equal(actor.cooldowns[skill]??0,before.tick+remaining-effective);
    assert.equal(actor.readyAt,preview.nextReadyAt,'refund does not shorten personal recovery');
    assert.equal(actor.readyAt,before.tick+preview.cost);
    assert.equal(actor.cooldowns[trigger],before.tick+triggerSkill.cooldown,'Quetazhi pays its full cooldown');
    assert.equal(actor.cooldowns.bingxin_jianpo,17,'an unrelated skill is unchanged');
    assert.deepEqual(friend.cooldowns,unit(before,friend.id).cooldowns);assert.deepEqual(target.cooldowns,unit(before,target.id).cooldowns);
    assert.equal(friend.readyAt,unit(before,friend.id).readyAt);assert.equal(target.readyAt,unit(before,target.id).readyAt);
  }
});

test('healing modifiers still respect anti-heal; personal mobility never bypasses pillars or movement recovery',()=>{
  const core=roleEntries('lijing').find(value=>value.effect?.hotBurst);if(core) {
    const f=fixture('lijing',selectedEntry('lijing',core));f.friend.statuses.wozhen={sourceId:f.actor.id,power:12,ticks:2,nextTick:99};f.friend.statuses.noHeal={sourceId:f.target.id,expiresAt:99};
    const {preview}=cast(f,core.effect.hotBurst.skill);assert.equal(preview.amount,0);assert.equal(preview.rawAmount,0);
  }
  const f=fixture('huajian');const move=getClockMoves(f.state,f.actor.id).find(point=>point.x===2&&point.y===2);assert.ok(move);assert.ok(executeClockMove(f.state,f.actor.id,move).ok);
  assert.ok(getClockSkillState(f.state,f.actor.id,'huajian_shangyang').cost>=2);
  assert.equal(getClockLineOfSight(f.state,{x:3,y:1},{x:5,y:1}),false);
});

test('conditional thresholds exclude the exact boundary and post-hit healing follows reflection without resurrection',()=>{
  for(const role of XINFA_ORDER) for(const entry of roleEntries(role)) {
    if(entry.effect?.conditionalPower?.below!=null) {
      const effect=entry.effect.conditionalPower;
      const core=TALENT_BOOKS[role].core.some(value=>value.id===entry.id)?entry:TALENT_BOOKS[role].core.find(value=>!value.effect?.conditionalPower);
      const chosen=TALENT_BOOKS[role].pool.some(value=>value.id===entry.id)?[entry]:[];
      chosen.push(...allPools(role).filter(value=>value.id!==entry.id&&!value.effect?.conditionalPower).slice(0,3-chosen.length));
      const f=fixture(role,loadout(role,core,chosen)),skill=prepare(f,effect.skill),recipient=skill.target==='ally'?f.friend:f.target;
      if(effect.controlled)recipient.statuses.sealed={sourceId:f.actor.id,expiresAt:99,extraTime:2};
      recipient.hp=recipient.maxHp*effect.below;
      const boundary=previewClockSkill(f.state,f.actor.id,skill.id,targetFor(f,skill));assert.equal(boundary.ok,true,entry.id);
      recipient.hp--;
      const below=previewClockSkill(f.state,f.actor.id,skill.id,targetFor(f,skill));assert.equal(below.rawAmount-boundary.rawAmount,effect.power,entry.id+' exact boundary');
    }
    if(entry.effect?.healAfter) {
      const f=fixture(role,selectedEntry(role,entry)),effect=entry.effect.healAfter,skill=prepare(f,effect.skill);
      if(skill.type!=='attack'||effect.target!=='self')continue;
      f.actor.hp=f.actor.maxHp;f.target.statuses.reflecting={sourceId:f.target.id,name:'反弹',power:0,reflect:50,expiresAt:99};
      const {preview,result}=cast(f,skill.id),heal=preview.talentEffects.healAfter.find(value=>value.talentId===entry.id);
      assert.ok(heal.amount>0,entry.id+' heals the reflected loss');
      const actual=result.events.find(value=>value.type==='heal'&&value.talentId===entry.id);assert.ok(actual);assert.equal(actual.amount,heal.amount);
      const lethal=fixture(role,selectedEntry(role,entry));lethal.actor.hp=1;lethal.target.statuses.reflecting={sourceId:lethal.target.id,name:'反弹',power:0,reflect:100,expiresAt:99};
      cast(lethal,effect.skill);assert.equal(lethal.actor.hp,0,entry.id+' cannot resurrect its source');
    }
  }
});

test('explicit zero cooldown, self-only Shanhe and mixed offensive-defensive fields match their descriptions',()=>{
  const clear=TALENT_BOOKS.lijing.pool.find(value=>value.skillSet?.lijing_lizhen?.cooldown===0), f=fixture('lijing',selectedEntry('lijing',clear));
  const first=cast(f,'lijing_lizhen');assert.equal(first.skill.cooldown,0);assert.equal(getClockSkillState(f.state,f.actor.id,'lijing_lizhen').ready,true);assert.equal(cast(f,'lijing_lizhen').preview.cooldown,0);
  const frost=TALENT_BOOKS.zixia.pool.find(value=>value.skillSet?.zixia_zhenshanhe?.target==='self'), self=fixture('zixia',selectedEntry('zixia',frost));
  assert.deepEqual(getClockGroundTargets(self.state,self.actor.id,'zixia_zhenshanhe'),[]);
  const protectedSelf=cast(self,'zixia_zhenshanhe');assert.equal(protectedSelf.preview.targetId,self.actor.id);assert.ok(protectedSelf.result.events.some(value=>value.status==='immune'&&value.statusValue.name==='镇山河免控'));assert.equal(self.state.fields.length,0);
  const offense=TALENT_BOOKS.taixu.core.find(value=>value.skillSet?.taixu_shengtaiji?.damageBonus), defense=TALENT_BOOKS.taixu.pool.find(value=>value.skillMods?.taixu_shengtaiji?.reduction);
  const selected=loadout('taixu',offense,[defense,...allPools('taixu').filter(value=>value.id!==defense.id).slice(0,2)]), both=fixture('taixu',selected);
  const {skill,result}=cast(both,'taixu_shengtaiji'), field=result.events.find(value=>value.type==='field'&&value.action==='create').field;
  assert.equal(field.damageBonus,12);assert.equal(field.reduction,10);assert.equal(field.immune,false);assert.match(skill.summary,/增伤12/);assert.match(skill.summary,/减伤10%/);
  activate(both.state,both.actor);const own=previewClockSkill(both.state,both.actor.id,'taixu_sanhuan',both.target.id);assert.equal(own.rawAmount,getClockSkill(both.state,both.actor.id,'taixu_sanhuan').power+12);
  activate(both.state,both.target);const enemy=previewClockSkill(both.state,both.target.id,'yijin_pudu',both.actor.id);assert.equal(enemy.reduction,0.1);
});

test('weak talent guards neither overwrite nor prolong strong ones; display uses the strongest independent expiry',()=>{
  const guards=TALENT_BOOKS.lijing.pool.filter(value=>value.effect?.guardAfter), selected=loadout('lijing',TALENT_BOOKS.lijing.core[0],[...guards,...allPools('lijing').filter(value=>!guards.includes(value)).slice(0,3-guards.length)]);
  const f=fixture('lijing',selected);cast(f,'lijing_chunni');assert.equal(f.actor.statuses.talentGuard.power,60);assert.equal(f.actor.statuses.talentGuard.expiresAt,4);
  activate(f.state,f.actor);const result=executeClockAction(f.state,{actorId:f.actor.id,skillId:'lijing_juzhen',targetId:f.actor.id});assert.equal(result.ok,true,result.error);
  const merged=result.events.find(value=>value.status==='talentGuard'&&value.statusValue?.entries?.length===2);assert.ok(merged);assert.equal(merged.statusValue.power,60);assert.equal(merged.statusValue.expiresAt,4);
  const view=structuredClone(merged.snapshot), actor=unit(view,f.actor.id), friend=unit(view,f.friend.id);view.tick=3;
  actor.statuses.talentGuard={name:'强保护',sourceId:actor.id,power:60,expiresAt:6,entries:[{name:'强保护',sourceId:actor.id,power:60,expiresAt:4},{name:'弱保护',sourceId:friend.id,power:20,expiresAt:6}]};
  let badge=getStatusBadges(view,actor).find(value=>value.id==='talentGuard');assert.ok(badge);assert.equal(badge.remaining,1);assert.match(badge.description,/60%/);
  view.tick=4;badge=getStatusBadges(view,actor).find(value=>value.id==='talentGuard');assert.equal(badge.remaining,2);assert.match(badge.description,/20%/);
  const enemy=unit(view,f.target.id);activate(view,enemy);const hit=previewClockSkill(view,enemy.id,'yijin_pudu',actor.id);assert.equal(hit.reduction,0.2);
  friend.hp=0;assert.equal(getStatusBadges(view,actor).some(value=>value.id==='talentGuard'),false);assert.equal(previewClockSkill(view,enemy.id,'yijin_pudu',actor.id).reduction,0);
});

test('PvE owns a square pillar-free board and single-cell ground warnings while PvP keeps its pillars',()=>{
  const state=createClockGame('pve',{playerRole:'zixia',talentsEnabled:true});assert.deepEqual(getClockBoard(state),{width:9,height:9,pillars:[]});
  assert.equal(getClockLineOfSight(state,{x:4,y:0},{x:4,y:8}),true);
  const actor=unit(state,state.controlledId);Object.assign(actor,{x:4,y:7});
  assert.ok(getClockMoves(state,actor.id).some(point=>point.y===8));
  assert.ok(getClockGroundTargets(state,actor.id,'zixia_pocangqiong').some(point=>point.y===8));
  assert.ok(getClockFieldCells({x:4,y:7,radius:2},state).some(point=>point.y===8));
  actor.readyAt=3;state.side='enemy';const result=aiPveStep(state);assert.equal(result.ok,true,result.error);
  assert.equal(state.pve.cast.kind,'ground');assert.equal(state.pve.cast.cells.length,state.pve.cast.centers.length);
  assert.ok(state.pve.cast.cells.every(cell=>state.pve.cast.centers.some(center=>cell.x===center.x&&cell.y===center.y)));
  assert.equal(state.units.filter(value=>value.side==='player').every(value=>getTalentDefinitions(value.role,value.talents).length===4),true);
  const pvp=createClockGame('standard',{playerLineup:['zixia','aoxue','lijing'],enemyLineup:['taixu','bingxin','yunchang']});assert.deepEqual(getClockBoard(pvp),BOARD);assert.equal(getClockLineOfSight(pvp,{x:4,y:0},{x:4,y:6}),false);
});

test('talented PvP and all eight PvE player roles finish with legal snapshots and no stolen player turns',()=>{
  for(const mode of ['standard','pve'])for(const role of mode==='pve'?XINFA_ORDER:['zixia','yunchang']) {
    const state=mode==='pve'?createClockGame('pve',{playerRole:role,seed:47,talentsEnabled:true}):createClockGame('standard',{playerLineup:[role,...['aoxue','lijing','zixia'].filter(value=>value!==role)].slice(0,3),enemyLineup:['taixu','huajian','yunchang'],talentsEnabled:true});
    let actions=0;
    while(!state.winner&&actions++<700) {
      let result;
      if(mode==='pve'&&isPvePlayerTurn(state)) {
        const before=structuredClone(state);assert.equal(aiPveStep(state).ok,false);assert.deepEqual(state,before);
        const choice=chooseClockAIAction(state,{actorIds:[state.controlledId]});assert.ok(choice);
        result=aiClockStep(state,{actorIds:[state.controlledId]});
      } else result=mode==='pve'?aiPveStep(state):aiClockStep(state);
      assert.ok(result.ok,result.error);
      const board=getClockBoard(state),cells=new Set();
      for(const value of state.units) {
        assert.ok(value.hp>=0&&value.hp<=value.maxHp&&Number.isInteger(value.readyAt));if(!alive(value))continue;
        const cell=`${value.x},${value.y}`;assert.ok(!cells.has(cell));cells.add(cell);assert.ok(value.x>=0&&value.x<board.width&&value.y>=0&&value.y<board.height);assert.ok(!board.pillars.some(p=>p.x===value.x&&p.y===value.y));
      }
      assert.ok(Number.isInteger(state.tick));
    }
    assert.ok(state.winner,mode+'/'+role+' finite');console.log(`  ${mode}/${role}: ${actions} actions, T${state.tick}, ${state.winner}`);
  }
});
console.log(`Talents and PvE board: ${passed} behavioral groups passed.`);

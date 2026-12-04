import assert from 'node:assert/strict';
import {createClockGame, executeClockAction} from './dist/clock-engine.js';

const activate=(s,actor)=>{s.side=actor.side;s.activeActor=null;s.moved=false;actor.readyAt=s.tick;};
function fixture(role,flip=false){
  const friends=['aoxue','lijing','zixia'].filter(id=>id!==role).slice(0,2);
  const s=createClockGame('standard',{playerLineup:[role,...friends],enemyLineup:['yijin','huajian','bingxin']});
  const own=s.units.filter(u=>u.side==='player'), enemies=s.units.filter(u=>u.side==='enemy');
  [[2,3],[1,3],[0,5]].forEach(([x,y],i)=>Object.assign(own[i],{x,y}));
  [[4,3],[6,5],[7,1]].forEach(([x,y],i)=>Object.assign(enemies[i],{x,y}));
  if(flip)s.units.forEach(u=>u.side=u.side==='player'?'enemy':'player');
  activate(s,own[0]);
  return {s,actor:own[0],friend:own[1],support:own[2],enemy:enemies[0],enemies};
}
function afflict(s,target,source){
  target.statuses={
    stunned:{sourceId:source.id,expiresAt:8},sealed:{sourceId:source.id,extraTime:2,expiresAt:8},
    noHeal:{sourceId:source.id,expiresAt:8},breached:{sourceId:source.id,expiresAt:8},charged:{sourceId:source.id,expiresAt:8},
    burning:{sourceId:source.id,power:8,ticks:3,every:2,nextTick:2},
    shangyang:{sourceId:source.id,skillId:'huajian_shangyang',power:10,ticks:4,every:2,nextTick:2},
    lancui:{sourceId:source.id,skillId:'huajian_lancui',power:14,ticks:4,every:2,nextTick:2},
    wozhen:{sourceId:target.id,skillId:'lijing_wozhen',power:12,ticks:4,every:1,nextTick:1},
    chunni:{sourceId:target.id,power:60,expiresAt:8},barrier:{sourceId:target.id,amount:20,expiresAt:8},
  };
}
function cast(s,actor,skillId,target=actor){
  activate(s,actor);
  const r=executeClockAction(s,{actorId:actor.id,skillId,...(target.id?{targetId:target.id}:{targetPoint:target})});
  assert.ok(r.ok,skillId+': '+r.error);return r;
}

for(const role of ['bingxin','yunchang'])for(const flip of [false,true]){
  const {s,actor,enemy}=fixture(role,flip);afflict(s,actor,enemy);
  const before=structuredClone(actor.statuses);
  cast(s,actor,role+'_quetazhi');
  assert.equal(s.tick,0,'another ready actor keeps expiry/pulses out of this case');
  assert.ok(!actor.statuses.stunned&&!actor.statuses.sealed,'Quetazhi releases control');
  for(const key of ['noHeal','breached','charged','burning','shangyang','lancui','wozhen','chunni','barrier']){
    assert.deepEqual(actor.statuses[key],before[key],role+' '+actor.side+' Quetazhi must retain '+key);
  }
  assert.equal(actor.statuses.immune.expiresAt,4);assert.equal(actor.statuses.evasion.power,35);
}
console.log('PASS both Quetazhi skills on both sides remove only controls and retain DOT/antiheal/marks/HOT/protections');

{
  const {s,actor,friend,enemy}=fixture('lijing');afflict(s,friend,enemy);friend.hp=30;
  const before=structuredClone(friend.statuses);
  cast(s,actor,'lijing_lizhen',friend);
  assert.equal(s.tick,0);assert.equal(friend.hp,54,'Lizhen clears antiheal before applying 24 healing');
  for(const key of ['stunned','sealed','noHeal','breached','charged','burning','shangyang','lancui'])assert.ok(!friend.statuses[key],key+' is cleansed by Lizhen');
  for(const key of ['wozhen','chunni','barrier'])assert.deepEqual(friend.statuses[key],before[key]);
}
console.log('PASS Lizhen still cleanses every negative type before healing while preserving HOT and protections');

{
  const {s,actor,friend,enemy}=fixture('taixu');
  enemy.statuses={yushou:{sourceId:enemy.id,charges:1,expiresAt:30},chunni:{sourceId:enemy.id,power:60,expiresAt:30},
    barrier:{sourceId:enemy.id,amount:20,expiresAt:30},immune:{sourceId:enemy.id,expiresAt:30},
    mounted:{sourceId:enemy.id,moveRange:5,expiresAt:30},wozhen:{sourceId:enemy.id,power:12,ticks:4,every:1,nextTick:10}};
  friend.statuses={yushou:{sourceId:friend.id,charges:1,expiresAt:30},chunni:{sourceId:friend.id,power:60,expiresAt:30}};
  cast(s,actor,'taixu_tunriyue',{x:3,y:3});
  assert.equal(s.tick,0);assert.ok(!enemy.statuses.yushou);assert.ok(enemy.statuses.chunni);
  assert.ok(friend.statuses.yushou&&friend.statuses.chunni,'initial pulse cannot dispel teammates');
  const initial=s.events.find(e=>e.type==='field'&&e.action==='pulse');
  assert.equal(initial.skillId,'taixu_tunriyue');assert.equal(initial.actorId,actor.id);assert.equal(initial.initial,true);

  Object.assign(friend,{x:3,y:3});s.units.forEach(u=>u.readyAt=2);
  const noField=structuredClone(s);noField.fields=[];
  const baselineActor=noField.units.find(u=>u.id===friend.id),baselineEnemy=noField.units.find(u=>u.id===enemy.id);
  cast(noField,baselineActor,'aoxue_chuanyun',baselineEnemy);
  assert.equal(noField.tick,2);assert.ok(baselineEnemy.statuses.chunni,'ordinary attack has no protection dispel');
  cast(s,friend,'aoxue_chuanyun',enemy);
  assert.equal(s.tick,2);assert.ok(!enemy.statuses.chunni,'existing Tunriyue pulses after time advances');
  const pulse=s.events.find(e=>e.type==='field'&&e.action==='pulse');
  assert.equal(pulse.tick,2);assert.equal(pulse.skillId,'taixu_tunriyue');assert.equal(pulse.actorId,actor.id);assert.equal(pulse.initial,false);
  assert.equal(s.events.find(e=>e.type==='damage').skillId,'aoxue_chuanyun');
  for(const key of ['barrier','immune','mounted','wozhen'])assert.deepEqual(enemy.statuses[key],baselineEnemy.statuses[key],key+' is not dispelled');
  assert.ok(friend.statuses.yushou&&friend.statuses.chunni,'periodic pulse cannot dispel teammates');
}
console.log('PASS ordinary-action comparison: protection disappears only from the existing Tunriyue T2 pulse, with its own skill/source attribution');
console.log('Dispel boundaries: 3 behavioral groups passed (4 Quetazhi cases, Lizhen, and a periodic-field comparison).');

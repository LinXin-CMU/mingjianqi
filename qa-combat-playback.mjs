import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import * as engine from './dist/clock-engine.js';
import { getTutorialPlaybackPause } from './dist/tutorial-playback.js';

const code = fs.readFileSync(new URL('./dist/clock.js', import.meta.url), 'utf8');
const playback = code.slice(code.indexOf('function reveal(event)'), code.indexOf('function reset('));
const unit = (s, id) => s.units.find(u => u.id === id);
const place = (s, id, x, y) => Object.assign(unit(s, id), { x, y });
function fixture() {
  const s = engine.createClockGame('standard', {playerLineup:['taixu','zixia','lijing'],enemyLineup:['taixu','yijin','zixia']});
  place(s,'p-taixu',3,3); place(s,'p-zixia',1,4); place(s,'p-lijing',1,5);
  place(s,'e-taixu',5,3); place(s,'e-yijin',7,4); place(s,'e-zixia',7,1);
  s.units.filter(u=>u.side==='enemy').forEach(u=>u.readyAt=40);
  return s;
}
function context(s, {enabled=true, blockConsume=false, blockCast=false, blockHit=false, blockPulse=false}={}) {
  const calls=[], gates=[];
  let ctx;
  const record = (surface, method) => detail => {
    calls.push({surface,method,detail:structuredClone(detail),state:structuredClone(ctx.game)});
    if ((blockConsume && method==='field' && detail.action==='consume') || (blockCast && method==='cast') || (blockHit && method==='hit') || (blockPulse && method==='telegraph' && detail.action==='pulse')) {
      return new Promise(resolve=>gates.push(resolve));
    }
    return Promise.resolve();
  };
  const motion={message:record('overlay','message'),focus(){},announce:record('overlay','announce'),cast:record('overlay','cast'),hit:record('overlay','hit'),field:record('overlay','field'),move:record('overlay','move')};
  const arenaScene={enabled,telegraph:record('scene','telegraph'),cast:record('scene','cast'),hit:record('scene','hit'),field:record('scene','field'),move:record('scene','move')};
  ctx={game:structuredClone(s),busy:false,session:1,aiTimer:null,clearTimeout(){},structuredClone,
    clearChoice(){},moving:false,render(){},toast(error){throw new Error(error);},stats:{skills:0,dealt:0,restored:0},
    selectedId:s.controlledId || 'p-taixu',isPve:()=>ctx.game.mode==='pve',ended:false,actionHistory:[],visibleLog:[],dyingIds:new Set(),motion,arenaScene,
    sideName:s=>s==='player'?'我方':'敌方',ensureSelection(){},scheduleAI(){},showResult(){},
    getTutorialPlaybackPause,getStatusBadges(){return[];},getClockActionState:engine.getClockActionState,getClockSkill:engine.getClockSkill,getClockMoveRange:engine.getClockMoveRange,pointInClockField:engine.pointInClockField,CLOCK_SKILLS:engine.CLOCK_SKILLS,XINFA_ROLES:engine.XINFA_ROLES,
    walkPath(s,id,to){return[unit(s,id),to];},byId:id=>unit(ctx.game,id)};
  vm.createContext(ctx);vm.runInContext(playback,ctx);
  return {ctx,calls,gates};
}
const flush = async () => {for(let i=0;i<60;i++)await Promise.resolve();};
const equalState=(actual,expected)=>assert.deepEqual(JSON.parse(JSON.stringify(actual)),JSON.parse(JSON.stringify(expected)));
let passed=0;

// No victim currently has a protection. Initial and scheduled field pulses
// still need an animation, without drawing the initial landing twice.
for(const enabled of [true,false]) {
  const s=fixture();s.units.filter(u=>u.id!=='p-taixu').forEach(u=>u.readyAt=40);
  const intent={actorId:'p-taixu',skillId:'taixu_tunriyue',targetPoint:{x:3,y:3}};
  const expected=structuredClone(s);assert.ok(engine.executeClockAction(expected,intent).ok);
  const {ctx,calls}=context(s,{enabled});
  await ctx.runCommand(g=>engine.executeClockAction(g,intent));
  const effects=calls.filter(c=>c.method==='field');
  assert.deepEqual(effects.map(c=>[c.detail.action,c.detail.initial,c.state.tick]),[['pulse',true,0],['pulse',false,2]]);
  assert.ok(effects.every(c=>c.surface===(enabled?'scene':'overlay')));
  assert.equal(calls.filter(c=>c.method==='hit').length,0);
  equalState(ctx.game,expected);
}
passed++;console.log('PASS empty initial/periodic pulses animate once in each renderer and leave the result unchanged');

{
  const s=fixture();
  s.fields=[
    {id:'a',skillId:'zixia_pocangqiong',sourceId:'p-zixia',side:'player',name:'破苍穹',x:3,y:3,radius:2,damageBonus:10,expiresAt:12},
    {id:'b',skillId:'taixu_shengtaiji',sourceId:'e-taixu',side:'enemy',name:'生太极',x:4,y:3,radius:2,reduction:25,immune:true,expiresAt:12},
    {id:'remote',skillId:'zixia_zhenshanhe',sourceId:'e-zixia',side:'enemy',name:'镇山河',x:6,y:3,radius:1,reduction:65,immune:true,displacementImmune:true,expiresAt:3}
  ];
  const intent={actorId:'p-taixu',skillId:'taixu_renjian',targetId:'p-taixu'};
  const expected=structuredClone(s);assert.ok(engine.executeClockAction(expected,intent).ok);
  const {ctx,calls,gates}=context(s,{blockConsume:true});const task=ctx.runCommand(g=>engine.executeClockAction(g,intent));
  await flush();
  const effects=calls.filter(c=>c.method==='field');
  assert.deepEqual(effects.map(c=>c.detail.field.id),['a','b']);
  assert.equal(gates.length,2,'both circle animations must begin before either finishes');
  assert.ok(effects.every(c=>c.detail.actor.id==='p-taixu'));
  assert.ok(effects.every(c=>c.state.fields.length===1&&c.state.fields[0].id==='remote'));
  assert.equal(calls.filter(c=>c.method==='hit').length,0,'damage reveal follows field explosion');
  gates.forEach(resolve=>resolve());await task;
  const hits=calls.filter(c=>c.method==='hit'&&c.detail.type==='damage');
  assert.deepEqual(hits.map(c=>[c.surface,c.detail.target.id,c.detail.amount,c.detail.skill.id]),[['overlay','e-taixu',10,'taixu_renjian'],['scene','e-taixu',10,'taixu_renjian']]);
  equalState(ctx.game,expected);
}
passed++;console.log('PASS only consumed underfoot circles animate concurrently; remote protection and previewed hit survive');

{
  const s=fixture();place(s,'p-taixu',4,3);
  unit(s,'e-taixu').statuses.reflecting={sourceId:'e-taixu',power:25,reflect:50,expiresAt:4};
  const {ctx,calls}=context(s);
  await ctx.runCommand(g=>engine.executeClockAction(g,{actorId:'p-taixu',skillId:'taixu_sanhuan',targetId:'e-taixu'}));
  const hits=calls.filter(c=>c.surface==='overlay'&&c.method==='hit'&&c.detail.type==='damage');
  assert.equal(hits.length,2);
  assert.equal(hits[0].detail.skill.id,'taixu_sanhuan');assert.equal(hits[0].detail.reflected,false);
  assert.equal(hits[1].detail.skill.id,'yijin_luohan');assert.equal(hits[1].detail.reflected,true);
}
passed++;console.log('PASS reflection hit receives its own school skill and reflection marker');

{
  const s=fixture();const {ctx,calls,gates}=context(s,{blockCast:true});
  const task=ctx.runCommand(g=>engine.executeClockAction(g,{actorId:'p-taixu',skillId:'taixu_tunriyue',targetPoint:{x:3,y:3}}));
  await flush();assert.equal(gates.length,1);
  const reset=fixture();reset.tick=9;reset.fields=[];
  ctx.session++;ctx.game=structuredClone(reset);ctx.busy=false;
  gates.forEach(resolve=>resolve());await task;
  equalState(ctx.game,reset);
  assert.equal(calls.filter(c=>c.method==='field'||c.method==='hit').length,0);
}
passed++;console.log('PASS reset during cast cannot restore an old snapshot or start later effects');



for (const enabled of [true,false]) {
  const s=fixture();
  const intent={actorId:'p-taixu',skillId:'shared_nieyun',targetPoint:{x:3,y:1}};
  const expected=structuredClone(s);assert.ok(engine.executeClockAction(expected,intent).ok);
  const {ctx,calls}=context(s,{enabled});
  await ctx.runCommand(g=>engine.executeClockAction(g,intent));
  assert.equal(calls.filter(c=>c.method==='cast').length,0,'Nieyun must not produce a pre-movement cast or projectile');
  const moves=calls.filter(c=>c.method==='move');
  assert.equal(moves.length,1);assert.equal(moves[0].surface,enabled?'scene':'overlay');
  equalState(ctx.game,expected);
}
console.log('PASS Nieyun executes only the character displacement in both renderers, with unchanged cost, CD and final state');

function burstFixture(role) {
  const teammates=['aoxue','zixia','lijing'].filter(id=>id!==role).slice(0,2);
  const s=engine.createClockGame('standard',{playerLineup:[role,...teammates],enemyLineup:['yijin','bingxin','lijing']});
  const player=s.units.filter(u=>u.side==='player'), enemy=s.units.filter(u=>u.side==='enemy');
  [[3,3],[2,3],[0,0]].forEach(([x,y],i)=>Object.assign(player[i],{x,y}));
  [[4,3],[6,1],[7,5]].forEach(([x,y],i)=>Object.assign(enemy[i],{x,y,readyAt:40}));
  const actor=player[0], friend=player[1], victim=enemy[0];
  actor.hp=70;friend.hp=10;
  if(role==='huajian')victim.statuses.shangyang={name:'商阳指',sourceId:actor.id,skillId:'huajian_shangyang',power:10,ticks:2,every:2,nextTick:2};
  return {s,actor,friend,victim};
}
for (const enabled of [true,false]) for(const [role,spec] of Object.entries(engine.XINFA_ROLES)) {
  const {s,actor,friend,victim}=burstFixture(role);
  const skill=engine.CLOCK_SKILLS[spec.burstSkill];
  const intent={actorId:actor.id,skillId:skill.id,targetId:skill.type==='heal'?friend.id:victim.id};
  const expected=structuredClone(s);assert.ok(engine.executeClockAction(expected,intent).ok,role);
  const {ctx,calls}=context(s,{enabled});
  await ctx.runCommand(g=>engine.executeClockAction(g,intent));
  const cast=calls.find(c=>c.method==='cast');assert.ok(cast,role);
  assert.equal(cast.detail.skill.isBurst,true,role+' cast is burst');
  assert.equal(enabled?cast.detail.skill.id:cast.detail.skill.skillId,skill.id,role+' preserves native id');
  const hits=calls.filter(c=>c.method==='hit'&&c.detail.skillId===skill.id);
  assert.ok(hits.length>0,role+' has settlement feedback');
  assert.ok(hits.every(c=>c.detail.skill.isBurst),role+' hit uses burst metadata');
  equalState(ctx.game,expected);
}
console.log('PASS all 8 real burst skills, including both healers and low-total Yushi, carry native identity and burst metadata through both renderer paths');

{
  const {s,actor,friend}=burstFixture('lijing');
  const {ctx,calls,gates}=context(s,{blockHit:true});
  const task=ctx.runCommand(g=>engine.executeClockAction(g,{actorId:actor.id,skillId:'lijing_tingfeng',targetId:friend.id}));
  await flush();
  assert.equal(gates.length,4,'both targets in both renderer layers start together');
  const hits=calls.filter(c=>c.method==='hit'&&c.surface==='overlay');
  assert.equal(hits.length,2);
  const donor=hits.find(c=>c.detail.target.id===actor.id), receiver=hits.find(c=>c.detail.target.id===friend.id);
  assert.equal(donor.detail.type,'status');assert.match(donor.detail.label,/转出/);assert.equal(donor.detail.amount,null);
  assert.equal(receiver.detail.type,'heal');assert.ok(receiver.detail.amount>0);
  gates.forEach(resolve=>resolve());await task;
}
console.log('PASS Tingfeng displays both simultaneous results together and never turns transferred-away life into a positive heal number');

// A paused ring must not reveal a later ring's HP. This uses the real boss
// resolver and runCommand, with animation promises held one pulse at a time.
{
  const s=engine.createClockGame('pve',{playerRole:'zixia',seed:1});
  s.pve.cycle=5;unit(s,s.controlledId).readyAt=2;s.side='enemy';
  s.units.filter(u=>u.side==='player').forEach(u=>u.pveDecidedAt=s.tick);
  assert.ok(engine.aiPveStep(s).ok);assert.equal(s.pve.cast.kind,'safe');
  const party=s.units.filter(u=>u.side==='player');
  assert.equal(party.length,3);
  const positions=[[3,3],[5,4],[8,8]];
  const start=s.pve.cast.resolveAt;
  party.forEach((u,i)=>Object.assign(u,{x:positions[i][0],y:positions[i][1],hp:u.maxHp,statuses:{},readyAt:start+8,pveDecidedAt:start}));
  s.tick=start;s.side='enemy';unit(s,s.pve.bossId).readyAt=start;
  const expected=structuredClone(s);assert.ok(engine.aiPveStep(expected).ok);
  const {ctx,calls,gates}=context(s,{blockPulse:true});
  const task=ctx.runCommand(g=>engine.aiPveStep(g));
  for(let index=1;index<=4;index++) {
    await flush();
    assert.equal(gates.length,index,'one ring animation is awaited before the next');
    const waves=calls.filter(c=>c.method==='telegraph');
    assert.equal(waves.length,index,'safe resolve must not flash the entire danger zone before its rings');
    assert.ok(waves.every(c=>c.detail.action==='pulse'));
    assert.equal(waves.at(-1).detail.cast.pulse.index,index);
    assert.equal(ctx.game.tick,start+index/4);assert.equal(ctx.game.pve.wave.pulse.index,index);
    const hits=calls.filter(c=>c.surface==='overlay'&&c.method==='hit'&&c.detail.type==='damage');
    assert.equal(hits.length,index>1?1:0,'only the first-ring victim is revealed before the fourth ring expands');
    party.forEach((original,i)=>assert.equal(unit(ctx.game,original.id).hp,original.maxHp-(i===1&&index>1?60:0),`ring ${index}, ${original.id}`));
    assert.equal(ctx.busy,true);assert.equal(ctx.stats.skills,0,'boss waves are not player casts');
    gates[index-1]();
  }
  await task;
  const hits=calls.filter(c=>c.surface==='overlay'&&c.method==='hit'&&c.detail.type==='damage');
  assert.deepEqual(hits.map(c=>[c.detail.target.id,c.state.tick]),[[party[1].id,start+0.25],[party[2].id,start+1]]);
  assert.equal(ctx.busy,false);assert.equal(ctx.game.pve.wave,null);assert.equal(ctx.game.tick,start+1);
  equalState(ctx.game,expected);
}
passed++;console.log('PASS all four boss rings animate for a three-person party, revealing inner and outer damage only after their expansion');

{
  for(const controlled of [true,false]) {
    const s=engine.createClockGame('pve',{playerRole:'zixia',seed:1});
    const party=s.units.filter(u=>u.side==='player');assert.equal(party.length,3);
    const actor=controlled?unit(s,s.controlledId):party.find(u=>u.id!==s.controlledId&&u.kind!=='healer');
    const actorId=actor.id, skillId=engine.XINFA_ROLES[actor.role].skills[0];
    party.filter(u=>u.id!==actorId).forEach((u,i)=>Object.assign(u,{x:0,y:i,pveDecidedAt:s.tick}));
    Object.assign(actor,{x:4,y:3});
    const intent={actorId,skillId,targetId:s.pve.bossId};
    const expected=structuredClone(s);assert.ok(engine.executeClockAction(expected,intent).ok);
    const {ctx}=context(s);await ctx.runCommand(g=>engine.executeClockAction(g,intent));
    assert.equal(ctx.stats.skills,controlled?1:0,'only the chosen character contributes to player cast count');
    equalState(ctx.game,expected);
  }
}
passed++;console.log('PASS PvE cast statistics count the chosen character and exclude automatic teammates');

console.log(`VFX replay: ${passed + 3} behavioral groups passed.`);

import assert from 'node:assert/strict';
import {createClockGame,previewClockSkill,executeClockAction,executeClockMove,waitClockActor,getClockFields,getClockSkillState,chooseClockAIAction} from './dist/clock-engine.js';
import {getStatusBadges} from './dist/status-badges.js';
const u=(s,id)=>s.units.find(x=>x.id===id);
const put=(s,id,x,y)=>Object.assign(u(s,id),{x,y});
const activate=(s,id)=>{s.side=u(s,id).side;s.activeActor=null;s.moved=false;u(s,id).readyAt=s.tick;};
function fixture(flip=false,third='bingxin'){
 const s=createClockGame('standard',{playerLineup:['zixia','taixu',third],enemyLineup:['zixia','taixu',third]});
 put(s,'p-zixia',2,2);put(s,'p-taixu',2,3);put(s,'p-'+third,1,3);
 put(s,'e-zixia',4,2);put(s,'e-taixu',4,3);put(s,'e-'+third,3,4);
 if(flip){s.units.forEach(x=>x.side=x.side==='player'?'enemy':'player');s.side='enemy';}
 return s;
}
function cast(s,id,skillId,target){activate(s,id);const intent={actorId:id,skillId,...(typeof target==='object'?{targetPoint:target}:{targetId:target})};const r=executeClockAction(s,intent);assert.ok(r.ok,r.error);return r;}
function preview(s,id,skillId,target){const c=structuredClone(s);activate(c,id);return previewClockSkill(c,id,skillId,target);}
function damage(s,attacker,target,expected){const p=preview(s,attacker,'zixia_sixiang',target);assert.ok(p.ok,p.error);assert.equal(p.amount,expected);const c=structuredClone(s),hp=u(c,target).hp;cast(c,attacker,'zixia_sixiang',target);assert.equal(u(c,target).hp,hp-expected);}
const fieldNames=(s,id)=>getStatusBadges(s,u(s,id)).filter(b=>b.id.startsWith('field:')).map(b=>b.name);
let groups=0;

for(const flip of [false,true]){
 const s=fixture(flip);damage(s,'p-zixia','e-taixu',24);damage(s,'e-zixia','p-taixu',24);
 const p=preview(s,'p-zixia','zixia_pocangqiong',{x:3,y:3});assert.deepEqual(new Set(p.affectedIds),new Set(s.units.filter(x=>x.id.startsWith('p-')).map(x=>x.id)));
 cast(s,'p-zixia','zixia_pocangqiong',{x:3,y:3});
 damage(s,'p-zixia','e-taixu',34);damage(s,'e-zixia','p-taixu',24);
 assert.ok(fieldNames(s,'p-zixia').includes('破苍穹'));assert.ok(!fieldNames(s,'e-zixia').includes('破苍穹'));
 cast(s,'e-zixia','zixia_pocangqiong',{x:3,y:3});damage(s,'p-zixia','e-taixu',34);damage(s,'e-zixia','p-taixu',34);
 assert.equal(fieldNames(s,'p-zixia').filter(x=>x==='破苍穹').length,1);assert.equal(fieldNames(s,'e-zixia').filter(x=>x==='破苍穹').length,1);
 const moving=fixture(flip);put(moving,'p-zixia',1,3);put(moving,'p-bingxin',0,5);put(moving,'e-zixia',4,3);put(moving,'e-taixu',5,3);
 cast(moving,'p-zixia','zixia_pocangqiong',{x:3,y:3});damage(moving,'p-zixia','e-zixia',34);
 activate(moving,'p-zixia');assert.ok(executeClockMove(moving,'p-zixia',{x:0,y:3}).ok);damage(moving,'p-zixia','e-zixia',24);assert.ok(!fieldNames(moving,'p-zixia').includes('破苍穹'));
}
groups++;console.log('PASS both teams: damage aura only amplifies its own team; opposite overlap does not double it; leaving removes it');

for(const flip of [false,true]){
 const s=fixture(flip);cast(s,'p-taixu','taixu_shengtaiji',{x:3,y:3});
 damage(s,'e-zixia','p-taixu',18);damage(s,'p-zixia','e-taixu',24);
 assert.equal(preview(s,'e-bingxin','bingxin_dican','p-taixu').ok,false);
 assert.equal(preview(s,'p-bingxin','bingxin_dican','e-taixu').ok,true);
 const c=structuredClone(s);cast(c,'e-bingxin','bingxin_jianxin','p-taixu');assert.equal(u(c,'p-taixu').statuses.sealed,undefined);
 const hostile=structuredClone(s);cast(hostile,'p-bingxin','bingxin_jianxin','e-taixu');assert.ok(u(hostile,'e-taixu').statuses.sealed);
 assert.ok(fieldNames(s,'p-taixu').includes('生太极'));assert.ok(!fieldNames(s,'e-taixu').includes('生太极'));
 const push=preview(s,'e-zixia','zixia_jiuzhuan','p-zixia');assert.ok(push.ok);assert.equal(push.controlBlocked,false);assert.ok(push.pushDistance>0);
}
groups++;console.log('PASS both teams: Taiji reduction/stun/seal immunity is allied only; it still does not prevent displacement');

for(const flip of [false,true]){
 const s=fixture(flip);put(s,'p-zixia',2,3);put(s,'p-taixu',3,2);put(s,'p-bingxin',1,4);put(s,'e-zixia',4,3);put(s,'e-taixu',3,4);put(s,'e-bingxin',6,4);
 for(const unit of s.units){unit.statuses={stunned:{sourceId:'e-bingxin',expiresAt:9},sealed:{sourceId:'e-bingxin',extraTime:2,expiresAt:9}};}
 const p=preview(s,'p-zixia','zixia_zhenshanhe',{x:3,y:3});assert.ok(p.ok);assert.deepEqual(new Set(p.affectedIds),new Set(['p-zixia','p-taixu']));assert.deepEqual(new Set(p.clearedControls.map(v=>v.targetId)),new Set(['p-zixia','p-taixu']));
 cast(s,'p-zixia','zixia_zhenshanhe',{x:3,y:3});
 for(const id of ['p-zixia','p-taixu']){assert.equal(u(s,id).statuses.stunned,undefined);assert.equal(u(s,id).statuses.sealed,undefined);assert.ok(fieldNames(s,id).includes('镇山河'));}
 for(const id of ['p-bingxin','e-zixia','e-taixu','e-bingxin']){assert.ok(u(s,id).statuses.stunned);assert.ok(u(s,id).statuses.sealed);assert.ok(!fieldNames(s,id).includes('镇山河'));}
 const clean=fixture(flip);cast(clean,'p-zixia','zixia_zhenshanhe',{x:3,y:3});damage(clean,'e-zixia','p-taixu',9);damage(clean,'p-zixia','e-taixu',24);
 assert.equal(preview(clean,'e-bingxin','bingxin_dican','p-taixu').ok,false);assert.equal(preview(clean,'p-bingxin','bingxin_dican','e-taixu').ok,true);
 const seal=structuredClone(clean);cast(seal,'e-bingxin','bingxin_jianxin','p-taixu');assert.equal(u(seal,'p-taixu').statuses.sealed,undefined);
 const push=preview(clean,'e-zixia','zixia_jiuzhuan','p-zixia');assert.ok(push.ok);assert.equal(push.controlBlocked,true);assert.equal(push.pushDistance,0);
 const hostilePush=preview(clean,'p-zixia','zixia_jiuzhuan','e-zixia');assert.ok(hostilePush.ok);assert.equal(hostilePush.controlBlocked,false);assert.ok(hostilePush.pushDistance>0);
 const pull=fixture(flip,'yijin');put(pull,'p-zixia',2,3);put(pull,'p-taixu',3,4);put(pull,'p-yijin',1,2);put(pull,'e-taixu',4,2);put(pull,'e-zixia',6,6);put(pull,'e-yijin',5,3);
 assert.ok(preview(pull,'e-yijin','yijin_zhuoying','p-zixia').pullTo);cast(pull,'p-zixia','zixia_zhenshanhe',{x:3,y:3});
 const immunePull=preview(pull,'e-yijin','yijin_zhuoying','p-zixia');assert.equal(immunePull.ok,false);assert.equal(immunePull.controlBlocked,true);
 const enemyPull=preview(pull,'p-yijin','yijin_zhuoying','e-taixu');assert.ok(enemyPull.ok);assert.ok(enemyPull.pullTo);cast(pull,'p-yijin','yijin_zhuoying','e-taixu');assert.deepEqual({x:u(pull,'e-taixu').x,y:u(pull,'e-taixu').y},enemyPull.pullTo);
}
groups++;console.log('PASS both teams: Shanhe cleanses and protects only covered allies; hostile occupants remain vulnerable to damage/control/push/pull');

for(const flip of [false,true]){
 const s=fixture(flip);for(const unit of s.units){unit.statuses={yushou:{sourceId:unit.id,charges:1,expiresAt:30},barrier:{sourceId:unit.id,amount:20,expiresAt:30}};}
 const p=preview(s,'p-taixu','taixu_tunriyue',{x:3,y:3});assert.deepEqual(new Set(p.dispels.map(d=>d.targetId)),new Set(['e-zixia','e-taixu','e-bingxin']));
 cast(s,'p-taixu','taixu_tunriyue',{x:3,y:3});
 for(const unit of s.units){assert.equal(!!unit.statuses.yushou,unit.id.startsWith('p-'));assert.equal(fieldNames(s,unit.id).includes('吞日月'),unit.id.startsWith('e-'));}
 s.units.forEach(unit=>unit.readyAt=100);activate(s,'p-zixia');assert.ok(waitClockActor(s,'p-zixia').ok);assert.ok(waitClockActor(s,'p-zixia').ok);assert.equal(s.tick,2);
 for(const unit of s.units)assert.equal(!!unit.statuses.barrier,unit.id.startsWith('p-'));
 cast(s,'e-taixu','taixu_tunriyue',{x:3,y:3});
 for(const unit of s.units){assert.equal(unit.statuses.yushou,undefined);assert.equal(fieldNames(s,unit.id).filter(n=>n==='吞日月').length,1);}
}
groups++;console.log('PASS both teams: Tunriyue initial and scheduled dispels affect only opponents; overlapping opposite fields each show only the hostile badge');

for(const flip of [false,true]){
 const s=fixture(flip);cast(s,'p-zixia','zixia_pocangqiong',{x:3,y:3});cast(s,'e-taixu','taixu_shengtaiji',{x:3,y:3});cast(s,'e-zixia','zixia_zhenshanhe',{x:6,y:3});
 const all=getClockFields(s),selected=all.filter(f=>f.x===3);const p=preview(s,'p-taixu','taixu_renjian','p-taixu');assert.ok(p.ok);assert.deepEqual(new Set(p.fieldIds),new Set(selected.map(f=>f.id)));
 assert.ok(p.hits.every(h=>u(s,h.targetId).side!==u(s,'p-taixu').side));assert.equal(new Set(p.hits.map(h=>h.targetId)).size,p.hits.length);
 const remote=all.find(f=>f.x===6);cast(s,'p-taixu','taixu_renjian','p-taixu');assert.deepEqual(getClockFields(s).map(f=>f.id),[remote.id]);
 activate(s,'p-taixu');u(s,'p-taixu').cooldowns.taixu_renjian=0;assert.equal(getClockSkillState(s,'p-taixu','taixu_renjian').ready,false);
}
groups++;console.log('PASS both teams: Renjian consumes friendly and hostile circles underfoot, hits only enemies, and keeps remote circles');

for(const flip of [false,true]){
 const s=createClockGame('standard',{playerLineup:['zixia','huajian','lijing'],enemyLineup:['zixia','taixu','lijing']});
 for(const [id,x,y]of [['p-zixia',1,3],['p-huajian',0,4],['p-lijing',0,2],['e-zixia',7,3],['e-taixu',8,4],['e-lijing',8,2]])put(s,id,x,y);
 if(flip){s.units.forEach(x=>x.side=x.side==='player'?'enemy':'player');s.side='enemy';}
 const before=chooseClockAIAction(s),withHostile=structuredClone(s),enemySide=u(s,'e-zixia').side;
 withHostile.fields=[{id:'pc',x:1,y:3,radius:2,skillId:'zixia_pocangqiong',sourceId:'e-zixia',side:enemySide,damageBonus:10,expiresAt:12},
 {id:'st',x:1,y:3,radius:2,skillId:'taixu_shengtaiji',sourceId:'e-taixu',side:enemySide,reduction:25,immune:true,expiresAt:12},
 {id:'sh',x:1,y:3,radius:1,skillId:'zixia_zhenshanhe',sourceId:'e-zixia',side:enemySide,reduction:65,immune:true,displacementImmune:true,expiresAt:3}];
 assert.deepEqual(chooseClockAIAction(withHostile),before,'AI must not count opposing beneficial circles as protection or damage for itself');
}
groups++;console.log('PASS both teams: AI action and score do not treat opposing beneficial fields as self buffs');
console.log(`Aura team audit: ${groups} symmetric behavioral groups passed.`);

import * as THREE from './vendor/three.module.js';

/** Original 3D animal dumplings inspired by the user's three sect reference
 * sheets. One fused, neckless body, a fitted cream face/belly and a few clear
 * sect markers. Uploaded artwork is not used as a texture or cropped asset.
 */
export const SECT_VISUALS = Object.freeze({
  zixia: { sect:'纯阳', weapon:'轻剑', motif:'白羊团 · 高道冠', color:'#b6ccdf' },
  taixu: { sect:'纯阳', weapon:'轻剑', motif:'白羊团 · 荷叶帽', color:'#92b886' },
  aoxue: { sect:'天策', weapon:'长枪', motif:'灰犬团 · 红边银甲', color:'#b2c2ce' },
  huajian: { sect:'万花', weapon:'笔', motif:'松鼠团 · 紫花卷尾', color:'#b4a0c5' },
  lijing: { sect:'万花', weapon:'笔', motif:'松鼠团 · 紫花卷尾', color:'#d0bfdc' },
  bingxin: { sect:'七秀', weapon:'双剑', motif:'粉兔团 · 花簪', color:'#e5afc8' },
  yunchang: { sect:'七秀', weapon:'双扇', motif:'粉兔团 · 花簪双扇', color:'#f1cddd' },
  yijin: { sect:'少林', weapon:'长棍', motif:'小猴团 · 佛珠', color:'#cfb17e' },
  censhang: { sect:'九老洞', weapon:'长剑', motif:'白发团 · 黑衣红襟', color:'#9c5c68' },
});
const geometryCache=new Map(),materialCache=new Map(),templates=new Map();
const UP=new THREE.Vector3(0,1,0);
const bands=new THREE.DataTexture(new Uint8Array([170,218,255]),3,1,THREE.RedFormat);
bands.minFilter=bands.magFilter=THREE.NearestFilter;bands.generateMipmaps=false;bands.needsUpdate=true;
const inkMaterial=new THREE.MeshBasicMaterial({color:0x465266,side:THREE.BackSide,toneMapped:false});
const C={cream:'#fff8eb',ink:'#4d4d59',navy:'#344762',silver:'#e3edf0',red:'#c66567',pink:'#e4a1b7',leaf:'#91b977',brown:'#967454'};
function material(color){if(!materialCache.has(color)){const toon=new THREE.MeshToonMaterial({color,gradientMap:bands});toon.userData.softToon=true;materialCache.set(color,toon);}return materialCache.get(color);}
function geometry(key,create){if(!geometryCache.has(key))geometryCache.set(key,create());return geometryCache.get(key);}
const bean=()=>geometry('smooth-bean',()=>new THREE.SphereGeometry(1,12,8));
const small=()=>geometry('small-bean',()=>new THREE.SphereGeometry(1,8,5));
const cylinder=(top=1)=>geometry('cylinder:'+top,()=>new THREE.CylinderGeometry(top,1,1,10));
function part(parent,g,color,position,scale,ink=true){const m=new THREE.Mesh(g,material(color));m.position.set(...position);m.scale.set(...scale);m.userData.ink=ink;m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;}
const oval=(p,c,pos,size,ink=true)=>part(p,bean(),c,pos,size,ink);
const dot=(p,c,pos,size)=>part(p,small(),c,pos,size,false);
const tube=(p,c,pos,r,h,top=1,ink=true)=>part(p,cylinder(top),c,pos,[r,h,r],ink);
function between(p,c,a,b,r,ink=true){const v=new THREE.Vector3(...a),d=new THREE.Vector3(...b).sub(v);const m=tube(p,c,v.clone().addScaledVector(d,.5).toArray(),r,d.length(),1,ink);m.quaternion.setFromUnitVectors(UP,d.normalize());return m;}
function curve(p,c,points,r=.012,ink=false,segments=8){const key='curve:'+r+':'+segments+':'+JSON.stringify(points);const g=geometry(key,()=>new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(v=>new THREE.Vector3(...v))),segments,r,6,false));return part(p,g,c,[0,0,0],[1,1,1],ink);}
function bodyGeometry(){return geometry('mochi-body',()=>{const g=new THREE.SphereGeometry(1,20,14),a=g.attributes.position;for(let i=0;i<a.count;i++){const x=a.getX(i),y=a.getY(i),z=a.getZ(i),t=1-.14*y;a.setXYZ(i,x*.35*t,.32+y*.29,z*.295*t);}g.computeVertexNormals();return g;});}
function front(x,y){const v=(y-.32)/.29,t=1-.14*v,n=x/(.35*t);return .295*t*Math.sqrt(Math.max(.001,1-v*v-n*n));}
function patch(p,color,{width=.282,center=.30,height=.233,offset=.006}={}){
  const key='patch:'+JSON.stringify([width,center,height,offset]);
  const g=geometry(key,()=>{const a=[],ix=[],rings=7,sides=28;a.push(0,center,front(0,center)+offset);for(let r=1;r<=rings;r++)for(let i=0;i<sides;i++){const t=i/sides*Math.PI*2,k=r/rings;let x=Math.cos(t)*width*k;const y=center+Math.sin(t)*height*k;const ny=(y-.32)/.29,limit=.35*(1-.14*ny)*Math.sqrt(Math.max(0,1-ny*ny))*.98;x=Math.max(-limit,Math.min(limit,x));a.push(x,y,front(x,y)+offset);}for(let i=0;i<sides;i++)ix.push(0,1+i,1+(i+1)%sides);for(let r=1;r<rings;r++)for(let i=0;i<sides;i++){const a0=1+(r-1)*sides+i,a1=1+(r-1)*sides+(i+1)%sides,b0=1+r*sides+i,b1=1+r*sides+(i+1)%sides;ix.push(a0,b0,b1,a0,b1,a1);}const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(a,3));geo.setIndex(ix);geo.computeVertexNormals();return geo;});
  return part(p,g,color,[0,0,0],[1,1,1],false);
}
function paws(p,color,raised=false){for(const s of[-1,1]){const wing=oval(p,color,[s*.319,raised&&s===-1?.29:.21,.012],[.057,.12,.069]);wing.rotation.z=s*(raised&&s===-1?-.40:.25);dot(p,C.cream,[s*.145,.034,.075],[.062,.027,.071]);}}
function face(p,{smile=false,keen=false,cheeks=false}={}){
  for(const s of[-1,1]){const x=s*.091,y=keen?.471:.464;const eye=dot(p,C.ink,[x,y,front(x,y)+.016],[.020,keen?.018:.016,.012]);eye.rotation.x=-.36;
    if(cheeks)dot(p,C.pink,[s*.158,.415,front(s*.158,.415)+.013],[.025,.011,.008]);}
  const y=.414;dot(p,C.ink,[0,y,front(0,y)+.017],[.014,.012,.010]);
  const mouthY=.390;curve(p,C.ink,[[-.020,mouthY+.002,front(-.020,mouthY)+.014],[0,mouthY-(smile?.012:.004),front(0,mouthY)+.017],[.020,mouthY+.002,front(.020,mouthY)+.014]],.0055,false,5);
}
function mochi(p,color,opts={}){part(p,bodyGeometry(),color,[0,0,0],[1,1,1]);patch(p,C.cream);paws(p,color,!!opts.raised);face(p,opts);}
function roundedPanel(p,color,w,h,d,pos){
  const key='panel:'+JSON.stringify([w,h,d]);
  const g=geometry(key,()=>{const r=Math.min(w,h)*.20,s=new THREE.Shape();s.moveTo(-w/2+r,-h/2);s.lineTo(w/2-r,-h/2);s.quadraticCurveTo(w/2,-h/2,w/2,-h/2+r);s.lineTo(w/2,h/2-r);s.quadraticCurveTo(w/2,h/2,w/2-r,h/2);s.lineTo(-w/2+r,h/2);s.quadraticCurveTo(-w/2,h/2,-w/2,h/2-r);s.lineTo(-w/2,-h/2+r);s.quadraticCurveTo(-w/2,-h/2,-w/2+r,-h/2);const geo=new THREE.ExtrudeGeometry(s,{depth:d,bevelEnabled:true,bevelSize:.008,bevelThickness:.008,bevelSegments:2,steps:1,curveSegments:3});geo.translate(0,0,-d/2);return geo;});
  return part(p,g,color,pos,[1,1,1]);
}
function sword(parent,{short=false,grip=C.navy}={}){
  const group=new THREE.Group();parent.add(group);tube(group,grip,[0,.012,0],.025,.12);between(group,grip,[-.073,.077,0],[.073,.077,0],.018);
  const len=short?.31:.40,g=geometry('sword:'+len,()=>{const v=[-.034,.10,0,.034,.10,0,0,.10,.017,0,.10,-.017,0,.10+len,0],geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(v,3));geo.setIndex([0,2,4,2,1,4,1,3,4,3,0,4,0,3,1,0,1,2]);geo.computeVertexNormals();return geo;});part(group,g,C.silver,[0,0,0],[1,1,1]);return group;
}
function foldedFan(parent){
  const group=new THREE.Group();parent.add(group);
  const segments=8,halfAngle=1.12,inner=.052,outer=.205,edge=.177;
  const angle=i=>-halfAngle+i/segments*halfAngle*2;
  const point=(i,r,side)=>[Math.sin(angle(i))*r,.052+Math.cos(angle(i))*r,(i%2?-.012:.012)*(r/outer)+side*.009];
  // Both faces and the rim are real geometry: the opened fan remains visible
  // while the arena or the weapon is turned, rather than being a one-sided card.
  function paper(lo,hi,color,ink){
    const g=geometry('folded-fan:'+lo+':'+hi,()=>{
      const positions=[],indices=[],stride=(segments+1)*2;
      for(const side of[1,-1])for(let i=0;i<=segments;i++)positions.push(...point(i,lo,side),...point(i,hi,side));
      for(let i=0;i<segments;i++){
        const a=i*2,b=stride+a;
        indices.push(a,a+2,a+3,a,a+3,a+1,b,b+3,b+2,b,b+1,b+3);
        indices.push(a+1,a+3,b+3,a+1,b+3,b+1,a,b,b+2,a,b+2,a+2);
      }
      const e=segments*2;
      indices.push(0,1,stride+1,0,stride+1,stride,e,stride+e+1,e+1,e,stride+e,stride+e+1);
      const mesh=new THREE.BufferGeometry();mesh.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));mesh.setIndex(indices);mesh.computeVertexNormals();return mesh;
    });
    part(group,g,color,[0,0,0],[1,1,1],ink);
  }
  paper(inner,edge,'#fff5ed',false);paper(edge,outer,'#e8aec7',true);
  for(const side of[1,-1])for(const i of[0,2,4,6,8]){
    const end=point(i,outer,side);end[2]+=side*.004;
    between(group,'#c994ad',[0,.023,side*.014],end,.0045,false);
  }
  tube(group,'#bb7e9d',[0,-.026,0],.018,.105);
  dot(group,'#d89db8',[0,.025,.016],[.022,.022,.012]);
  dot(group,'#d89db8',[0,.025,-.016],[.022,.022,.012]);
  return group;
}
function leafHat(p){
  const g=geometry('lotus-leaf-hat',()=>{const a=[],ix=[],rings=4,n=30;for(let side=0;side<2;side++)for(let r=0;r<=rings;r++)for(let i=0;i<n;i++){const t=i/n*Math.PI*2,k=r/rings,rad=.332*k*(1+.055*Math.cos(t*6));a.push(Math.cos(t)*rad,.638+.07*(1-k*k)+.014*Math.sin(t*6)*k*k-side*.018,Math.sin(t)*rad*.84);}const stride=(rings+1)*n;for(let side=0;side<2;side++)for(let r=0;r<rings;r++)for(let i=0;i<n;i++){const a0=side*stride+r*n+i,a1=side*stride+r*n+(i+1)%n,b0=a0+n,b1=a1+n;if(side===0)ix.push(a0,b1,b0,a0,a1,b1);else ix.push(a0,b0,b1,a0,b1,a1);}for(let i=0;i<n;i++){const a0=rings*n+i,a1=rings*n+(i+1)%n;ix.push(a0,a0+stride,a1+stride,a0,a1+stride,a1);}const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(a,3));geo.setIndex(ix);geo.computeVertexNormals();return geo;});part(p,g,'#91b977',[0,0,0],[1,1,1]);
  curve(p,'#6e9d5a',[[0,.707,0],[-.014,.756,-.02],[.02,.776,-.035]],.016,true,5);
  curve(p,'#a7ca8d',[[-.26,.659,.02],[-.10,.697,.0],[0,.710,0],[.25,.659,-.04]],.006);
}
function sheepDetails(p){for(const s of[-1,1]){const ear=oval(p,'#edf3ed',[s*.305,.47,-.012],[.075,.035,.062]);ear.rotation.z=s*.25;curve(p,'#d1c7ac',[[s*.218,.56,-.078],[s*.268,.57,-.066],[s*.274,.535,-.035]],.025,true,5);}}
function pureYang(body,weapon,role){
  const swordRole=role==='taixu';mochi(body,swordRole?'#e0eadb':'#e0eaf2',{keen:swordRole,raised:!swordRole});sheepDetails(body);
  if(swordRole)leafHat(body);else{
    roundedPanel(body,'#344762',.162,.45,.102,[0,.845,-.025]);
    oval(body,'#6589ad',[0,.622,-.01],[.175,.032,.12]);
    const badge=tube(body,C.cream,[0,.765,.040],.046,.012,1,false);badge.rotation.x=Math.PI/2;
    dot(body,C.navy,[-.009,.778,.053],[.021,.022,.007]);dot(body,C.cream,[-.005,.782,.061],[.006,.006,.004]);
  }
  const blade=sword(weapon);blade.position.set(.319,.221,.11);blade.rotation.z=swordRole?-.39:-.17;blade.rotation.x=swordRole?.20:-.13;
}
function flower(parent,color,x,y,z,size=1){for(let i=0;i<5;i++){const a=i*Math.PI*2/5;dot(parent,color,[x+Math.cos(a)*.032*size,y+Math.sin(a)*.032*size,z],[.029*size,.031*size,.018*size]);}dot(parent,'#e4c07e',[x,y,z+.016*size],[.018*size,.019*size,.012*size]);}
function wanHua(body,weapon,healer){
  const fur=healer?'#d0bfdc':'#b4a0c5';
  curve(body,healer?'#c7ad95':'#b69a83',[[.16,.16,-.23],[.26,.31,-.33],[.22,.53,-.36],[.08,.64,-.33],[-.025,.55,-.30],[.07,.47,-.32],[.13,.52,-.32]],.086,true,14);
  mochi(body,fur,{smile:healer,raised:healer});
  for(const s of[-1,1]){oval(body,fur,[s*.22,.586,-.021],[.083,.078,.066]);dot(body,'#e6d0d2',[s*.22,.59,.029],[.046,.043,.018]);}
  flower(body,healer?'#a988c5':'#946ab7',-.067,.651,.065,1.15);
  const leaf=oval(body,'#91b58a',[.047,.647,.027],[.033,.066,.018],false);leaf.rotation.z=-.65;
  const pen=new THREE.Group();weapon.add(pen);pen.position.set(.315,.226,.09);pen.rotation.z=healer?-.19:-.33;
  tube(pen,'#71617e',[0,.074,0],.032,.39);tube(pen,'#a286b7',[0,.263,0],.045,.06);
  tube(pen,C.cream,[0,.389,0],.076,.22,.035);tube(pen,'#685b73',[0,.499,0],.013,.027,0);
}
function qiXiu(body,weapon,healer){
  const pink=healer?'#f1cddd':'#e5afc8';mochi(body,pink,{smile:healer,cheeks:true,raised:healer});
  for(const s of[-1,1]){const ear=oval(body,pink,[s*.15,.708,-.028],[.064,.205,.058]);ear.rotation.z=s*(healer?.20:.12);const inside=oval(body,'#d996b5',[s*.15,.721,.022],[.032,.136,.012],false);inside.rotation.z=ear.rotation.z;}
  flower(body,'#d881a5',-.203,.635,.067,1.1);
  curve(body,healer?'#d89db9':'#c87c9f',[[-.24,.58,.04],[-.28,.44,-.01],[-.31,.35,.015]],.016,true,6);
  for(const s of[-1,1]){
    if(healer){
      const fan=foldedFan(weapon);fan.position.set(s*.29,s===-1?.24:.20,.17);
      fan.rotation.set(-.26,s*.17,-s*.14);
    }else{
      const blade=sword(weapon,{short:true,grip:'#b57495'});blade.position.set(s*.31,.19,.11);blade.rotation.z=-s*.28;blade.rotation.x=s===1?-.12:.10;
    }
  }
}
function shaoLin(body,weapon){
  const gold='#cfb17e';curve(body,'#b59869',[[.24,.16,-.24],[.31,.25,-.31],[.27,.37,-.33],[.18,.36,-.30]],.027,true,7);
  mochi(body,gold,{smile:true});
  for(const s of[-1,1]){oval(body,gold,[s*.307,.466,-.012],[.082,.088,.064]);dot(body,'#f2dcba',[s*.316,.471,.038],[.049,.051,.018]);}
  for(let i=0;i<5;i++){const x=(i-2)*.085,y=.317+.011*Math.abs(i-2);dot(body,'#9d7b4c',[x,y,front(x,y)+.033],[.034,.035,.034]);}
  const staff=new THREE.Group();weapon.add(staff);staff.position.set(.322,.238,.08);staff.rotation.z=-.15;staff.rotation.x=.05;tube(staff,'#9d7c55',[0,.20,0],.031,.82);
}
function wolf(body){
  mochi(body,'#b2c2ce',{keen:true});
  for(const s of[-1,1]){const ear=tube(body,'#aab9c8',[s*.208,.658,-.032],.083,.23,.06);ear.rotation.z=-s*.18;const inside=tube(body,'#e9dce0',[s*.205,.666,.028],.039,.145,.03,false);inside.scale.z=.30;inside.rotation.z=ear.rotation.z;}
  // The chest is an applied colour patch on the same round body, not a torso.
  patch(body,'#dce8ef',{width:.173,center:.223,height:.083,offset:.013});
  curve(body,C.red,[[-.158,.255,front(-.158,.255)+.022],[-.10,.172,front(-.10,.172)+.022],[0,.148,front(0,.148)+.023],[.10,.172,front(.10,.172)+.022],[.158,.255,front(.158,.255)+.022]],.012);
  roundedPanel(body,'#d3e1ea',.15,.065,.028,[0,.589,.109]);
  curve(body,C.red,[[-.075,.566,.13],[0,.56,.152],[.075,.566,.13]],.011);
  curve(body,C.red,[[0,.62,-.04],[.01,.756,-.085],[.035,.80,-.17]],.029,true,6);
}
function pony(body){
  const warm='#bf8577',dark='#795d59';
  oval(body,warm,[0,.215,-.07],[.255,.18,.30]);
  for(const x of[-.15,.15])for(const z of[-.25,.13])dot(body,dark,[x,.048,z],[.058,.043,.067]);
  oval(body,warm,[0,.36,.23],[.145,.177,.155]);dot(body,'#dda391',[0,.313,.355],[.118,.088,.11]);
  for(const s of[-1,1]){const ear=part(body,small(),warm,[s*.074,.516,.174],[.033,.069,.034]);ear.rotation.z=-s*.25;dot(body,C.ink,[s*.113,.393,.301],[.013,.019,.012]);}
  curve(body,dark,[[0,.501,.16],[0,.418,.066],[0,.355,-.04]],.036,true,6);
  curve(body,dark,[[0,.29,-.326],[.035,.21,-.40],[.06,.14,-.39]],.029,true,5);
  dot(body,C.red,[0,.372,-.085],[.15,.042,.17]);
}
function tianCe(body,weapon,mounted){
  const rider=new THREE.Group(),arm=new THREE.Group();body.add(rider);weapon.add(arm);
  if(mounted){pony(body);rider.position.set(0,.36,-.085);rider.scale.setScalar(.82);arm.position.copy(rider.position);arm.scale.setScalar(.82);}
  wolf(rider);
  const spear=new THREE.Group();arm.add(spear);spear.position.set(.322,.22,.105);spear.rotation.z=-.18;spear.rotation.x=.14;
  tube(spear,'#798591',[0,.19,0],.025,.82);
  const point=geometry('spear',()=>new THREE.ConeGeometry(.055,.18,4));part(spear,point,C.silver,[0,.684,0],[1,1,.60]);
  const tuft=oval(spear,C.red,[.027,.544,-.008],[.052,.078,.027]);tuft.rotation.z=-.30;
}

// An original mochi silhouette for the encounter: a white fringe, a dark
// robe with red lapels and one long sword carry the identity at phone size.
function cenShang(body,weapon){
  mochi(body,'#41434e',{keen:true});
  patch(body,'#e6ddd7',{width:.237,center:.399,height:.158,offset:.014});
  oval(body,'#e4e8ed',[0,.594,-.043],[.291,.112,.233]);
  for(const [x,y,z,r,h,angle] of [[-.18,.571,.124,.071,.171,-.4],[.014,.591,.166,.078,.152,.34],[.184,.561,.117,.073,.198,.3]]){
    const lock=tube(body,'#eff0ee',[x,y,z],r,h,.06);lock.rotation.z=angle;lock.rotation.x=.12;
  }
  for(const side of[-1,1]){
    const sleeve=oval(body,'#3d414b',[side*.307,.239,-.023],[.073,.142,.103]);sleeve.rotation.z=side*.24;
    const lapel=roundedPanel(body,'#a95765',.075,.205,.022,[side*.087,.257,.259]);lapel.rotation.z=-side*.39;
    curve(body,'#b45d6b',[[side*.298,.324,-.07],[side*.346,.23,-.08],[side*.296,.115,-.05]],.011,false,6);
  }
  curve(body,'#a35364',[[0,.595,-.218],[.02,.475,-.28],[.085,.368,-.306]],.022,true,7);
  dot(body,'#d1b493',[0,.16,.268],[.036,.025,.015]);
  const blade=sword(weapon,{grip:'#473643'});blade.position.set(.353,.185,.105);blade.rotation.z=-.28;blade.scale.y=1.38;
  const tassel=curve(weapon,'#ba6171',[[.333,.171,.103],[.392,.124,.11],[.421,.078,.16]],.012,true,6);
  tassel.name='sword-tassel';
}

/** Static parts are merged by material. Outline geometry shares the same
 * silhouette and is extruded slightly farther for legibility on a phone.
 */
function bakeGroup(group){
  group.updateMatrixWorld(true);
  const inverse=group.matrixWorld.clone().invert(),buckets=new Map(),outline=[];
  group.traverse(mesh=>{
    if(!mesh.isMesh)return;
    const transform=inverse.clone().multiply(mesh.matrixWorld),normalMatrix=new THREE.Matrix3().getNormalMatrix(transform);
    const g=mesh.geometry.index?mesh.geometry.toNonIndexed():mesh.geometry;
    const positions=g.getAttribute('position'),normals=g.getAttribute('normal');
    const bucket=buckets.get(mesh.material)||{positions:[],normals:[]};buckets.set(mesh.material,bucket);
    const p=new THREE.Vector3(),n=new THREE.Vector3();
    for(let i=0;i<positions.count;i++){
      p.fromBufferAttribute(positions,i).applyMatrix4(transform);n.fromBufferAttribute(normals,i).applyNormalMatrix(normalMatrix);
      bucket.positions.push(p.x,p.y,p.z);bucket.normals.push(n.x,n.y,n.z);
      if(mesh.userData.ink)outline.push(p.x+n.x*.0105,p.y+n.y*.0105,p.z+n.z*.0105);
    }
    if(g!==mesh.geometry)g.dispose();
  });
  group.clear();
  for(const [mat,data]of buckets){
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(data.positions,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(data.normals,3));g.computeBoundingSphere();
    const mesh=new THREE.Mesh(g,mat);mesh.castShadow=true;mesh.receiveShadow=true;group.add(mesh);
  }
  if(outline.length){
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(outline,3));g.computeBoundingSphere();
    const mesh=new THREE.Mesh(g,inkMaterial);mesh.userData.isOutline=true;group.add(mesh);
  }
}
const ROLE_ALIAS={vanguard:'aoxue',mage:'zixia',healer:'lijing',guard:'yijin'};
function buildTemplate(role,mounted){
  const root=new THREE.Group(),pose=new THREE.Group(),facing=new THREE.Group(),body=new THREE.Group(),weapon=new THREE.Group();
  root.name='sect-figurine';pose.name='figurine-pose';weapon.name='sect-weapon';body.name='sect-body';
  root.add(pose);pose.add(facing);facing.add(body,weapon);facing.rotation.y=Math.PI/2;pose.position.y=.08;pose.scale.setScalar(1);
  if(role==='aoxue')tianCe(body,weapon,mounted);
  else if(role==='zixia'||role==='taixu')pureYang(body,weapon,role);
  else if(role==='huajian'||role==='lijing')wanHua(body,weapon,role==='lijing');
  else if(role==='bingxin'||role==='yunchang')qiXiu(body,weapon,role==='yunchang');
  else if(role==='censhang'){cenShang(body,weapon);pose.scale.setScalar(1.12);}
  else shaoLin(body,weapon);
  bakeGroup(body);bakeGroup(weapon);return root;
}

/** Models face +X. Pose and weapon groups are instance-local; immutable mesh
 * geometry and materials are shared. Do not dispose those per individual unit.
 */
export function createSectFigurine(roleId,{side='player',mounted=false}={}){
  const alias=ROLE_ALIAS[roleId]||roleId,role=SECT_VISUALS[alias]?alias:'yijin';
  const horse=role==='aoxue'&&mounted,key=role+':'+(horse?'horse':'foot');
  if(!templates.has(key))templates.set(key,buildTemplate(role,horse));
  const root=templates.get(key).clone(true);
  root.userData.pose=root.getObjectByName('figurine-pose');root.userData.weapon=root.getObjectByName('sect-weapon');
  root.userData.roleId=roleId;root.userData.sect=SECT_VISUALS[role].sect;root.userData.side=side;root.userData.mounted=horse;
  root.userData.bodyStyle='mochi';
  root.userData.height=Math.ceil(new THREE.Box3().setFromObject(root).max.y*1000)/1000;return root;
}

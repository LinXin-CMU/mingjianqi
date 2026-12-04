import * as THREE from './vendor/three.module.js';
import { createSectFigurine } from './sect-figurines.js';
import { CanvasToonRenderer } from './canvas-toon-renderer.js';
import { createArenaVfx } from './arena-vfx.js';
import { BOARD } from './clock-engine.js';
import { DEFAULT_VIEW, normalizeView, fitArenaCamera, boardWorld as toBoardWorld, projectArenaPoint, pickArenaCell } from './arena-view.js';

const PALETTE = { player: 0x218d81, enemy: 0xcf7357, gold: 0xe4b75e, ink: 0x233d4b,
  zixia: 0x71c6de, taixu: 0x82afdf, aoxue: 0xe47c65, huajian: 0xa87bcd,
  lijing: 0x8acbaf, bingxin: 0xed9ec4, yunchang: 0xf3bfce, yijin: 0xeac676, censhang: 0xc46977 };
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const ease = t => 1 - Math.pow(1 - t, 3);
const safeStorage = { get() { try { return JSON.parse(localStorage.getItem('mingjian-camera-v1') || 'null'); } catch { return null; } }, set(v) { try { localStorage.setItem('mingjian-camera-v1', JSON.stringify(v)); } catch { /* Camera remains usable without storage. */ } } };

// Keep status strips close to their own head, even when the board is crowded.
// The CSS fallback supplies only head anchors; the scene also protects its labels.
export function positionStatusIcons(shell, anchors, protectedRects = []) {
  const elements = new Map([...shell.querySelectorAll('[data-status-unit]')].map(el => [el.dataset.statusUnit, el]));
  const placed = [], width = shell.clientWidth, height = shell.clientHeight;
  if (!width || !height) return;
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(Math.max(lo,hi), n));
  const overlapArea = (a,b) => Math.max(0,Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)+3) * Math.max(0,Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y)+3);
  const keepOut = protectedRects.length ? protectedRects : anchors.map(a => ({x:a.x-13,y:a.y-1,w:26,h:30}));
  for (const anchor of [...anchors].sort((a,b) => a.y-b.y || a.x-b.x)) {
    const element = elements.get(anchor.id); if (!element) continue;
    const w = element.offsetWidth, h = element.offsetHeight;
    if (!w || !h) continue;
    const idealX = anchor.x-w/2, x = clamp(idealX, 2, width-w-2), bottom = anchor.y-5;
    const y = clamp(bottom-h,2,height-h-2);
    const shift = 40;
    const xs = [...new Set([0,-shift/2,shift/2,-shift,shift].map(dx=>clamp(idealX+dx,2,width-w-2)))];
    const ys = [...new Set([y,y-(h+9)/2,y-h-9].map(yy=>clamp(yy,2,height-h-2)))];
    const candidates = xs.flatMap(xx=>ys.map(yy=>({x:xx,y:yy,w,h})));
    const score = b => placed.reduce((sum,p)=>sum+overlapArea(b,p)*120,0)
      + keepOut.reduce((sum,p)=>sum+overlapArea(b,p)*18,0)
      + Math.abs(b.x-x) + Math.abs(b.y-y)*1.3;
    const box = candidates.reduce((best,b)=>score(b)<score(best) ? b : best);
    Object.assign(element.style,{left:box.x+'px',top:box.y+'px'});
    const pinX = clamp(anchor.x-box.x,3,w-3), pinY = clamp(anchor.y-box.y,0,h);
    const dx = anchor.x-box.x-pinX, dy = anchor.y-box.y-pinY-2, tail = Math.hypot(dx,dy);
    element.style.setProperty('--status-tail', tail>8 && tail<=16 ? tail+'px' : '0px');
    element.style.setProperty('--status-pin-x', pinX+'px');
    element.style.setProperty('--status-pin-y', pinY+'px');
    element.style.setProperty('--status-angle', (-Math.atan2(dx,dy))+'rad');
    placed.push(box);
  }
}

// Rendering is presentation only. All legal moves, fields and targets are supplied
// by the unchanged deterministic engine through renderBoard's actual cell states.
export function createArenaScene({ board, shell, onCell, getSpeed = () => 1, onViewChange = () => {} }) {
  let renderer;
  let arenaBoard = BOARD;
  let boardKey = JSON.stringify(BOARD);
  const boardWorld = (point, elevation = 0) => toBoardWorld(point, elevation, arenaBoard);
  try {
    renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
  } catch {
    renderer = new CanvasToonRenderer();
  }
  const canvas = renderer.domElement;
  canvas.className = 'arena-canvas'; canvas.setAttribute('aria-label', '名剑棋三维棋盘');
  canvas.setAttribute('aria-hidden', 'true'); canvas.dataset.renderer = renderer.isSoftwareRenderer ? 'canvas-toon' : 'webgl-toon';
  shell.prepend(canvas); shell.classList.add('scene-active');
  renderer.setClearColor(0x000000, 0); renderer.setPixelRatio(renderer.isSoftwareRenderer ? 1 : Math.min(devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene(), camera = new THREE.OrthographicCamera(-6, 6, 5, -5, .1, 60);
  const world = new THREE.Group(), highlights = new THREE.Group(), figures = new THREE.Group(), effects = new THREE.Group();
  scene.add(world, highlights, figures, effects);
  scene.add(new THREE.HemisphereLight(0xeaf3ff, 0x899384, 1.55));
  const sun = new THREE.DirectionalLight(0xfff7e7, 2.1);
  sun.position.set(-3.5, 8, 5); sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 6, bottom: -6, near: .5, far: 30 });
  sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -.0014; sun.shadow.normalBias = .035;
  scene.add(sun);
  const gradient = new THREE.DataTexture(new Uint8Array([92, 164, 226, 255]), 4, 1, THREE.RedFormat);
  gradient.minFilter = gradient.magFilter = THREE.NearestFilter; gradient.needsUpdate = true;
  const materials = new Map();
  function toon(color) {
    if (!materials.has(color)) materials.set(color, new THREE.MeshToonMaterial({ color, gradientMap: gradient }));
    return materials.get(color);
  }
  function basic(color, opacity = 1) { return new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity === 1, side: THREE.DoubleSide }); }
  function block(parent, width, height, depth, color, x = 0, y = 0, z = 0) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), toon(color));
    mesh.position.set(x, y, z); mesh.receiveShadow = true; mesh.castShadow = height > .15;
    parent.add(mesh); return mesh;
  }
  function disk(parent, radius, color, x, y, z, opacity = 1, inner = 0) {
    const geometry = inner ? new THREE.RingGeometry(inner, radius, 40) : new THREE.CircleGeometry(radius, 32);
    const mesh = new THREE.Mesh(geometry, basic(color, opacity));
    mesh.rotation.x = -Math.PI / 2; mesh.position.set(x, y, z); parent.add(mesh); return mesh;
  }
  function strip(parent, a, b, color, width = .025, opacity = 1) {
    const delta = b.clone().sub(a), length = delta.length();
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, .012, length), basic(color, opacity));
    mesh.position.copy(a).add(b).multiplyScalar(.5); mesh.rotation.y = Math.atan2(delta.x, delta.z);
    parent.add(mesh); return mesh;
  }
  function clearOwned(group) {
    for (const child of [...group.children]) {
      child.traverse(node => { node.geometry?.dispose(); if (node.material && ![...materials.values()].includes(node.material)) node.material.dispose?.(); });
      group.remove(child);
    }
  }

  // Rebuild the physical table when the mode supplies a different battlefield.
  // The coordinate origin, rim, obstacles and picking all share arenaBoard.
  function buildTable() {
    clearOwned(world);
    const { width, height, pillars } = arenaBoard;
    block(world, width + .7, .22, height + .7, 0x6a8186, 0, -.29);
    block(world, width + .58, .14, height + .58, 0xc1ccca, 0, -.13);
    block(world, width + .25, .06, height + .25, 0x71898c, 0, -.045);
    const stoneColors = [0xcdd5cf, 0xd6ddd6, 0xd4dcd6, 0xcbd5d1, 0xd9dfd8];
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const at = boardWorld({ x, y });
      const stone = block(world, .966, .045, .966, stoneColors[(x * 7 + y * 3) % stoneColors.length], at.x, -.018, at.z);
      stone.castShadow = false;
    }
    for (const x of [-width / 2 - .2, width / 2 + .2]) for (const z of [-height / 2 - .2, height / 2 + .2]) {
      disk(world, .10, 0xc6b783, x, -.011, z); disk(world, .045, 0x718084, x, -.009, z);
    }
    for (const point of pillars) {
      const p = boardWorld(point);
      block(world, .91, .09, .91, 0x9baeb0, p.x, .04, p.z);
      block(world, .68, .09, .68, 0xd7e0da, p.x, .12, p.z);
      block(world, .51, .58, .51, 0xa4b6b6, p.x, .445, p.z);
      block(world, .59, .07, .59, 0x718e92, p.x, .74, p.z);
      block(world, .69, .09, .69, 0xdce3da, p.x, .82, p.z);
      block(world, .4, .04, .4, 0xb4c8c6, p.x, .88, p.z);
      for (const side of [-1, 1]) block(world, .045, .28, .012, 0xcbd8d1, p.x + side * .13, .46, p.z + .263);
    }
  }
  buildTable();

  const models = new Map(), animations = new Set(), reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let size = { width: 1, height: 1 }, view = normalizeView(safeStorage.get() || DEFAULT_VIEW);
  let state = null, requestedFrame = 0, disposed = false, contextLost = false, generation = 0;
  let cells = [], suppressClickUntil = 0;
  const canvasRect = () => canvas.getBoundingClientRect();

  function markView() {
    board.dataset.cameraAngle = Math.round(view.angle); board.dataset.cameraTilt = Math.round(view.tilt);
    const angle = document.getElementById('camera-angle'), tilt = document.getElementById('camera-tilt');
    if (angle) angle.value = Math.round(view.angle); if (tilt) tilt.value = Math.round(view.tilt);
    document.querySelectorAll('[data-camera-preset]').forEach(button => {
      const name = button.dataset.cameraPreset;
      const selected = name === 'default' ? Math.abs(view.angle - 28) < 1 && Math.abs(view.tilt - 48) < 1 : name === 'top' ? view.tilt === 78 && view.angle === 0 : view.angle === 208 && view.tilt === 48;
      button.classList.toggle('selected', selected); button.setAttribute('aria-pressed', String(selected));
    });
  }
  function setView(next, persist = true) {
    view = normalizeView({ ...view, ...next }); fitArenaCamera(camera, size.width, size.height, view, arenaBoard);
    markView(); if (persist) safeStorage.set(view); invalidate(); onViewChange();
  }
  function resize() {
    const r = shell.getBoundingClientRect();
    size = { width: Math.max(1, r.width), height: Math.max(1, r.height) };
    renderer.setSize(size.width, size.height, false); fitArenaCamera(camera, size.width, size.height, view, arenaBoard); invalidate();
  }
  function project(point, elevation = 0) { return projectArenaPoint(camera, point, size.width, size.height, elevation, arenaBoard); }
  function updateDOM() {
    const statusAnchors = [], statusKeepOut = [], statusLabels = [];
    for (const cell of cells) {
      const x = +cell.dataset.x, y = +cell.dataset.y;
      const corners = [[x-.5,y-.5],[x+.5,y-.5],[x+.5,y+.5],[x-.5,y+.5]].map(([xx,yy]) => project({x:xx,y:yy}));
      const left = Math.min(...corners.map(p=>p.x)), top = Math.min(...corners.map(p=>p.y));
      const width = Math.max(...corners.map(p=>p.x)) - left, height = Math.max(...corners.map(p=>p.y)) - top;
      Object.assign(cell.style, { left: left+'px', top: top+'px', width: width+'px', height: height+'px' });
      const pawn = cell.querySelector('.pawn'), target = cell.querySelector('.target-preview');
      let foot = project({x,y}, .09), head = project({x,y}, 1.32);
      if (pawn) {
        const model = models.get(pawn.dataset.unitId);
        if (model) { foot = project(model.root.position.clone().add(v3(0,.09,0))); head = project(model.root.position.clone().add(v3(0,(model.figure.userData.height || 1.15)+.06,0))); }
        const projectedScale = size.width / (camera.right - camera.left);
        const pw = Math.max(25, Math.min(54, projectedScale * .76));
        const ph = Math.max(24, foot.y - head.y + 4);
        Object.assign(pawn.style, { left: (foot.x-left-pw/2)+'px', top: (foot.y-top-ph)+'px', width: pw+'px', height: ph+'px' });
        statusAnchors.push({id:pawn.dataset.unitId,x:head.x,y:head.y});
        statusKeepOut.push({x:Math.min(head.x,foot.x)-pw/2,y:head.y-2,w:pw+Math.abs(head.x-foot.x),h:Math.max(24,foot.y-head.y+4)});
        statusLabels.push(...pawn.querySelectorAll('.pawn-name,.pawn-hpbar,.pawn-health-number'));
        cell.style.zIndex = String(5 + Math.round(foot.y));
      } else cell.style.zIndex = '1';
      if (target) {
        Object.assign(target.style, { left: (head.x-left)+'px', top: (head.y-top-9)+'px' });
        statusLabels.push(target);
      }
    }
    // Read label rectangles after all projection writes, so they share one layout.
    const shellRect = shell.getBoundingClientRect();
    for (const label of statusLabels) {
      const r = label.getBoundingClientRect();
      if (r.width && r.height) statusKeepOut.push({x:r.left-shellRect.left,y:r.top-shellRect.top,w:r.width,h:r.height});
    }
    positionStatusIcons(shell,statusAnchors,statusKeepOut);
  }
  function draw(now) {
    requestedFrame = 0; if (disposed || contextLost) return;
    for (const job of [...animations]) {
      const t = Math.min(1, (now - job.start) / job.duration);
      job.frame(t);
      if (t >= 1) { animations.delete(job); job.finish(); }
    }
    updateDOM(); renderer.render(scene, camera);
    if (animations.size) invalidate();
  }
  function invalidate() { if (!requestedFrame && !disposed && !contextLost) requestedFrame = requestAnimationFrame(draw); }
  function animate(duration, frame, cleanup = () => {}) {
    if (disposed || contextLost) { cleanup(); return Promise.resolve(); }
    return new Promise(resolve => {
      const finish = () => { cleanup(); resolve(); };
      const job = { duration: Math.max(40, (reduced.matches ? Math.min(120,duration) : duration) / Math.max(.25, getSpeed())), start: performance.now(), frame, finish };
      animations.add(job); invalidate();
    });
  }
  const vfx = createArenaVfx({ parent: effects, animate, reduced: () => reduced.matches, getBoard: () => arenaBoard });
  function cancel() {
    generation++;
    for (const job of [...animations]) { animations.delete(job); job.finish(); }
    vfx.cancel();
    clearOwned(effects);
    for (const model of models.values()) {
      model.root.position.copy(boardWorld(model.unit)); model.root.rotation.y = model.unit.side === 'enemy' ? Math.PI : 0;
      model.figure.userData.pose?.rotation.set(0,0,0);
    }
    invalidate();
  }

  function bandGeometry(field, inner, outer, elevation) {
    const center=boardWorld(field), vertices=[], segments=96;
    // Clip only the drawing at the board edge. The combat engine continues
    // to decide the effective tiles; this rounded outline never does hit tests.
    function clip(polygon) {
      for(const [axis,edge,sign] of [[0,-arenaBoard.width/2,1],[0,arenaBoard.width/2,-1],[1,-arenaBoard.height/2,1],[1,arenaBoard.height/2,-1]]) {
        const output=[];if(!polygon.length)break;
        let a=polygon.at(-1), aInside=(a[axis]-edge)*sign>=0;
        for(const b of polygon) {
          const bInside=(b[axis]-edge)*sign>=0;
          if(aInside!==bInside){const t=(edge-a[axis])/(b[axis]-a[axis]);output.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]);}
          if(bInside)output.push(b);
          a=b;aInside=bInside;
        }
        polygon=output;
      }
      return polygon;
    }
    const point=(angle,r)=>[center.x+Math.cos(angle)*r,center.z+Math.sin(angle)*r];
    for(let i=0;i<segments;i++) {
      const a=i/segments*Math.PI*2,b=(i+1)/segments*Math.PI*2;
      const polygon=clip(inner>0?[point(a,outer),point(b,outer),point(b,inner),point(a,inner)]:[[center.x,center.z],point(a,outer),point(b,outer)]);
      for(let j=1;j<polygon.length-1;j++)for(const p of [polygon[0],polygon[j],polygon[j+1]])vertices.push(p[0],elevation,p[1]);
    }
    if(!vertices.length)return;
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
    return geometry;
  }
  function fieldBand(field, inner, outer, elevation, color, opacity, parent=highlights) {
    const geometry=bandGeometry(field,inner,outer,elevation);if(!geometry)return null;
    const band=new THREE.Mesh(geometry,basic(color,opacity));parent.add(band);return band;
  }
  function fieldOutline(field, preview = false) {
    const color = preview ? PALETTE.gold : field.side === 'player' ? 0x288d9a : 0xb16791;
    const radius=field.radius+.5, scale=size.width/(camera.right-camera.left);
    const shadow=Math.max(.065,3/scale), line=Math.max(preview?.035:.027,1.6/scale);
    fieldBand(field,0,radius,.018,color,preview?.13:.09);
    fieldBand(field,radius-shadow/2,radius+shadow/2,.035,0x214957,.28);
    fieldBand(field,radius-line/2,radius+line/2,.049,color,.95);
    const center = boardWorld(field,.052);
    disk(highlights,.21,color,center.x,center.y,center.z,.7,.185);
    // Small yin-yang cores keep overlapping circles' centers readable.
    disk(highlights,.065,color,center.x-.07,center.y+.001,center.z,.8);
    disk(highlights,.065,0xf0f3dc,center.x+.07,center.y+.002,center.z,.8);
  }
  function cornerMark(point, color, radius = .30, opacity = .9) {
    const width = Math.max(.027,1.15/(size.width/(camera.right-camera.left)));
    for (const [sx,sz] of [[-1,-1],[-1,1],[1,-1],[1,1]]) {
      const at = boardWorld(point,.071).add(v3(sx*radius,0,sz*radius));
      strip(highlights,at,at.clone().add(v3(-sx*.11,0,0)),color,width,opacity);
      strip(highlights,at,at.clone().add(v3(0,0,-sz*.11)),color,width,opacity);
    }
  }
  function validTelegraphCells(points = []) {
    const unique = new Map();
    for (const p of points) if (Number.isInteger(p?.x) && Number.isInteger(p?.y) && p.x >= 0 && p.x < arenaBoard.width && p.y >= 0 && p.y < arenaBoard.height
      && !arenaBoard.pillars.some(block => block.x === p.x && block.y === p.y)) unique.set(p.x + ',' + p.y, p);
    return [...unique.values()];
  }
  function telegraphTiles(parent, points, safe = false, flash = false) {
    const tiles = validTelegraphCells(points), occupied = new Set(tiles.map(p => p.x + ',' + p.y));
    const color = safe ? 0x29b7a0 : flash ? 0xffae65 : 0xd55c43;
    const fill = basic(color,flash ? .36 : safe ? .16 : .12);
    const edge = basic(safe ? 0x237c75 : 0xa94237,flash ? .96 : .88);
    const plane = new THREE.PlaneGeometry(.94,.94), border = new THREE.BoxGeometry(.94,.01,.035);
    for (const p of tiles) {
      const center=boardWorld(p), tile=new THREE.Mesh(plane,fill);
      // Auras have their own thin circular border at .049. Fill stays below
      // that border; the warning perimeter stays outside movement corners.
      tile.rotation.x=-Math.PI/2;tile.position.copy(center);tile.position.y=flash?.081:.014;parent.add(tile);
      for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]) if(!occupied.has((p.x+dx)+','+(p.y+dy))){
        const line=new THREE.Mesh(border,edge);line.position.copy(center).add(v3(dx*.47,flash?.085:.059,dy*.47));
        if(dx)line.rotation.y=Math.PI/2;parent.add(line);
      }
      // Pattern distinguishes danger from a friendly field without relying on
      // colour alone. Safe areas use a small central diamond instead.
      if(safe){
        const diamond=new THREE.Mesh(new THREE.RingGeometry(.078,.103,4),edge);diamond.rotation.set(-Math.PI/2,0,Math.PI/4);diamond.position.copy(center).add(v3(0,.061,0));parent.add(diamond);
      }else{
        strip(parent,center.clone().add(v3(-.19,.033,-.16)),center.clone().add(v3(.19,.033,.16)),color,.025,.42);
      }
    }
    if(!tiles.length){plane.dispose();border.dispose();fill.dispose();edge.dispose();}
    return tiles;
  }
  function futureTelegraph(followup) {
    if(!followup?.safeCells?.length)return;
    const tiles=validTelegraphCells(followup.safeCells), occupied=new Set(tiles.map(p=>p.x+','+p.y));
    const line=Math.max(.04,1.7/(size.width/(camera.right-camera.left)));
    // Only the future area's dashed perimeter is shown. Its interior keeps
    // current danger, movement and friendly fields fully readable.
    for(const p of tiles) for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      if(occupied.has((p.x+dx)+','+(p.y+dy)))continue;
      const center=boardWorld(p,.092).add(v3(dx*.48,0,dy*.48));
      for(const offset of [-.29,.29]) {
        const a=center.clone().add(v3(dx?0:offset-.12,0,dx?offset-.12:0));
        const b=center.clone().add(v3(dx?0:offset+.12,0,dx?offset+.12:0));
        strip(highlights,a,b,0x244f5a,line*1.8,.3);
        strip(highlights,a.clone().add(v3(0,.008,0)),b.clone().add(v3(0,.008,0)),0x83b9b5,line,.94);
      }
    }
    if(followup.center) {
      const center=boardWorld(followup.center,.105);
      for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
        const tip=center.clone().add(v3(dx*.12,0,dy*.12));
        for(const side of [-1,1]) strip(highlights,tip,center.clone().add(v3(dx*.29+(dy?side*.09:0),0,dy*.29+(dx?side*.09:0))),0x508e92,line,.85);
      }
    }
  }
  function drawTelegraph(cast) {
    if(!cast)return;
    const safe = new Set((cast.safeCells || []).map(p => p.x + ',' + p.y));
    telegraphTiles(highlights,(cast.cells || []).filter(p => !safe.has(p.x + ',' + p.y)));
    telegraphTiles(highlights,cast.safeCells || [],true);
    const markerPoints = cast.kind === 'ground' && cast.centers?.length
      ? cast.centers
      : (cast.targetIds || []).map(id => state.units.find(unit => unit.id === id && unit.hp > 0)).filter(Boolean);
    if(cast.kind === 'spread' && cast.radius > 0) {
      const scale=size.width/(camera.right-camera.left), line=Math.max(.035,1.7/scale);
      for(const target of markerPoints) {
        // The circle shows the center-distance threshold; tinted tiles show
        // which discrete positions are inside it. Borders alone may overlap.
        fieldBand(target,Math.max(0,cast.radius-line),cast.radius+line,.073,0x753e3a,.4);
        fieldBand(target,Math.max(0,cast.radius-line/2),cast.radius+line/2,.078,0xe36b50,.94);
      }
    }
    for(const target of markerPoints){
      const p=boardWorld(target),color=cast.kind==='stack'?0xe9b946:0xd9604e;
      disk(highlights,.43,color,p.x,.096,p.z,.94,.395);
      for(const angle of [-Math.PI/2,Math.PI/6,Math.PI*5/6]){
        const center=p.clone().add(v3(Math.cos(angle)*.44,.099,Math.sin(angle)*.44));
        strip(highlights,center,center.clone().add(v3(-Math.cos(angle)*.11,0,-Math.sin(angle)*.11)),color,.045,.94);
      }
    }
    futureTelegraph(cast.followup);
  }
  function sync(next) {
    state = next;
    if (contextLost || disposed) return;
    const nextBoard = next.board || BOARD;
    const nextBoardKey = JSON.stringify(nextBoard);
    if (nextBoardKey !== boardKey) {
      cancel();
      arenaBoard = { width: nextBoard.width, height: nextBoard.height, pillars: nextBoard.pillars || [] };
      boardKey = nextBoardKey;
      buildTable();
      fitArenaCamera(camera, size.width, size.height, view, arenaBoard);
    }
    cells = [...board.querySelectorAll('.cell')];
    clearOwned(highlights);
    for (const field of state.fields || []) fieldOutline(field);
    if (state.previewField) fieldOutline(state.previewField,true);
    drawTelegraph(state.pveTelegraph);
    for (const cell of cells) {
      const p = {x:+cell.dataset.x,y:+cell.dataset.y}, w = boardWorld(p,.069), c = cell.classList;
      if (c.contains('reachable') || c.contains('ground-target')) {
        const color = c.contains('retreat-target') ? 0x3f8ba2 : 0x258976;
        cornerMark(p,color,.30,.8); disk(highlights,.042,color,w.x,w.y,w.z,.85);
      }
      if (c.contains('targetable')) cornerMark(p, cell.querySelector('.pawn.enemy') ? PALETTE.enemy : PALETTE.player,.43);
      if (c.contains('push-path')) disk(highlights,.06,PALETTE.gold,w.x,w.y,w.z,.85);
      if (c.contains('push-destination') || c.contains('pending') || c.contains('selected-target')) cornerMark(p,0xc38a29,.38);
      if (c.contains('tutorial-cell')) {
        const tile = new THREE.Mesh(new THREE.PlaneGeometry(.88,.88),basic(0xf5c65e,.78));
        tile.rotation.x = -Math.PI / 2; tile.position.set(w.x,.103,w.z); highlights.add(tile);
        cornerMark(p,0xa86b13,.46,1);
        disk(highlights,.24,0xffe9ac,w.x,.11,w.z,.95);
        disk(highlights,.30,0x9a6517,w.x,.113,w.z,1,.265);
      }
    }
    const visible = new Set();
    for (const unit of next.units) {
      if (unit.hp <= 0 && !next.dyingIds?.has(unit.id)) continue;
      visible.add(unit.id);
      let model = models.get(unit.id), mounted = !!unit.statuses?.mounted;
      if (!model) {
        const root = new THREE.Group(), base = new THREE.Group(), marker = new THREE.Group();
        const foot = new THREE.Mesh(new THREE.CylinderGeometry(.34,.39,.09,32), toon(0x536873));
        foot.position.y = .045; foot.castShadow = true; foot.receiveShadow = true; base.add(foot);
        disk(base,.34,PALETTE[unit.side],0,.094,0,1,.27);
        root.add(base,marker); figures.add(root);
        model = { root, base, marker, role:null, mounted:null, unit }; models.set(unit.id,model);
      }
      if (model.role !== unit.role || model.mounted !== mounted) {
        if (model.figure) model.root.remove(model.figure);
        model.figure = createSectFigurine(unit.role,{side:unit.side,mounted});
        model.figure.userData.unitId = unit.id; model.root.add(model.figure);
        model.role = unit.role; model.mounted = mounted;
      }
      model.unit = unit; model.root.visible = true;
      model.root.position.copy(boardWorld(unit)); model.root.rotation.y = unit.side === 'enemy' ? Math.PI : 0;
      clearOwned(model.marker);
      if (unit.id === next.selectedId) disk(model.marker,.445,PALETTE.gold,0,.022,0,1,.403);
      if (unit.role === 'censhang') {
        disk(model.marker,.43,0xa74e62,0,.023,0,.90,.398);
        disk(model.marker,.48,0xa74e62,0,.024,0,.45,.464);
      }
      const statuses = unit.statuses || {};
      if (statuses.reflecting || statuses.yushou || statuses.chunni || statuses.fengxiu || statuses.guarded || statuses.ironwall) {
        disk(model.marker,.41,0xf1cf7b,0,.10,0,.85,.385);
      }
      if (statuses.noHeal) {
        strip(model.marker,v3(-.18,.105,-.18),v3(.18,.105,.18),0xc45046,.06);
        strip(model.marker,v3(.18,.105,-.18),v3(-.18,.105,.18),0xc45046,.06);
      }
      if (statuses.shangyang || statuses.lancui) {
        const n = Number(!!statuses.shangyang)+Number(!!statuses.lancui);
        for (let i=0;i<n;i++) { const gem = new THREE.Mesh(new THREE.OctahedronGeometry(.065),basic(0x9d5ec1));gem.position.set(-.32, .28+i*.18,.12);model.marker.add(gem); }
      }
      if (statuses.stunned) for (let i=0;i<3;i++) {
        const star = new THREE.Mesh(new THREE.OctahedronGeometry(.055),basic(PALETTE.gold));
        star.position.set(Math.cos(i*2.1)*.23,(model.figure.userData.height || 1.15)+.10,Math.sin(i*2.1)*.23);model.marker.add(star);
      }
    }
    for (const [id,model] of models) if (!visible.has(id)) model.root.visible = false;
    updateDOM(); invalidate();
  }

  async function move(unit, path = [], {kind = 'move', charging = false} = {}) {
    const model = models.get(unit.id); if (!model || path.length < 2) return;
    const points = [model.root.position.clone(), ...path.map(p=>boardWorld(p))].filter((p,i,a)=>!i || p.distanceTo(a[i-1])>.01);
    if (points.length < 2) return;
    const distances = points.slice(1).map((p,i)=>p.distanceTo(points[i])), length=distances.reduce((a,b)=>a+b,0);
    const initialYaw = model.root.rotation.y, pose = model.figure.userData.pose;
    const soft = model.figure.userData.bodyStyle === 'mochi', restScale = pose?.scale.clone();
    const duration = kind === 'push' ? 360 : kind === 'evade' ? 480 : Math.min(850,300 + length*100);
    const trail = vfx.trail({ actor:unit, kind, charging });
    await animate(duration,t=>{
      let amount = (kind === 'move' ? t : ease(t))*length, index=0;
      while (index<distances.length-1 && amount>distances[index]) amount-=distances[index++];
      const local = distances[index] ? amount/distances[index] : 1;
      model.root.position.copy(points[index]).lerp(points[index+1],local);
      if (kind === 'evade') model.root.position.y = Math.sin(t*Math.PI)*.48;
      else if (kind === 'move') model.root.position.y = Math.abs(Math.sin(t*length*Math.PI*2))*(model.mounted?.07:soft?.10:.035);
      const d = points[index+1].clone().sub(points[index]);
      if (kind !== 'push') model.root.rotation.y = Math.atan2(-d.z,d.x);
      if (pose) {
        pose.rotation.z = (kind==='push' ? -.10 : Math.sin(t*Math.PI*length*2)*(soft?.08:.05));
        if (soft && restScale && kind === 'move') {
          const stretch = (Math.abs(Math.sin(t*length*Math.PI*2))-.3)*.13;
          pose.scale.set(restScale.x*(1-stretch*.5),restScale.y*(1+stretch),restScale.z*(1-stretch*.5));
        }
      }
      trail.update(t,model.root.position);
    },()=>{trail.dispose();model.root.position.copy(points.at(-1));model.root.rotation.y=initialYaw;if(pose){pose.rotation.z=0;pose.scale.copy(restScale);}});
  }
  async function cast({actor,target,skill}) {
    // Mobility is the figurine's own movement, never a projectile travelling
    // ahead of it. The replay follows this announcement with move().
    if (skill?.effect === 'retreat' || ['shared_nieyun','huajian_taiyin'].includes(skill?.skillId || skill?.id)) return;
    const model=models.get(actor.id);if(!model)return;
    const pose=model.figure.userData.pose, weapon=model.figure.userData.weapon;
    const soft=model.figure.userData.bodyStyle==='mochi', restScale=pose?.scale.clone();
    const source=model.root.position.clone().add(v3(0,soft?.48:.72,0)), dest=boardWorld(target||actor,.60);
    const direction=dest.clone().sub(source), distant=direction.length()>.7;
    const big=!!skill.isBurst || ['burst','heavy','firstaid'].includes(skill.motionId||skill.id) || ['detonate','explode'].includes(skill.effect);
    const initialYaw=model.root.rotation.y, poseZ=pose?.rotation.z||0, poseY=pose?.rotation.y||0, weaponZ=weapon?.rotation.z||0;
    if (distant) model.root.rotation.y=Math.atan2(-direction.z,direction.x);
    const isMelee=['aoxue','taixu','yijin','vanguard','guard','censhang'].includes(actor.role);
    const strength=reduced.matches?.12:1;
    await vfx.cast({actor,skill,source,dest,onFrame:t=>{
      const wind = Math.min(1,t/(big?.32:.16)), strike = Math.max(0,Math.min(1,(t-(big?.32:.16))/.5));
      if(pose) {
        pose.rotation.z=poseZ+(t<.3 ? -.16*wind : .19*Math.sin(strike*Math.PI))*strength;
        pose.rotation.y=poseY+(actor.role==='bingxin'||actor.role==='yunchang'?.4: .08)*Math.sin(t*Math.PI)*strength;
        if(soft && restScale){
          const press=(t<.3?Math.sin(t/.3*Math.PI)*.14:-Math.sin(strike*Math.PI)*.09)*strength;
          pose.scale.set(restScale.x*(1+press*.5),restScale.y*(1-press),restScale.z*(1+press*.5));
        }
      }
      if(weapon)weapon.rotation.z=weaponZ+(isMelee?.5:.16)*Math.sin(t*Math.PI*1.8)*strength;
    },onFinish:()=>{if(pose){pose.rotation.z=poseZ;pose.rotation.y=poseY;pose.scale.copy(restScale);}if(weapon)weapon.rotation.z=weaponZ;model.root.rotation.y=initialYaw;}});
  }
  async function hit(detail) {
    const {target,type='damage',amount=0}=detail;
    const model=models.get(target?.id);if(!model)return;
    const pose=model.figure.userData.pose, z=pose?.rotation.z||0;
    const soft=model.figure.userData.bodyStyle==='mochi', restScale=pose?.scale.clone();
    const strength=reduced.matches?.12:1;
    await vfx.hit({...detail,skill:detail.skill||{id:detail.skillId},position:model.root.position.clone(),onFrame:t=>{
      if(pose && type!=='heal' && type!=='status' && type!=='guard')pose.rotation.z=z-Math.sin(t*Math.PI)*(type==='death'?.6:type==='dot'?.07:amount>=40?.22:.14)*strength;
      if(pose && soft && restScale && type==='damage'){
        const press=Math.sin(t*Math.PI)*(amount>=40?.19:.13)*strength;
        pose.scale.set(restScale.x*(1+press*.5),restScale.y*(1-press),restScale.z*(1+press*.5));
      }
      if(type==='death')model.figure.scale.setScalar(1-t*.28*strength);
    },onFinish:()=>{if(pose){pose.rotation.z=z;pose.scale.copy(restScale);}model.figure.scale.setScalar(1);}});
  }
  const field = detail => vfx.field(detail);
  async function telegraph({cast,action='warn'}={}) {
    if(!cast || disposed || contextLost)return;
    const flash=new THREE.Group();effects.add(flash);
    const pulsing=action==='pulse' && cast.center && cast.pulse;
    const points=validTelegraphCells(pulsing ? cast.cells || [] : cast.cells?.length ? cast.cells : cast.safeCells || []);
    telegraphTiles(flash,points,cast.kind==='stack',action==='resolve'||pulsing);
    const opacity=[];flash.traverse(node=>{if(node.material)opacity.push({material:node.material,start:node.material.opacity});});
    const inner=Math.max(0,Number(cast.pulse?.innerRadius)||0),outer=Math.max(inner+.1,Number(cast.pulse?.outerRadius)||inner+1.5);
    const wave=pulsing?fieldBand(cast.center,Math.max(0,inner-.055),inner+.055,.12,0xffd19a,.98,flash):null;
    const wake=pulsing?fieldBand(cast.center,Math.max(0,inner-.28),inner,.10,0xe98763,.18,flash):null;
    const duration=pulsing?380:action==='resolve'?650:360;
    await animate(duration,t=>{
      const amount=pulsing?.2+Math.sin(Math.PI*t)*.65:action==='resolve'?(1-t)*(.65+.35*Math.sin(Math.PI*t)):Math.sin(Math.PI*t)*.65;
      for(const item of opacity)item.material.opacity=item.start*amount;
      if(action==='resolve')flash.position.y=Math.sin(Math.PI*t)*.07;
      if(pulsing){
        // These arcs are clipped to the same board rim as aura outlines.
        // The tile band remains the authoritative hit footprint underneath.
        const radius=inner+(outer-inner)*t;
        for(const [mesh,width,height] of [[wave,.11,.12],[wake,.28,.10]]){
          if(!mesh)continue;
          const geometry=bandGeometry(cast.center,Math.max(0,radius-width),radius,height);
          if(geometry){mesh.geometry.dispose();mesh.geometry=geometry;mesh.visible=true;}else mesh.visible=false;
        }
      }
    },()=>{clearOwned(flash);effects.remove(flash);});
  }

  const raycaster=new THREE.Raycaster();
  function pick(clientX,clientY) {
    const r=canvasRect(), px=clientX-r.left,py=clientY-r.top;
    scene.updateMatrixWorld(true);
    raycaster.setFromCamera(new THREE.Vector2(px/r.width*2-1,1-py/r.height*2),camera);
    const roots=[...models.values()].filter(m=>m.root.visible).map(m=>m.figure);
    const hits=raycaster.intersectObjects(roots,true);
    for(const hit of hits) {
      let object=hit.object;while(object&&!object.userData.unitId)object=object.parent;
      const model=object&&models.get(object.userData.unitId);
      if(model) return {x:model.unit.x,y:model.unit.y};
    }
    // Health/name labels are projected from their own piece, not from an old
    // unrotated grid. Small touch targets get a modest screen-space allowance.
    const labels=cells.filter(c=>c.querySelector('.pawn')).map(cell=>{
      const pawn=cell.querySelector('.pawn'), name=pawn.querySelector('.pawn-name'), rect=name.getBoundingClientRect();
      const health=pawn.querySelector('.pawn-hpbar').getBoundingClientRect();
      return {cell,left:Math.min(rect.left,health.left)-3,right:Math.max(rect.right,health.right)+4,top:health.top-2,bottom:rect.bottom+3};
    });
    labels.sort((a,b)=>(+b.cell.style.zIndex)-(+a.cell.style.zIndex));
    const label=labels.find(r=>clientX>=r.left&&clientX<=r.right&&clientY>=r.top&&clientY<=r.bottom);
    if(label)return {x:+label.cell.dataset.x,y:+label.cell.dataset.y};
    return pickArenaCell(camera,px,py,r.width,r.height,arenaBoard);
  }
  const pointers=new Map();let gesture=null,sequenceBlocked=false;
  function pointerCenter() {
    const values=[...pointers.values()];
    return {x:values.reduce((n,p)=>n+p.x,0)/values.length,y:values.reduce((n,p)=>n+p.y,0)/values.length};
  }
  function backgroundAt(clientX,clientY) {
    if(pick(clientX,clientY))return false;
    // The decorative rim belongs to the board too. pick() has already set
    // this ray and excluded any raised piece or label beyond the table.
    const ground=raycaster.ray.intersectPlane(new THREE.Plane(v3(0,1,0),0),v3(0,0,0));
    return !ground || Math.abs(ground.x)>arenaBoard.width/2+.35 || Math.abs(ground.z)>arenaBoard.height/2+.35;
  }
  const rebaseGesture = active => ({view:{...view},...pointerCenter(),active});
  canvas.addEventListener('pointerdown',event=>{
    if(!pointers.size){sequenceBlocked=false;suppressClickUntil=0;gesture=null;}
    pointers.set(event.pointerId,{x:event.clientX,y:event.clientY,startX:event.clientX,startY:event.clientY});
    if(event.button===2||pointers.size>1){sequenceBlocked=true;gesture=rebaseGesture(true);}
    else if(event.button===0&&backgroundAt(event.clientX,event.clientY))gesture=rebaseGesture(false);
    canvas.setPointerCapture(event.pointerId);
  });
  function updatePointer(event) {
    const pointer=pointers.get(event.pointerId);if(!pointer)return;
    pointer.x=event.clientX;pointer.y=event.clientY;
    const dragged=Math.hypot(pointer.x-pointer.startX,pointer.y-pointer.startY)>7;
    if(dragged)sequenceBlocked=true;
    // A light tap keeps its original meaning. Once claimed by the camera,
    // the whole pointer sequence stays a drag even if it crosses a piece.
    if(!gesture||(!gesture.active&&!dragged))return;
    gesture.active=true;
    const center=pointerCenter(),dx=center.x-gesture.x,dy=center.y-gesture.y;
    if(Math.abs(dx)+Math.abs(dy)>2)setView({angle:gesture.view.angle-dx*.45,tilt:gesture.view.tilt+dy*.32},false);
  }
  canvas.addEventListener('pointermove',updatePointer);
  function endPointer(event){
    // Normal release is followed by lostpointercapture; don't cancel its tap.
    if(!pointers.has(event.pointerId))return;
    if(event.type==='pointerup')updatePointer(event);
    else sequenceBlocked=true;
    pointers.delete(event.pointerId);
    if(sequenceBlocked){safeStorage.set(view);suppressClickUntil=performance.now()+700;}
    gesture=pointers.size&&gesture?.active?rebaseGesture(true):null;
  }
  function cancelPointers(){
    if(!pointers.size)return;
    const ids=[...pointers.keys()];pointers.clear();gesture=null;sequenceBlocked=true;
    safeStorage.set(view);suppressClickUntil=performance.now()+700;
    for(const id of ids)if(canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);
  }
  const onVisibilityChange=()=>{if(document.hidden)cancelPointers();};
  canvas.addEventListener('pointerup',endPointer);canvas.addEventListener('pointercancel',endPointer);
  canvas.addEventListener('lostpointercapture',endPointer);
  window.addEventListener('blur',cancelPointers);
  document.addEventListener('visibilitychange',onVisibilityChange);
  canvas.addEventListener('contextmenu',event=>event.preventDefault());
  canvas.addEventListener('click',event=>{
    event.stopPropagation();
    if(popover&&!popover.hidden){closeCamera();return;}
    if(sequenceBlocked||pointers.size||performance.now()<suppressClickUntil)return;
    const point=pick(event.clientX,event.clientY);if(point)onCell(point.x,point.y);
  });
  board.addEventListener('keydown',event=>{
    const cell=event.target.closest('.cell');if(!cell)return;
    const directions={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
    const d=directions[event.key];if(!d)return;
    event.preventDefault();board.querySelector('[data-x="'+(+cell.dataset.x+d[0])+'"][data-y="'+(+cell.dataset.y+d[1])+'"]')?.focus();
  });
  const popover=document.getElementById('camera-popover'), cameraButton=document.getElementById('camera-button');
  function closeCamera(){if(popover)popover.hidden=true;cameraButton?.setAttribute('aria-expanded','false');}
  cameraButton?.addEventListener('click',()=>{popover.hidden=!popover.hidden;cameraButton.setAttribute('aria-expanded',String(!popover.hidden));});
  document.querySelectorAll('[data-camera-preset]').forEach(button=>button.addEventListener('click',()=>{
    setView(button.dataset.cameraPreset==='top'?{angle:0,tilt:78}:button.dataset.cameraPreset==='reverse'?{angle:208,tilt:48}:DEFAULT_VIEW);
  }));
  document.getElementById('camera-angle')?.addEventListener('input',event=>setView({angle:+event.target.value}));
  document.getElementById('camera-tilt')?.addEventListener('input',event=>setView({tilt:+event.target.value}));
  document.getElementById('camera-reset')?.addEventListener('click',()=>setView(DEFAULT_VIEW));
  document.addEventListener('click',event=>{if(!event.target.closest('#camera-popover,#camera-button'))closeCamera();});
  document.addEventListener('keydown',event=>{if(event.key==='Escape')closeCamera();});
  canvas.addEventListener('webglcontextlost',event=>{
    event.preventDefault();cancelPointers();contextLost=true;cancel();shell.classList.remove('scene-active');canvas.hidden=true;
    for(const cell of cells){cell.removeAttribute('style');cell.querySelectorAll('.pawn,.target-preview').forEach(el=>el.removeAttribute('style'));}
    if(cameraButton)cameraButton.disabled=true;
    window.dispatchEvent(new Event('resize'));
  });
  canvas.addEventListener('webglcontextrestored',()=>{contextLost=false;canvas.hidden=false;shell.classList.add('scene-active');if(cameraButton)cameraButton.disabled=false;resize();if(state)sync(state);});
  const observer=new ResizeObserver(resize);observer.observe(shell);resize();markView();
  return { get enabled(){return !contextLost&&!disposed;}, software: !!renderer.isSoftwareRenderer, sync,move,cast,hit,field,telegraph,cancel,project,setView,
    dispose(){cancelPointers();window.removeEventListener('blur',cancelPointers);document.removeEventListener('visibilitychange',onVisibilityChange);cancel();vfx.dispose();disposed=true;observer.disconnect();cancelAnimationFrame(requestedFrame);renderer.dispose();canvas.remove();shell.classList.remove('scene-active');} };
}

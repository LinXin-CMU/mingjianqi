import assert from 'node:assert/strict';
import * as THREE from './dist/vendor/three.module.js';
import { DEFAULT_VIEW, normalizeView, fitArenaCamera, boardWorld, projectArenaPoint, pickArenaCell } from './dist/arena-view.js';
import { createSectFigurine, SECT_VISUALS } from './dist/sect-figurines.js';
import { walkPath } from './dist/combat-state.js';

// Pure geometry checks: these also run where a WebGL context is unavailable.
// They exercise the same projection used by both renderers and their input map.
let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('PASS', name); };
const viewports = [[346, 185], [374, 350], [660, 510]];
const angles = [0, 28, 90, 180, 208, 270, 359];
const tilts = [28, 48, 78];
const roles = {
  zixia: ['纯阳', '轻剑'], taixu: ['纯阳', '轻剑'], aoxue: ['天策', '长枪'],
  huajian: ['万花', '笔'], lijing: ['万花', '笔'],
  bingxin: ['七秀', '双剑'], yunchang: ['七秀', '双扇'], yijin: ['少林', '长棍'],
};
const variants = Object.keys(roles).flatMap(role => role === 'aoxue'
  ? [{ role, mounted: false }, { role, mounted: true }]
  : [{ role, mounted: false }]);
const forEachView = fn => {
  const camera = new THREE.OrthographicCamera();
  for (const [width, height] of viewports) for (const angle of angles) for (const tilt of tilts) {
    fitArenaCamera(camera, width, height, { angle, tilt });
    fn({ camera, width, height, angle, tilt });
  }
};
const description = view => `${view.width}×${view.height}, yaw ${view.angle}, tilt ${view.tilt}`;
const transform = group => ({ position: group.position.toArray(), quaternion: group.quaternion.toArray(), scale: group.scale.toArray() });

test('camera settings wrap a full turn, clamp elevation and recover invalid saved values', () => {
  assert.deepEqual(normalizeView(), DEFAULT_VIEW);
  for (const [input, expected] of [
    [{ angle: -332, tilt: 48 }, { angle: 28, tilt: 48 }],
    [{ angle: 748, tilt: 48 }, { angle: 28, tilt: 48 }],
    [{ angle: 360, tilt: 10 }, { angle: 0, tilt: 28 }],
    [{ angle: -90, tilt: 100 }, { angle: 270, tilt: 78 }],
    [{ angle: '208', tilt: '52' }, { angle: 208, tilt: 52 }],
    [{ angle: Infinity, tilt: NaN }, DEFAULT_VIEW],
    [{ angle: 'broken', tilt: -Infinity }, DEFAULT_VIEW],
  ]) assert.deepEqual(normalizeView(Object.freeze(input)), expected);
  assert.deepEqual(boardWorld({ x: 0, y: 0 }).toArray(), [-4, 0, -3]);
  assert.deepEqual(boardWorld({ x: 4, y: 3 }).toArray(), [0, 0, 0]);
  assert.deepEqual(boardWorld({ x: 8, y: 6 }, .7).toArray(), [4, .7, 3]);
});

test('all 63 cells remain selectable at their visible centers and interior corners after rotation', () => {
  forEachView(view => {
    for (let y = 0; y < 7; y++) for (let x = 0; x < 9; x++) {
      for (const [dx, dy] of [[0, 0], [-.37, -.37], [.37, .37]]) {
        const p = projectArenaPoint(view.camera, { x: x + dx, y: y + dy }, view.width, view.height);
        assert.deepEqual(pickArenaCell(view.camera, p.x, p.y, view.width, view.height), { x, y },
          `${description(view)}, cell ${x},${y}, offset ${dx},${dy}`);
      }
    }
  });
  // Verify a meaningful view reversal, not only agreement between two helpers.
  const camera = new THREE.OrthographicCamera();
  fitArenaCamera(camera, 660, 510, { angle: 0, tilt: 48 });
  assert.ok(projectArenaPoint(camera, { x: 0, y: 3 }, 660, 510).x < projectArenaPoint(camera, { x: 8, y: 3 }, 660, 510).x);
  fitArenaCamera(camera, 660, 510, { angle: 180, tilt: 48 });
  assert.ok(projectArenaPoint(camera, { x: 0, y: 3 }, 660, 510).x > projectArenaPoint(camera, { x: 8, y: 3 }, 660, 510).x);
});

test('the tabletop and every actual figurine at the edge fit without clipping on phone and desktop', () => {
  const points = [];
  // Physical platform dimensions, independent of the camera's fitting constants.
  for (const x of [-4.85, 4.85]) for (const z of [-3.85, 3.85]) for (const y of [-.4, 0]) {
    points.push({ point: new THREE.Vector3(x, y, z), label: 'platform' });
  }
  for (const { role, mounted } of variants) for (const yaw of [0, Math.PI]) {
    const model = createSectFigurine(role, { mounted });
    model.rotation.y = yaw; model.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(model);
    for (const cellX of [-4, 4]) for (const cellZ of [-3, 3]) {
      for (const x of [bounds.min.x, bounds.max.x]) for (const y of [bounds.min.y, bounds.max.y]) for (const z of [bounds.min.z, bounds.max.z]) {
        points.push({ point: new THREE.Vector3(cellX + x, y, cellZ + z), label: `${role}${mounted ? ' mounted' : ''}` });
        // The mounted light-footwork animation can rise .48 above its tile.
        if (mounted) points.push({ point: new THREE.Vector3(cellX + x, y + .48, cellZ + z), label: 'mounted leap' });
      }
    }
  }
  forEachView(view => {
    for (const { point, label } of points) {
      const p = projectArenaPoint(view.camera, point, view.width, view.height);
      assert.ok(p.x >= 0 && p.x <= view.width && p.y >= 0 && p.y <= view.height && p.depth >= -1 && p.depth <= 1,
        `${description(view)}, ${label} clipped at ${JSON.stringify(p)}`);
    }
  });
});

test('outside-board presses stay outside while the neighboring interior strips remain selectable', () => {
  // World-space fixtures straddle the four physical outer tile edges. The
  // expected answers are literal board coordinates, not the picking formula.
  const fixtures = [
    [[-4.51, 0, 0], null], [[-4.49, 0, 0], { x: 0, y: 3 }],
    [[4.51, 0, 0], null], [[4.49, 0, 0], { x: 8, y: 3 }],
    [[0, 0, -3.51], null], [[0, 0, -3.49], { x: 4, y: 0 }],
    [[0, 0, 3.51], null], [[0, 0, 3.49], { x: 4, y: 6 }],
    [[-4.51, 0, -3.51], null], [[4.51, 0, 3.51], null],
    [[-4.49, 0, -3.49], { x: 0, y: 0 }], [[4.49, 0, 3.49], { x: 8, y: 6 }],
  ];
  forEachView(view => {
    for (const [position, expected] of fixtures) {
      const p = projectArenaPoint(view.camera, new THREE.Vector3(...position), view.width, view.height);
      assert.deepEqual(pickArenaCell(view.camera, p.x, p.y, view.width, view.height), expected,
        `${description(view)}, world ${position}`);
    }
    assert.equal(pickArenaCell(view.camera, 0, 0, 0, view.height), null);
    assert.equal(pickArenaCell(view.camera, 0, 0, view.width, 0), null);
  });
});

test('all eight sect identities and the mounted variant have finite geometry and independent animation groups', () => {
  for (const { role, mounted } of variants) {
    const first = createSectFigurine(role, { side: 'player', mounted });
    const second = createSectFigurine(role, { side: 'enemy', mounted });
    const [sect, weapon] = roles[role];
    assert.equal(first.userData.roleId, role);
    assert.equal(first.userData.sect, sect);
    assert.equal(first.userData.mounted, mounted);
    assert.equal(first.userData.side, 'player');
    assert.equal(second.userData.side, 'enemy');
    assert.equal(SECT_VISUALS[role].weapon, weapon);
    assert.ok(first.userData.pose?.isGroup && first.userData.weapon?.isGroup);
    assert.ok(first.userData.weapon.children.some(child => child.isMesh), `${role}: missing weapon geometry`);
    assert.notEqual(first, second);
    assert.notEqual(first.userData.pose, second.userData.pose);
    assert.notEqual(first.userData.weapon, second.userData.weapon);
    assert.equal(first.userData.pose, first.getObjectByName('figurine-pose'));
    assert.equal(first.userData.weapon, first.getObjectByName('sect-weapon'));
    const before = { pose: transform(second.userData.pose), weapon: transform(second.userData.weapon) };
    first.userData.pose.rotation.z = .3;
    first.userData.pose.position.y += .4;
    first.userData.weapon.rotation.y = -.6;
    assert.deepEqual({ pose: transform(second.userData.pose), weapon: transform(second.userData.weapon) }, before);
    second.updateMatrixWorld(true);
    let vertices = 0;
    second.traverse(node => {
      assert.ok(node.matrixWorld.elements.every(Number.isFinite), `${role}: invalid transform`);
      const positions = node.geometry?.getAttribute('position');
      if (!positions) return;
      vertices += positions.count;
      for (const value of positions.array) assert.ok(Number.isFinite(value), `${role}: invalid vertex`);
      if (node.geometry.index) for (const index of node.geometry.index.array) assert.ok(index >= 0 && index < positions.count, `${role}: invalid triangle index`);
    });
    assert.ok(vertices > 0, `${role}: empty figurine`);
    const bounds = new THREE.Box3().setFromObject(second), size = bounds.getSize(new THREE.Vector3());
    assert.ok(size.x > 0 && size.y > 0 && size.z > 0 && size.toArray().every(Number.isFinite), `${role}: degenerate figurine`);
  }
});

test('the square PvE map has a centered origin and all 81 cells remain selectable in every camera view', () => {
  const board = { width: 9, height: 9, pillars: [] };
  assert.deepEqual(boardWorld({ x: 0, y: 0 }, 0, board).toArray(), [-4, 0, -4]);
  assert.deepEqual(boardWorld({ x: 4, y: 4 }, 0, board).toArray(), [0, 0, 0]);
  assert.deepEqual(boardWorld({ x: 8, y: 8 }, .7, board).toArray(), [4, .7, 4]);
  forEachView(view => {
    fitArenaCamera(view.camera, view.width, view.height, view, board);
    for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) for (const [dx, dy] of [[0, 0], [-.37, -.37], [.37, .37]]) {
      const p = projectArenaPoint(view.camera, { x: x + dx, y: y + dy }, view.width, view.height, 0, board);
      assert.deepEqual(pickArenaCell(view.camera, p.x, p.y, view.width, view.height, board), { x, y },
        `PvE ${description(view)}, cell ${x},${y}`);
    }
    for (const world of [[-4.51,0,0],[4.51,0,0],[0,0,-4.51],[0,0,4.51]]) {
      const p = projectArenaPoint(view.camera, new THREE.Vector3(...world), view.width, view.height, 0, board);
      assert.equal(pickArenaCell(view.camera, p.x, p.y, view.width, view.height, board), null);
    }
  });
});

test('the square tabletop and pieces, including the boss and mounted leaps, fit inside phone and desktop views', () => {
  const board = { width: 9, height: 9, pillars: [] }, points = [];
  for (const x of [-4.85,4.85]) for (const z of [-4.85,4.85]) for (const y of [-.4,0]) points.push(new THREE.Vector3(x,y,z));
  for (const { role, mounted } of [...variants, {role:'censhang',mounted:false}]) for (const yaw of [0, Math.PI]) {
    const model = createSectFigurine(role, { mounted });
    model.rotation.y = yaw; model.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(model);
    for (const cellX of [-4,4]) for (const cellZ of [-4,4]) {
      for (const x of [bounds.min.x,bounds.max.x]) for (const y of [bounds.min.y,bounds.max.y]) for (const z of [bounds.min.z,bounds.max.z]) {
        points.push(new THREE.Vector3(cellX+x,y,cellZ+z));
        if(mounted)points.push(new THREE.Vector3(cellX+x,y+.48,cellZ+z));
      }
    }
  }
  forEachView(view => {
    fitArenaCamera(view.camera, view.width, view.height, view, board);
    for(const point of points) {
      const p=projectArenaPoint(view.camera,point,view.width,view.height,0,board);
      assert.ok(p.x>=0&&p.x<=view.width&&p.y>=0&&p.y<=view.height&&p.depth>=-1&&p.depth<=1,
        `PvE ${description(view)} clipped ${JSON.stringify(p)}`);
    }
  });
});

test('movement playback uses the current map bounds and removes the former pillars only in PvE', () => {
  const unit = {id:'p-test',hp:50,x:3,y:1};
  const pvp = {units:[{...unit}]};
  const pve = {board:{width:9,height:9,pillars:[]},units:[{...unit}]};
  assert.deepEqual(walkPath(pvp,unit.id,{x:4,y:1}),[]);
  assert.deepEqual(walkPath(pve,unit.id,{x:4,y:1}),[{x:3,y:1},{x:4,y:1}]);
  pve.units[0].x=4;pve.units[0].y=7;
  assert.deepEqual(walkPath(pve,unit.id,{x:4,y:8}),[{x:4,y:7},{x:4,y:8}]);
  assert.deepEqual(walkPath(pve,unit.id,{x:4,y:9}),[]);
  assert.deepEqual(walkPath(pve,unit.id,{x:4,y:3}),[]);
  assert.deepEqual(walkPath(pve,unit.id,{x:4,y:3},5),[
    {x:4,y:7},{x:4,y:6},{x:4,y:5},{x:4,y:4},{x:4,y:3},
  ]);
});

console.log(`Arena projection and figurines: ${passed} groups passed.`);

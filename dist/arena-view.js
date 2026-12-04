import * as THREE from './vendor/three.module.js';

export const DEFAULT_VIEW = Object.freeze({ angle: 28, tilt: 48 });
export const BOARD_VIEW_BOUNDS = Object.freeze({ x: 5.0, z: 4.0, bottom: -0.45, top: 1.85 });
const DEFAULT_BOARD = Object.freeze({ width: 9, height: 7 });
export const boardWorld = (point, height = 0, board = DEFAULT_BOARD) => new THREE.Vector3(
  point.x - (board.width - 1) / 2, height, point.y - (board.height - 1) / 2);

export function normalizeView(view = {}) {
  const angle = Number.isFinite(Number(view.angle)) ? Number(view.angle) : DEFAULT_VIEW.angle;
  const tilt = Number.isFinite(Number(view.tilt)) ? Number(view.tilt) : DEFAULT_VIEW.tilt;
  return { angle: ((angle % 360) + 360) % 360, tilt: Math.max(28, Math.min(78, tilt)) };
}

// Fit the actual tabletop volume, including the tallest mounted figurine, at
// every permitted yaw/tilt. Screen layout never changes game coordinates.
export function fitArenaCamera(camera, width, height, requested = DEFAULT_VIEW, board = DEFAULT_BOARD) {
  const view = normalizeView(requested), radians = Math.PI / 180;
  const a = view.angle * radians, e = view.tilt * radians;
  camera.position.set(20 * Math.sin(a) * Math.cos(e), 20 * Math.sin(e), 20 * Math.cos(a) * Math.cos(e));
  camera.lookAt(0, 0.3, 0);
  camera.updateMatrixWorld(true);
  const b = { ...BOARD_VIEW_BOUNDS, x: (board.width + 1) / 2, z: (board.height + 1) / 2 }, points = [];
  for (const x of [-b.x, b.x]) for (const y of [b.bottom, b.top]) for (const z of [-b.z, b.z]) {
    points.push(new THREE.Vector3(x, y, z).applyMatrix4(camera.matrixWorldInverse));
  }
  let left = Math.min(...points.map(p => p.x)) - .1, right = Math.max(...points.map(p => p.x)) + .1;
  let bottom = Math.min(...points.map(p => p.y)) - .1, top = Math.max(...points.map(p => p.y)) + .1;
  const aspect = Math.max(1, width) / Math.max(1, height), cx = (left + right) / 2, cy = (top + bottom) / 2;
  if ((right - left) / (top - bottom) > aspect) {
    const hh = (right - left) / aspect / 2; bottom = cy - hh; top = cy + hh;
  } else {
    const hw = (top - bottom) * aspect / 2; left = cx - hw; right = cx + hw;
  }
  Object.assign(camera, { left, right, top, bottom, near: .1, far: 60 });
  camera.updateProjectionMatrix();
  return view;
}

export function projectArenaPoint(camera, point, width, height, elevation = 0, board = DEFAULT_BOARD) {
  const p = (point instanceof THREE.Vector3 ? point.clone() : boardWorld(point, elevation, board)).project(camera);
  return { x: (p.x + 1) * width / 2, y: (1 - p.y) * height / 2, depth: p.z };
}

export function pickArenaCell(camera, px, py, width, height, board = DEFAULT_BOARD) {
  if (!(width > 0 && height > 0)) return null;
  const ray = new THREE.Raycaster();
  ray.setFromCamera(new THREE.Vector2(px / width * 2 - 1, 1 - py / height * 2), camera);
  const hit = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
  const halfWidth = board.width / 2, halfHeight = board.height / 2;
  if (!hit || hit.x < -halfWidth || hit.x >= halfWidth || hit.z < -halfHeight || hit.z >= halfHeight) return null;
  return { x: Math.floor(hit.x + halfWidth), y: Math.floor(hit.z + halfHeight) };
}

import * as THREE from './vendor/three.module.js';
import { boardWorld } from './arena-view.js';

// Small, opaque-edged meshes work in both WebGL and the CPU toon renderer.
// This layer owns only presentation resources, never combat or targeting state.
const COLORS = Object.freeze({ zixia: 0x43b7dc, taixu: 0x579adb, aoxue: 0xd84443,
  huajian: 0x9560c5, lijing: 0x4ca981, bingxin: 0xe268a0, yunchang: 0xe997b2,
  yijin: 0xd4a134, player: 0x3aa999, enemy: 0xdb7255 });
const WHITE = 0xf7fcf1, GOLD = 0xeac05c;
const TAU = Math.PI * 2, Y = new THREE.Vector3(0, 1, 0);
const clamp = n => Math.max(0, Math.min(1, n));
const ease = t => 1 - (1 - clamp(t)) ** 3;
const point = (x, y, z) => new THREE.Vector3(x, y, z);
// Explicitly mirror the eight burst slots, including the two healing bursts.
// motionId remains only a timing fallback for older, non-sect practice modes.
export const BURST_VFX = Object.freeze({
  zixia_liangyi: Object.freeze({ role: 'zixia', kind: 'liangyi', color: 0x43b7dc, duration: 620 }),
  taixu_wuwo: Object.freeze({ role: 'taixu', kind: 'wuwo', color: 0x579adb, duration: 600 }),
  aoxue_longya: Object.freeze({ role: 'aoxue', kind: 'longya', color: 0xd84443, duration: 580 }),
  huajian_yushi: Object.freeze({ role: 'huajian', kind: 'yushi', color: 0x9b59c4, duration: 600 }),
  bingxin_jianpo: Object.freeze({ role: 'bingxin', kind: 'jianpo', color: 0xe268a0, duration: 620 }),
  yijin_weituo: Object.freeze({ role: 'yijin', kind: 'weituo', color: 0xd4a134, duration: 600 }),
  lijing_tingfeng: Object.freeze({ role: 'lijing', kind: 'tingfeng', color: 0x42b691, duration: 600 }),
  yunchang_wangmu: Object.freeze({ role: 'yunchang', kind: 'wangmu', color: 0xe997b2, duration: 460 }),
});
export function burstVfxProfile(skill, actor) {
  return BURST_VFX[skill?.skillId || skill?.id]
    || (skill?.isBurst ? Object.values(BURST_VFX).find(profile => profile.role === actor?.role) : null) || null;
}
const retreating = skill => skill?.effect === 'retreat' || ['shared_nieyun', 'huajian_taiyin'].includes(skill?.skillId || skill?.id);
const weighty = skill => !!skill?.isBurst || !!burstVfxProfile(skill) || ['burst', 'heavy'].includes(skill?.motionId || skill?.id)
  || ['detonate', 'explode', 'chargeFinish'].includes(skill?.effect);

export function createArenaVfx({ parent, animate, reduced = () => false, getBoard = () => undefined }) {
  const active = new Set();
  const MAX_GROUPS = 12, MAX_PARTICLES = 96;
  let particleCount = 0, disposed = false;

  function begin(kind) {
    if (disposed || active.size >= MAX_GROUPS) return null;
    const group = new THREE.Group(); group.name = 'vfx-' + kind;
    const job = { group, geometries: new Set(), materials: new Set(), cache: new Map(), particles: 0, done: false };
    active.add(job); parent.add(group); return job;
  }
  function finish(job) {
    if (!job || job.done) return;
    job.done = true; active.delete(job); particleCount -= job.particles;
    job.group.removeFromParent(); job.group.clear();
    for (const geometry of job.geometries) geometry.dispose();
    for (const material of job.materials) material.dispose();
    job.geometries.clear(); job.materials.clear(); job.cache.clear();
  }
  function geometry(job, key, create) {
    if (!job.cache.has(key)) { const g = create(); job.cache.set(key, g); job.geometries.add(g); }
    return job.cache.get(key);
  }
  function mesh(job, shape, color, opacity = 1) {
    const material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity,
      depthWrite: false, side: THREE.DoubleSide });
    const value = new THREE.Mesh(shape, material);
    job.geometries.add(shape); job.materials.add(material); job.group.add(value); return value;
  }
  function ring(job, radius, color, thickness = .045, arc = TAU, start = 0) {
    const g = new THREE.RingGeometry(Math.max(.001, radius - thickness), radius, 40, 1, start, arc);
    const value = mesh(job, g, color); value.rotation.x = -Math.PI / 2; return value;
  }
  function orb(job, color, radius = .12) {
    const value = mesh(job, geometry(job, 'octahedron', () => new THREE.OctahedronGeometry(1)), color);
    value.scale.setScalar(radius); return value;
  }
  function shaft(job, color) {
    return mesh(job, geometry(job, 'shaft', () => new THREE.CylinderGeometry(1, 1, 1, 6)), color);
  }
  function sword(job, color) {
    const g = geometry(job, 'sword', () => {
      const shape = new THREE.Shape();
      shape.moveTo(0, .85); shape.lineTo(.095, .55); shape.lineTo(.07, -.26);
      shape.lineTo(.22, -.30); shape.lineTo(.22, -.37); shape.lineTo(.045, -.34);
      shape.lineTo(.045, -.56); shape.lineTo(-.045, -.56); shape.lineTo(-.045, -.34);
      shape.lineTo(-.22, -.37); shape.lineTo(-.22, -.30); shape.lineTo(-.07, -.26);
      shape.lineTo(-.095, .55); shape.closePath();
      return new THREE.ExtrudeGeometry(shape, { depth: .035, bevelEnabled: false });
    });
    return mesh(job, g, color);
  }
  function segment(value, from, to, width) {
    const delta = to.clone().sub(from), length = delta.length();
    value.visible = length > .002;
    value.position.copy(from).add(to).multiplyScalar(.5);
    value.scale.set(width, Math.max(.001, length), width);
    if (length > .002) value.quaternion.setFromUnitVectors(Y, delta.multiplyScalar(1 / length));
  }
  function particles(job, count, color, shape = 'shard') {
    const available = Math.min(count, MAX_PARTICLES - particleCount);
    job.particles += available; particleCount += available;
    const g = geometry(job, 'particle-' + shape, () => shape === 'petal'
      ? new THREE.SphereGeometry(1, 5, 3) : new THREE.OctahedronGeometry(1));
    return Array.from({ length: available }, (_, i) => {
      const value = mesh(job, g, i % 4 === 0 ? WHITE : color);
      value.userData.phase = i / Math.max(1, available) * TAU;
      return value;
    });
  }
  function colorFor(actor, skill) {
    if (skill?.id?.startsWith('yijin_')) return COLORS.yijin;
    return COLORS[actor?.role] || COLORS[actor?.side] || COLORS.player;
  }
  function effectMode(skill) {
    const effect = skill?.effect;
    if (effect === 'field' || effect === 'explode') return effect;
    if (skill?.type === 'heal' || ['hot', 'balance', 'cleanse'].includes(effect)
      || ['heal', 'cleanse', 'firstaid', 'recover'].includes(skill?.id)) return 'heal';
    if (['guard', 'healGuard', 'reflect', 'block', 'evasion'].includes(effect)) return 'guard';
    if (['dot', 'detonate'].includes(effect)) return 'ink';
    if (['stun', 'seal', 'pull'].includes(effect)) return 'control';
    if (effect === 'mount') return 'mount';
    return skill?.range === 1 || effect === 'chargeFinish' ? 'melee' : 'ranged';
  }
  async function run(job, duration, frame, onFinish) {
    try { await animate(duration, t => { if (!job?.done) frame(clamp(t)); }, () => { finish(job); onFinish?.(); }); }
    catch (error) { finish(job); onFinish?.(); throw error; }
  }
  async function quiet({ job, at, color, onFrame, onFinish, duration = 120 }) {
    if (!job) { await animate(duration, onFrame || (() => {}), onFinish); return; }
    const halo = ring(job, .54, color, .06); halo.position.copy(at); halo.position.y = .16;
    await run(job, duration, t => { onFrame?.(t); halo.material.opacity = Math.sin(t * Math.PI) * .7; }, onFinish);
  }

  function curve(from, to, progress, bend = 0, lift = 0) {
    const d = to.clone().sub(from), side = point(-d.z, 0, d.x).normalize(), u = clamp(progress);
    return from.clone().lerp(to, u).addScaledVector(side, Math.sin(u * Math.PI) * bend)
      .add(point(0, Math.sin(u * Math.PI) * lift, 0));
  }
  function atGround(value, at, height = .16) { value.position.copy(at); value.position.y = height; return value; }

  async function burstCast({ actor, skill, profile, source, dest, onFrame, onFinish }) {
    const job = begin('burst-' + profile.kind), color = profile.color;
    if (!job) { await quiet({ job, at: source, color, onFrame, onFinish }); return; }
    job.group.userData.burstSkill = skill.skillId || skill.id;
    const quietMode = reduced(), kind = profile.kind;
    const sourceRing = atGround(ring(job, .58, color, .065), source);
    const targetRing = atGround(ring(job, .72, color, .055), dest);
    let update = () => {};

    if (kind === 'liangyi') {
      const beads = [orb(job, color, .18), orb(job, WHITE, .14)];
      const tails = [shaft(job, color), shaft(job, WHITE)], crescents = [ring(job, .5, color, .10, Math.PI), ring(job, .5, WHITE, .055, Math.PI)];
      update = t => {
        const release = clamp((t - .26) / .6), flight = ease(release);
        beads.forEach((bead, i) => {
          const sign = i ? -1 : 1, orbit = point(Math.cos(t * TAU + i * Math.PI) * .32, Math.sin(t * TAU + i * Math.PI) * .18, 0);
          bead.position.copy(t < .26 ? source.clone().add(orbit) : curve(source, dest, flight, sign * .42, .16));
          bead.material.opacity = Math.sin(t * Math.PI); bead.rotation.y = t * TAU;
          const tail = curve(source, dest, Math.max(0, flight - .22), sign * .42, .16);
          segment(tails[i], tail, bead.position, i ? .045 : .075); tails[i].material.opacity = release > 0 ? (1 - t) * .9 : 0;
          crescents[i].position.copy(source).lerp(dest, flight); crescents[i].position.y = .22;
          crescents[i].rotation.z = t * Math.PI * 2 + i * Math.PI; crescents[i].scale.setScalar(.65 + release * .4);
          crescents[i].material.opacity = Math.sin(t * Math.PI) * .8;
        });
      };
    } else if (kind === 'wuwo') {
      const blades = [sword(job, color), sword(job, WHITE), sword(job, color)];
      const cut = atGround(ring(job, .88, WHITE, .08, Math.PI * 1.25), dest, .45);
      update = t => {
        const release = ease((t - .28) / .55);
        blades.forEach((blade, i) => {
          const spread = (i - 1) * .48, start = source.clone().add(point(spread, .45 + (i === 1 ? .18 : 0), -.12));
          blade.position.copy(start).lerp(dest.clone().add(point((i - 1) * .13, .1, 0)), release);
          blade.rotation.set(.15, 0, -(i - 1) * .4 + release * 2.45); blade.scale.setScalar(.68 + release * .18);
          blade.material.opacity = Math.sin(t * Math.PI) * .9;
        });
        cut.rotation.set(-.6, .2, release * Math.PI - .8); cut.scale.setScalar(.7 + release * .4);
        cut.material.opacity = t > .4 ? Math.sin(clamp((t - .4) / .6) * Math.PI) * .9 : 0;
      };
    } else if (kind === 'longya') {
      const shafts = [shaft(job, color), shaft(job, GOLD), shaft(job, WHITE)], fang = sword(job, GOLD);
      const delta = dest.clone().sub(source).normalize(), side = point(-delta.z, 0, delta.x);
      update = t => {
        const release = ease((t - .24) / .52), lead = source.clone().lerp(dest, release), alpha = Math.sin(t * Math.PI);
        shafts.forEach((value, i) => {
          const offset = side.clone().multiplyScalar((i - 1) * .11), length = i === 1 ? 1.45 : .95;
          segment(value, lead.clone().add(offset).addScaledVector(delta, -length), lead.clone().add(offset), i === 2 ? .025 : i === 1 ? .065 : .09);
          value.material.opacity = t > .2 ? alpha * (i === 2 ? 1 : .8) : 0;
        });
        fang.position.copy(lead); fang.quaternion.setFromUnitVectors(Y, delta); fang.scale.set(.72, .72, .72);
        fang.material.opacity = alpha; fang.rotateY(t * .25);
      };
    } else if (kind === 'yushi') {
      const seals = [atGround(ring(job, .82, color, .10, Math.PI * 1.7), dest), atGround(ring(job, .58, 0x4b396d, .10, Math.PI * 1.7), dest, .18)];
      const core = orb(job, WHITE, .15), petals = particles(job, 10, color, 'petal'); core.position.copy(dest);
      update = t => {
        const release = ease((t - .4) / .6), contracted = t < .4 ? 1 - t / .4 * .65 : .35 + release * .9;
        seals.forEach((seal, i) => { seal.scale.setScalar(contracted); seal.rotation.z = (i ? -1 : 1) * t * 2.5; seal.material.opacity = Math.sin(t * Math.PI) * .9; });
        core.scale.setScalar(.06 + Math.sin(clamp((t - .25) / .6) * Math.PI) * .20); core.material.opacity = Math.sin(t * Math.PI) * .8;
        petals.forEach((petal, i) => {
          const a = petal.userData.phase, r = t < .4 ? .75 * (1 - t / .4) : .06 + release * .95;
          petal.position.set(dest.x + Math.cos(a) * r, .3 + Math.sin(release * Math.PI) * .6 + i % 3 * .10, dest.z + Math.sin(a) * r);
          petal.rotation.set(t * 4 + i, a, a); petal.scale.set(.07, .19, .035); petal.material.opacity = Math.sin(t * Math.PI) * .95;
        });
      };
    } else if (kind === 'jianpo') {
      const blades = [sword(job, color), sword(job, WHITE)], tails = [shaft(job, color), shaft(job, color)];
      const cuts = [ring(job, .85, color, .12, Math.PI * 1.2), ring(job, .8, WHITE, .05, Math.PI * 1.2)];
      update = t => {
        const release = ease((t - .22) / .57), alpha = Math.sin(t * Math.PI);
        blades.forEach((blade, i) => {
          const sign = i ? -1 : 1;
          blade.position.copy(curve(source, dest, release, sign * .7, .3)); blade.scale.setScalar(.63); blade.rotation.set(.1, 0, sign * (.8 + release * 1.8)); blade.material.opacity = alpha;
          segment(tails[i], curve(source, dest, Math.max(0, release - .18), sign * .7, .3), blade.position, .065); tails[i].material.opacity = alpha * .65;
          cuts[i].position.copy(dest); cuts[i].rotation.set(-.45, i ? -.3 : .3, sign * (.8 + release * Math.PI)); cuts[i].scale.setScalar(.7 + release * .35);
          cuts[i].material.opacity = t > .4 ? Math.sin(clamp((t - .4) / .6) * Math.PI) * .85 : 0;
        });
      };
    } else if (kind === 'weituo') {
      const staff = shaft(job, GOLD), core = shaft(job, WHITE), cap = orb(job, GOLD, .23);
      const wave = atGround(ring(job, .75, GOLD, .09), dest), sparks = particles(job, 8, GOLD);
      update = t => {
        const fall = ease((t - .2) / .38), burst = ease((t - .52) / .48), top = point(dest.x, .22 + (1 - fall) * 1.25, dest.z);
        segment(staff, top, top.clone().add(point(0, .95, 0)), .085); segment(core, top, top.clone().add(point(0, .95, 0)), .025);
        cap.position.copy(top).add(point(0, .10, 0)); staff.material.opacity = core.material.opacity = cap.material.opacity = Math.sin(t * Math.PI);
        wave.scale.setScalar(.2 + burst * 1.25); wave.material.opacity = t > .5 ? (1 - burst) * .9 : 0;
        sparks.forEach((spark, i) => { const a = spark.userData.phase, r = .15 + burst * .78;
          spark.position.set(dest.x + Math.cos(a) * r, .17 + Math.sin(burst * Math.PI) * .32, dest.z + Math.sin(a) * r);
          spark.scale.set(.07, .10, .05); spark.rotation.y = a; spark.material.opacity = t > .5 ? (1 - burst) * .9 : 0; });
      };
    } else if (kind === 'tingfeng') {
      const threads = Array.from({ length: 12 }, (_, i) => shaft(job, i < 6 ? color : WHITE));
      const leaves = particles(job, 10, color, 'petal');
      update = t => {
        const alpha = Math.sin(t * Math.PI);
        threads.forEach((thread, i) => { const index = i % 6, sign = i < 6 ? 1 : -1;
          segment(thread, curve(source, dest, index / 6, sign * .38, .18), curve(source, dest, (index + 1) / 6, sign * .38, .18), i < 6 ? .035 : .018); thread.material.opacity = alpha * .8; });
        leaves.forEach((leaf, i) => { const reverse = i % 2, p = (t * 1.25 + i / leaves.length) % 1;
          leaf.position.copy(curve(reverse ? dest : source, reverse ? source : dest, p, .38, .18));
          leaf.rotation.set(.4, t * 3 + i, i); leaf.scale.set(.065, .15, .025); leaf.material.opacity = alpha * .95; });
      };
    } else if (kind === 'wangmu') {
      const fans = [ring(job, .9, color, .75, Math.PI * .7), ring(job, .9, color, .75, Math.PI * .7)];
      const edges = [ring(job, .9, WHITE, .045, Math.PI * .7), ring(job, .9, WHITE, .045, Math.PI * .7)];
      const ribs = Array.from({ length: 6 }, () => shaft(job, WHITE)), petals = particles(job, 8, color, 'petal');
      update = t => {
        const opened = ease(t / .65), alpha = Math.sin(t * Math.PI);
        fans.forEach((fan, i) => {
          const sign = i ? -1 : 1, at = dest.clone().add(point(sign * .15, -.05, 0));
          for (const value of [fan, edges[i]]) { value.position.copy(at); value.rotation.set(-.15, sign * .45, sign * (.15 + opened * 1.3)); value.scale.setScalar(.45 + opened * .4); }
          fan.material.opacity = alpha * .30; edges[i].material.opacity = alpha * .9;
          fan.updateMatrix();
          for (let j = 0; j < 3; j++) { const a = (j + 1) / 4 * Math.PI * .7, tip = point(Math.cos(a) * .88, Math.sin(a) * .88, 0).applyMatrix4(fan.matrix);
            segment(ribs[i * 3 + j], at, tip, .018); ribs[i * 3 + j].material.opacity = alpha * .75; }
        });
        petals.forEach((petal, i) => { const a = petal.userData.phase, r = .3 + t * .25;
          petal.position.set(dest.x + Math.cos(a) * r, .15 + t * 1.3 + i % 3 * .1, dest.z + Math.sin(a) * r);
          petal.rotation.set(t * 2 + i, a, .3); petal.scale.set(.075, .15, .035); petal.material.opacity = alpha; });
      };
    }

    await run(job, quietMode ? 140 : profile.duration, t => {
      onFrame?.(t);
      const phase = quietMode ? .62 : t, alpha = Math.sin(t * Math.PI);
      sourceRing.scale.setScalar(quietMode ? 1 : .7 + ease(t) * .35); targetRing.scale.setScalar(quietMode ? 1 : .65 + ease(t) * .4);
      sourceRing.material.opacity = targetRing.material.opacity = alpha * .7;
      update(phase);
      if (quietMode) for (const material of job.materials) material.opacity *= alpha;
    }, onFinish);
  }

  async function cast({ actor, skill = {}, source, dest, onFrame, onFinish }) {
    if (retreating(skill)) { onFinish?.(); return; }
    const profile = burstVfxProfile(skill, actor);
    if (profile) { await burstCast({ actor, skill, profile, source, dest, onFrame, onFinish }); return; }
    const mode = effectMode(skill), big = weighty(skill), color = colorFor(actor, skill), job = begin('cast-' + mode);
    const duration = mode === 'field' ? 300 : mode === 'explode' ? 300 : big ? 620 : mode === 'melee' ? 380 : 440;
    if (reduced() || !job) { await quiet({ job, at: source, color, onFrame, onFinish }); return; }
    const beneficial = mode === 'heal' || mode === 'guard', tint = mode === 'heal' ? 0x63c394 : mode === 'guard' ? GOLD : color;
    const ground = source.clone(); ground.y = .12;
    const charge = ring(job, .55, tint, .065), inner = ring(job, .39, WHITE, .025);
    charge.position.copy(ground); inner.position.copy(ground).add(point(0, .008, 0));
    const useProjectile = ['ranged', 'heal', 'ink', 'control'].includes(mode) && source.distanceTo(dest) > .55;
    const head = useProjectile ? orb(job, tint, big ? .18 : .13) : null;
    const core = useProjectile ? orb(job, WHITE, big ? .085 : .06) : null;
    const trails = useProjectile ? [shaft(job, tint), shaft(job, tint), shaft(job, WHITE)] : [];
    const targetRing = mode === 'guard' || mode === 'mount' ? ring(job, .57, tint, .055) : null;
    if (targetRing) { targetRing.position.copy(dest); targetRing.position.y = .18; }
    const blade = mode === 'melee' ? ring(job, big ? .92 : .72, tint, big ? .16 : .105, Math.PI * 1.2) : null;
    const bladeCore = blade ? ring(job, big ? .91 : .71, WHITE, .035, Math.PI * .95) : null;
    const spear = mode === 'melee' && actor.role === 'aoxue' ? shaft(job, WHITE) : null;
    const petals = particles(job, ['field', 'explode'].includes(mode) ? 6 : big ? 12 : 8, tint, beneficial || mode === 'ink' ? 'petal' : 'shard');
    const destination = dest.clone().add(point(0, -.05, 0));
    await run(job, duration, t => {
      onFrame?.(t);
      const wind = clamp(t / (big ? .3 : .2)), release = clamp((t - (big ? .3 : .2)) / .65), flight = ease(release);
      const glow = Math.sin(t * Math.PI);
      charge.scale.setScalar(.85 - wind * .22 + release * .4); charge.material.opacity = glow * .85;
      inner.scale.setScalar(.9 - wind * .25); inner.rotation.z = t * 1.8; inner.material.opacity = glow * .85;
      if (head) {
        head.position.copy(source).lerp(destination, flight); core.position.copy(head.position);
        head.visible = core.visible = release > 0 && release < .98;
        head.rotation.y = t * TAU; head.scale.setScalar((big ? .18 : .13) * (.85 + glow * .35));
        const direction = destination.clone().sub(source).normalize(), length = big ? .95 : .7;
        trails.forEach((trail, i) => {
          const lead = head.position.clone().addScaledVector(direction, -i * length * .2);
          const tail = lead.clone().addScaledVector(direction, -length * (i === 2 ? .55 : .75));
          segment(trail, tail, lead, i === 2 ? .025 : (big ? .07 : .045) * (1 - i * .2));
          trail.visible = head.visible; trail.material.opacity = (i === 2 ? .9 : .55 - i * .15) * Math.sin(release * Math.PI);
        });
      }
      if (blade) {
        const p = source.clone().lerp(dest, .68); p.y = .45;
        for (const [i, value] of [blade, bladeCore].entries()) {
          value.position.copy(p); value.rotation.set(-.9, .2, -1.1 + flight * Math.PI * 1.65 + i * .03);
          value.scale.setScalar(.55 + flight * .6); value.material.opacity = release > 0 ? Math.sin(release * Math.PI) * (i ? 1 : .8) : 0;
        }
        if (spear) {
          segment(spear, source.clone().lerp(dest, Math.max(0, flight - .45)), source.clone().lerp(dest, flight), .038);
          spear.material.opacity = Math.sin(release * Math.PI);
        }
      }
      if (targetRing) { targetRing.scale.setScalar(.7 + ease(t) * .5); targetRing.material.opacity = glow * .8; }
      petals.forEach((value, i) => {
        const a = value.userData.phase + t * (mode === 'explode' ? -2.4 : 1.2);
        const at = useProjectile ? head.position : ['field', 'explode'].includes(mode) ? source : dest;
        const r = mode === 'explode' ? .7 * (1 - t) : .22 + flight * (beneficial ? .38 : .42);
        value.position.set(at.x + Math.cos(a) * r, at.y + (beneficial ? t * .6 : Math.sin(t * Math.PI) * .3) + (i % 3) * .08, at.z + Math.sin(a) * r);
        value.rotation.set(a, t * 3 + i, a * .4); value.scale.set(.035, beneficial || mode === 'ink' ? .09 : .12, .025);
        value.material.opacity = glow * .8;
      });
    }, onFinish);
  }

  async function hit({ target, actor, skill = {}, type = 'damage', amount = 0, periodic = false, guarded = false,
    blockedByYu = false, reflected = false, position, onFrame, onFinish }) {
    const healing = type === 'heal', guarding = type === 'guard' || guarded || blockedByYu;
    const dot = type === 'dot' || periodic && !healing, dead = type === 'death', control = type === 'status' || type === 'control';
    const big = !periodic && (amount >= 40 || weighty(skill));
    const tint = healing ? 0x63c394 : guarding || reflected ? GOLD : dot ? COLORS.huajian : control ? colorFor(actor || target, skill) : colorFor(actor, skill);
    const job = begin('hit-' + type), at = position.clone(); at.y = .16;
    if (reduced() || !job) { await quiet({ job, at, color: tint, onFrame, onFinish }); return; }
    const duration = dead ? 440 : big ? 360 : healing ? 340 : 280;
    const halo = ring(job, big ? .68 : .47, tint, big ? .08 : .055); halo.position.copy(at);
    const echo = ring(job, big ? .55 : .38, WHITE, .025); echo.position.copy(at).add(point(0, .01, 0));
    const shards = particles(job, dead ? 12 : big ? 12 : healing ? 8 : 7, tint, healing || dot ? 'petal' : 'shard');
    const shields = guarding || reflected ? [0, Math.PI / 2].map(angle => {
      const value = ring(job, .56, tint, .055, Math.PI * 1.65, Math.PI * .17);
      value.position.copy(position).add(point(0, .55, 0)); value.rotation.set(0, angle, 0); return value;
    }) : [];
    const impact = !healing && !guarding && !control && !dot && !dead ? [0, 1].map(i => {
      const value = shaft(job, i ? WHITE : tint); value.position.copy(position).add(point(0, .52, 0)); return value;
    }) : [];
    await run(job, duration, t => {
      onFrame?.(t);
      const burst = ease(t), fade = (1 - t) ** .6;
      halo.scale.setScalar(.65 + burst * (big ? 1.5 : .8)); halo.material.opacity = fade * .85;
      echo.scale.setScalar(.65 + burst); echo.material.opacity = fade * .75;
      shields.forEach(value => { value.scale.setScalar(.8 + Math.sin(t * Math.PI) * .22); value.material.opacity = Math.sin(t * Math.PI) * .85; });
      shards.forEach((value, i) => {
        const a = value.userData.phase + (healing ? t * 1.1 : 0), r = healing ? .3 + t * .2 : dot ? .23 + burst * .35 : .12 + burst * (big ? 1.05 : .65);
        value.position.set(position.x + Math.cos(a) * r, healing ? .2 + t * 1.2 + (i % 3) * .13 : dead ? .15 + Math.sin(t * Math.PI) * .7 : .4 + Math.sin(t * Math.PI) * .5 + (i % 3) * .08, position.z + Math.sin(a) * r);
        value.rotation.set(i + t * 3, a, t * 2); value.scale.set(healing ? .05 : .035, healing ? .11 : big ? .18 : .11, .025);
        value.material.opacity = fade * .85;
      });
      impact.forEach((value, i) => {
        const p = position.clone().add(point(0, .55, 0)), reach = (big ? .58 : .42) * (1 + burst * .3), angle = i ? -.7 : .7;
        segment(value, p.clone().add(point(-Math.cos(angle) * reach, -Math.sin(angle) * reach, .02)), p.clone().add(point(Math.cos(angle) * reach, Math.sin(angle) * reach, .02)), i ? .025 : .045);
        value.material.opacity = t < .6 ? (1 - t / .6) * .95 : 0;
      });
    }, onFinish);
  }

  async function field({ action, field: value, initial = false }) {
    if (!value || action === 'create' && value.dispelEvery) return;
    const consuming = action === 'consume', ending = action === 'expire' || action === 'remove';
    const pulse = action === 'pulse', shanhe = value.skillId === 'zixia_zhenshanhe';
    const color = consuming ? 0x64b9e0 : shanhe ? GOLD : pulse ? 0x8f73cf : value.skillId === 'zixia_pocangqiong' ? 0x50bdd1 : 0x5ba3d5;
    const radius = Math.max(.5, Math.min(3, (value.radius || 1) + .5)), center = boardWorld(value, .14, getBoard()), job = begin('field-' + action);
    const duration = ending ? 160 : consuming ? 520 : pulse ? initial ? 500 : 360 : 420;
    if (reduced() || !job) {
      if (!job) return;
      const rim = ring(job, radius, color, .055); rim.position.copy(center);
      await run(job, 120, t => { rim.material.opacity = Math.sin(t * Math.PI) * .7; }); return;
    }
    const rim = ring(job, radius, color, consuming ? .11 : .08), wave = ring(job, radius, WHITE, .035);
    rim.position.copy(center); wave.position.copy(center).add(point(0, .018, 0));
    const arcs = ending ? [] : [0, 1, 2].map(i => {
      const arc = ring(job, radius * .78, pulse ? 0x4fc3c7 : color, .07, TAU / 5, i * TAU / 3);
      arc.position.copy(center).add(point(0, .035, 0)); return arc;
    });
    const shards = ending ? [] : particles(job, consuming ? 12 : shanhe ? 8 : 9, color);
    const cage = shanhe && !consuming && !ending ? [0, Math.PI / 2].map(angle => {
      const arc = ring(job, radius * .9, 0x94d4e0, .045, Math.PI);
      arc.rotation.set(0, angle, 0); arc.position.copy(center); arc.scale.y = .6; return arc;
    }) : [];
    await run(job, duration, t => {
      const opened = ease(t), alpha = Math.sin(Math.PI * t) ** .65;
      const expansion = consuming ? t < .24 ? 1 - t / .24 * .65 : .35 + ease((t - .24) / .76) * .68
        : pulse ? .25 + opened * .75 : .15 + opened * .85;
      rim.scale.setScalar(ending ? 1 : expansion); rim.material.opacity = ending ? (1 - t) * .55 : alpha * .85;
      wave.scale.setScalar(ending ? 1 : consuming ? Math.max(.05, expansion - .12) : Math.max(.05, expansion - .17)); wave.material.opacity = alpha * .8;
      arcs.forEach((arc, i) => { arc.rotation.z = (pulse ? -1 : 1) * t * Math.PI * .9; arc.scale.setScalar(.75 + opened * .25); arc.material.opacity = alpha * (pulse ? .85 : .5); });
      cage.forEach(arc => { arc.scale.set(1, .1 + opened * .5, 1); arc.material.opacity = alpha * .55; });
      shards.forEach((shard, i) => {
        const a = shard.userData.phase + (pulse ? -t * 1.2 : t * .35);
        const release = consuming ? clamp((t - .2) / .65) : opened;
        const r = consuming ? .35 + ease(release) * (radius * .85 - .35) : radius * (.45 + opened * .44);
        shard.position.set(center.x + Math.cos(a) * r, consuming ? .25 + Math.sin(release * Math.PI) * (.5 + i % 3 * .12) : .15 + Math.sin(t * Math.PI) * (shanhe ? 1.1 : .55) + i % 3 * .10, center.z + Math.sin(a) * r);
        shard.rotation.set(pulse ? t * 2 : .2, a, consuming ? -.5 + release : t * .35);
        shard.scale.set(consuming ? .045 : .035, consuming ? .25 : shanhe ? .22 : .15, .025);
        shard.material.opacity = alpha * .8;
      });
    });
  }

  function trail({ actor, kind = 'move', charging = false }) {
    if (reduced() || disposed) return { update() {}, dispose() {} };
    const job = begin('move'); if (!job) return { update() {}, dispose() {} };
    const color = charging ? COLORS.aoxue : kind === 'evade' ? 0x78cbd2 : 0x9caba3;
    const values = particles(job, charging || kind === 'evade' ? 8 : 4, color), history = [];
    return {
      update(t, position) {
        if (job.done) return;
        history.unshift(position.clone()); if (history.length > 20) history.pop();
        values.forEach((value, i) => {
          const at = history[Math.min(history.length - 1, 1 + i * 2)], a = value.userData.phase;
          value.position.copy(at).add(point(Math.cos(a) * .14, .13 + Math.sin(t * Math.PI) * (kind === 'evade' ? .27 : .09), Math.sin(a) * .14));
          const s = (charging ? .12 : kind === 'evade' ? .10 : .065) * (1 - i / (values.length + 1));
          value.scale.set(s, kind === 'evade' ? s * 1.8 : s * .6, s); value.rotation.y = t * 4 + i;
          value.material.opacity = Math.sin(t * Math.PI) * (1 - i / (values.length + 1)) * .55;
        });
      },
      dispose() { finish(job); },
    };
  }
  function cancel() { for (const job of [...active]) finish(job); }
  function dispose() { cancel(); disposed = true; }
  return { cast, hit, field, trail, cancel, dispose };
}

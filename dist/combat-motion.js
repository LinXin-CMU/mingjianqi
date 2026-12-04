/** Presentation only. No game-state mutations, dependencies, or uncaught cancellation promises. */
// Base milliseconds at standard speed. Attack weight and reading time are separate.
const DEFAULT_TIMING = Object.freeze({ announce: 320, windup: 0, cast: 500, impact: 560, number: 820, recoil: 350 });
const SKILL_TIMING = Object.freeze({
  strike: { announce: 300, cast: 440, impact: 500, number: 760, recoil: 300 },
  staff: { announce: 300, cast: 500, impact: 520, number: 780, recoil: 320 },
  bolt: { cast: 560, impact: 580 },
  heavy: { announce: 440, windup: 380, cast: 520, impact: 840, number: 1100, recoil: 540 },
  burst: { announce: 460, windup: 520, cast: 600, impact: 940, number: 1200, recoil: 580 },
  breach: { announce: 360, windup: 180, cast: 460, impact: 650, number: 880, recoil: 390 },
  seal: { announce: 400, windup: 260, cast: 580, impact: 720, number: 920, recoil: 360 },
  heal: { announce: 340, windup: 180, cast: 540, impact: 620, number: 1020, recoil: 430 },
  cleanse: { announce: 420, windup: 320, cast: 620, impact: 800, number: 1120, recoil: 500 },
  ironwall: { cast: 820, impact: 640, number: 900, recoil: 440 },
  barrier: { cast: 880, impact: 700, number: 960, recoil: 480 },
  clarity: { cast: 560, impact: 620, number: 1000, recoil: 360 },
  rally: { cast: 640, impact: 560, number: 820, recoil: 400 },
  guard: { cast: 760, impact: 680, number: 960, recoil: 460 },
  firstaid: { announce: 180, cast: 300, impact: 560, number: 1000, recoil: 320 },
  evade: { announce: 240, cast: 320, impact: 420, number: 1000, recoil: 250 },
  recover: { announce: 300, windup: 120, cast: 560, impact: 640, number: 1100, recoil: 380 },
  wait: { announce: 240, cast: 360 },
});
// Clock mode changes actor after every skill. Keep its announcements brief,
// while heavy attacks retain a longer wind-up and readable impact than jabs.
const COMPACT_DEFAULT_TIMING = Object.freeze({ announce: 80, windup: 0, cast: 300, impact: 320, number: 480, recoil: 200 });
const COMPACT_SKILL_TIMING = Object.freeze({
  strike: { announce: 60, cast: 280, impact: 320, number: 480, recoil: 220 },
  staff: { announce: 70, cast: 300, impact: 320, number: 480, recoil: 200 },
  bolt: { cast: 330, impact: 360, number: 500, recoil: 220 },
  heavy: { announce: 100, windup: 240, cast: 380, impact: 600, number: 760, recoil: 360 },
  burst: { announce: 100, windup: 320, cast: 420, impact: 700, number: 820, recoil: 420 },
  breach: { announce: 80, windup: 120, cast: 320, impact: 420, number: 560, recoil: 260 },
  seal: { announce: 80, windup: 160, cast: 340, impact: 420, number: 540, recoil: 240 },
  heal: { announce: 60, windup: 80, cast: 300, impact: 360, number: 500, recoil: 220 },
  cleanse: { announce: 80, windup: 140, cast: 340, impact: 400, number: 540, recoil: 240 },
  ironwall: { announce: 60, cast: 400, impact: 260, number: 320, recoil: 180 },
  barrier: { announce: 60, cast: 420, impact: 280, number: 360, recoil: 200 },
  clarity: { announce: 60, cast: 300, impact: 240, number: 280, recoil: 160 },
  rally: { announce: 60, cast: 330, impact: 260, number: 320, recoil: 180 },
  guard: { announce: 60, cast: 400, impact: 280, number: 360, recoil: 200 },
  firstaid: { announce: 40, cast: 200, impact: 300, number: 500, recoil: 160 },
  evade: { announce: 60, cast: 220, impact: 220, number: 320, recoil: 160 },
  recover: { announce: 60, windup: 80, cast: 300, impact: 360, number: 520, recoil: 220 },
  wait: { announce: 40, cast: 160, impact: 160, number: 220, recoil: 120 },
});
const timingFor = (spec, compact = false) => compact
  ? ({ ...COMPACT_DEFAULT_TIMING, ...(COMPACT_SKILL_TIMING[spec?.motionId || spec?.id] || {}) })
  : ({ ...DEFAULT_TIMING, ...(SKILL_TIMING[spec?.motionId || spec?.id] || {}) });
const SCHOOL_GLOW = Object.freeze({
  zixia: ['#8bd9f0', '139,217,240'], taixu: ['#a7e7db', '167,231,219'],
  aoxue: ['#f4997d', '244,153,125'], huajian: ['#c5a0eb', '197,160,235'],
  lijing: ['#a3e7c6', '163,231,198'], bingxin: ['#f4b0d5', '244,176,213'],
  yunchang: ['#edc3e2', '237,195,226'], yijin: ['#f2d68c', '242,214,140'],
});

export function createCombatMotion({ board, layer, cue, roundOverlay, ribbon, svg, getSpeed = () => 1, profile = 'standard' } = {}) {
  void svg; // Effects use CSS primitives; no untrusted markup is injected.
  const compact = profile === 'compact';
  const doc = board?.ownerDocument || layer?.ownerDocument || globalThis.document;
  const media = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  const jobs = new Set(), temporary = new Set(), hiddenPawns = new Map(), focused = new Set();
  const snapshots = new Map(), lastCasts = new Map();
  let generation = 0, cueVersion = 0, roundVersion = 0, ribbonVersion = 0;
  const reduced = () => !!media?.matches;
  const idOf = unit => typeof unit === 'string' ? unit : unit?.id;
  const sideOf = unit => unit?.side === 'enemy' ? 'enemy' : unit?.side === 'player' ? 'player' : 'neutral';
  const sideName = side => side === 'enemy' ? '敌方' : side === 'player' ? '我方' : '战场';
  const readable = value => value == null ? '' : String(value);
  const safe = fn => async (...args) => { try { return await fn(...args); } catch { return undefined; } };

  function milliseconds(base, reducedBase = 80) {
    let speed = 1;
    try { speed = Number(getSpeed()) || 1; } catch { /* Default speed is safe. */ }
    const duration = reduced() ? (compact ? Math.min(base, reducedBase) : reducedBase) : base;
    return Math.max(20, Math.round(duration / Math.max(0.25, Math.min(4, speed))));
  }

  function pause(base, token = generation, reducedBase = 60) {
    if (token !== generation) return Promise.resolve(false);
    return new Promise(resolve => {
      let settled = false;
      const job = { stop: () => finish(false) };
      const finish = success => {
        if (settled) return;
        settled = true; clearTimeout(timer); jobs.delete(job);
        resolve(success && token === generation);
      };
      const timer = setTimeout(() => finish(true), milliseconds(base, reducedBase));
      jobs.add(job);
    });
  }

  function animate(element, frames, base, token = generation, options = {}) {
    if (!element || element.isConnected === false || token !== generation) return Promise.resolve(false);
    return new Promise(resolve => {
      let animation = null, timer = null, settled = false;
      const job = { stop: () => finish(false) };
      const finish = success => {
        if (settled) return;
        settled = true; clearTimeout(timer); jobs.delete(job);
        try { animation?.cancel(); } catch { /* Detached elements are harmless. */ }
        resolve(success && token === generation);
      };
      jobs.add(job);
      const { reducedDuration = 100, ...animationOptions } = options;
      const duration = milliseconds(base, reducedDuration);
      try {
        animation = element.animate(frames, { duration, easing: 'ease-out', fill: 'both', ...animationOptions });
        // Attach both handlers immediately: cancel() must never produce an unhandled rejection.
        animation.finished.then(() => finish(true), () => finish(false));
        timer = setTimeout(() => finish(true), duration + 180);
      } catch {
        timer = setTimeout(() => finish(true), duration);
      }
    });
  }

  function pawnFor(unit) {
    const id = idOf(unit);
    if (!id || !board) return null;
    return Array.from(board.querySelectorAll('.pawn[data-unit-id]')).find(el => el.dataset.unitId === String(id)) || null;
  }

  function cellFor(position) {
    if (!board || !Number.isFinite(position?.x) || !Number.isFinite(position?.y)) return null;
    return Array.from(board.querySelectorAll('.cell[data-x][data-y]')).find(el => Number(el.dataset.x) === position.x && Number(el.dataset.y) === position.y) || null;
  }

  function rectangle(element) {
    if (!element || !layer || element.isConnected === false || layer.isConnected === false) return null;
    const r = element.getBoundingClientRect(), parent = layer.getBoundingClientRect();
    if (!(r.width > 0 && r.height > 0)) return null;
    return { x: r.left - parent.left, y: r.top - parent.top, width: r.width, height: r.height,
      cx: r.left - parent.left + r.width / 2, cy: r.top - parent.top + r.height / 2 };
  }

  function centerFor(unit) {
    return rectangle(pawnFor(unit)) || rectangle(cellFor(unit));
  }

  function remember(unit) {
    const pawn = pawnFor(unit), r = rectangle(pawn), id = idOf(unit);
    if (pawn && r && id) snapshots.set(id, { template: pawn.cloneNode(true), rectangle: r, side: sideOf(unit) });
  }

  function appendEffect(className, position, side = 'neutral') {
    if (!layer || !doc || !position) return null;
    const el = doc.createElement('span');
    el.className = className; el.dataset.side = side; el.setAttribute('aria-hidden', 'true');
    el.style.left = position.cx + 'px'; el.style.top = position.cy + 'px';
    layer.append(el); temporary.add(el);
    return el;
  }

  function removeEffect(el) {
    if (!el) return;
    temporary.delete(el); el.remove();
  }

  function timeEffect(element, base, reducedBase = 160) {
    // CSS pseudo-elements and the WAAPI anchor finish together, at either speed.
    element?.style.setProperty('--effect-duration', milliseconds(base, reducedBase) + 'ms');
  }

  function tint(element, spec = {}, role = '', kind = '') {
    if (!element) return;
    const school = role || spec.fxRole || String(spec.skillId || spec.id || '').split('_')[0];
    const palette = kind === 'dot' ? SCHOOL_GLOW.huajian
      : ['guard', 'reflect', 'shield'].includes(kind) ? SCHOOL_GLOW.yijin
      : kind === 'dispel' ? SCHOOL_GLOW.zixia
      : kind === 'heal' && school !== 'yunchang' ? SCHOOL_GLOW.lijing
      : SCHOOL_GLOW[school];
    if (!palette) return;
    element.style.setProperty('--motion-color', palette[0]);
    element.style.setProperty('--motion-rgb', palette[1]);
    element.dataset.school = school;
  }

  // Short WAAPI particles share the same cancellation registry as numbers and
  // projectiles. A simultaneous multi-hit cannot create an unbounded layer.
  async function scatter(at, { kind = 'damage', side = 'neutral', spec = {}, role = '', count = 5, spread = 30 } = {}, duration, token) {
    if (reduced() || token !== generation || !at) return;
    const nodes = [], animations = [];
    const overScene = !!board?.closest?.('.scene-active');
    count = Math.min(8, overScene ? 4 : count);
    try {
      for (let i = 0; i < count && temporary.size < 80; i++) {
        const mote = appendEffect('motion-mote ' + kind, at, side);
        if (!mote) continue;
        nodes.push(mote); tint(mote, spec, role, kind);
        const angle = (i / count * Math.PI * 2) + .35;
        const distance = spread * (.7 + (i % 3) * .16);
        const x = Math.cos(angle) * distance;
        const healing = kind === 'heal' || kind === 'rescue';
        const y = healing ? -distance * 1.2 - 9 : Math.sin(angle) * distance * .7;
        const rotation = i * 47 - 24;
        mote.style.setProperty('--mote-size', (kind === 'rescue' ? 7 : healing ? 5 : i % 2 ? 4 : 3) + 'px');
        const frames = kind === 'consume'
          ? [{ opacity: 0, transform: `translate(${x * .65}px,${y * .65}px) rotate(${rotation}deg) scale(.6)` },
            { opacity: 1, transform: `translate(${x * .12}px,${y * .12}px) rotate(${rotation}deg) scale(.9)`, offset: .25 },
            { opacity: .95, transform: `translate(${x * .65}px,${y * .65}px) rotate(${rotation + 20}deg)`, offset: .55 },
            { opacity: 0, transform: `translate(${x}px,${y}px) rotate(${rotation + 45}deg) scale(.25)` }]
          : [{ opacity: 0, transform: `translate(0,3px) rotate(${rotation}deg) scale(.4)` },
            { opacity: 1, transform: `translate(${x * .24}px,${y * .24}px) rotate(${rotation}deg) scale(1)`, offset: .18 },
            { opacity: .85, transform: `translate(${x * .67}px,${y * .67}px) rotate(${rotation + 22}deg) scale(.9)`, offset: .56 },
            { opacity: 0, transform: `translate(${x}px,${y}px) rotate(${rotation + 55}deg) scale(.3)` }];
        animations.push(animate(mote, frames, duration, token));
      }
      await Promise.all(animations);
    } finally { nodes.forEach(removeEffect); }
  }

  async function burstEcho(at, spec, side, duration, token) {
    if (!spec.isBurst || reduced() || token !== generation) return;
    const rescue = spec.type === 'heal';
    const echo = appendEffect('motion-impact burst-echo' + (rescue ? ' heal rescue' : ''), at, side);
    if (!echo) return;
    tint(echo, spec, '', rescue ? 'heal' : ''); timeEffect(echo, duration);
    try {
      await animate(echo, [{ opacity: 0, transform: 'scale(.45)' },
        { opacity: .95, transform: 'scale(.78)', offset: .26 },
        { opacity: .75, transform: 'scale(1)', offset: .65 },
        { opacity: 0, transform: 'scale(1.18)' }], duration, token);
    } finally { removeEffect(echo); }
  }

  function ghostFrom(template, r, side) {
    if (!template || !r || !layer) return null;
    const ghost = template.cloneNode(true);
    ghost.removeAttribute('id'); ghost.removeAttribute('data-unit-id');
    ghost.querySelectorAll('[id]').forEach(el => el.removeAttribute('id'));
    ghost.classList.remove('selected', 'actor-active', 'target-active');
    ghost.classList.add('motion-ghost'); ghost.dataset.side = side;
    ghost.setAttribute('aria-hidden', 'true'); ghost.style.pointerEvents = 'none';
    Object.assign(ghost.style, { position: 'absolute', left: r.x + 'px', top: r.y + 'px',
      width: r.width + 'px', height: r.height + 'px', maxWidth: 'none', margin: '0', visibility: 'visible' });
    layer.append(ghost); temporary.add(ghost);
    return ghost;
  }

  function hidePawn(pawn, token) {
    const entry = { value: pawn.style.visibility, token };
    hiddenPawns.set(pawn, entry); pawn.style.visibility = 'hidden';
    return () => {
      if (hiddenPawns.get(pawn) !== entry) return;
      pawn.style.visibility = entry.value; hiddenPawns.delete(pawn);
    };
  }

  function clearFocus() {
    for (const el of focused) el.classList.remove('actor-active', 'target-active', 'acting-cell', 'target-cell');
    focused.clear();
    board?.querySelectorAll('.actor-active,.target-active,.acting-cell,.target-cell').forEach(el => {
      el.classList.remove('actor-active', 'target-active', 'acting-cell', 'target-cell');
    });
  }

  function focus(actorId, targetId) {
    clearFocus();
    for (const [id, pawnClass, cellClass] of [[actorId, 'actor-active', 'acting-cell'], [targetId, 'target-active', 'target-cell']]) {
      const pawn = pawnFor(id);
      if (!pawn) continue;
      pawn.classList.add(pawnClass); focused.add(pawn);
      const cell = pawn.closest('.cell');
      if (cell) { cell.classList.add(cellClass); focused.add(cell); }
    }
  }

  function textChild(parent, className, content) {
    if (!parent || !doc) return;
    const child = doc.createElement('span'); child.className = className;
    child.textContent = readable(content); parent.append(child);
  }

  function message({ side = 'neutral', title = '', subtitle = '', kind = '' } = {}) {
    if (ribbon) {
      ribbon.dataset.side = side; ribbon.dataset.kind = readable(kind); ribbon.hidden = false;
      ribbon.textContent = readable(title) + (subtitle ? ' · ' + readable(subtitle) : '');
      ribbon.classList.add('visible');
    }
    if (kind === 'idle') return;
    if (!cue || !doc) return;
    const version = ++cueVersion, token = generation;
    cue.replaceChildren(); cue.dataset.side = side; cue.dataset.kind = readable(kind); cue.hidden = false;
    textChild(cue, 'cue-side', sideName(side));
    textChild(cue, 'cue-title', title);
    textChild(cue, 'cue-subtitle', subtitle);
    cue.classList.toggle('center', kind === 'turn');
    cue.classList.remove('enter', 'visible');
    void cue.offsetWidth;
    cue.classList.add('enter');
    const hold = compact
      ? kind === 'turn' ? 600 : kind === 'complete' ? 450 : kind === 'move' ? 600 : 1100
      : kind === 'turn' ? 1100 : kind === 'complete' ? 1050 : kind === 'move' ? 1600 : 2500;
    cue.style.setProperty('--cue-enter-duration', milliseconds(compact ? 120 : 190, 0) + 'ms');
    pause(hold, token, kind === 'turn' ? 650 : kind === 'complete' ? 750 : 1100).then(active => {
      if (active && version === cueVersion) cue.classList.remove('enter', 'visible');
    });
  }

  function cancel() {
    generation++; cueVersion++; roundVersion++; ribbonVersion++;
    for (const job of Array.from(jobs)) job.stop();
    for (const [pawn, entry] of hiddenPawns) pawn.style.visibility = entry.value;
    hiddenPawns.clear();
    for (const node of temporary) node.remove();
    temporary.clear(); snapshots.clear(); lastCasts.clear(); clearFocus();
    if (cue) { cue.classList.remove('enter', 'visible'); cue.hidden = true; }
    if (roundOverlay) { roundOverlay.classList.remove('enter', 'visible'); roundOverlay.hidden = true; }
    if (ribbon) { ribbon.classList.remove('enter', 'visible'); ribbon.textContent = ''; }
  }

  const move = safe(async (unit, path = [], { kind = 'move' } = {}) => {
    const token = generation, pawn = pawnFor(unit), start = rectangle(pawn);
    if (!pawn || !start || !Array.isArray(path) || !path.length) return;
    const origin = rectangle(pawn.closest('.cell')) || rectangle(cellFor(unit));
    const offset = { x: origin ? start.cx - origin.cx : 0, y: origin ? start.cy - origin.cy : 0 };
    const points = [{ cx: start.cx, cy: start.cy }];
    for (const square of path) {
      const r = rectangle(cellFor(square));
      const point = r && { cx: r.cx + offset.x, cy: r.cy + offset.y };
      if (point && Math.hypot(point.cx - points.at(-1).cx, point.cy - points.at(-1).cy) > 1) points.push(point);
    }
    if (points.length < 2) return;
    remember(unit); focus(idOf(unit));
    if (reduced()) { await animate(pawn, [{ opacity: 1 }, { opacity: 0.65 }, { opacity: 1 }], 140, token); return; }
    const ghost = ghostFrom(pawn, start, sideOf(unit));
    if (!ghost) return;
    ghost.classList.add('motion-' + kind);
    const restore = hidePawn(pawn, token), trails = [];
    try {
      for (let i = 1; i < points.length; i++) {
        const from = points[i - 1], to = points[i], trail = appendEffect('motion-trail', from, sideOf(unit));
        if (!trail) continue;
        trail.style.setProperty('--trail-length', Math.hypot(to.cx - from.cx, to.cy - from.cy) + 'px');
        trail.style.setProperty('--angle', Math.atan2(to.cy - from.cy, to.cx - from.cx) * 180 / Math.PI + 'deg');
        trail.style.opacity = '0.25'; trails.push(trail);
      }
      const frames = points.map((p, i) => ({ transform: 'translate(' + (p.cx - start.cx) + 'px,' + (p.cy - start.cy) + 'px)',
        offset: i / (points.length - 1), easing: 'cubic-bezier(.24,.65,.3,1)' }));
      if (kind === 'evade' && points.length === 2) {
        const dx = points[1].cx - start.cx, dy = points[1].cy - start.cy;
        frames.splice(1, 0,
          { transform: 'translate(' + dx * .12 + 'px,' + dy * .12 + 'px) scale(.94)', opacity: .4, offset: .2 },
          { transform: 'translate(' + dx + 'px,' + dy + 'px)', opacity: .82, offset: .74 });
        frames[0].opacity = 1; frames.at(-1).opacity = 1;
      }
      const duration = compact
        ? kind === 'evade' ? 360 : kind === 'push' ? 260 : kind === 'undo' ? 220 : 120 + (points.length - 1) * 150
        : kind === 'evade' ? 620 : kind === 'push' ? 480 : kind === 'undo' ? 380 : 140 + (points.length - 1) * 320;
      await animate(ghost, frames, duration, token, { easing: kind === 'push' ? 'cubic-bezier(.08,.65,.2,1)' : 'linear' });
    } finally { restore(); removeEffect(ghost); trails.forEach(removeEffect); }
  });

  const announce = safe(async ({ actor, target, skill, prefix = '' } = {}) => {
    const token = generation, spec = typeof skill === 'string' ? { id: skill, name: skill } : skill || {};
    remember(actor); remember(target); focus(idOf(actor), idOf(target));
    const selfTarget = target && idOf(target) === idOf(actor);
    const targetText = target && !selfTarget ? ' → ' + sideName(sideOf(target)) + readable(target.name || target.role || '') : '';
    message({ side: sideOf(actor), title: prefix + (spec.name || '行动'),
      subtitle: readable(actor?.name || actor?.role || '') + targetText,
      kind: spec.type === 'heal' ? 'heal' : spec.id || spec.type || '' });
    await pause(timingFor(spec, compact).announce, token, compact ? 40 : 180);
  });

  async function windUp(pawn, at, side, spec, duration, token) {
    if (!duration) return token === generation;
    if (token !== generation) return false;
    const charge = appendEffect('motion-impact charge ' + (spec.motionId || spec.id || ''), at, side);
    tint(charge, spec);
    timeEffect(charge, duration);
    try {
      await Promise.all([
        animate(charge, [{ opacity: 0, transform: 'scale(1.15)' }, { opacity: .9, transform: 'scale(.8)', offset: .72 }, { opacity: 1, transform: 'scale(.7)' }], duration, token),
        animate(pawn, [{ filter: 'brightness(1)', transform: 'scale(1)' },
          { filter: 'brightness(1.4)', transform: 'scale(.94)', offset: .65 },
          { filter: 'brightness(1.8)', transform: 'scale(.97)' }], duration, token),
      ]);
      return token === generation;
    } finally { removeEffect(charge); }
  }

  const cast = safe(async ({ actor, target, skill, aim } = {}) => {
    const token = generation, spec = { ...(typeof skill === 'string' ? { id: skill } : skill || {}), fxRole: actor?.role }, timing = timingFor(spec, compact);
    const motionId = spec.motionId || spec.id;
    if (motionId === 'wait' || spec.type === 'wait') { await pause(timing.cast, token, 100); return; }
    // Retreats are performed by move(); never send a projectile ahead of the
    // character, even when a caller accidentally invokes the cast path too.
    if (spec.effect === 'retreat') return;
    const from = centerFor(actor), to = aim ? rectangle(cellFor(aim)) : centerFor(target);
    if (!from || !to) return;
    const pawn = pawnFor(actor), side = sideOf(actor);
    remember(actor); remember(target); lastCasts.set(idOf(target), spec);
    focus(idOf(actor), idOf(target));
    const healing = spec.type === 'heal' || ['heal', 'cleanse', 'firstaid', 'recover'].includes(motionId);
    const tacticalKind = ['ironwall', 'rally', 'barrier', 'clarity', 'evade'].includes(motionId) ? motionId : '';
    const guard = motionId === 'guard' || (!tacticalKind && !healing && spec.type === 'reaction');
    const melee = spec.range === 1 || ['strike', 'heavy', 'breach'].includes(motionId);
    const dx = to.cx - from.cx, dy = to.cy - from.cy, length = Math.hypot(dx, dy) || 1;
    if (reduced()) {
      await animate(pawn, [{ opacity: 0.7 }, { opacity: 1 }], 130, token);
      return;
    }
    if (spec.effect === 'field' || spec.effect === 'explode') {
      // The field event owns the large landing/explosion at its true location.
      // Casting only gathers a little light around the caster.
      const charge = appendEffect('motion-impact charge field-charge', from, side);
      const duration = compact ? spec.effect === 'explode' ? 280 : 220 : 340;
      tint(charge, spec); timeEffect(charge, duration);
      try {
        await Promise.all([
          animate(charge, [{ opacity: 0, transform: 'scale(1)' }, { opacity: .85, transform: 'scale(.7)', offset: .7 }, { opacity: 0, transform: 'scale(.55)' }], duration, token),
          animate(pawn, [{ filter: 'brightness(1)' }, { filter: 'brightness(1.5)', offset: .7 }, { filter: 'brightness(1)' }], duration, token),
        ]);
      } finally { removeEffect(charge); }
      return;
    }
    if (tacticalKind) {
      const effect = appendEffect('motion-impact ' + tacticalKind, to, side);
      tint(effect, spec);
      const warm = tacticalKind === 'rally';
      const cleansing = tacticalKind === 'clarity' || tacticalKind === 'evade';
      timeEffect(effect, timing.cast);
      const frames = warm
        ? [{ opacity: 0, transform: 'scale(.4) rotate(-12deg)' }, { opacity: .45, transform: 'scale(.6) rotate(-8deg)', offset: .3 },
          { opacity: 1, transform: 'scale(1.12) rotate(0deg)', offset: .57 }, { opacity: .75, transform: 'scale(1.18) rotate(6deg)', offset: .85 }, { opacity: .4, transform: 'scale(1.25) rotate(8deg)' }]
        : cleansing
          ? [{ opacity: 0, transform: 'scale(.55) rotate(-12deg)' }, { opacity: 1, transform: 'scale(1) rotate(0deg)', offset: .3 },
            { opacity: .95, transform: 'scale(1.12) rotate(12deg)', offset: .7 }, { opacity: .3, transform: 'scale(1.2) rotate(18deg)' }]
          : [{ opacity: 0, transform: 'scale(.45)' }, { opacity: .65, transform: 'scale(.78)', offset: .28 },
            { opacity: 1, transform: 'scale(1.06)', offset: .55 }, { opacity: 1, transform: 'scale(1)', offset: .82 }, { opacity: .75, transform: 'scale(1)' }];
      try {
        await Promise.all([
          animate(effect, frames, timing.cast, token),
          animate(pawn, [{ filter: 'brightness(1)' }, { filter: 'brightness(1.6)', offset: warm ? .55 : .45 },
            { filter: 'brightness(1.35)', offset: .78 }, { filter: 'brightness(1)' }], timing.cast, token),
        ]);
      } finally { removeEffect(effect); }
      return;
    }
    if (guard) {
      const shield = appendEffect('motion-impact shield', to, side);
      tint(shield, spec, '', 'guard');
      timeEffect(shield, timing.cast);
      try { await animate(shield, [{ opacity: 0, transform: 'scale(.35)' }, { opacity: 1, transform: 'scale(1.08)', offset: .45 },
        { opacity: 1, transform: 'scale(1)', offset: .82 }, { opacity: .7, transform: 'scale(1)' }], timing.cast, token); }
      finally { removeEffect(shield); }
      return;
    }
    // A reset during the wind-up must never start a late projectile or strike.
    if (!await windUp(pawn, from, side, spec, timing.windup, token) || token !== generation) return;
    if (melee) {
      const heavy = motionId === 'heavy' || (spec.isBurst && !healing);
      const reach = Math.min(heavy ? 28 : 22, length * .35), x = dx / length * reach, y = dy / length * reach;
      const slash = appendEffect('motion-impact slash' + (heavy ? ' heavy' : ''), to, side);
      tint(slash, spec);
      timeEffect(slash, timing.cast * .55);
      if (slash) {
        slash.style.setProperty('--angle', Math.atan2(dy, dx) * 180 / Math.PI + 'deg');
        slash.style.setProperty('--effect-delay', milliseconds(timing.cast * .45) + 'ms');
      }
      try {
        await Promise.all([
          burstEcho(to, spec, side, timing.cast, token),
          animate(pawn, [{ transform: 'translate(0,0)' }, { transform: 'translate(' + (-x * .2) + 'px,' + (-y * .2) + 'px)', offset: .3 },
            { transform: 'translate(' + x + 'px,' + y + 'px) scale(' + (heavy ? '1.12' : '1.06') + ')', offset: .68 },
            { transform: 'translate(' + (x * .8) + 'px,' + (y * .8) + 'px)', offset: heavy ? .84 : .76 }, { transform: 'translate(0,0)' }], timing.cast, token),
          animate(slash, [{ opacity: 0, transform: 'scale(.35)' }, { opacity: 0, transform: 'scale(.5)', offset: .45 },
            { opacity: 1, transform: 'scale(' + (heavy ? '1.32' : '1.12') + ')', offset: .68 },
            { opacity: .85, transform: 'scale(' + (heavy ? '1.38' : '1.2') + ')', offset: .83 }, { opacity: 0, transform: 'scale(1.45)' }], timing.cast, token),
        ]);
      } finally { removeEffect(slash); }
      return;
    }
    const kind = healing ? (motionId === 'cleanse' ? 'heal cleanse' : 'heal') : motionId === 'seal' ? 'seal' : spec.isBurst || motionId === 'burst' ? 'burst' : motionId === 'breach' ? 'breach' : '';
    const projectile = appendEffect('motion-projectile' + (kind ? ' ' + kind : '') + (spec.isBurst ? ' burst-cast' : ''), from, side);
    const trail = appendEffect('motion-trail', from, side);
    tint(projectile, spec, '', healing ? 'heal' : ''); tint(trail, spec, '', healing ? 'heal' : '');
    const angle = Math.atan2(dy, dx) * 180 / Math.PI + 'deg';
    projectile?.style.setProperty('--angle', angle);
    if (trail) { trail.style.setProperty('--angle', angle); trail.style.setProperty('--trail-length', length + 'px'); }
    try {
      await Promise.all([
        burstEcho(healing ? to : from, spec, side, timing.cast, token),
        animate(projectile, [{ opacity: 0, transform: 'translate(0,0) scale(.5)' },
          { opacity: 1, transform: 'translate(' + (dx * .14) + 'px,' + (dy * .14 - (healing ? 6 : 0)) + 'px) scale(1)', offset: motionId === 'firstaid' ? .1 : .2 },
          { opacity: 1, transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + (spec.isBurst || motionId === 'burst' ? '1.3' : '1.1') + ')' }], timing.cast, token, { easing: 'cubic-bezier(.35,0,.25,1)' }),
        animate(trail, [{ opacity: 0 }, { opacity: .55, offset: .5 }, { opacity: 0 }], timing.cast, token),
        animate(pawn, [{ filter: 'brightness(1.3)' }, { filter: 'brightness(1.55)', offset: .25 }, { filter: 'brightness(1)' }], timing.cast * .8, token),
      ]);
    } finally { removeEffect(projectile); removeEffect(trail); }
  });

  const hit = safe(async ({ actor, target, type = 'damage', amount, skill, skillId, periodic = false, guarded = false, blockedByYu = false, reflected = false, label = '' } = {}) => {
    const token = generation, id = idOf(target), pawn = pawnFor(target), snapshot = snapshots.get(id);
    const at = centerFor(target) || snapshot?.rectangle;
    if (!at) return;
    // The 3D scene performs its own casts, so lastCasts can be empty. Explicit
    // event metadata is authoritative for both rendering paths.
    const previousCast = lastCasts.get(id) || {}, supplied = typeof skill === 'object' && skill ? skill : {};
    const hasSuppliedSkill = typeof skill === 'object' && skill !== null;
    const castSpec = { ...previousCast, ...supplied, skillId: skillId || supplied.skillId || supplied.id || previousCast.skillId || previousCast.id,
      id: supplied.id || previousCast.id,
      motionId: hasSuppliedSkill ? supplied.motionId : previousCast.motionId,
      isBurst: hasSuppliedSkill ? !!supplied.isBurst : (!skillId || skillId === (previousCast.skillId || previousCast.id)) && !!previousCast.isBurst,
      fxRole: actor?.role || String(skillId || supplied.skillId || supplied.id || '').split('_')[0] };
    const motionId = castSpec.motionId || castSpec.id;
    const side = sideOf(target), overScene = !!board?.closest?.('.scene-active');
    const completed = type === 'status' && label === '行动结束';
    const tacticalKind = ['ironwall', 'rally', 'barrier', 'clarity'].includes(motionId) ? motionId : '';
    const useTactical = !completed && tacticalKind && (type === 'guard' || type === 'status');
    const protection = type === 'guard' || blockedByYu || (!completed && type === 'status' && motionId === 'guard');
    const statusKind = readable(label).includes('驱散') ? 'dispel' : readable(label).includes('解控') ? 'cleanse' : label === '封招' ? 'seal' : label === '治疗减半' ? 'breach' : '';
    const rescue = type === 'heal' && !periodic && !reflected && castSpec.isBurst && Number(amount) > 0;
    const weighty = rescue || (type === 'damage' && !periodic && !blockedByYu && !reflected && (castSpec.isBurst
      || ['heavy', 'burst'].includes(motionId) || ['detonate', 'explode', 'chargeFinish'].includes(castSpec.effect)
      || castSpec.power >= 40 || Number(amount) >= 40));
    const timing = compact
      ? type === 'dot' || periodic ? { impact: 320, number: 480, recoil: 160 }
        : type === 'miss' ? { impact: 200, number: 320, recoil: 0 }
        : completed ? { impact: 160, number: 220, recoil: 0 }
        : type === 'death' ? { impact: 420, number: 640, recoil: 560 }
        : type === 'status' && !useTactical && !protection ? { impact: 180, number: 240, recoil: 140 }
        : timingFor(castSpec, true)
      : type === 'dot' || periodic ? { impact: 580, number: 1050, recoil: 220 }
        : type === 'miss' ? { impact: 500, number: 1100, recoil: 0 }
        : completed ? { impact: 360, number: 700, recoil: 0 }
        : type === 'death' ? { impact: 700, number: 1150, recoil: 920 }
        : type === 'status' && !useTactical && !protection ? { impact: 640, number: statusKind ? 1000 : 900, recoil: 340 }
        : timingFor(castSpec);
    const kind = reflected ? 'reflect' : type === 'dot' ? 'dot' : type === 'miss' ? 'miss' : completed ? 'complete' : type === 'heal' ? 'heal' : useTactical ? tacticalKind : protection ? 'shield'
      : type === 'status' ? 'status' : type === 'death' ? 'death' : guarded ? 'block' : 'damage';
    const impactKind = reflected ? 'reflect' : type === 'dot' ? 'dot' : type === 'miss' ? 'miss' : completed ? 'complete' : type === 'death' ? 'death' : type === 'heal' ? (motionId === 'cleanse' ? 'heal cleanse' : 'heal')
      : useTactical ? tacticalKind : protection || guarded ? 'shield' : statusKind || (type === 'status' ? 'status'
        : motionId === 'seal' ? 'seal' : castSpec.range === 1 ? 'slash' : 'burst');
    const burstClass = weighty && castSpec.isBurst ? ' burst-feedback' : '';
    const impact = appendEffect('motion-impact ' + impactKind + (weighty ? ' weighty' : '') + (rescue ? ' rescue' : '') + burstClass + (overScene ? ' over-scene' : ''), at, type === 'damage' ? (side === 'player' ? 'enemy' : 'player') : side);
    const transfer = type === 'status' && readable(label).startsWith('转出')
      && (castSpec.effect === 'balance' || castSpec.skillId === 'lijing_tingfeng');
    // Tingfeng can transfer HP out while a neighboring ally is healed. Give
    // only the transfer caption its own lower lane; effects keep their center.
    const numberAt = transfer ? { ...at, cy: at.cy + at.height / 2 + 18 } : at;
    const number = appendEffect('motion-number ' + kind + (weighty ? ' weighty' : '') + (rescue ? ' rescue' : '') + burstClass + (transfer ? ' transfer' : ''), numberAt, side);
    tint(impact, castSpec, '', reflected ? 'reflect' : protection || guarded ? 'guard' : type === 'dot' ? 'dot' : type === 'heal' ? 'heal' : statusKind);
    timeEffect(impact, timing.impact, 180);
    if (number) {
      number.dataset.kind = kind;
      const value = Number.isFinite(Number(amount)) && amount != null ? Math.max(0, Number(amount)) : null;
      const numeric = (type === 'damage' || type === 'dot' || type === 'heal') && value !== null;
      textChild(number, 'motion-value', numeric ? (type === 'heal' ? '+' : '−') + value
        : readable(label || (type === 'miss' ? '闪避 · 未受伤' : type === 'guard' ? '护持' : type === 'death' ? '倒下' : type === 'status' ? '状态变化' : '命中')));
      if (numeric && type === 'dot') textChild(number, 'motion-detail', readable(label || '持续伤害'));
      else if (numeric && reflected) textChild(number, 'motion-detail', '反弹');
    }
    let deathGhost = null;
    if (type === 'death' && !pawn && snapshot) {
      const r = { ...snapshot.rectangle, x: at.cx - snapshot.rectangle.width / 2, y: at.cy - snapshot.rectangle.height / 2 };
      deathGhost = ghostFrom(snapshot.template, r, snapshot.side);
    }
    const visiblePawn = pawn || deathGhost;
    try {
      const animations = [
        animate(impact, reduced() ? [{ opacity: .5 }, { opacity: 0 }] : [{ opacity: 0, transform: 'scale(.4)' },
          { opacity: 1, transform: 'scale(1)', offset: .16 }, { opacity: weighty ? .95 : .7, transform: 'scale(1.08)', offset: weighty ? .55 : .42 },
          { opacity: 0, transform: 'scale(1.4)' }], timing.impact, token, { reducedDuration: 180 }),
        // The middle of the number animation is deliberately still: users can read the result.
        animate(number, transfer ? reduced()
          ? [{ opacity: 1, transform: 'translate(-50%,0)' }, { opacity: 1, transform: 'translate(-50%,0)', offset: .85 }, { opacity: 0, transform: 'translate(-50%,0)' }]
          : [{ opacity: 0, transform: 'translate(-50%,-10%) scale(.9)' },
            { opacity: 1, transform: 'translate(-50%,0) scale(1)', offset: .16 },
            { opacity: 1, transform: 'translate(-50%,0) scale(1)', offset: .76 },
            { opacity: 0, transform: 'translate(-50%,45%) scale(.98)' }]
          : reduced() ? [{ opacity: 1, transform: 'translate(-50%,-70%)' },
          { opacity: 1, transform: 'translate(-50%,-70%)', offset: .85 }, { opacity: 0, transform: 'translate(-50%,-70%)' }]
          : [{ opacity: 0, transform: 'translate(-50%,-35%) scale(' + (weighty ? '.55' : '.8') + ')' },
            { opacity: 1, transform: 'translate(-50%,-85%) scale(' + (weighty ? '1.17' : type === 'heal' ? '1' : '1.08') + ')', offset: .14 },
            { opacity: 1, transform: 'translate(-50%,-88%) scale(1)', offset: .3 },
            { opacity: 1, transform: 'translate(-50%,-88%) scale(1)', offset: .76 },
            { opacity: 0, transform: 'translate(-50%,-142%) scale(.97)' }], timing.number, token, { reducedDuration: Math.min(850, timing.number) }),
      ];
      if (!completed && !['miss', 'death'].includes(type)) animations.push(scatter(at, {
        kind: reflected ? 'reflect' : protection || guarded ? 'guard' : rescue ? 'rescue' : type === 'heal' ? 'heal' : type === 'dot' ? 'dot' : statusKind === 'dispel' ? 'dispel' : 'damage',
        spec: castSpec, side, count: weighty ? 8 : type === 'dot' ? 3 : 5, spread: weighty ? 39 : type === 'heal' ? 24 : 27,
      }, timing.impact, token));
      if (type === 'death') animations.push(animate(visiblePawn, reduced() ? [{ opacity: 0.6 }, { opacity: 0 }]
        : [{ opacity: .9, transform: 'scale(1)', filter: 'grayscale(.4)' }, { opacity: .8, transform: 'scale(.95)', filter: 'grayscale(1)', offset: .35 },
          { opacity: 0, transform: 'translateY(12px) rotate(12deg) scale(.45)', filter: 'grayscale(1)' }], timing.recoil, token, { reducedDuration: 280 }));
      else if (type === 'damage') animations.push(animate(visiblePawn, reduced() ? [{ opacity: 0.6 }, { opacity: 1 }]
        : [{ transform: 'translate(0,0)', filter: 'brightness(' + (weighty ? '2' : '1.7') + ')' },
          { transform: 'translate(' + (weighty ? '-6px,2px' : '-4px,1px') + ')', offset: .2 },
          { transform: 'translate(' + (weighty ? '6px,-2px' : '4px,-1px') + ')', offset: .4 },
          { transform: 'translate(-2px,0)', offset: .6 }, { transform: 'translate(0,0)', filter: 'brightness(1)' }], timing.recoil, token, { reducedDuration: 160 }));
      else if (!completed && type !== 'miss') animations.push(animate(visiblePawn, [{ filter: 'brightness(1)' }, { filter: 'brightness(1.5)', offset: .3 },
        { filter: 'brightness(1.2)', offset: .7 }, { filter: 'brightness(1)' }], timing.recoil, token, { reducedDuration: 160 }));
      await Promise.all(animations);
    } finally {
      removeEffect(impact); removeEffect(number); removeEffect(deathGhost);
      if (type === 'death' && token === generation) snapshots.delete(id);
    }
  });

  const field = safe(async ({ action = 'create', field: aura, initial = false, actor } = {}) => {
    if (!aura || !Number.isFinite(aura.radius) || !doc?.createElementNS) return;
    const token = generation, at = rectangle(cellFor(aura));
    if (!at) return;
    const xDirection = cellFor({ x: aura.x + 1, y: aura.y }) ? 1 : -1;
    const yDirection = cellFor({ x: aura.x, y: aura.y + 1 }) ? 1 : -1;
    const nextX = rectangle(cellFor({ x: aura.x + xDirection, y: aura.y }));
    const nextY = rectangle(cellFor({ x: aura.x, y: aura.y + yDirection }));
    const xBasis = nextX ? { x: (nextX.cx - at.cx) / xDirection, y: (nextX.cy - at.cy) / xDirection } : { x: at.width, y: 0 };
    const yBasis = nextY ? { x: (nextY.cx - at.cx) / yDirection, y: (nextY.cy - at.cy) / yDirection } : { x: 0, y: at.height };
    const radius = aura.radius + .5, consumed = action === 'consume', ending = action === 'expire' || action === 'remove';
    const duration = ending ? 180 : consumed ? compact ? 580 : 760 : action === 'pulse' ? initial ? 500 : 340 : 420;
    const effect = appendEffect('motion-field ' + (consumed ? 'consume' : ending ? 'expire' : action === 'pulse' ? 'pulse' : 'create'), at, aura.side);
    if (!effect) return;
    const spec = { id: aura.skillId }, kind = aura.dispelEvery ? 'dispel' : aura.reduction >= 50 ? 'guard' : '';
    tint(effect, spec, actor?.role, kind); timeEffect(effect, duration, 120);
    effect.dataset.field = aura.skillId || '';
    const svgNode = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svgNode.setAttribute('width', '1'); svgNode.setAttribute('height', '1'); svgNode.setAttribute('aria-hidden', 'true');
    svgNode.setAttribute('class', 'motion-field-lines');
    const pathAt = factor => Array.from({ length: 65 }, (_, index) => {
      const angle = index / 64 * Math.PI * 2, x = Math.cos(angle) * radius * factor, y = Math.sin(angle) * radius * factor;
      return (index ? 'L' : 'M') + (xBasis.x * x + yBasis.x * y).toFixed(2) + ',' + (xBasis.y * x + yBasis.y * y).toFixed(2);
    }).join(' ') + 'Z';
    for (const [scale, className] of [[1, 'field-edge'], [.72, 'field-script']]) {
      const path = doc.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('class', className); path.setAttribute('d', pathAt(scale));
      path.setAttribute('vector-effect', 'non-scaling-stroke'); svgNode.append(path);
    }
    effect.append(svgNode);
    const core = doc.createElement('span'); core.className = 'motion-field-core'; effect.append(core);
    const frames = reduced() ? [{ opacity: .65 }, { opacity: 0 }]
      : ending ? [{ opacity: .45, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(1.08)' }]
        : consumed ? [{ opacity: .2, transform: 'scale(1)' }, { opacity: .95, transform: 'scale(.58)', offset: .24 },
          { opacity: 1, transform: 'scale(.76)', offset: .36 }, { opacity: .85, transform: 'scale(1.04)', offset: .58 }, { opacity: 0, transform: 'scale(1.14)' }]
          : [{ opacity: 0, transform: 'scale(' + (action === 'pulse' && !initial ? '.42' : '.15') + ')' },
            { opacity: .95, transform: 'scale(.72)', offset: .35 }, { opacity: .9, transform: 'scale(1)', offset: .7 }, { opacity: 0, transform: 'scale(1.05)' }];
    try {
      await Promise.all([
        animate(effect, frames, duration, token, { reducedDuration: 120 }),
        ending ? Promise.resolve() : scatter(at, { kind: consumed ? 'consume' : aura.dispelEvery ? 'dispel' : aura.reduction >= 50 ? 'guard' : 'field', side: aura.side,
          spec, role: actor?.role, count: consumed ? 8 : 5, spread: Math.max(22, Math.min(85, radius * Math.hypot(xBasis.x, xBasis.y) * .8)) }, duration, token),
      ]);
    } finally { removeEffect(effect); }
  });

  const round = safe(async ({ number, side = 'player' } = {}) => {
    if (!roundOverlay || !doc) return;
    const token = generation, version = ++roundVersion;
    clearFocus(); roundOverlay.replaceChildren(); roundOverlay.dataset.side = side; roundOverlay.hidden = false;
    textChild(roundOverlay, 'round-kicker', '回合推进');
    textChild(roundOverlay, 'round-title', '第 ' + readable(number) + ' 轮');
    textChild(roundOverlay, 'round-subtitle', sideName(side) + '先手 · 重新选择行动顺序');
    roundOverlay.classList.add('enter');
    try {
      await animate(roundOverlay, reduced() ? [{ opacity: 0 }, { opacity: 1, offset: .12 }, { opacity: 1, offset: .88 }, { opacity: 0 }]
        : [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'translateY(0)', offset: .16 },
          { opacity: 1, transform: 'translateY(0)', offset: .84 }, { opacity: 0, transform: 'translateY(-5px)' }], compact ? 700 : 1400, token, { reducedDuration: compact ? 600 : 900 });
    } finally { if (version === roundVersion) { roundOverlay.hidden = true; roundOverlay.classList.remove('enter', 'visible'); } }
  });

  const turn = safe(async ({ side = 'player' } = {}) => {
    if (!ribbon) return;
    const token = generation, version = ++ribbonVersion;
    message({ side, title: side === 'enemy' ? '对手行动' : '轮到你行动',
      subtitle: side === 'enemy' ? '观察对方这一人的技能与位置变化' : '选择一名角色，用这人的费用安排出招', kind: 'turn' });
    ribbon.classList.add('visible', 'enter');
    try {
      await animate(ribbon, reduced() ? [{ opacity: 0.65 }, { opacity: 1 }]
        : [{ opacity: .3, filter: 'brightness(1.4)' }, { opacity: 1, filter: 'brightness(1)', offset: .3 }, { opacity: 1 }], compact ? 240 : 720, token, { reducedDuration: compact ? 180 : 420 });
    } finally { if (version === ribbonVersion) ribbon.classList.remove('enter'); }
  });

  const hold = safe(async (duration = compact ? 200 : 350) => pause(duration, generation, 120));
  return { cancel, focus, clearFocus, message, move, announce, cast, hit, field, round, turn, hold };
}

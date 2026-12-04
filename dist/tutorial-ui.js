const $ = id => document.getElementById(id);
const setText = (element, text) => {
  const value = String(text ?? '');
  if (element && element.textContent !== value) element.textContent = value;
};
let current = null, frame = 0, installed = false, maskLive = false;
let allowedElements = [], maskSignature = '';
const hotspots = new Map();
const bound = (value, min, max) => Math.max(min, Math.min(max, value));
const round = value => Math.round(value * 10) / 10;
const visible = element => !!element && !element.hidden && element.getClientRects().length > 0;

function roundedPath(rect, radius = 7) {
  const { x, y, width: w, height: h } = rect, r = Math.min(radius, w / 2, h / 2);
  return `M${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h - r}Q${x + w},${y + h} ${x + w - r},${y + h}H${x + r}Q${x},${y + h} ${x},${y + h - r}V${y + r}Q${x},${y} ${x + r},${y}Z`;
}
function rectangle(element, padding = 4) {
  if (!visible(element)) return null;
  const r = element.getBoundingClientRect();
  return { x: round(r.left - padding), y: round(r.top - padding), width: round(r.width + padding * 2), height: round(r.height + padding * 2) };
}
function clearMask() {
  maskLive = false; allowedElements = []; maskSignature = '';
  const mask = $('tutorial-mask');
  if (mask) mask.hidden = true;
  for (const button of hotspots.values()) button.remove();
  hotspots.clear();
}
function disposeGuide() {
  cancelAnimationFrame(frame); frame = 0; current = null;
  clearMask();
}
function scheduleMask() {
  if (!frame && current) frame = requestAnimationFrame(() => { frame = 0; refreshMask(); });
}
function pointHotspot(point, kind, unit = null) {
  if (!current?.project) return null;
  const project = current.project;
  const center = project(point, .09);
  if (!center || !Number.isFinite(center.x) || !Number.isFinite(center.y)) return null;
  const corners = [[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]].map(([dx,dy]) => project({ x: point.x + dx, y: point.y + dy }, .07));
  if (corners.some(p => !p || !Number.isFinite(p.x) || !Number.isFinite(p.y))) return null;
  let left = Math.min(...corners.map(p => p.x)), right = Math.max(...corners.map(p => p.x));
  let top = Math.min(...corners.map(p => p.y)), bottom = Math.max(...corners.map(p => p.y));
  if (unit) {
    const head = project(point, 1.35);
    if (head) { top = Math.min(top, head.y - 7); bottom = Math.max(bottom, center.y + 20); left = Math.min(left, head.x - 23); right = Math.max(right, head.x + 23); }
  }
  const width = Math.max(44, right - left + 8), height = Math.max(44, bottom - top + 8);
  const x = bound((left + right - width) / 2, 2, Math.max(2, innerWidth - width - 2));
  const y = bound((top + bottom - height) / 2, 2, Math.max(2, innerHeight - height - 2));
  return {
    key: `${kind}:${point.x},${point.y}`, point: { x: point.x, y: point.y },
    label: unit ? '攻击' + unit.name : '移动到' + String.fromCharCode(65 + point.x) + (point.y + 1),
    rect: { x: round(x), y: round(y), width: round(width), height: round(height) },
    outline: corners.map(p => `${round(p.x)},${round(p.y)}`).join(' '),
  };
}
function buildAnchors() {
  const { game, view, busy, pause, skillId, targetId, pendingMove, quickInput, moving } = current;
  const interactive = [], reading = [], board = [], seen = new Set();
  const add = (selector, actionable = true) => {
    const element = typeof selector === 'string' ? document.querySelector(selector) : selector;
    if (!visible(element) || seen.has(element)) return;
    if (actionable && element.disabled) return;
    const rect = rectangle(element);
    if (!rect) return;
    seen.add(element); (actionable ? interactive : reading).push({ element, rect });
  };
  add('#tick-value', false);
  add('#timeline', false);
  if (pause || view.stage === 'watch') {
    add('#actor-tabs', false);
    add('#skill-list [data-skill="zixia_liangyi"]', false);
    // Both pieces and the opponent's attack remain visible while observing time.
    // This opening is read-only; it never enables a second action while recovering.
    add('.arena-stage', false);
  } else if (busy || view.stage === 'complete') {
    add('.arena-stage', false);
  } else if (view.stage === 'first_turn' || view.stage === 'second_turn') {
    if (pendingMove) {
      add('#confirm-button'); add('#cancel-button');
    } else if (skillId) {
      add(`#skill-list [data-skill="${skillId}"]`, false);
      const opponent = game.units.find(unit => unit.id === (view.highlightTargetId || targetId));
      if (opponent) {
        add(`#target-options [data-target="${opponent.id}"]`);
        const marker = pointHotspot(opponent, 'target', opponent);
        if (marker) board.push(marker);
      }
      if (!quickInput && targetId) add('#confirm-button');
      add('#cancel-button');
    } else {
      if (view.canMove) add('#move-button');
      for (const id of view.highlightSkills?.length ? view.highlightSkills : view.allowedSkills || []) add(`#skill-list [data-skill="${id}"]`);
      if (moving && view.canMove) for (const point of (view.highlightCells || []).slice(0, 1)) {
        const marker = pointHotspot(point, 'move');
        if (marker) board.push(marker);
      }
      if (view.canWait && view.highlightWait) add('#wait-button');
    }
    if (view.stage === 'second_turn') add('#skill-list [data-skill="zixia_liangyi"]', false);
  }
  return { interactive, reading, board };
}
function refreshMask() {
  if (!current?.game?.tutorial || !current.view || document.querySelector('dialog[open]')) { clearMask(); return; }
  const mask = $('tutorial-mask');
  if (!mask) return;
  const { interactive, reading, board } = buildAnchors();
  mask.hidden = false; maskLive = true;
  allowedElements = interactive.map(value => value.element);
  const activeKeys = new Set(board.map(value => value.key));
  for (const [key, button] of hotspots) if (!activeKeys.has(key)) { button.remove(); hotspots.delete(key); }
  for (const marker of board) {
    let button = hotspots.get(marker.key);
    if (!button) {
      button = document.createElement('button'); button.type = 'button'; button.className = 'tutorial-hotspot';
      button.addEventListener('click', event => {
        event.preventDefault(); event.stopPropagation();
        if (maskLive && !current.busy && !current.pause && !document.querySelector('dialog[open]')) current.onCell?.(marker.point.x, marker.point.y);
      });
      $('tutorial-hotspots').append(button); hotspots.set(marker.key, button);
    }
    button.setAttribute('aria-label', marker.label);
    Object.assign(button.style, { left: marker.rect.x + 'px', top: marker.rect.y + 'px', width: marker.rect.width + 'px', height: marker.rect.height + 'px' });
  }
  const all = [...interactive, ...reading, ...board];
  const rects = all.map(value => value.rect);
  const width = innerWidth, height = innerHeight;
  const signature = JSON.stringify({ rects, width, height, readonly: reading.map(value => value.rect), outlines: board.map(value => value.outline) });
  if (signature !== maskSignature) {
    maskSignature = signature;
    mask.querySelector('svg').setAttribute('viewBox', `0 0 ${width} ${height}`);
    $('tutorial-mask-shade').setAttribute('d', `M0,0H${width}V${height}H0Z` + rects.map(rect => roundedPath(rect)).join(''));
    $('tutorial-mask-rings').innerHTML = interactive.map(({ rect }) => `<path d="${roundedPath(rect)}" class="tutorial-hole-ring"/>`).join('')
      + board.map(marker => `<path d="${roundedPath(marker.rect)}" class="tutorial-hole-ring"/><polygon points="${marker.outline}" class="tutorial-cell-ring"/>`).join('');
    $('tutorial-mask-readonly').innerHTML = reading.map(({ rect }) => `<path d="${roundedPath(rect)}" class="tutorial-readonly-hole"/>`).join('');
  }
}
function canReach(target) {
  return target instanceof Element && (target.closest('#tutorial-panel') || target.closest('.tutorial-hotspot') || allowedElements.some(element => element === target || element.contains(target)));
}
function installGuideEvents() {
  if (installed) return;
  installed = true;
  const intercept = event => {
    if (!maskLive || document.querySelector('dialog[open]') || canReach(event.target)) return;
    event.preventDefault(); event.stopImmediatePropagation();
  };
  document.addEventListener('pointerdown', intercept, true);
  document.addEventListener('click', intercept, true);
  document.addEventListener('keydown', event => {
    if (!maskLive || document.querySelector('dialog[open]')) return;
    if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); $('tutorial-exit-button').click(); return; }
    if (event.key === 'Tab') {
      const choices = [...document.querySelectorAll('#tutorial-panel button'), ...allowedElements, ...hotspots.values()].filter(element => visible(element) && !element.disabled);
      if (!choices.length) return;
      event.preventDefault();
      const index = choices.indexOf(document.activeElement), direction = event.shiftKey ? -1 : 1;
      choices[(index + direction + choices.length) % choices.length].focus();
    } else if (!canReach(event.target) && ['Enter',' ','ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)) {
      event.preventDefault(); event.stopImmediatePropagation();
    }
  }, true);
  window.addEventListener('resize', scheduleMask);
  window.addEventListener('scroll', scheduleMask, true);
  window.visualViewport?.addEventListener('resize', scheduleMask);
  window.visualViewport?.addEventListener('scroll', scheduleMask);
  const resize = new ResizeObserver(scheduleMask);
  for (const element of document.querySelectorAll('.board-shell,.timeline-panel,.command-panel')) resize.observe(element);
  const dialogChanges = new MutationObserver(() => {
    if (document.querySelector('dialog[open]')) clearMask(); else scheduleMask();
  });
  for (const dialog of document.querySelectorAll('dialog')) dialogChanges.observe(dialog, { attributes: true, attributeFilter: ['open'] });
}

/** Guided clicks use the regular controls and scene projection; no combat state is changed here. */
export function renderTutorialUI(options) {
  const { game, view, busy = false, pause = null, skillId = null, targetId = null, pendingMove = null, quickInput = true } = options;
  const app = $('clock-app'), panel = $('tutorial-panel');
  if (!app || !panel) return;
  const active = !!game?.tutorial && !!view;
  app.dataset.tutorial = String(active);
  app.dataset.tutorialPause = String(active && !!pause);
  panel.hidden = !active;
  for (const element of app.querySelectorAll('.tutorial-focus')) element.classList.remove('tutorial-focus');
  if (!active) { disposeGuide(); return; }
  current = { ...options, busy, pause, skillId, targetId, pendingMove, quickInput };
  installGuideEvents();
  const stage = view.stage || 'intro';
  panel.dataset.phase = pause ? 'watch' : stage === 'complete' ? 'passed' : view.phase || 'active';
  panel.setAttribute('aria-busy', String(busy && !pause));
  setText($('tutorial-progress'), `${pause ? 3 : Number(view.index ?? 0) + 1}/${Number(view.total ?? 4)}`);
  setText($('tutorial-title'), pause?.title || view.title);
  let instruction = pause?.instruction || view.instruction || '刻是双方共用的时间。';
  let detail = pause?.detail || view.detail || '';
  if (!pause && !busy && !quickInput) {
    if (pendingMove) instruction = '点“确认移动”，然后还能出一招。';
    else if (skillId && targetId) instruction = '点陪练选目标，再点“施放”。';
  } else if (!pause && !busy && skillId) instruction = '点亮起的陪练，完成这次出招。';
  if (stage === 'intro' && !detail) detail = '思考时不走表，行动结束后推进。';
  setText($('tutorial-instruction'), instruction);
  setText($('tutorial-detail'), detail);
  $('tutorial-detail').hidden = !detail;
  const next = $('tutorial-next-button');
  next.hidden = !(pause || stage === 'intro' || stage === 'complete');
  next.disabled = busy && !pause;
  setText(next, pause?.nextLabel || view.nextLabel || (stage === 'intro' ? '开始' : stage === 'complete' ? '开始对战' : '继续'));
  $('tutorial-retry-button').disabled = false;
  $('tutorial-exit-button').disabled = false;
  $('tutorial-retry-button').setAttribute('aria-label', '重新开始教程');
  const recovery = $('tutorial-recovery');
  const remaining = pause && Number.isFinite(pause.remaining) ? Math.max(0, Math.ceil(pause.remaining)) : null;
  recovery.hidden = remaining === null;
  if (remaining !== null) {
    recovery.setAttribute('aria-label', remaining ? `你正在恢复，还需${remaining}刻才能行动` : '恢复结束，现在可以行动');
    for (const segment of recovery.querySelectorAll('[data-recovery]')) {
      const value = Number(segment.dataset.recovery);
      segment.classList.toggle('current', value === remaining);
      segment.classList.toggle('elapsed', value > remaining);
      segment.setAttribute('aria-current', value === remaining ? 'step' : 'false');
    }
  }
  refreshMask();
  // Scene resize and DOM projection settle on the next frame after the panel changes.
  scheduleMask();
}

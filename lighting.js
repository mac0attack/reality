(function (root) {
  'use strict';

  function cornerAt(step) {
    const corners = [[10, 10], [90, 10], [90, 90], [10, 90]];
    const [x, y] = corners[((step % 4) + 4) % 4];
    return { x, y, angle: 135 + step * 90 };
  }

  function adjacentTiles(entries) {
    const result = new Map();
    entries.forEach(entry => {
      const nearest = {};
      const a = entry.rect;
      function consider(side, candidate, gap, overlap, size) {
        if (gap < -.5 || gap > 64 || overlap < size * .25) return;
        const previous = nearest[side];
        if (!previous || gap < previous.gap - .5 ||
            (Math.abs(gap - previous.gap) <= .5 && overlap > previous.overlap)) {
          nearest[side] = { entry: candidate, gap, overlap };
        }
      }
      entries.forEach(candidate => {
        if (candidate === entry) return;
        const b = candidate.rect;
        const horizontal = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const vertical = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        consider('right', candidate, b.left - a.right, vertical, Math.min(a.height, b.height));
        consider('left', candidate, a.left - b.right, vertical, Math.min(a.height, b.height));
        consider('bottom', candidate, b.top - a.bottom, horizontal, Math.min(a.width, b.width));
        consider('top', candidate, a.top - b.bottom, horizontal, Math.min(a.width, b.width));
      });
      result.set(entry, Object.fromEntries(['left', 'right', 'top', 'bottom']
        .map(side => [side, nearest[side]?.entry || null])));
    });
    return result;
  }

  if (typeof module === 'object' && module.exports) {
    module.exports = { cornerAt, adjacentTiles };
    return;
  }

  const body = document.body;
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const modes = new Set(['interaction', 'corners-5', 'corners-8', 'corners-12']);
  const properties = ['--scene-light-x', '--scene-light-y', '--scene-light-angle'];
  let mode = 'interaction';
  let step = 0;
  let settledTimer;
  let reflectionFrame;

  function refreshReflections() {
    if (reflectionFrame) return;
    reflectionFrame = requestAnimationFrame(() => {
      reflectionFrame = null;
      const tiles = [...document.querySelectorAll('.show-card-wrapper,.day-slot')];
      const visible = tiles.map(element => ({ element, rect: element.getBoundingClientRect() }))
        .filter(entry => entry.rect.width > 0 && entry.rect.height > 0);
      visible.forEach(entry => { entry.color = getComputedStyle(entry.element).getPropertyValue('--metal-light').trim(); });
      const neighbors = adjacentTiles(visible);
      tiles.forEach(element => {
        const entry = visible.find(item => item.element === element);
        const sides = entry && neighbors.get(entry);
        ['left', 'right', 'top', 'bottom'].forEach(side => {
          const property = `--rim-${side}-reflection`;
          const color = sides?.[side]?.color;
          if (color) {
            if (element.style.getPropertyValue(property) !== color) element.style.setProperty(property, color);
          } else element.style.removeProperty(property);
        });
      });
    });
  }

  function settle() {
    clearTimeout(settledTimer);
    body.classList.remove('light-sweep');
  }

  function advance() {
    if (motion.matches || mode !== 'interaction' || body.classList.contains('light-sweep')) return false;
    const next = cornerAt(++step);
    body.classList.add('light-sweep');
    body.style.setProperty(properties[0], `${next.x}%`);
    body.style.setProperty(properties[1], `${next.y}%`);
    body.style.setProperty(properties[2], `${next.angle}deg`);
    clearTimeout(settledTimer);
    settledTimer = setTimeout(settle, 2000);
    return true;
  }

  function setMode(next) {
    if (!modes.has(next)) return;
    const current = getComputedStyle(body);
    const position = properties.map(property => current.getPropertyValue(property));
    const angle = parseFloat(position[2]) || 135;
    settle();
    mode = next;
    const previousTransition = body.style.transition;
    body.style.transition = 'none';
    body.removeAttribute('data-lighting-mode');
    properties.forEach(property => body.style.removeProperty(property));
    body.dataset.lightingMode = mode;
    if (mode === 'interaction') {
      position.forEach((value, index) => body.style.setProperty(properties[index], value));
      step = Math.max(0, Math.floor((angle - 135) / 90));
    }
    void body.offsetWidth;
    if (previousTransition) body.style.transition = previousTransition;
    else body.style.removeProperty('transition');
  }

  body.addEventListener('transitionend', event => {
    if (event.target === body && event.propertyName === '--scene-light-angle') settle();
  });
  motion.addEventListener('change', () => { if (motion.matches) settle(); });
  window.addEventListener('message', event => {
    if (event.origin !== location.origin) return;
    if (event.data?.type === 'lighting-preview') setMode(event.data.mode);
    if (event.data?.type === 'lighting-step') advance();
  });
  window.addEventListener('resize', refreshReflections, { passive: true });
  if (window.ResizeObserver) {
    const observer = new ResizeObserver(refreshReflections);
    document.querySelectorAll('.week-grid,.shows').forEach(element => observer.observe(element));
  }
  const requested = new URLSearchParams(location.search).get('lighting');
  setMode(modes.has(requested) ? requested : 'corners-8');
  root.SceneLighting = { step: advance, refreshReflections };
})(typeof globalThis !== 'undefined' ? globalThis : this);

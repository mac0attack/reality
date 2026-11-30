(function (root) {
  'use strict';

  function cornerAt(step) {
    const corners = [[10, 10], [90, 10], [90, 90], [10, 90]];
    const [x, y] = corners[((step % 4) + 4) % 4];
    return { x, y };
  }

  const reflectionReach = 64;

  function edgeReflections(tile, entries) {
    const a = tile.rect;
    const reflections = [];
    for (const neighbor of entries) {
      if (neighbor === tile) continue;
      const b = neighbor.rect;
      const left = Math.max(a.left, b.left);
      const right = Math.min(a.right, b.right);
      const top = Math.max(a.top, b.top);
      const bottom = Math.min(a.bottom, b.bottom);
      function project(side, gap, start, end, size) {
        if (gap < -.5 || gap >= reflectionReach || end - start < Math.max(8, size * .25)) return;
        reflections.push({ side, neighbor, gap: Math.max(0, gap), start, end });
      }
      if (bottom > top) {
        const size = Math.min(a.height, b.height);
        project('right', b.left - a.right, top - a.top, bottom - a.top, size);
        project('left', a.left - b.right, top - a.top, bottom - a.top, size);
      }
      if (right > left) {
        const size = Math.min(a.width, b.width);
        project('bottom', b.top - a.bottom, left - a.left, right - a.left, size);
        project('top', a.top - b.bottom, left - a.left, right - a.left, size);
      }
    }
    return reflections.sort((first, second) => first.gap - second.gap);
  }

  function reflectionPaint({ side, neighbor, gap, start, end }) {
    const center = ((start + end) / 2).toFixed(1);
    const length = ((end - start) / 2 + 5 + gap / 4).toFixed(1);
    const depth = (10 + gap / 8).toFixed(1);
    const strength = 68 * (1 - gap / reflectionReach) ** 1.5;
    const vertical = side === 'left' || side === 'right';
    const inset = side === 'right' || side === 'bottom' ? 'calc(100% - 2px)' : '2px';
    const shape = vertical ? `${depth}px ${length}px at ${inset} ${center}px` :
      `${length}px ${depth}px at ${center}px ${inset}`;
    const tint = `color-mix(in srgb,${neighbor.rim} 78%,${neighbor.highlight})`;
    const paint = amount => `color-mix(in srgb,${tint} ${amount.toFixed(1)}%,transparent)`;
    return `radial-gradient(ellipse ${shape},${paint(strength)},${paint(strength * .62)} 55%,transparent)`;
  }

  if (typeof module === 'object' && module.exports) {
    module.exports = { cornerAt, edgeReflections };
    return;
  }

  const body = document.body;
  const clock = document.getElementById('scene-light');
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const modes = new Set(['interaction', 'corners-5', 'corners-8', 'corners-12']);
  let mode = 'interaction';
  let step = 0;
  let settledTimer;
  let reflectionFrame;
  let modeStarted;
  const active = new Set();
  const onscreen = new Set();
  const observer = window.ResizeObserver && new ResizeObserver(refreshReflections);
  const viewport = window.IntersectionObserver && new IntersectionObserver(changes => {
    const delay = sweepDelay();
    for (const { target, isIntersecting } of changes) {
      if (isIntersecting && active.has(target)) {
        onscreen.add(target);
        lightTile(target, delay);
      } else {
        onscreen.delete(target);
        stopTile(target);
      }
    }
  });

  function stopTile(shell) {
    shell.classList.remove('is-lit');
  }

  function sweepDelay() {
    const source = clock.getAnimations().find(animation => animation.animationName?.startsWith('sheen-'));
    return `${-(source?.currentTime ?? (performance.now() - modeStarted))}ms`;
  }

  function lightTile(shell, delay) {
    if (mode === 'interaction' || motion.matches || document.hidden || shell.classList.contains('is-lit')) return;
    shell.style.setProperty('--sheen-delay', delay);
    shell.classList.add('is-lit');
  }

  function syncSweep() {
    const delay = sweepDelay();
    onscreen.forEach(stopTile);
    onscreen.forEach(shell => lightTile(shell, delay));
  }

  function positionGlow(x, y) {
    body.style.setProperty('--key-x', `${x - 50}%`);
    body.style.setProperty('--key-y', `${y - 50}%`);
  }

  function refreshReflections() {
    if (reflectionFrame) return;
    reflectionFrame = requestAnimationFrame(() => {
      reflectionFrame = null;
      const shells = new Set(document.querySelectorAll('.tab-content:not([hidden]) .metal-shell'));
      for (const shell of active) {
        if (!shells.has(shell)) {
          observer?.unobserve(shell);
          viewport?.unobserve(shell);
          onscreen.delete(shell);
          stopTile(shell);
          active.delete(shell);
        }
      }
      for (const shell of shells) {
        if (!active.has(shell)) {
          active.add(shell);
          observer?.observe(shell);
          viewport?.observe(shell);
        }
      }
      const materials = new Map();
      const tiles = [];
      for (const shell of shells) {
        // Measure the shell without forcing content-visibility:auto to lay out the tile contents.
        const rect = shell.getBoundingClientRect();
        if (!rect.width || !rect.height) continue;
        const element = shell.firstElementChild;
        const metal = element.dataset.metal;
        if (!materials.has(metal)) {
          const style = getComputedStyle(element);
          materials.set(metal, {
            rim: style.getPropertyValue('--metal-rim').trim(),
            highlight: style.getPropertyValue('--metal-highlight').trim()
          });
        }
        tiles.push({ element, rect, ...materials.get(metal) });
      }
      tiles.forEach(tile => {
        const paint = edgeReflections(tile, tiles).map(reflectionPaint).join(',');
        const style = tile.element.style;
        if (style.getPropertyValue('--rim-reflections') === paint) return;
        if (paint) style.setProperty('--rim-reflections', paint);
        else style.removeProperty('--rim-reflections');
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
    positionGlow(next.x, next.y);
    clearTimeout(settledTimer);
    settledTimer = setTimeout(settle, 2000);
    return true;
  }

  function setMode(next) {
    if (!modes.has(next)) return;
    const matrix = new DOMMatrixReadOnly(getComputedStyle(clock).transform);
    const x = matrix.m41 + 50, y = matrix.m42 + 50;
    settle();
    mode = next;
    modeStarted = performance.now();
    body.dataset.lightingMode = mode;
    if (mode === 'interaction') {
      positionGlow(x, y);
      if (x >= 89.999) step = y >= 89.999 ? 2 : 1;
      else if (y >= 89.999) step = x <= 10.001 ? 3 : 2;
      else step = x <= 10.001 && y > 10.001 ? 3 : 0;
    }
    syncSweep();
  }

  clock.addEventListener('transitionend', event => {
    if (event.target === clock && event.propertyName === 'transform') settle();
  });
  motion.addEventListener('change', () => { if (motion.matches) settle(); syncSweep(); });
  document.addEventListener('visibilitychange', syncSweep);
  window.addEventListener('message', event => {
    if (event.origin !== location.origin) return;
    if (event.data?.type === 'lighting-preview') setMode(event.data.mode);
    if (event.data?.type === 'lighting-step') advance();
  });
  window.addEventListener('resize', refreshReflections, { passive: true });
  const requested = new URLSearchParams(location.search).get('lighting');
  setMode(modes.has(requested) ? requested : 'corners-8');
  root.SceneLighting = { step: advance, refreshReflections };
})(typeof globalThis !== 'undefined' ? globalThis : this);

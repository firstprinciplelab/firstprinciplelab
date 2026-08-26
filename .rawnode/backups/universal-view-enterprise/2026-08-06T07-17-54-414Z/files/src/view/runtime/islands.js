'use strict';

// src/view/runtime/islands.js

const G = typeof globalThis !== 'undefined' ? globalThis : window;

function onReady(fn) {
  if (typeof document === 'undefined') return;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn, { once: true });
  else fn();
}

function parseJsonAttr(value) {
  if (!value) return {};
  try { return JSON.parse(value); } catch { return {}; }
}

function idle(fn) {
  if (typeof G.requestIdleCallback === 'function') return G.requestIdleCallback(fn, { timeout: 2000 });
  return setTimeout(fn, 0);
}

function visible(el, fn) {
  if (typeof IntersectionObserver !== 'function') return idle(fn);
  const io = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      io.disconnect();
      fn();
      break;
    }
  }, { rootMargin: '128px' });
  io.observe(el);
  return () => io.disconnect();
}

function interaction(el, fn) {
  const events = ['click', 'focus', 'input', 'pointerenter'];
  const done = () => {
    for (const event of events) el.removeEventListener(event, done, true);
    fn();
  };
  for (const event of events) el.addEventListener(event, done, true);
  return () => events.forEach((event) => el.removeEventListener(event, done, true));
}

export class RawNodeIslands {
  constructor(options = {}) {
    this.registry = new Map();
    this.base = options.base || '';
    this.logger = options.logger || console;
  }

  register(name, loader) {
    if (!name || typeof loader !== 'function') throw new Error('[rawnode-islands] register(name, loader) requires a loader function.');
    this.registry.set(String(name), loader);
    return this;
  }

  async hydrate(el) {
    if (!el || el.__rnIslandHydrated) return null;
    const name = el.getAttribute('data-rn-island');
    if (!name) return null;

    el.__rnIslandHydrated = true;
    const props = parseJsonAttr(el.getAttribute('data-rn-props'));
    const loader = this.registry.get(name) || (() => import(`${this.base}${name}.js`));
    const mod = await loader({ el, props, name });
    const mount = mod?.default || mod?.mount || mod;

    if (typeof mount === 'function') {
      return await mount(el, props, { island: name, registry: this });
    }

    return mod;
  }

  scan(root = document) {
    if (typeof document === 'undefined') return this;
    const nodes = Array.from(root.querySelectorAll?.('[data-rn-island]') || []);

    for (const el of nodes) {
      const mode = String(el.getAttribute('data-rn-hydrate') || 'load').toLowerCase();
      const run = () => this.hydrate(el).catch((err) => this.logger?.error?.('[rawnode-islands] hydrate failed', err));

      if (mode === 'never') continue;
      if (mode === 'idle') idle(run);
      else if (mode === 'visible') visible(el, run);
      else if (mode === 'interaction') interaction(el, run);
      else run();
    }

    return this;
  }
}

export function bootRawNodeIslands(options = {}) {
  const islands = new RawNodeIslands(options);
  G.RawNodeIslands = islands;
  onReady(() => islands.scan(document));
  return islands;
}

export default RawNodeIslands;

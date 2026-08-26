// resources/assets/js/rawnode-live-page.js
// RawNode Live Page Adapter. Bridges Live full-page components with SDSPA swaps.
// Zero dependencies.
'use strict';

(() => {
  const G = typeof globalThis !== 'undefined' ? globalThis : window;
  const D = G.document;
  if (!D) return;

  const RawNode = (G.RawNode = G.RawNode || {});
  if (RawNode.livePage && RawNode.livePage.__runtime === true) return;

  function readConfig() {
    const node = D.getElementById('rn-live-page-config');
    if (!node) return {};
    try { return JSON.parse(node.textContent || '{}') || {}; }
    catch { return {}; }
  }

  const config = readConfig();

  // Must run before live.js and rawnode-sdspa.js so each runtime sees config.
  RawNode.live = merge(config.live || {}, RawNode.live || {});
  RawNode.sdspaConfig = merge(config.sdspa || {}, RawNode.sdspaConfig || {});

  function isPlainObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  function merge(base, override) {
    const out = { ...(isPlainObject(base) ? base : {}) };
    for (const [key, value] of Object.entries(isPlainObject(override) ? override : {})) {
      out[key] = isPlainObject(value) && isPlainObject(out[key]) ? merge(out[key], value) : value;
    }
    return out;
  }

  function target() {
    return D.querySelector(config.target || '#app') || D;
  }

  function layout() {
    return D.querySelector(config.layoutTarget || '#rn-layout') || D.getElementById('rn-layout') || target();
  }

  function dispatchUpdated(root = target(), source = 'live-page') {
    try {
      D.dispatchEvent(new CustomEvent('raw:updated', { detail: { component: root, source } }));
    } catch {}
  }

  function setBusy(value) {
    const root = layout();
    try { root?.classList?.toggle?.('rn-live-busy', !!value); } catch {}
    try { D.body?.classList?.toggle?.('rn-live-busy', !!value); } catch {}
    try { target()?.setAttribute?.('aria-busy', value ? 'true' : 'false'); } catch {}
  }

  function status(value, text = value) {
    D.querySelectorAll('[data-rn-live-status]').forEach((el) => {
      try {
        el.setAttribute('data-rn-live-status', value);
        el.textContent = text;
      } catch {}
    });
  }

  function announce(text) {
    const el = D.getElementById('rn-live-announcer');
    if (!el) return;
    el.textContent = String(text || '');
  }

  function focusTarget() {
    const node = target();
    if (!node || typeof node.focus !== 'function') return;
    try { node.focus({ preventScroll: true }); } catch { try { node.focus(); } catch {} }
  }

  D.addEventListener('DOMContentLoaded', () => {
    dispatchUpdated(D, 'dom-ready');
    // status('connecting', 'Connecting…');
    status('connecting', 'Live');
  });

  D.addEventListener('raw:connected', () => {
    status('connected', 'Live');
    announce('Live connected');
  });

  D.addEventListener('raw:disconnected', () => {
    status('offline', 'Offline');
    announce('Live disconnected');
  });

  D.addEventListener('raw:live:queued', () => status('queued', 'Queued'));
  D.addEventListener('raw:live:backpressure', () => status('queued', 'Backpressure'));
  D.addEventListener('raw:live:recovered', () => status('connected', 'Live'));

  D.addEventListener('rawnode:sdspa:start', () => {
    setBusy(true);
    status('navigating', 'Loading…');
  });

  D.addEventListener('rawnode:sdspa:success', (event) => {
    const root = event?.detail?.target || target();
    dispatchUpdated(root, 'sdspa-success');
    setBusy(false);
    status('connected', 'Live');
    announce('Page updated');
    focusTarget();
  });

  D.addEventListener('rawnode:sdspa:assets:loaded', (event) => {
    dispatchUpdated(event?.detail?.target || target(), 'sdspa-assets-loaded');
  });

  D.addEventListener('rawnode:sdspa:error', () => {
    setBusy(false);
    status('error', 'Navigation error');
    announce('Navigation failed');
  });

  D.addEventListener('rawnode:sdspa:finish', () => setBusy(false));

  RawNode.livePage = {
    __runtime: true,
    config,
    target,
    layout,
    rescan(root = target()) { dispatchUpdated(root, 'manual'); return this; },
    setBusy,
    status,
    announce,
  };
})();
// resources/assets/js/rawnode-vuexy-sdspa.js
// Vuexy lifecycle bridge for RawNode server-driven SPA navigation.
// Zero dependencies; uses Vuexy/Bootstrap globals only when they already exist.
'use strict';

(() => {
  const G = typeof globalThis !== 'undefined' ? globalThis : window;
  const D = G.document;
  if (!D) return;

  const RawNode = (G.RawNode = G.RawNode || {});
  if (RawNode.vuexySdspa?.__runtime === true) return;

  const state = {
    scheduled: false,
    destroyed: false,
    listeners: [],
    scrollbars: new WeakMap(),
  };

  function listen(target, name, handler, options) {
    target.addEventListener(name, handler, options);
    state.listeners.push(() => target.removeEventListener(name, handler, options));
  }

  function normalizePath(value) {
    try {
      const url = new URL(value, G.location.origin);
      let path = url.pathname || '/';
      path = path.replace(/\/+$/, '') || '/';
      return path === '/index.html' ? '/' : path;
    } catch {
      return '';
    }
  }

  function currentCandidates() {
    const current = normalizePath(G.location.href);
    const values = new Set([current]);
    if (current === '/') values.add('/index.html');
    return values;
  }

  function updateActiveMenu() {
    const menu = D.getElementById('layout-menu');
    if (!menu) return;

    const candidates = currentCandidates();
    let best = null;
    let bestLength = -1;

    menu.querySelectorAll('a.menu-link[href]').forEach((link) => {
      link.removeAttribute('aria-current');
      const href = String(link.getAttribute('href') || '').trim();
      if (!href || href.startsWith('#') || /^javascript:/i.test(href)) return;

      let url;
      try { url = new URL(href, G.location.href); } catch { return; }
      if (url.origin !== G.location.origin) return;

      const path = normalizePath(url.href);
      const exact = candidates.has(path);
      const nested = path !== '/' && normalizePath(G.location.href).startsWith(`${path}/`);
      if ((exact || nested) && path.length > bestLength) {
        best = link;
        bestLength = path.length;
      }
    });

    menu.querySelectorAll('.menu-item.active').forEach((item) => item.classList.remove('active'));
    menu.querySelectorAll('.menu-item.open').forEach((item) => item.classList.remove('open'));

    if (!best) return;
    best.setAttribute('aria-current', 'page');

    let item = best.closest('.menu-item');
    if (item) item.classList.add('active');

    while (item) {
      const parentMenu = item.parentElement?.closest('.menu-item');
      if (!parentMenu) break;
      parentMenu.classList.add('open');
      item = parentMenu;
    }
  }

  function initializeBootstrap(root) {
    const bootstrap = G.bootstrap;
    if (!bootstrap || !root?.querySelectorAll) return;

    if (bootstrap.Tooltip?.getOrCreateInstance) {
      root.querySelectorAll('[data-bs-toggle="tooltip"]').forEach((element) => {
        try { bootstrap.Tooltip.getOrCreateInstance(element); } catch {}
      });
    }

    if (bootstrap.Popover?.getOrCreateInstance) {
      root.querySelectorAll('[data-bs-toggle="popover"]').forEach((element) => {
        try { bootstrap.Popover.getOrCreateInstance(element); } catch {}
      });
    }
  }

  function initializeDeclaredScrollbars(root) {
    const PerfectScrollbar = G.PerfectScrollbar;
    if (typeof PerfectScrollbar !== 'function' || !root?.querySelectorAll) return;

    root.querySelectorAll('[data-rn-perfect-scrollbar]').forEach((element) => {
      if (state.scrollbars.has(element)) {
        try { state.scrollbars.get(element)?.update?.(); } catch {}
        return;
      }
      try {
        const instance = new PerfectScrollbar(element, { suppressScrollX: true, wheelPropagation: false });
        state.scrollbars.set(element, instance);
      } catch {}
    });
  }

  function announce(detail = {}) {
    const node = D.getElementById('rn-sdspa-announcer');
    if (!node) return;
    const title = String(D.title || 'Page').trim();
    node.textContent = detail.error ? 'Navigation failed.' : `${title} loaded.`;
  }

  function run(detail = {}) {
    if (state.destroyed) return;
    state.scheduled = false;

    const root = detail.target instanceof Element
      ? detail.target
      : D.querySelector('#app') || D;

    updateActiveMenu();
    initializeBootstrap(root);
    initializeDeclaredScrollbars(root);
    announce(detail);

    // Vuexy, charts and responsive tables use resize as their safe refresh signal.
    try { G.dispatchEvent(new Event('resize')); } catch {}

    try {
      D.dispatchEvent(new CustomEvent('rawnode:vuexy:ready', {
        detail: { root, source: detail.source || 'sdspa' },
      }));
    } catch {}
  }

  function schedule(detail = {}) {
    if (state.destroyed || state.scheduled) return;
    state.scheduled = true;
    const invoke = () => run(detail);
    if (typeof G.requestAnimationFrame === 'function') G.requestAnimationFrame(invoke);
    else Promise.resolve().then(invoke);
  }

  const onReady = (event) => schedule({ ...(event?.detail || {}), source: event?.type || 'ready' });
  const onError = (event) => schedule({ ...(event?.detail || {}), source: event?.type || 'error', error: true });

  if (D.readyState === 'loading') listen(D, 'DOMContentLoaded', onReady, { once: true });
  else schedule({ source: 'initial' });

  for (const name of [
    // Canonical RawNode SDSPA v3 readiness boundary.
    'sdspa:navigation:ready',
    'rawnode:sdspa:navigated',

    // Compatibility lifecycle aliases retained during migration.
    'rawnode:sdspa:success',
    'rawnode:sdspa:assets:loaded',
    'rawnode:page:load',
    'rawnode:sdspa:page:load',
    'raw:page-loaded',
    'raw:updated',
  ]) listen(D, name, onReady);

  listen(D, 'sdspa:navigation:error', onError);
  listen(D, 'rawnode:sdspa:error', onError);

  RawNode.vuexySdspa = {
    __runtime: true,
    boot: schedule,
    refresh: schedule,
    updateActiveMenu,
    destroy() {
      if (state.destroyed) return;
      state.destroyed = true;
      for (const off of state.listeners.splice(0)) {
        try { off(); } catch {}
      }
    },
  };
})();

// resources/assets/js/rawnode-vuexy-sdspa.js
// RawNode + Vuexy SDSPA shell adapter.
// Zero dependencies. It does not copy Vuexy internals; it safely reinitializes public browser widgets after SDSPA swaps.
'use strict';

(() => {
  const G = typeof globalThis !== 'undefined' ? globalThis : window;
  const D = G.document;
  if (!D) return;

  const RawNode = (G.RawNode = G.RawNode || {});
  if (RawNode.vuexySdspa && RawNode.vuexySdspa.__adapter === true) return;

  const DEFAULTS = Object.freeze({
    activeMenuSelector: '#layout-menu .menu-link[href]',
    appTarget: '#app',
    progressTarget: '#rn-sdspa-progress',
    announcerTarget: '#rn-sdspa-announcer',
    busyClass: 'rn-sdspa-navigating',
    completedClass: 'rn-sdspa-complete',
    failedClass: 'rn-sdspa-failed',
  });

  function isPlainObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  function deepMerge(target, ...sources) {
    const out = Object.assign({}, target || {});
    for (const source of sources) {
      if (!isPlainObject(source)) continue;
      for (const [key, value] of Object.entries(source)) {
        out[key] = isPlainObject(value) && isPlainObject(out[key]) ? deepMerge(out[key], value) : value;
      }
    }
    return out;
  }

  function readJsonConfig() {
    const el = D.getElementById('rn-runtime-config');
    if (!el) return {};
    try {
      const text = String(el.textContent || '').trim();
      return text ? JSON.parse(text) : {};
    } catch (error) {
      console.warn('[RawNode Vuexy SDSPA] Invalid #rn-runtime-config JSON.', error);
      return {};
    }
  }

  const runtimeConfig = readJsonConfig();
  const options = deepMerge(DEFAULTS, runtimeConfig.vuexy || {});

  RawNode.app = deepMerge(RawNode.app || {}, runtimeConfig.app || {});
  RawNode.sdspaConfig = deepMerge(RawNode.sdspaConfig || {}, runtimeConfig.sdspa || {});
  RawNode.live = deepMerge(RawNode.live || {}, runtimeConfig.live || {});

  // Fill dynamic Live transport defaults at runtime without hardcoding localhost.
  if (!RawNode.live.host) RawNode.live.host = G.location ? G.location.hostname : 'localhost';
  if (!RawNode.live.port && G.location && G.location.port) RawNode.live.port = Number(G.location.port);
  if (!RawNode.live.transportProtocol) RawNode.live.transportProtocol = G.location && G.location.protocol === 'https:' ? 'wss' : 'ws';

  function qs(selector, root = D) {
    try { return root.querySelector(selector); } catch { return null; }
  }

  function qsa(selector, root = D) {
    try { return Array.from(root.querySelectorAll(selector)); } catch { return []; }
  }

  function normalizePath(value) {
    try {
      const url = new URL(value, G.location.href);
      const path = (url.pathname || '/').replace(/\/+$/, '') || '/';
      return path;
    } catch {
      return '';
    }
  }

  function setBusy(value) {
    const app = qs(options.appTarget);
    const progress = qs(options.progressTarget);
    D.documentElement.classList.toggle(options.busyClass, !!value);
    if (app) app.setAttribute('aria-busy', value ? 'true' : 'false');
    if (progress) progress.setAttribute('aria-hidden', value ? 'false' : 'true');
  }

  function markDone(ok = true) {
    D.documentElement.classList.remove(options.failedClass, options.completedClass);
    D.documentElement.classList.add(ok ? options.completedClass : options.failedClass);
    G.setTimeout(() => D.documentElement.classList.remove(options.completedClass, options.failedClass), 450);
  }

  function announce(text) {
    const el = qs(options.announcerTarget);
    if (el) el.textContent = String(text || '');
  }

  function refreshActiveMenu() {
    const current = normalizePath(G.location.href);
    const links = qsa(options.activeMenuSelector);

    qsa('#layout-menu .menu-item.active, #layout-menu .menu-item.open').forEach((item) => {
      item.classList.remove('active', 'open');
    });
    qsa('#layout-menu a[aria-current="page"]').forEach((link) => link.removeAttribute('aria-current'));

    let best = null;
    let bestLen = -1;
    for (const link of links) {
      const href = link.getAttribute('href') || '';
      if (!href || href.startsWith('#') || href.startsWith('javascript:')) continue;
      const path = normalizePath(href);
      if (!path) continue;
      const exact = current === path;
      const parentMatch = path !== '/' && current.startsWith(path + '/');
      if ((exact || parentMatch) && path.length > bestLen) {
        best = link;
        bestLen = path.length;
      }
    }

    if (!best) return;
    best.setAttribute('aria-current', 'page');
    let item = best.closest('.menu-item');
    if (item) item.classList.add('active');
    while (item) {
      item = item.parentElement ? item.parentElement.closest('.menu-item') : null;
      if (item) item.classList.add('open', 'active');
    }
  }

  function closeMobileMenu() {
    D.documentElement.classList.remove('layout-menu-expanded');
    D.body && D.body.classList.remove('layout-menu-expanded');
  }

  function refreshBootstrapWidgets(root = D) {
    const bootstrap = G.bootstrap;
    if (!bootstrap) return;

    if (bootstrap.Dropdown) {
      qsa('[data-bs-toggle="dropdown"]', root).forEach((el) => {
        try { bootstrap.Dropdown.getOrCreateInstance(el); } catch {}
      });
    }
    if (bootstrap.Tooltip) {
      qsa('[data-bs-toggle="tooltip"]', root).forEach((el) => {
        try { bootstrap.Tooltip.getOrCreateInstance(el); } catch {}
      });
    }
    if (bootstrap.Popover) {
      qsa('[data-bs-toggle="popover"]', root).forEach((el) => {
        try { bootstrap.Popover.getOrCreateInstance(el); } catch {}
      });
    }
  }

  function refreshWaves(root = D) {
    const Waves = G.Waves;
    if (!Waves) return;
    try { Waves.init?.(); } catch {}
    try { Waves.attach?.(qsa('.btn, .menu-link, .nav-link', root)); } catch {}
  }

  function refreshPerfectScrollbar(root = D) {
    const PS = G.PerfectScrollbar;
    if (!PS) return;
    qsa('[data-rn-perfect-scrollbar]', root).forEach((el) => {
      if (el.__rnPerfectScrollbar) {
        try { el.__rnPerfectScrollbar.update?.(); } catch {}
        return;
      }
      try { el.__rnPerfectScrollbar = new PS(el); } catch {}
    });
  }


    function refreshMedia(root = D) {
    const scope = root && root.querySelectorAll ? root : D;

    // Standard and lazy images.
    qsa('img[data-rn-media], img[data-src], img[data-lazy-src], img[data-original], img[data-srcset]', scope).forEach((img) => {
      try {
        const nextSrc =
          img.getAttribute('data-src') ||
          img.getAttribute('data-lazy-src') ||
          img.getAttribute('data-original');

        const nextSrcset = img.getAttribute('data-srcset');

        if (nextSrc && img.getAttribute('src') !== nextSrc) {
          img.setAttribute('src', nextSrc);
        }

        if (nextSrcset && img.getAttribute('srcset') !== nextSrcset) {
          img.setAttribute('srcset', nextSrcset);
        }

        if (!img.hasAttribute('loading')) img.setAttribute('loading', 'lazy');
        if (!img.hasAttribute('decoding')) img.setAttribute('decoding', 'async');

        img.dispatchEvent(new Event('rawnode:media:hydrate', { bubbles: true }));
      } catch {}
    });

    // Picture/source responsive images.
    qsa('source[data-srcset]', scope).forEach((source) => {
      try {
        const nextSrcset = source.getAttribute('data-srcset');
        if (nextSrcset && source.getAttribute('srcset') !== nextSrcset) {
          source.setAttribute('srcset', nextSrcset);
        }
      } catch {}
    });

    // Background images.
    qsa('[data-rn-bg], [data-bg], [data-background-image]', scope).forEach((el) => {
      try {
        const url =
          el.getAttribute('data-rn-bg') ||
          el.getAttribute('data-bg') ||
          el.getAttribute('data-background-image');

        if (url) el.style.backgroundImage = `url("${String(url).replace(/"/g, '\\"')}")`;
      } catch {}
    });

    // Native lazy loading sometimes benefits from a small viewport nudge after DOM swaps.
    try { G.dispatchEvent(new Event('scroll')); } catch {}
    try { G.dispatchEvent(new Event('resize')); } catch {}

    try {
      D.dispatchEvent(new CustomEvent('rawnode:media:refreshed', {
        detail: { root: scope }
      }));
    } catch {}
  }


  function refreshMedia2(root = D) {
    qsa('img', root).forEach((img) => {
      const dataSrc = img.getAttribute('data-src') || img.dataset?.src;
      const dataSrcset = img.getAttribute('data-srcset') || img.dataset?.srcset;
      if (!img.getAttribute('src') && dataSrc) img.setAttribute('src', dataSrc);
      if (!img.getAttribute('srcset') && dataSrcset) img.setAttribute('srcset', dataSrcset);
      if (!img.getAttribute('loading')) img.setAttribute('loading', 'lazy');
      if (!img.getAttribute('decoding')) img.setAttribute('decoding', 'async');
      try { img.decode?.().catch?.(() => {}); } catch {}
    });

    qsa('[data-bg], [data-background-image]', root).forEach((el) => {
      const value = el.getAttribute('data-bg') || el.getAttribute('data-background-image');
      if (value && !el.style.backgroundImage) el.style.backgroundImage = `url("${value}")`;
    });

    try { G.lazySizes?.autoSizer?.checkElems?.(); } catch {}
  }

  function refreshTemplatePlugins(root = D) {
    try { G.Helpers?.initSidebarToggle?.(); } catch {}
    try { G.Helpers?.initPasswordToggle?.(); } catch {}
    try { G.Helpers?.initSpeechToText?.(); } catch {}
    try { G.Menu?.init?.(); } catch {}
    try { G.App?.init?.(root); } catch {}
    try { G.dispatchEvent(new Event('load')); } catch {}
  }

  function focusAppTarget() {
    const app = qs(options.appTarget);
    if (!app) return;
    try { app.focus({ preventScroll: true }); } catch {}
  }

    function refreshShell(detail = {}) {
    const app = qs(options.appTarget) || D;
    refreshActiveMenu();
    refreshMedia(app);
    refreshBootstrapWidgets(app);
    refreshWaves(app);
    refreshPerfectScrollbar(app);
    closeMobileMenu();
    try { G.dispatchEvent(new Event('resize')); } catch {}
    try { D.dispatchEvent(new CustomEvent('rawnode:vuexy:refresh', { detail })); } catch {}
  }

  // function refreshShell(detail = {}) {
  //   const app = qs(options.appTarget) || D;
  //   refreshActiveMenu();
  //   refreshBootstrapWidgets(app);
  //   refreshWaves(app);
  //   refreshPerfectScrollbar(app);
  //   refreshMedia(app);
  //   refreshTemplatePlugins(app);
  //   closeMobileMenu();
  //   try { G.dispatchEvent(new Event('resize')); } catch {}
  //   try { D.dispatchEvent(new CustomEvent('rawnode:vuexy:refresh', { detail })); } catch {}
  // }

  D.addEventListener('rawnode:sdspa:config', (event) => {
    const runtime = event.detail?.runtimeConfig || {};
    if (isPlainObject(runtime.app)) {
      RawNode.app = deepMerge(RawNode.app || {}, runtime.app);
    }
    if (isPlainObject(runtime.sdspa)) {
      RawNode.sdspaConfig = deepMerge(RawNode.sdspaConfig || {}, runtime.sdspa);
    }
    if (isPlainObject(runtime.live)) {
      RawNode.live = deepMerge(RawNode.live || {}, runtime.live);
    }
  });

  D.addEventListener('rawnode:sdspa:ready', (event) => {
    refreshShell(event.detail || {});
    announce('Ready.');
  });

  D.addEventListener('rawnode:sdspa:start', (event) => {
    setBusy(true);
    announce('Loading page…');
    try { D.dispatchEvent(new CustomEvent('rawnode:vuexy:before-refresh', { detail: event.detail || {} })); } catch {}
  });

  D.addEventListener('rawnode:sdspa:assets:dispose', (event) => {
    try { D.dispatchEvent(new CustomEvent('rawnode:vuexy:before-page-dispose', { detail: event.detail || {} })); } catch {}
  });

  D.addEventListener('rawnode:sdspa:assets:loaded', (event) => {
    refreshShell(event.detail || {});
  });

  D.addEventListener('rawnode:sdspa:success', (event) => {
    refreshShell(event.detail || {});
    focusAppTarget();
    announce('Page loaded.');
    markDone(true);
  });

  D.addEventListener('rawnode:sdspa:error', (event) => {
    announce('Navigation failed. Loading the full page.');
    markDone(false);
    try { console.warn('[RawNode Vuexy SDSPA] navigation error', event.detail?.error); } catch {}
  });

  D.addEventListener('rawnode:sdspa:finish', () => {
    setBusy(false);
  });

  const adapter = {
    __adapter: true,
    config: options,
    refresh: refreshShell,
    setBusy,
    announce,
    activateMenu: refreshActiveMenu,
  };

  RawNode.vuexySdspa = adapter;
  RawNode.vuexy = RawNode.vuexy || adapter;

  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', () => refreshShell({ source: 'dom-ready' }), { once: true });
  else refreshShell({ source: 'initial' });
})();
// resources/assets/js/rawnode-live-page.js
'use strict';

(() => {
  const G = typeof globalThis !== 'undefined' ? globalThis : window;
  const D = G.document;
  if (!D) return;

  const RawNode = (G.RawNode = G.RawNode || {});
  const BOOT_KEY = Symbol.for('RawNode.LivePage.BootState');
  const existing = G[BOOT_KEY];

  if (existing?.runtime && existing.state === 'running') {
    RawNode.livePage = existing.runtime;
    return;
  }

  const listeners = [];
  const pageModules = [];
  const pageAbortController = typeof AbortController === 'function' ? new AbortController() : null;
  let pageModulePromise = null;
  let stopped = false;

  function listen(target, event, handler, options = undefined) {
    target?.addEventListener?.(event, handler, options);
    listeners.push([target, event, handler, options]);
    return handler;
  }

  function readConfig() {
    const node = D.getElementById('rn-live-page-config');
    if (!node) return {};
    try {
      return JSON.parse(node.textContent || '{}') || {};
    } catch {
      return {};
    }
  }

  const config = readConfig();
  RawNode.live = Object.assign({}, config.live || {}, RawNode.live || {});
  RawNode.sdspaConfig = Object.assign({}, config.sdspa || {}, RawNode.sdspaConfig || {});

  function target() {
    return D.querySelector(config.target || '#app') || D;
  }

  function dispatchUpdated(root) {
    try {
      D.dispatchEvent(new CustomEvent('raw:updated', {
        detail: {
          component: root || target(),
          source: 'live-page',
        },
      }));
    } catch {}
  }

  function status(value, text) {
    D.querySelectorAll('[data-rn-live-status]').forEach((element) => {
      try {
        element.setAttribute('data-rn-live-status', value);
        element.textContent = text || value;
      } catch {}
    });
  }

  function announce(text) {
    const element = D.getElementById('rn-live-announcer');
    if (element) element.textContent = String(text || '');
  }

  function safePageModuleSpecifiers(value) {
    const list = Array.isArray(value) ? value : value == null ? [] : [value];
    const output = [];
    for (const entry of list.slice(0, 32)) {
      const specifier = String(entry || '').trim();
      if (!specifier || specifier.length > 512) continue;
      if (/^#[A-Za-z][A-Za-z0-9_./@-]{0,255}$/.test(specifier)) {
        if (!output.includes(specifier)) output.push(specifier);
        continue;
      }
      if (!specifier.startsWith('/') || specifier.startsWith('//')) continue;
      let url;
      try { url = new URL(specifier, G.location.href); } catch { continue; }
      if (url.origin !== G.location.origin || url.pathname.split('/').includes('..')) continue;
      if (!/\.(?:m?js)$/i.test(url.pathname) || output.includes(url.href)) continue;
      output.push(url.href);
    }
    return output;
  }

  function normalizePageModule(namespace) {
    const candidate = namespace?.default && typeof namespace.default === 'object'
      ? { ...namespace, ...namespace.default }
      : namespace;
    return candidate && typeof candidate === 'object' ? candidate : null;
  }

  function pageModuleContext(extra = {}) {
    const root = extra.root || target();
    return {
      initial: extra.initial === true,
      source: extra.source || 'live-page',
      root,
      target: root,
      targetElement: root,
      document: D,
      window: G,
      signal: pageAbortController?.signal || null,
      runtime,
      config,
      page: config.page || null,
      ...extra,
    };
  }

  async function mountPageModules() {
    if (config.sdspa?.enabled === true || stopped) return [];
    if (pageModulePromise) return await pageModulePromise;

    pageModulePromise = (async () => {
      const mounted = [];
      for (const specifier of safePageModuleSpecifiers(config.pageModules || config.page?.pageModules || [])) {
        if (pageAbortController?.signal?.aborted || stopped) break;
        try {
          const namespace = await import(specifier);
          const module = normalizePageModule(namespace);
          if (!module) throw new TypeError(`Invalid Live page module '${specifier}'.`);
          const context = pageModuleContext({ initial: true, module: specifier });
          if (typeof module.match === 'function' && !module.match(context)) continue;
          const cleanup = typeof module.mount === 'function'
            ? await module.mount(context)
            : null;
          const record = { specifier, module, cleanup: typeof cleanup === 'function' ? cleanup : null };
          pageModules.push(record);
          mounted.push(specifier);
          try {
            D.dispatchEvent(new CustomEvent('raw:live-page:module-mounted', { detail: { specifier } }));
          } catch {}
        } catch (error) {
          try {
            D.dispatchEvent(new CustomEvent('raw:live-page:module-error', {
              detail: { specifier, code: error?.code || 'LIVE_PAGE_MODULE_FAILED', message: error?.message || String(error) },
            }));
          } catch {}
          if (config.modulesRequired === true) throw error;
          try { console.error('[RawNode Live Page] Page module failed.', specifier, error); } catch {}
        }
      }
      return mounted;
    })();

    return await pageModulePromise;
  }

  async function updatePageModules(detail = {}) {
    if (config.sdspa?.enabled === true || stopped) return;
    const context = pageModuleContext({
      initial: false,
      source: detail.source || 'live-update',
      root: detail.component || detail.root || target(),
      detail,
    });
    for (const record of pageModules) {
      if (typeof record.module?.update !== 'function') continue;
      try { await record.module.update(context); }
      catch (error) { try { console.error('[RawNode Live Page] Page module update failed.', record.specifier, error); } catch {} }
    }
  }

  async function unmountPageModules(reason = 'live-page-stopped') {
    try { pageAbortController?.abort?.(new DOMException(reason, 'AbortError')); } catch {}
    const records = pageModules.splice(0).reverse();
    for (const record of records) {
      try {
        const context = pageModuleContext({ initial: false, source: reason, reason, module: record.specifier });
        if (record.cleanup) await record.cleanup(context);
        else if (typeof record.module?.unmount === 'function') await record.module.unmount(context);
      } catch {}
    }
    return records.length;
  }

  function stop(reason = 'live-page-stopped') {
    if (stopped) return runtime;
    stopped = true;
    for (const [targetNode, event, handler, options] of listeners.splice(0)) {
      try {
        targetNode?.removeEventListener?.(event, handler, options);
      } catch {}
    }
    void unmountPageModules(reason);
    if (G[BOOT_KEY]?.runtime === runtime) {
      G[BOOT_KEY].state = 'stopped';
      G[BOOT_KEY].stoppedAt = Date.now();
    }
    try {
      D.dispatchEvent(new CustomEvent('raw:live-page:stopped', {
        detail: { reason },
      }));
    } catch {}
    return runtime;
  }

  const runtime = {
    __runtime: true,
    config,
    rescan(root = target()) {
      dispatchUpdated(root);
      return this;
    },
    status,
    announce,
    mountPageModules,
    updatePageModules,
    stop,
    destroy: stop,
    async close(reason = 'live-page-closed') {
      stop(reason);
      await unmountPageModules(reason);
      return this;
    },
    snapshot() {
      return Object.freeze({
        state: stopped ? 'stopped' : 'running',
        listeners: listeners.length,
        target: config.target || '#app',
        sdspa: Boolean(config.sdspa?.enabled),
        pageModules: pageModules.map((entry) => entry.specifier),
        configuredPageModules: safePageModuleSpecifiers(config.pageModules || config.page?.pageModules || []),
      });
    },
  };

  G[BOOT_KEY] = {
    state: 'running',
    runtime,
    startedAt: Date.now(),
    stoppedAt: null,
  };
  RawNode.livePage = runtime;

  const boot = () => {
    dispatchUpdated(D);
    void mountPageModules();
  };
  if (D.readyState === 'loading') listen(D, 'DOMContentLoaded', boot, { once: true });
  else queueMicrotask(boot);

  listen(D, 'raw:connected', () => {
    status('connected', 'Live');
    announce('Live connected');
  });
  listen(D, 'raw:disconnected', () => {
    status('offline', 'Offline');
    announce('Live disconnected');
  });
  listen(D, 'raw:live:queued', () => status('queued', 'Queued'));
  listen(D, 'raw:live:recovered', () => status('connected', 'Live'));
  listen(D, 'raw:after-update', (event) => { void updatePageModules(event?.detail || {}); });

  listen(D, 'rawnode:sdspa:success', (event) => {
    const root = event?.detail?.target || target();
    dispatchUpdated(root);
    status('connected', 'Live');
  });
  listen(D, 'rawnode:sdspa:assets:loaded', (event) => {
    dispatchUpdated(event?.detail?.target || target());
  });
  listen(D, 'rawnode:sdspa:error', () => status('error', 'Navigation error'));
  listen(G, 'pagehide', () => stop('pagehide'), { once: true });
})();

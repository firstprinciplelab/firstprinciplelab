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

  function stop(reason = 'live-page-stopped') {
    if (stopped) return runtime;
    stopped = true;
    for (const [targetNode, event, handler, options] of listeners.splice(0)) {
      try {
        targetNode?.removeEventListener?.(event, handler, options);
      } catch {}
    }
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
    stop,
    destroy: stop,
    snapshot() {
      return Object.freeze({
        state: stopped ? 'stopped' : 'running',
        listeners: listeners.length,
        target: config.target || '#app',
        sdspa: Boolean(config.sdspa?.enabled),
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

  listen(D, 'DOMContentLoaded', () => dispatchUpdated(D), { once: true });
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

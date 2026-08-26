'use strict';

// src/live/src/console/LivePageInstallCommand.js
// Installs Live full-page + Live SDSPA layouts/assets into an app.

import path from 'node:path';
import { mkdir, writeFile, stat } from 'node:fs/promises';

function flag(argv, name, fallback = false) {
  const key = String(name).replace(/^--?/, '');
  for (const arg of argv || []) {
    if (arg === `--${key}`) return true;
    if (arg === `--no-${key}`) return false;
    if (arg.startsWith(`--${key}=`)) {
      const value = arg.slice(`--${key}=`.length).trim().toLowerCase();
      return !['0', 'false', 'no', 'off'].includes(value);
    }
  }
  return fallback;
}

function value(argv, name, fallback = undefined) {
  const key = String(name).replace(/^--?/, '');
  for (let i = 0; i < (argv || []).length; i++) {
    const arg = argv[i];
    if (arg === `--${key}`) return argv[i + 1] && !String(argv[i + 1]).startsWith('--') ? argv[i + 1] : fallback;
    if (String(arg).startsWith(`--${key}=`)) return String(arg).slice(`--${key}=`.length);
  }
  return fallback;
}

async function exists(file) {
  try { return (await stat(file)).isFile(); } catch { return false; }
}

async function writeNew(file, content, { force = false, dryRun = false } = {}) {
  const already = await exists(file);
  if (already && !force) return { file, changed: false, reason: 'exists' };
  if (!dryRun) {
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, content, 'utf8');
  }
  return { file, changed: true, reason: already ? 'overwritten' : 'created' };
}

const LIVE_APP_LAYOUT = `@raw(head || '')
<!doctype html>
<html lang="{{ lang || 'en' }}" class="rn-live-html" data-rn-live-page="full">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="csrf-token" content="{{ csrfToken || csrf || '' }}" data-rn-head />
  <title>{{ page?.title || title || 'RawNode Live' }}</title>
  <link rel="stylesheet" href="/assets/css/rawnode-live-page.css" data-rn-head />
  @yield('head')
</head>
<body class="rn-live-body">
  <a class="rn-live-skip" href="#app">Skip to Live component</a>
  <div id="rn-layout" class="rn-live-layout" data-rn-layout="layouts.live.app" data-rn-live-layout>
    <header class="rn-live-topbar" data-rn-live-region="topbar">
      <div>
        <p class="rn-live-eyebrow">RawNode Live</p>
        <h1>{{ page?.title || title || 'Live Component' }}</h1>
      </div>
      <div class="rn-live-status" data-rn-live-status="cold" aria-live="polite">Connecting…</div>
    </header>

    <main id="app" class="rn-live-main" data-rn-live-target data-rn-sdspa-target tabindex="-1">
      @yield('content')
      {!! slot || $slot || '' !!}
    </main>
  </div>

  <script type="application/json" id="rn-live-page-config">{!! livePageConfigJson || '{}' !!}</script>
  <script type="module" src="/assets/js/rawnode-live-page.js"></script>
  <script type="module" src="/assets/js/live.js"></script>
</body>
</html>
`;

const LIVE_SPA_LAYOUT = `@raw(head || '')
<!doctype html>
<html lang="{{ lang || 'en' }}" class="rn-live-html" data-rn-live-page="sdspa">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="csrf-token" content="{{ csrfToken || csrf || '' }}" data-rn-head />
  <title>{{ page?.title || title || 'RawNode Live SDSPA' }}</title>
  <link rel="stylesheet" href="/assets/css/rawnode-live-page.css" data-rn-head />
  @yield('head')
</head>
<body class="rn-live-body rn-live-body-sdspa">
  <a class="rn-live-skip" href="#app">Skip to Live component</a>
  <div id="rn-sdspa-progress" class="rn-live-progress" aria-hidden="true"><span></span></div>
  <div id="rn-live-announcer" class="rn-live-sr" aria-live="polite" aria-atomic="true"></div>

  <div id="rn-layout" class="rn-live-layout" data-rn-layout="layouts.live.spa" data-rn-live-layout data-rn-sdspa-shell>
    <header class="rn-live-topbar" data-rn-live-region="topbar">
      <div>
        <p class="rn-live-eyebrow">RawNode Live SDSPA</p>
        <h1>{{ page?.title || title || 'Live Component' }}</h1>
      </div>
      <nav class="rn-live-nav" aria-label="Live navigation">
        @yield('nav')
      </nav>
      <div class="rn-live-status" data-rn-live-status="cold" aria-live="polite">Connecting…</div>
    </header>

    <main id="app" class="rn-live-main" data-rn-live-target data-rn-sdspa-target data-rn-sdspa-region="content" tabindex="-1">
      @yield('content')
      {!! slot || $slot || '' !!}
    </main>
  </div>

  <script type="application/json" id="rn-live-page-config">{!! livePageConfigJson || '{}' !!}</script>
  <script type="module" src="/assets/js/rawnode-live-page.js"></script>
  <script type="module" src="/assets/js/rawnode-sdspa.js"></script>
  <script type="module" src="/assets/js/live.js"></script>
</body>
</html>
`;

const LIVE_PAGE_JS = String.raw`// resources/assets/js/rawnode-live-page.js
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
`;

const LIVE_PAGE_CSS = `/* resources/assets/css/rawnode-live-page.css */\n:root { color-scheme: dark light; }\n.rn-live-html, .rn-live-body { min-height: 100%; }\n.rn-live-body { margin: 0; font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, \"Segoe UI\", sans-serif; background: #111827; color: #e5e7eb; }\n.rn-live-layout { min-height: 100vh; display: flex; flex-direction: column; }\n.rn-live-topbar { display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding: 1rem 1.25rem; border-bottom: 1px solid rgba(255,255,255,.09); background: rgba(17,24,39,.92); backdrop-filter: blur(12px); position: sticky; top: 0; z-index: 20; }\n.rn-live-eyebrow { margin: 0 0 .15rem; color: #a78bfa; font-size: .78rem; letter-spacing: .08em; text-transform: uppercase; font-weight: 700; }\n.rn-live-topbar h1 { margin: 0; font-size: 1.05rem; }\n.rn-live-main { width: min(1120px, calc(100% - 2rem)); margin: 2rem auto; flex: 1; outline: none; }\n.rn-live-status { border: 1px solid rgba(255,255,255,.12); padding: .45rem .7rem; border-radius: 999px; font-size: .8rem; color: #d1d5db; }\n.rn-live-status[data-rn-live-status=connected] { color: #86efac; border-color: rgba(134,239,172,.35); }\n.rn-live-status[data-rn-live-status=offline], .rn-live-status[data-rn-live-status=error] { color: #fca5a5; border-color: rgba(252,165,165,.35); }\n.rn-live-skip { position: fixed; left: .75rem; top: .75rem; transform: translateY(-160%); background: #7c3aed; color: #fff; padding: .55rem .8rem; border-radius: .5rem; z-index: 1000; }\n.rn-live-skip:focus { transform: translateY(0); }\n.rn-live-progress { position: fixed; inset: 0 0 auto 0; height: 3px; z-index: 2000; pointer-events: none; overflow: hidden; }\n.rn-live-progress span { display: block; height: 100%; width: 0%; background: linear-gradient(90deg, #7c3aed, #06b6d4); transition: width .18s ease; }\n.rn-sdspa-navigating .rn-live-progress span, .rn-live-body-sdspa.rn-sdspa-navigating .rn-live-progress span { width: 82%; }\n.rn-live-sr { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0,0,0,0); white-space: nowrap; border: 0; }\n@media (max-width: 720px) { .rn-live-topbar { align-items: flex-start; flex-direction: column; } .rn-live-main { margin-top: 1rem; } }\n`;

export class LivePageInstallCommand {
  constructor(app) {
    this.app = app;
    this.signature = 'live:pages:install';
    this.description = 'Install RawNode Live full-page and Live SDSPA layouts/assets.';
  }

  async handle() {
    const argv = process.argv.slice(2);
    const root = this.app?.rootPath || process.cwd();
    const dryRun = flag(argv, 'dry-run', false);
    const force = flag(argv, 'force', false);
    const viewsRoot = value(argv, 'views', path.join(root, 'resources', 'views'));
    const assetsRoot = value(argv, 'assets', path.join(root, 'resources', 'assets'));

    const writes = [
      await writeNew(path.join(viewsRoot, 'layouts', 'live', 'app.rnv'), LIVE_APP_LAYOUT, { dryRun, force }),
      await writeNew(path.join(viewsRoot, 'layouts', 'live', 'spa.rnv'), LIVE_SPA_LAYOUT, { dryRun, force }),
      await writeNew(path.join(assetsRoot, 'js', 'rawnode-live-page.js'), LIVE_PAGE_JS, { dryRun, force }),
      await writeNew(path.join(assetsRoot, 'css', 'rawnode-live-page.css'), LIVE_PAGE_CSS, { dryRun, force }),
    ];

    return { ok: true, dryRun, force, writes };
  }
}

export default LivePageInstallCommand;

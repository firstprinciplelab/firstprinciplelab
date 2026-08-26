'use strict';
import path from "node:path";
import ConfigManager from "rawnode-config/manager";
import PubSubService from "./src/submodules/services/pub-sub-service/index.js";
import HttpService from "./src/submodules/services/http-service/index.js";
import flagsCorePlugin from "./src/plugins/flags-core-plugin/index.js";
import BusBridgeManagerPlugin from "./src/plugins/bus-bridge-manager-plugin/index.js";
import { config } from "rawnode-config";

// moved import for path

// ------------- Imports from your package -------------// moved import for { config }        // DX core singleton (callable)// moved import for ConfigManager // your Transform-based manager entry (path as in your repo)

// ------------- Services available in your repo -------------// moved import for PubSubService // as provided// moved import for HttpService    // optional: for SSE/NDJSON sources

// ------------- Plugins -------------// moved import for flagsCorePlugin// moved import for BusBridgeManagerPlugin

// --- (A) Boot the DX Core (no async wrapper needed if you use loadSnapshot; here we boot normally) ---
(async () => {
  // Register a simple transform plugin on the core
  config.use(flagsCorePlugin);

  // Boot from file tree; you can also pass schema here if you want core-side checks
  await config.boot({
    cwd: path.join(__dirname),
    dirs: ['config'],
    env: process.env.NODE_ENV || 'development',
    watch: true,                 // file watch hot‑reload
    envOverlay: true,            // apply env overlay as an extra layer
    envOverlayPrefix: 'RAWNODE__',
    strict: true,
    redactDiffOnReload: true,
    // schema: {...} // optional: your JSON‑style schema here
  });

  // Read via DX
  console.log('DB driver:', config('db').get('driver'));            // -> "pg"
  console.log('New dashboard flag:', config.get('feature.flags.newDashboard')); // -> true (coerced by plugin)

  // --- (B) Manager with PubSub bridge ---
  const bus = new PubSubService({ mailboxSize: 256 });
  const cm  = new ConfigManager({
    config: config._service,      // point at the same core service
    envSubst: { enabled: true, prefix: /^RAWNODE__/ },
    overflowPolicy: 'block',
    batchSize: 32,
    yieldEvery: 32
  });

  // Use the bridge plugin so patches on the bus flow into the manager
  cm.use(new BusBridgeManagerPlugin({ pubsub: bus, topic: 'cfg.patch' }));

  await cm.start();
  cm.on('data', (evt) => {
    if (evt && evt.type === 'change') {
      console.log('[manager] batch applied:', evt.diff.length, 'ops; v=', evt.version);
    } else if (evt && evt.type === 'invalid') {
      console.warn('[manager] invalid batch:', evt.errors);
    }
  });

  // (Optional) also mount local file layer & SSE source right on the manager
  // cm.mountFileLayer({ root: path.join(__dirname, 'config'), pattern: '**/*.json{,c}', debounceMs: 120 });
  // cm.linkRemote({ name: 'live', url: 'https://cfg.example.com/stream', type: 'sse' });

  // --- (C) Publish a runtime patch via PubSub; the bridge will feed it to the manager ---
  bus.publish('cfg.patch', { op: 'set', path: 'feature.flags.betaMenu', value: true, scope: 'runtime' });

  // Now core reads the merged, high‑precedence runtime layer (atomic apply through manager)
  setTimeout(() => {
    console.log('betaMenu after patch:', config.get('feature.flags.betaMenu')); // -> true
  }, 50);
})();



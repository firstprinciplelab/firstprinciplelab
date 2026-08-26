'use strict';

// config/importmap.js
// RawNode browser import map. This file is consumed by ViewServiceProvider and
// rendered with @importmap before the first <script type="module">.

const bool = (name, fallback = false) => {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on', 'enabled'].includes(String(value).trim().toLowerCase());
};


const int = (name, fallback, min = 0, max = Number.MAX_SAFE_INTEGER) => {
  const value = Number(process.env[name]);
  return Number.isSafeInteger(value) && value >= min && value <= max ? value : fallback;
};

const csv = (name, fallback = []) => {
  const value = process.env[name];
  if (value == null || value === '') return fallback.slice();
  return Array.from(new Set(String(value).split(',').map((entry) => entry.trim()).filter(Boolean)));
};

const deepFreeze = (value) => {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  for (const child of Object.values(value)) deepFreeze(child);
  return Object.freeze(value);
};

/**
 * Browser-facing module aliases.
 *
 * Native import maps use trailing-slash prefix mappings, not `*` wildcards:
 *   "#router/": "/assets/js/reactive/router/"
 *
 * The ImportMapManager also normalizes legacy `/*` entries in compatibility
 * mode, but this canonical map uses native syntax directly.
 */
export const imports = deepFreeze({
  // RawNode Universal Event Fabric — installer managed
  '#rawnode-events': '/assets/js/events/browser/index.js',
  '#rawnode-events/': '/assets/js/events/',
  '#rawnode-events/browser': '/assets/js/events/browser/index.js',
  '#rawnode-events/boot': '/assets/js/events/browser/boot.js',
  '#rawnode-events/studio': '/assets/js/events/studio/browser/EventStudioRuntime.js',
  '#event-fabric': '/assets/js/events/universal/index.js',
  '#event-fabric/': '/assets/js/events/universal/',
  // End RawNode Universal Event Fabric
  // RawNode Frontend Studio canonical build-free surfaces.
  '#reactive': '/assets/js/reactive/index.js',
  '#reactive/runtime': '/assets/js/reactive/runtime/index.js',
  '#reactive/lifecycle': '/assets/js/reactive/lifecycle/index.js',
  '#reactive/mvc': '/assets/js/reactive/core/mvc.js',
  '#frontend': '/assets/js/app/index.js',
  '#frontend/': '/assets/js/app/',
  '#frontend-studio': '/assets/js/reactive/studio/index.js',
  '#frontend-studio/': '/assets/js/reactive/studio/',
  '#mvc': '/assets/js/reactive/core/mvc.js',
  '#ui': '/assets/js/app/ui/index.js',
  '#ui/': '/assets/js/app/ui/',
  '#reactivity': '/assets/js/reactive/libs/reactivity.js',
  '#rawnode': '/assets/js/reactive/libs/rawnode.js',
  '#html': '/assets/js/reactive/libs/html.js',
  '#domx': '/assets/js/reactive/libs/domx.js',
  '#dom': '/assets/js/reactive/libs/dom.js',
  '#view': '/assets/js/reactive/renderer/view.js',
  '#view-browser': '/assets/js/view/universal/index.js',
  '#view-browser/': '/assets/js/view/universal/',
  '#universal-view': '/assets/js/view/universal/index.js',
  '#universal-view/': '/assets/js/view/universal/',
  '#helpers': '/assets/js/reactive/libs/helpers.js',
  '#rawnode-helpers': '/assets/js/helpers/index.js',
  '#rawnode-helpers/': '/assets/js/helpers/',
  '#raw-fetch': '/assets/js/reactive/libs/raw-fetch.js',
  '#ws-client': '/assets/js/reactive/libs/ws/client.js',

  // Existing spelling/casing compatibility.
  '#rawfetch': '/assets/js/reactive/libs/raw-fetch.js',
  '#wsclient': '/assets/js/reactive/libs/ws/client.js',
  '#rawFetch': '/assets/js/reactive/libs/raw-fetch.js',
  '#wsClient': '/assets/js/reactive/libs/ws/client.js',

  '#resource': '/assets/js/reactive/libs/resource.js',
  '#observer': '/assets/js/reactive/libs/cache-observer.js',
  '#cache': '/assets/js/reactive/libs/cache.js',
  '#create-cache': '/assets/js/reactive/libs/create-cache.js',
  '#live-sync-cache': '/assets/js/reactive/libs/live-sync-cache.js',
  '#storage': '/assets/js/reactive/libs/storage.js',
  '#persistenceidb': '/assets/js/reactive/libs/persistenceidb.js',
  '#offline-queue': '/assets/js/reactive/libs/offline-queue.js',
  '#directive': '/assets/js/reactive/libs/directive.js',
  '#bindings': '/assets/js/reactive/libs/bindings.js',
  '#directive-on-bind': '/assets/js/reactive/libs/directive-on-bind.js',
  '#effect-shim': '/assets/js/reactive/libs/effect-shim.js',
  '#css': '/assets/js/reactive/libs/css.js',

  '#rawnode-css': '/assets/js/rawnode-css-reactive/index.js',
  '#rawnode-css/': '/assets/js/rawnode-css-reactive/',
  '#lib/': '/assets/js/reactive/libs/',
  '#libs/': '/assets/js/reactive/libs/',

  '#router': '/assets/js/reactive/router/index.js',
  '#router/': '/assets/js/reactive/router/',

  '#Router': '/assets/js/reactive/providers/RouteServiceProvider.js',
  '#provider/': '/assets/js/reactive/providers/',

  '#components': '/assets/js/reactive/components/index.js',
  '#components/': '/assets/js/reactive/components/',

  '#component': '/assets/js/reactive/component/index.js',
  '#component/': '/assets/js/reactive/component/',

  // Canonical class-based client component and optional Live bridge surfaces.
  '#reactive/component': '/assets/js/reactive/component/index.js',
  '#reactive/component/': '/assets/js/reactive/component/',
  
  '#reactive/component/client': '/assets/js/reactive/component/client/index.js',
  
  '#reactive/components': '/assets/js/reactive/components/index.js',
  '#reactive/components/': '/assets/js/reactive/components/',
  '#reactive/live': '/assets/js/reactive/live/index.js',
  '#reactive/live/': '/assets/js/reactive/live/',
  '#reactive/live/client': '/assets/js/reactive/live/index.js',
  '#reactive/testing': '/assets/js/reactive/testing/index.js',
  '#reactive-components': '/assets/js/app/components/reactive/index.js',
  '#reactive-components/': '/assets/js/app/components/reactive/',

  '#core': '/assets/js/reactive/libs/core.js',
  '#core/': '/assets/js/reactive/core/',

  '#cores': '/assets/js/reactive/core/index.js',
  '#cores/': '/assets/js/reactive/core/',

  '#utils': '/assets/js/reactive/libs/utils/index.js',
  '#utils/': '/assets/js/reactive/utils/',

  '#plugins': '/assets/js/reactive/plugins/index.js',
  '#plugins/': '/assets/js/reactive/plugins/',

  '#compiler/': '/assets/js/reactive/compiler/',
  '#parser/': '/assets/js/reactive/parser/',

  '#renderer': '/assets/js/reactive/renderer/view.js',
  '#renderer/': '/assets/js/reactive/renderer/',
  '#view/': '/assets/js/reactive/renderer/',

  '#data': '/assets/js/reactive/data/index.js',
  '#data/': '/assets/js/reactive/data/',

  '#pages': '/assets/js/reactive/pages/index.js',
  '#pages/': '/assets/js/reactive/pages/',

  '#live': '/assets/js/reactive/live/index.js',
  '#live/': '/assets/js/reactive/live/',

  '#rendering': '/assets/js/reactive/rendering/index.js',
  '#rendering/': '/assets/js/reactive/rendering/',

  '#runtime': '/assets/js/reactive/runtime/index.js',
  '#runtime/': '/assets/js/reactive/runtime/',

  '#scheduler': '/assets/js/reactive/scheduler/index.js',
  '#scheduler/': '/assets/js/reactive/scheduler/',

  '#observability': '/assets/js/reactive/observability/index.js',
  '#observability/': '/assets/js/reactive/observability/',

  '#lifecycle': '/assets/js/reactive/lifecycle/index.js',
  '#lifecycle/': '/assets/js/reactive/lifecycle/',

  '#hydration': '/assets/js/reactive/hydration/index.js',
  '#hydration/': '/assets/js/reactive/hydration/',

  '#diagnostics': '/assets/js/reactive/diagnostics/index.js',
  '#diagnostics/': '/assets/js/reactive/diagnostics/',

  '#assets': '/assets/js/reactive/assets/index.js',
  '#assets/': '/assets/js/reactive/assets/',

  // Canonical RawNode Server-Driven SPA runtime. These aliases point only to
  // files shipped by the dedicated SDSPA module and are available in the
  // initial shell before any page module imports them.
  '#sdspa': '/assets/js/sdspa/index.js',
  '#sdspa/': '/assets/js/sdspa/',
  '#sdspa/client': '/assets/js/sdspa/SdspaClient.js',
  '#sdspa-client': '/assets/js/sdspa/SdspaClient.js',

  '#compact': '/assets/js/reactive/compact/index.js',
  '#compact/': '/assets/js/reactive/compact/',

  '#security': '/assets/js/reactive/security/index.js',
  '#security/': '/assets/js/reactive/security/',

  '#ssr': '/assets/js/reactive/ssr/index.js',
  '#ssr/': '/assets/js/reactive/ssr/',

  '#testing': '/assets/js/reactive/testing/index.js',
  '#testing/': '/assets/js/reactive/testing/',

  '#rws': '/assets/js/reactive/libs/ws/index.js',
  '#rws/': '/assets/js/reactive/libs/ws/',

  // Canonical RawNode browser WebSocket client. The target exports
  // RawSocketClient, connect(), io(), routing APIs, and a default export.
  '#ws': '/assets/js/rawnode-ws/client/index.js',
  '#rawsocket-client': '/assets/js/rawnode-ws/client/index.js',

  // RawNode Live vNext canonical client modules. `#live` remains reserved for
  // the existing Reactive Live bridge; these aliases avoid that collision.
  '#rawnode-live': '/assets/js/live/transport/LiveClientTransport.js',
  '#rawnode-live/': '/assets/js/live/',
  '#rawnode-live-protocol': '/assets/js/live/protocol/LiveProtocolClient.js',
  '#rawnode-live-browser': '/assets/js/live/browser/index.js',
  '#rawnode-live/browser': '/assets/js/live/browser/index.js',
  '#directives': '/assets/js/reactive/directives/directives.js',
  '#reactive-live-dom': '/assets/js/reactive/live/liveDomAdapter.js',

  '#ws-client-routing': '/assets/js/rawnode-ws/client/routing/index.js',
  '#ws-client-routing/': '/assets/js/rawnode-ws/client/routing/',

  '#websocket-client': '/assets/js/reactive/libs/websocket-client.js',
  '#raw-socket-client': '/assets/js/reactive/libs/raw-socket-client.js',
  '#socket': '/assets/js/reactive/libs/socket.js',
  '#cache-observer': '/assets/js/reactive/libs/cache-observer.js',
  '#defer-dom': '/assets/js/reactive/libs/defer-dom.js',
  '#forms': '/assets/js/reactive/libs/forms.js',
  '#morph-defer': '/assets/js/reactive/libs/morph-defer.js',
  '#profile': '/assets/js/reactive/libs/profile.js',

  '#controller': '/assets/js/app/controllers/index.js',
  '#controller/': '/assets/js/app/controllers/',
  '#models/': '/assets/js/app/models/',
  '#providers/': '/assets/js/app/providers/',
  '#events/': '/assets/js/app/events/',
  '#listeners/': '/assets/js/app/listeners/',
  '#middlewares/': '/assets/js/app/middlewares/',
  '#repositories/': '/assets/js/app/repositories/',
  '#services/': '/assets/js/app/services/',
});

export const scopes = deepFreeze({
  // Example tenant/application override:
  // '/admin/': {
  //   '#controller/': '/assets/js/admin/controllers/',
  // },
});

export const resources = deepFreeze({
  // Optional metadata used by @importmapPreload / importmap_preload().
  '#sdspa': {
    fetchpriority: 'high',
  },
  '#sdspa/client': {
    fetchpriority: 'high',
  },
  // '#ws': {
  //   integrity: process.env.IMPORTMAP_WS_INTEGRITY,
  //   crossorigin: 'anonymous',
  //   fetchpriority: 'high',
  // },
});

const production = ['production', 'prod'].includes(
  String(process.env.APP_ENV || process.env.NODE_ENV || 'development').toLowerCase(),
);

const configuration = {
  schemaVersion: 1,
  enabled: process.env.IMPORTMAP_ENABLED !== 'false',
  profile: process.env.IMPORTMAP_PROFILE || (production ? 'production' : 'compat'),
  buildId: process.env.APP_BUILD_ID || process.env.ASSET_VERSION || null,
  baseUrl: process.env.APP_URL || 'http://rawnode.local/',

  imports,
  scopes,
  resources,
  preload: csv('IMPORTMAP_PRELOAD', []),

  security: {
    sameOrigin: bool('IMPORTMAP_SAME_ORIGIN', true),
    requireHttpsExternal: bool('IMPORTMAP_REQUIRE_HTTPS', production),
    normalizeLegacyWildcards: bool('IMPORTMAP_NORMALIZE_WILDCARDS', true),
    allowProtocolRelative: bool('IMPORTMAP_ALLOW_PROTOCOL_RELATIVE', false),
    allowBlob: bool('IMPORTMAP_ALLOW_BLOB', false),
    allowedOrigins: csv('IMPORTMAP_ALLOWED_ORIGINS', []),
    allowedPrefixes: csv('IMPORTMAP_ALLOWED_PREFIXES', ['/assets/']),
    deniedSpecifiers: csv('IMPORTMAP_DENIED_SPECIFIERS', []),
    deniedTargets: csv('IMPORTMAP_DENIED_TARGETS', []),
    maxImports: int('IMPORTMAP_MAX_IMPORTS', 4096, 1, 100_000),
    maxScopes: int('IMPORTMAP_MAX_SCOPES', 256, 0, 10_000),
    maxEntriesPerScope: int('IMPORTMAP_MAX_SCOPE_IMPORTS', 2048, 1, 100_000),
    maxJsonBytes: int('IMPORTMAP_MAX_BYTES', 1024 * 1024, 1024, 64 * 1024 * 1024),
    invalidEntry: process.env.IMPORTMAP_INVALID_ENTRY || (production ? 'throw' : 'warn'),
  },

  rendering: {
    id: process.env.IMPORTMAP_SCRIPT_ID || 'rawnode-importmap',
    once: process.env.IMPORTMAP_RENDER_ONCE !== 'false',
    pretty: bool('IMPORTMAP_PRETTY', !production),
    dataAttributes: process.env.IMPORTMAP_DATA_ATTRIBUTES !== 'false',
  },

  diagnostics: {
    enabled: process.env.IMPORTMAP_DIAGNOSTICS !== 'false',
    failFast: bool('IMPORTMAP_FAIL_FAST', production),
    require: csv('IMPORTMAP_REQUIRE', [
      '#ws',
      '#reactivity',
      ...(process.env.VIEW_UNIVERSAL_ENABLED === 'true' ? ['#universal-view'] : []),
      ...(process.env.SDSPA_ENABLED === 'false' ? [] : ['#sdspa']),
    ]),
    endpoint: {
      enabled: bool('IMPORTMAP_ENDPOINT', false),
      path: process.env.IMPORTMAP_ENDPOINT_PATH || '/__rnv__/importmap.json',
      cacheControl: process.env.IMPORTMAP_ENDPOINT_CACHE_CONTROL || (
        production
          ? 'public, max-age=300, must-revalidate'
          : 'no-store'
      ),
    },
  },
};

/**
 * Dual-shape compatibility:
 * - `config('importmap.#ws')` keeps working.
 * - `config('importmap.imports.#ws')` is the canonical enterprise path.
 */
export default deepFreeze({
  ...imports,
  ...configuration,
});
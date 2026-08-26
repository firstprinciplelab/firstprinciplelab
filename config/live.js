'use strict';
// config/live.js


const bool = (name, fallback = false) => {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on', 'enabled'].includes(String(value).toLowerCase());
};

const int = (name, fallback) => {
  const value = Number(process.env[name]);
  return Number.isFinite(value) ? Math.trunc(value) : fallback;
};

const csv = (name, fallback = []) => {
  const value = process.env[name];
  if (value == null || value === '') return fallback.slice();
  return Array.from(new Set(String(value).split(',').map((entry) => entry.trim()).filter(Boolean)));
};

const DOCS_MARKDOWN_LIVE_COMPONENTS = Object.freeze([
  'docs-interactive-counter',
  'docs-search',
  'docs-delivery-state-demo',
  'docs-request-inspector',
  'docs-code-playground',
  'docs-connection-diagnostics',
  'docs-navigation-diagnostics',
  'docs-page-feedback',
  'docs-version-switcher',
  'docs-locale-switcher',
]);

export default {
  secret: process.env.LIVE_SECRET || process.env.RAWNODE_LIVE_SECRET || process.env.APP_KEY,
  // Optional rotation:
  // keys: [
  //   { id: '2026-07-primary', secret: process.env.LIVE_KEY_2026_07, primary: true },
  //   { id: '2026-06-old', secret: process.env.LIVE_KEY_2026_06 },
  // ],

  trace: bool('LIVE_TRACE', false),
  defaultRoom: process.env.LIVE_DEFAULT_ROOM || 'general',
  spaTarget: process.env.LIVE_SPA_TARGET || '#app',

  protocol: {
    version: 3,
    minimumVersion: 1,
    supportedVersions: [3, 2, 1],
    tupleCompatibility: true,
  },

  limits: {
    maxPacketBytes: process.env.LIVE_MAX_PACKET_BYTES || '512kb',
    maxActionPayloadBytes: process.env.LIVE_MAX_ACTION_BYTES || '256kb',
    maxHtmlBytes: process.env.LIVE_MAX_HTML_BYTES || '2mb',
    maxParams: int('LIVE_MAX_PARAMS', 32),
    maxEvents: int('LIVE_MAX_EVENTS', 64),
    snapshotTtlMs: int('LIVE_SNAPSHOT_TTL_MS', 30 * 60 * 1000),
  },

  actions: {
    explicit: bool('LIVE_EXPLICIT_ACTIONS', process.env.NODE_ENV === 'production'),
    timeoutMs: int('LIVE_ACTION_TIMEOUT_MS', 30_000),
  },

  security: {
    bindComponentInstance: bool('LIVE_BIND_COMPONENT_INSTANCE', true),
    requireIdentityScope: bool('LIVE_REQUIRE_IDENTITY_SCOPE', false),
    clockSkewMs: int('LIVE_CLOCK_SKEW_MS', 30_000),
  },

  props: {
    unknown: process.env.LIVE_PROPS_UNKNOWN || (process.env.NODE_ENV === 'production' ? 'error' : 'preserve'),
    coerce: bool('LIVE_PROPS_COERCE', true),
    maxProps: int('LIVE_PROPS_MAX_PROPS', 128),
    maxDepth: int('LIVE_PROPS_MAX_DEPTH', 16),
    maxKeys: int('LIVE_PROPS_MAX_KEYS', 2_048),
    maxBytes: int('LIVE_PROPS_MAX_BYTES', 256 * 1024),
  },

  views: {
    defaultTrust: process.env.LIVE_VIEW_DEFAULT_TRUST || 'application',
    maxDescriptorDepth: int('LIVE_VIEW_DESCRIPTOR_MAX_DEPTH', 8),
    duplicatePolicy: process.env.LIVE_VIEW_DUPLICATE_POLICY || (process.env.NODE_ENV === 'production' ? 'error' : 'replace'),
    allowUnregister: bool('LIVE_VIEW_ALLOW_UNREGISTER', false),
    freeze: bool('LIVE_VIEW_FREEZE', process.env.NODE_ENV === 'production'),

    markdown: {
      enabled: bool('LIVE_MARKDOWN_ENABLED', true),
      allowUntrustedTokens: bool('LIVE_MARKDOWN_ALLOW_UNTRUSTED_TOKENS', false),
      liveComponents: {
        enabled: bool('LIVE_MARKDOWN_LIVE_COMPONENTS', true),
        allow: csv('LIVE_MARKDOWN_LIVE_COMPONENT_ALLOW', DOCS_MARKDOWN_LIVE_COMPONENTS),
        deny: csv('LIVE_MARKDOWN_LIVE_COMPONENT_DENY', []),
        requireStableKey: bool('LIVE_MARKDOWN_REQUIRE_STABLE_KEYS', true),
        maxPerRender: int('LIVE_MARKDOWN_MAX_COMPONENTS', 64),
        maxDepth: int('LIVE_MARKDOWN_MAX_COMPONENT_DEPTH', 16),
        maxPropBytes: int('LIVE_MARKDOWN_MAX_COMPONENT_PROP_BYTES', 64 * 1024),
        exposeSlot: bool('LIVE_MARKDOWN_EXPOSE_COMPONENT_SLOT', false),
      },
    },
  },

  tree: {
    enabled: bool('LIVE_TREE_ENABLED', true),
    strictKeys: bool('LIVE_TREE_STRICT_KEYS', process.env.NODE_ENV === 'production'),
    requireSignedChildren: bool('LIVE_TREE_REQUIRE_SIGNED_CHILDREN', true),
    maxTrees: int('LIVE_TREE_MAX_TREES', 10_000),
    maxNodesPerTree: int('LIVE_TREE_MAX_NODES', 1_024),
    maxChildrenPerComponent: int('LIVE_TREE_MAX_CHILDREN', 256),
    maxDepth: int('LIVE_TREE_MAX_DEPTH', 32),
    maxSnapshotNodes: int('LIVE_TREE_SNAPSHOT_MAX_NODES', 256),
    maxSnapshotBytes: int('LIVE_TREE_SNAPSHOT_MAX_BYTES', 512 * 1024),
    ttlMs: int('LIVE_TREE_TTL_MS', 30 * 60 * 1000),
  },

  navigation: {
    sameOrigin: true,
    allowedPrefixes: ['/', '/dashboard', '/docs'],
    deny: ['/admin/impersonate'],
  },

  rooms: {
    defaultAllow: bool('LIVE_ROOMS_DEFAULT_ALLOW', process.env.NODE_ENV !== 'production'),
    rooms: {
      'public.**': { presence: false },
      'tenant.{tenantId}.**': { presence: true },
      'private.{userId}.**': { presence: true, encrypted: true },
    },
  },

  state: {
    driver: process.env.LIVE_STATE_DRIVER || (process.env.REDIS_HOST ? 'redis' : 'memory'),
    prefix: process.env.LIVE_STATE_PREFIX || 'rawnode:live:state:',
    lockTtlMs: int('LIVE_STATE_LOCK_TTL_MS', 15_000),
    lockWaitMs: int('LIVE_STATE_LOCK_WAIT_MS', 10_000),
    maxHistory: int('LIVE_STATE_HISTORY', 10),
  },

  metrics: {
    enabled: process.env.LIVE_METRICS !== 'false',
    prefix: process.env.LIVE_METRICS_PREFIX || 'rawnode_live',
    historyLimit: int('LIVE_METRICS_HISTORY', 512),
  },

  idempotency: {
    maxEntries: int('LIVE_IDEMPOTENCY_MAX', 10_000),
    ttlMs: int('LIVE_IDEMPOTENCY_TTL_MS', 30 * 60 * 1000),
  },

  delivery: {
    maxEntries: int('LIVE_DELIVERY_MAX_ENTRIES', 10_000),
    ttlMs: int('LIVE_DELIVERY_TTL_MS', 30 * 60 * 1000),
    maxResultBytes: process.env.LIVE_DELIVERY_MAX_RESULT_BYTES || '2mb',
  },

  scheduler: {
    maxConcurrent: int('LIVE_SCHEDULER_MAX_CONCURRENT', 64),
    maxQueued: int('LIVE_SCHEDULER_MAX_QUEUED', 2_048),
    maxQueuedPerKey: int('LIVE_SCHEDULER_MAX_PER_COMPONENT', 128),
    defaultTimeoutMs: int('LIVE_ACTION_TIMEOUT_MS', 30_000),
  },

  batching: {
    enabled: bool('LIVE_BATCHING_ENABLED', true),
    maxActions: int('LIVE_BATCH_MAX_ACTIONS', 64),
    maxBytes: process.env.LIVE_BATCH_MAX_BYTES || '256kb',
    maxConcurrency: int('LIVE_BATCH_MAX_CONCURRENCY', 16),
  },

  browser: {
    ownership: { defaultOwner: process.env.LIVE_BROWSER_DEFAULT_OWNER || 'live' },
    tree: {
      maxNodes: int('LIVE_BROWSER_TREE_MAX_NODES', int('LIVE_TREE_MAX_NODES', 1_024)),
      maxChildrenPerComponent: int('LIVE_BROWSER_TREE_MAX_CHILDREN', int('LIVE_TREE_MAX_CHILDREN', 256)),
      maxSnapshotNodes: int('LIVE_BROWSER_TREE_SNAPSHOT_MAX_NODES', int('LIVE_TREE_SNAPSHOT_MAX_NODES', 256)),
      maxSnapshotBytes: int('LIVE_BROWSER_TREE_SNAPSHOT_MAX_BYTES', int('LIVE_TREE_SNAPSHOT_MAX_BYTES', 512 * 1024)),
      maxChildOperations: int('LIVE_BROWSER_TREE_MAX_OPERATIONS', 512),
      maxTreeDepth: int('LIVE_BROWSER_TREE_MAX_DEPTH', int('LIVE_TREE_MAX_DEPTH', 32)),
    },
    patches: {
      maxHtmlBytes: int('LIVE_BROWSER_MAX_HTML_BYTES', 2 * 1024 * 1024),
      timeoutMs: int('LIVE_BROWSER_PATCH_TIMEOUT_MS', 15_000),
    },
    domState: {
      maxControls: int('LIVE_BROWSER_MAX_CONTROLS', 2_000),
      preserveScroll: bool('LIVE_BROWSER_PRESERVE_SCROLL', true),
    },
    transitions: {
      enabled: bool('LIVE_BROWSER_TRANSITIONS', true),
      timeoutMs: int('LIVE_BROWSER_TRANSITION_TIMEOUT_MS', 1_000),
    },
    commands: {
      maxCommands: int('LIVE_BROWSER_COMMANDS_MAX', 256),
      maxCommandsPerBatch: int('LIVE_BROWSER_COMMAND_BATCH_MAX', 64),
      maxPayloadBytes: int('LIVE_BROWSER_COMMAND_BYTES', 256 * 1024),
      timeoutMs: int('LIVE_BROWSER_COMMAND_TIMEOUT_MS', 5_000),
    },
    batching: {
      maxActions: int('LIVE_BROWSER_BATCH_MAX_ACTIONS', 64),
      maxBytes: int('LIVE_BROWSER_BATCH_BYTES', 256 * 1024),
      flushMode: process.env.LIVE_BROWSER_BATCH_FLUSH || 'microtask',
    },
    streams: {
      maxOperations: int('LIVE_BROWSER_STREAM_MAX_OPERATIONS', 1_000),
      maxHtmlBytes: int('LIVE_BROWSER_STREAM_HTML_BYTES', 2 * 1024 * 1024),
    },
    optimistic: {
      maxTransactions: int('LIVE_BROWSER_OPTIMISTIC_MAX', 1_000),
      timeoutMs: int('LIVE_BROWSER_OPTIMISTIC_TIMEOUT_MS', 30_000),
    },
    offline: {
      storageKey: process.env.LIVE_BROWSER_OFFLINE_KEY || 'rawnode.live.offline.v4',
      maxEntries: int('LIVE_BROWSER_OFFLINE_MAX', 1_000),
      maxBytes: int('LIVE_BROWSER_OFFLINE_BYTES', 2 * 1024 * 1024),
      ttlMs: int('LIVE_BROWSER_OFFLINE_TTL_MS', 24 * 60 * 60_000),
    },
    tabs: {
      channelName: process.env.LIVE_BROWSER_TAB_CHANNEL || 'rawnode.live.v4',
      heartbeatMs: int('LIVE_BROWSER_TAB_HEARTBEAT_MS', 2_000),
      leaseMs: int('LIVE_BROWSER_TAB_LEASE_MS', 7_000),
      claimTtlMs: int('LIVE_BROWSER_TAB_CLAIM_TTL_MS', 60_000),
    },
    uploads: {
      negotiateEndpoint: process.env.LIVE_UPLOAD_NEGOTIATE_ENDPOINT || '/__live/uploads/negotiate',
      finalizeEndpoint: process.env.LIVE_UPLOAD_FINALIZE_ENDPOINT || '/__live/uploads/finalize',
      maxFiles: int('LIVE_UPLOAD_MAX_FILES', 16),
      maxFileBytes: int('LIVE_UPLOAD_MAX_FILE_BYTES', 100 * 1024 * 1024),
      chunkBytes: int('LIVE_UPLOAD_CHUNK_BYTES', 5 * 1024 * 1024),
      timeoutMs: int('LIVE_UPLOAD_TIMEOUT_MS', 120_000),
    },
    diagnostics: {
      enabled: process.env.LIVE_BROWSER_METRICS !== 'false',
      historyLimit: int('LIVE_BROWSER_HISTORY_LIMIT', 512),
    },
  },

  resume: {
    maxEntries: int('LIVE_RESUME_MAX_ENTRIES', 20_000),
    ttlMs: int('LIVE_RESUME_TTL_MS', 5 * 60 * 1000),
  },

  components: {
    autoRegister: undefined,
    paths: ['app/Http/Live', 'app/Live'],
    recursive: true,
    aliases: true,
    naming: 'kebab',
  },

  pages: {
    enabled: bool('LIVE_PAGES_ENABLED', true),

    // Full-page Live layout, used by Router.live('/counter', Counter).
    layout: process.env.LIVE_PAGE_LAYOUT || 'layouts.live.app',

    // SDSPA Live layout, used by Router.liveSpa('/counter', Counter) or Router.live(..., { sdspa: true }).
    spaLayout: process.env.LIVE_PAGE_SPA_LAYOUT || 'layouts.live.spa',

    defaultMode: process.env.LIVE_PAGE_MODE || 'page', // page | sdspa
    target: process.env.LIVE_PAGE_TARGET || process.env.LIVE_SPA_TARGET || '#app',
    layoutTarget: process.env.LIVE_PAGE_LAYOUT_TARGET || '#rn-layout',
    layoutOnSpa: bool('LIVE_PAGE_LAYOUT_ON_SPA', true),
    morph: bool('LIVE_PAGE_MORPH', true),
    preserveScroll: bool('LIVE_PAGE_PRESERVE_SCROLL', true),
    titleStrategy: process.env.LIVE_PAGE_TITLE_STRATEGY || 'server',
    regions: process.env.LIVE_PAGE_REGIONS
      ? process.env.LIVE_PAGE_REGIONS.split(',').map((s) => s.trim()).filter(Boolean)
      : [],

    script: process.env.LIVE_CLIENT_SCRIPT || '/assets/js/live.js',
    adapterScript: process.env.LIVE_PAGE_ADAPTER_SCRIPT || '/assets/js/rawnode-live-page.js',
    sdspaScript: process.env.LIVE_PAGE_SDSPA_SCRIPT || '/assets/js/rawnode-sdspa.js',
    stylesheet: process.env.LIVE_PAGE_STYLESHEET || '/assets/css/rawnode-live-page.css',

    assets: {
      enabled: bool('LIVE_PAGE_ASSETS', true),
      autoStyles: bool('LIVE_PAGE_AUTO_STYLES', true),
      autoScripts: bool('LIVE_PAGE_AUTO_SCRIPTS', true),
      reloadScripts: bool('LIVE_PAGE_RELOAD_SCRIPTS', true),
      failFast: bool('LIVE_PAGE_ASSET_FAIL_FAST', false),
    },

    client: {
      debug: bool('LIVE_CLIENT_DEBUG', bool('LIVE_TRACE', false)),
      // Follow the canonical WebSocket mount unless Live is explicitly
      // assigned a different upgrade path.
      wsPath: process.env.LIVE_CLIENT_WS_PATH || process.env.WS_PATH || '/',
      authMode: process.env.LIVE_CLIENT_AUTH_MODE || 'cookie',
      security: {
        tokenInUrl: bool('LIVE_CLIENT_TOKEN_IN_URL', false),
        includeCookiePayload: bool('LIVE_CLIENT_COOKIE_PAYLOAD', false),
      },
      spaNavigation: bool('LIVE_CLIENT_SPA_NAVIGATION', true),
      actionTimeoutMs: int('LIVE_CLIENT_ACTION_TIMEOUT_MS', 15000),
      clickLockMs: int('LIVE_CLIENT_CLICK_LOCK_MS', 300),
    },
  },
};
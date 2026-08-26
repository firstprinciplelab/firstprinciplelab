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
      spaNavigation: bool('LIVE_CLIENT_SPA_NAVIGATION', true),
      actionTimeoutMs: int('LIVE_CLIENT_ACTION_TIMEOUT_MS', 15000),
      clickLockMs: int('LIVE_CLIENT_CLICK_LOCK_MS', 300),
    },
  },
};
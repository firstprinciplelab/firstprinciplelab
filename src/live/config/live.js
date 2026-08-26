'use strict';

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
  },

  navigation: {
    sameOrigin: true,
    allowedPrefixes: ['/', '/dashboard', '/docs'],
    deny: ['/admin/impersonate'],
  },

  rooms: {
    defaultAllow: true,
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
  },

  components: {
    autoRegister: undefined,
    paths: ['app/Http/Live', 'app/Live'],
    recursive: true,
    aliases: true,
    naming: 'kebab',
  },
};

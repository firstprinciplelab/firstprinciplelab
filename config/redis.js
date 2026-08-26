'use strict';

// config/redis.js
// RawNode Redis enterprise configuration.

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enable', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disable', 'disabled']);

function bool(name, fallback = false) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function int(name, fallback, min = Number.MIN_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER) {
  const value = Number(process.env[name]);
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(value)));
}

function string(name, fallback = undefined) {
  const value = process.env[name];
  if (value == null) return fallback;
  const normalized = String(value).trim();
  return normalized || fallback;
}

function optionalInt(name, fallback = undefined, min = Number.MIN_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER) {
  if (process.env[name] == null || process.env[name] === '') return fallback;
  return int(name, fallback, min, max);
}

function list(name, fallback = []) {
  const value = string(name);
  if (!value) return fallback;
  const out = value.split(',').map((entry) => entry.trim()).filter(Boolean);
  return out.length ? out : fallback;
}

const environment = string('APP_ENV', string('NODE_ENV', 'production')).toLowerCase();
const production = environment === 'production';
const profile = string('REDIS_PROFILE', production ? 'enterprise' : 'compat');
const driver = string('REDIS_DRIVER', 'standalone');
const protocol = bool('REDIS_RESP3', false) ? 3 : int('REDIS_PROTOCOL', 2, 2, 3);
const redisUrl = string('REDIS_URL');
const redisSocketPath = string('REDIS_SOCKET_PATH');
const redisHost = string('REDIS_HOST', redisUrl || redisSocketPath ? undefined : '127.0.0.1');
const redisPort = process.env.REDIS_PORT == null || process.env.REDIS_PORT === ''
  ? (redisUrl || redisSocketPath ? undefined : 6379)
  : int('REDIS_PORT', 6379, 1, 65_535);
const redisDb = process.env.REDIS_DB == null || process.env.REDIS_DB === ''
  ? (redisUrl ? undefined : 0)
  : int('REDIS_DB', 0, 0);
const tlsEnabled = bool('REDIS_TLS', false);
const password = string('REDIS_PASSWORD');
const username = string('REDIS_USERNAME');

const tls = tlsEnabled
  ? {
      enabled: true,
      servername: string('REDIS_TLS_SERVERNAME'),
      rejectUnauthorized: bool('REDIS_TLS_REJECT_UNAUTHORIZED', true),
      // Bind binary CA/cert/key material through configuration or a secret
      // provider. Do not read certificate files synchronously in this config.
    }
  : false;

const common = {
  profile,
  driver,
  url: redisUrl,
  path: redisSocketPath,
  host: redisHost,
  port: redisPort,
  username,
  password,
  db: redisDb,
  protocol,
  tls,
  nodes: list('REDIS_CLUSTER_NODES', []),
  startupNodes: list('REDIS_CLUSTER_NODES', []),
  sentinels: list('REDIS_SENTINELS', []),
  masterName: string('REDIS_SENTINEL_MASTER'),

  autoConnect: true,
  lazyConnect: false,
  autoReconnect: bool('REDIS_AUTO_RECONNECT', true),
  connectTimeout: int('REDIS_CONNECT_TIMEOUT_MS', 10_000, 100),
  socketTimeout: int('REDIS_SOCKET_TIMEOUT_MS', 0, 0),
  commandTimeoutMs: int('REDIS_COMMAND_TIMEOUT_MS', profile === 'enterprise' ? 5_000 : 0, 0),

  keepAlive: bool('REDIS_KEEP_ALIVE', true),
  keepAliveDelay: int('REDIS_KEEP_ALIVE_DELAY_MS', 1_000, 0),
  noDelay: bool('REDIS_NO_DELAY', true),

  maxOfflineQueue: int('REDIS_MAX_OFFLINE_QUEUE', 1_000, 0),
  maxOfflineQueueBytes: int('REDIS_MAX_OFFLINE_QUEUE_BYTES', 64 * 1024 * 1024, 0),
  maxPendingCommands: int('REDIS_MAX_PENDING_COMMANDS', 10_000, 0),
  offlineQueueStrategy: string('REDIS_OFFLINE_QUEUE_STRATEGY', 'error'),

  parser: {
    protocol: protocol === 3 ? 'RESP3' : 'RESP2',
    maxBufferedBytes: int('REDIS_PARSER_MAX_BUFFERED_BYTES', 64 * 1024 * 1024, 1_024),
    maxReplyBytes: int('REDIS_PARSER_MAX_REPLY_BYTES', 64 * 1024 * 1024, 1_024),
    maxBulkBytes: int('REDIS_PARSER_MAX_BULK_BYTES', 32 * 1024 * 1024, 1_024),
    maxArrayLength: int('REDIS_PARSER_MAX_ARRAY_LENGTH', 1_000_000, 1),
    maxLineBytes: int('REDIS_PARSER_MAX_LINE_BYTES', 1024 * 1024, 128),
    maxDepth: int('REDIS_PARSER_MAX_DEPTH', 256, 1),
    returnBuffers: bool('REDIS_RETURN_BUFFERS', true),
    bigint: bool('REDIS_BIGINT', false),
    metrics: bool('REDIS_PARSER_METRICS', false),
    resetOnProtocolError: bool('REDIS_RESET_ON_PROTOCOL_ERROR', true),
  },

  timeouts: {
    defaultMs: int('REDIS_COMMAND_TIMEOUT_MS', profile === 'enterprise' ? 5_000 : 0, 0),
    maxTombstones: int('REDIS_MAX_TOMBSTONES', 10_000, 1),
    maxTombstoneAgeMs: int('REDIS_MAX_TOMBSTONE_AGE_MS', 60_000, 1_000),
    disconnectOnTombstonePressure: bool('REDIS_DISCONNECT_ON_TOMBSTONE_PRESSURE', profile === 'enterprise'),
  },

  commandPolicy: {
    mode: string('REDIS_COMMAND_POLICY', profile === 'enterprise' ? 'strict' : 'compat'),
    dangerous: string('REDIS_DANGEROUS_COMMANDS', profile === 'enterprise' ? 'deny' : 'allow'),
    unknownClusterKeys: string('REDIS_UNKNOWN_CLUSTER_KEYS', profile === 'enterprise' ? 'reject' : 'fallback'),
  },

  security: {
    redact: bool('REDIS_REDACT', true),
    requireTlsForPassword: bool('REDIS_REQUIRE_TLS_FOR_PASSWORD', production),
  },

  bootstrap: {
    hello: bool('REDIS_BOOTSTRAP_HELLO', protocol === 3),
    setInfo: bool('REDIS_BOOTSTRAP_SETINFO', true),
    ignoreUnsupported: bool('REDIS_BOOTSTRAP_IGNORE_UNSUPPORTED', true),
  },

  observability: {
    enabled: bool('REDIS_OBSERVABILITY', true),
    metrics: bool('REDIS_METRICS', true),
    historyLimit: int('REDIS_EVENT_HISTORY', profile === 'enterprise' ? 2_048 : 512, 0),
    slowCommandMs: int('REDIS_SLOW_COMMAND_MS', profile === 'enterprise' ? 50 : 100, 1),
    prometheusPrefix: string('REDIS_METRICS_PREFIX', 'rawnode_redis'),
  },

  health: {
    maxPendingCommands: int('REDIS_HEALTH_MAX_PENDING', 10_000, 1),
    maxTopologyAgeMs: int('REDIS_HEALTH_MAX_TOPOLOGY_AGE_MS', 90_000, 1_000),
  },

  gracefulShutdown: {
    enabled: bool('REDIS_GRACEFUL_SHUTDOWN', true),
    timeoutMs: int('REDIS_SHUTDOWN_TIMEOUT_MS', 15_000, 100),
  },

  roles: {
    enabled: bool('REDIS_ROLE_POOLS', profile === 'enterprise'),
    transaction: {
      min: int('REDIS_TRANSACTION_POOL_MIN', 0, 0),
      max: int('REDIS_TRANSACTION_POOL_MAX', 8, 1),
      acquireTimeoutMs: int('REDIS_TRANSACTION_POOL_ACQUIRE_TIMEOUT_MS', 5_000, 1),
      idleTimeoutMs: int('REDIS_TRANSACTION_POOL_IDLE_TIMEOUT_MS', 30_000, 1_000),
      maxWaiters: int('REDIS_TRANSACTION_POOL_MAX_WAITERS', 2_048, 1),
    },
    blocking: {
      min: int('REDIS_BLOCKING_POOL_MIN', 0, 0),
      max: int('REDIS_BLOCKING_POOL_MAX', 16, 1),
      acquireTimeoutMs: int('REDIS_BLOCKING_POOL_ACQUIRE_TIMEOUT_MS', 5_000, 1),
      idleTimeoutMs: int('REDIS_BLOCKING_POOL_IDLE_TIMEOUT_MS', 30_000, 1_000),
      maxWaiters: int('REDIS_BLOCKING_POOL_MAX_WAITERS', 4_096, 1),
    },
  },

  pubsub: {
    poolSize: int('REDIS_PUBSUB_POOL_SIZE', 1, 1),
    maxHandlerConcurrency: int('REDIS_PUBSUB_MAX_HANDLER_CONCURRENCY', 64, 1),
    maxBacklog: int('REDIS_PUBSUB_MAX_BACKLOG', 10_000, 1),
    preserveOrder: bool('REDIS_PUBSUB_PRESERVE_ORDER', true),
  },

  tracking: {
    enabled: bool('REDIS_TRACKING', false),
    mode: string('REDIS_TRACKING_MODE', 'optin'),
    noloop: bool('REDIS_TRACKING_NOLOOP', true),
    cache: {
      maxEntries: int('REDIS_TRACKING_MAX_ENTRIES', 10_000, 1),
      maxBytes: int('REDIS_TRACKING_MAX_BYTES', 64 * 1024 * 1024, 1_024),
    },
  },
};

export default {
  enabled: bool('REDIS_ENABLED', true),
  profile,
  driver,

  eagerConnect: bool('REDIS_EAGER_CONNECT', false),
  eagerConnections: list('REDIS_EAGER_CONNECTIONS', ['default']),
  requiredConnections: list('REDIS_REQUIRED_CONNECTIONS', ['default']),
  healthConnections: list('REDIS_HEALTH_CONNECTIONS', ['default']),

  readyTimeoutMs: int('REDIS_READY_TIMEOUT_MS', 15_000, 100),
  healthTimeoutMs: int('REDIS_HEALTH_TIMEOUT_MS', 2_000, 100),
  shutdownTimeoutMs: int('REDIS_SHUTDOWN_TIMEOUT_MS', 15_000, 100),
  healthCheckOnBoot: bool('REDIS_HEALTH_CHECK_ON_BOOT', bool('REDIS_EAGER_CONNECT', false)),
  healthPing: bool('REDIS_HEALTH_PING', true),
  failFast: bool('REDIS_FAIL_FAST', production),
  bootSummary: bool('REDIS_BOOT_SUMMARY', true),
  strictConnections: bool('REDIS_STRICT_CONNECTIONS', profile === 'enterprise'),
  strictConfig: bool('REDIS_STRICT_CONFIG', profile === 'enterprise'),
  connectConcurrency: int('REDIS_CONNECT_CONCURRENCY', 4, 1, 64),
  shutdownConcurrency: int('REDIS_SHUTDOWN_CONCURRENCY', 8, 1, 64),
  // Preserve the historical development helper in compat mode; enterprise and
  // production profiles keep process-global state disabled by default.
  exposeGlobal: bool('REDIS_EXPOSE_GLOBAL', !production && profile === 'compat'),

  defaultConnection: string('REDIS_CONNECTION', 'default'),
  subscriberConnection: string('REDIS_SUBSCRIBER_CONNECTION', 'subscriber'),
  publisherConnection: string('REDIS_PUBLISHER_CONNECTION', 'publisher'),
  cacheConnection: string('REDIS_CACHE_CONNECTION', 'cache'),

  // Global defaults inherited by every configured connection.
  ...common,

  connections: {
    default: {
      ...common,
      nodes: list('REDIS_CLUSTER_NODES', []),
      startupNodes: list('REDIS_CLUSTER_NODES', []),
      sentinels: list('REDIS_SENTINELS', []),
      masterName: string('REDIS_SENTINEL_MASTER'),
    },

    cache: {
      ...common,
      db: int('REDIS_CACHE_DB', driver === 'cluster' ? 0 : 1, 0),
      database: int('REDIS_CACHE_DB', driver === 'cluster' ? 0 : 1, 0),
      name: string('REDIS_CACHE_CLIENT_NAME'),
      tracking: {
        ...common.tracking,
        enabled: bool('REDIS_CACHE_TRACKING', common.tracking.enabled),
      },
    },

    subscriber: {
      ...common,
      db: optionalInt('REDIS_SUBSCRIBER_DB', redisDb, 0),
      database: optionalInt('REDIS_SUBSCRIBER_DB', redisDb, 0),
      name: string('REDIS_SUBSCRIBER_CLIENT_NAME'),
      publisher: { enabled: false },
      tracking: { enabled: false },
      pubsub: {
        ...common.pubsub,
        poolSize: int('REDIS_SUBSCRIBER_POOL_SIZE', common.pubsub.poolSize, 1),
      },
    },

    publisher: {
      ...common,
      db: optionalInt('REDIS_PUBLISHER_DB', redisDb, 0),
      database: optionalInt('REDIS_PUBLISHER_DB', redisDb, 0),
      name: string('REDIS_PUBLISHER_CLIENT_NAME'),
      tracking: { enabled: false },
      publisher: {
        enabled: bool('REDIS_PUBLISHER_ENABLED', true),
        useForPublish: bool('REDIS_PUBLISHER_USE_FOR_PUBLISH', true),
        replyOff: bool('REDIS_PUBLISHER_REPLY_OFF', true),
        writeOnly: bool('REDIS_PUBLISHER_WRITE_ONLY', true),
        fallbackToMain: bool('REDIS_PUBLISHER_FALLBACK', true),
        name: string('REDIS_PUBLISHER_SOCKET_NAME'),
        maxOfflineQueue: int('REDIS_PUBLISHER_MAX_OFFLINE_QUEUE', 10_000, 0),
      },
    },
  },

  aliases: {},
};
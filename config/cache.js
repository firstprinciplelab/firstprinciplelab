'use strict';

// config/cache.js
// RawNode Cache: compatibility-first defaults with opt-in enterprise/production
// profiles. Every limit is bounded and all additions preserve the v1 surface.

const TRUE = new Set(['1', 'true', 'yes', 'on', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'off', 'disabled']);
const env = (name, fallback = undefined) => {
  const value = process.env[name];
  return value == null || value === '' ? fallback : String(value).trim();
};
const bool = (name, fallback = false) => {
  const value = env(name);
  if (value === undefined) return fallback;
  const normalized = value.toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
};
const int = (name, fallback, min = Number.MIN_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER) => {
  const value = Number(env(name));
  return Number.isSafeInteger(value) && value >= min && value <= max ? value : fallback;
};

const redisEnabled = bool('CACHE_REDIS_ENABLED', false);
const production = ['production', 'prod'].includes(env('APP_ENV', env('NODE_ENV', 'development')).toLowerCase());
const application = env('APP_NAME', 'rawnode');
const environment = env('APP_ENV', env('NODE_ENV', 'production'));

export default {
  profile: env('CACHE_PROFILE', 'compat'), // compat | enterprise | production | strict
  default: env('CACHE_STORE', 'app'),
  keyPrefix: env('CACHE_KEY_PREFIX', 'rncache'),
  prefix: env('CACHE_PREFIX', `${application}:${environment}:cache`),

  redis: {
    enabled: redisEnabled,
    required: bool('CACHE_REDIS_REQUIRED', false),
    reuse: bool('CACHE_REDIS_REUSE', true),
    binding: env('CACHE_REDIS_BINDING', 'redis.cache'),
    readyTimeoutMs: int('CACHE_REDIS_READY_TIMEOUT_MS', 5_000, 1),
    host: env('CACHE_REDIS_HOST', env('REDIS_HOST', '127.0.0.1')),
    port: int('CACHE_REDIS_PORT', int('REDIS_PORT', 6379, 1, 65_535), 1, 65_535),
    password: env('CACHE_REDIS_PASSWORD', env('REDIS_PASSWORD')),
    db: int('CACHE_REDIS_DB', int('REDIS_DB', 0, 0), 0),
  },

  keyVersioning: {
    enabled: bool('CACHE_KEY_VERSIONING', true),
    legacyFallback: bool('CACHE_LEGACY_KEY_FALLBACK', true),
    readRepair: bool('CACHE_LEGACY_KEY_READ_REPAIR', true),
    prefix: env('CACHE_EPOCH_PREFIX', '__rncache:epoch'),
    maxLocalEpochs: int('CACHE_EPOCH_LOCAL_MAX', 100_000, 16),
    localTtlMs: int('CACHE_EPOCH_LOCAL_TTL_MS', 60_000, 0),
  },

  tags: {
    prefix: env('CACHE_TAG_PREFIX', '__rncache:tag'),
    maxLocalTags: int('CACHE_TAG_LOCAL_MAX', 100_000, 16),
    localTtlMs: int('CACHE_TAG_LOCAL_TTL_MS', 5 * 60_000, 0),
  },

  invalidation: {
    enabled: bool('CACHE_INVALIDATION', redisEnabled),
    required: bool('CACHE_INVALIDATION_REQUIRED', false),
    failFast: bool('CACHE_INVALIDATION_FAIL_FAST', false),
    channel: env('CACHE_INVALIDATION_CHANNEL', 'rawnode:cache:invalidate'),
    namespace: env('CACHE_INVALIDATION_NAMESPACE', `${application}:${environment}`),
    nodeId: env('NODE_ID'),
    maxBytes: int('CACHE_INVALIDATION_MAX_BYTES', 256 * 1024, 1_024),
    messageTtlMs: int('CACHE_INVALIDATION_MESSAGE_TTL_MS', 5 * 60_000, 1_000),
    maxHandlers: int('CACHE_INVALIDATION_MAX_HANDLERS', 1_000, 1),
    maxPendingMessages: int('CACHE_INVALIDATION_MAX_PENDING', 10_000, 1),
    startTimeoutMs: int('CACHE_INVALIDATION_START_TIMEOUT_MS', 5_000, 1),
    seenMax: int('CACHE_INVALIDATION_SEEN_MAX', 10_000, 100),
    journal: {
      enabled: bool('CACHE_INVALIDATION_JOURNAL', false),
      stream: env('CACHE_INVALIDATION_STREAM', 'rawnode:cache:invalidation'),
      maxLength: int('CACHE_INVALIDATION_STREAM_MAX', 100_000, 100),
      replayOnStart: process.env.CACHE_INVALIDATION_REPLAY_ON_START !== 'false',
      replayLatest: process.env.CACHE_INVALIDATION_REPLAY_LATEST !== 'false',
      replayCount: int('CACHE_INVALIDATION_REPLAY_COUNT', 1_000, 1),
      failFast: bool('CACHE_INVALIDATION_JOURNAL_FAIL_FAST', false),
    },
  },

  instrumentation: {
    emitEvents: process.env.CACHE_EMIT_EVENTS !== 'false',
    logErrors: process.env.CACHE_LOG_ERRORS !== 'false',
    logRedis: bool('CACHE_LOG_REDIS', false),
    bootSummary: bool('CACHE_BOOT_SUMMARY', production),
    includeStack: bool('CACHE_INCLUDE_STACK', !production),
  },

  ttlEngine: env('CACHE_TTL_ENGINE', 'wheel'),
  ttlBudgetMs: int('CACHE_TTL_BUDGET_MS', 4, 1, 100),
  ttlMaxPerTick: int('CACHE_TTL_MAX_PER_TICK', 1_000, 1),
  ttlCompactFactor: int('CACHE_TTL_COMPACT_FACTOR', 3, 2),
  ttlJitter: env('CACHE_TTL_JITTER', '5%'),
  ttlWheel: {
    tickMs: int('CACHE_TTL_WHEEL_TICK_MS', 100, 1),
    wheelSize: int('CACHE_TTL_WHEEL_SIZE', 1_024, 32),
    overflowSize: int('CACHE_TTL_WHEEL_OVERFLOW_SIZE', 4_096, 32),
    poolMax: int('CACHE_TTL_WHEEL_POOL_MAX', 16_384, 0),
    poolPrealloc: int('CACHE_TTL_WHEEL_POOL_PREALLOC', 0, 0),
    cascadeBurst: int('CACHE_TTL_WHEEL_CASCADE_BURST', 64, 1),
    expireBurst: int('CACHE_TTL_WHEEL_EXPIRE_BURST', 32, 1),
    catchUpMaxTicks: int('CACHE_TTL_WHEEL_CATCHUP_TICKS', 256, 1),
  },

  lru: {
    maxPoolSize: int('CACHE_LRU_POOL_MAX', 16_384, 0),
  },
  lfu: {
    maxFrequency: int('CACHE_LFU_MAX_FREQUENCY', 1_000_000, 2),
    agingInterval: int('CACHE_LFU_AGING_INTERVAL', 100_000, 0),
  },

  serialization: {
    envelopeVersion: 2,
    writeVersion: int('CACHE_ENVELOPE_WRITE_VERSION', 2, 1, 255),
    readLegacy: process.env.CACHE_READ_LEGACY !== 'false',
    readRepair: bool('CACHE_ENVELOPE_READ_REPAIR', false),
    onUnsupported: env('CACHE_SERIALIZATION_UNSUPPORTED', 'l1-only'), // throw | skip | l1-only | legacy
    checksum: bool('CACHE_SERIALIZATION_CHECKSUM', production),
    maxPayloadBytes: int('CACHE_SERIALIZATION_MAX_BYTES', 16 * 1024 * 1024, 0),
  },

  inflight: {
    maxPending: int('CACHE_INFLIGHT_MAX', 10_000, 1),
    maxWaitersPerKey: int('CACHE_INFLIGHT_WAITERS_MAX', 10_000, 1),
    timeoutMs: int('CACHE_INFLIGHT_TIMEOUT_MS', 30_000, 1),
    cancelOnClose: process.env.CACHE_INFLIGHT_CANCEL_ON_CLOSE !== 'false',
  },

  l2: {
    writeMode: env('CACHE_L2_WRITE_MODE', 'async'),
    maxPendingWrites: int('CACHE_L2_MAX_PENDING_WRITES', 10_000, 0),
    maxPendingBytes: int('CACHE_L2_MAX_PENDING_BYTES', 64 * 1024 * 1024, 0),
    overflow: env('CACHE_L2_OVERFLOW', 'drop-oldest'),
    batchSize: int('CACHE_L2_BATCH_SIZE', 256, 1),
    coalesce: process.env.CACHE_L2_COALESCE !== 'false',
    priorityDeletes: process.env.CACHE_L2_PRIORITY_DELETES !== 'false',
    retryMax: int('CACHE_L2_RETRY_MAX', 2, 0),
    retryBaseMs: int('CACHE_L2_RETRY_BASE_MS', 25, 0),
    retryMaxMs: int('CACHE_L2_RETRY_MAX_MS', 1_000, 1),
    circuitBreaker: process.env.CACHE_L2_CIRCUIT_BREAKER !== 'false',
    circuitFailureThreshold: int('CACHE_L2_CIRCUIT_FAILURES', 3, 1),
    circuitOpenMs: int('CACHE_L2_CIRCUIT_OPEN_MS', 2_000, 1),
    circuitHalfOpenMax: int('CACHE_L2_CIRCUIT_HALF_OPEN', 1, 1),
    shutdownTimeoutMs: int('CACHE_L2_SHUTDOWN_TIMEOUT_MS', 5_000, 1),
  },

  // Optional AES-256-GCM protection for Redis/L2 envelopes. In production,
  // inject a 32-byte base64:/hex: key from the deployment secret manager.
  encryption: {
    enabled: bool('CACHE_ENCRYPTION_ENABLED', false),
    key: env('CACHE_ENCRYPTION_KEY'),
    primaryId: env('CACHE_ENCRYPTION_KEY_ID', 'primary'),
    deriveKey: bool('CACHE_ENCRYPTION_DERIVE_KEY', false),
    allowPlaintextRead: process.env.CACHE_ENCRYPTION_ALLOW_PLAINTEXT !== 'false',
    readRepair: process.env.CACHE_ENCRYPTION_READ_REPAIR !== 'false',
    deleteCorrupt: process.env.CACHE_ENCRYPTION_DELETE_CORRUPT !== 'false',
    deleteUnreadable: bool('CACHE_ENCRYPTION_DELETE_UNREADABLE', false),
    aad: env('CACHE_ENCRYPTION_AAD', ''),
  },

  codecWorkers: {
    enabled: bool('CACHE_CODEC_WORKERS', false),
    size: int('CACHE_CODEC_WORKER_SIZE', 1, 1, 64),
    thresholdBytes: int('CACHE_CODEC_WORKER_THRESHOLD_BYTES', 64 * 1024, 0),
    maxQueued: int('CACHE_CODEC_WORKER_MAX_QUEUED', 64, 0),
    maxQueuedBytes: int('CACHE_CODEC_WORKER_MAX_QUEUED_BYTES', 64 * 1024 * 1024, 0),
    timeoutMs: int('CACHE_CODEC_WORKER_TIMEOUT_MS', 30_000, 1),
    closeTimeoutMs: int('CACHE_CODEC_WORKER_CLOSE_TIMEOUT_MS', 5_000, 1),
    overflow: env('CACHE_CODEC_WORKER_OVERFLOW', 'sync'),
    respawn: process.env.CACHE_CODEC_WORKER_RESPAWN !== 'false',
  },

  memoryPressure: {
    enabled: bool('CACHE_MEMORY_PRESSURE', false),
    rssHighBytes: int('CACHE_MEMORY_RSS_HIGH_BYTES', 0, 0),
    heapUsedHighBytes: int('CACHE_MEMORY_HEAP_HIGH_BYTES', 0, 0),
    heapUsedRatio: Number(env('CACHE_MEMORY_HEAP_HIGH_RATIO', 0.85)),
    targetRatio: Number(env('CACHE_MEMORY_TARGET_RATIO', 0.75)),
    budgetMs: int('CACHE_MEMORY_TRIM_BUDGET_MS', 4, 1, 100),
    maxPerSlice: int('CACHE_MEMORY_TRIM_MAX_PER_SLICE', 256, 1),
    cooldownMs: int('CACHE_MEMORY_TRIM_COOLDOWN_MS', 1_000, 0),
    minEntries: int('CACHE_MEMORY_TRIM_MIN_ENTRIES', 128, 0),
    sampleEveryWrites: int('CACHE_MEMORY_SAMPLE_WRITES', 1_024, 1),
  },

  lifecycle: {
    autoUnref: process.env.CACHE_AUTO_UNREF !== 'false',
    failWhenClosed: process.env.CACHE_FAIL_WHEN_CLOSED !== 'false',
    closeTimeoutMs: int('CACHE_CLOSE_TIMEOUT_MS', 10_000, 1),
  },

  metrics: {
    enabled: process.env.CACHE_METRICS !== 'false',
    prefix: env('CACHE_METRICS_PREFIX', 'rawnode_cache'),
    historyLimit: int('CACHE_METRICS_HISTORY', 512, 0),
  },
  flightRecorder: {
    enabled: bool('CACHE_FLIGHT_RECORDER', false),
    limit: int('CACHE_FLIGHT_RECORDER_LIMIT', 512, 0),
    maxKeyBytes: int('CACHE_FLIGHT_RECORDER_KEY_BYTES', 96, 0),
  },

  route: {
    enabled: process.env.CACHE_ROUTE_INTEGRATION !== 'false',
    required: bool('CACHE_ROUTE_REQUIRED', false),
    ttl: env('CACHE_ROUTE_TTL', '30s'),
    maxBodyBytes: int('CACHE_ROUTE_MAX_BODY_BYTES', 2 * 1024 * 1024, 0),
    allowAuthenticated: bool('CACHE_ROUTE_ALLOW_AUTHENTICATED', false),
    allowCookies: bool('CACHE_ROUTE_ALLOW_COOKIES', false),
    allowPrivate: bool('CACHE_ROUTE_ALLOW_PRIVATE', false),
    allowSetCookie: bool('CACHE_ROUTE_ALLOW_SET_COOKIE', false),
  },
  view: {
    enabled: process.env.CACHE_VIEW_INTEGRATION !== 'false',
    required: bool('CACHE_VIEW_REQUIRED', false),
    fragments: {
      ttl: env('CACHE_VIEW_FRAGMENT_TTL', '5m'),
      maxBytes: int('CACHE_VIEW_FRAGMENT_MAX_BYTES', 2 * 1024 * 1024, 0),
      directives: process.env.CACHE_VIEW_DIRECTIVES !== 'false',
    },
  },
  model: {
    enabled: process.env.CACHE_MODEL_INTEGRATION !== 'false',
    required: bool('CACHE_MODEL_REQUIRED', false),
    store: env('CACHE_MODEL_STORE', env('CACHE_STORE', 'app')),
    ttl: env('CACHE_MODEL_TTL', '5m'),
    queryTtl: env('CACHE_MODEL_QUERY_TTL', '1m'),
    negativeTtl: env('CACHE_MODEL_NEGATIVE_TTL', '30s'),
  },
  boot: {
    eagerDefault: bool('CACHE_EAGER_DEFAULT', false),
    eagerStores: env('CACHE_EAGER_STORES', '').split(',').map((value) => value.trim()).filter(Boolean),
    requiredStores: env('CACHE_REQUIRED_STORES', '').split(',').map((value) => value.trim()).filter(Boolean),
    storeConcurrency: int('CACHE_BOOT_CONCURRENCY', 4, 1, 128),
    warm: bool('CACHE_WARM_ON_BOOT', false),
    warmConcurrency: int('CACHE_WARM_CONCURRENCY', 4, 1, 128),
    warmFailFast: bool('CACHE_WARM_FAIL_FAST', false),
    healthCheckOnBoot: bool('CACHE_HEALTH_CHECK_ON_BOOT', production),
    failFast: bool('CACHE_FAIL_FAST', false),
    freezeExtensions: bool('CACHE_FREEZE_EXTENSIONS', production),
    closeTimeoutMs: int('CACHE_CLOSE_TIMEOUT_MS', 10_000, 1),
  },

  health: {
    enabled: process.env.CACHE_HEALTH_ENABLED !== 'false',
    critical: bool('CACHE_HEALTH_CRITICAL', false),
    heartbeatMs: int('CACHE_HEALTH_HEARTBEAT_MS', 0, 0),
    timeoutMs: int('CACHE_HEALTH_TIMEOUT_MS', 5_000, 1),
    failOnDegraded: bool('CACHE_HEALTH_FAIL_ON_DEGRADED', false),
    stores: env('CACHE_HEALTH_STORES', '').split(',').map((value) => value.trim()).filter(Boolean),
    emitEverySample: bool('CACHE_HEALTH_EMIT_EVERY_SAMPLE', false),
  },

  commands: {
    enabled: process.env.CACHE_COMMANDS_ENABLED !== 'false',
  },

  warmers: {},

  stores: {
    app: {
      ttl: env('CACHE_APP_TTL', '10m'),
      maxItems: int('CACHE_APP_MAX_ITEMS', 50_000, 1),
      maxSize: int('CACHE_APP_MAX_SIZE', 64 * 1024 * 1024, 1),
      maxValueBytes: int('CACHE_APP_MAX_VALUE_BYTES', 16 * 1024 * 1024, 0),
      policy: env('CACHE_APP_POLICY', 'lru'),
      swr: { staleFor: env('CACHE_APP_STALE_FOR', '1m'), staleIfError: true },
      redis: { enabled: bool('CACHE_APP_REDIS_ENABLED', redisEnabled) },
    },

    sessions: {
      ttl: env('CACHE_SESSIONS_TTL', '7d'),
      maxItems: int('CACHE_SESSIONS_MAX_ITEMS', 100_000, 1),
      maxSize: int('CACHE_SESSIONS_MAX_SIZE', 128 * 1024 * 1024, 1),
      policy: 'lru',
      cloneOnGet: true,
      cloneOnSet: true,
      consistency: redisEnabled ? 'write-through' : 'local',
      serialization: { onUnsupported: 'throw', checksum: production },
      redis: { enabled: bool('CACHE_SESSIONS_REDIS_ENABLED', redisEnabled) },
    },

    views: {
      ttl: env('CACHE_VIEWS_TTL', '0'),
      maxItems: int('CACHE_VIEWS_MAX_ITEMS', 5_000, 1),
      maxSize: int('CACHE_VIEWS_MAX_SIZE', 64 * 1024 * 1024, 1),
      policy: 'lru',
      redis: { enabled: bool('CACHE_VIEWS_REDIS_ENABLED', false) },
    },

    auth: {
      ttl: env('CACHE_AUTH_TTL', '5m'),
      maxItems: int('CACHE_AUTH_MAX_ITEMS', 25_000, 1),
      maxSize: int('CACHE_AUTH_MAX_SIZE', 64 * 1024 * 1024, 1),
      policy: 'lru',
      cloneOnGet: true,
      cloneOnSet: true,
      serialization: { onUnsupported: 'throw', checksum: production },
      redis: { enabled: bool('CACHE_AUTH_REDIS_ENABLED', redisEnabled) },
    },

    rateLimit: {
      ttl: env('CACHE_RATELIMIT_TTL', '1m'),
      maxItems: int('CACHE_RATELIMIT_MAX_ITEMS', 250_000, 1),
      maxSize: int('CACHE_RATELIMIT_MAX_SIZE', 64 * 1024 * 1024, 1),
      policy: 'lfu',
      consistency: redisEnabled ? 'atomic-per-key' : 'local',
      redis: { enabled: bool('CACHE_RATELIMIT_REDIS_ENABLED', redisEnabled) },
    },
  },
};
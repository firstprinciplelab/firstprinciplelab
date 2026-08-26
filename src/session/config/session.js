'use strict';

// config/session.js
// RawNode Session — compatibility-first defaults with opt-in enterprise profiles.
// Zero dependencies. Every value is consumed by SessionConfiguration at boot.

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disabled']);

function string(name, fallback = undefined) {
  const value = process.env[name];
  if (value == null) return fallback;
  const normalized = String(value).trim();
  return normalized || fallback;
}

function bool(name, fallback = false) {
  const value = string(name);
  if (value === undefined) return fallback;
  const normalized = value.toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function integer(name, fallback, minimum = Number.MIN_SAFE_INTEGER, maximum = Number.MAX_SAFE_INTEGER) {
  const value = Number(process.env[name]);
  return Number.isSafeInteger(value) && value >= minimum && value <= maximum ? value : fallback;
}

function durationMs(name, fallback = null) {
  const value = string(name);
  if (value === undefined) return fallback;
  if (/^\d+$/.test(value)) return Number(value);
  const match = value.match(/^(\d+(?:\.\d+)?)(ms|s|m|h|d|w)$/i);
  if (!match) return fallback;
  const multiplier = {
    ms: 1,
    s: 1_000,
    m: 60_000,
    h: 3_600_000,
    d: 86_400_000,
    w: 604_800_000,
  }[match[2].toLowerCase()];
  return Math.max(0, Math.trunc(Number(match[1]) * multiplier));
}

function csv(name, fallback = []) {
  const value = string(name);
  return value === undefined
    ? [...fallback]
    : value.split(',').map((entry) => entry.trim()).filter(Boolean);
}

function sessionKeys() {
  const output = [];
  const primary = string('SESSION_KEY_PRIMARY');
  if (primary) {
    output.push({
      id: string('SESSION_KEY_PRIMARY_ID', 'primary'),
      secret: primary,
      primary: true,
    });
  }

  const encoded = string('SESSION_KEYS', string('SESSION_KEY_RING'));
  if (encoded) {
    for (const [index, entry] of encoded.split(',').map((value) => value.trim()).filter(Boolean).entries()) {
      const separator = entry.indexOf('=');
      if (separator <= 0) {
        output.push({ id: `k${index + output.length}`, secret: entry, primary: output.length === 0 });
        continue;
      }
      output.push({
        id: entry.slice(0, separator).trim() || `k${index + output.length}`,
        secret: entry.slice(separator + 1).trim(),
        primary: output.length === 0,
      });
    }
  }

  return output.length ? output : undefined;
}

function optionalBool(name) {
  return process.env[name] == null || process.env[name] === '' ? undefined : bool(name);
}

function secure(name, legacyName = null, fallback = 'auto') {
  const value = string(name, legacyName ? string(legacyName) : undefined);
  if (value === undefined) return fallback;
  const normalized = value.toLowerCase();
  if (normalized === 'auto') return 'auto';
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

const environment = string('APP_ENV', string('NODE_ENV', 'development'));
const profile = string('SESSION_PROFILE', 'compat').toLowerCase();
const legacyTtlSeconds = integer('SESSION_TTL_SECONDS', null, 0);
const ttlMs = durationMs(
  'SESSION_TTL',
  durationMs(
    'SESSION_TTL_MS',
    legacyTtlSeconds == null ? 7 * 24 * 60 * 60 * 1_000 : legacyTtlSeconds * 1_000,
  ),
);
const idleTtlMs = durationMs('SESSION_IDLE_TTL', durationMs('SESSION_IDLE_TTL_MS', null));
const absoluteTtlMs = durationMs('SESSION_ABSOLUTE_TTL', durationMs('SESSION_ABSOLUTE_TTL_MS', null));
const redisEnabled = bool('SESSION_REDIS_ENABLED', false);
const mongoEnabled = bool('SESSION_MONGO_ENABLED', false);
const keys = sessionKeys();
const primaryKeySecret = keys?.find((key) => key.primary)?.secret || keys?.[0]?.secret;

export default {
  // `compat` preserves all current behavior. Set SESSION_PROFILE to enterprise,
  // production, strict, stateless, or test to activate stronger presets.
  profile,
  production: bool('SESSION_PRODUCTION', environment === 'production'),
  failFast: bool('SESSION_FAIL_FAST', profile === 'production' || profile === 'strict'),

  provider: {
    enabled: bool('SESSION_ENABLED', true),
    bootSummary: bool('SESSION_BOOT_SUMMARY', true),
    doctorOnBoot: optionalBool('SESSION_DOCTOR_ON_BOOT'),
    healthCheckOnBoot: optionalBool('SESSION_HEALTH_CHECK_ON_BOOT'),
    registerCommands: bool('SESSION_COMMANDS_ENABLED', true),
    viewIntegration: bool('SESSION_VIEW_INTEGRATION', true),
    syncConsole: bool('SESSION_SYNC_CONSOLE', true),
    failFast: optionalBool('SESSION_PROVIDER_FAIL_FAST'),
    bootTimeoutMs: durationMs('SESSION_BOOT_TIMEOUT', durationMs('SESSION_BOOT_TIMEOUT_MS', 15_000)),
    shutdownTimeoutMs: durationMs('SESSION_SHUTDOWN_TIMEOUT', durationMs('SESSION_SHUTDOWN_TIMEOUT_MS', 15_000)),
    bindingCollision: string('SESSION_BINDING_COLLISION', profile === 'strict' ? 'error' : 'preserve'),
    strictSecretPlaceholders: bool('SESSION_STRICT_SECRET_PLACEHOLDERS', environment === 'production'),
    requireDurableStore: bool('SESSION_REQUIRE_DURABLE_STORE', false),
    requireDistributedRegistry: bool('SESSION_REQUIRE_DISTRIBUTED_REGISTRY', false),
    requireDistributedRevocation: bool('SESSION_REQUIRE_DISTRIBUTED_REVOCATION', false),
    requireAuthenticatedInvalidation: bool('SESSION_REQUIRE_AUTHENTICATED_INVALIDATION', environment === 'production'),
    teardownFailFast: bool('SESSION_TEARDOWN_FAIL_FAST', false),
  },

  secret: string('SESSION_SECRET', primaryKeySecret || string('APP_KEY', string('RAWNODE_APP_KEY'))),
  keys,
  // Key rotation can be supplied programmatically as:
  // keys: [
  //   { id: '2026-07-primary', secret: process.env.SESSION_KEY_2026_07, primary: true },
  //   { id: '2026-06-retired', secret: process.env.SESSION_KEY_2026_06 },
  // ],

  driver: string('SESSION_DRIVER', 'native'), // native | memory | redis | mongo | stateless
  ttlMs,
  ttlSeconds: Math.ceil(ttlMs / 1_000),
  idleTtlMs,
  absoluteTtlMs,
  touchIntervalMs: durationMs('SESSION_TOUCH_INTERVAL', durationMs('SESSION_TOUCH_INTERVAL_MS', 60_000)),

  cookieName: string('SESSION_COOKIE', 'rawnode_sid'),
  cookieAliases: csv('SESSION_COOKIE_ALIASES'),
  cookieOptions: {
    profile: string('SESSION_COOKIE_PROFILE', 'spa'), // strict | spa | cross-site | dev
    path: string('SESSION_COOKIE_PATH', '/'),
    // SESSION_DOMAIN/SESSION_SECURE are retained as compatibility aliases.
    domain: string('SESSION_COOKIE_DOMAIN', string('SESSION_DOMAIN')),
    httpOnly: bool('SESSION_COOKIE_HTTP_ONLY', true),
    sameSite: string('SESSION_SAME_SITE', 'Lax'),
    secure: secure('SESSION_COOKIE_SECURE', 'SESSION_SECURE', 'auto'),
    priority: string('SESSION_COOKIE_PRIORITY', 'High'),
    partitioned: bool('SESSION_COOKIE_PARTITIONED', false),
    prefixPolicy: string('SESSION_COOKIE_PREFIX', 'none'), // none | auto | host | secure
  },
  cookieParser: {
    maxBytes: integer('SESSION_COOKIE_HEADER_MAX_BYTES', 16 * 1024, 256),
    maxPairs: integer('SESSION_COOKIE_MAX_PAIRS', 256, 1),
    duplicate: string('SESSION_COOKIE_DUPLICATE', 'last'), // first | last | reject
  },

  rolling: bool('SESSION_ROLLING', false),
  resave: bool('SESSION_RESAVE', false),
  saveUninitialized: bool('SESSION_SAVE_UNINITIALIZED', false),
  destroyEmpty: bool('SESSION_DESTROY_EMPTY', true),
  keepCsrfWhenEmpty: bool('SESSION_KEEP_CSRF_WHEN_EMPTY', true),
  writeMode: string('SESSION_WRITE_MODE', 'afterEnd'), // afterEnd | beforeEnd
  commitOnClose: bool('SESSION_COMMIT_ON_CLOSE', true),
  trustProxy: optionalBool('SESSION_TRUST_PROXY') ?? false,
  conflict: string('SESSION_CONFLICT', 'last-write-wins'), // last-write-wins | reject | merge

  token: {
    writeVersion: integer('SESSION_TOKEN_VERSION', profile === 'compat' ? 2 : 3, 2, 3),
    audience: string('SESSION_TOKEN_AUDIENCE', string('APP_NAME', 'rawnode')),
    namespace: string('SESSION_NAMESPACE', `${string('APP_NAME', 'rawnode')}:${environment}`),
    acceptedAudiences: csv('SESSION_TOKEN_ACCEPTED_AUDIENCES'),
    maxBytes: integer('SESSION_TOKEN_MAX_BYTES', 64 * 1024, 256),
    clockSkewMs: durationMs('SESSION_TOKEN_CLOCK_SKEW', durationMs('SESSION_TOKEN_CLOCK_SKEW_MS', 30_000)),
    bindCookieName: bool('SESSION_TOKEN_BIND_COOKIE', true),
    rejectExpired: bool('SESSION_TOKEN_REJECT_EXPIRED', true),
  },

  record: {
    formatVersion: 3,
    internalStorage: string('SESSION_INTERNAL_STORAGE', profile === 'compat' ? 'inline' : 'sidecar'),
  },

  serializer: {
    maxDepth: integer('SESSION_MAX_DEPTH', 24, 1),
    maxKeys: integer('SESSION_MAX_KEYS', 4_096, 1),
    maxArrayItems: integer('SESSION_MAX_ARRAY_ITEMS', 100_000, 1),
    maxNodes: integer('SESSION_MAX_NODES', 200_000, 1),
    maxWorkUnits: integer('SESSION_MAX_WORK_UNITS', 500_000, 1),
    maxKeyBytes: integer('SESSION_MAX_KEY_BYTES', 1_024, 1),
    maxValueBytes: integer('SESSION_MAX_VALUE_BYTES', 64 * 1024, 1),
    maxSessionBytes: integer('SESSION_MAX_BYTES', 256 * 1024, 1),
    mode: string('SESSION_SERIALIZER_MODE', profile === 'production' || profile === 'strict' ? 'reject' : 'strip'),
    getterPolicy: string('SESSION_GETTER_POLICY', profile === 'production' || profile === 'strict' ? 'reject' : 'skip'),
    toJSONPolicy: string('SESSION_TO_JSON_POLICY', profile === 'production' || profile === 'strict' ? 'reject' : 'allow'),
  },

  maxCookieSize: integer('SESSION_MAX_COOKIE_BYTES', 3_800, 256),
  strictCookieSize: bool('SESSION_STRICT_COOKIE_SIZE', profile === 'production' || profile === 'strict'),

  commit: {
    writeMode: string('SESSION_WRITE_MODE', 'afterEnd'),
    commitOnClose: bool('SESSION_COMMIT_ON_CLOSE', true),
    deadlineMs: durationMs('SESSION_COMMIT_TIMEOUT', durationMs('SESSION_COMMIT_TIMEOUT_MS', 10_000)),
    loadDeadlineMs: durationMs('SESSION_LOAD_TIMEOUT', durationMs('SESSION_LOAD_TIMEOUT_MS', 5_000)),
    maxPasses: integer('SESSION_COMMIT_MAX_PASSES', 3, 1, 32),
    maxInFlight: integer('SESSION_COMMIT_MAX_IN_FLIGHT', 1_024, 1),
    maxQueued: integer('SESSION_COMMIT_MAX_QUEUED', 10_000, 0),
    maxQueuedBytes: integer('SESSION_COMMIT_MAX_QUEUED_BYTES', 64 * 1024 * 1024, 1),
    overflow: string('SESSION_COMMIT_OVERFLOW', profile === 'production' || profile === 'strict' ? 'reject' : 'drop-touch'),
    lateMutation: string('SESSION_LATE_MUTATION', profile === 'compat' ? 'warn' : 'reject'),
    securitySensitiveBeforeEnd: bool('SESSION_SECURITY_BEFORE_END', true),
    drainTimeoutMs: durationMs('SESSION_DRAIN_TIMEOUT', durationMs('SESSION_DRAIN_TIMEOUT_MS', 15_000)),
  },

  concurrency: {
    lock: bool('SESSION_LOCKING', false),
    lockTimeoutMs: durationMs('SESSION_LOCK_TIMEOUT', durationMs('SESSION_LOCK_TIMEOUT_MS', 5_000)),
    lockTtlMs: durationMs('SESSION_LOCK_TTL', durationMs('SESSION_LOCK_TTL_MS', 15_000)),
    mergeRetries: integer('SESSION_MERGE_RETRIES', 2, 0, 32),
    maxLockKeys: integer('SESSION_LOCK_MAX_KEYS', 100_000, 1),
  },

  csrf: {
    enabled: bool('SESSION_CSRF', true),
    field: string('SESSION_CSRF_FIELD', '_token'),
    headers: csv('SESSION_CSRF_HEADERS', ['x-csrf-token', 'x-xsrf-token']),
    status: integer('SESSION_CSRF_STATUS', 419, 400, 599),
    masked: bool('SESSION_CSRF_MASKED', profile !== 'compat'),
    allowQuery: bool('SESSION_CSRF_ALLOW_QUERY', profile === 'compat'),
    validateOrigin: bool('SESSION_CSRF_VALIDATE_ORIGIN', profile !== 'compat'),
    validateFetchMetadata: bool('SESSION_CSRF_VALIDATE_FETCH_METADATA', profile !== 'compat'),
    trustedOrigins: csv('SESSION_CSRF_TRUSTED_ORIGINS'),
    except: csv('SESSION_CSRF_EXCEPT'),
  },

  stores: {},
  memory: {
    maxItems: integer('SESSION_MEMORY_MAX_ITEMS', 100_000, 1),
    maxBytes: integer('SESSION_MEMORY_MAX_BYTES', 256 * 1024 * 1024, 1),
    pruneBudgetMs: durationMs('SESSION_MEMORY_PRUNE_BUDGET_MS', 4),
    pruneMaxPerTick: integer('SESSION_MEMORY_PRUNE_MAX', 2_000, 1),
  },
  native: {
    // CacheServiceProvider exposes named stores under cache.store.<name>.
    binding: string('SESSION_CACHE_BINDING', 'cache.store.sessions'),
    ttlMs,
  },
  redis: {
    enabled: redisEnabled,
    binding: string('SESSION_REDIS_BINDING'),
    prefix: string('SESSION_REDIS_PREFIX', string('SESSION_PREFIX', 'sess:')),
    lockPrefix: string('SESSION_REDIS_LOCK_PREFIX', 'rawnode:sessions:lock:'),
    lockTtlMs: durationMs('SESSION_REDIS_LOCK_TTL', 15_000),
    owned: false,
  },
  mongo: {
    enabled: mongoEnabled,
    binding: string('SESSION_MONGO_BINDING'),
    collection: string('SESSION_COLLECTION', 'sessions'),
    owned: false,
  },

  encryption: {
    enabled: bool('SESSION_STORE_ENCRYPTION', false),
    secret: string('SESSION_STORE_SECRET', string('SESSION_SECRET', primaryKeySecret || string('APP_KEY'))),
  },

  registry: {
    enabled: bool('SESSION_REGISTRY', true),
    driver: string('SESSION_REGISTRY_DRIVER', 'memory'), // memory | redis | mongo
    binding: string('SESSION_REGISTRY_BINDING'),
    name: string('SESSION_REGISTRY_NAME', 'session-registry'),
    prefix: string('SESSION_REGISTRY_PREFIX', 'rawnode:sessions:registry:'),
    collection: string('SESSION_REGISTRY_COLLECTION', 'session_registry'),
    pruneBudgetMs: durationMs('SESSION_REGISTRY_PRUNE_BUDGET_MS', 4),
    pruneMaxPerTick: integer('SESSION_REGISTRY_PRUNE_MAX', 2_000, 1),
    maxSessionsPerSubject: integer('SESSION_REGISTRY_MAX_PER_SUBJECT', 10_000, 1),
  },

  revocation: {
    enabled: bool('SESSION_REVOCATION', profile !== 'compat'),
    driver: string('SESSION_REVOCATION_DRIVER', 'memory'), // memory | redis | mongo
    binding: string('SESSION_REVOCATION_BINDING'),
    prefix: string('SESSION_REVOCATION_PREFIX', 'rawnode:sessions:epoch:'),
    collection: string('SESSION_REVOCATION_COLLECTION', 'session_revocation_epochs'),
    cacheTtlMs: durationMs('SESSION_REVOCATION_CACHE_TTL', durationMs('SESSION_REVOCATION_CACHE_TTL_MS', 5_000)),
    maxCacheEntries: integer('SESSION_REVOCATION_CACHE_MAX', 100_000, 1),
    failClosed: bool('SESSION_REVOCATION_FAIL_CLOSED', profile === 'strict'),
  },

  invalidation: {
    enabled: bool('SESSION_INVALIDATION', false),
    channel: string('SESSION_INVALIDATION_CHANNEL', 'rawnode:sessions:invalidate'),
    nodeId: string('SESSION_NODE_ID', string('SESSION_INVALIDATION_NODE_ID', string('NODE_ID'))),
    namespace: string('SESSION_INVALIDATION_NAMESPACE', `${string('APP_NAME', 'rawnode')}:${environment}`),
    binding: string('SESSION_INVALIDATION_REDIS_BINDING'),
    publisherBinding: string('SESSION_INVALIDATION_PUBLISHER_BINDING', 'redis.publisher'),
    subscriberBinding: string('SESSION_INVALIDATION_SUBSCRIBER_BINDING', 'redis.subscriber'),
    streamBinding: string('SESSION_INVALIDATION_STREAM_BINDING'),
    secret: string('SESSION_INVALIDATION_SECRET'),
    requireAuthentication: optionalBool('SESSION_INVALIDATION_REQUIRE_AUTH'),
    allowSharedClient: bool('SESSION_INVALIDATION_ALLOW_SHARED_CLIENT', false),
    maxBytes: integer('SESSION_INVALIDATION_MAX_BYTES', 64 * 1024, 256),
    replayWindowMs: durationMs('SESSION_INVALIDATION_REPLAY_WINDOW', 5 * 60_000),
    dedupeEntries: integer('SESSION_INVALIDATION_DEDUPE', 10_000, 1),
    durable: bool('SESSION_INVALIDATION_DURABLE', false),
    required: bool('SESSION_INVALIDATION_REQUIRED', false),
    stream: string('SESSION_INVALIDATION_STREAM', 'rawnode:sessions:invalidate:stream'),
    deadLetterStream: string('SESSION_INVALIDATION_DEAD_STREAM', 'rawnode:sessions:invalidate:dead'),
    group: string('SESSION_INVALIDATION_GROUP', 'rawnode-session'),
    consumer: string('SESSION_INVALIDATION_CONSUMER'),
    maxLength: integer('SESSION_INVALIDATION_STREAM_MAX_LENGTH', 100_000, 100),
    batchSize: integer('SESSION_INVALIDATION_BATCH', 100, 1),
    blockMs: durationMs('SESSION_INVALIDATION_BLOCK_MS', 5_000),
    pollErrorDelayMs: durationMs('SESSION_INVALIDATION_POLL_ERROR_DELAY_MS', 250),
    maxAttempts: integer('SESSION_INVALIDATION_MAX_ATTEMPTS', 5, 1),
  },

  observability: {
    enabled: bool('SESSION_METRICS', true),
    prefix: string('SESSION_METRICS_PREFIX', 'rawnode_session'),
    historyLimit: integer('SESSION_METRICS_HISTORY', 256, 0),
    maxSeries: integer('SESSION_METRICS_MAX_SERIES', 1_024, 1),
    slowMs: durationMs('SESSION_SLOW_MS', 25),
  },
  // Legacy alias retained for providers that still read `metrics`.
  metrics: {
    enabled: bool('SESSION_METRICS', true),
    prefix: string('SESSION_METRICS_PREFIX', 'rawnode_session'),
    historyLimit: integer('SESSION_METRICS_HISTORY', 256, 0),
    maxSeries: integer('SESSION_METRICS_MAX_SERIES', 1_024, 1),
    slowMs: durationMs('SESSION_SLOW_MS', 25),
  },

  health: {
    eager: bool('SESSION_HEALTH_EAGER', false),
    failFast: bool('SESSION_HEALTH_FAIL_FAST', profile === 'strict'),
    maxQueueUtilization: Number(string('SESSION_HEALTH_MAX_QUEUE_UTILIZATION', '0.90')),
    maxQueuedBytesUtilization: Number(string('SESSION_HEALTH_MAX_QUEUE_BYTES_UTILIZATION', '0.90')),
    requireInvalidation: bool('SESSION_HEALTH_REQUIRE_INVALIDATION', false),
    requireRevocation: bool('SESSION_HEALTH_REQUIRE_REVOCATION', false),
  },
  diagnostics: {
    enabled: bool('SESSION_DIAGNOSTICS', true),
    logWarnings: bool('SESSION_DIAGNOSTICS_WARNINGS', true),
  },

  ownership: {
    store: bool('SESSION_OWNS_STORE', true),
    registry: bool('SESSION_OWNS_REGISTRY', true),
    revocation: bool('SESSION_OWNS_REVOCATION', true),
    invalidation: bool('SESSION_OWNS_INVALIDATION', true),
  },
};

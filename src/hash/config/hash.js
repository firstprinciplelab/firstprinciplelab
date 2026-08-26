'use strict';

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disabled']);

function bool(name, fallback = false) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function int(name, fallback, minimum = 0) {
  const value = Number(process.env[name]);
  return Number.isSafeInteger(value) && value >= minimum ? value : fallback;
}

export default {
  // New RawNode applications use balanced. Existing installations with no hash
  // config are kept on focused-v1 by HashServiceProvider for compatibility.
  profile: process.env.HASH_PROFILE || 'balanced',
  production: process.env.NODE_ENV === 'production' || process.env.APP_ENV === 'production',
  fipsOnly: bool('HASH_FIPS_ONLY', false),
  enforceRuntimeFips: bool('HASH_ENFORCE_RUNTIME_FIPS', false),
  canonicalVersion: process.env.HASH_CANONICAL_VERSION || 'canonical-v2',

  // Prefer key rotation. HASH_PEPPER remains accepted as the legacy primary.
  pepper: process.env.HASH_PEPPER || undefined,
  pepperId: process.env.HASH_PEPPER_ID || 'legacy',
  keys: [],
  primaryId: process.env.HASH_PRIMARY_KEY_ID || undefined,

  execution: {
    mode: process.env.HASH_EXECUTION_MODE || 'native', // native | worker | auto
    scheduler: {
      concurrency: int('HASH_CONCURRENCY', 4, 1),
      maxQueue: int('HASH_MAX_QUEUE', 2048),
      maxQueuedBytes: int('HASH_MAX_QUEUED_BYTES', 64 * 1024 * 1024),
      maxActivePerTenant: int('HASH_MAX_ACTIVE_PER_TENANT', 4, 1),
      queueTimeoutMs: int('HASH_QUEUE_TIMEOUT_MS', 30_000),
      operationTimeoutMs: int('HASH_OPERATION_TIMEOUT_MS', 120_000),
    },
    worker: {
      size: int('HASH_WORKERS', 2, 1),
      maxPending: int('HASH_WORKER_MAX_PENDING', 2048),
      autoStart: bool('HASH_WORKER_AUTOSTART', false),
    },
  },

  digest: {
    maxBytes: int('HASH_DIGEST_MAX_BYTES', 16 * 1024 * 1024),
    streamMaxBytes: int('HASH_DIGEST_STREAM_MAX_BYTES', 0),
    timeoutMs: int('HASH_DIGEST_TIMEOUT_MS', 120_000),
  },

  mac: {
    streamMaxBytes: int('HASH_MAC_STREAM_MAX_BYTES', 0),
    timeoutMs: int('HASH_MAC_TIMEOUT_MS', 120_000),
  },

  hooks: {
    errorPolicy: process.env.HASH_HOOK_ERROR_POLICY || 'isolate',
    timeoutMs: int('HASH_HOOK_TIMEOUT_MS', 5000),
    maxDepth: int('HASH_HOOK_MAX_DEPTH', 16, 1),
  },

  plugins: {
    duplicate: process.env.HASH_PLUGIN_DUPLICATE || 'reject',
  },

  metrics: {
    enabled: process.env.HASH_METRICS !== 'false',
    prefix: process.env.HASH_METRICS_PREFIX || 'rawnode_hash',
    maxSeries: int('HASH_METRICS_MAX_SERIES', 4096, 1),
  },

  audit: {
    enabled: bool('HASH_AUDIT', false),
  },

  validateOnBoot: bool('HASH_VALIDATE_ON_BOOT', process.env.NODE_ENV === 'production'),
};

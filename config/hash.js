'use strict';

// config/hash.js
// RawNode Hash application policy. Secrets are read only from the environment.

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

function int(name, fallback, minimum = 0) {
  const value = Number(process.env[name]);
  return Number.isSafeInteger(value) && value >= minimum ? value : fallback;
}

const environment = String(process.env.APP_ENV || process.env.NODE_ENV || 'development').toLowerCase();
const production = environment === 'production';

export default {
  // Compatibility-first rollout: existing hashes keep their exact creation
  // behavior. After validation, set HASH_PROFILE=balanced to upgrade new hashes;
  // universal verification will continue accepting every released RawNode format.
  profile: process.env.HASH_PROFILE || 'focused-v1',
  production,

  fipsOnly: bool('HASH_FIPS_ONLY', false),
  enforceRuntimeFips: bool('HASH_ENFORCE_RUNTIME_FIPS', false),
  canonicalVersion: process.env.HASH_CANONICAL_VERSION || undefined,

  // HashServiceProvider converts this into a versioned keyring and retains a
  // different AUTH_PASSWORD_PEPPER as a bounded legacy verification key.
  pepper: process.env.HASH_PEPPER || undefined,
  pepperId: process.env.HASH_PEPPER_ID || process.env.HASH_PRIMARY_KEY_ID || 'legacy',
  primaryId: process.env.HASH_PRIMARY_KEY_ID || undefined,
  maxLegacyPepperCandidates: int('HASH_MAX_LEGACY_PEPPERS', 3, 1),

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
    timeoutMs: int('HASH_HOOK_TIMEOUT_MS', 5_000),
    maxDepth: int('HASH_HOOK_MAX_DEPTH', 16, 1),
  },

  plugins: {
    duplicate: process.env.HASH_PLUGIN_DUPLICATE || 'reject',
  },

  metrics: {
    enabled: bool('HASH_METRICS', true),
    prefix: process.env.HASH_METRICS_PREFIX || 'rawnode_hash',
    maxSeries: int('HASH_METRICS_MAX_SERIES', 4096, 1),
  },

  audit: {
    enabled: bool('HASH_AUDIT', production),
  },

  provider: {
    failFast: bool('HASH_FAIL_FAST', production),
    eagerInitialize: bool('HASH_EAGER_INITIALIZE', true),
    bootSummary: bool('HASH_BOOT_SUMMARY', true),
    exposeAppHelpers: bool('HASH_APP_HELPERS', true),
    requirePepper: bool('HASH_REQUIRE_PEPPER', production),
    minPepperBytes: int('HASH_MIN_PEPPER_BYTES', production ? 32 : 16, 1),
    pepperResolverBinding: process.env.HASH_PEPPER_RESOLVER_BINDING || 'hash.pepperResolver',
  },

  health: {
    validateOnBoot: bool('HASH_VALIDATE_ON_BOOT', production),
    onBoot: bool('HASH_HEALTH_CHECK_ON_BOOT', production),
    selfTest: bool('HASH_SELF_TEST_ON_BOOT', production),
    timeoutMs: int('HASH_BOOT_TIMEOUT_MS', 30_000),
  },

  shutdown: {
    drain: bool('HASH_DRAIN_ON_SHUTDOWN', true),
    timeoutMs: int('HASH_SHUTDOWN_TIMEOUT_MS', 30_000),
  },

  events: {
    enabled: bool('HASH_EMIT_EVENTS', true),
    // High-volume operation forwarding is opt-in; metrics remain enabled.
    operations: bool('HASH_EMIT_OPERATION_EVENTS', false),
  },
};
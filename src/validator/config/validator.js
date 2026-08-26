'use strict';

function bool(name, fallback = false) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on', 'enabled'].includes(String(value).toLowerCase());
}
function int(name, fallback, minimum = 0, maximum = Number.MAX_SAFE_INTEGER) {
  const value = Number(process.env[name]);
  return Number.isSafeInteger(value) && value >= minimum && value <= maximum ? value : fallback;
}
function csv(name, fallback = []) {
  const value = process.env[name];
  return value == null || value === '' ? [...fallback] : String(value).split(',').map((entry) => entry.trim()).filter(Boolean);
}

const environment = String(process.env.APP_ENV || process.env.NODE_ENV || 'development').toLowerCase();
const production = environment === 'production' || environment === 'prod';

module.exports = {
  // Compatibility contract: legacy remains the default profile.
  profile: process.env.VALIDATOR_PROFILE || 'legacy',
  bail: process.env.VALIDATOR_BAIL || false,
  unknownKeys: process.env.VALIDATOR_UNKNOWN_KEYS || undefined,
  coercion: bool('VALIDATOR_COERCION', false),
  strictSchema: bool('VALIDATOR_STRICT_SCHEMA', production),
  freezeOnBoot: bool('VALIDATOR_FREEZE_ON_BOOT', production),
  compilerCacheMax: int('VALIDATOR_COMPILER_CACHE_MAX', 1_000, 16),
  compilerCacheMaxBytes: int('VALIDATOR_COMPILER_CACHE_MAX_BYTES', 32 * 1024 * 1024, 1_024),

  limits: {
    maxDepth: int('VALIDATOR_MAX_DEPTH', 32, 1),
    maxKeys: int('VALIDATOR_MAX_KEYS', 10_000, 1),
    maxArrayItems: int('VALIDATOR_MAX_ARRAY_ITEMS', 100_000, 1),
    maxStringBytes: int('VALIDATOR_MAX_STRING_BYTES', 2 * 1024 * 1024, 1),
    maxInputBytes: int('VALIDATOR_MAX_INPUT_BYTES', 16 * 1024 * 1024, 1),
    maxErrors: int('VALIDATOR_MAX_ERRORS', 250, 1),
    maxRuleExecutions: int('VALIDATOR_MAX_RULE_EXECUTIONS', 1_000_000, 1),
    maxAsyncConcurrency: int('VALIDATOR_ASYNC_CONCURRENCY', 16, 1, 256),
    maxQueuedAsyncRules: int('VALIDATOR_MAX_QUEUED_ASYNC_RULES', 10_000, 1),
    maxQueuedAsyncBytes: int('VALIDATOR_MAX_QUEUED_ASYNC_BYTES', 16 * 1024 * 1024, 1_024),
    maxWildcardPaths: int('VALIDATOR_MAX_WILDCARD_PATHS', 100_000, 1),
    maxRegexBytes: int('VALIDATOR_MAX_REGEX_BYTES', 4_096, 1),
    deadlineMs: int('VALIDATOR_DEADLINE_MS', 10_000, 0),
    cooperativeBudgetMs: int('VALIDATOR_BUDGET_MS', 6, 1, 1_000),
    cooperativeMaxPerSlice: int('VALIDATOR_MAX_PER_SLICE', 256, 1),
  },

  security: {
    blockedKeyPolicy: process.env.VALIDATOR_BLOCKED_KEY_POLICY || undefined,
    getterPolicy: process.env.VALIDATOR_GETTER_POLICY || undefined,
    cyclePolicy: process.env.VALIDATOR_CYCLE_POLICY || undefined,
    unicode: process.env.VALIDATOR_UNICODE_POLICY || undefined,
    redactFields: csv('VALIDATOR_REDACT_FIELDS', ['password', 'password_confirmation', 'token', 'secret', 'credential', 'private_key']),
  },

  sanitize: {
    enabled: bool('VALIDATOR_SANITIZE', false),
    trim: bool('VALIDATOR_SANITIZE_TRIM', false),
    htmlEscape: bool('VALIDATOR_SANITIZE_HTML', false),
  },

  observability: {
    enabled: process.env.VALIDATOR_METRICS !== 'false',
    emitEvents: process.env.VALIDATOR_EVENTS !== 'false',
    slowMs: int('VALIDATOR_SLOW_MS', 25, 0),
    redact: true,
    maxSeriesPerMetric: int('VALIDATOR_METRICS_MAX_SERIES', 128, 1),
    historyLimit: int('VALIDATOR_METRICS_HISTORY', 256, 0),
    historyMaxBytes: int('VALIDATOR_METRICS_HISTORY_BYTES', 2 * 1024 * 1024, 0),
  },

  worker: {
    enabled: bool('VALIDATOR_WORKERS', false),
    size: int('VALIDATOR_WORKER_SIZE', 0, 0, 256),
    maxQueued: int('VALIDATOR_WORKER_MAX_QUEUED', 1_000, 1),
    maxQueuedBytes: int('VALIDATOR_WORKER_MAX_QUEUED_BYTES', 16 * 1024 * 1024, 1_024),
    maxJobBytes: int('VALIDATOR_WORKER_MAX_JOB_BYTES', 8 * 1024 * 1024, 1_024),
    timeoutMs: int('VALIDATOR_WORKER_TIMEOUT_MS', 30_000, 1),
    closeTimeoutMs: int('VALIDATOR_WORKER_CLOSE_TIMEOUT_MS', 5_000, 1),
  },

  universal: {
    enabled: process.env.VALIDATOR_UNIVERSAL !== 'false',
    profile: process.env.VALIDATOR_UNIVERSAL_PROFILE || 'universal',
    target: process.env.VALIDATOR_UNIVERSAL_TARGET || 'universal',
    cacheMaxEntries: int('VALIDATOR_UNIVERSAL_CACHE_ENTRIES', 1_000, 1),
    cacheMaxBytes: int('VALIDATOR_UNIVERSAL_CACHE_BYTES', 32 * 1024 * 1024, 1_024),
    maxWildcardPaths: int('VALIDATOR_UNIVERSAL_MAX_WILDCARD_PATHS', 100_000, 1),
    scheduler: {
      concurrency: int('VALIDATOR_UNIVERSAL_CONCURRENCY', 16, 1, 256),
      maxQueued: int('VALIDATOR_UNIVERSAL_MAX_QUEUED', 10_000, 1),
      maxQueuedBytes: int('VALIDATOR_UNIVERSAL_MAX_QUEUED_BYTES', 16 * 1024 * 1024, 1_024),
      deadlineMs: int('VALIDATOR_UNIVERSAL_DEADLINE_MS', 10_000, 0),
      cooperativeBudgetMs: int('VALIDATOR_UNIVERSAL_BUDGET_MS', 6, 1),
      cooperativeMaxPerSlice: int('VALIDATOR_UNIVERSAL_MAX_PER_SLICE', 256, 1),
    },
  },

  manifest: {
    path: process.env.VALIDATOR_MANIFEST_PATH || 'storage/framework/validator/validator-manifest.json',
    required: bool('VALIDATOR_MANIFEST_REQUIRED', false),
    verifyOnBoot: bool('VALIDATOR_MANIFEST_VERIFY_ON_BOOT', production),
    compareCurrentOnBoot: bool('VALIDATOR_MANIFEST_COMPARE_ON_BOOT', false),
    failBoot: bool('VALIDATOR_MANIFEST_FAIL_BOOT', production),
    maxSchemas: int('VALIDATOR_MANIFEST_MAX_SCHEMAS', 10_000, 1),
    maxFields: int('VALIDATOR_MANIFEST_MAX_FIELDS', 100_000, 1),
    maxRules: int('VALIDATOR_MANIFEST_MAX_RULES', 1_000_000, 1),
    maxBytes: int('VALIDATOR_MANIFEST_MAX_BYTES', 16 * 1024 * 1024, 1_024),
  },

  compatibility: {
    baselineFile: process.env.VALIDATOR_COMPATIBILITY_BASELINE || undefined,
    checkOnBoot: bool('VALIDATOR_COMPATIBILITY_ON_BOOT', false),
    parityOnBoot: bool('VALIDATOR_PARITY_ON_BOOT', false),
    requireBaseline: bool('VALIDATOR_COMPATIBILITY_REQUIRE_BASELINE', false),
    failBoot: bool('VALIDATOR_COMPATIBILITY_FAIL_BOOT', false),
    shadow: bool('VALIDATOR_SHADOW_MODE', false),
  },

  remote: {
    enabled: process.env.VALIDATOR_REMOTE !== 'false',
    endpoint: process.env.VALIDATOR_REMOTE_ENDPOINT || '/__rawnode/validator/validate',
    maxBytes: int('VALIDATOR_REMOTE_MAX_BYTES', 2 * 1024 * 1024, 1_024),
    maxFields: int('VALIDATOR_REMOTE_MAX_FIELDS', 10_000, 1),
    failClosed: bool('VALIDATOR_REMOTE_FAIL_CLOSED', production),
    exposeErrors: bool('VALIDATOR_REMOTE_EXPOSE_ERRORS', !production),
  },

  studio: {
    enabled: process.env.VALIDATOR_STUDIO !== 'false',
    discoverOnBoot: bool('VALIDATOR_STUDIO_DISCOVER_ON_BOOT', false),
    historyLimit: int('VALIDATOR_STUDIO_HISTORY', 500, 0),
    discovery: {
      enabled: process.env.VALIDATOR_STUDIO_DISCOVERY !== 'false',
      discoverOnInitialize: bool('VALIDATOR_STUDIO_DISCOVER_ON_INIT', false),
      failFast: bool('VALIDATOR_STUDIO_DISCOVERY_FAIL_FAST', production),
      paths: csv('VALIDATOR_STUDIO_PATHS', ['app/Validation/Schemas', 'app/Validation/Rules', 'app/Validation/Stories']),
      recursive: process.env.VALIDATOR_STUDIO_RECURSIVE !== 'false',
      maxDefinitions: int('VALIDATOR_STUDIO_MAX_DEFINITIONS', 10_000, 1),
      maxFiles: int('VALIDATOR_STUDIO_MAX_FILES', 30_000, 1),
    },
    server: {
      host: process.env.VALIDATOR_STUDIO_HOST || '127.0.0.1',
      port: int('VALIDATOR_STUDIO_PORT', 0, 0, 65_535),
      maxBodyBytes: int('VALIDATOR_STUDIO_MAX_BODY_BYTES', 2 * 1024 * 1024, 1_024),
      requestTimeoutMs: int('VALIDATOR_STUDIO_REQUEST_TIMEOUT_MS', 15_000, 100),
      maxConcurrent: int('VALIDATOR_STUDIO_MAX_CONCURRENT', 32, 1, 1_024),
    },
  },

  email: {
    profile: process.env.VALIDATOR_EMAIL_PROFILE || process.env.VALIDATOR_PROFILE || 'legacy',
    deadlineMs: int('VALIDATOR_EMAIL_DEADLINE_MS', 15_000, 1),
    concurrency: {
      maxSockets: int('VALIDATOR_EMAIL_MAX_SOCKETS', 10, 1),
      maxQueued: int('VALIDATOR_EMAIL_MAX_QUEUED', 1_000, 1),
      closeTimeoutMs: int('VALIDATOR_EMAIL_CLOSE_TIMEOUT_MS', 2_000, 1),
    },
    blacklist: { enabled: process.env.VALIDATOR_EMAIL_BLACKLIST !== 'false', autoRefresh: bool('VALIDATOR_EMAIL_BLACKLIST_REFRESH', false) },
    smtp: {
      enabled: process.env.VALIDATOR_EMAIL_SMTP !== 'false',
      allowRcptProbe: bool('VALIDATOR_EMAIL_RCPT_PROBE', false),
      useTlsProbe: bool('VALIDATOR_EMAIL_TLS_PROBE', false),
      rejectUnauthorized: process.env.VALIDATOR_EMAIL_TLS_VERIFY !== 'false',
    },
  },
};

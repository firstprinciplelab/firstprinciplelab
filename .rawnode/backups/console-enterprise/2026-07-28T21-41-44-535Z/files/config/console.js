'use strict';

// RawNode Console — compatibility-first enterprise configuration.
// All defaults remain zero-dependency and safe for existing applications.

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
function int(name, fallback, min = 0, max = Number.MAX_SAFE_INTEGER) {
  const value = Number(process.env[name]);
  return Number.isSafeInteger(value) && value >= min && value <= max ? value : fallback;
}
function list(name, fallback = []) {
  const value = process.env[name];
  return value == null || value === ''
    ? [...fallback]
    : String(value).split(',').map((item) => item.trim()).filter(Boolean);
}
function optional(name) {
  const value = process.env[name];
  return value == null || value === '' ? undefined : value;
}

const env = String(process.env.APP_ENV || process.env.NODE_ENV || 'development').toLowerCase();
const production = env === 'production' || env === 'prod';

export default {
  enabled: bool('CONSOLE_ENABLED', true),
  env,
  profile: process.env.CONSOLE_PROFILE || (production ? 'production' : 'compat'),
  strict: bool('CONSOLE_STRICT', false),
  failFast: bool('CONSOLE_FAIL_FAST', production),
  bootSummary: bool('CONSOLE_BOOT_SUMMARY', !production),
  exposeAppHelpers: bool('CONSOLE_APP_HELPERS', true),

  commands: {
    providerCommands: bool('CONSOLE_PROVIDER_COMMANDS', true),
    tagCommands: bool('CONSOLE_TAG_COMMANDS', true),
    tag: process.env.CONSOLE_COMMAND_TAG || 'console.command',
    // Provider tags are authoritative. Explicit bindings are additive overrides,
    // not a central list that every module must remember to update.
    bindings: list('CONSOLE_COMMAND_BINDINGS', []),
    duplicatePolicy: optional('CONSOLE_DUPLICATE_POLICY'),
    aliasConflictPolicy: optional('CONSOLE_ALIAS_CONFLICT_POLICY'),
    finalizeOnBoot: bool('CONSOLE_FINALIZE_ON_BOOT', true),
    refreshOnDispatch: optional('CONSOLE_REFRESH_ON_DISPATCH'),
    validateBindings: bool('CONSOLE_VALIDATE_BINDINGS', true),
  },

  discover: {
    enabled: bool('CONSOLE_AUTO_DISCOVER', !production),
    recursive: bool('CONSOLE_DISCOVER_RECURSIVE', true),
    once: bool('CONSOLE_DISCOVER_ONCE', true),
    failOnError: bool('CONSOLE_DISCOVER_FAIL_ON_ERROR', production),
    cooperativeBudgetMs: int('CONSOLE_DISCOVER_BUDGET_MS', 6, 1, 100),
    maxPerSlice: int('CONSOLE_DISCOVER_MAX_PER_SLICE', 64, 1, 10_000),
    paths: list('CONSOLE_DISCOVER_PATHS', [
      'src/console/commands',
      'app/Console/Commands',
      'app/Commands',
    ]),
  },

  io: {
    format: process.env.CONSOLE_OUTPUT_FORMAT || 'auto',
    color: bool('CONSOLE_COLORS', true),
    sanitize: bool('CONSOLE_SANITIZE_TERMINAL', production),
    maxCapturedItems: int('CONSOLE_CAPTURE_MAX_ITEMS', 2_000, 1),
    maxCapturedBytes: int('CONSOLE_CAPTURE_MAX_BYTES', 4 * 1024 * 1024, 1_024),
    includeOutputInResult: bool('CONSOLE_INCLUDE_OUTPUT_IN_RESULT', true),
  },

  execution: {
    defaultTimeoutMs: int('CONSOLE_TIMEOUT_MS', 0, 0),
    shutdownGraceMs: int('CONSOLE_SHUTDOWN_GRACE_MS', 5_000, 0),
    captureMachineOutput: bool('CONSOLE_CAPTURE_MACHINE_OUTPUT', true),
    guardProcessExit: bool('CONSOLE_GUARD_PROCESS_EXIT', true),
    maxMiddlewareDepth: int('CONSOLE_MIDDLEWARE_MAX_DEPTH', 64, 1, 1_024),
    setProcessExitCode: bool('CONSOLE_SET_PROCESS_EXIT_CODE', true),
  },

  signals: {
    enabled: bool('CONSOLE_SIGNALS', true),
    gracefulSignals: list('CONSOLE_GRACEFUL_SIGNALS', ['SIGINT', 'SIGTERM']),
  },

  manifest: {
    enabled: bool('CONSOLE_MANIFEST', production),
    // Generate with `node raw console:cache`, then enable loading explicitly.
    // This avoids breaking existing production applications on first upgrade.
    load: bool('CONSOLE_MANIFEST_LOAD', false),
    requireIntegrity: bool('CONSOLE_MANIFEST_STRICT', production),
    path: process.env.CONSOLE_MANIFEST_PATH || 'bootstrap/cache/console-manifest.json',
    integrityPath: process.env.CONSOLE_MANIFEST_INTEGRITY_PATH || 'bootstrap/cache/console-manifest.sha256',
  },

  schedule: {
    enabled: bool('CONSOLE_SCHEDULER', true),
    tickMs: int('CONSOLE_SCHEDULER_TICK_MS', 1_000, 250, 60_000),
    concurrency: int('CONSOLE_SCHEDULER_CONCURRENCY', 4, 1, 1_024),
    historyLimit: int('CONSOLE_SCHEDULER_HISTORY', 256, 0),
    outputLimitBytes: int('CONSOLE_SCHEDULER_OUTPUT_BYTES', 4 * 1024 * 1024, 1_024),
    lockPrefix: process.env.CONSOLE_SCHEDULER_LOCK_PREFIX || 'rawnode:console:schedule:',
    leaderOnly: bool('CONSOLE_SCHEDULER_LEADER_ONLY', true),
  },

  extensions: {
    enabled: bool('CONSOLE_EXTENSIONS', true),
    tag: process.env.CONSOLE_EXTENSION_TAG || 'console.extension',
    duplicatePolicy: process.env.CONSOLE_EXTENSION_DUPLICATE || 'error',
    freezeInProduction: bool('CONSOLE_EXTENSION_FREEZE', true),
  },

  recipes: {
    enabled: bool('CONSOLE_RECIPES', true),
    tag: process.env.CONSOLE_RECIPE_TAG || 'console.recipe',
    maxDepth: int('CONSOLE_RECIPE_MAX_DEPTH', 16, 1, 1_024),
    freezeInProduction: bool('CONSOLE_RECIPE_FREEZE', true),
  },

  progress: {
    enabled: bool('CONSOLE_PROGRESS', true),
    historyLimit: int('CONSOLE_PROGRESS_HISTORY', 512, 0),
    maxBytes: int('CONSOLE_PROGRESS_BYTES', 4 * 1024 * 1024, 1_024),
    channel: process.env.CONSOLE_PROGRESS_CHANNEL || 'rawnode:console:progress',
    bridgeBinding: process.env.CONSOLE_PROGRESS_BRIDGE || 'events',
    bridgeEvents: bool('CONSOLE_PROGRESS_BRIDGE_EVENTS', true),
    bridgeRedis: bool('CONSOLE_PROGRESS_BRIDGE_REDIS', false),
  },

  generation: {
    storage: process.env.CONSOLE_GENERATION_STORAGE || 'storage/framework/console/generation',
    allowedRoots: list('CONSOLE_GENERATION_ROOTS', ['app', 'src', 'config', 'resources', 'routes', 'database', 'storage']),
    fsync: bool('CONSOLE_GENERATION_FSYNC', true),
    followSymlinks: bool('CONSOLE_GENERATION_FOLLOW_SYMLINKS', false),
    backup: bool('CONSOLE_GENERATION_BACKUP', true),
  },

  tenancy: {
    concurrency: int('CONSOLE_TENANT_CONCURRENCY', 4, 1, 1_024),
    outputLimitBytes: int('CONSOLE_TENANT_OUTPUT_BYTES', 4 * 1024 * 1024, 1_024),
  },

  i18n: {
    locale: process.env.CONSOLE_LOCALE || 'en',
    fallback: process.env.CONSOLE_FALLBACK_LOCALE || 'en',
  },

  controlPlane: {
    enabled: bool('CONSOLE_CONTROL_PLANE', false),
    allow: list('CONSOLE_CONTROL_ALLOW', []),
    deny: list('CONSOLE_CONTROL_DENY', ['serve', 'raw:shell']),
    maxActive: int('CONSOLE_CONTROL_MAX_ACTIVE', 4, 1, 10_000),
    maxArgs: int('CONSOLE_CONTROL_MAX_ARGS', 1_000, 1, 1_000_000),
    maxBytes: int('CONSOLE_CONTROL_MAX_BYTES', 1024 * 1024, 1_024),
    maxOutputBytes: int('CONSOLE_CONTROL_MAX_OUTPUT_BYTES', 4 * 1024 * 1024, 1_024),
    maxBuckets: int('CONSOLE_CONTROL_MAX_BUCKETS', 10_000, 16, 1_000_000),
    rateLimit: int('CONSOLE_CONTROL_RATE_LIMIT', 30, 1, 1_000_000),
    rateWindowMs: int('CONSOLE_CONTROL_RATE_WINDOW_MS', 60_000, 1_000),
    replayWindowMs: int('CONSOLE_CONTROL_REPLAY_WINDOW_MS', 5 * 60_000, 0),
    maxReplayEntries: int('CONSOLE_CONTROL_REPLAY_ENTRIES', 10_000, 1, 10_000_000),
    requireNonce: bool('CONSOLE_CONTROL_REQUIRE_NONCE', false),
  },

  metrics: {
    enabled: bool('CONSOLE_METRICS', true),
    prefix: process.env.CONSOLE_METRICS_PREFIX || 'rawnode_console',
    slowMs: int('CONSOLE_SLOW_MS', 250, 0),
    historyLimit: int('CONSOLE_METRICS_HISTORY', 256, 0),
  },

  flightRecorder: {
    enabled: bool('CONSOLE_FLIGHT_RECORDER', true),
    limit: int('CONSOLE_FLIGHT_RECORDER_LIMIT', 512, 0),
    maxBytes: int('CONSOLE_FLIGHT_RECORDER_BYTES', 4 * 1024 * 1024, 1_024),
  },

  audit: {
    enabled: bool('CONSOLE_AUDIT', production),
    path: process.env.CONSOLE_AUDIT_PATH || 'storage/logs/console-audit.jsonl',
    historyLimit: int('CONSOLE_AUDIT_HISTORY', 256, 0),
    maxRecordBytes: int('CONSOLE_AUDIT_RECORD_BYTES', 256 * 1024, 1_024),
    failOpen: bool('CONSOLE_AUDIT_FAIL_OPEN', true),
  },

  security: {
    redact: list('CONSOLE_REDACT_KEYS', [
      'password', 'secret', 'token', 'authorization', 'api-key',
      'private-key', 'connection', 'cookie', 'session', 'credential',
    ]),
    productionConfirmation: bool('CONSOLE_PRODUCTION_CONFIRM', true),
  },

  health: {
    onBoot: bool('CONSOLE_HEALTH_ON_BOOT', false),
    requireCommands: bool('CONSOLE_REQUIRE_COMMANDS', false),
  },

  metadata: {
    appName: process.env.APP_NAME || 'RawNode',
    appVersion: process.env.APP_VERSION || '1.0.0',
  },
};

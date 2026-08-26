'use strict';

// config/test.js
// RawNode Test framework integration. The provider overlays environment values
// on this file and then hands only `runner` to rawnode-test.

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enable', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disable', 'disabled']);
const environment = String(process.env.APP_ENV || process.env.NODE_ENV || 'development').toLowerCase();
const production = environment === 'production';
const ci = String(process.env.CI || '').toLowerCase() === 'true' || process.env.CI === '1';

function bool(name, fallback = false) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function int(name, fallback, { min = Number.MIN_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER } = {}) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  const result = Math.trunc(number);
  return result >= min && result <= max ? result : fallback;
}

function csv(name, fallback = []) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  const list = String(value).split(',').map((entry) => entry.trim()).filter(Boolean);
  return list.length ? list : fallback;
}

function autoInt(name, fallback = 'auto') {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  if (String(value).trim().toLowerCase() === 'auto') return 'auto';
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export default {
  /** Disabled by default in production. Production execution also requires allowProduction. */
  enabled: bool('TEST_ENABLED', !production),
  environment,
  rootDir: process.env.TEST_ROOT_DIR || process.cwd(),
  configFile: process.env.TEST_CONFIG_FILE || undefined,

  provider: {
    eager: bool('TEST_EAGER', ci || environment === 'test' || environment === 'testing'),
    failFast: bool('TEST_FAIL_FAST', ci),
    bootSummary: bool('TEST_BOOT_SUMMARY', !ci),
    registerCommands: bool('TEST_REGISTER_COMMANDS', true),
    registerAppHelpers: bool('TEST_APP_HELPERS', true),
    exposeGlobal: bool('TEST_EXPOSE_GLOBAL', false),
    exposeDslGlobals: bool('TEST_EXPOSE_DSL_GLOBALS', false),
    overwriteGlobals: bool('TEST_OVERWRITE_GLOBALS', false),
    events: bool('TEST_EVENTS', true),
    reuseRunner: bool('TEST_REUSE_RUNNER', true),
    maxConcurrentRuns: int('TEST_MAX_CONCURRENT_RUNS', 1, { min: 1, max: 1024 }),
    maxQueuedRuns: int('TEST_MAX_QUEUED_RUNS', 32, { min: 0, max: 100_000 }),
    maxRunTimeMs: int('TEST_MAX_RUN_TIME_MS', 0, { min: 0 }),
    shutdownTimeoutMs: int('TEST_SHUTDOWN_TIMEOUT_MS', 10_000, { min: 1 }),
  },

  module: {
    // Keep quoted in .env when using #test: TEST_MODULE="#test"
    specifier: process.env.TEST_MODULE || '#test',
    fallbacks: ['rawnode-test'],
    loadTimeoutMs: int('TEST_MODULE_LOAD_TIMEOUT_MS', 10_000, { min: 1 }),
    minimumVersion: process.env.TEST_MINIMUM_VERSION || '1.0.0',
    strict: bool('TEST_STRICT_MODULE', ci),
    requiredExports: csv('TEST_REQUIRED_EXPORTS', []),
  },

  security: {
    allowProduction: bool('TEST_ALLOW_PRODUCTION', false),
    allowCustomModule: bool('TEST_ALLOW_CUSTOM_MODULE', false),
    enforceRootContainment: bool('TEST_ENFORCE_ROOT_CONTAINMENT', true),
    allowedRoots: csv('TEST_ALLOWED_ROOTS', [process.cwd()]),
    requireEnvironmentIsolation: bool('TEST_REQUIRE_ENVIRONMENT_ISOLATION', false),
    warnSensitiveEnvironment: bool('TEST_WARN_SENSITIVE_ENV', true),
  },

  integration: {
    colors: bool('TEST_COLORS', true),
    colorsBinding: process.env.TEST_COLORS_BINDING || 'colors',
    applicationBinding: 'app',
    defaultHarnessBoot: bool('TEST_HARNESS_AUTO_BOOT', false),
  },

  health: {
    runOnBoot: bool('TEST_HEALTH_ON_BOOT', false),
    failOnUnhealthy: bool('TEST_FAIL_ON_UNHEALTHY', ci),
    deepOnBoot: bool('TEST_DEEP_HEALTH_ON_BOOT', false),
  },

  metrics: {
    enabled: bool('TEST_METRICS', true),
    prefix: process.env.TEST_METRICS_PREFIX || 'rawnode_test_provider',
    historyLimit: int('TEST_METRICS_HISTORY', 256, { min: 0, max: 1_000_000 }),
  },

  runner: {
    name: process.env.TEST_NAME || 'rawnode-test',
    roots: csv('TEST_ROOTS', ['.']),
    include: csv('TEST_INCLUDE', [
      '**/*.test.js', '**/*.spec.js',
      '**/*.test.cjs', '**/*.spec.cjs',
      '**/*.test.mjs', '**/*.spec.mjs',
    ]),
    exclude: csv('TEST_EXCLUDE', [
      'node_modules/**', '.git/**', 'dist/**', 'build/**',
      'coverage/**', 'reports/**', 'storage/framework/testing/**',
    ]),
    testDir: process.env.TEST_DIR || 'tests',
    sourceDir: process.env.TEST_SOURCE_DIR || 'src',
    concurrency: autoInt('TEST_CONCURRENCY', 'auto'),
    fileConcurrency: int('TEST_FILE_CONCURRENCY', 1, { min: 1, max: 1024 }),
    isolation: process.env.TEST_ISOLATION || 'file',

    worker: {
      hardTimeout: int('TEST_WORKER_HARD_TIMEOUT_MS', 120_000, { min: 1 }),
      cleanupGrace: int('TEST_WORKER_CLEANUP_GRACE_MS', 250, { min: 0 }),
      resourceLimits: {
        maxOldGenerationSizeMb: int('TEST_WORKER_OLD_SPACE_MB', 512, { min: 16 }),
        maxYoungGenerationSizeMb: int('TEST_WORKER_YOUNG_SPACE_MB', 64, { min: 8 }),
        stackSizeMb: int('TEST_WORKER_STACK_MB', 8, { min: 1 }),
      },
    },

    timeouts: {
      test: int('TEST_TIMEOUT_MS', 5_000, { min: 0 }),
      hook: int('TEST_HOOK_TIMEOUT_MS', 5_000, { min: 0 }),
      fixture: int('TEST_FIXTURE_TIMEOUT_MS', 10_000, { min: 0 }),
      suite: int('TEST_SUITE_TIMEOUT_MS', 0, { min: 0 }),
    },

    retries: int('TEST_RETRIES', 0, { min: 0, max: 1000 }),
    retryDelay: int('TEST_RETRY_DELAY_MS', 0, { min: 0 }),
    retryBackoff: Number(process.env.TEST_RETRY_BACKOFF || 1),
    infrastructureRetries: int('TEST_INFRASTRUCTURE_RETRIES', 1, { min: 0, max: 100 }),
    bail: bool('TEST_BAIL', false),
    bailMode: process.env.TEST_BAIL_MODE || 'queued',
    seed: process.env.TEST_SEED || 'auto',
    shard: process.env.TEST_SHARD || null,
    allowNoTests: bool('TEST_ALLOW_NO_TESTS', false),

    filters: {
      grep: process.env.TEST_GREP || null,
      tags: csv('TEST_TAGS', []),
      excludeTags: csv('TEST_EXCLUDE_TAGS', []),
      files: csv('TEST_FILES', []),
    },

    duplicateTestNames: process.env.TEST_DUPLICATE_NAMES || 'warn',
    setupFiles: csv('TEST_SETUP_FILES', []),
    reporters: csv('TEST_REPORTERS', ['spec']),
    outputDir: process.env.TEST_OUTPUT_DIR || 'storage/framework/testing/reports',
    colors: process.env.TEST_COLOR_MODE || 'auto',
    captureOutput: bool('TEST_CAPTURE_OUTPUT', true),
    maxOutputBytes: int('TEST_MAX_OUTPUT_BYTES', 256 * 1024, { min: 0 }),
    maxAttachmentBytes: int('TEST_MAX_ATTACHMENT_BYTES', 5 * 1024 * 1024, { min: 0 }),

    snapshots: {
      update: bool('TEST_UPDATE_SNAPSHOTS', false),
      prune: bool('TEST_PRUNE_SNAPSHOTS', false),
      format: process.env.TEST_SNAPSHOT_FORMAT || 'json',
      directory: process.env.TEST_SNAPSHOT_DIR || '__snapshots__',
    },

    coverage: {
      enabled: bool('TEST_COVERAGE', false),
      include: csv('TEST_COVERAGE_INCLUDE', ['src/**/*.js', 'src/**/*.cjs', 'src/**/*.mjs']),
      exclude: csv('TEST_COVERAGE_EXCLUDE', ['**/*.test.*', '**/*.spec.*', '**/__tests__/**', 'node_modules/**']),
      threshold: int('TEST_COVERAGE_THRESHOLD', 0, { min: 0, max: 100 }),
      perFile: int('TEST_COVERAGE_PER_FILE', 0, { min: 0, max: 100 }),
      text: bool('TEST_COVERAGE_TEXT', true),
      json: bool('TEST_COVERAGE_JSON', true),
      lcov: bool('TEST_COVERAGE_LCOV', true),
      html: bool('TEST_COVERAGE_HTML', true),
    },

    watch: {
      debounce: int('TEST_WATCH_DEBOUNCE_MS', 100, { min: 0 }),
      polling: bool('TEST_WATCH_POLLING', false),
      pollingInterval: int('TEST_WATCH_POLLING_INTERVAL_MS', 750, { min: 10 }),
      clearScreen: bool('TEST_WATCH_CLEAR_SCREEN', true),
      impactFallback: process.env.TEST_WATCH_IMPACT_FALLBACK || 'all',
    },

    cache: {
      enabled: bool('TEST_CACHE_ENABLED', true),
      directory: process.env.TEST_CACHE_DIR || '.rawnode-test/cache',
      results: bool('TEST_RESULT_CACHE', false),
      maxEntries: int('TEST_CACHE_MAX_ENTRIES', 10_000, { min: 0 }),
    },

    strictNonBlocking: process.env.TEST_STRICT_NON_BLOCKING || 'off',
    failOnRealNetwork: bool('TEST_FAIL_ON_REAL_NETWORK', false),
    network: {
      allowLoopback: bool('TEST_ALLOW_LOOPBACK', true),
      allow: csv('TEST_NETWORK_ALLOW', []),
      deny: csv('TEST_NETWORK_DENY', []),
    },
    leaks: {
      mode: process.env.TEST_LEAK_MODE || 'warn',
      grace: int('TEST_LEAK_GRACE_MS', 25, { min: 0 }),
      globals: bool('TEST_LEAK_GLOBALS', true),
      handles: bool('TEST_LEAK_HANDLES', true),
    },
    metrics: {
      enabled: bool('TEST_RUNNER_METRICS', true),
      prefix: process.env.TEST_RUNNER_METRICS_PREFIX || 'rawnode_test',
      historyLimit: int('TEST_RUNNER_METRICS_HISTORY', 512, { min: 0 }),
    },
    security: {
      redactEnvironment: bool('TEST_REDACT_ENVIRONMENT', true),
      environmentAllow: csv('TEST_ENV_ALLOW', [
        'APP_ENV', 'NODE_ENV', 'CI', 'TZ', 'LANG', 'LC_ALL', 'TERM', 'COLORTERM',
        'NO_COLOR', 'FORCE_COLOR', 'PATH', 'HOME', 'USER', 'TMPDIR', 'TEMP', 'TMP',
      ]),
      maxProtocolMessageBytes: int('TEST_MAX_PROTOCOL_MESSAGE_BYTES', 16 * 1024 * 1024, { min: 1024 }),
    },
    plugins: [],
    fixtures: {},
    projects: [],
    rawnode: { autoBoot: false },
  },
};
'use strict';

// src/foundation/providers/TestServiceProvider.js

import path from 'node:path';
import { access } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { fileURLToPath, pathToFileURL } from 'node:url';

/* -------------------------------------------------------------------------- */
/* Constants                                                                  */
/* -------------------------------------------------------------------------- */

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enable', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disable', 'disabled']);
const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const ISOLATION_MODES = new Set(['file', 'batch', 'process', 'none']);
const BAIL_MODES = new Set(['queued', 'all']);
const NON_BLOCKING_MODES = new Set(['off', 'audit', 'warn', 'enforce', 'framework-only', 'all']);
const LEAK_MODES = new Set(['off', 'warn', 'fail']);
const MODULE_REQUIRED_ANY = Object.freeze(['TestApplication', 'createRunner', 'run', 'RawTest']);
const DSL_EXPORTS = Object.freeze([
  'describe', 'suite', 'test', 'it', 'each',
  'beforeAll', 'afterAll', 'beforeEach', 'afterEach',
  'expect', 'assert', 'mock', 'fixture',
]);
const PRIMITIVE_EXPORTS = Object.freeze([
  'TestApplication', 'TestConfiguration', 'DSLRegistry', 'FixtureRegistry', 'RawTest',
  'RawNodeHarness', 'HttpHarness', 'HttpResponse', 'TcpHarness', 'UdpHarness', 'WebSocketHarness',
  'defineConfig', 'createRunner', 'run', 'serializeSnapshot', 'toMatchSnapshot',
  'generateDetailedCoverageReport', 'generateLCOVReport',
]);
const COMMAND_TAG = 'console.command';
const SENSITIVE_ENV = /(?:secret|token|password|passwd|private[_-]?key|api[_-]?key|credential|authorization|cookie|session[_-]?key|pepper)/i;
const SAFE_ENV_DEFAULTS = Object.freeze([
  'APP_ENV', 'NODE_ENV', 'CI', 'TZ', 'LANG', 'LC_ALL', 'TERM', 'COLORTERM',
  'NO_COLOR', 'FORCE_COLOR', 'PATH', 'HOME', 'USER', 'TMPDIR', 'TEMP', 'TMP',
]);

const LOCAL_MODULE_URLS = Object.freeze([
  new URL('../../test/index.mjs', import.meta.url).href,
  new URL('../../test/index.cjs', import.meta.url).href,
  new URL('../../test/index.js', import.meta.url).href,
]);

/* -------------------------------------------------------------------------- */
/* Errors                                                                     */
/* -------------------------------------------------------------------------- */

export class RawNodeTestProviderError extends Error {
  constructor(message, options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = 'RawNodeTestProviderError';
    this.code = options.code || 'RNT_PROVIDER_ERROR';
    this.details = options.details || null;
    this.status = options.status || 500;
  }
}

/* -------------------------------------------------------------------------- */
/* Safe object/config utilities                                               */
/* -------------------------------------------------------------------------- */

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function cloneValue(value, seen = new WeakMap()) {
  if (value == null || typeof value !== 'object') return value;
  if (seen.has(value)) return seen.get(value);

  if (Array.isArray(value)) {
    const out = [];
    seen.set(value, out);
    for (const item of value) out.push(cloneValue(item, seen));
    return out;
  }

  if (!isPlainObject(value)) return value;

  const out = Object.create(null);
  seen.set(value, out);
  for (const [key, item] of Object.entries(value)) {
    if (!BLOCKED_KEYS.has(key)) out[key] = cloneValue(item, seen);
  }
  return out;
}

function deepMerge(...sources) {
  const out = Object.create(null);
  for (const source of sources) {
    if (!isPlainObject(source)) continue;
    for (const [key, value] of Object.entries(source)) {
      if (BLOCKED_KEYS.has(key)) continue;
      if (isPlainObject(value)) {
        out[key] = deepMerge(isPlainObject(out[key]) ? out[key] : {}, value);
      } else if (Array.isArray(value)) {
        out[key] = value.map((item) => cloneValue(item));
      } else {
        out[key] = value;
      }
    }
  }
  return out;
}

function deepFreeze(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const child of Object.values(value)) deepFreeze(child, seen);
  return Object.freeze(value);
}

function deepGet(object, key, fallback = undefined) {
  if (!object || typeof key !== 'string' || !key) return fallback;
  let current = object;
  for (const part of key.split('.')) {
    if (current == null || BLOCKED_KEYS.has(part)) return fallback;
    current = current[part];
  }
  return current === undefined ? fallback : current;
}

function configGet(config, key, fallback = undefined) {
  if (!config) return fallback;
  if (typeof config.get === 'function') {
    try {
      const value = config.get(key);
      return value === undefined ? fallback : value;
    } catch {
      return fallback;
    }
  }
  return deepGet(config, key, fallback);
}

function parseBool(value, fallback = false) {
  if (value === true || value === false) return value;
  if (typeof value === 'number') return value !== 0;
  if (typeof value !== 'string') return fallback;
  const normalized = value.trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function envString(name, fallback = undefined) {
  const value = process.env[name];
  if (value == null) return fallback;
  const normalized = String(value).trim();
  return normalized === '' ? fallback : normalized;
}

function envBool(name, fallback = false) {
  const value = envString(name, undefined);
  return value === undefined ? fallback : parseBool(value, fallback);
}

function envInt(name, fallback, options = {}) {
  const raw = envString(name, undefined);
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value)) return fallback;
  const integer = Math.trunc(value);
  const min = options.min ?? Number.MIN_SAFE_INTEGER;
  const max = options.max ?? Number.MAX_SAFE_INTEGER;
  return integer >= min && integer <= max ? integer : fallback;
}

function envList(name, fallback = []) {
  const raw = envString(name, undefined);
  if (raw === undefined) return fallback;
  const values = raw.split(',').map((item) => item.trim()).filter(Boolean);
  return values.length ? values : fallback;
}

function normalizeList(value, fallback = []) {
  if (value == null || value === '') return fallback.slice();
  const values = Array.isArray(value) ? value : String(value).split(',');
  return Array.from(new Set(values.map((item) => String(item).trim()).filter(Boolean)));
}

function normalizeInt(value, fallback, options = {}) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  const integer = Math.trunc(number);
  const min = options.min ?? Number.MIN_SAFE_INTEGER;
  const max = options.max ?? Number.MAX_SAFE_INTEGER;
  return integer >= min && integer <= max ? integer : fallback;
}

function normalizeAutoInt(value, fallback = 'auto', options = {}) {
  if (String(value).trim().toLowerCase() === 'auto') return 'auto';
  return normalizeInt(value, fallback, options);
}

function normalizeEnum(value, allowed, fallback) {
  const normalized = String(value ?? '').trim().toLowerCase();
  return allowed.has(normalized) ? normalized : fallback;
}

function appEnvironment() {
  return String(process.env.APP_ENV || process.env.NODE_ENV || 'development').trim().toLowerCase();
}

function applicationRoot(app) {
  const candidates = [
    app?.rootPath,
    typeof app?.basePath === 'function' ? safeCall(() => app.basePath()) : null,
    typeof app?.path === 'function' ? safeCall(() => app.path()) : null,
    process.cwd(),
  ];
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim()) return path.resolve(candidate);
  }
  return path.resolve(process.cwd());
}

function resolvePath(root, value, fallback = root) {
  if (value == null || value === '') return path.resolve(fallback);
  return path.resolve(root, String(value));
}

function isPathInside(candidate, root) {
  const relative = path.relative(path.resolve(root), path.resolve(candidate));
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

function safeCall(callback, fallback = null) {
  try {
    const value = callback();
    return value === undefined ? fallback : value;
  } catch {
    return fallback;
  }
}

function safeError(error) {
  if (!error) return null;
  const message = String(error.message || error).replace(/([?&](?:token|key|secret|password)=)[^&\s]+/gi, '$1[redacted]');
  return {
    name: error.name || 'Error',
    message,
    code: error.code,
    stack: typeof error.stack === 'string' ? error.stack.replace(/([?&](?:token|key|secret|password)=)[^&\s]+/gi, '$1[redacted]') : undefined,
  };
}

function publicSettings(settings) {
  const out = cloneValue(settings);
  if (out?.module?.specifier && String(out.module.specifier).startsWith('file:')) {
    out.module.specifier = '[local-file-module]';
  }
  return out;
}

function bindSingleton(app, key, factory) {
  if (typeof app?.singleton === 'function') return app.singleton(key, factory);
  if (typeof app?.container?.singleton === 'function') return app.container.singleton(key, factory);
  throw new RawNodeTestProviderError(`Cannot bind singleton [${key}].`, { code: 'RNT_PROVIDER_CONTAINER' });
}

function bindInstance(app, key, instance) {
  if (typeof app?.instance === 'function') return app.instance(key, instance);
  if (typeof app?.container?.instance === 'function') return app.container.instance(key, instance);
  return bindSingleton(app, key, () => instance);
}

function alias(app, aliasKey, targetKey) {
  safeCall(() => app?.container?.alias?.(aliasKey, targetKey));
}

function tag(app, key, ...tags) {
  safeCall(() => app?.container?.tag?.(key, ...tags));
}

function safeHas(app, key) {
  return safeCall(() => !!app?.container?.has?.(key), false);
}

function safeResolve(app, key, fallback = null) {
  try {
    if (safeHas(app, key) || key === 'app' || key === 'config') {
      const value = app?.resolve?.(key);
      return value === undefined ? fallback : value;
    }
  } catch {
    return fallback;
  }
  return fallback;
}

function resolveLogger(app) {
  const logger = safeResolve(app, 'logger', null);
  if (logger && ['debug', 'info', 'warn', 'error', 'log'].some((name) => typeof logger[name] === 'function')) {
    return logger;
  }
  return console;
}

function log(logger, level, ...args) {
  const fn = logger?.[level] || logger?.log || console.log;
  try {
    fn.call(logger, ...args);
  } catch {
    console.log(...args);
  }
}

async function dispatch(app, eventName, payload = {}) {
  try {
    const events = safeResolve(app, 'events', null);
    if (typeof events?.dispatch === 'function') return await events.dispatch(eventName, payload);
    if (typeof events?.emit === 'function') return events.emit(eventName, payload);
  } catch {
    // Observability must not break provider lifecycle.
  }
  return undefined;
}

function createTimeoutError(label, ms) {
  return new RawNodeTestProviderError(`${label} timed out after ${ms}ms.`, {
    code: 'RNT_PROVIDER_TIMEOUT',
    details: { label, timeoutMs: ms },
    status: 504,
  });
}

async function withTimeout(promise, ms, label, onTimeout = null) {
  const timeoutMs = normalizeInt(ms, 0, { min: 0 });
  if (!timeoutMs) return await promise;

  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      safeCall(() => onTimeout?.());
      reject(createTimeoutError(label, timeoutMs));
    }, timeoutMs);
    timer.unref?.();
  });

  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/* -------------------------------------------------------------------------- */
/* Configuration                                                              */
/* -------------------------------------------------------------------------- */

function defaultSettings(app) {
  const environment = appEnvironment();
  const production = environment === 'production';
  const ci = parseBool(process.env.CI, false);
  const rootDir = applicationRoot(app);

  return {
    enabled: !production,
    environment,
    rootDir,
    configFile: undefined,

    provider: {
      eager: ci || environment === 'test' || environment === 'testing',
      failFast: ci,
      bootSummary: !ci,
      registerCommands: true,
      registerAppHelpers: true,
      exposeGlobal: false,
      exposeDslGlobals: false,
      overwriteGlobals: false,
      events: true,
      reuseRunner: true,
      maxConcurrentRuns: 1,
      maxQueuedRuns: 32,
      maxRunTimeMs: 0,
      shutdownTimeoutMs: 10_000,
    },

    module: {
      specifier: '#test',
      fallbacks: ['rawnode-test', ...LOCAL_MODULE_URLS],
      loadTimeoutMs: 10_000,
      minimumVersion: '1.0.0',
      strict: false,
      requiredExports: [],
    },

    security: {
      allowProduction: false,
      allowCustomModule: false,
      enforceRootContainment: true,
      allowedRoots: [rootDir],
      requireEnvironmentIsolation: false,
      warnSensitiveEnvironment: true,
    },

    integration: {
      colors: true,
      colorsBinding: 'colors',
      applicationBinding: 'app',
      defaultHarnessBoot: false,
    },

    health: {
      runOnBoot: false,
      failOnUnhealthy: false,
      deepOnBoot: false,
    },

    metrics: {
      enabled: true,
      prefix: 'rawnode_test_provider',
      historyLimit: 256,
    },

    runner: {
      name: 'rawnode-test',
      rootDir,
      roots: ['.'],
      include: ['**/*.test.js', '**/*.spec.js', '**/*.test.cjs', '**/*.spec.cjs', '**/*.test.mjs', '**/*.spec.mjs'],
      exclude: ['node_modules/**', '.git/**', 'dist/**', 'build/**', 'coverage/**', 'reports/**', 'storage/framework/testing/**'],
      testDir: 'tests',
      sourceDir: 'src',
      concurrency: 'auto',
      fileConcurrency: 1,
      isolation: 'file',
      worker: {
        hardTimeout: 120_000,
        cleanupGrace: 250,
        resourceLimits: {
          maxOldGenerationSizeMb: 512,
          maxYoungGenerationSizeMb: 64,
          stackSizeMb: 8,
        },
      },
      timeouts: {
        test: 5_000,
        hook: 5_000,
        fixture: 10_000,
        suite: 0,
      },
      retries: 0,
      retryDelay: 0,
      retryBackoff: 1,
      infrastructureRetries: 1,
      bail: false,
      bailMode: 'queued',
      seed: 'auto',
      shard: null,
      filters: { grep: null, tags: [], excludeTags: [], files: [] },
      duplicateTestNames: 'warn',
      allowNoTests: false,
      setupFiles: [],
      reporters: ['spec'],
      outputDir: 'storage/framework/testing/reports',
      colors: 'auto',
      captureOutput: true,
      maxOutputBytes: 256 * 1024,
      maxAttachmentBytes: 5 * 1024 * 1024,
      snapshots: {
        update: false,
        prune: false,
        format: 'json',
        directory: '__snapshots__',
      },
      coverage: {
        enabled: false,
        include: ['src/**/*.js', 'src/**/*.cjs', 'src/**/*.mjs'],
        exclude: ['**/*.test.*', '**/*.spec.*', '**/__tests__/**', 'node_modules/**'],
        threshold: 0,
        perFile: 0,
        text: true,
        json: true,
        lcov: true,
        html: true,
      },
      watch: {
        debounce: 100,
        polling: false,
        pollingInterval: 750,
        clearScreen: true,
        impactFallback: 'all',
      },
      cache: {
        enabled: true,
        directory: '.rawnode-test/cache',
        results: false,
        maxEntries: 10_000,
      },
      strictNonBlocking: 'off',
      failOnRealNetwork: false,
      network: {
        allowLoopback: true,
        allow: [],
        deny: [],
      },
      leaks: {
        mode: 'warn',
        grace: 25,
        globals: true,
        handles: true,
      },
      metrics: {
        enabled: true,
        prefix: 'rawnode_test',
        historyLimit: 512,
      },
      security: {
        redactEnvironment: true,
        environmentAllow: SAFE_ENV_DEFAULTS.slice(),
        maxProtocolMessageBytes: 16 * 1024 * 1024,
      },
      plugins: [],
      fixtures: {},
      projects: [],
      rawnode: {
        autoBoot: false,
      },
    },
  };
}

function applyEnvironmentOverrides(settings) {
  settings.enabled = envBool('TEST_ENABLED', envBool('RNT_ENABLED', settings.enabled));
  settings.rootDir = envString('TEST_ROOT_DIR', envString('RNT_ROOT_DIR', settings.rootDir));
  settings.configFile = envString('TEST_CONFIG_FILE', envString('RNT_CONFIG_FILE', settings.configFile));

  settings.provider.eager = envBool('TEST_EAGER', settings.provider.eager);
  settings.provider.failFast = envBool('TEST_FAIL_FAST', settings.provider.failFast);
  settings.provider.bootSummary = envBool('TEST_BOOT_SUMMARY', settings.provider.bootSummary);
  settings.provider.registerCommands = envBool('TEST_REGISTER_COMMANDS', settings.provider.registerCommands);
  settings.provider.registerAppHelpers = envBool('TEST_APP_HELPERS', settings.provider.registerAppHelpers);
  settings.provider.exposeGlobal = envBool('TEST_EXPOSE_GLOBAL', settings.provider.exposeGlobal);
  settings.provider.exposeDslGlobals = envBool('TEST_EXPOSE_DSL_GLOBALS', settings.provider.exposeDslGlobals);
  settings.provider.overwriteGlobals = envBool('TEST_OVERWRITE_GLOBALS', settings.provider.overwriteGlobals);
  settings.provider.events = envBool('TEST_EVENTS', settings.provider.events);
  settings.provider.reuseRunner = envBool('TEST_REUSE_RUNNER', settings.provider.reuseRunner);
  settings.provider.maxConcurrentRuns = envInt('TEST_MAX_CONCURRENT_RUNS', settings.provider.maxConcurrentRuns, { min: 1, max: 1024 });
  settings.provider.maxQueuedRuns = envInt('TEST_MAX_QUEUED_RUNS', settings.provider.maxQueuedRuns, { min: 0, max: 100_000 });
  settings.provider.maxRunTimeMs = envInt('TEST_MAX_RUN_TIME_MS', settings.provider.maxRunTimeMs, { min: 0 });
  settings.provider.shutdownTimeoutMs = envInt('TEST_SHUTDOWN_TIMEOUT_MS', settings.provider.shutdownTimeoutMs, { min: 1 });

  const envModule = envString('TEST_MODULE', undefined);
  if (envModule !== undefined) settings.module.specifier = envModule;
  settings.module.loadTimeoutMs = envInt('TEST_MODULE_LOAD_TIMEOUT_MS', settings.module.loadTimeoutMs, { min: 1 });
  settings.module.minimumVersion = envString('TEST_MINIMUM_VERSION', settings.module.minimumVersion);
  settings.module.strict = envBool('TEST_STRICT_MODULE', settings.module.strict);

  settings.security.allowProduction = envBool('TEST_ALLOW_PRODUCTION', settings.security.allowProduction);
  settings.security.allowCustomModule = envBool('TEST_ALLOW_CUSTOM_MODULE', settings.security.allowCustomModule);
  settings.security.enforceRootContainment = envBool('TEST_ENFORCE_ROOT_CONTAINMENT', settings.security.enforceRootContainment);
  settings.security.requireEnvironmentIsolation = envBool('TEST_REQUIRE_ENVIRONMENT_ISOLATION', settings.security.requireEnvironmentIsolation);
  settings.security.warnSensitiveEnvironment = envBool('TEST_WARN_SENSITIVE_ENV', settings.security.warnSensitiveEnvironment);

  settings.integration.colors = envBool('TEST_COLORS', settings.integration.colors);
  settings.integration.colorsBinding = envString('TEST_COLORS_BINDING', settings.integration.colorsBinding);
  settings.integration.defaultHarnessBoot = envBool('TEST_HARNESS_AUTO_BOOT', settings.integration.defaultHarnessBoot);

  settings.health.runOnBoot = envBool('TEST_HEALTH_ON_BOOT', settings.health.runOnBoot);
  settings.health.failOnUnhealthy = envBool('TEST_FAIL_ON_UNHEALTHY', settings.health.failOnUnhealthy);
  settings.health.deepOnBoot = envBool('TEST_DEEP_HEALTH_ON_BOOT', settings.health.deepOnBoot);

  settings.metrics.enabled = envBool('TEST_METRICS', settings.metrics.enabled);
  settings.metrics.prefix = envString('TEST_METRICS_PREFIX', settings.metrics.prefix);
  settings.metrics.historyLimit = envInt('TEST_METRICS_HISTORY', settings.metrics.historyLimit, { min: 0, max: 1_000_000 });

  const runner = settings.runner;
  runner.include = envList('TEST_INCLUDE', runner.include);
  runner.exclude = envList('TEST_EXCLUDE', runner.exclude);
  runner.testDir = envString('TEST_DIR', runner.testDir);
  runner.sourceDir = envString('TEST_SOURCE_DIR', runner.sourceDir);
  runner.concurrency = envString('TEST_CONCURRENCY', String(runner.concurrency));
  runner.fileConcurrency = envInt('TEST_FILE_CONCURRENCY', runner.fileConcurrency, { min: 1, max: 1024 });
  runner.isolation = envString('TEST_ISOLATION', runner.isolation);
  runner.worker.hardTimeout = envInt('TEST_WORKER_HARD_TIMEOUT_MS', runner.worker.hardTimeout, { min: 1 });
  runner.worker.cleanupGrace = envInt('TEST_WORKER_CLEANUP_GRACE_MS', runner.worker.cleanupGrace, { min: 0 });
  runner.timeouts.test = envInt('TEST_TIMEOUT_MS', runner.timeouts.test, { min: 0 });
  runner.timeouts.hook = envInt('TEST_HOOK_TIMEOUT_MS', runner.timeouts.hook, { min: 0 });
  runner.timeouts.fixture = envInt('TEST_FIXTURE_TIMEOUT_MS', runner.timeouts.fixture, { min: 0 });
  runner.timeouts.suite = envInt('TEST_SUITE_TIMEOUT_MS', runner.timeouts.suite, { min: 0 });
  runner.retries = envInt('TEST_RETRIES', runner.retries, { min: 0, max: 1000 });
  runner.retryDelay = envInt('TEST_RETRY_DELAY_MS', runner.retryDelay, { min: 0 });
  runner.infrastructureRetries = envInt('TEST_INFRASTRUCTURE_RETRIES', runner.infrastructureRetries, { min: 0, max: 100 });
  runner.bail = envBool('TEST_BAIL', runner.bail);
  runner.bailMode = envString('TEST_BAIL_MODE', runner.bailMode);
  runner.seed = envString('TEST_SEED', runner.seed);
  runner.shard = envString('TEST_SHARD', runner.shard);
  runner.allowNoTests = envBool('TEST_ALLOW_NO_TESTS', runner.allowNoTests);
  runner.reporters = envList('TEST_REPORTERS', runner.reporters);
  runner.outputDir = envString('TEST_OUTPUT_DIR', runner.outputDir);
  runner.colors = envString('TEST_COLOR_MODE', runner.colors);
  runner.captureOutput = envBool('TEST_CAPTURE_OUTPUT', runner.captureOutput);
  runner.maxOutputBytes = envInt('TEST_MAX_OUTPUT_BYTES', runner.maxOutputBytes, { min: 0 });
  runner.maxAttachmentBytes = envInt('TEST_MAX_ATTACHMENT_BYTES', runner.maxAttachmentBytes, { min: 0 });
  runner.snapshots.update = envBool('TEST_UPDATE_SNAPSHOTS', runner.snapshots.update);
  runner.snapshots.prune = envBool('TEST_PRUNE_SNAPSHOTS', runner.snapshots.prune);
  runner.coverage.enabled = envBool('TEST_COVERAGE', runner.coverage.enabled);
  runner.coverage.threshold = envInt('TEST_COVERAGE_THRESHOLD', runner.coverage.threshold, { min: 0, max: 100 });
  runner.coverage.perFile = envInt('TEST_COVERAGE_PER_FILE', runner.coverage.perFile, { min: 0, max: 100 });
  runner.watch.debounce = envInt('TEST_WATCH_DEBOUNCE_MS', runner.watch.debounce, { min: 0 });
  runner.watch.polling = envBool('TEST_WATCH_POLLING', runner.watch.polling);
  runner.watch.pollingInterval = envInt('TEST_WATCH_POLLING_INTERVAL_MS', runner.watch.pollingInterval, { min: 10 });
  runner.cache.enabled = envBool('TEST_CACHE_ENABLED', runner.cache.enabled);
  runner.cache.directory = envString('TEST_CACHE_DIR', runner.cache.directory);
  runner.cache.results = envBool('TEST_RESULT_CACHE', runner.cache.results);
  runner.strictNonBlocking = envString('TEST_STRICT_NON_BLOCKING', runner.strictNonBlocking);
  runner.failOnRealNetwork = envBool('TEST_FAIL_ON_REAL_NETWORK', runner.failOnRealNetwork);
  runner.network.allowLoopback = envBool('TEST_ALLOW_LOOPBACK', runner.network.allowLoopback);
  runner.network.allow = envList('TEST_NETWORK_ALLOW', runner.network.allow);
  runner.network.deny = envList('TEST_NETWORK_DENY', runner.network.deny);
  runner.leaks.mode = envString('TEST_LEAK_MODE', runner.leaks.mode);
  runner.leaks.grace = envInt('TEST_LEAK_GRACE_MS', runner.leaks.grace, { min: 0 });
  runner.security.environmentAllow = envList('TEST_ENV_ALLOW', runner.security.environmentAllow);
  runner.security.maxProtocolMessageBytes = envInt('TEST_MAX_PROTOCOL_MESSAGE_BYTES', runner.security.maxProtocolMessageBytes, { min: 1024 });

  return settings;
}

function normalizeSettings(app) {
  const config = safeResolve(app, 'config', null);
  const configured = deepMerge(
    configGet(config, 'testing', {}),
    configGet(config, 'test', {}),
  );
  const defaults = defaultSettings(app);
  const settings = applyEnvironmentOverrides(deepMerge(defaults, configured));
  const warnings = [];
  const root = applicationRoot(app);

  settings.environment = String(settings.environment || appEnvironment()).toLowerCase();
  settings.rootDir = resolvePath(root, settings.rootDir || root, root);
  settings.runner.rootDir = settings.rootDir;

  settings.security.allowedRoots = normalizeList(settings.security.allowedRoots, [root]).map((item) => resolvePath(root, item, root));
  if (!settings.security.allowedRoots.some((allowed) => isPathInside(settings.rootDir, allowed))) {
    if (settings.security.enforceRootContainment) {
      throw new RawNodeTestProviderError(`Test root [${settings.rootDir}] is outside configured allowed roots.`, {
        code: 'RNT_PROVIDER_ROOT_NOT_ALLOWED',
        details: { rootDir: settings.rootDir },
        status: 403,
      });
    }
    warnings.push({ code: 'RNT_PROVIDER_ROOT_OUTSIDE_ALLOWED', message: 'Test root is outside configured allowed roots.' });
  }

  if (settings.configFile) {
    settings.configFile = resolvePath(settings.rootDir, settings.configFile, settings.rootDir);
    if (settings.security.enforceRootContainment && !settings.security.allowedRoots.some((allowed) => isPathInside(settings.configFile, allowed))) {
      throw new RawNodeTestProviderError('Test configuration file is outside configured allowed roots.', {
        code: 'RNT_PROVIDER_CONFIG_NOT_ALLOWED',
        status: 403,
      });
    }
  }

  settings.provider.maxConcurrentRuns = normalizeInt(settings.provider.maxConcurrentRuns, 1, { min: 1, max: 1024 });
  settings.provider.maxQueuedRuns = normalizeInt(settings.provider.maxQueuedRuns, 32, { min: 0, max: 100_000 });
  settings.provider.maxRunTimeMs = normalizeInt(settings.provider.maxRunTimeMs, 0, { min: 0 });
  settings.provider.shutdownTimeoutMs = normalizeInt(settings.provider.shutdownTimeoutMs, 10_000, { min: 1 });
  settings.module.loadTimeoutMs = normalizeInt(settings.module.loadTimeoutMs, 10_000, { min: 1 });
  settings.module.fallbacks = normalizeList(settings.module.fallbacks, ['rawnode-test', ...LOCAL_MODULE_URLS]);
  settings.module.requiredExports = normalizeList(settings.module.requiredExports, []);

  settings.runner.concurrency = normalizeAutoInt(settings.runner.concurrency, 'auto', { min: 1, max: 1024 });
  settings.runner.fileConcurrency = normalizeInt(settings.runner.fileConcurrency, 1, { min: 1, max: 1024 });
  settings.runner.isolation = normalizeEnum(settings.runner.isolation, ISOLATION_MODES, 'file');
  settings.runner.bailMode = normalizeEnum(settings.runner.bailMode, BAIL_MODES, 'queued');
  settings.runner.strictNonBlocking = normalizeEnum(settings.runner.strictNonBlocking, NON_BLOCKING_MODES, 'off');
  settings.runner.leaks.mode = normalizeEnum(settings.runner.leaks.mode, LEAK_MODES, 'warn');
  settings.runner.reporters = normalizeList(settings.runner.reporters, ['spec']);
  settings.runner.include = normalizeList(settings.runner.include, defaults.runner.include);
  settings.runner.exclude = normalizeList(settings.runner.exclude, defaults.runner.exclude);
  settings.runner.security.environmentAllow = normalizeList(settings.runner.security.environmentAllow, SAFE_ENV_DEFAULTS);

  settings.runner.outputDir = String(settings.runner.outputDir || defaults.runner.outputDir);
  settings.runner.cache.directory = String(settings.runner.cache.directory || defaults.runner.cache.directory);

  if (settings.environment === 'production' && settings.enabled && !settings.security.allowProduction) {
    warnings.push({
      code: 'RNT_PROVIDER_PRODUCTION_BLOCKED',
      message: 'RawNode Test is enabled but execution is blocked in production until TEST_ALLOW_PRODUCTION=true.',
    });
  }

  if (settings.environment === 'production' && settings.provider.exposeDslGlobals) {
    settings.provider.exposeDslGlobals = false;
    warnings.push({ code: 'RNT_PROVIDER_GLOBALS_DISABLED', message: 'DSL globals were disabled in production.' });
  }

  return { settings: deepFreeze(settings), warnings: Object.freeze(warnings) };
}

export class TestProviderConfiguration {
  constructor(settings, options = {}) {
    this.value = settings;
    this.warnings = Object.freeze(options.warnings || []);
    this.sources = Object.freeze(options.sources || ['defaults', 'config.test', 'environment']);
  }

  get(key, fallback = undefined) {
    return deepGet(this.value, key, fallback);
  }

  has(key) {
    const missing = Symbol('missing');
    return deepGet(this.value, key, missing) !== missing;
  }

  explain(key) {
    return { key, value: this.get(key), sources: this.sources.slice(), warnings: this.warnings.slice() };
  }

  toJSON() {
    return publicSettings(this.value);
  }
}

/* -------------------------------------------------------------------------- */
/* Metrics                                                                    */
/* -------------------------------------------------------------------------- */

export class TestProviderMetrics {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
    this.prefix = String(options.prefix || 'rawnode_test_provider').replace(/[^a-zA-Z0-9_:]/g, '_');
    this.historyLimit = normalizeInt(options.historyLimit, 256, { min: 0, max: 1_000_000 });
    this.createdAt = Date.now();
    this.counters = new Map();
    this.gauges = new Map();
    this.totals = new Map();
    this.samples = new Map();
    this.history = [];
  }

  increment(name, amount = 1) {
    if (!this.enabled) return;
    this.counters.set(name, (this.counters.get(name) || 0) + Number(amount || 0));
  }

  gauge(name, value) {
    if (!this.enabled) return;
    this.gauges.set(name, Number(value || 0));
  }

  observe(name, value) {
    if (!this.enabled) return;
    this.totals.set(name, (this.totals.get(name) || 0) + Number(value || 0));
    this.samples.set(name, (this.samples.get(name) || 0) + 1);
  }

  event(type, payload = {}) {
    if (!this.enabled || this.historyLimit === 0) return;
    this.history.push({ type, timestamp: Date.now(), ...payload });
    if (this.history.length > this.historyLimit) this.history.splice(0, this.history.length - this.historyLimit);
  }

  recordRun(result, durationMs) {
    this.increment('runs_total');
    this.observe('run_duration_ms', durationMs);
    this.increment('tests_passed_total', Number(result?.passed || 0));
    this.increment('tests_failed_total', Number(result?.failed || 0));
    this.increment('tests_skipped_total', Number(result?.skipped || 0));
    this.increment('tests_todo_total', Number(result?.todo || 0));
    this.increment('tests_flaky_total', Number(result?.flaky || 0));
    this.increment('infrastructure_failures_total', Number(result?.infrastructureFailures || 0));
    this.event('run', {
      runId: result?.runId || null,
      passed: Number(result?.passed || 0),
      failed: Number(result?.failed || 0),
      durationMs,
    });
  }

  snapshot() {
    const averages = Object.create(null);
    for (const [name, total] of this.totals) {
      const count = this.samples.get(name) || 0;
      averages[name] = count ? total / count : 0;
    }
    return {
      enabled: this.enabled,
      uptimeMs: Date.now() - this.createdAt,
      counters: Object.fromEntries(this.counters),
      gauges: Object.fromEntries(this.gauges),
      averages,
      history: this.history.slice(),
    };
  }

  prometheus() {
    const lines = [];
    for (const [name, value] of this.counters) lines.push(`${this.prefix}_${metricName(name)} ${value}`);
    for (const [name, value] of this.gauges) lines.push(`${this.prefix}_${metricName(name)} ${value}`);
    for (const [name, total] of this.totals) {
      lines.push(`${this.prefix}_${metricName(name)}_sum ${total}`);
      lines.push(`${this.prefix}_${metricName(name)}_count ${this.samples.get(name) || 0}`);
    }
    return lines.length ? `${lines.join('\n')}\n` : '';
  }
}

function metricName(name) {
  return String(name).replace(/[^a-zA-Z0-9_:]/g, '_');
}

/* -------------------------------------------------------------------------- */
/* Bounded run gate                                                           */
/* -------------------------------------------------------------------------- */

class BoundedAsyncGate {
  constructor(limit = 1, maxQueued = 32) {
    this.limit = limit;
    this.maxQueued = maxQueued;
    this.active = 0;
    this.queue = [];
    this.closed = false;
  }

  acquire(signal = null) {
    if (this.closed) return Promise.reject(new RawNodeTestProviderError('Test run gate is closed.', { code: 'RNT_PROVIDER_CLOSED' }));
    if (signal?.aborted) return Promise.reject(abortError(signal.reason));

    if (this.active < this.limit) {
      this.active++;
      return Promise.resolve(this._releaseFactory());
    }

    if (this.queue.length >= this.maxQueued) {
      return Promise.reject(new RawNodeTestProviderError('The RawNode Test run queue is full.', {
        code: 'RNT_PROVIDER_QUEUE_FULL',
        status: 429,
        details: { active: this.active, queued: this.queue.length, limit: this.limit, maxQueued: this.maxQueued },
      }));
    }

    return new Promise((resolve, reject) => {
      const entry = { resolve, reject, signal, abortHandler: null };
      if (signal) {
        entry.abortHandler = () => {
          const index = this.queue.indexOf(entry);
          if (index !== -1) this.queue.splice(index, 1);
          reject(abortError(signal.reason));
        };
        signal.addEventListener('abort', entry.abortHandler, { once: true });
      }
      this.queue.push(entry);
    });
  }

  close(error = new RawNodeTestProviderError('Test run gate closed.', { code: 'RNT_PROVIDER_CLOSED' })) {
    this.closed = true;
    for (const entry of this.queue.splice(0)) {
      if (entry.signal && entry.abortHandler) entry.signal.removeEventListener('abort', entry.abortHandler);
      entry.reject(error);
    }
  }

  _releaseFactory() {
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.active = Math.max(0, this.active - 1);
      this._drain();
    };
  }

  _drain() {
    while (!this.closed && this.active < this.limit && this.queue.length) {
      const entry = this.queue.shift();
      if (entry.signal && entry.abortHandler) entry.signal.removeEventListener('abort', entry.abortHandler);
      if (entry.signal?.aborted) {
        entry.reject(abortError(entry.signal.reason));
        continue;
      }
      this.active++;
      entry.resolve(this._releaseFactory());
    }
  }
}

function abortError(reason = null) {
  const error = new RawNodeTestProviderError('RawNode Test operation was aborted.', {
    code: 'RNT_PROVIDER_ABORTED',
    status: 499,
    cause: reason instanceof Error ? reason : undefined,
  });
  return error;
}

function linkSignals(signals = []) {
  const controller = new AbortController();
  const cleanups = [];
  const abort = (signal) => {
    if (!controller.signal.aborted) controller.abort(signal?.reason || new Error('Aborted'));
  };
  for (const signal of signals.filter(Boolean)) {
    if (signal.aborted) {
      abort(signal);
      break;
    }
    const listener = () => abort(signal);
    signal.addEventListener('abort', listener, { once: true });
    cleanups.push(() => signal.removeEventListener('abort', listener));
  }
  return { controller, cleanup: () => cleanups.splice(0).forEach((fn) => safeCall(fn)) };
}

/* -------------------------------------------------------------------------- */
/* Module loading and capability detection                                    */
/* -------------------------------------------------------------------------- */

function normalizeModuleNamespace(namespace) {
  const output = Object.create(null);
  const defaults = namespace?.default;
  if (defaults && (typeof defaults === 'object' || typeof defaults === 'function')) {
    for (const key of Reflect.ownKeys(defaults)) {
      if (typeof key === 'string' && key !== 'default') {
        const descriptor = Object.getOwnPropertyDescriptor(defaults, key);
        if (descriptor) safeCall(() => Object.defineProperty(output, key, descriptor));
      }
    }
  }
  if (namespace && (typeof namespace === 'object' || typeof namespace === 'function')) {
    for (const key of Reflect.ownKeys(namespace)) {
      if (typeof key === 'string' && key !== 'default') {
        const descriptor = Object.getOwnPropertyDescriptor(namespace, key);
        if (descriptor) safeCall(() => Object.defineProperty(output, key, descriptor));
      }
    }
  }
  if (defaults !== undefined) output.default = defaults;
  return Object.freeze(output);
}

function detectCapabilities(api) {
  const advertised = isPlainObject(api.capabilities) ? api.capabilities : {};
  return Object.freeze({
    runner: MODULE_REQUIRED_ANY.some((name) => typeof api[name] === 'function'),
    application: typeof api.TestApplication === 'function',
    createRunner: typeof api.createRunner === 'function',
    directRun: typeof api.run === 'function',
    dsl: typeof api.test === 'function' && typeof api.describe === 'function',
    assertions: typeof api.expect === 'function',
    mocking: typeof api.mock === 'function' || typeof api.mock === 'object',
    fixtures: typeof api.fixture === 'function' || typeof api.FixtureRegistry === 'function',
    snapshots: typeof api.serializeSnapshot === 'function' || typeof api.toMatchSnapshot === 'function',
    coverage: typeof api.generateDetailedCoverageReport === 'function' || typeof api.generateLCOVReport === 'function',
    rawnodeHarness: typeof api.RawNodeHarness === 'function',
    cancellation: advertised.cancellation === true || advertised.abortSignal === true,
    environmentIsolation: advertised.environmentIsolation === true,
    resultProtocolVersion: advertised.resultProtocolVersion || 1,
  });
}

function parseVersion(value) {
  const match = String(value || '0.0.0').match(/^(\d+)\.(\d+)\.(\d+)/);
  return match ? match.slice(1).map(Number) : [0, 0, 0];
}

function versionAtLeast(actual, minimum) {
  const a = parseVersion(actual);
  const b = parseVersion(minimum);
  for (let i = 0; i < 3; i++) {
    if (a[i] > b[i]) return true;
    if (a[i] < b[i]) return false;
  }
  return true;
}

function normalizeModuleCandidate(specifier, rootDir) {
  const raw = String(specifier || '').trim();
  if (!raw || raw.includes('\0')) return null;
  if (/^(?:https?|data|javascript):/i.test(raw)) return null;
  if (raw.startsWith('file:') || raw.startsWith('#') || /^[a-zA-Z@][a-zA-Z0-9@/_.-]*$/.test(raw)) return raw;
  if (path.isAbsolute(raw) || raw.startsWith('./') || raw.startsWith('../')) {
    return pathToFileURL(path.resolve(rootDir, raw)).href;
  }
  return raw;
}

/* -------------------------------------------------------------------------- */
/* Runtime manager                                                            */
/* -------------------------------------------------------------------------- */

export class RawNodeTestManager {
  constructor(app, configuration, metrics = null) {
    this.app = app;
    this.configuration = configuration;
    this.settings = configuration.value;
    this.metrics = metrics || new TestProviderMetrics(this.settings.metrics);
    this.logger = resolveLogger(app);

    this.state = this.settings.enabled ? 'idle' : 'disabled';
    this.moduleNamespace = null;
    this.capabilities = Object.freeze({});
    this.version = null;
    this.lastError = null;
    this.loadAttempts = [];

    this._readyPromise = null;
    this._runnerPromise = null;
    this._runners = new Set();
    this._harnesses = new Set();
    this._defaultHarnessPromise = null;
    this._activeRuns = new Map();
    this._lifecycle = new AbortController();
    this._gate = new BoundedAsyncGate(
      this.settings.provider.maxConcurrentRuns,
      this.settings.provider.maxQueuedRuns,
    );
  }

  isProductionBlocked() {
    return this.settings.environment === 'production' && !this.settings.security.allowProduction;
  }

  isReady() {
    return this.state === 'ready' && !!this.moduleNamespace;
  }

  assertEnabled(action = 'use RawNode Test') {
    if (!this.settings.enabled) {
      throw new RawNodeTestProviderError(`Cannot ${action}: RawNode Test is disabled.`, {
        code: 'RNT_PROVIDER_DISABLED',
        status: 503,
      });
    }
    if (this.isProductionBlocked()) {
      throw new RawNodeTestProviderError(`Cannot ${action}: test execution is blocked in production.`, {
        code: 'RNT_PROVIDER_PRODUCTION_BLOCKED',
        status: 403,
      });
    }
    if (this.state === 'closing' || this.state === 'closed') {
      throw new RawNodeTestProviderError(`Cannot ${action}: RawNode Test is shutting down.`, {
        code: 'RNT_PROVIDER_CLOSED',
        status: 503,
      });
    }
  }

  async ready() {
    this.assertEnabled('initialize RawNode Test');
    if (this.isReady()) return this.moduleNamespace;
    if (this._readyPromise) return await this._readyPromise;

    this._readyPromise = this._loadModule().catch((error) => {
      this.state = 'failed';
      this.lastError = safeError(error);
      this.metrics.increment('module_load_failures_total');
      this.metrics.event('module-load-failed', { error: this.lastError });
      this._readyPromise = null;
      throw error;
    });

    return await this._readyPromise;
  }

  async _loadModule() {
    this.state = 'loading';
    this.metrics.increment('module_load_attempts_total');
    const startedAt = performance.now();
    await this._dispatch('test:module:loading', {});

    const candidates = this._moduleCandidates();
    let lastError = null;

    for (const specifier of candidates) {
      const attemptedAt = Date.now();
      try {
        this._assertModuleCandidateAllowed(specifier);
        const namespace = await withTimeout(
          import(specifier),
          this.settings.module.loadTimeoutMs,
          `Loading RawNode Test module [${displaySpecifier(specifier)}]`,
        );
        const api = normalizeModuleNamespace(namespace);
        this._validateModule(api, specifier);
        this.moduleNamespace = api;
        this.version = String(api.version || api.default?.version || '0.0.0');
        this.capabilities = detectCapabilities(api);
        this.state = 'ready';
        this.loadAttempts.push({ specifier: displaySpecifier(specifier), ok: true, attemptedAt });
        this.metrics.increment('module_loads_total');
        this.metrics.observe('module_load_duration_ms', performance.now() - startedAt);
        this.metrics.event('module-loaded', { specifier: displaySpecifier(specifier), version: this.version });
        await this._dispatch('test:module:ready', {
          version: this.version,
          capabilities: this.capabilities,
          specifier: displaySpecifier(specifier),
        });
        return api;
      } catch (error) {
        lastError = error;
        this.loadAttempts.push({ specifier: displaySpecifier(specifier), ok: false, attemptedAt, error: safeError(error) });
      }
    }

    throw new RawNodeTestProviderError('Unable to load the RawNode Test module from any configured candidate.', {
      code: 'RNT_PROVIDER_MODULE_NOT_FOUND',
      cause: lastError,
      details: { attempts: this.loadAttempts.slice() },
      status: 503,
    });
  }

  _moduleCandidates() {
    const values = [this.settings.module.specifier, ...this.settings.module.fallbacks];
    const output = [];
    const seen = new Set();
    for (const value of values) {
      const candidate = normalizeModuleCandidate(value, this.settings.rootDir);
      if (!candidate || seen.has(candidate)) continue;
      seen.add(candidate);
      output.push(candidate);
    }
    return output;
  }

  _assertModuleCandidateAllowed(specifier) {
    if (specifier.startsWith('file:') && this.settings.security.enforceRootContainment) {
      const filename = fileURLToPath(specifier);
      const allowed = this.settings.security.allowedRoots.some((root) => isPathInside(filename, root));
      const bundled = LOCAL_MODULE_URLS.includes(specifier);
      if (!allowed && !bundled) {
        throw new RawNodeTestProviderError('RawNode Test module file is outside configured allowed roots.', {
          code: 'RNT_PROVIDER_MODULE_NOT_ALLOWED',
          status: 403,
        });
      }
    }

    if (this.settings.environment === 'production' && !this.settings.security.allowCustomModule) {
      const allowed = specifier === '#test' || specifier === 'rawnode-test' || LOCAL_MODULE_URLS.includes(specifier);
      if (!allowed) {
        throw new RawNodeTestProviderError('Custom RawNode Test module specifiers are disabled in production.', {
          code: 'RNT_PROVIDER_CUSTOM_MODULE_BLOCKED',
          status: 403,
        });
      }
    }
  }

  _validateModule(api, specifier) {
    if (!MODULE_REQUIRED_ANY.some((name) => typeof api[name] === 'function')) {
      throw new RawNodeTestProviderError(`Module [${displaySpecifier(specifier)}] does not expose a supported runner API.`, {
        code: 'RNT_PROVIDER_INVALID_MODULE',
      });
    }

    const missing = this.settings.module.requiredExports.filter((name) => !(name in api));
    if (missing.length) {
      throw new RawNodeTestProviderError(`RawNode Test module is missing required exports: ${missing.join(', ')}.`, {
        code: 'RNT_PROVIDER_MISSING_EXPORTS',
        details: { missing },
      });
    }

    const actualVersion = String(api.version || api.default?.version || '0.0.0');
    if (this.settings.module.minimumVersion && !versionAtLeast(actualVersion, this.settings.module.minimumVersion)) {
      const error = new RawNodeTestProviderError(
        `RawNode Test ${actualVersion} is older than required ${this.settings.module.minimumVersion}.`,
        { code: 'RNT_PROVIDER_VERSION_UNSUPPORTED', details: { actualVersion, minimumVersion: this.settings.module.minimumVersion } },
      );
      if (this.settings.module.strict) throw error;
      this.metrics.event('module-version-warning', { code: error.code, message: error.message });
      log(this.logger, 'warn', `[TestServiceProvider] ${error.message}`);
    }
  }

  module() {
    if (!this.isReady()) {
      throw new RawNodeTestProviderError('RawNode Test has not finished loading. Call await app.test().ready() first.', {
        code: 'RNT_PROVIDER_NOT_READY',
        status: 503,
      });
    }
    return this.moduleNamespace;
  }

  export(name) {
    const api = this.module();
    if (!(name in api)) {
      throw new RawNodeTestProviderError(`RawNode Test export [${String(name)}] is unavailable.`, {
        code: 'RNT_PROVIDER_EXPORT_UNAVAILABLE',
        details: { export: String(name) },
      });
    }
    return api[name];
  }

  async createRunner(options = {}) {
    this.assertEnabled('create a test runner');
    const api = await this.ready();
    const runnerConfig = this._runnerConfig(options.config || options.overrides || {});
    const colors = this._resolveColors();
    const createOptions = {
      cwd: runnerConfig.rootDir,
      colors,
    };

    if (this.settings.configFile && options.ignoreConfigFile !== true) {
      createOptions.configFile = this.settings.configFile;
      createOptions.overrides = runnerConfig;
    } else {
      createOptions.config = runnerConfig;
    }

    let runner;
    if (typeof api.TestApplication?.create === 'function') {
      runner = await api.TestApplication.create(createOptions);
    } else if (typeof api.createRunner === 'function') {
      runner = await api.createRunner(createOptions);
    } else if (typeof api.TestApplication === 'function') {
      runner = new api.TestApplication(runnerConfig, createOptions);
      await runner.boot?.();
    } else if (typeof api.RawTest === 'function') {
      runner = new api.RawTest(runnerConfig);
    } else if (typeof api.run === 'function') {
      runner = createDirectRunAdapter(api, runnerConfig, colors, this.settings.configFile);
    } else {
      throw new RawNodeTestProviderError('No supported RawNode Test runner constructor is available.', {
        code: 'RNT_PROVIDER_RUNNER_UNAVAILABLE',
      });
    }

    if (!runner || typeof runner.run !== 'function') {
      throw new RawNodeTestProviderError('RawNode Test created an invalid runner.', {
        code: 'RNT_PROVIDER_INVALID_RUNNER',
      });
    }

    this._runners.add(runner);
    this.metrics.increment('runner_creations_total');
    this.metrics.gauge('runners_open', this._runners.size);
    return runner;
  }

  async runner() {
    if (!this.settings.provider.reuseRunner) return await this.createRunner();
    if (!this._runnerPromise) {
      this._runnerPromise = this.createRunner().catch((error) => {
        this._runnerPromise = null;
        throw error;
      });
    }
    return await this._runnerPromise;
  }

  currentRunner() {
    return this._runnerPromise || null;
  }

  async invalidateRunner() {
    const promise = this._runnerPromise;
    this._runnerPromise = null;
    if (!promise) return;
    const runner = await Promise.resolve(promise).catch(() => null);
    if (runner) await this._disposeRunner(runner);
  }

  async run(options = {}) {
    this.assertEnabled('run tests');
    const linked = linkSignals([options.signal, this._lifecycle.signal]);
    const release = await this._gate.acquire(linked.controller.signal);
    const runId = options.runId || randomUUID();
    const startedAt = performance.now();
    const configOverrides = collectRunOverrides(options);
    const fresh = options.fresh === true || Object.keys(configOverrides).length > 0 || !this.settings.provider.reuseRunner;
    let runner = null;
    let operation = null;

    this.metrics.increment('run_requests_total');
    this.metrics.gauge('runs_active', this._activeRuns.size + 1);
    this.metrics.gauge('runs_queued', this._gate.queue.length);

    try {
      runner = fresh ? await this.createRunner({ config: configOverrides }) : await this.runner();
      const runOptions = {
        files: normalizeRunFiles(options.files, this.settings.rootDir, this.settings.security),
        projectId: options.projectId,
        runId,
        signal: linked.controller.signal,
      };

      await this._dispatch('test:run:starting', {
        runId,
        files: runOptions.files?.length || null,
        fresh,
      });

      const promise = Promise.resolve(runner.run(runOptions));
      operation = { runId, runner, controller: linked.controller, promise, startedAt: Date.now() };
      this._activeRuns.set(runId, operation);

      const result = await withTimeout(
        promise,
        options.timeoutMs ?? this.settings.provider.maxRunTimeMs,
        `RawNode Test run [${runId}]`,
        () => this._cancelRunner(runner, createTimeoutError(`RawNode Test run [${runId}]`, options.timeoutMs ?? this.settings.provider.maxRunTimeMs)),
      );

      const durationMs = performance.now() - startedAt;
      this.metrics.recordRun(result || {}, durationMs);
      await this._dispatch('test:run:finished', {
        runId,
        durationMs,
        summary: resultSummary(result),
      });
      return result;
    } catch (error) {
      const durationMs = performance.now() - startedAt;
      this.metrics.increment('run_errors_total');
      this.metrics.observe('run_error_duration_ms', durationMs);
      this.metrics.event('run-error', { runId, durationMs, error: safeError(error) });
      await this._dispatch('test:run:failed', { runId, durationMs, error: safeError(error) });
      throw error;
    } finally {
      this._activeRuns.delete(runId);
      this.metrics.gauge('runs_active', this._activeRuns.size);
      this.metrics.gauge('runs_queued', this._gate.queue.length);
      linked.cleanup();
      release();
      if (fresh && runner) await this._disposeRunner(runner).catch((error) => {
        log(this.logger, 'warn', '[TestServiceProvider] Fresh runner disposal failed:', error?.message || error);
      });
    }
  }

  async list(options = {}) {
    this.assertEnabled('list tests');
    const runner = options.fresh ? await this.createRunner({ config: options.config || {} }) : await this.runner();
    try {
      if (typeof runner.list === 'function') return await runner.list(options);
      if (typeof runner.discover === 'function') {
        const result = await runner.discover(options);
        return result?.files || result || [];
      }
      throw new RawNodeTestProviderError('The active RawNode Test runner does not support test listing.', {
        code: 'RNT_PROVIDER_LIST_UNAVAILABLE',
      });
    } finally {
      if (options.fresh) await this._disposeRunner(runner);
    }
  }

  async related(files, options = {}) {
    this.assertEnabled('resolve related tests');
    const changed = normalizeRunFiles(files, this.settings.rootDir, this.settings.security) || [];
    if (!changed.length) return [];
    const runner = options.fresh ? await this.createRunner({ config: options.config || {} }) : await this.runner();
    try {
      if (typeof runner.related !== 'function') {
        throw new RawNodeTestProviderError('The active RawNode Test runner does not support related-test analysis.', {
          code: 'RNT_PROVIDER_RELATED_UNAVAILABLE',
        });
      }
      return await runner.related(changed, options);
    } finally {
      if (options.fresh) await this._disposeRunner(runner);
    }
  }

  async doctor(options = {}) {
    const checks = Object.create(null);
    checks.enabled = { ok: true, enabled: this.settings.enabled };
    checks.productionPolicy = {
      ok: !this.isProductionBlocked(),
      environment: this.settings.environment,
      allowProduction: this.settings.security.allowProduction,
    };
    checks.root = {
      ok: this.settings.security.allowedRoots.some((root) => isPathInside(this.settings.rootDir, root)),
      rootDir: this.settings.rootDir,
    };
    checks.configFile = await this._configFileCheck();
    checks.module = !this.settings.enabled
      ? {
          ok: true,
          skipped: true,
          state: this.state,
          reason: 'RawNode Test is disabled by configuration.',
          version: this.version,
          capabilities: this.capabilities,
          attempts: this.loadAttempts.slice(),
        }
      : {
          ok: this.isReady(),
          state: this.state,
          version: this.version,
          capabilities: this.capabilities,
          attempts: this.loadAttempts.slice(),
          error: this.lastError,
        };

    if (this.settings.enabled && !this.isProductionBlocked() && options.load !== false && !this.isReady()) {
      try {
        await this.ready();
        checks.module = {
          ok: true,
          state: this.state,
          version: this.version,
          capabilities: this.capabilities,
          attempts: this.loadAttempts.slice(),
        };
      } catch (error) {
        checks.module = { ...checks.module, ok: false, state: this.state, error: safeError(error), attempts: this.loadAttempts.slice() };
      }
    }

    const sensitive = sensitiveEnvironmentSummary(this.settings.runner.security.environmentAllow);
    checks.environment = !this.settings.enabled
      ? {
          ok: true,
          skipped: true,
          sensitiveVariablesPresent: sensitive.count,
          allowlistSize: this.settings.runner.security.environmentAllow.length,
          isolationAdvertised: this.capabilities.environmentIsolation === true,
          warning: null,
        }
      : {
          ok: !this.settings.security.requireEnvironmentIsolation || this.capabilities.environmentIsolation === true,
          sensitiveVariablesPresent: sensitive.count,
          allowlistSize: this.settings.runner.security.environmentAllow.length,
          isolationAdvertised: this.capabilities.environmentIsolation === true,
          warning: sensitive.count > 0 && this.capabilities.environmentIsolation !== true
            ? 'Sensitive environment variables are present and the loaded test module does not advertise worker environment isolation.'
            : null,
        };

    if (options.deep === true && checks.module.ok) {
      let runner = null;
      try {
        runner = await this.runner();
        checks.runner = typeof runner.doctor === 'function'
          ? await runner.doctor(options)
          : { ok: true, note: 'Runner does not expose doctor().' };
      } catch (error) {
        checks.runner = { ok: false, error: safeError(error) };
      }
    }

    const requiredChecks = Object.values(checks).filter((check) => check && typeof check.ok === 'boolean');
    const ok = requiredChecks.every((check) => check.ok !== false);
    const report = {
      ok,
      state: this.state,
      checks,
      warnings: this.configuration.warnings.slice(),
      metrics: this.metrics.snapshot(),
      timestamp: new Date().toISOString(),
    };
    this.metrics.increment('doctor_runs_total');
    if (!ok) this.metrics.increment('doctor_failures_total');
    return report;
  }

  async health(options = {}) {
    const deep = options.deep === true;
    if (deep) return await this.doctor({ ...options, deep: true });
    return {
      ok: !this.isProductionBlocked() && this.state !== 'failed' && this.state !== 'closing' && this.state !== 'closed',
      enabled: this.settings.enabled,
      blocked: this.isProductionBlocked(),
      state: this.state,
      ready: this.isReady(),
      version: this.version,
      activeRuns: this._activeRuns.size,
      queuedRuns: this._gate.queue.length,
      openRunners: this._runners.size,
      openHarnesses: this._harnesses.size,
      lastError: this.lastError,
    };
  }

  async inspect(options = {}) {
    return {
      health: await this.health({ deep: options.deep === true }),
      configuration: this.configuration.toJSON(),
      capabilities: this.capabilities,
      module: {
        state: this.state,
        version: this.version,
        attempts: this.loadAttempts.slice(),
        exports: this.isReady() ? Object.keys(this.moduleNamespace).sort() : [],
      },
      metrics: this.metrics.snapshot(),
      activeRuns: Array.from(this._activeRuns.values()).map((run) => ({
        runId: run.runId,
        startedAt: run.startedAt,
      })),
    };
  }

  async createHarness(factory = null, options = {}) {
    this.assertEnabled('create a RawNode test harness');
    const api = await this.ready();
    const Harness = api.RawNodeHarness;
    if (typeof Harness !== 'function') {
      throw new RawNodeTestProviderError('The loaded RawNode Test module does not export RawNodeHarness.', {
        code: 'RNT_PROVIDER_HARNESS_UNAVAILABLE',
      });
    }
    const resolvedFactory = factory || (() => this.app);
    const harness = new Harness(resolvedFactory, options);
    this._harnesses.add(harness);
    this.metrics.gauge('harnesses_open', this._harnesses.size);
    if (options.boot === true || (options.boot === undefined && this.settings.integration.defaultHarnessBoot)) {
      await harness.boot?.();
    }
    return harness;
  }

  async harness(options = {}) {
    if (!this._defaultHarnessPromise) {
      this._defaultHarnessPromise = this.createHarness(null, options).catch((error) => {
        this._defaultHarnessPromise = null;
        throw error;
      });
    }
    return await this._defaultHarnessPromise;
  }

  expect(...args) {
    const fn = this.export('expect');
    return fn(...args);
  }

  fixture(...args) {
    const fn = this.export('fixture');
    return fn(...args);
  }

  mock(...args) {
    const value = this.export('mock');
    if (typeof value !== 'function') return value;
    return value(...args);
  }

  dsl() {
    const api = this.module();
    return Object.freeze(Object.fromEntries(DSL_EXPORTS.filter((name) => name in api).map((name) => [name, api[name]])));
  }

  prometheus() {
    return this.metrics.prometheus();
  }

  async close() {
    if (this.state === 'closed' || this.state === 'closing') return;
    this.state = 'closing';
    this._lifecycle.abort(new Error('RawNode Test provider is shutting down.'));
    this._gate.close();
    const errors = [];

    for (const operation of this._activeRuns.values()) {
      safeCall(() => operation.controller.abort(new Error('RawNode Test provider shutdown.')));
      safeCall(() => this._cancelRunner(operation.runner, new Error('RawNode Test provider shutdown.')));
    }

    try {
      await withTimeout(
        Promise.allSettled(Array.from(this._activeRuns.values()).map((operation) => operation.promise)),
        this.settings.provider.shutdownTimeoutMs,
        'Waiting for RawNode Test runs to stop',
      );
    } catch (error) {
      errors.push(error);
    }

    const harnesses = Array.from(this._harnesses).reverse();
    this._harnesses.clear();
    this._defaultHarnessPromise = null;
    for (const harness of harnesses) {
      try {
        await withTimeout(Promise.resolve(harness?.close?.()), this.settings.provider.shutdownTimeoutMs, 'Closing RawNode test harness');
      } catch (error) {
        errors.push(error);
      }
    }
    this.metrics.gauge('harnesses_open', 0);

    const runners = Array.from(this._runners).reverse();
    this._runnerPromise = null;
    for (const runner of runners) {
      try {
        await this._disposeRunner(runner);
      } catch (error) {
        errors.push(error);
      }
    }

    this.state = 'closed';
    this.metrics.gauge('runs_active', 0);
    this.metrics.gauge('runners_open', 0);
    this.metrics.increment('closes_total');
    if (errors.length) {
      throw new AggregateError(errors, 'RawNode Test provider shutdown completed with errors.');
    }
  }

  _runnerConfig(overrides = {}) {
    const config = deepMerge(this.settings.runner, overrides);
    config.rootDir = resolvePath(this.settings.rootDir, config.rootDir || this.settings.rootDir, this.settings.rootDir);
    assertAllowedPath(config.rootDir, this.settings.security, 'runner root');

    if (typeof config.outputDir === 'string') {
      const output = resolvePath(config.rootDir, config.outputDir, config.rootDir);
      assertAllowedPath(output, this.settings.security, 'test output directory');
      config.outputDir = output;
    }

    if (typeof config.cache?.directory === 'string') {
      const directory = resolvePath(config.rootDir, config.cache.directory, config.rootDir);
      assertAllowedPath(directory, this.settings.security, 'test cache directory');
      config.cache.directory = directory;
    }

    config.security = deepMerge(this.settings.runner.security, config.security || {});
    config.rawnode = deepMerge(config.rawnode || {}, {
      applicationBinding: this.settings.integration.applicationBinding,
    });
    return config;
  }

  _resolveColors() {
    if (!this.settings.integration.colors) return null;
    return safeResolve(this.app, this.settings.integration.colorsBinding, null);
  }

  _cancelRunner(runner, reason) {
    if (typeof runner?.abort === 'function') return runner.abort(reason);
    if (typeof runner?.cancel === 'function') return runner.cancel(reason);
    if (typeof runner?.terminate === 'function') return runner.terminate(reason);
    return undefined;
  }

  async _disposeRunner(runner) {
    if (!runner || !this._runners.has(runner)) return;
    this._runners.delete(runner);
    const close = runner.dispose || runner.close || runner.teardown || runner.tearDown;
    if (typeof close === 'function') {
      await withTimeout(
        Promise.resolve(close.call(runner)),
        this.settings.provider.shutdownTimeoutMs,
        'Disposing RawNode Test runner',
      );
    }
    this.metrics.gauge('runners_open', this._runners.size);
  }

  async _configFileCheck() {
    if (!this.settings.configFile) return { ok: true, configured: false };
    try {
      await access(this.settings.configFile);
      return { ok: true, configured: true, path: this.settings.configFile };
    } catch (error) {
      return { ok: false, configured: true, path: this.settings.configFile, error: safeError(error) };
    }
  }

  async _dispatch(name, payload) {
    if (!this.settings.provider.events) return undefined;
    return await dispatch(this.app, name, payload);
  }
}

function createDirectRunAdapter(api, config, colors, configFile) {
  return {
    async run(options = {}) {
      return await api.run({
        cwd: config.rootDir,
        config: configFile ? undefined : config,
        configFile,
        ...config,
        ...options,
        colorsInstance: colors,
      });
    },
    async list() {
      if (typeof api.list === 'function') return await api.list({ cwd: config.rootDir, config });
      throw new RawNodeTestProviderError('Direct RawNode Test API does not expose list().', { code: 'RNT_PROVIDER_LIST_UNAVAILABLE' });
    },
    async doctor() {
      return { ok: true, note: 'Direct run adapter is available.' };
    },
    async dispose() {},
  };
}

function collectRunOverrides(options) {
  const explicit = deepMerge(options.config || {}, options.overrides || {});
  const keys = [
    'coverage', 'snapshots', 'updateSnapshots', 'reporters', 'reporter', 'concurrency',
    'fileConcurrency', 'isolation', 'timeouts', 'retries', 'retryDelay', 'retryBackoff',
    'infrastructureRetries', 'bail', 'bailMode', 'seed', 'shard', 'filters',
    'strictNonBlocking', 'failOnRealNetwork', 'network', 'leaks', 'captureOutput',
    'maxOutputBytes', 'maxAttachmentBytes', 'allowNoTests',
  ];
  for (const key of keys) {
    if (options[key] !== undefined) explicit[key] = cloneValue(options[key]);
  }
  if (options.updateSnapshots === true) {
    explicit.snapshots = deepMerge(explicit.snapshots || {}, { update: true });
  }
  return explicit;
}

function normalizeRunFiles(files, rootDir, security) {
  if (files == null || files === false) return undefined;
  const list = normalizeList(files, []);
  const output = [];
  for (const file of list) {
    const absolute = resolvePath(rootDir, file, rootDir);
    assertAllowedPath(absolute, security, 'test file');
    output.push(absolute);
  }
  return output;
}

function assertAllowedPath(candidate, security, label) {
  if (!security.enforceRootContainment) return;
  if (security.allowedRoots.some((root) => isPathInside(candidate, root))) return;
  throw new RawNodeTestProviderError(`${label} is outside configured allowed roots.`, {
    code: 'RNT_PROVIDER_PATH_NOT_ALLOWED',
    status: 403,
    details: { label },
  });
}

function resultSummary(result) {
  return {
    runId: result?.runId || null,
    totalFiles: Number(result?.totalFiles || result?.files?.length || 0),
    completedFiles: Number(result?.completedFiles || result?.files?.length || 0),
    passed: Number(result?.passed || 0),
    failed: Number(result?.failed || 0),
    skipped: Number(result?.skipped || 0),
    todo: Number(result?.todo || 0),
    flaky: Number(result?.flaky || 0),
    infrastructureFailures: Number(result?.infrastructureFailures || 0),
    duration: Number(result?.duration || 0),
  };
}

function sensitiveEnvironmentSummary(allowlist = []) {
  const allowed = new Set(allowlist.map((name) => String(name)));
  let count = 0;
  for (const [key, value] of Object.entries(process.env)) {
    if (!value || allowed.has(key)) continue;
    if (SENSITIVE_ENV.test(key)) count++;
  }
  return { count };
}

function displaySpecifier(specifier) {
  if (String(specifier).startsWith('file:')) return '[local RawNode Test module]';
  return String(specifier);
}

/* -------------------------------------------------------------------------- */
/* Fluent compatibility facade                                                */
/* -------------------------------------------------------------------------- */

export class RawNodeTestingFacade {
  constructor(manager) {
    this.manager = manager;
  }

  ready() { return this.manager.ready(); }
  runner(options = null) { return options ? this.manager.createRunner(options) : this.manager; }
  application(options = {}) { return this.manager.createRunner(options); }
  run(options = {}) { return this.manager.run(options); }
  list(options = {}) { return this.manager.list(options); }
  related(files, options = {}) { return this.manager.related(files, options); }
  doctor(options = {}) { return this.manager.doctor(options); }
  health(options = {}) { return this.manager.health(options); }
  inspect(options = {}) { return this.manager.inspect(options); }
  metrics() { return this.manager.metrics.snapshot(); }
  prometheus() { return this.manager.prometheus(); }
  harness(options = {}) { return this.manager.harness(options); }
  createHarness(factory = null, options = {}) { return this.manager.createHarness(factory, options); }
  expect(...args) { return this.manager.expect(...args); }
  fixture(...args) { return this.manager.fixture(...args); }
  mock(...args) { return this.manager.mock(...args); }
  dsl() { return this.manager.dsl(); }
  module() { return this.manager.module(); }
  close() { return this.manager.close(); }
}

function createLazyExport(manager, name) {
  const callable = (...args) => {
    const value = manager.export(name);
    return typeof value === 'function' ? value(...args) : value;
  };
  return new Proxy(callable, {
    get(target, property, receiver) {
      if (property === 'ready') return () => manager.ready();
      if (property === Symbol.toStringTag) return `RawNodeTestLazyExport(${name})`;
      if (Reflect.has(target, property)) return Reflect.get(target, property, receiver);
      const value = manager.export(name);
      const member = value?.[property];
      return typeof member === 'function' ? member.bind(value) : member;
    },
    apply(_target, thisArg, args) {
      const value = manager.export(name);
      if (typeof value !== 'function') return value;
      return Reflect.apply(value, thisArg, args);
    },
  });
}

/* -------------------------------------------------------------------------- */
/* Console commands                                                           */
/* -------------------------------------------------------------------------- */

const COMMAND_VALUE_FLAGS = new Set([
  'file', 'files', 'tag', 'tags', 'exclude-tag', 'exclude-tags',
  'reporter', 'reporters', 'grep', 'concurrency', 'isolation',
  'timeout', 'timeout-ms', 'project', 'seed', 'shard', 'changed',
]);

class TestCommandBase {
  constructor(app) {
    this.app = app;
    this.signature = '';
    this.description = '';
    this.args = Object.create(null);
    this.flags = Object.create(null);
    this._jsonMode = false;
    this._quiet = false;
    this._verbose = false;
    this._startTime = 0n;
  }

  parse(inputArgs = []) {
    this.args = Object.create(null);
    this.flags = Object.create(null);
    const positionals = [];

    for (let index = 1; index < inputArgs.length; index++) {
      const token = inputArgs[index];
      if (typeof token !== 'string') continue;
      if (token.startsWith('--')) {
        const raw = token.slice(2);
        const equals = raw.indexOf('=');
        let name = equals === -1 ? raw : raw.slice(0, equals);
        let value = equals === -1 ? true : raw.slice(equals + 1);
        if (name.startsWith('no-')) {
          name = name.slice(3);
          value = false;
        } else if (
          equals === -1 &&
          COMMAND_VALUE_FLAGS.has(name) &&
          typeof inputArgs[index + 1] === 'string' &&
          !inputArgs[index + 1].startsWith('-')
        ) {
          value = inputArgs[++index];
        }
        if (Object.prototype.hasOwnProperty.call(this.flags, name)) {
          this.flags[name] = Array.isArray(this.flags[name]) ? [...this.flags[name], value] : [this.flags[name], value];
        } else {
          this.flags[name] = value;
        }
      } else if (token.startsWith('-') && token.length > 1) {
        for (const flag of token.slice(1)) this.flags[flag] = true;
      } else {
        positionals.push(token);
      }
    }

    const placeholders = Array.from(this.signature.matchAll(/\{([^}?]+)(\?)?\}/g));
    placeholders.forEach((match, index) => { this.args[match[1]] = positionals[index]; });
    return true;
  }

  argument(name, fallback = undefined) { return this.args[name] ?? fallback; }
  flag(name, fallback = undefined) { return this.flags[name] ?? fallback; }
  flagOn(name, fallback = false) { return parseBool(this.flag(name, fallback), fallback); }
  setVerbosity({ quiet = false, verbose = false } = {}) { this._quiet = quiet; this._verbose = verbose; }
  _startTimer() { this._startTime = process.hrtime.bigint(); }
  _doneTimer() {}
  line(message = '') { if (!this._quiet) process.stdout.write(`${message}\n`); }
  info(message) { this.line(`ℹ ${message}`); }
  success(message) { this.line(`✔ ${message}`); }
  warning(message) { this.line(`⚠ ${message}`); }
  error(message) { process.stderr.write(`✖ ${message}\n`); }
  manager() { return this.app.resolve('test.manager'); }
}

export class TestRunCommand extends TestCommandBase {
  constructor(app) {
    super(app);
    this.signature = 'test:run {filter?}';
    this.description = 'Run RawNode tests through the application-managed test runtime.';
    this.aliases = ['test'];
  }

  async handle() {
    const files = commandList(this.flag('file', this.flag('files', undefined)));
    const tags = commandList(this.flag('tag', this.flag('tags', undefined)));
    const excludeTags = commandList(this.flag('exclude-tag', this.flag('exclude-tags', undefined)));
    const reporters = commandList(this.flag('reporter', this.flag('reporters', undefined)));
    const filter = this.flag('grep', this.argument('filter', undefined));
    const config = Object.create(null);

    if (filter) config.filters = { grep: String(filter), tags, excludeTags };
    else if (tags.length || excludeTags.length) config.filters = { tags, excludeTags };
    if (reporters.length) config.reporters = reporters;
    if (this.flag('concurrency') !== undefined) config.concurrency = normalizeAutoInt(this.flag('concurrency'), 'auto', { min: 1, max: 1024 });
    if (this.flag('seed') !== undefined) config.seed = String(this.flag('seed'));
    if (this.flag('shard') !== undefined) config.shard = String(this.flag('shard'));
    if (this.flag('retries') !== undefined) config.retries = normalizeInt(this.flag('retries'), 0, { min: 0, max: 1000 });
    if (this.flag('bail') !== undefined) config.bail = this.flagOn('bail');
    if (this.flagOn('coverage', false)) config.coverage = { enabled: true };
    if (this.flagOn('update-snapshots', false)) config.snapshots = { update: true };
    if (this.flag('strict-non-blocking') !== undefined) config.strictNonBlocking = String(this.flag('strict-non-blocking'));

    const result = await this.manager().run({
      files: files.length ? files : undefined,
      config,
      fresh: this.flagOn('fresh', Object.keys(config).length > 0),
      timeoutMs: this.flag('timeout') !== undefined ? normalizeInt(this.flag('timeout'), 0, { min: 0 }) : undefined,
    });

    const summary = resultSummary(result);
    if (!this._jsonMode) {
      const status = summary.failed || summary.infrastructureFailures ? 'failed' : 'passed';
      this[status === 'passed' ? 'success' : 'error'](
        `RawNode Test ${status}: ${summary.passed} passed, ${summary.failed} failed, ` +
        `${summary.skipped} skipped, ${summary.flaky} flaky (${summary.totalFiles} files).`,
      );
    }
    if (summary.failed > 0 || summary.infrastructureFailures > 0) process.exitCode = 1;
    return result;
  }
}

export class TestCoverageCommand extends TestRunCommand {
  constructor(app) {
    super(app);
    this.signature = 'test:coverage {filter?}';
    this.description = 'Run RawNode tests with V8 coverage enabled.';
    this.aliases = [];
  }

  async handle() {
    this.flags.coverage = true;
    return await super.handle();
  }
}

export class TestSnapshotsCommand extends TestRunCommand {
  constructor(app) {
    super(app);
    this.signature = 'test:snapshots {filter?}';
    this.description = 'Run RawNode tests and update snapshots transactionally.';
    this.aliases = [];
  }

  async handle() {
    this.flags['update-snapshots'] = true;
    return await super.handle();
  }
}

export class TestListCommand extends TestCommandBase {
  constructor(app) {
    super(app);
    this.signature = 'test:list';
    this.description = 'List test files discovered by RawNode Test.';
  }

  async handle() {
    const files = await this.manager().list({ fresh: this.flagOn('fresh', false) });
    if (!this._jsonMode) files.forEach((file) => this.line(path.relative(process.cwd(), file)));
    return { count: files.length, files };
  }
}

export class TestRelatedCommand extends TestCommandBase {
  constructor(app) {
    super(app);
    this.signature = 'test:related {file}';
    this.description = 'List tests impacted by one or more changed source files.';
  }

  async handle() {
    const files = commandList(this.flag('file', this.argument('file', undefined)));
    if (!files.length) throw new RawNodeTestProviderError('test:related requires at least one file.', { code: 'RNT_PROVIDER_COMMAND_ARGUMENT' });
    const related = await this.manager().related(files);
    if (!this._jsonMode) related.forEach((file) => this.line(path.relative(process.cwd(), file)));
    return { changed: files, count: related.length, files: related };
  }
}

export class TestDoctorCommand extends TestCommandBase {
  constructor(app) {
    super(app);
    this.signature = 'test:doctor';
    this.description = 'Inspect RawNode Test configuration, module capabilities, health, and security posture.';
  }

  async handle() {
    const report = await this.manager().doctor({
      deep: this.flagOn('deep', false),
      load: !this.flagOn('no-load', false),
    });
    if (!this._jsonMode) {
      this[report.ok ? 'success' : 'error'](`RawNode Test doctor: ${report.ok ? 'healthy' : 'degraded'}.`);
      for (const [name, check] of Object.entries(report.checks)) {
        this.line(`  ${check?.ok === false ? '✖' : '✔'} ${name}`);
      }
    }
    if (!report.ok) process.exitCode = 1;
    return report;
  }
}

export class TestInspectCommand extends TestCommandBase {
  constructor(app) {
    super(app);
    this.signature = 'test:inspect';
    this.description = 'Show the managed RawNode Test runtime, runners, active runs, and capabilities.';
  }

  async handle() {
    const result = await this.manager().inspect({ deep: this.flagOn('deep', false) });
    if (!this._jsonMode) this.line(JSON.stringify(result, null, 2));
    return result;
  }
}

export class TestMetricsCommand extends TestCommandBase {
  constructor(app) {
    super(app);
    this.signature = 'test:metrics';
    this.description = 'Show RawNode Test provider metrics or Prometheus text.';
  }

  async handle() {
    if (this.flagOn('prometheus', false)) {
      const text = this.manager().prometheus();
      if (!this._jsonMode) process.stdout.write(text);
      return { format: 'prometheus', text };
    }
    const metrics = this.manager().metrics.snapshot();
    if (!this._jsonMode) this.line(JSON.stringify(metrics, null, 2));
    return metrics;
  }
}

function commandList(value) {
  if (value == null || value === false) return [];
  const list = Array.isArray(value) ? value.flatMap((item) => String(item).split(',')) : String(value).split(',');
  return Array.from(new Set(list.map((item) => item.trim()).filter(Boolean)));
}

const COMMANDS = Object.freeze([
  ['command.test.run', TestRunCommand],
  ['command.test.coverage', TestCoverageCommand],
  ['command.test.snapshots', TestSnapshotsCommand],
  ['command.test.list', TestListCommand],
  ['command.test.related', TestRelatedCommand],
  ['command.test.doctor', TestDoctorCommand],
  ['command.test.inspect', TestInspectCommand],
  ['command.test.metrics', TestMetricsCommand],
]);

/* -------------------------------------------------------------------------- */
/* Service provider                                                           */
/* -------------------------------------------------------------------------- */

export class TestServiceProvider {
  static dependencies = ['app'];
  static priority = 90;
  static deferred = false;
  static provides = [
    'test', 'tests', 'testing', 'test.provider', 'test.manager', 'test.runner',
    'test.config', 'test.settings', 'test.module', 'test.exports', 'test.capabilities',
    'test.application', 'test.application.factory', 'test.harness', 'test.harness.factory',
    'test.metrics', 'test.health', 'test.inspect', 'test.doctor', 'test.prometheus',
    'test.expect', 'test.assert', 'test.mock', 'test.fixture', 'test.dsl', 'test.commands',
    ...PRIMITIVE_EXPORTS.map((name) => `test.primitive.${name}`),
    ...COMMANDS.map(([key]) => key),
  ];

  constructor(app) {
    this.app = app;
    this.configuration = null;
    this.metrics = null;
    this.manager = null;
    this.facade = null;
    this._booted = false;
    this._appDescriptors = new Map();
    this._globalDescriptors = new Map();
  }

  register() {
    const normalized = normalizeSettings(this.app);
    this.configuration = new TestProviderConfiguration(normalized.settings, { warnings: normalized.warnings });
    this.metrics = new TestProviderMetrics(this.configuration.value.metrics);
    this.manager = new RawNodeTestManager(this.app, this.configuration, this.metrics);
    this.facade = new RawNodeTestingFacade(this.manager);

    bindInstance(this.app, 'test.provider', this);
    bindInstance(this.app, 'test.config', this.configuration);
    bindInstance(this.app, 'test.settings', this.configuration.value);
    bindInstance(this.app, 'test.metrics', this.metrics);
    bindInstance(this.app, 'test.manager', this.manager);
    bindInstance(this.app, 'test.runner', this.manager);
    bindInstance(this.app, 'test', this.facade);
    bindInstance(this.app, 'tests', this.facade);
    bindInstance(this.app, 'testing', this.facade);

    bindSingleton(this.app, 'test.module', () => ({
      ready: () => this.manager.ready(),
      get: (name) => this.manager.export(name),
      current: () => this.manager.module(),
      capabilities: () => this.manager.capabilities,
      version: () => this.manager.version,
    }));
    bindSingleton(this.app, 'test.exports', () => this.app.resolve('test.module'));
    bindSingleton(this.app, 'test.capabilities', () => () => this.manager.capabilities);
    bindSingleton(this.app, 'test.application', () => (options = {}) => this.manager.createRunner(options));
    bindSingleton(this.app, 'test.application.factory', () => (options = {}) => this.manager.createRunner(options));
    bindSingleton(this.app, 'test.harness', () => (options = {}) => this.manager.harness(options));
    bindSingleton(this.app, 'test.harness.factory', () => (factory = null, options = {}) => this.manager.createHarness(factory, options));
    bindSingleton(this.app, 'test.health', () => (options = {}) => this.manager.health(options));
    bindSingleton(this.app, 'test.inspect', () => (options = {}) => this.manager.inspect(options));
    bindSingleton(this.app, 'test.doctor', () => (options = {}) => this.manager.doctor(options));
    bindSingleton(this.app, 'test.prometheus', () => () => this.manager.prometheus());
    bindSingleton(this.app, 'test.dsl', () => () => this.manager.dsl());

    bindInstance(this.app, 'test.expect', createLazyExport(this.manager, 'expect'));
    bindInstance(this.app, 'test.assert', createLazyExport(this.manager, 'assert'));
    bindInstance(this.app, 'test.mock', createLazyExport(this.manager, 'mock'));
    bindInstance(this.app, 'test.fixture', createLazyExport(this.manager, 'fixture'));

    for (const name of PRIMITIVE_EXPORTS) {
      bindSingleton(this.app, `test.primitive.${name}`, () => this.manager.export(name));
    }

    alias(this.app, 'testing.manager', 'test.manager');
    alias(this.app, 'testing.runner', 'test.runner');
    alias(this.app, 'rawnode.test', 'test');

    tag(this.app, 'test', 'testing', 'rawnode', 'developer-tools');
    tag(this.app, 'test.manager', 'testing', 'runtime', 'observability');
    tag(this.app, 'test.metrics', 'testing', 'observability');
    tag(this.app, 'test.harness.factory', 'testing', 'fixtures', 'rawnode');

    if (this.configuration.get('provider.registerCommands', true)) this._registerCommands();
    if (this.configuration.get('provider.registerAppHelpers', true)) this._installAppHelpers();
  }

  async boot() {
    if (this._booted) return;
    this._booted = true;
    const settings = this.configuration.value;
    const logger = resolveLogger(this.app);

    await dispatch(this.app, 'test:provider:booting', {
      enabled: settings.enabled,
      environment: settings.environment,
      eager: settings.provider.eager,
    });

    if (!settings.enabled) {
      if (settings.provider.bootSummary) log(logger, 'info', '[TestServiceProvider] disabled by configuration.');
      await dispatch(this.app, 'test:provider:disabled', { environment: settings.environment });
      return;
    }

    if (this.manager.isProductionBlocked()) {
      log(logger, 'warn', '[TestServiceProvider] execution is blocked in production; set TEST_ALLOW_PRODUCTION=true only in controlled environments.');
      await dispatch(this.app, 'test:provider:blocked', { environment: settings.environment });
      return;
    }

    try {
      if (settings.provider.eager) await this.manager.ready();
      if (settings.provider.exposeGlobal || settings.provider.exposeDslGlobals) await this._installGlobals();
      this._registerWithConsole();

      let health = null;
      if (settings.health.runOnBoot) {
        health = await this.manager.doctor({ deep: settings.health.deepOnBoot, load: true });
        if (!health.ok && settings.health.failOnUnhealthy) {
          throw new RawNodeTestProviderError('RawNode Test health check failed during boot.', {
            code: 'RNT_PROVIDER_UNHEALTHY',
            details: health,
          });
        }
      }

      if (settings.provider.bootSummary) {
        const mode = this.manager.isReady() ? `ready v${this.manager.version}` : 'lazy';
        log(logger, 'info', `[TestServiceProvider] ${mode} (root=${settings.rootDir}, concurrency=${settings.runner.concurrency}, isolation=${settings.runner.isolation}).`);
      }

      await dispatch(this.app, 'test:provider:ready', {
        state: this.manager.state,
        version: this.manager.version,
        capabilities: this.manager.capabilities,
        health,
      });
    } catch (error) {
      this.metrics.increment('provider_boot_failures_total');
      log(logger, settings.provider.failFast ? 'error' : 'warn', '[TestServiceProvider] boot failed:', error?.message || error);
      await dispatch(this.app, 'test:provider:failed', { error: safeError(error) });
      if (settings.provider.failFast) throw error;
    }
  }

  async teardown() {
    const logger = resolveLogger(this.app);
    const settings = this.configuration?.value || defaultSettings(this.app);
    const errors = [];

    await dispatch(this.app, 'test:provider:tearing-down', {
      state: this.manager?.state,
      activeRuns: this.manager?._activeRuns?.size || 0,
    });

    try {
      await withTimeout(
        Promise.resolve(this.manager?.close?.()),
        settings.provider.shutdownTimeoutMs,
        'RawNode Test provider shutdown',
      );
    } catch (error) {
      errors.push(error);
      log(logger, 'warn', '[TestServiceProvider] runtime shutdown failed:', error?.message || error);
    }

    this._restoreGlobals();
    this._restoreAppHelpers();
    this._booted = false;

    await dispatch(this.app, 'test:provider:closed', {
      errors: errors.map(safeError),
    });

    if (errors.length && settings.provider.failFast) {
      throw new AggregateError(errors, 'TestServiceProvider teardown failed.');
    }
  }

  _registerCommands() {
    for (const [key, CommandClass] of COMMANDS) {
      bindSingleton(this.app, key, () => new CommandClass(this.app));
      tag(this.app, key, COMMAND_TAG, 'command', 'testing.command');
    }
    bindSingleton(this.app, 'test.commands', () => COMMANDS.map(([key]) => this.app.resolve(key)));
  }

  _registerWithConsole() {
    if (!this.configuration.get('provider.registerCommands', true)) return;
    const registry = safeResolve(this.app, 'console.registry', null) || safeResolve(this.app, 'command.registry', null);
    if (!registry) return;
    for (const [key, CommandClass] of COMMANDS) {
      const probe = new CommandClass(this.app);
      safeCall(() => registry.addBinding(key, {
        signature: probe.signature,
        description: probe.description,
        aliases: probe.aliases || [],
        namespace: 'test',
      }));
    }
  }

  _installAppHelpers() {
    const helpers = {
      test: () => this.facade,
      tests: () => this.facade,
      testRunner: () => this.manager,
      runTests: (options = {}) => this.manager.run(options),
      testHarness: (options = {}) => this.manager.harness(options),
      createTestHarness: (factory = null, options = {}) => this.manager.createHarness(factory, options),
      testDoctor: (options = {}) => this.manager.doctor(options),
    };

    for (const [name, value] of Object.entries(helpers)) {
      if (typeof this.app[name] === 'function') continue;
      this._appDescriptors.set(name, Object.getOwnPropertyDescriptor(this.app, name));
      Object.defineProperty(this.app, name, {
        configurable: true,
        enumerable: false,
        writable: false,
        value,
      });
    }
  }

  async _installGlobals() {
    const settings = this.configuration.value;
    await this.manager.ready();

    if (settings.provider.exposeGlobal) {
      this._defineGlobal('rawnodeTest', this.facade, settings.provider.overwriteGlobals);
    }

    if (settings.provider.exposeDslGlobals) {
      const api = this.manager.module();
      for (const name of DSL_EXPORTS) {
        if (!(name in api)) continue;
        this._defineGlobal(name, api[name], settings.provider.overwriteGlobals);
      }
    }
  }

  _defineGlobal(name, value, overwrite) {
    if (!overwrite && Object.prototype.hasOwnProperty.call(globalThis, name)) return;
    if (!this._globalDescriptors.has(name)) this._globalDescriptors.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, {
      configurable: true,
      enumerable: false,
      writable: false,
      value,
    });
  }

  _restoreGlobals() {
    for (const [name, descriptor] of this._globalDescriptors) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
    this._globalDescriptors.clear();
  }

  _restoreAppHelpers() {
    for (const [name, descriptor] of this._appDescriptors) {
      if (descriptor) Object.defineProperty(this.app, name, descriptor);
      else delete this.app[name];
    }
    this._appDescriptors.clear();
  }
}

/** Backward-compatible name used by the rawnode-test package integration. */
export class RawNodeTestServiceProvider extends TestServiceProvider {}

export default TestServiceProvider;

'use strict';

// src/foundation/providers/ValidatorServiceProvider.js
// RawNode Validator enterprise framework integration.
//
// Compatibility contract:
// - `app.resolve('validator')` still returns the legacy SchemaValidator constructor.
// - `app.resolve('validator.schema')` and `validator.primitive` remain constructor bindings.
// - Enterprise services are additive under `validator.*`.
// - No synchronous filesystem work occurs during register(), boot(), or request validation.

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';

import { allowsBackgroundAutoStart } from '../lifecycle/InvocationContext.js';

// A default import works with both RawNode Validator's CJS compatibility entry
// and its ESM entry. Avoid named imports here so the framework remains compatible
// while the package alias migrates from index.js to index.mjs.
import validatorApi from '#validator';

const {
  Validator,
  SchemaValidator,
  EmailDomainValidator,
  ValidatorManager,
  ValidatorConfiguration,
  RawMongoValidationAdapter,
  Rule,
  Schema,
  RuleRegistry,
  SchemaCompiler,
  ValidationEngine,
  ValidationContext,
  ValidationResult,
  ValidationIssue,
  ErrorBag,
  FormRequest,
  ValidationException,
  ValidatorMetrics,
  ValidatorHealth,
  MessageRegistry,
  ValidationWorkerPool,
  ValidationDatabaseAdapter,
  createValidator,
  createValidationMiddleware,
  attachValidationHelpers,
  sendValidationError,
  createMessageValidationMiddleware,
  createWebSocketValidationMiddleware,
  createTcpValidationMiddleware,
  createUdpValidationMiddleware,
  CompatibilityProbe,
  installValidatorEnterpriseServices,
} = validatorApi || {};

/* -------------------------------------------------------------------------- */
/* Constants                                                                  */
/* -------------------------------------------------------------------------- */

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enable', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disable', 'disabled']);
const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const PROFILES = new Set(['legacy', 'strict', 'enterprise', 'production']);
const UNKNOWN_KEY_POLICIES = new Set(['preserve', 'strip', 'error', 'passthrough']);
const BAIL_POLICIES = new Set([false, true, 'field', 'global']);
const COMMAND_TAG = 'console.command';
const PROVIDER_VERSION = 1;

const REQUIRED_EXPORTS = Object.freeze({
  Validator,
  SchemaValidator,
  EmailDomainValidator,
  ValidatorManager,
  ValidatorConfiguration,
  RawMongoValidationAdapter,
  Rule,
  Schema,
  FormRequest,
  createValidationMiddleware,
  installValidatorEnterpriseServices,
});

const COMMAND_KEYS = Object.freeze([
  'command.validator.doctor',
  'command.validator.rules',
  'command.validator.explain',
  'command.validator.check-schema',
  'command.validator.health',
  'command.validator.metrics',
  'command.validator.cache.clear',
  'command.validator.warm',
  'command.validator.bench',
]);

const MANAGER_OPTION_KEYS = Object.freeze([
  'profile',
  'bail',
  'unknownKeys',
  'mutateInput',
  'cloneInput',
  'sanitize',
  'coercion',
  'strictSchema',
  'asyncPolicy',
  'limits',
  'observability',
  'security',
  'worker',
]);

/* -------------------------------------------------------------------------- */
/* Errors                                                                     */
/* -------------------------------------------------------------------------- */

export class ValidatorProviderError extends Error {
  constructor(message, options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = 'ValidatorProviderError';
    this.code = options.code || 'VALIDATOR_PROVIDER_ERROR';
    this.status = options.status || 500;
    this.details = options.details || null;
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
    const output = [];
    seen.set(value, output);
    for (const item of value) output.push(cloneValue(item, seen));
    return output;
  }

  if (!isPlainObject(value)) return value;

  const output = Object.create(null);
  seen.set(value, output);
  for (const [key, item] of Object.entries(value)) {
    if (BLOCKED_KEYS.has(key)) continue;
    output[key] = cloneValue(item, seen);
  }
  return output;
}

function deepMerge(...sources) {
  const output = Object.create(null);

  for (const source of sources) {
    if (!isPlainObject(source)) continue;

    for (const [key, value] of Object.entries(source)) {
      if (BLOCKED_KEYS.has(key) || value === undefined) continue;

      if (isPlainObject(value) && isPlainObject(output[key])) {
        output[key] = deepMerge(output[key], value);
      } else if (isPlainObject(value)) {
        output[key] = deepMerge(value);
      } else if (Array.isArray(value)) {
        output[key] = value.map((item) => cloneValue(item));
      } else {
        output[key] = value;
      }
    }
  }

  return output;
}

function deepGet(object, key, fallback = undefined) {
  if (!object || typeof key !== 'string' || key === '') return fallback;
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

function setPath(object, key, value) {
  if (value === undefined || !object || typeof key !== 'string') return object;
  const parts = key.split('.').filter((part) => part && !BLOCKED_KEYS.has(part));
  if (!parts.length) return object;

  let current = object;
  for (let index = 0; index < parts.length - 1; index++) {
    const part = parts[index];
    if (!isPlainObject(current[part])) current[part] = Object.create(null);
    current = current[part];
  }
  current[parts.at(-1)] = value;
  return object;
}

function pick(source, keys) {
  const output = Object.create(null);
  for (const key of keys) {
    if (source?.[key] !== undefined) output[key] = cloneValue(source[key]);
  }
  return output;
}

function publicValue(value, seen = new WeakSet()) {
  if (typeof value === 'function') return `[Function ${value.name || 'anonymous'}]`;
  if (value == null || typeof value !== 'object') return value;
  if (seen.has(value)) return '[Circular]';
  seen.add(value);

  if (Array.isArray(value)) return value.map((item) => publicValue(item, seen));
  if (!isPlainObject(value)) return `[${value.constructor?.name || 'Object'}]`;

  const output = Object.create(null);
  for (const [key, item] of Object.entries(value)) {
    if (BLOCKED_KEYS.has(key)) continue;
    if (/(?:secret|password|passwd|token|api[_-]?key|private[_-]?key|credential)/i.test(key)) {
      output[key] = item == null || item === '' ? item : '[redacted]';
    } else if (key === 'adapters' || key === 'networkAdapters') {
      output[key] = '[configured adapters]';
    } else {
      output[key] = publicValue(item, seen);
    }
  }
  return output;
}

function safeError(error) {
  if (!error) return null;
  return {
    name: error.name || 'Error',
    code: error.code || undefined,
    message: error.message || String(error),
    status: error.status || undefined,
  };
}

/* -------------------------------------------------------------------------- */
/* Environment parsing                                                        */
/* -------------------------------------------------------------------------- */

function appEnvironment() {
  return String(process.env.APP_ENV || process.env.NODE_ENV || 'development').trim().toLowerCase();
}

function envString(name, fallback = undefined) {
  const value = process.env[name];
  if (value == null) return fallback;
  const string = String(value).trim();
  return string === '' ? fallback : string;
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

function envBool(name, fallback = undefined) {
  const value = envString(name, undefined);
  return value === undefined ? fallback : parseBool(value, fallback);
}

function envInt(name, fallback = undefined, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  const raw = envString(name, undefined);
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.trunc(value)));
}

function envList(name, fallback = undefined) {
  const value = envString(name, undefined);
  if (value === undefined) return fallback;
  return value.split(',').map((item) => item.trim()).filter(Boolean);
}

function normalizeBail(value, fallback = false) {
  if (value === undefined || value === null || value === '') return fallback;
  if (value === true || value === false) return value;
  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  if (normalized === 'field' || normalized === 'global') return normalized;
  return fallback;
}

/* -------------------------------------------------------------------------- */
/* Application/container helpers                                              */
/* -------------------------------------------------------------------------- */

function containerOf(app) {
  return app?.container || app?._container || app?.ioc || app;
}

function safeHas(app, key) {
  const container = containerOf(app);
  try {
    if (typeof container?.has === 'function') return container.has(key);
  } catch {
    return false;
  }
  return false;
}

function safeResolve(app, key, fallback = null) {
  try {
    if (key !== 'app' && key !== 'config' && typeof containerOf(app)?.has === 'function' && !safeHas(app, key)) {
      return fallback;
    }
    const value = typeof app?.resolve === 'function'
      ? app.resolve(key)
      : containerOf(app)?.resolve?.(key);
    return value === undefined ? fallback : value;
  } catch {
    return fallback;
  }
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

function bindSingleton(app, key, factory) {
  if (typeof app?.singleton === 'function') return app.singleton(key, factory);
  if (typeof containerOf(app)?.singleton === 'function') return containerOf(app).singleton(key, factory);
  if (typeof app?.bind === 'function') return app.bind(key, factory, 'singleton');
  throw new ValidatorProviderError(`Application container cannot bind singleton [${key}].`, {
    code: 'VALIDATOR_CONTAINER_UNSUPPORTED',
    details: { key },
  });
}

function bindTransient(app, key, factory) {
  if (typeof app?.bind === 'function') return app.bind(key, factory, 'transient');
  if (typeof containerOf(app)?.transient === 'function') return containerOf(app).transient(key, factory);
  if (typeof containerOf(app)?.bind === 'function') return containerOf(app).bind(key, factory, 'transient');
  throw new ValidatorProviderError(`Application container cannot bind transient service [${key}].`, {
    code: 'VALIDATOR_CONTAINER_UNSUPPORTED',
    details: { key },
  });
}

function bindInstance(app, key, value) {
  if (typeof app?.instance === 'function') return app.instance(key, value);
  if (typeof containerOf(app)?.instance === 'function') return containerOf(app).instance(key, value);
  return bindSingleton(app, key, () => value);
}

function alias(app, aliasKey, targetKey) {
  try {
    containerOf(app)?.alias?.(aliasKey, targetKey);
  } catch {
    // Aliases are an optional container capability.
  }
}

function tag(app, key, ...tags) {
  try {
    containerOf(app)?.tag?.(key, ...tags);
  } catch {
    // Tags are an optional container capability.
  }
}

function defineAppHelper(app, name, value) {
  if (!app || typeof app[name] === 'function') return false;
  Object.defineProperty(app, name, {
    configurable: true,
    enumerable: false,
    writable: false,
    value,
  });
  return true;
}

async function dispatch(app, eventName, payload = {}, policy = 'isolate') {
  const events = safeResolve(app, 'events', null);
  if (!events) return undefined;

  try {
    if (typeof events.dispatch === 'function') return await events.dispatch(eventName, payload);
    if (typeof events.emit === 'function') return events.emit(eventName, payload);
  } catch (error) {
    if (policy === 'propagate') throw error;
  }
  return undefined;
}

function withTimeout(task, timeoutMs, label) {
  const ms = Number(timeoutMs);
  if (!Number.isFinite(ms) || ms <= 0) return Promise.resolve(task);

  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new ValidatorProviderError(`${label} timed out after ${ms}ms.`, {
        code: 'VALIDATOR_PROVIDER_TIMEOUT',
        details: { label, timeoutMs: ms },
      }));
    }, ms);
    timer.unref?.();

    Promise.resolve(task).then(
      (value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/* -------------------------------------------------------------------------- */
/* Configuration                                                              */
/* -------------------------------------------------------------------------- */

function emailDefaults(profile) {
  return {
    profile,
    mode: 'deliverability',
    deadlineMs: 15_000,
    eager: false,
    dns: {
      cacheTtlSec: 300,
      cacheMaxItems: 10_000,
      useDnssec: true,
      trustedOnly: false,
      geoDistributed: true,
      resolvers: ['1.1.1.1', '8.8.8.8'],
      dohUrl: 'https://cloudflare-dns.com/dns-query',
      maxResponseBytes: 256 * 1024,
      timeoutMs: 3_000,
      txt: { timeoutMs: 3_000, maxRetries: 2, retryDelayMs: 500 },
    },
    smtp: {
      enabled: true,
      ports: [25, 587],
      timeoutMs: 7_000,
      heloName: 'rawnode.local',
      allowRcptProbe: false,
      useTlsProbe: false,
      tlsPort: 465,
      tlsTimeout: 7_000,
      rejectUnauthorized: profile === 'enterprise',
      maxGreylistRetries: 2,
      greylistBackoffMs: 1_000,
    },
    concurrency: { maxSockets: 10, maxQueued: 1_000, closeTimeoutMs: 2_000 },
    blacklist: { enabled: true, autoRefresh: false, refreshIntervalMs: 60 * 60 * 1_000 },
    circuitBreaker: { threshold: 5, blackoutMs: 10 * 60_000 },
    privacy: { redactEvents: profile === 'enterprise' },
    network: { allowHost: null },
    events: { forward: true },
  };
}

function providerDefaults(environment, profile) {
  const production = environment === 'production';
  return {
    enabled: true,
    failFast: production,
    registerCommands: true,
    registerAppHelpers: true,
    registerDiagnosticsRoutes: false,
    eagerManager: true,
    eagerEmail: false,
    freezeRegistry: production,
    runHealthCheckOnBoot: true,
    runCompatibilityCheckOnBoot: production,
    warnLegacyInProduction: true,
    logReady: true,
    eventErrorPolicy: 'isolate',
    shutdownTimeoutMs: 5_000,
    profile,
  };
}

function baseSettings(environment, profile) {
  const managerDefaults = typeof ValidatorConfiguration?.defaults === 'function'
    ? ValidatorConfiguration.defaults(profile)
    : {
        profile,
        bail: false,
        unknownKeys: profile === 'legacy' ? 'preserve' : 'strip',
        coercion: false,
        strictSchema: profile !== 'legacy',
        limits: {},
        security: {},
        sanitize: {},
        observability: { enabled: profile === 'enterprise', emitEvents: profile === 'enterprise', redact: true },
        worker: { enabled: false },
      };

  return {
    manager: managerDefaults,
    compilerCacheMax: 1_000,
    metrics: {
      enabled: managerDefaults.observability?.enabled === true,
      prefix: 'rawnode_validator',
      historyLimit: 256,
    },
    localization: {
      fallbackLocale: 'en',
      locales: {},
      attributes: {},
    },
    provider: providerDefaults(environment, profile),
    database: {
      enabled: true,
      required: false,
      binding: null,
      candidates: ['db', 'mongo.db', 'mongo', 'rawmongo'],
      adapterBinding: null,
      // Provider-created adapters are always owned. This flag only applies to
      // an externally supplied adapterBinding and defaults to shared.
      owned: false,
      tenantKey: 'tenant_id',
      teamKey: 'team_id',
      softDeleteKey: 'deleted_at',
    },
    email: emailDefaults(profile),
    extensions: {
      duplicate: 'reject',
      rules: [],
      messages: {},
    },
    warmup: {
      enabled: false,
      schemas: [],
      failFast: environment === 'production',
      maxSchemas: 1_000,
    },
    diagnostics: {
      includeMetrics: true,
      routes: {
        enabled: false,
        healthPath: '/health/validator',
        metricsPath: '/metrics/validator',
      },
    },
  };
}

function applyEnvironment(settings) {
  const manager = settings.manager;
  const provider = settings.provider;

  manager.profile = envString('VALIDATOR_PROFILE', manager.profile).toLowerCase();
  provider.profile = manager.profile;
  manager.bail = normalizeBail(envString('VALIDATOR_BAIL', undefined), manager.bail);
  manager.unknownKeys = envString('VALIDATOR_UNKNOWN_KEYS', manager.unknownKeys);
  manager.coercion = envBool('VALIDATOR_COERCION', manager.coercion);
  manager.strictSchema = envBool('VALIDATOR_STRICT_SCHEMA', manager.strictSchema);
  manager.mutateInput = envBool('VALIDATOR_MUTATE_INPUT', manager.mutateInput);
  manager.cloneInput = envBool('VALIDATOR_CLONE_INPUT', manager.cloneInput);
  manager.asyncPolicy = envString('VALIDATOR_ASYNC_POLICY', manager.asyncPolicy);

  setPath(manager, 'limits.maxDepth', envInt('VALIDATOR_MAX_DEPTH', deepGet(manager, 'limits.maxDepth')));
  setPath(manager, 'limits.maxKeys', envInt('VALIDATOR_MAX_KEYS', deepGet(manager, 'limits.maxKeys')));
  setPath(manager, 'limits.maxArrayItems', envInt('VALIDATOR_MAX_ARRAY_ITEMS', deepGet(manager, 'limits.maxArrayItems')));
  setPath(manager, 'limits.maxStringBytes', envInt('VALIDATOR_MAX_STRING_BYTES', deepGet(manager, 'limits.maxStringBytes')));
  setPath(manager, 'limits.maxInputBytes', envInt('VALIDATOR_MAX_INPUT_BYTES', deepGet(manager, 'limits.maxInputBytes')));
  setPath(manager, 'limits.maxErrors', envInt('VALIDATOR_MAX_ERRORS', deepGet(manager, 'limits.maxErrors')));
  setPath(manager, 'limits.maxRuleExecutions', envInt('VALIDATOR_MAX_RULE_EXECUTIONS', deepGet(manager, 'limits.maxRuleExecutions')));
  setPath(manager, 'limits.maxAsyncConcurrency', envInt('VALIDATOR_ASYNC_CONCURRENCY', deepGet(manager, 'limits.maxAsyncConcurrency')));
  setPath(manager, 'limits.maxQueuedAsyncRules', envInt('VALIDATOR_MAX_QUEUED_ASYNC_RULES', deepGet(manager, 'limits.maxQueuedAsyncRules')));
  setPath(manager, 'limits.deadlineMs', envInt('VALIDATOR_DEADLINE_MS', deepGet(manager, 'limits.deadlineMs')));
  setPath(manager, 'limits.cooperativeBudgetMs', envInt('VALIDATOR_BUDGET_MS', deepGet(manager, 'limits.cooperativeBudgetMs')));
  setPath(manager, 'limits.cooperativeMaxPerSlice', envInt('VALIDATOR_MAX_PER_SLICE', deepGet(manager, 'limits.cooperativeMaxPerSlice')));

  setPath(manager, 'security.blockedKeyPolicy', envString('VALIDATOR_BLOCKED_KEY_POLICY', deepGet(manager, 'security.blockedKeyPolicy')));
  setPath(manager, 'security.getterPolicy', envString('VALIDATOR_GETTER_POLICY', deepGet(manager, 'security.getterPolicy')));
  setPath(manager, 'security.cyclePolicy', envString('VALIDATOR_CYCLE_POLICY', deepGet(manager, 'security.cyclePolicy')));
  setPath(manager, 'security.unicode', envString('VALIDATOR_UNICODE_POLICY', deepGet(manager, 'security.unicode')));

  setPath(manager, 'sanitize.enabled', envBool('VALIDATOR_SANITIZE', deepGet(manager, 'sanitize.enabled')));
  setPath(manager, 'sanitize.trim', envBool('VALIDATOR_SANITIZE_TRIM', deepGet(manager, 'sanitize.trim')));
  setPath(manager, 'sanitize.htmlEscape', envBool('VALIDATOR_SANITIZE_HTML', deepGet(manager, 'sanitize.htmlEscape')));

  setPath(manager, 'observability.enabled', envBool('VALIDATOR_METRICS', deepGet(manager, 'observability.enabled')));
  setPath(manager, 'observability.emitEvents', envBool('VALIDATOR_EVENTS', deepGet(manager, 'observability.emitEvents')));
  setPath(manager, 'observability.slowMs', envInt('VALIDATOR_SLOW_MS', deepGet(manager, 'observability.slowMs')));
  setPath(manager, 'observability.redact', envBool('VALIDATOR_REDACT', deepGet(manager, 'observability.redact')));

  setPath(manager, 'worker.enabled', envBool('VALIDATOR_WORKERS', deepGet(manager, 'worker.enabled')));
  setPath(manager, 'worker.size', envInt('VALIDATOR_WORKER_SIZE', deepGet(manager, 'worker.size')));
  setPath(manager, 'worker.maxQueued', envInt('VALIDATOR_WORKER_MAX_QUEUED', deepGet(manager, 'worker.maxQueued')));
  setPath(manager, 'worker.timeoutMs', envInt('VALIDATOR_WORKER_TIMEOUT_MS', deepGet(manager, 'worker.timeoutMs')));
  setPath(manager, 'worker.closeTimeoutMs', envInt('VALIDATOR_WORKER_CLOSE_TIMEOUT_MS', deepGet(manager, 'worker.closeTimeoutMs')));

  settings.compilerCacheMax = envInt('VALIDATOR_COMPILER_CACHE_MAX', settings.compilerCacheMax, { min: 16 });
  settings.metrics.enabled = envBool('VALIDATOR_METRICS', settings.metrics.enabled);
  settings.metrics.prefix = envString('VALIDATOR_METRICS_PREFIX', settings.metrics.prefix);
  settings.metrics.historyLimit = envInt('VALIDATOR_METRICS_HISTORY', settings.metrics.historyLimit);

  provider.enabled = envBool('VALIDATOR_ENABLED', provider.enabled);
  provider.failFast = envBool('VALIDATOR_FAIL_FAST', provider.failFast);
  provider.registerCommands = envBool('VALIDATOR_REGISTER_COMMANDS', provider.registerCommands);
  provider.registerAppHelpers = envBool('VALIDATOR_APP_HELPERS', provider.registerAppHelpers);
  provider.eagerManager = envBool('VALIDATOR_EAGER_MANAGER', provider.eagerManager);
  provider.eagerEmail = envBool('VALIDATOR_EAGER_EMAIL', provider.eagerEmail);
  provider.freezeRegistry = envBool('VALIDATOR_FREEZE_REGISTRY', provider.freezeRegistry);
  provider.runHealthCheckOnBoot = envBool('VALIDATOR_HEALTH_ON_BOOT', provider.runHealthCheckOnBoot);
  provider.runCompatibilityCheckOnBoot = envBool('VALIDATOR_COMPATIBILITY_ON_BOOT', provider.runCompatibilityCheckOnBoot);
  provider.logReady = envBool('VALIDATOR_LOG_READY', provider.logReady);
  provider.shutdownTimeoutMs = envInt('VALIDATOR_SHUTDOWN_TIMEOUT_MS', provider.shutdownTimeoutMs, { min: 1 });

  settings.database.enabled = envBool('VALIDATOR_DATABASE', settings.database.enabled);
  settings.database.required = envBool('VALIDATOR_DATABASE_REQUIRED', settings.database.required);
  settings.database.binding = envString('VALIDATOR_DATABASE_BINDING', settings.database.binding);
  settings.database.adapterBinding = envString('VALIDATOR_DATABASE_ADAPTER_BINDING', settings.database.adapterBinding);
  settings.database.tenantKey = envString('VALIDATOR_TENANT_KEY', settings.database.tenantKey);
  settings.database.teamKey = envString('VALIDATOR_TEAM_KEY', settings.database.teamKey);
  settings.database.softDeleteKey = envString('VALIDATOR_SOFT_DELETE_KEY', settings.database.softDeleteKey);

  settings.email.profile = envString('VALIDATOR_EMAIL_PROFILE', settings.email.profile || manager.profile).toLowerCase();
  settings.email.mode = envString('VALIDATOR_EMAIL_MODE', settings.email.mode);
  settings.email.eager = envBool('VALIDATOR_EAGER_EMAIL', settings.email.eager);
  settings.email.deadlineMs = envInt('VALIDATOR_EMAIL_DEADLINE_MS', settings.email.deadlineMs);
  setPath(settings.email, 'concurrency.maxSockets', envInt('VALIDATOR_EMAIL_MAX_SOCKETS', deepGet(settings.email, 'concurrency.maxSockets'), { min: 1 }));
  setPath(settings.email, 'concurrency.maxQueued', envInt('VALIDATOR_EMAIL_MAX_QUEUED', deepGet(settings.email, 'concurrency.maxQueued'), { min: 1 }));
  setPath(settings.email, 'concurrency.closeTimeoutMs', envInt('VALIDATOR_EMAIL_CLOSE_TIMEOUT_MS', deepGet(settings.email, 'concurrency.closeTimeoutMs'), { min: 1 }));
  setPath(settings.email, 'blacklist.enabled', envBool('VALIDATOR_EMAIL_BLACKLIST', deepGet(settings.email, 'blacklist.enabled')));
  setPath(settings.email, 'blacklist.autoRefresh', envBool('VALIDATOR_EMAIL_BLACKLIST_REFRESH', deepGet(settings.email, 'blacklist.autoRefresh')));
  setPath(settings.email, 'dns.useDnssec', envBool('VALIDATOR_EMAIL_DNSSEC', deepGet(settings.email, 'dns.useDnssec')));
  setPath(settings.email, 'dns.trustedOnly', envBool('VALIDATOR_EMAIL_DNSSEC_REQUIRED', deepGet(settings.email, 'dns.trustedOnly')));
  setPath(settings.email, 'dns.geoDistributed', envBool('VALIDATOR_EMAIL_GEO_DNS', deepGet(settings.email, 'dns.geoDistributed')));
  setPath(settings.email, 'dns.timeoutMs', envInt('VALIDATOR_EMAIL_DNS_TIMEOUT_MS', deepGet(settings.email, 'dns.timeoutMs')));
  setPath(settings.email, 'dns.dohUrl', envString('VALIDATOR_EMAIL_DOH_URL', deepGet(settings.email, 'dns.dohUrl')));
  setPath(settings.email, 'dns.resolvers', envList('VALIDATOR_EMAIL_DNS_RESOLVERS', deepGet(settings.email, 'dns.resolvers')));
  setPath(settings.email, 'smtp.enabled', envBool('VALIDATOR_EMAIL_SMTP', deepGet(settings.email, 'smtp.enabled')));
  setPath(settings.email, 'smtp.allowRcptProbe', envBool('VALIDATOR_EMAIL_RCPT_PROBE', deepGet(settings.email, 'smtp.allowRcptProbe')));
  setPath(settings.email, 'smtp.useTlsProbe', envBool('VALIDATOR_EMAIL_TLS_PROBE', deepGet(settings.email, 'smtp.useTlsProbe')));
  setPath(settings.email, 'smtp.rejectUnauthorized', envBool('VALIDATOR_EMAIL_TLS_VERIFY', deepGet(settings.email, 'smtp.rejectUnauthorized')));
  setPath(settings.email, 'smtp.heloName', envString('VALIDATOR_EMAIL_HELO_NAME', deepGet(settings.email, 'smtp.heloName')));
  const smtpPorts = envList('VALIDATOR_EMAIL_SMTP_PORTS', undefined)?.map(Number).filter((value) => Number.isInteger(value) && value > 0 && value <= 65_535);
  if (smtpPorts?.length) setPath(settings.email, 'smtp.ports', smtpPorts);

  settings.warmup.enabled = envBool('VALIDATOR_WARMUP', settings.warmup.enabled);
  settings.warmup.schemas = envList('VALIDATOR_WARMUP_SCHEMAS', settings.warmup.schemas);
  settings.warmup.failFast = envBool('VALIDATOR_WARMUP_FAIL_FAST', settings.warmup.failFast);
  settings.warmup.maxSchemas = envInt('VALIDATOR_WARMUP_MAX_SCHEMAS', settings.warmup.maxSchemas, { min: 1 });

  settings.diagnostics.routes.enabled = envBool('VALIDATOR_DIAGNOSTICS_ROUTES', settings.diagnostics.routes.enabled);
  settings.diagnostics.routes.healthPath = envString('VALIDATOR_HEALTH_PATH', settings.diagnostics.routes.healthPath);
  settings.diagnostics.routes.metricsPath = envString('VALIDATOR_METRICS_PATH', settings.diagnostics.routes.metricsPath);

  return settings;
}

function normalizeValidatorSettings(app) {
  const environment = appEnvironment();
  const config = safeResolve(app, 'config', {});
  const configured = configGet(config, 'validator', {}) || {};
  if (!isPlainObject(configured)) {
    throw new ValidatorProviderError('config.validator must be an object.', {
      code: 'VALIDATOR_CONFIG_INVALID',
      details: { receivedType: typeof configured },
    });
  }

  const configuredManager = isPlainObject(configured.manager) ? configured.manager : {};
  const requestedProfile = String(
    envString('VALIDATOR_PROFILE', configuredManager.profile || configured.profile || 'legacy'),
  ).toLowerCase();

  if (!PROFILES.has(requestedProfile)) {
    throw new ValidatorProviderError(`Unknown validator profile [${requestedProfile}].`, {
      code: 'VALIDATOR_PROFILE_INVALID',
      details: { profile: requestedProfile, allowed: Array.from(PROFILES) },
    });
  }

  const settings = deepMerge(
    baseSettings(environment, requestedProfile),
    {
      manager: pick(configured, MANAGER_OPTION_KEYS),
      compilerCacheMax: configured.compilerCacheMax,
      metrics: configured.metrics,
      localization: configured.localization,
      provider: configured.provider,
      database: configured.database,
      email: configured.email,
      extensions: configured.extensions,
      warmup: configured.warmup,
      diagnostics: configured.diagnostics,
      universal: configured.universal,
      manifest: configured.manifest,
      compatibility: configured.compatibility,
      studio: configured.studio,
      remote: configured.remote,
      freezeOnBoot: configured.freezeOnBoot,
    },
    { manager: configuredManager },
  );

  // Backward-compatible config aliases.
  if (configured.locales !== undefined) settings.localization.locales = cloneValue(configured.locales);
  if (configured.attributes !== undefined) settings.localization.attributes = cloneValue(configured.attributes);
  if (configured.fallbackLocale !== undefined) settings.localization.fallbackLocale = configured.fallbackLocale;
  if (configured.rules !== undefined) settings.extensions.rules = cloneValue(configured.rules);
  if (configured.messages !== undefined) settings.extensions.messages = cloneValue(configured.messages);
  if (configured.plugins?.duplicate !== undefined) settings.extensions.duplicate = configured.plugins.duplicate;

  applyEnvironment(settings);

  if (configured.metrics?.enabled === undefined && envString('VALIDATOR_METRICS', undefined) === undefined) {
    settings.metrics.enabled = settings.manager.observability?.enabled === true;
  }

  if (!PROFILES.has(settings.manager.profile)) {
    throw new ValidatorProviderError(`Unknown validator profile [${settings.manager.profile}].`, {
      code: 'VALIDATOR_PROFILE_INVALID',
      details: { profile: settings.manager.profile, allowed: Array.from(PROFILES) },
    });
  }
  if (!UNKNOWN_KEY_POLICIES.has(settings.manager.unknownKeys)) {
    throw new ValidatorProviderError(`Invalid unknown-key policy [${settings.manager.unknownKeys}].`, {
      code: 'VALIDATOR_CONFIG_INVALID',
    });
  }
  if (!BAIL_POLICIES.has(settings.manager.bail)) {
    throw new ValidatorProviderError(`Invalid bail policy [${String(settings.manager.bail)}].`, {
      code: 'VALIDATOR_CONFIG_INVALID',
    });
  }

  try {
    // Canonicalize and validate all manager policies using the validator's own
    // immutable configuration object. Provider-only settings remain separate.
    const validated = new ValidatorConfiguration(settings.manager);
    settings.manager = validated.toJSON();
  } catch (error) {
    throw new ValidatorProviderError(`Validator configuration is invalid: ${error?.message || error}`, {
      code: 'VALIDATOR_CONFIG_INVALID',
      cause: error,
      details: safeError(error),
    });
  }

  settings.provider.profile = settings.manager.profile;
  settings.email.profile ||= settings.manager.profile;
  settings.metrics.enabled = parseBool(settings.metrics.enabled, settings.manager.observability?.enabled === true);
  settings.provider.enabled = parseBool(settings.provider.enabled, true);
  settings.provider.failFast = parseBool(settings.provider.failFast, environment === 'production');
  settings.provider.registerCommands = parseBool(settings.provider.registerCommands, true);
  settings.provider.registerAppHelpers = parseBool(settings.provider.registerAppHelpers, true);
  settings.provider.eagerManager = parseBool(settings.provider.eagerManager, true);
  settings.provider.eagerEmail = parseBool(settings.provider.eagerEmail ?? settings.email.eager, false);
  settings.provider.freezeRegistry = parseBool(settings.provider.freezeRegistry, environment === 'production');
  settings.provider.runHealthCheckOnBoot = parseBool(settings.provider.runHealthCheckOnBoot, true);
  settings.provider.runCompatibilityCheckOnBoot = parseBool(settings.provider.runCompatibilityCheckOnBoot, environment === 'production');
  settings.provider.logReady = parseBool(settings.provider.logReady, true);
  settings.provider.eventErrorPolicy = settings.provider.eventErrorPolicy === 'propagate' ? 'propagate' : 'isolate';
  settings.provider.shutdownTimeoutMs = Math.max(1, Number(settings.provider.shutdownTimeoutMs || 5_000));

  if (!Array.isArray(settings.database.candidates)) settings.database.candidates = ['db', 'mongo.db', 'mongo', 'rawmongo'];
  settings.database.candidates = Array.from(new Set(settings.database.candidates.map(String).filter(Boolean)));

  if (!Array.isArray(settings.warmup.schemas)) settings.warmup.schemas = settings.warmup.schemas ? [settings.warmup.schemas] : [];
  if (settings.warmup.schemas.length > Number(settings.warmup.maxSchemas || 1_000)) {
    throw new ValidatorProviderError('Validator warmup schema count exceeds warmup.maxSchemas.', {
      code: 'VALIDATOR_WARMUP_LIMIT',
      details: { count: settings.warmup.schemas.length, maxSchemas: settings.warmup.maxSchemas },
    });
  }

  return settings;
}

/* -------------------------------------------------------------------------- */
/* Command support                                                            */
/* -------------------------------------------------------------------------- */

class ValidatorCommandBase {
  constructor(app) {
    this.app = app;
    this.signature = '';
    this.description = '';
    this.args = Object.create(null);
    this.flags = Object.create(null);
    this._quiet = false;
    this._verbose = false;
    this._jsonMode = false;
    this._startedAt = 0;
  }

  parse(inputArgs = []) {
    const signatureParts = String(this.signature || '').trim().split(/\s+/).filter(Boolean);
    const canonical = signatureParts[0];
    if (!canonical) return false;

    this.args = Object.create(null);
    this.flags = Object.create(null);
    const positionals = [];

    for (let index = 1; index < inputArgs.length; index++) {
      const token = inputArgs[index];
      if (typeof token !== 'string' || token === '') continue;
      if (token.startsWith('--')) {
        const raw = token.slice(2);
        const separator = raw.indexOf('=');
        if (separator !== -1) {
          this.flags[raw.slice(0, separator)] = raw.slice(separator + 1);
        } else {
          const next = inputArgs[index + 1];
          if (next != null && !String(next).startsWith('-')) {
            this.flags[raw] = next;
            index++;
          } else {
            this.flags[raw] = true;
          }
        }
        continue;
      }
      if (token.startsWith('-') && token.length > 1) {
        for (const flag of token.slice(1)) this.flags[flag] = true;
        continue;
      }
      positionals.push(token);
    }

    let positionalIndex = 0;
    for (const part of signatureParts.slice(1)) {
      if (!part.startsWith('{') || !part.endsWith('}')) continue;
      const rawName = part.slice(1, -1);
      const optional = rawName.endsWith('?');
      const name = optional ? rawName.slice(0, -1) : rawName;
      const value = positionals[positionalIndex++];
      if (value !== undefined || !optional) this.args[name] = value;
    }

    return true;
  }

  argument(name, fallback = undefined) {
    return this.args?.[name] ?? fallback;
  }

  option(name, fallback = undefined) {
    const value = this.flags?.[name];
    return value === undefined ? fallback : value;
  }

  flag(name, fallback = false) {
    return parseBool(this.option(name, fallback), fallback);
  }

  setVerbosity({ quiet = false, verbose = false } = {}) {
    this._quiet = quiet;
    this._verbose = verbose;
  }

  _startTimer() {
    this._startedAt = performance.now();
  }

  _doneTimer() {
    if (!this._quiet && this._verbose && this._startedAt) {
      process.stdout.write(`[validator] completed in ${(performance.now() - this._startedAt).toFixed(2)}ms\n`);
    }
  }

  output(value) {
    if (this._quiet || this._jsonMode) return value;
    process.stdout.write(`${typeof value === 'string' ? value : JSON.stringify(value, null, 2)}\n`);
    return value;
  }

  provider() {
    const provider = safeResolve(this.app, 'validator.provider', null);
    if (!provider) {
      throw new ValidatorProviderError('ValidatorServiceProvider is not bound.', {
        code: 'VALIDATOR_PROVIDER_NOT_BOUND',
      });
    }
    return provider;
  }
}

export class ValidatorDoctorCommand extends ValidatorCommandBase {
  constructor(app) {
    super(app);
    this.signature = 'validator:doctor';
    this.description = 'Inspect validator compatibility, health, integrations, and runtime configuration.';
  }

  async handle() {
    const report = await this.provider().doctor({
      includeMetrics: this.flag('metrics', true),
      includeRules: this.flag('rules', false),
      initializeEmail: this.flag('email', false),
    });
    this.output(report);
    return report;
  }
}

export class ValidatorRulesCommand extends ValidatorCommandBase {
  constructor(app) {
    super(app);
    this.signature = 'validator:rules';
    this.description = 'List registered validation rules, aliases, phases, and execution metadata.';
  }

  async handle() {
    const phase = this.option('phase', null);
    const asyncOnly = this.flag('async', false);
    const query = String(this.option('search', '') || '').toLowerCase();
    let list = this.provider().manager().rules().map((rule) => ({
      name: rule.name,
      aliases: rule.aliases,
      phase: rule.phase,
      kind: rule.kind,
      async: rule.async,
      workerSafe: rule.workerSafe,
      sensitive: rule.sensitive,
      cost: rule.cost,
      code: rule.code,
      owner: rule.owner,
      version: rule.version,
    }));
    if (phase != null) list = list.filter((rule) => String(rule.phase) === String(phase));
    if (asyncOnly) list = list.filter((rule) => rule.async);
    if (query) list = list.filter((rule) => rule.name.toLowerCase().includes(query) || rule.aliases.some((aliasName) => aliasName.toLowerCase().includes(query)));
    this.output(list);
    return list;
  }
}

export class ValidatorExplainCommand extends ValidatorCommandBase {
  constructor(app) {
    super(app);
    this.signature = 'validator:explain {schema}';
    this.description = 'Compile and explain a JavaScript or JSON validation schema.';
  }

  async handle() {
    const schemaFile = this.argument('schema');
    if (!schemaFile) throw new ValidatorProviderError('validator:explain requires a schema file.', { code: 'VALIDATOR_SCHEMA_REQUIRED' });
    const schema = await this.provider().loadSchema(schemaFile);
    const report = this.provider().manager().describe(schema, {
      unknownKeys: this.option('unknown-keys', undefined),
    });
    this.output(report);
    return report;
  }
}

export class ValidatorCheckSchemaCommand extends ValidatorCommandBase {
  constructor(app) {
    super(app);
    this.signature = 'validator:check-schema {schema}';
    this.description = 'Compile a schema and fail on configuration or rule-definition errors.';
  }

  async handle() {
    const schemaFile = this.argument('schema');
    if (!schemaFile) throw new ValidatorProviderError('validator:check-schema requires a schema file.', { code: 'VALIDATOR_SCHEMA_REQUIRED' });
    const schema = await this.provider().loadSchema(schemaFile);
    const compiled = this.provider().manager().compile(schema);
    const report = {
      ok: true,
      schemaId: compiled.id,
      version: compiled.version,
      fields: compiled.fields.length,
      async: compiled.async,
      workerSafe: compiled.workerSafe,
      diagnostics: compiled.diagnostics,
    };
    this.output(report);
    return report;
  }
}

export class ValidatorHealthCommand extends ValidatorCommandBase {
  constructor(app) {
    super(app);
    this.signature = 'validator:health';
    this.description = 'Return validator runtime, compiler cache, worker, database-adapter, and email health.';
  }

  async handle() {
    const report = await this.provider().health({ initializeEmail: this.flag('email', false) });
    this.output(report);
    return report;
  }
}

export class ValidatorMetricsCommand extends ValidatorCommandBase {
  constructor(app) {
    super(app);
    this.signature = 'validator:metrics';
    this.description = 'Print validator metrics as JSON or Prometheus text.';
  }

  async handle() {
    const manager = this.provider().manager();
    const prometheus = this.flag('prometheus', false);
    const report = prometheus ? manager.prometheus() : manager.metricsSnapshot();
    this.output(report);
    return report;
  }
}

export class ValidatorCacheClearCommand extends ValidatorCommandBase {
  constructor(app) {
    super(app);
    this.signature = 'validator:cache:clear';
    this.description = 'Clear the compiled-schema cache without modifying the rule registry.';
  }

  async handle() {
    const manager = this.provider().manager();
    const before = manager.compilerCacheStats();
    manager.clearCompilerCache();
    const report = { ok: true, before, after: manager.compilerCacheStats() };
    this.output(report);
    return report;
  }
}

export class ValidatorWarmCommand extends ValidatorCommandBase {
  constructor(app) {
    super(app);
    this.signature = 'validator:warm {schema?}';
    this.description = 'Warm one schema or the configured validator schema set.';
  }

  async handle() {
    const schemaFile = this.argument('schema');
    const report = schemaFile
      ? await this.provider().warmSchemas([schemaFile], { failFast: true })
      : await this.provider().warmSchemas();
    this.output(report);
    return report;
  }
}

export class ValidatorBenchCommand extends ValidatorCommandBase {
  constructor(app) {
    super(app);
    this.signature = 'validator:bench';
    this.description = 'Run the built-in compiled-schema validator microbenchmark.';
  }

  async handle() {
    const report = await this.provider().benchmark({
      loops: Number(this.option('loops', 50_000)),
      warmup: Number(this.option('warmup', 1_000)),
    });
    this.output(report);
    return report;
  }
}

/* -------------------------------------------------------------------------- */
/* Provider                                                                   */
/* -------------------------------------------------------------------------- */

export class ValidatorServiceProvider {
  static dependencies = ['app'];
  static priority = 20;
  static deferred = false;
  static provides = Object.freeze([
    'validator',
    'validator.enabled',
    'validator.provider',
    'validator.config',
    'validator.settings',
    'validator.schema',
    'validator.primitive',
    'validator.manager',
    'validator.registry',
    'validator.compiler',
    'validator.engine',
    'validator.metrics',
    'validator.messages',
    'validator.health',
    'validator.email',
    'validator.adapter.database',
    'validator.context',
    'validator.factory',
    'validator.validate',
    'validator.validateAsync',
    'validator.middleware',
    'validator.transport.message',
    'validator.transport.websocket',
    'validator.transport.tcp',
    'validator.transport.udp',
    'validator.diagnostics',
    'validator.enterprise',
    'validator.universal',
    'validator.runtime.node',
    'validator.manifest',
    'validator.compatibility',
    'validator.studio',
    'validator.remote',
    'validator.transport',
    ...COMMAND_KEYS,
  ]);

  constructor(app) {
    this.app = app;
    this._settings = null;
    this._manager = null;
    this._email = null;
    this._databaseAdapter = null;
    this._databaseBinding = null;
    this.validatorEnterprise = null;
    this._booted = false;
    this._closing = false;
    this._bootPromise = null;
    this._teardownPromise = null;
    this._compatibilityReport = null;
    this._warmupReport = null;
    this._emailForwarders = [];
    this._managerForwarders = [];
    this._helpers = new Map();
    this._commandsRegistered = false;
    this._diagnosticRoutesRegistered = false;
    this.validatorEnterprise = null;
  }

  register() {
    this._assertModuleSurface();

    const app = this.app;
    const logger = resolveLogger(app);
    const settings = normalizeValidatorSettings(app);
    this._settings = settings;

    bindInstance(app, 'validator.provider', this);
    bindSingleton(app, 'validator.enabled', () => settings.provider.enabled !== false);
    bindSingleton(app, 'validator.config', () => this.publicSettings());
    bindSingleton(app, 'validator.settings', () => () => this.publicSettings());

    // Permanent compatibility bindings. Existing controllers can keep resolving
    // the constructor and instantiating legacy SchemaValidator directly.
    bindSingleton(app, 'validator', () => SchemaValidator);
    bindSingleton(app, 'validator.schema', () => SchemaValidator);
    bindSingleton(app, 'validator.primitive', () => Validator);
    bindSingleton(app, 'validator.email.class', () => EmailDomainValidator);

    bindSingleton(app, 'validator.manager', () => this._createManager());
    bindSingleton(app, 'validator.registry', () => this.manager().registry);
    bindSingleton(app, 'validator.compiler', () => this.manager().compiler);
    bindSingleton(app, 'validator.engine', () => this.manager().engine);
    bindSingleton(app, 'validator.metrics', () => this.manager().metrics);
    bindSingleton(app, 'validator.messages', () => this.manager().messages);
    bindSingleton(app, 'validator.health', () => this.manager().health);
    // Worker pools may be created lazily by validateInWorker(); keep this binding
    // transient so it never caches an early null value.
    bindTransient(app, 'validator.workerPool', () => this.manager().workerPool);
    bindSingleton(app, 'validator.adapters', () => this.manager().adapters);
    bindSingleton(app, 'validator.adapter.database', () => {
      this.manager();
      return this._databaseAdapter;
    });

    bindTransient(app, 'validator.context', () => this.context());
    bindSingleton(app, 'validator.context.factory', () => (overrides = {}) => this.context(overrides));
    bindSingleton(app, 'validator.factory', () => (schema, options = {}) => this.manager().make(schema, options));
    bindSingleton(app, 'validator.create', () => (schema, options = {}) => this.manager().make(schema, options));
    bindSingleton(app, 'validator.compile', () => (schema, options = {}) => this.manager().compile(schema, options));
    bindSingleton(app, 'validator.validate', () => (schema, data, context = {}, options = {}) => this.manager().validate(schema, data, context, options));
    bindSingleton(app, 'validator.validateAsync', () => (schema, data, context = {}, options = {}) => this.manager().validateAsync(schema, data, context, options));
    bindSingleton(app, 'validator.validateMany', () => (schema, records, context = {}, options = {}) => this.manager().validateMany(schema, records, context, options));
    bindSingleton(app, 'validator.stream', () => (schema, records, context = {}, options = {}) => this.manager().stream(schema, records, context, options));
    bindSingleton(app, 'validator.prometheus', () => () => this.manager().prometheus());

    bindSingleton(app, 'validator.email', () => this._createEmailValidator());
    bindSingleton(app, 'validator.email.validate', () => (email, options = {}) => this.email().validate(email, options));
    bindSingleton(app, 'validator.email.health', () => () => this._email?.health?.() || { ok: true, initialized: false });

    bindSingleton(app, 'validator.middleware', () => (schemaOrRequest, options = {}) => createValidationMiddleware(schemaOrRequest, {
      app,
      manager: this.manager(),
      ...options,
    }));
    bindSingleton(app, 'middleware.validator', () => app.resolve('validator.middleware'));
    bindSingleton(app, 'validator.transport.message', () => (schema, options = {}) => createMessageValidationMiddleware(this.manager(), schema, options));
    bindSingleton(app, 'validator.transport.websocket', () => (schema, options = {}) => createWebSocketValidationMiddleware(this.manager(), schema, options));
    bindSingleton(app, 'validator.transport.tcp', () => (schema, options = {}) => createTcpValidationMiddleware(this.manager(), schema, options));
    bindSingleton(app, 'validator.transport.udp', () => (schema, options = {}) => createUdpValidationMiddleware(this.manager(), schema, options));

    bindSingleton(app, 'validator.diagnostics', () => ({
      config: () => this.publicSettings(),
      health: (options = {}) => this.health(options),
      doctor: (options = {}) => this.doctor(options),
      metrics: () => this.manager().metricsSnapshot(),
      prometheus: () => this.manager().prometheus(),
      cache: () => this.manager().compilerCacheStats(),
      rules: () => this.manager().rules(),
      email: () => this._email?.health?.() || { ok: true, initialized: false },
      warmup: () => cloneValue(this._warmupReport),
    }));

    this._bindPrimitiveClasses();
    if (settings.provider.registerCommands !== false) this._bindCommands();
    if (settings.provider.registerAppHelpers !== false) this._registerAppHelpers();

    alias(app, 'validation', 'validator.manager');
    alias(app, 'validator.core', 'validator.primitive');
    alias(app, 'validator.database.adapter', 'validator.adapter.database');
    alias(app, 'validator.ws', 'validator.transport.websocket');

    tag(app, 'validator', 'validator', 'validation', 'compatibility');
    tag(app, 'validator.manager', 'validator', 'validation', 'runtime');
    tag(app, 'validator.registry', 'validator', 'validation', 'extensions');
    tag(app, 'validator.metrics', 'validator', 'validation', 'observability');
    tag(app, 'validator.health', 'validator', 'validation', 'health');
    tag(app, 'validator.email', 'validator', 'validation', 'network');
    tag(app, 'validator.adapter.database', 'validator', 'validation', 'database');

    // Additive universal/runtime/manifest/compatibility/Studio services. This
    // composes objects and command descriptors only; it never starts listeners,
    // workers, subscriptions, timers, or background processing during register().
    if (typeof installValidatorEnterpriseServices === 'function') {
      installValidatorEnterpriseServices(app, {
        provider: this,
        manager: this.manager(),
        root: app?.rootPath || app?.basePath || process.cwd(),
        events: safeResolve(app, 'events', null),
        logger,
        config: settings,
      });
      this.validatorEnterprise = safeResolve(app, 'validator.enterprise', null);
    }

    if (logger !== console && typeof logger.debug === 'function') {
      log(logger, 'debug', '[ValidatorServiceProvider] bindings registered', {
        profile: settings.manager.profile,
        rules: 'lazy',
        database: settings.database.enabled,
        workers: settings.manager.worker?.enabled === true,
      });
    }
  }

  async boot() {
    if (this._booted) return this._bootPromise;
    if (this._bootPromise) return this._bootPromise;

    this._bootPromise = this._boot();
    try {
      await this._bootPromise;
      this._booted = true;
    } finally {
      this._bootPromise = null;
    }
    return this;
  }

  async _boot() {
    const settings = this.settings();
    const logger = resolveLogger(this.app);
    const policy = settings.provider.eventErrorPolicy;

    await dispatch(this.app, 'validator:provider:booting', {
      profile: settings.manager.profile,
      workers: settings.manager.worker?.enabled === true,
      database: settings.database.enabled,
    }, policy);

    if (settings.provider.enabled === false) {
      log(logger, 'info', '[ValidatorServiceProvider] disabled by VALIDATOR_ENABLED=false. Compatibility constructors remain bound.');
      await dispatch(this.app, 'validator:provider:disabled', { profile: settings.manager.profile }, policy);
      return;
    }

    try {
      const manager = settings.provider.eagerManager === false ? null : this.manager();

      // Activation remains explicit and lifecycle-owned. The enterprise runtime
      // may verify manifests and compatibility gates, but does not start Studio.
      await this.validatorEnterprise?.boot?.({ freeze: false });

      if (settings.provider.eagerEmail === true || settings.email.eager === true) this.email();
      if (settings.provider.registerCommands !== false) this._registerWithConsoleKernel();
      if (settings.warmup.enabled === true || settings.warmup.schemas.length > 0) await this.warmSchemas();
      if (settings.diagnostics.routes.enabled === true || settings.provider.registerDiagnosticsRoutes === true) this._registerDiagnosticsRoutes();

      if (manager && settings.provider.runCompatibilityCheckOnBoot === true) {
        this._compatibilityReport = this._compatibility();
        if (!this._compatibilityReport.ok) {
          const error = new ValidatorProviderError('Validator v1 compatibility probe failed.', {
            code: 'VALIDATOR_COMPATIBILITY_FAILED',
            details: this._compatibilityReport,
          });
          if (settings.provider.failFast) throw error;
          log(logger, 'warn', '[ValidatorServiceProvider] compatibility probe reported differences.', this._compatibilityReport);
        }
      }

      if (manager && settings.provider.runHealthCheckOnBoot === true) {
        const health = await this.health();
        if (!health.ok) {
          const error = new ValidatorProviderError('Validator health check reported a degraded runtime.', {
            code: 'VALIDATOR_HEALTH_DEGRADED',
            details: health,
          });
          if (settings.provider.failFast) throw error;
          log(logger, 'warn', '[ValidatorServiceProvider] health is degraded.', health);
        }
      }

      if (manager && settings.provider.freezeRegistry === true) manager.freeze();

      if (
        appEnvironment() === 'production'
        && settings.manager.profile === 'legacy'
        && settings.provider.warnLegacyInProduction !== false
      ) {
        log(logger, 'warn', '[ValidatorServiceProvider] production is using the legacy compatibility profile. Set VALIDATOR_PROFILE=enterprise after compatibility tests pass.');
      }

      const ready = {
        profile: settings.manager.profile,
        rules: manager?.registry?.size ?? 0,
        registryFrozen: manager?.registry?.frozen ?? false,
        compilerCache: manager?.compilerCacheStats?.() || null,
        workers: manager?.workerPool?.snapshot?.() || null,
        databaseAdapter: Boolean(this._databaseAdapter),
        databaseBinding: this._databaseBinding,
        emailInitialized: Boolean(this._email),
        warmup: this._warmupReport,
      };

      await dispatch(this.app, 'validator:provider:ready', ready, policy);
      if (settings.provider.logReady !== false) {
        log(
          logger,
          'info',
          `[ValidatorServiceProvider] ready (profile=${ready.profile}, rules=${ready.rules}, `
            + `registry=${ready.registryFrozen ? 'frozen' : 'mutable'}, database=${ready.databaseAdapter ? ready.databaseBinding : 'none'}, `
            + `workers=${ready.workers ? 'enabled' : 'disabled'}).`,
        );
      }
    } catch (error) {
      await dispatch(this.app, 'validator:provider:failed', { error: safeError(error) }, policy);
      log(logger, 'error', '[ValidatorServiceProvider] boot failed:', error?.message || error);
      if (settings.provider.failFast) throw error;
    }
  }

  async teardown() {
    if (this._teardownPromise) return this._teardownPromise;
    this._teardownPromise = this._teardown();
    try {
      await this._teardownPromise;
    } finally {
      this._teardownPromise = null;
    }
  }

  async _teardown() {
    if (this._closing) return;
    this._closing = true;

    const settings = this._settings || baseSettings(appEnvironment(), 'legacy');
    const logger = resolveLogger(this.app);
    const policy = settings.provider?.eventErrorPolicy || 'isolate';
    const timeoutMs = settings.provider?.shutdownTimeoutMs || 5_000;
    const errors = [];

    await dispatch(this.app, 'validator:provider:tearing-down', {
      managerInitialized: Boolean(this._manager),
      emailInitialized: Boolean(this._email),
    }, policy);

    this._detachEmailEvents();
    this._detachManagerEvents();

    if (this.validatorEnterprise) {
      try {
        await withTimeout(this.validatorEnterprise.close?.(), timeoutMs, 'Validator enterprise runtime shutdown');
      } catch (error) {
        errors.push(error);
        log(logger, 'warn', '[ValidatorServiceProvider] enterprise runtime shutdown failed:', error?.message || error);
      }
    }

    if (this._email) {
      try {
        await withTimeout(this._email.close?.(), timeoutMs, 'Validator email subsystem shutdown');
      } catch (error) {
        errors.push(error);
        log(logger, 'warn', '[ValidatorServiceProvider] email shutdown failed:', error?.message || error);
      }
    }

    if (this._manager) {
      try {
        await withTimeout(this._manager.close?.(), timeoutMs, 'Validator manager shutdown');
      } catch (error) {
        errors.push(error);
        log(logger, 'warn', '[ValidatorServiceProvider] manager shutdown failed:', error?.message || error);
      }
    }

    this._email = null;
    this._manager = null;
    this._databaseAdapter = null;
    this._databaseBinding = null;
    this.validatorEnterprise = null;
    this._booted = false;
    this._closing = false;

    await dispatch(this.app, 'validator:provider:closed', {
      ok: errors.length === 0,
      errors: errors.map(safeError),
    }, policy);

    if (errors.length && settings.provider?.failFast) {
      throw new AggregateError(errors, 'ValidatorServiceProvider teardown failed.');
    }
  }

  settings() {
    if (!this._settings) this._settings = normalizeValidatorSettings(this.app);
    return this._settings;
  }

  publicSettings() {
    return publicValue(this.settings());
  }

  manager() {
    if (this._manager) return this._manager;
    // Resolve through the container when possible so singleton identity remains
    // authoritative even when a caller invokes provider.manager() directly.
    if (safeHas(this.app, 'validator.manager')) {
      const containerRecord = containerOf(this.app)?.services?.get?.('validator.manager');
      if (containerRecord?.instance && containerRecord.instance !== this._manager) {
        this._manager = containerRecord.instance;
        return this._manager;
      }
    }
    return this._createManager();
  }

  email() {
    return this._email || this._createEmailValidator();
  }

  context(overrides = {}) {
    const request = overrides.request || safeResolve(this.app, 'request', null);
    const response = overrides.response || safeResolve(this.app, 'response', null);
    const settings = this.settings();
    const events = safeResolve(this.app, 'events', null);

    const requestId = overrides.requestId
      || request?.id
      || request?.requestId
      || events?.getContextId?.()
      || undefined;

    const tenant = overrides.tenant || request?.tenant || null;
    const team = overrides.team || request?.team || null;
    const locale = overrides.locale
      || request?.locale
      || configGet(safeResolve(this.app, 'config', null), 'app.locale', settings.localization.fallbackLocale || 'en');

    return this.manager().context({
      requestId,
      tenantId: overrides.tenantId ?? request?.tenantId ?? request?.tenant_id ?? tenant?.id ?? tenant?._id,
      teamId: overrides.teamId ?? request?.teamId ?? request?.team_id ?? team?.id ?? team?._id,
      user: overrides.user ?? request?.user ?? null,
      guard: overrides.guard ?? request?.guard ?? request?.auth ?? null,
      transport: overrides.transport || (request ? 'http' : 'application'),
      locale,
      signal: overrides.signal || request?.signal || null,
      deadlineAt: overrides.deadlineAt,
      deadlineMs: overrides.deadlineMs,
      services: {
        app: this.app,
        container: containerOf(this.app),
        logger: resolveLogger(this.app),
        request,
        response,
        ...(overrides.services || {}),
      },
      meta: {
        method: request?.method,
        path: typeof request?.path === 'function' ? request.path() : request?.path || request?.url,
        ...(overrides.meta || {}),
      },
      ...overrides,
    });
  }

  async health(options = {}) {
    let manager = this._manager;
    if (!manager && this.settings().provider.enabled !== false) manager = this.manager();
    if (options.initializeEmail === true && !this._email) this.email();

    const runtime = manager?.healthSnapshot?.() || {
      ok: true,
      status: 'not-initialized',
      registry: null,
      compilerCache: null,
      workers: null,
      metrics: null,
    };
    const email = this._email?.health?.() || { ok: true, initialized: false };
    const database = {
      enabled: this.settings().database.enabled !== false,
      required: this.settings().database.required === true,
      registered: Boolean(this._databaseAdapter),
      binding: this._databaseBinding,
    };
    const databaseOk = !database.required || database.registered;

    return {
      ok: runtime.ok !== false && email.ok !== false && databaseOk,
      status: runtime.ok !== false && email.ok !== false && databaseOk ? 'healthy' : 'degraded',
      profile: this.settings().manager.profile,
      booted: this._booted,
      runtime,
      database,
      email,
      warmup: cloneValue(this._warmupReport),
    };
  }

  async doctor(options = {}) {
    const manager = this.manager();
    if (options.initializeEmail === true && !this._email) this.email();
    const health = await this.health({ initializeEmail: false });
    const compatibility = this._compatibilityReport || this._compatibility();
    const report = {
      ok: health.ok && compatibility.ok,
      provider: {
        name: this.constructor.name,
        version: PROVIDER_VERSION,
        environment: appEnvironment(),
        booted: this._booted,
      },
      compatibility,
      health,
      config: this.publicSettings(),
      compilerCache: manager.compilerCacheStats(),
      integrations: {
        events: Boolean(safeResolve(this.app, 'events', null)),
        logger: Boolean(safeResolve(this.app, 'logger', null)),
        database: Boolean(this._databaseAdapter),
        databaseBinding: this._databaseBinding,
        console: this._commandsRegistered,
      },
      node: process.version,
      zeroRuntimeDependencies: true,
    };
    if (options.includeMetrics !== false) report.metrics = manager.metricsSnapshot();
    if (options.includeRules === true) report.rules = manager.rules().map((rule) => ({
      name: rule.name,
      aliases: rule.aliases,
      phase: rule.phase,
      async: rule.async,
      workerSafe: rule.workerSafe,
      code: rule.code,
    }));
    return report;
  }

  async inspect(options = {}) {
    return this.doctor(options);
  }

  async benchmark(options = {}) {
    const loops = Math.max(1, Math.min(10_000_000, Math.trunc(Number(options.loops || 50_000))));
    const warmup = Math.max(0, Math.min(100_000, Math.trunc(Number(options.warmup || 1_000))));
    const child = this.manager().with({
      observability: { enabled: false, emitEvents: false },
      metrics: { enabled: false },
      worker: { enabled: false },
    });

    try {
      const validator = child.make({
        username: 'required|string|minLength:3|maxLength:64',
        email: 'required|string|email',
        age: 'number|min:18|max:120',
      });
      const data = { username: 'rawnode', email: 'hello@rawnode.org', age: 30 };
      for (let index = 0; index < warmup; index++) validator.validate(data);
      const startedAt = performance.now();
      for (let index = 0; index < loops; index++) validator.validate(data);
      const durationMs = performance.now() - startedAt;
      return {
        profile: child.configuration.get('profile'),
        loops,
        warmup,
        durationMs,
        operationsPerSecond: loops / (durationMs / 1_000),
        microsecondsPerValidation: durationMs * 1_000 / loops,
        note: 'Local process microbenchmark; not a cross-framework claim.',
      };
    } finally {
      await child.close();
    }
  }

  async loadSchema(fileOrSchema) {
    if (fileOrSchema && typeof fileOrSchema === 'object') return fileOrSchema;
    if (typeof fileOrSchema !== 'string' || fileOrSchema.trim() === '') {
      throw new ValidatorProviderError('A schema object or file path is required.', {
        code: 'VALIDATOR_SCHEMA_REQUIRED',
      });
    }

    const root = this.app?.rootPath || process.cwd();
    const absolute = path.isAbsolute(fileOrSchema)
      ? fileOrSchema
      : path.resolve(root, fileOrSchema);

    if (/\.json$/i.test(absolute)) {
      return JSON.parse(await readFile(absolute, 'utf8'));
    }

    const module = await import(pathToFileURL(absolute).href);
    return module.default || module.schema || module.rules || module;
  }

  async warmSchemas(entries = undefined, options = {}) {
    const settings = this.settings();
    const schemas = entries === undefined ? settings.warmup.schemas : (Array.isArray(entries) ? entries : [entries]);
    const failFast = options.failFast ?? settings.warmup.failFast;
    const report = {
      ok: true,
      requested: schemas.length,
      warmed: [],
      failed: [],
      startedAt: new Date().toISOString(),
      durationMs: 0,
    };
    const startedAt = performance.now();

    for (let index = 0; index < schemas.length; index++) {
      const entry = schemas[index];
      try {
        const descriptor = isPlainObject(entry) && ('schema' in entry || 'file' in entry)
          ? entry
          : { schema: entry };
        const source = descriptor.file || descriptor.schema;
        const schema = await this.loadSchema(source);
        const compiled = this.manager().compile(schema, descriptor.options || {});
        report.warmed.push({
          index,
          source: typeof source === 'string' ? source : descriptor.id || '[inline schema]',
          schemaId: compiled.id,
          fields: compiled.fields.length,
          async: compiled.async,
          workerSafe: compiled.workerSafe,
        });
      } catch (error) {
        report.ok = false;
        report.failed.push({
          index,
          source: typeof entry === 'string' ? entry : entry?.file || entry?.id || '[inline schema]',
          error: safeError(error),
        });
        if (failFast) {
          this._warmupReport = { ...report, durationMs: performance.now() - startedAt };
          throw error;
        }
      }
    }

    report.durationMs = performance.now() - startedAt;
    this._warmupReport = report;
    return cloneValue(report);
  }

  async close() {
    return this.teardown();
  }

  _assertModuleSurface() {
    const missing = Object.entries(REQUIRED_EXPORTS)
      .filter(([, value]) => value == null)
      .map(([name]) => name);
    if (missing.length) {
      throw new ValidatorProviderError(`RawNode Validator is missing required exports: ${missing.join(', ')}.`, {
        code: 'VALIDATOR_MODULE_INCOMPATIBLE',
        details: { missing },
      });
    }
  }

  _createManager() {
    if (this._manager) return this._manager;

    const settings = this.settings();
    const logger = resolveLogger(this.app);
    const events = settings.manager.observability?.emitEvents === false
      ? null
      : safeResolve(this.app, 'events', null);

    const manager = new ValidatorManager({
      ...settings.manager,
      compilerCacheMax: settings.compilerCacheMax,
      metrics: settings.metrics,
      events,
      logger,
      fallbackLocale: settings.localization.fallbackLocale,
      locales: settings.localization.locales,
      attributes: settings.localization.attributes,
      plugins: { duplicate: settings.extensions.duplicate },
      worker: allowsBackgroundAutoStart(this.app)
        ? settings.manager.worker
        : { ...settings.manager.worker, enabled: false },
    });

    try {
      this._installConfiguredMessages(manager);
      this._installConfiguredRules(manager);
      this._installDatabaseAdapter(manager);
    } catch (error) {
      manager.close?.().catch?.(() => {});
      throw error;
    }

    Object.defineProperty(manager, 'integrations', {
      configurable: true,
      enumerable: false,
      value: Object.freeze({
        app: this.app,
        provider: this,
        database: this._databaseAdapter,
        databaseBinding: this._databaseBinding,
      }),
    });

    const compiledListener = (payload) => {
      void dispatch(this.app, 'validator:compiled', payload, settings.provider.eventErrorPolicy);
    };
    manager.on?.('validator:compiled', compiledListener);
    this._managerForwarders.push(['validator:compiled', compiledListener]);

    if (this._booted && settings.provider.freezeRegistry === true) manager.freeze();

    this._manager = manager;
    return manager;
  }

  _createEmailValidator() {
    if (this._email && this._email.closed !== true) return this._email;

    const settings = this.settings();
    const { eager: _eager, events: eventOptions = {}, ...emailOptions } = settings.email;
    const email = new EmailDomainValidator(emailOptions);
    this._email = email;

    if (eventOptions.forward !== false) this._forwardEmailEvents(email);
    return email;
  }

  _installConfiguredMessages(manager) {
    const configured = this.settings().extensions.messages;
    if (!configured || typeof configured !== 'object') return;

    for (const [locale, descriptor] of Object.entries(configured)) {
      if (!descriptor || typeof descriptor !== 'object') continue;
      if ('messages' in descriptor || 'attributes' in descriptor) {
        manager.registerMessages(locale, descriptor.messages || {}, descriptor.attributes || {});
      } else {
        manager.registerMessages(locale, descriptor);
      }
    }
  }

  _installConfiguredRules(manager) {
    const configured = this.settings().extensions.rules;
    if (!configured) return;

    const entries = Array.isArray(configured)
      ? configured.map((value, index) => [value?.name || value?.ruleName || `configured_${index}`, value])
      : Object.entries(configured);

    for (const [fallbackName, rawDescriptor] of entries) {
      if (!rawDescriptor) continue;
      let descriptor = rawDescriptor;

      if (typeof descriptor === 'string') {
        descriptor = safeResolve(this.app, descriptor, null);
        if (!descriptor) {
          throw new ValidatorProviderError(`Configured validator rule binding [${rawDescriptor}] could not be resolved.`, {
            code: 'VALIDATOR_RULE_BINDING_MISSING',
            details: { binding: rawDescriptor },
          });
        }
      }

      if (isPlainObject(descriptor) && descriptor.binding) {
        const resolved = safeResolve(this.app, descriptor.binding, null);
        if (!resolved) {
          throw new ValidatorProviderError(`Configured validator rule binding [${descriptor.binding}] could not be resolved.`, {
            code: 'VALIDATOR_RULE_BINDING_MISSING',
            details: { binding: descriptor.binding },
          });
        }
        descriptor = { ...descriptor, rule: resolved };
      }

      const name = String(descriptor?.name || descriptor?.ruleName || fallbackName);
      const duplicate = descriptor?.duplicate || this.settings().extensions.duplicate || 'reject';
      const definition = this._ruleDefinition(descriptor?.rule || descriptor, name);
      manager.registerRule(name, definition, { duplicate, owner: 'application' });
    }
  }

  _ruleDefinition(rule, name) {
    if (typeof rule === 'function' && !rule.prototype?.validate) {
      return { validate: rule, workerSafe: false, owner: 'application' };
    }

    let instance = rule;
    if (typeof rule === 'function' && rule.prototype?.validate) instance = new rule(this.app);
    if (!instance || typeof instance.validate !== 'function') {
      if (isPlainObject(rule) && typeof rule.validate === 'function') return rule;
      throw new ValidatorProviderError(`Configured rule [${name}] must expose validate().`, {
        code: 'VALIDATOR_RULE_INVALID',
        details: { name },
      });
    }

    const Constructor = instance.constructor || Object;
    const isAsync = Constructor.async === true || instance.async === true || instance.validate.constructor?.name === 'AsyncFunction';
    const validate = isAsync
      ? async (value, args, context) => {
          const result = await instance.validate(value, args, context);
          if (result === false && typeof instance.message === 'function') return instance.message(context?.field || name, args, context);
          return result;
        }
      : (value, args, context) => {
          const result = instance.validate(value, args, context);
          if (result === false && typeof instance.message === 'function') return instance.message(context?.field || name, args, context);
          return result;
        };

    return {
      aliases: Constructor.aliases || instance.aliases || [],
      phase: Constructor.phase ?? instance.phase,
      kind: Constructor.kind || instance.kind || 'validator',
      async: isAsync,
      // Container-backed closures are intentionally not worker-safe. Worker-safe
      // custom rules should be registered inside the worker bootstrap explicitly.
      workerSafe: false,
      sensitive: Constructor.sensitive === true || instance.sensitive === true,
      cost: Constructor.cost ?? instance.cost,
      bail: Constructor.bail === true || instance.bail === true,
      code: Constructor.code || instance.code,
      status: Constructor.status || instance.status,
      severity: Constructor.severity || instance.severity,
      message: typeof Constructor.message === 'string' ? Constructor.message : `The field {field} failed the ${name} rule.`,
      version: Constructor.version || instance.version || '1',
      owner: 'application',
      validate,
    };
  }

  _installDatabaseAdapter(manager) {
    const settings = this.settings().database;
    if (settings.enabled === false) return null;

    let adapter = null;
    if (settings.adapterBinding) adapter = safeResolve(this.app, settings.adapterBinding, null);

    if (!adapter) {
      const resolution = this._resolveDatabaseService(settings);
      if (resolution) {
        adapter = new RawMongoValidationAdapter({
          db: resolution.service,
          tenantKey: settings.tenantKey,
          teamKey: settings.teamKey,
          softDeleteKey: settings.softDeleteKey,
        });
        this._databaseBinding = resolution.binding;
      }
    } else {
      this._databaseBinding = settings.adapterBinding;
    }

    if (!adapter) {
      if (settings.required === true) {
        throw new ValidatorProviderError('Database validation is required, but no compatible RawMongo binding is available.', {
          code: 'VALIDATOR_DATABASE_UNAVAILABLE',
          details: { candidates: settings.candidates },
        });
      }
      return null;
    }

    if (typeof adapter.unique !== 'function' || typeof adapter.exists !== 'function') {
      throw new ValidatorProviderError('The configured database validation adapter must expose unique() and exists().', {
        code: 'VALIDATOR_DATABASE_ADAPTER_INVALID',
        details: { binding: this._databaseBinding },
      });
    }

    this._databaseAdapter = adapter;
    const owned = settings.adapterBinding ? settings.owned === true : true;
    manager.registerAdapter('database', adapter, { owned });
    manager.registerAdapter('db', adapter, { owned: false });
    return adapter;
  }

  _resolveDatabaseService(settings) {
    const candidates = [settings.binding, ...(settings.candidates || [])].filter(Boolean);
    for (const binding of Array.from(new Set(candidates))) {
      const service = safeResolve(this.app, binding, null);
      if (!service) continue;
      if (typeof service.collection === 'function' || typeof service.findOne === 'function') {
        return { binding, service };
      }
      if (typeof service.db === 'function') {
        try {
          const database = service.db();
          if (database && typeof database.collection === 'function') return { binding, service: database };
        } catch {
          // Continue to the next compatible binding.
        }
      }
    }
    return null;
  }

  _forwardEmailEvents(email) {
    const settings = this.settings();
    const names = ['validateStart', 'validateEnd', 'smtpProbe', 'tlsProbe'];

    for (const name of names) {
      const listener = (payload) => {
        if (name === 'validateEnd' && this._manager?.metrics) {
          this._manager.metrics.increment('email_validations_total', {
            status: payload?.result || 'unknown',
            reason: payload?.reasonCode || 'unknown',
          });
          this._manager.metrics.observe('email_validation_duration_ms', Number(payload?.durationMs || 0), {
            status: payload?.result || 'unknown',
          });
        }
        void dispatch(this.app, `validator:email:${name}`, payload || {}, settings.provider.eventErrorPolicy);
      };
      email.on?.(name, listener);
      this._emailForwarders.push([name, listener]);
    }
  }

  _detachEmailEvents() {
    if (!this._email) {
      this._emailForwarders.length = 0;
      return;
    }
    for (const [name, listener] of this._emailForwarders) this._email.off?.(name, listener);
    this._emailForwarders.length = 0;
  }

  _detachManagerEvents() {
    if (!this._manager) {
      this._managerForwarders.length = 0;
      return;
    }
    for (const [name, listener] of this._managerForwarders) this._manager.off?.(name, listener);
    this._managerForwarders.length = 0;
  }

  _compatibility() {
    if (typeof CompatibilityProbe !== 'function') {
      return { ok: true, skipped: true, reason: 'CompatibilityProbe is not exported by this validator build.' };
    }
    try {
      return new CompatibilityProbe(validatorApi).compare();
    } catch (error) {
      return { ok: false, error: safeError(error) };
    }
  }

  _bindPrimitiveClasses() {
    const app = this.app;
    const primitives = {
      SchemaValidator,
      Validator,
      EmailDomainValidator,
      ValidatorManager,
      ValidatorConfiguration,
      RuleRegistry,
      Rule,
      Schema,
      SchemaCompiler,
      ValidationEngine,
      ValidationContext,
      ValidationResult,
      ValidationIssue,
      ErrorBag,
      FormRequest,
      ValidationException,
      ValidatorMetrics,
      ValidatorHealth,
      MessageRegistry,
      ValidationWorkerPool,
      ValidationDatabaseAdapter,
      RawMongoValidationAdapter,
      createValidator,
      createValidationMiddleware,
      attachValidationHelpers,
      sendValidationError,
    };

    for (const [name, value] of Object.entries(primitives)) {
      if (value === undefined) continue;

      // Namespaced bindings are authoritative and collision-free. Generic class
      // names are additive only; MongoServiceProvider already owns keys such as
      // `Validator` and `Schema`, and must never be overwritten here.
      bindSingleton(app, `validator.class.${name}`, () => value);
      if (!safeHas(app, name)) bindSingleton(app, name, () => value);
    }
  }

  _bindCommands() {
    const app = this.app;
    const commands = {
      'command.validator.doctor': ValidatorDoctorCommand,
      'command.validator.rules': ValidatorRulesCommand,
      'command.validator.explain': ValidatorExplainCommand,
      'command.validator.check-schema': ValidatorCheckSchemaCommand,
      'command.validator.health': ValidatorHealthCommand,
      'command.validator.metrics': ValidatorMetricsCommand,
      'command.validator.cache.clear': ValidatorCacheClearCommand,
      'command.validator.warm': ValidatorWarmCommand,
      'command.validator.bench': ValidatorBenchCommand,
    };

    for (const [key, CommandClass] of Object.entries(commands)) {
      bindSingleton(app, key, () => new CommandClass(app));
      tag(app, key, COMMAND_TAG, 'command', 'validator.command');
    }
    bindSingleton(app, 'validator.commands', () => COMMAND_KEYS.map((key) => app.resolve(key)));
  }

  _registerAppHelpers() {
    const app = this.app;

    const helpers = {
      validator: (schema = undefined, options = {}) => schema === undefined ? this.manager() : this.manager().make(schema, options),
      validate: (schema, data, context = {}, options = {}) => this.manager().validate(schema, data, context, options),
      validateAsync: (schema, data, context = {}, options = {}) => this.manager().validateAsync(schema, data, context, options),
      validationContext: (overrides = {}) => this.context(overrides),
      emailValidator: () => this.email(),
    };

    for (const [name, helper] of Object.entries(helpers)) {
      if (defineAppHelper(app, name, helper)) this._helpers.set(name, helper);
    }
  }

  _registerWithConsoleKernel() {
    if (this._commandsRegistered) return;

    const kernel = safeResolve(this.app, 'console', null)
      || safeResolve(this.app, 'commands', null)
      || safeResolve(this.app, 'artisan', null)
      || safeResolve(this.app, 'command.kernel', null);
    if (!kernel) return;

    const logger = resolveLogger(this.app);
    for (const key of COMMAND_KEYS) {
      const command = safeResolve(this.app, key, null);
      if (!command) continue;
      try {
        const name = String(command.signature || key).split(/\s+/)[0];
        if (kernel.registry?.has?.(name)) continue;
        if (typeof kernel.register === 'function') kernel.register(command);
        else if (typeof kernel.add === 'function') kernel.add(command);
        else if (typeof kernel.command === 'function') kernel.command(command.signature || key, command);
      } catch (error) {
        log(logger, 'warn', `[ValidatorServiceProvider] could not register command [${key}]:`, error?.message || error);
      }
    }
    this._commandsRegistered = true;
  }

  _registerDiagnosticsRoutes() {
    if (this._diagnosticRoutesRegistered) return;
    const settings = this.settings().diagnostics.routes;
    const router = safeResolve(this.app, 'router', null);
    if (!router || typeof router.get !== 'function') return;

    const add = (routePath, handler, name) => {
      if (!routePath) return;
      if (typeof router.has === 'function' && router.has('GET', routePath)) return;
      const route = router.get(routePath, handler);
      route?.withoutSession?.();
      route?.name?.(name);
    };

    add(settings.healthPath, async (_request, response) => {
      const health = await this.health();
      const status = health.ok ? 200 : 503;
      if (response?.status && response?.json) return response.status(status).json(health);
      const raw = response?.raw || response;
      if (raw) {
        raw.statusCode = status;
        raw.setHeader?.('content-type', 'application/json; charset=utf-8');
        raw.end?.(JSON.stringify(health));
      }
      return undefined;
    }, 'diagnostics.validator.health');

    add(settings.metricsPath, (_request, response) => {
      const text = this.manager().prometheus();
      if (response?.status && response?.type && response?.end) {
        return response.status(200).type('text/plain; version=0.0.4; charset=utf-8').end(text);
      }
      const raw = response?.raw || response;
      if (raw) {
        raw.statusCode = 200;
        raw.setHeader?.('content-type', 'text/plain; version=0.0.4; charset=utf-8');
        raw.end?.(text);
      }
      return undefined;
    }, 'diagnostics.validator.metrics');

    this._diagnosticRoutesRegistered = true;
  }
}

export default ValidatorServiceProvider;



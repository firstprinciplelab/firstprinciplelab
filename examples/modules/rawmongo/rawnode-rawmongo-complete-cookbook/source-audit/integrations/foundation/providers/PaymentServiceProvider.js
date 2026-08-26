'use strict';

// src/foundation/providers/PaymentServiceProvider.js

import { allowsBackgroundAutoStart } from '../lifecycle/InvocationContext.js';
import {
  createPaymentStudio,
  registerPaymentStudioCommands,
} from '../../payment/studio/index.js';

import {
  PaymentManager,
  PaymentConfiguration,
  PaymentProvider,
  ProviderRegistry,
  PaymentHttpTransport,
  PaymentValidator,
  PaymentMetrics,
  PaymentLogger,
  PaymentAudit,
  PaymentHealth,
  PaymentRedactor,
  EncryptionKeyring,
  CredentialResolver,
  PaymentLedger,
  ReconciliationService,
  PaymentReportService,
  ExchangeRateManager,
  PaymentEventPublisher,
  OutboxDispatcher,
  PaymentContext,
  PaymentContextManager,
  PaymentWebhookController,
  WebhookProcessor,
  StripeWebhookVerifier,
  WebhookOrderingGuard,
  RetryPolicy,
  CircuitBreaker,
  CircuitBreakerRegistry,
  Bulkhead,
  IdempotencyManager,
  MemoryPaymentQueue,
  RedisStreamPaymentQueue,
  MemoryIdempotencyStore,
  MemoryPaymentStore,
  MemoryPaymentAttemptStore,
  MemoryLedgerStore,
  MemoryWebhookInboxStore,
  MemoryOutboxStore,
  RawMongoPaymentStore,
  RawMongoPaymentAttemptStore,
  RawMongoLedgerStore,
  RawMongoWebhookInboxStore,
  RawMongoOutboxStore,
  RawMongoIdempotencyStore,
  RedisIdempotencyStore,
  StripeProvider,
  FakePaymentProvider,
  Money,
  PaymentResult,
  PaymentStatus,
  PaymentError,
  PaymentConfigurationError,
  PaymentValidationError,
  PaymentPersistenceError,
  PaymentSecurityError,
  ProviderError,
  ProviderUnavailableError,
  ProviderTimeoutError,
  ProviderRateLimitError,
  ProviderCapabilityError,
  IdempotencyRequiredError,
  IdempotencyConflictError,
  IdempotencyInProgressError,
  IdempotencyWaitTimeoutError,
  WebhookSignatureError,
  WebhookReplayError,
  QueueOverloadedError,
  QueueTimeoutError,
  CircuitOpenError,
  PaymentStateConflictError,
  PaymentAbortError,
} from '#payment';

/* -------------------------------------------------------------------------- */
/* Constants                                                                  */
/* -------------------------------------------------------------------------- */

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enable', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disable', 'disabled']);
const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const DURABLE_PROFILES = new Set(['enterprise', 'production']);
const DURABLE_STORE_NAMES = Object.freeze(['payment', 'ledger', 'webhooks', 'outbox']);
const REDIS_QUEUE_DRIVERS = new Set(['redis', 'redis-stream']);
const BINDING_POLICIES = new Set(['preserve', 'replace', 'error']);
const ROUTE_COLLISION_POLICIES = new Set(['skip', 'error']);
const COMMAND_TAG = 'console.command';
const PAYMENT_SERVICE_TAG = 'payment.service';
const PAYMENT_HEALTH_TAG = 'payment.health';
const PAYMENT_PROVIDER_TAG = 'payment.provider';
const SENSITIVE_KEY = /(?:secret|token|password|passwd|private[_-]?key|api[_-]?key|credential|authorization|cookie|encryption[_-]?key|webhook[_-]?secret)/i;
const PLACEHOLDER_SECRET = /(?:change[_-]?me|replace[_-]?me|your[_-]?(?:key|secret)|example|placeholder|dummy)/i;

const FRAMEWORK_CONFIG_KEYS = Object.freeze([
  'framework',
  'integration',
  'serviceProvider',
  'providerIntegration',
  'commands',
  'readiness',
  'studio',
]);

const PAYMENT_BINDINGS = Object.freeze([
  'payment.manager',
  'payment',
  'payments',
  'pay',
  'payment.configuration',
  'payment.config',
  'payment.settings',
  'payment.providers',
  'payment.provider.registry',
  'payment.transport',
  'payment.store',
  'payment.attempts',
  'payment.ledger',
  'payment.idempotency',
  'payment.webhooks',
  'payment.webhook.controller',
  'payment.queue',
  'payment.events',
  'payment.outbox',
  'payment.outbox.dispatcher',
  'payment.metrics',
  'payment.audit',
  'payment.health',
  'payment.reports',
  'payment.reconciliation',
  'payment.exchange',
  'payment.context',
  'payment.validator',
  'payment.cache',
  'payment.retry',
  'payment.circuits',
  'payment.bulkhead',
  'payment.keyring',
  'payment.execute',
  'payment.using',
  'payment.forTenant',
  'payment.driver',
  'payment.webhook',
  'payment.doctor',
  'payment.health.check',
  'payment.snapshot',
  'payment.prometheus',
  'payment.flushOutbox',
  'payment.close',
  'payment.extend',
  'payment.registerProvider',
  'payment.runWithContext',

  // RawNode Payment Studio application, receipt, preview, and operations layer.
  'payment.studio',
  'payment.studio.registry',
  'payment.studio.stories',
  'payment.studio.renderer',
  'payment.studio.receipts',
  'payment.studio.integrity',
  'payment.studio.projector',
  'payment.studio.delivery',
  'payment.studio.approvals',
  'payment.studio.guard',
  'payment.studio.execution',
  'payment.studio.timeline',
  'payment.studio.queue',
  'payment.studio.reconciliation',
  'payment.studio.disputes',
  'payment.studio.settlements',
  'payment.studio.preview',
  'payment.studio.generator',
  'payment.studio.events',
  'payment.studio.manifest',
  'payment.studio.snapshots',
  'payment.studio.scenarios',
  'payment.studio.health',
  'payment.studio.metrics',
  'payment.receipt.create',
  'payment.receipt.get',
  'payment.receipt.verify',
  'payment.receipt.render',
  'payment.receipt.deliver',
]);

const PAYMENT_PRIMITIVES = Object.freeze({
  PaymentManager,
  PaymentConfiguration,
  PaymentProvider,
  ProviderRegistry,
  PaymentHttpTransport,
  PaymentValidator,
  PaymentMetrics,
  PaymentLogger,
  PaymentAudit,
  PaymentHealth,
  PaymentRedactor,
  EncryptionKeyring,
  CredentialResolver,
  PaymentLedger,
  ReconciliationService,
  PaymentReportService,
  ExchangeRateManager,
  PaymentEventPublisher,
  OutboxDispatcher,
  PaymentContext,
  PaymentContextManager,
  PaymentWebhookController,
  WebhookProcessor,
  StripeWebhookVerifier,
  WebhookOrderingGuard,
  RetryPolicy,
  CircuitBreaker,
  CircuitBreakerRegistry,
  Bulkhead,
  IdempotencyManager,
  MemoryPaymentQueue,
  RedisStreamPaymentQueue,
  MemoryIdempotencyStore,
  MemoryPaymentStore,
  MemoryPaymentAttemptStore,
  MemoryLedgerStore,
  MemoryWebhookInboxStore,
  MemoryOutboxStore,
  RawMongoPaymentStore,
  RawMongoPaymentAttemptStore,
  RawMongoLedgerStore,
  RawMongoWebhookInboxStore,
  RawMongoOutboxStore,
  RawMongoIdempotencyStore,
  RedisIdempotencyStore,
  StripeProvider,
  FakePaymentProvider,
  Money,
  PaymentResult,
  PaymentStatus,
});

const PAYMENT_ERRORS = Object.freeze({
  PaymentError,
  PaymentConfigurationError,
  PaymentValidationError,
  PaymentPersistenceError,
  PaymentSecurityError,
  ProviderError,
  ProviderUnavailableError,
  ProviderTimeoutError,
  ProviderRateLimitError,
  ProviderCapabilityError,
  IdempotencyRequiredError,
  IdempotencyConflictError,
  IdempotencyInProgressError,
  IdempotencyWaitTimeoutError,
  WebhookSignatureError,
  WebhookReplayError,
  QueueOverloadedError,
  QueueTimeoutError,
  CircuitOpenError,
  PaymentStateConflictError,
  PaymentAbortError,
});

/* -------------------------------------------------------------------------- */
/* Provider-specific errors                                                   */
/* -------------------------------------------------------------------------- */

export class PaymentServiceProviderError extends PaymentError {
  constructor(message = 'RawNode Payment service provider failed.', options = {}) {
    super(message, {
      ...options,
      name: 'PaymentServiceProviderError',
      code: options.code || 'PAYMENT_SERVICE_PROVIDER_ERROR',
      status: options.status || 500,
    });
  }
}

export class PaymentServiceProviderConfigurationError extends PaymentConfigurationError {
  constructor(message = 'RawNode Payment service provider configuration is invalid.', options = {}) {
    super(message, {
      ...options,
      code: options.code || 'PAYMENT_SERVICE_PROVIDER_CONFIG_INVALID',
      status: 500,
    });
    this.name = 'PaymentServiceProviderConfigurationError';
  }
}

/* -------------------------------------------------------------------------- */
/* Tiny utilities                                                             */
/* -------------------------------------------------------------------------- */

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function cloneValue(value, seen = new Map()) {
  if (value == null || typeof value !== 'object') return value;
  if (Buffer.isBuffer(value)) return Buffer.from(value);
  if (value instanceof Date) return new Date(value.getTime());
  if (value instanceof URL) return new URL(value.href);
  if (ArrayBuffer.isView(value)) return value.slice ? value.slice() : value;
  if (value instanceof ArrayBuffer) return value.slice(0);
  if (seen.has(value)) return seen.get(value);

  if (Array.isArray(value)) {
    const output = [];
    seen.set(value, output);
    for (const item of value) output.push(cloneValue(item, seen));
    return output;
  }

  if (!isPlainObject(value)) return value;

  const output = {};
  seen.set(value, output);
  for (const [key, item] of Object.entries(value)) {
    if (BLOCKED_KEYS.has(key)) continue;
    output[key] = cloneValue(item, seen);
  }
  return output;
}

function deepMerge(...sources) {
  const output = {};
  for (const source of sources) {
    if (!isPlainObject(source)) continue;
    for (const [key, value] of Object.entries(source)) {
      if (BLOCKED_KEYS.has(key) || value === undefined) continue;
      if (isPlainObject(value)) {
        output[key] = deepMerge(isPlainObject(output[key]) ? output[key] : {}, value);
      } else {
        output[key] = cloneValue(value);
      }
    }
  }
  return output;
}

function deepGet(object, path, fallback) {
  if (!object || typeof path !== 'string' || !path) return fallback;
  let current = object;
  for (const part of path.split('.')) {
    if (current == null || typeof current !== 'object') return fallback;
    current = current[part];
  }
  return current === undefined ? fallback : current;
}

function configGet(config, key, fallback) {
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

function firstDefined(...values) {
  for (const value of values) {
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return undefined;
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

function parseList(value, fallback = []) {
  if (Array.isArray(value)) {
    const output = value.map((item) => String(item).trim()).filter(Boolean);
    return output.length ? output : fallback;
  }
  if (typeof value !== 'string') return fallback;
  const output = value.split(',').map((item) => item.trim()).filter(Boolean);
  return output.length ? output : fallback;
}

function parseJson(value, fallback = undefined) {
  if (isPlainObject(value) || Array.isArray(value)) return cloneValue(value);
  if (typeof value !== 'string' || !value.trim()) return fallback;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function toNumber(value, fallback) {
  const number = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function toInt(value, fallback, min = Number.MIN_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER) {
  const number = toNumber(value, fallback);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(number)));
}

function envString(name, env = process.env) {
  const value = env?.[name];
  if (value == null) return undefined;
  const normalized = String(value).trim();
  return normalized ? normalized : undefined;
}

function envBool(name, env = process.env) {
  const value = envString(name, env);
  return value === undefined ? undefined : parseBool(value, undefined);
}

function envInt(name, env = process.env) {
  const value = envString(name, env);
  if (value === undefined) return undefined;
  const number = Number(value);
  return Number.isFinite(number) ? Math.trunc(number) : undefined;
}

function normalizeEnum(value, allowed, fallback) {
  const normalized = String(value || fallback).trim().toLowerCase();
  return allowed.has(normalized) ? normalized : fallback;
}

function withoutFrameworkKeys(input) {
  const output = cloneValue(isPlainObject(input) ? input : {});
  for (const key of FRAMEWORK_CONFIG_KEYS) delete output[key];
  return output;
}

function safeError(error) {
  if (!error) return null;
  const json = typeof error.toJSON === 'function' ? error.toJSON() : null;
  return {
    name: error.name || json?.name || 'Error',
    code: error.code || json?.code || null,
    message: error.message || json?.message || String(error),
    status: error.status || json?.status || null,
    retryable: error.retryable === true || json?.retryable === true,
    ambiguous: error.ambiguous === true || json?.ambiguous === true,
  };
}

function redactValue(value, key = '', seen = new Map()) {
  if (SENSITIVE_KEY.test(String(key))) {
    if (value == null || value === '') return value;
    if (Array.isArray(value)) return value.map(() => '[redacted]');
    if (typeof value === 'function' || (value && typeof value.resolve === 'function')) return '[resolver]';
    return '[redacted]';
  }
  if (value == null || typeof value !== 'object') return value;
  if (seen.has(value)) return '[circular]';
  if (Buffer.isBuffer(value)) return `[buffer:${value.length}]`;
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) {
    seen.set(value, true);
    return value.map((item) => redactValue(item, key, seen));
  }
  if (!isPlainObject(value)) return `[${value.constructor?.name || 'object'}]`;

  const output = {};
  seen.set(value, true);
  for (const [childKey, child] of Object.entries(value)) {
    if (BLOCKED_KEYS.has(childKey)) continue;
    output[childKey] = redactValue(child, childKey, seen);
  }
  return output;
}

function resolveLogger(app) {
  const logger = safeResolve(app, 'logger', null);
  if (logger && (typeof logger.info === 'function' || typeof logger.log === 'function')) return logger;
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

function isBound(app, key) {
  try {
    if (typeof app?.bound === 'function') return app.bound(key);
    if (typeof app?.container?.has === 'function') return app.container.has(key);
  } catch {
    // ignore
  }
  return false;
}

function safeResolve(app, key, fallback = null) {
  try {
    if (typeof app?.tryResolve === 'function') return app.tryResolve(key, fallback);
    if (typeof app?.container?.has === 'function' && !app.container.has(key)) return fallback;
    if (typeof app?.resolve === 'function') {
      const value = app.resolve(key);
      return value === undefined ? fallback : value;
    }
    if (typeof app?.container?.resolve === 'function') {
      const value = app.container.resolve(key);
      return value === undefined ? fallback : value;
    }
  } catch {
    // ignore
  }
  return fallback;
}

function resolveRequired(app, key) {
  const value = safeResolve(app, key, undefined);
  if (value === undefined || value === null) {
    throw new PaymentServiceProviderError(`Application binding [${key}] is not available.`, {
      code: 'PAYMENT_BINDING_MISSING',
      details: { binding: key },
    });
  }
  return value;
}

function forgetBinding(app, key) {
  try { app?.container?.unalias?.(key); } catch {}
  try { app?.container?.forget?.(key); } catch {}
}

function prepareBinding(app, key, policy) {
  if (!isBound(app, key)) return true;
  if (policy === 'preserve') return false;
  if (policy === 'replace') {
    forgetBinding(app, key);
    return true;
  }
  throw new PaymentServiceProviderConfigurationError(`Application binding [${key}] already exists.`, {
    code: 'PAYMENT_BINDING_COLLISION',
    details: { binding: key, policy },
  });
}

function bindSingleton(app, key, factory, policy = 'preserve') {
  if (!prepareBinding(app, key, policy)) return false;
  if (typeof app?.singleton === 'function') app.singleton(key, factory);
  else if (typeof app?.container?.singleton === 'function') app.container.singleton(key, factory);
  else throw new PaymentServiceProviderError(`Application container cannot bind [${key}].`, { code: 'PAYMENT_CONTAINER_UNSUPPORTED' });
  return true;
}

function bindInstance(app, key, value, policy = 'preserve') {
  if (!prepareBinding(app, key, policy)) return false;
  if (typeof app?.instance === 'function') app.instance(key, value);
  else if (typeof app?.container?.instance === 'function') app.container.instance(key, value);
  else return bindSingleton(app, key, () => value, policy);
  return true;
}

function bindAlias(app, alias, target, policy = 'preserve') {
  if (!prepareBinding(app, alias, policy)) return false;
  if (typeof app?.alias === 'function') app.alias(alias, target);
  else if (typeof app?.container?.alias === 'function') app.container.alias(alias, target);
  else bindSingleton(app, alias, () => resolveRequired(app, target), policy);
  return true;
}

function tagBinding(app, key, ...tags) {
  try {
    if (typeof app?.tag === 'function') return app.tag(key, ...tags);
    if (typeof app?.container?.tag === 'function') return app.container.tag(key, ...tags);
  } catch {
    // optional integration
  }
  return null;
}

async function dispatch(app, name, payload) {
  const events = safeResolve(app, 'events', null);
  if (!events) return null;
  try {
    if (typeof events.dispatchAsync === 'function') return await events.dispatchAsync(name, payload);
    if (typeof events.dispatch === 'function') return await events.dispatch(name, payload);
    if (typeof events.emit === 'function') return events.emit(name, payload);
  } catch {
    // Payment provider lifecycle events must not destabilize the service lifecycle.
  }
  return null;
}

function withTimeout(work, timeoutMs, label, options = {}) {
  const timeout = Number(timeoutMs || 0);
  if (!(timeout > 0)) return Promise.resolve(work);

  let timer;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const error = new PaymentServiceProviderError(`${label} exceeded ${timeout}ms.`, {
        code: options.code || 'PAYMENT_PROVIDER_LIFECYCLE_TIMEOUT',
        status: 504,
      });
      reject(error);
    }, timeout);
    timer.unref?.();
  });

  return Promise.race([Promise.resolve(work), timeoutPromise]).finally(() => clearTimeout(timer));
}

function applicationRoot(app) {
  for (const value of [app?.rootPath, app?.basePath]) {
    try {
      const resolved = typeof value === 'function' ? value.call(app) : value;
      if (resolved) return String(resolved);
    } catch {
      // fall back below
    }
  }
  return process.cwd();
}

function isProductionEnvironment(environment) {
  return String(environment || '').toLowerCase() === 'production';
}

function normalizeProviderFrameworkConfig(rawPayment, config, env, configuration) {
  const environment = configuration.get('environment', env.PAYMENT_ENVIRONMENT || env.APP_ENV || env.NODE_ENV || 'development');
  const runtimeEnvironment = env.APP_ENV || env.NODE_ENV || environment || 'development';
  const production = isProductionEnvironment(runtimeEnvironment) || isProductionEnvironment(environment);
  const profile = configuration.profile?.name || configuration.get('profile', 'v1');
  const durableProfile = DURABLE_PROFILES.has(profile);

  const framework = deepMerge(
    isPlainObject(configGet(config, 'paymentProvider', {})) ? configGet(config, 'paymentProvider', {}) : {},
    isPlainObject(rawPayment.framework) ? rawPayment.framework : {},
    isPlainObject(rawPayment.integration) ? rawPayment.integration : {},
    isPlainObject(rawPayment.serviceProvider) ? rawPayment.serviceProvider : {},
  );

  const enabled = firstDefined(
    envBool('PAYMENT_ENABLED', env),
    framework.enabled,
    true,
  );

  const failFast = firstDefined(
    envBool('PAYMENT_FAIL_FAST', env),
    framework.failFast,
    production || durableProfile,
  );

  const strictConfig = firstDefined(
    envBool('PAYMENT_STRICT_CONFIG', env),
    framework.strictConfig,
    production || durableProfile,
  );

  const bindingCollision = normalizeEnum(
    firstDefined(envString('PAYMENT_BINDING_COLLISION', env), framework.bindingCollision),
    BINDING_POLICIES,
    production ? 'error' : 'preserve',
  );

  const routeCollision = normalizeEnum(
    firstDefined(envString('PAYMENT_WEBHOOK_ROUTE_COLLISION', env), framework.routeCollision),
    ROUTE_COLLISION_POLICIES,
    production ? 'error' : 'skip',
  );

  const queue = configuration.get('queue', {});
  const outbox = configuration.get('outbox', {});
  const webhooks = configuration.get('webhooks', {});

  return Object.freeze({
    enabled: parseBool(enabled, true),
    required: parseBool(firstDefined(envBool('PAYMENT_REQUIRED', env), framework.required, false), false),
    eager: parseBool(firstDefined(envBool('PAYMENT_EAGER', env), framework.eager, true), true),
    failFast: parseBool(failFast, production || durableProfile),
    strictConfig: parseBool(strictConfig, production || durableProfile),
    bootSummary: parseBool(firstDefined(envBool('PAYMENT_BOOT_SUMMARY', env), framework.bootSummary, true), true),
    registerCommands: parseBool(firstDefined(envBool('PAYMENT_REGISTER_COMMANDS', env), framework.registerCommands, true), true),
    registerRoutes: parseBool(firstDefined(envBool('PAYMENT_REGISTER_ROUTES', env), framework.registerRoutes, true), true),
    registerReadiness: parseBool(firstDefined(envBool('PAYMENT_READINESS', env), framework.registerReadiness, true), true),
    registerAppHelpers: parseBool(firstDefined(envBool('PAYMENT_APP_HELPERS', env), framework.registerAppHelpers, true), true),
    autoloadTaggedProviders: parseBool(firstDefined(envBool('PAYMENT_AUTOLOAD_PROVIDERS', env), framework.autoloadTaggedProviders, true), true),
    startQueueWorker: parseBool(firstDefined(envBool('PAYMENT_QUEUE_WORKER', env), framework.startQueueWorker, queue.worker, false), false),
    startOutbox: parseBool(firstDefined(envBool('PAYMENT_OUTBOX_AUTOSTART', env), framework.startOutbox, outbox.autoStart, production), production),
    healthCheckOnBoot: parseBool(firstDefined(envBool('PAYMENT_HEALTH_CHECK_ON_BOOT', env), framework.healthCheckOnBoot, production || durableProfile), production || durableProfile),
    healthCritical: parseBool(firstDefined(envBool('PAYMENT_READINESS_CRITICAL', env), framework.healthCritical, production || durableProfile), production || durableProfile),
    healthTimeoutMs: toInt(firstDefined(envInt('PAYMENT_HEALTH_TIMEOUT_MS', env), framework.healthTimeoutMs, 10_000), 10_000, 100),
    shutdownTimeoutMs: toInt(firstDefined(envInt('PAYMENT_SHUTDOWN_TIMEOUT_MS', env), framework.shutdownTimeoutMs, 30_000), 30_000, 1_000),
    rawWebhookRoute: parseBool(firstDefined(envBool('PAYMENT_WEBHOOK_RAW_ROUTE', env), framework.rawWebhookRoute, true), true),
    webhookRouteRequired: parseBool(firstDefined(envBool('PAYMENT_WEBHOOK_ROUTE_REQUIRED', env), framework.webhookRouteRequired, production && webhooks.enabled !== false), production && webhooks.enabled !== false),
    webhookRouteName: String(firstDefined(envString('PAYMENT_WEBHOOK_ROUTE_NAME', env), framework.webhookRouteName, 'payment.webhooks.receive')),
    routeCollision,
    bindingCollision,
    allowMemoryStores: parseBool(firstDefined(envBool('PAYMENT_ALLOW_MEMORY_STORES', env), framework.allowMemoryStores, !durableProfile), !durableProfile),
    requireWebhookSecrets: parseBool(firstDefined(envBool('PAYMENT_REQUIRE_WEBHOOK_SECRETS', env), framework.requireWebhookSecrets, production), production),
    allowSandboxKeysInProduction: parseBool(firstDefined(envBool('PAYMENT_ALLOW_SANDBOX_KEYS_IN_PRODUCTION', env), framework.allowSandboxKeysInProduction, false), false),
    redisConnection: firstDefined(envString('PAYMENT_REDIS_CONNECTION', env), framework.redisConnection, null),
    databaseBinding: firstDefined(envString('PAYMENT_DATABASE_BINDING', env), framework.databaseBinding, 'db'),
    auditBinding: firstDefined(envString('PAYMENT_AUDIT_BINDING', env), framework.auditBinding, 'audit.sink'),
    tenantResolverBinding: firstDefined(envString('PAYMENT_WEBHOOK_TENANT_RESOLVER', env), framework.tenantResolverBinding, 'payment.webhook.tenantResolver'),
    providerTag: firstDefined(envString('PAYMENT_PROVIDER_TAG', env), framework.providerTag, PAYMENT_PROVIDER_TAG),
    duplicateProviderPolicy: firstDefined(envString('PAYMENT_DUPLICATE_PROVIDER_POLICY', env), framework.duplicateProviderPolicy, production ? 'error' : 'preserve'),
    environment,
    runtimeEnvironment,
    production,
    profile,
    durableProfile,
  });
}

function normalizePaymentSettings(config, app, env = process.env) {
  const primary = configGet(config, 'payment', undefined);
  const legacy = configGet(config, 'payments', undefined);
  const rawPayment = deepMerge(
    isPlainObject(legacy) ? legacy : {},
    isPlainObject(primary) ? primary : {},
  );

  const managerInput = withoutFrameworkKeys(rawPayment);
  const configuration = new PaymentConfiguration(managerInput, {
    profile: managerInput.profile || env.PAYMENT_PROFILE,
    env,
  });

  const framework = normalizeProviderFrameworkConfig(rawPayment, config, env, configuration);
  const stores = configuration.get('stores', {});
  const queueDriver = String(configuration.get('queue.driver', 'memory')).toLowerCase();
  const eventsPublishRedis = configuration.get('events.publishRedis', false) === true;

  const requiresMongo = DURABLE_STORE_NAMES.some((name) => String(stores[name] || 'memory').toLowerCase() === 'rawmongo')
    || String(stores.idempotency || 'memory').toLowerCase() === 'rawmongo';
  const requiresRedis = String(stores.idempotency || 'memory').toLowerCase() === 'redis'
    || REDIS_QUEUE_DRIVERS.has(queueDriver)
    || eventsPublishRedis;

  return {
    framework,
    rawPayment,
    managerInput,
    configuration,
    requirements: Object.freeze({ requiresMongo, requiresRedis, queueDriver }),
  };
}

function publicSettings(state) {
  return Object.freeze({
    framework: { ...state.framework },
    requirements: { ...state.requirements },
    configuration: redactValue(state.configuration.toJSON()),
  });
}

function hasPlaceholderSecret(value) {
  if (typeof value !== 'string') return false;
  const normalized = value.trim();
  return normalized.length > 0 && PLACEHOLDER_SECRET.test(normalized);
}

function validatePaymentPolicy(state) {
  const { framework, configuration, requirements } = state;
  const diagnostics = configuration.diagnose();
  const issues = diagnostics.issues.map((item) => ({ ...item }));
  const warnings = diagnostics.warnings.map((item) => ({ ...item }));
  const stores = configuration.get('stores', {});

  if (framework.durableProfile && !framework.allowMemoryStores) {
    for (const [name, driver] of Object.entries(stores)) {
      if (String(driver || 'memory').toLowerCase() === 'memory') {
        issues.push({
          code: 'PAYMENT_MEMORY_STORE_FORBIDDEN',
          store: name,
          message: `Payment store [${name}] must be durable in profile [${framework.profile}].`,
        });
      }
    }
  }

  const queueDriver = requirements.queueDriver;
  if (framework.startQueueWorker && !REDIS_QUEUE_DRIVERS.has(queueDriver)) {
    const target = framework.strictConfig ? issues : warnings;
    target.push({
      code: 'PAYMENT_QUEUE_WORKER_DRIVER_INVALID',
      message: 'The long-running payment queue worker requires the Redis Stream queue driver.',
    });
  }

  const providers = configuration.get('providers', {});
  const stripe = providers.stripe || null;
  if (stripe?.enabled !== false) {
    const apiKey = stripe.apiKey;
    if (framework.production && typeof apiKey === 'string') {
      if (hasPlaceholderSecret(apiKey)) {
        issues.push({ code: 'PAYMENT_STRIPE_PLACEHOLDER_KEY', message: 'Stripe is configured with a placeholder credential.' });
      }
      if (!framework.allowSandboxKeysInProduction && /^sk_test_/i.test(apiKey)) {
        issues.push({ code: 'PAYMENT_STRIPE_SANDBOX_KEY_IN_PRODUCTION', message: 'A Stripe sandbox key cannot be used in the production payment environment.' });
      }
    }

    if (configuration.get('webhooks.enabled', true) && framework.requireWebhookSecrets) {
      const secrets = parseList(stripe.webhookSecrets || stripe.webhookSecret || [], []);
      if (!secrets.length) {
        issues.push({ code: 'PAYMENT_WEBHOOK_SECRET_MISSING', provider: 'stripe', message: 'Stripe webhook verification secrets are required.' });
      } else if (secrets.some(hasPlaceholderSecret)) {
        issues.push({ code: 'PAYMENT_WEBHOOK_PLACEHOLDER_SECRET', provider: 'stripe', message: 'Stripe webhook verification contains a placeholder secret.' });
      }
    }
  }

  const encryptionKey = configuration.get('security.encryptionKey');
  if (framework.production && typeof encryptionKey === 'string' && encryptionKey.length > 0 && encryptionKey.length < 32) {
    issues.push({ code: 'PAYMENT_ENCRYPTION_KEY_TOO_SHORT', message: 'PAYMENT_ENCRYPTION_KEY must contain at least 32 characters in production.' });
  }

  return {
    ok: issues.length === 0,
    profile: framework.profile,
    requirements,
    issues,
    warnings,
  };
}

/* -------------------------------------------------------------------------- */
/* Artisan-like framework commands                                            */
/* -------------------------------------------------------------------------- */

function printCommand(value, options = {}) {
  if (options.returnValue === true || options.silent === true) return value;
  const output = options.output || process.stdout;
  const text = typeof value === 'string' && options.json === false
    ? value
    : JSON.stringify(value, null, 2);
  output.write(`${text}\n`);
  return value;
}

function commandArgument(input, key, index = 0, fallback = null) {
  if (typeof input === 'string' || typeof input === 'number') return input;
  if (Array.isArray(input)) return input[index] ?? fallback;
  return input?.[key] ?? input?.args?.[key] ?? input?.args?.[index] ?? fallback;
}

class PaymentFrameworkCommand {
  constructor(app) {
    this.app = app;
  }

  manager() {
    return resolveRequired(this.app, 'payment.manager');
  }

  output(value, options = {}) {
    return printCommand(value, options);
  }
}

class PaymentDoctorCommand extends PaymentFrameworkCommand {
  constructor(app) { super(app); this.signature = 'payment:doctor {--json}'; this.description = 'Inspect payment configuration, providers, stores, queue, ledger, webhooks, and transport health.'; }
  async handle(options = {}) { return this.output(await this.manager().doctor(), options); }
}

class PaymentHealthCommand extends PaymentFrameworkCommand {
  constructor(app) { super(app); this.signature = 'payment:health {--json}'; this.description = 'Run the complete payment readiness check.'; }
  async handle(options = {}) { return this.output(await this.manager().health(), options); }
}

class PaymentProvidersCommand extends PaymentFrameworkCommand {
  constructor(app) { super(app); this.signature = 'payment:providers {--json}'; this.description = 'List payment providers, capabilities, source, version, and health.'; }
  async handle(options = {}) {
    const manager = this.manager();
    return this.output({ providers: manager.registry.list(), health: await manager.registry.health() }, options);
  }
}

class PaymentMetricsCommand extends PaymentFrameworkCommand {
  constructor(app) { super(app); this.signature = 'payment:metrics {--prometheus} {--json}'; this.description = 'Print bounded payment metrics as JSON or Prometheus text.'; }
  async handle(options = {}) {
    const manager = this.manager();
    const prometheus = options.prometheus === true || options.format === 'prometheus';
    return this.output(prometheus ? manager.prometheus() : manager.metrics.snapshot(), { ...options, json: !prometheus });
  }
}

class PaymentReportCommand extends PaymentFrameworkCommand {
  constructor(app) { super(app); this.signature = 'payment:report {--json}'; this.description = 'Summarize payment outcomes by provider, operation, status, and currency.'; }
  async handle(options = {}) { return this.output(await this.manager().reports.summary(options), options); }
}

class PaymentAttemptsCommand extends PaymentFrameworkCommand {
  constructor(app) { super(app); this.signature = 'payment:attempts {operationId?} {--json}'; this.description = 'Inspect redacted provider attempts for an operation.'; }
  async handle(input = {}, options = {}) {
    const operationId = commandArgument(input, 'operationId', 0, options.operationId);
    return this.output(await this.manager().reports.attempts({ ...options, operationId }), options);
  }
}

class PaymentLedgerVerifyCommand extends PaymentFrameworkCommand {
  constructor(app) { super(app); this.signature = 'payment:ledger:verify {--json}'; this.description = 'Verify the tamper-evident payment ledger hash chain.'; }
  async handle(options = {}) { return this.output(await this.manager().ledger.verify(options), options); }
}

class PaymentOutboxFlushCommand extends PaymentFrameworkCommand {
  constructor(app) { super(app); this.signature = 'payment:outbox:flush {limit?} {--json}'; this.description = 'Claim and publish pending payment outbox records.'; }
  async handle(input = 100, options = {}) {
    const limit = toInt(commandArgument(input, 'limit', 0, options.limit || 100), 100, 1, 100_000);
    return this.output(await this.manager().flushOutbox(limit), options);
  }
}

class PaymentWebhookFailuresCommand extends PaymentFrameworkCommand {
  constructor(app) { super(app); this.signature = 'payment:webhooks:failed {--limit=100} {--json}'; this.description = 'List failed webhook inbox records without exposing secrets.'; }
  async handle(options = {}) {
    const limit = toInt(options.limit, 100, 1, 10_000);
    return this.output(await this.manager().webhookInbox.list({ status: 'failed', limit }), options);
  }
}

class PaymentWebhookReplayCommand extends PaymentFrameworkCommand {
  constructor(app) { super(app); this.signature = 'payment:webhooks:replay {provider} {eventId} {--json}'; this.description = 'Replay one previously verified webhook inbox event.'; }
  async handle(input = {}, eventIdArg = null, options = {}) {
    const provider = commandArgument(input, 'provider', 0, null);
    const eventId = eventIdArg || commandArgument(input, 'eventId', 1, null);
    if (!provider || !eventId) throw new PaymentValidationError('payment:webhooks:replay requires provider and eventId.');
    return this.output(await this.manager().webhooks.replay(provider, eventId, options), options);
  }
}

class PaymentReconcileCommand extends PaymentFrameworkCommand {
  constructor(app) { super(app); this.signature = 'payment:reconcile {provider?} {--json}'; this.description = 'Compare local payment state with provider state and emit mismatch events.'; }
  async handle(input = {}, options = {}) {
    const provider = commandArgument(input, 'provider', 0, options.provider);
    return this.output(await this.manager().reconciliation.reconcile({ ...options, provider }), options);
  }
}

class PaymentQueueCommand extends PaymentFrameworkCommand {
  constructor(app) { super(app); this.signature = 'payment:queue {--json}'; this.description = 'Inspect payment queue pressure, capacity, recovery, and dead-letter configuration.'; }
  async handle(options = {}) { return this.output(this.manager().queue.snapshot?.() || { status: 'unavailable' }, options); }
}

class PaymentSnapshotCommand extends PaymentFrameworkCommand {
  constructor(app) { super(app); this.signature = 'payment:snapshot {--json}'; this.description = 'Print a secret-safe runtime snapshot for diagnostics.'; }
  async handle(options = {}) { return this.output(this.manager().snapshot(), options); }
}

class PaymentConfigCommand extends PaymentFrameworkCommand {
  constructor(app) { super(app); this.signature = 'payment:config {--json}'; this.description = 'Print redacted payment framework and runtime configuration.'; }
  async handle(options = {}) { return this.output(resolveRequired(this.app, 'payment.settings'), options); }
}

const PAYMENT_COMMAND_CLASSES = Object.freeze([
  PaymentDoctorCommand,
  PaymentHealthCommand,
  PaymentProvidersCommand,
  PaymentMetricsCommand,
  PaymentReportCommand,
  PaymentAttemptsCommand,
  PaymentLedgerVerifyCommand,
  PaymentOutboxFlushCommand,
  PaymentWebhookFailuresCommand,
  PaymentWebhookReplayCommand,
  PaymentReconcileCommand,
  PaymentQueueCommand,
  PaymentSnapshotCommand,
  PaymentConfigCommand,
]);

/* -------------------------------------------------------------------------- */
/* Service provider                                                           */
/* -------------------------------------------------------------------------- */

export class RawNodePaymentServiceProvider {
  static dependencies = ['app'];
  static providerId = 'rawnode.payment.enterprise';
  static priority = 20;
  static deferred = false;
  static optionalDependsOn = [
    'MongoServiceProvider',
    'RedisServiceProvider',
    'EventServiceProvider',
    'CacheServiceProvider',
    'RouteServiceProvider',
    'ConsoleServiceProvider',
  ];
  static capabilities = [
    'payments',
    'payment-providers',
    'payment-webhooks',
    'payment-idempotency',
    'payment-ledger',
    'payment-outbox',
    'payment-queue',
    'payment-observability',
    'payment-studio',
    'payment-receipts',
    'payment-scenarios',
  ];
  static provides = PAYMENT_BINDINGS;

  constructor(app) {
    this.app = app;
    this._state = null;
    this._manager = null;
    this._booted = false;
    this._closed = false;
    this._bootPromise = null;
    this._teardownPromise = null;
    this._queueWorkerPromise = null;
    this._queueAbortController = null;
    this._queueWorkerError = null;
    this._routeRegistered = false;
    this._readinessRegistered = false;
    this._livenessRegistered = false;
    this._commandBindings = [];
    this._studioCommandBindings = [];
    this._studio = null;
    this._infrastructure = null;
  }

  register() {
    const config = resolveRequired(this.app, 'config');
    this._state = normalizePaymentSettings(config, this.app, process.env);

    this._validateRegistrationPolicy();
    this._bindConfiguration();
    this._bindManager();
    this._bindSubsystems();
    this._bindOperations();
    this._bindPrimitives();
    this._bindStudio();
    this._bindCommands();
    this._bindAppHelpers();
    this._tagServices();

    void dispatch(this.app, 'payment:provider:registered', {
      enabled: this._state.framework.enabled,
      profile: this._state.framework.profile,
      environment: this._state.framework.environment,
      requirements: this._state.requirements,
    });
  }

  _validateRegistrationPolicy() {
    const policy = validatePaymentPolicy(this._state);
    this._state.policy = policy;

    if (this._state.framework.required && !this._state.framework.enabled) {
      throw new PaymentServiceProviderConfigurationError('Payment is required but PAYMENT_ENABLED=false.', {
        code: 'PAYMENT_REQUIRED_BUT_DISABLED',
      });
    }

    if (!policy.ok && this._state.framework.strictConfig) {
      throw new PaymentServiceProviderConfigurationError('Payment configuration policy validation failed.', {
        code: 'PAYMENT_POLICY_VALIDATION_FAILED',
        details: { issues: policy.issues, warnings: policy.warnings },
      });
    }
  }

  _bindConfiguration() {
    const policy = this._state.framework.bindingCollision;
    bindSingleton(this.app, 'payment.configuration', () => this._configuration(), policy);
    bindAlias(this.app, 'payment.config', 'payment.configuration', policy);
    bindSingleton(this.app, 'payment.settings', () => publicSettings({
      ...this._state,
      configuration: this._configuration(),
    }), policy);
  }

  _bindManager() {
    const policy = this._state.framework.bindingCollision;
    bindSingleton(this.app, 'payment.manager', () => this._createManager(), policy);
    bindAlias(this.app, 'payment', 'payment.manager', policy);
    bindAlias(this.app, 'payments', 'payment.manager', policy);
    bindAlias(this.app, 'pay', 'payment.manager', policy);
  }

  _bindSubsystems() {
    const policy = this._state.framework.bindingCollision;
    const subsystem = (key, selector) => bindSingleton(this.app, key, () => selector(this._getManager()), policy);

    subsystem('payment.providers', (manager) => manager.registry);
    bindAlias(this.app, 'payment.provider.registry', 'payment.providers', policy);
    subsystem('payment.transport', (manager) => manager.transport);
    subsystem('payment.store', (manager) => manager.paymentStore);
    subsystem('payment.attempts', (manager) => manager.attemptStore);
    subsystem('payment.ledger', (manager) => manager.ledger);
    subsystem('payment.idempotency', (manager) => manager.idempotency);
    subsystem('payment.webhooks', (manager) => manager.webhooks);
    subsystem('payment.webhook.controller', (manager) => manager.webhookController);
    subsystem('payment.queue', (manager) => manager.queue);
    subsystem('payment.events', (manager) => manager.events);
    subsystem('payment.outbox', (manager) => manager.outbox);
    subsystem('payment.outbox.dispatcher', (manager) => manager.outboxDispatcher);
    subsystem('payment.metrics', (manager) => manager.metrics);
    subsystem('payment.audit', (manager) => manager.audit);
    subsystem('payment.health', (manager) => manager.healthService);
    subsystem('payment.reports', (manager) => manager.reports);
    subsystem('payment.reconciliation', (manager) => manager.reconciliation);
    subsystem('payment.exchange', (manager) => manager.exchange);
    subsystem('payment.context', (manager) => manager.context);
    subsystem('payment.validator', (manager) => manager.validator);
    subsystem('payment.cache', (manager) => manager.cache);
    subsystem('payment.retry', (manager) => manager.retry);
    subsystem('payment.circuits', (manager) => manager.circuits);
    subsystem('payment.bulkhead', (manager) => manager.bulkhead);
    subsystem('payment.keyring', (manager) => manager.keyring);
  }

  _bindOperations() {
    const policy = this._state.framework.bindingCollision;
    bindSingleton(this.app, 'payment.execute', () => (...args) => this._getManager().execute(...args), policy);
    bindSingleton(this.app, 'payment.using', () => (provider) => this._getManager().using(provider), policy);
    bindSingleton(this.app, 'payment.forTenant', () => (tenantId) => this._getManager().forTenant(tenantId), policy);
    bindSingleton(this.app, 'payment.driver', () => (provider) => this._getManager().driver(provider), policy);
    bindSingleton(this.app, 'payment.webhook', () => (...args) => this._getManager().webhook(...args), policy);
    bindSingleton(this.app, 'payment.doctor', () => () => this._getManager().doctor(), policy);
    bindSingleton(this.app, 'payment.health.check', () => () => this._getManager().health(), policy);
    bindSingleton(this.app, 'payment.snapshot', () => () => this._getManager().snapshot(), policy);
    bindSingleton(this.app, 'payment.prometheus', () => () => this._getManager().prometheus(), policy);
    bindSingleton(this.app, 'payment.flushOutbox', () => (limit) => this._getManager().flushOutbox(limit), policy);
    bindSingleton(this.app, 'payment.close', () => (options) => this._getManager().close(options), policy);
    bindSingleton(this.app, 'payment.extend', () => (name, factory, descriptor = {}) => this._getManager().extend(name, factory, descriptor), policy);
    bindSingleton(this.app, 'payment.registerProvider', () => (name, provider, descriptor = {}) => this._getManager().registerProvider(name, provider, descriptor), policy);
    bindSingleton(this.app, 'payment.runWithContext', () => (context, callback, ...args) => this._getManager().runWithContext(context, callback, ...args), policy);
  }

  _bindPrimitives() {
    const policy = this._state.framework.bindingCollision;

    for (const [name, value] of Object.entries(PAYMENT_PRIMITIVES)) {
      bindSingleton(this.app, name, () => value, policy);
      bindSingleton(this.app, `payment.${name}`, () => value, policy);
    }

    for (const [name, value] of Object.entries(PAYMENT_ERRORS)) {
      bindSingleton(this.app, name, () => value, policy);
      bindSingleton(this.app, `payment.${name}`, () => value, policy);
    }

    bindSingleton(this.app, 'PaymentServiceProviderError', () => PaymentServiceProviderError, policy);
    bindSingleton(this.app, 'PaymentServiceProviderConfigurationError', () => PaymentServiceProviderConfigurationError, policy);
    bindSingleton(this.app, 'payment.PaymentServiceProviderError', () => PaymentServiceProviderError, policy);
    bindSingleton(this.app, 'payment.PaymentServiceProviderConfigurationError', () => PaymentServiceProviderConfigurationError, policy);
  }

  _bindStudio() {
    const policy = this._state.framework.bindingCollision;
    const studio = this._createStudio();

    bindInstance(this.app, 'payment.studio', studio, policy);

    const subsystem = (key, selector) => bindSingleton(
      this.app,
      key,
      () => selector(this._getStudio()),
      policy,
    );

    subsystem('payment.studio.registry', (value) => value.registry);
    subsystem('payment.studio.stories', (value) => value.storiesLoader);
    subsystem('payment.studio.renderer', (value) => value.renderer);
    subsystem('payment.studio.receipts', (value) => value.receipts);
    subsystem('payment.studio.integrity', (value) => value.integrity);
    subsystem('payment.studio.projector', (value) => value.projector);
    subsystem('payment.studio.delivery', (value) => value.delivery);
    subsystem('payment.studio.approvals', (value) => value.approvals);
    subsystem('payment.studio.guard', (value) => value.guard);
    subsystem('payment.studio.execution', (value) => value.execution);
    subsystem('payment.studio.timeline', (value) => value.timeline);
    subsystem('payment.studio.queue', (value) => value.queueOps);
    subsystem('payment.studio.reconciliation', (value) => value.reconciliation);
    subsystem('payment.studio.disputes', (value) => value.disputes);
    subsystem('payment.studio.settlements', (value) => value.settlements);
    subsystem('payment.studio.preview', (value) => value.previewManager);
    subsystem('payment.studio.generator', (value) => value.generator);
    subsystem('payment.studio.events', (value) => value.eventsBridge);
    subsystem('payment.studio.manifest', (value) => value.manifest);
    subsystem('payment.studio.snapshots', (value) => value.snapshots);
    subsystem('payment.studio.scenarios', (value) => value.scenarios);

    bindSingleton(this.app, 'payment.studio.health', () => () => this._getStudio().health(), policy);
    bindSingleton(this.app, 'payment.studio.metrics', () => (options) => this._getStudio().metrics(options), policy);
    bindSingleton(this.app, 'payment.receipt.create', () => (result, options) => this._getStudio().createReceipt(result, options), policy);
    bindSingleton(this.app, 'payment.receipt.get', () => (id) => this._getStudio().getReceipt(id), policy);
    bindSingleton(this.app, 'payment.receipt.verify', () => (input, options) => this._getStudio().verifyReceipt(input, options), policy);
    bindSingleton(this.app, 'payment.receipt.render', () => (id, options) => this._getStudio().renderReceipt(id, options), policy);
    bindSingleton(this.app, 'payment.receipt.deliver', () => (id, options) => this._getStudio().deliverReceipt(id, options), policy);

    if (this._state.framework.registerCommands) {
      const registration = registerPaymentStudioCommands(this.app, studio, {
        collisionPolicy: policy,
      });
      this._studioCommandBindings.push(...registration.bindings);
    }
  }

  _createStudio() {
    if (this._studio) return this._studio;
    const raw = isPlainObject(this._state?.rawPayment?.studio)
      ? this._state.rawPayment.studio
      : {};
    this._studio = createPaymentStudio({
      app: this.app,
      root: applicationRoot(this.app),
      config: raw,
      paymentManager: this._manager,
      logger: resolveLogger(this.app),
      generation: safeResolve(this.app, 'console.generation', null)
        || safeResolve(this.app, 'generation.manager', null),
    });
    return this._studio;
  }

  _getStudio() {
    return this._studio || this._createStudio();
  }

  _bindCommands() {
    if (!this._state.framework.registerCommands) return;
    const policy = this._state.framework.bindingCollision;

    for (const CommandClass of PAYMENT_COMMAND_CLASSES) {
      const command = new CommandClass(this.app);
      const commandName = command.signature.split(/\s+/)[0].replace(/:/g, '.');
      const binding = `command.${commandName}`;
      if (bindInstance(this.app, binding, command, policy)) {
        tagBinding(this.app, binding, COMMAND_TAG, 'payment.command');
        this._commandBindings.push(binding);
      }
    }
  }

  _bindAppHelpers() {
    if (!this._state.framework.registerAppHelpers) return;
    const app = this.app;

    if (typeof app.payment !== 'function') {
      app.payment = (provider = null) => provider ? this._getManager().using(provider) : this._getManager();
    }
    if (typeof app.pay !== 'function') {
      app.pay = (provider = null) => provider ? this._getManager().using(provider) : this._getManager();
    }
    if (typeof app.paymentDriver !== 'function') {
      app.paymentDriver = (provider = null) => this._getManager().driver(provider || this._getManager().defaultProvider());
    }
    if (typeof app.paymentHealth !== 'function') {
      app.paymentHealth = () => this._getManager().health();
    }
    if (typeof app.paymentStudio !== 'function') {
      app.paymentStudio = () => this._getStudio();
    }
    if (typeof app.paymentReceipt !== 'function') {
      app.paymentReceipt = (id) => this._getStudio().getReceipt(id);
    }
    if (typeof app.withPaymentContext !== 'function') {
      app.withPaymentContext = (context, callback, ...args) => this._getManager().runWithContext(context, callback, ...args);
    }
  }

  _tagServices() {
    for (const key of PAYMENT_BINDINGS) {
      if (isBound(this.app, key)) tagBinding(this.app, key, PAYMENT_SERVICE_TAG);
    }
    for (const key of ['payment.health', 'payment.health.check', 'payment.doctor', 'payment.metrics', 'payment.prometheus']) {
      if (isBound(this.app, key)) tagBinding(this.app, key, PAYMENT_HEALTH_TAG);
    }
  }

  _configuration() {
    return this._manager?.configuration || this._state.configuration;
  }

  _getManager() {
    return this._manager || resolveRequired(this.app, 'payment.manager');
  }

  _createManager() {
    if (this._manager) return this._manager;
    if (this._closed) {
      throw new PaymentServiceProviderError('Payment service provider is closed.', {
        code: 'PAYMENT_SERVICE_PROVIDER_CLOSED',
      });
    }

    const configuration = this._configurationWithContainerCredentials();
    const infrastructure = this._resolveInfrastructure(configuration);
    this._infrastructure = infrastructure;

    const logger = resolveLogger(this.app);
    const events = safeResolve(this.app, 'events', null);
    const auditSink = firstDefined(
      safeResolve(this.app, this._state.framework.auditBinding, null),
      safeResolve(this.app, 'payment.audit.sink', null),
      safeResolve(this.app, 'audit', null),
    );
    const tenantResolver = safeResolve(this.app, this._state.framework.tenantResolverBinding, null);
    const injectedProviders = safeResolve(this.app, 'payment.providers.injected', null);

    this._manager = new PaymentManager(configuration, {
      logger,
      events,
      emitter: events?.emit ? events : null,
      redis: infrastructure.redis,
      database: infrastructure.database,
      rawmongo: infrastructure.mongoManager,
      auditSink,
      nodeId: envString('NODE_ID') || this.app?.nodeId || undefined,
      resolveWebhookTenant: typeof tenantResolver === 'function' ? tenantResolver : undefined,
      webhookWorkerId: envString('PAYMENT_WEBHOOK_WORKER_ID') || envString('NODE_ID') || undefined,
      providers: isPlainObject(injectedProviders) ? injectedProviders : undefined,
      startOutbox: false,
    });

    this._state.configuration = this._manager.configuration;
    return this._manager;
  }

  _configurationWithContainerCredentials() {
    const input = cloneValue(this._state.configuration.toJSON());
    const providers = input.providers || {};

    for (const name of Object.keys(providers)) {
      const credential = safeResolve(this.app, `payment.credentials.${name}`, undefined);
      if (credential !== undefined && credential !== null) providers[name].apiKey = credential;

      const webhookSecrets = safeResolve(this.app, `payment.webhook.secrets.${name}`, undefined);
      if (webhookSecrets !== undefined && webhookSecrets !== null) {
        providers[name].webhookSecrets = Array.isArray(webhookSecrets) ? webhookSecrets : [webhookSecrets];
      }
    }

    return new PaymentConfiguration(input, {
      profile: this._state.framework.profile,
      env: process.env,
    });
  }

  _resolveInfrastructure(configuration) {
    const stores = configuration.get('stores', {});
    const queueDriver = String(configuration.get('queue.driver', 'memory')).toLowerCase();
    const eventsPublishRedis = configuration.get('events.publishRedis', false) === true;
    const requiresMongo = DURABLE_STORE_NAMES.some((name) => String(stores[name] || 'memory').toLowerCase() === 'rawmongo')
      || String(stores.idempotency || 'memory').toLowerCase() === 'rawmongo';
    const requiresRedis = String(stores.idempotency || 'memory').toLowerCase() === 'redis'
      || REDIS_QUEUE_DRIVERS.has(queueDriver)
      || eventsPublishRedis;

    const mongoManager = safeResolve(this.app, 'mongo', null) || safeResolve(this.app, 'rawmongo', null);
    let database = safeResolve(this.app, this._state.framework.databaseBinding, null);
    if (!database && mongoManager) {
      database = typeof mongoManager.db === 'function' ? mongoManager.db() : mongoManager;
    }

    const redisManager = safeResolve(this.app, 'redis.manager', null);
    let redis = null;
    if (this._state.framework.redisConnection && redisManager?.connection) {
      redis = redisManager.connection(this._state.framework.redisConnection);
    }
    if (!redis) redis = safeResolve(this.app, 'redis', null) || safeResolve(this.app, 'redis.client', null);

    if (requiresMongo && !database) {
      throw new PaymentServiceProviderConfigurationError('RawMongo is required by the configured payment stores.', {
        code: 'PAYMENT_RAWMONGO_BINDING_REQUIRED',
        details: { stores },
      });
    }

    if (requiresRedis && !redis) {
      throw new PaymentServiceProviderConfigurationError('RawNode Redis is required by the configured payment runtime.', {
        code: 'PAYMENT_REDIS_BINDING_REQUIRED',
        details: { queueDriver, idempotencyStore: stores.idempotency, eventsPublishRedis },
      });
    }

    return { database, mongoManager, redis, redisManager, requiresMongo, requiresRedis };
  }

  async boot(context = {}) {
    if (this._booted) return;
    if (this._bootPromise) return await this._bootPromise;

    this._bootPromise = this._boot(context).finally(() => {
      this._bootPromise = null;
    });
    return await this._bootPromise;
  }

  async _boot(context = {}) {
    const logger = resolveLogger(this.app);
    const startBackground = context.startBackground ?? allowsBackgroundAutoStart(this.app);
    const { framework } = this._state;

    await dispatch(this.app, 'payment:provider:booting', {
      enabled: framework.enabled,
      required: framework.required,
      profile: framework.profile,
      environment: framework.environment,
      requirements: this._state.requirements,
    });

    if (!framework.enabled) {
      //if (framework.bootSummary) log(logger, 'info', '[PaymentServiceProvider] disabled by PAYMENT_ENABLED=false.');
      await dispatch(this.app, 'payment:provider:disabled', { profile: framework.profile });
      this._booted = true;
      return;
    }

    try {
      const mustCreateManager = framework.eager
        || framework.healthCheckOnBoot
        || (startBackground && framework.startQueueWorker)
        || (startBackground && framework.startOutbox);
      const manager = mustCreateManager ? this._getManager() : null;
      const studio = this._studio || (isPlainObject(this._state?.rawPayment?.studio)
        && this._state.rawPayment.studio.enabled !== false
        ? this._getStudio()
        : null);
      if (studio && manager) studio.setPaymentManager(manager);

      if (manager) {
        await this._prepareInfrastructure();
        await this._registerTaggedProviders(manager);
      }

      this._registerReadinessChecks();
      this._registerWebhookRoute();

      if (studio && parseBool(
        firstDefined(envBool('PAYMENT_STUDIO_EAGER', process.env), this._state.rawPayment?.studio?.eager, false),
        false,
      )) {
        await studio.initialize({ discover: true });
      }

      let doctor = null;
      if (manager && framework.healthCheckOnBoot) {
        doctor = await withTimeout(
          manager.doctor(),
          framework.healthTimeoutMs,
          'Payment boot health check',
          { code: 'PAYMENT_BOOT_HEALTH_TIMEOUT' },
        );

        if (!doctor.ok) {
          throw new PaymentServiceProviderError('Payment boot health check failed.', {
            code: 'PAYMENT_BOOT_HEALTH_FAILED',
            details: {
              issues: doctor.issues || [],
              warnings: doctor.warnings || [],
              health: doctor.health || null,
            },
          });
        }
      }

      if (startBackground && manager && framework.startOutbox && manager.configuration.get('outbox.enabled', true) !== false) {
        manager.outboxDispatcher?.start?.();
      }

      if (startBackground && manager && framework.startQueueWorker) this._startQueueWorker(manager, logger);

      if (framework.bootSummary) {
        const mode = manager ? 'ready' : 'lazy';
        const providerNames = manager?.registry?.names?.() || [];
        // log(
        //   logger,
        //   'info',
        //   `[PaymentServiceProvider] ${mode} profile=${framework.profile} `
        //     + `environment=${framework.environment} default=${this._configuration().get('default')} `
        //     + `providers=${providerNames.join(',') || 'none'} queue=${this._configuration().get('queue.driver', 'memory')} `
        //     + `stores=${Object.entries(this._configuration().get('stores', {})).map(([name, driver]) => `${name}:${driver}`).join(',')}.`,
        // );
      }

      this._booted = true;
      await dispatch(this.app, 'payment:provider:ready', {
        profile: framework.profile,
        environment: framework.environment,
        lazy: !manager,
        routeRegistered: this._routeRegistered,
        queueWorker: Boolean(this._queueWorkerPromise),
        doctor,
        snapshot: manager?.snapshot?.() || null,
        studio: studio?.snapshot?.() || null,
      });
    } catch (error) {
      log(logger, framework.failFast ? 'error' : 'warn', '[PaymentServiceProvider] boot failed:', safeError(error));
      await dispatch(this.app, 'payment:provider:failed', { error: safeError(error) });
      if (framework.failFast) throw error;
      this._booted = true;
    }
  }

  async _prepareInfrastructure() {
    const infrastructure = this._infrastructure || this._resolveInfrastructure(this._configuration());
    this._infrastructure = infrastructure;
    const timeoutMs = this._state.framework.healthTimeoutMs;

    if (infrastructure.requiresMongo && infrastructure.mongoManager) {
      const ready = infrastructure.mongoManager.ready || infrastructure.mongoManager.connect;
      if (typeof ready === 'function') {
        await withTimeout(
          ready.call(infrastructure.mongoManager),
          timeoutMs,
          'Payment RawMongo dependency readiness',
          { code: 'PAYMENT_RAWMONGO_READY_TIMEOUT' },
        );
      }
    }

    if (infrastructure.requiresRedis) {
      if (infrastructure.redisManager?.ready) {
        await withTimeout(
          infrastructure.redisManager.ready(this._state.framework.redisConnection || null, { timeoutMs }),
          timeoutMs,
          'Payment Redis dependency readiness',
          { code: 'PAYMENT_REDIS_READY_TIMEOUT' },
        );
      } else if (typeof infrastructure.redis?.connect === 'function' && infrastructure.redis?.isReady?.() !== true) {
        await withTimeout(
          infrastructure.redis.connect(),
          timeoutMs,
          'Payment Redis dependency connection',
          { code: 'PAYMENT_REDIS_READY_TIMEOUT' },
        );
      }
    }
  }

  async _registerTaggedProviders(manager) {
    if (!this._state.framework.autoloadTaggedProviders) return;
    const container = this.app?.container;
    if (!container) return;

    let values = [];
    try {
      if (typeof container.keysTagged === 'function') {
        for (const key of container.keysTagged(this._state.framework.providerTag)) {
          if (String(key).startsWith('payment.')) continue;
          values.push(container.resolve(key));
        }
      } else if (typeof container.tagged === 'function') {
        values = container.tagged(this._state.framework.providerTag);
      }
    } catch (error) {
      throw new PaymentServiceProviderError('Unable to resolve tagged payment providers.', {
        code: 'PAYMENT_TAGGED_PROVIDER_RESOLUTION_FAILED',
        cause: error,
      });
    }

    for (const value of values.flat()) {
      if (!value) continue;
      const descriptorObject = isPlainObject(value) && value.provider ? value : null;
      const provider = descriptorObject?.provider || value;
      const descriptor = descriptorObject?.descriptor || descriptorObject?.options || {};
      const name = String(
        descriptorObject?.name
          || provider?.providerName
          || provider?.name
          || provider?.constructor?.providerName
          || provider?.constructor?.name
          || '',
      ).trim().toLowerCase();

      if (!name) {
        throw new PaymentServiceProviderConfigurationError('A tagged payment provider is missing its provider name.', {
          code: 'PAYMENT_TAGGED_PROVIDER_NAME_MISSING',
        });
      }

      if (manager.registry.has(name)) {
        const policy = String(this._state.framework.duplicateProviderPolicy || 'preserve').toLowerCase();
        if (policy === 'preserve') continue;
        if (policy === 'error') {
          throw new PaymentServiceProviderConfigurationError(`Payment provider [${name}] is already registered.`, {
            code: 'PAYMENT_PROVIDER_DUPLICATE',
            details: { provider: name },
          });
        }
        manager.registry.remove(name);
      }

      if (typeof provider === 'function') manager.extend(name, provider, { source: 'container-tag', ...descriptor });
      else manager.registerProvider(name, provider, { source: 'container-tag', ...descriptor });
    }
  }

  _registerWebhookRoute() {
    const framework = this._state.framework;
    const configuration = this._configuration();
    if (!framework.registerRoutes || configuration.get('webhooks.enabled', true) === false) return;

    const router = safeResolve(this.app, 'router', null);
    if (!router || typeof router.post !== 'function') {
      if (framework.webhookRouteRequired) {
        throw new PaymentServiceProviderError('Payment webhook route is required, but the router is unavailable.', {
          code: 'PAYMENT_WEBHOOK_ROUTER_REQUIRED',
        });
      }
      return;
    }

    const path = configuration.get('webhooks.path', '/webhooks/payment/:provider');
    if (typeof router.has === 'function' && router.has('POST', path)) {
      if (framework.routeCollision === 'skip') return;
      throw new PaymentServiceProviderConfigurationError(`Payment webhook route [POST ${path}] already exists.`, {
        code: 'PAYMENT_WEBHOOK_ROUTE_COLLISION',
        details: { method: 'POST', path },
      });
    }

    router.post(path, async (req, res) => this._getManager().webhookController.handle(req, res));
    if (typeof router.name === 'function') router.name(framework.webhookRouteName);
    if (typeof router.withoutSession === 'function') router.withoutSession();
    if (typeof router.meta === 'function') {
      router.meta({
        module: 'payment',
        rawBody: true,
        securitySensitive: true,
        csrf: false,
      });
    }
    if (framework.rawWebhookRoute && typeof router.raw === 'function') router.raw();

    this._routeRegistered = true;
  }

  _registerReadinessChecks() {
    if (!this._state.framework.registerReadiness) return;
    const readiness = safeResolve(this.app, 'app.readiness', null);
    if (!readiness || typeof readiness.register !== 'function') return;

    if (!this._readinessRegistered) {
      readiness.register('payment', async () => {
        if (!this._state.framework.enabled) {
          return { ok: !this._state.framework.required, status: 'disabled', required: this._state.framework.required };
        }
        return await this._getManager().health();
      }, {
        critical: this._state.framework.healthCritical,
        timeoutMs: this._state.framework.healthTimeoutMs,
        tags: ['readiness', 'payment'],
      });
      this._readinessRegistered = true;
    }

    if (!this._livenessRegistered) {
      readiness.register('payment-runtime', () => {
        const manager = this._manager;
        return {
          ok: !this._closed && manager?.closed !== true && !this._queueWorkerError,
          status: this._closed ? 'closed' : this._queueWorkerError ? 'degraded' : 'alive',
          queueWorkerError: safeError(this._queueWorkerError),
        };
      }, {
        critical: false,
        timeoutMs: 1_000,
        tags: ['liveness', 'payment'],
      });
      this._livenessRegistered = true;
    }
  }

  _startQueueWorker(manager, logger) {
    if (this._queueWorkerPromise) return;
    if (typeof manager.queue?.work !== 'function') {
      const error = new PaymentServiceProviderConfigurationError('Configured payment queue does not expose a durable work() loop.', {
        code: 'PAYMENT_QUEUE_WORKER_UNSUPPORTED',
      });
      if (this._state.framework.strictConfig) throw error;
      log(logger, 'warn', '[PaymentServiceProvider] Queue worker was requested but the configured queue is not a durable worker queue.');
      return;
    }

    this._queueAbortController = new AbortController();
    const signal = this._queueAbortController.signal;
    this._queueWorkerPromise = Promise.resolve(
      manager.queue.work(
        (message) => manager.handleQueuedMessage(message),
        { signal },
      ),
    ).catch(async (error) => {
      if (signal.aborted || this._closed) return;
      this._queueWorkerError = error;
      log(logger, 'error', '[PaymentServiceProvider] Payment queue worker stopped unexpectedly:', safeError(error));
      await dispatch(this.app, 'payment:queue:worker-failed', { error: safeError(error) });
    });
  }

  async teardown() {
    if (this._closed) return;
    if (this._teardownPromise) return await this._teardownPromise;

    this._teardownPromise = this._teardown().finally(() => {
      this._teardownPromise = null;
    });
    return await this._teardownPromise;
  }

  async _teardown() {
    const logger = resolveLogger(this.app);
    const timeoutMs = this._state?.framework?.shutdownTimeoutMs || 30_000;
    this._closed = true;

    await dispatch(this.app, 'payment:provider:tearing-down', {
      queueWorker: Boolean(this._queueWorkerPromise),
      routeRegistered: this._routeRegistered,
      snapshot: this._manager?.snapshot?.() || null,
    });

    this._queueAbortController?.abort(new PaymentAbortError('Payment queue worker is shutting down.'));

    const readiness = safeResolve(this.app, 'app.readiness', null);
    if (readiness?.unregister) {
      if (this._readinessRegistered) readiness.unregister('payment');
      if (this._livenessRegistered) readiness.unregister('payment-runtime');
    }

    const errors = [];
    if (this._studio) {
      try {
        await withTimeout(
          this._studio.close(),
          Math.min(timeoutMs, 5_000),
          'Payment Studio shutdown',
          { code: 'PAYMENT_STUDIO_SHUTDOWN_TIMEOUT' },
        );
      } catch (error) {
        errors.push(error);
      }
    }

    if (this._manager) {
      try {
        await withTimeout(
          this._manager.close({
            timeoutMs,
            flushOutbox: true,
            outboxLimit: 1_000,
            force: false,
          }),
          timeoutMs,
          'Payment manager shutdown',
          { code: 'PAYMENT_SHUTDOWN_TIMEOUT' },
        );
      } catch (error) {
        errors.push(error);
        log(logger, 'warn', '[PaymentServiceProvider] Graceful payment shutdown failed; forcing close:', safeError(error));
        try {
          await this._manager.close({
            timeoutMs: Math.min(timeoutMs, 5_000),
            flushOutbox: false,
            abortPending: true,
            force: true,
          });
        } catch (forceError) {
          errors.push(forceError);
        }
      }
    }

    if (this._queueWorkerPromise) {
      try {
        await withTimeout(
          this._queueWorkerPromise,
          Math.min(timeoutMs, 5_000),
          'Payment queue worker shutdown',
          { code: 'PAYMENT_QUEUE_WORKER_SHUTDOWN_TIMEOUT' },
        );
      } catch (error) {
        errors.push(error);
      }
    }

    this._queueWorkerPromise = null;
    this._queueAbortController = null;
    this._booted = false;

    await dispatch(this.app, errors.length ? 'payment:provider:teardown-failed' : 'payment:provider:closed', {
      errors: errors.map(safeError),
    });

    if (errors.length && this._state?.framework?.failFast) {
      throw new PaymentServiceProviderError('Payment provider shutdown completed with errors.', {
        code: 'PAYMENT_SHUTDOWN_FAILED',
        cause: errors[0],
        details: { errors: errors.map(safeError) },
      });
    }
  }

  async terminate() {
    return await this.teardown();
  }
}

/**
 * Backward-compatible provider name used by RawNode applications.
 */
export class PaymentServiceProvider extends RawNodePaymentServiceProvider {}

export default PaymentServiceProvider;

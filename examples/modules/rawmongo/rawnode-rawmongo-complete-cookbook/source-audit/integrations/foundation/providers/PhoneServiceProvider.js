'use strict';

// src/foundation/providers/PhoneServiceProvider.js

import { createHash, createHmac } from 'node:crypto';

import {
  allowsBackgroundAutoStart,
  assertBackgroundStartAllowed,
} from '../lifecycle/InvocationContext.js';

import {
  createPhoneStudio,
  registerPhoneStudioCommands,
} from '#phone/studio/index.js';

import {
  Phone,
  PhoneManager,
  PhoneFacade,
  PhoneFacadeBase,

  PhoneMessage,
  MessageBuilder,
  MessageResult,
  DELIVERY_STATUS,
  MessageNormalizer,
  PhoneAddress,
  SegmentCounter,
  EncodingDetector,

  ProviderRegistry,
  BUILTIN_PROVIDERS,
  BaseProvider,
  LegacyProviderAdapter,
  TwilioProvider,
  VonageProvider,
  BandwidthProvider,
  BandwithProvider,
  PlivoProvider,
  InfobipProvider,
  TelnyxProvider,
  MessageBirdProvider,
  LogProvider,
  NullProvider,

  HttpTransport,
  RetryPolicy,
  ErrorClassifier,
  CircuitBreaker,
  Bulkhead,
  RateLimiter,
  MemoryRateLimitStore,
  RedisRateLimitStore,
  IdempotencyManager,
  MemoryIdempotencyStore,
  RedisIdempotencyStore,
  RawMongoIdempotencyStore,
  DeliveryPipeline,
  ProviderRouter,
  MemoryStickyRoutingStore,

  PhoneQueue,
  PhoneWorker,
  MemoryQueueStore,
  RedisStreamQueueStore,
  RawMongoQueueStore,

  DeliveryPolicy,
  SuppressionManager,
  MemorySuppressionStore,
  QuietHoursPolicy,
  DestinationPolicy,
  TenantQuotaPolicy,
  MemoryTenantQuotaStore,

  ReceiptProcessor,
  MemoryReceiptStore,
  ReceiptStateMachine,
  VerificationManager,
  MemoryVerificationStore,
  SignatureVerifier,
  ReplayGuard,
  InboundMessage,
  KeywordRouter,
  InboundProcessor,
  MemoryInboundStore,
  PhoneOutbox,
  MemoryOutboxStore,
  RawMongoOutboxStore,

  PhoneMetrics,
  PhoneLogger,
  PhoneAudit,
  PhoneHealth,
  PhoneEvents,
  PHONE_EVENTS,
  Redactor,
  PhoneNumberValidator,
  HookRunner,
  Configuration,
  ConfigValidator,
  resolveCompatibilityProfile,
  COMPATIBILITY_PROFILES,

  FakeProvider,
  PhoneFake,
  createPhoneFake,
  PHONE_COMMANDS,

  PhoneError,
  PhoneConfigurationError,
  PhoneValidationError,
  ProviderError,
  RateLimitError,
  CircuitOpenError,
  BulkheadRejectedError,
  DeliveryTimeoutError,
  AmbiguousDeliveryError,
  AllProvidersFailedError,
  QueueFullError,
  SuppressedRecipientError,
  TenantQuotaExceededError,
  WebhookVerificationError,
  VerificationError,
} from '#phone';

/* -------------------------------------------------------------------------- */
/* Constants                                                                  */
/* -------------------------------------------------------------------------- */

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enabled', 'enable']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disabled', 'disable']);
const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const REDACT_KEY = /(?:secret|token|password|passwd|credential|authorization|api[_-]?key|private[_-]?key|signing|auth[_-]?token|account[_-]?sid)/i;
const PLACEHOLDER_SECRET = /(?:change[_-]?me|replace[_-]?me|development[_-]?secret|default[_-]?secret|example|placeholder)/i;

const COMMAND_TAG = 'console.command';
const PHONE_SERVICE_TAG = 'phone.service';
const PHONE_HEALTH_TAG = 'phone.health';
const PHONE_PROVIDER_TAG = 'phone.provider';

const REDIS_DRIVERS = new Set(['redis', 'redis-stream', 'redis_stream', 'redisstream']);
const MONGO_DRIVERS = new Set(['mongo', 'mongodb', 'rawmongo', 'raw-mongo']);
const MEMORY_DRIVERS = new Set(['memory', 'in-memory', 'in_memory']);
const NON_DELIVERY_PROVIDERS = new Set(['log', 'null']);

const ENGINE_DEFAULTS = Object.freeze({
  profile: 'v1',
  defaultProvider: 'log',
  fallbackProviders: [],
  defaultCountryCode: '',
  providers: Object.freeze({ log: Object.freeze({}) }),
  customProviders: Object.freeze({}),

  retryOptions: Object.freeze({
    attempts: 3,
    delay: 500,
    maxDelayMs: 30_000,
  }),
  transport: Object.freeze({
    keepAlive: true,
    maxSockets: 100,
    maxFreeSockets: 20,
    timeoutMs: 15_000,
    maxResponseBytes: 2 * 1024 * 1024,
  }),
  rateLimit: Object.freeze({
    limit: 60,
    interval: 60_000,
    maxQueued: 10_000,
    maxWaitMs: 0,
    driver: 'memory',
  }),
  routing: Object.freeze({ strategy: 'ordered' }),
  circuitBreaker: Object.freeze({
    failureThreshold: 5,
    successThreshold: 2,
    openMs: 30_000,
  }),
  bulkhead: Object.freeze({
    concurrency: 20,
    maxQueued: 1_000,
  }),
  idempotency: Object.freeze({
    enabled: true,
    required: false,
    driver: 'memory',
    prefix: 'phone:',
    ttlMs: 24 * 60 * 60 * 1_000,
    leaseMs: 120_000,
    pollMs: 50,
    maxWaitMs: 5 * 60_000,
    maxEntries: 100_000,
    maxValueBytes: 2 * 1024 * 1024,
    collectionName: 'phone_idempotency',
  }),
  queue: Object.freeze({
    enabled: false,
    driver: 'memory',
    concurrency: 4,
    maxJobs: 100_000,
    leaseMs: 60_000,
    pollMs: 250,
    retryDelayMs: 1_000,
    maxAttempts: 5,
    autoStart: false,
    workers: 1,
    collectionName: 'phone_queue',
    stream: 'rawnode:phone:queue',
    group: 'rawnode-phone',
  }),
  outbox: Object.freeze({
    enabled: false,
    required: false,
    driver: 'memory',
    maxRecords: 100_000,
    leaseMs: 60_000,
    collectionName: 'phone_outbox',
    autoFlush: false,
    flushIntervalMs: 1_000,
    batchSize: 100,
    retryDelayMs: 1_000,
  }),
  policies: Object.freeze({
    enabled: null,
    suppression: Object.freeze({ enabled: false }),
    quietHours: Object.freeze({
      enabled: false,
      startHour: 21,
      endHour: 8,
      timezoneOffsetMinutes: 0,
      action: 'reject',
    }),
    destinations: Object.freeze({
      enabled: false,
      allowPrefixes: Object.freeze([]),
      denyPrefixes: Object.freeze([]),
    }),
    tenantQuota: Object.freeze({
      enabled: false,
      maxMessages: 100_000,
      maxSegments: 1_000_000,
      intervalMs: 24 * 60 * 60 * 1_000,
    }),
  }),
  receipts: Object.freeze({
    driver: 'memory',
    requireVerification: null,
    maxMessages: 1_000_000,
    messageCollectionName: 'phone_messages',
    receiptCollectionName: 'phone_receipts',
  }),
  inbound: Object.freeze({
    driver: 'memory',
    requireVerification: null,
    maxEntries: 1_000_000,
    collectionName: 'phone_inbound',
  }),
  verification: Object.freeze({
    driver: 'memory',
    secret: '',
    requireSecret: null,
    ttlMs: 10 * 60_000,
    maxAttempts: 5,
    digits: 6,
    resendCooldownMs: 60_000,
    maxEntries: 1_000_000,
    collectionName: 'phone_verifications',
  }),
  metrics: Object.freeze({
    enabled: true,
    prefix: 'rawnode_phone',
    historyLimit: 256,
  }),
  audit: Object.freeze({
    enabled: false,
    driver: 'memory',
    limit: 1_000,
    collectionName: 'phone_audit',
  }),
  logging: Object.freeze({
    enabled: true,
    redact: true,
  }),
  limits: Object.freeze({
    maxBodyBytes: 64 * 1024,
    maxSegments: 20,
    maxRecipients: 1_000,
    maxMediaUrls: 10,
  }),
  webhooks: Object.freeze({
    autoRegister: false,
    receiptPath: '/webhooks/phone/:provider/status',
    inboundPath: '/webhooks/phone/:provider/inbound',
    successStatus: 202,
  }),
});

const FOUNDATION_DEFAULTS = Object.freeze({
  enabled: true,
  required: false,
  failFast: null,
  strictConfig: null,
  eagerManager: null,
  bootSummary: true,
  appHelpers: true,
  exposeGlobal: false,
  overwriteGlobals: false,
  registerCommands: true,
  registerReadiness: true,
  readinessCritical: null,
  healthCheckOnBoot: true,
  healthProbeOnBoot: false,
  healthTimeoutMs: 5_000,
  shutdownTimeoutMs: 10_000,
  requireRedis: false,
  requireMongo: false,
  redisConnection: null,
  allowNonDeliveryProvider: false,
  allowVolatileStores: false,
  allowInsecureTls: false,
  registerRuntimeResource: true,
});

const PHONE_PRIMITIVES = Object.freeze({
  Phone,
  PhoneManager,
  PhoneFacade,
  PhoneFacadeBase,
  PhoneMessage,
  MessageBuilder,
  MessageResult,
  DELIVERY_STATUS,
  MessageNormalizer,
  PhoneAddress,
  SegmentCounter,
  EncodingDetector,
  ProviderRegistry,
  BUILTIN_PROVIDERS,
  BaseProvider,
  LegacyProviderAdapter,
  TwilioProvider,
  VonageProvider,
  BandwidthProvider,
  BandwithProvider,
  PlivoProvider,
  InfobipProvider,
  TelnyxProvider,
  MessageBirdProvider,
  LogProvider,
  NullProvider,
  HttpTransport,
  RetryPolicy,
  ErrorClassifier,
  CircuitBreaker,
  Bulkhead,
  RateLimiter,
  MemoryRateLimitStore,
  RedisRateLimitStore,
  IdempotencyManager,
  MemoryIdempotencyStore,
  RedisIdempotencyStore,
  RawMongoIdempotencyStore,
  DeliveryPipeline,
  ProviderRouter,
  MemoryStickyRoutingStore,
  PhoneQueue,
  PhoneWorker,
  MemoryQueueStore,
  RedisStreamQueueStore,
  RawMongoQueueStore,
  DeliveryPolicy,
  SuppressionManager,
  MemorySuppressionStore,
  QuietHoursPolicy,
  DestinationPolicy,
  TenantQuotaPolicy,
  MemoryTenantQuotaStore,
  ReceiptProcessor,
  MemoryReceiptStore,
  ReceiptStateMachine,
  VerificationManager,
  MemoryVerificationStore,
  SignatureVerifier,
  ReplayGuard,
  InboundMessage,
  KeywordRouter,
  InboundProcessor,
  MemoryInboundStore,
  PhoneOutbox,
  MemoryOutboxStore,
  RawMongoOutboxStore,
  PhoneMetrics,
  PhoneLogger,
  PhoneAudit,
  PhoneHealth,
  PhoneEvents,
  PHONE_EVENTS,
  Redactor,
  PhoneNumberValidator,
  HookRunner,
  Configuration,
  ConfigValidator,
  resolveCompatibilityProfile,
  COMPATIBILITY_PROFILES,
  FakeProvider,
  PhoneFake,
  PhoneError,
  PhoneConfigurationError,
  PhoneValidationError,
  ProviderError,
  RateLimitError,
  CircuitOpenError,
  BulkheadRejectedError,
  DeliveryTimeoutError,
  AmbiguousDeliveryError,
  AllProvidersFailedError,
  QueueFullError,
  SuppressedRecipientError,
  TenantQuotaExceededError,
  WebhookVerificationError,
  VerificationError,
});

/* -------------------------------------------------------------------------- */
/* Tiny utilities                                                             */
/* -------------------------------------------------------------------------- */

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function cloneValue(value, seen = new WeakMap()) {
  if (value == null || typeof value !== 'object') return value;
  if (seen.has(value)) return seen.get(value);
  if (value instanceof Date) return new Date(value.getTime());
  if (Buffer.isBuffer(value)) return Buffer.from(value);
  if (Array.isArray(value)) {
    const output = [];
    seen.set(value, output);
    for (const item of value) output.push(cloneValue(item, seen));
    return output;
  }
  if (!isPlainObject(value)) return value;
  const output = Object.create(Object.getPrototypeOf(value) === null ? null : Object.prototype);
  seen.set(value, output);
  for (const [key, item] of Object.entries(value)) {
    if (!BLOCKED_KEYS.has(key)) output[key] = cloneValue(item, seen);
  }
  return output;
}

function deepMerge(base, override) {
  const output = isPlainObject(base) ? cloneValue(base) : {};
  if (!isPlainObject(override)) return output;
  for (const [key, value] of Object.entries(override)) {
    if (BLOCKED_KEYS.has(key)) continue;
    output[key] = isPlainObject(value) && isPlainObject(output[key])
      ? deepMerge(output[key], value)
      : cloneValue(value);
  }
  return output;
}

function deepGet(object, path, fallback = undefined) {
  if (!object || !path) return fallback;
  let current = object;
  for (const part of String(path).split('.')) {
    if (current == null || BLOCKED_KEYS.has(part)) return fallback;
    current = current[part];
  }
  return current === undefined ? fallback : current;
}

function configGet(config, path, fallback = undefined) {
  if (!config) return fallback;
  if (typeof config.get === 'function') {
    try {
      const value = config.get(path);
      return value === undefined ? fallback : value;
    } catch {
      return fallback;
    }
  }
  return deepGet(config, path, fallback);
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
  if (Array.isArray(value)) return value.map((entry) => String(entry).trim()).filter(Boolean);
  if (value == null || value === '') return cloneValue(fallback);
  return String(value).split(',').map((entry) => entry.trim()).filter(Boolean);
}

function parseInteger(value, fallback, { min = Number.MIN_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER } = {}) {
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < min || number > max) return fallback;
  return number;
}

function parseDuration(value, fallback = 0) {
  if (value == null || value === '') return fallback;
  if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, value);
  const match = /^\s*(\d+(?:\.\d+)?)\s*(ms|s|m|h|d)?\s*$/i.exec(String(value));
  if (!match) return fallback;
  const multiplier = ({ ms: 1, s: 1_000, m: 60_000, h: 3_600_000, d: 86_400_000 })[(match[2] || 'ms').toLowerCase()];
  return Math.max(0, Math.trunc(Number(match[1]) * multiplier));
}

function parseBytes(value, fallback = 0) {
  if (value == null || value === '') return fallback;
  if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, Math.trunc(value));
  const match = /^\s*(\d+(?:\.\d+)?)\s*(b|kb|kib|mb|mib|gb|gib)?\s*$/i.exec(String(value));
  if (!match) return fallback;
  const unit = (match[2] || 'b').toLowerCase();
  const multiplier = unit === 'b' ? 1 : unit === 'kb' || unit === 'kib' ? 1_024 : unit === 'mb' || unit === 'mib' ? 1_024 ** 2 : 1_024 ** 3;
  return Math.max(0, Math.trunc(Number(match[1]) * multiplier));
}

function envString(env, name) {
  const value = env?.[name];
  if (value == null) return undefined;
  const normalized = String(value).trim();
  return normalized === '' ? undefined : normalized;
}

function envBool(env, name, fallback = undefined) {
  const value = envString(env, name);
  return value === undefined ? fallback : parseBool(value, fallback);
}

function envInt(env, name, fallback = undefined, limits = {}) {
  const value = envString(env, name);
  return value === undefined ? fallback : parseInteger(value, fallback, limits);
}

function envDuration(env, name, fallback = undefined) {
  const value = envString(env, name);
  return value === undefined ? fallback : parseDuration(value, fallback);
}

function envBytes(env, name, fallback = undefined) {
  const value = envString(env, name);
  return value === undefined ? fallback : parseBytes(value, fallback);
}

function envList(env, name, fallback = undefined) {
  const value = envString(env, name);
  return value === undefined ? fallback : parseList(value, []);
}

function envJson(env, name, fallback = undefined) {
  const value = envString(env, name);
  if (value === undefined) return fallback;
  try {
    return JSON.parse(value);
  } catch (error) {
    const wrapped = new PhoneConfigurationError(`${name} must contain valid JSON`, {
      code: 'PHONE_ENV_JSON_INVALID',
      cause: error,
      details: { variable: name },
    });
    throw wrapped;
  }
}

function appBound(app, key) {
  try {
    if (typeof app?.bound === 'function') return app.bound(key);
    if (typeof app?.container?.has === 'function') return app.container.has(key);
  } catch {
    // ignored
  }
  return false;
}

function safeResolve(app, key, fallback = null) {
  try {
    if (!appBound(app, key)) return fallback;
    const value = app.resolve(key);
    return value === undefined ? fallback : value;
  } catch {
    return fallback;
  }
}

function resolveLogger(app) {
  const logger = safeResolve(app, 'logger', null) || app?.logger;
  if (logger && (typeof logger.info === 'function' || typeof logger.log === 'function')) return logger;
  return console;
}

function resolveEvents(app) {
  const events = safeResolve(app, 'events', null);
  return events && (typeof events.dispatch === 'function' || typeof events.emit === 'function') ? events : null;
}

function dispatch(events, name, payload) {
  if (!events) return;
  try {
    const result = typeof events.dispatch === 'function'
      ? events.dispatch(name, payload)
      : events.emit(name, payload);
    Promise.resolve(result).catch(() => {});
  } catch {
    // Provider lifecycle events must never crash the application.
  }
}

function log(logger, level, message, metadata = undefined) {
  const method = logger?.[level] || logger?.log || console.log;
  try {
    if (metadata === undefined) method.call(logger, message);
    else method.call(logger, message, metadata);
  } catch {
    if (metadata === undefined) console.log(message);
    else console.log(message, metadata);
  }
}

function safeError(error) {
  if (!error) return null;
  return {
    name: error.name || 'Error',
    code: error.code || null,
    message: error.message || String(error),
    retryable: error.retryable === true,
    ambiguous: error.ambiguous === true,
  };
}

function isDuplicateKey(error) {
  return error?.code === 11000 || /duplicate key|E11000/i.test(error?.message || '');
}

function withTimeout(work, timeoutMs, label, options = {}) {
  const timeout = Number(timeoutMs || 0);
  if (!(timeout > 0)) return Promise.resolve(typeof work === 'function' ? work() : work);

  let timer;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const error = new PhoneConfigurationError(`${label} timed out after ${timeout}ms`, {
        code: options.code || 'PHONE_PROVIDER_TIMEOUT',
      });
      reject(error);
    }, timeout);
    timer.unref?.();
  });

  return Promise.race([
    Promise.resolve().then(() => (typeof work === 'function' ? work() : work)),
    timeoutPromise,
  ]).finally(() => clearTimeout(timer));
}

function bindSingleton(app, key, factory, { replace = false } = {}) {
  if (!replace && appBound(app, key)) return false;
  if (typeof app?.singleton === 'function') app.singleton(key, factory);
  else if (typeof app?.container?.singleton === 'function') app.container.singleton(key, factory);
  else if (typeof app?.bind === 'function') app.bind(key, factory, { singleton: true });
  else throw new PhoneConfigurationError(`RawNode application cannot bind singleton [${key}]`, { code: 'PHONE_CONTAINER_UNSUPPORTED' });
  return true;
}

function bindInstance(app, key, value, { replace = false } = {}) {
  if (!replace && appBound(app, key)) return false;
  if (typeof app?.instance === 'function') app.instance(key, value);
  else if (typeof app?.container?.instance === 'function') app.container.instance(key, value);
  else return bindSingleton(app, key, () => value, { replace });
  return true;
}

function tag(app, key, tagName) {
  try {
    if (typeof app?.tag === 'function') app.tag(key, tagName);
    else app?.container?.tag?.(key, tagName);
  } catch {
    // Tags are additive DX metadata; absence must not break delivery.
  }
}

function normalizeDriver(value, fallback = 'memory') {
  const normalized = String(value || fallback).trim().toLowerCase();
  if (REDIS_DRIVERS.has(normalized)) return normalized === 'redis_stream' || normalized === 'redisstream' ? 'redis-stream' : normalized;
  if (MONGO_DRIVERS.has(normalized)) return normalized === 'mongodb' || normalized === 'raw-mongo' ? 'rawmongo' : normalized;
  if (MEMORY_DRIVERS.has(normalized)) return 'memory';
  return normalized;
}

function canonicalProviderName(value) {
  const name = String(value || '').trim().toLowerCase();
  if (name === 'messagebird') return 'message-bird';
  if (name === 'nexmo') return 'vonage';
  if (name === 'bandwith') return 'bandwidth';
  return name;
}

function sanitizePath(value, fallback) {
  const path = String(value || fallback || '').trim();
  if (!path.startsWith('/')) {
    throw new PhoneConfigurationError(`Phone webhook path must begin with '/': ${path}`, {
      code: 'PHONE_WEBHOOK_PATH_INVALID',
    });
  }
  return path;
}

function weakSecret(value) {
  const secret = String(value || '');
  return !secret || secret.length < 32 || PLACEHOLDER_SECRET.test(secret);
}

function publicSettings(settings) {
  const providers = {};
  for (const [name, config] of Object.entries(settings.providers || {})) {
    providers[name] = {
      configured: true,
      fields: Object.keys(config || {}).filter((key) => !REDACT_KEY.test(key)).sort(),
      secretFields: Object.keys(config || {}).filter((key) => REDACT_KEY.test(key)).sort(),
    };
  }

  return Object.freeze({
    enabled: settings.foundation.enabled,
    required: settings.foundation.required,
    profile: settings.profile,
    defaultProvider: settings.defaultProvider,
    fallbackProviders: [...(settings.fallbackProviders || [])],
    providers,
    queue: {
      enabled: settings.queue.enabled,
      driver: settings.queue.driver,
      autoStart: settings.queue.autoStart,
      workers: settings.queue.workers,
      concurrency: settings.queue.concurrency,
      collectionName: settings.queue.collectionName,
      stream: settings.queue.stream,
    },
    outbox: {
      enabled: settings.outbox.enabled,
      required: settings.outbox.required,
      driver: settings.outbox.driver,
      autoFlush: settings.outbox.autoFlush,
      collectionName: settings.outbox.collectionName,
    },
    rateLimit: {
      driver: settings.rateLimit.driver,
      limit: settings.rateLimit.limit,
      interval: settings.rateLimit.interval,
      maxQueued: settings.rateLimit.maxQueued,
    },
    idempotency: {
      enabled: settings.idempotency.enabled,
      required: settings.idempotency.required,
      driver: settings.idempotency.driver,
      collectionName: settings.idempotency.collectionName,
    },
    persistence: {
      receipts: settings.receipts.driver,
      inbound: settings.inbound.driver,
      verification: settings.verification.driver,
      audit: settings.audit.driver,
    },
    webhooks: {
      autoRegister: settings.webhooks.autoRegister,
      receiptPath: settings.webhooks.receiptPath,
      inboundPath: settings.webhooks.inboundPath,
    },
    health: {
      checkOnBoot: settings.foundation.healthCheckOnBoot,
      probeOnBoot: settings.foundation.healthProbeOnBoot,
      timeoutMs: settings.foundation.healthTimeoutMs,
      readinessCritical: settings.foundation.readinessCritical,
    },
    failFast: settings.foundation.failFast,
    strictConfig: settings.foundation.strictConfig,
  });
}

/* -------------------------------------------------------------------------- */
/* Configuration                                                              */
/* -------------------------------------------------------------------------- */

function configured(env, ...names) {
  return names.some((name) => envString(env, name) !== undefined);
}

function providerEnvironment(env) {
  const providers = {};

  if (configured(env, 'TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_FROM_NUMBER')) {
    providers.twilio = {
      accountSid: envString(env, 'TWILIO_ACCOUNT_SID'),
      authToken: envString(env, 'TWILIO_AUTH_TOKEN'),
      fromNumber: envString(env, 'TWILIO_FROM_NUMBER'),
      statusCallback: envString(env, 'TWILIO_STATUS_CALLBACK'),
      webhookUrl: envString(env, 'TWILIO_WEBHOOK_URL'),
    };
  }

  if (configured(env, 'VONAGE_API_KEY', 'VONAGE_API_SECRET', 'VONAGE_FROM_NUMBER')) {
    providers.vonage = {
      apiKey: envString(env, 'VONAGE_API_KEY'),
      apiSecret: envString(env, 'VONAGE_API_SECRET'),
      fromNumber: envString(env, 'VONAGE_FROM_NUMBER'),
      statusCallback: envString(env, 'VONAGE_STATUS_CALLBACK'),
      webhookSecret: envString(env, 'VONAGE_WEBHOOK_SECRET'),
    };
  }

  if (configured(env, 'BANDWIDTH_API_TOKEN', 'BANDWIDTH_API_SECRET', 'BANDWIDTH_USER_ID', 'BANDWIDTH_FROM_NUMBER')) {
    providers.bandwidth = {
      apiToken: envString(env, 'BANDWIDTH_API_TOKEN'),
      apiSecret: envString(env, 'BANDWIDTH_API_SECRET'),
      userId: envString(env, 'BANDWIDTH_USER_ID'),
      applicationId: envString(env, 'BANDWIDTH_APPLICATION_ID'),
      fromNumber: envString(env, 'BANDWIDTH_FROM_NUMBER'),
      webhookSecret: envString(env, 'BANDWIDTH_WEBHOOK_SECRET'),
    };
  }

  if (configured(env, 'PLIVO_AUTH_ID', 'PLIVO_AUTH_TOKEN', 'PLIVO_FROM_NUMBER')) {
    providers.plivo = {
      authId: envString(env, 'PLIVO_AUTH_ID'),
      authToken: envString(env, 'PLIVO_AUTH_TOKEN'),
      fromNumber: envString(env, 'PLIVO_FROM_NUMBER'),
      statusCallback: envString(env, 'PLIVO_STATUS_CALLBACK'),
      webhookSecret: envString(env, 'PLIVO_WEBHOOK_SECRET'),
    };
  }

  if (configured(env, 'INFOBIP_API_KEY', 'INFOBIP_BASE_URL', 'INFOBIP_FROM_NUMBER')) {
    providers.infobip = {
      apiKey: envString(env, 'INFOBIP_API_KEY'),
      baseUrl: envString(env, 'INFOBIP_BASE_URL'),
      fromNumber: envString(env, 'INFOBIP_FROM_NUMBER'),
      statusCallback: envString(env, 'INFOBIP_STATUS_CALLBACK'),
      webhookSecret: envString(env, 'INFOBIP_WEBHOOK_SECRET'),
    };
  }

  if (configured(env, 'TELNYX_API_KEY', 'TELNYX_FROM_NUMBER')) {
    providers.telnyx = {
      apiKey: envString(env, 'TELNYX_API_KEY'),
      fromNumber: envString(env, 'TELNYX_FROM_NUMBER'),
      publicKey: envString(env, 'TELNYX_PUBLIC_KEY'),
      webhookUrl: envString(env, 'TELNYX_WEBHOOK_URL'),
    };
  }

  if (configured(env, 'MESSAGEBIRD_ACCESS_KEY', 'MESSAGEBIRD_FROM_NUMBER')) {
    providers['message-bird'] = {
      accessKey: envString(env, 'MESSAGEBIRD_ACCESS_KEY'),
      fromNumber: envString(env, 'MESSAGEBIRD_FROM_NUMBER'),
      statusCallback: envString(env, 'MESSAGEBIRD_STATUS_CALLBACK'),
      signingKey: envString(env, 'MESSAGEBIRD_SIGNING_KEY'),
    };
  }

  return deepMerge(providers, envJson(env, 'PHONE_PROVIDERS_JSON', {}));
}

function environmentOverrides(env, production) {
  const storageDriverValue = envString(env, 'PHONE_STORAGE_DRIVER');
  const storageDriver = storageDriverValue ? normalizeDriver(storageDriverValue) : undefined;
  const receiptDriverValue = envString(env, 'PHONE_RECEIPT_STORE') || storageDriver;
  const inboundDriverValue = envString(env, 'PHONE_INBOUND_STORE') || storageDriver;
  const verificationDriverValue = envString(env, 'PHONE_VERIFICATION_STORE') || storageDriver;
  const auditDriverValue = envString(env, 'PHONE_AUDIT_STORE') || storageDriver;
  const receiptDriver = receiptDriverValue ? normalizeDriver(receiptDriverValue) : undefined;
  const inboundDriver = inboundDriverValue ? normalizeDriver(inboundDriverValue) : undefined;
  const verificationDriver = verificationDriverValue ? normalizeDriver(verificationDriverValue) : undefined;
  const auditDriver = auditDriverValue ? normalizeDriver(auditDriverValue) : undefined;

  const options = {
    profile: envString(env, 'PHONE_PROFILE'),
    defaultProvider: envString(env, 'PHONE_PROVIDER'),
    fallbackProviders: envList(env, 'PHONE_FALLBACK_PROVIDERS'),
    defaultCountryCode: envString(env, 'PHONE_DEFAULT_COUNTRY_CODE'),
    providers: providerEnvironment(env),
    customProviders: envJson(env, 'PHONE_CUSTOM_PROVIDERS_JSON', undefined),

    retryOptions: {
      attempts: envInt(env, 'PHONE_RETRY_ATTEMPTS', undefined, { min: 1, max: 100 }),
      delay: envDuration(env, 'PHONE_RETRY_DELAY_MS'),
      maxDelayMs: envDuration(env, 'PHONE_RETRY_MAX_DELAY_MS'),
      strategy: envString(env, 'PHONE_RETRY_STRATEGY'),
    },
    transport: {
      timeoutMs: envDuration(env, 'PHONE_TIMEOUT_MS'),
      maxSockets: envInt(env, 'PHONE_MAX_SOCKETS', undefined, { min: 1 }),
      maxFreeSockets: envInt(env, 'PHONE_MAX_FREE_SOCKETS', undefined, { min: 0 }),
      maxResponseBytes: envBytes(env, 'PHONE_MAX_RESPONSE_BYTES'),
      keepAlive: envBool(env, 'PHONE_KEEP_ALIVE'),
      rejectUnauthorized: envBool(env, 'PHONE_TLS_VERIFY'),
    },
    rateLimit: {
      limit: envInt(env, 'PHONE_RATE_LIMIT', undefined, { min: 1 }),
      interval: envDuration(env, 'PHONE_RATE_INTERVAL_MS'),
      maxQueued: envInt(env, 'PHONE_RATE_MAX_QUEUED', undefined, { min: 0 }),
      maxWaitMs: envDuration(env, 'PHONE_RATE_MAX_WAIT_MS'),
      driver: envString(env, 'PHONE_RATE_DRIVER'),
      prefix: envString(env, 'PHONE_RATE_PREFIX'),
      connection: envString(env, 'PHONE_RATE_REDIS_CONNECTION'),
    },
    routing: {
      strategy: envString(env, 'PHONE_ROUTING_STRATEGY'),
    },
    circuitBreaker: {
      failureThreshold: envInt(env, 'PHONE_CIRCUIT_FAILURES', undefined, { min: 1 }),
      successThreshold: envInt(env, 'PHONE_CIRCUIT_SUCCESSES', undefined, { min: 1 }),
      openMs: envDuration(env, 'PHONE_CIRCUIT_OPEN_MS'),
    },
    bulkhead: {
      concurrency: envInt(env, 'PHONE_PROVIDER_CONCURRENCY', undefined, { min: 1 }),
      maxQueued: envInt(env, 'PHONE_PROVIDER_MAX_QUEUED', undefined, { min: 0 }),
    },
    idempotency: {
      enabled: envBool(env, 'PHONE_IDEMPOTENCY'),
      required: envBool(env, 'PHONE_IDEMPOTENCY_REQUIRED'),
      driver: envString(env, 'PHONE_IDEMPOTENCY_DRIVER'),
      prefix: envString(env, 'PHONE_IDEMPOTENCY_PREFIX'),
      storePrefix: envString(env, 'PHONE_IDEMPOTENCY_STORE_PREFIX'),
      ttlMs: envDuration(env, 'PHONE_IDEMPOTENCY_TTL_MS'),
      leaseMs: envDuration(env, 'PHONE_IDEMPOTENCY_LEASE_MS'),
      pollMs: envDuration(env, 'PHONE_IDEMPOTENCY_POLL_MS'),
      maxWaitMs: envDuration(env, 'PHONE_IDEMPOTENCY_MAX_WAIT_MS'),
      maxEntries: envInt(env, 'PHONE_IDEMPOTENCY_MAX', undefined, { min: 1 }),
      maxValueBytes: envBytes(env, 'PHONE_IDEMPOTENCY_MAX_VALUE_BYTES'),
      collectionName: envString(env, 'PHONE_IDEMPOTENCY_COLLECTION'),
      connection: envString(env, 'PHONE_IDEMPOTENCY_REDIS_CONNECTION'),
    },
    queue: {
      enabled: envBool(env, 'PHONE_QUEUE_ENABLED'),
      driver: envString(env, 'PHONE_QUEUE_DRIVER'),
      concurrency: envInt(env, 'PHONE_QUEUE_CONCURRENCY', undefined, { min: 1 }),
      maxJobs: envInt(env, 'PHONE_QUEUE_MAX_JOBS', undefined, { min: 1 }),
      leaseMs: envDuration(env, 'PHONE_QUEUE_LEASE_MS'),
      pollMs: envDuration(env, 'PHONE_QUEUE_POLL_MS'),
      retryDelayMs: envDuration(env, 'PHONE_QUEUE_RETRY_DELAY_MS'),
      maxAttempts: envInt(env, 'PHONE_QUEUE_MAX_ATTEMPTS', undefined, { min: 1 }),
      autoStart: envBool(env, 'PHONE_QUEUE_AUTO_START'),
      workers: envInt(env, 'PHONE_QUEUE_WORKERS', undefined, { min: 1 }),
      collectionName: envString(env, 'PHONE_QUEUE_COLLECTION'),
      stream: envString(env, 'PHONE_QUEUE_STREAM'),
      deadStream: envString(env, 'PHONE_QUEUE_DEAD_STREAM'),
      group: envString(env, 'PHONE_QUEUE_GROUP'),
      consumer: envString(env, 'PHONE_QUEUE_CONSUMER'),
      connection: envString(env, 'PHONE_QUEUE_REDIS_CONNECTION'),
      blockMs: envDuration(env, 'PHONE_QUEUE_BLOCK_MS'),
      maxLength: envInt(env, 'PHONE_QUEUE_MAX_LENGTH', undefined, { min: 100 }),
    },
    outbox: {
      enabled: envBool(env, 'PHONE_OUTBOX_ENABLED'),
      required: envBool(env, 'PHONE_OUTBOX_REQUIRED'),
      driver: envString(env, 'PHONE_OUTBOX_DRIVER'),
      maxRecords: envInt(env, 'PHONE_OUTBOX_MAX_RECORDS', undefined, { min: 1 }),
      leaseMs: envDuration(env, 'PHONE_OUTBOX_LEASE_MS'),
      collectionName: envString(env, 'PHONE_OUTBOX_COLLECTION'),
      autoFlush: envBool(env, 'PHONE_OUTBOX_AUTO_FLUSH'),
      flushIntervalMs: envDuration(env, 'PHONE_OUTBOX_FLUSH_INTERVAL_MS'),
      batchSize: envInt(env, 'PHONE_OUTBOX_BATCH_SIZE', undefined, { min: 1 }),
      retryDelayMs: envDuration(env, 'PHONE_OUTBOX_RETRY_DELAY_MS'),
    },
    policies: {
      enabled: envBool(env, 'PHONE_POLICIES_ENABLED'),
      suppression: {
        enabled: envBool(env, 'PHONE_SUPPRESSION_ENABLED'),
      },
      quietHours: {
        enabled: envBool(env, 'PHONE_QUIET_HOURS'),
        startHour: envInt(env, 'PHONE_QUIET_START', undefined, { min: 0, max: 23 }),
        endHour: envInt(env, 'PHONE_QUIET_END', undefined, { min: 0, max: 23 }),
        timezoneOffsetMinutes: envInt(env, 'PHONE_TIMEZONE_OFFSET_MINUTES'),
        action: envString(env, 'PHONE_QUIET_ACTION'),
      },
      destinations: {
        enabled: envBool(env, 'PHONE_DESTINATION_POLICY'),
        allowPrefixes: envList(env, 'PHONE_ALLOW_PREFIXES'),
        denyPrefixes: envList(env, 'PHONE_DENY_PREFIXES'),
      },
      tenantQuota: {
        enabled: envBool(env, 'PHONE_TENANT_QUOTA_ENABLED'),
        maxMessages: envInt(env, 'PHONE_TENANT_MAX_MESSAGES', undefined, { min: 1 }),
        maxSegments: envInt(env, 'PHONE_TENANT_MAX_SEGMENTS', undefined, { min: 1 }),
        intervalMs: envDuration(env, 'PHONE_TENANT_QUOTA_INTERVAL_MS'),
      },
    },
    receipts: {
      driver: receiptDriver,
      requireVerification: envBool(env, 'PHONE_REQUIRE_WEBHOOK_VERIFICATION'),
      maxMessages: envInt(env, 'PHONE_RECEIPT_MAX_MESSAGES', undefined, { min: 1 }),
      messageCollectionName: envString(env, 'PHONE_MESSAGES_COLLECTION'),
      receiptCollectionName: envString(env, 'PHONE_RECEIPTS_COLLECTION'),
    },
    inbound: {
      driver: inboundDriver,
      requireVerification: envBool(env, 'PHONE_REQUIRE_WEBHOOK_VERIFICATION'),
      maxEntries: envInt(env, 'PHONE_INBOUND_MAX_ENTRIES', undefined, { min: 1 }),
      collectionName: envString(env, 'PHONE_INBOUND_COLLECTION'),
    },
    verification: {
      driver: verificationDriver,
      secret: envString(env, 'PHONE_VERIFICATION_SECRET'),
      requireSecret: envBool(env, 'PHONE_VERIFICATION_REQUIRE_SECRET'),
      ttlMs: envDuration(env, 'PHONE_VERIFICATION_TTL_MS'),
      maxAttempts: envInt(env, 'PHONE_VERIFICATION_ATTEMPTS', undefined, { min: 1 }),
      digits: envInt(env, 'PHONE_VERIFICATION_DIGITS', undefined, { min: 4, max: 9 }),
      resendCooldownMs: envDuration(env, 'PHONE_VERIFICATION_RESEND_MS'),
      maxEntries: envInt(env, 'PHONE_VERIFICATION_MAX_ENTRIES', undefined, { min: 1 }),
      collectionName: envString(env, 'PHONE_VERIFICATIONS_COLLECTION'),
    },
    metrics: {
      enabled: envBool(env, 'PHONE_METRICS'),
      prefix: envString(env, 'PHONE_METRICS_PREFIX'),
      historyLimit: envInt(env, 'PHONE_METRICS_HISTORY', undefined, { min: 0 }),
    },
    audit: {
      enabled: envBool(env, 'PHONE_AUDIT_ENABLED'),
      driver: auditDriver,
      limit: envInt(env, 'PHONE_AUDIT_LIMIT', undefined, { min: 0 }),
      collectionName: envString(env, 'PHONE_AUDIT_COLLECTION'),
    },
    logging: {
      enabled: envBool(env, 'PHONE_LOGGING'),
      redact: envBool(env, 'PHONE_REDACT_LOGS'),
    },
    limits: {
      maxBodyBytes: envBytes(env, 'PHONE_MAX_BODY_BYTES'),
      maxSegments: envInt(env, 'PHONE_MAX_SEGMENTS', undefined, { min: 1 }),
      maxRecipients: envInt(env, 'PHONE_MAX_RECIPIENTS', undefined, { min: 1 }),
      maxMediaUrls: envInt(env, 'PHONE_MAX_MEDIA_URLS', undefined, { min: 0 }),
    },
    webhooks: {
      autoRegister: envBool(env, 'PHONE_WEBHOOK_ROUTES'),
      receiptPath: envString(env, 'PHONE_WEBHOOK_RECEIPT_PATH'),
      inboundPath: envString(env, 'PHONE_WEBHOOK_INBOUND_PATH'),
      successStatus: envInt(env, 'PHONE_WEBHOOK_SUCCESS_STATUS', undefined, { min: 200, max: 299 }),
    },
    foundation: {
      enabled: envBool(env, 'PHONE_ENABLED'),
      required: envBool(env, 'PHONE_REQUIRED'),
      failFast: envBool(env, 'PHONE_FAIL_FAST'),
      strictConfig: envBool(env, 'PHONE_STRICT_CONFIG'),
      eagerManager: envBool(env, 'PHONE_EAGER_MANAGER'),
      bootSummary: envBool(env, 'PHONE_BOOT_SUMMARY'),
      appHelpers: envBool(env, 'PHONE_APP_HELPERS'),
      exposeGlobal: envBool(env, 'PHONE_EXPOSE_GLOBAL'),
      overwriteGlobals: envBool(env, 'PHONE_OVERWRITE_GLOBALS'),
      registerCommands: envBool(env, 'PHONE_REGISTER_COMMANDS'),
      registerReadiness: envBool(env, 'PHONE_READINESS'),
      readinessCritical: envBool(env, 'PHONE_READINESS_CRITICAL'),
      healthCheckOnBoot: envBool(env, 'PHONE_HEALTH_CHECK_ON_BOOT'),
      healthProbeOnBoot: envBool(env, 'PHONE_HEALTH_PROBE_ON_BOOT'),
      healthTimeoutMs: envDuration(env, 'PHONE_HEALTH_TIMEOUT_MS'),
      shutdownTimeoutMs: envDuration(env, 'PHONE_SHUTDOWN_TIMEOUT_MS'),
      requireRedis: envBool(env, 'PHONE_REQUIRE_REDIS'),
      requireMongo: envBool(env, 'PHONE_REQUIRE_MONGO'),
      redisConnection: envString(env, 'PHONE_REDIS_CONNECTION'),
      allowNonDeliveryProvider: envBool(env, 'PHONE_ALLOW_NON_DELIVERY_PROVIDER'),
      allowVolatileStores: envBool(env, 'PHONE_ALLOW_VOLATILE_STORES'),
      allowInsecureTls: envBool(env, 'PHONE_ALLOW_INSECURE_TLS'),
      registerRuntimeResource: envBool(env, 'PHONE_REGISTER_RUNTIME_RESOURCE'),
    },
  };

  return pruneUndefined(options);
}

function pruneUndefined(value) {
  if (Array.isArray(value)) return value.map(pruneUndefined);
  if (!isPlainObject(value)) return value;
  const output = {};
  for (const [key, item] of Object.entries(value)) {
    if (item === undefined) continue;
    output[key] = pruneUndefined(item);
  }
  return output;
}

function normalizePhoneSettings(config, app, env = process.env) {
  const environment = String(firstDefined(
    app?.environment,
    configGet(config, 'app.env', undefined),
    envString(env, 'APP_ENV'),
    envString(env, 'NODE_ENV'),
    'development',
  )).toLowerCase();
  const production = environment === 'production' || environment === 'prod';
  const jsonOverrides = envJson(env, 'PHONE_CONFIG_JSON', {});
  const envOverrides = environmentOverrides(env, production);
  const explicitProfile = firstDefined(
    envOverrides.profile,
    jsonOverrides.profile,
    configGet(config, 'phone.profile', undefined),
    configGet(config, 'app.phone.profile', undefined),
    configGet(config, 'services.phone.profile', undefined),
  );

  let settings = deepMerge(ENGINE_DEFAULTS, { foundation: FOUNDATION_DEFAULTS });
  settings = deepMerge(settings, configGet(config, 'services.phone', {}));
  settings = deepMerge(settings, configGet(config, 'app.phone', {}));
  settings = deepMerge(settings, configGet(config, 'phone', {}));
  settings = deepMerge(settings, jsonOverrides);
  settings = deepMerge(settings, envOverrides);

  settings.environment = environment;
  settings.production = production;
  settings.profile = String(explicitProfile || (production ? 'production' : 'v1')).toLowerCase();
  settings.defaultProvider = canonicalProviderName(settings.defaultProvider || 'log');
  settings.fallbackProviders = Array.from(new Set(parseList(settings.fallbackProviders).map(canonicalProviderName).filter(Boolean)));
  settings.providers = isPlainObject(settings.providers) ? Object.fromEntries(
    Object.entries(settings.providers).map(([name, value]) => [canonicalProviderName(name), value]),
  ) : {};
  settings.customProviders = isPlainObject(settings.customProviders) ? Object.fromEntries(
    Object.entries(settings.customProviders).map(([name, value]) => [canonicalProviderName(name), value]),
  ) : {};
  settings.customProviders = normalizeCustomProviderDefinitions(
    app,
    deepMerge(settings.customProviders, resolveTaggedProviders(app)),
    { deferMissing: true },
  );
  for (const name of Object.keys(settings.customProviders)) {
    const key = canonicalProviderName(name);
    if (!settings.providers[key]) settings.providers[key] = {};
  }
  if (!settings.providers[settings.defaultProvider]) settings.providers[settings.defaultProvider] = {};
  for (const name of settings.fallbackProviders) {
    if (!settings.providers[name]) settings.providers[name] = {};
  }

  if (!Object.keys(settings.providers).length) settings.providers.log = {};
  settings.rateLimit.driver = normalizeDriver(settings.rateLimit.driver, 'memory');
  settings.idempotency.driver = normalizeDriver(settings.idempotency.driver, 'memory');
  settings.queue.driver = normalizeDriver(settings.queue.driver, 'memory');
  settings.outbox.driver = normalizeDriver(settings.outbox.driver, 'memory');
  settings.receipts.driver = normalizeDriver(settings.receipts.driver, 'memory');
  settings.inbound.driver = normalizeDriver(settings.inbound.driver, 'memory');
  settings.verification.driver = normalizeDriver(settings.verification.driver, 'memory');
  settings.audit.driver = normalizeDriver(settings.audit.driver, 'memory');
  settings.verification.secret = firstDefined(
    settings.verification.secret,
    envString(env, 'APP_KEY'),
    envString(env, 'RAWNODE_APP_KEY'),
    '',
  );

  const profileProduction = settings.profile === 'production';
  settings.policies.enabled = parseBool(settings.policies.enabled, production || profileProduction);
  settings.receipts.requireVerification = parseBool(settings.receipts.requireVerification, production || profileProduction);
  settings.inbound.requireVerification = parseBool(settings.inbound.requireVerification, production || profileProduction);
  settings.verification.requireSecret = parseBool(settings.verification.requireSecret, production || profileProduction);

  settings.foundation = deepMerge(FOUNDATION_DEFAULTS, settings.foundation || {});
  settings.foundation.failFast = parseBool(settings.foundation.failFast, production || profileProduction);
  settings.foundation.strictConfig = parseBool(settings.foundation.strictConfig, production || profileProduction);
  settings.foundation.required = parseBool(settings.foundation.required, false);
  settings.foundation.readinessCritical = parseBool(settings.foundation.readinessCritical, settings.foundation.required);
  settings.foundation.eagerManager = parseBool(
    settings.foundation.eagerManager,
    settings.queue.autoStart || settings.outbox.autoFlush || settings.foundation.healthCheckOnBoot,
  );

  settings.queue.enabled = parseBool(settings.queue.enabled, false);
  settings.queue.autoStart = parseBool(settings.queue.autoStart, false);
  settings.queue.workers = parseInteger(settings.queue.workers, 1, { min: 1, max: 128 });
  settings.outbox.enabled = parseBool(settings.outbox.enabled, false);
  settings.outbox.required = parseBool(settings.outbox.required, false);
  settings.outbox.autoFlush = parseBool(settings.outbox.autoFlush, false);
  settings.webhooks.autoRegister = parseBool(settings.webhooks.autoRegister, false);
  settings.webhooks.receiptPath = sanitizePath(settings.webhooks.receiptPath, ENGINE_DEFAULTS.webhooks.receiptPath);
  settings.webhooks.inboundPath = sanitizePath(settings.webhooks.inboundPath, ENGINE_DEFAULTS.webhooks.inboundPath);

  validatePhoneSettings(settings);
  return settings;
}

function validatePhoneSettings(settings) {
  if (!settings.foundation.enabled) return true;

  if (!isPlainObject(settings.providers)) {
    throw new PhoneConfigurationError('phone.providers must be an object', { code: 'PHONE_PROVIDERS_INVALID' });
  }

  if (!settings.providers[settings.defaultProvider]) {
    throw new PhoneConfigurationError(`Default phone provider [${settings.defaultProvider}] is not configured`, {
      code: 'PHONE_DEFAULT_PROVIDER_MISSING',
      details: { configuredProviders: Object.keys(settings.providers) },
    });
  }

  if ((settings.production || settings.profile === 'production')
    && NON_DELIVERY_PROVIDERS.has(settings.defaultProvider)
    && !settings.foundation.allowNonDeliveryProvider) {
    throw new PhoneConfigurationError(
      `Phone default provider [${settings.defaultProvider}] does not deliver messages and is forbidden in production`,
      { code: 'PHONE_NON_DELIVERY_PROVIDER_FORBIDDEN' },
    );
  }

  if ((settings.production || settings.profile === 'production')
    && settings.verification.requireSecret
    && weakSecret(settings.verification.secret)) {
    throw new PhoneConfigurationError(
      'PHONE_VERIFICATION_SECRET (or APP_KEY) must be a non-placeholder secret of at least 32 characters in production',
      { code: 'PHONE_VERIFICATION_SECRET_WEAK' },
    );
  }

  if (settings.queue.autoStart && !settings.queue.enabled) {
    throw new PhoneConfigurationError('PHONE_QUEUE_AUTO_START requires PHONE_QUEUE_ENABLED=true', {
      code: 'PHONE_QUEUE_AUTOSTART_INVALID',
    });
  }

  if (settings.outbox.autoFlush && (!settings.outbox.enabled || !settings.queue.enabled)) {
    throw new PhoneConfigurationError('Phone outbox auto-flush requires both outbox and queue to be enabled', {
      code: 'PHONE_OUTBOX_AUTOFLUSH_INVALID',
    });
  }

  if (settings.outbox.required && !settings.outbox.enabled) {
    throw new PhoneConfigurationError('PHONE_OUTBOX_REQUIRED requires PHONE_OUTBOX_ENABLED=true', {
      code: 'PHONE_OUTBOX_REQUIRED_DISABLED',
    });
  }

  const productionMode = settings.production || settings.profile === 'production';
  if (productionMode && settings.transport.rejectUnauthorized === false && !settings.foundation.allowInsecureTls) {
    throw new PhoneConfigurationError('Disabling TLS certificate verification is forbidden for Phone in production', {
      code: 'PHONE_INSECURE_TLS_FORBIDDEN',
    });
  }

  if (productionMode && !settings.foundation.allowVolatileStores) {
    const volatile = [];
    if (settings.queue.enabled && MEMORY_DRIVERS.has(settings.queue.driver)) volatile.push('queue');
    if (settings.outbox.enabled && MEMORY_DRIVERS.has(settings.outbox.driver)) volatile.push('outbox');
    if (settings.idempotency.required && MEMORY_DRIVERS.has(settings.idempotency.driver)) volatile.push('idempotency');
    if (volatile.length) {
      throw new PhoneConfigurationError(
        `Production Phone requires durable stores for: ${volatile.join(', ')}`,
        { code: 'PHONE_VOLATILE_STORE_FORBIDDEN', details: { subsystems: volatile } },
      );
    }
  }

  if (REDIS_DRIVERS.has(settings.outbox.driver)) {
    throw new PhoneConfigurationError('The current phone outbox supports memory and RawMongo stores; Redis outbox is not implemented', {
      code: 'PHONE_OUTBOX_DRIVER_UNSUPPORTED',
    });
  }

  for (const [name, driver] of Object.entries({
    rateLimit: settings.rateLimit.driver,
    idempotency: settings.idempotency.driver,
    queue: settings.queue.driver,
    outbox: settings.outbox.driver,
    receipts: settings.receipts.driver,
    inbound: settings.inbound.driver,
    verification: settings.verification.driver,
    audit: settings.audit.driver,
  })) {
    if (!MEMORY_DRIVERS.has(driver) && !REDIS_DRIVERS.has(driver) && !MONGO_DRIVERS.has(driver)) {
      throw new PhoneConfigurationError(`Unsupported phone ${name} driver [${driver}]`, {
        code: 'PHONE_DRIVER_UNSUPPORTED',
        details: { subsystem: name, driver },
      });
    }
  }

  return true;
}

function managerConfiguration(settings) {
  const options = cloneValue(settings);
  delete options.foundation;
  delete options.environment;
  delete options.production;
  delete options.webhooks;
  delete options.studio;
  return options;
}

/* -------------------------------------------------------------------------- */
/* RawMongo-backed stores used by the framework integration                   */
/* -------------------------------------------------------------------------- */

function dateOrNull(value) {
  if (value == null) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function milliseconds(value) {
  if (value == null) return null;
  if (typeof value === 'number') return value;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.getTime();
}

function fingerprint(value, secret = '') {
  const input = String(value || '');
  return secret
    ? createHmac('sha256', secret).update(input).digest('hex')
    : createHash('sha256').update(input).digest('hex');
}

export class RawMongoReceiptStore {
  constructor(messages, receipts, options = {}) {
    if (!messages || !receipts) throw new TypeError('RawMongoReceiptStore requires message and receipt collections');
    this.messages = messages;
    this.receipts = receipts;
    this.messageCollectionName = options.messageCollectionName || 'phone_messages';
    this.receiptCollectionName = options.receiptCollectionName || 'phone_receipts';
  }

  async register(result) {
    const now = new Date();
    const record = {
      messageId: String(result.messageId),
      providerMessageId: result.providerMessageId == null ? null : String(result.providerMessageId),
      provider: result.provider == null ? null : String(result.provider),
      status: result.status,
      history: [],
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };

    await this.messages.updateOne(
      { message_id: record.messageId },
      {
        $setOnInsert: {
          message_id: record.messageId,
          id: record.messageId,
          created_at: now,
          history: [],
        },
        $set: {
          provider_message_id: record.providerMessageId,
          provider: record.provider,
          status: record.status,
          updated_at: now,
        },
      },
      { upsert: true },
    );

    return record;
  }

  async resolve(provider, providerMessageId, messageId = null) {
    const query = messageId
      ? { $or: [{ message_id: String(messageId) }, { id: String(messageId) }] }
      : { provider: String(provider), provider_message_id: String(providerMessageId) };
    const record = await this.messages.findOne(query);
    return record ? this._fromRecord(record) : null;
  }

  async save(record) {
    const now = new Date();
    await this.messages.updateOne(
      { message_id: String(record.messageId) },
      {
        $set: {
          message_id: String(record.messageId),
          id: String(record.messageId),
          provider_message_id: record.providerMessageId == null ? null : String(record.providerMessageId),
          provider: record.provider == null ? null : String(record.provider),
          status: record.status,
          history: cloneValue(record.history || []),
          updated_at: now,
        },
        $setOnInsert: { created_at: dateOrNull(record.createdAt) || now },
      },
      { upsert: true },
    );
    return record;
  }

  async seen(receiptId) {
    return !!(await this.receipts.findOne({ _id: `receipt:${String(receiptId)}` }, { projection: { _id: 1 } }));
  }

  async markSeen(receiptId) {
    const id = String(receiptId);
    try {
      await this.receipts.insertOne({
        _id: `receipt:${id}`,
        receipt_id: id,
        provider: '*',
        received_at: new Date(),
      });
      return true;
    } catch (error) {
      if (isDuplicateKey(error)) return false;
      throw error;
    }
  }

  async get(messageId) {
    const record = await this.messages.findOne({
      $or: [{ message_id: String(messageId) }, { id: String(messageId) }],
    });
    return record ? this._fromRecord(record) : null;
  }

  _fromRecord(record) {
    return {
      messageId: String(record.message_id ?? record.id),
      providerMessageId: record.provider_message_id ?? record.providerMessageId ?? null,
      provider: record.provider ?? null,
      status: record.status,
      history: cloneValue(record.history || []),
      createdAt: (dateOrNull(record.created_at ?? record.createdAt) || new Date()).toISOString(),
      updatedAt: (dateOrNull(record.updated_at ?? record.updatedAt) || new Date()).toISOString(),
    };
  }

  snapshot() {
    return {
      type: 'rawmongo',
      messages: this.messageCollectionName,
      receipts: this.receiptCollectionName,
    };
  }

  async close() {}
}

export class RawMongoInboundStore {
  constructor(collection, options = {}) {
    if (!collection) throw new TypeError('RawMongoInboundStore requires a collection');
    this.collection = collection;
    this.collectionName = options.collectionName || 'phone_inbound';
    this.fingerprintSecret = options.fingerprintSecret || '';
  }

  async seen(id) {
    return !!(await this.collection.findOne({ _id: `inbound:${String(id)}` }, { projection: { _id: 1 } }));
  }

  async put(message) {
    const value = typeof message?.toJSON === 'function' ? message.toJSON() : cloneValue(message);
    const receivedAt = dateOrNull(value.receivedAt) || new Date();
    const record = {
      _id: `inbound:${String(value.id)}`,
      id: String(value.id),
      event_id: String(value.id),
      provider: value.provider,
      provider_message_id: value.providerMessageId,
      tenant_id: value.tenantId || null,
      from_fingerprint: value.from ? fingerprint(value.from, this.fingerprintSecret) : null,
      to_fingerprint: value.to ? fingerprint(value.to, this.fingerprintSecret) : null,
      keyword: String(value.body || '').trim().split(/\s+/)[0]?.toUpperCase() || null,
      received_at: receivedAt,
      payload: cloneValue(value),
    };

    try {
      await this.collection.insertOne(record);
    } catch (error) {
      if (!isDuplicateKey(error)) throw error;
    }
    return message;
  }

  async get(id) {
    const record = await this.collection.findOne({ _id: `inbound:${String(id)}` });
    return record?.payload ? cloneValue(record.payload) : null;
  }

  snapshot() {
    return { type: 'rawmongo', collection: this.collectionName };
  }

  async close() {}
}

export class RawMongoVerificationStore {
  constructor(collection, options = {}) {
    if (!collection) throw new TypeError('RawMongoVerificationStore requires a collection');
    this.collection = collection;
    this.collectionName = options.collectionName || 'phone_verifications';
    this.fingerprintSecret = options.fingerprintSecret || '';
  }

  async set(id, value) {
    const record = cloneValue(value);
    if (record && typeof record === 'object') delete record._id;
    await this.collection.updateOne(
      { id: String(id) },
      {
        $set: {
          ...record,
          id: String(id),
          tenant_id: record.tenantId || null,
          recipient_fingerprint: record.recipient ? fingerprint(record.recipient, this.fingerprintSecret) : null,
          created_at: dateOrNull(record.createdAt) || new Date(),
          updated_at: dateOrNull(record.updatedAt) || new Date(),
          expires_at: dateOrNull(record.expiresAt),
          last_sent_at: dateOrNull(record.lastSentAt),
          consumed_at: dateOrNull(record.consumedAt),
        },
      },
      { upsert: true },
    );
    return value;
  }

  async get(id) {
    const record = await this.collection.findOne({ id: String(id) });
    if (!record) return null;
    return {
      ...cloneValue(record),
      id: String(record.id),
      tenantId: record.tenantId ?? record.tenant_id ?? null,
      createdAt: milliseconds(record.createdAt ?? record.created_at),
      updatedAt: milliseconds(record.updatedAt ?? record.updated_at),
      expiresAt: milliseconds(record.expiresAt ?? record.expires_at),
      lastSentAt: milliseconds(record.lastSentAt ?? record.last_sent_at),
      consumedAt: milliseconds(record.consumedAt ?? record.consumed_at),
    };
  }

  async delete(id) {
    return Number((await this.collection.deleteOne({ id: String(id) }))?.deletedCount || 0) > 0;
  }

  snapshot() {
    return { type: 'rawmongo', collection: this.collectionName };
  }

  async close() {}
}

/* -------------------------------------------------------------------------- */
/* Runtime manager                                                            */
/* -------------------------------------------------------------------------- */

function normalizeCustomProviderDefinitions(app, definitions = {}, options = {}) {
  const output = {};
  for (const [rawName, rawDefinition] of Object.entries(definitions || {})) {
    const name = canonicalProviderName(rawName);
    let definition = rawDefinition;

    if (typeof definition === 'string') {
      const binding = definition;
      const resolved = safeResolve(app, binding, null);
      if (!resolved && options.deferMissing === true) {
        output[name] = binding;
        continue;
      }
      if (!resolved) {
        throw new PhoneConfigurationError(
          `Custom phone provider [${name}] references missing container binding [${binding}]`,
          { code: 'PHONE_CUSTOM_PROVIDER_BINDING_MISSING', details: { provider: name, binding } },
        );
      }
      definition = resolved;
    } else if (isPlainObject(definition) && typeof definition.binding === 'string') {
      const binding = definition.binding;
      const resolved = safeResolve(app, binding, null);
      if (!resolved && options.deferMissing === true) {
        output[name] = cloneValue(definition);
        continue;
      }
      if (!resolved) {
        throw new PhoneConfigurationError(
          `Custom phone provider [${name}] references missing container binding [${binding}]`,
          { code: 'PHONE_CUSTOM_PROVIDER_BINDING_MISSING', details: { provider: name, binding } },
        );
      }
      definition = resolved;
    }

    const valid = typeof definition === 'function'
      || typeof definition?.send === 'function'
      || typeof definition?.sendSMS === 'function'
      || typeof definition?.create === 'function';
    if (!valid) {
      throw new PhoneConfigurationError(
        `Custom phone provider [${name}] must be a class, factory, provider instance, or { binding } reference`,
        { code: 'PHONE_CUSTOM_PROVIDER_INVALID', details: { provider: name } },
      );
    }
    output[name] = definition;
  }
  return output;
}

function resolveTaggedProviders(app) {
  let values = [];
  try {
    if (typeof app?.tagged === 'function') values = app.tagged(PHONE_PROVIDER_TAG) || [];
    else if (typeof app?.container?.tagged === 'function') values = app.container.tagged(PHONE_PROVIDER_TAG) || [];
  } catch {
    values = [];
  }

  const output = {};
  for (const definition of Array.isArray(values) ? values : [values]) {
    if (!definition) continue;
    const name = definition.providerName
      || definition.name
      || definition.constructor?.providerName
      || definition.constructor?.name;
    if (name) output[String(name).toLowerCase()] = definition;
  }
  return output;
}

function resolveRedisClient(app, settings, subsystemConfig = {}, required = false) {
  const connection = firstDefined(subsystemConfig.connection, settings.foundation.redisConnection, null);
  let client = null;

  const connectionFactory = safeResolve(app, 'redis.connection', null);
  if (typeof connectionFactory === 'function') {
    try { client = connectionFactory(connection); } catch { client = null; }
  }

  if (!client) {
    const manager = safeResolve(app, 'redis.manager', null);
    if (manager && typeof manager.connection === 'function') {
      try { client = manager.connection(connection); } catch { client = null; }
    }
  }

  if (!client) client = safeResolve(app, 'redis', null);

  if (!client && required) {
    throw new PhoneConfigurationError(
      `Phone ${subsystemConfig.subsystem || 'subsystem'} requires RawNode Redis, but no Redis binding is available`,
      { code: 'PHONE_REDIS_REQUIRED' },
    );
  }

  return client;
}

function resolveMongoManager(app, required = false) {
  const manager = safeResolve(app, 'mongo', null) || safeResolve(app, 'rawmongo', null);
  if (!manager && required) {
    throw new PhoneConfigurationError('Phone persistence requires RawMongo, but no mongo binding is available', {
      code: 'PHONE_MONGO_REQUIRED',
    });
  }
  return manager;
}

function resolveMongoCollection(app, manager, name, required = false) {
  if (!manager) {
    if (required) throw new PhoneConfigurationError(`RawMongo collection [${name}] is unavailable`, { code: 'PHONE_MONGO_COLLECTION_REQUIRED' });
    return null;
  }
  if (typeof manager.collection === 'function') return manager.collection(name);
  if (typeof manager.db === 'function') return manager.db().collection(name);
  const factory = safeResolve(app, 'mongo.collection', null);
  if (typeof factory === 'function') return factory(name);
  if (required) throw new PhoneConfigurationError(`RawMongo manager cannot resolve collection [${name}]`, { code: 'PHONE_MONGO_COLLECTION_UNAVAILABLE' });
  return null;
}

function bindManagerInfrastructure(app, settings, options) {
  const override = (key) => safeResolve(app, key, null);

  options.logger = options.logger || override('phone.logger') || resolveLogger(app);
  options.externalEvents = options.externalEvents || override('phone.events.external') || resolveEvents(app);
  options.errorClassifier = override('phone.error-classifier') || options.errorClassifier;
  options.auditSink = override('phone.audit.sink') || options.auditSink;
  options.keywordRouter = override('phone.inbound.router') || options.keywordRouter;
  options.policy = override('phone.policy.custom') || options.policy;
  options.suppressions = override('phone.suppressions') || options.suppressions;

  options.customProviders = normalizeCustomProviderDefinitions(
    app,
    deepMerge(
      options.customProviders || {},
      deepMerge(override('phone.providers.custom') || {}, resolveTaggedProviders(app)),
    ),
  );
  for (const name of Object.keys(options.customProviders)) {
    if (!options.providers[name]) options.providers[name] = {};
  }

  const queueStore = override('phone.queue.store');
  const rateLimitStore = override('phone.rate-limit.store');
  const idempotencyStore = override('phone.idempotency.store');
  const receiptStore = override('phone.receipts.store');
  const inboundStore = override('phone.inbound.store');
  const verificationStore = override('phone.verification.store');
  const outboxStore = override('phone.outbox.store');

  if (queueStore) options.queueStore = queueStore;
  if (rateLimitStore) options.rateLimiter = new RateLimiter({ ...options.rateLimit, store: rateLimitStore });
  if (idempotencyStore) options.idempotencyStore = idempotencyStore;
  if (receiptStore) options.receiptStore = receiptStore;
  if (inboundStore) options.inboundStore = inboundStore;
  if (verificationStore) options.verificationStore = verificationStore;
  if (outboxStore) options.outboxStore = outboxStore;

  const redisNeeded = [options.queue?.driver, options.rateLimit?.driver, options.idempotency?.driver]
    .some((driver) => REDIS_DRIVERS.has(normalizeDriver(driver)));
  const mongoNeeded = [
    options.queue?.driver,
    options.idempotency?.driver,
    options.outbox?.driver,
    settings.receipts.driver,
    settings.inbound.driver,
    settings.verification.driver,
    settings.audit.driver,
  ].some((driver) => MONGO_DRIVERS.has(normalizeDriver(driver)));

  let redis = null;
  if (redisNeeded || settings.foundation.requireRedis) {
    redis = resolveRedisClient(app, settings, {}, redisNeeded || settings.foundation.requireRedis);
  }

  if (redis) {
    if (REDIS_DRIVERS.has(options.queue?.driver) && !options.queueStore) options.queue.client = redis;
    if (REDIS_DRIVERS.has(options.rateLimit?.driver) && !options.rateLimit?.redisClient) options.rateLimit.redisClient = redis;
    if (REDIS_DRIVERS.has(options.idempotency?.driver) && !options.idempotencyStore) options.idempotency.client = redis;
  }

  let mongo = null;
  if (mongoNeeded || settings.foundation.requireMongo) {
    mongo = resolveMongoManager(app, mongoNeeded || settings.foundation.requireMongo);
  }

  if (mongo) {
    if (MONGO_DRIVERS.has(options.queue?.driver) && !options.queueStore) {
      options.queue.collection = resolveMongoCollection(app, mongo, options.queue.collectionName || 'phone_queue', true);
    }
    if (MONGO_DRIVERS.has(options.idempotency?.driver) && !options.idempotencyStore) {
      options.idempotency.collection = resolveMongoCollection(app, mongo, options.idempotency.collectionName || 'phone_idempotency', true);
    }
    if (MONGO_DRIVERS.has(options.outbox?.driver) && !options.outboxStore) {
      options.outbox.collection = resolveMongoCollection(app, mongo, options.outbox.collectionName || 'phone_outbox', true);
    }

    const fingerprintSecret = settings.verification.secret || process.env.APP_KEY || '';

    if (MONGO_DRIVERS.has(settings.receipts.driver) && !options.receiptStore) {
      options.receiptStore = new RawMongoReceiptStore(
        resolveMongoCollection(app, mongo, settings.receipts.messageCollectionName, true),
        resolveMongoCollection(app, mongo, settings.receipts.receiptCollectionName, true),
        settings.receipts,
      );
    }

    if (MONGO_DRIVERS.has(settings.inbound.driver) && !options.inboundStore) {
      options.inboundStore = new RawMongoInboundStore(
        resolveMongoCollection(app, mongo, settings.inbound.collectionName, true),
        { ...settings.inbound, fingerprintSecret },
      );
    }

    if (MONGO_DRIVERS.has(settings.verification.driver) && !options.verificationStore) {
      options.verificationStore = new RawMongoVerificationStore(
        resolveMongoCollection(app, mongo, settings.verification.collectionName, true),
        { ...settings.verification, fingerprintSecret },
      );
    }

    if (MONGO_DRIVERS.has(settings.audit.driver) && !options.auditSink) {
      const collection = resolveMongoCollection(app, mongo, settings.audit.collectionName, true);
      options.auditSink = async (record) => {
        await collection.insertOne({
          event: record.action,
          created_at: dateOrNull(record.at) || new Date(),
          tenant_id: record.tenantId || null,
          message_id: record.messageId || null,
          provider: record.provider || null,
          record: cloneValue(record),
        });
      };
    }
  }

  return options;
}

class PhoneProviderRuntime {
  constructor(app, settings) {
    this.app = app;
    this.settings = settings;
    this.publicSettings = publicSettings(settings);
    this.logger = resolveLogger(app);
    this.externalEvents = resolveEvents(app);

    this.state = settings.foundation.enabled ? 'registered' : 'disabled';
    this.managerInstance = null;
    this.phoneInstance = null;
    this.managerPromise = null;
    this.readyPromise = null;
    this.closePromise = null;
    this.workers = new Set();
    this.workerStartPromise = null;
    this.outboxTimer = null;
    this.outboxRunning = false;
    this.outboxRunPromise = null;
    this.routesRegistered = false;
    this.readinessRegistered = false;
    this.runtimeResourceRegistered = false;
    this.globalGetter = null;
    this.lastHealth = null;
    this.lastError = null;
    this.registeredAt = Date.now();
    this.bootedAt = null;
    this.closedAt = null;
  }

  manager() {
    if (!this.settings.foundation.enabled) {
      throw new PhoneConfigurationError('RawNode Phone is disabled by PHONE_ENABLED=false', {
        code: 'PHONE_DISABLED',
        status: 503,
      });
    }
    if (this.managerInstance) return this.managerInstance;
    if (this.state === 'closing' || this.state === 'closed') {
      throw new PhoneConfigurationError('RawNode Phone has been closed', { code: 'PHONE_PROVIDER_CLOSED' });
    }

    try {
      const options = bindManagerInfrastructure(
        this.app,
        this.settings,
        managerConfiguration(this.settings),
      );
      this.managerInstance = new PhoneManager(options);
      this.phoneInstance = new Phone(this.managerInstance);
      this.state = 'initialized';
      return this.managerInstance;
    } catch (error) {
      this.state = 'failed';
      this.lastError = error;
      throw error;
    }
  }

  phone() {
    if (!this.phoneInstance) this.manager();
    return this.phoneInstance;
  }

  async ready(options = {}) {
    if (!this.settings.foundation.enabled) {
      return { ok: !this.settings.foundation.required, disabled: true, required: this.settings.foundation.required };
    }
    if (this.readyPromise) return this.readyPromise;

    this.readyPromise = (async () => {
      const startBackground = options.startBackground ?? allowsBackgroundAutoStart(this.app);
      this.state = 'booting';
      const manager = this.manager();

      if (manager.queue?.enabled && typeof manager.queue.store?.ensureGroup === 'function') {
        await manager.queue.store.ensureGroup();
      }

      if (startBackground && this.settings.queue.autoStart) await this.startWorkers();
      if (startBackground && this.settings.outbox.autoFlush) this.startOutboxFlusher();

      let health = null;
      if (options.health !== false && this.settings.foundation.healthCheckOnBoot) {
        health = await this.health({ probe: options.probe ?? this.settings.foundation.healthProbeOnBoot });
        if (!health.ok) {
          throw new PhoneConfigurationError('RawNode Phone boot health check failed', {
            code: 'PHONE_BOOT_HEALTH_FAILED',
            details: health,
          });
        }
      }

      this.state = 'ready';
      this.bootedAt = Date.now();
      return health || { ok: true };
    })().catch((error) => {
      this.state = 'failed';
      this.lastError = error;
      this.readyPromise = null;
      throw error;
    });

    return this.readyPromise;
  }

  async startWorkers() {
    assertBackgroundStartAllowed(this.app, 'phone.queue.workers.start');
    const manager = this.manager();
    if (!manager.queue?.enabled) {
      throw new PhoneConfigurationError('Phone queue workers require queue.enabled=true', {
        code: 'PHONE_QUEUE_DISABLED',
      });
    }
    if (this.workers.size) return [...this.workers];
    if (this.workerStartPromise) return this.workerStartPromise;

    this.workerStartPromise = (async () => {
      const count = Math.max(1, Number(this.settings.queue.workers || 1));
      const created = [];
      try {
        for (let index = 0; index < count; index++) {
          const worker = manager.createWorker({
            ...this.settings.queue,
            id: count === 1 ? undefined : `phone_worker_${process.pid || 0}_${index + 1}`,
          });
          created.push(worker);
          await worker.start();
          this.workers.add(worker);
        }
        return [...this.workers];
      } catch (error) {
        await Promise.allSettled(created.map((worker) => worker.stop({
          timeoutMs: this.settings.foundation.shutdownTimeoutMs,
        })));
        for (const worker of created) this.workers.delete(worker);
        throw error;
      }
    })().finally(() => {
      this.workerStartPromise = null;
    });

    return this.workerStartPromise;
  }

  async stopWorkers(options = {}) {
    if (this.workerStartPromise) {
      try { await this.workerStartPromise; } catch {}
    }
    const workers = [...this.workers];
    await Promise.allSettled(workers.map((worker) => worker.stop({
      timeoutMs: options.timeoutMs ?? this.settings.foundation.shutdownTimeoutMs,
    })));
    this.workers.clear();
  }

  startOutboxFlusher() {
    assertBackgroundStartAllowed(this.app, 'phone.outbox.flusher.start');
    if (this.outboxTimer || this.outboxRunning) return;
    const intervalMs = Math.max(50, Number(this.settings.outbox.flushIntervalMs || 1_000));

    const schedule = () => {
      if (this.state === 'closing' || this.state === 'closed') return;
      this.outboxTimer = setTimeout(async () => {
        this.outboxTimer = null;
        if (this.outboxRunning) return schedule();
        this.outboxRunning = true;
        this.outboxRunPromise = (async () => {
          try {
            await this.manager().flushOutbox({
              limit: this.settings.outbox.batchSize,
              leaseMs: this.settings.outbox.leaseMs,
              retryDelayMs: this.settings.outbox.retryDelayMs,
              workerId: `phone_outbox_${process.pid || 0}`,
            });
          } catch (error) {
            log(this.logger, 'error', '[PhoneServiceProvider] Outbox flush failed', safeError(error));
            dispatch(this.externalEvents, 'phone:outbox:flush-failed', { error: safeError(error) });
            if (this.settings.foundation.failFast && this.settings.outbox.required) this.lastError = error;
          } finally {
            this.outboxRunning = false;
          }
        })();
        await this.outboxRunPromise;
        this.outboxRunPromise = null;
        schedule();
      }, intervalMs);
      this.outboxTimer.unref?.();
    };

    schedule();
  }

  stopOutboxFlusher() {
    if (this.outboxTimer) clearTimeout(this.outboxTimer);
    this.outboxTimer = null;
  }

  async drain(options = {}) {
    this.stopOutboxFlusher();
    await this.stopWorkers(options);
    if (this.outboxRunPromise) {
      await withTimeout(
        () => this.outboxRunPromise,
        options.timeoutMs ?? this.settings.foundation.shutdownTimeoutMs,
        'phone outbox drain',
        { code: 'PHONE_OUTBOX_DRAIN_TIMEOUT' },
      );
    }
    return { ok: true, workers: 0, outboxRunning: this.outboxRunning };
  }

  async health(options = {}) {
    if (!this.settings.foundation.enabled) {
      const health = {
        ok: !this.settings.foundation.required,
        disabled: true,
        required: this.settings.foundation.required,
        profile: this.settings.profile,
      };
      this.lastHealth = health;
      return health;
    }

    try {
      const health = await withTimeout(
        () => this.manager().healthCheck({ probe: options.probe === true }),
        options.timeoutMs ?? this.settings.foundation.healthTimeoutMs,
        'phone health check',
        { code: 'PHONE_HEALTH_TIMEOUT' },
      );
      const normalized = {
        ...health,
        ok: health?.ok !== false && this.state !== 'failed' && this.state !== 'closed',
        providerState: this.state,
        workers: [...this.workers].map((worker) => worker.snapshot?.() || { running: worker.running }),
      };
      this.lastHealth = normalized;
      return normalized;
    } catch (error) {
      const health = {
        ok: false,
        providerState: this.state,
        error: safeError(error),
      };
      this.lastHealth = health;
      return health;
    }
  }

  metrics() {
    return this.managerInstance?.metricsSnapshot?.() || null;
  }

  prometheus() {
    return this.managerInstance?.prometheus?.() || '';
  }

  diagnostics() {
    const manager = this.managerInstance;
    return {
      state: this.state,
      enabled: this.settings.foundation.enabled,
      required: this.settings.foundation.required,
      initialized: !!manager,
      settings: this.publicSettings,
      providers: manager?.registry?.metadata?.() || Object.keys(this.settings.providers).map((name) => ({ name, configured: true })),
      queue: manager?.queue?.snapshot?.() || null,
      outbox: manager?.outbox?.snapshot?.() || null,
      receipts: manager?.receipts?.snapshot?.() || null,
      inbound: manager?.inbound?.snapshot?.() || null,
      verification: manager?.verification?.snapshot?.() || null,
      workers: [...this.workers].map((worker) => worker.snapshot?.() || null),
      lastHealth: cloneValue(this.lastHealth),
      lastError: safeError(this.lastError),
      registeredAt: this.registeredAt,
      bootedAt: this.bootedAt,
      closedAt: this.closedAt,
    };
  }

  async close(options = {}) {
    if (this.closePromise) return this.closePromise;
    if (this.state === 'closed') return;

    this.closePromise = (async () => {
      this.state = 'closing';
      await this.drain(options);
      if (this.managerInstance) {
        await withTimeout(
          () => this.managerInstance.close({ timeoutMs: options.timeoutMs ?? this.settings.foundation.shutdownTimeoutMs }),
          options.timeoutMs ?? this.settings.foundation.shutdownTimeoutMs,
          'phone manager close',
          { code: 'PHONE_SHUTDOWN_TIMEOUT' },
        );
      }
      this.managerInstance = null;
      this.phoneInstance = null;
      this.readyPromise = null;
      this.state = 'closed';
      this.closedAt = Date.now();
    })().finally(() => {
      this.closePromise = null;
    });

    return this.closePromise;
  }
}

/* -------------------------------------------------------------------------- */
/* Service provider                                                           */
/* -------------------------------------------------------------------------- */

export class PhoneServiceProvider {
  static dependencies = ['app'];
  static providerId = 'rawnode.phone.enterprise';
  static priority = 35;
  static deferred = false;

  static provides = Object.freeze([
    'phone',
    'phone.default',
    'phone.manager',
    'phone.runtime',
    'phone.settings',
    'phone.config',
    'phone.queue',
    'phone.receipts',
    'phone.inbound',
    'phone.outbox',
    'phone.verification',
    'phone.metrics',
    'phone.metrics.snapshot',
    'phone.health',
    'phone.health.check',
    'phone.readiness',
    'phone.events',
    'phone.audit',
    'phone.transport',
    'phone.registry',
    'phone.router',
    'phone.pipeline',
    'phone.policy',
    'phone.idempotency',
    'phone.rate-limiter',
    'phone.circuit-breaker',
    'phone.bulkhead',
    'phone.provider',
    'phone.providers',
    'phone.worker.create',
    'phone.worker.start',
    'phone.worker.stop',
    'phone.outbox.flush',
    'phone.fake',
    'phone.ready',
    'phone.close',
    'phone.drain',
    'phone.doctor',
    'phone.diagnostics',
    'phone.prometheus',
    'phone.webhook.receipt',
    'phone.webhook.inbound',
    'phone.studio',
    'phone.studio.manager',
    'phone.studio.health',
    'phone.studio.metrics',
    'phone.studio.manifest',
    'phone.studio.generator',
  ]);

  constructor(app) {
    this.app = app;
    this.settings = null;
    this.runtime = null;
    this.studio = null;
    this.studioCommandBindings = Object.freeze([]);
  }

  register() {
    const config = this.app.resolve('config');
    const settings = normalizePhoneSettings(config, this.app, process.env);
    const runtime = new PhoneProviderRuntime(this.app, settings);

    this.settings = settings;
    this.runtime = runtime;

    this._bindRuntime(runtime, settings);
    this._bindPrimitives();
    this._bindHelpers(runtime, settings);
    this._registerCommands(settings);
    this._bindStudio(runtime, settings);
    this._tagServices();

    PhoneFacadeBase.setApplication(this.app);

    log(resolveLogger(this.app), 'debug', '[PhoneServiceProvider] Phone services registered; manager creation is lazy.', {
      enabled: settings.foundation.enabled,
      profile: settings.profile,
      defaultProvider: settings.defaultProvider,
      providers: Object.keys(settings.providers),
    });
  }

  _bindRuntime(runtime, settings) {
    const app = this.app;

    bindInstance(app, 'phone.runtime', runtime);
    bindInstance(app, 'phone.settings', runtime.publicSettings);
    bindInstance(app, 'phone.config', runtime.publicSettings);

    bindSingleton(app, 'phone.manager', () => runtime.manager());
    bindSingleton(app, 'phone', () => runtime.phone());
    bindSingleton(app, 'phone.default', () => runtime.phone());

    bindSingleton(app, 'phone.queue', () => runtime.manager().queue);
    bindSingleton(app, 'phone.receipts', () => runtime.manager().receipts);
    bindSingleton(app, 'phone.inbound', () => runtime.manager().inbound);
    bindSingleton(app, 'phone.outbox', () => runtime.manager().outbox);
    bindSingleton(app, 'phone.verification', () => runtime.manager().verification);
    bindSingleton(app, 'phone.metrics', () => runtime.manager().metrics);
    bindSingleton(app, 'phone.health', () => runtime.manager().health);
    bindSingleton(app, 'phone.events', () => runtime.manager().events);
    bindSingleton(app, 'phone.audit', () => runtime.manager().audit);
    bindSingleton(app, 'phone.transport', () => runtime.manager().transport);
    bindSingleton(app, 'phone.registry', () => runtime.manager().registry);
    bindSingleton(app, 'phone.router', () => runtime.manager().router);
    bindSingleton(app, 'phone.pipeline', () => runtime.manager().pipeline);
    bindSingleton(app, 'phone.policy', () => runtime.manager().policy);
    bindSingleton(app, 'phone.idempotency', () => runtime.manager().idempotency);
    bindSingleton(app, 'phone.rate-limiter', () => runtime.manager().rateLimiter);
    bindSingleton(app, 'phone.circuit-breaker', () => runtime.manager().circuitBreaker);
    bindSingleton(app, 'phone.bulkhead', () => runtime.manager().bulkhead);

    bindSingleton(app, 'phone.ready', () => (options = {}) => runtime.ready(options));
    bindSingleton(app, 'phone.close', () => (options = {}) => runtime.close(options));
    bindSingleton(app, 'phone.drain', () => (options = {}) => runtime.drain(options));
    bindSingleton(app, 'phone.health.check', () => (options = {}) => runtime.health(options));
    bindSingleton(app, 'phone.readiness', () => (options = {}) => runtime.health(options));
    bindSingleton(app, 'phone.doctor', () => async (options = {}) => ({
      health: await runtime.health({ probe: options.probe === true }),
      diagnostics: runtime.diagnostics(),
    }));
    bindSingleton(app, 'phone.diagnostics', () => () => runtime.diagnostics());
    bindSingleton(app, 'phone.metrics.snapshot', () => () => runtime.metrics());
    bindSingleton(app, 'phone.prometheus', () => () => runtime.prometheus());
    bindSingleton(app, 'phone.provider', () => (name) => runtime.manager().provider(name));
    bindSingleton(app, 'phone.providers', () => () => runtime.manager().registry.metadata());
    bindSingleton(app, 'phone.worker.create', () => (options = {}) => runtime.manager().createWorker(options));
    bindSingleton(app, 'phone.worker.start', () => () => runtime.startWorkers());
    bindSingleton(app, 'phone.worker.stop', () => (options = {}) => runtime.stopWorkers(options));
    bindSingleton(app, 'phone.outbox.flush', () => (options = {}) => runtime.manager().flushOutbox(options));
    bindSingleton(app, 'phone.fake', () => (options = {}) => createPhoneFake(options));

    bindSingleton(app, 'phone.webhook.receipt', () => async (req, res) => {
      const provider = req?.params?.provider || req?.provider || req?.body?.provider;
      if (!provider) throw new PhoneValidationError('Phone webhook provider is required', { code: 'PHONE_WEBHOOK_PROVIDER_REQUIRED' });
      const result = await runtime.manager().processWebhook(provider, req);
      return respondJson(res, settings.webhooks.successStatus, { ok: true, result: webhookResult(result) });
    });

    bindSingleton(app, 'phone.webhook.inbound', () => async (req, res) => {
      const provider = req?.params?.provider || req?.provider || req?.body?.provider;
      if (!provider) throw new PhoneValidationError('Phone webhook provider is required', { code: 'PHONE_WEBHOOK_PROVIDER_REQUIRED' });
      const result = await runtime.manager().processInboundWebhook(provider, req);
      return respondJson(res, settings.webhooks.successStatus, { ok: true, result: webhookResult(result) });
    });
  }

  _bindPrimitives() {
    for (const [name, value] of Object.entries(PHONE_PRIMITIVES)) {
      bindInstance(this.app, name, value);
      bindInstance(this.app, `phone.${name}`, value);
    }

    bindInstance(this.app, 'resolvePhoneCompatibilityProfile', resolveCompatibilityProfile);

    bindInstance(this.app, 'RawMongoReceiptStore', RawMongoReceiptStore);
    bindInstance(this.app, 'RawMongoInboundStore', RawMongoInboundStore);
    bindInstance(this.app, 'RawMongoVerificationStore', RawMongoVerificationStore);
  }

  _bindHelpers(runtime, settings) {
    const app = this.app;
    if (settings.foundation.appHelpers) {
      if (typeof app.phone !== 'function') app.phone = () => runtime.phone();
      if (typeof app.phoneManager !== 'function') app.phoneManager = () => runtime.manager();
      if (typeof app.phoneHealth !== 'function') app.phoneHealth = (options = {}) => runtime.health(options);
      if (typeof app.phoneReady !== 'function') app.phoneReady = (options = {}) => runtime.ready(options);
      if (typeof app.phoneProvider !== 'function') app.phoneProvider = (name) => runtime.manager().provider(name);
      if (typeof app.phoneQueue !== 'function') app.phoneQueue = () => runtime.manager().queue;
      if (typeof app.phoneVerification !== 'function') app.phoneVerification = () => runtime.manager().verification;
    }

    if (settings.foundation.exposeGlobal) {
      const canSet = settings.foundation.overwriteGlobals || !Object.prototype.hasOwnProperty.call(globalThis, 'Phone');
      if (canSet) {
        runtime.globalGetter = () => runtime.phone();
        Object.defineProperty(globalThis, 'Phone', {
          configurable: true,
          enumerable: false,
          get: runtime.globalGetter,
        });
      }
    }
  }

  _registerCommands(settings) {
    if (!settings.foundation.registerCommands) return;

    for (const CommandClass of PHONE_COMMANDS) {
      const command = new CommandClass(this.app);
      const token = String(command.signature || CommandClass.name).trim().split(/\s+/)[0];
      const key = `command.${token.replace(/:/g, '.')}`;
      bindInstance(this.app, key, command);
      tag(this.app, key, COMMAND_TAG);
    }
  }

  _bindStudio(runtime, settings) {
    const app = this.app;
    const config = safeResolve(app, 'config', null);
    const studioConfig = deepMerge(
      isPlainObject(settings.studio) ? settings.studio : {},
      configGet(config, 'phoneStudio', {}),
      configGet(config, 'phone.studio', {}),
    );
    const studio = createPhoneStudio({
      app,
      root: app?.basePath || app?.rootPath || process.cwd(),
      config: studioConfig,
      managerResolver: () => runtime.manager(),
      runtimeResolver: () => runtime,
      viewResolver: () => safeResolve(app, 'view', null),
      eventsResolver: () => resolveEvents(app),
      PhoneMessage,
      EncodingDetector,
      SegmentCounter,
      dbResolver: () => safeResolve(app, 'db', null),
    });

    this.studio = studio;
    bindInstance(app, 'phone.studio', studio);
    bindInstance(app, 'phone.studio.manager', studio);
    bindInstance(app, 'phone.studio.health', () => studio.health());
    bindInstance(app, 'phone.studio.metrics', () => studio.metrics());
    bindInstance(app, 'phone.studio.manifest', studio.manifest);
    bindInstance(app, 'phone.studio.generator', studio.generator);

    const registration = registerPhoneStudioCommands(app, studio, {
      collisionPolicy: 'preserve',
    });
    this.studioCommandBindings = registration.bindings;

    if (settings.foundation.appHelpers) {
      if (typeof app.phoneStudio !== 'function') app.phoneStudio = () => studio;
      if (typeof app.phoneMessage !== 'function') {
        app.phoneMessage = (name, options = {}) => studio.resolve(name, options);
      }
    }
  }

  _tagServices() {
    for (const key of PhoneServiceProvider.provides) {
      if (appBound(this.app, key)) tag(this.app, key, PHONE_SERVICE_TAG);
    }
    for (const key of ['phone.health.check', 'phone.readiness', 'phone.doctor']) {
      if (appBound(this.app, key)) tag(this.app, key, PHONE_HEALTH_TAG);
    }
  }

  async boot(context = {}) {
    const settings = this.settings;
    const startBackground = context.startBackground ?? allowsBackgroundAutoStart(this.app);
    const runtime = this.runtime;
    const logger = resolveLogger(this.app);
    const events = resolveEvents(this.app);

    dispatch(events, 'phone:provider:booting', {
      enabled: settings.foundation.enabled,
      required: settings.foundation.required,
      profile: settings.profile,
      defaultProvider: settings.defaultProvider,
      providers: Object.keys(settings.providers),
      queue: { enabled: settings.queue.enabled, driver: settings.queue.driver, autoStart: settings.queue.autoStart },
      outbox: { enabled: settings.outbox.enabled, driver: settings.outbox.driver, autoFlush: settings.outbox.autoFlush },
    });

    this._registerReadiness();
    this._registerRuntimeResource();
    this._registerWebhookRoutes();

    if (!settings.foundation.enabled) {
      //log(logger, 'info', '[PhoneServiceProvider] RawNode Phone is disabled by PHONE_ENABLED=false.');
      dispatch(events, 'phone:provider:disabled', { required: settings.foundation.required });
      if (settings.foundation.required && settings.foundation.failFast) {
        throw new PhoneConfigurationError('RawNode Phone is required but disabled', { code: 'PHONE_REQUIRED_DISABLED' });
      }
      return;
    }

    try {
      let health = null;
      if (settings.foundation.eagerManager
        || (startBackground && settings.queue.autoStart)
        || (startBackground && settings.outbox.autoFlush)
        || settings.foundation.healthCheckOnBoot) {
        health = await runtime.ready({
          health: settings.foundation.healthCheckOnBoot,
          probe: settings.foundation.healthProbeOnBoot,
          startBackground,
        });
      }

      if (settings.foundation.bootSummary) {
        // log(
        //   logger,
        //   'info',
        //   `[PhoneServiceProvider] Ready profile=${settings.profile} `
        //     + `provider=${settings.defaultProvider} `
        //     + `fallbacks=${settings.fallbackProviders.join(',') || 'none'} `
        //     + `queue=${settings.queue.enabled ? settings.queue.driver : 'disabled'} `
        //     + `outbox=${settings.outbox.enabled ? settings.outbox.driver : 'disabled'} `
        //     + `mode=${runtime.managerInstance ? 'initialized' : 'lazy'}.`,
        // );
      }

      dispatch(events, 'phone:provider:ready', {
        profile: settings.profile,
        defaultProvider: settings.defaultProvider,
        initialized: !!runtime.managerInstance,
        health,
        diagnostics: runtime.diagnostics(),
      });
    } catch (error) {
      runtime.lastError = error;
      runtime.state = 'failed';
      log(logger, 'error', '[PhoneServiceProvider] RawNode Phone boot failed', safeError(error));
      dispatch(events, 'phone:provider:failed', {
        error: safeError(error),
        diagnostics: runtime.diagnostics(),
      });
      if (settings.foundation.failFast || settings.foundation.required) throw error;
    }
  }

  _registerReadiness() {
    const settings = this.settings;
    const runtime = this.runtime;
    if (!settings.foundation.registerReadiness || runtime.readinessRegistered) return;

    const registry = safeResolve(this.app, 'app.readiness', null);
    if (!registry || typeof registry.register !== 'function') return;

    registry.register('phone', () => runtime.health({ probe: false }), {
      critical: settings.foundation.readinessCritical,
      timeoutMs: settings.foundation.healthTimeoutMs,
      tags: ['readiness', 'liveness'],
    });
    runtime.readinessRegistered = true;
  }

  _registerRuntimeResource() {
    const settings = this.settings;
    const runtime = this.runtime;
    if (!settings.foundation.registerRuntimeResource || runtime.runtimeResourceRegistered) return;

    const pm = safeResolve(this.app, 'runtime.pm', null) || safeResolve(this.app, 'pm.runtime', null);
    if (!pm || typeof pm.registerResource !== 'function') return;

    pm.registerResource('phone', {
      health: () => runtime.health({ probe: false }),
      metrics: () => runtime.metrics(),
      drain: (options = {}) => runtime.drain(options),
      shutdown: (options = {}) => runtime.close(options),
    });
    runtime.runtimeResourceRegistered = true;
  }

  _registerWebhookRoutes() {
    const settings = this.settings;
    const runtime = this.runtime;
    if (!settings.webhooks.autoRegister || runtime.routesRegistered) return;

    const router = safeResolve(this.app, 'router', null);
    if (!router) {
      if (settings.foundation.strictConfig) {
        throw new PhoneConfigurationError('PHONE_WEBHOOK_ROUTES=true requires the RawNode router binding', {
          code: 'PHONE_WEBHOOK_ROUTER_REQUIRED',
        });
      }
      return;
    }

    const receipt = safeResolve(this.app, 'phone.webhook.receipt', null);
    const inbound = safeResolve(this.app, 'phone.webhook.inbound', null);
    registerPostRoute(router, settings.webhooks.receiptPath, wrapWebhookHandler(receipt, settings));
    registerPostRoute(router, settings.webhooks.inboundPath, wrapWebhookHandler(inbound, settings));
    runtime.routesRegistered = true;
  }

  async teardown() {
    const logger = resolveLogger(this.app);
    const events = resolveEvents(this.app);
    const runtime = this.runtime;
    if (!runtime) return;

    dispatch(events, 'phone:provider:tearing-down', {
      state: runtime.state,
      workers: runtime.workers.size,
    });

    try {
      await this.studio?.close?.();
      await runtime.close({ timeoutMs: this.settings.foundation.shutdownTimeoutMs });
      dispatch(events, 'phone:provider:closed', { diagnostics: runtime.diagnostics() });
    } catch (error) {
      log(logger, 'warn', '[PhoneServiceProvider] Phone shutdown failed', safeError(error));
      dispatch(events, 'phone:provider:teardown-failed', { error: safeError(error) });
      if (this.settings.foundation.failFast) throw error;
    } finally {
      const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'Phone');
      if (this.settings.foundation.exposeGlobal && descriptor?.get === runtime.globalGetter) {
        try { delete globalThis.Phone; } catch {}
      }
      runtime.globalGetter = null;
      this.studio = null;
      this.studioCommandBindings = Object.freeze([]);
      if (PhoneFacadeBase.app === this.app) PhoneFacadeBase.setApplication(null);
    }
  }

  async tearDown() {
    return this.teardown();
  }

  async close() {
    return this.teardown();
  }
}

function registerPostRoute(router, path, handler) {
  if (typeof router.post === 'function') return router.post(path, handler);
  if (typeof router.add === 'function') return router.add('POST', path, handler);
  if (typeof router.route === 'function') {
    const route = router.route(path);
    if (route && typeof route.post === 'function') return route.post(handler);
  }
  throw new PhoneConfigurationError('RawNode router does not expose post(), add(), or route().post()', {
    code: 'PHONE_WEBHOOK_ROUTER_UNSUPPORTED',
  });
}

function wrapWebhookHandler(handler, settings) {
  return async (req, res) => {
    try {
      return await handler(req, res);
    } catch (error) {
      const status = Number(error?.status || error?.statusCode || 400);
      const safeStatus = status >= 400 && status <= 599 ? status : 500;
      const body = {
        ok: false,
        error: error?.code || 'PHONE_WEBHOOK_ERROR',
        message: settings.production ? 'Phone webhook processing failed.' : (error?.message || 'Phone webhook processing failed.'),
      };
      return respondJson(res, safeStatus, body);
    }
  };
}

function respondJson(res, status, body) {
  if (!res) return body;
  if (typeof res.status === 'function') {
    const target = res.status(status);
    if (typeof target?.json === 'function') return target.json(body);
    if (typeof target?.send === 'function') return target.send(body);
  }
  if (typeof res.json === 'function') {
    if ('statusCode' in res) res.statusCode = status;
    return res.json(body);
  }
  if ('statusCode' in res) res.statusCode = status;
  if (typeof res.setHeader === 'function') res.setHeader('content-type', 'application/json; charset=utf-8');
  if (typeof res.end === 'function') return res.end(JSON.stringify(body));
  return body;
}

function webhookResult(result) {
  if (!result || typeof result !== 'object') return result;
  if (typeof result.toJSON === 'function') return result.toJSON();
  if (result.message?.toJSON) return { ...result, message: result.message.toJSON(), request: undefined };
  return cloneValue(result);
}

export { PhoneProviderRuntime, normalizePhoneSettings, publicSettings };
export default PhoneServiceProvider;

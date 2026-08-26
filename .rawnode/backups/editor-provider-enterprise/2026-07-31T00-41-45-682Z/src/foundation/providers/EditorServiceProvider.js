'use strict';

// src/foundation/providers/EditorServiceProvider.js
//
// Framework-level integration for RawNode Editor Enterprise.
// The editor module owns editor-domain composition; this provider owns:
// - framework/environment configuration normalization
// - lifecycle/readiness/fail-fast policy
// - dependency verification
// - diagnostics, health, metrics, and fluent application helpers
// - compatibility-safe service aliases and primitive bindings

import { hostname } from 'node:os';
import { performance } from 'node:perf_hooks';

import { allowsBackgroundAutoStart } from '../lifecycle/InvocationContext.js';
import * as Editor from '#editor';

/* -------------------------------------------------------------------------- */
/* Constants                                                                  */
/* -------------------------------------------------------------------------- */

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enable', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disable', 'disabled']);
const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const COLLECTION_NAME = /^(?!system\.)(?!.*\0)[^$]+$/;
const HEALTH_CHECK_NAMES = Object.freeze(['repository', 'history', 'outbox', 'schema', 'realtime']);
const DEFAULT_REQUIRED_HEALTH_CHECKS = Object.freeze(['repository', 'schema']);

const EDITOR_BINDING_OVERRIDES = Object.freeze({
  repository: 'editor.repository',
  history: 'editor.history',
  outbox: 'editor.outbox',
  cache: 'editor.cache',
  authorizer: 'editor.authorizer',
  rateLimiter: 'editor.rateLimiter',
  protocol: 'editor.protocol',
  unitOfWork: 'editor.unitOfWork',
  htmlRenderer: 'editor.renderer.html',
  textRenderer: 'editor.renderer.text',
  markdownRenderer: 'editor.renderer.markdown',
  jsonRenderer: 'editor.renderer.json',
});

const EDITOR_PRIMITIVES = Object.freeze({
  'editor.class.Engine': 'EditorEngine',
  'editor.class.Schema': 'EditorSchema',
  'editor.class.Manager': 'EditorManager',
  'editor.class.DocumentHandle': 'EditorDocumentHandle',
  'editor.class.Repository': 'EditorRepository',
  'editor.class.RawMongoRepository': 'RawMongoEditorRepository',
  'editor.class.HistoryRepository': 'EditorHistoryRepository',
  'editor.class.RawMongoHistoryRepository': 'RawMongoEditorHistoryRepository',
  'editor.class.OutboxRepository': 'EditorOutboxRepository',
  'editor.class.RawMongoOutboxRepository': 'RawMongoEditorOutboxRepository',
  'editor.class.CacheRepository': 'EditorCacheRepository',
  'editor.class.UnitOfWork': 'EditorUnitOfWork',
  'editor.class.OutboxWorker': 'EditorOutboxWorker',
  'editor.class.Protocol': 'EditorProtocol',
  'editor.class.SecurityPolicy': 'EditorSecurityPolicy',
  'editor.class.Authorizer': 'EditorAuthorizer',
  'editor.class.RateLimiter': 'EditorRateLimiter',
  'editor.class.Metrics': 'EditorMetrics',
  'editor.class.Audit': 'EditorAudit',
  'editor.class.Health': 'EditorHealth',
  'editor.class.RealtimeBridge': 'EditorRealtimeBridge',
  'editor.class.HtmlRenderer': 'HtmlRenderer',
  'editor.class.PlainTextRenderer': 'PlainTextRenderer',
  'editor.class.MarkdownRenderer': 'MarkdownRenderer',
  'editor.class.JsonRenderer': 'JsonRenderer',
});

const PROVIDES = Object.freeze([
  'editor',
  'editor.config',
  'editor.settings',
  'editor.schema',
  'editor.repository',
  'editor.history',
  'editor.outbox',
  'editor.cache',
  'editor.authorizer',
  'editor.rateLimiter',
  'editor.metrics',
  'editor.audit',
  'editor.protocol',
  'editor.unitOfWork',
  'editor.manager',
  'editor.realtime',
  'editor.outbox.worker',
  'editor.runtime',
  'editor.health',
  'editor.inspect',
  'editor.diagnostics',
  'editor.prometheus',
  'editor.ready',
]);

/* -------------------------------------------------------------------------- */
/* Small zero-dependency utilities                                             */
/* -------------------------------------------------------------------------- */

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function deepGet(value, path, fallback = undefined) {
  if (!value || typeof path !== 'string' || !path) return fallback;
  let cursor = value;
  for (const key of path.split('.')) {
    if (cursor == null) return fallback;
    cursor = cursor[key];
  }
  return cursor === undefined ? fallback : cursor;
}

function deepSet(target, path, value) {
  if (value === undefined) return target;
  const keys = String(path).split('.').filter(Boolean);
  let cursor = target;
  for (let index = 0; index < keys.length - 1; index++) {
    const key = keys[index];
    if (BLOCKED_KEYS.has(key)) return target;
    if (!isPlainObject(cursor[key])) cursor[key] = Object.create(null);
    cursor = cursor[key];
  }
  const last = keys[keys.length - 1];
  if (last && !BLOCKED_KEYS.has(last)) cursor[last] = value;
  return target;
}

function clone(value, seen = new WeakMap()) {
  if (value == null || typeof value !== 'object') return value;
  if (seen.has(value)) return seen.get(value);

  if (Array.isArray(value)) {
    const output = [];
    seen.set(value, output);
    for (const item of value) output.push(clone(item, seen));
    return output;
  }

  if (!isPlainObject(value)) return value;
  const output = Object.create(null);
  seen.set(value, output);
  for (const [key, item] of Object.entries(value)) {
    if (!BLOCKED_KEYS.has(key)) output[key] = clone(item, seen);
  }
  return output;
}

function deepMerge(...sources) {
  const output = Object.create(null);
  for (const source of sources) {
    if (!isPlainObject(source)) continue;
    for (const [key, value] of Object.entries(source)) {
      if (BLOCKED_KEYS.has(key)) continue;
      if (isPlainObject(value) && isPlainObject(output[key])) output[key] = deepMerge(output[key], value);
      else if (isPlainObject(value)) output[key] = deepMerge(value);
      else output[key] = clone(value);
    }
  }
  return output;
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

function envString(name) {
  const value = process.env[name];
  if (value == null) return undefined;
  const normalized = String(value).trim();
  return normalized.length ? normalized : undefined;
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

function envBool(name) {
  const value = envString(name);
  return value === undefined ? undefined : parseBool(value, undefined);
}

function parseInteger(value, fallback = undefined, options = {}) {
  if (value == null || value === '') return fallback;
  const number = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(number)) return fallback;
  const integer = Math.trunc(number);
  const min = Number.isFinite(options.min) ? options.min : Number.MIN_SAFE_INTEGER;
  const max = Number.isFinite(options.max) ? options.max : Number.MAX_SAFE_INTEGER;
  return Math.max(min, Math.min(max, integer));
}

function envInteger(name, options = {}) {
  const value = envString(name);
  return value === undefined ? undefined : parseInteger(value, undefined, options);
}

function parseBytes(value, fallback = undefined) {
  if (value == null || value === '') return fallback;
  if (typeof value === 'number') return Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : fallback;
  const match = String(value).trim().toLowerCase().match(/^(\d+(?:\.\d+)?)\s*(b|kb|kib|mb|mib|gb|gib)?$/);
  if (!match) return fallback;
  const unit = match[2] || 'b';
  const multiplier = {
    b: 1,
    kb: 1_000,
    kib: 1_024,
    mb: 1_000_000,
    mib: 1_048_576,
    gb: 1_000_000_000,
    gib: 1_073_741_824,
  }[unit];
  return Math.max(0, Math.trunc(Number(match[1]) * multiplier));
}

function envBytes(name) {
  const value = envString(name);
  return value === undefined ? undefined : parseBytes(value, undefined);
}

function parseDurationMs(value, fallback = undefined) {
  if (value == null || value === '') return fallback;
  if (typeof value === 'number') return Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : fallback;
  const match = String(value).trim().toLowerCase().match(/^(\d+(?:\.\d+)?)\s*(ms|s|m|h)?$/);
  if (!match) return fallback;
  const multiplier = { ms: 1, s: 1_000, m: 60_000, h: 3_600_000 }[match[2] || 'ms'];
  return Math.max(0, Math.trunc(Number(match[1]) * multiplier));
}

function envDurationMs(name) {
  const value = envString(name);
  return value === undefined ? undefined : parseDurationMs(value, undefined);
}

function envList(name) {
  const value = envString(name);
  if (value === undefined) return undefined;
  return value.split(',').map((item) => item.trim()).filter(Boolean);
}

function appEnvironment() {
  return (envString('APP_ENV') || envString('NODE_ENV') || 'development').toLowerCase();
}

function safeHas(app, key) {
  try {
    if (typeof app?.has === 'function' && app.has(key)) return true;
  } catch {}
  try {
    if (typeof app?.container?.has === 'function' && app.container.has(key)) return true;
  } catch {}
  return false;
}

function safeResolve(app, key, fallback = null) {
  try {
    if (typeof app?.resolve === 'function') {
      const value = app.resolve(key);
      return value === undefined ? fallback : value;
    }
  } catch {}
  try {
    if (typeof app?.container?.resolve === 'function') {
      const value = app.container.resolve(key);
      return value === undefined ? fallback : value;
    }
  } catch {}
  return fallback;
}

function resolveFirst(app, keys, fallback = null) {
  for (const key of keys) {
    if (!safeHas(app, key)) continue;
    const value = safeResolve(app, key, undefined);
    if (value !== undefined && value !== null) return value;
  }
  return fallback;
}

function resolveLogger(app) {
  const logger = resolveFirst(app, ['logger', 'log'], null);
  return logger && (typeof logger.info === 'function' || typeof logger.log === 'function') ? logger : console;
}

function resolveEvents(app) {
  return resolveFirst(app, ['events', 'event.bus', 'event.dispatcher'], null);
}

function loggerTarget(logger) {
  try { return logger?.getTarget?.() || logger; }
  catch { return logger; }
}

function hasOpenTransportCircuit(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object') return false;
  if (seen.has(value)) return false;
  seen.add(value);
  if (value.circuitOpen === true) return true;
  if (Array.isArray(value)) return value.some((item) => hasOpenTransportCircuit(item, seen));
  for (const child of Object.values(value)) {
    if (hasOpenTransportCircuit(child, seen)) return true;
  }
  return false;
}

function loggerCircuitOpen(logger) {
  const target = loggerTarget(logger);
  try { return hasOpenTransportCircuit(target?.health?.()); }
  catch { return false; }
}

function diagnosticText(value) {
  if (value instanceof Error) {
    const code = value.code ? ` [${value.code}]` : '';
    return `${value.name || 'Error'}${code}: ${value.message || String(value)}`;
  }
  if (typeof value === 'string') return value;
  if (value == null) return String(value ?? '');
  try {
    return JSON.stringify(value, (_key, item) => {
      if (item instanceof Error) return safeError(item);
      if (typeof item === 'bigint') return item.toString();
      return item;
    });
  } catch {
    return String(value);
  }
}

function directProviderWrite(level, ...args) {
  const destination = ['warn', 'error', 'critical', 'alert', 'emergency'].includes(level)
    ? process.stderr
    : process.stdout;
  const line = args.map(diagnosticText).filter(Boolean).join(' ');
  try {
    destination.write(`[${new Date().toISOString()}] [${String(level || 'info').toUpperCase()}] ${line}\n`);
  } catch {
    try { console.error(line); } catch {}
  }
}

function log(logger, level, ...args) {
  if (loggerCircuitOpen(logger)) {
    directProviderWrite(level, ...args);
    return false;
  }

  const method = logger?.[level] || logger?.log;
  if (typeof method !== 'function') {
    directProviderWrite(level, ...args);
    return false;
  }

  try {
    const result = method.call(logger, ...args);
    if (result && typeof result.catch === 'function') {
      result.catch((error) => directProviderWrite(level, ...args, { loggerError: safeError(error) }));
    }
    return result;
  } catch (error) {
    directProviderWrite(level, ...args, { loggerError: safeError(error) });
    return false;
  }
}

function safeError(error) {
  return {
    name: error?.name || 'Error',
    code: error?.code || null,
    message: error?.message || String(error),
    retryable: error?.retryable === true,
  };
}

function normalizeRequiredHealthChecks(value, fallback = DEFAULT_REQUIRED_HEALTH_CHECKS) {
  const values = Array.isArray(value)
    ? value
    : (value == null ? fallback : String(value).split(','));
  return Array.from(new Set(values.map((item) => String(item).trim()).filter(Boolean)));
}

function normalizeHealthChecks(value, fallback = DEFAULT_HEALTH_CHECKS) {
  const values = Array.isArray(value)
    ? value
    : (value == null ? fallback : String(value).split(','));
  return Array.from(new Set(values.map((item) => String(item).trim()).filter(Boolean)));
}

function healthFailures(health, requiredChecks = DEFAULT_REQUIRED_HEALTH_CHECKS) {
  const checks = health?.checks && typeof health.checks === 'object' ? health.checks : {};
  const required = new Set(normalizeRequiredHealthChecks(requiredChecks));
  const output = [];

  for (const name of required) {
    if (checks[name]) continue;
    output.push({
      name,
      required: true,
      status: 'missing',
      error: 'Health check did not report a result.',
      details: null,
    });
  }

  for (const [name, check] of Object.entries(checks)) {
    if (!check) continue;

    const status = String(check.status || '').toLowerCase();
    const isRequired = required.has(name);
    const unavailable = check.ok === false
      || status === 'down'
      || (isRequired && status === 'optional');
    const degraded = isRequired && status === 'degraded';

    if (!unavailable && !degraded) continue;

    output.push({
      name,
      required: isRequired,
      status: status || (check.ok === false ? 'down' : 'unknown'),
      error: check.error
        || check.details?.error
        || (isRequired && status === 'optional'
          ? 'Required health check is unavailable.'
          : null),
      details: check.details || null,
    });
  }
  return output;
}

function applyHealthPolicy(health, provider = {}) {
  const requiredChecks = normalizeRequiredHealthChecks(provider.requiredHealthChecks);
  const checks = health?.checks && typeof health.checks === 'object' ? health.checks : {};
  const requiredFailures = [];
  const degradedChecks = [];

  for (const name of requiredChecks) {
    const check = checks[name];
    const status = String(check?.status || '').toLowerCase();

    if (!check || check.ok === false || status === 'down' || status === 'optional') {
      requiredFailures.push(name);
      continue;
    }

    if (status === 'degraded') degradedChecks.push(name);
  }

  const observedDegradedChecks = Object.entries(checks)
    .filter(([, check]) => {
      const status = String(check?.status || '').toLowerCase();
      return check?.ok === false || status === 'down' || status === 'degraded';
    })
    .map(([name]) => name);

  const ok = requiredFailures.length === 0;
  return {
    ...(health || {}),
    ok,
    status: ok
      ? (degradedChecks.length ? 'degraded' : 'ready')
      : 'not-ready',
    provider: {
      ...(health?.provider || {}),
      requiredChecks,
      requiredFailures,
      degradedChecks,
      observedDegradedChecks,
    },
  };
}

function formatHealthFailure(health, requiredChecks = DEFAULT_REQUIRED_HEALTH_CHECKS) {
  const failures = healthFailures(health, requiredChecks);
  if (!failures.length) return `status=${health?.status || 'unknown'}`;
  return failures.map((failure) => {
    const marker = failure.required ? 'required' : 'optional';
    return `${failure.name}(${marker})=${failure.error || failure.status}`;
  }).join('; ');
}

function delay(ms, signal = null) {
  const timeout = Math.max(0, Number(ms) || 0);
  if (!timeout) return Promise.resolve();
  if (signal?.aborted) return Promise.reject(signal.reason || new Error('Operation aborted.'));
  return new Promise((resolve, reject) => {
    const timer = setTimeout(done, timeout);
    function cleanup() { signal?.removeEventListener?.('abort', aborted); }
    function done() { cleanup(); resolve(); }
    function aborted() {
      clearTimeout(timer);
      cleanup();
      reject(signal.reason || new Error('Operation aborted.'));
    }
    signal?.addEventListener?.('abort', aborted, { once: true });
  });
}

async function dispatchLifecycle(events, eventName, payload, logger = console) {
  if (!events) return undefined;
  try {
    if (typeof events.dispatchAsync === 'function') return await events.dispatchAsync(eventName, payload);
    if (typeof events.dispatchDeferred === 'function') return events.dispatchDeferred(eventName, payload);
    if (typeof events.dispatch === 'function') return await events.dispatch(eventName, payload);
    if (typeof events.emit === 'function') return events.emit(eventName, payload);
  } catch (error) {
    log(logger, 'warn', `[EditorServiceProvider] Lifecycle event '${eventName}' failed:`, error?.message || error);
  }
  return undefined;
}

function withTimeout(promise, timeoutMs, label) {
  const timeout = Math.max(0, Number(timeoutMs) || 0);
  if (!timeout) return Promise.resolve(promise);
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const error = new Editor.EditorUnavailableError(`${label} timed out after ${timeout}ms.`, {
        code: 'EDITOR_PROVIDER_TIMEOUT',
        details: { label, timeoutMs: timeout },
      });
      reject(error);
    }, timeout);
  });
  return Promise.race([
    Promise.resolve(promise).finally(() => clearTimeout(timer)),
    deadline,
  ]);
}

function bindSingleton(app, key, factory) {
  if (typeof app?.singleton === 'function') return app.singleton(key, factory);
  if (typeof app?.container?.singleton === 'function') return app.container.singleton(key, factory);
  if (typeof app?.bind === 'function') return app.bind(key, factory, 'singleton');
  if (typeof app?.container?.bind === 'function') return app.container.bind(key, factory, 'singleton');
  throw new Error(`[EditorServiceProvider] Cannot bind '${key}'; container API is unavailable.`);
}

function bindInstance(app, key, value) {
  if (typeof app?.instance === 'function') return app.instance(key, value);
  if (typeof app?.container?.instance === 'function') return app.container.instance(key, value);
  return bindSingleton(app, key, () => value);
}

function bindIfMissing(app, key, factory) {
  if (safeHas(app, key)) return false;
  bindSingleton(app, key, factory);
  return true;
}

function alias(app, aliasKey, targetKey) {
  try {
    if (typeof app?.alias === 'function') return app.alias(aliasKey, targetKey);
    if (typeof app?.container?.alias === 'function') return app.container.alias(aliasKey, targetKey);
  } catch {}
  if (!safeHas(app, aliasKey)) bindSingleton(app, aliasKey, () => safeResolve(app, targetKey));
  return null;
}

function tag(app, key, ...tags) {
  try {
    if (typeof app?.tag === 'function') return app.tag(key, ...tags);
    if (typeof app?.container?.tag === 'function') return app.container.tag(key, ...tags);
  } catch {}
  return null;
}

function providerError(message, code, details = null, cause = undefined) {
  return new Editor.EditorError(message, {
    code,
    statusCode: 500,
    details,
    cause,
    expose: false,
  });
}

/* -------------------------------------------------------------------------- */
/* Configuration                                                              */
/* -------------------------------------------------------------------------- */

function normalizeLegacyEditorConfig(input) {
  const output = deepMerge(input || {});
  const security = isPlainObject(output.security) ? output.security : Object.create(null);
  const limits = isPlainObject(security.limits) ? deepMerge(security.limits) : Object.create(null);

  const legacyLimits = {
    maxRequestBytes: security.maxRequestBytes,
    maxOperationBytes: security.maxOperationBytes,
    maxDocumentBytes: security.maxDocumentBytes,
    maxBlockBytes: security.maxBlockBytes,
    maxBlocks: security.maxBlocks,
    maxTextBytes: security.maxTextBytes,
    maxCodeBytes: security.maxCodeBytes,
    maxTitleBytes: security.maxTitleBytes,
    maxUrlBytes: security.maxUrlBytes,
    maxMetaBytes: security.maxMetaBytes,
    maxMetaKeys: security.maxMetaKeys,
    maxMetaDepth: security.maxMetaDepth,
  };

  for (const [key, value] of Object.entries(legacyLimits)) {
    if (limits[key] === undefined && value !== undefined) limits[key] = value;
  }

  // The legacy editor config exposed maxDocumentBytes but not maxRequestBytes.
  // Preserve the old promise that a valid configured document can still be sent
  // through the compatibility save endpoint unless the application explicitly
  // chooses a smaller request limit.
  if (
    limits.maxRequestBytes === undefined &&
    security.maxRequestBytes === undefined &&
    security.maxDocumentBytes !== undefined
  ) {
    limits.maxRequestBytes = security.maxDocumentBytes;
  }

  output.security = deepMerge(security, { limits });
  return output;
}

function environmentOverrides() {
  const output = Object.create(null);
  const set = (path, value) => {
    if (value !== undefined) deepSet(output, path, value);
  };

  set('enabled', envBool('EDITOR_ENABLED'));
  set('profile', envString('EDITOR_PROFILE'));
  set('collection', envString('EDITOR_COLLECTION'));
  set('operationsCollection', envString('EDITOR_OPERATIONS_COLLECTION'));
  set('revisionsCollection', envString('EDITOR_REVISIONS_COLLECTION'));
  set('outboxCollection', envString('EDITOR_OUTBOX_COLLECTION'));
  set('database', envString('EDITOR_DATABASE'));

  set('routes.enabled', envBool('EDITOR_ROUTES'));
  set('routes.prefix', envString('EDITOR_ROUTE_PREFIX'));
  set('routes.v2', envBool('EDITOR_V2_ROUTES'));
  set('routes.autoCreateOnRead', envBool('EDITOR_AUTO_CREATE_ON_READ'));
  set('routes.renderMissingAsEmpty', envBool('EDITOR_RENDER_MISSING_EMPTY'));
  set('routes.minimalMutationResponses', envBool('EDITOR_MINIMAL_MUTATION_RESPONSE'));

  set('autosave.enabled', envBool('EDITOR_AUTOSAVE'));
  set('autosave.debounceMs', envDurationMs('EDITOR_AUTOSAVE_DEBOUNCE_MS'));
  set('autosave.maxPendingOperations', envInteger('EDITOR_AUTOSAVE_MAX_PENDING', { min: 1 }));
  set('autosave.maxPendingBytes', envBytes('EDITOR_AUTOSAVE_MAX_BYTES'));

  set('protocol.defaultVersion', envInteger('EDITOR_PROTOCOL_VERSION', { min: 1 }));
  set('protocol.supportedVersions', envList('EDITOR_PROTOCOL_VERSIONS')?.map((value) => parseInteger(value, undefined, { min: 1 })).filter(Number.isFinite));

  set('persistence.atomic', envBool('EDITOR_ATOMIC'));
  set('persistence.transactionRetries', envInteger('EDITOR_TRANSACTION_RETRIES', { min: 0 }));
  set('persistence.allowTransactionFallback', envBool('EDITOR_TRANSACTION_FALLBACK'));
  set('persistence.recentOperationIds', envInteger('EDITOR_RECENT_OPERATION_IDS', { min: 8 }));
  set('persistence.operationLeaseMs', envDurationMs('EDITOR_OPERATION_LEASE_MS'));
  set('persistence.strictLegacySave', envBool('EDITOR_STRICT_LEGACY_SAVE'));

  set('cache.enabled', envBool('EDITOR_CACHE'));
  set('cache.prefix', envString('EDITOR_CACHE_PREFIX'));
  set('cache.ttl', envDurationMs('EDITOR_CACHE_TTL_MS'));
  set('cache.negativeTtl', envDurationMs('EDITOR_NEGATIVE_CACHE_TTL_MS'));
  set('cache.failOpen', envBool('EDITOR_CACHE_FAIL_OPEN'));

  set('realtime.enabled', envBool('EDITOR_REALTIME'));
  set('realtime.roomPrefix', envString('EDITOR_ROOM_PREFIX'));
  set('realtime.presence', envBool('EDITOR_PRESENCE'));
  set('realtime.joinCreatesDocument', envBool('EDITOR_REALTIME_JOIN_CREATES'));
  set('realtime.cursorThrottleMs', envDurationMs('EDITOR_CURSOR_THROTTLE_MS'));
  set('realtime.heartbeatMs', envDurationMs('EDITOR_HEARTBEAT_MS'));
  set('realtime.replayLimit', envInteger('EDITOR_REPLAY_LIMIT', { min: 0 }));
  set('realtime.maxPacketBytes', envBytes('EDITOR_REALTIME_PACKET_BYTES'));
  set('realtime.maxQueueBytes', envBytes('EDITOR_REALTIME_QUEUE_BYTES'));
  set('realtime.maxQueueItems', envInteger('EDITOR_REALTIME_QUEUE_ITEMS', { min: 1 }));
  set('realtime.overflow', envString('EDITOR_REALTIME_OVERFLOW'));
  set('realtime.requireMembershipForMutations', envBool('EDITOR_REQUIRE_MEMBERSHIP'));
  set('realtime.allowGlobalBroadcastFallback', envBool('EDITOR_ALLOW_GLOBAL_BROADCAST_FALLBACK'));

  set('security.requireAuthentication', envBool('EDITOR_REQUIRE_AUTH'));
  set('security.defaultAuthorization', envString('EDITOR_AUTHORIZATION_DEFAULT'));
  set('security.allowRawHtml', envBool('EDITOR_ALLOW_RAW_HTML'));
  set('security.allowedLinkProtocols', envList('EDITOR_LINK_PROTOCOLS'));
  set('security.allowedImageProtocols', envList('EDITOR_IMAGE_PROTOCOLS'));
  set('security.allowRelativeUrls', envBool('EDITOR_RELATIVE_URLS'));
  set('security.allowFragments', envBool('EDITOR_URL_FRAGMENTS'));
  set('security.allowDataImages', envBool('EDITOR_DATA_IMAGES'));
  set('security.tenancy.enabled', envBool('EDITOR_TENANCY'));
  set('security.tenancy.required', envBool('EDITOR_TENANCY_REQUIRED'));
  set('security.tenancy.header', envString('EDITOR_TENANT_HEADER'));
  set('security.tenancy.workspaceHeader', envString('EDITOR_WORKSPACE_HEADER'));
  set('security.rateLimit.enabled', envBool('EDITOR_RATE_LIMIT'));
  set('security.rateLimit.max', envInteger('EDITOR_RATE_LIMIT_MAX', { min: 1 }));
  set('security.rateLimit.windowMs', envDurationMs('EDITOR_RATE_LIMIT_WINDOW_MS'));

  const byteLimits = {
    maxRequestBytes: 'EDITOR_MAX_REQUEST_BYTES',
    maxOperationBytes: 'EDITOR_MAX_OPERATION_BYTES',
    maxDocumentBytes: 'EDITOR_MAX_DOCUMENT_BYTES',
    maxBlockBytes: 'EDITOR_MAX_BLOCK_BYTES',
    maxTextBytes: 'EDITOR_MAX_TEXT_BYTES',
    maxCodeBytes: 'EDITOR_MAX_CODE_BYTES',
    maxTitleBytes: 'EDITOR_MAX_TITLE_BYTES',
    maxUrlBytes: 'EDITOR_MAX_URL_BYTES',
    maxMetaBytes: 'EDITOR_MAX_META_BYTES',
    maxRealtimePacketBytes: 'EDITOR_REALTIME_PACKET_BYTES',
    maxRealtimeQueueBytes: 'EDITOR_REALTIME_QUEUE_BYTES',
  };
  for (const [key, name] of Object.entries(byteLimits)) set(`security.limits.${key}`, envBytes(name));

  const integerLimits = {
    maxBlocks: 'EDITOR_MAX_BLOCKS',
    maxMetaKeys: 'EDITOR_MAX_META_KEYS',
    maxMetaDepth: 'EDITOR_MAX_META_DEPTH',
    maxArrayItems: 'EDITOR_MAX_ARRAY_ITEMS',
    maxObjectKeys: 'EDITOR_MAX_OBJECT_KEYS',
    maxBatchOperations: 'EDITOR_MAX_BATCH_OPERATIONS',
    maxRealtimeQueueItems: 'EDITOR_REALTIME_QUEUE_ITEMS',
    maxHistoryPageSize: 'EDITOR_HISTORY_PAGE_SIZE',
    maxReplayOperations: 'EDITOR_MAX_REPLAY_OPERATIONS',
  };
  for (const [key, name] of Object.entries(integerLimits)) set(`security.limits.${key}`, envInteger(name, { min: 1 }));
  set('security.limits.renderBudgetMs', envDurationMs('EDITOR_RENDER_BUDGET_MS'));

  set('schema.version', envInteger('EDITOR_SCHEMA_VERSION', { min: 1 }));
  set('schema.unknownBlockPolicy', envString('EDITOR_UNKNOWN_BLOCKS'));
  set('schema.duplicateRegistration', envString('EDITOR_DUPLICATE_REGISTRATION'));
  set('schema.freezeAfterBoot', envBool('EDITOR_FREEZE_SCHEMA'));

  set('rendering.codeTheme', envString('EDITOR_CODE_THEME'));
  set('rendering.codeLineNumbers', envBool('EDITOR_CODE_LINE_NUMBERS'));
  set('rendering.cacheBlocks', envBool('EDITOR_RENDER_CACHE'));
  set('rendering.maxCachedBlocks', envInteger('EDITOR_RENDER_CACHE_BLOCKS', { min: 0 }));
  set('rendering.streamHighWaterMark', envInteger('EDITOR_STREAM_HIGH_WATER_MARK', { min: 1 }));
  set('rendering.maxOutputBytes', envBytes('EDITOR_MAX_RENDER_BYTES'));

  set('revisions.enabled', envBool('EDITOR_REVISIONS'));
  set('revisions.snapshotEvery', envInteger('EDITOR_SNAPSHOT_EVERY', { min: 0 }));
  set('revisions.maxPageSize', envInteger('EDITOR_HISTORY_PAGE_SIZE', { min: 1 }));
  set('revisions.retentionDays', envInteger('EDITOR_REVISION_RETENTION_DAYS', { min: 0 }));
  set('revisions.integrityChain', envBool('EDITOR_INTEGRITY_CHAIN'));

  set('outbox.enabled', envBool('EDITOR_OUTBOX'));
  set('outbox.worker', envBool('EDITOR_OUTBOX_WORKER'));
  set('outbox.pollIntervalMs', envDurationMs('EDITOR_OUTBOX_POLL_MS'));
  set('outbox.dispatchImmediate', envBool('EDITOR_OUTBOX_IMMEDIATE'));
  set('outbox.maxAttempts', envInteger('EDITOR_OUTBOX_MAX_ATTEMPTS', { min: 1 }));
  set('outbox.batchSize', envInteger('EDITOR_OUTBOX_BATCH_SIZE', { min: 1 }));

  set('observability.enabled', envBool('EDITOR_OBSERVABILITY'));
  set('observability.metricsPrefix', envString('EDITOR_METRICS_PREFIX'));
  set('observability.historyLimit', envInteger('EDITOR_METRICS_HISTORY', { min: 0 }));
  set('observability.slowOperationMs', envDurationMs('EDITOR_SLOW_OPERATION_MS'));
  set('observability.audit', envBool('EDITOR_AUDIT'));
  set('observability.health', envBool('EDITOR_HEALTH'));

  set('client.status', envBool('EDITOR_CLIENT_STATUS'));
  set('client.undoLimit', envInteger('EDITOR_UNDO_LIMIT', { min: 1 }));
  set('client.offlineQueue', envBool('EDITOR_OFFLINE_QUEUE'));
  set('client.offlineQueueItems', envInteger('EDITOR_OFFLINE_QUEUE_ITEMS', { min: 1 }));
  set('client.offlineQueueBytes', envBytes('EDITOR_OFFLINE_QUEUE_BYTES'));
  set('client.virtualizeAfterBlocks', envInteger('EDITOR_VIRTUALIZE_AFTER_BLOCKS', { min: 1 }));

  set('provider.failFast', envBool('EDITOR_FAIL_FAST'));
  set('provider.bootSummary', envBool('EDITOR_BOOT_SUMMARY'));
  set('provider.healthCheckOnBoot', envBool('EDITOR_HEALTH_CHECK_ON_BOOT'));
  set('provider.healthTimeoutMs', envDurationMs('EDITOR_HEALTH_TIMEOUT_MS'));
  set('provider.healthRetries', envInteger('EDITOR_HEALTH_RETRIES', { min: 0, max: 20 }));
  set('provider.healthRetryDelayMs', envDurationMs('EDITOR_HEALTH_RETRY_DELAY_MS'));
  set('provider.requiredHealthChecks', envList('EDITOR_HEALTH_REQUIRED_CHECKS'));
  set('provider.failOnDegraded', envBool('EDITOR_HEALTH_FAIL_ON_DEGRADED'));
  set('provider.logHealthDetails', envBool('EDITOR_HEALTH_LOG_DETAILS'));
  set('provider.reconcileMongoFacade', envBool('EDITOR_RECONCILE_MONGO_FACADE'));
  set('provider.shutdownTimeoutMs', envDurationMs('EDITOR_SHUTDOWN_TIMEOUT_MS'));
  set('provider.requireMongo', envBool('EDITOR_REQUIRE_MONGO'));
  set('provider.requireEvents', envBool('EDITOR_REQUIRE_EVENTS'));
  set('provider.requireRouter', envBool('EDITOR_REQUIRE_ROUTER'));
  set('provider.requireRealtime', envBool('EDITOR_REQUIRE_REALTIME_SERVER'));
  set('provider.requireCache', envBool('EDITOR_REQUIRE_CACHE'));
  set('provider.requireAuthorizationIntegration', envBool('EDITOR_REQUIRE_AUTHORIZATION_INTEGRATION'));
  set('provider.eagerEngine', envBool('EDITOR_EAGER_ENGINE'));
  set('provider.exposeGlobal', envBool('EDITOR_EXPOSE_GLOBAL'));
  set('provider.strictConfig', envBool('EDITOR_STRICT_CONFIG'));

  return output;
}

function validateCollectionName(name, field, errors) {
  if (typeof name !== 'string' || !name.trim() || !COLLECTION_NAME.test(name)) {
    errors.push({
      code: 'EDITOR_COLLECTION_NAME_INVALID',
      message: `Editor ${field} must be a valid MongoDB collection name.`,
      details: { field },
    });
  }
}

function providerValidation(config, baseValidation) {
  const errors = [...(baseValidation.errors || [])];
  const warnings = [...(baseValidation.warnings || [])];

  validateCollectionName(config.collection, 'collection', errors);
  validateCollectionName(config.operationsCollection, 'operationsCollection', errors);
  validateCollectionName(config.revisionsCollection, 'revisionsCollection', errors);
  if (config.outbox.enabled) validateCollectionName(config.outboxCollection, 'outboxCollection', errors);

  if (config.outbox.worker && !config.outbox.enabled) {
    errors.push({ code: 'EDITOR_OUTBOX_WORKER_WITHOUT_OUTBOX', message: 'The editor outbox worker requires editor.outbox.enabled=true.' });
  }
  if (config.outbox.worker && !config.provider.requireEvents) {
    errors.push({ code: 'EDITOR_OUTBOX_EVENTS_REQUIRED', message: 'The outbox worker requires an application event bus; provider.requireEvents cannot be disabled.' });
  }

  const invalidHealthChecks = (config.provider.requiredHealthChecks || [])
    .filter((name) => !HEALTH_CHECK_NAMES.includes(String(name)));
  if (invalidHealthChecks.length) {
    errors.push({
      code: 'EDITOR_HEALTH_CHECK_NAME_INVALID',
      message: `Unknown required editor health checks: ${invalidHealthChecks.join(', ')}.`,
      details: { supported: HEALTH_CHECK_NAMES },
    });
  }
  if (config.profile === 'production' && config.security.requireAuthentication !== true) {
    warnings.push({ code: 'EDITOR_PRODUCTION_AUTH_DISABLED', message: 'Production editor profile is running without mandatory authentication.' });
  }
  if (config.profile === 'production' && config.realtime.enabled && !config.realtime.requireMembershipForMutations) {
    warnings.push({ code: 'EDITOR_REALTIME_MEMBERSHIP_DISABLED', message: 'Production realtime editing should require room membership before mutations.' });
  }
  if (config.security.limits.maxOperationBytes > config.security.limits.maxRequestBytes) {
    warnings.push({ code: 'EDITOR_OPERATION_LIMIT_EXCEEDS_REQUEST', message: 'Operation byte limit exceeds the HTTP request byte limit.' });
  }
  if (config.security.limits.maxDocumentBytes > config.security.limits.maxRequestBytes) {
    warnings.push({ code: 'EDITOR_DOCUMENT_LIMIT_EXCEEDS_REQUEST', message: 'Document byte limit exceeds the HTTP request byte limit; full-document saves may be rejected early.' });
  }
  if (config.cache.enabled && !config.security.tenancy.enabled && config.profile === 'production') {
    warnings.push({ code: 'EDITOR_CACHE_GLOBAL_SCOPE', message: 'Production editor cache is enabled without tenant scoping.' });
  }
  if (config.security.tenancy.required && !String(config.security.tenancy.header || '').trim()) {
    errors.push({ code: 'EDITOR_TENANT_HEADER_REQUIRED', message: 'A tenant header name is required when editor tenancy is mandatory.' });
  }

  if (config.provider.strictConfig && warnings.length) {
    const fatalCodes = new Set([
      'EDITOR_PRODUCTION_DEFAULT_ALLOW',
      'EDITOR_PRODUCTION_AUTH_DISABLED',
      'EDITOR_REALTIME_MEMBERSHIP_DISABLED',
    ]);
    for (const warning of warnings) {
      if (fatalCodes.has(warning.code)) errors.push({ ...warning, code: `${warning.code}_STRICT` });
    }
  }

  return { ok: errors.length === 0, errors, warnings, config };
}

export function normalizeEditorProviderSettings(configSource) {
  const environment = appEnvironment();
  const source = normalizeLegacyEditorConfig(configGet(configSource, 'editor', {}));
  const overrides = environmentOverrides();
  const requestedProfile = overrides.profile || source.profile || (environment === 'production' ? 'production' : 'compat');

  const preliminary = Editor.createEditorConfig(deepMerge(source, overrides, { profile: requestedProfile }), { freeze: false });
  const customPersistence = !!(
    preliminary.bindings?.repository ||
    preliminary.bindings?.history ||
    preliminary.bindings?.outbox
  );

  const productionRequiredChecks = [
    'repository',
    'schema',
    ...(preliminary.revisions.enabled ? ['history'] : []),
    ...(preliminary.outbox.enabled ? ['outbox'] : []),
  ];

  const providerDefaults = {
    failFast: preliminary.profile === 'production',
    bootSummary: true,
    healthCheckOnBoot: preliminary.profile === 'production',
    healthTimeoutMs: 5_000,
    healthRetries: preliminary.profile === 'production' ? 2 : 1,
    healthRetryDelayMs: 250,
    requiredHealthChecks: preliminary.profile === 'production'
      ? productionRequiredChecks
      : DEFAULT_REQUIRED_HEALTH_CHECKS,
    failOnDegraded: false,
    logHealthDetails: true,
    reconcileMongoFacade: true,
    shutdownTimeoutMs: 10_000,
    requireMongo: !customPersistence,
    requireEvents: preliminary.outbox.worker === true,
    requireRouter: preliminary.profile === 'production' && preliminary.routes.enabled === true,
    requireRealtime: false,
    requireCache: false,
    requireAuthorizationIntegration:
      preliminary.security.requireAuthentication === true ||
      preliminary.security.defaultAuthorization === 'deny',
    eagerEngine: true,
    exposeGlobal: false,
    strictConfig: preliminary.profile === 'production',
    nodeId: envString('NODE_ID') || `${hostname()}:${process.pid}`,
  };

  const provider = deepMerge(providerDefaults, preliminary.provider || {}, overrides.provider || {});
  provider.healthTimeoutMs = parseDurationMs(provider.healthTimeoutMs, 5_000);
  provider.healthRetries = parseInteger(provider.healthRetries, providerDefaults.healthRetries, { min: 0, max: 20 });
  provider.healthRetryDelayMs = parseDurationMs(provider.healthRetryDelayMs, 250);
  provider.requiredHealthChecks = normalizeRequiredHealthChecks(
    provider.requiredHealthChecks,
    providerDefaults.requiredHealthChecks,
  );
  provider.failOnDegraded = parseBool(provider.failOnDegraded, false);
  provider.logHealthDetails = parseBool(provider.logHealthDetails, true);
  provider.reconcileMongoFacade = parseBool(provider.reconcileMongoFacade, true);

  const candidate = deepMerge(preliminary, { provider });
  const baseValidation = Editor.validateEditorConfig(candidate, { freeze: false });
  if (!baseValidation.config) return { ...baseValidation, config: null };

  const finalConfig = Editor.createEditorConfig(baseValidation.config);
  return providerValidation(finalConfig, baseValidation);
}

function publishEditorConfig(config, settings) {
  try {
    if (typeof config?.set === 'function') {
      config.set('editor', settings);
      return true;
    }
  } catch {}

  try {
    if (isPlainObject(config?.items)) {
      config.items.editor = settings;
      return true;
    }
  } catch {}

  try {
    if (isPlainObject(config)) {
      config.editor = settings;
      return true;
    }
  } catch {}

  return false;
}

function publicSettings(config) {
  return Object.freeze({
    enabled: config.enabled !== false,
    profile: config.profile,
    environment: appEnvironment(),
    database: config.database || null,
    collections: Object.freeze({
      documents: config.collection,
      operations: config.operationsCollection,
      revisions: config.revisionsCollection,
      outbox: config.outboxCollection,
    }),
    routes: Object.freeze({
      enabled: config.routes.enabled,
      prefix: config.routes.prefix,
      v2: config.routes.v2,
    }),
    persistence: Object.freeze({
      atomic: config.persistence.atomic,
      transactionRetries: config.persistence.transactionRetries,
      strictLegacySave: config.persistence.strictLegacySave,
    }),
    security: Object.freeze({
      requireAuthentication: config.security.requireAuthentication,
      defaultAuthorization: config.security.defaultAuthorization,
      tenancyEnabled: config.security.tenancy.enabled,
      tenancyRequired: config.security.tenancy.required,
      allowRawHtml: config.security.allowRawHtml,
    }),
    realtime: Object.freeze({
      enabled: config.realtime.enabled,
      presence: config.realtime.presence,
      requireMembership: config.realtime.requireMembershipForMutations,
    }),
    outbox: Object.freeze({
      enabled: config.outbox.enabled,
      worker: config.outbox.worker,
    }),
    schemaVersion: config.schema.version,
    provider: Object.freeze({
      failFast: config.provider.failFast,
      healthCheckOnBoot: config.provider.healthCheckOnBoot,
      healthTimeoutMs: config.provider.healthTimeoutMs,
      healthRetries: config.provider.healthRetries,
      healthRetryDelayMs: config.provider.healthRetryDelayMs,
      requiredHealthChecks: Object.freeze([...(config.provider.requiredHealthChecks || [])]),
      failOnDegraded: config.provider.failOnDegraded,
      nodeId: config.provider.nodeId,
    }),
  });
}

/* -------------------------------------------------------------------------- */
/* Framework runtime manager                                                   */
/* -------------------------------------------------------------------------- */

export class RawNodeEditorManager {
  constructor(app, logger, settings, state) {
    this.app = app;
    this.logger = logger || console;
    this.settings = settings;
    this.state = state;
    this._preparePromise = null;
  }

  enabled() {
    return this.settings.enabled !== false;
  }

  config() {
    return this.settings;
  }

  engine() {
    if (!this.enabled()) {
      throw new Editor.EditorUnavailableError('RawNode Editor is disabled.', { code: 'EDITOR_DISABLED' });
    }
    const engine = safeResolve(this.app, 'editor', null);
    if (!engine) throw new Editor.EditorUnavailableError('RawNode Editor engine is unavailable.', { code: 'EDITOR_ENGINE_UNAVAILABLE' });
    return engine;
  }

  schema() { return safeResolve(this.app, 'editor.schema'); }
  repository() { return safeResolve(this.app, 'editor.repository'); }
  history() { return safeResolve(this.app, 'editor.history'); }
  outbox() { return safeResolve(this.app, 'editor.outbox'); }
  cache() { return safeResolve(this.app, 'editor.cache'); }
  protocol() { return safeResolve(this.app, 'editor.protocol'); }
  realtime() { return this.settings.realtime.enabled ? safeResolve(this.app, 'editor.realtime') : null; }
  manager() { return safeResolve(this.app, 'editor.manager'); }

  document(documentId, context = {}) {
    return this.engine().document(documentId, context);
  }

  create(input = {}, context = {}) { return this.engine().create(input, context); }
  get(documentId, options = {}) { return this.engine().get(documentId, options); }
  save(document, context = {}) { return this.engine().save(document, context); }
  apply(documentId, operation, context = {}) { return this.engine().apply(documentId, operation, context); }
  delete(documentId, context = {}) { return this.engine().delete(documentId, context); }
  render(documentOrId, context = {}) { return this.engine().render(documentOrId, context); }
  renderText(documentOrId, context = {}) { return this.engine().renderText(documentOrId, context); }
  renderMarkdown(documentOrId, context = {}) { return this.engine().renderMarkdown(documentOrId, context); }
  operationsSince(documentId, version, options = {}) { return this.engine().operationsSince(documentId, version, options); }
  revisions(documentId, options = {}) { return this.engine().revisions(documentId, options); }
  restore(documentId, version, context = {}) { return this.engine().restore(documentId, version, context); }

  async prepare(options = {}) {
    if (!this.enabled()) return { ok: true, status: 'disabled', enabled: false };
    if (this._preparePromise) return this._preparePromise;

    this._preparePromise = this._prepareInfrastructure(options).catch((error) => {
      this._preparePromise = null;
      throw error;
    });
    return this._preparePromise;
  }

  async ready(options = {}) {
    const prepared = await this.prepare(options);
    if (!this.enabled() || options.health === false) return prepared;
    return this.healthWithRetry(options);
  }

  async _prepareInfrastructure(options = {}) {
    const timeoutMs = options.timeoutMs ?? this.settings.provider.healthTimeoutMs;
    let mongoHealth = null;

    if (this.settings.provider.requireMongo) {
      mongoHealth = await this._ensureMongoReadyWithRetry({ ...options, timeoutMs });
    }

    if (this.settings.provider.eagerEngine !== false) {
      this.schema();
      this.engine();
    }

    this.state.infrastructureReadyAt = Date.now();
    this.state.lastMongoHealth = mongoHealth;
    return {
      ok: true,
      status: 'ready',
      enabled: true,
      profile: this.settings.profile,
      mongo: mongoHealth,
    };
  }

  async _ensureMongoReadyWithRetry(options = {}) {
    const retries = options.retries ?? this.settings.provider.healthRetries;
    const retryDelayMs = options.retryDelayMs ?? this.settings.provider.healthRetryDelayMs;
    const attempts = Math.max(1, Number(retries || 0) + 1);
    let lastError = null;

    for (let attempt = 1; attempt <= attempts; attempt++) {
      try {
        const health = await this._ensureMongoReady(options);
        this.state.mongoReadyAttempts = attempt;
        return health;
      } catch (error) {
        lastError = error;
        this.state.mongoReadyAttempts = attempt;
        if (attempt >= attempts) break;
        await delay(retryDelayMs, options.signal);
      }
    }

    throw providerError(
      `RawNode Editor could not establish a healthy RawMongo dependency after ${attempts} attempt${attempts === 1 ? '' : 's'}: ${lastError?.message || lastError}`,
      lastError?.code || 'EDITOR_MONGO_NOT_READY',
      {
        attempts,
        cause: safeError(lastError),
        health: lastError?.details || lastError?.health || null,
      },
      lastError,
    );
  }

  async _ensureMongoReady(options = {}) {
    const timeoutMs = options.timeoutMs ?? this.settings.provider.healthTimeoutMs;
    const mongo = resolveFirst(this.app, ['mongo', 'rawmongo'], null);
    if (!mongo) {
      throw providerError('RawNode Editor requires the Mongo service binding.', 'EDITOR_MONGO_BINDING_MISSING');
    }

    if (typeof mongo.ready === 'function') {
      await withTimeout(mongo.ready(), timeoutMs, 'RawNode Editor Mongo readiness');
    } else if (typeof mongo.connect === 'function') {
      await withTimeout(mongo.connect(), timeoutMs, 'RawNode Editor Mongo connection');
    }

    if (this.settings.provider.reconcileMongoFacade !== false) {
      this._reconcileMongoFacade(mongo);
    }

    let health = null;
    if (typeof mongo.health === 'function') {
      health = await withTimeout(
        Promise.resolve(mongo.health({ ping: true, timeoutMS: timeoutMs })),
        timeoutMs,
        'RawNode Editor Mongo health check',
      );
      if (health?.ok === false) {
        throw providerError(
          `RawMongo is connected but not healthy: ${health.error || health.ping?.errmsg || 'ping failed'}`,
          'EDITOR_MONGO_HEALTH_FAILED',
          health,
        );
      }
    } else if (typeof mongo.ping === 'function') {
      const result = await withTimeout(
        mongo.ping({ timeoutMS: timeoutMs, retryReads: false }),
        timeoutMs,
        'RawNode Editor Mongo ping',
      );
      health = { ok: result?.ok !== 0 && result?.ok !== false, ping: result || null };
      if (!health.ok) {
        throw providerError('RawMongo ping failed.', 'EDITOR_MONGO_HEALTH_FAILED', health);
      }
    } else {
      health = { ok: true, status: 'ready', ping: 'not-exposed' };
    }

    return health;
  }

  _reconcileMongoFacade(mongo) {
    try {
      const client = mongo?.client?.() || safeResolve(this.app, 'mongo.client', null) || safeResolve(this.app, 'mongoClient', null);
      const facade = safeResolve(this.app, 'Mongo', null);
      const mongoSettings = safeResolve(this.app, 'mongo.settings', null);
      const database = this.settings.database || mongoSettings?.database || mongo?.settings?.database || null;
      if (!client || !facade) return false;
      facade.setApplication?.(this.app);
      facade.setClient?.(client, database ? { dbName: database } : undefined);
      if (database) facade.setDbName?.(database);
      return true;
    } catch (error) {
      log(this.logger, 'warn', '[EditorServiceProvider] Could not reconcile the RawMongo facade:', safeError(error));
      return false;
    }
  }

  async health(options = {}) {
    if (!this.enabled()) return { ok: true, status: 'disabled', enabled: false, checkedAt: new Date().toISOString() };
    const timeoutMs = options.timeoutMs ?? this.settings.provider.healthTimeoutMs;
    const realtime = this.settings.realtime.enabled ? safeResolve(this.app, 'editor.realtime', null) : null;
    const policy = {
      ...this.settings.provider,
      requiredHealthChecks: options.requiredHealthChecks ?? this.settings.provider.requiredHealthChecks,
      failOnDegraded: options.failOnDegraded ?? this.settings.provider.failOnDegraded,
    };
    const rawHealth = await withTimeout(
      this.engine().health({ ...options, realtime }),
      timeoutMs,
      'RawNode Editor health check',
    );
    const health = applyHealthPolicy(rawHealth, policy);
    this.state.lastHealth = health;
    this.state.lastHealthAt = Date.now();
    this.state.lastHealthFailures = healthFailures(health, policy.requiredHealthChecks);
    return health;
  }

  async healthWithRetry(options = {}) {
    const retries = options.retries ?? this.settings.provider.healthRetries;
    const retryDelayMs = options.retryDelayMs ?? this.settings.provider.healthRetryDelayMs;
    const failOnDegraded = options.failOnDegraded ?? this.settings.provider.failOnDegraded;
    const requiredHealthChecks = options.requiredHealthChecks ?? this.settings.provider.requiredHealthChecks;
    const attempts = Math.max(1, Number(retries || 0) + 1);
    let health = null;
    let lastError = null;

    for (let attempt = 1; attempt <= attempts; attempt++) {
      try {
        health = await this.health(options);
      } catch (error) {
        lastError = error;
        health = {
          ok: false,
          status: 'not-ready',
          profile: this.settings.profile,
          checks: Object.assign(Object.create(null), {
            provider: { status: 'down', ok: false, error: error?.message || String(error) },
          }),
          checkedAt: new Date().toISOString(),
        };
      }

      const unacceptable = health?.ok === false
        || (failOnDegraded === true && health?.status === 'degraded');
      if (!unacceptable) {
        this.state.healthAttempts = attempt;
        return { ...health, provider: { ...(health.provider || {}), attempts: attempt } };
      }

      if (attempt >= attempts) break;
      await delay(retryDelayMs, options.signal);
      if (this.settings.provider.requireMongo) {
        try { await this._ensureMongoReady({ ...options, timeoutMs: options.timeoutMs ?? this.settings.provider.healthTimeoutMs }); }
        catch (error) { lastError = error; }
      }
    }

    this.state.healthAttempts = attempts;
    const finalHealth = applyHealthPolicy(health, {
      ...this.settings.provider,
      requiredHealthChecks,
      failOnDegraded,
    });
    return {
      ...finalHealth,
      provider: {
        ...(finalHealth.provider || {}),
        attempts,
        lastError: lastError ? safeError(lastError) : null,
      },
    };
  }

  metrics() {
    const metrics = safeResolve(this.app, 'editor.metrics', null);
    return metrics?.snapshot?.() || this.engine().metricsSnapshot?.() || null;
  }

  prometheus() {
    const metrics = safeResolve(this.app, 'editor.metrics', null);
    return metrics?.prometheus?.() || this.engine().prometheus?.() || '';
  }

  diagnostics() {
    const schema = safeResolve(this.app, 'editor.schema', null);
    const realtime = this.settings.realtime.enabled ? safeResolve(this.app, 'editor.realtime', null) : null;
    const worker = this.settings.outbox.worker ? safeResolve(this.app, 'editor.outbox.worker', null) : null;

    return {
      status: this.state.status,
      enabled: this.enabled(),
      booted: this.state.booted,
      registeredAt: this.state.registeredAt,
      infrastructureReadyAt: this.state.infrastructureReadyAt,
      bootedAt: this.state.bootedAt,
      closedAt: this.state.closedAt,
      bootDurationMs: this.state.bootDurationMs,
      settings: publicSettings(this.settings),
      validation: {
        warnings: this.state.warnings.slice(),
      },
      dependencies: this.state.dependencies,
      bindings: Object.fromEntries(PROVIDES.map((key) => [key, safeHas(this.app, key)])),
      schema: schema?.snapshot?.() || null,
      realtime: realtime?.snapshot?.() || null,
      outboxWorker: worker ? { running: worker.running === true, inflight: worker.inflight === true } : null,
      metrics: safeResolve(this.app, 'editor.metrics', null)?.snapshot?.() || null,
      lastHealth: this.state.lastHealth,
      lastPreflightHealth: this.state.lastPreflightHealth || null,
      lastHealthFailures: this.state.lastHealthFailures || [],
      lastMongoHealth: this.state.lastMongoHealth || null,
      rawMongoRuntime: this.state.rawMongoRuntime || Editor.rawMongoRuntimeDiagnostics?.() || null,
      healthAttempts: this.state.healthAttempts || 0,
      mongoReadyAttempts: this.state.mongoReadyAttempts || 0,
      node: {
        id: this.settings.provider.nodeId,
        pid: process.pid,
        version: process.version,
      },
    };
  }

  async inspect(options = {}) {
    return {
      health: await this.healthWithRetry(options),
      diagnostics: this.diagnostics(),
      prometheus: options.prometheus === true ? this.prometheus() : undefined,
    };
  }
}

/* -------------------------------------------------------------------------- */
/* Foundation provider                                                         */
/* -------------------------------------------------------------------------- */

export class RawNodeEditorServiceProvider {
  static dependencies = ['app'];
  static priority = 18;
  static provides = PROVIDES;

  constructor(app) {
    this.app = app;
    this._moduleProvider = null;
    this._runtime = null;
    this._settings = null;
    this._validation = null;
    this._closingPromise = null;
    this._globalEditor = null;
    this._state = {
      status: 'new',
      registeredAt: null,
      bootedAt: null,
      closedAt: null,
      booted: false,
      bootDurationMs: null,
      warnings: [],
      dependencies: null,
      lastHealth: null,
      lastHealthAt: null,
      lastPreflightHealth: null,
      moduleBootStarted: false,
      moduleBootCompleted: false,
      infrastructureReadyAt: null,
      lastMongoHealth: null,
      rawMongoRuntime: null,
      lastHealthFailures: [],
      healthAttempts: 0,
      mongoReadyAttempts: 0,
    };
  }

  register() {
    const app = this.app;
    const logger = resolveLogger(app);
    const config = safeResolve(app, 'config', app?.config || null);
    const validation = normalizeEditorProviderSettings(config);
    this._validation = validation;

    if (!validation.ok || !validation.config) {
      const error = providerError(
        `Invalid RawNode Editor configuration: ${validation.errors.map((item) => item.message).join('; ')}`,
        'EDITOR_CONFIG_INVALID',
        { errors: validation.errors, warnings: validation.warnings },
      );
      throw error;
    }

    this._settings = validation.config;
    this._state.status = 'registered';
    this._state.registeredAt = Date.now();
    this._state.warnings = validation.warnings.slice();

    if (!publishEditorConfig(config, this._settings)) {
      throw providerError(
        'The framework configuration service cannot publish the normalized editor configuration.',
        'EDITOR_CONFIG_PUBLISH_FAILED',
      );
    }

    // Explicitly bridge the framework RawMongo facade into the editor package.
    // This is required when the editor is vendored beneath its own package.json,
    // because Node package-import maps do not inherit from parent package scopes.
    this._state.rawMongoRuntime = this._configureRawMongoRuntime();

    // Keep editor-domain composition centralized in the editor module itself.
    // This prevents the foundation provider and package provider from drifting.
    this._moduleProvider = new Editor.EditorServiceProvider(app);
    this._moduleProvider.register();

    this._applyConfiguredBindings();

    this._runtime = new RawNodeEditorManager(app, logger, this._settings, this._state);
    bindInstance(app, 'editor.provider', this);
    bindInstance(app, 'editor.runtime', this._runtime);
    bindInstance(app, 'editor.settings', publicSettings(this._settings));
    bindInstance(app, 'editor.actions', Editor.EDITOR_ACTIONS);
    bindInstance(app, 'editor.errors', this._editorErrors());

    bindSingleton(app, 'editor.ready', () => (options = {}) => this._runtime.ready(options));
    bindSingleton(app, 'editor.health', () => (options = {}) => this._runtime.health(options));
    bindSingleton(app, 'editor.inspect', () => (options = {}) => this._runtime.inspect(options));
    bindSingleton(app, 'editor.diagnostics', () => () => this._runtime.diagnostics());
    bindSingleton(app, 'editor.metrics.snapshot', () => () => this._runtime.metrics());
    bindSingleton(app, 'editor.prometheus', () => () => this._runtime.prometheus());

    this._bindPrimitives();
    this._bindAliases();
    this._bindHelpers();

    tag(app, 'editor.runtime', 'editor', 'runtime', 'content');
    tag(app, 'editor.health', 'editor', 'health', 'observability');
    tag(app, 'editor.diagnostics', 'editor', 'diagnostics', 'observability');
    tag(app, 'editor.prometheus', 'editor', 'metrics', 'observability');

    for (const warning of validation.warnings) {
      log(logger, 'warn', `[EditorServiceProvider] ${warning.code}: ${warning.message}`);
    }
  }

  _configureRawMongoRuntime() {
    const diagnostics = () => Editor.rawMongoRuntimeDiagnostics?.() || {
      available: Editor.rawMongoAvailable?.() === true,
      source: null,
      configuredAt: null,
      automaticImportError: safeError(Editor.rawMongoLoadError?.()),
    };

    const bindingCandidates = [
      ['editor.rawmongo', safeResolve(this.app, 'editor.rawmongo', null)],
      ['rawmongo.facade', safeResolve(this.app, 'rawmongo.facade', null)],
      ['Mongo', safeResolve(this.app, 'Mongo', null)],
    ];
    const selected = bindingCandidates.find(([, value]) => value != null);

    // Prefer the application container even when the editor's automatic import
    // succeeded. That guarantees repositories use the same RawMongo facade and
    // connected client as MongoServiceProvider rather than a second module copy.
    if (selected) {
      if (typeof Editor.configureRawMongoRuntime !== 'function') {
        if (Editor.rawMongoAvailable?.() === true) return diagnostics();
        throw providerError(
          'The installed editor package does not expose configureRawMongoRuntime(). Update RawMongoRuntime.js and the editor public index before booting the enterprise foundation provider.',
          'EDITOR_RAWMONGO_RUNTIME_BRIDGE_UNSUPPORTED',
          {
            binding: selected[0],
            automaticImportError: safeError(Editor.rawMongoLoadError?.()),
          },
        );
      }

      try {
        Editor.configureRawMongoRuntime(selected[1], {
          source: `container:${selected[0]}`,
          replace: true,
        });
      } catch (error) {
        throw providerError(
          `RawNode Editor could not inject the RawMongo runtime from '${selected[0]}': ${error?.message || error}`,
          error?.code || 'EDITOR_RAWMONGO_RUNTIME_BINDING_FAILED',
          {
            binding: selected[0],
            runtime: diagnostics(),
            cause: safeError(error),
          },
          error,
        );
      }
    } else if (Editor.rawMongoAvailable?.() !== true) {
      const automaticImportError = Editor.rawMongoLoadError?.();
      throw providerError(
        'RawNode Editor cannot resolve the RawMongo Mongo facade. The editor is running in a separate package scope and no injectable Mongo binding is available.',
        'EDITOR_RAWMONGO_RUNTIME_BINDING_MISSING',
        {
          checkedBindings: bindingCandidates.map(([name]) => name),
          automaticImportError: safeError(automaticImportError),
          runtime: diagnostics(),
        },
        automaticImportError || undefined,
      );
    }

    const result = diagnostics();
    if (!result.available) {
      throw providerError(
        `RawNode Editor accepted the '${selected?.[0] || '#rawmongo'}' runtime but storage is still unavailable.`,
        'EDITOR_RAWMONGO_RUNTIME_UNAVAILABLE',
        { binding: selected?.[0] || null, runtime: result },
      );
    }

    return result;
  }

  _applyConfiguredBindings() {
    const configured = this._settings.bindings;
    if (!isPlainObject(configured)) return;

    for (const [name, target] of Object.entries(EDITOR_BINDING_OVERRIDES)) {
      const source = configured[name];
      if (source == null) continue;

      if (typeof source === 'string') {
        if (source === target) {
          throw providerError(`Editor binding override '${name}' cannot reference itself.`, 'EDITOR_BINDING_CYCLE', { target });
        }
        bindSingleton(this.app, target, () => {
          const value = safeResolve(this.app, source, undefined);
          if (value === undefined) {
            throw providerError(`Editor binding source '${source}' is unavailable.`, 'EDITOR_BINDING_SOURCE_MISSING', { target, source });
          }
          return value;
        });
        continue;
      }

      if (typeof source === 'function') {
        bindSingleton(this.app, target, () => {
          try { return new source(this.app, this._settings); }
          catch { return source(this.app, this._settings); }
        });
        continue;
      }

      bindInstance(this.app, target, source);
    }
  }

  _bindPrimitives() {
    for (const [key, exportName] of Object.entries(EDITOR_PRIMITIVES)) {
      const value = Editor[exportName];
      if (value !== undefined) bindIfMissing(this.app, key, () => value);
    }
  }

  _editorErrors() {
    const output = Object.create(null);
    for (const [name, value] of Object.entries(Editor)) {
      if (name.endsWith('Error') && typeof value === 'function') output[name] = value;
    }
    return Object.freeze(output);
  }

  _bindAliases() {
    alias(this.app, 'editor.engine', 'editor');
    alias(this.app, 'editor.service', 'editor.runtime');
    alias(this.app, 'content.editor', 'editor');
    alias(this.app, 'content.editor.manager', 'editor.manager');
  }

  _bindHelpers() {
    const app = this.app;
    const runtime = this._runtime;

    // The module provider installs app.editor(documentId?, context?). Preserve it.
    if (typeof app.editorRuntime !== 'function') app.editorRuntime = () => runtime;
    if (typeof app.editorHealth !== 'function') app.editorHealth = (options = {}) => runtime.health(options);
    if (typeof app.editorInspect !== 'function') app.editorInspect = (options = {}) => runtime.inspect(options);
    if (typeof app.editorDiagnostics !== 'function') app.editorDiagnostics = () => runtime.diagnostics();
    if (typeof app.editorMetrics !== 'function') app.editorMetrics = () => runtime.metrics();
    if (typeof app.editorPrometheus !== 'function') app.editorPrometheus = () => runtime.prometheus();
  }

  _dependencyReport() {
    const settings = this._settings;
    const available = {
      mongo: safeHas(this.app, 'mongo') || safeHas(this.app, 'rawmongo'),
      events: safeHas(this.app, 'events') || safeHas(this.app, 'event.bus'),
      router: safeHas(this.app, 'router'),
      realtime: safeHas(this.app, 'ws') || safeHas(this.app, 'websocket') || safeHas(this.app, 'io'),
      cache: safeHas(this.app, 'cache'),
      authorization:
        safeHas(this.app, 'editor.policy') ||
        safeHas(this.app, 'access') ||
        safeHas(this.app, 'auth.gate') ||
        safeHas(this.app, 'gate') ||
        safeHas(this.app, 'auth'),
    };

    const errors = [];
    const warnings = [];
    const required = (condition, key, code, message) => {
      if (condition && !available[key]) errors.push({ code, message, dependency: key });
    };
    const optional = (condition, key, code, message) => {
      if (condition && !available[key]) warnings.push({ code, message, dependency: key });
    };

    required(settings.provider.requireMongo, 'mongo', 'EDITOR_MONGO_BINDING_MISSING', 'RawNode Editor requires Mongo/RawMongo, but no Mongo service is bound.');
    required(settings.provider.requireEvents, 'events', 'EDITOR_EVENTS_BINDING_MISSING', 'RawNode Editor requires the application event bus, but no events service is bound.');
    required(settings.provider.requireRouter && settings.routes.enabled, 'router', 'EDITOR_ROUTER_BINDING_MISSING', 'Editor HTTP routes are enabled, but no router service is bound.');
    required(settings.provider.requireRealtime && settings.realtime.enabled, 'realtime', 'EDITOR_REALTIME_BINDING_MISSING', 'Editor realtime is mandatory, but no WebSocket service is bound.');
    required(settings.provider.requireCache && settings.cache.enabled, 'cache', 'EDITOR_CACHE_BINDING_MISSING', 'Editor cache is mandatory, but no cache service is bound.');
    required(settings.provider.requireAuthorizationIntegration, 'authorization', 'EDITOR_AUTHORIZATION_BINDING_MISSING', 'Editor authorization is strict, but no policy, access manager, or gate is bound.');

    optional(settings.routes.enabled, 'router', 'EDITOR_ROUTES_DEGRADED', 'Editor routes cannot be registered without the router service.');
    optional(settings.realtime.enabled, 'realtime', 'EDITOR_REALTIME_DEGRADED', 'Editor realtime is enabled but no WebSocket service is available.');
    optional(settings.cache.enabled, 'cache', 'EDITOR_CACHE_DEGRADED', 'Editor cache is enabled but no cache service is available; reads will bypass caching.');

    return { ok: errors.length === 0, available, errors, warnings };
  }

  async boot(context = {}) {
    if (this._state.booted || this._state.status === 'disabled') return;
    const startBackground = context.startBackground ?? allowsBackgroundAutoStart(this.app);

    const logger = resolveLogger(this.app);
    const events = resolveEvents(this.app);
    const started = performance.now();
    const settings = this._settings;

    if (settings.enabled === false) {
      this._state.status = 'disabled';
      // log(logger, 'info', '[EditorServiceProvider] disabled by EDITOR_ENABLED=false.');
      await dispatchLifecycle(events, 'editor:provider:disabled', { settings: publicSettings(settings) }, logger);
      return;
    }

    this._state.status = 'booting';
    await dispatchLifecycle(events, 'editor:provider:booting', { settings: publicSettings(settings) }, logger);

    const dependencies = this._dependencyReport();
    this._state.dependencies = dependencies;
    for (const warning of dependencies.warnings) {
      log(logger, 'warn', `[EditorServiceProvider] ${warning.code}: ${warning.message}`);
    }

    if (!dependencies.ok) {
      const error = providerError(
        `RawNode Editor dependency validation failed: ${dependencies.errors.map((item) => item.message).join('; ')}`,
        'EDITOR_DEPENDENCY_VALIDATION_FAILED',
        dependencies,
      );
      this._state.status = 'failed';
      await dispatchLifecycle(events, 'editor:provider:failed', { error: safeError(error), dependencies }, logger);
      if (settings.provider.failFast) throw error;
      log(logger, 'error', '[EditorServiceProvider] Editor boot was skipped because required dependencies are unavailable.');
      return;
    }

    try {
      // Infrastructure and storage readiness must precede side-effectful module
      // boot. This prevents route/realtime attachment and the outbox worker from
      // starting while RawMongo or a required editor repository is unavailable.
      const prepared = await this._runtime.prepare({
        timeoutMs: settings.provider.healthTimeoutMs,
      });

      let preflightHealth = prepared;
      if (settings.provider.healthCheckOnBoot) {
        const preflightChecks = settings.provider.requiredHealthChecks
          .filter((name) => name !== 'realtime');
        preflightHealth = await this._runtime.healthWithRetry({
          timeoutMs: settings.provider.healthTimeoutMs,
          retries: settings.provider.healthRetries,
          retryDelayMs: settings.provider.healthRetryDelayMs,
          requiredHealthChecks: preflightChecks,
          failOnDegraded: false,
          phase: 'preflight',
        });
        this._state.lastPreflightHealth = preflightHealth;

        if (preflightHealth?.ok === false) {
          const failureText = formatHealthFailure(preflightHealth, preflightChecks);
          const details = {
            phase: 'preflight',
            status: preflightHealth?.status || 'not-ready',
            failures: healthFailures(preflightHealth, preflightChecks),
            attempts: preflightHealth?.provider?.attempts || this._state.healthAttempts || 1,
          };
          if (settings.provider.logHealthDetails !== false) {
            directProviderWrite('error', `[EditorServiceProvider] Preflight health rejected startup: ${failureText}`, details);
          }
          throw providerError(
            `RawNode Editor preflight health check failed: ${failureText}`,
            'EDITOR_HEALTH_CHECK_FAILED',
            { ...preflightHealth, failureSummary: details },
          );
        }
      }

      this._state.moduleBootStarted = true;
      await this._moduleProvider.boot({ ...context, startBackground });
      this._state.moduleBootCompleted = true;

      const activeHealthChecks = startBackground
        ? settings.provider.requiredHealthChecks
        : settings.provider.requiredHealthChecks.filter((name) => name !== 'realtime');

      const health = settings.provider.healthCheckOnBoot
        ? await this._runtime.healthWithRetry({
            timeoutMs: settings.provider.healthTimeoutMs,
            retries: settings.provider.healthRetries,
            retryDelayMs: settings.provider.healthRetryDelayMs,
            requiredHealthChecks: activeHealthChecks,
            failOnDegraded: settings.provider.failOnDegraded,
            phase: 'post-boot',
          })
        : prepared;

      const healthRejected = settings.provider.healthCheckOnBoot && (
        health?.ok === false ||
        (settings.provider.failOnDegraded === true && health?.status === 'degraded')
      );

      if (healthRejected) {
        const failureText = formatHealthFailure(health, activeHealthChecks);
        const details = {
          phase: 'post-boot',
          status: health?.status || 'not-ready',
          failures: healthFailures(health, activeHealthChecks),
          attempts: health?.provider?.attempts || this._state.healthAttempts || 1,
        };
        if (settings.provider.logHealthDetails !== false) {
          directProviderWrite('error', `[EditorServiceProvider] Post-boot health rejected startup: ${failureText}`, details);
        }
        throw providerError(
          `RawNode Editor health check failed: ${failureText}`,
          'EDITOR_HEALTH_CHECK_FAILED',
          { ...health, failureSummary: details },
        );
      }

      this._state.status = health?.status === 'degraded' ? 'degraded' : 'ready';
      this._state.booted = true;
      this._state.bootedAt = Date.now();
      this._state.bootDurationMs = Number((performance.now() - started).toFixed(3));
      this._state.lastHealth = health || null;
      this._state.lastHealthAt = health ? Date.now() : null;

      if (settings.provider.exposeGlobal && globalThis.editor === undefined) {
        this._globalEditor = (...args) => this.app.editor(...args);
        globalThis.editor = this._globalEditor;
      }

      if (settings.provider.bootSummary) {
        // log(
        //   logger,
        //   'info',
        //   `[EditorServiceProvider] Ready: profile=${settings.profile}, schema=v${settings.schema.version}, ` +
        //   `atomic=${settings.persistence.atomic}, routes=${settings.routes.enabled ? settings.routes.prefix : 'off'}, ` +
        //   `realtime=${startBackground && settings.realtime.enabled}, outboxWorker=${startBackground && settings.outbox.worker}, ` +
        //   `tenancy=${settings.security.tenancy.enabled ? (settings.security.tenancy.required ? 'required' : 'optional') : 'off'} ` +
        //   `(${this._state.bootDurationMs}ms)`,
        // );
      }

      await dispatchLifecycle(events, 'editor:provider:ready', {
        settings: publicSettings(settings),
        health,
        durationMs: this._state.bootDurationMs,
      }, logger);
    } catch (error) {
      this._state.status = 'failed';
      this._state.bootDurationMs = Number((performance.now() - started).toFixed(3));
      log(logger, 'error', '[EditorServiceProvider] Editor boot failed.', safeError(error));
      if (settings.provider.logHealthDetails !== false && error?.code !== 'EDITOR_HEALTH_CHECK_FAILED') {
        directProviderWrite('error', '[EditorServiceProvider] Editor boot failed.', safeError(error), error?.details || null);
      }
      await dispatchLifecycle(events, 'editor:provider:failed', {
        settings: publicSettings(settings),
        error: safeError(error),
        durationMs: this._state.bootDurationMs,
      }, logger);

      if (settings.provider.failFast) {
        try { await this._close(); } catch {}
        throw error;
      }
    }
  }

  async teardown() {
    return this._close();
  }

  async _close() {
    if (this._closingPromise) return this._closingPromise;

    this._closingPromise = (async () => {
      const logger = resolveLogger(this.app);
      const events = resolveEvents(this.app);
      const settings = this._settings;

      if (!settings || this._state.status === 'closed') return;
      this._state.status = 'closing';
      await dispatchLifecycle(events, 'editor:provider:tearing-down', { settings: publicSettings(settings) }, logger);

      try {
        if (this._state.moduleBootStarted) {
          await withTimeout(
            this._moduleProvider?.teardown?.(),
            settings.provider.shutdownTimeoutMs,
            'RawNode Editor shutdown',
          );
        }

        if (this._globalEditor && globalThis.editor === this._globalEditor) delete globalThis.editor;
        this._globalEditor = null;
        this._state.status = 'closed';
        this._state.closedAt = Date.now();
        await dispatchLifecycle(events, 'editor:provider:closed', { settings: publicSettings(settings) }, logger);
      } catch (error) {
        this._state.status = 'close-failed';
        log(logger, 'warn', '[EditorServiceProvider] Editor shutdown failed:', error?.message || error);
        await dispatchLifecycle(events, 'editor:provider:teardown-failed', { error: safeError(error) }, logger);
      }
    })();

    return this._closingPromise;
  }
}

/**
 * Backward-compatible framework provider name.
 */
export class EditorServiceProvider extends RawNodeEditorServiceProvider {}

export default EditorServiceProvider;

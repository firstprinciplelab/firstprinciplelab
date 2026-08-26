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

import { createHash, randomUUID } from 'node:crypto';
import { hostname } from 'node:os';
import { performance } from 'node:perf_hooks';

import {
  allowsBackgroundAutoStart,
  currentInvocationContext,
} from '../lifecycle/InvocationContext.js';
import * as Editor from '#editor';

/* -------------------------------------------------------------------------- */
/* Constants                                                                  */
/* -------------------------------------------------------------------------- */

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enable', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disable', 'disabled']);
const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const COLLECTION_NAME = /^(?!system\.)(?!.*\0)[^$]+$/;
const PROFILE_ALIASES = Object.freeze({ enterprise: 'production' });
const CORE_HEALTH_CHECK_NAMES = Object.freeze(['repository', 'history', 'outbox', 'schema', 'realtime']);
const PROVIDER_HEALTH_CHECK_NAMES = Object.freeze([
  'provider',
  'config',
  'dependencies',
  'mongo',
  'events',
  'router',
  'cache',
  'authorization',
  'worker',
]);
const HEALTH_CHECK_NAMES = Object.freeze([...CORE_HEALTH_CHECK_NAMES, ...PROVIDER_HEALTH_CHECK_NAMES]);
const DEFAULT_HEALTH_CHECKS = HEALTH_CHECK_NAMES;
const DEFAULT_REQUIRED_HEALTH_CHECKS = Object.freeze(['repository', 'schema']);
const BACKGROUND_HEALTH_CHECKS = Object.freeze(new Set(['realtime', 'worker']));
const CONFIG_DRIFT_POLICIES = Object.freeze(new Set(['ignore', 'warn', 'error']));
const PROVIDER_STATES = Object.freeze({
  NEW: 'new',
  REGISTERING: 'registering',
  REGISTERED: 'registered',
  DISABLED: 'disabled',
  BOOTING: 'booting',
  READY: 'ready',
  DEGRADED: 'degraded',
  FAILED: 'failed',
  ROLLING_BACK: 'rolling-back',
  CLOSING: 'closing',
  CLOSED: 'closed',
  CLOSE_FAILED: 'close-failed',
});
const ALLOWED_STATE_TRANSITIONS = Object.freeze({
  [PROVIDER_STATES.NEW]: new Set([PROVIDER_STATES.REGISTERING, PROVIDER_STATES.CLOSED]),
  [PROVIDER_STATES.REGISTERING]: new Set([PROVIDER_STATES.REGISTERED, PROVIDER_STATES.DISABLED, PROVIDER_STATES.FAILED]),
  [PROVIDER_STATES.REGISTERED]: new Set([PROVIDER_STATES.BOOTING, PROVIDER_STATES.CLOSING, PROVIDER_STATES.DISABLED]),
  [PROVIDER_STATES.DISABLED]: new Set([PROVIDER_STATES.CLOSING, PROVIDER_STATES.CLOSED]),
  [PROVIDER_STATES.BOOTING]: new Set([PROVIDER_STATES.READY, PROVIDER_STATES.DEGRADED, PROVIDER_STATES.FAILED, PROVIDER_STATES.ROLLING_BACK, PROVIDER_STATES.CLOSING]),
  [PROVIDER_STATES.READY]: new Set([PROVIDER_STATES.DEGRADED, PROVIDER_STATES.FAILED, PROVIDER_STATES.CLOSING]),
  [PROVIDER_STATES.DEGRADED]: new Set([PROVIDER_STATES.READY, PROVIDER_STATES.FAILED, PROVIDER_STATES.CLOSING]),
  [PROVIDER_STATES.FAILED]: new Set([PROVIDER_STATES.BOOTING, PROVIDER_STATES.ROLLING_BACK, PROVIDER_STATES.CLOSING, PROVIDER_STATES.CLOSED]),
  [PROVIDER_STATES.ROLLING_BACK]: new Set([PROVIDER_STATES.FAILED, PROVIDER_STATES.CLOSING, PROVIDER_STATES.CLOSED]),
  [PROVIDER_STATES.CLOSING]: new Set([PROVIDER_STATES.CLOSED, PROVIDER_STATES.CLOSE_FAILED]),
  [PROVIDER_STATES.CLOSE_FAILED]: new Set([PROVIDER_STATES.CLOSING, PROVIDER_STATES.CLOSED]),
  [PROVIDER_STATES.CLOSED]: new Set(),
});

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
  'editor.provider',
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
  'editor.metrics.snapshot',
  'editor.audit',
  'editor.protocol',
  'editor.unitOfWork',
  'editor.manager',
  'editor.realtime',
  'editor.outbox.worker',
  'editor.runtime',
  'editor.startup',
  'editor.readiness',
  'editor.liveness',
  'editor.capabilities',
  'editor.dependencies',
  'editor.boot.report',
  'editor.config.fingerprint',
  'editor.actions',
  'editor.errors',
  'editor.health',
  'editor.inspect',
  'editor.diagnostics',
  'editor.prometheus',
  'editor.ready',
  'command.editor.providerDoctor',
  'command.editor.providerHealth',
  'command.editor.providerConfig',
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

function stableSerializable(value, seen = new WeakSet()) {
  if (value === undefined) return '[undefined]';
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : String(value);
  if (typeof value === 'bigint') return `${value}n`;
  if (typeof value === 'function') return `[Function:${value.name || 'anonymous'}]`;
  if (typeof value !== 'object') return String(value);
  if (seen.has(value)) return '[Circular]';
  seen.add(value);

  if (Array.isArray(value)) return value.map((item) => stableSerializable(item, seen));
  if (!isPlainObject(value)) return `[${value.constructor?.name || 'Object'}]`;

  const output = Object.create(null);
  for (const key of Object.keys(value).sort()) {
    if (BLOCKED_KEYS.has(key)) continue;
    output[key] = stableSerializable(value[key], seen);
  }
  return output;
}

function configFingerprint(value) {
  const serialized = JSON.stringify(stableSerializable(value));
  return createHash('sha256').update(serialized).digest('hex');
}

function looksLikeClass(value) {
  if (typeof value !== 'function') return false;
  return /^class\s/.test(Function.prototype.toString.call(value))
    || Object.getOwnPropertyNames(value.prototype || {}).some((key) => key !== 'constructor');
}

function isThenable(value) {
  return !!value && (typeof value === 'object' || typeof value === 'function') && typeof value.then === 'function';
}

function storagePlan(config) {
  const bindings = isPlainObject(config?.bindings) ? config.bindings : Object.create(null);
  const repository = bindings.repository == null ? 'rawmongo' : 'custom';
  const history = config?.revisions?.enabled === false
    ? 'disabled'
    : (bindings.history == null ? 'rawmongo' : 'custom');
  const outbox = config?.outbox?.enabled === false
    ? 'disabled'
    : (bindings.outbox == null ? 'rawmongo' : 'custom');
  return Object.freeze({
    repository,
    history,
    outbox,
    requiresRawMongo: [repository, history, outbox].includes('rawmongo'),
  });
}

let activeEnvironmentDiagnostics = null;

function recordEnvironmentDiagnostic(diagnostic) {
  activeEnvironmentDiagnostics?.push?.(Object.freeze({ ...diagnostic }));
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
  if (value === undefined) return undefined;
  const normalized = value.trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  recordEnvironmentDiagnostic({
    level: 'error',
    code: 'EDITOR_ENV_BOOLEAN_INVALID',
    message: `${name} must be a boolean value.`,
    details: { name, value },
  });
  return undefined;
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
  if (value === undefined) return undefined;
  const number = Number(value);
  const min = Number.isFinite(options.min) ? options.min : Number.MIN_SAFE_INTEGER;
  const max = Number.isFinite(options.max) ? options.max : Number.MAX_SAFE_INTEGER;
  if (!Number.isFinite(number) || !Number.isInteger(number) || number < min || number > max) {
    recordEnvironmentDiagnostic({
      level: 'error',
      code: 'EDITOR_ENV_INTEGER_INVALID',
      message: `${name} must be an integer between ${min} and ${max}.`,
      details: { name, value, min, max },
    });
    return undefined;
  }
  return number;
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
  if (value === undefined) return undefined;
  const parsed = parseBytes(value, undefined);
  if (parsed === undefined) {
    recordEnvironmentDiagnostic({
      level: 'error',
      code: 'EDITOR_ENV_BYTES_INVALID',
      message: `${name} must be a byte value such as 512KiB, 5MiB, or 1000000.`,
      details: { name, value },
    });
  }
  return parsed;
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
  if (value === undefined) return undefined;
  const parsed = parseDurationMs(value, undefined);
  if (parsed === undefined) {
    recordEnvironmentDiagnostic({
      level: 'error',
      code: 'EDITOR_ENV_DURATION_INVALID',
      message: `${name} must be a duration such as 250ms, 15s, 2m, or 1h.`,
      details: { name, value },
    });
  }
  return parsed;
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
  return Array.from(new Set(values.map((item) => String(item).trim().toLowerCase()).filter(Boolean)));
}

function normalizeHealthChecks(value, fallback = DEFAULT_HEALTH_CHECKS) {
  const values = Array.isArray(value)
    ? value
    : (value == null ? fallback : String(value).split(','));
  return Array.from(new Set(values.map((item) => String(item).trim().toLowerCase()).filter(Boolean)));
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

function createAbortScope(parentSignal = null, timeoutMs = 0, label = 'operation') {
  const controller = new AbortController();
  const timeout = Math.max(0, Number(timeoutMs) || 0);
  let timer = null;
  let parentListener = null;

  const abort = (reason) => {
    if (!controller.signal.aborted) controller.abort(reason);
  };

  if (parentSignal?.aborted) {
    abort(parentSignal.reason instanceof Error
      ? parentSignal.reason
      : providerError(`${label} was aborted.`, 'EDITOR_PROVIDER_ABORTED', { label, reason: parentSignal.reason ?? null }));
  } else if (parentSignal) {
    parentListener = () => abort(parentSignal.reason instanceof Error
      ? parentSignal.reason
      : providerError(`${label} was aborted.`, 'EDITOR_PROVIDER_ABORTED', { label, reason: parentSignal.reason ?? null }));
    parentSignal.addEventListener('abort', parentListener, { once: true });
  }

  if (timeout > 0 && !controller.signal.aborted) {
    timer = setTimeout(() => abort(providerError(
      `${label} exceeded its ${timeout}ms deadline.`,
      'EDITOR_PROVIDER_BOOT_DEADLINE_EXCEEDED',
      { label, timeoutMs: timeout },
    )), timeout);
  }

  return Object.freeze({
    signal: controller.signal,
    dispose() {
      if (timer) clearTimeout(timer);
      timer = null;
      if (parentListener) parentSignal?.removeEventListener?.('abort', parentListener);
      parentListener = null;
    },
  });
}

function withTimeout(promise, timeoutMs, label, options = {}) {
  const timeout = Math.max(0, Number(timeoutMs) || 0);
  const signal = options.signal || null;
  if (signal?.aborted) return Promise.reject(signal.reason || providerError(`${label} was aborted.`, 'EDITOR_PROVIDER_ABORTED'));
  if (!timeout && !signal) return Promise.resolve(promise);

  let timer = null;
  let abortListener = null;
  const deadline = new Promise((_, reject) => {
    const rejectWith = (error) => {
      if (timer) clearTimeout(timer);
      timer = null;
      if (abortListener) signal?.removeEventListener?.('abort', abortListener);
      abortListener = null;
      reject(error);
    };

    if (timeout) {
      timer = setTimeout(() => {
        rejectWith(new Editor.EditorUnavailableError(`${label} timed out after ${timeout}ms.`, {
          code: 'EDITOR_PROVIDER_TIMEOUT',
          details: { label, timeoutMs: timeout },
        }));
      }, timeout);
    }

    if (signal) {
      abortListener = () => rejectWith(
        signal.reason instanceof Error
          ? signal.reason
          : new Editor.EditorUnavailableError(`${label} was aborted.`, {
              code: 'EDITOR_PROVIDER_ABORTED',
              details: { label, reason: signal.reason ?? null },
            }),
      );
      signal.addEventListener('abort', abortListener, { once: true });
    }
  });

  return Promise.race([
    Promise.resolve(promise).finally(() => {
      if (timer) clearTimeout(timer);
      timer = null;
      if (abortListener) signal?.removeEventListener?.('abort', abortListener);
      abortListener = null;
    }),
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
  const diagnostics = [];
  const previousDiagnostics = activeEnvironmentDiagnostics;
  activeEnvironmentDiagnostics = diagnostics;
  const set = (path, value) => {
    if (value !== undefined) deepSet(output, path, value);
  };

  try {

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
  set('provider.bootTimeoutMs', envDurationMs('EDITOR_BOOT_TIMEOUT_MS'));
  set('provider.healthTimeoutMs', envDurationMs('EDITOR_HEALTH_TIMEOUT_MS'));
  set('provider.healthCacheMs', envDurationMs('EDITOR_HEALTH_CACHE_MS'));
  set('provider.dependencyTimeoutMs', envDurationMs('EDITOR_DEPENDENCY_TIMEOUT_MS'));
  set('provider.healthRetries', envInteger('EDITOR_HEALTH_RETRIES', { min: 0, max: 20 }));
  set('provider.healthRetryDelayMs', envDurationMs('EDITOR_HEALTH_RETRY_DELAY_MS'));
  set('provider.requiredHealthChecks', envList('EDITOR_HEALTH_REQUIRED_CHECKS'));
  set('provider.failOnDegraded', envBool('EDITOR_HEALTH_FAIL_ON_DEGRADED'));
  set('provider.logHealthDetails', envBool('EDITOR_HEALTH_LOG_DETAILS'));
  set('provider.rollbackOnBootFailure', envBool('EDITOR_ROLLBACK_ON_FAILURE'));
  set('provider.configDriftPolicy', envString('EDITOR_CONFIG_DRIFT_POLICY'));
  set('provider.requireOutboxWorker', envBool('EDITOR_REQUIRE_OUTBOX_WORKER'));
  set('provider.requireCompiledSchema', envBool('EDITOR_REQUIRE_COMPILED_SCHEMA'));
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

    return { overrides: output, diagnostics };
  } finally {
    activeEnvironmentDiagnostics = previousDiagnostics;
  }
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

function providerValidation(config, baseValidation, options = {}) {
  const errors = [...(baseValidation.errors || [])];
  const warnings = [...(baseValidation.warnings || [])];
  const plan = storagePlan(config);

  for (const diagnostic of options.environmentDiagnostics || []) {
    const target = config.provider.strictConfig || config.profile === 'production' || diagnostic.level === 'error'
      ? errors
      : warnings;
    target.push(diagnostic);
  }
  for (const warning of options.additionalWarnings || []) warnings.push(warning);

  validateCollectionName(config.collection, 'collection', errors);
  if (config.revisions.enabled || plan.history === 'rawmongo') {
    validateCollectionName(config.operationsCollection, 'operationsCollection', errors);
    validateCollectionName(config.revisionsCollection, 'revisionsCollection', errors);
  }
  if (config.outbox.enabled) validateCollectionName(config.outboxCollection, 'outboxCollection', errors);

  if (config.outbox.worker && !config.outbox.enabled) {
    errors.push({ code: 'EDITOR_OUTBOX_WORKER_WITHOUT_OUTBOX', message: 'The editor outbox worker requires editor.outbox.enabled=true.' });
  }
  if (config.outbox.worker && !config.provider.requireEvents) {
    errors.push({ code: 'EDITOR_OUTBOX_EVENTS_REQUIRED', message: 'The outbox worker requires an application event bus; provider.requireEvents cannot be disabled.' });
  }
  if (config.provider.requireOutboxWorker && (!config.outbox.enabled || !config.outbox.worker)) {
    errors.push({
      code: 'EDITOR_REQUIRED_OUTBOX_WORKER_DISABLED',
      message: 'provider.requireOutboxWorker requires both editor.outbox.enabled and editor.outbox.worker.',
    });
  }
  if (config.provider.requireRealtime && !config.realtime.enabled) {
    errors.push({ code: 'EDITOR_REQUIRED_REALTIME_DISABLED', message: 'Realtime is required by the provider but editor.realtime.enabled=false.' });
  }
  if (config.provider.requireCache && !config.cache.enabled) {
    errors.push({ code: 'EDITOR_REQUIRED_CACHE_DISABLED', message: 'Cache is required by the provider but editor.cache.enabled=false.' });
  }
  if (config.provider.requireMongo === false && plan.requiresRawMongo) {
    errors.push({
      code: 'EDITOR_RAWMONGO_REQUIREMENT_CONTRADICTION',
      message: 'RawMongo cannot be optional while one or more default RawMongo editor repositories are active.',
      details: { storage: plan },
    });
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

  const required = new Set(config.provider.requiredHealthChecks || []);
  if (required.has('history') && !config.revisions.enabled) {
    errors.push({ code: 'EDITOR_HEALTH_HISTORY_DISABLED', message: 'The history health check is required while revisions are disabled.' });
  }
  if (required.has('outbox') && !config.outbox.enabled) {
    errors.push({ code: 'EDITOR_HEALTH_OUTBOX_DISABLED', message: 'The outbox health check is required while the outbox is disabled.' });
  }
  if (required.has('realtime') && !config.realtime.enabled) {
    errors.push({ code: 'EDITOR_HEALTH_REALTIME_DISABLED', message: 'The realtime health check is required while realtime is disabled.' });
  }
  if (required.has('worker') && !config.outbox.worker) {
    errors.push({ code: 'EDITOR_HEALTH_WORKER_DISABLED', message: 'The worker health check is required while the outbox worker is disabled.' });
  }

  if (config.profile === 'production' && config.security.requireAuthentication !== true) {
    warnings.push({ code: 'EDITOR_PRODUCTION_AUTH_DISABLED', message: 'Production editor profile is running without mandatory authentication.' });
  }
  if (config.profile === 'production' && config.realtime.enabled && !config.realtime.requireMembershipForMutations) {
    warnings.push({ code: 'EDITOR_REALTIME_MEMBERSHIP_DISABLED', message: 'Production realtime editing should require room membership before mutations.' });
  }
  if (config.profile === 'production' && config.provider.exposeGlobal) {
    warnings.push({ code: 'EDITOR_PRODUCTION_GLOBAL_EXPOSURE', message: 'Production should not expose a mutable process-global editor helper.' });
  }
  if (config.profile === 'production' && config.persistence.allowTransactionFallback && config.persistence.atomic) {
    warnings.push({
      code: 'EDITOR_ATOMIC_FALLBACK_ENABLED',
      message: 'Atomic persistence is enabled, but transaction fallback permits non-transactional execution when RawMongo transactions are unavailable.',
    });
  }
  if (config.security.limits.maxOperationBytes > config.security.limits.maxRequestBytes) {
    warnings.push({ code: 'EDITOR_OPERATION_LIMIT_EXCEEDS_REQUEST', message: 'Operation byte limit exceeds the HTTP request byte limit.' });
  }
  if (config.security.limits.maxDocumentBytes > config.security.limits.maxRequestBytes) {
    warnings.push({ code: 'EDITOR_DOCUMENT_LIMIT_EXCEEDS_REQUEST', message: 'Document byte limit exceeds the HTTP request byte limit; full-document saves may be rejected early.' });
  }
  if (
    config.profile === 'production' &&
    config.cache.enabled &&
    config.security.tenancy.enabled &&
    !config.security.tenancy.required
  ) {
    warnings.push({
      code: 'EDITOR_CACHE_OPTIONAL_TENANT_SCOPE',
      message: 'Editor tenancy is enabled but optional; require tenant context before serving multiple tenants from the same cache namespace.',
    });
  }
  if (config.security.tenancy.required && !String(config.security.tenancy.header || '').trim()) {
    errors.push({ code: 'EDITOR_TENANT_HEADER_REQUIRED', message: 'A tenant header name is required when editor tenancy is mandatory.' });
  }
  if (!CONFIG_DRIFT_POLICIES.has(String(config.provider.configDriftPolicy || '').toLowerCase())) {
    errors.push({
      code: 'EDITOR_CONFIG_DRIFT_POLICY_INVALID',
      message: `Unknown editor config drift policy '${config.provider.configDriftPolicy}'.`,
      details: { supported: Array.from(CONFIG_DRIFT_POLICIES) },
    });
  }
  if (config.provider.bootTimeoutMs > 0 && config.provider.bootTimeoutMs < config.provider.healthTimeoutMs) {
    errors.push({
      code: 'EDITOR_BOOT_TIMEOUT_TOO_SMALL',
      message: 'EDITOR_BOOT_TIMEOUT_MS must be at least EDITOR_HEALTH_TIMEOUT_MS.',
      details: { bootTimeoutMs: config.provider.bootTimeoutMs, healthTimeoutMs: config.provider.healthTimeoutMs },
    });
  }

  if (config.provider.strictConfig && warnings.length) {
    const fatalCodes = new Set([
      'EDITOR_PRODUCTION_DEFAULT_ALLOW',
      'EDITOR_PRODUCTION_AUTH_DISABLED',
      'EDITOR_REALTIME_MEMBERSHIP_DISABLED',
      'EDITOR_PRODUCTION_GLOBAL_EXPOSURE',
      'EDITOR_ATOMIC_FALLBACK_ENABLED',
    ]);
    for (const warning of warnings) {
      if (fatalCodes.has(warning.code)) errors.push({ ...warning, code: `${warning.code}_STRICT` });
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    config,
    storage: plan,
  };
}

export function normalizeEditorProviderSettings(configSource) {
  const environment = appEnvironment();
  const source = normalizeLegacyEditorConfig(configGet(configSource, 'editor', {}));
  const environmentResult = environmentOverrides();
  const overrides = environmentResult.overrides;
  const requestedProfileValue = String(
    overrides.profile || source.profile || (environment === 'production' ? 'production' : 'compat'),
  ).trim().toLowerCase();
  const requestedProfile = PROFILE_ALIASES[requestedProfileValue] || requestedProfileValue;
  const additionalWarnings = [];

  if (requestedProfile !== requestedProfileValue) {
    additionalWarnings.push({
      code: 'EDITOR_PROFILE_ALIAS_NORMALIZED',
      message: `Editor profile '${requestedProfileValue}' is an alias of '${requestedProfile}'.`,
      details: { requested: requestedProfileValue, normalized: requestedProfile },
    });
  }

  const preliminary = Editor.createEditorConfig(
    deepMerge(source, overrides, { profile: requestedProfile }),
    { freeze: false },
  );
  const plan = storagePlan(preliminary);

  const productionRequiredChecks = [
    'config',
    'dependencies',
    ...(plan.requiresRawMongo ? ['mongo'] : []),
    'repository',
    'schema',
    ...(preliminary.revisions.enabled ? ['history'] : []),
    ...(preliminary.outbox.enabled ? ['outbox'] : []),
  ];

  const providerDefaults = {
    failFast: preliminary.profile === 'production',
    bootSummary: true,
    healthCheckOnBoot: preliminary.profile === 'production',
    bootTimeoutMs: preliminary.profile === 'production' ? 60_000 : 30_000,
    healthTimeoutMs: 5_000,
    healthCacheMs: preliminary.profile === 'production' ? 1_000 : 250,
    dependencyTimeoutMs: 5_000,
    healthRetries: preliminary.profile === 'production' ? 2 : 1,
    healthRetryDelayMs: 250,
    requiredHealthChecks: preliminary.profile === 'production'
      ? productionRequiredChecks
      : DEFAULT_REQUIRED_HEALTH_CHECKS,
    failOnDegraded: false,
    logHealthDetails: true,
    rollbackOnBootFailure: true,
    configDriftPolicy: preliminary.profile === 'production' ? 'error' : 'warn',
    reconcileMongoFacade: true,
    shutdownTimeoutMs: 15_000,
    requireMongo: plan.requiresRawMongo,
    requireEvents: preliminary.outbox.worker === true,
    requireRouter: preliminary.profile === 'production' && preliminary.routes.enabled === true,
    requireRealtime: false,
    requireCache: false,
    requireAuthorizationIntegration:
      preliminary.security.requireAuthentication === true ||
      preliminary.security.defaultAuthorization === 'deny',
    requireOutboxWorker: preliminary.profile === 'production' && preliminary.outbox.worker === true,
    requireCompiledSchema: preliminary.profile === 'production' && preliminary.schema.freezeAfterBoot === true,
    eagerEngine: true,
    exposeGlobal: false,
    strictConfig: preliminary.profile === 'production',
    nodeId: envString('NODE_ID') || `${hostname()}:${process.pid}`,
  };

  const provider = deepMerge(providerDefaults, preliminary.provider || {}, overrides.provider || {});
  provider.bootTimeoutMs = parseDurationMs(provider.bootTimeoutMs, providerDefaults.bootTimeoutMs);
  provider.healthTimeoutMs = parseDurationMs(provider.healthTimeoutMs, 5_000);
  provider.healthCacheMs = parseDurationMs(provider.healthCacheMs, providerDefaults.healthCacheMs);
  provider.dependencyTimeoutMs = parseDurationMs(provider.dependencyTimeoutMs, 5_000);
  provider.shutdownTimeoutMs = parseDurationMs(provider.shutdownTimeoutMs, 15_000);
  provider.healthRetries = parseInteger(provider.healthRetries, providerDefaults.healthRetries, { min: 0, max: 20 });
  provider.healthRetryDelayMs = parseDurationMs(provider.healthRetryDelayMs, 250);
  provider.requiredHealthChecks = normalizeRequiredHealthChecks(
    provider.requiredHealthChecks,
    providerDefaults.requiredHealthChecks,
  );
  provider.failFast = parseBool(provider.failFast, providerDefaults.failFast);
  provider.bootSummary = parseBool(provider.bootSummary, true);
  provider.healthCheckOnBoot = parseBool(provider.healthCheckOnBoot, providerDefaults.healthCheckOnBoot);
  provider.failOnDegraded = parseBool(provider.failOnDegraded, false);
  provider.logHealthDetails = parseBool(provider.logHealthDetails, true);
  provider.rollbackOnBootFailure = parseBool(provider.rollbackOnBootFailure, true);
  provider.reconcileMongoFacade = parseBool(provider.reconcileMongoFacade, true);
  provider.requireMongo = parseBool(provider.requireMongo, plan.requiresRawMongo);
  provider.requireEvents = parseBool(provider.requireEvents, providerDefaults.requireEvents);
  provider.requireRouter = parseBool(provider.requireRouter, providerDefaults.requireRouter);
  provider.requireRealtime = parseBool(provider.requireRealtime, false);
  provider.requireCache = parseBool(provider.requireCache, false);
  provider.requireAuthorizationIntegration = parseBool(
    provider.requireAuthorizationIntegration,
    providerDefaults.requireAuthorizationIntegration,
  );
  provider.requireOutboxWorker = parseBool(provider.requireOutboxWorker, providerDefaults.requireOutboxWorker);
  provider.requireCompiledSchema = parseBool(provider.requireCompiledSchema, providerDefaults.requireCompiledSchema);
  provider.eagerEngine = parseBool(provider.eagerEngine, true);
  provider.exposeGlobal = parseBool(provider.exposeGlobal, false);
  provider.strictConfig = parseBool(provider.strictConfig, providerDefaults.strictConfig);

  const integrationHealthChecks = [
    ...(provider.requireMongo ? ['mongo'] : []),
    ...(provider.requireEvents ? ['events'] : []),
    ...(provider.requireRouter && preliminary.routes.enabled ? ['router'] : []),
    ...(provider.requireRealtime && preliminary.realtime.enabled ? ['realtime'] : []),
    ...(provider.requireCache && preliminary.cache.enabled ? ['cache'] : []),
    ...(provider.requireAuthorizationIntegration ? ['authorization'] : []),
    ...(provider.requireOutboxWorker && preliminary.outbox.worker ? ['worker'] : []),
  ];
  provider.requiredHealthChecks = normalizeRequiredHealthChecks([
    ...provider.requiredHealthChecks,
    ...integrationHealthChecks,
  ]);
  provider.configDriftPolicy = String(provider.configDriftPolicy || providerDefaults.configDriftPolicy).trim().toLowerCase();
  provider.nodeId = String(provider.nodeId || providerDefaults.nodeId).trim() || providerDefaults.nodeId;

  const candidate = deepMerge(preliminary, { provider });
  const baseValidation = Editor.validateEditorConfig(candidate, { freeze: false });
  if (!baseValidation.config) {
    return {
      ...baseValidation,
      config: null,
      storage: plan,
      environmentDiagnostics: environmentResult.diagnostics,
    };
  }

  const finalConfig = Editor.createEditorConfig(baseValidation.config);
  const validation = providerValidation(finalConfig, baseValidation, {
    environmentDiagnostics: environmentResult.diagnostics,
    additionalWarnings,
  });
  return {
    ...validation,
    fingerprint: configFingerprint(finalConfig),
    environmentDiagnostics: environmentResult.diagnostics,
  };
}

function publishEditorConfig(config, settings) {
  const before = configGet(config, 'editor', null);
  const beforeFingerprint = before ? configFingerprint(before) : null;

  if (!config) {
    return Object.freeze({
      ok: true,
      published: false,
      status: 'unavailable',
      reason: 'configuration-service-unavailable',
      beforeFingerprint,
      afterFingerprint: beforeFingerprint,
    });
  }

  // RawNode Config is intentionally immutable in hardened deployments. The
  // Editor provider must never weaken that policy merely to share its compiled
  // settings with the module provider; explicit constructor injection below is
  // the canonical path. Publication is therefore an optional convenience.
  if (config?.options?.allowSet === false || config?.frozen === true) {
    return Object.freeze({
      ok: true,
      published: false,
      status: 'skipped',
      reason: config?.frozen === true ? 'configuration-frozen' : 'runtime-mutation-disabled',
      beforeFingerprint,
      afterFingerprint: beforeFingerprint,
    });
  }

  if (typeof config?.set === 'function') {
    try {
      const result = config.set('editor', settings, {
        source: 'editor-foundation-provider',
        actor: 'system',
      });
      if (result === false) {
        return Object.freeze({
          ok: true,
          published: false,
          status: 'skipped',
          reason: 'configuration-mutation-rejected',
          beforeFingerprint,
          afterFingerprint: beforeFingerprint,
        });
      }
      const after = configGet(config, 'editor', null);
      return Object.freeze({
        ok: true,
        published: true,
        status: 'published',
        reason: null,
        beforeFingerprint,
        afterFingerprint: after ? configFingerprint(after) : null,
      });
    } catch (error) {
      return Object.freeze({
        ok: false,
        published: false,
        status: 'failed',
        reason: 'configuration-publication-failed',
        beforeFingerprint,
        afterFingerprint: beforeFingerprint,
        error: safeError(error),
      });
    }
  }

  // Legacy plain-object configuration services remain supported. Do not use
  // these fallbacks when a policy-aware set() API exists, because that would
  // bypass the configuration service's immutability contract.
  try {
    if (isPlainObject(config?.items)) {
      config.items.editor = settings;
      return Object.freeze({
        ok: true,
        published: true,
        status: 'published',
        reason: 'legacy-items-assignment',
        beforeFingerprint,
        afterFingerprint: configFingerprint(config.items.editor),
      });
    }
  } catch (error) {
    return Object.freeze({
      ok: false,
      published: false,
      status: 'failed',
      reason: 'legacy-items-publication-failed',
      beforeFingerprint,
      afterFingerprint: beforeFingerprint,
      error: safeError(error),
    });
  }

  try {
    if (isPlainObject(config)) {
      config.editor = settings;
      return Object.freeze({
        ok: true,
        published: true,
        status: 'published',
        reason: 'legacy-object-assignment',
        beforeFingerprint,
        afterFingerprint: configFingerprint(config.editor),
      });
    }
  } catch (error) {
    return Object.freeze({
      ok: false,
      published: false,
      status: 'failed',
      reason: 'legacy-object-publication-failed',
      beforeFingerprint,
      afterFingerprint: beforeFingerprint,
      error: safeError(error),
    });
  }

  return Object.freeze({
    ok: true,
    published: false,
    status: 'unsupported',
    reason: 'configuration-publication-unsupported',
    beforeFingerprint,
    afterFingerprint: beforeFingerprint,
  });
}

function publicSettings(config) {
  const plan = storagePlan(config);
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
    storage: plan,
    routes: Object.freeze({
      enabled: config.routes.enabled,
      prefix: config.routes.prefix,
      v2: config.routes.v2,
    }),
    persistence: Object.freeze({
      atomic: config.persistence.atomic,
      transactionRetries: config.persistence.transactionRetries,
      allowTransactionFallback: config.persistence.allowTransactionFallback,
      strictLegacySave: config.persistence.strictLegacySave,
    }),
    cache: Object.freeze({
      enabled: config.cache.enabled,
      failOpen: config.cache.failOpen,
      ttl: config.cache.ttl,
      negativeTtl: config.cache.negativeTtl,
    }),
    security: Object.freeze({
      requireAuthentication: config.security.requireAuthentication,
      defaultAuthorization: config.security.defaultAuthorization,
      tenancyEnabled: config.security.tenancy.enabled,
      tenancyRequired: config.security.tenancy.required,
      allowRawHtml: config.security.allowRawHtml,
      rateLimitEnabled: config.security.rateLimit.enabled,
    }),
    realtime: Object.freeze({
      enabled: config.realtime.enabled,
      presence: config.realtime.presence,
      requireMembership: config.realtime.requireMembershipForMutations,
    }),
    outbox: Object.freeze({
      enabled: config.outbox.enabled,
      worker: config.outbox.worker,
      batchSize: config.outbox.batchSize,
      pollIntervalMs: config.outbox.pollIntervalMs,
    }),
    schema: Object.freeze({
      version: config.schema.version,
      freezeAfterBoot: config.schema.freezeAfterBoot,
      unknownBlockPolicy: config.schema.unknownBlockPolicy,
    }),
    provider: Object.freeze({
      failFast: config.provider.failFast,
      bootSummary: config.provider.bootSummary,
      healthCheckOnBoot: config.provider.healthCheckOnBoot,
      bootTimeoutMs: config.provider.bootTimeoutMs,
      healthTimeoutMs: config.provider.healthTimeoutMs,
      healthCacheMs: config.provider.healthCacheMs,
      dependencyTimeoutMs: config.provider.dependencyTimeoutMs,
      healthRetries: config.provider.healthRetries,
      healthRetryDelayMs: config.provider.healthRetryDelayMs,
      requiredHealthChecks: Object.freeze([...(config.provider.requiredHealthChecks || [])]),
      failOnDegraded: config.provider.failOnDegraded,
      rollbackOnBootFailure: config.provider.rollbackOnBootFailure,
      configDriftPolicy: config.provider.configDriftPolicy,
      requireMongo: config.provider.requireMongo,
      requireEvents: config.provider.requireEvents,
      requireRouter: config.provider.requireRouter,
      requireRealtime: config.provider.requireRealtime,
      requireCache: config.provider.requireCache,
      requireAuthorizationIntegration: config.provider.requireAuthorizationIntegration,
      requireOutboxWorker: config.provider.requireOutboxWorker,
      requireCompiledSchema: config.provider.requireCompiledSchema,
      exposeGlobal: config.provider.exposeGlobal,
      strictConfig: config.provider.strictConfig,
      nodeId: config.provider.nodeId,
    }),
  });
}

/* -------------------------------------------------------------------------- */
/* Framework runtime manager                                                   */
/* -------------------------------------------------------------------------- */

export class RawNodeEditorManager {
  constructor(app, logger, settings, state, provider = null) {
    this.app = app;
    this.logger = logger || console;
    this.settings = settings;
    this.state = state;
    this.provider = provider;
    this._preparePromise = null;
    this._healthPromises = new Map();
    this._healthCache = { key: null, at: 0, value: null };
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

  document(documentId, context = {}) { return this.engine().document(documentId, context); }
  create(input = {}, context = {}) { return this.engine().create(input, context); }
  get(documentId, options = {}) { return this.engine().get(documentId, options); }
  save(document, context = {}) { return this.engine().save(document, context); }
  apply(documentId, operation, context = {}) { return this.engine().apply(documentId, operation, context); }
  delete(documentId, context = {}) { return this.engine().delete(documentId, context); }
  render(documentOrId, formatOrOptions = 'html', options = {}) {
    const format = typeof formatOrOptions === 'string' ? formatOrOptions : 'html';
    const renderOptions = typeof formatOrOptions === 'string' ? options : (formatOrOptions || {});
    return this.engine().render(documentOrId, format, renderOptions);
  }
  renderHtml(documentOrId, options = {}) {
    const engine = this.engine();
    return typeof engine.renderHtml === 'function'
      ? engine.renderHtml(documentOrId, options)
      : engine.render(documentOrId, 'html', options);
  }
  renderHtmlStream(documentOrId, options = {}) {
    const engine = this.engine();
    if (typeof engine.renderHtmlStream !== 'function') {
      throw new Editor.EditorUnavailableError('The installed Editor engine does not expose renderHtmlStream().', {
        code: 'EDITOR_STREAM_RENDER_UNAVAILABLE',
      });
    }
    return engine.renderHtmlStream(documentOrId, options);
  }
  renderText(documentOrId, options = {}) {
    const engine = this.engine();
    return typeof engine.plainText === 'function'
      ? engine.plainText(documentOrId, options)
      : engine.render(documentOrId, 'text', options);
  }
  renderMarkdown(documentOrId, options = {}) { return this.engine().render(documentOrId, 'markdown', options); }
  renderJson(documentOrId, options = {}) { return this.engine().render(documentOrId, 'json', options); }
  history(documentId, options = {}) { return this.engine().history(documentId, options); }
  operationsSince(documentId, version, options = {}) { return this.engine().operationsSince(documentId, version, options); }
  revisions(documentId, options = {}) { return this.engine().revisions(documentId, options); }
  restore(documentId, version, context = {}) { return this.engine().restore(documentId, version, context); }

  startup() {
    const status = this.state.status;
    const complete = [
      PROVIDER_STATES.READY,
      PROVIDER_STATES.DEGRADED,
      PROVIDER_STATES.DISABLED,
    ].includes(status);
    return Object.freeze({
      ok: complete,
      status: complete ? (status === PROVIDER_STATES.DISABLED ? 'disabled' : 'started') : status,
      providerStatus: status,
      enabled: this.enabled(),
      registered: !!this.state.registeredAt,
      booted: this.state.booted === true,
      generationId: this.state.generationId,
      checkedAt: new Date().toISOString(),
    });
  }

  liveness() {
    const status = this.state.status;
    const notLive = new Set([
      PROVIDER_STATES.CLOSED,
      PROVIDER_STATES.CLOSE_FAILED,
    ]);
    const ok = !notLive.has(status);
    return Object.freeze({
      ok,
      status: ok ? 'live' : 'not-live',
      providerStatus: status,
      enabled: this.enabled(),
      generationId: this.state.generationId,
      lastError: this.state.lastError || null,
      checkedAt: new Date().toISOString(),
    });
  }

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
    return this.readiness(options);
  }

  readiness(options = {}) {
    return this.healthWithRetry(options);
  }

  invalidateHealth(reason = 'manual') {
    this._healthCache = { key: null, at: 0, value: null };
    this.state.healthInvalidatedAt = Date.now();
    this.state.healthInvalidationReason = reason;
  }

  async _prepareInfrastructure(options = {}) {
    const timeoutMs = options.timeoutMs ?? this.settings.provider.healthTimeoutMs;
    let mongoHealth = null;

    if (this.settings.provider.requireMongo) {
      mongoHealth = await this._ensureMongoReadyWithRetry({ ...options, timeoutMs });
    }

    if (this.settings.provider.eagerEngine !== false) {
      const schema = this.schema();
      this.engine();
      if (this.settings.provider.requireCompiledSchema && schema?.compiled !== true) {
        throw providerError(
          'RawNode Editor schema is required to be compiled before readiness.',
          'EDITOR_SCHEMA_NOT_COMPILED',
          { compiled: schema?.compiled ?? null },
        );
      }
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
        if (options.signal?.aborted) throw options.signal.reason || error;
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
    const selected = [
      ['editor.rawmongo', safeResolve(this.app, 'editor.rawmongo', null)],
      ['mongo', safeResolve(this.app, 'mongo', null)],
      ['rawmongo', safeResolve(this.app, 'rawmongo', null)],
      ['Mongo', safeResolve(this.app, 'Mongo', null)],
      ['rawmongo.facade', safeResolve(this.app, 'rawmongo.facade', null)],
      ['mongo.facade', safeResolve(this.app, 'mongo.facade', null)],
    ].find(([, value]) => value != null);
    const mongo = selected?.[1] || null;

    if (!mongo) {
      throw providerError('RawNode Editor requires the Mongo service or RawMongo facade binding.', 'EDITOR_MONGO_BINDING_MISSING');
    }

    if (typeof mongo.ready === 'function') {
      await withTimeout(mongo.ready({ signal: options.signal }), timeoutMs, 'RawNode Editor Mongo readiness', { signal: options.signal });
    } else if (typeof mongo.connect === 'function' && typeof mongo.collection !== 'function') {
      await withTimeout(mongo.connect({ signal: options.signal }), timeoutMs, 'RawNode Editor Mongo connection', { signal: options.signal });
    }

    if (this.settings.provider.reconcileMongoFacade !== false) {
      this._reconcileMongoFacade(mongo);
    }

    let health = null;
    if (typeof mongo.health === 'function') {
      health = await withTimeout(
        Promise.resolve(mongo.health({ ping: true, timeoutMS: timeoutMs, signal: options.signal })),
        timeoutMs,
        'RawNode Editor Mongo health check',
        { signal: options.signal },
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
        mongo.ping({ database: this.settings.database, timeoutMS: timeoutMs, retryReads: false, signal: options.signal }),
        timeoutMs,
        'RawNode Editor Mongo ping',
        { signal: options.signal },
      );
      health = { ok: result?.ok !== 0 && result?.ok !== false, ping: result || null };
      if (!health.ok) throw providerError('RawMongo ping failed.', 'EDITOR_MONGO_HEALTH_FAILED', health);
    } else {
      health = { ok: true, status: 'ready', ping: 'not-exposed' };
    }

    return {
      ...health,
      binding: selected?.[0] || null,
    };
  }

  _reconcileMongoFacade(mongo) {
    try {
      const client = mongo?.client?.() || safeResolve(this.app, 'mongo.client', null) || safeResolve(this.app, 'mongoClient', null);
      const facade = safeResolve(this.app, 'Mongo', null);
      const mongoSettings = safeResolve(this.app, 'mongo.settings', null);
      const database = this.settings.database || mongoSettings?.database || mongo?.settings?.database || null;
      if (!facade) return false;
      facade.setApplication?.(this.app);
      if (client) facade.setClient?.(client, database ? { dbName: database } : undefined);
      if (database) facade.setDbName?.(database);
      return true;
    } catch (error) {
      log(this.logger, 'warn', '[EditorServiceProvider] Could not reconcile the RawMongo facade:', safeError(error));
      return false;
    }
  }

  _healthCacheKey(options, requiredHealthChecks, failOnDegraded) {
    return JSON.stringify({
      requiredHealthChecks: [...requiredHealthChecks].sort(),
      failOnDegraded: failOnDegraded === true,
      phase: options.phase || null,
      background: options.background !== false,
    });
  }

  _dependencyCheck(name) {
    const dependency = this.state.dependencies?.checks?.[name] || null;
    if (!dependency) return { status: 'optional', ok: true, details: null };
    return {
      status: dependency.ok ? 'up' : (dependency.required ? 'down' : 'degraded'),
      ok: dependency.ok || !dependency.required,
      error: dependency.ok ? null : dependency.error || dependency.message || 'Dependency unavailable.',
      details: dependency,
    };
  }

  async _dependencyRuntimeCheck(name, options = {}) {
    const dependency = this.state.dependencies?.checks?.[name] || null;
    const base = this._dependencyCheck(name);
    if (!dependency?.ok || !dependency.binding) return base;

    const target = safeResolve(this.app, dependency.binding, null);
    if (!target || typeof target.health !== 'function') return base;

    const timeoutMs = options.dependencyTimeoutMs ?? this.settings.provider.dependencyTimeoutMs;
    try {
      const result = await withTimeout(
        Promise.resolve(target.health({
          signal: options.signal,
          timeoutMs,
          timeoutMS: timeoutMs,
          source: 'editor-provider',
        })),
        timeoutMs,
        `RawNode Editor ${name} dependency health`,
        { signal: options.signal },
      );
      const ok = result?.ok !== false;
      return {
        status: ok ? 'up' : (dependency.required ? 'down' : 'degraded'),
        ok,
        error: ok ? null : result?.error || `${name} dependency reported unhealthy.`,
        details: { dependency, health: result || null },
      };
    } catch (error) {
      return {
        status: dependency.required ? 'down' : 'degraded',
        ok: false,
        error: error?.message || String(error),
        details: { dependency, error: safeError(error) },
      };
    }
  }

  async _augmentHealth(rawHealth, options = {}) {
    const checks = Object.assign(Object.create(null), rawHealth?.checks || {});
    const drift = this.provider?._checkConfigDrift?.({ throwOnError: false }) || { ok: true, status: 'stable' };
    const dependencies = this.provider?._dependencyReport?.() || this.state.dependencies || null;
    if (dependencies) this.state.dependencies = dependencies;
    const worker = this.settings.outbox.worker ? safeResolve(this.app, 'editor.outbox.worker', null) : null;
    const providerStatus = this.state.status;

    const providerHealthy = [
      PROVIDER_STATES.BOOTING,
      PROVIDER_STATES.READY,
      PROVIDER_STATES.DEGRADED,
    ].includes(providerStatus);
    checks.provider = {
      status: providerHealthy ? 'up' : 'down',
      ok: providerHealthy,
      error: providerHealthy ? null : `Editor provider is ${providerStatus}.`,
      details: { status: providerStatus, generationId: this.state.generationId },
    };
    checks.config = {
      status: drift.ok ? 'up' : (drift.policy === 'error' ? 'down' : 'degraded'),
      ok: drift.ok || drift.policy !== 'error',
      error: drift.ok ? null : drift.message,
      details: drift,
    };
    checks.dependencies = {
      status: dependencies?.ok === false ? 'down' : 'up',
      ok: dependencies?.ok !== false,
      details: dependencies,
    };
    checks.mongo = this.settings.provider.requireMongo
      ? {
          status: this.state.lastMongoHealth?.ok === false ? 'down' : (this.state.lastMongoHealth ? 'up' : 'degraded'),
          ok: this.state.lastMongoHealth?.ok !== false && !!this.state.lastMongoHealth,
          error: this.state.lastMongoHealth?.ok === false ? 'RawMongo health failed.' : null,
          details: this.state.lastMongoHealth || null,
        }
      : { status: 'optional', ok: true, details: { required: false, storage: storagePlan(this.settings) } };
    [checks.events, checks.router, checks.cache, checks.authorization] = await Promise.all([
      this._dependencyRuntimeCheck('events', options),
      this._dependencyRuntimeCheck('router', options),
      this._dependencyRuntimeCheck('cache', options),
      this._dependencyRuntimeCheck('authorization', options),
    ]);
    checks.worker = this.settings.outbox.worker
      ? {
          status: worker?.running === true ? 'up' : (options.background === false ? 'optional' : 'down'),
          ok: worker?.running === true || options.background === false,
          error: worker?.running === true || options.background === false ? null : 'Editor outbox worker is not running.',
          details: worker ? { running: worker.running === true, inflight: worker.inflight === true } : null,
        }
      : { status: 'optional', ok: true, details: { enabled: false } };

    if (this.settings.provider.requireCompiledSchema && checks.schema?.status === 'degraded') {
      checks.schema = {
        ...checks.schema,
        ok: false,
        status: 'down',
        error: 'Editor schema is not compiled.',
      };
    }

    return {
      ...(rawHealth || {}),
      checks,
      checkedAt: rawHealth?.checkedAt || new Date().toISOString(),
    };
  }

  health(options = {}) {
    if (!this.enabled()) return Promise.resolve({ ok: true, status: 'disabled', enabled: false, checkedAt: new Date().toISOString() });
    const timeoutMs = options.timeoutMs ?? this.settings.provider.healthTimeoutMs;
    const requiredHealthChecks = normalizeRequiredHealthChecks([
      ...(options.requiredHealthChecks ?? this.settings.provider.requiredHealthChecks),
      'provider',
    ]);
    const failOnDegraded = options.failOnDegraded ?? this.settings.provider.failOnDegraded;
    const cacheKey = this._healthCacheKey(options, requiredHealthChecks, failOnDegraded);
    const cacheMs = Math.max(0, Number(options.cacheMs ?? this.settings.provider.healthCacheMs) || 0);
    const now = Date.now();

    if (
      options.force !== true &&
      cacheMs > 0 &&
      this._healthCache.key === cacheKey &&
      this._healthCache.value &&
      now - this._healthCache.at <= cacheMs
    ) return Promise.resolve(this._healthCache.value);

    const pending = this._healthPromises.get(cacheKey);
    if (pending && options.force !== true) return pending;

    const run = async () => {
      const realtime = this.settings.realtime.enabled ? safeResolve(this.app, 'editor.realtime', null) : null;
      const rawHealth = await withTimeout(
        this.engine().health({ ...options, realtime }),
        timeoutMs,
        'RawNode Editor health check',
        { signal: options.signal },
      );
      const augmented = await this._augmentHealth(rawHealth, options);
      const health = applyHealthPolicy(augmented, {
        ...this.settings.provider,
        requiredHealthChecks,
        failOnDegraded,
      });
      this.state.lastHealth = health;
      this.state.lastHealthAt = Date.now();
      this.state.lastHealthFailures = healthFailures(health, requiredHealthChecks);
      this._healthCache = { key: cacheKey, at: Date.now(), value: health };
      return health;
    };

    const promise = run().finally(() => {
      if (this._healthPromises.get(cacheKey) === promise) this._healthPromises.delete(cacheKey);
    });
    this._healthPromises.set(cacheKey, promise);
    return promise;
  }

  async healthWithRetry(options = {}) {
    const retries = options.retries ?? this.settings.provider.healthRetries;
    const retryDelayMs = options.retryDelayMs ?? this.settings.provider.healthRetryDelayMs;
    const failOnDegraded = options.failOnDegraded ?? this.settings.provider.failOnDegraded;
    const requiredHealthChecks = normalizeRequiredHealthChecks([
      ...(options.requiredHealthChecks ?? this.settings.provider.requiredHealthChecks),
      'provider',
    ]);
    const attempts = Math.max(1, Number(retries || 0) + 1);
    let health = null;
    let lastError = null;

    for (let attempt = 1; attempt <= attempts; attempt++) {
      try {
        health = await this.health({ ...options, force: true, requiredHealthChecks, failOnDegraded });
      } catch (error) {
        lastError = error;
        if (options.signal?.aborted) throw options.signal.reason || error;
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

      const unacceptable = health?.ok === false || (failOnDegraded === true && health?.status === 'degraded');
      if (!unacceptable) {
        this.state.healthAttempts = attempt;
        return { ...health, provider: { ...(health.provider || {}), attempts: attempt } };
      }

      if (attempt >= attempts) break;
      await delay(retryDelayMs, options.signal);
      if (this.settings.provider.requireMongo) {
        try {
          await this._ensureMongoReady({
            ...options,
            timeoutMs: options.timeoutMs ?? this.settings.provider.healthTimeoutMs,
          });
        } catch (error) {
          lastError = error;
        }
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
      generationId: this.state.generationId,
      registeredAt: this.state.registeredAt,
      infrastructureReadyAt: this.state.infrastructureReadyAt,
      bootedAt: this.state.bootedAt,
      closedAt: this.state.closedAt,
      bootDurationMs: this.state.bootDurationMs,
      closeDurationMs: this.state.closeDurationMs || null,
      settings: publicSettings(this.settings),
      configFingerprint: this.state.configFingerprint || null,
      registeredSourceFingerprint: this.state.registeredSourceFingerprint || null,
      moduleConfigFingerprint: this.state.moduleConfigFingerprint || null,
      configPublication: this.state.configPublication || null,
      configDrift: this.provider?._checkConfigDrift?.({ throwOnError: false }) || null,
      validation: {
        warnings: this.state.warnings.slice(),
        environmentDiagnostics: [...(this.state.environmentDiagnostics || [])],
      },
      storage: storagePlan(this.settings),
      dependencies: this.state.dependencies,
      bindings: Object.fromEntries(PROVIDES.map((key) => [key, safeHas(this.app, key)])),
      schema: schema?.snapshot?.() || null,
      realtime: realtime?.snapshot?.() || null,
      outboxWorker: worker ? { running: worker.running === true, inflight: worker.inflight === true } : null,
      metrics: safeResolve(this.app, 'editor.metrics', null)?.snapshot?.() || null,
      startup: this.startup(),
      liveness: this.liveness(),
      lastHealth: this.state.lastHealth,
      lastPreflightHealth: this.state.lastPreflightHealth || null,
      lastHealthFailures: this.state.lastHealthFailures || [],
      lastMongoHealth: this.state.lastMongoHealth || null,
      rawMongoRuntime: this.state.rawMongoRuntime || Editor.rawMongoRuntimeDiagnostics?.() || null,
      healthAttempts: this.state.healthAttempts || 0,
      mongoReadyAttempts: this.state.mongoReadyAttempts || 0,
      rollback: this.state.rollback || null,
      lastError: this.state.lastError || null,
      transitions: [...(this.state.transitions || [])],
      invocation: currentInvocationContext(this.app) || null,
      node: {
        id: this.settings.provider.nodeId,
        pid: process.pid,
        version: process.version,
      },
    };
  }

  async inspect(options = {}) {
    return {
      startup: this.startup(),
      liveness: this.liveness(),
      health: await this.healthWithRetry(options),
      diagnostics: this.diagnostics(),
      prometheus: options.prometheus === true ? this.prometheus() : undefined,
    };
  }
}

/* -------------------------------------------------------------------------- */
/* Provider-aware console commands                                             */
/* -------------------------------------------------------------------------- */

function commandOptions(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return Object.create(null);
  return value;
}

export class EditorProviderDoctorCommand {
  constructor(app) {
    this.app = app;
    this.name = 'editor:provider:doctor';
    this.signature = 'editor:provider:doctor {--retries=0} {--prometheus}';
    this.description = 'Run provider-aware Editor configuration, dependency, startup, readiness, liveness, and runtime diagnostics.';
  }

  async handle(input = {}) {
    const options = commandOptions(input);
    const runtime = safeResolve(this.app, 'editor.runtime', null);
    if (!runtime) throw providerError('RawNode Editor runtime is unavailable.', 'EDITOR_RUNTIME_UNAVAILABLE');
    const inspect = await runtime.inspect({
      retries: parseInteger(options.retries, 0, { min: 0, max: 20 }),
      cacheMs: 0,
      force: true,
      prometheus: options.prometheus === true || options.prometheus === 'true',
    });
    return Object.freeze({
      ok: inspect.startup?.ok !== false && inspect.liveness?.ok !== false && inspect.health?.ok !== false,
      ...inspect,
      capabilities: safeResolve(this.app, 'editor.capabilities', () => null)?.() || null,
    });
  }
}

export class EditorProviderHealthCommand {
  constructor(app) {
    this.app = app;
    this.name = 'editor:provider:health';
    this.signature = 'editor:provider:health {--retries=0} {--full}';
    this.description = 'Report Editor startup, readiness, and liveness using deployment-safe health contracts.';
  }

  async handle(input = {}) {
    const options = commandOptions(input);
    const runtime = safeResolve(this.app, 'editor.runtime', null);
    if (!runtime) throw providerError('RawNode Editor runtime is unavailable.', 'EDITOR_RUNTIME_UNAVAILABLE');
    const startup = runtime.startup();
    const liveness = runtime.liveness();
    const readiness = await runtime.readiness({
      retries: parseInteger(options.retries, 0, { min: 0, max: 20 }),
      cacheMs: 0,
      force: true,
    });
    const output = {
      ok: startup.ok !== false && liveness.ok !== false && readiness.ok !== false,
      startup,
      readiness,
      liveness,
    };
    if (options.full === true || options.full === 'true') output.diagnostics = runtime.diagnostics();
    return Object.freeze(output);
  }
}

export class EditorProviderConfigCommand {
  constructor(app) {
    this.app = app;
    this.name = 'editor:provider:config';
    this.signature = 'editor:provider:config {--dependencies}';
    this.description = 'Show the normalized, redacted Editor provider configuration, storage plan, drift status, and optional dependency report.';
  }

  async handle(input = {}) {
    const options = commandOptions(input);
    const provider = safeResolve(this.app, 'editor.provider', null);
    if (!provider) throw providerError('RawNode Editor provider is unavailable.', 'EDITOR_PROVIDER_UNAVAILABLE');
    const output = {
      ok: provider._validation?.ok !== false,
      settings: publicSettings(provider._settings),
      fingerprint: provider._configFingerprint,
      drift: provider._checkConfigDrift({ throwOnError: false, log: false }),
      validation: {
        warnings: [...(provider._validation?.warnings || [])],
        environmentDiagnostics: [...(provider._validation?.environmentDiagnostics || [])],
      },
      capabilities: provider.capabilities(),
    };
    if (options.dependencies === true || options.dependencies === 'true') {
      output.dependencies = provider._dependencyReport();
    }
    return Object.freeze(output);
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
    this._configService = null;
    this._configFingerprint = null;
    this._bootPromise = null;
    this._closingPromise = null;
    this._rollbackPromise = null;
    this._globalEditor = null;
    this._state = {
      status: PROVIDER_STATES.NEW,
      generationId: randomUUID(),
      registeredAt: null,
      bootedAt: null,
      closedAt: null,
      booted: false,
      bootDurationMs: null,
      closeDurationMs: null,
      warnings: [],
      environmentDiagnostics: [],
      dependencies: null,
      lastHealth: null,
      lastHealthAt: null,
      lastPreflightHealth: null,
      moduleBootStarted: false,
      moduleBootCompleted: false,
      moduleTeardownCompleted: false,
      infrastructureReadyAt: null,
      lastMongoHealth: null,
      rawMongoRuntime: null,
      lastHealthFailures: [],
      healthAttempts: 0,
      mongoReadyAttempts: 0,
      healthInvalidatedAt: null,
      healthInvalidationReason: null,
      configFingerprint: null,
      registeredSourceFingerprint: null,
      moduleConfigFingerprint: null,
      configPublication: null,
      configDrift: null,
      rollback: null,
      lastError: null,
      transitions: [],
    };
  }

  _transition(next, metadata = {}) {
    const current = this._state.status;
    if (current === next) return next;
    const allowed = ALLOWED_STATE_TRANSITIONS[current];
    if (!allowed?.has(next)) {
      throw providerError(
        `Illegal RawNode Editor provider state transition '${current}' -> '${next}'.`,
        'EDITOR_PROVIDER_STATE_TRANSITION_INVALID',
        { current, next, metadata },
      );
    }
    const transition = Object.freeze({
      from: current,
      to: next,
      at: new Date().toISOString(),
      ...metadata,
    });
    this._state.status = next;
    this._state.transitions.push(transition);
    if (this._state.transitions.length > 64) {
      this._state.transitions.splice(0, this._state.transitions.length - 64);
    }
    return next;
  }

  register() {
    if ([PROVIDER_STATES.REGISTERED, PROVIDER_STATES.DISABLED].includes(this._state.status)) return this;
    if (this._state.status !== PROVIDER_STATES.NEW) {
      throw providerError(
        `RawNode Editor provider cannot register from state '${this._state.status}'.`,
        'EDITOR_PROVIDER_REGISTER_STATE_INVALID',
        { status: this._state.status },
      );
    }

    this._transition(PROVIDER_STATES.REGISTERING);
    const app = this.app;
    const logger = resolveLogger(app);

    try {
      this._configService = safeResolve(app, 'config', app?.config || null);
      const registeredSource = configGet(this._configService, 'editor', null);
      this._registeredSourceFingerprint = registeredSource ? configFingerprint(registeredSource) : null;
      const validation = normalizeEditorProviderSettings(this._configService);
      this._validation = validation;

      if (!validation.ok || !validation.config) {
        throw providerError(
          `Invalid RawNode Editor configuration: ${validation.errors.map((item) => item.message).join('; ')}`,
          'EDITOR_CONFIG_INVALID',
          {
            errors: validation.errors,
            warnings: validation.warnings,
            environmentDiagnostics: validation.environmentDiagnostics || [],
          },
        );
      }

      this._settings = validation.config;
      this._configFingerprint = validation.fingerprint || configFingerprint(this._settings);
      this._state.registeredAt = Date.now();
      this._state.warnings = validation.warnings.slice();
      this._state.environmentDiagnostics = [...(validation.environmentDiagnostics || [])];
      this._state.configFingerprint = this._configFingerprint;
      this._state.registeredSourceFingerprint = this._registeredSourceFingerprint;

      const publication = publishEditorConfig(this._configService, this._settings);
      this._state.configPublication = publication;
      if (!publication.ok) {
        this._state.warnings.push({
          code: 'EDITOR_CONFIG_PUBLICATION_FAILED',
          message: 'The normalized Editor configuration could not be republished to the framework configuration service; explicit module-provider injection remains authoritative.',
          details: publication,
        });
        log(logger, 'warn', '[EditorServiceProvider] Normalized Editor config publication failed; using explicit module injection.', publication);
      }

      // Registration must remain side-effect free. RawMongo injection only
      // shares the already-bound facade; it does not connect or start workers.
      this._state.rawMongoRuntime = this._configureRawMongoRuntime({ strict: false, passive: true });

      if (typeof Editor.EditorServiceProvider !== 'function') {
        throw providerError(
          'The canonical RawNode Editor module provider is unavailable.',
          'EDITOR_MODULE_PROVIDER_MISSING',
        );
      }
      this._moduleProvider = new Editor.EditorServiceProvider(app, {
        config: this._settings,
        prevalidated: true,
        source: 'foundation',
      });
      this._moduleProvider.register();

      const moduleConfig = safeResolve(app, 'editor.config', null);
      const moduleConfigFingerprint = moduleConfig ? configFingerprint(moduleConfig) : null;
      this._state.moduleConfigFingerprint = moduleConfigFingerprint;
      if (moduleConfigFingerprint !== this._configFingerprint) {
        throw providerError(
          'The Editor module provider did not adopt the normalized Foundation configuration.',
          'EDITOR_MODULE_CONFIG_DIVERGENCE',
          {
            expectedFingerprint: this._configFingerprint,
            moduleFingerprint: moduleConfigFingerprint,
            publication,
            hint: 'Update src/editor/src/editor/EditorServiceProvider.js to accept the explicit { config, prevalidated } constructor options.',
          },
        );
      }

      this._applyConfiguredBindings();

      this._runtime = new RawNodeEditorManager(app, logger, this._settings, this._state, this);
      bindInstance(app, 'editor.provider', this);
      bindInstance(app, 'editor.runtime', this._runtime);
      bindInstance(app, 'editor.settings', publicSettings(this._settings));
      bindInstance(app, 'editor.config.fingerprint', this._configFingerprint);
      bindInstance(app, 'editor.actions', Editor.EDITOR_ACTIONS);
      bindInstance(app, 'editor.errors', this._editorErrors());

      bindSingleton(app, 'editor.ready', () => (options = {}) => this._runtime.ready(options));
      bindSingleton(app, 'editor.startup', () => () => this._runtime.startup());
      bindSingleton(app, 'editor.readiness', () => (options = {}) => this._runtime.readiness(options));
      bindSingleton(app, 'editor.liveness', () => () => this._runtime.liveness());
      bindSingleton(app, 'editor.health', () => (options = {}) => this._runtime.readiness(options));
      bindSingleton(app, 'editor.inspect', () => (options = {}) => this._runtime.inspect(options));
      bindSingleton(app, 'editor.diagnostics', () => () => this._runtime.diagnostics());
      bindSingleton(app, 'editor.capabilities', () => (options = {}) => this.capabilities(options));
      bindSingleton(app, 'editor.dependencies', () => (options = {}) => this._dependencyReport(options));
      bindSingleton(app, 'editor.boot.report', () => () => this.bootReport());
      bindSingleton(app, 'editor.metrics.snapshot', () => () => this._runtime.metrics());
      bindSingleton(app, 'editor.prometheus', () => () => this._runtime.prometheus());

      this._bindPrimitives();
      this._bindAliases();
      this._bindHelpers();
      this._bindConsoleCommands();

      tag(app, 'editor.runtime', 'editor', 'runtime', 'content');
      tag(app, 'editor.startup', 'editor', 'health', 'startup');
      tag(app, 'editor.readiness', 'editor', 'health', 'readiness');
      tag(app, 'editor.liveness', 'editor', 'health', 'liveness');
      tag(app, 'editor.health', 'editor', 'health', 'observability');
      tag(app, 'editor.diagnostics', 'editor', 'diagnostics', 'observability');
      tag(app, 'editor.prometheus', 'editor', 'metrics', 'observability');

      for (const warning of validation.warnings) {
        log(logger, 'warn', `[EditorServiceProvider] ${warning.code}: ${warning.message}`);
      }

      this._transition(
        this._settings.enabled === false ? PROVIDER_STATES.DISABLED : PROVIDER_STATES.REGISTERED,
        { profile: this._settings.profile },
      );
      return this;
    } catch (error) {
      this._state.lastError = safeError(error);
      if (this._state.status === PROVIDER_STATES.REGISTERING) {
        this._transition(PROVIDER_STATES.FAILED, { phase: 'register', code: error?.code || null });
      }
      throw error;
    }
  }

  _configureRawMongoRuntime(options = {}) {
    const diagnostics = () => Editor.rawMongoRuntimeDiagnostics?.() || {
      available: Editor.rawMongoAvailable?.() === true,
      source: null,
      configuredAt: null,
      automaticImportError: safeError(Editor.rawMongoLoadError?.()),
    };
    const plan = this._settings ? storagePlan(this._settings) : { requiresRawMongo: true };

    if (this._settings?.enabled === false || !plan.requiresRawMongo) {
      return Object.freeze({
        ...diagnostics(),
        required: false,
        skipped: true,
        reason: this._settings?.enabled === false ? 'editor-disabled' : 'custom-persistence',
        storage: plan,
      });
    }

    const candidateNames = options.passive === true
      ? ['editor.rawmongo', 'rawmongo.facade', 'mongo.facade', 'Mongo']
      : ['editor.rawmongo', 'rawmongo.facade', 'mongo.facade', 'Mongo', 'rawmongo', 'mongo'];
    const candidates = candidateNames
      .map((binding) => [binding, safeResolve(this.app, binding, null)])
      .filter(([, value]) => value != null);
    const failures = [];

    if (typeof Editor.configureRawMongoRuntime === 'function') {
      for (const [binding, candidate] of candidates) {
        try {
          Editor.configureRawMongoRuntime(candidate, {
            source: `container:${binding}`,
            replace: true,
          });
          const result = diagnostics();
          if (result.available) {
            return Object.freeze({ ...result, required: true, binding, storage: plan });
          }
        } catch (error) {
          failures.push({ binding, error: safeError(error) });
        }
      }
    }

    const result = diagnostics();
    if (result.available) {
      return Object.freeze({ ...result, required: true, binding: result.source || '#rawmongo', storage: plan });
    }

    if (options.strict === true) {
      const automaticImportError = Editor.rawMongoLoadError?.();
      throw providerError(
        'RawNode Editor cannot resolve a RawMongo facade for its active default repositories.',
        'EDITOR_RAWMONGO_RUNTIME_BINDING_MISSING',
        {
          checkedBindings: candidates.map(([name]) => name),
          failures,
          automaticImportError: safeError(automaticImportError),
          runtime: result,
          storage: plan,
        },
        automaticImportError || undefined,
      );
    }

    return Object.freeze({
      ...result,
      required: true,
      binding: null,
      storage: plan,
      failures,
    });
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
          if (isThenable(value)) {
            throw providerError(
              `Editor binding source '${source}' resolved asynchronously, but '${target}' is required synchronously.`,
              'EDITOR_BINDING_ASYNC_UNSUPPORTED',
              { target, source },
            );
          }
          return value;
        });
        continue;
      }

      if (typeof source === 'function') {
        bindSingleton(this.app, target, () => {
          const value = looksLikeClass(source)
            ? new source(this.app, this._settings)
            : source(this.app, this._settings);
          if (value === undefined) {
            throw providerError(
              `Editor binding factory '${name}' returned undefined.`,
              'EDITOR_BINDING_FACTORY_EMPTY',
              { target, name },
            );
          }
          if (isThenable(value)) {
            throw providerError(
              `Editor binding factory '${name}' returned a Promise, but '${target}' is a synchronous engine dependency.`,
              'EDITOR_BINDING_ASYNC_UNSUPPORTED',
              { target, name },
            );
          }
          return value;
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
    alias(this.app, 'editor.health.readiness', 'editor.readiness');
    alias(this.app, 'editor.health.liveness', 'editor.liveness');
    alias(this.app, 'editor.health.startup', 'editor.startup');
  }

  _bindHelpers() {
    const app = this.app;
    const runtime = this._runtime;

    // The module provider installs app.editor(documentId?, context?). Preserve it.
    if (typeof app.editorRuntime !== 'function') app.editorRuntime = () => runtime;
    if (typeof app.editorReady !== 'function') app.editorReady = (options = {}) => runtime.ready(options);
    if (typeof app.editorStartup !== 'function') app.editorStartup = () => runtime.startup();
    if (typeof app.editorReadiness !== 'function') app.editorReadiness = (options = {}) => runtime.readiness(options);
    if (typeof app.editorLiveness !== 'function') app.editorLiveness = () => runtime.liveness();
    if (typeof app.editorHealth !== 'function') app.editorHealth = (options = {}) => runtime.readiness(options);
    if (typeof app.editorInspect !== 'function') app.editorInspect = (options = {}) => runtime.inspect(options);
    if (typeof app.editorDiagnostics !== 'function') app.editorDiagnostics = () => runtime.diagnostics();
    if (typeof app.editorCapabilities !== 'function') app.editorCapabilities = (options = {}) => this.capabilities(options);
    if (typeof app.editorMetrics !== 'function') app.editorMetrics = () => runtime.metrics();
    if (typeof app.editorPrometheus !== 'function') app.editorPrometheus = () => runtime.prometheus();
  }

  _bindConsoleCommands() {
    const commands = [
      ['command.editor.providerDoctor', EditorProviderDoctorCommand],
      ['command.editor.providerHealth', EditorProviderHealthCommand],
      ['command.editor.providerConfig', EditorProviderConfigCommand],
    ];
    for (const [key, CommandClass] of commands) {
      bindIfMissing(this.app, key, () => new CommandClass(this.app));
      tag(this.app, key, 'console.command', 'command', 'editor.command', 'editor.provider.command');
    }
  }

  _probeDependency(name, candidates, predicate, required, message) {
    const attempts = [];
    let selected = null;
    let value = null;

    for (const key of candidates) {
      if (!safeHas(this.app, key)) continue;
      try {
        const candidate = safeResolve(this.app, key, undefined);
        if (candidate === undefined || candidate === null) {
          attempts.push({ binding: key, ok: false, reason: 'empty' });
          continue;
        }
        if (isThenable(candidate)) {
          attempts.push({ binding: key, ok: false, reason: 'async-binding' });
          continue;
        }
        const capable = predicate(candidate);
        attempts.push({ binding: key, ok: capable });
        if (capable) {
          selected = key;
          value = candidate;
          break;
        }
      } catch (error) {
        attempts.push({ binding: key, ok: false, error: safeError(error) });
      }
    }

    const ok = selected !== null;
    return Object.freeze({
      name,
      ok,
      required: required === true,
      binding: selected,
      message: ok ? null : message,
      error: ok ? null : message,
      attempts,
      valueType: value?.constructor?.name || typeof value,
    });
  }

  _dependencyReport() {
    const settings = this._settings;
    const hasAnyMethod = (value, methods) => methods.some((method) => typeof value?.[method] === 'function');
    const checks = Object.create(null);

    checks.mongo = this._probeDependency(
      'mongo',
      ['editor.rawmongo', 'mongo', 'rawmongo', 'Mongo', 'rawmongo.facade', 'mongo.facade'],
      (value) => hasAnyMethod(value, ['ready', 'connect', 'health', 'ping', 'collection']),
      settings.provider.requireMongo,
      'RawNode Editor requires Mongo/RawMongo, but no capable Mongo service or facade is bound.',
    );
    checks.events = this._probeDependency(
      'events',
      ['events', 'event.bus', 'event.dispatcher'],
      (value) => hasAnyMethod(value, ['dispatchAsync', 'dispatchDeferred', 'dispatch', 'emit']),
      settings.provider.requireEvents,
      'RawNode Editor requires a capable application event bus.',
    );
    checks.router = this._probeDependency(
      'router',
      ['router', 'routes.http', 'http.router'],
      (value) => hasAnyMethod(value, ['get', 'post', 'route']),
      settings.provider.requireRouter && settings.routes.enabled,
      'Editor HTTP routes are enabled, but no capable HTTP router is bound.',
    );
    checks.realtime = this._probeDependency(
      'realtime',
      ['ws', 'websocket', 'io', 'ws.server', 'websocket.server'],
      (value) => hasAnyMethod(value, ['on', 'of', 'namespace', 'attach']),
      settings.provider.requireRealtime && settings.realtime.enabled,
      'Editor realtime is mandatory, but no capable WebSocket service is bound.',
    );
    checks.cache = this._probeDependency(
      'cache',
      ['cache', 'cache.manager', 'cache.store'],
      (value) => hasAnyMethod(value, ['get', 'set', 'remember']),
      settings.provider.requireCache && settings.cache.enabled,
      'Editor cache is mandatory, but no capable cache service is bound.',
    );
    checks.authorization = this._probeDependency(
      'authorization',
      ['editor.policy', 'access', 'auth.gate', 'gate', 'auth'],
      (value) => typeof value === 'function' || hasAnyMethod(value, ['authorize', 'allows', 'can', 'gate']),
      settings.provider.requireAuthorizationIntegration,
      'Editor authorization is strict, but no policy, access manager, gate, or auth service is bound.',
    );

    const errors = [];
    const warnings = [];
    for (const check of Object.values(checks)) {
      if (check.ok) continue;
      const entry = { code: `EDITOR_${check.name.toUpperCase()}_BINDING_MISSING`, message: check.message, dependency: check.name, details: check };
      if (check.required) errors.push(entry);
      else {
        const enabled = (
          (check.name === 'router' && settings.routes.enabled) ||
          (check.name === 'realtime' && settings.realtime.enabled) ||
          (check.name === 'cache' && settings.cache.enabled)
        );
        if (enabled) warnings.push({ ...entry, code: `EDITOR_${check.name.toUpperCase()}_DEGRADED` });
      }
    }

    return Object.freeze({
      ok: errors.length === 0,
      available: Object.freeze(Object.fromEntries(Object.entries(checks).map(([name, check]) => [name, check.ok]))),
      checks: Object.freeze(checks),
      errors: Object.freeze(errors),
      warnings: Object.freeze(warnings),
      checkedAt: new Date().toISOString(),
    });
  }

  capabilities() {
    const dependencies = this._state.dependencies || this._dependencyReport();
    return Object.freeze({
      enabled: this._settings?.enabled !== false,
      profile: this._settings?.profile || null,
      storage: this._settings ? storagePlan(this._settings) : null,
      rawMongoRuntime: this._state.rawMongoRuntime || null,
      routes: {
        configured: this._settings?.routes?.enabled === true,
        available: dependencies.available?.router === true,
        registered: this._moduleProvider?._routesRegistered === true,
      },
      realtime: {
        configured: this._settings?.realtime?.enabled === true,
        available: dependencies.available?.realtime === true,
        attached: safeResolve(this.app, 'editor.realtime', null)?.attached === true,
      },
      cache: {
        configured: this._settings?.cache?.enabled === true,
        available: dependencies.available?.cache === true,
      },
      authorization: {
        required: this._settings?.provider?.requireAuthorizationIntegration === true,
        available: dependencies.available?.authorization === true,
      },
      outboxWorker: {
        configured: this._settings?.outbox?.worker === true,
        running: safeResolve(this.app, 'editor.outbox.worker', null)?.running === true,
      },
      invocation: currentInvocationContext(this.app) || null,
    });
  }

  _checkConfigDrift(options = {}) {
    const policy = String(this._settings?.provider?.configDriftPolicy || 'warn').toLowerCase();
    const current = configGet(this._configService, 'editor', null);
    const rawFingerprint = current ? configFingerprint(current) : null;

    // Compare the effective, normalized configuration rather than the raw file
    // subtree. RawNode Config may be immutable in production, and environment
    // overrides are intentionally applied by this provider rather than written
    // back into that immutable snapshot. A raw hash comparison therefore turns
    // a healthy startup into a false-positive drift failure.
    const validation = normalizeEditorProviderSettings(this._configService);
    const currentFingerprint = validation.ok && validation.config
      ? (validation.fingerprint || configFingerprint(validation.config))
      : null;
    const ok = validation.ok === true && currentFingerprint === this._configFingerprint;
    const message = ok
      ? null
      : (validation.ok === false
        ? 'The current editor configuration is invalid after provider registration.'
        : 'The effective editor configuration changed after provider registration.');
    const result = Object.freeze({
      ok,
      status: ok ? 'stable' : (validation.ok === false ? 'invalid' : 'drifted'),
      policy,
      registeredFingerprint: this._configFingerprint,
      currentFingerprint,
      registeredSourceFingerprint: this._registeredSourceFingerprint || null,
      rawFingerprint,
      rawSourceChanged: rawFingerprint !== (this._registeredSourceFingerprint || null),
      publication: this._state.configPublication || null,
      validation: Object.freeze({
        ok: validation.ok === true,
        errors: Object.freeze([...(validation.errors || [])]),
        warnings: Object.freeze([...(validation.warnings || [])]),
      }),
      message,
      checkedAt: new Date().toISOString(),
    });
    this._state.configDrift = result;

    if (!ok && options.throwOnError !== false && policy === 'error') {
      throw providerError(result.message, 'EDITOR_CONFIG_DRIFT_DETECTED', result);
    }
    if (!ok && policy === 'warn' && options.log !== false) {
      log(resolveLogger(this.app), 'warn', '[EditorServiceProvider] EDITOR_CONFIG_DRIFT_DETECTED:', result);
    }
    return result;
  }

  bootReport() {
    return Object.freeze({
      status: this._state.status,
      generationId: this._state.generationId,
      registeredAt: this._state.registeredAt,
      infrastructureReadyAt: this._state.infrastructureReadyAt,
      bootedAt: this._state.bootedAt,
      bootDurationMs: this._state.bootDurationMs,
      profile: this._settings?.profile || null,
      startBackground: this._state.startBackground ?? null,
      configPublication: this._state.configPublication || null,
      configDrift: this._state.configDrift || null,
      dependencies: this._state.dependencies,
      preflightHealth: this._state.lastPreflightHealth,
      health: this._state.lastHealth,
      rollback: this._state.rollback,
      lastError: this._state.lastError,
    });
  }

  boot(context = {}) {
    if (this._state.status === PROVIDER_STATES.DISABLED) return Promise.resolve(this.bootReport());
    if ([PROVIDER_STATES.READY, PROVIDER_STATES.DEGRADED].includes(this._state.status)) {
      return Promise.resolve(this.bootReport());
    }
    if (this._bootPromise) return this._bootPromise;
    if (this._state.status === PROVIDER_STATES.FAILED) {
      const error = providerError(
        'RawNode Editor provider previously failed to boot and cannot safely reuse closed singleton dependencies. Restart the application after correcting the failure.',
        'EDITOR_PROVIDER_RESTART_REQUIRED',
        { lastError: this._state.lastError },
      );
      return this._settings?.provider?.failFast ? Promise.reject(error) : Promise.resolve(this.bootReport());
    }
    if (this._state.status !== PROVIDER_STATES.REGISTERED) {
      return Promise.reject(providerError(
        `RawNode Editor provider cannot boot from state '${this._state.status}'.`,
        'EDITOR_PROVIDER_BOOT_STATE_INVALID',
        { status: this._state.status },
      ));
    }

    this._bootPromise = this._boot(context).finally(() => {
      this._bootPromise = null;
    });
    return this._bootPromise;
  }

  async _boot(context = {}) {
    const startBackground = context.startBackground ?? allowsBackgroundAutoStart(this.app);
    const logger = resolveLogger(this.app);
    const events = resolveEvents(this.app);
    const started = performance.now();
    const settings = this._settings;
    const bootScope = createAbortScope(
      context.signal || null,
      settings.provider.bootTimeoutMs,
      'RawNode Editor provider boot',
    );
    const signal = bootScope.signal;
    this._state.startBackground = startBackground;
    this._transition(PROVIDER_STATES.BOOTING, { startBackground });

    try {
      await dispatchLifecycle(events, 'editor:provider:booting', {
        settings: publicSettings(settings),
        generationId: this._state.generationId,
        startBackground,
      }, logger);

      if (signal.aborted) throw signal.reason;
      this._checkConfigDrift({ throwOnError: true });
      this._state.rawMongoRuntime = this._configureRawMongoRuntime({ strict: settings.provider.requireMongo });

      const dependencies = this._dependencyReport();
      this._state.dependencies = dependencies;
      for (const warning of dependencies.warnings) {
        log(logger, 'warn', `[EditorServiceProvider] ${warning.code}: ${warning.message}`);
      }
      if (!dependencies.ok) {
        throw providerError(
          `RawNode Editor dependency validation failed: ${dependencies.errors.map((item) => item.message).join('; ')}`,
          'EDITOR_DEPENDENCY_VALIDATION_FAILED',
          dependencies,
        );
      }

      const prepared = await this._runtime.prepare({
        timeoutMs: settings.provider.healthTimeoutMs,
        signal,
      });

      let preflightHealth = prepared;
      if (settings.provider.healthCheckOnBoot) {
        const preflightChecks = settings.provider.requiredHealthChecks
          .filter((name) => !BACKGROUND_HEALTH_CHECKS.has(name));
        preflightHealth = await this._runtime.healthWithRetry({
          timeoutMs: settings.provider.healthTimeoutMs,
          retries: settings.provider.healthRetries,
          retryDelayMs: settings.provider.healthRetryDelayMs,
          requiredHealthChecks: preflightChecks,
          failOnDegraded: false,
          phase: 'preflight',
          background: false,
          signal,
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
      await withTimeout(
        this._moduleProvider.boot({ ...context, signal, startBackground }),
        settings.provider.bootTimeoutMs,
        'RawNode Editor module boot',
        { signal },
      );
      this._state.moduleBootCompleted = true;
      this._runtime.invalidateHealth('module-booted');

      const activeHealthChecks = startBackground
        ? settings.provider.requiredHealthChecks
        : settings.provider.requiredHealthChecks.filter((name) => !BACKGROUND_HEALTH_CHECKS.has(name));

      const health = settings.provider.healthCheckOnBoot
        ? await this._runtime.healthWithRetry({
            timeoutMs: settings.provider.healthTimeoutMs,
            retries: settings.provider.healthRetries,
            retryDelayMs: settings.provider.healthRetryDelayMs,
            requiredHealthChecks: activeHealthChecks,
            failOnDegraded: settings.provider.failOnDegraded,
            phase: 'post-boot',
            background: startBackground,
            signal,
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

      this._state.booted = true;
      this._state.bootedAt = Date.now();
      this._state.bootDurationMs = Number((performance.now() - started).toFixed(3));
      this._state.lastHealth = health || null;
      this._state.lastHealthAt = health ? Date.now() : null;
      this._state.lastError = null;
      this._transition(health?.status === 'degraded' ? PROVIDER_STATES.DEGRADED : PROVIDER_STATES.READY, {
        durationMs: this._state.bootDurationMs,
      });

      if (settings.provider.exposeGlobal && globalThis.editor === undefined) {
        this._globalEditor = (...args) => this.app.editor(...args);
        globalThis.editor = this._globalEditor;
      }

      const metrics = safeResolve(this.app, 'editor.metrics', null);
      metrics?.inc?.('provider_boot_total', { result: 'ok', profile: settings.profile });
      metrics?.observe?.('provider_boot_duration_seconds', this._state.bootDurationMs / 1_000, { profile: settings.profile });

      if (settings.provider.bootSummary) {
        log(logger, 'info', '[EditorServiceProvider] ready', {
          status: this._state.status,
          profile: settings.profile,
          schemaVersion: settings.schema.version,
          atomic: settings.persistence.atomic,
          routes: settings.routes.enabled ? settings.routes.prefix : false,
          realtime: startBackground && settings.realtime.enabled,
          outboxWorker: startBackground && settings.outbox.worker,
          tenancy: settings.security.tenancy.enabled
            ? (settings.security.tenancy.required ? 'required' : 'optional')
            : 'off',
          storage: storagePlan(settings),
          nodeId: settings.provider.nodeId,
          generationId: this._state.generationId,
          durationMs: this._state.bootDurationMs,
        });
      }

      await dispatchLifecycle(events, 'editor:provider:ready', {
        settings: publicSettings(settings),
        health,
        durationMs: this._state.bootDurationMs,
        generationId: this._state.generationId,
      }, logger);
      return this.bootReport();
    } catch (error) {
      this._state.bootDurationMs = Number((performance.now() - started).toFixed(3));
      this._state.lastError = safeError(error);
      log(logger, 'error', '[EditorServiceProvider] Editor boot failed.', safeError(error));
      if (settings.provider.logHealthDetails !== false && error?.code !== 'EDITOR_HEALTH_CHECK_FAILED') {
        directProviderWrite('error', '[EditorServiceProvider] Editor boot failed.', safeError(error), error?.details || null);
      }

      if (settings.provider.rollbackOnBootFailure !== false) {
        await this._rollbackBoot(error);
      } else if (this._state.status === PROVIDER_STATES.BOOTING) {
        this._transition(PROVIDER_STATES.FAILED, { phase: 'boot', code: error?.code || null });
      }

      const metrics = safeResolve(this.app, 'editor.metrics', null);
      metrics?.inc?.('provider_boot_total', { result: 'error', profile: settings.profile, code: error?.code || 'unknown' });

      await dispatchLifecycle(events, 'editor:provider:failed', {
        settings: publicSettings(settings),
        error: safeError(error),
        durationMs: this._state.bootDurationMs,
        rollback: this._state.rollback,
        generationId: this._state.generationId,
      }, logger);

      if (settings.provider.failFast) throw error;
      return this.bootReport();
    } finally {
      bootScope.dispose();
    }
  }

  async _rollbackBoot(error) {
    if (this._rollbackPromise) return this._rollbackPromise;
    this._rollbackPromise = (async () => {
      const started = performance.now();
      const errors = [];
      if (this._state.status === PROVIDER_STATES.BOOTING || this._state.status === PROVIDER_STATES.FAILED) {
        this._transition(PROVIDER_STATES.ROLLING_BACK, { code: error?.code || null });
      }

      if (this._state.moduleBootStarted) {
        try {
          await withTimeout(
            this._moduleProvider?.teardown?.(),
            this._settings.provider.shutdownTimeoutMs,
            'RawNode Editor boot rollback',
          );
          this._state.moduleTeardownCompleted = true;
        } catch (rollbackError) {
          errors.push(safeError(rollbackError));
        }
      }

      if (this._globalEditor && globalThis.editor === this._globalEditor) delete globalThis.editor;
      this._globalEditor = null;
      this._state.booted = false;
      this._state.moduleBootCompleted = false;
      this._state.rollback = Object.freeze({
        ok: errors.length === 0,
        errors,
        durationMs: Number((performance.now() - started).toFixed(3)),
        cause: safeError(error),
        completedAt: new Date().toISOString(),
      });
      if (this._state.status === PROVIDER_STATES.ROLLING_BACK) {
        this._transition(PROVIDER_STATES.FAILED, { rollbackOk: errors.length === 0 });
      }
      return this._state.rollback;
    })();
    return this._rollbackPromise;
  }

  teardown() {
    return this._close();
  }

  close() {
    return this._close();
  }

  shutdown() {
    return this._close();
  }

  _close() {
    if (this._closingPromise) return this._closingPromise;

    this._closingPromise = (async () => {
      const logger = resolveLogger(this.app);
      const events = resolveEvents(this.app);
      const settings = this._settings;
      const started = performance.now();
      const errors = [];

      if (!settings) {
        if ([PROVIDER_STATES.NEW, PROVIDER_STATES.FAILED].includes(this._state.status)) {
          this._transition(PROVIDER_STATES.CLOSED);
        }
        return { ok: true, status: this._state.status, errors };
      }
      if (this._state.status === PROVIDER_STATES.CLOSED) return { ok: true, status: 'closed', errors };

      if (this._bootPromise) {
        try { await this._bootPromise; } catch {}
      }

      if (this._state.status !== PROVIDER_STATES.CLOSING) {
        this._transition(PROVIDER_STATES.CLOSING);
      }
      await dispatchLifecycle(events, 'editor:provider:tearing-down', {
        settings: publicSettings(settings),
        generationId: this._state.generationId,
      }, logger);

      if (!this._state.moduleTeardownCompleted) {
        try {
          await withTimeout(
            this._moduleProvider?.teardown?.(),
            settings.provider.shutdownTimeoutMs,
            'RawNode Editor shutdown',
          );
          this._state.moduleTeardownCompleted = true;
        } catch (error) {
          errors.push(safeError(error));
          log(logger, 'warn', '[EditorServiceProvider] Editor module shutdown failed:', error?.message || error);
        }
      }

      try {
        if (this._globalEditor && globalThis.editor === this._globalEditor) delete globalThis.editor;
      } catch (error) {
        errors.push(safeError(error));
      }
      this._globalEditor = null;
      this._state.booted = false;
      this._state.closedAt = Date.now();
      this._state.closeDurationMs = Number((performance.now() - started).toFixed(3));

      this._transition(errors.length ? PROVIDER_STATES.CLOSE_FAILED : PROVIDER_STATES.CLOSED, {
        durationMs: this._state.closeDurationMs,
        errors: errors.length,
      });

      await dispatchLifecycle(events, errors.length ? 'editor:provider:teardown-failed' : 'editor:provider:closed', {
        settings: publicSettings(settings),
        errors,
        durationMs: this._state.closeDurationMs,
        generationId: this._state.generationId,
      }, logger);

      if (errors.length) {
        queueMicrotask(() => {
          if (this._state.status === PROVIDER_STATES.CLOSE_FAILED) this._closingPromise = null;
        });
      }

      return Object.freeze({
        ok: errors.length === 0,
        status: this._state.status,
        errors: Object.freeze(errors),
        durationMs: this._state.closeDurationMs,
      });
    })();

    return this._closingPromise;
  }

  async [Symbol.asyncDispose]() {
    await this._close();
  }
}

/**
 * Backward-compatible framework provider name.
 */
export class EditorServiceProvider extends RawNodeEditorServiceProvider {}

export default EditorServiceProvider;

'use strict';

// src/foundation/providers/AxiosServiceProvider.js
// RawNode Axios enterprise orchestration provider.
//
// Design contracts:
// - `app.resolve('axios')` remains the default modern HttpClient.
// - `app.resolve('http')` remains the Laravel-style outbound HttpFacade when the
//   binding is free; the existing inbound `app.http()` application helper is
//   deliberately never replaced.
// - named clients are lazy by default and may be eagerly instantiated by policy.
// - logger, events, RawNode Cache and other injected services remain externally
//   owned; this provider closes only Axios managers/clients it creates.
// - boot, health, readiness, diagnostics, extensions and teardown are bounded,
//   idempotent, observable and safe to use in production.

import { performance } from 'node:perf_hooks';
import { allowsBackgroundAutoStart } from '../lifecycle/InvocationContext.js';

import defaultAxiosConfig from '#axios/config/axios.js';
import {
  AxiosConfiguration,
  AxiosManager,
  HttpClient,
  HttpFacade,
  MemoryHttpCache,
  RawNodeCacheAdapter,
  FakeTransport,
  FakeResponseSequence,
  HttpRecorder,
  HttpMetrics,
  FlightRecorder,
  HttpHealth,
  OutboundSecurityPolicy,
  Redactor,
  InterceptorManager,
  RequestScheduler,
  RetryPolicy,
  RetryBudget,
  CircuitBreaker,
  CircuitBreakerRegistry,
  JsonWorkerPool,
  TransportRegistry,
  Http1Transport,
  Http2Transport,
  cloneHttpRequest,
} from '#axios/src/enterprise/index.js';

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enabled', 'enable']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disabled', 'disable']);
const PROFILE_NAMES = new Set(['compat', 'enterprise', 'production', 'strict']);
const COLLISION_POLICIES = new Set(['replace', 'keep', 'error']);
const EXTENSION_ERROR_POLICIES = new Set(['throw', 'warn', 'ignore']);
const HEALTH_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const HELPER_OWNER = Symbol.for('rawnode.axios.provider.helper.v2');
const SENSITIVE_KEY = /(?:authorization|password|passwd|pwd|secret|token|api[-_]?key|private[-_]?key|client[-_]?secret|passphrase|credential|cookie|hmac|signature|certificate|\bkey\b)/i;
const HEADER_NAME = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
const TRACEPARENT = /^[\da-f]{2}-[\da-f]{32}-[\da-f]{16}-[\da-f]{2}$/i;

export const AXIOS_PROVIDER_STATES = Object.freeze({
  IDLE: 'idle',
  REGISTERING: 'registering',
  REGISTERED: 'registered',
  BOOTING: 'booting',
  READY: 'ready',
  DEGRADED: 'degraded',
  DISABLED: 'disabled',
  FAILED: 'failed',
  CLOSING: 'closing',
  CLOSED: 'closed',
});

const CLASS_BINDINGS = Object.freeze({
  AxiosConfiguration,
  AxiosManager,
  HttpClient,
  HttpFacade,
  MemoryHttpCache,
  RawNodeCacheAdapter,
  HttpMetrics,
  FlightRecorder,
  HttpHealth,
  OutboundSecurityPolicy,
  Redactor,
  InterceptorManager,
  RequestScheduler,
  RetryPolicy,
  RetryBudget,
  CircuitBreaker,
  CircuitBreakerRegistry,
  JsonWorkerPool,
  TransportRegistry,
  Http1Transport,
  Http2Transport,
});

const TESTING_SURFACE = Object.freeze({
  FakeTransport,
  FakeResponseSequence,
  HttpRecorder,
});

export class AxiosProviderError extends Error {
  constructor(message, options = {}) {
    super(String(message || 'RawNode Axios provider error.'), options.cause ? { cause: options.cause } : undefined);
    this.name = 'AxiosProviderError';
    this.code = options.code || 'AXIOS_PROVIDER_ERROR';
    this.phase = options.phase || null;
    this.retryable = options.retryable === true;
    this.details = options.details && typeof options.details === 'object'
      ? redact(options.details)
      : null;
  }

  toJSON() {
    return Object.freeze({
      name: this.name,
      code: this.code,
      phase: this.phase,
      message: this.message,
      retryable: this.retryable,
      details: this.details,
    });
  }
}

/* -------------------------------------------------------------------------- */
/* Primitive helpers                                                          */
/* -------------------------------------------------------------------------- */

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function deepMerge(base, ...overlays) {
  const output = isPlainObject(base) ? { ...base } : {};
  for (const overlay of overlays) {
    if (!isPlainObject(overlay)) continue;
    for (const [key, value] of Object.entries(overlay)) {
      if (value === undefined) continue;
      if (isPlainObject(value) && isPlainObject(output[key])) output[key] = deepMerge(output[key], value);
      else if (Array.isArray(value)) output[key] = value.slice();
      else output[key] = value;
    }
  }
  return output;
}

function deepGet(value, path, fallback = undefined) {
  if (!value || !path) return fallback;
  let current = value;
  for (const part of String(path).split('.')) {
    if (current == null) return fallback;
    current = current[part];
  }
  return current === undefined ? fallback : current;
}

function configGet(config, key, fallback = undefined) {
  if (!config) return fallback;
  try {
    if (typeof config.get === 'function') {
      const value = config.get(key);
      return value === undefined ? fallback : value;
    }
  } catch {}
  return deepGet(config, key, fallback);
}

function envString(name, fallback = undefined) {
  const value = process.env[name];
  if (value == null) return fallback;
  let normalized = String(value).trim();
  if (!normalized) return fallback;
  if (
    normalized.length >= 2
    && ((normalized.startsWith('"') && normalized.endsWith('"'))
      || (normalized.startsWith("'") && normalized.endsWith("'")))
  ) normalized = normalized.slice(1, -1).trim();
  return normalized || fallback;
}

function parseBoolean(value, fallback = false) {
  if (value === true || value === false) return value;
  if (typeof value === 'number') return value !== 0;
  if (value == null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function envBoolean(name, fallback = false) {
  const value = envString(name, undefined);
  return value === undefined ? fallback : parseBoolean(value, fallback);
}

function integer(value, fallback, min = Number.MIN_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= min && number <= max ? number : fallback;
}

function envInteger(name, fallback, min = Number.MIN_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER) {
  const value = envString(name, undefined);
  return value === undefined ? fallback : integer(value, fallback, min, max);
}

function number(value, fallback, min = -Infinity, max = Infinity) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= min && parsed <= max ? parsed : fallback;
}

function list(value, fallback = []) {
  const source = value == null || value === '' ? fallback : value;
  const values = Array.isArray(source) ? source : String(source).split(',');
  return Array.from(new Set(values.map((item) => String(item).trim()).filter(Boolean)));
}

function bindingName(value) {
  return String(value || 'default').replace(/[^a-zA-Z0-9_.:-]/g, '_');
}

function normalizeHeaderName(value, fallback) {
  const name = String(value || fallback || '').trim().toLowerCase();
  if (!name || !HEADER_NAME.test(name)) {
    throw new AxiosProviderError(`Invalid Axios context propagation header [${name || '(empty)'}].`, {
      code: 'AXIOS_PROVIDER_CONTEXT_HEADER_INVALID',
      phase: 'register',
      details: { header: name || null },
    });
  }
  return name;
}

function headerFromRequest(request, name) {
  if (!request || !name) return undefined;
  try {
    if (typeof request.header === 'function') {
      const value = request.header(name);
      if (value !== undefined) return value;
    }
  } catch {}
  const headers = request.headers;
  if (!headers) return undefined;
  try {
    if (typeof headers.get === 'function') {
      const value = headers.get(name);
      if (value !== undefined && value !== null) return value;
    }
  } catch {}
  const lower = String(name).toLowerCase();
  return headers[lower] ?? headers[name] ?? headers[String(name).toUpperCase()];
}

function scopeValue(store, key, fallback = undefined) {
  if (!store) return fallback;
  try {
    if (typeof store.get === 'function') {
      const value = store.get(key);
      return value === undefined ? fallback : value;
    }
  } catch {}
  const value = deepGet(store, key, undefined);
  return value === undefined ? fallback : value;
}

function contextHeaderValue(value, maxBytes, validator = null) {
  if (value == null) return null;
  const text = String(value).trim();
  if (!text || !/^[\x20-\x7E]+$/.test(text)) return null;
  if (Buffer.byteLength(text) > maxBytes) return null;
  if (validator && !validator(text)) return null;
  return text;
}

function validTraceparent(value) {
  if (!TRACEPARENT.test(value)) return false;
  const [version, traceId, parentId] = String(value).split('-');
  return version.toLowerCase() !== 'ff'
    && !/^0{32}$/i.test(traceId)
    && !/^0{16}$/i.test(parentId);
}

function safeError(error, options = {}) {
  if (!error) return null;
  const output = {
    name: error.name || 'Error',
    code: error.code || null,
    phase: error.phase || null,
    message: String(error.message || error),
    retryable: error.retryable === true,
  };
  if (error.delivery) output.delivery = error.delivery;
  if (error.details) output.details = redact(error.details);
  if (options.includeStack && error.stack) output.stack = String(error.stack);
  return output;
}

function redact(value, depth = 0, seen = new WeakSet()) {
  if (depth > 10) return '[depth-limit]';
  if (value == null || typeof value === 'number' || typeof value === 'boolean') return value;
  if (typeof value === 'bigint') return String(value);
  if (typeof value === 'string') return redactText(value);
  if (typeof value === 'function') return `[Function ${value.name || 'anonymous'}]`;
  if (value instanceof Error) return safeError(value);
  if (value instanceof URL) return redactUrl(value);
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return `[bytes:${value.byteLength}]`;
  if (typeof value !== 'object') return String(value);
  if (seen.has(value)) return '[circular]';
  seen.add(value);
  if (Array.isArray(value)) return value.slice(0, 512).map((entry) => redact(entry, depth + 1, seen));
  const output = {};
  for (const [key, child] of Object.entries(value)) {
    output[key] = SENSITIVE_KEY.test(key) && child != null && child !== ''
      ? '[redacted]'
      : redact(child, depth + 1, seen);
  }
  return output;
}

function redactText(value) {
  let output = String(value);
  output = output.replace(/([a-z][a-z0-9+.-]*:\/\/)([^\s/:@]+):([^\s/@]+)@/gi, '$1[redacted]@');
  output = output.replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi, '$1 [redacted]');
  return output;
}

function redactUrl(input) {
  try {
    const url = input instanceof URL ? new URL(input.href) : new URL(String(input));
    if (url.username || url.password) {
      url.username = '[redacted]';
      url.password = '';
    }
    for (const key of [...url.searchParams.keys()]) if (SENSITIVE_KEY.test(key)) url.searchParams.set(key, '[redacted]');
    return url.href;
  } catch {
    return redactText(input);
  }
}

function safeHas(app, key) {
  const container = app?.container || app;
  for (const [target, method] of [[app, 'bound'], [app, 'has'], [container, 'bound'], [container, 'has']]) {
    try {
      if (typeof target?.[method] === 'function' && target[method](key)) return true;
    } catch {}
  }
  return false;
}

function safeResolve(app, key, fallback = null) {
  const container = app?.container || app;
  for (const [target, method] of [[app, 'tryResolve'], [app, 'resolve'], [container, 'tryResolve'], [container, 'resolve']]) {
    try {
      if (typeof target?.[method] !== 'function') continue;
      const value = method === 'tryResolve' ? target[method](key, fallback) : target[method](key);
      if (value !== undefined && value !== null) return value;
    } catch {}
  }
  return fallback;
}

function safeTagged(app, tagName) {
  const output = [];
  const seen = new Set();
  const container = app?.container || app;
  for (const target of [app, container]) {
    try {
      if (typeof target?.tagged !== 'function') continue;
      const values = target.tagged(tagName) || [];
      for (const value of values) {
        if (seen.has(value)) continue;
        seen.add(value);
        output.push(value);
      }
    } catch {}
  }
  return output;
}

function resolveLogger(app) {
  const logger = safeResolve(app, 'logger', null) || safeResolve(app, 'log', null);
  if (logger && ['debug', 'info', 'warn', 'error', 'log'].some((method) => typeof logger[method] === 'function')) return logger;
  return console;
}

function log(logger, level, message, context = undefined) {
  const handler = logger?.[level] || logger?.log || console.log;
  try {
    if (context === undefined) handler.call(logger, message);
    else handler.call(logger, message, redact(context));
  } catch {
    if (context === undefined) console.log(message);
    else console.log(message, redact(context));
  }
}

function dispatch(app, eventName, payload = {}) {
  const events = safeResolve(app, 'events', null);
  if (!events) return false;
  try {
    const result = typeof events.dispatch === 'function'
      ? events.dispatch(eventName, payload)
      : typeof events.emit === 'function'
        ? events.emit(eventName, payload)
        : false;
    if (result && typeof result.then === 'function') result.catch(() => {});
    return result !== false;
  } catch {
    return false;
  }
}

function tag(app, key, ...tags) {
  const values = list(tags);
  if (!values.length) return false;
  try {
    if (typeof app?.tag === 'function') app.tag(key, ...values);
    else app?.container?.tag?.(key, ...values);
    return true;
  } catch {
    return false;
  }
}

function bindSingleton(app, key, factory, options = {}) {
  const container = app?.container || app;
  const exists = safeHas(app, key);
  const collision = options.collision || 'replace';
  if (exists && (options.replace === false || collision === 'keep')) return false;
  if (exists && collision === 'error') {
    throw new AxiosProviderError(`Axios binding [${String(key)}] already exists.`, {
      code: 'AXIOS_PROVIDER_BINDING_COLLISION',
      phase: 'register',
      details: { key },
    });
  }

  if (typeof container?.singletonFactory === 'function') {
    container.singletonFactory(key, factory, {
      tags: options.tags || [],
      metadata: options.metadata || null,
      owner: options.owner || 'rawnode.axios.enterprise',
    });
    return true;
  }
  if (typeof app?.singleton === 'function') app.singleton(key, factory);
  else if (typeof container?.singleton === 'function') container.singleton(key, factory);
  else if (typeof app?.bind === 'function') app.bind(key, factory, 'singleton');
  else throw new AxiosProviderError(`Application cannot bind Axios service [${String(key)}].`, {
    code: 'AXIOS_PROVIDER_BINDING_UNSUPPORTED',
    phase: 'register',
  });
  for (const tagName of options.tags || []) tag(app, key, tagName);
  return true;
}

function bindValue(app, key, value, options = {}) {
  const container = app?.container || app;
  const exists = safeHas(app, key);
  const collision = options.collision || 'replace';
  if (exists && (options.replace === false || collision === 'keep')) return false;
  if (exists && collision === 'error') {
    throw new AxiosProviderError(`Axios binding [${String(key)}] already exists.`, {
      code: 'AXIOS_PROVIDER_BINDING_COLLISION',
      phase: 'register',
      details: { key },
    });
  }
  if (typeof container?.bindValue === 'function') {
    container.bindValue(key, value, {
      tags: options.tags || [],
      metadata: options.metadata || null,
      owner: options.owner || 'rawnode.axios.enterprise',
    });
    return true;
  }
  if (typeof app?.instance === 'function') app.instance(key, value);
  else if (typeof container?.instance === 'function') container.instance(key, value);
  else bindSingleton(app, key, () => value, options);
  for (const tagName of options.tags || []) tag(app, key, tagName);
  return true;
}

function bindAlias(app, aliasKey, targetKey, options = {}) {
  if (safeHas(app, aliasKey)) {
    if ((options.collision || 'keep') === 'error') {
      throw new AxiosProviderError(`Axios alias [${String(aliasKey)}] already exists.`, {
        code: 'AXIOS_PROVIDER_ALIAS_COLLISION',
        phase: 'register',
        details: { alias: aliasKey, target: targetKey },
      });
    }
    return false;
  }
  try {
    if (typeof app?.alias === 'function') app.alias(aliasKey, targetKey);
    else if (typeof app?.container?.alias === 'function') app.container.alias(aliasKey, targetKey);
    else return bindSingleton(app, aliasKey, () => safeResolve(app, targetKey), { replace: false });
    return true;
  } catch {
    return bindSingleton(app, aliasKey, () => safeResolve(app, targetKey), { replace: false });
  }
}

function defineOwnedHelper(target, name, value, records, collision = 'keep') {
  if (!target || !name) return false;
  const previous = Object.getOwnPropertyDescriptor(target, name);
  if (previous && previous.configurable === false) {
    if (collision === 'error') throw new AxiosProviderError(`Application helper [${name}] is non-configurable.`, {
      code: 'AXIOS_PROVIDER_HELPER_COLLISION', phase: 'register', details: { name },
    });
    return false;
  }
  if (previous && collision === 'keep' && previous.value?.[HELPER_OWNER] !== true) return false;
  if (previous && collision === 'error' && previous.value?.[HELPER_OWNER] !== true) {
    throw new AxiosProviderError(`Application helper [${name}] already exists.`, {
      code: 'AXIOS_PROVIDER_HELPER_COLLISION', phase: 'register', details: { name },
    });
  }
  if (typeof value === 'function') Object.defineProperty(value, HELPER_OWNER, { value: true });
  records.push({ target, name, previous, hadOwn: Object.prototype.hasOwnProperty.call(target, name) });
  Object.defineProperty(target, name, {
    configurable: true,
    enumerable: false,
    writable: false,
    value,
  });
  return true;
}

function restoreOwnedHelpers(records) {
  for (let index = records.length - 1; index >= 0; index--) {
    const record = records[index];
    const current = Object.getOwnPropertyDescriptor(record.target, record.name);
    if (current?.value?.[HELPER_OWNER] !== true) continue;
    try {
      if (record.hadOwn && record.previous) Object.defineProperty(record.target, record.name, record.previous);
      else delete record.target[record.name];
    } catch {}
  }
  records.length = 0;
}

function withTimeout(work, timeoutMs, label, signal = null) {
  const ms = integer(timeoutMs, 0, 0);
  if (signal?.aborted) return Promise.reject(signal.reason || new AxiosProviderError(`${label} was aborted.`, {
    code: 'AXIOS_PROVIDER_ABORTED', phase: label,
  }));
  if (!(ms > 0) && !signal) return Promise.resolve(work);

  let timer = null;
  let onAbort = null;
  const racers = [Promise.resolve(work)];
  if (ms > 0) racers.push(new Promise((_, reject) => {
    timer = setTimeout(() => reject(new AxiosProviderError(`${label} exceeded ${ms}ms.`, {
      code: 'AXIOS_PROVIDER_TIMEOUT', phase: label, retryable: true, details: { timeoutMs: ms },
    })), ms);
    timer.unref?.();
  }));
  if (signal) racers.push(new Promise((_, reject) => {
    onAbort = () => reject(signal.reason || new AxiosProviderError(`${label} was aborted.`, {
      code: 'AXIOS_PROVIDER_ABORTED', phase: label,
    }));
    signal.addEventListener('abort', onAbort, { once: true });
  }));

  return Promise.race(racers).finally(() => {
    if (timer) clearTimeout(timer);
    if (onAbort) signal?.removeEventListener?.('abort', onAbort);
  });
}

async function mapConcurrent(values, concurrency, worker) {
  const items = Array.from(values || []);
  const output = new Array(items.length);
  let cursor = 0;
  const count = Math.max(1, Math.min(integer(concurrency, 1, 1, 128), items.length || 1));
  await Promise.all(Array.from({ length: count }, async () => {
    while (cursor < items.length) {
      const index = cursor++;
      output[index] = await worker(items[index], index);
    }
  }));
  return output;
}

function parseCommandValue(args, name, index = 0, fallback = undefined) {
  if (args == null) return fallback;
  if (typeof args !== 'object') return index === 0 ? args : fallback;
  return args[name]
    ?? args[`--${name}`]
    ?? args[index]
    ?? args?._?.[index]
    ?? fallback;
}

function commandFlag(args, name, fallback = false) {
  return parseBoolean(parseCommandValue(args, name, -1, fallback), fallback);
}

function writeOutput(output, value) {
  if (!output) return value;
  if (typeof output === 'function') output(value);
  else if (typeof output.json === 'function') output.json(value);
  else if (typeof output.write === 'function') output.write(`${JSON.stringify(value, null, 2)}\n`);
  else if (typeof output.line === 'function') output.line(JSON.stringify(value, null, 2));
  return value;
}

/* -------------------------------------------------------------------------- */
/* Configuration                                                              */
/* -------------------------------------------------------------------------- */

function normalizeProbes(value = {}) {
  const entries = Array.isArray(value)
    ? value.map((probe, index) => [probe?.name || `probe-${index + 1}`, probe])
    : Object.entries(isPlainObject(value) ? value : {});
  const output = {};
  for (const [name, raw] of entries) {
    if (!raw || typeof raw !== 'object' || !raw.url) continue;
    const method = String(raw.method || 'HEAD').toUpperCase();
    if (!HEALTH_METHODS.has(method)) {
      throw new AxiosProviderError(`Axios health probe [${name}] uses unsafe method [${method}].`, {
        code: 'AXIOS_PROVIDER_PROBE_METHOD_INVALID', phase: 'register', details: { name, method },
      });
    }
    const statuses = list(raw.statuses || raw.expectedStatuses || [200, 204])
      .map(Number)
      .filter((status) => Number.isInteger(status) && status >= 100 && status <= 599);
    output[String(name)] = Object.freeze({
      name: String(name),
      client: String(raw.client || name || 'default'),
      url: String(raw.url),
      method,
      required: raw.required !== false,
      timeoutMs: integer(raw.timeoutMs, 3_000, 1, 120_000),
      statuses: statuses.length ? statuses : [200, 204],
      headers: isPlainObject(raw.headers) ? { ...raw.headers } : {},
    });
  }
  return Object.freeze(output);
}

function resolveProviderSettings(app) {
  const config = safeResolve(app, 'config', null);
  const configured = configGet(config, 'axios', {}) || {};
  const supplied = isPlainObject(configured) ? configured : {};
  const merged = deepMerge(defaultAxiosConfig, supplied);
  const provider = isPlainObject(merged.provider) ? merged.provider : {};
  const providerBoot = isPlainObject(provider.boot) ? provider.boot : {};
  const providerHealth = isPlainObject(provider.health) ? provider.health : {};
  const providerContext = isPlainObject(provider.context) ? provider.context : {};
  const providerIntegrations = isPlainObject(provider.integrations) ? provider.integrations : {};
  const providerCommands = isPlainObject(provider.commands) ? provider.commands : {};
  const providerTesting = isPlainObject(provider.testing) ? provider.testing : {};
  const providerBindings = isPlainObject(provider.bindings) ? provider.bindings : {};

  const coreConfig = { ...merged };
  delete coreConfig.provider;
  const configuration = new AxiosConfiguration(coreConfig);
  const normalized = configuration.value;

  const environment = envString('APP_ENV', envString('NODE_ENV', app?.environment || 'development'));
  const production = ['production', 'prod'].includes(String(environment).toLowerCase());
  const profile = String(normalized.profile || (production ? 'production' : 'compat')).toLowerCase();
  if (!PROFILE_NAMES.has(profile)) {
    throw new AxiosProviderError(`Unsupported Axios profile [${profile}].`, {
      code: 'AXIOS_PROVIDER_PROFILE_INVALID', phase: 'register', details: { profile, supported: [...PROFILE_NAMES] },
    });
  }

  const defaultClient = String(normalized.default || 'default');
  const configuredClients = Array.from(new Set([defaultClient, ...Object.keys(normalized.clients || {})]));
  const enabled = envBoolean('AXIOS_ENABLED', provider.enabled !== false);
  const required = envBoolean('AXIOS_REQUIRED', provider.required === true);
  const eagerDefault = envBoolean('AXIOS_EAGER_DEFAULT', providerBoot.eagerDefault ?? production);
  const eagerAll = envBoolean('AXIOS_EAGER_ALL', providerBoot.eagerAll === true);
  const eagerClients = list(envString('AXIOS_EAGER_CLIENTS', undefined), providerBoot.eagerClients || []);
  if (eagerDefault && !eagerClients.includes(defaultClient)) eagerClients.unshift(defaultClient);
  if (eagerAll) for (const name of configuredClients) if (!eagerClients.includes(name)) eagerClients.push(name);

  const requiredClients = list(envString('AXIOS_REQUIRED_CLIENTS', undefined), providerBoot.requiredClients || []);
  if (required && !requiredClients.includes(defaultClient)) requiredClients.unshift(defaultClient);

  const collision = String(envString('AXIOS_BINDING_COLLISION', providerBindings.collision || 'replace')).toLowerCase();
  if (!COLLISION_POLICIES.has(collision)) {
    throw new AxiosProviderError(`Unsupported Axios binding collision policy [${collision}].`, {
      code: 'AXIOS_PROVIDER_COLLISION_POLICY_INVALID', phase: 'register', details: { collision },
    });
  }
  const helperCollision = String(
    envString('AXIOS_HELPER_COLLISION', providerIntegrations.applicationHelpers?.collision || 'keep'),
  ).toLowerCase();
  if (!COLLISION_POLICIES.has(helperCollision)) {
    throw new AxiosProviderError(`Unsupported Axios helper collision policy [${helperCollision}].`, {
      code: 'AXIOS_PROVIDER_HELPER_COLLISION_POLICY_INVALID',
      phase: 'register',
      details: { helperCollision },
    });
  }

  const extensionErrorPolicy = String(envString(
    'AXIOS_EXTENSION_ERROR_POLICY',
    providerIntegrations.extensions?.errorPolicy || (profile === 'strict' ? 'throw' : 'warn'),
  )).toLowerCase();
  if (!EXTENSION_ERROR_POLICIES.has(extensionErrorPolicy)) {
    throw new AxiosProviderError(`Unsupported Axios extension error policy [${extensionErrorPolicy}].`, {
      code: 'AXIOS_PROVIDER_EXTENSION_POLICY_INVALID', phase: 'register', details: { extensionErrorPolicy },
    });
  }

  const settings = {
    enabled,
    required,
    environment,
    production,
    profile,
    defaultClient,
    configuredClients,
    configuration,
    axiosConfig: normalized,
    boot: {
      eagerDefault,
      eagerAll,
      eagerClients,
      requiredClients,
      concurrency: envInteger('AXIOS_BOOT_CONCURRENCY', integer(providerBoot.concurrency, 4, 1, 128), 1, 128),
      failFast: envBoolean('AXIOS_FAIL_FAST', providerBoot.failFast ?? required ?? profile === 'strict'),
      healthCheckOnBoot: envBoolean('AXIOS_HEALTH_CHECK_ON_BOOT', providerBoot.healthCheckOnBoot ?? (required || production)),
      freezeClients: envBoolean('AXIOS_FREEZE_CLIENTS', providerBoot.freezeClients ?? (profile === 'production' || profile === 'strict')),
      closeTimeoutMs: envInteger('AXIOS_SHUTDOWN_TIMEOUT_MS', integer(providerBoot.closeTimeoutMs, 10_000, 1), 1),
      healthTimeoutMs: envInteger('AXIOS_HEALTH_TIMEOUT_MS', integer(providerBoot.healthTimeoutMs, 5_000, 1), 1),
      bootSummary: envBoolean('AXIOS_BOOT_SUMMARY', providerBoot.bootSummary !== false),
    },
    health: {
      enabled: envBoolean('AXIOS_HEALTH_ENABLED', providerHealth.enabled !== false),
      critical: envBoolean('AXIOS_READINESS_CRITICAL', providerHealth.critical ?? required),
      failOnDegraded: envBoolean('AXIOS_FAIL_ON_DEGRADED', providerHealth.failOnDegraded ?? required),
      instantiateConfigured: envBoolean('AXIOS_HEALTH_INSTANTIATE_CONFIGURED', providerHealth.instantiateConfigured === true),
      heartbeatMs: envInteger('AXIOS_HEALTH_HEARTBEAT_MS', integer(providerHealth.heartbeatMs, 0, 0), 0),
      timeoutMs: envInteger('AXIOS_HEALTH_TIMEOUT_MS', integer(providerHealth.timeoutMs, 5_000, 1), 1),
      probes: normalizeProbes(providerHealth.probes || {}),
      probeOnBoot: envBoolean('AXIOS_HEALTH_PROBE_ON_BOOT', providerHealth.probeOnBoot === true),
      probeOnReadiness: envBoolean('AXIOS_HEALTH_PROBE_ON_READINESS', providerHealth.probeOnReadiness === true),
    },
    context: {
      enabled: envBoolean('AXIOS_CONTEXT', providerContext.enabled !== false),
      propagateRequestId: envBoolean('AXIOS_CONTEXT_REQUEST_ID', providerContext.propagateRequestId !== false),
      propagateTrace: envBoolean('AXIOS_CONTEXT_TRACE', providerContext.propagateTrace !== false),
      propagateTracestate: envBoolean('AXIOS_CONTEXT_TRACESTATE', providerContext.propagateTracestate !== false),
      propagateBaggage: envBoolean('AXIOS_CONTEXT_BAGGAGE', providerContext.propagateBaggage === true),
      propagateTenant: envBoolean('AXIOS_CONTEXT_TENANT', providerContext.propagateTenant === true),
      trustedClients: list(
        envString('AXIOS_CONTEXT_TRUSTED_CLIENTS', undefined),
        providerContext.trustedClients || [],
      ),
      requestIdHeader: normalizeHeaderName(
        envString('AXIOS_CONTEXT_REQUEST_ID_HEADER', providerContext.requestIdHeader || 'x-request-id'),
        'x-request-id',
      ),
      tenantHeader: normalizeHeaderName(
        envString('AXIOS_CONTEXT_TENANT_HEADER', providerContext.tenantHeader || 'x-tenant-id'),
        'x-tenant-id',
      ),
      maxHeaderBytes: envInteger(
        'AXIOS_CONTEXT_MAX_HEADER_BYTES',
        integer(providerContext.maxHeaderBytes, 8 * 1024, 128, 64 * 1024),
        128,
        64 * 1024,
      ),
      maxRequestIdBytes: envInteger(
        'AXIOS_CONTEXT_MAX_REQUEST_ID_BYTES',
        integer(providerContext.maxRequestIdBytes, 256, 16, 4 * 1024),
        16,
        4 * 1024,
      ),
      maxTracestateBytes: envInteger(
        'AXIOS_CONTEXT_MAX_TRACESTATE_BYTES',
        integer(providerContext.maxTracestateBytes, 512, 16, 4 * 1024),
        16,
        4 * 1024,
      ),
      maxBaggageBytes: envInteger(
        'AXIOS_CONTEXT_MAX_BAGGAGE_BYTES',
        integer(providerContext.maxBaggageBytes, 4 * 1024, 16, 32 * 1024),
        16,
        32 * 1024,
      ),
      maxTenantBytes: envInteger(
        'AXIOS_CONTEXT_MAX_TENANT_BYTES',
        integer(providerContext.maxTenantBytes, 256, 1, 4 * 1024),
        1,
        4 * 1024,
      ),
    },
    integrations: {
      applicationHelpers: {
        enabled: envBoolean('AXIOS_APP_HELPERS', providerIntegrations.applicationHelpers?.enabled !== false),
        collision: helperCollision,
      },
      logger: {
        enabled: envBoolean('AXIOS_LOG_INTEGRATION', providerIntegrations.logger?.enabled !== false),
        errors: envBoolean('AXIOS_LOG_ERRORS', providerIntegrations.logger?.errors !== false),
        retries: envBoolean('AXIOS_LOG_RETRIES', providerIntegrations.logger?.retries === true),
        slow: envBoolean('AXIOS_LOG_SLOW', providerIntegrations.logger?.slow !== false),
        slowMs: envInteger('AXIOS_LOG_SLOW_MS', integer(providerIntegrations.logger?.slowMs, normalized.observability.slowMs, 0), 0),
      },
      events: {
        enabled: envBoolean('AXIOS_BRIDGE_EVENTS', providerIntegrations.events?.enabled === true),
        requests: envBoolean('AXIOS_BRIDGE_REQUESTS', providerIntegrations.events?.requests === true),
        responses: envBoolean('AXIOS_BRIDGE_RESPONSES', providerIntegrations.events?.responses === true),
        retries: envBoolean('AXIOS_BRIDGE_RETRIES', providerIntegrations.events?.retries !== false),
        errors: envBoolean('AXIOS_BRIDGE_ERRORS', providerIntegrations.events?.errors !== false),
      },
      cache: {
        enabled: envBoolean('AXIOS_RAWNODE_CACHE_ADAPTER', providerIntegrations.cache?.enabled === true),
        required: envBoolean('AXIOS_RAWNODE_CACHE_REQUIRED', providerIntegrations.cache?.required === true),
        binding: envString('AXIOS_CACHE_BINDING', providerIntegrations.cache?.binding || 'cache'),
        prefix: envString('AXIOS_CACHE_PREFIX', providerIntegrations.cache?.prefix || 'rawnode:http:'),
      },
      readiness: {
        enabled: envBoolean('AXIOS_READINESS', providerIntegrations.readiness?.enabled !== false),
        name: String(providerIntegrations.readiness?.name || 'axios'),
      },
      extensions: {
        enabled: envBoolean('AXIOS_EXTENSIONS', providerIntegrations.extensions?.enabled !== false),
        errorPolicy: extensionErrorPolicy,
      },
      clientOptionsBinding: envString('AXIOS_CLIENT_OPTIONS_BINDING', providerIntegrations.clientOptionsBinding || 'axios.client.options'),
    },
    commands: {
      enabled: envBoolean('AXIOS_COMMANDS', providerCommands.enabled !== false),
    },
    testing: {
      enabled: envBoolean('AXIOS_TESTING', providerTesting.enabled ?? ['test', 'testing'].includes(String(environment).toLowerCase())),
    },
    bindings: { collision },
    instrumentation: {
      includeStack: envBoolean('AXIOS_INCLUDE_STACK', provider.instrumentation?.includeStack ?? !production),
    },
  };

  return settings;
}

/* -------------------------------------------------------------------------- */
/* Console commands                                                           */
/* -------------------------------------------------------------------------- */

class AxiosProviderCommand {
  constructor(provider) { this.provider = provider; }
}

export class AxiosDoctorCommand extends AxiosProviderCommand {
  constructor(provider) {
    super(provider);
    this.signature = 'axios:doctor {client?} {--readiness} {--liveness} {--diagnostics} {--probe}';
    this.description = 'Inspect RawNode Axios configuration, health, transports, queues, circuits, workers and recommendations.';
  }

  async handle(args = {}, output = null) {
    const client = parseCommandValue(args, 'client', 0, null);
    let result;
    if (commandFlag(args, 'liveness')) result = await this.provider.liveness();
    else if (commandFlag(args, 'readiness')) result = await this.provider.readiness({ probe: commandFlag(args, 'probe') });
    else if (commandFlag(args, 'diagnostics')) result = await this.provider.diagnostics({ client, probe: commandFlag(args, 'probe') });
    else result = await this.provider.doctor({ client, probe: commandFlag(args, 'probe') });
    writeOutput(output, result);
    return result.ok === false ? 1 : 0;
  }
}

export class AxiosHealthCommand extends AxiosProviderCommand {
  constructor(provider) {
    super(provider);
    this.signature = 'axios:health {client?} {--instantiate} {--probe}';
    this.description = 'Inspect structural and optional upstream-probe health for Axios clients.';
  }

  async handle(args = {}, output = null) {
    const client = parseCommandValue(args, 'client', 0, null);
    const result = await this.provider.health(client, {
      instantiate: commandFlag(args, 'instantiate'),
      probe: commandFlag(args, 'probe'),
    });
    writeOutput(output, result);
    return result.ok === false ? 1 : 0;
  }
}

export class AxiosClientsCommand extends AxiosProviderCommand {
  constructor(provider) {
    super(provider);
    this.signature = 'axios:clients {--instantiate} {--diagnostics}';
    this.description = 'List configured, eager, required, instantiated and frozen RawNode Axios clients.';
  }

  async handle(args = {}, output = null) {
    if (commandFlag(args, 'instantiate')) await this.provider.instantiateConfiguredClients();
    const result = commandFlag(args, 'diagnostics')
      ? await this.provider.diagnostics()
      : this.provider.clientInventory();
    writeOutput(output, result);
    return result.ok === false ? 1 : 0;
  }
}

export class AxiosPoolsCommand extends AxiosProviderCommand {
  constructor(provider) {
    super(provider);
    this.signature = 'axios:pools {client?} {--instantiate}';
    this.description = 'Inspect outbound connection pools, schedulers, circuits and JSON workers.';
  }

  async handle(args = {}, output = null) {
    const client = parseCommandValue(args, 'client', 0, null);
    const result = this.provider.pools(client, { instantiate: commandFlag(args, 'instantiate') });
    writeOutput(output, result);
    return result.ok === false ? 1 : 0;
  }
}

export class AxiosConfigCommand extends AxiosProviderCommand {
  constructor(provider) {
    super(provider);
    this.signature = 'axios:config {client?}';
    this.description = 'Display redacted provider and client configuration.';
  }

  async handle(args = {}, output = null) {
    const client = parseCommandValue(args, 'client', 0, null);
    const result = client
      ? { ok: true, client, configuration: this.provider.client(client).configuration.toJSON() }
      : { ok: true, provider: this.provider.safeSettings(), configuration: this.provider.settings.configuration.toJSON() };
    writeOutput(output, result);
    return 0;
  }
}

export class AxiosMetricsCommand extends AxiosProviderCommand {
  constructor(provider) {
    super(provider);
    this.signature = 'axios:metrics {--prometheus}';
    this.description = 'Display Axios provider/client metrics or Prometheus exposition text.';
  }

  async handle(args = {}, output = null) {
    const prometheus = commandFlag(args, 'prometheus');
    const result = prometheus ? this.provider.prometheus() : this.provider.metrics();
    if (prometheus && output?.write) output.write(result);
    else writeOutput(output, result);
    return 0;
  }
}

export class AxiosCacheCommand extends AxiosProviderCommand {
  constructor(provider) {
    super(provider);
    this.signature = 'axios:cache {client?} {--clear}';
    this.description = 'Inspect or clear a client HTTP cache without touching shared RawNode Cache stores.';
  }

  async handle(args = {}, output = null) {
    const clientName = parseCommandValue(args, 'client', 0, null);
    const client = this.provider.client(clientName || undefined);
    let cleared = null;
    if (commandFlag(args, 'clear')) cleared = await client.cache?.clear?.();
    const result = {
      ok: true,
      client: client.name,
      cleared,
      cache: client.cache?.snapshot?.() || null,
    };
    writeOutput(output, result);
    return 0;
  }
}

const COMMAND_BINDINGS = Object.freeze({
  'command.axios.doctor': AxiosDoctorCommand,
  'command.axios.health': AxiosHealthCommand,
  'command.axios.clients': AxiosClientsCommand,
  'command.axios.pools': AxiosPoolsCommand,
  'command.axios.config': AxiosConfigCommand,
  'command.axios.metrics': AxiosMetricsCommand,
  'command.axios.cache': AxiosCacheCommand,
});

/* -------------------------------------------------------------------------- */
/* Service provider                                                           */
/* -------------------------------------------------------------------------- */

export class AxiosServiceProvider {
  static dependencies = ['app'];
  static priority = 25;
  static providerId = 'rawnode.axios.enterprise';
  static after = Object.freeze([
    'rawnode.config.enterprise',
    'ConfigServiceProvider',
    'rawnode.logger.enterprise',
    'LoggerServiceProvider',
    'rawnode.events.enterprise',
    'EventServiceProvider',
    'rawnode.cache.enterprise',
    'CacheServiceProvider',
    'rawnode.http.enterprise',
    'HttpServiceProvider',
  ]);
  static before = Object.freeze([
    'MailServiceProvider',
    'rawnode.payment.enterprise',
    'PaymentServiceProvider',
    'rawnode.phone.enterprise',
    'PhoneServiceProvider',
  ]);
  static provides = Object.freeze([
    'axios.provider', 'axios.enabled', 'axios.settings', 'axios.configuration',
    'axios.manager', 'axios', 'axios.default', 'axios.client', 'axios.facade',
    'http.client', 'http.outbound', 'http.outbound.facade',
    'axios.metrics', 'axios.prometheus', 'axios.health', 'axios.health.check',
    'axios.readiness', 'axios.liveness', 'axios.diagnostics', 'axios.snapshot',
    'axios.cache', 'axios.cache.rawnode', 'axios.security', 'axios.interceptors',
    'axios.scheduler', 'axios.transports', 'axios.circuits', 'axios.retry.policy',
    'axios.retry.budget', 'axios.workers.json', 'axios.flight-recorder',
    'axios.define', 'axios.extend', 'axios.close',
  ]);

  constructor(app) {
    if (!app) throw new AxiosProviderError('AxiosServiceProvider requires the application instance.', {
      code: 'AXIOS_PROVIDER_APP_REQUIRED', phase: 'construct',
    });
    this.app = app;
    this.logger = resolveLogger(app);
    this.settings = null;
    this.state = AXIOS_PROVIDER_STATES.IDLE;
    this.lastError = null;
    this.lastHealth = null;
    this.lastBootReport = null;
    this.startedAt = 0;
    this.readyAt = 0;
    this.closedAt = 0;

    this._manager = null;
    this._facade = null;
    this._rawNodeCacheAdapter = null;
    this._helperRecords = [];
    this._clientDisposers = new Map();
    this._observedClients = new WeakSet();
    this._readinessRegistry = null;
    this._readinessNames = [];
    this._healthTimer = null;
    this._bootController = null;
    this._bootPromise = null;
    this._closePromise = null;
    this._registered = false;
    this._booted = false;
    this._freezeFutureClients = false;

    this._metrics = {
      createdAt: Date.now(),
      registerTotal: 0,
      registerFailures: 0,
      bootTotal: 0,
      bootFailures: 0,
      degradedBoots: 0,
      managersCreated: 0,
      clientsCreated: 0,
      clientsEagered: 0,
      clientCreationFailures: 0,
      healthChecks: 0,
      healthFailures: 0,
      probes: 0,
      probeFailures: 0,
      bridgedEvents: 0,
      extensionFailures: 0,
      contextPropagations: 0,
      contextHeaders: 0,
      closeTotal: 0,
      closeFailures: 0,
      registerDurationMs: 0,
      bootDurationMs: 0,
      closeDurationMs: 0,
      lastHealthAt: null,
      lastProbeAt: null,
      lastCloseAt: null,
    };
  }

  register() {
    if (this._registered) return this;
    if ([AXIOS_PROVIDER_STATES.CLOSING, AXIOS_PROVIDER_STATES.CLOSED].includes(this.state)) {
      throw new AxiosProviderError('A closed AxiosServiceProvider cannot be registered again.', {
        code: 'AXIOS_PROVIDER_CLOSED', phase: 'register',
      });
    }

    const startedAt = performance.now();
    this.state = AXIOS_PROVIDER_STATES.REGISTERING;
    this._metrics.registerTotal++;
    try {
      this.settings = resolveProviderSettings(this.app);
      this.logger = resolveLogger(this.app);
      this._bindProviderSurface();
      this._bindClasses();
      this._bindCoreServices();
      this._bindOperationalServices();
      this._bindTestingServices();
      this._bindNamedClients();
      this._bindCommands();
      this._bindAliases();
      this._tagServices();
      if (this.settings.enabled && this.settings.integrations.applicationHelpers.enabled) this._installApplicationHelpers();

      this._registered = true;
      this.state = this.settings.enabled ? AXIOS_PROVIDER_STATES.REGISTERED : AXIOS_PROVIDER_STATES.DISABLED;
      dispatch(this.app, 'axios:provider:registered', {
        enabled: this.settings.enabled,
        profile: this.settings.profile,
        defaultClient: this.settings.defaultClient,
        configuredClients: this.settings.configuredClients,
      });
      return this;
    } catch (error) {
      this._metrics.registerFailures++;
      this.state = AXIOS_PROVIDER_STATES.FAILED;
      this.lastError = safeError(error, { includeStack: this.settings?.instrumentation?.includeStack });
      restoreOwnedHelpers(this._helperRecords);
      dispatch(this.app, 'axios:provider:failed', { phase: 'register', error: this.lastError });
      throw error;
    } finally {
      this._metrics.registerDurationMs = performance.now() - startedAt;
    }
  }

  _bindProviderSurface() {
    const collision = this.settings.bindings.collision;
    bindValue(this.app, 'axios.provider', this, { collision, tags: ['axios', 'provider'] });
    bindValue(this.app, 'axios.enabled', this.settings.enabled, { collision, tags: ['axios'] });
    bindSingleton(this.app, 'axios.settings', () => this.safeSettings(), { collision, tags: ['axios', 'configuration'] });
    bindValue(this.app, 'axios.configuration', this.settings.configuration, { collision, tags: ['axios', 'configuration'] });
  }

  _bindClasses() {
    const collision = this.settings.bindings.collision;
    bindValue(this.app, 'axios.classes', CLASS_BINDINGS, { collision, tags: ['axios', 'class-registry'] });
    for (const [name, value] of Object.entries(CLASS_BINDINGS)) {
      bindValue(this.app, `axios.class.${bindingName(name)}`, value, {
        collision,
        tags: ['axios', 'class'],
      });
    }
  }

  _bindCoreServices() {
    const app = this.app;
    const collision = this.settings.bindings.collision;
    bindSingleton(app, 'axios.manager', () => this.manager(), { collision, tags: ['axios', 'manager'] });
    bindSingleton(app, 'axios', () => this.client(), { collision, tags: ['axios', 'http.client'] });
    bindSingleton(app, 'axios.facade', () => this.facade(), { collision, tags: ['axios', 'http.facade'] });

    // Preserve the package integration provider's outbound `http` binding when
    // no framework service already owns it. This does not replace app.http().
    bindSingleton(app, 'http', () => this.facade(), {
      collision: 'keep',
      replace: false,
      tags: ['axios', 'http.outbound.facade'],
    });
  }

  _bindOperationalServices() {
    const app = this.app;
    const collision = this.settings.bindings.collision;
    const client = () => this.client();

    bindSingleton(app, 'axios.metrics', () => client().metrics, { collision, tags: ['axios', 'metrics.collector'] });
    bindSingleton(app, 'axios.prometheus', () => () => this.prometheus(), { collision, tags: ['axios', 'metrics.exporter'] });
    bindSingleton(app, 'axios.health', () => client().health, { collision, tags: ['axios', 'health.runtime'] });
    bindSingleton(app, 'axios.health.check', () => (options = {}) => this.health(options), { collision, tags: ['axios', 'health.check', 'readiness.check'] });
    bindSingleton(app, 'axios.readiness', () => (options = {}) => this.readiness(options), { collision, tags: ['axios', 'readiness.check'] });
    bindSingleton(app, 'axios.liveness', () => (options = {}) => this.liveness(options), { collision, tags: ['axios', 'liveness.check'] });
    bindSingleton(app, 'axios.diagnostics', () => (options = {}) => this.diagnostics(options), { collision, tags: ['axios', 'diagnostics'] });
    bindSingleton(app, 'axios.snapshot', () => () => this.snapshot(), { collision, tags: ['axios', 'diagnostics'] });
    bindSingleton(app, 'axios.cache', () => client().cache, { collision, tags: ['axios', 'cache'] });
    bindSingleton(app, 'axios.cache.rawnode', () => this.rawNodeCacheAdapter(), { collision, tags: ['axios', 'cache.adapter'] });
    bindSingleton(app, 'axios.security', () => client().security, { collision, tags: ['axios', 'security'] });
    bindSingleton(app, 'axios.interceptors', () => client().interceptors, { collision, tags: ['axios', 'interceptors'] });
    bindSingleton(app, 'axios.scheduler', () => client().scheduler, { collision, tags: ['axios', 'scheduler'] });
    bindSingleton(app, 'axios.transports', () => client().transports, { collision, tags: ['axios', 'transport.registry'] });
    bindSingleton(app, 'axios.circuits', () => client().circuits, { collision, tags: ['axios', 'resilience'] });
    bindSingleton(app, 'axios.retry.policy', () => client().retryPolicy, { collision, tags: ['axios', 'resilience'] });
    bindSingleton(app, 'axios.retry.budget', () => client().retryBudget, { collision, tags: ['axios', 'resilience'] });
    bindSingleton(app, 'axios.workers.json', () => client().jsonWorkers, { collision, tags: ['axios', 'workers'] });
    bindSingleton(app, 'axios.flight-recorder', () => client().flightRecorder, { collision, tags: ['axios', 'diagnostics'] });

    bindSingleton(app, 'axios.define', () => (name, options = {}, settings = {}) => this.manager().define(name, options, settings), { collision, tags: ['axios', 'extension'] });
    bindSingleton(app, 'axios.extend', () => (driver, factory, options = {}) => this.manager().extend(driver, factory, options), { collision, tags: ['axios', 'extension'] });
    bindSingleton(app, 'axios.close', () => (options = {}) => this.teardown(options), { collision, tags: ['axios', 'lifecycle'] });
  }

  _bindTestingServices() {
    if (!this.settings.testing.enabled) return;
    const collision = this.settings.bindings.collision;
    bindValue(this.app, 'axios.testing', TESTING_SURFACE, { collision, tags: ['axios', 'testing'] });
    bindSingleton(this.app, 'axios.testing.fake', () => (options = {}) => new FakeTransport(options), { collision, tags: ['axios', 'testing'] });
    bindSingleton(this.app, 'axios.testing.sequence', () => (items = []) => new FakeResponseSequence(items), { collision, tags: ['axios', 'testing'] });
    bindSingleton(this.app, 'axios.testing.recorder', () => (client = this.client()) => new HttpRecorder(client), { collision, tags: ['axios', 'testing'] });
    bindSingleton(this.app, 'axios.testing.client', () => (options = {}) => {
      const transport = options.transport || new FakeTransport({ preventStray: options.preventStray !== false });
      const configuration = options.configuration instanceof AxiosConfiguration
        ? options.configuration
        : this.settings.configuration.with({
          profile: options.profile || 'compat',
          cache: { enabled: false },
          workers: { json: { enabled: false } },
          ...(options.config || {}),
        });
      const testClient = new HttpClient({
        ...options,
        name: options.name || 'testing',
        configuration,
        transport,
        transportName: options.transportName || 'testing',
        ownsTransport: options.ownsTransport === true,
        logger: options.logger || this.logger,
        events: options.events || safeResolve(this.app, 'events', null),
      });
      return Object.freeze({ client: testClient, transport });
    }, { collision, tags: ['axios', 'testing'] });
  }

  _bindNamedClients() {
    const collision = this.settings.bindings.collision;
    for (const name of this.settings.configuredClients) {
      const safeName = bindingName(name);
      bindSingleton(this.app, `axios.client.${safeName}`, () => this.client(name), {
        collision,
        tags: ['axios', 'http.client', 'axios.named-client'],
      });
      bindSingleton(this.app, `http.client.${safeName}`, () => this.client(name), {
        collision: 'keep',
        replace: false,
        tags: ['axios', 'http.client', 'axios.named-client'],
      });
    }
  }

  _bindCommands() {
    if (!this.settings.commands.enabled) return;
    const collision = this.settings.bindings.collision;
    for (const [binding, CommandClass] of Object.entries(COMMAND_BINDINGS)) {
      bindSingleton(this.app, binding, () => new CommandClass(this), {
        collision,
        tags: ['console.command', 'axios.command', 'axios'],
      });
    }
  }

  _bindAliases() {
    bindAlias(this.app, 'axios.default', 'axios');
    bindAlias(this.app, 'axios.client', 'axios');
    bindAlias(this.app, 'http.client', 'axios');
    bindAlias(this.app, 'http.outbound', 'axios');
    bindAlias(this.app, 'http.outbound.facade', 'axios.facade');
  }

  _tagServices() {
    for (const key of AxiosServiceProvider.provides) if (safeHas(this.app, key)) tag(this.app, key, 'axios');
  }

  _installApplicationHelpers() {
    const app = this.app;
    const collision = this.settings.integrations.applicationHelpers.collision;
    defineOwnedHelper(app, 'axios', (name = undefined) => this.client(name), this._helperRecords, collision);
    defineOwnedHelper(app, 'axiosManager', () => this.manager(), this._helperRecords, collision);
    defineOwnedHelper(app, 'httpClient', (name = undefined) => this.client(name), this._helperRecords, collision);
    defineOwnedHelper(app, 'outboundHttp', (name = undefined) => this.client(name), this._helperRecords, collision);
    defineOwnedHelper(app, 'httpFacade', () => this.facade(), this._helperRecords, collision);
    defineOwnedHelper(app, 'axiosHealth', (options = {}) => this.health(options), this._helperRecords, collision);
    defineOwnedHelper(app, 'axiosReadiness', (options = {}) => this.readiness(options), this._helperRecords, collision);
    defineOwnedHelper(app, 'axiosMetrics', () => this.metrics(), this._helperRecords, collision);
    defineOwnedHelper(app, 'axiosDiagnostics', (options = {}) => this.diagnostics(options), this._helperRecords, collision);

    // `app.http()` belongs to RawNode's inbound HTTP server provider. Outbound
    // calls intentionally use app.axios(), app.httpClient() or app.outboundHttp().
  }

  /* ---------------------------------------------------------------------- */
  /* Manager/client construction                                             */
  /* ---------------------------------------------------------------------- */

  manager() {
    if (this._manager) return this._manager;
    if (!this.settings?.enabled) throw new AxiosProviderError('RawNode Axios is disabled.', {
      code: 'AXIOS_PROVIDER_DISABLED', phase: 'resolve',
    });
    if ([AXIOS_PROVIDER_STATES.CLOSING, AXIOS_PROVIDER_STATES.CLOSED].includes(this.state)) {
      throw new AxiosProviderError('Axios manager is unavailable after provider shutdown.', {
        code: 'AXIOS_PROVIDER_CLOSED', phase: 'resolve',
      });
    }

    const manager = new AxiosManager({
      configuration: this.settings.configuration,
      default: this.settings.defaultClient,
      logger: this.logger,
      events: safeResolve(this.app, 'events', null),
    });

    // Override only the built-in HTTP driver so every first-party client gains
    // provider observability/extensions while custom drivers remain untouched.
    manager.extend('http', (context) => this._createHttpClient(context), { replace: true });
    this._registerDriverExtensions(manager);
    this._manager = manager;
    this._metrics.managersCreated++;
    dispatch(this.app, 'axios:manager:created', {
      defaultClient: manager.defaultName,
      configuredClients: manager.names(),
    });
    return manager;
  }

  facade() {
    if (!this._facade) this._facade = new HttpFacade(this.manager());
    return this._facade;
  }

  client(name = undefined) {
    const client = this.manager().client(name);
    this._observeClient(client, client.name || name || this.settings.defaultClient);
    if (this._freezeFutureClients && !client.frozen) client.freeze();
    return client;
  }

  _createHttpClient(context) {
    const name = context.name;
    try {
      const injected = this._clientRuntimeOptions(name, context);
      const client = new HttpClient({
        ...injected,
        name,
        configuration: context.configuration,
        logger: injected.logger || this.logger,
        events: injected.events || safeResolve(this.app, 'events', null),
      });
      this._installContextInterceptor(client, name);
      this._applyClientExtensions(client, name);
      this._observeClient(client, name);
      if (this._freezeFutureClients) client.freeze();
      this._metrics.clientsCreated++;
      dispatch(this.app, 'axios:client:created', { client: name, profile: client.configuration.get('profile') });
      return client;
    } catch (error) {
      this._metrics.clientCreationFailures++;
      dispatch(this.app, 'axios:client:create-failed', { client: name, error: safeError(error) });
      throw error;
    }
  }

  _clientRuntimeOptions(name, context) {
    const baseBinding = this.settings.integrations.clientOptionsBinding;
    const global = safeResolve(this.app, baseBinding, null);
    const named = safeResolve(this.app, `${baseBinding}.${bindingName(name)}`, null);
    const resolveOptions = (value) => {
      if (typeof value === 'function') return value({ provider: this, app: this.app, ...context }) || {};
      return isPlainObject(value) ? value : {};
    };
    const options = deepMerge(resolveOptions(global), resolveOptions(named));
    delete options.name;
    delete options.configuration;
    delete options.config;
    return options;
  }

  _installContextInterceptor(client, clientName) {
    if (!this.settings.context.enabled) return;
    client.interceptors.request((request) => this._propagateRequestContext(request, clientName), {
      id: `rawnode:axios:context:${clientName}`,
      priority: -100_000,
      owner: 'rawnode.axios.enterprise',
      tags: ['rawnode', 'context', 'framework'],
    });
  }

  _propagateRequestContext(request, clientName) {
    const configured = this.settings.context;
    const current = this._currentRequestContext();
    if (!current) return request;

    const normalizedContext = {
      requestId: contextHeaderValue(current.requestId, configured.maxRequestIdBytes),
      traceparent: contextHeaderValue(current.traceparent, 128, validTraceparent),
      tracestate: contextHeaderValue(current.tracestate, configured.maxTracestateBytes),
      baggage: contextHeaderValue(current.baggage, configured.maxBaggageBytes),
      tenantId: contextHeaderValue(current.tenantId, configured.maxTenantBytes),
    };
    const trustedForSensitiveContext = configured.trustedClients.includes('*')
      || configured.trustedClients.includes(String(clientName));

    const headers = request.headers.clone();
    const propagated = {};
    let bytes = 0;
    const add = (name, value, validator = null) => {
      if (headers.has(name)) return false;
      const remaining = configured.maxHeaderBytes - bytes - Buffer.byteLength(name) - 4;
      if (remaining <= 0) return false;
      const normalized = contextHeaderValue(value, remaining, validator);
      if (normalized == null) return false;
      headers.set(name, normalized);
      bytes += Buffer.byteLength(name) + Buffer.byteLength(normalized) + 4;
      propagated[name] = normalized;
      return true;
    };

    if (configured.propagateRequestId) add(configured.requestIdHeader, normalizedContext.requestId);
    if (configured.propagateTrace) add('traceparent', normalizedContext.traceparent, validTraceparent);
    const effectiveTraceparent = headers.get('traceparent');
    if (
      configured.propagateTracestate
      && effectiveTraceparent
      && validTraceparent(effectiveTraceparent)
    ) add('tracestate', normalizedContext.tracestate);
    if (configured.propagateBaggage && trustedForSensitiveContext) add('baggage', normalizedContext.baggage);
    if (configured.propagateTenant && trustedForSensitiveContext) add(configured.tenantHeader, normalizedContext.tenantId);

    const propagatedNames = Object.keys(propagated);
    const rawNodeContext = {
      ...(isPlainObject(request.context?.rawnode) ? request.context.rawnode : {}),
      client: clientName,
      requestId: normalizedContext.requestId,
      traceparent: normalizedContext.traceparent,
      tenantId: configured.propagateTenant && trustedForSensitiveContext ? normalizedContext.tenantId : null,
      propagatedHeaders: propagatedNames,
    };
    if (propagatedNames.length) {
      this._metrics.contextPropagations++;
      this._metrics.contextHeaders += propagatedNames.length;
    }

    return cloneHttpRequest(request, {
      headers,
      context: { ...request.context, rawnode: rawNodeContext },
      tenant: request.tenant ?? (
        configured.propagateTenant && trustedForSensitiveContext
          ? normalizedContext.tenantId
          : null
      ),
    });
  }

  _currentRequestContext() {
    const container = this.app?.container || this.app;
    let store = null;
    try { store = container?.getRequestStore?.() || container?.currentScope?.('request') || null; }
    catch {}

    const request = scopeValue(store, 'request', null)
      || scopeValue(store, 'request.raw', null)
      || safeResolve(this.app, 'request', null);
    const httpContext = scopeValue(store, 'http.context', null)
      || request?.context
      || null;

    let scopedTenant = scopeValue(store, 'tenant.id', undefined)
      ?? scopeValue(store, 'tenantId', undefined);
    try { scopedTenant ??= container?.currentTenant?.(); } catch {}

    const requestId = scopeValue(store, 'request.id', undefined)
      ?? request?.id
      ?? request?.requestId
      ?? httpContext?.requestId
      ?? headerFromRequest(request, this.settings.context.requestIdHeader);
    const traceparent = httpContext?.traceparent
      ?? httpContext?.trace?.parent
      ?? request?.traceparent
      ?? headerFromRequest(request, 'traceparent');
    const tracestate = httpContext?.tracestate
      ?? httpContext?.trace?.state
      ?? request?.tracestate
      ?? headerFromRequest(request, 'tracestate');
    const baggage = httpContext?.baggage
      ?? request?.baggage
      ?? headerFromRequest(request, 'baggage');
    const tenantId = scopedTenant
      ?? httpContext?.tenantId
      ?? request?.tenantId
      ?? request?.tenant?.id
      ?? request?.user?.tenantId
      ?? request?.user?.tenant_id
      ?? null;

    if (requestId == null && traceparent == null && tracestate == null && baggage == null && tenantId == null) return null;
    return { request, requestId, traceparent, tracestate, baggage, tenantId };
  }

  _registerDriverExtensions(manager) {
    if (!this.settings.integrations.extensions.enabled) return;
    for (const extension of safeTagged(this.app, 'axios.driver')) {
      try {
        const definition = typeof extension === 'function'
          ? { name: extension.driverName || extension.driver || extension.name, factory: extension }
          : extension;
        const name = definition?.name || definition?.driver;
        const factory = definition?.factory || definition?.create;
        if (!name || typeof factory !== 'function') throw new TypeError('Tagged axios.driver extension requires name and factory().');
        manager.extend(name, factory, { replace: definition.replace === true });
      } catch (error) {
        this._handleExtensionError(error, 'driver');
      }
    }
  }

  _applyClientExtensions(client, clientName) {
    if (!this.settings.integrations.extensions.enabled) return;

    for (const extension of safeTagged(this.app, 'axios.interceptor')) {
      try {
        const definition = typeof extension === 'function'
          ? { phase: extension.phase || 'request', handler: extension }
          : extension;
        if (!extensionApplies(definition, clientName)) continue;
        const phase = definition.phase || 'request';
        const handler = definition.handler || definition.intercept;
        if (typeof handler !== 'function') throw new TypeError('Tagged axios.interceptor requires handler().');
        client.interceptors.use(phase, handler, {
          ...(definition.options || {}),
          id: definition.id,
          priority: definition.priority,
          once: definition.once,
          owner: definition.owner || 'container',
          tags: definition.tags,
          match: definition.match,
        });
      } catch (error) {
        this._handleExtensionError(error, 'interceptor', clientName);
      }
    }

    for (const extension of safeTagged(this.app, 'axios.plugin')) {
      try {
        const definition = typeof extension === 'function' ? { plugin: extension } : extension;
        if (!extensionApplies(definition, clientName)) continue;
        const plugin = definition.plugin || definition.install ? (definition.plugin || definition) : definition;
        client.use(plugin, {
          ...(definition.options || {}),
          name: definition.name,
          replace: definition.replace,
        });
      } catch (error) {
        this._handleExtensionError(error, 'plugin', clientName);
      }
    }

    for (const extension of safeTagged(this.app, 'axios.macro')) {
      try {
        const definition = extension;
        if (!extensionApplies(definition, clientName)) continue;
        const name = definition?.name;
        const handler = definition?.handler || definition?.macro;
        if (!name || typeof handler !== 'function') throw new TypeError('Tagged axios.macro requires name and handler().');
        client.macro(name, handler, { replace: definition.replace === true });
      } catch (error) {
        this._handleExtensionError(error, 'macro', clientName);
      }
    }
  }

  _handleExtensionError(error, type, client = null) {
    this._metrics.extensionFailures++;
    const policy = this.settings.integrations.extensions.errorPolicy;
    const details = { type, client, error: safeError(error) };
    dispatch(this.app, 'axios:extension:failed', details);
    if (policy === 'throw') throw error;
    if (policy === 'warn') log(this.logger, 'warn', '[AxiosServiceProvider] Extension installation failed.', details);
  }

  _observeClient(client, name) {
    if (!client || this._observedClients.has(client)) return client;
    this._observedClients.add(client);
    const disposers = [];
    const listen = (event, handler) => {
      client.on(event, handler);
      disposers.push(() => client.off?.(event, handler));
    };
    const eventConfig = this.settings.integrations.events;
    const loggerConfig = this.settings.integrations.logger;

    if (eventConfig.enabled && eventConfig.requests) listen('request', (payload) => this._bridgeClientEvent(name, 'request', payload));
    if (eventConfig.enabled && eventConfig.responses) listen('response', (payload) => this._bridgeClientEvent(name, 'response', payload));
    if (eventConfig.enabled && eventConfig.retries) listen('retry', (payload) => this._bridgeClientEvent(name, 'retry', payload));

    const onError = (payload) => {
      if (eventConfig.enabled && eventConfig.errors) this._bridgeClientEvent(name, 'error', payload);
      if (loggerConfig.enabled && loggerConfig.errors) {
        log(this.logger, 'error', `[Axios:${name}] Outbound request failed.`, payload);
      }
    };
    if ((eventConfig.enabled && eventConfig.errors) || (loggerConfig.enabled && loggerConfig.errors)) {
      listen('error', onError);
      listen('clientError', onError);
    }

    if (loggerConfig.enabled && loggerConfig.retries) {
      listen('retry', (payload) => log(this.logger, 'warn', `[Axios:${name}] Retrying outbound request.`, payload));
    }
    if (loggerConfig.enabled && loggerConfig.slow) {
      listen('response', (payload) => {
        if (Number(payload?.durationMs) >= loggerConfig.slowMs) {
          log(this.logger, 'warn', `[Axios:${name}] Slow outbound request.`, payload);
        }
      });
    }
    listen('interceptorError', (error) => {
      if (loggerConfig.enabled) log(this.logger, 'warn', `[Axios:${name}] Interceptor error was isolated.`, safeError(error));
    });

    this._clientDisposers.set(client, disposers);
    return client;
  }

  _bridgeClientEvent(clientName, eventName, payload) {
    this._metrics.bridgedEvents++;
    const safePayload = { client: clientName, ...redact(payload) };
    dispatch(this.app, `axios:${eventName}`, safePayload);
    dispatch(this.app, `axios:${clientName}:${eventName}`, safePayload);
  }

  rawNodeCacheAdapter() {
    if (this._rawNodeCacheAdapter) return this._rawNodeCacheAdapter;
    const settings = this.settings.integrations.cache;
    const cache = safeResolve(this.app, settings.binding, null);
    const compatible = cache && typeof cache.get === 'function' && typeof cache.set === 'function';
    if (!compatible) {
      if (settings.required) throw new AxiosProviderError(`RawNode Cache binding [${settings.binding}] is unavailable or incompatible.`, {
        code: 'AXIOS_PROVIDER_CACHE_UNAVAILABLE', phase: 'cache', details: { binding: settings.binding },
      });
      return null;
    }
    this._rawNodeCacheAdapter = new RawNodeCacheAdapter(cache, { prefix: settings.prefix });
    return this._rawNodeCacheAdapter;
  }

  /* ---------------------------------------------------------------------- */
  /* Boot                                                                    */
  /* ---------------------------------------------------------------------- */

  boot(context = {}) {
    if (!this._registered) this.register();
    if (this._booted && [AXIOS_PROVIDER_STATES.READY, AXIOS_PROVIDER_STATES.DEGRADED, AXIOS_PROVIDER_STATES.DISABLED].includes(this.state)) {
      return Promise.resolve(this);
    }
    if (this._bootPromise) return this._bootPromise;
    const operation = this._boot(context);
    const shared = operation.finally(() => {
      if (this._bootPromise === shared) this._bootPromise = null;
    });
    this._bootPromise = shared;
    return shared;
  }

  async _boot(context = {}) {
    const startedAt = performance.now();
    this._metrics.bootTotal++;
    this.startedAt ||= Date.now();
    this.state = AXIOS_PROVIDER_STATES.BOOTING;
    this._bootController = new AbortController();
    const signal = anySignal([context.signal, this._bootController.signal]);
    const startBackground = context.startBackground ?? allowsBackgroundAutoStart(this.app);
    const report = {
      ok: true,
      degraded: false,
      profile: this.settings.profile,
      defaultClient: this.settings.defaultClient,
      steps: [],
      startedAt: new Date().toISOString(),
      completedAt: null,
      elapsedMs: 0,
    };

    const step = async (name, handler, options = {}) => {
      const stepStartedAt = performance.now();
      try {
        const value = await handler();
        report.steps.push({ name, ok: true, durationMs: performance.now() - stepStartedAt, value: redact(value) });
        return value;
      } catch (error) {
        const entry = { name, ok: false, required: options.required === true, durationMs: performance.now() - stepStartedAt, error: safeError(error) };
        report.steps.push(entry);
        if (options.required === true) throw error;
        report.degraded = true;
        return null;
      }
    };

    try {
      if (!this.settings.enabled) {
        this._registerReadiness();
        this.state = AXIOS_PROVIDER_STATES.DISABLED;
        this._booted = true;
        this.readyAt = Date.now();
        report.disabled = true;
        report.completedAt = new Date().toISOString();
        report.elapsedMs = performance.now() - startedAt;
        this.lastBootReport = report;
        dispatch(this.app, 'axios:provider:disabled', { required: this.settings.required });
        return this;
      }

      const preflight = await step('preflight', () => this._preflight(), { required: true });
      if (preflight?.warnings?.length && this.settings.boot.bootSummary) {
        log(this.logger, 'warn', '[AxiosServiceProvider] Configuration recommendations.', preflight.warnings);
      }
      const manager = await step('manager', () => this.manager(), { required: true });
      await step('eager-clients', () => this._eagerClients(signal), {
        required: this.settings.boot.requiredClients.length > 0,
      });
      if (this.settings.integrations.cache.enabled) {
        await step('rawnode-cache-adapter', () => this.rawNodeCacheAdapter(), {
          required: this.settings.integrations.cache.required,
        });
      }
      await step('readiness-registration', () => this._registerReadiness(), { required: false });

      if (this.settings.boot.healthCheckOnBoot && this.settings.health.enabled) {
        const health = await step('boot-health', () => withTimeout(
          this.readiness({
            instantiate: true,
            probe: this.settings.health.probeOnBoot,
            allowBooting: true,
            signal,
          }),
          this.settings.boot.healthTimeoutMs,
          'Axios boot health check',
          signal,
        ), { required: this.settings.boot.failFast || this.settings.required });
        if (health && !health.ok) {
          report.degraded = true;
          if (this.settings.boot.failFast || this.settings.required) {
            throw new AxiosProviderError('Axios boot readiness check failed.', {
              code: 'AXIOS_PROVIDER_NOT_READY', phase: 'boot-health', details: health,
            });
          }
        }
      }

      this._freezeFutureClients = this.settings.boot.freezeClients;
      if (this._freezeFutureClients) await step('freeze-clients', () => this._freezeInstantiatedClients(), { required: true });
      if (startBackground) this._startHealthHeartbeat();

      this.state = report.degraded ? AXIOS_PROVIDER_STATES.DEGRADED : AXIOS_PROVIDER_STATES.READY;
      if (report.degraded) this._metrics.degradedBoots++;
      this._booted = true;
      this.readyAt = Date.now();
      report.elapsedMs = performance.now() - startedAt;
      report.completedAt = new Date().toISOString();
      this.lastBootReport = report;

      if (this.settings.boot.bootSummary) {
        log(this.logger, report.degraded ? 'warn' : 'info', '[AxiosServiceProvider] Boot completed.', {
          state: this.state,
          profile: this.settings.profile,
          defaultClient: manager.defaultName,
          configuredClients: this.settings.configuredClients,
          instantiatedClients: [...manager.clients.keys()],
          frozen: this._freezeFutureClients,
          elapsedMs: Number(report.elapsedMs.toFixed(3)),
        });
      }
      dispatch(this.app, report.degraded ? 'axios:provider:degraded' : 'axios:provider:ready', {
        state: this.state,
        profile: this.settings.profile,
        defaultClient: manager.defaultName,
        clients: [...manager.clients.keys()],
        elapsedMs: report.elapsedMs,
      });
      return this;
    } catch (error) {
      this._metrics.bootFailures++;
      this.state = AXIOS_PROVIDER_STATES.FAILED;
      this.lastError = safeError(error, { includeStack: this.settings.instrumentation.includeStack });
      report.ok = false;
      report.elapsedMs = performance.now() - startedAt;
      report.completedAt = new Date().toISOString();
      this.lastBootReport = report;
      dispatch(this.app, 'axios:provider:failed', { phase: 'boot', error: this.lastError, report });

      if (this.settings.boot.failFast || this.settings.required) {
        await this._manager?.close?.({ timeoutMs: this.settings.boot.closeTimeoutMs, force: true }).catch(() => {});
        throw error;
      }
      this.state = AXIOS_PROVIDER_STATES.DEGRADED;
      this._metrics.degradedBoots++;
      this._booted = true;
      log(this.logger, 'error', '[AxiosServiceProvider] Boot degraded; application startup will continue.', this.lastError);
      return this;
    } finally {
      this._metrics.bootDurationMs = performance.now() - startedAt;
      this._bootController = null;
    }
  }

  _preflight() {
    const errors = [];
    const warnings = [];
    const config = this.settings.configuration.value;

    if (!this.settings.configuredClients.includes(this.settings.defaultClient)) {
      errors.push({ code: 'AXIOS_DEFAULT_CLIENT_UNDEFINED', client: this.settings.defaultClient });
    }
    for (const name of [...this.settings.boot.eagerClients, ...this.settings.boot.requiredClients]) {
      if (!this.settings.configuredClients.includes(name)) errors.push({ code: 'AXIOS_CLIENT_UNDEFINED', client: name });
    }
    for (const probe of Object.values(this.settings.health.probes)) {
      if (!this.settings.configuredClients.includes(probe.client)) errors.push({ code: 'AXIOS_PROBE_CLIENT_UNDEFINED', probe: probe.name, client: probe.client });
    }
    for (const name of this.settings.context.trustedClients) {
      if (name !== '*' && !this.settings.configuredClients.includes(name)) {
        errors.push({ code: 'AXIOS_CONTEXT_TRUSTED_CLIENT_UNDEFINED', client: name });
      }
    }

    if (this.settings.production && this.settings.profile === 'compat') {
      warnings.push({ code: 'AXIOS_COMPAT_PROFILE_IN_PRODUCTION', message: 'Use AXIOS_PROFILE=production after compatibility validation.' });
    }
    if (this.settings.production && config.transport?.tls?.rejectUnauthorized === false) {
      errors.push({ code: 'AXIOS_TLS_VERIFICATION_DISABLED', message: 'TLS certificate verification must remain enabled in production.' });
    }
    if (this.settings.production && config.security?.allowCredentialsInUrl === true) {
      errors.push({ code: 'AXIOS_URL_CREDENTIALS_ENABLED', message: 'Credentials embedded in outbound URLs are unsafe.' });
    }
    if (this.settings.production && config.security?.allowPrivateNetworks === true) {
      warnings.push({ code: 'AXIOS_PRIVATE_NETWORKS_ENABLED', message: 'Private-network egress is enabled; constrain allowedHosts and allowedPorts.' });
    }
    if (this.settings.production && config.security?.allowLoopback === true) {
      warnings.push({ code: 'AXIOS_LOOPBACK_ENABLED', message: 'Loopback egress is enabled in production.' });
    }
    if ((this.settings.profile === 'production' || this.settings.profile === 'strict') && !config.security?.allowedHosts?.length) {
      warnings.push({ code: 'AXIOS_ALLOWED_HOSTS_EMPTY', message: 'No outbound host allowlist is configured.' });
    }
    if (
      (this.settings.context.propagateBaggage || this.settings.context.propagateTenant)
      && !this.settings.context.trustedClients.length
    ) {
      warnings.push({
        code: 'AXIOS_CONTEXT_TRUSTED_CLIENTS_EMPTY',
        message: 'Sensitive context propagation is enabled but no trusted clients are configured; baggage and tenant metadata will not be forwarded.',
      });
    }

    if (errors.length) {
      throw new AxiosProviderError('Axios provider preflight failed.', {
        code: 'AXIOS_PROVIDER_PREFLIGHT_FAILED', phase: 'preflight', details: { errors, warnings },
      });
    }
    return { ok: true, errors, warnings };
  }

  async _eagerClients(signal = null) {
    const required = new Set(this.settings.boot.requiredClients);
    const results = await mapConcurrent(this.settings.boot.eagerClients, this.settings.boot.concurrency, async (name) => {
      if (signal?.aborted) throw signal.reason || new AxiosProviderError('Axios eager boot was aborted.', {
        code: 'AXIOS_PROVIDER_ABORTED', phase: 'eager-clients',
      });
      try {
        const client = this.client(name);
        const health = client.health.check();
        if (!health.live) throw new AxiosProviderError(`Axios client [${name}] is not live after construction.`, {
          code: 'AXIOS_CLIENT_NOT_LIVE', phase: 'eager-clients', details: health,
        });
        this._metrics.clientsEagered++;
        return { name, ok: true, health };
      } catch (error) {
        if (required.has(name)) throw error;
        return { name, ok: false, error: safeError(error) };
      }
    });
    return { clients: results, ok: results.every((entry) => entry.ok) };
  }

  async instantiateConfiguredClients() {
    if (!this.settings.enabled) return [];
    return await mapConcurrent(this.settings.configuredClients, this.settings.boot.concurrency, async (name) => {
      const client = this.client(name);
      return { name, health: client.health.check() };
    });
  }

  _freezeInstantiatedClients() {
    if (!this._manager) return { frozen: [] };
    const frozen = [];
    for (const [name, client] of this._manager.clients) {
      if (!client.frozen) client.freeze();
      frozen.push(name);
    }
    return { frozen };
  }

  /* ---------------------------------------------------------------------- */
  /* Health, readiness and diagnostics                                       */
  /* ---------------------------------------------------------------------- */

  async health(clientOrOptions = null, maybeOptions = {}) {
    this._metrics.healthChecks++;
    const requestedClient = typeof clientOrOptions === 'string' ? clientOrOptions : null;
    const options = isPlainObject(clientOrOptions) ? clientOrOptions : maybeOptions;
    const instantiate = options.instantiate === true;
    const probe = options.probe === true;
    const checkedAt = Date.now();

    if (!this.settings.enabled) {
      const result = {
        ok: !this.settings.required,
        enabled: false,
        required: this.settings.required,
        state: this.state,
        clients: {},
        checkedAt,
      };
      this.lastHealth = result;
      return result;
    }

    const manager = instantiate || this._manager ? this.manager() : null;
    let names;
    if (requestedClient) names = [requestedClient];
    else if (options.clients) names = list(options.clients);
    else if (instantiate || this.settings.health.instantiateConfigured) names = this.settings.configuredClients;
    else names = manager ? [...manager.clients.keys()] : [];

    const clients = {};
    for (const name of names) {
      try {
        const current = instantiate ? this.client(name) : manager?.clients?.get(name) || null;
        clients[name] = current
          ? current.health.check()
          : { ok: true, live: true, ready: false, lazy: true, configured: this.settings.configuredClients.includes(name) };
      } catch (error) {
        clients[name] = { ok: false, live: false, ready: false, error: safeError(error) };
      }
    }

    const probes = probe ? await this._runProbes({ onlyClient: requestedClient, signal: options.signal }) : {};
    const clientOk = Object.values(clients).every((entry) => entry?.ok !== false);
    const probeOk = Object.values(probes).every((entry) => entry?.ok !== false || entry?.required === false);
    const providerOk = ![AXIOS_PROVIDER_STATES.FAILED, AXIOS_PROVIDER_STATES.CLOSED].includes(this.state);
    const result = {
      ok: providerOk && clientOk && probeOk,
      enabled: true,
      required: this.settings.required,
      state: this.state,
      defaultClient: this.settings.defaultClient,
      clients,
      probes,
      manager: manager ? { closed: manager.closed, instantiated: [...manager.clients.keys()] } : { lazy: true },
      checkedAt,
    };
    if (!result.ok) this._metrics.healthFailures++;
    this._metrics.lastHealthAt = checkedAt;
    this.lastHealth = result;
    return result;
  }

  async readiness(options = {}) {
    if (!this.settings.health.enabled) return { ok: true, skipped: true, reason: 'health-disabled' };
    const instantiate = options.instantiate === true
      || this.settings.required
      || this.settings.boot.requiredClients.length > 0;
    const clients = this.settings.boot.requiredClients.length
      ? this.settings.boot.requiredClients
      : instantiate ? [this.settings.defaultClient] : undefined;
    const health = await this.health({
      ...options,
      instantiate,
      clients,
      probe: options.probe ?? this.settings.health.probeOnReadiness,
    });
    const lifecycleReady = [AXIOS_PROVIDER_STATES.READY, AXIOS_PROVIDER_STATES.DEGRADED, AXIOS_PROVIDER_STATES.DISABLED].includes(this.state)
      || (options.allowBooting === true && this.state === AXIOS_PROVIDER_STATES.BOOTING);
    const degradedAccepted = this.state !== AXIOS_PROVIDER_STATES.DEGRADED || !this.settings.health.failOnDegraded;
    return {
      ...health,
      ok: health.ok && lifecycleReady && degradedAccepted,
      lifecycleReady,
      degradedAccepted,
      critical: this.settings.health.critical,
    };
  }

  async liveness() {
    const liveState = ![AXIOS_PROVIDER_STATES.FAILED, AXIOS_PROVIDER_STATES.CLOSED].includes(this.state);
    const clients = {};
    if (this._manager) {
      for (const [name, client] of this._manager.clients) clients[name] = client.health.check();
    }
    return {
      ok: liveState && Object.values(clients).every((entry) => entry.live !== false),
      state: this.state,
      enabled: this.settings.enabled,
      clients,
      checkedAt: Date.now(),
    };
  }

  async _runProbes(options = {}) {
    const output = {};
    const probes = Object.values(this.settings.health.probes)
      .filter((probe) => !options.onlyClient || probe.client === options.onlyClient);
    await mapConcurrent(probes, this.settings.boot.concurrency, async (probe) => {
      const startedAt = performance.now();
      this._metrics.probes++;
      try {
        const client = this.client(probe.client);
        const response = await withTimeout(client.request({
          method: probe.method,
          url: probe.url,
          headers: probe.headers,
          cache: false,
          responseType: 'buffer',
          throwHttpErrors: false,
          retry: { enabled: false, maxAttempts: 1 },
          timeout: {
            queueMs: probe.timeoutMs,
            connectMs: probe.timeoutMs,
            headersMs: probe.timeoutMs,
            bodyIdleMs: probe.timeoutMs,
            totalMs: probe.timeoutMs,
          },
          signal: options.signal,
        }), probe.timeoutMs, `Axios health probe [${probe.name}]`, options.signal);
        const ok = probe.statuses.includes(Number(response.status));
        output[probe.name] = {
          ok,
          required: probe.required,
          client: probe.client,
          url: redactUrl(response.url || probe.url),
          method: probe.method,
          status: response.status,
          durationMs: performance.now() - startedAt,
        };
        if (!ok) this._metrics.probeFailures++;
      } catch (error) {
        this._metrics.probeFailures++;
        output[probe.name] = {
          ok: false,
          required: probe.required,
          client: probe.client,
          url: redactUrl(probe.url),
          method: probe.method,
          durationMs: performance.now() - startedAt,
          error: safeError(error),
        };
      }
    });
    this._metrics.lastProbeAt = Date.now();
    return output;
  }

  _registerReadiness() {
    if (!this.settings.integrations.readiness.enabled || !this.settings.health.enabled) return { enabled: false };
    this._unregisterReadiness();
    const registry = safeResolve(this.app, 'app.readiness', null);
    if (!registry || typeof registry.register !== 'function') return { enabled: true, registered: false, reason: 'registry-unavailable' };
    this._readinessRegistry = registry;
    const readinessName = this.settings.integrations.readiness.name;
    const livenessName = `${readinessName}.liveness`;
    registry.register(readinessName, () => this.readiness(), {
      critical: this.settings.health.critical,
      timeoutMs: this.settings.health.timeoutMs,
      tags: ['readiness', 'axios', 'outbound-http'],
    });
    registry.register(livenessName, () => this.liveness(), {
      critical: true,
      timeoutMs: this.settings.health.timeoutMs,
      tags: ['liveness', 'axios', 'outbound-http'],
    });
    this._readinessNames = [readinessName, livenessName];
    return { enabled: true, registered: true, names: [...this._readinessNames] };
  }

  _unregisterReadiness() {
    for (const name of this._readinessNames) {
      try { this._readinessRegistry?.unregister?.(name); } catch {}
    }
    this._readinessNames = [];
    this._readinessRegistry = null;
  }

  _startHealthHeartbeat() {
    this._stopHealthHeartbeat();
    const intervalMs = this.settings.health.heartbeatMs;
    if (!this.settings.health.enabled || intervalMs <= 0) return;
    let running = false;
    this._healthTimer = setInterval(async () => {
      if (running || [AXIOS_PROVIDER_STATES.CLOSING, AXIOS_PROVIDER_STATES.CLOSED].includes(this.state)) return;
      running = true;
      try {
        const health = await this.readiness({ probe: false });
        dispatch(this.app, health.ok ? 'axios:health' : 'axios:degraded', health);
        if (!health.ok) log(this.logger, 'warn', '[AxiosServiceProvider] Outbound HTTP readiness is degraded.', health);
      } catch (error) {
        dispatch(this.app, 'axios:health:error', { error: safeError(error) });
      } finally {
        running = false;
      }
    }, intervalMs);
    this._healthTimer.unref?.();
  }

  _stopHealthHeartbeat() {
    if (this._healthTimer) clearInterval(this._healthTimer);
    this._healthTimer = null;
  }

  clientInventory() {
    const manager = this._manager;
    const instantiated = manager ? [...manager.clients.keys()] : [];
    return {
      ok: this.state !== AXIOS_PROVIDER_STATES.FAILED,
      state: this.state,
      default: this.settings.defaultClient,
      configured: [...this.settings.configuredClients],
      eager: [...this.settings.boot.eagerClients],
      required: [...this.settings.boot.requiredClients],
      instantiated,
      clients: Object.fromEntries(this.settings.configuredClients.map((name) => {
        const client = manager?.clients?.get(name) || null;
        return [name, {
          configured: true,
          instantiated: !!client,
          frozen: client?.frozen === true,
          state: client?.state || 'lazy',
          profile: client?.configuration?.get?.('profile') || this.settings.profile,
          baseURL: redactUrl(client?.configuration?.get?.('baseURL') || this.settings.axiosConfig.clients?.[name]?.baseURL || this.settings.axiosConfig.baseURL || '') || null,
        }];
      })),
    };
  }

  pools(clientName = null, options = {}) {
    const manager = options.instantiate ? this.manager() : this._manager;
    const names = clientName
      ? [clientName]
      : manager ? [...manager.clients.keys()] : [];
    const clients = {};
    for (const name of names) {
      try {
        const client = options.instantiate ? this.client(name) : manager?.clients?.get(name);
        clients[name] = client ? {
          state: client.state,
          scheduler: client.scheduler.snapshot(),
          transports: client.transports.diagnostics(),
          circuits: client.circuits.snapshot(),
          workers: client.jsonWorkers.snapshot(),
        } : { state: 'lazy' };
      } catch (error) {
        clients[name] = { state: 'error', error: safeError(error) };
      }
    }
    return { ok: Object.values(clients).every((entry) => !entry.error), state: this.state, clients };
  }

  metrics() {
    const clients = {};
    if (this._manager) {
      for (const [name, client] of this._manager.clients) clients[name] = client.metrics.snapshot();
    }
    return {
      provider: {
        ...this._metrics,
        uptimeMs: Date.now() - this._metrics.createdAt,
        state: this.state,
      },
      clients,
    };
  }

  prometheus() {
    const prefix = String(this.settings.axiosConfig.observability?.prefix || 'rawnode_axios').replace(/[^a-zA-Z0-9_:]/g, '_');
    const lines = [
      `# TYPE ${prefix}_provider_state gauge`,
      `${prefix}_provider_state{state="${escapeLabel(this.state)}"} 1`,
      `${prefix}_provider_clients_created_total ${this._metrics.clientsCreated}`,
      `${prefix}_provider_client_creation_failures_total ${this._metrics.clientCreationFailures}`,
      `${prefix}_provider_health_checks_total ${this._metrics.healthChecks}`,
      `${prefix}_provider_health_failures_total ${this._metrics.healthFailures}`,
      `${prefix}_provider_probe_failures_total ${this._metrics.probeFailures}`,
      `${prefix}_provider_extension_failures_total ${this._metrics.extensionFailures}`,
      `${prefix}_provider_context_propagations_total ${this._metrics.contextPropagations}`,
      `${prefix}_provider_context_headers_total ${this._metrics.contextHeaders}`,
    ];
    if (this._manager) {
      for (const [name, client] of this._manager.clients) {
        const text = client.metrics.prometheus();
        for (const line of text.split('\n')) {
          if (!line || line.startsWith('#')) continue;
          lines.push(addLabel(line, 'client', name));
        }
        const health = client.health.check();
        lines.push(`${prefix}_client_ready{client="${escapeLabel(name)}"} ${health.ready ? 1 : 0}`);
        lines.push(`${prefix}_client_degraded{client="${escapeLabel(name)}"} ${health.degraded ? 1 : 0}`);
      }
    }
    return `${lines.join('\n')}\n`;
  }

  safeSettings() {
    return redact({
      enabled: this.settings.enabled,
      required: this.settings.required,
      environment: this.settings.environment,
      production: this.settings.production,
      profile: this.settings.profile,
      defaultClient: this.settings.defaultClient,
      configuredClients: this.settings.configuredClients,
      boot: this.settings.boot,
      health: { ...this.settings.health, probes: this.settings.health.probes },
      context: this.settings.context,
      integrations: this.settings.integrations,
      commands: this.settings.commands,
      testing: this.settings.testing,
      bindings: this.settings.bindings,
    });
  }

  recommendations() {
    const output = [];
    const config = this.settings.configuration.value;
    if (this.settings.production && this.settings.profile === 'compat') {
      output.push({ level: 'warning', code: 'AXIOS_PROFILE_COMPAT', message: 'Use the production profile after compatibility validation.' });
    }
    if (this.settings.production && config.transport.tls.rejectUnauthorized === false) {
      output.push({ level: 'error', code: 'AXIOS_TLS_VERIFY_DISABLED', message: 'Enable TLS certificate verification.' });
    }
    if ((this.settings.profile === 'production' || this.settings.profile === 'strict') && !config.security.allowedHosts.length) {
      output.push({ level: 'warning', code: 'AXIOS_HOST_ALLOWLIST_EMPTY', message: 'Define AXIOS_ALLOWED_HOSTS for least-privilege outbound access.' });
    }
    if (this.settings.production && (config.security.allowPrivateNetworks || config.security.allowLoopback)) {
      output.push({ level: 'warning', code: 'AXIOS_INTERNAL_EGRESS_ENABLED', message: 'Private or loopback egress is enabled in production.' });
    }
    if (!config.circuitBreaker.enabled) {
      output.push({ level: 'info', code: 'AXIOS_CIRCUIT_BREAKER_DISABLED', message: 'Enable the circuit breaker for failure isolation.' });
    }
    if (!config.observability.enabled) {
      output.push({ level: 'warning', code: 'AXIOS_OBSERVABILITY_DISABLED', message: 'Enable outbound HTTP metrics and diagnostics.' });
    }
    if (this.settings.required && !Object.keys(this.settings.health.probes).length) {
      output.push({ level: 'info', code: 'AXIOS_REQUIRED_WITHOUT_PROBES', message: 'Required mode currently validates runtime readiness only; configure explicit upstream health probes for dependency readiness.' });
    }
    if (this.settings.integrations.cache.enabled) {
      output.push({ level: 'info', code: 'AXIOS_RAWNODE_CACHE_ADAPTER_MANUAL', message: 'The RawNode Cache adapter is exposed for persistence integrations; the built-in synchronous HTTP cache remains process-local unless a full HttpCache implementation is injected.' });
    }
    if (
      (this.settings.context.propagateBaggage || this.settings.context.propagateTenant)
      && !this.settings.context.trustedClients.length
    ) {
      output.push({ level: 'warning', code: 'AXIOS_CONTEXT_TRUSTED_CLIENTS_EMPTY', message: 'Sensitive context propagation is enabled but no trusted named clients are configured.' });
    }
    if (this.settings.context.trustedClients.includes('*')) {
      output.push({ level: 'warning', code: 'AXIOS_CONTEXT_TRUSTS_ALL_CLIENTS', message: 'Baggage and tenant metadata may be sent through every named client; prefer an explicit trusted-client list.' });
    }
    return output;
  }

  snapshot() {
    return {
      ok: this.state !== AXIOS_PROVIDER_STATES.FAILED,
      provider: 'rawnode.axios.enterprise',
      state: this.state,
      settings: this.settings ? this.safeSettings() : null,
      inventory: this.settings ? this.clientInventory() : null,
      manager: this._manager ? {
        closed: this._manager.closed,
        default: this._manager.defaultName,
        definitions: [...this._manager.definitions.keys()],
        instantiated: [...this._manager.clients.keys()],
      } : { state: 'lazy' },
      integrations: {
        applicationHelpers: this._helperRecords.map((record) => record.name),
        observedClients: this._clientDisposers.size,
        rawNodeCacheAdapter: !!this._rawNodeCacheAdapter,
      },
      readiness: { registered: [...this._readinessNames] },
      metrics: { ...this._metrics },
      recommendations: this.settings ? this.recommendations() : [],
      lastError: this.lastError,
      lastHealth: this.lastHealth,
      lastBootReport: this.lastBootReport,
      startedAt: this.startedAt || null,
      readyAt: this.readyAt || null,
      closedAt: this.closedAt || null,
    };
  }

  async diagnostics(options = {}) {
    const health = await this.health(options.client || null, {
      instantiate: options.instantiate === true,
      probe: options.probe === true,
      signal: options.signal,
    }).catch((error) => ({ ok: false, error: safeError(error) }));
    const managerDiagnostics = this._manager?.diagnostics?.() || null;
    return {
      ...this.snapshot(),
      health,
      configuration: this.settings.configuration.toJSON(),
      manager: managerDiagnostics || { state: 'lazy' },
      pools: this.pools(options.client || null),
    };
  }

  async doctor(options = {}) {
    const diagnostics = await this.diagnostics(options);
    const checks = [
      { name: 'provider-state', ok: ![AXIOS_PROVIDER_STATES.FAILED, AXIOS_PROVIDER_STATES.CLOSED].includes(this.state), state: this.state },
      { name: 'configuration', ok: !!this.settings?.configuration, profile: this.settings?.profile },
      { name: 'health', ok: diagnostics.health?.ok !== false, health: diagnostics.health },
      { name: 'tls-verification', ok: this.settings.configuration.get('transport.tls.rejectUnauthorized') !== false },
      { name: 'url-credentials', ok: this.settings.configuration.get('security.allowCredentialsInUrl') !== true },
    ];
    return {
      ok: checks.every((check) => check.ok),
      checkedAt: new Date().toISOString(),
      checks,
      diagnostics,
      recommendations: this.recommendations(),
    };
  }

  /* ---------------------------------------------------------------------- */
  /* Teardown                                                                */
  /* ---------------------------------------------------------------------- */

  teardown(context = {}) {
    if (this.state === AXIOS_PROVIDER_STATES.CLOSED) return Promise.resolve(this.snapshot());
    if (this._closePromise) return this._closePromise;
    const operation = this._teardown(context);
    const shared = operation.finally(() => {
      if (this._closePromise === shared) this._closePromise = null;
    });
    this._closePromise = shared;
    return shared;
  }

  async _teardown(context = {}) {
    const startedAt = performance.now();
    this._metrics.closeTotal++;
    this.state = AXIOS_PROVIDER_STATES.CLOSING;
    this._bootController?.abort?.(new AxiosProviderError('Axios provider is shutting down.', {
      code: 'AXIOS_PROVIDER_SHUTDOWN', phase: 'teardown',
    }));
    this._stopHealthHeartbeat();
    this._unregisterReadiness();

    const bootPromise = this._bootPromise;
    if (bootPromise) {
      try {
        await withTimeout(
          Promise.resolve(bootPromise).catch(() => null),
          Math.min(this.settings?.boot?.closeTimeoutMs || 10_000, 5_000),
          'Axios provider boot cancellation',
          context.signal || null,
        );
      } catch (error) {
        log(this.logger, 'warn', '[AxiosServiceProvider] Boot did not settle before shutdown; forcing owned-client cleanup.', safeError(error));
      }
    }

    for (const [client, disposers] of this._clientDisposers) {
      for (const dispose of disposers) { try { dispose(); } catch {} }
      this._clientDisposers.delete(client);
    }

    try {
      if (this._manager) {
        await withTimeout(
          this._manager.close({
            timeoutMs: this.settings.boot.closeTimeoutMs,
            force: context.force === true,
          }),
          this.settings.boot.closeTimeoutMs,
          'Axios provider shutdown',
          context.signal || null,
        );
      }
      this.state = AXIOS_PROVIDER_STATES.CLOSED;
      this.closedAt = Date.now();
      this._metrics.lastCloseAt = this.closedAt;
      dispatch(this.app, 'axios:provider:closed', { ok: true });
      return this.snapshot();
    } catch (error) {
      this._metrics.closeFailures++;
      this.lastError = safeError(error, { includeStack: this.settings?.instrumentation?.includeStack });
      for (const client of this._manager?.clients?.values?.() || []) {
        try { client.destroy?.(); } catch {}
      }
      this.state = AXIOS_PROVIDER_STATES.CLOSED;
      this.closedAt = Date.now();
      dispatch(this.app, 'axios:provider:close-failed', { error: this.lastError });
      log(this.logger, 'warn', '[AxiosServiceProvider] Shutdown did not complete cleanly.', this.lastError);
      if (context.throwOnError === true) throw error;
      return this.snapshot();
    } finally {
      restoreOwnedHelpers(this._helperRecords);
      this._facade = null;
      this._rawNodeCacheAdapter = null;
      this._metrics.closeDurationMs = performance.now() - startedAt;
    }
  }

  async [Symbol.asyncDispose]() {
    await this.teardown();
  }

  close(context = {}) { return this.teardown(context); }
  shutdown(context = {}) { return this.teardown(context); }
}

function extensionApplies(definition, clientName) {
  if (!definition || typeof definition !== 'object') return true;
  const clients = list(definition.clients || definition.client || []);
  if (!clients.length) return true;
  return clients.includes('*') || clients.includes(String(clientName));
}

function anySignal(signals) {
  const valid = signals.filter(Boolean);
  if (!valid.length) return null;
  if (valid.length === 1) return valid[0];
  if (typeof AbortSignal.any === 'function') return AbortSignal.any(valid);
  const controller = new AbortController();
  for (const signal of valid) {
    if (signal.aborted) { controller.abort(signal.reason); break; }
    signal.addEventListener('abort', () => controller.abort(signal.reason), { once: true });
  }
  return controller.signal;
}

function escapeLabel(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
}

function addLabel(line, name, value) {
  const match = String(line).match(/^([a-zA-Z_:][a-zA-Z0-9_:]*)(\{[^}]*\})?\s+(.+)$/);
  if (!match) return line;
  const labels = match[2]
    ? `{${match[2].slice(1, -1)}${match[2].length > 2 ? ',' : ''}${name}="${escapeLabel(value)}"}`
    : `{${name}="${escapeLabel(value)}"}`;
  return `${match[1]}${labels} ${match[3]}`;
}

export default AxiosServiceProvider;

'use strict';

// src/foundation/providers/LoggerServiceProvider.js

import { inspect } from 'node:util';
import { allowsBackgroundAutoStart } from '../lifecycle/InvocationContext.js';
import {
  LoggerConfiguration,
  LoggerConfigurationError,
  ChannelManager,
  SwappableLogger,
  ProcessErrorHandler,
  LoggerHealth,
  NullLogger,
  createHttpLoggingMiddleware,
  EventLoggingBridge,
  runDoctor,
} from '#logger';

/* -------------------------------------------------------------------------- */
/* Constants                                                                  */
/* -------------------------------------------------------------------------- */

const LEVELS = Object.freeze([
  'emergency', 'alert', 'critical', 'error', 'urgent', 'priority', 'warn',
  'notice', 'success', 'info', 'debug', 'metric', 'metrics', 'important',
]);

const LEVEL_VALUES = Object.freeze(Object.fromEntries(LEVELS.map((level, index) => [level, index])));

const CONSOLE_METHOD = Object.freeze({
  emergency: 'error', alert: 'error', critical: 'error', error: 'error', urgent: 'error',
  priority: 'warn', warn: 'warn', notice: 'log', success: 'log', info: 'log',
  debug: 'debug', metric: 'log', metrics: 'log', important: 'log',
});

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enable', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disable', 'disabled']);
const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const BUILT_IN_DRIVERS = new Set([
  'console', 'stdout', 'stderr', 'file', 'daily', 'audit', 'memory', 'null',
  'silent', 'redis', 'redis-stream', 'tcp', 'tls', 'udp', 'http', 'http-batch', 'stack',
]);
const LOGGER_DRIVER_TAG = 'logger.driver';
const SENSITIVE_KEY = /(?:secret|token|password|passwd|private[_-]?key|api[_-]?key|credential|authorization|cookie|pepper)/i;
const PLACEHOLDER_SECRET = /^(?:change[_-]?me|replace[_-]?me|default[_-]?secret|rawnode-dev-secret|super_secret|secret|changeme)/i;
const FORMATTER_NAMES = new Set(['text', 'json', 'ndjson', 'jsonl', 'json-lines', 'newline-delimited-json', 'logfmt', 'log-fmt']);

/* -------------------------------------------------------------------------- */
/* Error                                                                      */
/* -------------------------------------------------------------------------- */

export class LoggerProviderError extends Error {
  constructor(message, options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = 'LoggerProviderError';
    this.code = options.code || 'LOGGER_PROVIDER_ERROR';
    this.phase = options.phase || null;
    this.diagnostics = options.diagnostics || [];
    this.health = options.health || null;
  }
}

/* -------------------------------------------------------------------------- */
/* Safe utilities                                                             */
/* -------------------------------------------------------------------------- */

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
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

  const output = Object.create(null);
  seen.set(value, output);
  for (const [key, item] of Object.entries(value)) {
    if (!BLOCKED_KEYS.has(key)) output[key] = clone(item, seen);
  }
  return output;
}

function deepMerge(base, override) {
  if (!isPlainObject(base)) return clone(override);
  const output = clone(base);
  if (!isPlainObject(override)) return output;

  for (const [key, value] of Object.entries(override)) {
    if (BLOCKED_KEYS.has(key)) continue;
    output[key] = isPlainObject(value) && isPlainObject(output[key])
      ? deepMerge(output[key], value)
      : clone(value);
  }
  return output;
}

function deepGet(value, path, fallback = undefined) {
  if (!path) return value === undefined ? fallback : value;
  const parts = Array.isArray(path) ? path : String(path).split('.').filter(Boolean);
  let current = value;
  for (const part of parts) {
    if (current == null || !Object.prototype.hasOwnProperty.call(current, part)) return fallback;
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
  if (value == null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function parseOptionalBool(value) {
  if (value == null || value === '') return undefined;
  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return undefined;
}

function parseInteger(value, fallback, options = {}) {
  const number = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(number)) return fallback;
  const minimum = options.min ?? Number.MIN_SAFE_INTEGER;
  const maximum = options.max ?? Number.MAX_SAFE_INTEGER;
  return Math.min(maximum, Math.max(minimum, Math.trunc(number)));
}

function parseList(value, fallback = []) {
  if (Array.isArray(value)) return value.map((item) => String(item).trim()).filter(Boolean);
  if (value == null || value === '') return [...fallback];
  return String(value).split(',').map((item) => item.trim()).filter(Boolean);
}

function envString(name, fallback = undefined) {
  const value = process.env[name];
  return value == null || value === '' ? fallback : String(value).trim();
}

function envOptionalBool(name) {
  return parseOptionalBool(process.env[name]);
}

function envInteger(name, fallback, options = {}) {
  const value = process.env[name];
  return value == null || value === '' ? fallback : parseInteger(value, fallback, options);
}

function normalizeLevel(value, fallback = 'info') {
  const level = String(value || fallback).trim().toLowerCase();
  return LEVEL_VALUES[level] === undefined ? fallback : level;
}

function safeHas(app, key) {
  try {
    if (typeof app?.container?.has === 'function') return app.container.has(key);
    if (typeof app?.has === 'function') return app.has(key);
  } catch {}
  return false;
}

function safeResolve(app, key, fallback = null) {
  try {
    if (typeof app?.resolve === 'function') {
      const value = app.resolve(key);
      return value === undefined ? fallback : value;
    }
    if (typeof app?.container?.resolve === 'function') {
      const value = app.container.resolve(key);
      return value === undefined ? fallback : value;
    }
  } catch {}
  return fallback;
}

function bindInstance(app, key, value) {
  const attempts = [
    () => app?.instance?.(key, value),
    () => app?.container?.instance?.(key, value),
    () => app?.singleton?.(key, () => value),
    () => app?.container?.singleton?.(key, () => value),
  ];

  let lastError = null;
  for (const attempt of attempts) {
    try {
      const result = attempt();
      if (result !== undefined || safeHas(app, key)) return value;
    } catch (error) {
      lastError = error;
    }
  }

  throw new LoggerProviderError(`RawNode cannot bind logger service [${key}].`, {
    code: 'LOGGER_BINDING_FAILED',
    phase: 'register',
    cause: lastError,
  });
}

function tryBind(app, key, value) {
  try { return bindInstance(app, key, value); } catch { return null; }
}

function tryAlias(app, alias, target, fallbackValue) {
  try {
    if (typeof app?.container?.alias === 'function') {
      app.container.alias(alias, target);
      return true;
    }
    if (typeof app?.alias === 'function') {
      app.alias(alias, target);
      return true;
    }
  } catch {}
  return tryBind(app, alias, fallbackValue) !== null;
}

function tryTag(app, key, ...tags) {
  try {
    if (typeof app?.container?.tag === 'function') {
      app.container.tag(key, ...tags);
      return true;
    }
    if (typeof app?.tag === 'function') {
      app.tag(key, ...tags);
      return true;
    }
  } catch {}
  return false;
}

function safeTagged(app, tag) {
  const output = [];
  const seen = new Set();

  const push = (value) => {
    if (value == null) return;
    const values = Array.isArray(value)
      ? value
      : (typeof value !== 'string' && typeof value?.[Symbol.iterator] === 'function' ? [...value] : [value]);
    for (const item of values) {
      const identity = typeof item === 'object' || typeof item === 'function' ? item : `${typeof item}:${String(item)}`;
      if (seen.has(identity)) continue;
      seen.add(identity);
      output.push(item);
    }
  };

  for (const target of [app, app?.container]) {
    for (const method of ['tagged', 'resolveTagged', 'getTagged', 'makeTagged']) {
      try {
        if (typeof target?.[method] === 'function') push(target[method](tag));
      } catch {}
    }
  }

  return output;
}

function resolveEvents(app) {
  const events = safeResolve(app, 'events', null);
  if (!events) return null;
  if (typeof events.dispatch !== 'function' && typeof events.emit !== 'function') return null;
  return events;
}

function dispatch(events, event, payload) {
  if (!events) return;
  try {
    const result = typeof events.dispatch === 'function'
      ? events.dispatch(event, payload)
      : events.emit?.(event, payload);
    if (result && typeof result.then === 'function') result.catch(() => {});
  } catch {
    // Logger lifecycle events are best-effort and must never break logging.
  }
}

function safeError(error, includeStack = false) {
  if (!error) return null;
  return {
    name: error.name || 'Error',
    code: error.code,
    message: error.message || String(error),
    ...(includeStack && error.stack ? { stack: error.stack } : {}),
  };
}

function withTimeout(work, timeoutMs, label) {
  const timeout = Number(timeoutMs || 0);
  if (!(timeout > 0)) return Promise.resolve(work);

  let timer;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const error = new LoggerProviderError(`${label} timed out after ${timeout}ms.`, {
        code: 'LOGGER_LIFECYCLE_TIMEOUT',
      });
      error.timeoutMs = timeout;
      reject(error);
    }, timeout);
    timer.unref?.();
  });

  return Promise.race([Promise.resolve(work), timeoutPromise]).finally(() => clearTimeout(timer));
}

function rejectedFromSettled(results) {
  return Array.isArray(results) ? results.filter((result) => result?.status === 'rejected') : [];
}

function assertSettled(results, label) {
  const rejected = rejectedFromSettled(results);
  if (!rejected.length) return results;
  throw new LoggerProviderError(`${label} failed for ${rejected.length} logger target(s).`, {
    code: 'LOGGER_LIFECYCLE_FAILED',
    cause: rejected[0].reason,
    diagnostics: rejected.map((result) => safeError(result.reason, true)),
  });
}

function redactConfiguration(value, seen = new WeakMap()) {
  if (value == null || typeof value !== 'object') return value;
  if (seen.has(value)) return '[Circular]';
  if (Array.isArray(value)) {
    const output = [];
    seen.set(value, output);
    for (const item of value) output.push(redactConfiguration(item, seen));
    return output;
  }

  const output = Object.create(null);
  seen.set(value, output);
  for (const [key, item] of Object.entries(value)) {
    if (BLOCKED_KEYS.has(key)) continue;
    output[key] = SENSITIVE_KEY.test(key) && item != null && item !== ''
      ? '[REDACTED]'
      : redactConfiguration(item, seen);
  }
  return output;
}

function isPlaceholderSecret(value) {
  return typeof value === 'string' && PLACEHOLDER_SECRET.test(value.trim());
}

function loggerCall(logger, level, message, data = undefined, options = undefined) {
  try {
    const method = logger?.[level];
    if (typeof method === 'function') return method.call(logger, message, data, options);
    return logger?.log?.(level, message, data, options);
  } catch {
    try {
      const method = console[CONSOLE_METHOD[level] || 'log'] || console.log;
      method.call(console, message, data ?? '');
    } catch {}
    return undefined;
  }
}

/* -------------------------------------------------------------------------- */
/* Bootstrap logger                                                           */
/* -------------------------------------------------------------------------- */

class BootstrapLoggerView {
  constructor(logger, options = {}) {
    this.logger = logger;
    this.context = Object.freeze({ ...(options.context || {}) });
    this.channelName = options.channel || null;
    this.fixedLevel = options.level || null;
    this.error = options.error || null;
    this.disabled = options.disabled === true;
  }

  log(level, message, data = null, options = {}) {
    if (this.disabled) return false;
    return this.logger.log(this.fixedLevel || level, message, data, {
      ...options,
      channel: options.channel || this.channelName || undefined,
      context: { ...this.context, ...(options.context || {}) },
      error: options.error || this.error || undefined,
    });
  }

  logAsync(level, message, data = null, options = {}) {
    return Promise.resolve(this.log(level, message, data, options));
  }

  child(context = {}, options = {}) {
    return new BootstrapLoggerView(this.logger, {
      context: { ...this.context, ...(context || {}) },
      channel: options.channel || this.channelName,
      level: options.level || this.fixedLevel,
      error: options.error || this.error,
      disabled: options.disabled ?? this.disabled,
    });
  }

  with(context = {}) { return this.child(context); }
  withTags() { return this; }
  channel(name) { return this.child({}, { channel: String(name || 'application') }); }
  at(level) { return this.child({}, { level }); }
  withError(error, context = {}) { return this.child(context, { error }); }
  when(condition) { return condition ? this : this.child({}, { disabled: true }); }
  sample() { return this; }
  once() { return this; }
  rateLimit() { return this; }
  forRequest(req, extra = {}) {
    return this.child({
      requestId: req?.requestId || req?.id,
      method: req?.method,
      path: req?.path || req?.url,
      ...extra,
    });
  }
  forJob(job, extra = {}) {
    return this.child({ jobId: job?.id || job?.jobId, queue: job?.queue || job?.queueName, ...extra });
  }
  runWithContext(_context, callback, ...args) { return callback(...args); }
  getContext() { return this.context; }
  isLevelEnabled(level) { return !this.disabled && this.logger.isLevelEnabled(this.fixedLevel || level); }
  ready() { return Promise.resolve(this); }
  flush() { return Promise.resolve(); }
  reopen() { return Promise.resolve(false); }
  close() { return Promise.resolve(); }
  health() { return this.logger.health(); }
  stats() { return this.logger.stats(); }
  levels() { return [...LEVELS]; }
  diagnosticsSnapshot() { return []; }
  metricsSnapshot() { return {}; }
  prometheus() { return ''; }
  toPrometheus() { return ''; }
  time(label, context = {}) { return this.logger.time(label, { ...this.context, ...context }); }
  measure(label, operation, context = {}, options = {}) {
    return this.logger.measure(label, operation, { ...this.context, ...context }, options);
  }
}

for (const level of LEVELS) {
  BootstrapLoggerView.prototype[level] = function bootstrapLevel(message, data, options) {
    return this.log(level, message, data, options);
  };
}

class BootstrapConsoleLogger extends BootstrapLoggerView {
  constructor(options = {}) {
    super(null);
    this.logger = this;
    this.level = normalizeLevel(options.level, 'debug');
    this.prefix = options.prefix || '[RawNode] ';
    this.output = options.console || console;
    this.createdAt = Date.now();
  }

  setLevel(level) { this.level = normalizeLevel(level, this.level); return this; }

  isLevelEnabled(level) {
    return LEVEL_VALUES[normalizeLevel(level, 'info')] <= LEVEL_VALUES[this.level];
  }

  log(level, message, data = null, options = {}) {
    const normalized = normalizeLevel(level, 'info');
    if (!this.isLevelEnabled(normalized)) return false;

    let resolved = message;
    try { if (typeof resolved === 'function') resolved = resolved(); }
    catch (error) { resolved = `[lazy log message failed: ${error?.message || error}]`; }

    const error = options.error || (resolved instanceof Error ? resolved : null);
    if (resolved instanceof Error) resolved = resolved.message;
    if (resolved && typeof resolved === 'object') {
      data = data == null ? resolved : data;
      resolved = resolved.message || '[object]';
    }

    const context = options.context && Object.keys(options.context).length
      ? ` context=${inspect(options.context, { depth: 4, colors: false, breakLength: 160 })}`
      : '';
    const details = data == null ? '' : ` => ${inspect(data, { depth: 5, colors: false, breakLength: 160 })}`;
    const errorText = error ? `\n${error.stack || error.message || String(error)}` : '';
    const channel = options.channel ? `[${options.channel}] ` : '';
    const output = `${this.prefix}${channel}[${normalized.toUpperCase()}] ${String(resolved ?? '')}${details}${context}${errorText}`;
    const method = this.output?.[CONSOLE_METHOD[normalized]] || this.output?.log || console.log;
    try { method.call(this.output, output); } catch { console.log(output); }
    return true;
  }

  child(context = {}, options = {}) { return new BootstrapLoggerView(this, { context, ...options }); }
  registerLevel() { return this; }
  addTransport() { return this; }
  transport() { return this; }
  processor() { return this; }
  use() { return this; }
  plugin() { return this; }
  getContext() { return Object.freeze({}); }

  time(label, context = {}) {
    const started = process.hrtime.bigint();
    let ended = false;
    const finish = (data = {}, level = 'metric') => {
      if (ended) return null;
      ended = true;
      const durationMs = Number(process.hrtime.bigint() - started) / 1e6;
      this.log(level, label, { ...context, ...(data || {}), durationMs });
      return durationMs;
    };
    return Object.freeze({ end: finish, stop: finish, cancel: () => { ended = true; } });
  }

  async measure(label, operation, context = {}, options = {}) {
    const started = process.hrtime.bigint();
    try {
      const result = await operation();
      this.log(options.level || 'metric', label, {
        ...context,
        durationMs: Number(process.hrtime.bigint() - started) / 1e6,
        success: true,
      });
      return result;
    } catch (error) {
      this.log(options.errorLevel || 'error', label, {
        ...context,
        durationMs: Number(process.hrtime.bigint() - started) / 1e6,
        success: false,
      }, { error });
      throw error;
    }
  }

  health() {
    return { status: 'bootstrap', state: 'initializing', uptimeMs: Date.now() - this.createdAt, transports: [] };
  }

  stats() { return { status: 'bootstrap', counters: {}, gauges: {}, histograms: {}, transports: [] }; }
}

for (const level of LEVELS) {
  BootstrapConsoleLogger.prototype[level] = function bootstrapLevel(message, data, options) {
    return this.log(level, message, data, options);
  };
}

/* -------------------------------------------------------------------------- */
/* Dynamic fluent view                                                        */
/* -------------------------------------------------------------------------- */

class DynamicLoggerView {
  constructor(root, operations = []) {
    this.root = root;
    this.operations = Object.freeze(operations.map((operation) => Object.freeze({
      method: operation.method,
      args: Object.freeze([...(operation.args || [])]),
    })));
  }

  _resolve() {
    let current = this.root.current?.() || this.root.getTarget?.() || this.root;
    for (const operation of this.operations) {
      const method = current?.[operation.method];
      if (typeof method === 'function') current = method.apply(current, operation.args) || current;
    }
    return current;
  }

  _next(method, args) { return new DynamicLoggerView(this.root, [...this.operations, { method, args }]); }
  log(...args) { return this._resolve()?.log?.(...args); }
  logAsync(...args) { return this._resolve()?.logAsync?.(...args) ?? Promise.resolve(null); }
  isLevelEnabled(level) { return this._resolve()?.isLevelEnabled?.(level) ?? false; }
  child(...args) { return this._next('child', args); }
  with(...args) { return this._next('with', args); }
  withTags(...args) { return this._next('withTags', args); }
  channel(...args) { return this._next('channel', args); }
  at(...args) { return this._next('at', args); }
  withError(...args) { return this._next('withError', args); }
  when(...args) { return this._next('when', args); }
  sample(...args) { return this._next('sample', args); }
  once(...args) { return this._next('once', args); }
  rateLimit(...args) { return this._next('rateLimit', args); }
  forRequest(...args) { return this._next('forRequest', args); }
  forJob(...args) { return this._next('forJob', args); }
  runWithContext(...args) { return this._resolve()?.runWithContext?.(...args); }
  getContext() { return this._resolve()?.getContext?.() || {}; }
  time(...args) { return this._resolve()?.time?.(...args) || Object.freeze({ end: () => null, stop: () => null, cancel() {} }); }
  measure(...args) { return this._resolve()?.measure?.(...args); }
  setLevel(...args) { this.root.setLevel?.(...args); return this; }
  registerLevel(...args) { this.root.registerLevel?.(...args); return this; }
  addTransport(...args) { this.root.addTransport?.(...args); return this; }
  transport(...args) { this.root.transport?.(...args); return this; }
  processor(...args) { this.root.processor?.(...args); return this; }
  use(...args) { this.root.use?.(...args); return this; }
  plugin(...args) { this.root.plugin?.(...args); return this; }
  ready(...args) { return this.root.ready?.(...args) ?? Promise.resolve(this); }
  flush(...args) { return this.root.flush?.(...args) ?? Promise.resolve(); }
  reopen(...args) { return this.root.reopen?.(...args) ?? Promise.resolve(false); }
  close(...args) { return this.root.close?.(...args) ?? Promise.resolve(); }
  health() { return this.root.health?.() || { status: 'unknown' }; }
  stats() { return this.root.stats?.() || {}; }
  levels() { return this.root.levels?.() || []; }
  diagnosticsSnapshot() { return this.root.diagnosticsSnapshot?.() || []; }
  metricsSnapshot() { return this.root.metricsSnapshot?.() || {}; }
  prometheus(...args) { return this.root.prometheus?.(...args) || ''; }
  toPrometheus(...args) { return this.root.toPrometheus?.(...args) || ''; }
  current() { return this._resolve(); }
  getTarget() { return this._resolve(); }
}

for (const level of LEVELS) {
  DynamicLoggerView.prototype[level] = function dynamicLevel(message, data, options) {
    return this._resolve()?.[level]?.(message, data, options);
  };
}
DynamicLoggerView.prototype.trace = function trace(...args) { return this.debug(...args); };

/* -------------------------------------------------------------------------- */
/* Live configuration                                                         */
/* -------------------------------------------------------------------------- */

class LiveLoggerConfiguration {
  constructor() { this.current = null; }
  set(configuration) { this.current = configuration || null; return this; }
  get(path, fallback = undefined) { return this.current?.get?.(path, fallback) ?? fallback; }
  has(path) { return this.current?.has?.(path) === true; }
  snapshot() { return this.current?.snapshot?.() || {}; }
  toJSON() { return redactConfiguration(this.snapshot()); }
  get diagnostics() { return this.current?.diagnostics || []; }
}

/* -------------------------------------------------------------------------- */
/* Configuration normalization                                                */
/* -------------------------------------------------------------------------- */

function baseText(record, serializer, options = {}) {
  const parts = [];
  if (options.timestamp !== false) parts.push(`[${record.timestamp}]`);
  if (options.level !== false) parts.push(`[${String(record.level || 'info').toUpperCase()}]`);
  if (options.channel === true && record.channel) parts.push(`[${record.channel}]`);
  parts.push(String(record.message ?? ''));
  if (record.data != null) {
    parts.push(`=> ${typeof record.data === 'string' ? record.data : serializer.stringify(record.data)}`);
  }
  if (options.context === true && record.context && Object.keys(record.context).length) {
    parts.push(`context=${serializer.stringify(record.context)}`);
  }
  if (record.error) parts.push(`error=${serializer.stringify(record.error)}`);
  return parts.join(options.separator || ' ');
}

function formatterName(value) {
  if (typeof value === 'string') return value.trim().toLowerCase();
  if (!isPlainObject(value)) return null;
  const candidate = typeof value.type === 'string' ? value.type
    : typeof value.driver === 'string' ? value.driver
      : typeof value.name === 'string' ? value.name
        : typeof value.format === 'string' ? value.format
          : null;
  return candidate ? String(candidate).trim().toLowerCase() : null;
}

function canonicalFormatterName(value) {
  const name = formatterName(value);
  if (!name) return null;
  if (name === 'jsonl' || name === 'json-lines' || name === 'newline-delimited-json') return 'ndjson';
  if (name === 'log-fmt') return 'logfmt';
  return FORMATTER_NAMES.has(name) ? name : null;
}

function isUsableFormatter(value) {
  if (typeof value === 'function') return true;
  if (!value || (typeof value !== 'object' && typeof value !== 'function')) return false;
  try { return typeof value.format === 'function'; }
  catch { return false; }
}

function normalizeTextOptions(definition = {}, descriptor = null) {
  const source = {
    ...(isPlainObject(definition.textOptions) ? definition.textOptions : {}),
    ...(isPlainObject(descriptor?.options) ? descriptor.options : {}),
  };
  return {
    timestamp: firstDefined(source.timestamp, source.includeTimestamp, true) !== false,
    level: firstDefined(source.level, source.includeLevel, true) !== false,
    channel: firstDefined(source.channel, source.includeChannel, false) === true,
    context: firstDefined(source.context, source.includeContext, false) === true,
    separator: source.separator || ' ',
  };
}

function quoteLogfmt(value) {
  const text = String(value ?? '');
  return /[\s="\\]/.test(text) ? JSON.stringify(text) : text;
}

function logfmtText(record, serializer) {
  const fields = {
    time: record.timestamp,
    level: record.level,
    message: record.message,
    channel: record.channel,
    service: record.service,
    request_id: record.requestId,
    trace_id: record.traceId,
    span_id: record.spanId,
    tenant_id: record.tenantId,
  };
  const output = [];
  for (const [key, value] of Object.entries(fields)) {
    if (value != null && value !== '') output.push(`${key}=${quoteLogfmt(value)}`);
  }
  if (record.data != null) output.push(`data=${quoteLogfmt(serializer.stringify(record.data))}`);
  if (record.error != null) output.push(`error=${quoteLogfmt(serializer.stringify(record.error))}`);
  return output.join(' ');
}

function namedFormatter(name, definition = {}, descriptor = null, options = {}) {
  const canonical = canonicalFormatterName(name) || String(options.fallback || 'text');
  if (canonical === 'json') return (record, serializer) => serializer.stringify(record);
  if (canonical === 'ndjson') return (record, serializer) => `${serializer.stringify(record)}\n`;
  if (canonical === 'logfmt') return (record, serializer) => logfmtText(record, serializer);

  const textOptions = normalizeTextOptions(definition, descriptor);
  const prefix = options.affixes === false ? '' : String(definition.prefix || '');
  const suffix = options.affixes === false ? '' : String(definition.suffix || '');
  return (record, serializer) => `${prefix}${baseText(record, serializer, textOptions)}${suffix}`;
}

function materializeChannelFormatters(input, bootstrapLogger) {
  const channels = clone(input || {});
  for (const [name, definition] of Object.entries(channels)) {
    if (!isPlainObject(definition)) continue;
    const driver = String(definition.driver || 'console').trim().toLowerCase();
    if (driver === 'stack' || definition.enabled === false) continue;

    const configured = definition.formatter;
    if (isUsableFormatter(configured)) continue;

    const requested = canonicalFormatterName(configured);
    const hasInvalidFormatter = configured !== undefined && configured !== null && configured !== false && configured !== '';
    if (requested) {
      definition.formatter = namedFormatter(requested, definition, isPlainObject(configured) ? configured : null, {
        affixes: driver === 'console' && requested === 'text',
      });
      if (driver === 'console' && requested === 'text') definition.formatterIncludesAffixes = true;
      continue;
    }

    if (hasInvalidFormatter) {
      delete definition.formatter;
      loggerCall(bootstrapLogger, 'warn', '[LoggerServiceProvider] Invalid formatter contract recovered with a built-in formatter.', {
        code: 'LOGGER_FORMATTER_RECOVERED',
        path: `channels.${name}.formatter`,
        received: configured?.constructor?.name || (Array.isArray(configured) ? 'Array' : typeof configured),
        fallback: String(definition.format || (definition.json ? 'json' : 'text')).toLowerCase(),
      });
    }

    // The current ConsoleTransport does not apply prefix/suffix itself. Build a
    // transport-safe text formatter here so existing logger versions work too.
    const format = String(definition.format || (definition.json ? 'json' : 'text')).toLowerCase();
    if (driver === 'console' && format !== 'json' && format !== 'ndjson' && format !== 'logfmt') {
      definition.formatter = namedFormatter('text', definition, null, { affixes: true });
      definition.formatterIncludesAffixes = true;
    }
  }
  return channels;
}

function legacyConsoleFormatter(consoleConfig, mode) {
  const prefix = String(consoleConfig.prefix || '');
  const suffix = String(consoleConfig.suffix || '');
  const formatter = typeof consoleConfig.formatter === 'function' ? consoleConfig.formatter : null;
  if (!prefix && !suffix && !formatter) return undefined;

  return async (record, serializer) => {
    let rendered = baseText(record, serializer, consoleConfig.textOptions || {});
    if (formatter) {
      const compatibilityChunk = mode === 'json' ? serializer.stringify(record) : record;
      let value;
      if (formatter.length >= 2) value = await formatter(rendered, compatibilityChunk);
      else value = await formatter(record, serializer);
      if (value !== undefined) rendered = typeof value === 'string' ? value : serializer.stringify(value);
    }
    return `${prefix}${rendered}${suffix}`;
  };
}

function legacyToChannels(configuration, appName, environment) {
  const mode = String(configuration.mode || 'json').toLowerCase() === 'object' ? 'object' : 'json';
  const consoleInput = isPlainObject(configuration.console)
    ? configuration.console
    : { enabled: configuration.console !== false };
  const fileInput = isPlainObject(configuration.file)
    ? configuration.file
    : { enabled: configuration.file === true };

  const consoleEnabled = firstDefined(
    envOptionalBool('LOG_CONSOLE_ENABLED'),
    envOptionalBool('LOG_CONSOLE'),
    consoleInput.enabled,
    true,
  );

  const legacyLogFile = process.env.LOG_FILE;
  const logFileBoolean = parseOptionalBool(legacyLogFile);
  const fileEnabled = firstDefined(
    envOptionalBool('LOG_FILE_ENABLED'),
    logFileBoolean,
    fileInput.enabled,
    false,
  );

  const channels = Object.create(null);
  const stack = [];

  if (consoleEnabled !== false) {
    const channel = {
      ...consoleInput,
      driver: 'console',
      enabled: true,
      prefix: envString('LOG_PREFIX', firstDefined(consoleInput.prefix, `[${appName}] `)),
      suffix: envString('LOG_SUFFIX', firstDefined(consoleInput.suffix, '')),
      colors: firstDefined(envOptionalBool('LOG_COLORS'), consoleInput.colors, !process.env.NO_COLOR),
      structured: firstDefined(envOptionalBool('LOG_CONSOLE_JSON'), consoleInput.structured, false),
    };
    channel.formatter = legacyConsoleFormatter(channel, mode);
    if (channel.formatter) channel.formatterIncludesAffixes = true;
    channels.console = channel;
    stack.push('console');
  }

  if (fileEnabled === true) {
    const fileNameFromLegacyEnv = logFileBoolean === undefined ? envString('LOG_FILE', undefined) : undefined;
    channels.daily = {
      ...fileInput,
      driver: 'file',
      enabled: true,
      directory: envString('LOG_DIRECTORY', envString('LOG_DIR', firstDefined(
        fileInput.directory,
        fileInput.dir,
        fileInput.logDirectory,
        'storage/logs',
      ))),
      filename: envString('LOG_FILE_NAME', firstDefined(
        fileNameFromLegacyEnv,
        fileInput.filename,
        fileInput.fileName,
        fileInput.name,
        'application.log',
      )),
      maxBytes: envInteger('LOG_FILE_MAX_BYTES', envInteger('LOG_MAX_SIZE', firstDefined(
        fileInput.maxBytes,
        fileInput.maxSize,
        25 * 1024 * 1024,
      )), { min: 1 }),
      rotateIntervalMs: envInteger('LOG_ROTATE_INTERVAL_MS', envInteger('LOG_ROTATE_INTERVAL', firstDefined(
        fileInput.rotateIntervalMs,
        fileInput.rotateInterval,
        24 * 60 * 60 * 1_000,
      )), { min: 0 }),
      compress: firstDefined(envOptionalBool('LOG_COMPRESS'), fileInput.compress, fileInput.compressOnRotate, true),
      retention: {
        ...(fileInput.retention || {}),
        maxFiles: envInteger('LOG_RETENTION_FILES', firstDefined(fileInput.retention?.maxFiles, 14), { min: 0 }),
        maxAgeMs: envInteger('LOG_RETENTION_AGE_MS', firstDefined(fileInput.retention?.maxAgeMs, 14 * 24 * 60 * 60 * 1_000), { min: 0 }),
        maxBytes: envInteger('LOG_RETENTION_BYTES', firstDefined(
          fileInput.retention?.maxBytes,
          fileInput.retention?.maxTotalBytes,
          2 * 1024 * 1024 * 1024,
        ), { min: 0 }),
      },
    };
    stack.push('daily');
  }

  if (!stack.length) {
    channels.null = { driver: 'null', enabled: true };
    stack.push('null');
  }

  channels.stack = { driver: 'stack', channels: stack, ignoreExceptions: false };

  return {
    ...configuration,
    service: configuration.service || appName,
    environment: configuration.environment || environment,
    channel: configuration.channel || 'stack',
    channels,
  };
}

function normalizeProcessErrors(configuration) {
  const existing = isPlainObject(configuration.processErrors) ? configuration.processErrors : {};
  const legacyEnabled = firstDefined(configuration.captureProcessErrors, configuration.captureExceptions);
  return {
    ...existing,
    enabled: firstDefined(
      envOptionalBool('LOG_PROCESS_ERRORS'),
      envOptionalBool('LOG_CAPTURE_PROCESS_ERRORS'),
      existing.enabled,
      legacyEnabled,
      false,
    ),
    uncaughtException: firstDefined(envOptionalBool('LOG_CAPTURE_UNCAUGHT'), existing.uncaughtException, true),
    unhandledRejection: firstDefined(envOptionalBool('LOG_CAPTURE_REJECTIONS'), existing.unhandledRejection, true),
    warning: firstDefined(envOptionalBool('LOG_CAPTURE_WARNINGS'), existing.warning, legacyEnabled === true),
    exitOnUncaught: firstDefined(envOptionalBool('LOG_EXIT_ON_UNCAUGHT'), existing.exitOnUncaught, false),
    flushTimeoutMs: envInteger('LOG_PROCESS_FLUSH_TIMEOUT_MS', firstDefined(existing.flushTimeoutMs, 5_000), { min: 1 }),
  };
}

function applyChannelEnvironmentOverrides(output) {
  if (!isPlainObject(output.channels)) return output;

  const map = [
    ['console', 'LOG_CONSOLE_ENABLED'],
    ['daily', 'LOG_FILE_ENABLED'],
    ['audit', 'LOG_AUDIT_ENABLED'],
    ['redis', 'LOG_REDIS_ENABLED'],
    ['remote-http', 'LOG_REMOTE_HTTP_ENABLED'],
    ['tcp', 'LOG_TCP_ENABLED'],
    ['udp', 'LOG_UDP_ENABLED'],
  ];

  for (const [name, environmentKey] of map) {
    const enabled = envOptionalBool(environmentKey);
    if (enabled !== undefined && isPlainObject(output.channels[name])) output.channels[name].enabled = enabled;
  }

  if (isPlainObject(output.channels.console)) {
    const console = output.channels.console;
    const structured = envOptionalBool('LOG_CONSOLE_JSON');
    if (structured !== undefined) {
      console.structured = structured;
      console.json = structured;
      console.format = structured ? 'json' : 'text';
    }
    const colors = envOptionalBool('LOG_COLORS');
    if (colors !== undefined) console.colors = colors;
    if (process.env.LOG_CONSOLE_LEVEL) console.level = process.env.LOG_CONSOLE_LEVEL;
  }

  if (isPlainObject(output.channels.daily)) {
    const daily = output.channels.daily;
    const legacyLogFile = process.env.LOG_FILE;
    const legacyBoolean = parseOptionalBool(legacyLogFile);
    if (process.env.LOG_FILE_NAME) daily.filename = process.env.LOG_FILE_NAME;
    else if (legacyBoolean === undefined && legacyLogFile) daily.filename = legacyLogFile;
    if (process.env.LOG_DIRECTORY || process.env.LOG_DIR) daily.directory = process.env.LOG_DIRECTORY || process.env.LOG_DIR;
    if (process.env.LOG_FILE_MAX_BYTES) daily.maxBytes = envInteger('LOG_FILE_MAX_BYTES', daily.maxBytes, { min: 1 });
    if (process.env.LOG_ROTATE_INTERVAL_MS) daily.rotateIntervalMs = envInteger('LOG_ROTATE_INTERVAL_MS', daily.rotateIntervalMs, { min: 0 });
    const compress = envOptionalBool('LOG_COMPRESS');
    if (compress !== undefined) daily.compress = compress;
  }

  return output;
}

function applyEnvironmentOverrides(configuration, appName, environment) {
  const output = clone(configuration || {});
  const provider = isPlainObject(output.provider) ? output.provider : {};

  output.enabled = firstDefined(envOptionalBool('LOG_ENABLED'), output.enabled, true);
  output.profile = envString('LOG_PROFILE', output.profile || (environment === 'production' ? 'production' : 'v1'));
  output.level = normalizeLevel(
    envString('LOG_LEVEL', envString('APP_LOG_LEVEL', output.level)),
    environment === 'production' ? 'info' : 'debug',
  );
  output.channel = envString('LOG_CHANNEL', output.channel || output.default || 'stack');
  output.service = envString('LOG_SERVICE', output.service || appName);
  output.environment = envString('LOG_ENVIRONMENT', output.environment || environment);
  output.mode = envString('LOG_MODE', output.mode || (output.profile === 'v1' ? 'json' : 'object'));

  output.context = {
    ...(isPlainObject(output.context) ? output.context : {}),
    enabled: firstDefined(envOptionalBool('LOG_CONTEXT'), output.context?.enabled, true),
  };

  output.security = {
    ...(isPlainObject(output.security) ? output.security : {}),
    redact: firstDefined(envOptionalBool('LOG_REDACT'), output.security?.redact, true),
    sanitize: firstDefined(envOptionalBool('LOG_SANITIZE'), output.security?.sanitize, true),
    replacement: envString('LOG_REDACTION_REPLACEMENT', output.security?.replacement || '[REDACTED]'),
  };

  output.queue = {
    ...(isPlainObject(output.queue) ? output.queue : {}),
    maxItems: envInteger('LOG_QUEUE_MAX_ITEMS', firstDefined(output.queue?.maxItems, 20_000), { min: 1 }),
    maxBytes: envInteger('LOG_QUEUE_MAX_BYTES', firstDefined(output.queue?.maxBytes, 64 * 1024 * 1024), { min: 1 }),
    overflow: envString('LOG_QUEUE_OVERFLOW', output.queue?.overflow || 'severity-aware'),
    budgetMs: envInteger('LOG_QUEUE_BUDGET_MS', firstDefined(output.queue?.budgetMs, 6), { min: 0 }),
    maxPerSlice: envInteger('LOG_QUEUE_MAX_PER_SLICE', firstDefined(output.queue?.maxPerSlice, 1_000), { min: 1 }),
  };

  output.processErrors = normalizeProcessErrors(output);

  output.http = {
    ...(isPlainObject(output.http) ? output.http : {}),
    enabled: firstDefined(envOptionalBool('LOG_HTTP_ENABLED'), output.http?.enabled, true),
    requestLevel: envString('LOG_HTTP_REQUEST_LEVEL', output.http?.requestLevel || 'info'),
    responseLevel: envString('LOG_HTTP_RESPONSE_LEVEL', output.http?.responseLevel || 'info'),
    errorLevel: envString('LOG_HTTP_ERROR_LEVEL', output.http?.errorLevel || 'error'),
    requestIdHeader: envString(
      'LOG_HTTP_REQUEST_ID_HEADER',
      output.http?.requestIdHeader || process.env.HTTP_REQUEST_ID_HEADER || 'x-request-id',
    ),
    logRequest: firstDefined(envOptionalBool('LOG_HTTP_REQUESTS'), output.http?.logRequest, true),
    logResponse: firstDefined(envOptionalBool('LOG_HTTP_RESPONSES'), output.http?.logResponse, true),
    includeHeaders: firstDefined(envOptionalBool('LOG_HTTP_HEADERS'), output.http?.includeHeaders, false),
  };

  output.events = {
    ...(isPlainObject(output.events) ? output.events : {}),
    enabled: firstDefined(envOptionalBool('LOG_EVENTS_ENABLED'), output.events?.enabled, false),
    channel: envString('LOG_EVENTS_CHANNEL', output.events?.channel || 'events'),
  };

  output.provider = {
    ...provider,
    enabled: output.enabled,
    strictConfig: firstDefined(envOptionalBool('LOG_STRICT_CONFIG'), provider.strictConfig, environment === 'production'),
    failFast: firstDefined(envOptionalBool('LOG_FAIL_FAST'), provider.failFast, environment === 'production'),
    bootSummary: firstDefined(envOptionalBool('LOG_BOOT_SUMMARY'), provider.bootSummary, true),
    healthCheckOnBoot: firstDefined(
      envOptionalBool('LOG_HEALTH_CHECK_ON_BOOT'),
      provider.healthCheckOnBoot,
      environment === 'production',
    ),
    readyTimeoutMs: envInteger('LOG_READY_TIMEOUT_MS', firstDefined(provider.readyTimeoutMs, 10_000), { min: 1 }),
    flushTimeoutMs: envInteger('LOG_FLUSH_TIMEOUT_MS', firstDefined(provider.flushTimeoutMs, 5_000), { min: 1 }),
    shutdownTimeoutMs: envInteger('LOG_SHUTDOWN_TIMEOUT_MS', firstDefined(provider.shutdownTimeoutMs, 10_000), { min: 1 }),
    globals: firstDefined(envOptionalBool('LOG_GLOBALS'), provider.globals, true),
    doctorOnBoot: firstDefined(envOptionalBool('LOG_DOCTOR_ON_BOOT'), provider.doctorOnBoot, false),
    doctorFailFast: firstDefined(
      envOptionalBool('LOG_DOCTOR_FAIL_FAST'),
      provider.doctorFailFast,
      environment === 'production',
    ),
    reopenOnSighup: firstDefined(envOptionalBool('LOG_REOPEN_ON_SIGHUP'), provider.reopenOnSighup, false),
  };

  applyChannelEnvironmentOverrides(output);
  return output;
}

function normalizeLoggerConfiguration(raw, appConfig, options = {}) {
  const appSection = configGet(appConfig, 'app', {});
  const appName = firstDefined(
    options.service,
    envString('APP_NAME'),
    envString('RAWNODE_APP_NAME'),
    appSection?.name,
    configGet(appConfig, 'app.name', undefined),
    'RawNode',
  );
  const environment = firstDefined(
    options.environment,
    envString('APP_ENV'),
    envString('NODE_ENV'),
    appSection?.env,
    configGet(appConfig, 'app.env', undefined),
    'development',
  );

  let configuration = isPlainObject(raw) ? clone(raw) : {};
  const hasNamedChannels = isPlainObject(configuration.channels) && Object.keys(configuration.channels).length > 0;
  if (!hasNamedChannels) configuration = legacyToChannels(configuration, appName, environment);
  configuration = applyEnvironmentOverrides(configuration, appName, environment);

  const requestedStack = parseList(process.env.LOG_STACK_CHANNELS, []);
  if (requestedStack.length && isPlainObject(configuration.channels)) {
    const valid = requestedStack.filter((name) => {
      const definition = configuration.channels[name];
      return definition && definition.enabled !== false;
    });
    if (valid.length) {
      configuration.channels.stack = {
        ...(configuration.channels.stack || {}),
        driver: 'stack',
        channels: valid,
      };
      if (!configuration.channel || configuration.channel === 'stack') configuration.channel = 'stack';
    }
  }

  // Environment overrides may disable a channel after config/logger.js was
  // evaluated. Never leave a stack pointing at a disabled target.
  if (isPlainObject(configuration.channels)) {
    for (const [name, definition] of Object.entries(configuration.channels)) {
      if (!isPlainObject(definition) || String(definition.driver || '').toLowerCase() !== 'stack') continue;
      const members = parseList(definition.channels, []).filter((member) => {
        const target = configuration.channels[member];
        return target && target.enabled !== false;
      });
      if (!members.length) {
        configuration.channels.null ||= { driver: 'null', enabled: true };
        members.push('null');
      }
      configuration.channels[name] = { ...definition, channels: members };
    }
  }

  return configuration;
}

function providerSettings(configuration) {
  const provider = configuration.provider || {};
  const environment = configuration.environment || 'development';
  return Object.freeze({
    enabled: configuration.enabled !== false && provider.enabled !== false,
    environment,
    production: environment === 'production',
    strictConfig: parseBool(provider.strictConfig, environment === 'production'),
    failFast: parseBool(provider.failFast, environment === 'production'),
    bootSummary: parseBool(provider.bootSummary, true),
    healthCheckOnBoot: parseBool(provider.healthCheckOnBoot, environment === 'production'),
    readyTimeoutMs: parseInteger(provider.readyTimeoutMs, 10_000, { min: 1 }),
    flushTimeoutMs: parseInteger(provider.flushTimeoutMs, 5_000, { min: 1 }),
    shutdownTimeoutMs: parseInteger(provider.shutdownTimeoutMs, 10_000, { min: 1 }),
    globals: parseBool(provider.globals, true),
    doctorOnBoot: parseBool(provider.doctorOnBoot, false),
    doctorFailFast: parseBool(provider.doctorFailFast, environment === 'production'),
    reopenOnSighup: parseBool(provider.reopenOnSighup, false),
  });
}

function activeLeafChannelNames(configuration) {
  const channels = configuration.channels || {};
  const selected = configuration.channel || configuration.default;
  const output = new Set();
  const visiting = new Set();

  const visit = (name) => {
    const key = String(name || '');
    if (!key || visiting.has(key)) return;
    visiting.add(key);
    const definition = channels[key];
    if (!definition || definition.enabled === false) return;
    if (String(definition.driver || 'console').toLowerCase() === 'stack') {
      for (const child of parseList(definition.channels, [])) visit(child);
    } else {
      output.add(key);
    }
  };

  visit(selected);
  return [...output];
}

function productionDiagnostics(configuration, settings) {
  const diagnostics = [];
  const push = (severity, code, path, message) => diagnostics.push({ severity, code, path, message });
  if (!settings.production) return diagnostics;

  if (configuration.profile === 'v1') {
    push('warning', 'LOGGER_V1_PROFILE_IN_PRODUCTION', 'profile', 'The v1 profile preserves compatibility but does not enable the full production policy.');
  }
  if (configuration.security?.redact === false) {
    push('error', 'LOGGER_REDACTION_DISABLED', 'security.redact', 'Secret redaction must remain enabled in production.');
  }
  if (configuration.security?.sanitize === false) {
    push('error', 'LOGGER_SANITIZATION_DISABLED', 'security.sanitize', 'Control-character sanitization must remain enabled in production.');
  }
  if (!(Number(configuration.queue?.maxItems) > 0) || !(Number(configuration.queue?.maxBytes) > 0)) {
    push('error', 'LOGGER_QUEUE_UNBOUNDED', 'queue', 'Production logger queues must be bounded by both items and bytes.');
  }

  for (const name of activeLeafChannelNames(configuration)) {
    const definition = configuration.channels?.[name] || {};
    if (String(definition.driver || '').toLowerCase() !== 'audit') continue;
    const key = definition.key || definition.secret || process.env.LOG_AUDIT_SECRET || process.env.APP_KEY;
    if (!key) {
      push('error', 'LOGGER_AUDIT_KEY_MISSING', `channels.${name}`, 'The active audit channel requires a secret or key resolver.');
    } else if (isPlaceholderSecret(key)) {
      push('error', 'LOGGER_AUDIT_KEY_PLACEHOLDER', `channels.${name}`, 'The active audit channel is using a placeholder secret.');
    }
  }

  return diagnostics;
}

/* -------------------------------------------------------------------------- */
/* Framework manager                                                          */
/* -------------------------------------------------------------------------- */

export class RawNodeLoggerManager {
  constructor(provider) { this.provider = provider; }
  channel(name) { return this.provider._channels?.channel(name) || this.provider.logger; }
  stack(names, options = {}) {
    if (!this.provider._channels) throw new LoggerProviderError('Logger channels are not initialized.', { code: 'LOGGER_NOT_INITIALIZED' });
    return this.provider._channels.stack(names, options);
  }
  extend(driver, factory, options = {}) {
    if (!this.provider._channels) throw new LoggerProviderError('Logger channels are not initialized.', { code: 'LOGGER_NOT_INITIALIZED' });
    this.provider._channels.extend(driver, factory, options);
    return this;
  }
  define(name, definition, options = {}) {
    if (!this.provider._channels) throw new LoggerProviderError('Logger channels are not initialized.', { code: 'LOGGER_NOT_INITIALIZED' });
    this.provider._channels.define(name, definition, options);
    return this;
  }
  forget(name, options = {}) { return this.provider._channels?.forget(name, options) || false; }
  default(name) {
    if (!this.provider._channels) return name === undefined ? null : this;
    if (name === undefined) return this.provider._channels.default();
    this.provider._channels.default(name);
    return this;
  }
  configuration() { return this.provider._liveConfiguration.current; }
  config(path, fallback = undefined) { return this.provider._liveConfiguration.get(path, fallback); }
  ready(options = {}) { return this.provider.ready(options); }
  flush(options = {}) { return this.provider.flush(options); }
  reopen(options = {}) { return this.provider.reopen(options); }
  reload(overrides = null, options = {}) { return this.provider.reload(overrides, options); }
  close(options = {}) { return this.provider.teardown(options); }
  shutdown(options = {}) { return this.provider.teardown(options); }
  health() { return this.provider.health(); }
  stats() { return this.provider.logger.stats?.() || {}; }
  metrics() { return this.provider.logger.metricsSnapshot?.() || {}; }
  diagnostics() { return this.provider.logger.diagnosticsSnapshot?.() || []; }
  prometheus(labels = {}) { return this.provider.logger.prometheus?.(labels) || ''; }
  doctor(options = {}) { return this.provider.doctor(options); }
  inspect(options = {}) { return this.provider.inspect(options); }
  snapshot() {
    return {
      state: this.provider.state,
      settings: this.provider.settings,
      channels: this.provider._channels?.snapshot?.() || null,
      configuration: redactConfiguration(this.provider._liveConfiguration.snapshot()),
    };
  }
  forRequest(req, extra = {}) { return this.provider.logger.forRequest?.(req, extra) || this.provider.logger; }
  forJob(job, extra = {}) { return this.provider.logger.forJob?.(job, extra) || this.provider.logger; }
  runWithContext(context, callback, ...args) {
    return this.provider.logger.runWithContext?.(context, callback, ...args);
  }
  getContext() { return this.provider.logger.getContext?.() || {}; }
}

/* -------------------------------------------------------------------------- */
/* Service provider                                                           */
/* -------------------------------------------------------------------------- */

export class RawNodeLoggerServiceProvider {
  static dependencies = ['app'];
  static priority = -1000;
  static provides = Object.freeze([
    'logger', 'log', 'Logger', 'logger.manager', 'logger.channels', 'logger.configuration',
    'logger.health', 'logger.channel', 'logger.http.middleware', 'logger.flush',
    'logger.reopen', 'logger.reload', 'logger.inspect', 'logger.doctor',
    'logger.ready', 'logger.shutdown', 'logger.forRequest', 'logger.forJob',
    'logger.withContext',
  ]);
  static capabilities = Object.freeze(['logging', 'observability', 'request-context', 'audit', 'health']);

  constructor(app, options = {}) {
    this.app = app;
    this.options = options || {};
    this.state = 'created';
    this.settings = null;
    this.configuration = null;
    this._sourceConfiguration = null;
    this._channels = null;
    this._activeLoggers = [];
    this._target = null;
    this._processErrors = null;
    this._eventBridge = null;
    this._eventConfiguration = null;
    this._httpMiddleware = null;
    this._signalHandlers = new Map();
    this._closePromise = null;
    this._reloadPromise = null;
    this._readyPromise = null;
    this._booted = false;

    this._bootstrapLogger = this.options.bootstrapLogger || new BootstrapConsoleLogger({
      level: envString('LOG_BOOTSTRAP_LEVEL', 'debug'),
      prefix: envString('LOG_BOOTSTRAP_PREFIX', '[RawNode] '),
    });
    this.logger = this.options.proxy || new SwappableLogger(this._bootstrapLogger);
    if (!this.logger.current?.()) this.logger.swap(this._bootstrapLogger);
    this._installCompatibilitySurface();

    this._liveConfiguration = new LiveLoggerConfiguration();
    this._health = new LoggerHealth(this.logger);
    this._manager = new RawNodeLoggerManager(this);
    this._previousGlobals = null;
    this._appHelperPrevious = new Map();
    this._containerLoggerPrevious = null;
  }

  _installCompatibilitySurface() {
    if (typeof this.logger.setTarget !== 'function') {
      this.logger.setTarget = (target) => {
        this.logger.swap(target || this._bootstrapLogger);
        return this.logger;
      };
    }
    if (typeof this.logger.getTarget !== 'function') this.logger.getTarget = () => this.logger.current();
    if (typeof this.logger.trace !== 'function') this.logger.trace = (...args) => this.logger.debug(...args);
    if (typeof this.logger.getContext !== 'function') {
      this.logger.getContext = () => this.logger.current?.()?.getContext?.() || {};
    }

    for (const method of [
      'child', 'with', 'withTags', 'channel', 'at', 'withError', 'when', 'sample',
      'once', 'rateLimit', 'forRequest', 'forJob',
    ]) {
      this.logger[method] = (...args) => new DynamicLoggerView(this.logger, [{ method, args }]);
    }

    try {
      Object.defineProperty(this.logger, '__rawnode', {
        value: Object.freeze({ kind: 'logger-proxy', provider: 'foundation', version: 2 }),
        configurable: true,
      });
    } catch {}
  }

  register() {
    this.state = 'registering';

    bindInstance(this.app, 'logger', this.logger);
    tryAlias(this.app, 'log', 'logger', this.logger);
    tryAlias(this.app, 'Logger', 'logger', this.logger);

    bindInstance(this.app, 'logger.manager', this._manager);
    bindInstance(this.app, 'logger.channels', this._manager);
    bindInstance(this.app, 'logger.configuration', this._liveConfiguration);
    bindInstance(this.app, 'logger.health', this._health);
    bindInstance(this.app, 'logger.channel', (name) => this._manager.channel(name));
    bindInstance(this.app, 'logger.flush', (options = {}) => this.flush(options));
    bindInstance(this.app, 'logger.reopen', (options = {}) => this.reopen(options));
    bindInstance(this.app, 'logger.reload', (overrides = null, options = {}) => this.reload(overrides, options));
    bindInstance(this.app, 'logger.inspect', (options = {}) => this.inspect(options));
    bindInstance(this.app, 'logger.stats', () => this.logger.stats?.() || {});
    bindInstance(this.app, 'logger.metrics', () => this.logger.metricsSnapshot?.() || {});
    bindInstance(this.app, 'logger.diagnostics', () => this.logger.diagnosticsSnapshot?.() || []);
    bindInstance(this.app, 'logger.prometheus', (labels = {}) => this.logger.prometheus?.(labels) || '');
    bindInstance(this.app, 'logger.doctor', (options = {}) => this.doctor(options));
    bindInstance(this.app, 'logger.ready', (options = {}) => this.ready(options));
    bindInstance(this.app, 'logger.shutdown', (options = {}) => this.teardown(options));
    bindInstance(this.app, 'logger.forRequest', (req, extra = {}) => this._manager.forRequest(req, extra));
    bindInstance(this.app, 'logger.forJob', (job, extra = {}) => this._manager.forJob(job, extra));
    bindInstance(this.app, 'logger.withContext', (context, callback, ...args) => this._manager.runWithContext(context, callback, ...args));
    bindInstance(this.app, 'logger.http.middleware', (req, res, next) => this.httpMiddleware()(req, res, next));
    tryAlias(
      this.app,
      'http.logging.middleware',
      'logger.http.middleware',
      (req, res, next) => this.httpMiddleware()(req, res, next),
    );

    tryBind(this.app, 'LoggerConfiguration', LoggerConfiguration);
    tryBind(this.app, 'LoggerConfigurationError', LoggerConfigurationError);
    tryBind(this.app, 'ChannelManager', ChannelManager);
    tryBind(this.app, 'SwappableLogger', SwappableLogger);
    tryBind(this.app, 'ProcessErrorHandler', ProcessErrorHandler);
    tryBind(this.app, 'LoggerHealth', LoggerHealth);
    tryBind(this.app, 'EventLoggingBridge', EventLoggingBridge);
    tryBind(this.app, 'RawNodeLoggerManager', RawNodeLoggerManager);

    tryTag(this.app, 'logger.manager', 'logger.service', 'observability.service');
    tryTag(this.app, 'logger.health', 'health.indicator');
    tryTag(this.app, 'logger.http.middleware', 'http.middleware', 'logger.middleware');

    this._bindApplicationHelpers();
    this._installGlobals(true);

    if (this.app?.container) {
      this._containerLoggerPrevious = {
        had: Object.prototype.hasOwnProperty.call(this.app.container, 'logger'),
        value: this.app.container.logger,
      };
      this.app.container.logger = this.logger;
    }

    this.state = 'registered';
    return this.logger;
  }

  async init() {
    this.state = 'initializing';
    const events = resolveEvents(this.app);
    dispatch(events, 'logger:provider:initializing', { provider: this.constructor.name });

    try {
      const raw = this._resolveRawConfiguration();
      const normalized = normalizeLoggerConfiguration(raw, safeResolve(this.app, 'config', {}), this.options);
      const settings = providerSettings(normalized);
      this.settings = settings;
      this._sourceConfiguration = normalized;

      if (!settings.enabled) {
        const configuration = new LoggerConfiguration(normalized, { defaults: false, strict: false });
        this.configuration = configuration;
        this._liveConfiguration.set(configuration);
        this._target = new NullLogger();
        this._activeLoggers = [this._target];
        this.logger.swap(this._target);
        this._installGlobals(settings.globals);
        this.state = 'disabled';
        dispatch(events, 'logger:provider:disabled', { environment: settings.environment });
        return this.logger;
      }

      const candidate = await this._buildCandidate(normalized, settings);
      this._activateCandidate(candidate);
      this._installGlobals(settings.globals);
      this.state = 'initialized';

      dispatch(events, 'logger:provider:initialized', {
        profile: candidate.snapshot.profile,
        level: candidate.snapshot.level,
        channel: candidate.snapshot.channel,
        service: candidate.snapshot.service,
        environment: candidate.snapshot.environment,
      });

      return this.logger;
    } catch (error) {
      this.state = 'degraded';
      const wrapped = error instanceof LoggerProviderError
        ? error
        : new LoggerProviderError('RawNode Logger initialization failed.', {
          code: 'LOGGER_INITIALIZATION_FAILED',
          phase: 'init',
          cause: error,
          diagnostics: error?.diagnostics || [],
        });
      loggerCall(
        this._bootstrapLogger,
        'error',
        '[LoggerServiceProvider] initialization failed; bootstrap logger remains active.',
        null,
        { error: wrapped },
      );
      dispatch(events, 'logger:provider:failed', { phase: 'init', error: safeError(wrapped, true) });
      if (this.settings?.failFast ?? this._defaultFailFast()) throw wrapped;
      return this.logger;
    }
  }

  async boot(context = {}) {
    if (this.state === 'disabled') {
      this._booted = true;
      return;
    }
    if (!this._channels || !this.configuration) return;

    this.state = 'booting';
    const events = resolveEvents(this.app);
    const startBackground = context.startBackground ?? allowsBackgroundAutoStart(this.app);
    dispatch(events, 'logger:provider:booting', {
      channel: this.configuration.get('channel'),
      profile: this.configuration.get('profile'),
    });

    try {
      await this.ready();
      const health = this.health();
      if (this.settings.healthCheckOnBoot && health.status !== 'healthy') {
        throw new LoggerProviderError(`RawNode Logger health check failed with status [${health.status}].`, {
          code: 'LOGGER_HEALTH_CHECK_FAILED',
          phase: 'boot',
          health,
        });
      }

      let doctor = null;
      if (this.settings.doctorOnBoot) {
        doctor = await this.doctor();
        if (!doctor.ok && this.settings.doctorFailFast) {
          throw new LoggerProviderError('RawNode Logger doctor reported production-readiness failures.', {
            code: 'LOGGER_DOCTOR_FAILED',
            phase: 'boot',
            diagnostics: doctor.checks,
          });
        }
      }

      if (startBackground) {
        this._attachProcessHandlers();
        this._attachEventBridge();
        this._attachSignalHandlers();
      }
      this._booted = true;
      this.state = health.status === 'healthy' ? 'ready' : 'degraded';

      if (this.settings.bootSummary) {
        loggerCall(this.logger, 'info', '[LoggerServiceProvider] RawNode Logger ready.', {
          profile: this.configuration.get('profile'),
          level: this.configuration.get('level'),
          channel: this.configuration.get('channel'),
          service: this.configuration.get('service'),
          environment: this.configuration.get('environment'),
          activeChannels: activeLeafChannelNames(this.configuration.snapshot()),
          processErrors: this.configuration.get('processErrors.enabled', false),
          httpContext: this.configuration.get('http.enabled', true),
        }, { channel: 'framework' });
      }

      dispatch(events, 'logger:provider:ready', {
        health,
        doctor,
        configuration: redactConfiguration(this.configuration.snapshot()),
      });
    } catch (error) {
      this.state = 'degraded';
      loggerCall(this.logger, 'error', '[LoggerServiceProvider] boot failed.', null, { error });
      dispatch(events, 'logger:provider:failed', { phase: 'boot', error: safeError(error, true) });
      if (this.settings.failFast) throw error;
    }
  }

  async ready(options = {}) {
    if (this._readyPromise) return await this._readyPromise;
    const targets = [...new Set(this._activeLoggers.filter(Boolean))];
    if (!targets.length) return this.logger;

    this._readyPromise = withTimeout(
      Promise.all(targets.map((logger) => logger.ready?.())),
      options.timeoutMs || this.settings?.readyTimeoutMs || 10_000,
      'RawNode Logger ready()',
    ).then(() => this.logger).finally(() => { this._readyPromise = null; });

    return await this._readyPromise;
  }

  async flush(options = {}) {
    if (!this._channels) return;
    const results = await withTimeout(
      this._channels.flush(options),
      options.timeoutMs || this.settings?.flushTimeoutMs || 5_000,
      'RawNode Logger flush()',
    );
    return assertSettled(results, 'RawNode Logger flush()');
  }

  async reopen(options = {}) {
    if (!this._channels) return [];
    const results = await withTimeout(
      this._channels.reopen(options),
      options.timeoutMs || this.settings?.readyTimeoutMs || 10_000,
      'RawNode Logger reopen()',
    );
    return assertSettled(results, 'RawNode Logger reopen()');
  }

  async reload(overrides = null, options = {}) {
    if (this._reloadPromise) return await this._reloadPromise;
    this._reloadPromise = this._reload(overrides, options).finally(() => { this._reloadPromise = null; });
    return await this._reloadPromise;
  }

  async _reload(overrides, options) {
    const events = resolveEvents(this.app);
    const previousState = this.state;
    dispatch(events, 'logger:provider:reloading', { previousState });

    let candidate = null;
    try {
      const raw = overrides == null
        ? this._resolveRawConfiguration()
        : deepMerge(this._sourceConfiguration || {}, overrides);
      const normalized = normalizeLoggerConfiguration(raw, safeResolve(this.app, 'config', {}), this.options);
      const settings = providerSettings(normalized);

      if (!settings.enabled) {
        const target = new NullLogger();
        candidate = {
          configuration: new LoggerConfiguration(normalized, { defaults: false, strict: false }),
          snapshot: normalized,
          settings,
          channels: null,
          target,
          activeLoggers: [target],
          processErrors: null,
          httpMiddleware: async (_req, _res, next) => await next(),
          eventConfiguration: normalized.events || {},
        };
      } else {
        candidate = await this._buildCandidate(normalized, settings);
        await withTimeout(
          Promise.all(candidate.activeLoggers.map((logger) => logger.ready?.())),
          settings.readyTimeoutMs,
          'Reloaded RawNode Logger ready()',
        );
        const health = candidate.target.health?.() || { status: 'unknown' };
        if (settings.healthCheckOnBoot && health.status !== 'healthy') {
          throw new LoggerProviderError(`Reloaded logger is not healthy: ${health.status}.`, {
            code: 'LOGGER_RELOAD_HEALTH_FAILED',
            phase: 'reload',
            health,
          });
        }
      }

      const oldChannels = this._channels;
      this._processErrors?.detach?.();
      this._eventBridge?.close?.();
      this._eventBridge = null;

      this._sourceConfiguration = normalized;
      this._activateCandidate(candidate);
      this._installGlobals(settings.globals);

      if (this._booted) {
        this._attachProcessHandlers();
        this._attachEventBridge();
        this._attachSignalHandlers();
      }

      if (oldChannels && oldChannels !== candidate.channels) {
        await withTimeout(
          oldChannels.close({ reason: 'logger-reload' }),
          settings.shutdownTimeoutMs,
          'Previous RawNode Logger close()',
        ).catch((error) => {
          loggerCall(
            this.logger,
            'warn',
            '[LoggerServiceProvider] previous logger runtime did not close cleanly after reload.',
            null,
            { error },
          );
        });
      }

      this.state = candidate.settings.enabled ? (this._booted ? 'ready' : 'initialized') : 'disabled';
      dispatch(events, 'logger:provider:reloaded', {
        profile: candidate.snapshot.profile,
        level: candidate.snapshot.level,
        channel: candidate.snapshot.channel,
      });
      return this.logger;
    } catch (error) {
      await candidate?.channels?.close?.({ reason: 'failed-reload' }).catch?.(() => {});
      this.state = previousState;
      loggerCall(this.logger, 'error', '[LoggerServiceProvider] reload failed; previous logger remains active.', null, { error });
      dispatch(events, 'logger:provider:reload-failed', { error: safeError(error, true) });
      if (options.throwOnError !== false) throw error;
      return false;
    }
  }

  async teardown(options = {}) {
    if (this._closePromise) return await this._closePromise;
    this._closePromise = this._teardown(options).finally(() => { this._closePromise = null; });
    return await this._closePromise;
  }

  async tearDown(options = {}) { return await this.teardown(options); }
  async shutdown(options = {}) { return await this.teardown(options); }

  async _teardown(options) {
    if (this.state === 'closed') return;
    const events = resolveEvents(this.app);
    this.state = 'closing';
    dispatch(events, 'logger:provider:tearing-down', { health: this.health() });

    this._detachSignalHandlers();
    this._processErrors?.detach?.();
    this._eventBridge?.close?.();
    this._eventBridge = null;

    let failure = null;
    try {
      if (this._channels) {
        await this.flush({
          reason: 'application-shutdown',
          timeoutMs: options.flushTimeoutMs || this.settings?.flushTimeoutMs,
        });
        await withTimeout(
          this._channels.close({ reason: 'application-shutdown' }),
          options.timeoutMs || this.settings?.shutdownTimeoutMs || 10_000,
          'RawNode Logger shutdown close()',
        );
      }
    } catch (error) {
      failure = error;
      loggerCall(this._bootstrapLogger, 'error', '[LoggerServiceProvider] logger shutdown was not clean.', null, { error });
      dispatch(events, 'logger:provider:teardown-failed', { error: safeError(error, true) });
    } finally {
      this._channels = null;
      this._activeLoggers = [];
      this._target = this._bootstrapLogger;
      try { this.logger.swap(this._bootstrapLogger); } catch {}
      this._restoreGlobals();
      this._removeApplicationHelpers();
      this._restoreContainerLogger();
      this._booted = false;
      this.state = 'closed';
    }

    dispatch(events, 'logger:provider:closed', { failed: Boolean(failure) });
    if (failure && options.throwOnError === true) throw failure;
  }

  health() {
    const runtime = this.logger.health?.() || { status: 'unknown' };
    return {
      ...runtime,
      provider: {
        state: this.state,
        enabled: this.settings?.enabled ?? true,
        booted: this._booted,
        processHandlers: this._processErrors?.handlers?.size || 0,
        eventBridgeListeners: this._eventBridge?.listeners?.length || 0,
      },
      channels: this._channels?.health?.() || null,
    };
  }

  async inspect(options = {}) {
    const report = {
      health: this.health(),
      configuration: redactConfiguration(this._liveConfiguration.snapshot()),
      configurationDiagnostics: this._liveConfiguration.diagnostics,
      manager: this._channels?.snapshot?.() || null,
      stats: this.logger.stats?.() || {},
      metrics: this.logger.metricsSnapshot?.() || {},
      diagnostics: this.logger.diagnosticsSnapshot?.() || [],
    };
    if (options.doctor === true) report.doctor = await this.doctor(options);
    return report;
  }

  async doctor(options = {}) {
    const configuration = this.configuration || this._liveConfiguration.current || this._sourceConfiguration || {};
    const report = await runDoctor({ configuration, ...options });
    const providerChecks = [
      {
        name: 'foundation-provider-state',
        ok: ['initialized', 'booting', 'ready', 'degraded', 'disabled'].includes(this.state),
        state: this.state,
      },
      {
        name: 'foundation-stable-proxy',
        ok: this.logger instanceof SwappableLogger && typeof this.logger.swap === 'function',
      },
      {
        name: 'foundation-lifecycle-bindings',
        ok: Boolean(safeResolve(this.app, 'logger.manager', null) && safeResolve(this.app, 'logger.health', null)),
      },
    ];
    const failures = [
      ...(report.checks || []).filter((check) => !check.ok),
      ...providerChecks.filter((check) => !check.ok),
    ];
    return {
      ...report,
      checks: [...(report.checks || []), ...providerChecks],
      failures: failures.length,
      ok: failures.length === 0,
      provider: { state: this.state, health: this.health() },
    };
  }

  httpMiddleware() {
    return this._httpMiddleware || (async (_req, _res, next) => await next());
  }

  _resolveRawConfiguration() {
    const config = safeResolve(this.app, 'config', {});
    const appSection = configGet(config, 'app', {});
    const nested = appSection?.logger || appSection?.logging;
    const logging = configGet(config, 'logging', null);
    const logger = configGet(config, 'logger', null);

    return deepMerge(
      deepMerge(isPlainObject(nested) ? nested : {}, isPlainObject(logging) ? logging : {}),
      deepMerge(isPlainObject(logger) ? logger : {}, isPlainObject(this.options.config) ? this.options.config : {}),
    );
  }

  async _buildCandidate(normalized, settings) {
    const configuration = new LoggerConfiguration(normalized, {
      defaults: false,
      strict: settings.strictConfig,
    });
    const snapshot = configuration.snapshot();
    const runtimeChannels = materializeChannelFormatters(snapshot.channels, this._bootstrapLogger);
    const diagnostics = productionDiagnostics(snapshot, settings);
    const errors = diagnostics.filter((item) => item.severity === 'error');
    if (errors.length && settings.strictConfig) {
      throw new LoggerProviderError('RawNode Logger production policy validation failed.', {
        code: 'LOGGER_PRODUCTION_POLICY_FAILED',
        phase: 'init',
        diagnostics,
      });
    }

    const activeNames = new Set(activeLeafChannelNames(snapshot));
    for (const warning of [...configuration.diagnostics, ...diagnostics].filter((item) => item.severity === 'warning')) {
      if (warning.code === 'LOGGER_FORMATTER_INVALID' && String(warning.path || '').startsWith('channels.')) continue;
      if (warning.code === 'LOGGER_AUDIT_KEY_MISSING') {
        const channelName = String(warning.path || '').split('.')[1];
        if (channelName && !activeNames.has(channelName)) continue;
      }
      loggerCall(this._bootstrapLogger, 'warn', `[LoggerServiceProvider] ${warning.message}`, {
        code: warning.code,
        path: warning.path,
      });
    }

    const observability = isPlainObject(snapshot.observability)
      ? snapshot.observability
      : (isPlainObject(snapshot.metrics) ? snapshot.metrics : { enabled: snapshot.metrics !== false });

    const channels = new ChannelManager({
      default: snapshot.channel || snapshot.default || 'stack',
      channels: runtimeChannels,
      drivers: this.options.drivers,
      loggerFactory: this.options.loggerFactory,
      base: {
        profile: snapshot.profile,
        level: snapshot.level,
        mode: snapshot.mode || (snapshot.profile === 'v1' ? 'json' : 'object'),
        colors: false,
        service: snapshot.service,
        environment: snapshot.environment,
        security: {
          enabled: snapshot.security?.redact !== false,
          redact: snapshot.security?.redact !== false,
          sanitizeControls: snapshot.security?.sanitize !== false,
          ...(snapshot.security || {}),
        },
        queue: snapshot.queue,
        pipelineQueue: snapshot.pipelineQueue || snapshot.queue?.pipeline,
        transportQueue: snapshot.transportQueue || snapshot.queue?.transport,
        circuitBreaker: snapshot.circuitBreaker,
        observability,
      },
    });

    channels.setBindingResolver((key) => safeResolve(this.app, key, null));
    this._registerCustomDrivers(channels, snapshot);

    let target;
    const activeLoggers = [];
    try {
      target = channels.channel(channels.default());
      activeLoggers.push(target);
      for (const name of activeNames) activeLoggers.push(channels.channel(name));
    } catch (error) {
      await channels.close({ reason: 'channel-initialization-failure' }).catch(() => {});
      throw new LoggerProviderError(`Could not resolve the default logger channel [${channels.default()}].`, {
        code: 'LOGGER_DEFAULT_CHANNEL_FAILED',
        phase: 'init',
        cause: error,
      });
    }

    const processErrors = this._createProcessErrorHandler(snapshot);
    const httpMiddleware = snapshot.http?.enabled === false
      ? async (_req, _res, next) => await next()
      : createHttpLoggingMiddleware(this.logger, snapshot.http || {});

    return {
      configuration,
      snapshot,
      settings,
      channels,
      target,
      activeLoggers: [...new Set(activeLoggers)],
      processErrors,
      httpMiddleware,
      eventConfiguration: snapshot.events || {},
    };
  }

  _registerCustomDrivers(manager, snapshot) {
    const definitions = snapshot.drivers;
    if (definitions instanceof Map) {
      for (const [name, factory] of definitions) manager.extend(name, factory, { replace: true });
    } else if (isPlainObject(definitions)) {
      for (const [name, factory] of Object.entries(definitions)) {
        if (typeof factory === 'function') manager.extend(name, factory, { replace: true });
      }
    }

    for (const extension of safeTagged(this.app, LOGGER_DRIVER_TAG)) {
      let name;
      let factory;
      if (typeof extension === 'function') {
        name = extension.driver || extension.driverName || extension.loggerDriver || extension.name;
        factory = extension;
      } else if (isPlainObject(extension)) {
        name = extension.driver || extension.driverName || extension.name;
        factory = extension.factory || extension.create || extension.resolve;
      }
      if (!name || typeof factory !== 'function') continue;
      const normalized = String(name).trim().toLowerCase();
      if (BUILT_IN_DRIVERS.has(normalized) && extension?.replace !== true) continue;
      manager.extend(normalized, factory, { replace: true });
    }
  }

  _createProcessErrorHandler(snapshot) {
    const options = snapshot.processErrors || {};
    if (options.enabled !== true) return null;
    return new ProcessErrorHandler(this.logger, {
      uncaughtException: options.uncaughtException !== false,
      unhandledRejection: options.unhandledRejection !== false,
      warning: options.warning === true,
      exitOnUncaught: options.exitOnUncaught === true,
      flushTimeoutMs: options.flushTimeoutMs,
    });
  }

  _activateCandidate(candidate) {
    this.settings = candidate.settings;
    this.configuration = candidate.configuration;
    this._liveConfiguration.set(candidate.configuration);
    this._channels = candidate.channels;
    this._activeLoggers = candidate.activeLoggers || [candidate.target];
    this._target = candidate.target;
    this._processErrors = candidate.processErrors;
    this._httpMiddleware = candidate.httpMiddleware;
    this._eventConfiguration = candidate.eventConfiguration;
    this.logger.swap(candidate.target);
    tryBind(this.app, 'logger.processErrors', this._processErrors);
    tryBind(this.app, 'logger.eventBridge', null);
  }

  _attachProcessHandlers() {
    if (!this._processErrors) return;
    this._processErrors.attach();
    tryBind(this.app, 'logger.processErrors', this._processErrors);
  }

  _attachEventBridge() {
    const config = this._eventConfiguration || {};
    if (config.enabled !== true) return;
    const events = resolveEvents(this.app);
    if (!events || typeof events.on !== 'function') return;

    const bridge = new EventLoggingBridge(events, this.logger, { channel: config.channel || 'events' });
    const listeners = isPlainObject(config.listeners) ? config.listeners : {};
    for (const [eventName, definition] of Object.entries(listeners)) {
      if (eventName.startsWith('logger:')) continue;
      const level = typeof definition === 'string' ? definition : definition?.level || 'info';
      const mapper = typeof definition === 'object' && typeof definition.mapper === 'function'
        ? definition.mapper
        : null;
      bridge.listen(eventName, level, mapper);
    }
    this._eventBridge = bridge;
    tryBind(this.app, 'logger.events', bridge);
    tryBind(this.app, 'logger.eventBridge', bridge);
  }

  _attachSignalHandlers() {
    this._detachSignalHandlers();
    if (!this.settings?.reopenOnSighup) return;
    const handler = () => {
      Promise.resolve(this.reopen({ reason: 'SIGHUP' })).catch((error) => {
        loggerCall(this.logger, 'warn', '[LoggerServiceProvider] SIGHUP reopen failed.', null, { error });
      });
    };
    process.on('SIGHUP', handler);
    this._signalHandlers.set('SIGHUP', handler);
  }

  _detachSignalHandlers() {
    for (const [signal, handler] of this._signalHandlers) {
      try { process.off(signal, handler); } catch {}
    }
    this._signalHandlers.clear();
  }

  _bindApplicationHelpers() {
    const helpers = {
      logger: (channel = null) => channel ? this._manager.channel(channel) : this.logger,
      log: (...args) => this.logger.info(...args),
      logChannel: (channel) => this._manager.channel(channel),
      loggerHealth: () => this.health(),
      withLogContext: (context, callback, ...args) => this.logger.runWithContext?.(context, callback, ...args),
    };

    for (const [name, helper] of Object.entries(helpers)) {
      if (typeof this.app?.[name] === 'function') continue;
      try {
        if (!this._appHelperPrevious.has(name)) {
          this._appHelperPrevious.set(name, {
            had: Object.prototype.hasOwnProperty.call(this.app, name),
            value: this.app[name],
          });
        }
        this.app[name] = helper;
      } catch {}
    }
  }

  _removeApplicationHelpers() {
    for (const [name, previous] of this._appHelperPrevious) {
      try {
        if (previous.had) this.app[name] = previous.value;
        else delete this.app[name];
      } catch {}
    }
    this._appHelperPrevious.clear();
  }

  _installGlobals(enabled) {
    if (!enabled) {
      this._restoreGlobals();
      return;
    }
    if (!this._previousGlobals) {
      this._previousGlobals = {
        logger: globalThis.logger,
        log: globalThis.log,
        hadLogger: Object.prototype.hasOwnProperty.call(globalThis, 'logger'),
        hadLog: Object.prototype.hasOwnProperty.call(globalThis, 'log'),
      };
    }
    globalThis.logger = this.logger;
    globalThis.log = (...args) => this.logger.info(...args);
  }

  _restoreGlobals() {
    if (!this._previousGlobals) return;
    const previous = this._previousGlobals;
    try {
      if (previous.hadLogger) globalThis.logger = previous.logger;
      else delete globalThis.logger;
      if (previous.hadLog) globalThis.log = previous.log;
      else delete globalThis.log;
    } catch {}
    this._previousGlobals = null;
  }

  _restoreContainerLogger() {
    if (!this._containerLoggerPrevious || !this.app?.container) return;
    const previous = this._containerLoggerPrevious;
    try {
      if (previous.had) this.app.container.logger = previous.value;
      else delete this.app.container.logger;
    } catch {}
    this._containerLoggerPrevious = null;
  }

  _defaultFailFast() {
    const environment = envString('APP_ENV', envString('NODE_ENV', 'development'));
    return environment === 'production';
  }
}

/** Backward-compatible provider name used by existing RawNode applications. */
export class LoggerServiceProvider extends RawNodeLoggerServiceProvider {}

export default LoggerServiceProvider;

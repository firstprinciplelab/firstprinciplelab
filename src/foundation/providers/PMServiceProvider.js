'use strict';

// src/foundation/providers/PMServiceProvider.js
//
// RawNode PM enterprise integration provider.
//
// Design goals:
// - zero external dependencies; primitive Node.js + first-party RawNode PM only
// - no daemon ownership inside application workers
// - lazy runtime/control construction (disabled PM adds almost no runtime cost)
// - readiness/liveness integration with RawNode Foundation
// - health/metrics aggregation without forcing optional services to become critical
// - bounded control frames, deadlines, redacted settings, and idempotent teardown
// - provider-owned, tagged console commands
// - backward compatibility with the original runtime.pm / pm.runtime bindings

import path from 'node:path';
import { allowsBackgroundAutoStart } from '../lifecycle/InvocationContext.js';
import { ControlClient } from '#pm/control/ControlClient.js';
import { RuntimeAgent } from '#pm/runtime/RuntimeAgent.js';
import { RawNodeRuntimeAdapter } from '#pm/runtime/RawNodeRuntimeAdapter.js';
import { SecretRedactor } from '#pm/security/SecretRedactor.js';
import { RAWNODE_PM_COMMANDS } from '#pm/integrations/commands.js';
import { ensureDaemon, pingDaemon } from '#pm/console/daemon.js';
import { resolveStatePaths } from '#pm/support/paths.js';
import { withTimeout } from '#pm/support/async.js';

/* -------------------------------------------------------------------------- */
/* Constants                                                                  */
/* -------------------------------------------------------------------------- */

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enable', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disable', 'disabled']);
const COMMAND_TAG = 'console.command';
const DEFAULT_RESOURCE_NAMES = Object.freeze([
  'http',
  'mongo',
  'redis',
  'cache',
  'session',
  'websocket',
  'tcp',
  'udp',
  'view',
  'events',
]);
const DEFAULT_FORWARD_PACKETS = Object.freeze([
  'runtime:online',
  'runtime:ready',
  'runtime:draining',
  'runtime:drained',
  'runtime:shutdown-complete',
  'runtime:error',
  'runtime:health',
  'runtime:diagnostic-ready',
  'runtime:config-reloaded',
]);
const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

/* -------------------------------------------------------------------------- */
/* Error                                                                      */
/* -------------------------------------------------------------------------- */

export class PMProviderError extends Error {
  constructor(message, options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = 'PMProviderError';
    this.code = options.code || 'RNPM_PROVIDER_ERROR';
    this.status = Number(options.status || 500);
    this.details = options.details || null;
    if (options.cause && !this.cause) this.cause = options.cause;
  }

  toJSON() {
    return {
      name: this.name,
      code: this.code,
      status: this.status,
      message: this.message,
      details: this.details,
    };
  }
}

/* -------------------------------------------------------------------------- */
/* Tiny utilities                                                             */
/* -------------------------------------------------------------------------- */

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function deepGet(object, key, fallback = undefined) {
  if (!object || !key) return fallback;
  const parts = Array.isArray(key) ? key : String(key).split('.');
  let current = object;

  for (const part of parts) {
    if (BLOCKED_KEYS.has(part) || current == null || typeof current !== 'object') return fallback;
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
  } catch {
    return fallback;
  }
  return deepGet(config, key, fallback);
}

function firstDefined(...values) {
  for (const value of values) {
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return undefined;
}

function envString(name) {
  const value = process.env[name];
  if (value == null) return undefined;
  const normalized = String(value).trim();
  return normalized || undefined;
}

function envFirst(...names) {
  for (const name of names) {
    const value = envString(name);
    if (value !== undefined) return value;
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

function parseInteger(value, fallback, options = {}) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  const integer = Math.trunc(number);
  const minimum = options.min ?? Number.MIN_SAFE_INTEGER;
  const maximum = options.max ?? Number.MAX_SAFE_INTEGER;
  return Math.max(minimum, Math.min(maximum, integer));
}

function parseDuration(value, fallback, options = {}) {
  if (value == null || value === '') return fallback;
  if (typeof value === 'number') return clampNumber(value, fallback, options);

  const input = String(value).trim().toLowerCase();
  const match = input.match(/^(-?\d+(?:\.\d+)?)\s*(ms|s|m|h|d)?$/);
  if (!match) return fallback;

  const scale = {
    ms: 1,
    s: 1_000,
    m: 60_000,
    h: 3_600_000,
    d: 86_400_000,
  }[match[2] || 'ms'];

  return clampNumber(Number(match[1]) * scale, fallback, options);
}

function parseBytes(value, fallback, options = {}) {
  if (value == null || value === '') return fallback;
  if (typeof value === 'number') return clampNumber(value, fallback, options);

  const input = String(value).trim().toLowerCase();
  const match = input.match(/^(-?\d+(?:\.\d+)?)\s*(b|kb|kib|mb|mib|gb|gib)?$/);
  if (!match) return fallback;

  const scale = {
    b: 1,
    kb: 1_000,
    kib: 1_024,
    mb: 1_000_000,
    mib: 1_048_576,
    gb: 1_000_000_000,
    gib: 1_073_741_824,
  }[match[2] || 'b'];

  return clampNumber(Number(match[1]) * scale, fallback, options);
}

function clampNumber(value, fallback, options = {}) {
  if (!Number.isFinite(Number(value))) return fallback;
  const minimum = options.min ?? Number.MIN_SAFE_INTEGER;
  const maximum = options.max ?? Number.MAX_SAFE_INTEGER;
  return Math.max(minimum, Math.min(maximum, Math.trunc(Number(value))));
}

function parseList(value, fallback = []) {
  if (Array.isArray(value)) {
    return Array.from(new Set(value.map((item) => String(item).trim()).filter(Boolean)));
  }
  if (typeof value !== 'string') return fallback.slice();
  return Array.from(new Set(value.split(',').map((item) => item.trim()).filter(Boolean)));
}

function normalizeNameList(value, fallback = []) {
  return parseList(value, fallback).map((item) => item.toLowerCase());
}

function deepFreeze(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const item of Object.values(value)) deepFreeze(item, seen);
  return Object.freeze(value);
}

function safeResolve(app, key, fallback = null) {
  try {
    if (typeof app?.tryResolve === 'function') {
      const value = app.tryResolve(key, fallback);
      return value === undefined ? fallback : value;
    }
    if (typeof app?.resolve === 'function') {
      const value = app.resolve(key);
      return value === undefined ? fallback : value;
    }
  } catch {
    return fallback;
  }
  return fallback;
}

function hasBinding(app, key) {
  try {
    if (typeof app?.bound === 'function') return app.bound(key);
    if (typeof app?.container?.bound === 'function') return app.container.bound(key);
    if (typeof app?.container?.has === 'function') return app.container.has(key);
  } catch {
    return false;
  }
  return false;
}

function resolveLogger(app) {
  const logger = safeResolve(app, 'logger', null) || app?.logger || console;
  return logger && (typeof logger.info === 'function' || typeof logger.log === 'function')
    ? logger
    : console;
}

function resolveEvents(app) {
  const events = safeResolve(app, 'events', null);
  return events && (typeof events.dispatch === 'function' || typeof events.emit === 'function')
    ? events
    : null;
}

function dispatch(events, eventName, ...args) {
  if (!events) return;
  try {
    const result = typeof events.dispatch === 'function'
      ? events.dispatch(eventName, ...args)
      : events.emit(eventName, ...args);
    if (result && typeof result.then === 'function') result.catch(() => {});
  } catch {
    // PM observability must never break process lifecycle.
  }
}

function log(logger, level, ...args) {
  const method = logger?.[level] || logger?.log || console.log;
  try {
    method.call(logger, ...args);
  } catch {
    try { console.log(...args); } catch {}
  }
}

function safeError(error, options = {}) {
  if (!error) return null;
  if (typeof error.toJSON === 'function') {
    try { return error.toJSON(); } catch {}
  }
  return {
    name: error.name || 'Error',
    code: error.code || null,
    status: error.status || null,
    message: error.message || String(error),
    ...(options.stack === true ? { stack: error.stack || null } : {}),
  };
}

/**
 * Convert operator/application metadata into a bounded, IPC-safe structure.
 * Node child-process IPC defaults to JSON serialization in RawNode PM, so a
 * circular object, getter, huge Buffer, or BigInt must never break readiness.
 */
function safeRuntimePayload(value, options = {}, state = null, depth = 0) {
  const limits = state?.limits || {
    maxDepth: parseInteger(options.maxDepth, 6, { min: 1, max: 20 }),
    maxProperties: parseInteger(options.maxProperties, 128, { min: 1, max: 10_000 }),
    maxItems: parseInteger(options.maxItems, 128, { min: 1, max: 10_000 }),
    maxStringBytes: parseBytes(options.maxStringBytes, 16 * 1024, { min: 64, max: 1024 * 1024 }),
    maxBinaryBytes: parseBytes(options.maxBinaryBytes, 256, { min: 0, max: 64 * 1024 }),
  };
  const context = state || { seen: new WeakSet(), limits };

  if (value == null || typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    if (Buffer.byteLength(value) <= limits.maxStringBytes) return value;
    const preview = Buffer.from(value).subarray(0, limits.maxStringBytes).toString('utf8');
    return `${preview}…[truncated]`;
  }
  if (typeof value === 'number') return Number.isFinite(value) ? value : String(value);
  if (typeof value === 'bigint') return `${value}n`;
  if (typeof value === 'symbol') return String(value);
  if (typeof value === 'function') return `[Function${value.name ? `: ${value.name}` : ''}]`;

  if (value instanceof Error) return safeError(value, { stack: false });
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) {
    const bytes = Buffer.from(value.buffer, value.byteOffset, value.byteLength);
    const preview = limits.maxBinaryBytes > 0
      ? bytes.subarray(0, limits.maxBinaryBytes).toString('base64')
      : '';
    return {
      type: Buffer.isBuffer(value) ? 'Buffer' : value.constructor?.name || 'Uint8Array',
      byteLength: bytes.byteLength,
      encoding: 'base64',
      preview,
      truncated: bytes.byteLength > limits.maxBinaryBytes,
    };
  }

  if (depth >= limits.maxDepth) return '[MaxDepth]';
  if (context.seen.has(value)) return '[Circular]';
  context.seen.add(value);

  try {
    if (Array.isArray(value)) {
      const output = [];
      const count = Math.min(value.length, limits.maxItems);
      for (let index = 0; index < count; index++) {
        output.push(safeRuntimePayload(value[index], options, context, depth + 1));
      }
      if (value.length > count) output.push(`[+${value.length - count} items]`);
      return output;
    }

    if (value instanceof Map) {
      const output = Object.create(null);
      let count = 0;
      for (const [key, item] of value) {
        if (count++ >= limits.maxProperties) break;
        output[String(key)] = safeRuntimePayload(item, options, context, depth + 1);
      }
      if (value.size > limits.maxProperties) output.__truncated = value.size - limits.maxProperties;
      return output;
    }

    if (value instanceof Set) {
      return safeRuntimePayload(Array.from(value), options, context, depth + 1);
    }

    const output = Object.create(null);
    let descriptors;
    try { descriptors = Object.getOwnPropertyDescriptors(value); }
    catch { return String(value); }

    let count = 0;
    for (const key of Object.keys(descriptors)) {
      if (BLOCKED_KEYS.has(key)) continue;
      if (count++ >= limits.maxProperties) {
        output.__truncated = Math.max(1, Object.keys(descriptors).length - limits.maxProperties);
        break;
      }
      const descriptor = descriptors[key];
      if (!descriptor?.enumerable) continue;
      if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
        output[key] = '[Accessor]';
        continue;
      }
      output[key] = safeRuntimePayload(descriptor.value, options, context, depth + 1);
    }
    return output;
  } finally {
    context.seen.delete(value);
  }
}

function safeRuntimeMeta(value) {
  const safe = safeRuntimePayload(value);
  if (isPlainObject(safe)) return safe;
  if (safe == null) return Object.create(null);
  return { value: safe };
}

function safeRedactedPayload(redactor, value) {
  // Sanitize before redaction so accessors and hostile/circular objects are
  // never evaluated by the redaction walk.
  const sanitized = safeRuntimePayload(value);
  return safeRuntimePayload(redactor?.redact?.(sanitized) ?? sanitized);
}

function bindSingleton(app, key, factory) {
  if (hasBinding(app, key)) return false;
  app.singleton(key, factory);
  return true;
}

function bindInstance(app, key, value) {
  if (hasBinding(app, key)) return false;
  if (typeof app.instance === 'function') app.instance(key, value);
  else app.singleton(key, () => value);
  return true;
}

function alias(app, aliasName, original) {
  if (hasBinding(app, aliasName)) return false;
  try {
    if (typeof app.alias === 'function') {
      app.alias(aliasName, original);
      return true;
    }
  } catch {}
  return bindSingleton(app, aliasName, () => app.resolve(original));
}

function tag(app, key, ...tags) {
  try {
    if (typeof app.tag === 'function') {
      app.tag(key, ...tags);
      return true;
    }
    if (typeof app.container?.tag === 'function') {
      app.container.tag(key, ...tags);
      return true;
    }
  } catch {}
  return false;
}

function callSnapshot(value) {
  if (value == null) return null;
  if (typeof value === 'function') return value();
  for (const method of ['snapshot', 'metrics', 'stats', 'getStats', 'health', 'diagnostics']) {
    if (typeof value?.[method] !== 'function') continue;
    return value[method]();
  }
  return value;
}

async function invokeFirstBinding(app, keys, args = []) {
  for (const key of keys) {
    if (!hasBinding(app, key)) continue;
    const value = safeResolve(app, key, undefined);
    if (value === undefined) continue;
    if (typeof value === 'function') return await value(...args);
    return await Promise.resolve(callSnapshot(value));
  }
  return undefined;
}

function normalizeHealth(value) {
  if (value == null) return { ok: true, skipped: true };
  if (typeof value === 'boolean') return { ok: value };
  if (!isPlainObject(value)) return { ok: value !== false, value };
  const ok = value.ok !== undefined
    ? value.ok !== false
    : value.ready !== undefined
      ? value.ready !== false
      : value.status !== 'error' && value.status !== 'failed' && value.status !== 'unhealthy';
  return { ...value, ok };
}

function commandName(signature) {
  return String(signature || '')
    .trim()
    .split(/\s+/)[0]
    .replace(/:/g, '.');
}

function appIdentity(app) {
  const config = safeResolve(app, 'config', null);
  return {
    name: firstDefined(
      envString('RAWNODE_APP_NAME'),
      envString('APP_NAME'),
      configGet(config, 'app.name', null),
      process.env.RAWNODE_PM_APP,
      'rawnode',
    ),
    environment: app?.environment || process.env.APP_ENV || process.env.NODE_ENV || 'development',
    profile: app?.applicationProfile || process.env.RAWNODE_APP_PROFILE || 'full',
  };
}

/* -------------------------------------------------------------------------- */
/* Configuration                                                              */
/* -------------------------------------------------------------------------- */

function normalizePMSettings(config, app) {
  const raw = configGet(config, 'pm', {});
  const conf = isPlainObject(raw) ? raw : {};
  const runtimeConf = isPlainObject(conf.runtime) ? conf.runtime : {};
  const controlConf = isPlainObject(conf.control) ? conf.control : {};
  const commandConf = isPlainObject(conf.commands) ? conf.commands : {};
  const eventConf = isPlainObject(conf.events) ? conf.events : {};
  const readinessConf = isPlainObject(conf.readiness) ? conf.readiness : {};
  const resourcesConf = isPlainObject(runtimeConf.resources) ? runtimeConf.resources : {};
  const trackingConf = isPlainObject(runtimeConf.tracking) ? runtimeConf.tracking : {};

  const identity = appIdentity(app);
  const production = identity.environment === 'production';
  const managed = process.env.RAWNODE_PM_MANAGED === '1';

  const enabled = parseBool(firstDefined(
    envFirst('RAWNODE_PM_ENABLED', 'PM_ENABLED'),
    conf.enabled,
  ), true);

  const strictConfig = parseBool(firstDefined(
    envFirst('RAWNODE_PM_STRICT_CONFIG', 'PM_STRICT_CONFIG'),
    conf.strictConfig,
  ), production);

  const failFast = parseBool(firstDefined(
    envFirst('RAWNODE_PM_FAIL_FAST', 'PM_FAIL_FAST'),
    conf.failFast,
  ), production && managed);

  const bootSummary = parseBool(firstDefined(
    envFirst('RAWNODE_PM_BOOT_SUMMARY', 'PM_BOOT_SUMMARY'),
    conf.bootSummary,
  ), true);

  const stateDirRaw = firstDefined(
    envString('RAWNODE_PM_HOME'),
    conf.stateDir,
    undefined,
  );
  const paths = resolveStatePaths(stateDirRaw);

  const runtimeEnabled = parseBool(firstDefined(
    envFirst('RAWNODE_PM_RUNTIME', 'PM_RUNTIME'),
    runtimeConf.enabled,
  ), managed);

  const runtimeRequired = parseBool(firstDefined(
    envFirst('RAWNODE_PM_RUNTIME_REQUIRED', 'PM_RUNTIME_REQUIRED'),
    runtimeConf.required,
  ), managed);

  const autoReadyAfterBoot = parseBool(firstDefined(
    envFirst('RAWNODE_PM_AUTO_READY', 'PM_AUTO_READY'),
    runtimeConf.autoReadyAfterBoot,
  ), false);

  const autoReadyOnProtocols = parseBool(firstDefined(
    envFirst('RAWNODE_PM_AUTO_READY_PROTOCOLS', 'PM_AUTO_READY_PROTOCOLS'),
    runtimeConf.autoReadyOnProtocols,
  ), false);

  const requiredProtocols = normalizeNameList(firstDefined(
    envFirst('RAWNODE_PM_READY_PROTOCOLS', 'PM_READY_PROTOCOLS'),
    runtimeConf.requiredProtocols,
  ), []);

  const incidentDir = path.resolve(
    app?.rootPath || process.cwd(),
    firstDefined(
      envString('RAWNODE_PM_INCIDENT_DIR'),
      runtimeConf.incidentDir,
      'storage/framework/pm/incidents',
    ),
  );

  const resourceNames = normalizeNameList(firstDefined(
    envFirst('RAWNODE_PM_RESOURCES', 'PM_RESOURCES'),
    resourcesConf.include,
  ), DEFAULT_RESOURCE_NAMES);

  const requiredResources = normalizeNameList(firstDefined(
    envFirst('RAWNODE_PM_REQUIRED_RESOURCES', 'PM_REQUIRED_RESOURCES'),
    resourcesConf.required,
  ), []);

  const forwardPackets = normalizeNameList(firstDefined(
    envFirst('RAWNODE_PM_FORWARD_PACKET_TYPES', 'PM_FORWARD_PACKET_TYPES'),
    eventConf.forwardTypes,
  ), DEFAULT_FORWARD_PACKETS);

  const settings = {
    enabled,
    strictConfig,
    failFast,
    bootSummary,
    managed,
    identity,
    stateDir: paths.root,
    paths,

    runtime: {
      enabled: enabled && runtimeEnabled,
      required: enabled && runtimeRequired,
      autoReadyAfterBoot,
      autoReadyOnProtocols,
      requiredProtocols,
      captureSignals: parseBool(firstDefined(
        envFirst('RAWNODE_PM_CAPTURE_SIGNALS', 'PM_CAPTURE_SIGNALS'),
        runtimeConf.captureSignals,
      ), true),
      autoExit: parseBool(firstDefined(
        envFirst('RAWNODE_PM_AUTO_EXIT', 'PM_AUTO_EXIT'),
        runtimeConf.autoExit,
      ), true),
      telemetryIntervalMs: parseDuration(firstDefined(
        envFirst('RAWNODE_PM_TELEMETRY_INTERVAL', 'PM_TELEMETRY_INTERVAL'),
        runtimeConf.telemetryIntervalMs,
      ), 2_000, { min: 250, max: 3_600_000 }),
      eventLoopResolutionMs: parseDuration(firstDefined(
        envFirst('RAWNODE_PM_EVENT_LOOP_RESOLUTION_MS', 'PM_EVENT_LOOP_RESOLUTION_MS'),
        runtimeConf.eventLoopResolutionMs,
      ), 20, { min: 10, max: 1_000 }),
      healthTimeoutMs: parseDuration(firstDefined(
        envFirst('RAWNODE_PM_RUNTIME_HEALTH_TIMEOUT_MS', 'PM_RUNTIME_HEALTH_TIMEOUT_MS'),
        runtimeConf.healthTimeoutMs,
      ), 5_000, { min: 100, max: 120_000 }),
      shutdownTimeoutMs: parseDuration(firstDefined(
        envFirst('RAWNODE_PM_RUNTIME_SHUTDOWN_TIMEOUT_MS', 'PM_RUNTIME_SHUTDOWN_TIMEOUT_MS'),
        runtimeConf.shutdownTimeoutMs,
      ), 10_000, { min: 100, max: 300_000 }),
      incidentDir,
      resources: {
        enabled: parseBool(firstDefined(
          envFirst('RAWNODE_PM_REGISTER_RESOURCES', 'PM_REGISTER_RESOURCES'),
          resourcesConf.enabled,
        ), true),
        include: resourceNames,
        required: requiredResources,
      },
      tracking: {
        enabled: parseBool(firstDefined(
          envFirst('RAWNODE_PM_AUTO_TRACK_SERVERS', 'PM_AUTO_TRACK_SERVERS'),
          trackingConf.enabled,
        ), true),
        http: parseBool(firstDefined(
          envFirst('RAWNODE_PM_AUTO_TRACK_HTTP', 'PM_AUTO_TRACK_HTTP'),
          trackingConf.http,
        ), true),
        protocols: parseBool(firstDefined(
          envFirst('RAWNODE_PM_TRACK_PROTOCOL_EVENTS', 'PM_TRACK_PROTOCOL_EVENTS'),
          trackingConf.protocolEvents,
        ), true),
      },
    },

    control: {
      enabled: enabled && parseBool(firstDefined(
        envFirst('RAWNODE_PM_CONTROL', 'PM_CONTROL'),
        controlConf.enabled,
      ), true),
      required: enabled && parseBool(firstDefined(
        envFirst('RAWNODE_PM_CONTROL_REQUIRED', 'PM_CONTROL_REQUIRED'),
        controlConf.required,
      ), false),
      autoStart: parseBool(firstDefined(
        envFirst('RAWNODE_PM_CONTROL_AUTO_START', 'PM_CONTROL_AUTO_START'),
        controlConf.autoStart,
      ), false),
      pingOnBoot: parseBool(firstDefined(
        envFirst('RAWNODE_PM_CONTROL_PING_ON_BOOT', 'PM_CONTROL_PING_ON_BOOT'),
        controlConf.pingOnBoot,
      ), managed),
      timeoutMs: parseDuration(firstDefined(
        envFirst('RAWNODE_PM_CONTROL_TIMEOUT_MS', 'PM_CONTROL_TIMEOUT_MS'),
        controlConf.timeoutMs,
      ), 10_000, { min: 250, max: 300_000 }),
      pingTimeoutMs: parseDuration(firstDefined(
        envFirst('RAWNODE_PM_CONTROL_PING_TIMEOUT_MS', 'PM_CONTROL_PING_TIMEOUT_MS'),
        controlConf.pingTimeoutMs,
      ), 750, { min: 100, max: 30_000 }),
      startTimeoutMs: parseDuration(firstDefined(
        envFirst('RAWNODE_PM_CONTROL_START_TIMEOUT_MS', 'PM_CONTROL_START_TIMEOUT_MS'),
        controlConf.startTimeoutMs,
      ), 10_000, { min: 250, max: 120_000 }),
      maxFrameBytes: parseBytes(firstDefined(
        envFirst('RAWNODE_PM_CONTROL_MAX_FRAME_BYTES', 'PM_CONTROL_MAX_FRAME_BYTES'),
        controlConf.maxFrameBytes,
      ), 1024 * 1024, { min: 4_096, max: 64 * 1024 * 1024 }),
    },

    commands: {
      enabled: enabled && parseBool(firstDefined(
        envFirst('RAWNODE_PM_COMMANDS', 'PM_COMMANDS'),
        commandConf.enabled,
      ), true),
      tag: String(commandConf.tag || COMMAND_TAG),
    },

    events: {
      enabled: parseBool(firstDefined(
        envFirst('RAWNODE_PM_EVENTS', 'PM_EVENTS'),
        eventConf.enabled,
      ), true),
      forwardPackets: parseBool(firstDefined(
        envFirst('RAWNODE_PM_FORWARD_PACKETS', 'PM_FORWARD_PACKETS'),
        eventConf.forwardPackets,
      ), true),
      forwardMetrics: parseBool(firstDefined(
        envFirst('RAWNODE_PM_FORWARD_METRICS', 'PM_FORWARD_METRICS'),
        eventConf.forwardMetrics,
      ), false),
      forwardTypes: forwardPackets,
      logRuntimeErrors: parseBool(firstDefined(
        envFirst('RAWNODE_PM_LOG_RUNTIME_ERRORS', 'PM_LOG_RUNTIME_ERRORS'),
        eventConf.logRuntimeErrors,
      ), true),
    },

    readiness: {
      enabled: parseBool(firstDefined(
        envFirst('RAWNODE_PM_READINESS', 'PM_READINESS'),
        readinessConf.enabled,
      ), true),
      runtimeCritical: parseBool(firstDefined(
        envFirst('RAWNODE_PM_READINESS_CRITICAL', 'PM_READINESS_CRITICAL'),
        readinessConf.runtimeCritical,
      ), runtimeRequired),
      control: parseBool(firstDefined(
        envFirst('RAWNODE_PM_CONTROL_READINESS', 'PM_CONTROL_READINESS'),
        readinessConf.control,
      ), false),
      controlCritical: parseBool(firstDefined(
        envFirst('RAWNODE_PM_CONTROL_READINESS_CRITICAL', 'PM_CONTROL_READINESS_CRITICAL'),
        readinessConf.controlCritical,
      ), false),
      timeoutMs: parseDuration(firstDefined(
        envFirst('RAWNODE_PM_READINESS_TIMEOUT_MS', 'PM_READINESS_TIMEOUT_MS'),
        readinessConf.timeoutMs,
      ), 5_000, { min: 100, max: 120_000 }),
    },
  };

  return deepFreeze(settings);
}

function publicSettings(settings) {
  return deepFreeze({
    ...settings,
    paths: {
      ...settings.paths,
      token: settings.paths.token ? '[private-token-file]' : null,
    },
  });
}

function validateSettings(settings, app) {
  const errors = [];
  const warnings = [];
  const nodeMajor = Number(process.versions.node.split('.')[0]);

  if (!Number.isInteger(nodeMajor) || nodeMajor < 20) {
    errors.push({
      code: 'RNPM_NODE_VERSION_UNSUPPORTED',
      message: `RawNode PM requires Node.js 20 or newer; current version is ${process.version}.`,
    });
  }

  if (settings.runtime.required && !settings.runtime.enabled) {
    errors.push({
      code: 'RNPM_RUNTIME_REQUIRED_DISABLED',
      message: 'PM runtime is required but RAWNODE_PM_RUNTIME/pm.runtime.enabled disables it.',
    });
  }

  if (settings.runtime.autoReadyOnProtocols && settings.runtime.requiredProtocols.length === 0) {
    warnings.push({
      code: 'RNPM_READY_PROTOCOLS_EMPTY',
      message: 'Protocol auto-readiness is enabled without required protocols; explicit runtime.ready() is still required.',
    });
  }

  if (settings.runtime.autoReadyAfterBoot && settings.identity.profile === 'realtime') {
    warnings.push({
      code: 'RNPM_AUTO_READY_REALTIME',
      message: 'autoReadyAfterBoot can publish readiness before HTTP/WebSocket/TCP/UDP listeners are active.',
    });
  }

  const publicRoot = path.resolve(app?.rootPath || process.cwd(), 'public');
  const stateRoot = path.resolve(settings.paths.root);
  const incidentRoot = path.resolve(settings.runtime.incidentDir);
  if (stateRoot === publicRoot || stateRoot.startsWith(`${publicRoot}${path.sep}`)) {
    errors.push({
      code: 'RNPM_STATE_DIR_PUBLIC',
      message: 'RawNode PM stateDir must not be located under the public web root.',
    });
  }
  if (incidentRoot === publicRoot || incidentRoot.startsWith(`${publicRoot}${path.sep}`)) {
    errors.push({
      code: 'RNPM_INCIDENT_DIR_PUBLIC',
      message: 'RawNode PM incidentDir must not be located under the public web root.',
    });
  }

  if (settings.control.autoStart && settings.managed) {
    warnings.push({
      code: 'RNPM_MANAGED_AUTOSTART_IGNORED',
      message: 'Control daemon auto-start is ignored inside a managed worker to prevent recursive daemon creation.',
    });
  }

  return { ok: errors.length === 0, errors, warnings };
}

/* -------------------------------------------------------------------------- */
/* Redacting runtime adapter                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Protects supervisor telemetry, health packets, and incident metadata from
 * accidentally carrying credentials emitted by a framework service snapshot.
 */
export class EnterpriseRawNodeRuntimeAdapter extends RawNodeRuntimeAdapter {
  constructor(options = {}) {
    super(options);
    this.redactor = options.redactor || new SecretRedactor({
      maxDepth: 16,
      maxArray: 1_000,
    });
  }

  async health(options = {}) {
    return safeRedactedPayload(this.redactor, await super.health(options));
  }

  async metrics() {
    return safeRedactedPayload(this.redactor, await super.metrics());
  }

  async diagnostics(options = {}) {
    return safeRedactedPayload(this.redactor, await super.diagnostics(options));
  }
}

/* -------------------------------------------------------------------------- */
/* Application-side PM manager                                                */
/* -------------------------------------------------------------------------- */

export class RawNodePMManager {
  constructor(app, logger, settings) {
    this.app = app;
    this.logger = logger || console;
    this.settings = settings;
    this.events = settings.events.enabled ? resolveEvents(app) : null;
    this.redactor = new SecretRedactor({ maxDepth: 16, maxArray: 1_000 });

    this._adapter = null;
    this._runtime = null;
    this._controlClient = null;
    this._closed = false;
    this._startedAt = null;
    this._readyAt = null;
    this._lastControlHealth = null;
    this._lastRuntimeHealth = null;
    this._runtimePacketListener = null;
    this._trackedServers = new WeakSet();
    this._trackedServerNames = new Set();
    this._resourceNames = new Set();
    this._readyProtocols = new Map();
  }

  isEnabled() {
    return this.settings.enabled === true;
  }

  isManaged() {
    return this.settings.managed === true;
  }

  adapter() {
    if (this._closed) throw this._closedError();
    if (!this._adapter) {
      this._adapter = new EnterpriseRawNodeRuntimeAdapter({
        app: this.app,
        logger: this.logger,
        incidentDir: this.settings.runtime.incidentDir,
        redactor: this.redactor,
      });
    }
    return this._adapter;
  }

  runtime() {
    if (this._closed) throw this._closedError();
    if (!this._runtime) {
      this._runtime = new RuntimeAgent({
        adapter: this.adapter(),
        managed: this.settings.managed,
        intervalMs: this.settings.runtime.telemetryIntervalMs,
        eventLoopResolution: this.settings.runtime.eventLoopResolutionMs,
        captureSignals: this.settings.runtime.captureSignals,
        autoExit: this.settings.runtime.autoExit,
      });
      this._wireRuntimePackets(this._runtime);
    }
    return this._runtime;
  }

  controlClient(options = {}) {
    if (this._closed) throw this._closedError();
    if (options.fresh === true) this._controlClient = null;
    if (!this._controlClient) {
      this._controlClient = new ControlClient({
        socketPath: this.settings.paths.socket,
        tokenPath: this.settings.paths.token,
        timeoutMs: this.settings.control.timeoutMs,
        maxFrameBytes: this.settings.control.maxFrameBytes,
      });
    }
    return this._controlClient;
  }

  async ensureControl(options = {}) {
    if (!this.settings.control.enabled) {
      throw new PMProviderError('RawNode PM control integration is disabled.', {
        code: 'RNPM_CONTROL_DISABLED',
        status: 503,
      });
    }

    const shouldStart = options.autoStart ?? this.settings.control.autoStart;
    if (shouldStart && !this.settings.managed) {
      await ensureDaemon({
        stateDir: this.settings.stateDir,
        cwd: this.app?.rootPath || process.cwd(),
        startTimeoutMs: options.startTimeoutMs || this.settings.control.startTimeoutMs,
        resurrect: options.resurrect === true,
      });
      return this.controlClient({ fresh: true });
    }

    return this.controlClient();
  }

  async ping(options = {}) {
    if (!this.settings.control.enabled) {
      const result = { ok: true, ready: true, skipped: true, reason: 'control-disabled' };
      this._lastControlHealth = result;
      return result;
    }

    const ping = await pingDaemon({
      stateDir: this.settings.stateDir,
      cwd: this.app?.rootPath || process.cwd(),
      timeoutMs: options.timeoutMs || this.settings.control.pingTimeoutMs,
    });

    const result = ping
      ? { ok: true, ready: true, ...ping }
      : { ok: false, ready: false, error: 'RawNode PM daemon is not reachable.' };
    this._lastControlHealth = { ...result, checkedAt: Date.now() };
    return result;
  }

  async request(command, params = {}, options = {}) {
    if (!command) {
      throw new PMProviderError('pm.request(command, params) requires a command.', {
        code: 'RNPM_CONTROL_COMMAND_REQUIRED',
        status: 400,
      });
    }
    const client = await this.ensureControl(options);
    return await client.request(command, params, {
      timeoutMs: options.timeoutMs || this.settings.control.timeoutMs,
    });
  }

  async subscribe(options = {}, listener = () => {}) {
    const client = await this.ensureControl(options);
    return await client.subscribe(options, listener);
  }

  status(name = null, options = {}) {
    return this.request('status', { name }, options);
  }

  start(manifest = null, options = {}) {
    return this.request('start', {
      manifest,
      name: options.name || null,
      instances: options.instances,
      force: options.force === true,
      all: options.all === true,
      cwd: options.cwd,
      definition: options.definition,
    }, { ...options, timeoutMs: options.timeoutMs || 120_000 });
  }

  stop(name, options = {}) {
    return this.request('stop', { name, ...options }, options);
  }

  restart(name, options = {}) {
    return this.request('restart', { name, ...options }, {
      ...options,
      timeoutMs: options.timeoutMs || 120_000,
    });
  }

  reload(name, options = {}) {
    return this.request('reload', { name, ...options }, {
      ...options,
      timeoutMs: options.timeoutMs || 120_000,
    });
  }

  scale(name, instances, options = {}) {
    return this.request('scale', { name, instances, ...options }, {
      ...options,
      timeoutMs: options.timeoutMs || 120_000,
    });
  }

  logs(name, options = {}) {
    return this.request('logs', {
      name,
      lines: options.lines,
      stream: options.stream,
    }, options);
  }

  daemonMetrics(options = {}) {
    return this.request(options.prometheus ? 'prometheus' : 'metrics', {
      history: options.history === true,
    }, options);
  }

  daemonHealth(options = {}) {
    return this.request('health', {}, options);
  }

  daemonDoctor(options = {}) {
    return this.request('doctor', {}, options);
  }

  save(options = {}) {
    return this.request('save', {}, options);
  }

  resurrect(options = {}) {
    return this.request('resurrect', options, {
      ...options,
      timeoutMs: options.timeoutMs || 120_000,
    });
  }

  async startRuntime(meta = {}) {
    if (!this.settings.enabled || !this.settings.runtime.enabled) {
      return { ok: true, skipped: true, reason: 'runtime-disabled' };
    }

    const runtime = this.runtime();
    if (!runtime.started) {
      runtime.start({
        framework: 'rawnode',
        provider: 'PMServiceProvider',
        app: this.settings.identity.name,
        environment: this.settings.identity.environment,
        applicationProfile: this.settings.identity.profile,
        pmApp: process.env.RAWNODE_PM_APP || null,
        slot: process.env.RAWNODE_PM_SLOT || null,
        generation: process.env.RAWNODE_PM_GENERATION || null,
        ...safeRuntimeMeta(safeRedactedPayload(this.redactor, meta)),
      });
      this._startedAt = Date.now();
    }

    return { ok: true, started: true, managed: this.settings.managed };
  }

  ready(meta = {}) {
    if (!this.settings.enabled || !this.settings.runtime.enabled) {
      return { ok: true, skipped: true, reason: 'runtime-disabled' };
    }
    const runtime = this.runtime();
    if (!runtime.started) this.startRuntime();
    runtime.ready({
      app: this.settings.identity.name,
      environment: this.settings.identity.environment,
      protocols: safeRuntimePayload(Object.fromEntries(this._readyProtocols)),
      ...safeRuntimeMeta(safeRedactedPayload(this.redactor, meta)),
    });
    this._readyAt = Date.now();
    return runtime;
  }

  protocolReady(protocol, meta = {}) {
    const name = String(protocol || '').trim().toLowerCase();
    if (!name) return false;
    const safeMeta = safeRuntimeMeta(safeRedactedPayload(this.redactor, meta));
    this._readyProtocols.set(name, { ready: true, at: Date.now(), ...safeMeta });

    dispatch(this.events, 'pm:runtime:protocol-ready', {
      protocol: name,
      meta: safeMeta,
      required: this.settings.runtime.requiredProtocols.includes(name),
    });

    if (this.settings.runtime.autoReadyOnProtocols) {
      const required = this.settings.runtime.requiredProtocols;
      if (required.length > 0 && required.every((item) => this._readyProtocols.has(item))) {
        this.ready({ source: 'protocol-gate', requiredProtocols: required });
      }
    }
    return true;
  }

  trackServer(server, options = {}) {
    if (!server || (typeof server !== 'object' && typeof server !== 'function')) return this;
    if (this._trackedServers.has(server)) return this;

    const requestedName = String(options.name || `server-${this._trackedServerNames.size + 1}`);
    let name = requestedName;
    let suffix = 1;
    while (this._trackedServerNames.has(name)) name = `${requestedName}-${++suffix}`;

    this._trackedServers.add(server);
    this._trackedServerNames.add(name);
    this.adapter().trackServer(server, { ...options, name });
    dispatch(this.events, 'pm:runtime:server-tracked', { name, protocol: options.protocol || null });
    return this;
  }

  registerResource(name, resource, options = {}) {
    const normalized = String(name || '').trim();
    if (!normalized || !resource) {
      throw new PMProviderError('pm.registerResource(name, resource) requires both values.', {
        code: 'RNPM_RESOURCE_INVALID',
        status: 400,
      });
    }
    if (this._resourceNames.has(normalized) && options.replace !== true) return this;
    this._resourceNames.add(normalized);
    this.adapter().registerResource(normalized, resource);
    return this;
  }

  registerFrameworkResources() {
    if (!this.settings.runtime.resources.enabled) return [];

    const descriptors = {
      http: {
        health: ['http.health', 'http.server.health'],
        metrics: ['http.metrics', 'http.server.metrics'],
      },
      mongo: {
        health: ['mongo.health'],
        metrics: ['mongo.metrics'],
      },
      redis: {
        health: ['redis.health.all', 'redis.readiness.all', 'redis.health'],
        metrics: ['redis.snapshot', 'redis.metrics'],
      },
      cache: {
        health: ['cache.health'],
        metrics: ['cache.metrics'],
      },
      session: {
        health: ['session.health'],
        metrics: ['session.metrics'],
      },
      websocket: {
        health: ['ws.health', 'websocket.health'],
        metrics: ['ws.metrics', 'websocket.metrics'],
      },
      tcp: {
        health: ['tcp.health'],
        metrics: ['tcp.metrics', 'tcp.snapshot'],
      },
      udp: {
        health: ['udp.health'],
        metrics: ['udp.metrics'],
      },
      view: {
        health: ['view.health'],
        metrics: ['view.observability', 'view.cache'],
      },
      events: {
        health: ['events.health'],
        metrics: ['events.metrics'],
      },
      filesystem: {
        health: ['fs.health', 'filesystem.health'],
        metrics: ['fs.metrics', 'filesystem.metrics'],
      },
      mail: {
        health: ['mail.health'],
        metrics: ['mail.metrics'],
      },
    };

    const registered = [];
    const required = new Set(this.settings.runtime.resources.required);

    for (const resourceName of this.settings.runtime.resources.include) {
      const descriptor = descriptors[resourceName];
      if (!descriptor) continue;
      const allBindings = [...descriptor.health, ...descriptor.metrics];
      if (!allBindings.some((key) => hasBinding(this.app, key))) continue;

      const requiredResource = required.has(resourceName);
      const publicName = `rawnode.${resourceName}`;

      this.registerResource(publicName, {
        health: async () => {
          const output = normalizeHealth(await invokeFirstBinding(this.app, descriptor.health));
          if (requiredResource) return { ...output, required: true };
          if (output.ok === false) {
            return {
              ...output,
              ok: true,
              dependencyOk: false,
              degraded: true,
              required: false,
            };
          }
          return { ...output, required: false };
        },
        metrics: async () => {
          const output = await invokeFirstBinding(this.app, descriptor.metrics);
          return output ?? { unavailable: true };
        },
      });
      registered.push({ name: publicName, required: requiredResource });
    }

    return registered;
  }

  async runtimeHealth(options = {}) {
    if (!this.settings.enabled || !this.settings.runtime.enabled) {
      const value = {
        ok: !this.settings.runtime.required,
        ready: !this.settings.runtime.required,
        skipped: true,
        reason: 'runtime-disabled',
      };
      this._lastRuntimeHealth = { ...value, checkedAt: Date.now() };
      return value;
    }

    if (!this._runtime?.started) {
      const value = {
        ok: !this.settings.runtime.required,
        ready: false,
        started: false,
        required: this.settings.runtime.required,
      };
      this._lastRuntimeHealth = { ...value, checkedAt: Date.now() };
      return value;
    }

    const result = await withTimeout(
      () => this.adapter().health({ deep: options.deep !== false }),
      options.timeoutMs || this.settings.runtime.healthTimeoutMs,
      {
        code: 'RNPM_RUNTIME_HEALTH_TIMEOUT',
        message: 'RawNode PM runtime health check timed out.',
      },
    );

    const value = {
      ...result,
      ok: result?.ok !== false,
      ready: this._runtime.readyState === true && result?.ready !== false,
      started: true,
      managed: this.settings.managed,
    };
    this._lastRuntimeHealth = { ...value, checkedAt: Date.now() };
    return value;
  }

  liveness() {
    if (!this.settings.enabled || !this.settings.runtime.enabled) {
      return {
        ok: !this.settings.runtime.required,
        live: !this.settings.runtime.required,
        skipped: true,
      };
    }

    const runtime = this._runtime;
    return {
      ok: !!runtime?.started && runtime?.stopping !== true && !this._closed,
      live: !!runtime?.started && runtime?.stopping !== true && !this._closed,
      started: !!runtime?.started,
      stopping: runtime?.stopping === true,
      managed: this.settings.managed,
    };
  }

  async readiness(options = {}) {
    const health = await this.runtimeHealth(options);
    return {
      ...health,
      ok: health.ok !== false && health.ready !== false,
      ready: health.ready !== false,
      protocols: Object.fromEntries(this._readyProtocols),
      requiredProtocols: this.settings.runtime.requiredProtocols,
    };
  }

  async metrics() {
    if (!this._runtime?.started) {
      return {
        at: Date.now(),
        runtime: { started: false, ready: false, managed: this.settings.managed },
        provider: this.snapshot(),
      };
    }
    return await this._runtime.metrics();
  }

  async diagnostics(options = {}) {
    if (options.scope === 'daemon') {
      const name = options.name || process.env.RAWNODE_PM_APP || null;
      if (!name) {
        throw new PMProviderError('Daemon diagnostics require a managed application name.', {
          code: 'RNPM_DIAGNOSTIC_NAME_REQUIRED',
          status: 400,
        });
      }
      return await this.request('diagnostics', { name, ...options }, {
        ...options,
        timeoutMs: options.timeoutMs || 120_000,
      });
    }
    return await this.adapter().diagnostics(options);
  }

  snapshot() {
    return {
      enabled: this.settings.enabled,
      managed: this.settings.managed,
      closed: this._closed,
      startedAt: this._startedAt,
      readyAt: this._readyAt,
      runtime: {
        enabled: this.settings.runtime.enabled,
        required: this.settings.runtime.required,
        instantiated: !!this._runtime,
        started: !!this._runtime?.started,
        ready: !!this._runtime?.readyState,
        draining: !!this._runtime?.draining,
        stopping: !!this._runtime?.stopping,
      },
      control: {
        enabled: this.settings.control.enabled,
        clientInstantiated: !!this._controlClient,
        lastHealth: this._lastControlHealth,
      },
      trackedServers: this._trackedServerNames.size,
      resources: Array.from(this._resourceNames),
      protocols: Object.fromEntries(this._readyProtocols),
      lastRuntimeHealth: this._lastRuntimeHealth,
    };
  }

  async close() {
    if (this._closed) return;
    this._closed = true;

    if (this._runtimePacketListener && this._runtime) {
      try { this._runtime.off('packet', this._runtimePacketListener); } catch {}
      this._runtimePacketListener = null;
    }

    if (this._runtime) {
      await withTimeout(
        () => this._runtime.close(),
        this.settings.runtime.shutdownTimeoutMs,
        {
          code: 'RNPM_RUNTIME_CLOSE_TIMEOUT',
          message: 'RawNode PM runtime close timed out.',
        },
      );
    }

    this._controlClient = null;
    this._runtime = null;
    this._adapter = null;
  }

  _wireRuntimePackets(runtime) {
    if (this._runtimePacketListener) return;
    const forwarded = new Set(this.settings.events.forwardTypes);

    this._runtimePacketListener = (packet) => {
      const type = String(packet?.type || 'runtime:packet');
      if (type === 'runtime:ready') this._readyAt ||= Date.now();
      if (type === 'runtime:error' && this.settings.events.logRuntimeErrors) {
        log(
          this.logger,
          'warn',
          '[PMServiceProvider] Runtime reported an error.',
          safeRedactedPayload(this.redactor, packet?.payload || packet),
        );
      }

      if (!this.settings.events.enabled || !this.settings.events.forwardPackets) return;
      if (!forwarded.has(type) && !(this.settings.events.forwardMetrics && (type === 'runtime:metrics' || type === 'runtime:heartbeat'))) return;

      dispatch(this.events, `pm:${type}`, safeRedactedPayload(this.redactor, {
        ...packet,
        app: this.settings.identity.name,
        environment: this.settings.identity.environment,
      }));
    };

    runtime.on('packet', this._runtimePacketListener);
  }

  _closedError() {
    return new PMProviderError('RawNode PM application manager is closed.', {
      code: 'RNPM_PROVIDER_CLOSED',
      status: 503,
    });
  }
}

/* -------------------------------------------------------------------------- */
/* Service provider                                                           */
/* -------------------------------------------------------------------------- */

export class PMServiceProvider {
  static dependencies = ['app'];
  static providerId = 'rawnode.pm.enterprise';
  static priority = 1_000;
  static timeoutMs = 30_000;
  static capabilities = [
    'process-management',
    'runtime-lifecycle',
    'readiness',
    'observability',
    'diagnostics',
    'graceful-drain',
    'console-commands',
  ];
  static after = [
    'FoundationServiceProvider',
    'ConfigServiceProvider',
    'LoggerServiceProvider',
    'EventServiceProvider',
    'ConsoleServiceProvider',
    'HttpServerServiceProvider',
  ];
  static provides = [
    'pm',
    'pm.manager',
    'pm.settings',
    'pm.config',
    'pm.paths',
    'pm.runtime',
    'pm.runtime.adapter',
    'runtime.pm',
    'runtime.pm.adapter',
    'pm.control',
    'pm.control.client',
    'pm.health',
    'pm.readiness',
    'pm.liveness',
    'pm.metrics',
    'pm.diagnostics',
    'pm.request',
    'pm.status',
    'pm.commands',
    'PMProviderError',
    'RawNodePMManager',
    'ControlClient',
    'RuntimeAgent',
    'RawNodeRuntimeAdapter',
    'EnterpriseRawNodeRuntimeAdapter',
    'SecretRedactor',
  ];

  constructor(app) {
    this.app = app;
    this._settings = null;
    this._manager = null;
    this._readinessNames = [];
    this._eventDisposers = [];
    this._autoReadyHandle = null;
    this._booted = false;
  }

  register() {
    const app = this.app;
    const config = safeResolve(app, 'config', null);
    const settings = normalizePMSettings(config, app);
    const logger = resolveLogger(app);

    this._settings = settings;
    this._manager = new RawNodePMManager(app, logger, settings);

    this._bindCoreServices(this._manager, settings);
    this._bindPrimitives();
    this._bindCommands(settings);
    this._bindHelpers(this._manager);
  }

  _bindCoreServices(manager, settings) {
    const app = this.app;

    bindSingleton(app, 'pm.manager', () => manager);
    bindSingleton(app, 'pm', () => manager);

    bindSingleton(app, 'pm.settings', () => publicSettings(settings));
    bindSingleton(app, 'pm.config', () => publicSettings(settings));
    bindSingleton(app, 'pm.paths', () => ({ ...settings.paths }));

    bindSingleton(app, 'pm.runtime.adapter', () => manager.adapter());
    bindSingleton(app, 'runtime.pm.adapter', () => manager.adapter());

    bindSingleton(app, 'pm.runtime', () => manager.runtime());
    bindSingleton(app, 'runtime.pm', () => manager.runtime());

    bindSingleton(app, 'pm.control', () => manager);
    bindSingleton(app, 'pm.control.client', () => manager.controlClient());

    bindSingleton(app, 'pm.health', () => (options = {}) => manager.runtimeHealth(options));
    bindSingleton(app, 'pm.readiness', () => (options = {}) => manager.readiness(options));
    bindSingleton(app, 'pm.liveness', () => () => manager.liveness());
    bindSingleton(app, 'pm.metrics', () => () => manager.metrics());
    bindSingleton(app, 'pm.diagnostics', () => (options = {}) => manager.diagnostics(options));
    bindSingleton(app, 'pm.request', () => (command, params = {}, options = {}) => manager.request(command, params, options));
    bindSingleton(app, 'pm.status', () => (name = null, options = {}) => manager.status(name, options));

    alias(app, 'process.manager.runtime', 'pm.manager');
  }

  _bindPrimitives() {
    const app = this.app;
    const primitives = {
      PMProviderError,
      RawNodePMManager,
      ControlClient,
      RuntimeAgent,
      RawNodeRuntimeAdapter,
      EnterpriseRawNodeRuntimeAdapter,
      SecretRedactor,
    };

    for (const [key, value] of Object.entries(primitives)) bindSingleton(app, key, () => value);
  }

  _bindCommands(settings) {
    const app = this.app;
    bindSingleton(app, 'pm.commands', () => RAWNODE_PM_COMMANDS.slice());
    if (!settings.commands.enabled) return;

    for (const CommandClass of RAWNODE_PM_COMMANDS) {
      let signature = null;
      try { signature = new CommandClass(app).signature; } catch {}
      const name = commandName(signature || CommandClass.name.replace(/Command$/, ''));
      if (!name) continue;
      const binding = `command.${name}`;
      bindSingleton(app, binding, () => CommandClass);
      tag(app, binding, settings.commands.tag || COMMAND_TAG);
    }
  }

  _bindHelpers(manager) {
    const app = this.app;

    if (typeof app.pm !== 'function') app.pm = () => app.resolve('pm.manager');
    if (typeof app.pmRuntime !== 'function') app.pmRuntime = () => app.resolve('pm.runtime');
    if (typeof app.pmReady !== 'function') app.pmReady = (meta = {}) => manager.ready(meta);
    if (typeof app.pmProtocolReady !== 'function') app.pmProtocolReady = (protocol, meta = {}) => manager.protocolReady(protocol, meta);
    if (typeof app.pmTrackServer !== 'function') app.pmTrackServer = (server, options = {}) => manager.trackServer(server, options);
    if (typeof app.pmRegisterResource !== 'function') app.pmRegisterResource = (name, resource, options = {}) => manager.registerResource(name, resource, options);
    if (typeof app.pmHealth !== 'function') app.pmHealth = (options = {}) => manager.runtimeHealth(options);
    if (typeof app.pmMetrics !== 'function') app.pmMetrics = () => manager.metrics();
    if (typeof app.pmRequest !== 'function') app.pmRequest = (command, params = {}, options = {}) => manager.request(command, params, options);
    if (typeof app.pmStatus !== 'function') app.pmStatus = (name = null, options = {}) => manager.status(name, options);
    if (typeof app.pmIsManaged !== 'function') app.pmIsManaged = () => manager.isManaged();

    // Compatibility with the original RawNodePmServiceProvider integration.
    if (typeof app.runtime !== 'function') app.runtime = () => app.resolve('pm.runtime');
    if (typeof app.runtimeReady !== 'function') app.runtimeReady = (meta = {}) => manager.ready(meta);
  }

  async boot(context = {}) {
    const app = this.app;
    const manager = this._manager || app.resolve('pm.manager');
    const settings = manager.settings || this._settings;
    const logger = resolveLogger(app);
    const events = resolveEvents(app);
    const startBackground = context.startBackground ?? allowsBackgroundAutoStart(app);

    dispatch(events, 'pm:provider:booting', {
      enabled: settings.enabled,
      managed: settings.managed,
      runtimeEnabled: settings.runtime.enabled,
      stateDir: settings.stateDir,
    });

    if (!settings.enabled) {
      if (settings.bootSummary) log(logger, 'info', '[PMServiceProvider] Disabled by RAWNODE_PM_ENABLED=false.');
      dispatch(events, 'pm:provider:disabled', { managed: settings.managed });
      return;
    }

    try {
      const validation = validateSettings(settings, app);
      for (const warning of validation.warnings) {
        log(logger, 'warn', `[PMServiceProvider] ${warning.message}`, { code: warning.code });
      }
      if (!validation.ok) {
        if (settings.strictConfig) {
          throw new PMProviderError('RawNode PM provider configuration is invalid.', {
            code: 'RNPM_PROVIDER_CONFIGURATION_INVALID',
            status: 500,
            details: validation,
          });
        }
        for (const issue of validation.errors) {
          log(logger, 'warn', `[PMServiceProvider] ${issue.message}`, { code: issue.code });
        }
      }

      const resources = manager.registerFrameworkResources();
      this._wireFrameworkEvents(manager, settings);
      this._registerReadiness(manager, settings);

      const runtimeStart = startBackground
        ? await manager.startRuntime({ resources: resources.map((entry) => entry.name) })
        : { ok: true, skipped: true, reason: 'console-invocation-policy' };

      let control = null;
      if (startBackground && settings.control.enabled && (settings.control.pingOnBoot || settings.control.required)) {
        control = await manager.ping();
        if (!control.ok && settings.control.required) {
          throw new PMProviderError('RawNode PM control daemon is required but unreachable.', {
            code: 'RNPM_CONTROL_UNAVAILABLE',
            status: 503,
            details: control,
          });
        }
      }

      const registry = safeResolve(app, 'console.registry', null);
      if (registry?.syncFromContainer) await registry.syncFromContainer(app);

      if (startBackground && settings.runtime.autoReadyAfterBoot && settings.runtime.enabled) {
        this._autoReadyHandle = setImmediate(() => {
          this._autoReadyHandle = null;
          try { manager.ready({ source: 'provider-boot' }); }
          catch (error) {
            log(logger, 'warn', '[PMServiceProvider] Automatic readiness failed.', error?.message || error);
          }
        });
        this._autoReadyHandle.unref?.();
      }

      this._booted = true;

      const summary = {
        ok: true,
        managed: settings.managed,
        runtime: runtimeStart,
        control,
        resources,
        stateDir: settings.stateDir,
      };

      if (settings.bootSummary) {
        log(
          logger,
          'info',
          `[PMServiceProvider] Ready: managed=${settings.managed}, ` +
            `runtime=${settings.runtime.enabled ? 'on' : 'off'}, ` +
            `control=${settings.control.enabled ? (control?.ok === false ? 'unreachable' : 'on') : 'off'}, ` +
            `resources=${resources.length}.`,
        );
      }

      dispatch(events, 'pm:provider:ready', summary);
    } catch (error) {
      log(logger, 'error', '[PMServiceProvider] Boot failed:', error?.message || error);
      dispatch(events, 'pm:provider:failed', { error: safeError(error), managed: settings.managed });
      if (settings.failFast || settings.runtime.required || settings.control.required) throw error;
    }
  }

  _registerReadiness(manager, settings) {
    if (!settings.readiness.enabled) return;
    const readiness = safeResolve(this.app, 'app.readiness', null);
    if (!readiness?.register) return;

    readiness.register('pm.runtime.liveness', () => manager.liveness(), {
      critical: settings.readiness.runtimeCritical,
      timeoutMs: settings.readiness.timeoutMs,
      tags: ['liveness'],
    });
    this._readinessNames.push('pm.runtime.liveness');

    readiness.register('pm.runtime.readiness', () => manager.readiness(), {
      critical: settings.readiness.runtimeCritical,
      timeoutMs: settings.readiness.timeoutMs,
      tags: ['readiness'],
    });
    this._readinessNames.push('pm.runtime.readiness');

    if (settings.readiness.control && settings.control.enabled) {
      readiness.register('pm.control', () => manager.ping(), {
        critical: settings.readiness.controlCritical,
        timeoutMs: settings.control.pingTimeoutMs,
        tags: ['readiness'],
      });
      this._readinessNames.push('pm.control');
    }
  }

  _wireFrameworkEvents(manager, settings) {
    if (!settings.runtime.tracking.enabled) return;
    const events = resolveEvents(this.app);
    if (!events?.on) return;

    const on = (eventName, handler) => {
      try {
        events.on(eventName, handler);
        this._eventDisposers.push(() => {
          try { events.off?.(eventName, handler); } catch {}
        });
      } catch {}
    };

    if (settings.runtime.tracking.http) {
      on('http:server:listening', (payload = {}) => {
        const server = safeResolve(this.app, 'http.server', null);
        if (server) manager.trackServer(server, { name: 'http', protocol: 'http' });
        if (settings.runtime.tracking.protocols) manager.protocolReady('http', payload || {});
      });
    }

    if (settings.runtime.tracking.protocols) {
      on('tcp:server:listening', (server, meta = {}) => {
        if (server && (typeof server === 'object' || typeof server === 'function')) {
          manager.trackServer(server, { name: meta?.name || 'tcp', protocol: 'tcp' });
        }
        manager.protocolReady('tcp', meta || {});
      });

      on('udp:server:listening', (payload = {}) => {
        manager.protocolReady('udp', payload || {});
      });

      on('ws:provider:ready', (payload = {}) => {
        manager.protocolReady('websocket', payload || {});
      });

      on('ws:server:listening', (payload = {}) => {
        manager.protocolReady('websocket', payload || {});
      });
    }
  }

  async teardown() {
    const app = this.app;
    const logger = resolveLogger(app);
    const events = resolveEvents(app);
    const settings = this._settings;

    dispatch(events, 'pm:provider:tearing-down', {
      managed: settings?.managed === true,
      booted: this._booted,
    });

    if (this._autoReadyHandle) {
      clearImmediate(this._autoReadyHandle);
      this._autoReadyHandle = null;
    }

    for (const dispose of this._eventDisposers.splice(0).reverse()) {
      try { dispose(); } catch {}
    }

    const readiness = safeResolve(app, 'app.readiness', null);
    for (const name of this._readinessNames.splice(0)) {
      try { readiness?.unregister?.(name); } catch {}
    }

    try {
      await this._manager?.close?.();
      dispatch(events, 'pm:provider:closed', { managed: settings?.managed === true });
    } catch (error) {
      log(logger, 'warn', '[PMServiceProvider] Runtime close failed:', error?.message || error);
      dispatch(events, 'pm:provider:teardown-failed', { error: safeError(error) });
      if (settings?.failFast) throw error;
    } finally {
      this._booted = false;
    }
  }

  async shutdown() {
    return await this.teardown();
  }

  async tearDown() {
    return await this.teardown();
  }
}

/**
 * Explicit enterprise name for code that prefers the RawNode module convention.
 */
export class RawNodePMServiceProvider extends PMServiceProvider {}

/**
 * Backward-compatible camel-case alias used by the original PM integration.
 */
export class RawNodePmServiceProvider extends PMServiceProvider {}

export default PMServiceProvider;

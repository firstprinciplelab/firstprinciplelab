'use strict';

// src/foundation/providers/UdpServiceProvider.js
// RawNode UDP enterprise service provider.
//
// Design goals:
// - preserve all existing UDP bindings and route semantics;
// - keep socket creation lazy unless autoListen/eager is enabled;
// - separate UDP message routes from EventEmitter lifecycle listeners;
// - normalize legacy/current option names once, outside packet hot paths;
// - provide named servers, health, readiness, metrics, diagnostics, commands,
//   graceful shutdown, optional Redis leader leases, and fluent app helpers;
// - remain zero-dependency and ESM-only.

import { EventEmitter } from 'node:events';
import { createSocket } from 'node:dgram';
import { performance } from 'node:perf_hooks';

import {
  App as UdpApp,
  RawNodeClient,
  Client as ReliableClient,
  RawNodeServer,
  Peer,
  PACKET_TYPES,
  createCodec,
  deriveSessionSalt,
  BoundedAdmissionController,
  normalizeEnterpriseOptions,
  getEnterpriseProfile,
  UdpEnterpriseError,
  UdpErrorCode,
  MemoryBudget,
  MetricRegistry,
  PreconnectOutbox,
  RedisLease,
  BoundedRingQueue,
  SafeMessageBus,
} from '#udp';

import {
  TransportProviderBase,
  safeResolve as safeResolveBase,
  resolveLogger as resolveLoggerBase,
  makeEnvGet,
} from './TransportProviderBase.js';

import {
  allowsBackgroundAutoStart,
  allowsTransportAutoStart,
  assertTransportStartAllowed,
} from '../lifecycle/InvocationContext.js';

import { installUdpStudio } from '../../udp/studio/index.js';
const envGetUDP = makeEnvGet('UDP');

const TRUE = new Set(['1', 'true', 't', 'yes', 'y', 'on', 'enable', 'enabled']);
const FALSE = new Set(['0', 'false', 'f', 'no', 'n', 'off', 'disable', 'disabled']);
const PROFILES = new Set(['compat', 'production', 'strict']);
const HANDSHAKE_MODES = new Set(['off', 'compat', 'required']);
const CODEC_MODES = new Set(['json', 'frame', 'auto']);
const SOCKET_TYPES = new Set(['udp4', 'udp6']);
const CLUSTER_MODES = new Set(['none', 'reuse-port', 'redis-lease']);
const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const SECRET_KEY_RE = /(?:secret|password|passwd|token|private[_-]?key|api[_-]?key|credential|authorization|cookie|pepper)/i;
const PLACEHOLDER_RE = /^(?:change[-_ ]?me|replace[-_ ]?me|changeme|default|secret|password|test|development|dev[-_ ]?secret)(?:[-_ ].*)?$/i;
const COMMAND_TAG = 'console.command';
const PROVIDER_VERSION = '2.0.0-enterprise';
const RAW_CLIENT_PATCH = Symbol.for('rawnode.udp.provider.rawClientPatch.v2');

const DEFAULTS = Object.freeze({
  maxPacketSize: 8 * 1024,
  maxJsonBytes: 64 * 1024,
  maxPayloadBytes: 256 * 1024,
  maxChunkSize: 1024,
  maxMessageSize: 256 * 1024,
  maxPending: 256,
  maxQueue: 2048,
  maxRetries: 8,
  initialRto: 200,
  minRto: 60,
  maxRto: 2000,
  ackDelay: 15,
  reorderWindow: 64,
  reassemblyTimeout: 5000,
  maxReassemblyBuckets: 128,
  maxReassemblyParts: 256,
  maxReassemblyBytes: 256 * 1024,
  tickIntervalMs: 25,
  cleanupIntervalMs: 5000,
  idleTimeoutMs: 60_000,
  maxSessions: 100_000,
  maxCleanupPerRun: 2000,
});

/* -------------------------------------------------------------------------- */
/* Utilities                                                                  */
/* -------------------------------------------------------------------------- */

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function cloneValue(value, seen = new WeakMap()) {
  if (value === null || typeof value !== 'object') return value;
  if (Buffer.isBuffer(value)) return Buffer.from(value);
  if (value instanceof Uint8Array) return new Uint8Array(value);
  if (value instanceof Date) return new Date(value.getTime());
  if (typeof value === 'function') return value;
  if (seen.has(value)) return seen.get(value);

  if (Array.isArray(value)) {
    const out = [];
    seen.set(value, out);
    for (const item of value) out.push(cloneValue(item, seen));
    return out;
  }

  if (!isPlainObject(value)) return value;
  const out = Object.create(Object.getPrototypeOf(value));
  seen.set(value, out);
  for (const [key, child] of Object.entries(value)) {
    if (BLOCKED_KEYS.has(key)) continue;
    out[key] = cloneValue(child, seen);
  }
  return out;
}

function deepMerge(base, extra) {
  const out = isPlainObject(base) ? cloneValue(base) : {};
  if (!isPlainObject(extra)) return out;

  for (const [key, value] of Object.entries(extra)) {
    if (BLOCKED_KEYS.has(key)) continue;
    if (isPlainObject(value) && isPlainObject(out[key])) out[key] = deepMerge(out[key], value);
    else out[key] = cloneValue(value);
  }
  return out;
}

function deepFreeze(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const child of Object.values(value)) deepFreeze(child, seen);
  return Object.freeze(value);
}

function deepGet(value, path, fallback = undefined) {
  if (!value || !path) return fallback;
  const parts = Array.isArray(path) ? path : String(path).split('.');
  let cursor = value;
  for (const part of parts) {
    if (cursor === null || typeof cursor !== 'object' || !(part in cursor)) return fallback;
    cursor = cursor[part];
  }
  return cursor === undefined ? fallback : cursor;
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

function firstDefined(...values) {
  for (const value of values) {
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return undefined;
}

function nonEmptyString(value, fallback = undefined) {
  if (value === undefined || value === null) return fallback;
  const normalized = String(value).trim();
  return normalized ? normalized : fallback;
}

function parseBool(value, fallback = false) {
  if (value === true || value === false) return value;
  if (typeof value === 'number') return value !== 0;
  if (value === undefined || value === null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function parseInteger(value, fallback, { min = Number.MIN_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER } = {}) {
  if (value === undefined || value === null || value === '') return fallback;
  const number = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(number)) return fallback;
  const integer = Math.trunc(number);
  return integer >= min && integer <= max ? integer : fallback;
}

function parseNumber(value, fallback, { min = -Infinity, max = Infinity } = {}) {
  if (value === undefined || value === null || value === '') return fallback;
  const number = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(number) || number < min || number > max) return fallback;
  return number;
}

function parsePort(value, fallback = 3000) {
  return parseInteger(value, fallback, { min: 0, max: 65_535 });
}

function parseBytes(value, fallback, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value === 'number') {
    const bytes = Math.trunc(value);
    return Number.isSafeInteger(bytes) && bytes >= min && bytes <= max ? bytes : fallback;
  }

  const match = /^(\d+(?:\.\d+)?)\s*(b|kb|kib|mb|mib|gb|gib)?$/i.exec(String(value).trim());
  if (!match) return fallback;
  const amount = Number(match[1]);
  const unit = String(match[2] || 'b').toLowerCase();
  const multiplier = unit === 'gb' || unit === 'gib'
    ? 1024 ** 3
    : unit === 'mb' || unit === 'mib'
      ? 1024 ** 2
      : unit === 'kb' || unit === 'kib'
        ? 1024
        : 1;
  const bytes = Math.trunc(amount * multiplier);
  return Number.isSafeInteger(bytes) && bytes >= min && bytes <= max ? bytes : fallback;
}

function parseDurationMs(value, fallback, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value === 'number') {
    const milliseconds = Math.trunc(value);
    return Number.isSafeInteger(milliseconds) && milliseconds >= min && milliseconds <= max
      ? milliseconds
      : fallback;
  }

  const match = /^(\d+(?:\.\d+)?)\s*(ms|s|m|h|d)?$/i.exec(String(value).trim());
  if (!match) return fallback;
  const amount = Number(match[1]);
  const unit = String(match[2] || 'ms').toLowerCase();
  const multiplier = unit === 'd' ? 86_400_000 : unit === 'h' ? 3_600_000 : unit === 'm' ? 60_000 : unit === 's' ? 1000 : 1;
  const milliseconds = Math.trunc(amount * multiplier);
  return Number.isSafeInteger(milliseconds) && milliseconds >= min && milliseconds <= max
    ? milliseconds
    : fallback;
}

function parseCsv(value, fallback = []) {
  if (Array.isArray(value)) {
    return Array.from(new Set(value.map((entry) => String(entry).trim()).filter(Boolean)));
  }
  if (value === undefined || value === null || value === '') return fallback;
  return Array.from(new Set(String(value).split(',').map((entry) => entry.trim()).filter(Boolean)));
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

function parseEnum(value, allowed, fallback) {
  const normalized = nonEmptyString(value)?.toLowerCase();
  return normalized && allowed.has(normalized) ? normalized : fallback;
}

function canonicalCodecOptions(value, fallback = {}) {
  const merged = deepMerge(fallback, isPlainObject(value) ? value : {});
  if (isPlainObject(merged.enc)) {
    merged.encryption = deepMerge(merged.enc, isPlainObject(merged.encryption) ? merged.encryption : {});
    delete merged.enc;
  }
  return merged;
}

function patchRawNodeClient(client, options = {}) {
  if (!client) return client;
  if (client[RAW_CLIENT_PATCH]) return client;
  Object.defineProperty(client, RAW_CLIENT_PATCH, { value: true, configurable: false });

  const codec = canonicalCodecOptions(options.codec, client.options?.codec || {});
  if (client.options) client.options.codec = cloneValue(codec);
  client.codec = createCodec({
    ...cloneValue(codec),
    limits: cloneValue(codec.limits || { maxJsonBytes: 64 * 1024 }),
  }, 'client');

  // Mirror validation onto Peer for frame-codec requireValidated checks.
  client.on?.('validated', () => client.peer?.setValidated?.(true));

  // A zero keepAlive value means disabled at provider level. Older clients pass
  // it directly to setInterval(0), which would create a hot timer loop.
  if (Number(options.keepAlive) <= 0) {
    client.options.keepAlive = 0;
    client._startHeartbeat = function disableHeartbeat() {
      clearInterval(this._heartbeatTimer);
      this._heartbeatTimer = null;
    };
  }

  const socketType = parseEnum(options.type, SOCKET_TYPES, 'udp4');
  const originalConnect = client.connect.bind(client);
  const originalDisconnect = client.disconnect.bind(client);
  const reconnectConfigured = options.reconnect !== false;
  const reconnectDelayMs = parseDurationMs(options.reconnectDelayMs, 500, { min: 10 });
  client.__rnProviderSocketType = socketType;
  client.__rnReconnectTimers = new Set();
  client.__rnManualDisconnect = false;

  const ensureSocket = () => {
    if (client.socket && client.__rnActiveSocketType === socketType) return;
    const old = client.socket;
    if (old) {
      try { old.removeAllListeners(); } catch {}
      try { old.close(); } catch {}
    }
    client.socket = createSocket(socketType);
    client.__rnActiveSocketType = socketType;
    client._bindSocketEvents();
  };

  client.connect = function providerConnect(host, port) {
    this.__rnManualDisconnect = false;
    this.options.reconnect = reconnectConfigured;
    ensureSocket();
    return originalConnect(host, port);
  };

  client.disconnect = function providerDisconnect() {
    this.__rnManualDisconnect = true;
    this.options.reconnect = false;
    for (const timer of this.__rnReconnectTimers) clearTimeout(timer);
    this.__rnReconnectTimers.clear();
    return originalDisconnect();
  };

  client._scheduleReconnect = function providerScheduleReconnect() {
    if (this.__rnManualDisconnect || this.options.reconnect === false) return;
    if (this._reconnectRetries >= this.options.maxRetries) return;
    this._reconnectRetries++;
    const timer = setTimeout(() => {
      this.__rnReconnectTimers.delete(timer);
      if (this.__rnManualDisconnect) return;
      this.connect(this.host, this.port);
    }, reconnectDelayMs);
    timer.unref?.();
    this.__rnReconnectTimers.add(timer);
  };

  return client;
}

function safeResolve(target, key, fallback = null) {
  const value = safeResolveBase(target, key);
  return value === null || value === undefined ? fallback : value;
}

function resolveLogger(target) {
  return resolveLoggerBase(target, console) || console;
}

function log(logger, level, ...args) {
  const fn = logger?.[level] || logger?.log || console.log;
  try {
    fn.call(logger, ...args);
  } catch {
    console.log(...args);
  }
}

function safeError(error) {
  if (!error) return null;
  return {
    name: error.name || 'Error',
    code: error.code || undefined,
    message: error.message || String(error),
  };
}

function withTimeout(promise, timeoutMs, label, { unref = true } = {}) {
  const duration = parseDurationMs(timeoutMs, 0, { min: 0 });
  if (!duration) return Promise.resolve(promise);

  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const error = new RawNodeUdpProviderError(
        UdpErrorCode.DELIVERY_EXPIRED,
        `${label} timed out after ${duration}ms`,
        { details: { timeoutMs: duration, label } },
      );
      reject(error);
    }, duration);
    if (unref) timer.unref?.();
  });

  return Promise.race([
    Promise.resolve(promise).finally(() => clearTimeout(timer)),
    timeout,
  ]);
}

function envValue(serverName, key, fallback = undefined) {
  const named = envGetUDP(serverName || 'default', key, undefined);
  if (named !== undefined) return named;
  if (serverName && serverName !== 'default') return envGetUDP('default', key, fallback);
  return fallback;
}

function appEnvironment(config) {
  return String(firstDefined(
    process.env.APP_ENV,
    process.env.NODE_ENV,
    configGet(config, 'app.env', undefined),
    'development',
  )).trim().toLowerCase();
}

function resolveAppKey(config) {
  return nonEmptyString(firstDefined(
    process.env.UDP_HANDSHAKE_SECRET,
    process.env.RAWNODE_UDP_HANDSHAKE_SECRET,
    configGet(config, 'app.key', undefined),
    process.env.APP_KEY,
    process.env.RAWNODE_APP_KEY,
  ), null);
}

function normalizeServerName(value, fallback = 'default') {
  const name = nonEmptyString(value, fallback);
  if (!/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$/.test(name)) {
    throw new RawNodeUdpProviderError(
      UdpErrorCode.CONFIGURATION_INVALID,
      `Invalid UDP server name: ${name}`,
      { details: { name } },
    );
  }
  return name;
}

function redact(value, key = '', seen = new WeakMap()) {
  if (SECRET_KEY_RE.test(key)) {
    if (Array.isArray(value)) return value.length ? `[redacted:${value.length}]` : [];
    return value === undefined || value === null || value === '' ? value : '[redacted]';
  }
  if (value === null || typeof value !== 'object') return value;
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return `[bytes:${value.byteLength}]`;
  if (seen.has(value)) return '[circular]';

  const out = Array.isArray(value) ? [] : {};
  seen.set(value, out);
  if (Array.isArray(value)) {
    for (const child of value) out.push(redact(child, '', seen));
    return out;
  }
  for (const [childKey, childValue] of Object.entries(value)) {
    out[childKey] = redact(childValue, childKey, seen);
  }
  return out;
}

function sanitizeMetricName(value, fallback = 'rawnode_udp') {
  const normalized = String(value || fallback).replace(/[^A-Za-z0-9_:]/g, '_');
  return /^[A-Za-z_:]/.test(normalized) ? normalized : `_${normalized}`;
}

function escapePrometheusLabel(value) {
  return String(value).replaceAll('\\', '\\\\').replaceAll('\n', '\\n').replaceAll('"', '\\"');
}

function safeDispatch(events, eventName, payload) {
  if (!events) return;
  try {
    const result = typeof events.dispatch === 'function'
      ? events.dispatch(eventName, payload)
      : typeof events.emit === 'function'
        ? events.emit(eventName, payload)
        : undefined;
    if (result && typeof result.then === 'function') result.catch(() => {});
  } catch {
    // Transport lifecycle must never be broken by an application event listener.
  }
}

function lifecycleOn(target, eventName, listener) {
  if (!target || typeof listener !== 'function') return () => {};
  EventEmitter.prototype.on.call(target, eventName, listener);
  return () => EventEmitter.prototype.removeListener.call(target, eventName, listener);
}

function lifecycleOnce(target, eventName, listener) {
  if (!target || typeof listener !== 'function') return () => {};
  EventEmitter.prototype.once.call(target, eventName, listener);
  return () => EventEmitter.prototype.removeListener.call(target, eventName, listener);
}

function bindAlias(app, alias, target) {
  try {
    if (typeof app?.alias === 'function') app.alias(alias, target);
    else if (typeof app?.container?.alias === 'function') app.container.alias(alias, target);
  } catch {}
}

function tagBinding(app, key, ...tags) {
  try {
    if (typeof app?.tag === 'function') app.tag(key, ...tags);
    else if (typeof app?.container?.tag === 'function') app.container.tag(key, ...tags);
  } catch {}
}

function writeOutput(output, value) {
  const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
  if (output && typeof output.write === 'function') output.write(`${text}\n`);
  else if (output && typeof output.log === 'function') output.log(text);
  else console.log(text);
}

/* -------------------------------------------------------------------------- */
/* Errors                                                                     */
/* -------------------------------------------------------------------------- */

export class RawNodeUdpProviderError extends UdpEnterpriseError {
  constructor(code = UdpErrorCode.CONFIGURATION_INVALID, message = 'RawNode UDP provider error', options = {}) {
    super(code, message, options);
    this.name = 'RawNodeUdpProviderError';
  }
}

/* -------------------------------------------------------------------------- */
/* Configuration                                                              */
/* -------------------------------------------------------------------------- */

function rootUdpConfig(config) {
  const root = firstDefined(
    configGet(config, 'udp', undefined),
    configGet(config, 'services.udp', undefined),
    configGet(config, 'app.udp', undefined),
    {},
  );
  return isPlainObject(root) ? cloneValue(root) : {};
}

function splitRootConfig(root) {
  const defaultName = normalizeServerName(firstDefined(
    process.env.RAWNODE_UDP_DEFAULT_SERVER,
    process.env.UDP_DEFAULT_SERVER,
    root.default,
    root.defaultServer,
    'default',
  ));

  if (isPlainObject(root.servers)) {
    const provider = cloneValue(root);
    delete provider.servers;
    delete provider.defaults;
    delete provider.client;
    delete provider.observability;
    delete provider.events;
    delete provider.cluster;
    delete provider.lifecycle;
    delete provider.diagnostics;

    const serverDefaults = deepMerge(provider, isPlainObject(root.defaults) ? root.defaults : {});
    for (const key of [
      'enabled', 'default', 'defaultServer', 'profile', 'eager', 'autoListen', 'failFast',
      'bootSummary', 'strictConfig', 'healthCheckOnBoot', 'healthTimeoutMs', 'required',
    ]) delete serverDefaults[key];

    return {
      defaultName,
      root,
      defaults: serverDefaults,
      servers: cloneValue(root.servers),
    };
  }

  const server = cloneValue(root);
  for (const key of [
    'enabled', 'default', 'defaultServer', 'profile', 'eager', 'autoListen', 'failFast',
    'bootSummary', 'strictConfig', 'healthCheckOnBoot', 'healthTimeoutMs', 'required',
    'client', 'observability', 'events', 'cluster', 'lifecycle', 'diagnostics',
  ]) delete server[key];

  return {
    defaultName,
    root,
    defaults: {},
    servers: { [defaultName]: server },
  };
}

function normalizeEncryption(raw, serverName, handshakeMode, profile, appKey, warnings) {
  const legacy = isPlainObject(raw?.enc) ? raw.enc : {};
  const current = isPlainObject(raw?.encryption) ? raw.encryption : {};
  const source = deepMerge(legacy, current);

  const envSecretsJson = parseJson(envValue(serverName, 'ENCRYPTION_SECRETS_JSON'), undefined);
  const envSecretsCsv = parseCsv(envValue(serverName, 'ENCRYPTION_SECRETS'), []);
  let secrets = firstDefined(envSecretsJson, envSecretsCsv.length ? envSecretsCsv : undefined, source.secrets);
  if (secrets === undefined && source.secret !== undefined) secrets = [source.secret];
  if (secrets !== undefined && !Array.isArray(secrets)) secrets = [secrets];
  if (Array.isArray(secrets)) secrets = secrets.filter((secret) => secret !== undefined && secret !== null && secret !== '');

  const enabled = parseBool(firstDefined(envValue(serverName, 'ENCRYPTION_ENABLED'), source.enabled), false);
  const required = parseBool(firstDefined(envValue(serverName, 'ENCRYPTION_REQUIRED'), source.required), false);

  if ((enabled || required) && (!Array.isArray(secrets) || secrets.length === 0) && appKey) {
    secrets = [appKey];
    warnings.push(`[udp:${serverName}] encryption uses app.key fallback; configure UDP_ENCRYPTION_SECRETS for independent rotation.`);
  }

  return {
    enabled,
    required,
    algorithm: nonEmptyString(firstDefined(envValue(serverName, 'ENCRYPTION_ALGORITHM'), source.algorithm), 'aes-256-gcm'),
    secrets: Array.isArray(secrets) ? secrets : [],
    activeKeyId: parseInteger(firstDefined(envValue(serverName, 'ENCRYPTION_ACTIVE_KEY_ID'), source.activeKeyId), 0, { min: 0, max: 15 }),
    bindHandshake: (() => {
      const value = firstDefined(envValue(serverName, 'ENCRYPTION_BIND_HANDSHAKE'), source.bindHandshake, handshakeMode === 'off' ? false : 'prefer');
      if (value === false || String(value).toLowerCase() === 'false' || String(value).toLowerCase() === 'off') return false;
      return String(value).toLowerCase() === 'require' ? 'require' : 'prefer';
    })(),
    requireValidated: parseBool(
      firstDefined(envValue(serverName, 'ENCRYPTION_REQUIRE_VALIDATED'), source.requireValidated),
      handshakeMode !== 'off',
    ),
    replayWindow: parseInteger(firstDefined(envValue(serverName, 'ENCRYPTION_REPLAY_WINDOW'), source.replayWindow), 64, { min: 32, max: 65_536 }),
    maxKeyAttempts: parseInteger(firstDefined(envValue(serverName, 'ENCRYPTION_MAX_KEY_ATTEMPTS'), source.maxKeyAttempts), 4, { min: 1, max: 16 }),
    acceptLegacyKeyIdIndex: parseBool(firstDefined(source.acceptLegacyKeyIdIndex), true),
    profile,
  };
}

function normalizeCompression(raw, serverName) {
  const source = isPlainObject(raw?.compression) ? raw.compression : {};
  return {
    enabled: parseBool(firstDefined(envValue(serverName, 'COMPRESSION_ENABLED'), source.enabled), false),
    algorithm: nonEmptyString(firstDefined(envValue(serverName, 'COMPRESSION_ALGORITHM'), source.algorithm), 'deflateRaw'),
    allowBrotli: parseBool(firstDefined(envValue(serverName, 'COMPRESSION_ALLOW_BROTLI'), source.allowBrotli), true),
    level: parseInteger(firstDefined(envValue(serverName, 'COMPRESSION_LEVEL'), source.level), 1, { min: 0, max: 9 }),
    minBytes: parseBytes(firstDefined(envValue(serverName, 'COMPRESSION_MIN_BYTES'), source.minBytes), 1024),
    maxSyncBytes: parseBytes(firstDefined(envValue(serverName, 'COMPRESSION_MAX_SYNC_BYTES'), source.maxSyncBytes), 32 * 1024),
    minSavings: parseBytes(firstDefined(envValue(serverName, 'COMPRESSION_MIN_SAVINGS'), source.minSavings), 32),
    maxInflateBytes: parseBytes(firstDefined(envValue(serverName, 'COMPRESSION_MAX_INFLATE_BYTES'), source.maxInflateBytes), 64 * 1024),
    requireEncryption: parseBool(firstDefined(envValue(serverName, 'COMPRESSION_REQUIRE_ENCRYPTION'), source.requireEncryption), false),
    brotliQuality: parseInteger(firstDefined(envValue(serverName, 'COMPRESSION_BROTLI_QUALITY'), source.brotliQuality), 4, { min: 0, max: 11 }),
    brotliLgwin: parseInteger(firstDefined(envValue(serverName, 'COMPRESSION_BROTLI_LGWIN'), source.brotliLgwin), 22, { min: 10, max: 24 }),
    brotliMinBytes: parseBytes(firstDefined(envValue(serverName, 'COMPRESSION_BROTLI_MIN_BYTES'), source.brotliMinBytes), 4 * 1024),
    brotliMaxSyncBytes: parseBytes(firstDefined(envValue(serverName, 'COMPRESSION_BROTLI_MAX_SYNC_BYTES'), source.brotliMaxSyncBytes), 16 * 1024),
  };
}

function normalizeServerConfig(name, source, context) {
  const {
    config,
    environment,
    production,
    rootProfile,
    rootAutoListen,
    rootRequired,
    appKey,
    clientDefaults,
    observabilityDefaults,
    eventDefaults,
    clusterDefaults,
    lifecycleDefaults,
    warnings,
  } = context;

  const serverName = normalizeServerName(name);
  const raw = isPlainObject(source) ? cloneValue(source) : {};
  const profile = parseEnum(firstDefined(envValue(serverName, 'PROFILE'), raw.profile, rootProfile), PROFILES, rootProfile);

  // Validate profile against the UDP enterprise profile registry when available.
  try { getEnterpriseProfile(profile); } catch (cause) {
    throw new RawNodeUdpProviderError(UdpErrorCode.CONFIGURATION_INVALID, cause.message, { cause });
  }

  const enabled = parseBool(firstDefined(envValue(serverName, 'ENABLED'), raw.enabled), true);
  const autoListen = parseBool(firstDefined(envValue(serverName, 'AUTO_LISTEN'), raw.autoListen, raw.listen, rootAutoListen), rootAutoListen);
  const required = parseBool(firstDefined(envValue(serverName, 'REQUIRED'), raw.required, rootRequired), rootRequired);

  const fallbackHost = nonEmptyString(firstDefined(
    configGet(config, 'app.host', undefined),
    process.env.HOST,
    '0.0.0.0',
  ), '0.0.0.0');
  const fallbackPort = parsePort(firstDefined(configGet(config, 'app.port', undefined), process.env.PORT, 3000), 3000);

  const host = nonEmptyString(firstDefined(
    envValue(serverName, 'HOST'),
    envValue(serverName, 'ADDRESS'),
    raw.host,
    raw.address,
    fallbackHost,
  ), fallbackHost);
  const port = parsePort(firstDefined(envValue(serverName, 'PORT'), raw.port, fallbackPort), fallbackPort);
  const type = parseEnum(firstDefined(envValue(serverName, 'TYPE'), raw.type), SOCKET_TYPES, 'udp4');
  const reuseAddr = parseBool(firstDefined(envValue(serverName, 'REUSE_ADDR'), raw.reuseAddr), true);
  const ipv6Only = parseBool(firstDefined(envValue(serverName, 'IPV6_ONLY'), raw.ipv6Only), false);

  const maxPacketSize = parseBytes(
    firstDefined(envValue(serverName, 'MAX_PACKET_SIZE'), envValue(serverName, 'MAX_PACKET_BYTES'), raw.maxPacketSize, raw.maxPacketBytes),
    DEFAULTS.maxPacketSize,
    { min: 5, max: 65_507 },
  );

  const recvBufferSize = parseBytes(firstDefined(envValue(serverName, 'RECV_BUFFER_SIZE'), raw.recvBufferSize), undefined, { min: 1024 });
  const sendBufferSize = parseBytes(firstDefined(envValue(serverName, 'SEND_BUFFER_SIZE'), raw.sendBufferSize), undefined, { min: 1024 });

  const sessionRaw = isPlainObject(raw.session) ? raw.session : {};
  const session = {
    tickIntervalMs: parseDurationMs(firstDefined(envValue(serverName, 'SESSION_TICK_INTERVAL_MS'), sessionRaw.tickIntervalMs), DEFAULTS.tickIntervalMs, { min: 1 }),
    cleanupIntervalMs: parseDurationMs(firstDefined(envValue(serverName, 'SESSION_CLEANUP_INTERVAL_MS'), sessionRaw.cleanupIntervalMs), DEFAULTS.cleanupIntervalMs, { min: 10 }),
    idleTimeoutMs: parseDurationMs(firstDefined(envValue(serverName, 'SESSION_IDLE_TIMEOUT_MS'), sessionRaw.idleTimeoutMs), DEFAULTS.idleTimeoutMs, { min: 100 }),
    maxSessions: parseInteger(firstDefined(envValue(serverName, 'MAX_SESSIONS'), sessionRaw.maxSessions), DEFAULTS.maxSessions, { min: 1 }),
    maxCleanupPerRun: parseInteger(firstDefined(envValue(serverName, 'SESSION_MAX_CLEANUP_PER_RUN'), sessionRaw.maxCleanupPerRun), DEFAULTS.maxCleanupPerRun, { min: 1 }),
  };

  const peerRaw = isPlainObject(raw.peer) ? raw.peer : {};
  const peer = {
    maxChunkSize: parseBytes(firstDefined(envValue(serverName, 'PEER_MAX_CHUNK_SIZE'), peerRaw.maxChunkSize), DEFAULTS.maxChunkSize, { min: 64, max: maxPacketSize - 5 }),
    maxMessageSize: parseBytes(firstDefined(envValue(serverName, 'PEER_MAX_MESSAGE_SIZE'), peerRaw.maxMessageSize), DEFAULTS.maxMessageSize, { min: 1 }),
    maxPending: parseInteger(firstDefined(envValue(serverName, 'PEER_MAX_PENDING'), peerRaw.maxPending), DEFAULTS.maxPending, { min: 1 }),
    maxQueue: parseInteger(firstDefined(envValue(serverName, 'PEER_MAX_QUEUE'), peerRaw.maxQueue), DEFAULTS.maxQueue, { min: 0 }),
    maxRetries: parseInteger(firstDefined(envValue(serverName, 'PEER_MAX_RETRIES'), peerRaw.maxRetries), DEFAULTS.maxRetries, { min: 0, max: 1000 }),
    initialRto: parseDurationMs(firstDefined(envValue(serverName, 'PEER_INITIAL_RTO_MS'), peerRaw.initialRto), DEFAULTS.initialRto, { min: 1 }),
    minRto: parseDurationMs(firstDefined(envValue(serverName, 'PEER_MIN_RTO_MS'), peerRaw.minRto), DEFAULTS.minRto, { min: 1 }),
    maxRto: parseDurationMs(firstDefined(envValue(serverName, 'PEER_MAX_RTO_MS'), peerRaw.maxRto), DEFAULTS.maxRto, { min: 1 }),
    ackDelay: parseDurationMs(firstDefined(envValue(serverName, 'PEER_ACK_DELAY_MS'), peerRaw.ackDelay), DEFAULTS.ackDelay, { min: 0 }),
    reorderWindow: parseInteger(firstDefined(envValue(serverName, 'PEER_REORDER_WINDOW'), peerRaw.reorderWindow), DEFAULTS.reorderWindow, { min: 1, max: 65_535 }),
    reassemblyTimeout: parseDurationMs(firstDefined(envValue(serverName, 'REASSEMBLY_TIMEOUT_MS'), peerRaw.reassemblyTimeout), DEFAULTS.reassemblyTimeout, { min: 10 }),
    maxReassemblyBuckets: parseInteger(firstDefined(envValue(serverName, 'MAX_REASSEMBLY_BUCKETS'), peerRaw.maxReassemblyBuckets), DEFAULTS.maxReassemblyBuckets, { min: 1 }),
    maxReassemblyParts: parseInteger(firstDefined(envValue(serverName, 'MAX_REASSEMBLY_PARTS'), peerRaw.maxReassemblyParts), DEFAULTS.maxReassemblyParts, { min: 1, max: 65_535 }),
    maxReassemblyBytes: parseBytes(firstDefined(envValue(serverName, 'MAX_REASSEMBLY_BYTES'), peerRaw.maxReassemblyBytes), DEFAULTS.maxReassemblyBytes, { min: 1 }),
  };

  if (peer.minRto > peer.initialRto) peer.initialRto = peer.minRto;
  if (peer.maxRto < peer.initialRto) peer.maxRto = peer.initialRto;
  if (peer.maxReassemblyBytes > peer.maxMessageSize) peer.maxReassemblyBytes = peer.maxMessageSize;

  const limitsRaw = isPlainObject(raw.limits) ? raw.limits : {};
  const limits = {
    maxJsonBytes: parseBytes(firstDefined(envValue(serverName, 'MAX_JSON_BYTES'), limitsRaw.maxJsonBytes), DEFAULTS.maxJsonBytes, { min: 1 }),
    maxPayloadBytes: parseBytes(firstDefined(envValue(serverName, 'MAX_PAYLOAD_BYTES'), limitsRaw.maxPayloadBytes), peer.maxMessageSize, { min: 1 }),
    memoryBudgetBytes: parseBytes(firstDefined(envValue(serverName, 'MEMORY_BUDGET_BYTES'), limitsRaw.memoryBudgetBytes), 64 * 1024 * 1024, { min: 1024 }),
  };
  limits.maxPayloadBytes = Math.min(limits.maxPayloadBytes, peer.maxMessageSize);
  limits.maxJsonBytes = Math.min(limits.maxJsonBytes, limits.maxPayloadBytes);

  const handshakeRaw = isPlainObject(raw.handshake) ? raw.handshake : {};
  const defaultHandshakeMode = profile === 'compat' ? 'off' : 'required';
  const handshakeMode = parseEnum(
    firstDefined(envValue(serverName, 'HANDSHAKE_MODE'), handshakeRaw.mode),
    HANDSHAKE_MODES,
    defaultHandshakeMode,
  );
  const handshakeSecret = nonEmptyString(firstDefined(
    envValue(serverName, 'HANDSHAKE_SECRET'),
    handshakeRaw.secret,
    raw.secret,
    appKey,
  ), null);

  const rateRaw = isPlainObject(handshakeRaw.rateLimit) ? handshakeRaw.rateLimit : {};
  const ampRaw = isPlainObject(handshakeRaw.amp) ? handshakeRaw.amp : {};
  const maxAttempts = parseInteger(
    firstDefined(envValue(serverName, 'HANDSHAKE_RATE_MAX'), rateRaw.maxAttempts, rateRaw.max),
    20,
    { min: 0 },
  );
  const maxEntries = parseInteger(
    firstDefined(envValue(serverName, 'HANDSHAKE_RATE_MAX_ENTRIES'), rateRaw.maxEntries),
    65_536,
    { min: 1 },
  );
  const maxFactor = parseNumber(
    firstDefined(envValue(serverName, 'AMPLIFICATION_MAX_FACTOR'), ampRaw.maxFactor, handshakeRaw.amplificationLimit),
    3,
    { min: 1, max: 100 },
  );
  const maxBytes = parseBytes(
    firstDefined(envValue(serverName, 'AMPLIFICATION_MAX_BYTES'), ampRaw.maxBytes, handshakeRaw.maxUnvalidatedResponseBytes),
    65_536,
    { min: 5 },
  );

  const handshake = {
    mode: handshakeMode,
    secret: handshakeSecret,
    bindPort: parseBool(firstDefined(envValue(serverName, 'HANDSHAKE_BIND_PORT'), handshakeRaw.bindPort), true),
    rateLimit: {
      windowMs: parseDurationMs(firstDefined(envValue(serverName, 'HANDSHAKE_RATE_WINDOW_MS'), rateRaw.windowMs), 1000, { min: 1 }),
      maxAttempts,
      max: maxAttempts, // Runtime compatibility alias used by the current App implementation.
      maxEntries,
    },
    amp: { maxFactor, maxBytes },
    amplificationLimit: maxFactor, // Runtime compatibility alias.
    maxUnvalidatedResponseBytes: maxBytes, // Runtime compatibility alias.
  };

  const codecRaw = isPlainObject(raw.codec) ? raw.codec : {};
  const codecMode = parseEnum(firstDefined(envValue(serverName, 'CODEC_MODE'), codecRaw.mode), CODEC_MODES, 'json');
  const codec = {
    mode: codecMode,
    allowLegacyJson: parseBool(firstDefined(envValue(serverName, 'ALLOW_LEGACY_JSON'), codecRaw.allowLegacyJson), true),
    encryption: normalizeEncryption(codecRaw, serverName, handshakeMode, profile, appKey, warnings),
    compression: normalizeCompression(codecRaw, serverName),
  };

  const routesRaw = isPlainObject(raw.routes) ? raw.routes : {};
  const routes = {
    ping: parseBool(firstDefined(envValue(serverName, 'PING_ROUTE'), raw.pingRoute, routesRaw.pingRoute, routesRaw.ping), true),
    pingPath: nonEmptyString(firstDefined(envValue(serverName, 'PING_PATH'), routesRaw.pingPath), 'ping'),
    slashPing: parseBool(firstDefined(envValue(serverName, 'SLASH_PING_ROUTE'), routesRaw.slashPing), true),
    register: typeof routesRaw.register === 'function' ? routesRaw.register : null,
    messages: isPlainObject(routesRaw.messages) ? cloneValue(routesRaw.messages) : {},
  };

  const clientRaw = deepMerge(clientDefaults, isPlainObject(raw.client) ? raw.client : {});
  const client = {
    ...clientRaw,
    host: nonEmptyString(firstDefined(envValue(serverName, 'CLIENT_HOST'), clientRaw.host, host), host),
    port: parsePort(firstDefined(envValue(serverName, 'CLIENT_PORT'), clientRaw.port, port), port),
    type: parseEnum(firstDefined(envValue(serverName, 'CLIENT_TYPE'), clientRaw.type, type), SOCKET_TYPES, type),
    timeout: parseDurationMs(firstDefined(envValue(serverName, 'CLIENT_TIMEOUT_MS'), clientRaw.timeout), 5000, { min: 1 }),
    keepAlive: parseDurationMs(firstDefined(envValue(serverName, 'CLIENT_KEEP_ALIVE_MS'), clientRaw.keepAlive), 2000, { min: 0 }),
    reconnect: parseBool(firstDefined(envValue(serverName, 'CLIENT_RECONNECT'), clientRaw.reconnect), true),
    maxRetries: parseInteger(firstDefined(envValue(serverName, 'CLIENT_MAX_RETRIES'), clientRaw.maxRetries), 5, { min: 0 }),
    tickIntervalMs: parseDurationMs(firstDefined(envValue(serverName, 'CLIENT_TICK_INTERVAL_MS'), clientRaw.tickIntervalMs), session.tickIntervalMs, { min: 1 }),
    handshakeRetryMs: parseDurationMs(firstDefined(envValue(serverName, 'CLIENT_HANDSHAKE_RETRY_MS'), clientRaw.handshakeRetryMs), 300, { min: 10 }),
    autoConnect: parseBool(firstDefined(envValue(serverName, 'CLIENT_AUTO_CONNECT'), clientRaw.autoConnect), false),
    peer: deepMerge(peer, isPlainObject(clientRaw.peer) ? clientRaw.peer : {}),
    codec: canonicalCodecOptions(clientRaw.codec, codec),
    outbox: deepMerge({ maxItems: 2048, maxBytes: 8 * 1024 * 1024 }, isPlainObject(clientRaw.outbox) ? clientRaw.outbox : {}),
  };

  const observability = deepMerge(observabilityDefaults, isPlainObject(raw.observability) ? raw.observability : {});
  observability.enabled = parseBool(firstDefined(envValue(serverName, 'OBSERVABILITY'), observability.enabled), true);
  observability.metrics = parseBool(firstDefined(envValue(serverName, 'METRICS'), observability.metrics), true);
  observability.health = parseBool(firstDefined(envValue(serverName, 'HEALTH'), observability.health), true);
  observability.logErrors = parseBool(firstDefined(envValue(serverName, 'LOG_ERRORS'), observability.logErrors), true);
  observability.logValidated = parseBool(firstDefined(envValue(serverName, 'LOG_VALIDATED'), observability.logValidated), false);
  observability.capturePayloads = parseBool(firstDefined(envValue(serverName, 'CAPTURE_PAYLOADS'), observability.capturePayloads), false);

  const events = deepMerge(eventDefaults, isPlainObject(raw.events) ? raw.events : {});
  events.enabled = parseBool(events.enabled, true);
  events.lifecycle = parseBool(events.lifecycle, true);
  events.peers = parseBool(events.peers, true);
  events.errors = parseBool(events.errors, true);
  events.inbound = parseBool(events.inbound, profile === 'compat');
  events.legacy = parseBool(events.legacy, true);
  events.includePeerObject = parseBool(events.includePeerObject, false);
  events.includePayloads = parseBool(events.includePayloads, false);

  const cluster = deepMerge(clusterDefaults, isPlainObject(raw.cluster) ? raw.cluster : {});
  cluster.enabled = parseBool(firstDefined(envValue(serverName, 'CLUSTER_ENABLED'), cluster.enabled), false);
  cluster.mode = parseEnum(firstDefined(envValue(serverName, 'CLUSTER_MODE'), cluster.mode), CLUSTER_MODES, cluster.enabled ? 'reuse-port' : 'none');
  cluster.required = parseBool(firstDefined(envValue(serverName, 'CLUSTER_REQUIRED'), cluster.required), production && cluster.enabled);
  cluster.redisBinding = nonEmptyString(firstDefined(envValue(serverName, 'CLUSTER_REDIS_BINDING'), cluster.redisBinding), 'redis');
  cluster.leasePrefix = nonEmptyString(firstDefined(envValue(serverName, 'CLUSTER_LEASE_PREFIX'), cluster.leasePrefix), 'rawnode:udp:lease:');
  cluster.leaseTtlMs = parseDurationMs(firstDefined(envValue(serverName, 'CLUSTER_LEASE_TTL_MS'), cluster.leaseTtlMs), 15_000, { min: 100 });
  cluster.renewIntervalMs = parseDurationMs(firstDefined(envValue(serverName, 'CLUSTER_RENEW_INTERVAL_MS'), cluster.renewIntervalMs), 5000, { min: 25 });
  if (cluster.renewIntervalMs >= cluster.leaseTtlMs) cluster.renewIntervalMs = Math.max(25, Math.floor(cluster.leaseTtlMs / 3));
  cluster.reacquireMs = parseDurationMs(firstDefined(envValue(serverName, 'CLUSTER_REACQUIRE_MS'), cluster.reacquireMs), 2000, { min: 100 });
  cluster.failOpen = parseBool(firstDefined(envValue(serverName, 'CLUSTER_FAIL_OPEN'), cluster.failOpen), false);

  const lifecycle = deepMerge(lifecycleDefaults, isPlainObject(raw.lifecycle) ? raw.lifecycle : {});
  lifecycle.listenTimeoutMs = parseDurationMs(firstDefined(envValue(serverName, 'LISTEN_TIMEOUT_MS'), lifecycle.listenTimeoutMs), 15_000, { min: 1 });
  lifecycle.shutdownTimeoutMs = parseDurationMs(firstDefined(envValue(serverName, 'SHUTDOWN_TIMEOUT_MS'), lifecycle.shutdownTimeoutMs), 10_000, { min: 1 });
  lifecycle.closeClients = parseBool(firstDefined(envValue(serverName, 'CLOSE_CLIENTS'), lifecycle.closeClients), true);

  const configure = typeof raw.configure === 'function' ? raw.configure : null;
  const middleware = Array.isArray(raw.middleware) ? cloneValue(raw.middleware) : [];

  const server = {
    name: serverName,
    enabled,
    required,
    autoListen,
    profile,
    environment,
    host,
    port,
    type,
    reuseAddr,
    ipv6Only,
    maxPacketSize,
    recvBufferSize,
    sendBufferSize,
    session,
    peer,
    limits,
    handshake,
    codec,
    routes,
    middleware,
    configure,
    client,
    observability,
    events,
    cluster,
    lifecycle,
  };

  validateServerConfig(server, { production, warnings });
  return deepFreeze(server);
}

function validateServerConfig(server, { production, warnings }) {
  if (server.type === 'udp4' && server.ipv6Only) {
    throw new RawNodeUdpProviderError(
      UdpErrorCode.CONFIGURATION_INVALID,
      `[udp:${server.name}] ipv6Only requires type=udp6`,
    );
  }

  if (server.peer.maxChunkSize + 11 > server.maxPacketSize) {
    const message = `[udp:${server.name}] peer.maxChunkSize (${server.peer.maxChunkSize}) leaves insufficient room for protocol/fragment headers within maxPacketSize (${server.maxPacketSize}).`;
    if (server.profile === 'strict') throw new RawNodeUdpProviderError(UdpErrorCode.CONFIGURATION_INVALID, message);
    warnings.push(message);
  }

  const secret = server.handshake.secret;
  const secureProfile = server.profile === 'production' || server.profile === 'strict';
  if (server.handshake.mode !== 'off') {
    if (!secret || String(secret).length < 16) {
      const message = `[udp:${server.name}] handshake mode ${server.handshake.mode} requires a secret of at least 16 characters.`;
      if (secureProfile) throw new RawNodeUdpProviderError(UdpErrorCode.CONFIGURATION_INVALID, message);
      warnings.push(message);
    } else if (PLACEHOLDER_RE.test(String(secret).trim())) {
      const message = `[udp:${server.name}] handshake secret appears to be a placeholder.`;
      if (secureProfile || production) throw new RawNodeUdpProviderError(UdpErrorCode.CONFIGURATION_INVALID, message);
      warnings.push(message);
    }
  } else if (production) {
    warnings.push(`[udp:${server.name}] handshake.mode=off in production permits spoofed-source traffic and disables address validation.`);
  }

  const encryption = server.codec.encryption;
  if (encryption.enabled || encryption.required) {
    if (!Array.isArray(encryption.secrets) || encryption.secrets.length === 0) {
      throw new RawNodeUdpProviderError(
        UdpErrorCode.CONFIGURATION_INVALID,
        `[udp:${server.name}] encryption is enabled but no encryption secrets are configured.`,
      );
    }
    for (const candidate of encryption.secrets) {
      const key = isPlainObject(candidate) ? candidate.key ?? candidate.secret ?? candidate.value : candidate;
      const length = Buffer.isBuffer(key) || key instanceof Uint8Array ? key.byteLength : String(key || '').length;
      if (length < 16) {
        throw new RawNodeUdpProviderError(
          UdpErrorCode.CONFIGURATION_INVALID,
          `[udp:${server.name}] encryption secrets must contain at least 16 bytes/characters.`,
        );
      }
      if (PLACEHOLDER_RE.test(String(key || '').trim()) && secureProfile) {
        throw new RawNodeUdpProviderError(
          UdpErrorCode.CONFIGURATION_INVALID,
          `[udp:${server.name}] encryption secret appears to be a placeholder.`,
        );
      }
    }
  }

  if (encryption.required && server.codec.mode === 'json') {
    throw new RawNodeUdpProviderError(
      UdpErrorCode.CONFIGURATION_INVALID,
      `[udp:${server.name}] encryption.required=true requires codec.mode=frame or auto.`,
    );
  }

  if (server.codec.compression.enabled && server.codec.compression.maxInflateBytes > server.limits.maxPayloadBytes) {
    warnings.push(`[udp:${server.name}] compression.maxInflateBytes exceeds limits.maxPayloadBytes; payload limits remain authoritative.`);
  }

  if (server.observability.capturePayloads || server.events.includePayloads) {
    warnings.push(`[udp:${server.name}] payload capture is enabled; never use this setting for secrets or regulated data.`);
  }

  if (server.cluster.mode === 'redis-lease' && !server.cluster.enabled) {
    warnings.push(`[udp:${server.name}] cluster.mode=redis-lease is ignored because cluster.enabled=false.`);
  }
}

export function normalizeUdpSettings(config) {
  const environment = appEnvironment(config);
  const production = environment === 'production';
  const root = rootUdpConfig(config);
  const split = splitRootConfig(root);
  const warnings = [];

  const profile = parseEnum(firstDefined(
    process.env.RAWNODE_UDP_PROFILE,
    process.env.UDP_PROFILE,
    root.profile,
  ), PROFILES, production ? 'production' : 'compat');

  // Force profile validation through the module's canonical registry.
  try { getEnterpriseProfile(profile); } catch (cause) {
    throw new RawNodeUdpProviderError(UdpErrorCode.CONFIGURATION_INVALID, cause.message, { cause });
  }

  const enabled = parseBool(firstDefined(
    process.env.RAWNODE_UDP_ENABLED,
    process.env.UDP_ENABLED,
    root.enabled,
  ), true);
  const autoListen = parseBool(firstDefined(
    process.env.RAWNODE_UDP_AUTO_LISTEN,
    process.env.UDP_AUTO_LISTEN,
    root.autoListen,
    root.eager,
  ), false);
  const eager = parseBool(firstDefined(
    process.env.RAWNODE_UDP_EAGER,
    process.env.UDP_EAGER,
    root.eager,
    autoListen,
  ), autoListen);
  const failFast = parseBool(firstDefined(
    process.env.RAWNODE_UDP_FAIL_FAST,
    process.env.UDP_FAIL_FAST,
    root.failFast,
  ), production && profile !== 'compat');
  const bootSummary = parseBool(firstDefined(
    process.env.RAWNODE_UDP_BOOT_SUMMARY,
    process.env.UDP_BOOT_SUMMARY,
    root.bootSummary,
  ), true);
  const strictConfig = parseBool(firstDefined(
    process.env.RAWNODE_UDP_STRICT_CONFIG,
    process.env.UDP_STRICT_CONFIG,
    root.strictConfig,
  ), profile !== 'compat');
  const healthCheckOnBoot = parseBool(firstDefined(
    process.env.RAWNODE_UDP_HEALTH_CHECK_ON_BOOT,
    process.env.UDP_HEALTH_CHECK_ON_BOOT,
    root.healthCheckOnBoot,
  ), autoListen);
  const healthTimeoutMs = parseDurationMs(firstDefined(
    process.env.RAWNODE_UDP_HEALTH_TIMEOUT_MS,
    process.env.UDP_HEALTH_TIMEOUT_MS,
    root.healthTimeoutMs,
  ), 2000, { min: 1 });
  const required = parseBool(root.required, production);

  const clientDefaults = isPlainObject(root.client) ? root.client : {};
  const observabilityDefaults = deepMerge({
    enabled: true,
    metrics: true,
    health: true,
    logErrors: true,
    logValidated: false,
    bootSummary,
    metricsPrefix: process.env.UDP_METRICS_PREFIX || 'rawnode_udp_provider',
    maxSeriesPerMetric: 256,
    capturePayloads: false,
  }, isPlainObject(root.observability) ? root.observability : {});
  const eventDefaults = deepMerge({
    enabled: true,
    lifecycle: true,
    peers: true,
    errors: true,
    inbound: profile === 'compat',
    legacy: true,
    includePeerObject: false,
    includePayloads: false,
  }, isPlainObject(root.events) ? root.events : {});
  const clusterDefaults = deepMerge({
    enabled: false,
    mode: 'none',
    required: production,
    redisBinding: 'redis',
    leasePrefix: 'rawnode:udp:lease:',
    leaseTtlMs: 15_000,
    renewIntervalMs: 5000,
    reacquireMs: 2000,
    failOpen: false,
  }, isPlainObject(root.cluster) ? root.cluster : {});
  const lifecycleDefaults = deepMerge({
    listenTimeoutMs: 15_000,
    shutdownTimeoutMs: parseDurationMs(firstDefined(
      process.env.RAWNODE_UDP_SHUTDOWN_TIMEOUT_MS,
      process.env.UDP_SHUTDOWN_TIMEOUT_MS,
    ), 10_000, { min: 1 }),
    closeClients: true,
  }, isPlainObject(root.lifecycle) ? root.lifecycle : {});
  const diagnostics = deepMerge({
    enabled: true,
    registerCommands: true,
    redact: true,
  }, isPlainObject(root.diagnostics) ? root.diagnostics : {});
  diagnostics.enabled = parseBool(firstDefined(process.env.UDP_DIAGNOSTICS, diagnostics.enabled), true);
  diagnostics.registerCommands = parseBool(firstDefined(process.env.UDP_REGISTER_COMMANDS, diagnostics.registerCommands), true);
  diagnostics.redact = parseBool(firstDefined(process.env.UDP_REDACT_DIAGNOSTICS, diagnostics.redact), true);

  const appKey = resolveAppKey(config);
  const serverNames = new Set(Object.keys(split.servers));
  serverNames.add(split.defaultName);
  const servers = {};

  const context = {
    config,
    environment,
    production,
    rootProfile: profile,
    rootAutoListen: autoListen,
    rootRequired: required,
    appKey,
    clientDefaults,
    observabilityDefaults,
    eventDefaults,
    clusterDefaults,
    lifecycleDefaults,
    warnings,
  };

  for (const name of serverNames) {
    const merged = deepMerge(split.defaults, isPlainObject(split.servers[name]) ? split.servers[name] : {});
    servers[name] = normalizeServerConfig(name, merged, context);
  }

  if (!servers[split.defaultName]) {
    servers[split.defaultName] = normalizeServerConfig(split.defaultName, split.defaults, context);
  }

  if (strictConfig && warnings.length) {
    const fatal = warnings.filter((warning) => /requires|placeholder|invalid|ignored/i.test(warning));
    if (fatal.length) {
      throw new RawNodeUdpProviderError(
        UdpErrorCode.CONFIGURATION_INVALID,
        `UDP strict configuration failed: ${fatal.join(' ')}`,
        { details: { warnings: fatal } },
      );
    }
  }

  const settings = {
    version: PROVIDER_VERSION,
    enabled,
    environment,
    production,
    profile,
    default: split.defaultName,
    eager,
    autoListen,
    failFast,
    bootSummary,
    strictConfig,
    healthCheckOnBoot,
    healthTimeoutMs,
    required,
    defaults: cloneValue(split.defaults),
    client: cloneValue(clientDefaults),
    observability: observabilityDefaults,
    events: eventDefaults,
    cluster: clusterDefaults,
    lifecycle: lifecycleDefaults,
    diagnostics,
    servers,
    warnings: Array.from(new Set(warnings)),
  };

  return deepFreeze(settings);
}

function publicSettings(settings) {
  return deepFreeze(redact(settings));
}

function legacyConfigShape(settings) {
  return {
    default: settings.default,
    defaults: cloneValue(settings.defaults),
    client: cloneValue(settings.client),
    observability: cloneValue(settings.observability),
    events: cloneValue(settings.events),
    cluster: cloneValue(settings.cluster),
    lifecycle: cloneValue(settings.lifecycle),
    servers: cloneValue(settings.servers),
  };
}

/* -------------------------------------------------------------------------- */
/* Managed client                                                             */
/* -------------------------------------------------------------------------- */

export class ManagedUdpClient extends EventEmitter {
  constructor(options = {}, rawClient = null) {
    super({ captureRejections: true });
    this.options = cloneValue(options);
    this.raw = patchRawNodeClient(rawClient || new RawNodeClient(options), options);
    this.outbox = new PreconnectOutbox({
      maxItems: parseInteger(options.outbox?.maxItems, 2048, { min: 1 }),
      maxBytes: parseBytes(options.outbox?.maxBytes, 8 * 1024 * 1024, { min: 1 }),
    });
    this.state = 'idle';
    this.host = nonEmptyString(options.host, null);
    this.port = parsePort(options.port, 0);
    this._connectPromise = null;
    this._cancelConnect = null;
    this._manualClose = false;
    this._lastError = null;
    this._createdAt = Date.now();
    this._readyAt = null;
    this._wire();
  }

  get connected() {
    return this.state === 'ready' && this.raw?.connected === true;
  }

  _wire() {
    this.raw.on('connect', () => {
      this.state = 'ready';
      this._readyAt = Date.now();
      this.emit('connect');
      void this._flushOutbox();
    });

    this.raw.on('validated', () => this.emit('validated'));
    this.raw.on('message', (path, data) => this.emit('message', path, data));
    this.raw.on('disconnect', () => {
      if (!this._manualClose) this.state = 'disconnected';
      this.emit('disconnect');
    });

    // RawNodeClient emits the special EventEmitter `error` event. This internal
    // listener guarantees provider-created clients cannot crash merely because
    // userland forgot to attach an error listener.
    this.raw.on('error', (error) => {
      this._lastError = safeError(error);
      if (!this._manualClose && this.state !== 'ready') this.state = 'failed';
      if (this.listenerCount('error') > 0) this.emit('error', error);
      this.emit('clientError', error);
    });

    this.outbox.on('overflow', (result, message) => this.emit('queueOverflow', result, message));
    this.outbox.on('blocked', (result, message) => this.emit('queueBlocked', result, message));
    this.outbox.on('sendError', (error, message) => this.emit('clientError', error, message));
  }

  connect(host = this.host, port = this.port, options = {}) {
    if (this.connected) return Promise.resolve(this);
    if (this._connectPromise) return this._connectPromise;

    const targetHost = nonEmptyString(host, null);
    const targetPort = parsePort(port, -1);
    if (!targetHost || targetPort < 0) {
      return Promise.reject(new RawNodeUdpProviderError(
        UdpErrorCode.CONFIGURATION_INVALID,
        'ManagedUdpClient.connect() requires a host and port.',
      ));
    }

    this.host = targetHost;
    this.port = targetPort;
    this._manualClose = false;
    this.state = 'connecting';

    const timeoutMs = parseDurationMs(options.timeoutMs, this.options.timeout || 5000, { min: 1 });
    const signal = options.signal;

    this._connectPromise = new Promise((resolve, reject) => {
      let settled = false;
      let timer = null;

      const finish = (error = null) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        this.raw.removeListener('connect', onConnect);
        this.raw.removeListener('error', onError);
        signal?.removeEventListener?.('abort', onAbort);
        this._connectPromise = null;
        this._cancelConnect = null;
        if (error) {
          if (!this._manualClose) this.state = 'failed';
          reject(error);
        } else {
          resolve(this);
        }
      };

      this._cancelConnect = (reason = new Error('UDP client connection cancelled.')) => finish(reason);

      const onConnect = () => finish();
      const onError = (error) => {
        if (options.rejectOnFirstError === true) finish(error);
      };
      const onAbort = () => finish(signal.reason || new Error('UDP client connection aborted.'));

      this.raw.once('connect', onConnect);
      this.raw.on('error', onError);
      signal?.addEventListener?.('abort', onAbort, { once: true });

      timer = setTimeout(() => {
        finish(new RawNodeUdpProviderError(
          UdpErrorCode.DELIVERY_EXPIRED,
          `UDP client connection timed out after ${timeoutMs}ms`,
          { details: { host: targetHost, port: targetPort, timeoutMs } },
        ));
      }, timeoutMs);
      timer.unref?.();

      try {
        this.raw.connect(targetHost, targetPort);
      } catch (error) {
        finish(error);
      }
    });

    return this._connectPromise;
  }

  async send(path, data, reliable = true, options = {}) {
    const message = { path, data, reliable: reliable !== false };
    return this.outbox.sendOrQueue(message, {
      ready: () => this.connected,
      bytes: options.bytes,
      send: (entry) => this._sendNow(entry),
    });
  }

  _sendNow({ path, data, reliable = true }) {
    if (!this.raw?.peer) {
      return Object.freeze({ accepted: false, code: UdpErrorCode.SEND_REJECTED, reason: 'not_connected' });
    }

    try {
      const payload = this.raw.codec.encode({ p: path, d: data }, { peer: this.raw.peer });
      if (!payload) {
        return Object.freeze({ accepted: false, code: UdpErrorCode.SEND_REJECTED, reason: 'codec_blocked' });
      }
      const beforeQueue = this.raw.peer.sendQueue?.length || 0;
      const immediate = this.raw.peer.send(payload, reliable !== false);
      const afterQueue = this.raw.peer.sendQueue?.length || 0;
      const queued = immediate !== true && afterQueue > beforeQueue;

      if (immediate !== true && !queued) {
        return Object.freeze({
          accepted: false,
          sent: false,
          queued: false,
          code: UdpErrorCode.QUEUE_FULL,
          reason: 'transport_queue_full',
        });
      }

      return Object.freeze({
        accepted: true,
        sent: immediate === true,
        queued,
        code: null,
        reason: queued ? 'transport_queued' : null,
      });
    } catch (cause) {
      return Object.freeze({
        accepted: false,
        code: cause?.code || UdpErrorCode.SEND_REJECTED,
        reason: cause?.message || 'send_failed',
      });
    }
  }

  async _flushOutbox() {
    try {
      const result = await this.outbox.flush((message) => this._sendNow(message));
      this.emit('queueFlushed', result);
      return result;
    } catch (error) {
      this.emit('clientError', error);
      return { accepted: false, sent: 0, remaining: this.outbox.length, error: safeError(error) };
    }
  }

  async request(path, data, reliable = true, options = {}) {
    if (!this.connected) await this.connect(this.host, this.port, options);
    if (options.signal?.aborted) throw options.signal.reason || new Error('UDP request aborted.');

    const request = this.raw.request(path, data, reliable !== false);
    if (!options.signal) return request;

    return new Promise((resolve, reject) => {
      const onAbort = () => reject(options.signal.reason || new Error('UDP request aborted.'));
      options.signal.addEventListener('abort', onAbort, { once: true });
      Promise.resolve(request).then(resolve, reject).finally(() => {
        options.signal.removeEventListener?.('abort', onAbort);
      });
    });
  }

  close(reason = 'manual-close') {
    if (this.state === 'closed') return false;
    this._manualClose = true;
    this.state = 'closed';
    this._cancelConnect?.(new RawNodeUdpProviderError(
      UdpErrorCode.CLOSED,
      `UDP client closed while connecting (${reason}).`,
    ));
    this.outbox.close(reason);
    try { this.raw.disconnect(); } catch {}
    this.emit('close', reason);
    return true;
  }

  snapshot() {
    return {
      state: this.state,
      connected: this.connected,
      validated: this.raw?.validated === true,
      host: this.host,
      port: this.port,
      queuedItems: this.outbox.length,
      queuedBytes: this.outbox.bytes,
      pendingRequests: this.raw?.requests?.size || 0,
      createdAt: this._createdAt,
      readyAt: this._readyAt,
      lastError: this._lastError,
    };
  }
}

/* -------------------------------------------------------------------------- */
/* Provider metrics                                                           */
/* -------------------------------------------------------------------------- */

class UdpProviderMetrics {
  constructor(settings) {
    this.enabled = settings.observability?.metrics !== false;
    this.prefix = sanitizeMetricName(settings.observability?.metricsPrefix, 'rawnode_udp_provider');
    this.createdAt = Date.now();
    this.values = {
      serversCreated: 0,
      listenAttempts: 0,
      listenSuccess: 0,
      listenFailures: 0,
      serversClosed: 0,
      handlerErrors: 0,
      socketErrors: 0,
      sendErrors: 0,
      peersValidated: 0,
      clientsCreated: 0,
      clientsClosed: 0,
      leasesAcquired: 0,
      leasesLost: 0,
    };

    this.registry = this.enabled
      ? new MetricRegistry({
          maxSeriesPerMetric: parseInteger(settings.observability?.maxSeriesPerMetric, 256, { min: 1 }),
        })
      : null;

    if (this.registry) {
      this.counter = {
        serverCreated: this.registry.counter(`${this.prefix}_servers_created_total`, 'UDP server runtimes created.', ['server']),
        listen: this.registry.counter(`${this.prefix}_listen_total`, 'UDP listen outcomes.', ['server', 'outcome']),
        closed: this.registry.counter(`${this.prefix}_servers_closed_total`, 'UDP server runtimes closed.', ['server']),
        errors: this.registry.counter(`${this.prefix}_errors_total`, 'UDP provider/runtime errors.', ['server', 'kind']),
        validated: this.registry.counter(`${this.prefix}_peers_validated_total`, 'UDP peers validated by the handshake.', ['server']),
        clients: this.registry.counter(`${this.prefix}_clients_total`, 'UDP provider-created clients.', ['server', 'action']),
        leases: this.registry.counter(`${this.prefix}_leases_total`, 'UDP Redis lease outcomes.', ['server', 'outcome']),
      };
      this.gauge = {
        listening: this.registry.gauge(`${this.prefix}_listening`, 'Whether a named UDP server is listening.', ['server']),
        sessions: this.registry.gauge(`${this.prefix}_sessions`, 'Current UDP peer sessions.', ['server']),
        activePeers: this.registry.gauge(`${this.prefix}_active_peers`, 'Current UDP peers requiring reliability ticks.', ['server']),
        pendingPackets: this.registry.gauge(`${this.prefix}_pending_packets`, 'Current pending reliable UDP packets.', ['server']),
        queuedMessages: this.registry.gauge(`${this.prefix}_queued_messages`, 'Current peer outbound queued messages.', ['server']),
      };
    }
  }

  _safe(action) {
    if (!this.registry) return;
    try { action(); } catch {}
  }

  markServerCreated(name) {
    this.values.serversCreated++;
    this._safe(() => this.counter.serverCreated.inc({ server: name }));
  }

  markListen(name, outcome) {
    if (outcome === 'attempt') this.values.listenAttempts++;
    else if (outcome === 'success') this.values.listenSuccess++;
    else if (outcome === 'failure') this.values.listenFailures++;
    this._safe(() => this.counter.listen.inc({ server: name, outcome }));
  }

  markClosed(name) {
    this.values.serversClosed++;
    this._safe(() => this.counter.closed.inc({ server: name }));
  }

  markError(name, kind) {
    if (kind === 'handler') this.values.handlerErrors++;
    else if (kind === 'socket') this.values.socketErrors++;
    else if (kind === 'send') this.values.sendErrors++;
    this._safe(() => this.counter.errors.inc({ server: name, kind }));
  }

  markValidated(name) {
    this.values.peersValidated++;
    this._safe(() => this.counter.validated.inc({ server: name }));
  }

  markClient(name, action) {
    if (action === 'created') this.values.clientsCreated++;
    else if (action === 'closed') this.values.clientsClosed++;
    this._safe(() => this.counter.clients.inc({ server: name, action }));
  }

  markLease(name, outcome) {
    if (outcome === 'acquired') this.values.leasesAcquired++;
    else if (outcome === 'lost') this.values.leasesLost++;
    this._safe(() => this.counter.leases.inc({ server: name, outcome }));
  }

  syncRuntime(runtime) {
    if (!this.registry || !runtime) return;
    const aggregate = aggregatePeerState(runtime.app);
    this._safe(() => this.gauge.listening.set({ server: runtime.name }, runtime.state === 'listening' ? 1 : 0));
    this._safe(() => this.gauge.sessions.set({ server: runtime.name }, aggregate.sessions));
    this._safe(() => this.gauge.activePeers.set({ server: runtime.name }, aggregate.activePeers));
    this._safe(() => this.gauge.pendingPackets.set({ server: runtime.name }, aggregate.pendingPackets));
    this._safe(() => this.gauge.queuedMessages.set({ server: runtime.name }, aggregate.queuedMessages));
  }

  snapshot(manager) {
    const servers = {};
    for (const runtime of manager.runtimes.values()) {
      this.syncRuntime(runtime);
      servers[runtime.name] = runtimeMetrics(runtime);
    }
    return {
      uptimeMs: Date.now() - this.createdAt,
      ...this.values,
      servers,
    };
  }

  prometheus(manager) {
    if (!this.registry) return '';
    for (const runtime of manager.runtimes.values()) this.syncRuntime(runtime);
    const lines = [this.registry.toPrometheus().trimEnd()];

    for (const runtime of manager.runtimes.values()) {
      const label = `{server="${escapePrometheusLabel(runtime.name)}"}`;
      const server = runtime.app?.server?.getStats?.() || {};
      const app = runtime.app?.stats || {};
      for (const [name, value] of Object.entries(server)) {
        if (!Number.isFinite(value)) continue;
        lines.push(`${this.prefix}_server_${sanitizeMetricName(name)}${label} ${value}`);
      }
      for (const [name, value] of Object.entries(app)) {
        if (!Number.isFinite(value)) continue;
        lines.push(`${this.prefix}_router_${sanitizeMetricName(name)}${label} ${value}`);
      }
    }

    return `${lines.filter(Boolean).join('\n')}\n`;
  }
}

function aggregatePeerState(udp) {
  const sessions = udp?.sessions?.sessions;
  let pendingPackets = 0;
  let queuedMessages = 0;
  let validatedPeers = 0;

  if (sessions && typeof sessions.values === 'function') {
    for (const peer of sessions.values()) {
      pendingPackets += peer?.pending?.size || 0;
      queuedMessages += peer?.sendQueue?.length || 0;
      if (peer?.validated) validatedPeers++;
    }
  }

  return {
    sessions: sessions?.size || 0,
    activePeers: udp?.sessions?.active?.size || 0,
    validatedPeers,
    pendingPackets,
    queuedMessages,
  };
}

function runtimeMetrics(runtime) {
  return {
    state: runtime.state,
    address: runtime.address,
    createdAt: runtime.createdAt,
    listeningAt: runtime.listeningAt,
    closedAt: runtime.closedAt,
    lease: runtime.leaseState,
    server: runtime.app?.server?.getStats?.() || {},
    router: { ...(runtime.app?.stats || {}) },
    peers: aggregatePeerState(runtime.app),
    memory: runtime.memoryBudget?.snapshot?.() || null,
  };
}

/* -------------------------------------------------------------------------- */
/* UDP manager                                                                */
/* -------------------------------------------------------------------------- */

export class UdpManager {
  constructor(app, settings, logger = resolveLogger(app)) {
    this.app = app;
    this.settings = settings;
    this.logger = logger;
    this.events = safeResolve(app, 'events', null);
    this.runtimes = new Map();
    this.instances = new Map(); // Backward-compatible public map: name -> UdpApp
    this.clients = new Map();
    this._meta = new WeakMap();
    this._history = new Map();
    this._metrics = new UdpProviderMetrics(settings);
    this._closing = false;
    this._closePromise = null;
    this._reacquireTimers = new Map();
  }

  config() {
    return legacyConfigShape(this.settings);
  }

  publicConfig() {
    return publicSettings(this.settings);
  }

  names() {
    return Object.keys(this.settings.servers);
  }

  has(name = this.settings.default) {
    return this.runtimes.has(name);
  }

  resolveServerConfig(name = undefined, overrides = undefined) {
    const serverName = normalizeServerName(name || this.settings.default);
    const configured = this.settings.servers[serverName] || null;
    const base = configured || this.settings.servers[this.settings.default];
    if (!base) {
      throw new RawNodeUdpProviderError(
        UdpErrorCode.CONFIGURATION_INVALID,
        `UDP server profile [${serverName}] is not configured.`,
        { details: { server: serverName, available: this.names() } },
      );
    }

    const hasOverrides = isPlainObject(overrides) && Object.keys(overrides).length > 0;
    if (configured && !hasOverrides) return configured;

    // Preserve the historical ability to create an ad-hoc named server from the
    // default profile. Re-normalizing applies that server's environment aliases
    // and ensures diagnostics/metrics carry the requested name rather than the
    // default profile's name.
    const warnings = [];
    const merged = deepMerge(base, hasOverrides ? overrides : {});
    const normalized = normalizeServerConfig(serverName, merged, {
      config: safeResolve(this.app, 'config', null),
      environment: this.settings.environment,
      production: this.settings.production,
      rootProfile: this.settings.profile,
      rootAutoListen: this.settings.autoListen,
      rootRequired: this.settings.required,
      appKey: resolveAppKey(safeResolve(this.app, 'config', null)),
      clientDefaults: this.settings.client,
      observabilityDefaults: this.settings.observability,
      eventDefaults: this.settings.events,
      clusterDefaults: this.settings.cluster,
      lifecycleDefaults: this.settings.lifecycle,
      warnings,
    });

    return normalized;
  }

  resolveAppOptions(name = undefined, overrides = undefined) {
    const cfg = this.resolveServerConfig(name, overrides);
    const options = {
      type: cfg.type,
      reuseAddr: cfg.reuseAddr,
      maxPacketSize: cfg.maxPacketSize,
      session: cloneValue(cfg.session),
      peer: cloneValue(cfg.peer),
      limits: cloneValue(cfg.limits),
      handshake: cloneValue(cfg.handshake),
      codec: cloneValue(cfg.codec),
      // logger: cfg.observability.enabled
      //   ? (message) => log(this.logger, 'info', `[udp:${cfg.name}] ${message}`)
      //   : undefined,
    };

    return { cfg, options };
  }

  get(name = undefined, overrides = undefined) {
    const serverName = normalizeServerName(name || this.settings.default);
    const existing = this.runtimes.get(serverName);
    if (existing) return existing.app;

    if (this._closing) {
      throw new RawNodeUdpProviderError(UdpErrorCode.CLOSED, 'UDP manager is closing.');
    }

    const { cfg, options } = this.resolveAppOptions(serverName, overrides);
    const udp = new UdpApp(options);
    const runtime = {
      name: serverName,
      config: cfg,
      app: udp,
      state: 'created',
      address: null,
      createdAt: Date.now(),
      listeningAt: null,
      closedAt: null,
      listenPromise: null,
      closePromise: null,
      configurePromise: null,
      lastError: null,
      disposers: [],
      lease: null,
      leaseState: cfg.cluster.enabled && cfg.cluster.mode === 'redis-lease' ? 'pending' : 'disabled',
      reacquireScheduled: false,
      memoryBudget: new MemoryBudget(cfg.limits.memoryBudgetBytes),
      messageBus: new SafeMessageBus(),
      registeredMessages: new Set(),
    };

    this.runtimes.set(serverName, runtime);
    this.instances.set(serverName, udp);
    this._meta.set(udp, runtime);
    this._applyRuntimeCompatibility(runtime);
    this._attachRuntimeEvents(runtime);
    this._applyConfiguredMiddleware(runtime);
    this._applyConfiguredRoutes(runtime);
    this._applyDefaultRoutes(runtime);
    this._runConfigurator(runtime);
    this._metrics.markServerCreated(serverName);

    this._dispatch('udp:server:created', {
      server: serverName,
      config: publicServerConfig(cfg),
    }, cfg.events.lifecycle);

    return udp;
  }

  named(name, overrides = undefined) {
    return this.get(name, overrides);
  }

  meta(udpApp) {
    return this._meta.get(udpApp) || null;
  }

  runtime(name = undefined) {
    return this.runtimes.get(name || this.settings.default) || null;
  }

  _applyRuntimeCompatibility(runtime) {
    const udp = runtime.app;
    const cfg = runtime.config;

    // Current router versions call sendRaw() in secure-handshake branches even
    // though RawNodeServer exposes send(). The alias is additive and harmless.
    if (typeof udp.server?.sendRaw !== 'function' && typeof udp.server?.send === 'function') {
      Object.defineProperty(udp.server, 'sendRaw', {
        value: udp.server.send.bind(udp.server),
        configurable: true,
        enumerable: false,
        writable: false,
      });
    }

    // Normalize runtime option aliases used by different UDP revisions.
    if (udp.options?.handshake) {
      udp.options.handshake.rateLimit ||= {};
      udp.options.handshake.rateLimit.maxAttempts = cfg.handshake.rateLimit.maxAttempts;
      udp.options.handshake.rateLimit.max = cfg.handshake.rateLimit.maxAttempts;
      udp.options.handshake.rateLimit.maxEntries = cfg.handshake.rateLimit.maxEntries;
      udp.options.handshake.amp = cloneValue(cfg.handshake.amp);
      udp.options.handshake.amplificationLimit = cfg.handshake.amplificationLimit;
      udp.options.handshake.maxUnvalidatedResponseBytes = cfg.handshake.maxUnvalidatedResponseBytes;
      udp._hsMaxEntries = cfg.handshake.rateLimit.maxEntries;
    }

    // Some App revisions only copy encryption and omit compression. Rebuilding
    // the codec here happens before the socket can receive traffic.
    udp.options.codec = cloneValue(cfg.codec);
    udp.options.limits = cloneValue(cfg.limits);
    udp.codec = createCodec({ ...cloneValue(cfg.codec), limits: cloneValue(cfg.limits) }, 'server');

    if (udp.sessions?.options) {
      udp.sessions.options.maxCleanupPerRun = cfg.session.maxCleanupPerRun;
    }

    for (const counter of ['handshakeRateLimited', 'handshakeRetry', 'droppedUnvalidated']) {
      if (!Number.isFinite(udp.stats?.[counter])) udp.stats[counter] = 0;
    }

    // Fluent, explicit alternatives to the historical route-registration .on().
    if (typeof udp.message !== 'function') {
      Object.defineProperty(udp, 'message', {
        value: (path, handler) => {
          udp.on(path, handler);
          return udp;
        },
        configurable: true,
      });
    }
    if (typeof udp.onLifecycle !== 'function') {
      Object.defineProperty(udp, 'onLifecycle', {
        value: (eventName, listener) => {
          lifecycleOn(udp, eventName, listener);
          return udp;
        },
        configurable: true,
      });
    }
    if (typeof udp.offLifecycle !== 'function') {
      Object.defineProperty(udp, 'offLifecycle', {
        value: (eventName, listener) => {
          EventEmitter.prototype.removeListener.call(udp, eventName, listener);
          return udp;
        },
        configurable: true,
      });
    }
    if (typeof udp.snapshot !== 'function') {
      Object.defineProperty(udp, 'snapshot', {
        value: () => this.serverSnapshot(runtime.name),
        configurable: true,
      });
    }
  }

  _attachRuntimeEvents(runtime) {
    const { app: udp, config: cfg, name } = runtime;
    const obs = cfg.observability;

    // SafeMessageBus isolates application route names from lifecycle names. Its
    // handler failures are deliberately caught, so bridge them back into the
    // provider's operational error pipeline instead of allowing silent failures.
    const onMessageHandlerError = (error, meta = {}) => {
      runtime.messageBus.emitLifecycle('routeHandlerError', error, {
        server: name,
        path: meta?.name ?? null,
      });

      // Re-emit through the real EventEmitter channel so both the provider's
      // operational listener and userland udp.onLifecycle('handlerError', ...)
      // observe failures from SafeMessageBus-backed routes.
      EventEmitter.prototype.emit.call(udp, 'handlerError', error);
    };
    runtime.messageBus.onLifecycle('handlerError', onMessageHandlerError);
    runtime.disposers.push(() => runtime.messageBus.offLifecycle('handlerError', onMessageHandlerError));

    // Always attach a real EventEmitter error listener. App.on() is a message
    // route API, so using udp.on('error') would not protect the process.
    runtime.disposers.push(lifecycleOn(udp, 'error', (error) => {
      runtime.lastError = safeError(error);
      if (runtime.state !== 'closing' && runtime.state !== 'closed') runtime.state = 'failed';
      this._metrics.markError(name, 'socket');
      if (obs.logErrors) log(this.logger, 'error', `[udp:${name}] runtime error`, error);
      this._dispatchErrorEvents(runtime, 'engine', error);
    }));

    runtime.disposers.push(lifecycleOn(udp, 'handlerError', (error) => {
      runtime.lastError = safeError(error);
      this._metrics.markError(name, 'handler');
      if (obs.logErrors) log(this.logger, 'error', `[udp:${name}] handler error`, error);
      this._dispatchErrorEvents(runtime, 'handler', error);
    }));

    runtime.disposers.push(lifecycleOn(udp, 'sendError', (error) => {
      runtime.lastError = safeError(error);
      this._metrics.markError(name, 'send');
      if (obs.logErrors) log(this.logger, 'warn', `[udp:${name}] send error`, error);
      this._dispatchErrorEvents(runtime, 'send', error);
    }));

    runtime.disposers.push(lifecycleOn(udp, 'peerValidated', (peer, rinfo) => {
      this._metrics.markValidated(name);
      //if (obs.logValidated) log(this.logger, 'info', `[udp:${name}] peer validated ${rinfo?.address}:${rinfo?.port}`);
      const payload = {
        server: name,
        peer: cfg.events.includePeerObject ? peer : peerSummary(peer),
        rinfo: rinfoSummary(rinfo),
      };
      this._dispatch('udp:peer:validated', payload, cfg.events.enabled && cfg.events.peers);
      this._dispatch('udp.peerValidated', payload, cfg.events.enabled && cfg.events.peers && cfg.events.legacy);
      runtime.messageBus.emitLifecycle('peerValidated', payload);
    }));

    if (udp.server) {
      runtime.disposers.push(lifecycleOn(udp.server, 'listening', (address) => {
        runtime.address = address || udp.server.address?.() || null;
        runtime.messageBus.emitLifecycle('listening', runtime.address);
      }));
      runtime.disposers.push(lifecycleOn(udp.server, 'close', () => {
        runtime.messageBus.emitLifecycle('close');
      }));

      if (cfg.events.enabled && cfg.events.inbound) {
        runtime.disposers.push(lifecycleOn(udp.server, 'packet', (packet, rinfo) => {
          const payload = {
            server: name,
            type: packet?.type,
            seq: packet?.seq,
            ack: packet?.ack,
            bytes: packet?.bytes ?? packet?.payload?.length ?? 0,
            rinfo: rinfoSummary(rinfo),
          };
          if (cfg.events.includePayloads && cfg.observability.capturePayloads) payload.payload = packet?.payload;
          this._dispatch('udp:packet:received', payload, true);
        }));
      }
    }

    if (cfg.events.enabled && cfg.events.inbound) {
      udp.use((req, _res, next) => {
        const payload = {
          server: name,
          id: req?.id ?? null,
          path: req?.path,
          rinfo: rinfoSummary(req?.rinfo),
          peer: cfg.events.includePeerObject ? req?.peer : peerSummary(req?.peer),
        };
        if (cfg.events.includePayloads && cfg.observability.capturePayloads) payload.body = req?.body;
        this._dispatch('udp:message:received', payload, true);
        return next();
      });
    }
  }

  _dispatchErrorEvents(runtime, kind, error) {
    const enabled = runtime.config.events.enabled && runtime.config.events.errors;
    const payload = { server: runtime.name, kind, error: safeError(error) };
    this._dispatch(`udp:error:${kind}`, payload, enabled);
    this._dispatch('udp:error', payload, enabled);
    if (runtime.config.events.legacy) {
      this._dispatch(kind === 'engine' ? 'udp.engineError' : 'udp.error', payload, enabled);
    }
    runtime.messageBus.emitLifecycle('error', error, payload);
  }

  _dispatch(eventName, payload, enabled = true) {
    if (!enabled) return;
    safeDispatch(this.events, eventName, payload);
  }

  _resolveMiddleware(entry) {
    let value = entry;
    if (typeof value === 'string') value = safeResolve(this.app, value, safeResolve(this.app, `middleware.${value}`, null));
    if (typeof value === 'function') {
      // Class-like middleware can expose handle() on its prototype.
      if (value.prototype && typeof value.prototype.handle === 'function') {
        try { value = new value(this.app); } catch { value = new value(); }
      } else {
        return value;
      }
    }
    if (value && typeof value.handle === 'function') return value.handle.bind(value);
    return null;
  }

  _applyConfiguredMiddleware(runtime) {
    for (const entry of runtime.config.middleware) {
      const middleware = this._resolveMiddleware(entry);
      if (!middleware) {
        const message = `[udp:${runtime.name}] unable to resolve configured middleware.`;
        if (this.settings.strictConfig) throw new RawNodeUdpProviderError(UdpErrorCode.CONFIGURATION_INVALID, message);
        log(this.logger, 'warn', message);
        continue;
      }
      runtime.app.use(middleware);
    }
  }

  _resolveRouteHandler(handler) {
    let value = handler;
    if (typeof value === 'string') value = safeResolve(this.app, value, null);
    if (typeof value === 'function') {
      if (value.prototype && typeof value.prototype.handle === 'function') {
        try { value = new value(this.app); } catch { value = new value(); }
      } else return value;
    }
    if (value && typeof value.handle === 'function') return value.handle.bind(value);
    return null;
  }

  _applyConfiguredRoutes(runtime) {
    for (const [path, configured] of Object.entries(runtime.config.routes.messages || {})) {
      const handler = this._resolveRouteHandler(configured);
      if (!handler) {
        const message = `[udp:${runtime.name}] route [${path}] has no resolvable handler.`;
        if (this.settings.strictConfig) throw new RawNodeUdpProviderError(UdpErrorCode.CONFIGURATION_INVALID, message);
        log(this.logger, 'warn', message);
        continue;
      }
      this.message(runtime.name, path, handler);
    }
  }

  _applyDefaultRoutes(runtime) {
    const { routes } = runtime.config;
    if (!routes.ping) return;

    const handler = (data, res) => {
      const payload = { ok: true, time: Date.now(), echo: data ?? null };
      res.reply(payload, true);
      res.send('pong', payload, false);
    };

    runtime.app.on(routes.pingPath, handler);
    if (routes.slashPing && !routes.pingPath.startsWith('/')) runtime.app.on(`/${routes.pingPath}`, handler);
  }

  _runConfigurator(runtime) {
    const callbacks = [runtime.config.routes.register, runtime.config.configure].filter((callback) => typeof callback === 'function');
    if (!callbacks.length) return;

    runtime.configurePromise = Promise.resolve().then(async () => {
      for (const callback of callbacks) await callback(runtime.app, this, runtime.config);
    }).catch((error) => {
      runtime.configureError = error;
      runtime.lastError = safeError(error);
      runtime.state = 'failed';
      this._metrics.markError(runtime.name, 'configure');
      return false;
    });
  }

  message(name, path, handler) {
    const runtime = this._ensureRuntime(name);
    if (typeof path !== 'string' || !path) throw new TypeError('UDP message path must be a non-empty string.');
    const resolved = this._resolveRouteHandler(handler);
    if (!resolved) throw new TypeError(`UDP route [${path}] requires a function or handle() object.`);

    runtime.messageBus.onMessage(path, async (data, res, req) => resolved(data, res, req));
    if (!runtime.registeredMessages.has(path)) {
      runtime.registeredMessages.add(path);
      runtime.app.on(path, (data, res, req) => runtime.messageBus.dispatch(path, data, res, req));
    }
    return this;
  }

  route(name, path, handler) {
    return this.message(name, path, handler);
  }

  onLifecycle(name, eventName, listener) {
    const runtime = this._ensureRuntime(name);
    runtime.messageBus.onLifecycle(eventName, listener);
    return () => runtime.messageBus.offLifecycle(eventName, listener);
  }

  async listen(port, host, name = undefined) {
    const serverName = normalizeServerName(name || this.settings.default);
    const overrides = {};
    if (port !== undefined) overrides.port = port;
    if (host !== undefined) overrides.host = host;
    return this.start(serverName, overrides);
  }

  async start(name = undefined, overrides = undefined) {
    const automatic = overrides?.automatic === true;
    assertTransportStartAllowed(this.app, `udp.start:${name || this.settings.default}`, { automatic });
    if (automatic) {
      overrides = { ...overrides };
      delete overrides.automatic;
      if (!Object.keys(overrides).length) overrides = undefined;
    }
    if (!this.settings.enabled) {
      throw new RawNodeUdpProviderError(UdpErrorCode.CLOSED, 'UDP is disabled by configuration.');
    }
    if (this._closing) throw new RawNodeUdpProviderError(UdpErrorCode.CLOSED, 'UDP manager is closing.');

    const serverName = normalizeServerName(name || this.settings.default);
    let runtime = this.runtimes.get(serverName);
    if (!runtime) {
      this.get(serverName, overrides);
      runtime = this.runtimes.get(serverName);
    } else if (isPlainObject(overrides) && Object.keys(overrides).length) {
      if (runtime.state === 'listening' || runtime.state === 'binding' || runtime.state === 'starting') {
        throw new RawNodeUdpProviderError(
          UdpErrorCode.CONFIGURATION_INVALID,
          `[udp:${serverName}] cannot apply overrides after the server has started.`,
        );
      }
      await this.close(serverName, { closeClients: false, reason: 'reconfigure' });
      this.get(serverName, overrides);
      runtime = this.runtimes.get(serverName);
    }

    if (!runtime.config.enabled) {
      runtime.state = 'disabled';
      return runtime.app;
    }
    if (runtime.state === 'listening') return runtime.app;
    if (runtime.listenPromise) return runtime.listenPromise;

    runtime.listenPromise = this._startRuntime(runtime).finally(() => {
      runtime.listenPromise = null;
    });
    return runtime.listenPromise;
  }

  async _startRuntime(runtime) {
    const started = performance.now();
    const cfg = runtime.config;
    runtime.state = 'starting';
    runtime.lastError = null;
    this._metrics.markListen(runtime.name, 'attempt');

    this._dispatch('udp:server:starting', {
      server: runtime.name,
      host: cfg.host,
      port: cfg.port,
      type: cfg.type,
      profile: cfg.profile,
    }, cfg.events.enabled && cfg.events.lifecycle);

    try {
      if (runtime.configurePromise) await runtime.configurePromise;
      if (runtime.configureError) throw runtime.configureError;
      const ownsLease = await this._acquireLease(runtime);
      if (!ownsLease) {
        runtime.state = 'standby';
        this._dispatch('udp:server:standby', { server: runtime.name, lease: runtime.leaseState }, cfg.events.enabled && cfg.events.lifecycle);
        return runtime.app;
      }

      runtime.state = 'binding';
      await withTimeout(
        this._bindRuntime(runtime),
        cfg.lifecycle.listenTimeoutMs,
        `UDP server [${runtime.name}] listen`,
      );
      runtime.state = 'listening';
      runtime.listeningAt = Date.now();
      runtime.address = runtime.app.server?.address?.() || runtime.address;
      this._metrics.markListen(runtime.name, 'success');

      this._dispatch('udp:server:listening', {
        server: runtime.name,
        address: runtime.address,
        elapsedMs: Number((performance.now() - started).toFixed(3)),
      }, cfg.events.enabled && cfg.events.lifecycle);

      return runtime.app;
    } catch (error) {
      runtime.state = 'failed';
      runtime.lastError = safeError(error);
      this._metrics.markListen(runtime.name, 'failure');
      this._dispatch('udp:server:failed', {
        server: runtime.name,
        error: safeError(error),
      }, cfg.events.enabled && cfg.events.errors);
      throw error;
    }
  }

  _bindRuntime(runtime) {
    const { app: udp, config: cfg } = runtime;
    return new Promise((resolve, reject) => {
      let settled = false;
      const cleanup = [];

      const finish = (error = null, address = null) => {
        if (settled) return;
        settled = true;
        for (const dispose of cleanup) dispose();
        if (error) reject(error);
        else {
          runtime.address = address || udp.server?.address?.() || null;
          this._applySocketTuning(runtime);
          resolve(runtime.address);
        }
      };

      cleanup.push(lifecycleOnce(udp.server, 'error', (error) => finish(error)));
      cleanup.push(lifecycleOnce(udp.server, 'listening', (address) => finish(null, address)));

      try {
        if (cfg.type === 'udp6' && cfg.ipv6Only && udp.server?.socket?.bind) {
          udp.server.socket.bind({
            port: cfg.port,
            address: cfg.host,
            ipv6Only: true,
            exclusive: false,
          }, () => {
            const address = udp.server.address?.();
            udp.server.emit('listening', address);
            finish(null, address);
          });
          return;
        }

        Promise.resolve(udp.listen(cfg.port, cfg.host)).then(
          () => finish(null, udp.server?.address?.()),
          (error) => finish(error),
        );
      } catch (error) {
        finish(error);
      }
    });
  }

  _applySocketTuning(runtime) {
    const socket = runtime.app?.server?.socket;
    const cfg = runtime.config;
    if (!socket) return;

    try {
      if (Number.isInteger(cfg.recvBufferSize)) socket.setRecvBufferSize(cfg.recvBufferSize);
    } catch (error) {
      log(this.logger, 'warn', `[udp:${runtime.name}] unable to set receive buffer size`, error?.message || error);
    }
    try {
      if (Number.isInteger(cfg.sendBufferSize)) socket.setSendBufferSize(cfg.sendBufferSize);
    } catch (error) {
      log(this.logger, 'warn', `[udp:${runtime.name}] unable to set send buffer size`, error?.message || error);
    }
  }

  async startAll(options = {}) {
    const names = this.names().filter((name) => {
      const cfg = this.settings.servers[name];
      return cfg.enabled && (options.all === true || cfg.autoListen);
    });

    const results = await Promise.allSettled(names.map((name) => this.start(name)));
    const summary = { started: [], standby: [], failed: [] };
    for (let index = 0; index < results.length; index++) {
      const name = names[index];
      const result = results[index];
      if (result.status === 'rejected') summary.failed.push({ server: name, error: safeError(result.reason) });
      else if (this.runtimes.get(name)?.state === 'standby') summary.standby.push(name);
      else summary.started.push(name);
    }

    if (summary.failed.length && options.failFast !== false) {
      const error = new RawNodeUdpProviderError(
        UdpErrorCode.CONFIGURATION_INVALID,
        `Failed to start ${summary.failed.length} UDP server(s).`,
        { details: summary },
      );
      throw error;
    }
    return summary;
  }

  async _acquireLease(runtime) {
    const cluster = runtime.config.cluster;
    if (!cluster.enabled || cluster.mode !== 'redis-lease') {
      runtime.leaseState = cluster.enabled && cluster.mode === 'reuse-port' ? 'reuse-port' : 'disabled';
      return true;
    }

    if (runtime.lease?.held) return true;
    const redis = this._resolveRedis(cluster.redisBinding);
    if (!redis) {
      runtime.leaseState = 'unavailable';
      if (cluster.failOpen) {
        log(this.logger, 'warn', `[udp:${runtime.name}] Redis lease unavailable; cluster.failOpen=true permits binding.`);
        return true;
      }
      if (cluster.required) {
        throw new RawNodeUdpProviderError(
          UdpErrorCode.LEASE_NOT_OWNED,
          `[udp:${runtime.name}] Redis cluster lease requires binding [${cluster.redisBinding}].`,
        );
      }
      this._scheduleLeaseReacquire(runtime.name, cluster.reacquireMs);
      return false;
    }

    const addressKey = `${runtime.config.type}:${runtime.config.host}:${runtime.config.port}:${runtime.name}`;
    if (runtime.lease && !runtime.lease.held) {
      try { await runtime.lease.close(); } catch {}
    }

    const lease = new RedisLease(redis, {
      key: `${cluster.leasePrefix}${this.settings.environment}:${addressKey}`,
      ttlMs: cluster.leaseTtlMs,
    });
    runtime.lease = lease;

    let acquired;
    try {
      acquired = await lease.acquire();
    } catch (error) {
      runtime.leaseState = 'error';
      if (cluster.failOpen) {
        log(this.logger, 'warn', `[udp:${runtime.name}] Redis lease failed; cluster.failOpen=true permits binding.`, error?.message || error);
        return true;
      }
      throw error;
    }

    if (!acquired) {
      runtime.leaseState = 'standby';
      this._scheduleLeaseReacquire(runtime.name, cluster.reacquireMs);
      return false;
    }

    runtime.leaseState = 'held';
    this._metrics.markLease(runtime.name, 'acquired');
    lease.startAutoRenew({
      intervalMs: cluster.renewIntervalMs,
      onLost: (error) => this._handleLeaseLost(runtime.name, error),
    });
    return true;
  }

  _resolveRedis(preferred) {
    const candidates = Array.from(new Set([
      preferred,
      'redis',
      'redis.client',
      'cache.redis',
      'cache.redis.client',
    ].filter(Boolean)));
    for (const key of candidates) {
      const client = safeResolve(this.app, key, null);
      if (client && typeof client.set === 'function' && typeof client.eval === 'function') return client;
    }
    return null;
  }

    // <rawnode-udp-studio:lease-reacquire-fix>
  _scheduleLeaseReacquire(
    name,
    delayMs,
    { automatic = true } = {},
  ) {
    if (this._closing || this._reacquireTimers.has(name)) return;
    const timer = setTimeout(async () => {
      this._reacquireTimers.delete(name);
      if (this._closing) return;
      try {
        await this.start(name, { automatic });
      } catch (error) {
        log(this.logger, 'warn', `[udp:${name}] lease reacquisition failed`, error?.message || error);
        this._scheduleLeaseReacquire(name, delayMs, { automatic });
      }
    }, delayMs);
    timer.unref?.();
    this._reacquireTimers.set(name, timer);
  }
  // </rawnode-udp-studio:lease-reacquire-fix>

  async _handleLeaseLost(name, error) {
    if (this._closing) return;
    const runtime = this.runtimes.get(name);
    if (!runtime) return;
    runtime.leaseState = 'lost';
    runtime.lastError = safeError(error || new Error('Redis lease lost.'));
    this._metrics.markLease(name, 'lost');
    this._dispatch('udp:cluster:lease-lost', { server: name, error: safeError(error) }, true);
    const delay = runtime.config.cluster.reacquireMs;
    await this.close(name, { releaseLease: false, closeClients: false, reason: 'lease-lost' });
    this._scheduleLeaseReacquire(name, delay);
  }

  async restart(name = undefined, overrides = undefined) {
    const serverName = normalizeServerName(name || this.settings.default);
    await this.close(serverName, { closeClients: false, reason: 'restart' });
    return this.start(serverName, overrides);
  }

  async close(name = undefined, options = {}) {
    const serverName = normalizeServerName(name || this.settings.default);
    const runtime = this.runtimes.get(serverName);
    if (!runtime) return false;
    if (runtime.closePromise) return runtime.closePromise;

    runtime.closePromise = this._closeRuntime(runtime, options).finally(() => {
      runtime.closePromise = null;
    });
    return runtime.closePromise;
  }

  async _closeRuntime(runtime, options = {}) {
    const cfg = runtime.config;
    runtime.state = 'closing';
    this._dispatch('udp:server:closing', { server: runtime.name, reason: options.reason || 'close' }, cfg.events.enabled && cfg.events.lifecycle);

    const reacquire = this._reacquireTimers.get(runtime.name);
    if (reacquire) clearTimeout(reacquire);
    this._reacquireTimers.delete(runtime.name);

    if (options.closeClients !== false && cfg.lifecycle.closeClients) {
      await this._closeClientsFor(runtime.name);
    }

    try {
      await withTimeout(this._closeApp(runtime.app), cfg.lifecycle.shutdownTimeoutMs, `UDP server [${runtime.name}] shutdown`);
    } catch (error) {
      runtime.lastError = safeError(error);
      log(this.logger, 'warn', `[udp:${runtime.name}] close failed`, error?.message || error);
    }

    if (options.releaseLease !== false && runtime.lease) {
      try { await runtime.lease.close(); } catch (error) {
        log(this.logger, 'warn', `[udp:${runtime.name}] lease release failed`, error?.message || error);
      }
    }

    for (const dispose of runtime.disposers.splice(0)) {
      try { dispose(); } catch {}
    }

    runtime.state = 'closed';
    runtime.closedAt = Date.now();
    this._metrics.markClosed(runtime.name);
    this._history.set(runtime.name, this.serverSnapshot(runtime.name));
    this.runtimes.delete(runtime.name);
    this.instances.delete(runtime.name);
    this._meta.delete(runtime.app);

    this._dispatch('udp:server:closed', { server: runtime.name, reason: options.reason || 'close' }, cfg.events.enabled && cfg.events.lifecycle);
    return true;
  }

  async _closeApp(udp) {
    const address = udp?.server?.address?.();
    if (address) return udp.close();

    try { udp?.sessions?.destroy?.(); } catch {}
    try {
      const socket = udp?.server?.socket;
      if (socket && typeof socket.close === 'function') socket.close();
    } catch (error) {
      if (error?.code !== 'ERR_SOCKET_DGRAM_NOT_RUNNING') throw error;
    }
    return undefined;
  }

  async closeAll(options = {}) {
    if (this._closePromise) return this._closePromise;

    // closeAll() historically meant "close current sockets" and callers could
    // subsequently listen again. Only provider/manager teardown is terminal.
    const final = options.final === true || options.destroy === true;
    this._closing = true;
    this._closePromise = (async () => {
      for (const timer of this._reacquireTimers.values()) clearTimeout(timer);
      this._reacquireTimers.clear();
      const names = Array.from(this.runtimes.keys());
      const results = await Promise.allSettled(names.map((name) => this.close(name, options)));
      if (options.closeClients !== false) await this.closeClients();
      return {
        closed: names.filter((_, index) => results[index].status === 'fulfilled'),
        failed: names.flatMap((name, index) => results[index].status === 'rejected'
          ? [{ server: name, error: safeError(results[index].reason) }]
          : []),
        final,
      };
    })().finally(() => {
      this._closePromise = null;
      if (!final) this._closing = false;
    });
    return this._closePromise;
  }

  async teardown() {
    return this.closeAll({ final: true, reason: 'manager:teardown' });
  }

  createClient(options = {}) {
    const serverName = normalizeServerName(options.name || options.server || options.profile || this.settings.default);
    const serverCfg = this.resolveServerConfig(serverName);
    const merged = deepMerge(serverCfg.client, options);
    delete merged.name;
    delete merged.server;
    delete merged.profile;

    merged.host = nonEmptyString(merged.host, serverCfg.host);
    merged.port = parsePort(merged.port, serverCfg.port);
    merged.type = parseEnum(merged.type, SOCKET_TYPES, serverCfg.type);
    merged.peer = deepMerge(serverCfg.peer, isPlainObject(merged.peer) ? merged.peer : {});
    merged.codec = canonicalCodecOptions(merged.codec, serverCfg.codec);

    const client = patchRawNodeClient(new RawNodeClient(merged), merged);
    this._wireRawClientCompatibility(client);
    this._trackClient(client, { server: serverName, managed: false });

    if (parseBool(merged.autoConnect, false)) {
      try { client.connect(merged.host, merged.port); }
      catch (error) { this._onClientError(client, error); }
    }
    return client;
  }

  _wireRawClientCompatibility(client) {
    // Kept as a stable extension point for applications that decorate clients.
    return client;
  }

  createManagedClient(options = {}) {
    const serverName = normalizeServerName(options.name || options.server || options.profile || this.settings.default);
    const serverCfg = this.resolveServerConfig(serverName);
    const merged = deepMerge(serverCfg.client, options);
    delete merged.name;
    delete merged.server;
    delete merged.profile;
    merged.host = nonEmptyString(merged.host, serverCfg.host);
    merged.port = parsePort(merged.port, serverCfg.port);
    merged.peer = deepMerge(serverCfg.peer, isPlainObject(merged.peer) ? merged.peer : {});
    merged.codec = canonicalCodecOptions(merged.codec, serverCfg.codec);

    const client = new ManagedUdpClient(merged);
    this._trackClient(client, { server: serverName, managed: true });
    if (parseBool(merged.autoConnect, false)) void client.connect(merged.host, merged.port).catch((error) => this._onClientError(client, error));
    return client;
  }

  createRawClient(options = {}) {
    const serverName = normalizeServerName(options.name || options.server || this.settings.default);
    const serverCfg = this.resolveServerConfig(serverName);
    const client = new ReliableClient(options);
    this._trackClient(client, { server: serverName, managed: false, legacy: true });
    if (parseBool(options.autoConnect, false)) client.connect(parsePort(options.port, serverCfg.port), nonEmptyString(options.host, serverCfg.host));
    return client;
  }

  _trackClient(client, meta) {
    const record = { ...meta, createdAt: Date.now(), lastError: null };
    this.clients.set(client, record);
    this._metrics.markClient(meta.server, 'created');

    if (client && typeof client.on === 'function') {
      if (meta.managed) client.on('clientError', (error) => this._onClientError(client, error));
      else client.on('error', (error) => this._onClientError(client, error));
      const remove = () => {
        if (!this.clients.has(client)) return;
        this.clients.delete(client);
        this._metrics.markClient(meta.server, 'closed');
      };
      client.once?.('close', remove);
    }
    return client;
  }

  _onClientError(client, error) {
    const meta = this.clients.get(client);
    if (meta) meta.lastError = safeError(error);
    const server = meta?.server || this.settings.default;
    this._metrics.markError(server, 'client');
    this._dispatch('udp:client:error', { server, error: safeError(error) }, true);
    if (this.settings.observability?.logErrors !== false) log(this.logger, 'warn', `[udp:${server}] client error`, error?.message || error);
  }

  async _closeClientsFor(serverName) {
    const selected = [...this.clients.entries()].filter(([, meta]) => meta.server === serverName);
    for (const [client] of selected) this._closeClient(client);
  }

  _closeClient(client) {
    try {
      if (typeof client.close === 'function') client.close('provider-shutdown');
      else if (typeof client.disconnect === 'function') client.disconnect();
    } catch {}
    const meta = this.clients.get(client);
    if (meta) this._metrics.markClient(meta.server, 'closed');
    this.clients.delete(client);
  }

  async closeClients() {
    for (const client of [...this.clients.keys()]) this._closeClient(client);
  }

  async broadcast(name, path, data, reliable = true, options = {}) {
    const runtime = this._ensureRuntime(name);
    const peers = runtime.app?.sessions?.sessions;
    if (!peers) return { attempted: 0, accepted: 0, sent: 0, queued: 0, rejected: 0 };

    let attempted = 0;
    let accepted = 0;
    let sent = 0;
    let queued = 0;
    let rejected = 0;
    const filter = typeof options.filter === 'function' ? options.filter : null;
    const validatedOnly = options.validatedOnly ?? (runtime.config.handshake.mode !== 'off');

    for (const peer of peers.values()) {
      if (validatedOnly && !peer.validated) continue;
      if (filter && !filter(peer)) continue;
      attempted++;
      try {
        const beforeQueue = peer?.sendQueue?.length || 0;
        const ok = typeof runtime.app._sendObject === 'function'
          ? runtime.app._sendObject(peer, { p: path, d: data }, reliable !== false)
          : peer.send(runtime.app.codec.encode({ p: path, d: data }, { peer }), reliable !== false);
        const afterQueue = peer?.sendQueue?.length || 0;
        if (ok === true) {
          accepted++;
          sent++;
        } else if (afterQueue > beforeQueue) {
          accepted++;
          queued++;
        } else {
          rejected++;
        }
      } catch {
        rejected++;
      }
    }
    return { attempted, accepted, sent, queued, rejected };
  }

  sendTo(name, address, port, path, data, reliable = true) {
    const runtime = this._ensureRuntime(name);
    const peer = runtime.app?.sessions?.peek?.({ address, port });
    if (!peer) return false;
    if (typeof runtime.app._sendObject === 'function') return runtime.app._sendObject(peer, { p: path, d: data }, reliable !== false);
    const payload = runtime.app.codec.encode({ p: path, d: data }, { peer });
    return peer.send(payload, reliable !== false);
  }

  peers(name = undefined) {
    const runtime = this.runtimes.get(name || this.settings.default);
    return runtime?.app?.sessions?.sessions ? Array.from(runtime.app.sessions.sessions.values()) : [];
  }

  _ensureRuntime(name = undefined) {
    const serverName = normalizeServerName(name || this.settings.default);
    const runtime = this.runtimes.get(serverName);
    if (runtime) return runtime;
    this.get(serverName);
    return this.runtimes.get(serverName);
  }

  serverSnapshot(name = undefined) {
    const serverName = normalizeServerName(name || this.settings.default);
    const runtime = this.runtimes.get(serverName);
    if (!runtime) return this._history.get(serverName) || {
      name: serverName,
      state: 'not-created',
      configured: !!this.settings.servers[serverName],
      config: this.settings.servers[serverName] ? publicServerConfig(this.settings.servers[serverName]) : null,
    };

    return {
      name: runtime.name,
      state: runtime.state,
      address: runtime.address || runtime.app?.server?.address?.() || null,
      lease: runtime.leaseState,
      createdAt: runtime.createdAt,
      listeningAt: runtime.listeningAt,
      closedAt: runtime.closedAt,
      lastError: runtime.lastError,
      config: publicServerConfig(runtime.config),
      metrics: runtimeMetrics(runtime),
      routes: Array.from(runtime.app?.routes?.keys?.() || []),
    };
  }

  async health(name = undefined, options = {}) {
    if (name) return this._serverHealth(name, options);
    const servers = {};
    let ok = true;

    const names = Array.from(new Set([...this.names(), ...this.runtimes.keys()]));
    for (const serverName of names) {
      const health = await this._serverHealth(serverName, options);
      servers[serverName] = health;
      const cfg = this.settings.servers[serverName] || this.runtimes.get(serverName)?.config;
      if (!health.ok && cfg?.required) ok = false;
    }

    return {
      ok: this.settings.enabled ? ok : true,
      enabled: this.settings.enabled,
      profile: this.settings.profile,
      environment: this.settings.environment,
      servers,
      clients: this.clients.size,
      warnings: this.settings.warnings,
    };
  }

  async _serverHealth(name, options = {}) {
    const serverName = normalizeServerName(name);
    const runtime = this.runtimes.get(serverName);
    const cfg = this.settings.servers[serverName] || runtime?.config;
    if (!cfg) return { ok: false, server: serverName, error: 'not_configured' };

    if (!cfg.enabled) return { ok: true, server: serverName, enabled: false, state: 'disabled', ready: true };
    if (!runtime) {
      const expected = cfg.autoListen || options.requireListening === true;
      return {
        ok: !expected,
        ready: !expected,
        server: serverName,
        enabled: true,
        state: 'not-created',
        expectedListening: expected,
      };
    }

    const address = runtime.app?.server?.address?.() || runtime.address;
    const clusterStandby = runtime.state === 'standby' && cfg.cluster.enabled && cfg.cluster.mode === 'redis-lease';
    const expectedListening = cfg.autoListen || options.requireListening === true;
    const ready = clusterStandby || !expectedListening || runtime.state === 'listening';
    const healthyState = !['failed'].includes(runtime.state);

    return {
      ok: healthyState && ready,
      ready,
      server: serverName,
      enabled: true,
      required: cfg.required,
      state: runtime.state,
      address,
      expectedListening,
      clusterStandby,
      lease: runtime.leaseState,
      lastError: runtime.lastError,
      uptimeMs: runtime.listeningAt ? Date.now() - runtime.listeningAt : 0,
      metrics: runtimeMetrics(runtime),
    };
  }

  async ready(name = undefined, options = {}) {
    const health = await this.health(name, { ...options, requireListening: options.requireListening ?? true });
    return name ? { ...health, ok: health.ready === true } : {
      ...health,
      ok: Object.values(health.servers || {}).every((entry) => !entry.required || entry.ready === true),
    };
  }

  metrics() {
    return this._metrics.snapshot(this);
  }

  prometheus() {
    return this._metrics.prometheus(this);
  }

  diagnostics() {
    const checks = [];
    for (const [name, cfg] of Object.entries(this.settings.servers)) {
      checks.push(...diagnosticChecks(name, cfg, this.runtimes.get(name)));
    }
    return {
      provider: 'RawNode UDP',
      version: PROVIDER_VERSION,
      environment: this.settings.environment,
      profile: this.settings.profile,
      enabled: this.settings.enabled,
      defaultServer: this.settings.default,
      configuredServers: this.names(),
      runtimeServers: Array.from(this.runtimes.keys()),
      clients: this.clients.size,
      checks,
      warnings: this.settings.warnings,
      config: publicSettings(this.settings),
      module: {
        packetTypes: { ...PACKET_TYPES },
        enterpriseProfiles: ['compat', 'production', 'strict'],
        capabilities: [
          'named-servers', 'reliable-delivery', 'fragmentation', 'cookie-handshake',
          'frame-codec', 'aead', 'compression', 'health', 'metrics', 'redis-lease',
          'managed-client', 'graceful-shutdown',
        ],
      },
    };
  }

  doctor() {
    return new UdpDoctorCommand(this);
  }

  async inspect(options = {}) {
    const server = options.server || options.name;
    return {
      health: await this.health(server, options),
      readiness: await this.ready(server, options),
      metrics: this.metrics(),
      diagnostics: this.diagnostics(),
    };
  }
}

function publicServerConfig(config) {
  return redact(config);
}

function peerSummary(peer) {
  if (!peer) return null;
  return {
    address: peer.address,
    port: peer.port,
    validated: !!peer.validated,
    pending: peer.pending?.size || 0,
    queued: peer.sendQueue?.length || 0,
    rttMs: peer.srtt || 0,
    rtoMs: peer.rto || 0,
    lastSeen: peer.lastSeen || null,
  };
}

function rinfoSummary(rinfo) {
  if (!rinfo) return null;
  return {
    address: rinfo.address,
    port: rinfo.port,
    family: rinfo.family,
    size: rinfo.size,
  };
}

function diagnosticChecks(name, cfg, runtime) {
  const checks = [];
  const add = (id, ok, severity, message, details = undefined) => checks.push({ id, server: name, ok, severity, message, details });

  add('enabled', cfg.enabled, cfg.required ? 'error' : 'info', cfg.enabled ? 'Server is enabled.' : 'Server is disabled.');
  add('handshake', cfg.handshake.mode !== 'off', cfg.profile === 'compat' ? 'warning' : 'error', `Handshake mode is ${cfg.handshake.mode}.`);
  add('handshake-secret', !!cfg.handshake.secret && String(cfg.handshake.secret).length >= 16, cfg.profile === 'compat' ? 'warning' : 'error', 'Handshake secret is configured with sufficient minimum length.');
  add('placeholder-secret', !PLACEHOLDER_RE.test(String(cfg.handshake.secret || '').trim()), cfg.profile === 'compat' ? 'warning' : 'error', 'Handshake secret is not a known placeholder.');
  add('codec', cfg.codec.mode !== 'json' || !cfg.codec.encryption.required, 'error', `Codec mode is ${cfg.codec.mode}.`);
  add('payload-capture', !cfg.observability.capturePayloads && !cfg.events.includePayloads, 'warning', 'Payload capture is disabled.');
  add('packet-sizing', cfg.peer.maxChunkSize + 11 <= cfg.maxPacketSize, 'warning', 'Chunk size fits within the configured packet size.');
  add('runtime', !runtime || runtime.state !== 'failed', 'error', runtime ? `Runtime state is ${runtime.state}.` : 'Runtime has not been created.');
  if (cfg.autoListen) add('listening', runtime?.state === 'listening' || runtime?.state === 'standby', cfg.required ? 'error' : 'warning', 'Auto-listen server is listening or a valid Redis-lease standby.');
  if (cfg.cluster.enabled && cfg.cluster.mode === 'redis-lease') add('lease', !runtime || ['held', 'standby', 'pending'].includes(runtime.leaseState), 'error', `Redis lease state is ${runtime?.leaseState || 'not-created'}.`);

  return checks;
}

/* -------------------------------------------------------------------------- */
/* Console commands                                                           */
/* -------------------------------------------------------------------------- */

export class UdpDoctorCommand {
  constructor(manager) {
    this.manager = manager;
    this.signature = 'udp:doctor {server?} {--json}';
    this.description = 'Inspect RawNode UDP configuration, security, sockets, sessions, metrics, and cluster ownership.';
  }

  async handle(args = {}, output = null) {
    const server = args.server || args[0] || null;
    const result = await this.manager.inspect({ server, requireListening: false });
    writeOutput(output, result);
    return result.health.ok ? 0 : 1;
  }
}

export class UdpStatsCommand {
  constructor(manager) {
    this.manager = manager;
    this.signature = 'udp:stats {server?} {--prometheus}';
    this.description = 'Print RawNode UDP live transport, router, session, and client metrics.';
  }

  async handle(args = {}, output = null) {
    if (args.prometheus || args['--prometheus']) {
      writeOutput(output, this.manager.prometheus());
      return 0;
    }
    const server = args.server || args[0] || null;
    writeOutput(output, server ? this.manager.serverSnapshot(server) : this.manager.metrics());
    return 0;
  }
}

/* -------------------------------------------------------------------------- */
/* Service provider                                                           */
/* -------------------------------------------------------------------------- */

export class UdpServiceProvider extends TransportProviderBase {
  static dependencies = ['app'];
  static priority = 10;

  // Registration is eager, while sockets and clients remain lazy. This lets the
  // normal provider boot lifecycle honor UDP_AUTO_LISTEN without opening a socket
  // merely because the provider was registered.
  static deferred = false;

  static provides = [
    'udp',
    'udp.app',
    'udp.router',
    'udp.manager',
    'udp.server',
    'udp.named',
    'udp.listen',
    'udp.start',
    'udp.startAll',
    'udp.restart',
    'udp.close',
    'udp.closeAll',
    'udp.route',
    'udp.message',
    'udp.lifecycle',
    'udp.broadcast',
    'udp.sendTo',
    'udp.peers',
    'udp.client',
    'udp.managedClient',
    'udp.rawClient',
    'udp.closeClients',
    'udp.health',
    'udp.ready',
    'udp.inspect',
    'udp.metrics',
    'udp.prometheus',
    'udp.diagnostics',
    'udp.doctor',
    'udp.options',
    'udp.config',
    'udp.settings',
    'udp.primitives',
    'command.udp.doctor',
    'command.udp.stats',
  ];

  constructor(app) {
    super(app, { transport: 'udp' });
    this._settings = null;
    this._manager = null;
    this._shutdownPromise = null;
  }

  register() {
    const config = this.app.resolve('config');
    const settings = normalizeUdpSettings(config);
    const logger = resolveLogger(this.app);
    const manager = new UdpManager(this.app, settings, logger);

    this._settings = settings;
    this._manager = manager;

    this._bindCore(manager, settings);
    this._bindPrimitives();
    this._bindCommands(manager, settings);
    this._bindApplicationHelpers(manager);
    this._tagServices(settings);

    // <rawnode-udp-studio:register>
    this.udpStudio = installUdpStudio(
      this.app,
      {
        provider: this,
        manager: this._manager,
        runtimeSettings: this._settings,
      },
    );
    // </rawnode-udp-studio:register>
  }

  _bindCore(manager, settings) {
    const app = this.app;

    app.singleton('udp.manager', () => manager);
    app.singleton('udp', () => manager.get());
    bindAlias(app, 'udp.app', 'udp');
    bindAlias(app, 'udp.router', 'udp');

    // Preserve the historical low-level default-server binding.
    app.singleton('udp.server', () => manager.get().server);
    app.singleton('udp.named', () => (name, overrides) => manager.get(name, overrides));

    app.singleton('udp.listen', () => (port, host, name) => manager.listen(port, host, name));
    app.singleton('udp.start', () => (name, overrides) => manager.start(name, overrides));
    app.singleton('udp.startAll', () => (options = {}) => manager.startAll(options));
    app.singleton('udp.restart', () => (name, overrides) => manager.restart(name, overrides));
    app.singleton('udp.close', () => (name, options = {}) => manager.close(name, options));
    app.singleton('udp.closeAll', () => (options = {}) => manager.closeAll(options));

    // Fluent message/lifecycle APIs. The route helper accepts the natural
    // (path, handler, server?) order while UdpManager.route() retains its
    // explicit (server, path, handler) method.
    app.singleton('udp.route', () => (path, handler, server = settings.default) => manager.message(server, path, handler));
    app.singleton('udp.message', () => (path, handler, server = settings.default) => manager.message(server, path, handler));
    app.singleton('udp.lifecycle', () => (eventName, listener, server = settings.default) => manager.onLifecycle(server, eventName, listener));
    app.singleton('udp.broadcast', () => (path, data, reliable = true, server = settings.default, options = {}) =>
      manager.broadcast(server, path, data, reliable, options));
    app.singleton('udp.sendTo', () => (address, port, path, data, reliable = true, server = settings.default) =>
      manager.sendTo(server, address, port, path, data, reliable));
    app.singleton('udp.peers', () => (server = settings.default) => manager.peers(server));

    // Client factories. udp.client remains the existing RawNodeClient factory.
    app.singleton('udp.client', () => (options = {}) => manager.createClient(options));
    app.singleton('udp.managedClient', () => (options = {}) => manager.createManagedClient(options));
    app.singleton('udp.rawClient', () => (options = {}) => manager.createRawClient(options));
    app.singleton('udp.closeClients', () => () => manager.closeClients());

    app.singleton('udp.health', () => (name, options = {}) => manager.health(name, options));
    app.singleton('udp.ready', () => (name, options = {}) => manager.ready(name, options));
    app.singleton('udp.inspect', () => (options = {}) => manager.inspect(options));
    app.singleton('udp.metrics', () => () => manager.metrics());
    app.singleton('udp.prometheus', () => () => manager.prometheus());
    app.singleton('udp.diagnostics', () => () => manager.diagnostics());
    app.singleton('udp.doctor', () => manager.doctor());

    // Backward-compatible introspection bindings.
    app.singleton('udp.options', () => (name, overrides) => manager.resolveAppOptions(name, overrides));
    app.singleton('udp.config', () => manager.config());
    app.singleton('udp.settings', () => manager.publicConfig());
  }

  _bindPrimitives() {
    const app = this.app;
    const primitives = Object.freeze({
      UdpApp,
      RawNodeClient,
      ManagedUdpClient,
      ReliableClient,
      RawNodeServer,
      Peer,
      PACKET_TYPES,
      createCodec,
      deriveSessionSalt,
      BoundedAdmissionController,
      normalizeEnterpriseOptions,
      getEnterpriseProfile,
      UdpEnterpriseError,
      RawNodeUdpProviderError,
      UdpErrorCode,
      MemoryBudget,
      MetricRegistry,
      PreconnectOutbox,
      RedisLease,
      BoundedRingQueue,
      SafeMessageBus,
    });

    app.singleton('udp.primitives', () => primitives);
    app.singleton('UdpApp', () => UdpApp);
    app.singleton('RawNodeClient', () => RawNodeClient);
    app.singleton('ManagedUdpClient', () => ManagedUdpClient);
    app.singleton('ReliableUdpClient', () => ReliableClient);
    app.singleton('RawNodeUdpServer', () => RawNodeServer);
    app.singleton('UdpPeer', () => Peer);
    app.singleton('UdpPacketTypes', () => PACKET_TYPES);
    app.singleton('UdpEnterpriseError', () => UdpEnterpriseError);
    app.singleton('RawNodeUdpProviderError', () => RawNodeUdpProviderError);
    app.singleton('UdpErrorCode', () => UdpErrorCode);
    app.singleton('UdpMemoryBudget', () => MemoryBudget);
    app.singleton('UdpMetricRegistry', () => MetricRegistry);
    app.singleton('UdpPreconnectOutbox', () => PreconnectOutbox);
    app.singleton('UdpRedisLease', () => RedisLease);
    app.singleton('UdpBoundedRingQueue', () => BoundedRingQueue);
    app.singleton('UdpSafeMessageBus', () => SafeMessageBus);
    app.singleton('UdpAdmissionController', () => BoundedAdmissionController);
  }

  _bindCommands(manager, settings) {
    if (!settings.diagnostics.enabled || !settings.diagnostics.registerCommands) return;

    this.app.singleton('command.udp.doctor', () => new UdpDoctorCommand(manager));
    this.app.singleton('command.udp.stats', () => new UdpStatsCommand(manager));
    bindAlias(this.app, 'udp:doctor', 'command.udp.doctor');
    bindAlias(this.app, 'udp:stats', 'command.udp.stats');
    tagBinding(this.app, 'command.udp.doctor', COMMAND_TAG, 'command', 'udp.command');
    tagBinding(this.app, 'command.udp.stats', COMMAND_TAG, 'command', 'udp.command');
  }

  _bindApplicationHelpers(manager) {
    const app = this.app;

    if (typeof app.udp !== 'function') app.udp = (name, overrides) => manager.get(name, overrides);
    if (typeof app.udpServer !== 'function') app.udpServer = (name) => manager.get(name).server;
    if (typeof app.udpClient !== 'function') app.udpClient = (options = {}) => manager.createClient(options);
    if (typeof app.managedUdpClient !== 'function') app.managedUdpClient = (options = {}) => manager.createManagedClient(options);
    if (typeof app.udpRoute !== 'function') app.udpRoute = (path, handler, server) => manager.message(server, path, handler);
    if (typeof app.udpBroadcast !== 'function') app.udpBroadcast = (path, data, reliable = true, server, options = {}) =>
      manager.broadcast(server, path, data, reliable, options);
    if (typeof app.udpHealth !== 'function') app.udpHealth = (name, options = {}) => manager.health(name, options);
    if (typeof app.udpReady !== 'function') app.udpReady = (name, options = {}) => manager.ready(name, options);
  }

  _tagServices(settings) {
    const common = ['udp', 'transport', 'rawnode'];
    for (const key of ['udp', 'udp.manager', 'udp.server']) tagBinding(this.app, key, ...common);
    for (const key of ['udp.health', 'udp.ready']) tagBinding(this.app, key, 'udp', 'health', 'observability');
    for (const key of ['udp.metrics', 'udp.prometheus', 'udp.diagnostics']) tagBinding(this.app, key, 'udp', 'observability');
    tagBinding(this.app, 'udp.client', 'udp', 'client', 'factory');
    tagBinding(this.app, 'udp.managedClient', 'udp', 'client', 'factory', 'enterprise');
    if (settings.cluster.enabled) tagBinding(this.app, 'udp.manager', 'cluster');
  }

  async boot(context = {}) {
    // <rawnode-udp-studio:boot>
    await this.udpStudio?.boot?.({
      ...context,
      startTransports: false,
      startBackground: false,
      allowRuntimeInstantiation: false,
    });
    // </rawnode-udp-studio:boot>

    const manager = this._manager;
    const settings = this._settings;
    const logger = resolveLogger(this.app);
    const events = safeResolve(this.app, 'events', null);

    const transportAutoStart = context.startTransports ?? allowsTransportAutoStart(this.app);
    const backgroundAutoStart = context.startBackground ?? allowsBackgroundAutoStart(this.app);
    if (backgroundAutoStart) this.onShutdown(() => this._closeAllOnce('app:shutdown'));

    safeDispatch(events, 'udp:provider:booting', {
      enabled: settings.enabled,
      profile: settings.profile,
      defaultServer: settings.default,
      servers: manager.names(),
    });

    if (!settings.enabled) {
      //if (settings.bootSummary) log(logger, 'info', '[UdpServiceProvider] disabled by UDP_ENABLED=false.');
      safeDispatch(events, 'udp:provider:disabled', { profile: settings.profile });
      return;
    }

    try {
      let startSummary = { started: [], standby: [], failed: [] };

      // <rawnode-udp-studio:eager-guard>
      if (transportAutoStart && settings.eager && !settings.autoListen) {
        manager.get(settings.default);
      }
      // </rawnode-udp-studio:eager-guard>
      if (transportAutoStart && (settings.autoListen || manager.names().some((name) => settings.servers[name].autoListen))) {
        startSummary = await manager.startAll({ failFast: settings.failFast, automatic: true });
      }

      let health = null;
      if (settings.healthCheckOnBoot) {
        health = await withTimeout(
          manager.health(undefined, { requireListening: settings.autoListen }),
          settings.healthTimeoutMs,
          'UDP provider health check',
        );
        if (!health.ok && settings.failFast) {
          throw new RawNodeUdpProviderError(
            UdpErrorCode.CONFIGURATION_INVALID,
            'UDP health check failed during provider boot.',
            { details: health },
          );
        }
      }

      if (settings.bootSummary) {
        const configured = manager.names().map((name) => {
          const cfg = settings.servers[name];
          const runtime = manager.runtime(name);
          return `${name}=${runtime?.state || (cfg.autoListen ? 'not-started' : 'lazy')}@${cfg.host}:${cfg.port}/${cfg.type}`;
        }).join(', ');
        // log(
        //   logger,
        //   'info',
        //   `[UdpServiceProvider] profile=${settings.profile}, enabled=${settings.enabled}, ` +
        //     `autoListen=${settings.autoListen}, servers=[${configured}]`,
        // );
        for (const warning of settings.warnings) log(logger, 'warn', `[UdpServiceProvider] ${warning}`);
      }

      safeDispatch(events, 'udp:provider:ready', {
        profile: settings.profile,
        defaultServer: settings.default,
        start: startSummary,
        health,
      });
    } catch (error) {
      log(logger, 'error', '[UdpServiceProvider] boot failed:', error);
      safeDispatch(events, 'udp:provider:failed', { error: safeError(error) });
      if (settings.failFast) throw error;
    }
  }

  async teardown() {
    // <rawnode-udp-studio:close>
    await this.udpStudio?.close?.();
    // </rawnode-udp-studio:close>

    await this._closeAllOnce('provider:teardown');
  }

  async _closeAllOnce(reason) {
    if (this._shutdownPromise) return this._shutdownPromise;
    if (!this._manager) return undefined;

    const logger = resolveLogger(this.app);
    const events = safeResolve(this.app, 'events', null);
    safeDispatch(events, 'udp:provider:tearing-down', { reason });

    this._shutdownPromise = this._manager.closeAll({ reason, final: true }).catch((error) => {
      log(logger, 'warn', '[UdpServiceProvider] closeAll failed during shutdown:', error?.message || error);
      safeDispatch(events, 'udp:provider:teardown-failed', { reason, error: safeError(error) });
      return { closed: [], failed: [{ error: safeError(error) }] };
    });

    const result = await this._shutdownPromise;
    safeDispatch(events, 'udp:provider:torn-down', { reason, result });
    return result;
  }
}

export default UdpServiceProvider;

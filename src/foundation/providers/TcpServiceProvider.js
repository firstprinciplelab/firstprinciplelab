'use strict';

// src/foundation/providers/TcpServiceProvider.js
// RawNode TCP framework integration: named transports, strict configuration,
// lazy resource ownership, readiness, diagnostics, lifecycle events, and
// complete backward compatibility with the historical provider bindings.

import * as RawNodeTcp from '#tcp';
import RawNodeServer, {
  SecureRawNodeServer,
  HybridServer,
  SecureHybridServer,
  SocketSkin,
  ExpressSkin,
  TcpClient,
  SecureTcpClient,
  RpcClient,
  TcpManager,
  Tcp,
  EventBridge,
  TcpConfiguration,
  normalizeTcpOptions,
  validateTcpOptions,
  redactTcpConfig,
  TcpHealth,
  TcpDiagnostics,
  TcpFlightRecorder,
  MetricsRegistry,
  formatPrometheus,
  RequestScope,
  AdmissionController,
  ConnectionRegistry,
  MemoryBudget,
  IngressController,
  WriteQueue,
  HandshakeAuthenticator,
  Authorizer,
  RoomPolicy,
  RateLimiter,
  TlsPolicy,
  SensitiveDataRedactor,
  TcpError,
  TcpConfigurationError,
  TcpStateError,
  TcpAdmissionError,
  TcpProtocolError,
  TcpCapacityError,
  TcpTimeoutError,
  TcpAuthenticationError,
  TcpAuthorizationError,
  TcpClusterError,
  TcpDeliveryError,
  startCluster,
} from '#tcp';

import {
  TcpDoctorCommand,
  TcpRoutesCommand,
  TcpEventsCommand,
  TcpConnectionsCommand,
  TcpBenchCommand,
  TcpProtocolCommand,
  MakeTcpControllerCommand,
  MakeTcpHandlerCommand,
  MakeTcpMiddlewareCommand,
  MakeTcpPolicyCommand,
} from '#tcp/console/commands.js';

import {
  TransportProviderBase,
  isPlainObject,
  deepGet,
  makeEnvGet,
  safeResolve as safeResolveBase,
  resolveLogger as resolveLoggerBase,
} from './TransportProviderBase.js';

import {
  allowsBackgroundAutoStart,
  allowsTransportAutoStart,
  assertTransportStartAllowed,
} from '../lifecycle/InvocationContext.js';

import { installTcpStudio } from '../../tcp/studio/index.js';
const PROVIDER_VERSION = 2;
const COMMAND_TAG = 'console.command';
const envGet = makeEnvGet('TCP');

const TRUE = new Set(['1', 'true', 't', 'yes', 'y', 'on', 'enable', 'enabled']);
const FALSE = new Set(['0', 'false', 'f', 'no', 'n', 'off', 'disable', 'disabled']);
const CONNECTION_TYPES = new Set(['server', 'secure', 'tls', 'hybrid', 'secure-hybrid', 'client', 'rpc-client']);
const SKIN_TYPES = new Set(['socket', 'io', 'express', 'rpc']);
const OVERFLOW_POLICIES = new Set(['disconnect', 'drop-newest', 'drop-oldest']);
const VIOLATION_POLICIES = new Set(['disconnect', 'drop']);
const HANDLER_MODES = new Set(['serial', 'parallel']);
const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const SERVER_OPTION_KEYS = Object.freeze([
  'host', 'port', 'backlog', 'pauseOnConnect', 'allowHalfOpen', 'noDelay',
  'keepAlive', 'keepAliveInitialDelay', 'socketTimeoutMs', 'maxConnections',
  'maxConnectionsPerIP', 'maxNewConnectionsPerIPPerWindow',
  'newConnectionWindowMs', 'maxRateLimitEntries', 'rateLimitEntryTtlMs',
  'admissionTimeoutMs', 'drainTimeoutMs', 'forceCloseTimeoutMs',
  'unrefTimers', 'allowConnection', 'scopeFactory', 'logger',
]);
const PROVIDER_KEYS = new Set([
  'enabled', 'required', 'environment', 'profile', 'default', 'connection',
  'autoStart', 'autostart', 'eager', 'eagerPrepare', 'failFast', 'bootSummary',
  'strictConfig', 'healthCheckOnBoot', 'healthTimeoutMs', 'readiness',
  'lifecycle', 'events', 'eventBridge', 'diagnostics', 'commands', 'defaults',
  'connections', 'servers', 'clients',
]);
const SENSITIVE_CONFIG_KEY_RE = /(?:^|[_-])(?:secret|password|passwd|passphrase|token|private[_-]?key|tls[_-]?key|key|cert|certificate|pfx|ca|authorization|cookie|credential)(?:$|[_-])/i;
const PLACEHOLDER_RE = /(?:change[_-]?me|replace[_-]?me|example|placeholder|your[_-]?|todo|dummy|insecure|default[_-]?secret)/i;

/* -------------------------------------------------------------------------- */
/* Small, side-effect-free utilities                                           */
/* -------------------------------------------------------------------------- */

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

function toNumber(value, fallback = undefined) {
  if (value === undefined || value === null || value === '') return fallback;
  const number = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function parseInteger(value, fallback, options = {}) {
  const number = toNumber(value, fallback);
  if (!Number.isFinite(number)) return fallback;
  const integer = Math.trunc(number);
  const min = options.min ?? Number.MIN_SAFE_INTEGER;
  const max = options.max ?? Number.MAX_SAFE_INTEGER;
  return integer < min || integer > max ? fallback : integer;
}

function parseBytes(value, fallback, options = {}) {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value === 'number' && Number.isFinite(value)) {
    const result = Math.trunc(value);
    return result >= (options.min ?? 0) ? result : fallback;
  }

  const raw = String(value).trim().toLowerCase().replaceAll('_', '');
  if (/^\d+$/.test(raw)) {
    const result = Number(raw);
    return result >= (options.min ?? 0) ? result : fallback;
  }

  const match = raw.match(/^(\d+(?:\.\d+)?)\s*(b|kb|kib|k|mb|mib|m|gb|gib|g)$/i);
  if (!match) return fallback;

  const amount = Number(match[1]);
  const unit = match[2].toLowerCase();
  const multipliers = {
    b: 1,
    kb: 1024,
    kib: 1024,
    k: 1024,
    mb: 1024 ** 2,
    mib: 1024 ** 2,
    m: 1024 ** 2,
    gb: 1024 ** 3,
    gib: 1024 ** 3,
    g: 1024 ** 3,
  };
  const result = Math.floor(amount * multipliers[unit]);
  return Number.isFinite(result) && result >= (options.min ?? 0) ? result : fallback;
}

function parseDurationMs(value, fallback, options = {}) {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value === 'number' && Number.isFinite(value)) {
    const result = Math.trunc(value);
    return result >= (options.min ?? 0) ? result : fallback;
  }

  const raw = String(value).trim().toLowerCase().replaceAll('_', '');
  if (/^\d+$/.test(raw)) {
    const result = Number(raw);
    return result >= (options.min ?? 0) ? result : fallback;
  }

  const match = raw.match(/^(\d+(?:\.\d+)?)\s*(ms|s|m|h)$/i);
  if (!match) return fallback;
  const amount = Number(match[1]);
  const multipliers = { ms: 1, s: 1000, m: 60_000, h: 3_600_000 };
  const result = Math.floor(amount * multipliers[match[2].toLowerCase()]);
  return Number.isFinite(result) && result >= (options.min ?? 0) ? result : fallback;
}

function parseList(value, fallback = []) {
  if (Array.isArray(value)) return value.map((entry) => String(entry).trim()).filter(Boolean);
  if (typeof value !== 'string') return fallback;
  const parsed = value.split(',').map((entry) => entry.trim()).filter(Boolean);
  return parsed.length ? parsed : fallback;
}


function parseEnum(value, allowed, fallback) {
  const normalized = String(value ?? fallback).trim().toLowerCase();
  return allowed.has(normalized) ? normalized : fallback;
}

function cloneValue(value, seen = new WeakMap()) {
  if (value === null || typeof value !== 'object') return value;
  if (Buffer.isBuffer(value)) return Buffer.from(value);
  if (value instanceof Uint8Array) return new Uint8Array(value);
  if (value instanceof RegExp) return new RegExp(value.source, value.flags);
  if (seen.has(value)) return seen.get(value);
  if (Array.isArray(value)) {
    const output = [];
    seen.set(value, output);
    for (const entry of value) output.push(cloneValue(entry, seen));
    return output;
  }
  if (!isPlainObject(value)) return value;
  const output = {};
  seen.set(value, output);
  for (const [key, entry] of Object.entries(value)) {
    if (!BLOCKED_KEYS.has(key)) output[key] = cloneValue(entry, seen);
  }
  return output;
}

function redactProviderConfig(value, seen = new WeakMap()) {
  if (typeof value === 'function') return `[Function ${value.name || 'anonymous'}]`;
  if (typeof value === 'bigint') return value.toString();
  if (typeof value === 'symbol') return value.description ? `[Symbol ${value.description}]` : '[Symbol]';
  if (value === null || typeof value !== 'object') return value;
  if (Buffer.isBuffer(value)) return `[Buffer ${value.length} bytes]`;
  if (value instanceof Uint8Array) return `[Uint8Array ${value.byteLength} bytes]`;
  if (value instanceof Date) return value.toISOString();
  if (value instanceof Error) return safeError(value);
  if (seen.has(value)) return '[Circular]';

  const output = Array.isArray(value) ? [] : {};
  seen.set(value, output);
  if (Array.isArray(value)) {
    for (const entry of value) output.push(redactProviderConfig(entry, seen));
  } else {
    for (const [key, entry] of Object.entries(value)) {
      if (BLOCKED_KEYS.has(key)) continue;
      output[key] = SENSITIVE_CONFIG_KEY_RE.test(key)
        ? '[REDACTED]'
        : redactProviderConfig(entry, seen);
    }
  }
  return output;
}

function sanitizeDiagnosticValue(value, seen = new WeakMap()) {
  if (typeof value === 'function') return `[Function ${value.name || 'anonymous'}]`;
  if (typeof value === 'bigint') return value.toString();
  if (typeof value === 'symbol') return value.description ? `[Symbol ${value.description}]` : '[Symbol]';
  if (value === null || typeof value !== 'object') return value;
  if (Buffer.isBuffer(value)) return `[Buffer ${value.length} bytes]`;
  if (value instanceof Uint8Array) return `[Uint8Array ${value.byteLength} bytes]`;
  if (value instanceof Date) return value.toISOString();
  if (value instanceof Error) return safeError(value);
  if (seen.has(value)) return '[Circular]';

  const output = Array.isArray(value) ? [] : {};
  seen.set(value, output);
  if (Array.isArray(value)) {
    for (const entry of value) output.push(sanitizeDiagnosticValue(entry, seen));
  } else {
    for (const [key, entry] of Object.entries(value)) {
      if (!BLOCKED_KEYS.has(key)) output[key] = sanitizeDiagnosticValue(entry, seen);
    }
  }
  return output;
}

function deepMerge(left, right) {
  if (!isPlainObject(right)) return right === undefined ? cloneValue(left) : cloneValue(right);
  const output = isPlainObject(left) ? cloneValue(left) : {};
  for (const [key, value] of Object.entries(right)) {
    if (BLOCKED_KEYS.has(key) || value === undefined) continue;
    output[key] = isPlainObject(value) && isPlainObject(output[key])
      ? deepMerge(output[key], value)
      : cloneValue(value);
  }
  return output;
}

function deepFreeze(value, seen = new WeakSet()) {
  if (value === null || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const child of Object.values(value)) deepFreeze(child, seen);
  return Object.freeze(value);
}

function omitKeys(value, keys) {
  const output = {};
  for (const [key, entry] of Object.entries(value || {})) {
    if (!keys.has(key) && !BLOCKED_KEYS.has(key)) output[key] = cloneValue(entry);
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

function rootTcpConfig(config) {
  const candidates = [
    configGet(config, 'tcp', undefined),
    configGet(config, 'services.tcp', undefined),
    configGet(config, 'app.tcp', undefined),
  ];
  for (const candidate of candidates) if (isPlainObject(candidate)) return candidate;
  return {};
}

function appEnvironment(config) {
  return String(firstDefined(
    process.env.APP_ENV,
    process.env.NODE_ENV,
    configGet(config, 'app.env', undefined),
    'development',
  )).trim().toLowerCase();
}

function normalizeConnectionName(value, fallback = 'default') {
  const name = String(value || fallback).trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$/.test(name)) {
    throw new RawNodeTcpProviderError(
      `Invalid TCP connection name: ${name}`,
      { code: 'TCP_PROVIDER_CONNECTION_NAME_INVALID', meta: { name } },
    );
  }
  return name;
}

function envValue(connectionName, key, fallback = undefined) {
  const direct = envGet(connectionName || 'default', key, undefined);
  if (direct !== undefined) return direct;
  if (connectionName && connectionName !== 'default') return envGet('default', key, fallback);
  return fallback;
}

function safeResolve(target, key, fallback = null) {
  const value = safeResolveBase(target, key);
  return value === null || value === undefined ? fallback : value;
}

function resolveLogger(target) {
  return resolveLoggerBase(target, console) || console;
}

function log(logger, level, ...args) {
  const method = logger?.[level] || logger?.log || console.log;
  try { method.call(logger, ...args); } catch { console.log(...args); }
}

function safeError(error) {
  if (!error) return null;
  if (typeof error.toJSON === 'function') {
    try { return error.toJSON(); } catch {}
  }
  return {
    name: error.name || 'Error',
    code: error.code || undefined,
    message: error.message || String(error),
    phase: error.phase || undefined,
    retryable: error.retryable === true,
    delivery: error.delivery || undefined,
  };
}

function safeDispatchArgs(events, eventName, ...args) {
  if (!events) return;
  try {
    const result = typeof events.dispatch === 'function'
      ? events.dispatch(eventName, ...args)
      : events.emit?.(eventName, ...args);
    if (result && typeof result.then === 'function') result.catch(() => {});
  } catch {
    // Application listeners must never break transport lifecycle ownership.
  }
}

function safeDispatch(events, eventName, payload) {
  safeDispatchArgs(events, eventName, payload);
}

function withTimeout(work, timeoutMs, label, options = {}) {
  const duration = parseDurationMs(timeoutMs, 0, { min: 0 });
  if (!duration) return Promise.resolve(work);

  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      reject(new TcpTimeoutError(`${label} timed out after ${duration}ms`, {
        code: options.code || 'TCP_PROVIDER_TIMEOUT',
        phase: options.phase || 'provider',
        meta: { timeoutMs: duration, label },
      }));
    }, duration);
    if (options.unref === true) timer.unref?.();
  });

  return Promise.race([
    Promise.resolve(work).finally(() => clearTimeout(timer)),
    timeout,
  ]);
}

function bindAlias(app, alias, target) {
  try {
    if (typeof app?.alias === 'function') app.alias(alias, target);
    else if (typeof app?.container?.alias === 'function') app.container.alias(alias, target);
    else app.singleton(alias, () => app.resolve(target));
  } catch {}
}

function tagBinding(app, key, ...tags) {
  for (const tag of tags.flat().filter(Boolean)) {
    try {
      if (typeof app?.tag === 'function') app.tag(key, tag);
      else if (typeof app?.container?.tag === 'function') app.container.tag(key, tag);
    } catch {}
  }
}

function sanitizeMetricPart(value) {
  return String(value || 'default').replace(/[^A-Za-z0-9_]/g, '_');
}

function isServerType(type) {
  return !['client', 'rpc-client'].includes(type);
}

function isSecureType(type) {
  return ['secure', 'tls', 'secure-hybrid'].includes(type);
}

function addressSummary(address, fallback = {}) {
  if (!address) return { host: fallback.host || null, port: fallback.port ?? null, family: null };
  if (typeof address === 'string') return { path: address };
  return {
    host: address.address || fallback.host || null,
    port: address.port ?? fallback.port ?? null,
    family: address.family || null,
  };
}

function synchronizeServerOptions(rawInput, overrides = {}, fallbacks = {}) {
  const raw = deepMerge(rawInput, overrides);
  const server = { ...(isPlainObject(raw.server) ? raw.server : {}) };
  const nested = isPlainObject(overrides.server) ? overrides.server : {};

  for (const key of SERVER_OPTION_KEYS) {
    const value = firstDefined(overrides[key], nested[key], fallbacks[key]);
    if (value !== undefined) server[key] = value;
    if (server[key] !== undefined) raw[key] = server[key];
  }

  raw.server = server;
  return raw;
}

/* -------------------------------------------------------------------------- */
/* Configuration normalization                                                 */
/* -------------------------------------------------------------------------- */

function splitRootConfiguration(root, config) {
  const defaultName = normalizeConnectionName(firstDefined(
    process.env.RAWNODE_TCP_CONNECTION,
    process.env.TCP_CONNECTION,
    process.env.TCP_DEFAULT_CONNECTION,
    root.default,
    root.connection,
    configGet(config, 'tcp.default', undefined),
    'default',
  ));

  const defaults = isPlainObject(root.defaults) ? root.defaults : {};
  let configured = isPlainObject(root.connections) ? cloneValue(root.connections) : null;

  if (!configured) {
    const servers = isPlainObject(root.servers) ? root.servers : {};
    const clients = isPlainObject(root.clients) ? root.clients : {};
    if (Object.keys(servers).length || Object.keys(clients).length) {
      configured = cloneValue(servers);
      for (const [name, clientConfig] of Object.entries(clients)) {
        if (Object.prototype.hasOwnProperty.call(configured, name)) {
          throw new RawNodeTcpProviderError(`TCP connection [${name}] is declared in both tcp.servers and tcp.clients.`, {
            code: 'TCP_PROVIDER_DUPLICATE_CONNECTION_DECLARATION',
            meta: { name },
          });
        }
        configured[name] = {
          ...(isPlainObject(clientConfig) ? cloneValue(clientConfig) : {}),
          type: firstDefined(clientConfig?.type, clientConfig?.driver, 'client'),
        };
      }
    }
  }

  if (configured && Object.keys(configured).length) {
    return { defaultName, defaults, connections: configured };
  }

  const legacy = omitKeys(root, PROVIDER_KEYS);
  return {
    defaultName,
    defaults,
    connections: { [defaultName]: legacy },
  };
}

function profileDefaults(profile) {
  return normalizeTcpOptions({ profile });
}

function normalizeTlsConfig(name, raw, type, production, warnings) {
  const source = isPlainObject(raw.tls)
    ? raw.tls
    : (isPlainObject(raw.secure) ? raw.secure : {});

  const enabled = parseBool(firstDefined(
    envValue(name, 'TLS_ENABLED', undefined),
    envValue(name, 'TLS', undefined),
    source.enabled,
    isSecureType(type),
  ), isSecureType(type));

  const caEnv = envValue(name, 'TLS_CA', undefined);
  const alpnEnv = envValue(name, 'TLS_ALPN', undefined);
  const tls = {
    ...cloneValue(source),
    key: firstDefined(envValue(name, 'TLS_KEY', undefined), source.key),
    cert: firstDefined(envValue(name, 'TLS_CERT', undefined), source.cert),
    pfx: firstDefined(envValue(name, 'TLS_PFX', undefined), source.pfx),
    ca: firstDefined(caEnv === undefined ? undefined : parseList(caEnv, [caEnv]), source.ca),
    passphrase: firstDefined(envValue(name, 'TLS_PASSPHRASE', undefined), source.passphrase),
    minVersion: firstDefined(envValue(name, 'TLS_MIN_VERSION', undefined), source.minVersion, 'TLSv1.2'),
    maxVersion: firstDefined(envValue(name, 'TLS_MAX_VERSION', undefined), source.maxVersion),
    ciphers: firstDefined(envValue(name, 'TLS_CIPHERS', undefined), source.ciphers),
    honorCipherOrder: parseBool(firstDefined(envValue(name, 'TLS_HONOR_CIPHER_ORDER', undefined), source.honorCipherOrder), true),
    requestCert: parseBool(firstDefined(envValue(name, 'TLS_REQUEST_CERT', undefined), source.requestCert), false),
    rejectUnauthorized: parseBool(firstDefined(envValue(name, 'TLS_REJECT_UNAUTHORIZED', undefined), source.rejectUnauthorized), false),
  };

  if (alpnEnv !== undefined) tls.ALPNProtocols = parseList(alpnEnv, []);
  else if (source.ALPNProtocols !== undefined) tls.ALPNProtocols = cloneValue(source.ALPNProtocols);

  delete tls.enabled;

  const mtlsRequired = parseBool(firstDefined(
    envValue(name, 'MTLS_REQUIRED', undefined),
    raw.mtls?.required,
    source.mtls?.required,
    false,
  ), false);

  const alpnProtocols = firstDefined(
    alpnEnv === undefined ? undefined : parseList(alpnEnv, []),
    raw.alpnProtocols,
    source.alpnProtocols,
    source.ALPNProtocols,
  );

  const sessionResumption = isPlainObject(raw.sessionResumption)
    ? cloneValue(raw.sessionResumption)
    : (isPlainObject(source.sessionResumption) ? cloneValue(source.sessionResumption) : undefined);

  if (enabled && isSecureType(type)) {
    const hasIdentity = !!(tls.pfx || (tls.key && tls.cert));
    if (!hasIdentity) {
      const message = `[tcp:${name}] secure transport requires tls.pfx or both tls.key and tls.cert.`;
      if (production) throw new RawNodeTcpProviderError(message, { code: 'TCP_PROVIDER_TLS_IDENTITY_REQUIRED' });
      warnings.push(message);
    }
    for (const [key, value] of Object.entries({ key: tls.key, cert: tls.cert, pfx: tls.pfx, passphrase: tls.passphrase })) {
      if (typeof value === 'string' && PLACEHOLDER_RE.test(value) && !value.includes('-----BEGIN')) {
        warnings.push(`[tcp:${name}] TLS ${key} appears to contain a placeholder value.`);
      }
    }
  }

  return {
    enabled,
    tls,
    mtls: mtlsRequired ? { ...(isPlainObject(raw.mtls) ? raw.mtls : {}), required: true } : raw.mtls,
    alpnProtocols,
    sessionResumption,
  };
}

function normalizeWorker(name, key, raw, base) {
  const envPrefix = key === 'json' ? 'JSON_WORKER' : 'STRINGIFY_WORKER';
  const source = isPlainObject(raw) ? raw : {};
  return {
    enabled: parseBool(firstDefined(envValue(name, envPrefix, undefined), envValue(name, `${envPrefix}_ENABLED`, undefined), source.enabled), base.enabled),
    asyncThresholdBytes: parseBytes(firstDefined(envValue(name, `${envPrefix}_THRESHOLD`, undefined), source.asyncThresholdBytes), base.asyncThresholdBytes, { min: 1 }),
    poolSize: parseInteger(firstDefined(envValue(name, `${envPrefix}_POOL_SIZE`, undefined), source.poolSize), base.poolSize, { min: 1, max: 128 }),
    maxPending: parseInteger(firstDefined(envValue(name, `${envPrefix}_MAX_PENDING`, undefined), source.maxPending), base.maxPending, { min: 1 }),
    maxPendingBytes: parseBytes(firstDefined(envValue(name, `${envPrefix}_MAX_PENDING_BYTES`, undefined), source.maxPendingBytes), base.maxPendingBytes, { min: 1 }),
    timeoutMs: parseDurationMs(firstDefined(envValue(name, `${envPrefix}_TIMEOUT_MS`, undefined), source.timeoutMs), base.timeoutMs, { min: 1 }),
    maxRespawns: parseInteger(firstDefined(envValue(name, `${envPrefix}_MAX_RESPAWNS`, undefined), source.maxRespawns), base.maxRespawns ?? 5, { min: 0 }),
    unref: parseBool(firstDefined(envValue(name, `${envPrefix}_UNREF`, undefined), source.unref), base.unref !== false),
  };
}

function normalizeConnectionConfig(name, rawInput, context) {
  const raw = deepMerge(context.defaults, isPlainObject(rawInput) ? rawInput : {});
  const profile = String(firstDefined(envValue(name, 'PROFILE', undefined), raw.profile, context.profile)).trim().toLowerCase();
  const base = profileDefaults(profile);

  let type = parseEnum(firstDefined(
    envValue(name, 'TYPE', undefined),
    raw.type,
    raw.driver,
    'server',
  ), CONNECTION_TYPES, 'server');

  const secureRequested = parseBool(firstDefined(
    envValue(name, 'TLS_ENABLED', undefined),
    envValue(name, 'TLS', undefined),
    raw.tls?.enabled,
    raw.secure?.enabled,
  ), isSecureType(type));
  if (secureRequested && type === 'server') type = 'secure';
  if (secureRequested && type === 'hybrid') type = 'secure-hybrid';

  const rawSkin = typeof raw.skin === 'string' ? raw.skin : firstDefined(raw.skin?.type, raw.io?.type, raw.router ? 'express' : undefined);
  const skin = parseEnum(firstDefined(envValue(name, 'SKIN', undefined), rawSkin, 'socket'), SKIN_TYPES, 'socket');

  const serverSource = isPlainObject(raw.server) ? raw.server : {};
  const host = String(firstDefined(envValue(name, 'HOST', undefined), raw.host, serverSource.host, '0.0.0.0'));
  const port = parseInteger(firstDefined(envValue(name, 'PORT', undefined), raw.port, serverSource.port, 7070), 7070, { min: 0, max: 65535 });
  const backlog = parseInteger(firstDefined(envValue(name, 'BACKLOG', undefined), raw.backlog, serverSource.backlog, base.server.backlog), base.server.backlog, { min: 1 });

  const server = {
    ...cloneValue(base.server),
    ...cloneValue(serverSource),
    host,
    port,
    backlog,
    pauseOnConnect: parseBool(firstDefined(envValue(name, 'PAUSE_ON_CONNECT', undefined), raw.pauseOnConnect, serverSource.pauseOnConnect), base.server.pauseOnConnect),
    allowHalfOpen: parseBool(firstDefined(envValue(name, 'ALLOW_HALF_OPEN', undefined), raw.allowHalfOpen, serverSource.allowHalfOpen), base.server.allowHalfOpen),
    noDelay: parseBool(firstDefined(envValue(name, 'NO_DELAY', undefined), raw.noDelay, serverSource.noDelay), base.server.noDelay),
    keepAlive: parseBool(firstDefined(envValue(name, 'KEEP_ALIVE', undefined), envValue(name, 'KEEPALIVE', undefined), raw.keepAlive, serverSource.keepAlive), base.server.keepAlive),
    keepAliveInitialDelay: parseDurationMs(firstDefined(envValue(name, 'KEEP_ALIVE_DELAY_MS', undefined), envValue(name, 'KEEPALIVE_DELAY_MS', undefined), envValue(name, 'KEEPALIVE_DELAY', undefined), raw.keepAliveInitialDelay, serverSource.keepAliveInitialDelay), base.server.keepAliveInitialDelay, { min: 0 }),
    socketTimeoutMs: parseDurationMs(firstDefined(envValue(name, 'SOCKET_TIMEOUT_MS', undefined), raw.socketTimeoutMs, serverSource.socketTimeoutMs), base.server.socketTimeoutMs, { min: 0 }),
    maxConnections: parseInteger(firstDefined(envValue(name, 'MAX_CONNECTIONS', undefined), raw.maxConnections, serverSource.maxConnections), base.server.maxConnections, { min: 0 }),
    maxConnectionsPerIP: parseInteger(firstDefined(envValue(name, 'MAX_CONNECTIONS_PER_IP', undefined), envValue(name, 'MAX_CONN_PER_IP', undefined), raw.maxConnectionsPerIP, serverSource.maxConnectionsPerIP), base.server.maxConnectionsPerIP, { min: 0 }),
    maxNewConnectionsPerIPPerWindow: parseInteger(firstDefined(envValue(name, 'MAX_NEW_CONNECTIONS_PER_IP', undefined), envValue(name, 'MAX_NEW_CONN_PER_IP', undefined), raw.maxNewConnectionsPerIPPerWindow, serverSource.maxNewConnectionsPerIPPerWindow), base.server.maxNewConnectionsPerIPPerWindow, { min: 0 }),
    newConnectionWindowMs: parseDurationMs(firstDefined(envValue(name, 'NEW_CONNECTION_WINDOW_MS', undefined), envValue(name, 'NEW_CONN_WINDOW_MS', undefined), raw.newConnectionWindowMs, serverSource.newConnectionWindowMs), base.server.newConnectionWindowMs, { min: 1 }),
    maxRateLimitEntries: parseInteger(firstDefined(envValue(name, 'MAX_RATE_LIMIT_ENTRIES', undefined), raw.maxRateLimitEntries, serverSource.maxRateLimitEntries), base.server.maxRateLimitEntries, { min: 1 }),
    rateLimitEntryTtlMs: parseDurationMs(firstDefined(envValue(name, 'RATE_LIMIT_ENTRY_TTL_MS', undefined), raw.rateLimitEntryTtlMs, serverSource.rateLimitEntryTtlMs), base.server.rateLimitEntryTtlMs, { min: 1 }),
    admissionTimeoutMs: parseDurationMs(firstDefined(envValue(name, 'ADMISSION_TIMEOUT_MS', undefined), raw.admissionTimeoutMs, serverSource.admissionTimeoutMs), base.server.admissionTimeoutMs, { min: 1 }),
    drainTimeoutMs: parseDurationMs(firstDefined(envValue(name, 'DRAIN_TIMEOUT_MS', undefined), raw.drainTimeoutMs, serverSource.drainTimeoutMs), base.server.drainTimeoutMs, { min: 1 }),
    forceCloseTimeoutMs: parseDurationMs(firstDefined(envValue(name, 'FORCE_CLOSE_TIMEOUT_MS', undefined), raw.forceCloseTimeoutMs, serverSource.forceCloseTimeoutMs), base.server.forceCloseTimeoutMs, { min: 1 }),
    unrefTimers: parseBool(firstDefined(envValue(name, 'UNREF_TIMERS', undefined), raw.unrefTimers, serverSource.unrefTimers), base.server.unrefTimers),
  };

  const flowSource = isPlainObject(raw.flow) ? raw.flow : {};
  const flow = {
    ...cloneValue(base.flow),
    ...cloneValue(flowSource),
    maxFrameSize: parseBytes(firstDefined(envValue(name, 'MAX_FRAME_SIZE', undefined), envValue(name, 'MAX_FRAME_BYTES', undefined), raw.maxFrameSize, flowSource.maxFrameSize), base.flow.maxFrameSize, { min: 1 }),
    maxQueueBytesPerSocket: parseBytes(firstDefined(envValue(name, 'MAX_QUEUE_BYTES_PER_SOCKET', undefined), raw.maxQueueBytesPerSocket, flowSource.maxQueueBytesPerSocket), base.flow.maxQueueBytesPerSocket, { min: 1 }),
    maxQueueItemsPerSocket: parseInteger(firstDefined(envValue(name, 'MAX_QUEUE_ITEMS_PER_SOCKET', undefined), raw.maxQueueItemsPerSocket, flowSource.maxQueueItemsPerSocket), base.flow.maxQueueItemsPerSocket, { min: 1 }),
    maxSocketWritableBytes: parseBytes(firstDefined(envValue(name, 'MAX_SOCKET_WRITABLE_BYTES', undefined), raw.maxSocketWritableBytes, flowSource.maxSocketWritableBytes), base.flow.maxSocketWritableBytes, { min: 1 }),
    maxIngressBytesPerSocket: parseBytes(firstDefined(envValue(name, 'MAX_INGRESS_BYTES_PER_SOCKET', undefined), raw.maxIngressBytesPerSocket, flowSource.maxIngressBytesPerSocket), base.flow.maxIngressBytesPerSocket, { min: 1 }),
    maxIngressFramesPerSocket: parseInteger(firstDefined(envValue(name, 'MAX_INGRESS_FRAMES_PER_SOCKET', undefined), raw.maxIngressFramesPerSocket, flowSource.maxIngressFramesPerSocket), base.flow.maxIngressFramesPerSocket, { min: 1 }),
    ingressHighWaterBytes: parseBytes(firstDefined(envValue(name, 'INGRESS_HIGH_WATER_BYTES', undefined), raw.ingressHighWaterBytes, flowSource.ingressHighWaterBytes), base.flow.ingressHighWaterBytes, { min: 1 }),
    ingressLowWaterBytes: parseBytes(firstDefined(envValue(name, 'INGRESS_LOW_WATER_BYTES', undefined), raw.ingressLowWaterBytes, flowSource.ingressLowWaterBytes), base.flow.ingressLowWaterBytes, { min: 1 }),
    maxGlobalBufferedBytes: parseBytes(firstDefined(envValue(name, 'MAX_GLOBAL_BUFFERED_BYTES', undefined), raw.maxGlobalBufferedBytes, flowSource.maxGlobalBufferedBytes), base.flow.maxGlobalBufferedBytes, { min: 0 }),
    overflow: parseEnum(firstDefined(envValue(name, 'OVERFLOW_POLICY', undefined), raw.overflow, flowSource.overflow), OVERFLOW_POLICIES, base.flow.overflow),
  };

  if (flow.ingressLowWaterBytes > flow.ingressHighWaterBytes) {
    throw new RawNodeTcpProviderError(`[tcp:${name}] ingress low-water mark cannot exceed high-water mark.`, { code: 'TCP_PROVIDER_FLOW_WATERMARK_INVALID' });
  }
  if (flow.ingressHighWaterBytes > flow.maxIngressBytesPerSocket) {
    throw new RawNodeTcpProviderError(`[tcp:${name}] ingress high-water mark cannot exceed max ingress bytes.`, { code: 'TCP_PROVIDER_FLOW_WATERMARK_INVALID' });
  }

  const protocolSource = isPlainObject(raw.protocol) ? raw.protocol : {};
  const protocol = {
    ...cloneValue(base.protocol),
    ...cloneValue(protocolSource),
    wireFormat: String(firstDefined(envValue(name, 'WIRE_FORMAT', undefined), protocolSource.wireFormat, base.protocol.wireFormat)),
    maxEventNameLength: parseInteger(firstDefined(envValue(name, 'MAX_EVENT_NAME_LENGTH', undefined), envValue(name, 'MAX_EVENT_NAME_LEN', undefined), protocolSource.maxEventNameLength), base.protocol.maxEventNameLength, { min: 1 }),
    maxEventsPerSecond: parseInteger(firstDefined(envValue(name, 'MAX_EVENTS_PER_SECOND', undefined), envValue(name, 'MAX_EPS', undefined), protocolSource.maxEventsPerSecond), base.protocol.maxEventsPerSecond, { min: 0 }),
    maxBytesPerSecond: parseBytes(firstDefined(envValue(name, 'MAX_BYTES_PER_SECOND', undefined), protocolSource.maxBytesPerSecond), base.protocol.maxBytesPerSecond, { min: 0 }),
    maxPendingAcks: parseInteger(firstDefined(envValue(name, 'MAX_PENDING_ACKS', undefined), protocolSource.maxPendingAcks), base.protocol.maxPendingAcks, { min: 1 }),
    ackTimeoutMs: parseDurationMs(firstDefined(envValue(name, 'ACK_TIMEOUT_MS', undefined), raw.ackTimeoutMs, protocolSource.ackTimeoutMs), base.protocol.ackTimeoutMs, { min: 1 }),
    handshakeTimeoutMs: parseDurationMs(firstDefined(envValue(name, 'HANDSHAKE_TIMEOUT_MS', undefined), raw.handshakeTimeoutMs, protocolSource.handshakeTimeoutMs), base.protocol.handshakeTimeoutMs, { min: 1 }),
    messageTimeoutMs: parseDurationMs(firstDefined(envValue(name, 'MESSAGE_TIMEOUT_MS', undefined), protocolSource.messageTimeoutMs), base.protocol.messageTimeoutMs, { min: 1 }),
    onViolation: parseEnum(firstDefined(envValue(name, 'ON_VIOLATION', undefined), protocolSource.onViolation), VIOLATION_POLICIES, base.protocol.onViolation),
    handlerMode: parseEnum(firstDefined(envValue(name, 'HANDLER_MODE', undefined), protocolSource.handlerMode), HANDLER_MODES, base.protocol.handlerMode),
    maxConcurrentHandlers: parseInteger(firstDefined(envValue(name, 'MAX_CONCURRENT_HANDLERS', undefined), protocolSource.maxConcurrentHandlers), base.protocol.maxConcurrentHandlers, { min: 1 }),
    maxRoomsPerSocket: parseInteger(firstDefined(envValue(name, 'MAX_ROOMS_PER_SOCKET', undefined), protocolSource.maxRoomsPerSocket), base.protocol.maxRoomsPerSocket, { min: 0 }),
  };

  const compressionSource = isPlainObject(raw.compression) ? raw.compression : {};
  const compression = {
    ...cloneValue(base.compression),
    ...cloneValue(compressionSource),
    enabled: parseBool(firstDefined(envValue(name, 'COMPRESSION', undefined), envValue(name, 'COMPRESSION_ENABLED', undefined), compressionSource.enabled), base.compression.enabled),
    advertise: parseBool(firstDefined(envValue(name, 'COMPRESSION_ADVERTISE', undefined), compressionSource.advertise), base.compression.advertise),
    algorithm: String(firstDefined(envValue(name, 'COMPRESSION_ALGORITHM', undefined), envValue(name, 'COMPRESSION_ALGO', undefined), compressionSource.algorithm, base.compression.algorithm)),
    thresholdBytes: parseBytes(firstDefined(envValue(name, 'COMPRESSION_THRESHOLD', undefined), compressionSource.thresholdBytes), base.compression.thresholdBytes, { min: 0 }),
    level: parseInteger(firstDefined(envValue(name, 'COMPRESSION_LEVEL', undefined), compressionSource.level), base.compression.level, { min: -1, max: 9 }),
    maxInputBytes: parseBytes(firstDefined(envValue(name, 'COMPRESSION_MAX_INPUT_BYTES', undefined), compressionSource.maxInputBytes), base.compression.maxInputBytes, { min: 1 }),
    maxInflateBytes: parseBytes(firstDefined(envValue(name, 'MAX_INFLATE_BYTES', undefined), envValue(name, 'COMPRESSION_MAX_INFLATE_BYTES', undefined), compressionSource.maxInflateBytes), base.compression.maxInflateBytes, { min: 1 }),
    maxRatio: toNumber(firstDefined(envValue(name, 'COMPRESSION_MAX_RATIO', undefined), compressionSource.maxRatio), base.compression.maxRatio),
    ratioGraceBytes: parseBytes(firstDefined(envValue(name, 'COMPRESSION_RATIO_GRACE_BYTES', undefined), compressionSource.ratioGraceBytes), base.compression.ratioGraceBytes, { min: 0 }),
    maxConcurrent: parseInteger(firstDefined(envValue(name, 'COMPRESSION_MAX_CONCURRENT', undefined), compressionSource.maxConcurrent), base.compression.maxConcurrent, { min: 1 }),
    maxQueued: parseInteger(firstDefined(envValue(name, 'COMPRESSION_MAX_QUEUED', undefined), compressionSource.maxQueued), base.compression.maxQueued, { min: 0 }),
    timeoutMs: parseDurationMs(firstDefined(envValue(name, 'COMPRESSION_TIMEOUT_MS', undefined), compressionSource.timeoutMs), base.compression.timeoutMs, { min: 1 }),
  };

  const workersSource = isPlainObject(raw.workers) ? raw.workers : {};
  const jsonWorker = normalizeWorker(name, 'json', raw.jsonWorker || workersSource.json, base.workers.json);
  const stringifyWorker = normalizeWorker(name, 'stringify', raw.stringifyWorker || workersSource.stringify, base.workers.stringify);
  const workers = { json: cloneValue(jsonWorker), stringify: cloneValue(stringifyWorker) };

  const observabilitySource = isPlainObject(raw.observability) ? raw.observability : {};
  const metricBase = firstDefined(
    envValue(name, 'METRICS_PREFIX', undefined),
    observabilitySource.metricsPrefix,
    context.observability.metricsPrefix,
    'rawnode_tcp_',
  );
  const metricsPrefix = context.connectionCount > 1 && envValue(name, 'METRICS_PREFIX', undefined) === undefined && observabilitySource.metricsPrefix === undefined
    ? `${metricBase}${sanitizeMetricPart(name)}_`
    : String(metricBase);
  const observability = {
    ...cloneValue(base.observability),
    ...cloneValue(observabilitySource),
    enabled: parseBool(firstDefined(envValue(name, 'OBSERVABILITY', undefined), envValue(name, 'METRICS', undefined), observabilitySource.enabled, context.observability.enabled), context.observability.enabled),
    metricsPrefix,
    maxLabelsPerMetric: parseInteger(firstDefined(envValue(name, 'METRICS_MAX_LABELS', undefined), observabilitySource.maxLabelsPerMetric), base.observability.maxLabelsPerMetric, { min: 1 }),
    maxLabelLength: parseInteger(firstDefined(envValue(name, 'METRICS_MAX_LABEL_LENGTH', undefined), observabilitySource.maxLabelLength), base.observability.maxLabelLength, { min: 16 }),
    historyLimit: parseInteger(firstDefined(envValue(name, 'FLIGHT_RECORDER_LIMIT', undefined), observabilitySource.historyLimit), base.observability.historyLimit, { min: 1 }),
    logProtocolErrors: parseBool(firstDefined(envValue(name, 'LOG_PROTOCOL_ERRORS', undefined), observabilitySource.logProtocolErrors), base.observability.logProtocolErrors),
  };

  const securitySource = isPlainObject(raw.security) ? raw.security : {};
  const proxyProtocolRaw = firstDefined(envValue(name, 'PROXY_PROTOCOL', undefined), securitySource.proxyProtocol, base.security.proxyProtocol);
  const proxyProtocol = isPlainObject(proxyProtocolRaw)
    ? cloneValue(proxyProtocolRaw)
    : parseBool(proxyProtocolRaw, false);
  const security = {
    ...cloneValue(base.security),
    ...cloneValue(securitySource),
    trustProxy: parseBool(firstDefined(envValue(name, 'TRUST_PROXY', undefined), securitySource.trustProxy), base.security.trustProxy),
    proxyProtocol,
    redact: parseBool(firstDefined(envValue(name, 'REDACT', undefined), securitySource.redact), true),
  };

  const heartbeatSource = isPlainObject(raw.heartbeat) ? raw.heartbeat : {};
  const heartbeat = {
    ...cloneValue(heartbeatSource),
    enabled: parseBool(firstDefined(envValue(name, 'HEARTBEAT_ENABLED', undefined), heartbeatSource.enabled), false),
    intervalMs: parseDurationMs(firstDefined(envValue(name, 'HEARTBEAT_INTERVAL_MS', undefined), heartbeatSource.intervalMs), 25_000, { min: 1 }),
    timeoutMs: parseDurationMs(firstDefined(envValue(name, 'HEARTBEAT_TIMEOUT_MS', undefined), heartbeatSource.timeoutMs), 60_000, { min: 1 }),
  };

  const tlsResult = normalizeTlsConfig(name, raw, type, context.production, context.warnings);
  const enabled = parseBool(firstDefined(envValue(name, 'ENABLED', undefined), raw.enabled), true);
  const required = parseBool(firstDefined(envValue(name, 'REQUIRED', undefined), raw.required, context.required), context.required);
  const autoStart = parseBool(firstDefined(envValue(name, 'AUTO_START', undefined), envValue(name, 'AUTOSTART', undefined), raw.autoStart, raw.autostart, context.autoStart), context.autoStart);
  const autoConnect = parseBool(firstDefined(envValue(name, 'AUTO_CONNECT', undefined), raw.autoConnect, raw.client?.autoConnect), false);

  const clientSource = isPlainObject(raw.client) ? raw.client : {};
  const clientTypeDefault = type === 'rpc-client' ? 'rpc' : (isSecureType(type) ? 'secure' : 'tcp');
  const clientType = String(firstDefined(envValue(name, 'CLIENT_TYPE', undefined), clientSource.type, raw.clientType, clientTypeDefault));
  const secureClient = ['secure', 'tls'].includes(clientType);
  const clientTls = secureClient
    ? cloneValue(firstDefined(clientSource.tls, tlsResult.tls, {}))
    : cloneValue(clientSource.tls);
  if (secureClient) {
    clientTls.rejectUnauthorized = parseBool(firstDefined(
      envValue(name, 'CLIENT_TLS_REJECT_UNAUTHORIZED', undefined),
      clientSource.tls?.rejectUnauthorized,
    ), true);
    if (context.production && clientTls.rejectUnauthorized === false) {
      context.warnings.push(`[tcp:${name}] secure client certificate verification is disabled.`);
    }
  }

  const client = {
    ...cloneValue(clientSource),
    type: clientType,
    autoConnect,
    connectTimeoutMs: parseDurationMs(firstDefined(envValue(name, 'CLIENT_CONNECT_TIMEOUT_MS', undefined), clientSource.connectTimeoutMs), 10_000, { min: 1 }),
    reconnect: parseBool(firstDefined(envValue(name, 'CLIENT_RECONNECT', undefined), clientSource.reconnect), true),
    maxRetries: parseInteger(firstDefined(envValue(name, 'CLIENT_MAX_RETRIES', undefined), clientSource.maxRetries), 10, { min: 0 }),
    tls: clientTls,
  };

  const connection = {
    ...omitKeys(raw, new Set(['server', 'flow', 'protocol', 'compression', 'workers', 'observability', 'security', 'heartbeat', 'tls', 'secure', 'client'])),
    name,
    enabled,
    required,
    autoStart,
    autoConnect,
    profile,
    type,
    driver: type,
    skin: skin === 'express' || skin === 'rpc'
      ? 'express'
      : (isPlainObject(raw.skin) ? { ...cloneValue(raw.skin), type: skin } : undefined),
    host,
    port,
    backlog,
    server,
    flow,
    protocol,
    compression,
    workers,
    jsonWorker,
    stringifyWorker,
    observability,
    security,
    heartbeat,
    tls: tlsResult.tls,
    client,
    schemas: cloneValue(raw.schemas || (name === context.defaultName ? context.root.schemas : undefined)),
    clusterBroadcast: parseBool(firstDefined(envValue(name, 'CLUSTER_BROADCAST', undefined), raw.clusterBroadcast), true),
  };

  if (tlsResult.mtls !== undefined) connection.mtls = cloneValue(tlsResult.mtls);
  if (tlsResult.alpnProtocols !== undefined) connection.alpnProtocols = cloneValue(tlsResult.alpnProtocols);
  if (tlsResult.sessionResumption !== undefined) connection.sessionResumption = cloneValue(tlsResult.sessionResumption);
  if (typeof raw.allowConnection === 'function') connection.allowConnection = raw.allowConnection;
  if (typeof raw.scopeFactory === 'function') connection.scopeFactory = raw.scopeFactory;
  if (raw.httpApp !== undefined) connection.httpApp = raw.httpApp;
  if (raw.udpApp !== undefined) connection.udpApp = raw.udpApp;

  const validation = validateTcpOptions(connection);
  if (!validation.ok) {
    throw new RawNodeTcpProviderError(
      `[tcp:${name}] ${validation.errors.map((entry) => entry.message).join(' ')}`,
      { code: 'TCP_PROVIDER_CONFIGURATION_INVALID', meta: { errors: validation.errors } },
    );
  }

  if (!enabled && required) {
    throw new RawNodeTcpProviderError(`[tcp:${name}] required connection is disabled.`, { code: 'TCP_PROVIDER_REQUIRED_CONNECTION_DISABLED' });
  }
  if (context.production && autoStart && port === 0) {
    context.warnings.push(`[tcp:${name}] auto-start uses ephemeral port 0 in production.`);
  }
  if (context.production && profile === 'compat') {
    context.warnings.push(`[tcp:${name}] compatibility profile is active in production; enterprise limits are recommended.`);
  }
  if (compression.enabled && !tlsResult.enabled && context.production) {
    context.warnings.push(`[tcp:${name}] compression is enabled without TLS; avoid compressing attacker-controlled data together with secrets.`);
  }
  if (type === 'hybrid' || type === 'secure-hybrid') {
    if (!context.dependencies.httpApp) context.warnings.push(`[tcp:${name}] hybrid transport requires an HTTP application binding.`);
  }

  return connection;
}

export function normalizeTcpSettings(config, dependencies = {}) {
  const root = rootTcpConfig(config);
  const environment = appEnvironment(config);
  const production = environment === 'production';
  const split = splitRootConfiguration(root, config);
  const warnings = [];

  const profile = String(firstDefined(
    process.env.RAWNODE_TCP_PROFILE,
    process.env.TCP_PROFILE,
    root.profile,
    production ? 'enterprise' : 'compat',
  )).trim().toLowerCase();
  profileDefaults(profile); // canonical profile validation

  const enabled = parseBool(firstDefined(process.env.RAWNODE_TCP_ENABLED, process.env.TCP_ENABLED, root.enabled), true);
  const required = parseBool(firstDefined(process.env.RAWNODE_TCP_REQUIRED, process.env.TCP_REQUIRED, root.required), false);
  const autoStart = parseBool(firstDefined(
    process.env.RAWNODE_TCP_AUTO_START,
    process.env.RAWNODE_TCP_AUTOSTART,
    process.env.TCP_AUTO_START,
    process.env.TCP_AUTOSTART,
    root.autoStart,
    root.autostart,
  ), false);
  const eagerPrepare = parseBool(firstDefined(
    process.env.RAWNODE_TCP_EAGER_PREPARE,
    process.env.TCP_EAGER_PREPARE,
    root.eagerPrepare,
    root.eager,
    autoStart,
  ), autoStart);
  const failFast = parseBool(firstDefined(process.env.RAWNODE_TCP_FAIL_FAST, process.env.TCP_FAIL_FAST, root.failFast), production || required);
  const bootSummary = parseBool(firstDefined(process.env.RAWNODE_TCP_BOOT_SUMMARY, process.env.TCP_BOOT_SUMMARY, root.bootSummary), true);
  const strictConfig = parseBool(firstDefined(process.env.RAWNODE_TCP_STRICT_CONFIG, process.env.TCP_STRICT_CONFIG, root.strictConfig), production && profile !== 'compat');
  const healthCheckOnBootInput = firstDefined(
    process.env.RAWNODE_TCP_HEALTH_CHECK_ON_BOOT,
    process.env.TCP_HEALTH_CHECK_ON_BOOT,
    root.healthCheckOnBoot,
  );
  const healthTimeoutMs = parseDurationMs(firstDefined(process.env.RAWNODE_TCP_HEALTH_TIMEOUT_MS, process.env.TCP_HEALTH_TIMEOUT_MS, root.healthTimeoutMs), 2_000, { min: 1 });

  const lifecycleSource = isPlainObject(root.lifecycle) ? root.lifecycle : {};
  const lifecycle = {
    shutdownTimeoutMs: parseDurationMs(firstDefined(process.env.RAWNODE_TCP_SHUTDOWN_TIMEOUT_MS, process.env.TCP_SHUTDOWN_TIMEOUT_MS, lifecycleSource.shutdownTimeoutMs), 10_000, { min: 1 }),
    forceCloseTimeoutMs: parseDurationMs(firstDefined(process.env.RAWNODE_TCP_FORCE_CLOSE_TIMEOUT_MS, process.env.TCP_FORCE_CLOSE_TIMEOUT_MS, lifecycleSource.forceCloseTimeoutMs), 2_000, { min: 1 }),
    prepareTimeoutMs: parseDurationMs(firstDefined(process.env.RAWNODE_TCP_PREPARE_TIMEOUT_MS, process.env.TCP_PREPARE_TIMEOUT_MS, lifecycleSource.prepareTimeoutMs), 10_000, { min: 1 }),
    listenTimeoutMs: parseDurationMs(firstDefined(process.env.RAWNODE_TCP_LISTEN_TIMEOUT_MS, process.env.TCP_LISTEN_TIMEOUT_MS, lifecycleSource.listenTimeoutMs), 15_000, { min: 1 }),
    connectTimeoutMs: parseDurationMs(firstDefined(process.env.RAWNODE_TCP_CONNECT_TIMEOUT_MS, process.env.TCP_CONNECT_TIMEOUT_MS, lifecycleSource.connectTimeoutMs), 15_000, { min: 1 }),
    unrefTimers: parseBool(firstDefined(process.env.RAWNODE_TCP_UNREF_TIMERS, process.env.TCP_UNREF_TIMERS, lifecycleSource.unrefTimers), false),
  };

  const eventSource = isPlainObject(root.events) ? root.events : {};
  const bridgeSource = isPlainObject(root.eventBridge) ? root.eventBridge : {};
  const events = {
    enabled: parseBool(firstDefined(process.env.RAWNODE_TCP_EVENTS, process.env.TCP_EVENTS, eventSource.enabled), true),
    bridge: parseBool(firstDefined(process.env.RAWNODE_TCP_EVENT_BRIDGE, process.env.TCP_EVENT_BRIDGE, bridgeSource.enabled, eventSource.bridge), true),
    prefix: String(firstDefined(process.env.RAWNODE_TCP_EVENT_PREFIX, process.env.TCP_EVENT_PREFIX, bridgeSource.prefix, 'tcp')),
    logErrors: parseBool(firstDefined(process.env.RAWNODE_TCP_LOG_ERRORS, process.env.TCP_LOG_ERRORS, eventSource.logErrors), true),
    legacy: parseBool(firstDefined(process.env.RAWNODE_TCP_LEGACY_EVENTS, process.env.TCP_LEGACY_EVENTS, eventSource.legacy), true),
    legacyPayloads: parseBool(firstDefined(
      process.env.RAWNODE_TCP_LEGACY_PAYLOAD_EVENTS,
      process.env.TCP_LEGACY_PAYLOAD_EVENTS,
      eventSource.legacyPayloads,
    ), profile === 'compat'),
  };

  const observabilitySource = isPlainObject(root.observability) ? root.observability : {};
  const observability = {
    enabled: parseBool(
      firstDefined(process.env.RAWNODE_TCP_OBSERVABILITY, process.env.TCP_OBSERVABILITY, observabilitySource.enabled),
      profile === 'enterprise',
    ),
    metrics: parseBool(
      firstDefined(process.env.RAWNODE_TCP_METRICS, process.env.TCP_METRICS, observabilitySource.metrics),
      profile === 'enterprise',
    ),
    metricsPrefix: String(firstDefined(process.env.RAWNODE_TCP_METRICS_PREFIX, process.env.TCP_METRICS_PREFIX, observabilitySource.metricsPrefix, 'rawnode_tcp_')),
    diagnostics: parseBool(firstDefined(process.env.RAWNODE_TCP_DIAGNOSTICS, process.env.TCP_DIAGNOSTICS, observabilitySource.diagnostics), true),
    redact: parseBool(firstDefined(process.env.RAWNODE_TCP_REDACT_DIAGNOSTICS, process.env.TCP_REDACT_DIAGNOSTICS, observabilitySource.redact), true),
    flightRecorderLimit: parseInteger(firstDefined(process.env.RAWNODE_TCP_FLIGHT_RECORDER_LIMIT, process.env.TCP_FLIGHT_RECORDER_LIMIT, observabilitySource.flightRecorderLimit), 256, { min: 1 }),
  };

  const diagnosticsSource = isPlainObject(root.diagnostics) ? root.diagnostics : {};
  const diagnostics = {
    enabled: parseBool(firstDefined(process.env.RAWNODE_TCP_DIAGNOSTICS, process.env.TCP_DIAGNOSTICS, diagnosticsSource.enabled), true),
    registerCommands: parseBool(firstDefined(process.env.RAWNODE_TCP_REGISTER_COMMANDS, process.env.TCP_REGISTER_COMMANDS, diagnosticsSource.registerCommands), true),
    redact: parseBool(firstDefined(process.env.RAWNODE_TCP_REDACT_DIAGNOSTICS, process.env.TCP_REDACT_DIAGNOSTICS, diagnosticsSource.redact), true),
  };

  const readinessSource = isPlainObject(root.readiness) ? root.readiness : {};
  const readiness = {
    enabled: parseBool(firstDefined(process.env.RAWNODE_TCP_READINESS, process.env.TCP_READINESS, readinessSource.enabled), true),
    critical: parseBool(firstDefined(process.env.RAWNODE_TCP_READINESS_CRITICAL, process.env.TCP_READINESS_CRITICAL, readinessSource.critical), required),
    timeoutMs: parseDurationMs(firstDefined(process.env.RAWNODE_TCP_READINESS_TIMEOUT_MS, process.env.TCP_READINESS_TIMEOUT_MS, readinessSource.timeoutMs), healthTimeoutMs, { min: 1 }),
  };

  const names = new Set(Object.keys(split.connections));
  names.add(split.defaultName);
  const connections = {};
  const context = {
    root,
    defaults: split.defaults,
    defaultName: split.defaultName,
    profile,
    production,
    required,
    autoStart,
    warnings,
    observability,
    dependencies,
    connectionCount: names.size,
  };

  for (const nameValue of names) {
    const name = normalizeConnectionName(nameValue);
    connections[name] = normalizeConnectionConfig(name, split.connections[name] || {}, context);
  }

  if (!connections[split.defaultName]) {
    connections[split.defaultName] = normalizeConnectionConfig(split.defaultName, {}, context);
  }

  const healthCheckOnBoot = parseBool(
    healthCheckOnBootInput,
    autoStart || Object.values(connections).some((connection) => connection.autoStart || connection.autoConnect),
  );

  const defaultSource = isPlainObject(split.connections[split.defaultName]) ? split.connections[split.defaultName] : {};
  const legacyPortConfigured = firstDefined(
    process.env.RAWNODE_TCP_PORT,
    process.env.TCP_PORT,
    defaultSource.port,
    defaultSource.server?.port,
    root.port,
    root.server?.port,
  ) !== undefined;
  const compatibility = {
    legacyServerPort: legacyPortConfigured ? connections[split.defaultName].port : 0,
    legacyEvents: events.legacy,
    legacyPayloadEvents: events.legacyPayloads,
  };

  if (strictConfig && warnings.length) {
    const fatal = warnings.filter((warning) => /requires|required|placeholder|ephemeral|compatibility profile/i.test(warning));
    if (fatal.length) {
      throw new RawNodeTcpProviderError(`TCP strict configuration failed: ${fatal.join(' ')}`, {
        code: 'TCP_PROVIDER_STRICT_CONFIGURATION_FAILED',
        meta: { warnings: fatal },
      });
    }
  }

  return deepFreeze({
    version: PROVIDER_VERSION,
    enabled,
    required,
    environment,
    production,
    profile,
    default: split.defaultName,
    autoStart,
    eagerPrepare,
    failFast,
    bootSummary,
    strictConfig,
    healthCheckOnBoot,
    healthTimeoutMs,
    lifecycle,
    events,
    observability,
    diagnostics,
    readiness,
    compatibility,
    connections,
    warnings: Array.from(new Set(warnings)),
  });
}

function publicSettings(settings) {
  const redacted = redactProviderConfig(redactTcpConfig(cloneValue(settings)));
  return deepFreeze(sanitizeDiagnosticValue(redacted));
}

function managerConfig(settings, app, logger) {
  const connections = {};
  const container = app?.container || app;
  const events = safeResolve(app, 'events', null);

  for (const [name, source] of Object.entries(settings.connections)) {
    const connection = cloneValue(source);
    if (typeof connection.scopeFactory !== 'function') {
      connection.scopeFactory = async (context) => new RequestScope(container, {
        app,
        logger,
        events,
        'tcp.connection': context,
        'tcp.connection.context': context,
        'tcp.connection.id': context?.id,
        'tcp.signal': context?.signal,
        'tcp.connection.name': name,
      });
    }
    connections[name] = connection;
  }

  return {
    default: settings.default,
    connections,
  };
}

/* -------------------------------------------------------------------------- */
/* Provider error and managed manager                                          */
/* -------------------------------------------------------------------------- */

export class RawNodeTcpProviderError extends TcpConfigurationError {
  constructor(message, options = {}) {
    super(message, { ...options, code: options.code || 'TCP_PROVIDER_ERROR', phase: options.phase || 'provider' });
    this.name = 'RawNodeTcpProviderError';
  }
}

export class RawNodeTcpManager extends TcpManager {
  constructor(app, settings, dependencies = {}) {
    const logger = dependencies.logger || resolveLogger(app);
    super(managerConfig(settings, app, logger), {
      ...dependencies,
      container: dependencies.container || app?.container || app,
      logger,
    });

    this.app = app;
    this.settings = settings;
    this.logger = logger;
    this.events = settings.events.enabled ? safeResolve(app, 'events', null) : null;
    this.providerMetrics = new MetricsRegistry({
      prefix: `${settings.observability.metricsPrefix}provider_`,
      maxLabelsPerMetric: 256,
      maxLabelLength: 128,
    });
    this.flightRecorder = new TcpFlightRecorder({ limit: settings.observability.flightRecorderLimit });
    this._bridges = new Map();
    this._legacyBridges = new Map();
    this._configuredSkins = new WeakSet();
    this._observedServers = new WeakSet();
    this._observedClients = new WeakSet();
    this._providerClosePromise = null;
    this._ownedResources = new Set();
    this._resourceMeta = new WeakMap();
    this._transientServers = new Map();
    this._transientClients = new Map();
    this.createdAt = Date.now();
  }

  publicConfig() { return publicSettings(this.settings); }
  configSnapshot() { return this.publicConfig(); }

  _assertEnabled(operation = 'operate') {
    if (!this.settings.enabled) {
      throw new RawNodeTcpProviderError(`TCP provider is disabled; cannot ${operation}.`, {
        code: 'TCP_PROVIDER_DISABLED',
        phase: 'provider',
      });
    }
  }

  _record(type, meta = null) {
    this.flightRecorder.record(type, meta);
    this.providerMetrics.inc(`${type.replace(/[^A-Za-z0-9_]/g, '_')}_total`);
  }

  _emit(eventName, payload = {}) {
    safeDispatch(this.events, eventName, payload);
  }

  _configureSkin(name, skin) {
    if (!skin || this._configuredSkins.has(skin)) return skin;
    this._configuredSkins.add(skin);
    const raw = this.connectionConfig(name);
    if (isPlainObject(raw.schemas) && typeof skin.schema === 'function') {
      for (const [event, schema] of Object.entries(raw.schemas)) {
        try { skin.schema(event, schema); }
        catch (error) {
          this._record('schema_error', { connection: name, event, error: safeError(error) });
          if (this.settings.strictConfig) throw error;
        }
      }
    }
    return skin;
  }

  _trackTransient(collection, name, resource) {
    let resources = collection.get(name);
    if (!resources) {
      resources = new Set();
      collection.set(name, resources);
    }
    resources.add(resource);
  }

  _releaseOwned(resource) {
    this._ownedResources.delete(resource);
    const meta = this._resourceMeta.get(resource);
    if (meta?.transient && meta.kind === 'server') {
      const resources = this._transientServers.get(meta.name);
      resources?.delete(resource);
      if (resources?.size === 0) this._transientServers.delete(meta.name);
    }
    if (meta?.transient && meta.kind === 'client') {
      const resources = this._transientClients.get(meta.name);
      resources?.delete(resource);
      if (resources?.size === 0) this._transientClients.delete(meta.name);
    }
    this._resourceMeta.delete(resource);
  }

  _own(resource, meta = {}) {
    if (!resource) return resource;
    this._ownedResources.add(resource);
    this._resourceMeta.set(resource, meta);
    if (meta.transient && meta.kind === 'server') this._trackTransient(this._transientServers, meta.name, resource);
    if (meta.transient && meta.kind === 'client') this._trackTransient(this._transientClients, meta.name, resource);
    const release = () => this._releaseOwned(resource);
    resource.once?.('close', release);
    return resource;
  }

  _activeTransient(collection, name) {
    const resources = collection.get(name);
    if (!resources) return null;
    let candidate = null;
    for (const resource of resources) {
      const state = resource?.state || resource?.status;
      if (!['closed', 'failed'].includes(state)) candidate = resource;
    }
    return candidate;
  }

  _serverFor(name) { return this._servers.get(name) || this._activeTransient(this._transientServers, name); }
  _clientFor(name) { return this._clients.get(name) || this._activeTransient(this._transientClients, name); }

  skin(name = this.defaultName, overrides = {}) {
    return this._own(this._configureSkin(name, super.skin(name, overrides)), {
      kind: 'skin', name, transient: Object.keys(overrides).length > 0,
    });
  }

  router(name = this.defaultName, overrides = {}) {
    return this._own(super.router(name, overrides), {
      kind: 'router', name, transient: Object.keys(overrides).length > 0,
    });
  }

  _attachLegacyBridge(name, server) {
    if (!this.events || !this.settings.events.legacy || this._legacyBridges.has(server)) return null;

    const disposers = [];
    const attach = (target, eventName, listener) => {
      if (!target?.on) return;
      target.on(eventName, listener);
      disposers.push(() => target.off?.(eventName, listener));
    };
    const skin = server.tcpSkin || this._skins.get(name) || null;
    const config = this.settings.connections[name] || {};
    const secure = isSecureType(config.type) || server instanceof SecureRawNodeServer || server instanceof SecureHybridServer;

    safeDispatchArgs(this.events, 'tcp:server:created', server, { secure, connection: name });
    attach(server, 'listening', (address) => safeDispatchArgs(this.events, 'tcp:server:listening', server, {
      connection: name,
      secure,
      ...addressSummary(address, config),
    }));
    attach(server, 'connection', (socket, context) => safeDispatchArgs(this.events, 'tcp:connection:open', server, socket, context));
    attach(server, 'disconnect', (socket, context) => safeDispatchArgs(this.events, 'tcp:connection:close', server, socket, context));
    attach(server, 'socketError', (error, socket, context) => safeDispatchArgs(this.events, 'tcp:error:socket', server, error, socket, context));
    attach(server, 'protocolError', (socket, code, meta) => safeDispatchArgs(this.events, 'tcp:error:protocol', server, socket, code, meta));
    attach(server, 'skinError', (error, socket, context) => safeDispatchArgs(this.events, 'tcp:error:skin', server, error, socket, context));
    attach(server, 'handlerError', (error, socket, eventName) => safeDispatchArgs(this.events, 'tcp:error:handler', server, error, socket, eventName));
    attach(server, 'error', (error) => safeDispatchArgs(this.events, 'tcp:error', server, error));
    attach(server, 'close', () => safeDispatchArgs(this.events, 'tcp:server:closed', server));

    attach(skin, 'connection', (socket) => safeDispatchArgs(this.events, 'tcp:connect', server, socket));
    attach(skin, 'handlerError', (error, socket, eventName) => safeDispatchArgs(this.events, 'tcp:error:handler', server, error, socket, eventName));
    attach(skin, 'protocolError', (socket, code, meta) => safeDispatchArgs(this.events, 'tcp:error:protocol', server, socket, code, meta));
    if (this.settings.events.legacyPayloads) {
      attach(skin, 'frame', (socket, type, payload) => safeDispatchArgs(this.events, 'tcp:frame:received', server, socket, type, payload));
      attach(skin, 'control', (socket, message) => safeDispatchArgs(this.events, 'tcp:control:received', server, socket, message));
    }

    const bridge = {
      close() {
        for (const dispose of disposers.splice(0)) {
          try { dispose(); } catch {}
        }
      },
    };
    this._legacyBridges.set(server, bridge);
    return bridge;
  }

  _observeServer(name, server) {
    if (!server || this._observedServers.has(server)) return server;
    this._observedServers.add(server);

    const event = (eventName, level = null) => {
      server.on?.(eventName, (...args) => {
        const payload = {
          connection: name,
          event: eventName,
          state: server.state,
          address: addressSummary(server.address?.(), this.connectionConfig(name)),
          error: args[0] instanceof Error ? safeError(args[0]) : undefined,
        };
        this._record(`server_${eventName}`, payload);
        this._emit(`tcp:manager:server:${eventName}`, payload);
        if (level && this.settings.events.logErrors) log(this.logger, level, `[TCP:${name}] ${eventName}`, payload.error || payload);
      });
    };

    for (const nameValue of ['listening', 'draining', 'close', 'connection', 'disconnect', 'connectionRejected', 'backpressure', 'drain']) event(nameValue);
    for (const nameValue of ['error', 'socketError', 'skinError', 'handlerError', 'protocolError', 'capacityError', 'drainTimeout']) event(nameValue, 'warn');

    if (this.events && this.settings.events.bridge) {
      const bridge = new EventBridge({
        events: this.events,
        skin: server.tcpSkin || this._skins.get(name) || null,
        server,
        prefix: this.settings.events.prefix,
        onError: (error, eventName) => {
          this._record('event_bridge_error', { connection: name, eventName, error: safeError(error) });
          if (this.settings.events.logErrors) log(this.logger, 'warn', `[TCP:${name}] event bridge failed`, safeError(error));
        },
      }).attach();
      this._bridges.set(server, bridge);
    }

    this._attachLegacyBridge(name, server);
    server.once?.('close', () => {
      try { this._bridges.get(server)?.close?.(); } catch {}
      try { this._legacyBridges.get(server)?.close?.(); } catch {}
      this._bridges.delete(server);
      this._legacyBridges.delete(server);
      this._releaseOwned(server);
    });

    return server;
  }

  server(name = this.defaultName, overrides = {}) {
    const server = super.server(name, overrides);
    this._configureSkin(name, server?.tcpSkin || this._skins.get(name));
    return this._own(this._observeServer(name, server), {
      kind: 'server', name, transient: Object.keys(overrides).length > 0,
    });
  }

  _observeClient(name, client) {
    if (!client || this._observedClients.has(client)) return client;
    this._observedClients.add(client);
    for (const eventName of ['connect', 'ready', 'disconnect', 'reconnect', 'close', 'error', 'protocolError', 'capacityError']) {
      client.on?.(eventName, (error) => {
        const payload = {
          connection: name,
          event: eventName,
          status: client.status || client.state,
          error: error instanceof Error ? safeError(error) : undefined,
        };
        this._record(`client_${eventName}`, payload);
        this._emit(`tcp:manager:client:${eventName}`, payload);
        if (payload.error && this.settings.events.logErrors) log(this.logger, 'warn', `[TCP client:${name}] ${eventName}`, payload.error);
      });
    }
    return client;
  }

  client(name = this.defaultName, overrides = {}) {
    return this._own(this._observeClient(name, super.client(name, overrides)), {
      kind: 'client', name, transient: Object.keys(overrides).length > 0,
    });
  }

  async prepare(name = this.defaultName, overrides = {}) {
    this._assertEnabled(`prepare connection [${name}]`);
    const startedAt = Date.now();
    this._record('prepare_started', { connection: name });
    try {
      const result = await withTimeout(
        super.prepare(name, overrides),
        this.settings.lifecycle.prepareTimeoutMs,
        `TCP prepare [${name}]`,
        { code: 'TCP_PROVIDER_PREPARE_TIMEOUT', unref: this.settings.lifecycle.unrefTimers },
      );
      this.providerMetrics.observe('prepare_duration_ms', Date.now() - startedAt);
      this._record('prepare_succeeded', { connection: name, durationMs: Date.now() - startedAt });
      return result;
    } catch (error) {
      this._record('prepare_failed', { connection: name, error: safeError(error) });
      throw error;
    }
  }

  async prepareAll(options = {}) {
    const prepared = [];
    const skipped = [];
    const failed = [];
    for (const name of this.names()) {
      const connection = this.settings.connections[name];
      if (!connection?.enabled) { skipped.push({ name, reason: 'disabled' }); continue; }
      try {
        await this.prepare(name);
        prepared.push(name);
      } catch (error) {
        failed.push({ name, error: safeError(error) });
        if (options.failFast !== false) throw error;
      }
    }
    return { prepared, skipped, failed };
  }

  async listen(name = this.defaultName, overrides = {}) {
    const automatic = overrides?.automatic === true;
    assertTransportStartAllowed(this.app, `tcp.listen:${name}`, { automatic });
    if (automatic) { overrides = { ...overrides }; delete overrides.automatic; }
    this._assertEnabled(`listen on connection [${name}]`);
    const connection = this.settings.connections[name] || this.connectionConfig(name, overrides);
    if (connection.enabled === false) throw new RawNodeTcpProviderError(`TCP connection [${name}] is disabled.`, { code: 'TCP_PROVIDER_CONNECTION_DISABLED' });
    const startedAt = Date.now();
    this._emit('tcp:manager:listening', { connection: name, host: connection.host, port: connection.port });
    try {
      const server = await withTimeout(
        super.listen(name, overrides),
        this.settings.lifecycle.listenTimeoutMs,
        `TCP listen [${name}]`,
        { code: 'TCP_PROVIDER_LISTEN_TIMEOUT', unref: this.settings.lifecycle.unrefTimers },
      );
      this._observeServer(name, server);
      const payload = {
        connection: name,
        type: connection.type,
        address: addressSummary(server.address?.(), connection),
        durationMs: Date.now() - startedAt,
      };
      this.providerMetrics.observe('listen_duration_ms', payload.durationMs);
      this._record('listen_succeeded', payload);
      this._emit('tcp:manager:listening-ready', payload);
      return server;
    } catch (error) {
      this._record('listen_failed', { connection: name, error: safeError(error) });
      this._emit('tcp:manager:listen-failed', { connection: name, error: safeError(error) });
      throw error;
    }
  }

  async connect(name = this.defaultName, overrides = {}) {
    const automatic = overrides?.automatic === true;
    assertTransportStartAllowed(this.app, `tcp.connect:${name}`, { automatic });
    if (automatic) { overrides = { ...overrides }; delete overrides.automatic; }
    this._assertEnabled(`connect using connection [${name}]`);
    const connection = this.settings.connections[name] || this.connectionConfig(name, overrides);
    if (connection.enabled === false) throw new RawNodeTcpProviderError(`TCP connection [${name}] is disabled.`, { code: 'TCP_PROVIDER_CONNECTION_DISABLED' });
    const startedAt = Date.now();
    try {
      const client = await withTimeout(
        super.connect(name, overrides),
        this.settings.lifecycle.connectTimeoutMs,
        `TCP connect [${name}]`,
        { code: 'TCP_PROVIDER_CONNECT_TIMEOUT', unref: this.settings.lifecycle.unrefTimers },
      );
      this._observeClient(name, client);
      this.providerMetrics.observe('connect_duration_ms', Date.now() - startedAt);
      this._record('connect_succeeded', { connection: name, durationMs: Date.now() - startedAt });
      return client;
    } catch (error) {
      this._record('connect_failed', { connection: name, error: safeError(error) });
      throw error;
    }
  }

  async startAll(options = {}) {
    this._assertEnabled('start configured connections');
    const started = [];
    const connected = [];
    const skipped = [];
    const failed = [];
    const onlyAuto = options.onlyAuto !== false;

    for (const name of this.names()) {
      const connection = this.settings.connections[name];
      if (!connection?.enabled) { skipped.push({ name, reason: 'disabled' }); continue; }

      try {
        if (isServerType(connection.type)) {
          if (onlyAuto && !connection.autoStart) { skipped.push({ name, reason: 'lazy-server' }); continue; }
          const server = await this.listen(name, { automatic: options.automatic === true });
          started.push({ name, address: addressSummary(server.address?.(), connection), type: connection.type });
        } else {
          if (onlyAuto && !connection.autoConnect) { skipped.push({ name, reason: 'lazy-client' }); continue; }
          await this.connect(name, { automatic: options.automatic === true });
          connected.push({ name, type: connection.type });
        }
      } catch (error) {
        failed.push({ name, error: safeError(error) });
        if (options.failFast === true || connection.required) throw error;
      }
    }

    return { started, connected, skipped, failed };
  }

  readiness(name = null, options = {}) {
    if (!this.settings.enabled) {
      return {
        ok: !this.settings.required,
        enabled: false,
        required: this.settings.required,
        connections: {},
        checkedAt: Date.now(),
      };
    }

    const names = name ? [String(name)] : this.names();
    const connections = {};
    let ok = true;

    for (const connectionName of names) {
      const config = this.settings.connections[connectionName];
      if (!config) {
        connections[connectionName] = { ok: false, state: 'not-configured' };
        ok = false;
        continue;
      }
      if (!config.enabled) {
        const entryOk = !config.required;
        connections[connectionName] = { ok: entryOk, state: 'disabled', required: config.required };
        if (!entryOk) ok = false;
        continue;
      }

      if (isServerType(config.type)) {
        const server = this._serverFor(connectionName);
        const requireListening = options.requireListening ?? config.autoStart;
        if (!server) {
          const entryOk = !requireListening && !config.required;
          connections[connectionName] = { ok: entryOk, state: 'lazy', required: config.required, requireListening };
          if (!entryOk) ok = false;
          continue;
        }
        const health = server.health?.() || { ok: server.state !== 'failed' && server.state !== 'closed', state: server.state };
        const listening = server.state === 'listening';
        const entryOk = health.ok !== false && (!requireListening || listening);
        connections[connectionName] = { ...health, ok: entryOk, listening, required: config.required, address: addressSummary(server.address?.(), config) };
        if (!entryOk && (config.required || requireListening)) ok = false;
      } else {
        const client = this._clientFor(connectionName);
        const requireConnected = options.requireConnected ?? config.autoConnect;
        if (!client) {
          const entryOk = !requireConnected && !config.required;
          connections[connectionName] = { ok: entryOk, state: 'lazy', required: config.required, requireConnected };
          if (!entryOk) ok = false;
          continue;
        }
        const health = client.health?.() || { ok: !['failed', 'closed'].includes(client.state || client.status), state: client.state || client.status };
        const connectedState = ['ready', 'connected'].includes(client.state || client.status);
        const entryOk = health.ok !== false && (!requireConnected || connectedState);
        connections[connectionName] = { ...health, ok: entryOk, connected: connectedState, required: config.required };
        if (!entryOk && (config.required || requireConnected)) ok = false;
      }
    }

    return { ok, enabled: true, required: this.settings.required, default: this.defaultName, connections, checkedAt: Date.now() };
  }

  health(name = null, options = {}) {
    return this.readiness(name, options);
  }

  metrics() {
    const connections = {};
    for (const name of this.names()) {
      const server = this._serverFor(name);
      const client = this._clientFor(name);
      const skin = this._skins.get(name) || server?.tcpSkin;
      connections[name] = {
        server: server?.metricsSnapshot?.() || null,
        skin: skin?.metricsSnapshot?.() || null,
        client: client?.metricsSnapshot?.() || client?.snapshot?.()?.metrics || null,
        pressure: server?.pressure?.() || client?.pressure?.() || skin?.pressure?.() || null,
      };
    }
    return { provider: this.providerMetrics.snapshot(), connections, timestamp: Date.now() };
  }

  prometheus() {
    const sections = [this.providerMetrics.toPrometheus()];
    for (const name of this.names()) {
      const server = this._serverFor(name);
      const skin = this._skins.get(name) || server?.tcpSkin;
      const registry = skin?.metrics || server?.metrics;
      const text = formatPrometheus(registry);
      if (text) sections.push(`# RawNode TCP connection: ${name}\n${text}`);
    }
    return sections.filter(Boolean).join('\n');
  }

  diagnostics() {
    const base = super.snapshot();
    const connections = {};
    for (const name of this.names()) {
      const server = this._serverFor(name);
      const client = this._clientFor(name);
      connections[name] = {
        configured: redactTcpConfig(this.settings.connections[name]),
        server: server ? new TcpDiagnostics(server, { config: this.settings.connections[name] }).snapshot() : null,
        client: client?.snapshot?.() || null,
      };
    }
    return deepFreeze(redactProviderConfig({
      provider: {
        version: PROVIDER_VERSION,
        createdAt: this.createdAt,
        uptimeMs: Date.now() - this.createdAt,
        closed: this.closed,
        default: this.defaultName,
      },
      manager: base,
      health: this.health(),
      metrics: this.metrics(),
      flightRecorder: this.flightRecorder.snapshot(),
      settings: this.publicConfig(),
      connections,
      process: {
        pid: process.pid,
        uptime: process.uptime(),
        memory: process.memoryUsage(),
        node: process.versions.node,
      },
      timestamp: Date.now(),
    }));
  }

  async inspect(options = {}) {
    return {
      health: this.health(options.connection || null, options),
      metrics: this.metrics(),
      diagnostics: this.diagnostics(),
    };
  }

  snapshot() {
    return {
      ...super.snapshot(),
      provider: {
        version: PROVIDER_VERSION,
        enabled: this.settings.enabled,
        profile: this.settings.profile,
        environment: this.settings.environment,
      },
      readiness: this.readiness(),
    };
  }

  ref() {
    for (const resource of this._ownedResources) resource?.ref?.();
    return this;
  }

  unref() {
    for (const resource of this._ownedResources) resource?.unref?.();
    return this;
  }

  async close(options = {}) {
    if (this._providerClosePromise) return this._providerClosePromise;
    this._providerClosePromise = (async () => {
      this._record('close_started', { reason: options.reason || 'close' });
      try {
        const canonical = new Set([...this._clients.values(), ...this._servers.values(), ...this._skins.values(), ...this._routers.values()]);
        const transient = Array.from(this._ownedResources).filter((resource) => !canonical.has(resource));
        await Promise.allSettled(transient.map((resource) => resource?.close?.({
          graceful: options.graceful !== false,
          timeoutMs: options.timeoutMs ?? this.settings.lifecycle.shutdownTimeoutMs,
          forceCloseTimeoutMs: options.forceCloseTimeoutMs ?? this.settings.lifecycle.forceCloseTimeoutMs,
        })));
        await withTimeout(
          super.close({
            graceful: options.graceful !== false,
            timeoutMs: options.timeoutMs ?? this.settings.lifecycle.shutdownTimeoutMs,
            forceCloseTimeoutMs: options.forceCloseTimeoutMs ?? this.settings.lifecycle.forceCloseTimeoutMs,
          }),
          (options.timeoutMs ?? this.settings.lifecycle.shutdownTimeoutMs) + (options.forceCloseTimeoutMs ?? this.settings.lifecycle.forceCloseTimeoutMs) + 1_000,
          'TCP manager shutdown',
          { code: 'TCP_PROVIDER_SHUTDOWN_TIMEOUT', unref: this.settings.lifecycle.unrefTimers },
        );
      } finally {
        for (const bridge of this._bridges.values()) {
          try { bridge.close(); } catch {}
        }
        for (const bridge of this._legacyBridges.values()) {
          try { bridge.close(); } catch {}
        }
        this._bridges.clear();
        this._legacyBridges.clear();
        this._ownedResources.clear();
        this._transientServers.clear();
        this._transientClients.clear();
        this._record('close_completed', { reason: options.reason || 'close' });
      }
    })();
    return this._providerClosePromise;
  }

  closeAll(options = {}) { return this.close(options); }
}

/* -------------------------------------------------------------------------- */
/* Service provider                                                            */
/* -------------------------------------------------------------------------- */

const COMMANDS = Object.freeze([
  ['doctor', TcpDoctorCommand],
  ['routes', TcpRoutesCommand],
  ['events', TcpEventsCommand],
  ['connections', TcpConnectionsCommand],
  ['bench', TcpBenchCommand],
  ['protocol', TcpProtocolCommand],
  ['make-controller', MakeTcpControllerCommand],
  ['make-handler', MakeTcpHandlerCommand],
  ['make-middleware', MakeTcpMiddlewareCommand],
  ['make-policy', MakeTcpPolicyCommand],
]);

export class TcpServiceProvider extends TransportProviderBase {
  static dependencies = ['app'];
  static priority = 10;
  static deferred = false;
  static provides = [
    'tcp', 'tcp.io', 'io.tcp', 'tcp.manager', 'tcp.facade', 'tcp.router',
    'tcp.server', 'tcp.secureServer', 'tcp.hybridServer', 'tcp.secureHybridServer',
    'tcp.client', 'tcp.secureClient', 'tcp.rpcClient', 'tcp.listen', 'tcp.connect',
    'tcp.prepare', 'tcp.prepareAll', 'tcp.startAll', 'tcp.close', 'tcp.closeAll',
    'tcp.broadcast', 'tcp.to', 'tcp.connection', 'tcp.health', 'tcp.ready',
    'tcp.inspect', 'tcp.metrics', 'tcp.prometheus', 'tcp.diagnostics',
    'tcp.settings', 'tcp.config', 'tcp.options', 'tcp.names', 'tcp.primitives', 'tcp.module',
    'tcp.startCluster',
  ];

  constructor(app) {
    super(app, { transport: 'tcp' });
    this._settings = null;
    this._manager = null;
    this._shutdownPromise = null;
    this._readinessRegistry = null;
    this._readinessName = null;
  }

  register() {
    const config = this.app.resolve('config');
    const logger = resolveLogger(this.app);
    const dependencies = {
      container: this.app.container || this.app,
      logger,
      httpApp: safeResolve(this.app, 'http.app', null) || safeResolve(this.app, 'http', null),
      udpApp: safeResolve(this.app, 'udp', null),
    };
    const settings = normalizeTcpSettings(config, dependencies);
    const manager = new RawNodeTcpManager(this.app, settings, dependencies);

    this._settings = settings;
    this._manager = manager;

    this._bindCore(manager, settings);
    this._bindPrimitives(manager);
    this._bindCommands(settings);
    this._bindApplicationHelpers(manager, settings);
    this._tagServices(settings);

    Tcp.setApplication(this.app);

    // <rawnode-tcp-studio:register>
    this.tcpStudio = installTcpStudio(
      this.app,
      {
        provider: this,
        manager: this._manager,
        providerSettings: this._settings,
      },
    );
    // </rawnode-tcp-studio:register>
  }

  _bindCore(manager, settings) {
    const app = this.app;
    const defaultName = settings.default;

    app.singleton('tcp.manager', () => manager);
    app.singleton('tcp', () => manager.skin(defaultName));
    bindAlias(app, 'tcp.io', 'tcp');
    bindAlias(app, 'io.tcp', 'tcp');
    app.singleton('tcp.facade', () => Tcp);

    // Flexible signatures preserve the historical object-only factories while
    // adding named connection support.
    app.singleton('tcp.router', () => (nameOrOptions = {}, maybeOptions = {}) => {
      if (typeof nameOrOptions === 'string') return manager.router(nameOrOptions, maybeOptions || {});
      const options = nameOrOptions || {};
      const router = new ExpressSkin({
        ...options,
        container: options.container || app.container || app,
        logger: options.logger || resolveLogger(app),
      });
      return manager._own(router, { kind: 'router', name: defaultName, transient: true });
    });

    app.singleton('tcp.server', () => (nameOrOptions = {}, maybeOptions = {}) => {
      if (typeof nameOrOptions === 'string') return manager.server(nameOrOptions, maybeOptions || {});
      const options = nameOrOptions || {};
      const raw = synchronizeServerOptions(
        manager.connectionConfig(defaultName, { ...options, type: 'server', driver: 'server' }),
        options,
        { port: settings.compatibility.legacyServerPort },
      );
      const server = new RawNodeServer(manager.skin(defaultName), raw);
      return manager._own(manager._observeServer(defaultName, server), {
        kind: 'server', name: defaultName, transient: true,
      });
    });

    app.singleton('tcp.secureServer', () => async (tlsOptions = {}, serverOptions = {}, name = defaultName) => {
      const prepared = await manager.prepare(name, {
        ...(serverOptions || {}),
        type: 'secure',
        driver: 'secure',
        tls: { ...(serverOptions?.tls || {}), ...(tlsOptions || {}) },
      });
      const synchronized = synchronizeServerOptions(prepared, serverOptions || {});
      const server = new SecureRawNodeServer(manager.skin(name), synchronized.tls || {}, synchronized);
      return manager._own(manager._observeServer(name, server), {
        kind: 'server', name, transient: true,
      });
    });

    app.singleton('tcp.hybridServer', () => (options = {}, name = defaultName) => {
      const raw = synchronizeServerOptions(
        manager.connectionConfig(name, { ...(options || {}), type: 'hybrid', driver: 'hybrid' }),
        options || {},
      );
      const server = new HybridServer(
        manager.skin(name),
        raw.httpApp || manager.dependencies.httpApp,
        raw.udpApp || manager.dependencies.udpApp,
        raw,
      );
      return manager._own(manager._observeServer(name, server), {
        kind: 'server', name, transient: true,
      });
    });

    app.singleton('tcp.secureHybridServer', () => async (tlsOptions = {}, serverOptions = {}, name = defaultName) => {
      const prepared = await manager.prepare(name, {
        ...(serverOptions || {}),
        type: 'secure-hybrid',
        driver: 'secure-hybrid',
        tls: { ...(serverOptions?.tls || {}), ...(tlsOptions || {}) },
      });
      const synchronized = synchronizeServerOptions(prepared, serverOptions || {});
      const server = new SecureHybridServer(
        manager.skin(name),
        synchronized.httpApp || manager.dependencies.httpApp,
        synchronized.udpApp || manager.dependencies.udpApp,
        synchronized.tls || {},
        synchronized,
      );
      return manager._own(manager._observeServer(name, server), {
        kind: 'server', name, transient: true,
      });
    });

    app.singleton('tcp.client', () => (nameOrOptions = defaultName, maybeOptions = {}) => {
      const name = typeof nameOrOptions === 'string' ? nameOrOptions : defaultName;
      const options = typeof nameOrOptions === 'string' ? maybeOptions : (nameOrOptions || {});
      return manager.client(name, options);
    });
    app.singleton('tcp.secureClient', () => (options = {}, name = defaultName) => manager.client(name, { ...options, client: { ...(options.client || {}), type: 'secure' } }));
    app.singleton('tcp.rpcClient', () => (options = {}, name = defaultName) => manager.client(name, { ...options, client: { ...(options.client || {}), type: 'rpc' } }));

    app.singleton('tcp.listen', () => async (nameOrOptions = defaultName, maybeOptions = {}) => {
      if (typeof nameOrOptions === 'string') return manager.listen(nameOrOptions, maybeOptions || {});

      let options;
      if (typeof nameOrOptions === 'number') options = { ...(isPlainObject(maybeOptions) ? maybeOptions : {}), port: nameOrOptions };
      else options = nameOrOptions || {};

      const testEnvironment = settings.environment === 'test';
      const allowInTests = options.allowInTests === true || parseBool(process.env.TCP_ALLOW_IN_TESTS, false);
      if (testEnvironment && !allowInTests) {
        log(resolveLogger(app), 'warn', '[TcpServiceProvider] tcp.listen() skipped in tests; pass allowInTests:true to bind a socket.');
        return null;
      }

      const {
        allowInTests: _allowInTests,
        serverOptions = {},
        tlsOptions = {},
        secure,
        ...direct
      } = options;
      const configured = settings.connections[defaultName];
      const explicitSecure = secure === undefined ? null : parseBool(secure, false);
      const type = explicitSecure === true
        ? 'secure'
        : (explicitSecure === false ? 'server' : configured.type);
      const overrides = {
        ...(serverOptions || {}),
        ...direct,
        type,
        driver: type,
      };
      if (isSecureType(type)) overrides.tls = { ...(serverOptions?.tls || {}), ...(configured.tls || {}), ...(tlsOptions || {}), ...(direct.tls || {}) };

      const prepared = await manager.prepare(defaultName, overrides);
      const synchronized = synchronizeServerOptions(prepared, { ...(serverOptions || {}), ...direct });
      const skin = manager.skin(defaultName);
      let server;
      if (type === 'secure' || type === 'tls') server = new SecureRawNodeServer(skin, synchronized.tls || {}, synchronized);
      else server = new RawNodeServer(skin, synchronized);
      manager._own(manager._observeServer(defaultName, server), {
        kind: 'server', name: defaultName, transient: true,
      });

      try {
        await withTimeout(
          server.listenAsync(synchronized.port, synchronized.host, synchronized.backlog),
          settings.lifecycle.listenTimeoutMs,
          `TCP listen [${defaultName}]`,
          { code: 'TCP_PROVIDER_LISTEN_TIMEOUT', unref: settings.lifecycle.unrefTimers },
        );
        manager._record('listen_succeeded', {
          connection: defaultName,
          type,
          address: addressSummary(server.address?.(), synchronized),
          legacyFactory: true,
        });
        manager._emit('tcp:manager:listening-ready', {
          connection: defaultName,
          type,
          address: addressSummary(server.address?.(), synchronized),
          legacyFactory: true,
        });
        return server;
      } catch (error) {
        try { await server.close({ graceful: false }); } catch {}
        throw error;
      }
    });

    app.singleton('tcp.connect', () => (nameOrOptions = defaultName, maybeOptions = {}) => {
      const name = typeof nameOrOptions === 'string' ? nameOrOptions : defaultName;
      const options = typeof nameOrOptions === 'string' ? maybeOptions : (nameOrOptions || {});
      return manager.connect(name, options);
    });

    app.singleton('tcp.prepare', () => (name = defaultName, options = {}) => manager.prepare(name, options));
    app.singleton('tcp.prepareAll', () => (options = {}) => manager.prepareAll(options));
    app.singleton('tcp.startAll', () => (options = {}) => manager.startAll(options));
    app.singleton('tcp.close', () => (name = defaultName, options = {}) => manager.removeConnection(name, { ...options, removeConfig: false }));
    app.singleton('tcp.closeAll', () => (options = {}) => manager.closeAll(options));

    app.singleton('tcp.broadcast', () => (event, data, name = defaultName) => manager.broadcast(event, data, name));
    app.singleton('tcp.to', () => (room, name = defaultName) => manager.to(room, name));
    app.singleton('tcp.connection', () => (id, name = defaultName) => manager.connection(id, name));

    app.singleton('tcp.health', () => (name = null, options = {}) => manager.health(name, options));
    app.singleton('tcp.ready', () => (name = null, options = {}) => manager.readiness(name, options));
    app.singleton('tcp.inspect', () => (options = {}) => manager.inspect(options));
    app.singleton('tcp.metrics', () => () => manager.metrics());
    app.singleton('tcp.prometheus', () => () => manager.prometheus());
    app.singleton('tcp.diagnostics', () => () => manager.diagnostics());

    app.singleton('tcp.settings', () => manager.publicConfig());
    app.singleton('tcp.config', () => manager.publicConfig());
    app.singleton('tcp.options', () => (name = defaultName, overrides = {}) => manager.connectionConfig(name, overrides));
    app.singleton('tcp.names', () => () => manager.names());
    app.singleton('tcp.startCluster', () => startCluster);
  }

  _bindPrimitives(manager) {
    const app = this.app;
    const primitives = Object.freeze({
      ...RawNodeTcp,
      RawNodeTcpManager,
      RawNodeServer,
      SecureRawNodeServer,
      HybridServer,
      SecureHybridServer,
      SocketSkin,
      ExpressSkin,
      TcpClient,
      SecureTcpClient,
      RpcClient,
      TcpManager,
      RawNodeTcpManager,
      Tcp,
      EventBridge,
      TcpConfiguration,
      normalizeTcpOptions,
      validateTcpOptions,
      redactTcpConfig,
      TcpHealth,
      TcpDiagnostics,
      TcpFlightRecorder,
      MetricsRegistry,
      RequestScope,
      AdmissionController,
      ConnectionRegistry,
      MemoryBudget,
      IngressController,
      WriteQueue,
      HandshakeAuthenticator,
      Authorizer,
      RoomPolicy,
      RateLimiter,
      TlsPolicy,
      SensitiveDataRedactor,
      startCluster,
    });

    app.singleton('tcp.module', () => RawNodeTcp);
    app.singleton('tcp.primitives', () => primitives);
    app.singleton('RawNodeTcpServer', () => RawNodeServer);
    app.singleton('SecureRawNodeTcpServer', () => SecureRawNodeServer);
    app.singleton('RawNodeHybridServer', () => HybridServer);
    app.singleton('RawNodeSecureHybridServer', () => SecureHybridServer);
    app.singleton('RawNodeTcpClient', () => TcpClient);
    app.singleton('RawNodeSecureTcpClient', () => SecureTcpClient);
    app.singleton('RawNodeRpcClient', () => RpcClient);
    app.singleton('RawNodeSocketSkin', () => SocketSkin);
    app.singleton('RawNodeExpressTcpSkin', () => ExpressSkin);
    app.singleton('RawNodeTcpManager', () => RawNodeTcpManager);
    app.singleton('TcpConfiguration', () => TcpConfiguration);
    app.singleton('TcpMetricsRegistry', () => MetricsRegistry);
    app.singleton('TcpHealth', () => TcpHealth);
    app.singleton('TcpDiagnostics', () => TcpDiagnostics);
    app.singleton('TcpFlightRecorder', () => TcpFlightRecorder);
    app.singleton('TcpRequestScope', () => RequestScope);

    const errors = Object.freeze({
      TcpError,
      TcpConfigurationError,
      TcpStateError,
      TcpAdmissionError,
      TcpProtocolError,
      TcpCapacityError,
      TcpTimeoutError,
      TcpAuthenticationError,
      TcpAuthorizationError,
      TcpClusterError,
      TcpDeliveryError,
      RawNodeTcpProviderError,
    });
    app.singleton('tcp.errors', () => errors);
    for (const [name, ErrorClass] of Object.entries(errors)) app.singleton(name, () => ErrorClass);

    // The manager binding is intentionally repeated as a direct primitive alias
    // for modules that type-hint the concrete provider-owned manager.
    app.singleton('tcp.provider.manager', () => manager);
  }

  _bindCommands(settings) {
    if (!settings.diagnostics.enabled || !settings.diagnostics.registerCommands) return;

    for (const [name, Command] of COMMANDS) {
      const canonical = `command.tcp.${name}`;
      const legacy = `tcp.command.${Command.name}`;
      this.app.singleton(canonical, () => new Command(this.app));
      bindAlias(this.app, legacy, canonical);
      tagBinding(this.app, canonical, COMMAND_TAG, 'command', 'tcp.command', 'tcp');
    }
  }

  _bindApplicationHelpers(manager, settings) {
    const app = this.app;
    if (typeof app.tcp !== 'function') app.tcp = (name = settings.default, options = {}) => manager.server(name, options);
    if (typeof app.tcpServer !== 'function') app.tcpServer = (name = settings.default, options = {}) => manager.server(name, options);
    if (typeof app.tcpIo !== 'function') app.tcpIo = (name = settings.default, options = {}) => manager.skin(name, options);
    if (typeof app.tcpRouter !== 'function') app.tcpRouter = (name = settings.default, options = {}) => manager.router(name, options);
    if (typeof app.tcpClient !== 'function') app.tcpClient = (name = settings.default, options = {}) => manager.client(name, options);
    if (typeof app.tcpListen !== 'function') app.tcpListen = (name = settings.default, options = {}) => manager.listen(name, options);
    if (typeof app.tcpConnect !== 'function') app.tcpConnect = (name = settings.default, options = {}) => manager.connect(name, options);
    if (typeof app.tcpHealth !== 'function') app.tcpHealth = (name = null, options = {}) => manager.health(name, options);
    if (typeof app.tcpReady !== 'function') app.tcpReady = (name = null, options = {}) => manager.readiness(name, options);
  }

  _tagServices(settings) {
    for (const key of ['tcp', 'tcp.manager', 'tcp.server']) tagBinding(this.app, key, 'tcp', 'transport', 'rawnode');
    for (const key of ['tcp.health', 'tcp.ready']) tagBinding(this.app, key, 'tcp', 'health', 'readiness', 'observability');
    for (const key of ['tcp.metrics', 'tcp.prometheus', 'tcp.diagnostics', 'tcp.inspect']) tagBinding(this.app, key, 'tcp', 'observability');
    for (const key of ['tcp.client', 'tcp.secureClient', 'tcp.rpcClient']) tagBinding(this.app, key, 'tcp', 'client', 'factory');
    if (Object.values(settings.connections).some((connection) => connection.clusterBroadcast)) tagBinding(this.app, 'tcp.manager', 'cluster');
  }

  _registerReadiness(manager, settings) {
    if (!settings.readiness.enabled) return;
    const registry = safeResolve(this.app, 'app.readiness', null);
    if (!registry || typeof registry.register !== 'function') return;

    const name = 'tcp';
    registry.register(name, () => manager.readiness(), {
      critical: settings.readiness.critical,
      timeoutMs: settings.readiness.timeoutMs,
      tags: ['readiness', 'transport', 'tcp'],
    });
    this._readinessRegistry = registry;
    this._readinessName = name;
  }

  async boot(context = {}) {
    // <rawnode-tcp-studio:boot>
    await this.tcpStudio?.boot?.({
      ...context,
      startTransports: false,
      startBackground: false,
    });
    // </rawnode-tcp-studio:boot>

    const manager = this._manager;
    const settings = this._settings;
    const logger = resolveLogger(this.app);
    const events = safeResolve(this.app, 'events', null);

    const transportAutoStart = context.startTransports ?? allowsTransportAutoStart(this.app);
    const backgroundAutoStart = context.startBackground ?? allowsBackgroundAutoStart(this.app);
    if (backgroundAutoStart) this.onShutdown(() => this._closeAllOnce('app:shutdown'));
    this._registerReadiness(manager, settings);

    safeDispatch(events, 'tcp:provider:booting', {
      enabled: settings.enabled,
      profile: settings.profile,
      environment: settings.environment,
      defaultConnection: settings.default,
      connections: manager.names(),
      autoStart: settings.autoStart,
    });

    if (!settings.enabled) {
      //if (settings.bootSummary) log(logger, 'info', '[TcpServiceProvider] disabled by TCP_ENABLED=false.');
      safeDispatch(events, 'tcp:provider:disabled', { required: settings.required, profile: settings.profile });
      if (settings.required) throw new RawNodeTcpProviderError('TCP is required but disabled.', { code: 'TCP_PROVIDER_REQUIRED_DISABLED' });
      return;
    }

    try {
      let prepared = { prepared: [], skipped: [], failed: [] };
      let started = { started: [], connected: [], skipped: [], failed: [] };

      if (settings.eagerPrepare) prepared = await manager.prepareAll({ failFast: settings.failFast });
      if (transportAutoStart && (settings.autoStart || Object.values(settings.connections).some((connection) => connection.autoStart || connection.autoConnect))) {
        started = await manager.startAll({ onlyAuto: true, failFast: settings.failFast, automatic: true });
      }

      let health = null;
      if (settings.healthCheckOnBoot) {
        health = await withTimeout(
          Promise.resolve(manager.readiness()),
          settings.healthTimeoutMs,
          'TCP provider health check',
          { code: 'TCP_PROVIDER_HEALTH_TIMEOUT', unref: settings.lifecycle.unrefTimers },
        );
        if (!health.ok && (settings.failFast || settings.required)) {
          throw new RawNodeTcpProviderError('TCP health check failed during provider boot.', {
            code: 'TCP_PROVIDER_HEALTH_CHECK_FAILED',
            meta: { health },
          });
        }
      }

      if (settings.bootSummary) {
        const summary = manager.names().map((name) => {
          const connection = settings.connections[name];
          const server = manager._servers.get(name);
          const client = manager._clients.get(name);
          const state = server?.state || client?.state || client?.status || (connection.autoStart || connection.autoConnect ? 'not-started' : 'lazy');
          return `${name}=${state}@${connection.host}:${connection.port}/${connection.type}/${connection.profile}`;
        }).join(', ');
        // log(logger, 'info', `[TcpServiceProvider] profile=${settings.profile}, enabled=${settings.enabled}, autoStart=${settings.autoStart}, connections=[${summary}]`);
        for (const warning of settings.warnings) log(logger, 'warn', `[TcpServiceProvider] ${warning}`);
      }

      safeDispatch(events, 'tcp:provider:ready', {
        profile: settings.profile,
        defaultConnection: settings.default,
        prepared,
        started,
        health,
      });
    } catch (error) {
      log(logger, 'error', '[TcpServiceProvider] boot failed:', error);
      safeDispatch(events, 'tcp:provider:failed', { error: safeError(error) });
      if (settings.failFast || settings.required) throw error;
    }
  }

  async teardown() {
    // <rawnode-tcp-studio:close>
    await this.tcpStudio?.close?.();
    // </rawnode-tcp-studio:close>

    await this._closeAllOnce('provider:teardown');
  }

  async _closeAllOnce(reason) {
    if (this._shutdownPromise) return this._shutdownPromise;
    if (!this._manager) return undefined;

    const logger = resolveLogger(this.app);
    const events = safeResolve(this.app, 'events', null);
    safeDispatch(events, 'tcp:provider:tearing-down', { reason });

    if (this._readinessRegistry && this._readinessName) {
      try { this._readinessRegistry.unregister?.(this._readinessName); } catch {}
      this._readinessRegistry = null;
      this._readinessName = null;
    }

    this._shutdownPromise = this._manager.closeAll({
      reason,
      graceful: true,
      timeoutMs: this._settings.lifecycle.shutdownTimeoutMs,
      forceCloseTimeoutMs: this._settings.lifecycle.forceCloseTimeoutMs,
    }).then(
      () => ({ ok: true }),
      (error) => {
        log(logger, 'warn', '[TcpServiceProvider] shutdown failed:', error?.message || error);
        safeDispatch(events, 'tcp:provider:teardown-failed', { reason, error: safeError(error) });
        return { ok: false, error: safeError(error) };
      },
    );

    const result = await this._shutdownPromise;
    if (Tcp.getApplication?.() === this.app) Tcp.setApplication(null);
    safeDispatch(events, 'tcp:provider:torn-down', { reason, result });
    return result;
  }
}

export default TcpServiceProvider;

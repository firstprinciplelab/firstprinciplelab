'use strict';

// src/foundation/providers/UnifiedServerServiceProvider.js
//
// Enterprise composition provider for RawNode Unified.
//
// The provider deliberately does not implement protocol engines. It resolves
// the existing HTTP, WebSocket, TCP, and UDP runtimes from the Foundation
// container, hands those exact instances to rawnode-unified, and owns only the
// shared listener/lifecycle coordinator created by Unified().

import path from 'node:path';
import { open } from 'node:fs/promises';
import { isIP } from 'node:net';

import {
  allowsBackgroundAutoStart,
  allowsTransportAutoStart,
  assertTransportStartAllowed,
} from '../lifecycle/InvocationContext.js';
import Unified, {
  normalizeUnifiedFactoryOptions,
  normalizeUnifiedStartOptions,
} from '#rawnode-unified';
import defaultConfig from '../../../config/unified.js';
import {
  UnifiedRoutesCommand,
  UnifiedStatsCommand,
} from '#unified/console/index.js';

/* -------------------------------------------------------------------------- */
/* Constants                                                                  */
/* -------------------------------------------------------------------------- */

const PROVIDER_ID = 'rawnode.unified.server';
const COMMAND_TAG = 'console.command';
const PROTOCOL_NAMES = Object.freeze(['http', 'websocket', 'tcp', 'udp']);
const TCP_SIDE_PROTOCOLS = Object.freeze(['http', 'websocket', 'tcp']);
const PROFILES = new Set(['compat', 'ultra', 'enterprise', 'production', 'safe', 'strict']);
const ENTERPRISE_PROFILES = new Set(['enterprise', 'production', 'safe', 'strict']);
const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enabled', 'enable']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disabled', 'disable']);
const PROMETHEUS_PREFIX_RE = /^[a-zA-Z_:][a-zA-Z0-9_:]*$/;
const PROVIDER_STATES = new Set([
  'registered', 'initializing', 'standby', 'booting', 'starting', 'listening',
  'draining', 'closing', 'closed', 'disabled', 'degraded', 'failed',
]);

const PROVIDER_DEPENDENCIES = Object.freeze([
  'ConfigServiceProvider',
  'HttpServerServiceProvider',
  'WebSocketServiceProvider',
  'TcpServiceProvider',
  'UdpServiceProvider',
]);

const DEFAULT_BINDINGS = Object.freeze({
  http: Object.freeze(['http.server.runtime', 'http.runtime', 'http.application', 'http.app']),
  websocket: Object.freeze(['ws', 'io', 'websocket']),
  tcp: Object.freeze(['tcp', 'tcp.io', 'io.tcp']),
  udp: Object.freeze(['udp', 'udp.app', 'udp.router']),
});

const PROTOCOL_SETTINGS_BINDINGS = Object.freeze({
  http: Object.freeze(['http.server.settings', 'http.server.config']),
  websocket: Object.freeze(['ws.settings', 'ws.config']),
  tcp: Object.freeze(['tcp.settings', 'tcp.config']),
  udp: Object.freeze(['udp.settings', 'udp.config']),
});

const SERVICE_BINDINGS = Object.freeze([
  'unified',
  'unified.app',
  'unified.runtime',
  'unified.manager',
  'unified.server',
  'unified.http',
  'unified.ws',
  'unified.tcp',
  'unified.udp',
  'unified.start',
  'unified.listen',
  'unified.drain',
  'unified.close',
  'unified.health',
  'unified.readiness',
  'unified.liveness',
  'unified.addresses',
  'unified.metrics',
  'unified.prometheus',
  'unified.diagnostics',
  'unified.snapshot',
  'unified.doctor',
  'unified.provider.state',
  'unified.provider.health',
  'unified.provider.metrics',
]);

/* -------------------------------------------------------------------------- */
/* Errors                                                                     */
/* -------------------------------------------------------------------------- */

export class UnifiedServerProviderError extends Error {
  constructor(message, options = {}) {
    super(String(message || 'RawNode Unified provider error'), options.cause ? { cause: options.cause } : undefined);
    this.name = 'UnifiedServerProviderError';
    this.code = options.code || 'UNIFIED_PROVIDER_ERROR';
    this.status = Number(options.status || 500);
    this.phase = options.phase || null;
    this.details = options.details && typeof options.details === 'object'
      ? cloneValue(options.details)
      : null;
    if (Error.captureStackTrace) Error.captureStackTrace(this, this.constructor);
  }

  toJSON() {
    return {
      name: this.name,
      code: this.code,
      message: this.message,
      status: this.status,
      phase: this.phase,
      details: this.details,
    };
  }
}

/* -------------------------------------------------------------------------- */
/* Safe value/config helpers                                                  */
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
    if (!BLOCKED_KEYS.has(key)) output[key] = cloneValue(item, seen);
  }
  return output;
}

function deepMerge(...sources) {
  const output = Object.create(null);
  for (const source of sources) {
    if (!isPlainObject(source)) continue;
    for (const [key, value] of Object.entries(source)) {
      if (BLOCKED_KEYS.has(key)) continue;
      if (isPlainObject(value)) {
        output[key] = deepMerge(isPlainObject(output[key]) ? output[key] : {}, value);
      } else if (Array.isArray(value)) {
        output[key] = value.map((item) => cloneValue(item));
      } else {
        output[key] = value;
      }
    }
  }
  return output;
}

function deepFreeze(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;

  // Buffers, TLS SecureContext values, sockets, servers, and other host
  // objects must not be frozen. Object.freeze(Buffer) throws on modern Node.js
  // when the typed array contains elements. Only recursively freeze provider-
  // owned configuration graphs (plain objects and arrays).
  if (!Array.isArray(value) && !isPlainObject(value)) return value;

  seen.add(value);
  for (const child of Object.values(value)) deepFreeze(child, seen);
  return Object.freeze(value);
}

function deepGet(object, key, fallback = undefined) {
  if (!object || !key) return fallback;
  let current = object;
  for (const part of String(key).split('.')) {
    if (BLOCKED_KEYS.has(part) || current == null) return fallback;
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

function envString(name, fallback = undefined) {
  const value = process.env[name];
  if (value == null) return fallback;
  const normalized = String(value).trim();
  return normalized || fallback;
}

function envBool(name, fallback = false) {
  const value = envString(name, undefined);
  return value === undefined ? fallback : parseBool(value, fallback);
}

function toInteger(value, fallback, min = Number.MIN_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER) {
  if (value == null || value === '') return fallback;
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < min || number > max) return fallback;
  return number;
}

function envInt(name, fallback, min = Number.MIN_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER) {
  return toInteger(envString(name, undefined), fallback, min, max);
}

function normalizeList(value, fallback = []) {
  if (value == null || value === '' || value === false) return fallback.slice();
  const values = Array.isArray(value) ? value : String(value).split(',');
  return Array.from(new Set(values.map((entry) => String(entry).trim()).filter(Boolean)));
}

function normalizeTrustPolicy(value, fallback = false) {
  if (value == null || value === '') return fallback;
  if (value === true || value === false || typeof value === 'function') return value;
  if (Array.isArray(value)) return normalizeList(value, []);
  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return normalizeList(value, []);
}

function normalizeProfile(value, fallback = 'compat') {
  const profile = String(value || fallback).trim().toLowerCase();
  if (!PROFILES.has(profile)) {
    throw new UnifiedServerProviderError(`Unsupported RawNode Unified profile [${profile}].`, {
      code: 'UNIFIED_PROFILE_INVALID',
      phase: 'configuration',
      details: { profile, supported: Array.from(PROFILES) },
    });
  }
  return profile;
}

function safeError(error) {
  if (!error) return null;
  return {
    name: error.name || 'Error',
    code: error.code || null,
    message: error.message || String(error),
    phase: error.phase || null,
    details: error.details ? cloneValue(error.details) : null,
  };
}

function promiseLike(value) {
  return value != null && typeof value.then === 'function';
}

function withTimeout(work, timeoutMs, operation) {
  const timeout = Math.max(0, Number(timeoutMs) || 0);
  if (!timeout) return Promise.resolve(work);

  let timer = null;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new UnifiedServerProviderError(
      `${operation} timed out after ${timeout}ms.`,
      {
        code: 'UNIFIED_PROVIDER_TIMEOUT',
        phase: operation,
        details: { timeoutMs: timeout, operation },
      },
    )), timeout);
    timer.unref?.();
  });

  return Promise.race([
    Promise.resolve(work).finally(() => { if (timer) clearTimeout(timer); }),
    timeoutPromise,
  ]);
}

/* -------------------------------------------------------------------------- */
/* Container/log/event helpers                                                */
/* -------------------------------------------------------------------------- */

function hasBinding(app, key) {
  try {
    if (typeof app?.bound === 'function') return !!app.bound(key);
    if (typeof app?.container?.bound === 'function') return !!app.container.bound(key);
    if (typeof app?.container?.has === 'function') return !!app.container.has(key);
    if (typeof app?.has === 'function') return !!app.has(key);
  } catch {}
  return false;
}

function safeResolve(app, key, fallback = null) {
  try {
    const value = app?.resolve?.(key);
    return value === undefined ? fallback : value;
  } catch {
    return fallback;
  }
}

function resolveBound(app, key) {
  if (!hasBinding(app, key)) return null;
  try {
    return app.resolve(key);
  } catch (cause) {
    throw new UnifiedServerProviderError(`Failed to resolve required service binding [${key}].`, {
      code: 'UNIFIED_DEPENDENCY_RESOLUTION_FAILED',
      phase: 'dependency-resolution',
      cause,
      details: { binding: key },
    });
  }
}

function resolveFirstBound(app, keys) {
  for (const key of keys) {
    if (!hasBinding(app, key)) continue;
    const value = resolveBound(app, key);
    if (value != null) return { binding: key, value };
  }
  return { binding: null, value: null };
}

function resolveFirstSettings(app, keys) {
  for (const key of keys) {
    if (!hasBinding(app, key)) continue;
    const value = safeResolve(app, key, null);
    if (value && typeof value === 'object') return { binding: key, value };
  }
  return { binding: null, value: null };
}

function bindSingleton(app, key, factory) {
  if (hasBinding(app, key)) return false;
  if (typeof app?.singleton === 'function') app.singleton(key, factory);
  else if (typeof app?.container?.singleton === 'function') app.container.singleton(key, factory);
  else throw new UnifiedServerProviderError(`Application cannot register singleton [${key}].`, {
    code: 'UNIFIED_CONTAINER_SINGLETON_UNSUPPORTED',
    phase: 'register',
    details: { binding: key },
  });
  return true;
}

function bindTransient(app, key, factory) {
  if (hasBinding(app, key)) return false;
  if (typeof app?.transient === 'function') app.transient(key, factory);
  else if (typeof app?.bind === 'function') app.bind(key, factory, 'transient');
  else if (typeof app?.container?.bind === 'function') app.container.bind(key, factory, 'transient');
  else throw new UnifiedServerProviderError(`Application cannot register transient binding [${key}].`, {
    code: 'UNIFIED_CONTAINER_BIND_UNSUPPORTED',
    phase: 'register',
    details: { binding: key },
  });
  return true;
}

function bindInstance(app, key, value) {
  if (hasBinding(app, key)) return false;
  if (typeof app?.instance === 'function') app.instance(key, value);
  else if (typeof app?.container?.instance === 'function') app.container.instance(key, value);
  else throw new UnifiedServerProviderError(`Application cannot register instance [${key}].`, {
    code: 'UNIFIED_CONTAINER_INSTANCE_UNSUPPORTED',
    phase: 'register',
    details: { binding: key },
  });
  return true;
}

function bindAlias(app, alias, original) {
  if (hasBinding(app, alias)) return false;
  try {
    if (typeof app?.alias === 'function') app.alias(alias, original);
    else if (typeof app?.container?.alias === 'function') app.container.alias(alias, original);
    else return bindSingleton(app, alias, () => app.resolve(original));
    return true;
  } catch {
    return bindSingleton(app, alias, () => app.resolve(original));
  }
}

function tagBinding(app, key, ...tags) {
  try {
    const target = app?.container || app;
    target?.tag?.(key, ...tags);
  } catch {}
}

function createLogger(value) {
  const logger = value && typeof value === 'object' ? value : console;
  const noop = () => {};
  return {
    debug: typeof logger.debug === 'function' ? logger.debug.bind(logger) : noop,
    info: typeof logger.info === 'function'
      ? logger.info.bind(logger)
      : (typeof logger.log === 'function' ? logger.log.bind(logger) : noop),
    warn: typeof logger.warn === 'function'
      ? logger.warn.bind(logger)
      : (typeof logger.log === 'function' ? logger.log.bind(logger) : noop),
    error: typeof logger.error === 'function'
      ? logger.error.bind(logger)
      : (typeof logger.log === 'function' ? logger.log.bind(logger) : noop),
  };
}

function dispatchFrameworkEvent(app, event, ...args) {
  const events = safeResolve(app, 'events', null);
  try {
    const result = typeof events?.dispatch === 'function'
      ? events.dispatch(event, ...args)
      : (typeof events?.emit === 'function' ? events.emit(event, ...args) : undefined);
    if (promiseLike(result)) result.catch(() => {});
    return result;
  } catch {
    return undefined;
  }
}

/* -------------------------------------------------------------------------- */
/* Provider configuration                                                     */
/* -------------------------------------------------------------------------- */

function runtimeInputFrom(raw, profile, explicit = {}) {
  const explicitListen = isPlainObject(explicit.listen) ? explicit.listen : {};
  const listen = deepMerge(raw.listen || {}, {
    // `listen.*` is canonical. Explicit legacy top-level aliases remain
    // supported, but imported default aliases must never overwrite a nested
    // application override such as `listen.port: 0`.
    host: firstDefined(explicitListen.host, explicit.host, raw.listen?.host, raw.host),
    port: firstDefined(explicitListen.port, explicit.port, raw.listen?.port, raw.port),
    backlog: firstDefined(explicitListen.backlog, explicit.backlog, raw.listen?.backlog, raw.backlog),
    ipv6Only: firstDefined(explicitListen.ipv6Only, explicit.ipv6Only, raw.listen?.ipv6Only, raw.ipv6Only),
    reusePort: firstDefined(explicitListen.reusePort, explicit.reusePort, raw.listen?.reusePort, raw.reusePort),
    reuseAddr: firstDefined(explicitListen.reuseAddr, explicit.reuseAddr, raw.listen?.reuseAddr, raw.reuseAddr),
  });

  return {
    profile,
    listen,
    host: listen.host,
    port: listen.port,
    backlog: listen.backlog,
    ipv6Only: listen.ipv6Only,
    reusePort: listen.reusePort,
    reuseAddr: listen.reuseAddr,
    protocols: cloneValue(raw.protocols || {}),
    protocolProfiles: cloneValue(raw.protocolProfiles || {}),
    startup: cloneValue(raw.startup || {}),
    lifecycle: cloneValue(raw.lifecycle || {}),
    shutdown: cloneValue(raw.shutdown || {}),
    classification: cloneValue(raw.classification || {}),
    proxyProtocol: cloneValue(raw.proxyProtocol || {}),
    tls: cloneValue(raw.tls || {}),
    http2: cloneValue(raw.http2 || {}),
    stun: cloneValue(raw.stun || {}),
    http: cloneValue(raw.http || {}),
    websocket: cloneValue(raw.websocket || raw.ws || {}),
    tcp: cloneValue(raw.tcp || {}),
    udp: cloneValue(raw.udp || {}),
    observability: cloneValue(raw.observability || {}),
    plugins: Array.isArray(raw.plugins) ? raw.plugins.slice() : [],
    closeExternal: firstDefined(raw.closeExternal, raw.lifecycle?.closeExternal, raw.shutdown?.closeExternal),
  };
}

export function normalizeUnifiedProviderSettings(config = null, context = {}) {
  const environment = String(
    context.environment
      || process.env.APP_ENV
      || process.env.NODE_ENV
      || 'development',
  ).trim().toLowerCase();
  const production = environment === 'production';

  const configured = isPlainObject(configGet(config, 'unified', {}))
    ? configGet(config, 'unified', {})
    : {};
  const providerOverlay = deepMerge(
    isPlainObject(configGet(config, 'unifiedServer', {})) ? configGet(config, 'unifiedServer', {}) : {},
    isPlainObject(configGet(config, 'unified.server', {})) ? configGet(config, 'unified.server', {}) : {},
  );
  const explicit = deepMerge(configured, providerOverlay);
  const raw = deepMerge(defaultConfig || {}, explicit);

  const profile = normalizeProfile(
    firstDefined(envString('UNIFIED_PROFILE'), explicit.profile, raw.profile),
    production ? 'enterprise' : 'compat',
  );
  const enterprise = ENTERPRISE_PROFILES.has(profile);

  // Compatibility aliases are evaluated from the explicit application config
  // before imported defaults. This prevents a default canonical value such as
  // `integration.reuseTcpRuntime: true` from masking an explicitly supplied
  // legacy aggregate alias such as `integration.reuseProtocolRuntimes: false`.
  // Explicit canonical keys still win over their compatibility aliases.
  const explicitIntegration = isPlainObject(explicit.integration) ? explicit.integration : {};
  const explicitProvider = isPlainObject(explicit.provider) ? explicit.provider : {};
  const explicitHealth = isPlainObject(explicit.health) ? explicit.health : {};
  const explicitReadiness = isPlainObject(explicit.readiness) ? explicit.readiness : {};
  const explicitDiagnostics = isPlainObject(explicit.diagnostics) ? explicit.diagnostics : {};

  const integrationRaw = isPlainObject(raw.integration) ? raw.integration : {};
  const providerRaw = isPlainObject(raw.provider) ? raw.provider : {};
  const lifecycleRaw = isPlainObject(raw.lifecycle) ? raw.lifecycle : {};
  const healthRaw = isPlainObject(raw.health) ? raw.health : {};
  const readinessRaw = deepMerge(healthRaw, isPlainObject(raw.readiness) ? raw.readiness : {});
  const signalsRaw = isPlainObject(raw.signals) ? raw.signals : {};
  const eventsRaw = isPlainObject(raw.events) ? raw.events : {};
  const diagnosticsRaw = isPlainObject(raw.diagnostics) ? raw.diagnostics : {};

  const enabled = envBool(
    'UNIFIED_ENABLED',
    parseBool(firstDefined(explicit.enabled, raw.enabled), true),
  );
  const required = envBool(
    'UNIFIED_REQUIRED',
    parseBool(firstDefined(explicit.required, explicitProvider.required, raw.required, providerRaw.required), false),
  );
  const autoStart = envBool(
    'UNIFIED_AUTO_START',
    parseBool(firstDefined(explicit.autoStart, raw.autoStart), false),
  );
  const failFast = envBool(
    'UNIFIED_FAIL_FAST',
    parseBool(firstDefined(explicit.failFast, explicitProvider.failFast, raw.failFast, providerRaw.failFast), production || required),
  );
  const strictConfig = envBool(
    'UNIFIED_STRICT_CONFIG',
    parseBool(firstDefined(explicit.strictConfig, explicitProvider.strictConfig, raw.strictConfig, providerRaw.strictConfig), production),
  );
  const bootSummary = envBool(
    'UNIFIED_BOOT_SUMMARY',
    parseBool(firstDefined(explicit.bootSummary, explicitProvider.bootSummary, raw.bootSummary, providerRaw.bootSummary), environment !== 'test'),
  );

  const bindingOverrides = isPlainObject(explicitIntegration.bindings)
    ? deepMerge(integrationRaw.bindings || {}, explicitIntegration.bindings)
    : (isPlainObject(integrationRaw.bindings) ? integrationRaw.bindings : {});
  const bindings = Object.create(null);
  for (const protocol of PROTOCOL_NAMES) {
    bindings[protocol] = Object.freeze(normalizeList(
      bindingOverrides[protocol],
      DEFAULT_BINDINGS[protocol],
    ));
  }

  const runtimeInput = runtimeInputFrom(raw, profile, explicit);
  if (isPlainObject(runtimeInput.proxyProtocol)) {
    runtimeInput.proxyProtocol.trusted = normalizeTrustPolicy(
      firstDefined(runtimeInput.proxyProtocol.trusted, runtimeInput.proxyProtocol.trustedProxies),
      false,
    );
  }

  const settings = {
    providerId: PROVIDER_ID,
    environment,
    production,
    enabled,
    required,
    autoStart,
    failFast,
    strictConfig,
    bootSummary,
    profile,

    integration: {
      bindings,
      reuseHttpRuntime: envBool(
        'UNIFIED_REUSE_HTTP_RUNTIME',
        parseBool(firstDefined(explicitIntegration.reuseHttpRuntime, integrationRaw.reuseHttpRuntime), true),
      ),
      reuseWebSocketRuntime: envBool(
        'UNIFIED_REUSE_WS_RUNTIME',
        parseBool(
          firstDefined(
            explicitIntegration.reuseWebSocketRuntime,
            explicitIntegration.reuseWsRuntime,
            explicitIntegration.reuseProtocolRuntimes,
            integrationRaw.reuseWebSocketRuntime,
            integrationRaw.reuseWsRuntime,
            integrationRaw.reuseProtocolRuntimes,
          ),
          true,
        ),
      ),
      reuseTcpRuntime: envBool(
        'UNIFIED_REUSE_TCP_RUNTIME',
        parseBool(firstDefined(explicitIntegration.reuseTcpRuntime, explicitIntegration.reuseProtocolRuntimes, integrationRaw.reuseTcpRuntime, integrationRaw.reuseProtocolRuntimes), true),
      ),
      reuseUdpRuntime: envBool(
        'UNIFIED_REUSE_UDP_RUNTIME',
        parseBool(firstDefined(explicitIntegration.reuseUdpRuntime, explicitIntegration.reuseProtocolRuntimes, integrationRaw.reuseUdpRuntime, integrationRaw.reuseProtocolRuntimes), true),
      ),
      requireExistingRuntimes: envBool(
        'UNIFIED_REQUIRE_EXISTING_RUNTIMES',
        parseBool(firstDefined(explicitIntegration.requireExistingRuntimes, integrationRaw.requireExistingRuntimes), production),
      ),
      requireHttpRuntime: envBool(
        'UNIFIED_REQUIRE_HTTP_RUNTIME',
        parseBool(firstDefined(explicitIntegration.requireHttpRuntime, integrationRaw.requireHttpRuntime), true),
      ),
      rejectStandaloneListeners: envBool(
        'UNIFIED_REJECT_STANDALONE_LISTENERS',
        parseBool(
          firstDefined(
            explicitIntegration.rejectStandaloneListeners,
            explicitIntegration.preventStandaloneAutoStart,
            integrationRaw.rejectStandaloneListeners,
            integrationRaw.preventStandaloneAutoStart,
          ),
          true,
        ),
      ),
      enforceSameNumericPort: envBool(
        'UNIFIED_ENFORCE_SAME_PORT',
        parseBool(firstDefined(explicitIntegration.enforceSameNumericPort, integrationRaw.enforceSameNumericPort), true),
      ),
      enforceProtocolProfiles: envBool(
        'UNIFIED_ENFORCE_PROTOCOL_PROFILES',
        parseBool(firstDefined(explicitIntegration.enforceProtocolProfiles, integrationRaw.enforceProtocolProfiles), production || strictConfig),
      ),
      bridgeEvents: envBool(
        'UNIFIED_BRIDGE_EVENTS',
        parseBool(firstDefined(explicitIntegration.bridgeEvents, explicit.events?.enabled, integrationRaw.bridgeEvents, eventsRaw.enabled), true),
      ),
      bridgeClassificationEvents: envBool(
        'UNIFIED_BRIDGE_CLASSIFICATION_EVENTS',
        parseBool(firstDefined(explicitIntegration.bridgeClassificationEvents, explicit.events?.classification, integrationRaw.bridgeClassificationEvents, eventsRaw.classification), false),
      ),
      exposeApplicationHelpers: envBool(
        'UNIFIED_APPLICATION_HELPERS',
        parseBool(firstDefined(explicitIntegration.exposeApplicationHelpers, integrationRaw.exposeApplicationHelpers), true),
      ),
    },

    lifecycle: {
      startupTimeoutMs: envInt(
        'UNIFIED_STARTUP_TIMEOUT_MS',
        toInteger(lifecycleRaw.startupTimeoutMs, 30_000, 1, 600_000),
        1,
        600_000,
      ),
      shutdownTimeoutMs: envInt(
        'UNIFIED_SHUTDOWN_TIMEOUT_MS',
        toInteger(
          firstDefined(lifecycleRaw.shutdownTimeoutMs, raw.shutdown?.timeoutMs),
          15_000,
          1,
          600_000,
        ),
        1,
        600_000,
      ),
      forceCloseTimeoutMs: envInt(
        'UNIFIED_FORCE_CLOSE_TIMEOUT_MS',
        toInteger(
          firstDefined(lifecycleRaw.forceCloseTimeoutMs, raw.shutdown?.forceCloseTimeoutMs),
          2_000,
          0,
          120_000,
        ),
        0,
        120_000,
      ),
      throwOnShutdownError: envBool(
        'UNIFIED_THROW_ON_SHUTDOWN_ERROR',
        parseBool(lifecycleRaw.throwOnShutdownError, false),
      ),
      providerShutdownTimeoutMs: envInt(
        'UNIFIED_PROVIDER_SHUTDOWN_TIMEOUT_MS',
        toInteger(
          providerRaw.shutdownTimeoutMs,
          toInteger(
            firstDefined(lifecycleRaw.shutdownTimeoutMs, raw.shutdown?.timeoutMs),
            15_000,
            1,
            600_000,
          ) + toInteger(
            firstDefined(lifecycleRaw.forceCloseTimeoutMs, raw.shutdown?.forceCloseTimeoutMs),
            2_000,
            0,
            120_000,
          ) + 1_000,
          1,
          900_000,
        ),
        1,
        900_000,
      ),
    },

    readiness: {
      enabled: envBool(
        'UNIFIED_READINESS',
        parseBool(firstDefined(explicitReadiness.enabled, explicitIntegration.registerHealth, explicitHealth.enabled, explicitHealth.registerHealth, readinessRaw.enabled, integrationRaw.registerHealth), true),
      ),
      name: String(firstDefined(
        envString('UNIFIED_READINESS_NAME'),
        explicitReadiness.name,
        explicitReadiness.binding,
        explicitHealth.name,
        explicitHealth.binding,
        readinessRaw.name,
        readinessRaw.binding,
        'unified.transport',
      )),
      critical: envBool(
        'UNIFIED_READINESS_CRITICAL',
        parseBool(firstDefined(explicitReadiness.critical, explicitHealth.critical, readinessRaw.critical), required || autoStart),
      ),
      timeoutMs: envInt(
        'UNIFIED_READINESS_TIMEOUT_MS',
        toInteger(firstDefined(explicitReadiness.timeoutMs, explicitHealth.timeoutMs, readinessRaw.timeoutMs), 2_000, 1, 120_000),
        1,
        120_000,
      ),
      requireListening: envBool(
        'UNIFIED_READINESS_REQUIRE_LISTENING',
        parseBool(firstDefined(explicitReadiness.requireListening, explicitReadiness.requireReady, explicitHealth.requireListening, explicitHealth.requireReady, readinessRaw.requireListening, readinessRaw.requireReady), autoStart),
      ),
      liveness: envBool(
        'UNIFIED_LIVENESS',
        parseBool(firstDefined(explicitReadiness.liveness, explicitHealth.liveness, readinessRaw.liveness), true),
      ),
      livenessName: String(firstDefined(
        envString('UNIFIED_LIVENESS_NAME'),
        explicitReadiness.livenessName,
        explicitHealth.livenessName,
        readinessRaw.livenessName,
        'unified.liveness',
      )),
    },

    signals: {
      enabled: envBool(
        'UNIFIED_MANAGE_SIGNALS',
        envBool('UNIFIED_HANDLE_SIGNALS', parseBool(signalsRaw.enabled, false)),
      ),
      signals: Object.freeze(normalizeList(
        firstDefined(
          envString('UNIFIED_SIGNALS'),
          envString('UNIFIED_SHUTDOWN_SIGNALS'),
          signalsRaw.signals,
        ),
        ['SIGINT', 'SIGTERM'],
      )),
      timeoutMs: envInt(
        'UNIFIED_SIGNAL_TIMEOUT_MS',
        toInteger(signalsRaw.timeoutMs, 15_000, 1, 600_000),
        1,
        600_000,
      ),
      force: envBool('UNIFIED_SIGNAL_FORCE', parseBool(signalsRaw.force, true)),
      setExitCode: envBool(
        'UNIFIED_SIGNAL_SET_EXIT_CODE',
        parseBool(signalsRaw.setExitCode, true),
      ),
      exit: envBool(
        'UNIFIED_SIGNAL_EXIT',
        envBool('UNIFIED_SIGNAL_FORCE_EXIT', parseBool(signalsRaw.exit ?? signalsRaw.forceExit, false)),
      ),
    },

    diagnostics: {
      enabled: envBool(
        'UNIFIED_DIAGNOSTICS',
        parseBool(firstDefined(explicitDiagnostics.enabled, diagnosticsRaw.enabled), true),
      ),
      registerCommands: envBool(
        'UNIFIED_REGISTER_COMMANDS',
        parseBool(firstDefined(explicitDiagnostics.registerCommands, explicitProvider.registerCommands, diagnosticsRaw.registerCommands, providerRaw.registerCommands), true),
      ),
      strictProduction: envBool(
        'UNIFIED_STRICT_PRODUCTION',
        parseBool(firstDefined(explicitDiagnostics.strictProduction, explicitProvider.strictProduction, diagnosticsRaw.strictProduction, providerRaw.strictProduction, strictConfig), production),
      ),
      doctorOnBoot: envBool(
        'UNIFIED_DOCTOR_ON_BOOT',
        parseBool(firstDefined(explicitDiagnostics.doctorOnBoot, explicitProvider.doctorOnBoot, diagnosticsRaw.doctorOnBoot, providerRaw.doctorOnBoot), production || autoStart || required),
      ),
      doctorDeepOnBoot: envBool(
        'UNIFIED_DOCTOR_DEEP_ON_BOOT',
        parseBool(firstDefined(explicitDiagnostics.doctorDeepOnBoot, explicitProvider.doctorDeepOnBoot, diagnosticsRaw.doctorDeepOnBoot, providerRaw.doctorDeepOnBoot), false),
      ),
      healthCheckOnBoot: envBool(
        'UNIFIED_HEALTH_CHECK_ON_BOOT',
        parseBool(firstDefined(explicitDiagnostics.healthCheckOnBoot, explicitProvider.healthCheckOnBoot, diagnosticsRaw.healthCheckOnBoot, providerRaw.healthCheckOnBoot), autoStart),
      ),
      eagerResolve: envBool(
        'UNIFIED_EAGER_RESOLVE',
        parseBool(firstDefined(explicitDiagnostics.eagerResolve, explicitProvider.eagerResolve, diagnosticsRaw.eagerResolve, providerRaw.eagerResolve), autoStart),
      ),
    },

    runtimeInput,
    enterprise,
    warnings: [],
  };

  return settings;
}

function hasTlsMaterial(value) {
  if (value == null) return false;
  if (typeof value === 'string') return value.trim().length > 0;
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return value.byteLength > 0;
  if (Array.isArray(value)) return value.length > 0 && value.every((entry) => hasTlsMaterial(entry));
  return true;
}

function looksLikePem(value) {
  return typeof value === 'string' && /-----BEGIN [A-Z0-9 ]+-----/.test(value);
}

async function readProtectedFile(filePath, rootPath, label, warnings, production, maxBytes) {
  const absolute = path.isAbsolute(filePath)
    ? filePath
    : path.resolve(rootPath || process.cwd(), filePath);
  const limit = toInteger(maxBytes, 1024 * 1024, 1, 64 * 1024 * 1024);

  let handle;
  try {
    handle = await open(absolute, 'r');
  } catch (cause) {
    throw new UnifiedServerProviderError(`Unable to access ${label} file [${absolute}].`, {
      code: 'UNIFIED_TLS_FILE_UNAVAILABLE',
      phase: 'init',
      cause,
      details: { label, path: absolute },
    });
  }

  try {
    const information = await handle.stat();
    if (!information.isFile()) {
      throw new UnifiedServerProviderError(`${label} path is not a regular file [${absolute}].`, {
        code: 'UNIFIED_TLS_FILE_INVALID',
        phase: 'init',
        details: { label, path: absolute },
      });
    }
    if (information.size > limit) {
      throw new UnifiedServerProviderError(`${label} file exceeds the configured ${limit}-byte limit.`, {
        code: 'UNIFIED_TLS_FILE_TOO_LARGE',
        phase: 'init',
        details: { label, path: absolute, bytes: information.size, maxBytes: limit },
      });
    }

    if (production && (information.mode & 0o077) !== 0) {
      warnings.push({
        code: 'UNIFIED_TLS_FILE_PERMISSIONS',
        message: `${label} file is readable or writable by group/others. Prefer mode 0600 or stricter.`,
        path: absolute,
      });
    }

    // Read in bounded chunks instead of allocating maxBytes up front. One extra
    // byte is admitted only as an overflow sentinel, so a file that grows after
    // fstat() still cannot cause an unbounded allocation or escape the ceiling.
    const chunks = [];
    let total = 0;
    while (total <= limit) {
      const remaining = (limit + 1) - total;
      if (remaining <= 0) break;
      const chunk = Buffer.allocUnsafe(Math.min(64 * 1024, remaining));
      const { bytesRead } = await handle.read(chunk, 0, chunk.length, null);
      if (bytesRead === 0) break;
      total += bytesRead;
      if (total > limit) {
        throw new UnifiedServerProviderError(`${label} file exceeds the configured ${limit}-byte limit.`, {
          code: 'UNIFIED_TLS_FILE_TOO_LARGE',
          phase: 'init',
          details: { label, path: absolute, bytes: total, maxBytes: limit },
        });
      }
      chunks.push(chunk.subarray(0, bytesRead));
    }
    return chunks.length === 1 ? Buffer.from(chunks[0]) : Buffer.concat(chunks, total);
  } finally {
    try { await handle.close(); } catch {}
  }
}

async function materializeTls(runtimeInput, context, warnings) {
  const tls = cloneValue(runtimeInput.tls || {});
  const enabled = parseBool(tls.enabled, false);
  if (!enabled) return { ...tls, enabled: false };

  const options = deepMerge(tls.options || {});
  const directOptionNames = [
    'key', 'cert', 'ca', 'pfx', 'passphrase', 'minVersion', 'maxVersion',
    'ciphers', 'honorCipherOrder', 'requestCert', 'rejectUnauthorized',
    'sessionTimeout', 'ticketKeys', 'secureOptions', 'secureProtocol',
    'SNICallback', 'sessionIdContext',
  ];
  for (const key of directOptionNames) {
    if (tls[key] !== undefined && options[key] === undefined) options[key] = tls[key];
  }

  const keyInput = firstDefined(
    tls.keyPath,
    envString('UNIFIED_TLS_KEY_PATH'),
    envString('UNIFIED_TLS_KEY'),
  );
  const certInput = firstDefined(
    tls.certPath,
    envString('UNIFIED_TLS_CERT_PATH'),
    envString('UNIFIED_TLS_CERT'),
  );
  const caInput = firstDefined(
    Array.isArray(tls.caPaths) && tls.caPaths.length ? tls.caPaths : undefined,
    tls.caPath,
    envString('UNIFIED_TLS_CA_PATHS'),
    envString('UNIFIED_TLS_CA_PATH'),
    envString('UNIFIED_TLS_CA'),
  );
  const pfxInput = firstDefined(
    tls.pfxPath,
    envString('UNIFIED_TLS_PFX_PATH'),
    envString('UNIFIED_TLS_PFX'),
  );

  const rootPath = context.rootPath || process.cwd();
  const production = context.production === true;
  const maxMaterialBytes = envInt(
    'UNIFIED_TLS_MAX_MATERIAL_BYTES',
    toInteger(tls.maxMaterialBytes, 1024 * 1024, 1, 64 * 1024 * 1024),
    1,
    64 * 1024 * 1024,
  );

  if (options.key == null && keyInput) {
    options.key = looksLikePem(keyInput)
      ? keyInput
      : await readProtectedFile(keyInput, rootPath, 'TLS private key', warnings, production, maxMaterialBytes);
  }
  if (options.cert == null && certInput) {
    options.cert = looksLikePem(certInput)
      ? certInput
      : await readProtectedFile(certInput, rootPath, 'TLS certificate', warnings, production, maxMaterialBytes);
  }
  if (options.ca == null && caInput) {
    const entries = Array.isArray(caInput) ? caInput : normalizeList(caInput, []);
    options.ca = await Promise.all(entries.map((entry) => (
      looksLikePem(entry)
        ? entry
        : readProtectedFile(entry, rootPath, 'TLS certificate authority', warnings, production, maxMaterialBytes)
    )));
  }
  if (options.pfx == null && pfxInput) {
    options.pfx = await readProtectedFile(pfxInput, rootPath, 'TLS PFX bundle', warnings, production, maxMaterialBytes);
  }

  if (options.passphrase == null) {
    options.passphrase = envString('UNIFIED_TLS_PASSPHRASE', undefined);
  }
  if (options.minVersion == null) {
    options.minVersion = envString('UNIFIED_TLS_MIN_VERSION', 'TLSv1.2');
  }

  return {
    enabled: true,
    options,
    alpnProtocols: Array.isArray(tls.alpnProtocols)
      ? tls.alpnProtocols.slice()
      : normalizeList(envString('UNIFIED_ALPN_PROTOCOLS'), ['http/1.1', 'rawnode-tcp/1']),
    unknownAlpn: String(firstDefined(envString('UNIFIED_UNKNOWN_ALPN'), tls.unknownAlpn, 'reject')),
  };
}

export async function prepareUnifiedProviderSettings(settings, context = {}) {
  const warnings = Array.isArray(settings.warnings) ? settings.warnings.slice() : [];
  const runtimeInput = deepMerge(settings.runtimeInput);
  runtimeInput.tls = await materializeTls(runtimeInput, {
    rootPath: context.rootPath,
    production: settings.production,
  }, warnings);

  runtimeInput.lifecycle = deepMerge(runtimeInput.lifecycle || {}, {
    shutdownTimeoutMs: settings.lifecycle.shutdownTimeoutMs,
    forceCloseTimeoutMs: settings.lifecycle.forceCloseTimeoutMs,
  });
  runtimeInput.shutdown = deepMerge(runtimeInput.shutdown || {}, {
    timeoutMs: settings.lifecycle.shutdownTimeoutMs,
    forceCloseTimeoutMs: settings.lifecycle.forceCloseTimeoutMs,
  });

  let factoryOptions;
  let startOptions;
  try {
    factoryOptions = normalizeUnifiedFactoryOptions(runtimeInput);
    startOptions = normalizeUnifiedStartOptions(factoryOptions, runtimeInput);
  } catch (cause) {
    throw new UnifiedServerProviderError(`Invalid RawNode Unified configuration: ${cause?.message || cause}`, {
      code: 'UNIFIED_PROVIDER_CONFIGURATION_INVALID',
      phase: 'init',
      cause,
      details: { sourceCode: cause?.code || null },
    });
  }

  return deepFreeze({
    ...settings,
    warnings,
    runtime: {
      factory: factoryOptions,
      start: startOptions,
    },
  });
}

function publicTls(tls) {
  const options = tls?.options || {};
  return {
    enabled: tls?.enabled === true,
    keyConfigured: options.key != null,
    certificateConfigured: options.cert != null,
    caConfigured: options.ca != null,
    pfxConfigured: options.pfx != null,
    passphraseConfigured: options.passphrase != null,
    minVersion: options.minVersion || null,
    requestCert: options.requestCert === true,
    rejectUnauthorized: options.rejectUnauthorized !== false,
    alpnProtocols: Array.isArray(tls?.alpnProtocols) ? tls.alpnProtocols.slice() : [],
    unknownAlpn: tls?.unknownAlpn || null,
  };
}

export function publicUnifiedProviderSettings(settings) {
  if (!settings) return null;
  const start = settings.runtime?.start || {};
  return deepFreeze({
    providerId: settings.providerId,
    environment: settings.environment,
    production: settings.production,
    enabled: settings.enabled,
    required: settings.required,
    autoStart: settings.autoStart,
    failFast: settings.failFast,
    strictConfig: settings.strictConfig,
    profile: settings.profile,
    listen: {
      host: start.host,
      port: start.port,
      backlog: start.backlog,
      ipv6Only: start.ipv6Only,
      reusePort: start.reusePort,
      reuseAddr: start.reuseAddr,
    },
    protocols: cloneValue(start.protocols),
    protocolProfiles: cloneValue(start.protocolProfiles),
    startup: cloneValue(start.startup),
    shutdown: cloneValue(start.shutdown),
    classification: {
      maxBytes: start.classification?.maxBytes,
      timeoutMs: start.classification?.timeoutMs,
      ambiguous: start.classification?.ambiguous,
      detectors: Array.isArray(start.classification?.detectors)
        ? start.classification.detectors.length
        : 0,
    },
    proxyProtocol: {
      enabled: start.proxyProtocol?.enabled === true,
      required: start.proxyProtocol?.required === true,
      trustedConfigured: !!start.proxyProtocol?.trusted,
      maxHeaderBytes: start.proxyProtocol?.maxHeaderBytes,
    },
    tls: publicTls(start.tls),
    http2: {
      enabled: start.http2?.enabled === true,
      serverConfigured: !!start.http2?.server,
    },
    stun: { enabled: start.stun?.enabled === true },
    observability: {
      enabled: start.observability?.enabled !== false,
      prefix: start.observability?.prefix || 'rawnode_unified',
      historyLimit: start.observability?.historyLimit,
      eventLoopMonitoring: start.observability?.eventLoopMonitoring !== false,
    },
    integration: {
      reuseHttpRuntime: settings.integration.reuseHttpRuntime,
      reuseWebSocketRuntime: settings.integration.reuseWebSocketRuntime,
      reuseTcpRuntime: settings.integration.reuseTcpRuntime,
      reuseUdpRuntime: settings.integration.reuseUdpRuntime,
      requireExistingRuntimes: settings.integration.requireExistingRuntimes,
      requireHttpRuntime: settings.integration.requireHttpRuntime,
      rejectStandaloneListeners: settings.integration.rejectStandaloneListeners,
      enforceSameNumericPort: settings.integration.enforceSameNumericPort,
      enforceProtocolProfiles: settings.integration.enforceProtocolProfiles,
      bridgeEvents: settings.integration.bridgeEvents,
      bridgeClassificationEvents: settings.integration.bridgeClassificationEvents,
      exposeApplicationHelpers: settings.integration.exposeApplicationHelpers,
    },
    lifecycle: cloneValue(settings.lifecycle),
    readiness: cloneValue(settings.readiness),
    signals: {
      enabled: settings.signals.enabled,
      signals: settings.signals.signals.slice(),
      timeoutMs: settings.signals.timeoutMs,
      force: settings.signals.force,
      setExitCode: settings.signals.setExitCode,
      exit: settings.signals.exit,
    },
    diagnostics: cloneValue(settings.diagnostics),
    warnings: cloneValue(settings.warnings || []),
  });
}

/* -------------------------------------------------------------------------- */
/* Dependency and conflict inspection                                         */
/* -------------------------------------------------------------------------- */

function assertRuntimeShape(protocol, runtime) {
  if (runtime == null) return;
  const invalid =
    protocol === 'http'
      ? (typeof runtime !== 'function' || typeof runtime.createServer !== 'function' || typeof runtime.ready !== 'function')
      : protocol === 'websocket'
        ? (typeof runtime.attachUpgradeRegistry !== 'function' || typeof runtime.detachUpgradeRegistry !== 'function')
        : protocol === 'tcp'
          ? (typeof runtime.handle !== 'function' || typeof runtime.on !== 'function')
          : protocol === 'udp'
            ? (typeof runtime.listen !== 'function' || typeof runtime.on !== 'function')
            : true;

  if (invalid) {
    throw new UnifiedServerProviderError(`Resolved ${protocol} runtime does not satisfy the RawNode Unified contract.`, {
      code: 'UNIFIED_RUNTIME_CONTRACT_INVALID',
      phase: 'dependency-resolution',
      details: { protocol, type: typeof runtime },
    });
  }
}

function listeningTcpConnections(health) {
  const output = [];
  for (const [name, entry] of Object.entries(health?.connections || {})) {
    if (entry?.listening === true || entry?.state === 'listening') {
      output.push({ name, state: entry.state || 'listening', address: entry.address || null });
    }
  }
  return output;
}

function listeningUdpServers(health) {
  const output = [];
  for (const [name, entry] of Object.entries(health?.servers || {})) {
    if (entry?.state === 'listening' || entry?.ready === true && entry?.address) {
      output.push({ name, state: entry.state || 'listening', address: entry.address || null });
    }
  }
  return output;
}

/* -------------------------------------------------------------------------- */
/* Doctor                                                                     */
/* -------------------------------------------------------------------------- */

export class UnifiedServerDoctor {
  constructor(provider) {
    this.provider = provider;
  }

  async run(options = {}) {
    const provider = this.provider;
    const settings = await provider.settings();
    provider._stats.preflights++;
    const errors = [];
    const warnings = [...(settings.warnings || [])];
    let start;
    try {
      start = options.startOptions
        ? normalizeUnifiedStartOptions(settings.runtime.factory, options.startOptions)
        : settings.runtime.start;
    } catch (error) {
      provider._stats.preflightFailures++;
      return {
        ok: false,
        timestamp: new Date().toISOString(),
        provider: PROVIDER_ID,
        settings: publicUnifiedProviderSettings(settings),
        dependencies: provider._dependencySummary(),
        conflicts: [],
        errors: [{
          code: error?.code || 'UNIFIED_START_OPTIONS_INVALID',
          message: error?.message || String(error),
          details: error?.details || null,
        }],
        warnings,
        health: provider._manager?.health?.() || null,
      };
    }

    if (!settings.enabled) {
      warnings.push({ code: 'UNIFIED_DISABLED', message: 'RawNode Unified is disabled.' });
    }
    if (!PROFILES.has(settings.profile)) {
      errors.push({ code: 'UNIFIED_PROFILE_INVALID', message: `Unsupported Unified profile [${settings.profile}].` });
    }
    if (settings.required && !settings.enabled) {
      errors.push({ code: 'UNIFIED_REQUIRED_DISABLED', message: 'RawNode Unified is required but disabled.' });
    }
    if (!Number.isInteger(start.port) || start.port < 0 || start.port > 65_535) {
      errors.push({ code: 'UNIFIED_PORT_INVALID', message: 'Unified port must be an integer between 0 and 65535.' });
    }
    if (!String(start.host || '').trim()) {
      errors.push({ code: 'UNIFIED_HOST_INVALID', message: 'Unified host cannot be empty.' });
    }
    if (start.protocols.websocket && !start.protocols.http) {
      errors.push({ code: 'UNIFIED_WEBSOCKET_REQUIRES_HTTP', message: 'WebSocket requires the HTTP upgrade pipeline.' });
    }
    if (!Object.values(start.protocols).some(Boolean)) {
      errors.push({ code: 'UNIFIED_NO_PROTOCOLS_ENABLED', message: 'At least one Unified protocol must be enabled.' });
    }
    for (const optional of start.startup.optionalProtocols || []) {
      if (!start.protocols[optional]) {
        warnings.push({
          code: 'UNIFIED_OPTIONAL_PROTOCOL_DISABLED',
          message: `Optional protocol [${optional}] is disabled and the optional declaration has no effect.`,
        });
      }
    }

    if (settings.production && !ENTERPRISE_PROFILES.has(settings.profile)) {
      const diagnostic = {
        code: 'UNIFIED_PROFILE_NON_PRODUCTION',
        message: `Profile [${settings.profile}] is not recommended for production.`,
      };
      if (settings.diagnostics.strictProduction) errors.push(diagnostic);
      else warnings.push(diagnostic);
    }
    if (settings.production && start.classification.ambiguous !== 'reject') {
      errors.push({
        code: 'UNIFIED_AMBIGUOUS_CLASSIFICATION_UNSAFE',
        message: 'Production plaintext classification must reject ambiguous connections.',
      });
    }
    if (settings.production && start.classification.timeoutMs === 0) {
      errors.push({
        code: 'UNIFIED_CLASSIFICATION_TIMEOUT_DISABLED',
        message: 'Production protocol classification requires a finite timeout.',
      });
    }
    if (start.classification.maxBytes > 4096) {
      warnings.push({
        code: 'UNIFIED_CLASSIFICATION_BUDGET_HIGH',
        message: `Classification buffer budget is ${start.classification.maxBytes} bytes; keep the pre-routing budget small.`,
      });
    }

    if (start.proxyProtocol.required && !start.proxyProtocol.enabled) {
      errors.push({
        code: 'UNIFIED_PROXY_REQUIRED_BUT_DISABLED',
        message: 'Proxy Protocol cannot be required while it is disabled.',
      });
    }
    if (start.proxyProtocol.enabled && !start.proxyProtocol.trusted) {
      const diagnostic = {
        code: 'UNIFIED_PROXY_TRUST_MISSING',
        message: 'Proxy Protocol is enabled without an explicit trusted proxy policy.',
      };
      if (settings.production) errors.push(diagnostic);
      else warnings.push(diagnostic);
    }
    if (settings.production && start.proxyProtocol.trusted === true) {
      warnings.push({
        code: 'UNIFIED_PROXY_TRUST_ALL',
        message: 'All Proxy Protocol senders are trusted. Prefer explicit IP/CIDR ranges.',
      });
    }

    if (start.tls.enabled) {
      const tls = start.tls.options || {};
      if (!(hasTlsMaterial(tls.pfx) || (hasTlsMaterial(tls.key) && hasTlsMaterial(tls.cert)))) {
        errors.push({
          code: 'UNIFIED_TLS_MATERIAL_INCOMPLETE',
          message: 'TLS is enabled but neither PFX nor key/certificate material is complete.',
        });
      }
      if (settings.production && start.tls.unknownAlpn !== 'reject') {
        errors.push({
          code: 'UNIFIED_TLS_UNKNOWN_ALPN_UNSAFE',
          message: 'Production TLS should reject unknown ALPN protocols.',
        });
      }
      if (!start.tls.alpnProtocols.includes('http/1.1') && start.protocols.http) {
        errors.push({
          code: 'UNIFIED_TLS_HTTP_ALPN_MISSING',
          message: 'HTTP is enabled but the TLS ALPN list does not include http/1.1.',
        });
      }
      if (!start.tls.alpnProtocols.some((entry) => ['rawnode-tcp/1', 'rawnode-tcp'].includes(entry)) && start.protocols.tcp) {
        warnings.push({
          code: 'UNIFIED_TLS_TCP_ALPN_MISSING',
          message: 'RawNode TCP is enabled but no RawNode TCP ALPN identifier is configured.',
        });
      }
    } else if (settings.production && !isLoopbackHost(start.host)) {
      warnings.push({
        code: 'UNIFIED_PUBLIC_PLAINTEXT',
        message: 'Unified is binding a non-loopback address without local TLS. Confirm TLS terminates at a trusted L4 proxy.',
      });
    }

    if (start.http2.enabled && !start.http2.server) {
      errors.push({
        code: 'UNIFIED_HTTP2_SERVER_MISSING',
        message: 'HTTP/2 is enabled without a configured HTTP/2 server implementation.',
      });
    }

    const metricsPrefix = String(start.observability?.prefix || 'rawnode_unified');
    if (!PROMETHEUS_PREFIX_RE.test(metricsPrefix)) {
      errors.push({
        code: 'UNIFIED_METRICS_PREFIX_INVALID',
        message: `Metrics prefix [${metricsPrefix}] is not Prometheus-compatible.`,
      });
    }

    const dependencies = await provider.inspectDependencies({
      startOptions: start,
      resolve: options.resolveDependencies !== false,
    });
    errors.push(...dependencies.errors);
    warnings.push(...dependencies.warnings);

    const reusedProtocols = PROTOCOL_NAMES.filter((protocol) => dependencies.dependencies?.[protocol]?.value);
    const closeExternal = parseBool(
      firstDefined(start.closeExternal, start.shutdown?.closeExternal, settings.runtime.factory?.closeExternal),
      false,
    );
    if (closeExternal && reusedProtocols.length) {
      const diagnostic = {
        code: 'UNIFIED_EXTERNAL_OWNERSHIP_INVERSION',
        message: 'Unified is configured to close externally owned protocol runtimes. Let their owning service providers close them after Unified releases the shared listener.',
        details: { reusedProtocols },
      };
      if (settings.production || settings.strictConfig) errors.push(diagnostic);
      else warnings.push(diagnostic);
    }

    const conflicts = options.inspectConflicts === false
      ? { active: false, entries: [], errors: [], warnings: [] }
      : await provider.inspectStandaloneListeners({ startOptions: start });
    errors.push(...conflicts.errors);
    warnings.push(...conflicts.warnings);

    const manager = provider._manager;
    const health = manager?.health?.() || null;
    if (manager?.listening && settings.integration.enforceSameNumericPort) {
      const addresses = manager.addresses();
      if (start.protocols.udp && TCP_SIDE_PROTOCOLS.some((name) => start.protocols[name]) && !addresses.sameNumericPort) {
        errors.push({
          code: 'UNIFIED_PORT_INVARIANT_FAILED',
          message: 'Active TCP and UDP transports are not using the same numeric port.',
        });
      }
    }

    if (errors.length) provider._stats.preflightFailures++;
    const report = {
      ok: errors.length === 0,
      timestamp: new Date().toISOString(),
      provider: PROVIDER_ID,
      settings: publicUnifiedProviderSettings(settings),
      dependencies: dependencies.summary,
      websocketRoutes: dependencies.routeRuntime || null,
      conflicts: conflicts.entries,
      errors,
      warnings,
      health,
      diagnostics: options.deep && manager ? manager.diagnosticsSnapshot() : undefined,
    };
    return report;
  }
}

function isLoopbackHost(host) {
  const value = String(host || '').replace(/^\[|\]$/g, '').split('%', 1)[0];
  if (value === 'localhost' || value === '::1') return true;
  if (isIP(value) === 4) return value.startsWith('127.');
  return false;
}

/* -------------------------------------------------------------------------- */
/* Provider-aware console commands                                            */
/* -------------------------------------------------------------------------- */

export class UnifiedProviderServeCommand {
  constructor(app) {
    this.app = app;
    this.signature = 'unified:serve {port?}';
    this.description = 'Start the provider-managed RawNode Unified endpoint after enterprise preflight checks.';
  }

  async handle(input = {}) {
    const provider = this.app.resolve('unified.provider');
    const argument = typeof this.argument === 'function' ? this.argument('port') : null;
    const overrides = { ...input };
    if (overrides.port == null && argument != null && argument !== '') overrides.port = Number(argument);
    const server = await provider.start(overrides);
    const address = server.addresses();
    //this.info?.(`RawNode Unified listening at ${address.primary?.address || 'unknown'}:${address.primary?.port || 'unknown'}`);
    return server;
  }
}

export class UnifiedProviderDoctorCommand {
  constructor(app) {
    this.app = app;
    this.signature = 'unified:doctor';
    this.description = 'Validate Unified configuration, runtime ownership, listener conflicts, readiness, and security policy.';
  }

  async handle(input = {}) {
    const report = await this.app.resolve('unified.doctor').run({
      deep: input.deep === true || input['--deep'] === true,
      inspectConflicts: input.conflicts !== false,
    });
    if (!report.ok) process.exitCode = 1;
    return report;
  }
}

/* -------------------------------------------------------------------------- */
/* Provider                                                                   */
/* -------------------------------------------------------------------------- */

export class UnifiedServerServiceProvider {
  static providerId = PROVIDER_ID;
  static dependencies = ['app'];
  static priority = 90;
  static optionalDependsOn = PROVIDER_DEPENDENCIES;
  static after = PROVIDER_DEPENDENCIES;
  static provides = Object.freeze([
    'unified.provider',
    'unified.module',
    'unified.config',
    'unified.settings',
    ...SERVICE_BINDINGS,
    'command.unified.serve',
    'command.unified.doctor',
    'command.unified.routes',
    'command.unified.stats',
  ]);
  static capabilities = Object.freeze([
    'http',
    'websocket',
    'tcp',
    'udp',
    'same-port',
    'atomic-startup',
    'graceful-drain',
    'readiness',
    'metrics',
    'diagnostics',
  ]);

  constructor(app) {
    this.app = app;
    this._settings = null;
    this._settingsPromise = null;
    this._unifiedApp = null;
    this._manager = null;
    this._dependencies = null;
    this._doctor = null;
    this._startPromise = null;
    this._closePromise = null;
    this._booted = false;
    this._startedByProvider = false;
    this._readinessRegistry = null;
    this._readinessNames = [];
    this._managerCleanups = [];
    this._signalCleanups = [];

    this._state = 'registered';
    this._createdAt = Date.now();
    this._initializedAt = 0;
    this._bootedAt = 0;
    this._listeningAt = 0;
    this._closedAt = 0;
    this._lastError = null;
    this._stats = {
      settingsLoads: 0,
      preflights: 0,
      preflightFailures: 0,
      startAttempts: 0,
      startFailures: 0,
      closes: 0,
      closeFailures: 0,
      listenerConflicts: 0,
    };
  }

  register() {
    const app = this.app;
    const bootstrapSettings = normalizeUnifiedProviderSettings(
      safeResolve(app, 'config', null),
      { environment: app?.environment },
    );

    bindInstance(app, 'unified.provider', this);
    bindSingleton(app, 'unified.module', () => Unified);
    bindTransient(app, 'unified.config', () => publicUnifiedProviderSettings(this._settings));
    bindTransient(app, 'unified.settings', () => publicUnifiedProviderSettings(this._settings));

    bindSingleton(app, 'unified.app', () => this._createUnifiedApplication());
    bindAlias(app, 'unified.runtime', 'unified.app');
    bindAlias(app, 'unified', 'unified.app');

    bindSingleton(app, 'unified.manager', () => this._managerOf(app.resolve('unified.app')));
    bindAlias(app, 'unified.server', 'unified.manager');

    bindSingleton(app, 'unified.http', () => app.resolve('unified.app').http);
    bindSingleton(app, 'unified.ws', () => app.resolve('unified.app').ws);
    bindSingleton(app, 'unified.tcp', () => app.resolve('unified.app').tcp);
    bindSingleton(app, 'unified.udp', () => app.resolve('unified.app').udp);

    bindSingleton(app, 'unified.start', () => (overrides = {}) => this.start(overrides));
    bindSingleton(app, 'unified.listen', () => (...args) => this.listen(...args));
    bindSingleton(app, 'unified.drain', () => (options = {}) => this.drain(options));
    bindSingleton(app, 'unified.close', () => (options = {}) => this.close(options));
    bindSingleton(app, 'unified.health', () => () => this.health());
    bindSingleton(app, 'unified.readiness', () => () => this.readiness());
    bindSingleton(app, 'unified.liveness', () => () => this.liveness());
    bindSingleton(app, 'unified.addresses', () => () => this._manager?.addresses?.() || emptyAddresses());
    bindSingleton(app, 'unified.metrics', () => (format = 'snapshot') => this._manager?.metricsOutput?.(format) || emptyMetrics());
    bindSingleton(app, 'unified.prometheus', () => () => this._manager?.metricsOutput?.('prometheus') || '');
    bindSingleton(app, 'unified.diagnostics', () => () => this._manager?.diagnosticsSnapshot?.() || this._providerDiagnostics());
    bindSingleton(app, 'unified.snapshot', () => () => this._manager?.snapshot?.() || this._providerSnapshot());
    bindSingleton(app, 'unified.doctor', () => this._doctor ||= new UnifiedServerDoctor(this));
    bindSingleton(app, 'unified.provider.state', () => () => this._state);
    bindSingleton(app, 'unified.provider.health', () => () => this.health());
    bindSingleton(app, 'unified.provider.metrics', () => () => this.providerMetrics());

    bindSingleton(app, 'unified.health.handler', () => async (_req, res) => {
      const health = this.health();
      return sendJson(res, health.ready ? 200 : 503, health);
    });
    bindSingleton(app, 'unified.ready.handler', () => async (_req, res) => {
      const health = await this.readiness();
      return sendJson(res, health.ok ? 200 : 503, health);
    });
    bindSingleton(app, 'unified.metrics.handler', () => async (_req, res) => {
      return sendText(res, 200, this._manager?.metricsOutput?.('prometheus') || '', 'text/plain; version=0.0.4; charset=utf-8');
    });

    if (bootstrapSettings.diagnostics.enabled && bootstrapSettings.diagnostics.registerCommands) {
      bindSingleton(app, 'command.unified.serve', () => new UnifiedProviderServeCommand(app));
      bindSingleton(app, 'command.unified.doctor', () => new UnifiedProviderDoctorCommand(app));
      bindSingleton(app, 'command.unified.routes', () => new UnifiedRoutesCommand(app));
      bindSingleton(app, 'command.unified.stats', () => new UnifiedStatsCommand(app));
      for (const key of [
        'command.unified.serve',
        'command.unified.doctor',
        'command.unified.routes',
        'command.unified.stats',
      ]) tagBinding(app, key, COMMAND_TAG, 'unified.command', 'transport.command');
    }

    for (const key of ['unified', 'unified.app', 'unified.manager', 'unified.server']) {
      tagBinding(app, key, 'unified', 'transport', 'rawnode');
    }
    for (const key of ['unified.health', 'unified.readiness', 'unified.liveness']) {
      tagBinding(app, key, 'unified', 'health', 'readiness', 'observability');
    }
    for (const key of ['unified.metrics', 'unified.prometheus', 'unified.diagnostics', 'unified.snapshot']) {
      tagBinding(app, key, 'unified', 'observability');
    }

    if (bootstrapSettings.integration.exposeApplicationHelpers) {
      this._installApplicationHelpers();
    }
  }

  async init() {
    await this.settings({ refresh: true });
  }

  async settings(options = {}) {
    if (this._settings && options.refresh !== true) return this._settings;
    if (this._settingsPromise) return this._settingsPromise;
    if (options.refresh === true && (this._unifiedApp || this._manager)) {
      throw new UnifiedServerProviderError('Unified settings cannot be refreshed after the runtime has been resolved.', {
        code: 'UNIFIED_SETTINGS_ALREADY_CONSUMED',
        phase: 'init',
      });
    }

    this._setState('initializing');
    this._settingsPromise = (async () => {
      const config = safeResolve(this.app, 'config', null);
      const normalized = normalizeUnifiedProviderSettings(config, {
        environment: this.app?.environment,
      });
      const prepared = await prepareUnifiedProviderSettings(normalized, {
        rootPath: this.app?.rootPath || process.cwd(),
      });
      this._settings = prepared;
      this._initializedAt = Date.now();
      this._stats.settingsLoads++;
      this._lastError = null;
      this._setState(prepared.enabled ? 'standby' : 'disabled');
      return prepared;
    })().catch((error) => {
      this._lastError = safeError(error);
      this._setState('failed', { error: this._lastError });
      throw error;
    }).finally(() => {
      this._settingsPromise = null;
    });

    return this._settingsPromise;
  }

  async boot(context = {}) {
    const settings = await this.settings();
    const transportAutoStart = settings.autoStart && (context.startTransports ?? allowsTransportAutoStart(this.app));
    const backgroundAutoStart = context.startBackground ?? allowsBackgroundAutoStart(this.app);
    const logger = createLogger(safeResolve(this.app, 'logger', console));

    this._setState('booting');
    this._registerReadiness(settings);
    dispatchFrameworkEvent(this.app, 'unified:provider:booting', {
      provider: PROVIDER_ID,
      enabled: settings.enabled,
      required: settings.required,
      autoStart: settings.autoStart,
      profile: settings.profile,
    });

    try {
      if (!settings.enabled) {
        this._booted = true;
        this._bootedAt = Date.now();
        this._setState('disabled');
        ///if (settings.bootSummary) logger.info('[UnifiedServerServiceProvider] Unified transport disabled.');
        if (settings.required) {
          throw new UnifiedServerProviderError('RawNode Unified is required but disabled.', {
            code: 'UNIFIED_REQUIRED_DISABLED',
            phase: 'boot',
          });
        }
        dispatchFrameworkEvent(this.app, 'unified:provider:disabled', { provider: PROVIDER_ID });
        return;
      }

      let doctor = null;
      if (settings.diagnostics.doctorOnBoot || settings.autoStart || settings.required) {
        doctor = await this._doctorInstance().run({
          resolveDependencies: true,
          inspectConflicts: true,
          deep: settings.diagnostics.doctorDeepOnBoot,
        });

        if (!doctor.ok) {
          const error = new UnifiedServerProviderError('RawNode Unified provider preflight failed.', {
            code: 'UNIFIED_PROVIDER_PREFLIGHT_FAILED',
            phase: 'boot',
            details: { errors: doctor.errors, warnings: doctor.warnings },
          });
          this._lastError = safeError(error);
          if (settings.failFast || settings.required) throw error;
          logger.warn('[UnifiedServerServiceProvider] preflight errors; automatic startup skipped.', {
            errors: doctor.errors,
            warnings: doctor.warnings,
          });
          dispatchFrameworkEvent(this.app, 'unified:provider:degraded', {
            error: this._lastError,
            report: doctor,
          });
          this._booted = true;
          this._bootedAt = Date.now();
          this._setState('degraded', { reason: 'preflight' });
          return;
        }

        if (doctor.warnings.length && settings.bootSummary) {
          logger.warn('[UnifiedServerServiceProvider] preflight warnings.', { warnings: doctor.warnings });
        }
      }

      if (
        settings.diagnostics.eagerResolve
        || (backgroundAutoStart && settings.signals.enabled && typeof this.app?.installSignalHandlers !== 'function')
      ) this._createUnifiedApplication();
      if (backgroundAutoStart && settings.signals.enabled) this._installSignalHandlers(settings);
      if (transportAutoStart) await this.start({ automatic: true });

      if (transportAutoStart && settings.diagnostics.healthCheckOnBoot) {
        const health = await withTimeout(
          this.readiness(),
          settings.readiness.timeoutMs,
          'Unified boot health check',
        );
        if (!health.ok) {
          throw new UnifiedServerProviderError('RawNode Unified failed its boot readiness check.', {
            code: 'UNIFIED_BOOT_HEALTH_CHECK_FAILED',
            phase: 'boot',
            details: { health },
          });
        }
      }

      this._booted = true;
      this._bootedAt = Date.now();
      this._lastError = null;
      if (this._state !== 'listening') this._setState('standby');

      dispatchFrameworkEvent(this.app, 'unified:provider:ready', {
        provider: PROVIDER_ID,
        autoStart: settings.autoStart,
        health: this.health(),
      });

      if (settings.bootSummary) {
        const addresses = this._manager?.addresses?.() || emptyAddresses();
        // logger.info('[UnifiedServerServiceProvider] booted', {
        //   profile: settings.profile,
        //   enabled: settings.enabled,
        //   autoStart: settings.autoStart,
        //   state: this._state,
        //   address: addresses.primary,
        //   sameNumericPort: addresses.sameNumericPort,
        //   protocols: settings.runtime.start.protocols,
        //   reused: this._dependencySummary(),
        //   readiness: settings.readiness.enabled,
        //   metrics: settings.runtime.start.observability?.enabled !== false,
        // });
      }
    } catch (error) {
      this._lastError = safeError(error);
      this._setState(settings.failFast || settings.required ? 'failed' : 'degraded', {
        error: this._lastError,
      });
      logger.error('[UnifiedServerServiceProvider] boot failed.', {
        code: error?.code,
        error: error?.stack || error?.message || String(error),
      });
      dispatchFrameworkEvent(this.app, 'unified:provider:failed', { error: this._lastError });
      if (settings.failFast || settings.required) throw error;
    }
  }

  start(overrides = {}) {
    const automatic = overrides?.automatic === true;
    assertTransportStartAllowed(this.app, 'unified.start', { automatic });
    if (automatic) { overrides = { ...overrides }; delete overrides.automatic; }
    if (this._startPromise) return this._startPromise;
    this._startPromise = this._start(overrides).finally(() => {
      this._startPromise = null;
    });
    return this._startPromise;
  }

  async _start(overrides = {}) {
    const settings = await this.settings();
    if (!settings.enabled) {
      throw new UnifiedServerProviderError('RawNode Unified is disabled.', {
        code: 'UNIFIED_PROVIDER_DISABLED',
        phase: 'start',
        status: 503,
      });
    }
    if (this._state === 'closed') {
      throw new UnifiedServerProviderError('RawNode Unified provider is closed and cannot be restarted.', {
        code: 'UNIFIED_PROVIDER_CLOSED',
        phase: 'start',
        status: 503,
      });
    }

    const manager = this._manager || this._managerOf(this._createUnifiedApplication());
    if (manager.listening) {
      this._setState('listening');
      return manager;
    }

    this._stats.startAttempts++;
    this._setState('starting');
    let startOptions;
    try {
      startOptions = normalizeUnifiedStartOptions(settings.runtime.factory, overrides);
    } catch (cause) {
      const error = new UnifiedServerProviderError(`Invalid Unified start options: ${cause?.message || cause}`, {
        code: 'UNIFIED_START_OPTIONS_INVALID',
        phase: 'start',
        cause,
        details: { sourceCode: cause?.code || null },
      });
      this._stats.startFailures++;
      this._lastError = safeError(error);
      this._setState('failed', { error: this._lastError });
      throw error;
    }

    const doctor = await this._doctorInstance().run({
      startOptions,
      resolveDependencies: true,
      inspectConflicts: true,
    });
    if (!doctor.ok) {
      const error = new UnifiedServerProviderError('RawNode Unified start preflight failed.', {
        code: 'UNIFIED_START_PREFLIGHT_FAILED',
        phase: 'start',
        details: { errors: doctor.errors, warnings: doctor.warnings },
      });
      this._stats.startFailures++;
      this._lastError = safeError(error);
      this._setState('failed', { error: this._lastError });
      throw error;
    }

    dispatchFrameworkEvent(this.app, 'unified:provider:starting', {
      provider: PROVIDER_ID,
      options: publicStartOptions(startOptions),
    });

    try {
      const server = await withTimeout(
        manager.start(startOptions),
        settings.lifecycle.startupTimeoutMs,
        'Unified startup',
      );

      const addresses = server.addresses();
      if (
        settings.integration.enforceSameNumericPort
        && startOptions.protocols.udp
        && TCP_SIDE_PROTOCOLS.some((name) => startOptions.protocols[name])
        && addresses.sameNumericPort !== true
      ) {
        try { await server.close({ timeoutMs: settings.lifecycle.shutdownTimeoutMs }); } catch {}
        throw new UnifiedServerProviderError('Unified startup violated the same numeric TCP/UDP port invariant.', {
          code: 'UNIFIED_PORT_INVARIANT_FAILED',
          phase: 'start',
          details: { addresses },
        });
      }

      this._startedByProvider = true;
      this._listeningAt = Date.now();
      this._lastError = null;
      this._setState('listening', { addresses });
      dispatchFrameworkEvent(this.app, 'unified:provider:listening', {
        provider: PROVIDER_ID,
        addresses,
        health: server.health(),
      });
      return server;
    } catch (cause) {
      this._stats.startFailures++;
      const error = cause instanceof UnifiedServerProviderError
        ? cause
        : new UnifiedServerProviderError(`RawNode Unified startup failed: ${cause?.message || cause}`, {
            code: cause?.code === 'UNIFIED_PROVIDER_TIMEOUT'
              ? 'UNIFIED_PROVIDER_START_TIMEOUT'
              : 'UNIFIED_PROVIDER_START_FAILED',
            phase: 'start',
            cause,
            details: { sourceCode: cause?.code || null, sourcePhase: cause?.phase || null },
          });

      // A provider-level timeout cannot leave an eventually-listening runtime in
      // the background. Closing during startup triggers Unified's own atomic
      // rollback and releases both the provisional TCP and UDP sockets.
      if (cause?.code === 'UNIFIED_PROVIDER_TIMEOUT' || manager.state === 'starting') {
        try {
          await withTimeout(
            manager.close({
              timeoutMs: settings.runtime.start.startup.rollbackTimeoutMs,
              forceCloseTimeoutMs: settings.lifecycle.forceCloseTimeoutMs,
              force: true,
            }),
            settings.runtime.start.startup.rollbackTimeoutMs
              + settings.lifecycle.forceCloseTimeoutMs
              + 250,
            'Unified startup rollback',
          );
        } catch {}
      }

      this._lastError = safeError(error);
      this._setState('failed', { error: this._lastError });
      dispatchFrameworkEvent(this.app, 'unified:provider:start-failed', {
        provider: PROVIDER_ID,
        error: this._lastError,
      });
      throw error;
    }
  }

  listen(...args) {
    const values = [...args];
    const callback = typeof values.at(-1) === 'function' ? values.pop() : null;
    let overrides;
    if (isPlainObject(values[0])) {
      overrides = { ...values[0] };
    } else {
      overrides = {};
      if (values[0] != null) overrides.port = values[0];
      if (typeof values[1] === 'string') overrides.host = values[1];
      else if (typeof values[1] === 'number') overrides.backlog = values[1];
      if (typeof values[2] === 'number') overrides.backlog = values[2];
    }

    const manager = this._manager || this._managerOf(this._createUnifiedApplication());
    this.start(overrides).then(
      () => callback?.(),
      (error) => {
        manager.emit?.('listenError', error);
        if (!callback && manager.listenerCount?.('listenError') === 0) {
          createLogger(safeResolve(this.app, 'logger', console)).error(
            '[UnifiedServerServiceProvider] listen failed.',
            { code: error?.code, error: error?.message || String(error) },
          );
        }
      },
    );
    return manager;
  }

  async drain(options = {}) {
    if (!this._manager) return this.health();
    const settings = await this.settings();
    const timeoutMs = Number(options.timeoutMs ?? settings.lifecycle.shutdownTimeoutMs);
    this._setState('draining');
    try {
      this._manager.beginDrain({ ...options, timeoutMs, deadline: Date.now() + timeoutMs });
      await withTimeout(this._manager.waitForIdle(timeoutMs), timeoutMs, 'Unified drain');
      return this._manager.health();
    } catch (error) {
      this._lastError = safeError(error);
      this._setState('failed', { error: this._lastError });
      throw error;
    }
  }

  close(options = {}) {
    if (this._closePromise) return this._closePromise;
    this._closePromise = this._close(options).finally(() => {
      this._closePromise = null;
    });
    return this._closePromise;
  }

  async _close(options = {}) {
    const settings = this._settings || await this.settings();
    if (this._state === 'closed') return this.health();

    this._stats.closes++;
    this._setState('closing');
    if (!this._manager) {
      this._closedAt = Date.now();
      this._setState('closed');
      return this.health();
    }
    if (this._manager.state === 'closed') {
      this._closedAt = Date.now();
      this._setState('closed');
      return this._manager.health();
    }

    const timeoutMs = Number(options.timeoutMs ?? settings.lifecycle.shutdownTimeoutMs);
    const forceCloseTimeoutMs = Number(
      options.forceCloseTimeoutMs ?? settings.lifecycle.forceCloseTimeoutMs,
    );

    dispatchFrameworkEvent(this.app, 'unified:provider:closing', {
      provider: PROVIDER_ID,
      timeoutMs,
    });

    try {
      const result = await withTimeout(
        this._manager.close({
          ...options,
          timeoutMs,
          forceCloseTimeoutMs,
          force: options.force !== false,
        }),
        timeoutMs + forceCloseTimeoutMs + 1_000,
        'Unified shutdown',
      );
      this._closedAt = Date.now();
      this._setState('closed');
      dispatchFrameworkEvent(this.app, 'unified:provider:closed', {
        provider: PROVIDER_ID,
        result,
      });
      return result;
    } catch (cause) {
      const error = cause instanceof UnifiedServerProviderError
        ? cause
        : new UnifiedServerProviderError('RawNode Unified shutdown failed.', {
            code: 'UNIFIED_PROVIDER_SHUTDOWN_FAILED',
            phase: 'teardown',
            cause,
          });
      this._stats.closeFailures++;
      this._lastError = safeError(error);
      this._setState('failed', { error: this._lastError });
      dispatchFrameworkEvent(this.app, 'unified:provider:shutdown-failed', {
        error: this._lastError,
      });
      if (settings.lifecycle.throwOnShutdownError) throw error;
      createLogger(safeResolve(this.app, 'logger', console)).warn(
        '[UnifiedServerServiceProvider] shutdown failed.',
        { code: error.code, error: error.message },
      );
      return { ok: false, error: safeError(error) };
    }
  }

  async teardown() {
    this._unregisterReadiness();
    this._removeSignalHandlers();

    try {
      if (this._settings) {
        await withTimeout(
          this.close({ reason: 'provider:teardown' }),
          this._settings.lifecycle.providerShutdownTimeoutMs,
          'Unified provider teardown',
        );
      } else if (this._manager) {
        await this._manager.close?.({ timeoutMs: 5_000, forceCloseTimeoutMs: 1_000, force: true });
      }
    } finally {
      for (const cleanup of this._managerCleanups.splice(0)) {
        try { cleanup(); } catch {}
      }
      this._booted = false;
      this._closedAt ||= Date.now();
      this._setState('closed');
    }
  }

  async [Symbol.asyncDispose]() {
    await this.teardown();
  }

  async inspectDependencies(options = {}) {
    const settings = await this.settings();
    const start = options.startOptions || settings.runtime.start;
    const errors = [];
    const warnings = [];
    let dependencies = this._dependencies;

    if (options.resolve !== false) {
      try {
        dependencies = this._resolveRuntimeDependencies(settings, start);
      } catch (error) {
        errors.push({
          code: error.code || 'UNIFIED_DEPENDENCY_RESOLUTION_FAILED',
          message: error.message,
          details: error.details || null,
        });
      }
    }

    dependencies ||= emptyDependencies();

    for (const protocol of PROTOCOL_NAMES) {
      if (!start.protocols[protocol]) continue;
      const record = dependencies[protocol];
      const mustExist = settings.integration.requireExistingRuntimes
        || (protocol === 'http' && settings.integration.requireHttpRuntime);
      if (!record?.value && mustExist) {
        errors.push({
          code: 'UNIFIED_REQUIRED_RUNTIME_MISSING',
          message: `No existing ${protocol} runtime was found for Unified composition.`,
          details: { protocol, searchedBindings: settings.integration.bindings[protocol] },
        });
      } else if (!record?.value) {
        warnings.push({
          code: 'UNIFIED_RUNTIME_WILL_BE_OWNED',
          message: `Unified will create and own a private ${protocol} runtime. Framework-level ${protocol} bindings will not automatically reference it.`,
          details: { protocol },
        });
      }

      if (!record?.value) continue;
      const expectedProfile = start.protocolProfiles?.[protocol] || null;
      const providerSettings = resolveFirstSettings(this.app, PROTOCOL_SETTINGS_BINDINGS[protocol]);
      const actualProfile = firstDefined(
        providerSettings.value?.profile,
        record.value?.options?.profile,
        record.value?.profile,
      );
      if (expectedProfile && actualProfile && String(actualProfile) !== String(expectedProfile)) {
        const diagnostic = {
          code: 'UNIFIED_PROTOCOL_PROFILE_MISMATCH',
          message: `Reused ${protocol} runtime profile [${actualProfile}] does not match Unified profile [${expectedProfile}].`,
          details: {
            protocol,
            expected: expectedProfile,
            actual: String(actualProfile),
            settingsBinding: providerSettings.binding,
            runtimeBinding: record.binding,
          },
        };
        if (settings.integration.enforceProtocolProfiles) errors.push(diagnostic);
        else warnings.push(diagnostic);
      } else if (expectedProfile && !actualProfile && settings.integration.enforceProtocolProfiles) {
        warnings.push({
          code: 'UNIFIED_PROTOCOL_PROFILE_UNVERIFIED',
          message: `The reused ${protocol} runtime profile could not be verified.`,
          details: {
            protocol,
            expected: expectedProfile,
            searchedBindings: PROTOCOL_SETTINGS_BINDINGS[protocol],
          },
        });
      }
    }

    let routeRuntime = null;
    if (start.protocols.websocket && dependencies.websocket?.value) {
      try {
        routeRuntime = await this._inspectWebSocketRouteRuntime(
          dependencies.websocket.value,
          settings,
          start,
          options,
        );
        if (routeRuntime?.required && routeRuntime.ready !== true) {
          errors.push({
            code: 'UNIFIED_WS_ROUTES_NOT_READY',
            message: 'Required WebSocket application routes are not attached to the Unified WebSocket runtime.',
            details: routeRuntime,
          });
        } else if (routeRuntime?.available && routeRuntime.identityMatches !== true) {
          errors.push({
            code: 'UNIFIED_WS_ROUTE_RUNTIME_MISMATCH',
            message: 'WebSocket routes are attached to a different runtime than Unified will expose.',
            details: routeRuntime,
          });
        }
      } catch (error) {
        errors.push({
          code: error?.code || 'UNIFIED_WS_ROUTE_RUNTIME_CHECK_FAILED',
          message: error?.message || String(error),
          details: error?.details || null,
        });
      }
    }

    return {
      errors,
      warnings,
      summary: dependencyPublicSummary(dependencies),
      dependencies,
      routeRuntime,
    };
  }

  async _inspectWebSocketRouteRuntime(runtime, settings, _start, options = {}) {
    const routeProvider = safeResolve(this.app, 'routes.provider', null)
      || safeResolve(this.app, 'routes.server.provider', null);
    if (!routeProvider) {
      return {
        available: false,
        required: false,
        ready: true,
        identityMatches: true,
        reason: 'route-provider-unavailable',
      };
    }

    const routeSettings = typeof routeProvider.settings === 'function'
      ? routeProvider.settings()
      : safeResolve(this.app, 'routes.config', null) || {};
    const enabled = routeSettings.protocols?.ws !== false;
    const required = enabled && routeSettings.files?.ws?.required === true;

    if (!enabled) {
      return {
        available: true,
        enabled: false,
        required: false,
        ready: true,
        identityMatches: true,
        reason: 'websocket-routes-disabled',
      };
    }

    const timeoutMs = Math.max(
      1,
      Number(
        options.routeRuntimeTimeoutMs
        || routeSettings.runtimeLifecycle?.websocket?.attachTimeoutMs
        || settings.readiness?.timeoutMs
        || 15_000,
      ) || 15_000,
    );

    let coordinatorHealth = null;
    if (typeof routeProvider.ensureWebSocketRuntime === 'function') {
      coordinatorHealth = await routeProvider.ensureWebSocketRuntime(runtime, {
        source: 'unified-preflight',
        reason: 'unified-preflight',
        timeoutMs,
        wait: true,
      });
    } else {
      const ensure = safeResolve(this.app, 'routes.ws.runtime.ensure', null);
      if (typeof ensure === 'function') {
        coordinatorHealth = await ensure(runtime, {
          source: 'unified-preflight',
          timeoutMs,
          wait: true,
        });
      }
    }

    const manager = safeResolve(this.app, 'routes.manager', null);
    const routeHealth = manager?.health?.() || null;
    const routerRuntime = manager?.ws?.runtime || null;
    const identityMatches = routerRuntime === runtime
      && manager?.ws?.attached === true;

    return {
      available: true,
      enabled,
      required,
      ready: !required || (
        identityMatches
        && routeHealth?.protocols?.ws?.ready === true
      ),
      identityMatches,
      runtimeBinding: this._dependencies?.websocket?.binding || null,
      unifiedRuntimeType: runtime?.constructor?.name || typeof runtime,
      routeRuntimeType: routerRuntime?.constructor?.name || (routerRuntime ? typeof routerRuntime : null),
      coordinator: coordinatorHealth,
      routes: routeHealth?.protocols?.ws || null,
      checkedAt: Date.now(),
    };
  }

  async inspectStandaloneListeners(options = {}) {
    const settings = await this.settings();
    const start = options.startOptions || settings.runtime.start;
    const activeEntries = [];
    const configuredEntries = [];
    const errors = [];
    const warnings = [];

    if (this._manager?.listening) {
      return { active: false, configured: false, entries: [], errors, warnings };
    }

    const configured = (protocol, binding, setting, remediation, severity = 'error') => {
      configuredEntries.push({
        kind: 'configuration',
        protocol,
        binding,
        setting,
        severity,
        remediation,
      });
    };
    // Configuration intent is inspected in addition to live sockets. Provider
    // ordering can otherwise make a future listener conflict invisible during
    // an early doctor run. These checks never mutate another provider's frozen
    // settings; they fail or warn with the exact setting that must be changed.
    const httpSettings = resolveFirstSettings(this.app, PROTOCOL_SETTINGS_BINDINGS.http);
    if (start.protocols.http && parseBool(httpSettings.value?.autoStart, false)) {
      configured('http', httpSettings.binding, 'HTTP_SERVER_AUTO_START', 'Set HTTP_SERVER_AUTO_START=false; Unified owns the shared TCP listener.');
    }
    if (
      start.protocols.websocket
      && parseBool(httpSettings.value?.integration?.attachWebSocket, false)
    ) {
      configured(
        'websocket',
        httpSettings.binding,
        'HTTP_ATTACH_WS',
        'Set HTTP_ATTACH_WS=false when Unified owns the authoritative WebSocket upgrade registry.',
      );
    }

    const wsSettings = resolveFirstSettings(this.app, PROTOCOL_SETTINGS_BINDINGS.websocket);
    if (
      start.protocols.websocket
      && parseBool(wsSettings.value?.lifecycle?.autoAttachHttp, false)
    ) {
      configured(
        'websocket',
        wsSettings.binding,
        'WS_AUTO_ATTACH_HTTP',
        'Set WS_AUTO_ATTACH_HTTP=false; Unified attaches the existing WebSocket runtime to its authoritative HTTP upgrade registry.',
      );
    }
    if (
      start.protocols.udp
      && start.stun?.enabled === true
      && parseBool(wsSettings.value?.lifecycle?.autoAttachStunUdp, false)
    ) {
      configured(
        'udp',
        wsSettings.binding,
        'WS_STUN_AUTO_ATTACH_UDP',
        'Set WS_STUN_AUTO_ATTACH_UDP=false when Unified STUN attachment is enabled.',
      );
    }
    if (parseBool(wsSettings.value?.lifecycle?.stunListen, false)) {
      configured(
        'udp',
        wsSettings.binding,
        'WS_STUN_LISTEN',
        'Set WS_STUN_LISTEN=false to keep the deployment on the single Unified UDP endpoint.',
        start.protocols.udp ? 'error' : 'warning',
      );
    }

    const tcpSettings = resolveFirstSettings(this.app, PROTOCOL_SETTINGS_BINDINGS.tcp);
    if (start.protocols.tcp && parseBool(tcpSettings.value?.autoStart, false)) {
      configured('tcp', tcpSettings.binding, 'TCP_AUTO_START', 'Set TCP_AUTO_START=false; Unified owns the shared TCP listener.');
    }

    const udpSettings = resolveFirstSettings(this.app, PROTOCOL_SETTINGS_BINDINGS.udp);
    if (start.protocols.udp && parseBool(udpSettings.value?.autoListen, false)) {
      configured('udp', udpSettings.binding, 'UDP_AUTO_LISTEN', 'Set UDP_AUTO_LISTEN=false; Unified binds UDP to the selected shared numeric port.');
    }

    const httpManager = hasBinding(this.app, 'http.server.manager')
      ? safeResolve(this.app, 'http.server.manager', null)
      : null;
    if (start.protocols.http && (httpManager?.listening === true || httpManager?.server?.listening === true)) {
      activeEntries.push({
        kind: 'active',
        protocol: 'http',
        binding: 'http.server.manager',
        state: 'listening',
        address: httpManager.address?.() || httpManager.server?.address?.() || null,
      });
    }

    const wsManager = hasBinding(this.app, 'ws.manager')
      ? safeResolve(this.app, 'ws.manager', null)
      : null;
    const wsHealth = wsManager?.health?.() || null;
    if (start.protocols.websocket && Number(wsHealth?.attachedServers || 0) > 0) {
      activeEntries.push({
        kind: 'active',
        protocol: 'websocket',
        binding: 'ws.manager',
        state: 'attached',
        attachedServers: wsHealth.attachedServers,
      });
    }

    const tcpManager = hasBinding(this.app, 'tcp.manager')
      ? safeResolve(this.app, 'tcp.manager', null)
      : null;
    const tcpHealth = tcpManager?.health?.() || null;
    for (const entry of start.protocols.tcp ? listeningTcpConnections(tcpHealth) : []) {
      activeEntries.push({ kind: 'active', protocol: 'tcp', binding: 'tcp.manager', ...entry });
    }

    const udpManager = hasBinding(this.app, 'udp.manager')
      ? safeResolve(this.app, 'udp.manager', null)
      : null;
    let udpHealth = null;
    try { udpHealth = udpManager ? await udpManager.health?.() : null; } catch {}
    for (const entry of start.protocols.udp ? listeningUdpServers(udpHealth) : []) {
      activeEntries.push({ kind: 'active', protocol: 'udp', binding: 'udp.manager', ...entry });
    }

    if (activeEntries.length) {
      const diagnostic = {
        code: 'UNIFIED_STANDALONE_LISTENER_CONFLICT',
        message: 'One or more standalone protocol listeners are already active. Disable their auto-start/auto-attach settings before Unified starts.',
        details: { listeners: activeEntries },
      };
      if (settings.integration.rejectStandaloneListeners) errors.push(diagnostic);
      else warnings.push(diagnostic);
    }

    const hardConfigured = configuredEntries.filter((entry) => entry.severity !== 'warning');
    const softConfigured = configuredEntries.filter((entry) => entry.severity === 'warning');
    if (hardConfigured.length) {
      const diagnostic = {
        code: 'UNIFIED_STANDALONE_AUTOSTART_CONFLICT',
        message: 'Standalone transport auto-start configuration conflicts with Unified listener ownership.',
        details: { settings: hardConfigured },
      };
      if (settings.integration.rejectStandaloneListeners) errors.push(diagnostic);
      else warnings.push(diagnostic);
    }
    for (const entry of softConfigured) {
      warnings.push({
        code: 'UNIFIED_REDUNDANT_TRANSPORT_ATTACHMENT',
        message: entry.remediation,
        details: entry,
      });
    }

    return {
      active: activeEntries.length > 0,
      configured: configuredEntries.length > 0,
      entries: [...activeEntries, ...configuredEntries],
      errors,
      warnings,
    };
  }

  health() {
    const settings = this._settings;
    const providerFailed = this._state === 'failed' || this._state === 'degraded';
    const providerClosed = this._state === 'closed';
    const base = {
      provider: PROVIDER_ID,
      providerState: this._state,
      providerReady: this._booted,
      startedByProvider: this._startedByProvider,
      lastError: this._lastError,
    };

    if (!settings) {
      return {
        ...base,
        ok: !providerFailed,
        live: !providerClosed,
        ready: false,
        enabled: true,
        state: this._state,
      };
    }
    if (!settings.enabled) {
      const ready = !settings.required;
      return {
        ...base,
        ok: ready,
        live: true,
        ready,
        enabled: false,
        required: settings.required,
        state: 'disabled',
      };
    }
    if (!this._manager) {
      const ready = !providerFailed
        && !providerClosed
        && settings.readiness.requireListening !== true;
      return {
        ...base,
        ok: ready,
        live: !providerClosed,
        ready,
        enabled: true,
        required: settings.required,
        state: this._state,
        autoStart: settings.autoStart,
        addresses: emptyAddresses(),
      };
    }

    const managerHealth = this._manager.health();
    const live = !providerClosed && managerHealth.live !== false;
    const ready = !providerFailed
      && !providerClosed
      && managerHealth.ready === true;
    const ok = !providerFailed
      && !providerClosed
      && managerHealth.ok !== false;
    return {
      ...managerHealth,
      ...base,
      ok,
      live,
      ready,
      enabled: true,
      required: settings.required,
      state: managerHealth.state || this._manager.state || this._state,
    };
  }

  async readiness() {
    const settings = await this.settings();
    const health = this.health();
    const providerFailed = this._state === 'failed'
      || this._state === 'degraded'
      || this._state === 'closing'
      || this._state === 'closed';
    const ok = !settings.enabled
      ? !settings.required
      : providerFailed
        ? false
        : settings.readiness.requireListening
          ? health.ready === true && this._manager?.listening === true
          : health.live !== false && health.ok !== false;
    return {
      ...health,
      ok,
      ready: ok,
      requireListening: settings.readiness.requireListening,
      checkedAt: Date.now(),
    };
  }

  async liveness() {
    const settings = await this.settings();
    const health = this.health();
    const ok = !settings.enabled
      || (this._state !== 'closed' && health.live !== false);
    return {
      ...health,
      ok,
      live: ok,
      checkedAt: Date.now(),
    };
  }

  _createUnifiedApplication() {
    if (this._unifiedApp) return this._unifiedApp;
    if (!this._settings) {
      throw new UnifiedServerProviderError(
        'Unified runtime was resolved before provider init completed. Resolve it after Application.boot() or call provider.settings() first.',
        {
          code: 'UNIFIED_PROVIDER_NOT_INITIALIZED',
          phase: 'resolution',
        },
      );
    }

    const settings = this._settings;
    const dependencies = this._resolveRuntimeDependencies(settings, settings.runtime.start);
    const existingHttp = dependencies.http.value;

    if (existingHttp?.getUnifiedServer && existingHttp?.unified) {
      this._unifiedApp = existingHttp;
      this._manager = existingHttp.getUnifiedServer();
      this._dependencies = dependencies;
      this._wireManager(this._manager, settings);
      return this._unifiedApp;
    }

    try {
      const options = {
        ...settings.runtime.factory,
        httpApp: dependencies.http.value || undefined,
        wsApp: dependencies.websocket.value || undefined,
        tcpApp: dependencies.tcp.value || undefined,
        udpApp: dependencies.udp.value || undefined,
        closeExternal: settings.runtime.start.shutdown.closeExternal === true,
      };
      this._unifiedApp = Unified(options);
      this._manager = this._managerOf(this._unifiedApp);
      this._dependencies = dependencies;
      this._wireManager(this._manager, settings);
      return this._unifiedApp;
    } catch (cause) {
      this._unifiedApp = null;
      this._manager = null;
      throw new UnifiedServerProviderError('Failed to create the RawNode Unified composition runtime.', {
        code: 'UNIFIED_RUNTIME_CREATE_FAILED',
        phase: 'resolution',
        cause,
      });
    }
  }

  _managerOf(unifiedApp) {
    if (this._manager) return this._manager;
    const manager = unifiedApp?.getUnifiedServer?.() || unifiedApp?.unified || null;
    if (!manager || typeof manager.start !== 'function' || typeof manager.close !== 'function') {
      throw new UnifiedServerProviderError('Resolved Unified application does not expose a valid UnifiedServer manager.', {
        code: 'UNIFIED_MANAGER_INVALID',
        phase: 'resolution',
      });
    }
    this._manager = manager;
    return manager;
  }

  _resolveRuntimeDependencies(settings, startOptions) {
    const reuse = {
      http: settings.integration.reuseHttpRuntime,
      websocket: settings.integration.reuseWebSocketRuntime,
      tcp: settings.integration.reuseTcpRuntime,
      udp: settings.integration.reuseUdpRuntime,
    };
    const dependencies = emptyDependencies();

    for (const protocol of PROTOCOL_NAMES) {
      if (!startOptions.protocols[protocol] || !reuse[protocol]) continue;
      const record = resolveFirstBound(this.app, settings.integration.bindings[protocol]);
      assertRuntimeShape(protocol, record.value);
      dependencies[protocol] = record;
    }

    this._dependencies = dependencies;
    return dependencies;
  }

  _wireManager(manager, settings) {
    if (!manager || this._managerCleanups.length) return;
    const logger = createLogger(safeResolve(this.app, 'logger', console));
    const on = (event, listener) => {
      manager.on(event, listener);
      this._managerCleanups.push(() => manager.off?.(event, listener));
    };

    on('starting', (payload) => {
      this._setState('starting');
      dispatchFrameworkEvent(this.app, 'unified:runtime:starting', payload);
    });
    on('listening', (addresses) => {
      this._listeningAt ||= Date.now();
      this._setState('listening', { addresses });
      dispatchFrameworkEvent(this.app, 'unified:runtime:listening', addresses);
    });
    on('draining', (payload) => {
      this._setState('draining');
      dispatchFrameworkEvent(this.app, 'unified:runtime:draining', payload);
    });
    on('close', (payload) => {
      this._closedAt ||= Date.now();
      this._setState('closed');
      dispatchFrameworkEvent(this.app, 'unified:runtime:closed', payload);
    });
    on('protocolDegraded', (payload) => {
      logger.warn('[Unified] protocol degraded.', payload);
      dispatchFrameworkEvent(this.app, 'unified:runtime:protocol-degraded', payload);
    });
    on('state', (payload) => {
      const next = payload?.current;
      if (PROVIDER_STATES.has(next)) this._setState(next, payload?.details || null);
      if (settings.integration.bridgeEvents) {
        dispatchFrameworkEvent(this.app, 'unified:runtime:state', payload);
      }
    });
    on('error', (error, payload) => {
      this._lastError = safeError(error);
      if (manager.state === 'failed') this._setState('failed', { error: this._lastError });
      logger.error('[Unified] runtime error.', {
        code: error?.code,
        error: error?.message || String(error),
        phase: payload?.phase || error?.phase || null,
      });
      dispatchFrameworkEvent(this.app, 'unified:runtime:error', error, payload);
    });
    if (settings.integration.bridgeClassificationEvents) {
      on('classification', (payload) => {
        dispatchFrameworkEvent(this.app, 'unified:runtime:classification', payload);
      });
    }
  }

  _registerReadiness(settings) {
    if (!settings.readiness.enabled || this._readinessRegistry) return;
    const registry = safeResolve(this.app, 'app.readiness', null);
    if (!registry || typeof registry.register !== 'function') return;

    const readinessName = settings.readiness.name || 'unified.transport';
    const livenessName = settings.readiness.livenessName || 'unified.liveness';
    registry.register(readinessName, () => this.readiness(), {
      critical: settings.readiness.critical,
      timeoutMs: settings.readiness.timeoutMs,
      tags: ['readiness', 'transport', 'unified'],
    });
    this._readinessNames.push(readinessName);

    if (settings.readiness.liveness) {
      registry.register(livenessName, () => this.liveness(), {
        critical: true,
        timeoutMs: settings.readiness.timeoutMs,
        tags: ['liveness', 'transport', 'unified'],
      });
      this._readinessNames.push(livenessName);
    }

    this._readinessRegistry = registry;
  }

  _unregisterReadiness() {
    if (!this._readinessRegistry) return;
    for (const name of this._readinessNames.splice(0)) {
      try { this._readinessRegistry.unregister?.(name); } catch {}
    }
    this._readinessRegistry = null;
  }

  _installSignalHandlers(settings) {
    if (this._signalCleanups.length) return;
    const app = this.app;

    if (typeof app?.installSignalHandlers === 'function') {
      const before = new Map(settings.signals.signals.map((signal) => [signal, new Set(process.listeners(signal))]));
      app.installSignalHandlers({
        signals: settings.signals.signals,
        timeoutMs: settings.signals.timeoutMs,
        force: settings.signals.force,
        throwOnError: false,
        exit: settings.signals.exit,
        failureExitCode: 1,
      });

      for (const signal of settings.signals.signals) {
        const previous = before.get(signal) || new Set();
        for (const listener of process.listeners(signal)) {
          if (previous.has(listener)) continue;
          this._signalCleanups.push(() => {
            process.removeListener(signal, listener);
            if (app?._signalHandlers?.get?.(signal) === listener) app._signalHandlers.delete(signal);
          });
        }
      }
      return;
    }

    const signalManager = this._unifiedApp?.manageSignals?.({
      signals: settings.signals.signals,
      timeoutMs: settings.signals.timeoutMs,
      setExitCode: settings.signals.setExitCode,
      forceExit: settings.signals.exit,
      close: {
        timeoutMs: settings.lifecycle.shutdownTimeoutMs,
        forceCloseTimeoutMs: settings.lifecycle.forceCloseTimeoutMs,
        force: settings.signals.force,
      },
    });
    if (signalManager) {
      this._signalCleanups.push(() => signalManager.uninstall?.());
    }
  }

  _removeSignalHandlers() {
    for (const cleanup of this._signalCleanups.splice(0).reverse()) {
      try { cleanup(); } catch {}
    }
  }

  _installApplicationHelpers() {
    const app = this.app;
    if (typeof app.unified !== 'function') app.unified = () => app.resolve('unified.app');
    if (typeof app.unifiedApp !== 'function') app.unifiedApp = () => app.resolve('unified.app');
    if (typeof app.unifiedServer !== 'function') app.unifiedServer = () => app.resolve('unified.manager');
    if (typeof app.unifiedStart !== 'function') app.unifiedStart = (options = {}) => this.start(options);
    if (typeof app.unifiedListen !== 'function') app.unifiedListen = (...args) => this.listen(...args);
    if (typeof app.unifiedHealth !== 'function') app.unifiedHealth = () => this.health();
    if (typeof app.unifiedClose !== 'function') app.unifiedClose = (options = {}) => this.close(options);
  }

  _setState(next, details = null) {
    const state = String(next || '').trim();
    if (!PROVIDER_STATES.has(state)) {
      throw new UnifiedServerProviderError(`Unsupported Unified provider state [${state}].`, {
        code: 'UNIFIED_PROVIDER_STATE_INVALID',
        phase: 'lifecycle',
        details: { state },
      });
    }
    const previous = this._state;
    if (previous === state) return state;
    this._state = state;
    dispatchFrameworkEvent(this.app, 'unified:provider:state', {
      provider: PROVIDER_ID,
      previous,
      state,
      at: Date.now(),
      details: details ? cloneValue(details) : null,
    });
    return state;
  }

  providerMetrics() {
    return {
      provider: PROVIDER_ID,
      state: this._state,
      uptimeMs: (this._closedAt || Date.now()) - this._createdAt,
      initializedAt: this._initializedAt || null,
      bootedAt: this._bootedAt || null,
      listeningAt: this._listeningAt || null,
      closedAt: this._closedAt || null,
      booted: this._booted,
      startedByProvider: this._startedByProvider,
      hasRuntime: !!this._unifiedApp,
      hasManager: !!this._manager,
      lastError: this._lastError,
      stats: { ...this._stats },
    };
  }

  _doctorInstance() {
    return this._doctor ||= new UnifiedServerDoctor(this);
  }

  _dependencySummary() {
    return dependencyPublicSummary(this._dependencies || emptyDependencies());
  }

  _providerDiagnostics() {
    return {
      provider: PROVIDER_ID,
      booted: this._booted,
      startedByProvider: this._startedByProvider,
      settings: publicUnifiedProviderSettings(this._settings),
      dependencies: this._dependencySummary(),
      health: this.health(),
    };
  }

  _providerSnapshot() {
    return {
      state: this._manager?.state || (this._settings?.enabled === false ? 'disabled' : 'standby'),
      health: this.health(),
      diagnostics: this._providerDiagnostics(),
    };
  }
}

/* -------------------------------------------------------------------------- */
/* Small response/summary helpers                                             */
/* -------------------------------------------------------------------------- */

function emptyDependencies() {
  return {
    http: { binding: null, value: null },
    websocket: { binding: null, value: null },
    tcp: { binding: null, value: null },
    udp: { binding: null, value: null },
  };
}

function dependencyPublicSummary(dependencies) {
  const output = Object.create(null);
  for (const protocol of PROTOCOL_NAMES) {
    const record = dependencies?.[protocol] || {};
    output[protocol] = {
      reused: !!record.value,
      binding: record.binding || null,
      type: record.value?.constructor?.name || (typeof record.value === 'function' ? 'Function' : null),
    };
  }
  return output;
}

function publicStartOptions(options) {
  return {
    profile: options.profile,
    host: options.host,
    port: options.port,
    backlog: options.backlog,
    protocols: cloneValue(options.protocols),
    classification: {
      maxBytes: options.classification?.maxBytes,
      timeoutMs: options.classification?.timeoutMs,
      ambiguous: options.classification?.ambiguous,
    },
    tls: publicTls(options.tls),
    proxyProtocol: {
      enabled: options.proxyProtocol?.enabled === true,
      required: options.proxyProtocol?.required === true,
      trustedConfigured: !!options.proxyProtocol?.trusted,
    },
  };
}

function emptyAddresses() {
  return {
    primary: null,
    tcp: null,
    udp: null,
    http: null,
    websocket: null,
    rawTcp: null,
    sameNumericPort: false,
  };
}

function emptyMetrics() {
  return {
    provider: PROVIDER_ID,
    state: 'standby',
    counters: {},
    gauges: {},
    histograms: {},
  };
}

function sendJson(res, status, payload) {
  if (typeof res?.status === 'function' && typeof res?.json === 'function') {
    return res.status(status).json(payload);
  }
  const raw = res?.raw || res;
  raw.statusCode = status;
  raw.setHeader?.('content-type', 'application/json; charset=utf-8');
  return raw.end?.(JSON.stringify(payload));
}

function sendText(res, status, payload, contentType = 'text/plain; charset=utf-8') {
  if (typeof res?.status === 'function' && typeof res?.type === 'function' && typeof res?.send === 'function') {
    return res.status(status).type(contentType).send(payload);
  }
  const raw = res?.raw || res;
  raw.statusCode = status;
  raw.setHeader?.('content-type', contentType);
  return raw.end?.(String(payload));
}

export default UnifiedServerServiceProvider;

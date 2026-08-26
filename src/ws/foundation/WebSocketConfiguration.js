'use strict';

const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

const PROFILES = Object.freeze({
  compat: Object.freeze({
    profile: 'compat'
  }),

  balanced: Object.freeze({
    profile: 'balanced',
    dynamicNamespaces: true,
    allowNamespaceFromPath: false,
    maxNamespaces: 1024,
    maxConnections: 100_000,
    middlewareTimeoutMs: 15_000,
    eventSocket: {
      maxAckCallbacks: 4096,
      maxBufferMessages: 4096,
      maxBufferBytes: 4 * 1024 * 1024,
      closeOnProtocolError: false
    },
    gracefulShutdown: {
      enabled: true,
      timeoutMs: 15_000
    }
  }),

  production: Object.freeze({
    profile: 'production',
    dynamicNamespaces: false,
    allowNamespaceFromPath: false,
    maxNamespaces: 256,
    maxConnections: 100_000,
    middlewareTimeoutMs: 10_000,
    trustProxy: false,
    strictAdmission: true,
    eventSocket: {
      maxAckCallbacks: 2048,
      maxBufferMessages: 2048,
      maxBufferBytes: 2 * 1024 * 1024,
      closeOnProtocolError: true,
      closeOnBackpressureOverflow: true
    },
    gracefulShutdown: {
      enabled: true,
      timeoutMs: 20_000
    },
    observability: {
      enabled: true,
      redact: true,
      flightRecorderSize: 1024
    }
  }),

  strict: Object.freeze({
    profile: 'strict',
    dynamicNamespaces: false,
    allowNamespaceFromPath: false,
    maxNamespaces: 128,
    maxConnections: 50_000,
    middlewareTimeoutMs: 5_000,
    trustProxy: false,
    strictAdmission: true,
    requireEventContracts: true,
    eventSocket: {
      maxAckCallbacks: 1024,
      maxBufferMessages: 1024,
      maxBufferBytes: 1024 * 1024,
      closeOnProtocolError: true,
      closeOnBackpressureOverflow: true,
      ackNoListener: true
    },
    gracefulShutdown: {
      enabled: true,
      timeoutMs: 15_000
    },
    observability: {
      enabled: true,
      redact: true,
      flightRecorderSize: 2048
    }
  })
});

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function clone(value, seen = new WeakMap()) {
  if (value == null || typeof value !== 'object') return value;
  if (seen.has(value)) return seen.get(value);
  if (Array.isArray(value)) {
    const out = [];
    seen.set(value, out);
    for (const item of value) out.push(clone(item, seen));
    return out;
  }
  if (!isPlainObject(value)) return value;
  const out = Object.create(null);
  seen.set(value, out);
  for (const [key, item] of Object.entries(value)) {
    if (!BLOCKED_KEYS.has(key)) out[key] = clone(item, seen);
  }
  return out;
}

function merge(...sources) {
  const out = Object.create(null);
  for (const source of sources) {
    if (!isPlainObject(source)) continue;
    for (const [key, value] of Object.entries(source)) {
      if (BLOCKED_KEYS.has(key)) continue;
      if (isPlainObject(value)) out[key] = merge(isPlainObject(out[key]) ? out[key] : {}, value);
      else out[key] = clone(value);
    }
  }
  return out;
}

function deepFreeze(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const item of Object.values(value)) deepFreeze(item, seen);
  return Object.freeze(value);
}

function assertPositiveOrZero(value, key) {
  if (value == null) return;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) throw new TypeError(`[rawnode-ws] ${key} must be a non-negative finite number`);
}

export class WebSocketConfiguration {
  constructor(options = {}) {
    const profileName = String(options.profile || 'compat').trim().toLowerCase();
    if (!(profileName in PROFILES)) {
      throw new TypeError(`[rawnode-ws] Unknown profile "${profileName}". Expected compat, balanced, production, or strict.`);
    }

    const profile = PROFILES[profileName];
    const value = merge(profile, options, { profile: profileName });

    assertPositiveOrZero(value.maxConnections, 'maxConnections');
    assertPositiveOrZero(value.maxNamespaces, 'maxNamespaces');
    assertPositiveOrZero(value.middlewareTimeoutMs, 'middlewareTimeoutMs');
    assertPositiveOrZero(value.eventSocket?.maxAckCallbacks, 'eventSocket.maxAckCallbacks');
    assertPositiveOrZero(value.eventSocket?.maxBufferMessages, 'eventSocket.maxBufferMessages');
    assertPositiveOrZero(value.eventSocket?.maxBufferBytes, 'eventSocket.maxBufferBytes');

    if (profileName === 'strict' && value.dynamicNamespaces === true) {
      throw new TypeError('[rawnode-ws] strict profile cannot enable dynamicNamespaces');
    }

    this.profile = profileName;
    this.value = deepFreeze(value);
  }

  get(path, fallback = undefined) {
    if (!path) return this.value;
    let cursor = this.value;
    for (const part of String(path).split('.')) {
      if (cursor == null || BLOCKED_KEYS.has(part)) return fallback;
      cursor = cursor[part];
    }
    return cursor === undefined ? fallback : cursor;
  }

  toOptions() {
    return clone(this.value);
  }

  toJSON() {
    return this.toOptions();
  }

  static profiles() {
    return Object.keys(PROFILES);
  }
}

export function resolveWebSocketOptions(options = {}) {
  if (!options || typeof options !== 'object') return {};
  if (!options.profile || String(options.profile).toLowerCase() === 'compat') return { ...options };
  return new WebSocketConfiguration(options).toOptions();
}

export { PROFILES as WEBSOCKET_PROFILES };
export default WebSocketConfiguration;

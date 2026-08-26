'use strict';
// src/foundation/providers/TransportProviderBase.js
//
// Shared helpers for TCP / WS / UDP providers (no external deps).
//
// Key goals:
// - Env conventions: RAWNODE_<TRANSPORT>_<KEY> (preferred) + <TRANSPORT>_<KEY> (legacy)
// - Simple parsing helpers (bool/number/port)
// - Safe container resolve (never throws; supports deferred providers via resolve+catch)
// - Optional shutdown hook via events emitter (app:shutdown)

export function isPlainObject(value) {
  if (value === null || typeof value !== 'object') return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function deepGet(obj, path, fallback = undefined) {
  if (!obj) return fallback;

  const parts = Array.isArray(path) ? path : String(path).split('.');
  let cur = obj;

  for (let i = 0; i < parts.length; i++) {
    const k = parts[i];
    if (cur == null || typeof cur !== 'object') return fallback;
    if (!(k in cur)) return fallback;
    cur = cur[k];
  }

  return cur === undefined ? fallback : cur;
}

const TRUE = new Set(['1', 'true', 't', 'yes', 'y', 'on']);
const FALSE = new Set(['0', 'false', 'f', 'no', 'n', 'off']);

export function parseBool(v, fallback = false) {
  if (v === undefined || v === null) return fallback;
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;

  const s = String(v).trim().toLowerCase();
  if (TRUE.has(s)) return true;
  if (FALSE.has(s)) return false;
  return fallback;
}

// Alias (some providers prefer toBool naming)
export const toBool = parseBool;

export function toNumber(v, fallback = undefined) {
  if (v === undefined || v === null || v === '') return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export function toPort(v, fallback = 0) {
  const n = toNumber(v, fallback);
  const i = (n | 0);
  if (!Number.isFinite(i) || i < 0 || i > 65535) return fallback;
  return i;
}

export function nonEmptyString(v) {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  return s.length ? s : null;
}

export function uppercaseEnvSafe(name) {
  if (!name) return '';
  return String(name)
    .trim()
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toUpperCase();
}

/**
 * Returns an env getter:
 * - supports RAWNODE_<TRANSPORT>_<KEY> and <TRANSPORT>_<KEY>
 * - supports per-server: RAWNODE_<TRANSPORT>_<SERVER>_<KEY> and <TRANSPORT>_<SERVER>_<KEY>
 */
export function makeEnvGet(transport) {
  const T = uppercaseEnvSafe(transport);

  return function envGet(serverName, key, fallback = undefined) {
    const s = uppercaseEnvSafe(serverName);
    const k = uppercaseEnvSafe(key);

    const named = !!(serverName && serverName !== 'default');
    const primary = named ? `RAWNODE_${T}_${s}_${k}` : `RAWNODE_${T}_${k}`;
    const legacy = named ? `${T}_${s}_${k}` : `${T}_${k}`;

    const raw = process.env[primary] ?? process.env[legacy];
    return raw === undefined ? fallback : raw;
  };
}

/**
 * Safe resolve (never throws).
 * Important: DO NOT pre-check container.has(), because that can block deferred-provider interceptors.
 */
export function safeResolve(appOrContainer, key) {
  try {
    if (appOrContainer && typeof appOrContainer.resolve === 'function') {
      return appOrContainer.resolve(key);
    }
    if (appOrContainer && typeof appOrContainer.container?.resolve === 'function') {
      return appOrContainer.container.resolve(key);
    }
    if (appOrContainer && typeof appOrContainer.get === 'function') {
      return appOrContainer.get(key);
    }
    return null;
  } catch (_) {
    return null;
  }
}

export function resolveLogger(appOrContainer, fallback = console) {
  const l = safeResolve(appOrContainer, 'logger');
  return l || fallback;
}

export class TransportProviderBase {
  static dependencies = ['app'];
  static priority = 10;

  constructor(app, opts = {}) {
    this.app = app;
    this.transport = opts.transport || 'transport';
    this._shutdownOnce = false;
  }

  tryResolve(key) {
    return safeResolve(this.app, key);
  }

  logger() {
    return resolveLogger(this.app, console);
  }

  /**
   * Hook app:shutdown once.
   * Note: ServiceContainer.teardownProviders() will also call provider.teardown() in reverse order.
   */
  onShutdown(handler) {
    const events = safeResolve(this.app, 'events');
    if (!events || typeof events.on !== 'function') return;

    events.on('app:shutdown', async () => {
      if (this._shutdownOnce) return;
      this._shutdownOnce = true;
      try {
        await handler();
      } catch (_) {}
    });
  }
}

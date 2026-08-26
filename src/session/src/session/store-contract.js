'use strict';

// src/session/store-contract.js
// Versioned record envelope, store validation, capabilities, and compatibility readers.

import { safeClone } from './serializer.js';
import {
  SessionError,
  SessionConflictError,
  SessionStoreUnavailableError,
  SessionRecordCorruptionError,
} from './errors.js';
import { storeCapabilities } from './store-capabilities.js';

export { SessionConflictError } from './errors.js';

export const SESSION_RECORD_FORMAT_VERSION = 3;
export const SESSION_RECORD_MARKER = 1;

export class SessionStoreError extends SessionError {
  constructor(message, options = {}) {
    super(message, {
      ...options,
      name: 'SessionStoreError',
      code: options.code || 'SESSION_STORE_ERROR',
      store: options.store,
    });
  }
}

export function isSessionRecord(value) {
  return !!(value && typeof value === 'object' && (
    value.__rawnodeSessionRecord === SESSION_RECORD_MARKER ||
    (Object.prototype.hasOwnProperty.call(value, 'data') && Object.prototype.hasOwnProperty.call(value, 'version'))
  ));
}

export function makeSessionRecord(data, options = {}) {
  const now = Number.isFinite(Number(options.now)) ? Number(options.now) : Date.now();
  return {
    __rawnodeSessionRecord: SESSION_RECORD_MARKER,
    formatVersion: Number.isFinite(Number(options.formatVersion)) ? Number(options.formatVersion) : SESSION_RECORD_FORMAT_VERSION,
    data: safeClone(data || Object.create(null)),
    internal: options.internal && typeof options.internal === 'object' ? safeClone(options.internal) : Object.create(null),
    version: Number.isFinite(Number(options.version)) ? Number(options.version) : 1,
    createdAt: Number.isFinite(Number(options.createdAt)) ? Number(options.createdAt) : now,
    updatedAt: Number.isFinite(Number(options.updatedAt)) ? Number(options.updatedAt) : now,
    expiresAt: normalizeTimestamp(options.expiresAt),
    absoluteExpiresAt: normalizeTimestamp(options.absoluteExpiresAt),
    meta: options.meta && typeof options.meta === 'object' ? { ...options.meta } : Object.create(null),
  };
}

export function normalizeRecord(value, fallback = {}) {
  if (!value) return null;
  try {
    if (isSessionRecord(value)) {
      return {
        formatVersion: Number(value.formatVersion || value.schema_version || fallback.formatVersion || 1),
        data: safeClone(value.data || Object.create(null)),
        internal: value.internal && typeof value.internal === 'object' ? safeClone(value.internal) : Object.create(null),
        version: finite(value.version, finite(fallback.version, 0)),
        createdAt: normalizeTimestamp(value.createdAt ?? value.created_at ?? fallback.createdAt),
        updatedAt: normalizeTimestamp(value.updatedAt ?? value.updated_at ?? fallback.updatedAt),
        expiresAt: normalizeTimestamp(value.expiresAt ?? value.expires_at ?? fallback.expiresAt),
        absoluteExpiresAt: normalizeTimestamp(value.absoluteExpiresAt ?? value.absolute_expires_at ?? fallback.absoluteExpiresAt),
        meta: value.meta && typeof value.meta === 'object' ? { ...value.meta } : Object.create(null),
      };
    }

    return {
      formatVersion: Number(fallback.formatVersion || 0),
      data: safeClone(value),
      internal: Object.create(null),
      version: finite(fallback.version, 0),
      createdAt: normalizeTimestamp(fallback.createdAt),
      updatedAt: normalizeTimestamp(fallback.updatedAt),
      expiresAt: normalizeTimestamp(fallback.expiresAt),
      absoluteExpiresAt: normalizeTimestamp(fallback.absoluteExpiresAt),
      meta: fallback.meta && typeof fallback.meta === 'object' ? { ...fallback.meta } : Object.create(null),
    };
  } catch (cause) {
    throw new SessionRecordCorruptionError('Session record could not be normalized.', { cause });
  }
}

export function extractLegacyInternal(record) {
  if (!record) return null;
  const normalized = normalizeRecord(record);
  const data = normalized.data && typeof normalized.data === 'object' ? normalized.data : Object.create(null);
  const internal = normalized.internal && typeof normalized.internal === 'object' ? normalized.internal : Object.create(null);
  if (Object.prototype.hasOwnProperty.call(data, '__flash') && internal.flash == null) {
    internal.flash = safeClone(data.__flash);
    delete data.__flash;
  }
  if (Object.prototype.hasOwnProperty.call(data, '__csrf') && internal.csrf == null) {
    internal.csrf = safeClone(data.__csrf);
    delete data.__csrf;
  }
  normalized.data = data;
  normalized.internal = internal;
  return normalized;
}

export function assertSessionStore(store) {
  if (!store || typeof store !== 'object') throw new SessionStoreError('Session store must be an object.');
  for (const method of ['get', 'set', 'destroy']) {
    if (typeof store[method] !== 'function') throw new SessionStoreError(`Session store must implement ${method}().`, { store: store.name });
  }
  return store;
}

export async function storeHealth(store) {
  if (!store) return { ok: true, driver: 'stateless', capabilities: storeCapabilities(null) };
  try {
    const health = typeof store.health === 'function'
      ? await store.health()
      : { ok: true, driver: store.constructor?.name || 'custom', health: 'not_implemented' };
    return { ...health, capabilities: storeCapabilities(store) };
  } catch (cause) {
    const error = new SessionStoreUnavailableError('Session store health check failed.', { cause, store: store.name });
    return { ok: false, driver: store.name || store.constructor?.name || 'custom', error: error.message, code: error.code, capabilities: storeCapabilities(store) };
  }
}

export function conflictResult(expectedVersion, actualVersion, details = {}) {
  return { ok: false, conflict: true, expectedVersion, actualVersion, ...details };
}

export function throwConflict(sessionId, expectedVersion, actualVersion, options = {}) {
  throw new SessionConflictError(sessionId, expectedVersion, actualVersion, options);
}

function finite(value, fallback) {
  const normalized = Number(value);
  return Number.isFinite(normalized) ? normalized : fallback;
}

function normalizeTimestamp(value) {
  if (value == null) return null;
  if (value instanceof Date) return value.getTime();
  const normalized = Number(value);
  if (Number.isFinite(normalized)) return normalized;
  const parsed = new Date(value).getTime();
  return Number.isFinite(parsed) ? parsed : null;
}

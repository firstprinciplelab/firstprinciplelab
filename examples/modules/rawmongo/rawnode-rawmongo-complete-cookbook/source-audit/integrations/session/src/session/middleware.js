'use strict';

// src/session/middleware.js
// Laravel-like fluent session context with sidecar internals, revisioned commits,
// safe response integration, request locks, flash, CSRF, and typed lifecycle hooks.

import { randomBytes } from 'node:crypto';
import { Buffer } from 'node:buffer';

import { SessionManager } from './manager.js';
import { createMutationTracker, isPlainObjectSession } from './tracker.js';
import { SessionCommitCoordinator } from './commit-coordinator.js';
import { maskCsrfToken, safeCsrfEqual, unmaskCsrfToken } from './csrf.js';
import { SessionLateMutationError } from './errors.js';
import { runWithSessionContext } from './context.js';

export const SESSION_META = Symbol.for('rawnode.session.meta');

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MISSING = Symbol('rawnode.session.missing');
const API_NAMES = new Set([
  'id', 'version', 'isNew', 'isDirty', 'isReadOnly', 'get', 'set', 'put', 'has', 'missing',
  'forget', 'forgetMany', 'forgetMatching', 'pull', 'all', 'snapshot', 'only', 'except',
  'clear', 'replace', 'getMany', 'putMany', 'hasAny', 'hasAll', 'remember', 'rememberFor',
  'rememberUntil', 'increment', 'decrement', 'push', 'append', 'merge', 'boolean', 'number',
  'string', 'date', 'bag', 'scope', 'namespace', 'flash', 'flashMany', 'flashNow', 'now',
  'reflash', 'reflashOnly', 'keep', 'hasFlash', 'flashAll', 'old', 'withInput', 'withErrors',
  'errors', 'hasErrors', 'clearErrors', 'success', 'info', 'warning', 'error', 'csrfToken',
  'verifyCsrf', 'rotateCsrf', 'expiresIn', 'expiresAt', 'absoluteExpiresAt', 'ttl', 'touch',
  'save', 'commit', 'commitRequired', 'regenerate', 'rotate', 'destroy', 'invalidate',
  'destroyOtherSessions', 'revokeUserSessions', 'revokeTenantSessions', 'readOnly', 'withLock',
  'transaction', 'compareAndSet', 'incrementAtomic', 'appendAtomic', 'beforeCommit',
  'afterCommit', 'onConflict', 'onCommitError', 'onDestroy', 'coordinator', 'manager',
]);

function hasKeys(value) { return !!(value && typeof value === 'object' && Object.keys(value).length); }
function isPlainObject(value) { return isPlainObjectSession(value); }
function nullObject(input) {
  const output = Object.create(null);
  if (!input || typeof input !== 'object') return output;
  for (const key of Object.keys(input)) {
    if (!DANGEROUS_KEYS.has(key)) output[key] = input[key];
  }
  return output;
}
function clone(value) {
  if (value === undefined) return undefined;
  try { return structuredClone(value); }
  catch { try { return JSON.parse(JSON.stringify(value)); } catch { return value; } }
}
function normalizePath(path) {
  if (Array.isArray(path)) return path.map(String).filter(Boolean).filter((part) => !DANGEROUS_KEYS.has(part));
  if (!path || typeof path !== 'string') return [];
  return path.split('.').map((part) => part.trim()).filter(Boolean).filter((part) => !DANGEROUS_KEYS.has(part));
}
function deepGet(object, path, fallback) {
  const parts = normalizePath(path);
  if (!parts.length) return fallback;
  let cursor = object;
  for (const part of parts) {
    if (cursor == null || typeof cursor !== 'object') return fallback;
    cursor = cursor[part];
  }
  return cursor === undefined ? fallback : cursor;
}
function deepSet(object, path, value) {
  const parts = normalizePath(path);
  if (!parts.length) return false;
  let cursor = object;
  for (let index = 0; index < parts.length - 1; index++) {
    const key = parts[index];
    if (!cursor[key] || typeof cursor[key] !== 'object') cursor[key] = /^\d+$/.test(parts[index + 1]) ? [] : Object.create(null);
    cursor = cursor[key];
  }
  cursor[parts.at(-1)] = value;
  return true;
}
function deepDelete(object, path) {
  const parts = normalizePath(path);
  if (!parts.length) return false;
  let cursor = object;
  for (let index = 0; index < parts.length - 1; index++) {
    if (!cursor || typeof cursor !== 'object') return false;
    cursor = cursor[parts[index]];
  }
  if (!cursor || typeof cursor !== 'object' || !Object.prototype.hasOwnProperty.call(cursor, parts.at(-1))) return false;
  return delete cursor[parts.at(-1)];
}
function replaceObject(target, source) {
  for (const key of Object.keys(target)) delete target[key];
  for (const [key, value] of Object.entries(source || {})) target[key] = value;
}
function makeCsrfToken() { return randomBytes(32).toString('base64url'); }

function headersOf(req) { return req?.headers || req?.raw?.headers || Object.create(null); }
function remoteAddress(req) { return req?.socket?.remoteAddress || req?.raw?.socket?.remoteAddress || req?.connection?.remoteAddress || ''; }
function trustedProxy(req, trustProxy) {
  if (trustProxy === true) return true;
  if (!trustProxy) return false;
  if (typeof trustProxy === 'function') return !!trustProxy(req);
  const remote = remoteAddress(req);
  if (Array.isArray(trustProxy)) return trustProxy.includes(remote);
  if (typeof trustProxy === 'string') return trustProxy.split(',').map((value) => value.trim()).includes(remote);
  if (Number.isFinite(Number(trustProxy))) return Number(trustProxy) > 0;
  return false;
}
export function isSecureRequest(req, trustProxy = false) {
  const raw = req?.raw || req;
  if (raw?.socket?.encrypted || req?.secure === true || req?._secure === true) return true;
  if (!trustedProxy(req, trustProxy)) return false;
  const headers = headersOf(req);
  const protocol = headers['x-forwarded-proto'] || headers['X-Forwarded-Proto'];
  if (protocol && String(protocol).split(',')[0].trim().toLowerCase() === 'https') return true;
  const ssl = headers['x-forwarded-ssl'] || headers['X-Forwarded-Ssl'];
  return String(ssl || '').trim().toLowerCase() === 'on';
}
function requestCookieHeader(req) { return headersOf(req).cookie || headersOf(req).Cookie || ''; }
function callNext(next, error) {
  if (typeof next === 'function') return next(error);
  if (error) throw error;
  return undefined;
}

function installResponseSessionHelpers(response, session) {
  const targets = [response, response?.raw].filter((value, index, list) => value && list.indexOf(value) === index);
  for (const target of targets) {
    defineResponseHelper(target, 'with', function withFlash(key, value) {
      if (key && typeof key === 'object' && !Array.isArray(key) && arguments.length === 1) session.flashMany(key);
      else session.flash(key, value);
      return this;
    });
    defineResponseHelper(target, 'withMany', function withMany(values = {}) { session.flashMany(values); return this; });
    defineResponseHelper(target, 'withInput', function withInput(input = {}) { session.withInput(input); return this; });
    defineResponseHelper(target, 'withErrors', function withErrors(errors = {}, bag = 'default') { session.withErrors(errors, bag); return this; });
    defineResponseHelper(target, 'withStatus', function withStatus(message) { session.flash('status', message); return this; });
    defineResponseHelper(target, 'withSuccess', function withSuccess(message) { session.success(message); return this; });
    defineResponseHelper(target, 'withInfo', function withInfo(message) { session.info(message); return this; });
    defineResponseHelper(target, 'withWarning', function withWarning(message) { session.warning(message); return this; });
    defineResponseHelper(target, 'withError', function withError(message) { session.error(message); return this; });
  }
}

function defineResponseHelper(target, name, callback) {
  if (!target || name in target) return;
  Object.defineProperty(target, name, {
    configurable: true,
    enumerable: false,
    writable: true,
    value: callback,
  });
}
function durationMs(value, fallback = 0) {
  if (value instanceof Date) return Math.max(0, value.getTime() - Date.now());
  if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, value);
  const raw = String(value || '').trim();
  if (!raw) return fallback;
  if (/^\d+$/.test(raw)) return Number(raw);
  const match = raw.match(/^(\d+(?:\.\d+)?)(ms|s|m|h|d|w)$/i);
  if (!match) return fallback;
  const amount = Number(match[1]);
  const multiplier = { ms: 1, s: 1_000, m: 60_000, h: 3_600_000, d: 86_400_000, w: 604_800_000 }[match[2].toLowerCase()];
  return Math.max(0, Math.trunc(amount * multiplier));
}

function makeBag(session, prefix) {
  const base = String(prefix || '').replace(/^\.+|\.+$/g, '');
  const path = (name) => base ? `${base}.${name}` : String(name || '');
  return Object.freeze({
    get: (name, fallback = null) => session.get(path(name), fallback),
    set: (name, value) => { session.set(path(name), value); return session; },
    put: (name, value) => { session.set(path(name), value); return session; },
    putMany: (values) => { for (const [key, value] of Object.entries(values || {})) session.set(path(key), value); return session; },
    has: (name) => session.has(path(name)),
    missing: (name) => session.missing(path(name)),
    pull: (name, fallback = null) => session.pull(path(name), fallback),
    forget: (name) => { session.forget(path(name)); return session; },
    increment: (name, by = 1) => session.increment(path(name), by),
    decrement: (name, by = 1) => session.decrement(path(name), by),
    push: (name, value) => { session.push(path(name), value); return session; },
    merge: (name, value) => { session.merge(path(name), value); return session; },
    clear: () => { if (base) session.forget(base); else session.clear(); return session; },
    all: () => base ? session.get(base, Object.create(null)) : session.all(),
    snapshot: () => clone(base ? session.get(base, Object.create(null)) : session.all()),
  });
}

function normalizeConfiguration(manager, options) {
  const base = manager.config;
  return {
    rolling: options.rolling ?? base.rolling,
    resave: options.resave ?? base.resave,
    saveUninitialized: options.saveUninitialized ?? base.saveUninitialized,
    destroyEmpty: options.destroyEmpty ?? base.destroyEmpty,
    keepCsrfWhenEmpty: options.keepCsrfWhenEmpty ?? base.keepCsrfWhenEmpty,
    trackDeep: options.trackDeep !== false,
    writeMode: options.writeMode || base.writeMode || base.commit.writeMode,
    commitOnClose: options.commitOnClose ?? base.commitOnClose ?? base.commit.commitOnClose,
    maxCookieSize: Number(options.maxCookieSize ?? base.maxCookieSize) || 3800,
    strictCookieSize: options.strictCookieSize ?? base.strictCookieSize,
    trustProxy: options.trustProxy ?? base.trustProxy,
    userKey: options.userKey,
    tenantKey: options.tenantKey,
    logger: options.logger || manager.logger || console,
    record: { ...base.record, ...(options.record || {}) },
    commit: { ...base.commit, ...(options.commitOptions || options.commitPolicy || {}) },
    csrf: { ...base.csrf, ...(options.csrf || {}) },
    onError: options.onError,
  };
}

function deriveRegistryMeta(data, req, cfg, existing = {}) {
  const userKey = cfg.userKey || 'user_id';
  const tenantKey = cfg.tenantKey || 'tenant_id';
  const userId = deepGet(data, userKey, req?.user?.id ?? req?.user?._id ?? existing.userId ?? null);
  const tenantId = deepGet(data, tenantKey, req?.tenant?.id ?? req?.tenantId ?? existing.tenantId ?? null);
  return {
    ...existing,
    userId: userId == null ? null : String(userId),
    tenantId: tenantId == null ? null : String(tenantId),
  };
}

function defineSessionApi(target, tracker, meta, req, res, cfg) {
  const manager = meta.manager;
  const touchInternal = (type, path, details) => {
    meta.coordinator?.beforeMutation({ type, path: `@internal.${path}`, details });
    meta.internalVersion++;
  };
  const ensureId = () => {
    if (!manager.store) return null;
    if (!meta.id) {
      if (meta.coordinator?.headersFinalized) {
        throw new SessionLateMutationError(
          'A new stateful session ID cannot be allocated after response headers were sent.',
          { code: 'SESSION_ID_AFTER_HEADERS' },
        );
      }
      meta.id = manager.newId();
      meta.newId = true;
      meta.forceCookie = true;
      req.sessionID = meta.id;
    }
    return meta.id;
  };
  meta.ensureId = ensureId;

  const firstPart = (path) => normalizePath(path)[0] || null;
  const isReservedPath = (path) => API_NAMES.has(firstPart(path));
  const getValue = (path, fallback = null) => {
    const normalized = normalizePath(path);
    if (!normalized.length) return fallback;
    purgeExpired(path);
    return isReservedPath(path)
      ? deepGet(meta.reserved, normalized, fallback)
      : deepGet(target, normalized, fallback);
  };
  const setValue = (path, value) => {
    if (manager.store) ensureId();
    if (isReservedPath(path)) {
      meta.coordinator?.beforeMutation({ type: 'set', path: `@reserved.${path}`, value });
      deepSet(meta.reserved, normalizePath(path), value);
      touchInternal('set', `reserved.${path}`);
    } else {
      deepSet(target, path, value);
    }
    return target;
  };
  const deleteValue = (path) => {
    if (isReservedPath(path)) {
      const changed = deepDelete(meta.reserved, normalizePath(path));
      if (changed) touchInternal('delete', `reserved.${path}`);
      return changed;
    }
    return deepDelete(target, path);
  };
  const purgeExpired = (path) => {
    const key = normalizePath(path).join('.');
    const expiresAt = Number(meta.expirations[key]) || 0;
    if (!expiresAt || expiresAt > manager.now()) return false;
    delete meta.expirations[key];
    deleteValue(key);
    touchInternal('expire', `expirations.${key}`);
    return true;
  };
  const clearExpiredEntries = () => {
    const now = manager.now();
    for (const [path, expiresAt] of Object.entries(meta.expirations)) {
      if (Number(expiresAt) > 0 && Number(expiresAt) <= now) purgeExpired(path);
    }
  };

  const csrfBucket = () => meta.csrf;
  const allData = () => {
    clearExpiredEntries();
    const output = Object.create(null);
    for (const key of Object.keys(target)) output[key] = target[key];
    for (const [key, value] of Object.entries(meta.reserved)) output[key] = value;
    return output;
  };
  const exportSnapshot = () => {
    clearExpiredEntries();
    const data = allData();
    const persistentInternal = Object.create(null);
    if (hasKeys(meta.flashNext)) persistentInternal.flash = clone(meta.flashNext);
    if (hasKeys(meta.csrf)) persistentInternal.csrf = clone(meta.csrf);
    if (hasKeys(meta.expirations)) persistentInternal.expirations = { ...meta.expirations };
    if (hasKeys(meta.reserved)) persistentInternal.reserved = clone(meta.reserved);

    let internal = persistentInternal;
    if (cfg.record.internalStorage === 'inline') {
      if (persistentInternal.flash) data.__flash = persistentInternal.flash;
      if (persistentInternal.csrf) data.__csrf = persistentInternal.csrf;
      if (persistentInternal.expirations) data.__session_expirations = persistentInternal.expirations;
      if (persistentInternal.reserved) data.__session_reserved = persistentInternal.reserved;
      internal = Object.create(null);
    }

    const userKeys = Object.keys(data).filter((key) => !['__flash', '__csrf', '__session_expirations', '__session_reserved'].includes(key));
    const csrfPersistent = cfg.keepCsrfWhenEmpty !== false && hasKeys(meta.csrf);
    const empty = userKeys.length === 0
      && !hasKeys(meta.reserved)
      && !hasKeys(meta.flashNext)
      && !csrfPersistent;
    return {
      data,
      internal,
      empty,
      internalDirty: meta.internalVersion !== meta.internalCommittedVersion || meta.flashConsumed,
      hasPersistentInternal: hasKeys(persistentInternal),
      estimatedBytes: 0,
    };
  };
  meta.snapshot = exportSnapshot;

  const sessionApi = {
    id: { enumerable: false, get() { return meta.id || null; } },
    version: { enumerable: false, get() { return meta.version ?? null; } },
    isNew: { enumerable: false, get() { return !meta.hadCookie || meta.newId === true; } },
    isDirty: { enumerable: false, value() { return tracker.isDirty() || meta.internalVersion !== meta.internalCommittedVersion || meta.flashConsumed; } },
    isReadOnly: { enumerable: false, get() { return meta.readOnly === true; } },
    manager: { enumerable: false, get() { return manager; } },
    coordinator: { enumerable: false, get() { return meta.coordinator || null; } },

    get: { enumerable: false, value(path, fallback = null) { return getValue(path, fallback); } },
    set: { enumerable: false, value(path, value) { setValue(path, value); return this; } },
    put: { enumerable: false, value(path, value) { return this.set(path, value); } },
    has: { enumerable: false, value(path) { return getValue(path, MISSING) !== MISSING; } },
    missing: { enumerable: false, value(path) { return !this.has(path); } },
    forget: { enumerable: false, value(paths) { for (const path of Array.isArray(paths) ? paths : [paths]) deleteValue(path); return this; } },
    forgetMany: { enumerable: false, value(paths) { return this.forget(paths); } },
    forgetMatching: { enumerable: false, value(prefix) { const normalized = String(prefix || ''); for (const key of Object.keys(allData())) if (key.startsWith(normalized)) deleteValue(key); return this; } },
    pull: { enumerable: false, value(path, fallback = null) { const value = getValue(path, fallback); deleteValue(path); return value; } },

    all: { enumerable: false, value() { return allData(); } },
    snapshot: { enumerable: false, value() { return clone(allData()); } },
    only: { enumerable: false, value(keys) { const output = Object.create(null); for (const key of Array.isArray(keys) ? keys : [keys]) output[key] = getValue(key); return output; } },
    except: { enumerable: false, value(keys) { const deny = new Set(Array.isArray(keys) ? keys : [keys]); const output = allData(); for (const key of deny) delete output[key]; return output; } },
    getMany: { enumerable: false, value(keys, fallback = null) { const output = Object.create(null); for (const key of keys || []) output[key] = getValue(key, fallback); return output; } },
    putMany: { enumerable: false, value(values) { for (const [key, value] of Object.entries(values || {})) setValue(key, value); return this; } },
    hasAny: { enumerable: false, value(keys) { return (keys || []).some((key) => this.has(key)); } },
    hasAll: { enumerable: false, value(keys) { return (keys || []).every((key) => this.has(key)); } },
    clear: { enumerable: false, value() {
      tracker.mutate('clear', '*', () => replaceObject(target, Object.create(null)));
      replaceObject(meta.reserved, Object.create(null));
      replaceObject(meta.flashNow, Object.create(null));
      replaceObject(meta.flashNext, Object.create(null));
      replaceObject(meta.csrf, Object.create(null));
      replaceObject(meta.expirations, Object.create(null));
      touchInternal('clear', '*');
      return this;
    } },
    replace: { enumerable: false, value(values = {}) { this.clear(); this.putMany(values); return this; } },

    remember: { enumerable: false, value: async function remember(path, factory) { if (this.has(path)) return this.get(path); const value = typeof factory === 'function' ? await factory() : factory; this.set(path, value); return value; } },
    rememberFor: { enumerable: false, value: async function rememberFor(path, duration, factory) { if (this.has(path)) return this.get(path); const value = typeof factory === 'function' ? await factory() : factory; this.set(path, value); meta.expirations[normalizePath(path).join('.')] = manager.now() + durationMs(duration); touchInternal('set', `expirations.${path}`); return value; } },
    rememberUntil: { enumerable: false, value(path, date, factory) { return this.rememberFor(path, Math.max(0, new Date(date).getTime() - manager.now()), factory); } },
    increment: { enumerable: false, value(path, by = 1) { const next = (Number(getValue(path, 0)) || 0) + Number(by || 1); setValue(path, next); tracker.recordOperation('increment', String(path), { by: Number(by || 1) }); return next; } },
    decrement: { enumerable: false, value(path, by = 1) { return this.increment(path, -Number(by || 1)); } },
    push: { enumerable: false, value(path, value) { const current = getValue(path, []); const next = Array.isArray(current) ? [...current, value] : [value]; setValue(path, next); tracker.recordOperation('append', String(path), { count: 1 }); return this; } },
    append: { enumerable: false, value(path, value) { return this.push(path, value); } },
    merge: { enumerable: false, value(path, value) { const current = getValue(path, Object.create(null)); if (Array.isArray(current) && Array.isArray(value)) setValue(path, current.concat(value)); else if (current && typeof current === 'object' && value && typeof value === 'object') setValue(path, { ...current, ...value }); else setValue(path, value); tracker.recordOperation('merge', String(path)); return this; } },

    boolean: { enumerable: false, value(path, fallback = false) { const value = getValue(path, fallback); return value === true || value === 'true' || value === '1' || value === 1; } },
    number: { enumerable: false, value(path, fallback = 0) { const value = Number(getValue(path, fallback)); return Number.isFinite(value) ? value : fallback; } },
    string: { enumerable: false, value(path, fallback = '') { const value = getValue(path, fallback); return value == null ? fallback : String(value); } },
    date: { enumerable: false, value(path, fallback = null) { const value = getValue(path, fallback); const date = value instanceof Date ? value : new Date(value); return Number.isNaN(date.getTime()) ? fallback : date; } },
    bag: { enumerable: false, value(name) { return makeBag(this, name); } },
    scope: { enumerable: false, value(name) { return makeBag(this, name); } },
    namespace: { enumerable: false, value(name) { return makeBag(this, name); } },

    flash: { enumerable: false, value(key, message) {
      if (arguments.length === 0) return clone(meta.flashNow);
      if (arguments.length === 1) return meta.flashNow[key];
      meta.flashNext[key] = message;
      if (manager.store) ensureId();
      touchInternal('set', `flash.${key}`);
      return this;
    } },
    flashMany: { enumerable: false, value(values = {}) { for (const [key, value] of Object.entries(values)) this.flash(key, value); return this; } },
    flashNow: { enumerable: false, value(key, message) { if (arguments.length === 0) return clone(meta.flashNow); if (arguments.length === 1) return meta.flashNow[key]; meta.flashNow[key] = message; return this; } },
    now: { enumerable: false, value(key, message) { return this.flashNow(key, message); } },
    reflash: { enumerable: false, value() { Object.assign(meta.flashNext, meta.flashNow); if (manager.store) ensureId(); touchInternal('merge', 'flash'); return this; } },
    reflashOnly: { enumerable: false, value(keys) { return this.keep(keys); } },
    keep: { enumerable: false, value(keys) { const list = keys == null ? Object.keys(meta.flashNow) : (Array.isArray(keys) ? keys : [keys]); for (const key of list) if (Object.prototype.hasOwnProperty.call(meta.flashNow, key)) meta.flashNext[key] = meta.flashNow[key]; if (manager.store) ensureId(); touchInternal('merge', 'flash'); return this; } },
    hasFlash: { enumerable: false, value(key) { return Object.prototype.hasOwnProperty.call(meta.flashNow, key) || Object.prototype.hasOwnProperty.call(meta.flashNext, key); } },
    flashAll: { enumerable: false, value() { return { ...meta.flashNow, ...meta.flashNext }; } },
    old: { enumerable: false, value(path = null, fallback = null) { const input = meta.flashNow._old_input || Object.create(null); return path == null ? clone(input) : deepGet(input, path, fallback); } },
    withInput: { enumerable: false, value(input = {}) { return this.flash('_old_input', input); } },
    withErrors: { enumerable: false, value(errors = {}, bag = 'default') { const all = { ...(meta.flashNext._errors || meta.flashNow._errors || {}) }; all[bag] = errors; return this.flash('_errors', all); } },
    errors: { enumerable: false, value(bag = 'default') { return (meta.flashNow._errors || meta.flashNext._errors || {})[bag] || Object.create(null); } },
    hasErrors: { enumerable: false, value(bag = 'default') { return hasKeys(this.errors(bag)); } },
    clearErrors: { enumerable: false, value(bag = null) { if (bag == null) { delete meta.flashNow._errors; delete meta.flashNext._errors; } else { if (meta.flashNow._errors) delete meta.flashNow._errors[bag]; if (meta.flashNext._errors) delete meta.flashNext._errors[bag]; } touchInternal('delete', 'flash._errors'); return this; } },
    success: { enumerable: false, value(message) { return this.flash('success', message); } },
    info: { enumerable: false, value(message) { return this.flash('info', message); } },
    warning: { enumerable: false, value(message) { return this.flash('warning', message); } },
    error: { enumerable: false, value(message) { return this.flash('error', message); } },

    csrfToken: { enumerable: false, value(intent = 'default') { const key = String(intent || 'default'); if (!meta.csrf[key]) { meta.csrf[key] = makeCsrfToken(); if (manager.store) ensureId(); touchInternal('set', `csrf.${key}`); } return cfg.csrf.masked ? maskCsrfToken(meta.csrf[key]) : meta.csrf[key]; } },
    verifyCsrf: { enumerable: false, value(token, intent = 'default') { const current = csrfBucket()[String(intent || 'default')]; const clear = unmaskCsrfToken(token); return !!(current && clear && safeCsrfEqual(current, clear)); } },
    rotateCsrf: { enumerable: false, value(intent = 'default') { const key = String(intent || 'default'); meta.csrf[key] = makeCsrfToken(); if (manager.store) ensureId(); touchInternal('set', `csrf.${key}`); return cfg.csrf.masked ? maskCsrfToken(meta.csrf[key]) : meta.csrf[key]; } },

    expiresIn: { enumerable: false, value(duration) { meta.absoluteExpiresAt = manager.now() + durationMs(duration); meta.forceSave = true; meta.forceCookie = true; touchInternal('set', 'absoluteExpiresAt'); return this; } },
    expiresAt: { enumerable: false, value(value = undefined) { if (value === undefined) return meta.absoluteExpiresAt ? new Date(meta.absoluteExpiresAt) : null; meta.absoluteExpiresAt = value == null ? null : new Date(value).getTime(); meta.forceSave = true; meta.forceCookie = true; touchInternal('set', 'absoluteExpiresAt'); return this; } },
    absoluteExpiresAt: { enumerable: false, value() { return meta.absoluteExpiresAt ? new Date(meta.absoluteExpiresAt) : null; } },
    ttl: { enumerable: false, value() { const expiresAt = meta.absoluteExpiresAt || (manager.ttlMs() ? manager.now() + manager.ttlMs() : null); return expiresAt == null ? null : Math.max(0, expiresAt - manager.now()); } },
    touch: { enumerable: false, value() { meta.forceTouch = true; meta.forceCookie = cfg.rolling; return this; } },

    save: { enumerable: false, value: async function save() { meta.forceSave = true; meta.forceCookie = true; if (manager.store) ensureId(); return this; } },
    commit: { enumerable: false, value: async function commit(options = {}) { if (options.securitySensitive === true) meta.securitySensitive = true; meta.forceSave = options.force !== false; if (manager.store && (meta.forceSave || this.isDirty())) ensureId(); meta.forceCookie = true; return meta.coordinator.commit({ ...options, force: meta.forceSave, reason: options.reason || 'explicit' }); } },
    commitRequired: { enumerable: false, value(reason = 'security') { meta.forceSave = true; meta.securitySensitive = true; meta.securityReason = reason; return this; } },
    regenerate: { enumerable: false, value: async function regenerate(extraMeta = {}) {
      if (meta.coordinator?.headersFinalized) {
        throw new SessionLateMutationError('Session regeneration cannot change the cookie after response headers were sent.', { code: 'SESSION_REGENERATE_AFTER_HEADERS' });
      }
      meta.securitySensitive = true;
      meta.securityReason = 'regenerate';
      this.rotateCsrf('default');
      const snapshot = exportSnapshot();
      meta.registryMeta = deriveRegistryMeta(snapshot.data, req, cfg, { ...meta.registryMeta, ...extraMeta });
      const revision = tracker.revision();
      const result = await manager.regenerate(meta.id, snapshot.data, {
        expectedVersion: meta.version,
        meta: meta.registryMeta,
        internal: snapshot.internal,
        createdAt: meta.createdAt,
        absoluteExpiresAt: meta.absoluteExpiresAt,
      });
      meta.id = result.id;
      meta.version = result.version ?? 1;
      meta.createdAt = result.createdAt || meta.createdAt;
      meta.absoluteExpiresAt = result.absoluteExpiresAt || meta.absoluteExpiresAt;
      meta.registryMeta = result.meta || meta.registryMeta;
      meta.newId = true;
      meta.regenerated = true;
      meta.forceCookie = true;
      meta.shouldRekey = true;
      req.sessionID = meta.id;
      meta.internalCommittedVersion = meta.internalVersion;
      meta.coordinator.markExternalCommit(revision, result);
      meta.securitySensitive = false;
      return meta.id;
    } },
    rotate: { enumerable: false, value(extraMeta = {}) { return this.regenerate(extraMeta); } },
    destroy: { enumerable: false, value: async function destroy(reason = 'destroy') { meta.securitySensitive = true; meta.securityReason = reason; meta.destroyed = true; meta.destroyReason = reason; this.clear(); meta.forceCookie = true; return this; } },
    invalidate: { enumerable: false, value: async function invalidate(options = {}) {
      if (meta.coordinator?.headersFinalized && options.regenerate !== false) {
        throw new SessionLateMutationError('Session invalidation cannot issue a replacement cookie after response headers were sent.', { code: 'SESSION_INVALIDATE_AFTER_HEADERS' });
      }
      meta.securitySensitive = true;
      meta.securityReason = options.reason || 'invalidate';
      const preserved = this.only(options.preserve || []);
      if (meta.id) await manager.destroy(meta.id, { reason: options.reason || 'invalidate', meta: meta.registryMeta });
      this.clear();
      meta.id = null;
      meta.version = null;
      meta.destroyed = false;
      meta.destroyedCommitted = false;
      meta.hadCookie = true;
      this.putMany(preserved);
      if (options.regenerate !== false) ensureId();
      this.rotateCsrf('default');
      meta.forceSave = true;
      meta.forceCookie = true;
      return this;
    } },
    destroyOtherSessions: { enumerable: false, value(options = {}) { const userId = options.userId || meta.registryMeta?.userId || req?.user?.id || req?.user?._id; if (!userId) return 0; return manager.destroyUserSessions(userId, { ...options, except: meta.id }); } },
    revokeUserSessions: { enumerable: false, value(userId = null, options = {}) { const id = userId || meta.registryMeta?.userId || req?.user?.id || req?.user?._id; return id ? manager.destroyUserSessions(id, options) : 0; } },
    revokeTenantSessions: { enumerable: false, value(tenantId = null, options = {}) { const id = tenantId || meta.registryMeta?.tenantId || req?.tenant?.id || req?.tenantId; return id ? manager.destroyTenantSessions(id, options) : 0; } },
    readOnly: { enumerable: false, value(value = true) { meta.readOnly = value !== false; return this; } },

    withLock: { enumerable: false, value(callback, options = {}) { if (typeof callback !== 'function') throw new TypeError('session.withLock(callback) requires a function.'); const id = meta.id || (manager.store ? ensureId() : 'stateless'); return manager.withSessionLock(id, () => callback(this), { timeoutMs: options.timeoutMs || manager.config.concurrency.lockTimeoutMs, ttlMs: options.ttlMs || manager.config.concurrency.lockTtlMs, ...options }); } },
    transaction: { enumerable: false, value: async function transaction(callback, options = {}) {
      if (typeof callback !== 'function') throw new TypeError('session.transaction(callback) requires a function.');
      return this.withLock(async () => {
        const beforeData = clone(target);
        const beforeReserved = clone(meta.reserved);
        const beforeFlashNow = clone(meta.flashNow);
        const beforeFlashNext = clone(meta.flashNext);
        const beforeCsrf = clone(meta.csrf);
        const beforeExpirations = clone(meta.expirations);
        const beforeInternalVersion = meta.internalVersion;
        const checkpoint = tracker.checkpoint();
        try {
          const value = await callback(this);
          if (options.commit === true) await this.commit({ reason: 'transaction' });
          return value;
        } catch (error) {
          tracker.runUntracked(() => replaceObject(target, beforeData));
          replaceObject(meta.reserved, beforeReserved);
          replaceObject(meta.flashNow, beforeFlashNow);
          replaceObject(meta.flashNext, beforeFlashNext);
          replaceObject(meta.csrf, beforeCsrf);
          replaceObject(meta.expirations, beforeExpirations);
          meta.internalVersion = beforeInternalVersion;
          tracker.rollback(checkpoint);
          throw error;
        }
      }, options);
    } },
    compareAndSet: { enumerable: false, value(path, expected, next) { const current = getValue(path, undefined); if (!Object.is(current, expected)) return false; setValue(path, next); tracker.recordOperation('compareAndSet', String(path)); return true; } },
    incrementAtomic: { enumerable: false, value(path, by = 1, options = {}) { return this.withLock(() => this.increment(path, by), options); } },
    appendAtomic: { enumerable: false, value(path, value, options = {}) { return this.withLock(() => { this.push(path, value); return this.get(path); }, options); } },

    beforeCommit: { enumerable: false, value(callback) { if (typeof callback === 'function') meta.beforeCommit.push(callback); return this; } },
    afterCommit: { enumerable: false, value(callback) { if (typeof callback === 'function') meta.afterCommit.push(callback); return this; } },
    onConflict: { enumerable: false, value(callback) { if (typeof callback === 'function') meta.onConflict.push(callback); return this; } },
    onCommitError: { enumerable: false, value(callback) { if (typeof callback === 'function') meta.onCommitError.push(callback); return this; } },
    onDestroy: { enumerable: false, value(callback) { if (typeof callback === 'function') meta.onDestroy.push(callback); return this; } },

    __exportForCommit: { enumerable: false, value: exportSnapshot },
    __isEmptyForDestroyRules: { enumerable: false, value() { return exportSnapshot().empty; } },
    __ensureId: { enumerable: false, value: ensureId },
  };

  Object.defineProperty(target, SESSION_META, { configurable: false, enumerable: false, value: meta });
  Object.defineProperties(target, sessionApi);
  return { ensureId, exportSnapshot, touchInternal };
}

export function createSessionMiddleware(options = {}) {
  const manager = options.manager instanceof SessionManager ? options.manager : new SessionManager(options);
  const cfg = normalizeConfiguration(manager, options);

  const middleware = async function rawNodeSessionMiddleware(req, res, next) {
    try {
      if (req?.session?.[SESSION_META]) return callNext(next);
      const secure = isSecureRequest(req, cfg.trustProxy);
      const loaded = await manager.getSession(requestCookieHeader(req), { req, secure });
      const base = nullObject(loaded.session || Object.create(null));
      const loadedInternal = nullObject(loaded.internal || Object.create(null));

      const flashNow = nullObject(loadedInternal.flash || base.__flash || Object.create(null));
      const csrf = nullObject(loadedInternal.csrf || base.__csrf || Object.create(null));
      const expirations = nullObject(loadedInternal.expirations || base.__session_expirations || Object.create(null));
      const reserved = nullObject(loadedInternal.reserved || base.__session_reserved || Object.create(null));
      delete base.__flash;
      delete base.__csrf;
      delete base.__session_expirations;
      delete base.__session_reserved;
      for (const name of API_NAMES) {
        if (Object.prototype.hasOwnProperty.call(base, name)) {
          reserved[name] = base[name];
          delete base[name];
        }
      }

      const meta = {
        manager,
        id: loaded.id,
        version: loaded.version ?? null,
        hadCookie: loaded.hadCookie === true,
        invalidToken: loaded.invalidToken === true,
        cookieNameUsed: loaded.cookieNameUsed || null,
        shouldRekey: loaded.shouldRekey === true,
        secure,
        createdAt: loaded.createdAt || manager.now(),
        absoluteExpiresAt: loaded.absoluteExpiresAt || (manager.absoluteTtlMs() ? manager.now() + manager.absoluteTtlMs() : null),
        forceSave: false,
        forceCookie: false,
        forceTouch: false,
        destroyed: false,
        destroyedCommitted: false,
        destroyReason: null,
        securitySensitive: false,
        securityReason: null,
        newId: false,
        regenerated: false,
        readOnly: false,
        flashNow,
        flashNext: Object.create(null),
        flashConsumed: hasKeys(flashNow),
        csrf,
        expirations,
        reserved,
        registryMeta: loaded.meta || Object.create(null),
        internalVersion: 0,
        internalCommittedVersion: 0,
        beforeCommit: [],
        afterCommit: [],
        onConflict: [],
        onCommitError: [],
        onDestroy: [],
        coordinator: null,
      };

      const tracker = createMutationTracker(base, {
        deep: cfg.trackDeep,
        beforeMutation: (operation) => meta.coordinator?.beforeMutation(operation),
      });
      const api = defineSessionApi(tracker.proxy, tracker, meta, req, res, cfg);
      // Installing non-enumerable framework methods is never application state.
      tracker.resetDirty();

      const coordinator = new SessionCommitCoordinator({
        req,
        res,
        manager,
        tracker,
        meta,
        config: cfg,
        snapshot: api.exportSnapshot,
        ensureId: api.ensureId,
        deriveMeta: (data) => deriveRegistryMeta(data, req, cfg, meta.registryMeta),
        logger: cfg.logger,
      });
      meta.coordinator = coordinator.installResponseHooks();
      tracker.setMutationGuard((operation) => meta.coordinator?.beforeMutation(operation));

      req.session = tracker.proxy;
      req.sessionID = meta.id || null;
      req.sessionId = meta.id || null;
      req.sessionManager = manager;
      req.sessionCoordinator = meta.coordinator;
      req.csrfToken = (intent) => req.session.csrfToken(intent);
      req.verifyCsrf = (token, intent) => req.session.verifyCsrf(token, intent);
      installResponseSessionHelpers(res, req.session);

      manager.metrics?.inc('middleware_attached_total');
      return runWithSessionContext({
        session: req.session,
        request: req,
        response: res,
        manager,
        coordinator: meta.coordinator,
        requestId: req.requestId || req.id || null,
        tenantId: req.tenantId || req.tenant?.id || null,
      }, () => callNext(next));
    } catch (error) {
      manager.metrics?.inc('middleware_error_total');
      if (typeof cfg.onError === 'function') return cfg.onError(error, req, res, next);
      return callNext(next, error);
    }
  };

  Object.defineProperties(middleware, {
    manager: { value: manager, enumerable: true },
    configuration: { value: manager.configuration, enumerable: true },
    close: { value: () => manager.close(), enumerable: false },
    health: { value: () => manager.health(), enumerable: false },
    stats: { value: () => manager.stats(), enumerable: false },
  });
  return middleware;
}



/** Attach the full session API and immediately prevent application mutations. */
export function createReadOnlySessionMiddleware(options = {}) {
  const middleware = createSessionMiddleware(options);
  const readOnly = async function rawNodeReadOnlySessionMiddleware(req, res, next) {
    return middleware(req, res, (error) => {
      if (error) return callNext(next, error);
      req?.session?.readOnly?.(true);
      return callNext(next);
    });
  };
  Object.defineProperties(readOnly, {
    manager: { value: middleware.manager, enumerable: true },
    configuration: { value: middleware.configuration, enumerable: true },
    close: { value: () => middleware.close(), enumerable: false },
    health: { value: () => middleware.health(), enumerable: false },
    stats: { value: () => middleware.stats(), enumerable: false },
  });
  return readOnly;
}

export const session = createSessionMiddleware;
export default createSessionMiddleware;

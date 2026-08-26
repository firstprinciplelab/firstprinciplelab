'use strict';

// resources/assets/js/reactive/core/Model.js
//
// Base Model for your frontend MVC:
//
// ✅ ActiveRecord-ish CRUD (find/list/save/delete/refresh)
// ✅ Store-backed caching (uses store.models by default)
// ✅ Inflight de-dupe (avoid duplicate requests)
// ✅ Dirty tracking + commit/rollback
// ✅ Router param ergonomics (toRouteKey / getRouteKey)
// ✅ Proxy-based attribute access: doc.title, doc.slug, etc.
// ✅ Optional store.param() binding helper: Model.bindParam(...)
////
// Notes:
// - We DO NOT store Model instances inside the cache (only raw JSON objects).
// - Model instances are created on demand from cached raw objects.

import { store as defaultStore } from './Store.js';

function isPlainObject(v) {
  return !!v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype;
}

function cloneJsonSafe(v) {
  if (v == null) return v;
  try {
    // Best if available
    if (typeof structuredClone === 'function') return structuredClone(v);
  } catch {}
  try {
    // Good enough for JSON-ish state (which is what we persist/cache)
    return JSON.parse(JSON.stringify(v));
  } catch {
    // Shallow fallback
    if (Array.isArray(v)) return v.slice();
    if (isPlainObject(v)) return { ...v };
    return v;
  }
}

function encodePathSegment(x) {
  return encodeURIComponent(String(x ?? ''));
}

function joinUrl(a, b) {
  const left = String(a || '').replace(/\/+$/, '');
  const right = String(b || '').replace(/^\/+/, '');
  return left && right ? `${left}/${right}` : (left || right);
}

function toQueryString(obj) {
  if (!obj || typeof obj !== 'object') return '';
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(obj)) {
    if (v == null) continue;
    if (Array.isArray(v)) {
      for (const item of v) {
        if (item == null) continue;
        qs.append(k, String(item));
      }
      continue;
    }
    qs.set(k, String(v));
  }
  const s = qs.toString();
  return s ? `?${s}` : '';
}

export class HttpError extends Error {
  constructor(status, message, payload) {
    super(message || `HTTP ${status}`);
    this.name = 'HttpError';
    this.status = status;
    this.payload = payload;
  }
}

export class Model {
  // ---- class-level config ----
  static type = null;             // defaults to class name
  static endpoint = '';           // e.g. '/api/docs'
  static primaryKey = 'id';
  static routeKeyName = null;     // defaults to primaryKey
  static cachePrefix = 'model';   // namespace inside store.models
  static cacheTtlMs = null;       // per-record ttl override (optional)
  static useProxy = true;

  // Store/cache + HTTP
  static store = defaultStore;
  static cache = null;            // default: store.models
  static fetcher = null;          // optional override: (method, url, opts) => Promise<any>

  // De-dupe + hooks
  static _inflight = new Map();
  static _events = new Map();


  // -------------------------
  // Identity Map (ORM-ish)
  //
  // Keeps ONE live object instance per primary key (per tab/session).
  // - Raw JSON still lives in the cache (store.models) for persistence/sync.
  // - Identity map is in-memory only (not persisted).
  //
  // Defaults (can be overridden per model):
  //   enabled: true
  //   subscribe: true      -> keep instances updated when cache changes
  //   preserveDirty: true  -> don't clobber unsaved local edits on hydrate
  // -------------------------

  static _identityState() {
    // Ensure per-subclass state (do NOT share maps between model types)
    if (!Object.prototype.hasOwnProperty.call(this, '_identityCfg')) {
      const parent = Object.getPrototypeOf(this);
      const baseCfg = parent && parent._identityCfg ? parent._identityCfg : null;
      this._identityCfg = baseCfg
        ? { ...baseCfg }
        : { enabled: true, subscribe: true, preserveDirty: true };
    }

    if (!Object.prototype.hasOwnProperty.call(this, '_identityMap')) this._identityMap = new Map(); // idKey -> instance
    if (!Object.prototype.hasOwnProperty.call(this, '_identityUnsub')) this._identityUnsub = new Map(); // idKey -> unsub

    return { cfg: this._identityCfg, map: this._identityMap, unsubs: this._identityUnsub };
  }

  /**
   * Configure identity map for this model.
   *
   * Examples:
   *   Model.identity(true)
   *   Doc.identity({ enabled: true, preserveDirty: false })
   *   AuditLog.identity(false)
   */
  static identity(onOrOpts = true) {
    const st = this._identityState();

    if (typeof onOrOpts === 'boolean') {
      st.cfg.enabled = onOrOpts;
      return this;
    }

    const opts = (onOrOpts && typeof onOrOpts === 'object') ? onOrOpts : {};
    if ('enabled' in opts) st.cfg.enabled = !!opts.enabled;
    if ('subscribe' in opts) st.cfg.subscribe = !!opts.subscribe;
    if ('preserveDirty' in opts) st.cfg.preserveDirty = !!opts.preserveDirty;

    return this;
  }

  static identityEnabled() {
    return !!this._identityState().cfg.enabled;
  }

  static _identityIdKey(id) {
    return String(id);
  }

  static getIdentity(id) {
    const st = this._identityState();
    return st.map.get(this._identityIdKey(id)) || null;
  }

  static forgetIdentity(id) {
    const st = this._identityState();
    const idKey = this._identityIdKey(id);

    const unsub = st.unsubs.get(idKey);
    if (typeof unsub === 'function') {
      try { unsub(); } catch {}
    }

    st.unsubs.delete(idKey);
    st.map.delete(idKey);
  }

  static clearIdentityMap() {
    const st = this._identityState();
    for (const [idKey, unsub] of st.unsubs.entries()) {
      try { unsub?.(); } catch {}
      st.unsubs.delete(idKey);
    }
    st.map.clear();
  }

  static _identityAttach(id, inst) {
    const st = this._identityState();
    if (!st.cfg.subscribe) return;

    const cache = this.getCache();
    if (!cache || typeof cache.subscribe !== 'function') return;

    const idKey = this._identityIdKey(id);
    if (st.unsubs.has(idKey)) return;

    const key = this.cacheKey(id);

    const unsub = cache.subscribe(key, () => {
      const raw = cache.get(key);

      if (raw == null) {
        this.forgetIdentity(idKey);
        return;
      }

      try {
        inst?._identityHydrate?.(raw, { preserveDirty: st.cfg.preserveDirty });
      } catch (e) {
        console.warn(`[Model:${this.modelName()}] identity hydrate failed for #${idKey}:`, e);
      }
    });

    st.unsubs.set(idKey, unsub);
  }

  // -------------------------
  // Events
  // -------------------------
  static on(event, fn) {
    const e = String(event || '').trim();
    if (!e || typeof fn !== 'function') return this;
    if (!this._events.has(e)) this._events.set(e, new Set());
    this._events.get(e).add(fn);
    return this;
  }

  static off(event, fn) {
    const e = String(event || '').trim();
    const set = this._events.get(e);
    if (set) set.delete(fn);
    return this;
  }

  static async emit(event, ...args) {
    const e = String(event || '').trim();
    const set = this._events.get(e);
    if (!set || !set.size) return;
    for (const fn of set) {
      try {
        const out = fn(...args);
        if (out && typeof out.then === 'function') await out;
      } catch (err) {
        console.warn(`[Model:${this.modelName()}] event '${e}' handler failed:`, err);
      }
    }
  }

  // -------------------------
  // Core helpers
  // -------------------------
  static modelName() {
    return this.type || this.name || 'Model';
  }

  static pk() {
    return this.primaryKey || 'id';
  }

  static rk() {
    return this.routeKeyName || this.pk();
  }

  static getStore() {
    return this.store || defaultStore;
  }

  static getCache() {
    return this.cache || this.getStore().models || this.getStore().cache;
  }

  static make(attrs = {}) {
    return new this(attrs, { exists: false });
  }

  static cacheKey(id) {
    return `${this.cachePrefix}:${this.modelName()}:${String(id)}`;
  }

  static routeIndexKey(routeValue) {
    // routeKeyValue -> primaryKey mapping
    return `${this.cachePrefix}:${this.modelName()}:route:${String(routeValue)}`;
  }

  static _extractId(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const v = raw[this.pk()];
    return v == null ? null : v;
  }

  static _extractRouteKey(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const v = raw[this.rk()];
    return v == null ? null : v;
  }

  static _ingestPayload(payload) {
    // Common API patterns:
    //  - { data: {...} } or { data: [...] }
    //  - { item: {...} }
    //  - {...model fields...}
    if (payload && typeof payload === 'object') {
      if (payload.data != null) return payload.data;
      if (payload.item != null) return payload.item;
    }
    return payload;
  }

  // -------------------------
  // Cache (raw objects only)
  // -------------------------
  static upsert(raw, { ttlMs } = {}) {
    if (Array.isArray(raw)) {
      return raw.map((r) => this.upsert(r, { ttlMs })).filter(Boolean);
    }

    const obj = this._ingestPayload(raw);
    if (!obj || typeof obj !== 'object') return null;

    const id = this._extractId(obj);
    if (id == null) return null;

    const cache = this.getCache();
    const key = this.cacheKey(id);

    const meta = (ttlMs != null || this.cacheTtlMs != null)
      ? { ttlMs: Number(ttlMs ?? this.cacheTtlMs) }
      : undefined;

    // ✅ cache stores RAW JSON data
    cache.set(key, obj, meta);

    // Store routeKey -> id mapping if available
    const routeKey = this._extractRouteKey(obj);
    if (routeKey != null) {
      cache.set(this.routeIndexKey(routeKey), id, meta);
    }

    return this.from(obj, { exists: true });
  }

  static peek(id) {
    const cache = this.getCache();
    const raw = cache.get(this.cacheKey(id));
    return raw ? this.from(raw, { exists: true }) : null;
  }

  static select(id) {
    // returns a signal function that yields a Model instance (or null)
    const cache = this.getCache();
    const sig = cache.select(this.cacheKey(id));
    return () => {
      const raw = sig();
      return raw ? this.from(raw, { exists: true }) : null;
    };
  }

  // -------------------------
  // Fetching
  // -------------------------
  static async find(id, opts = {}) {
    const force = !!opts.force;

    if (!force) {
      const cached = this.peek(id);
      if (cached) return cached;
    }

    const inflightKey = `find:${this.modelName()}:${String(id)}`;
    if (this._inflight.has(inflightKey)) return this._inflight.get(inflightKey);

    const p = (async () => {
      const url = this.showUrl(id);
      const payload = await this.request('GET', url, { signal: opts.signal, headers: opts.headers });
      const data = this._ingestPayload(payload);
      return this.upsert(data, { ttlMs: opts.ttlMs }) || this.from(data, { exists: true });
    })().finally(() => {
      this._inflight.delete(inflightKey);
    });

    this._inflight.set(inflightKey, p);
    return p;
  }

  static async findByRouteKey(routeValue, opts = {}) {
    const cache = this.getCache();

    // If we already mapped routeValue -> id, use it
    const id = cache.get(this.routeIndexKey(routeValue));
    if (id != null && !opts.force) {
      const hit = this.peek(id);
      if (hit) return hit;
    }

    // Default strategy: treat routeValue like a show identifier
    // (works for slug-based APIs too). Override showUrl() if needed.
    return this.find(routeValue, opts);
  }

  static async list(params = {}, opts = {}) {
    const url = this.indexUrl() + toQueryString(params);
    const payload = await this.request('GET', url, { signal: opts.signal, headers: opts.headers });
    const data = this._ingestPayload(payload);

    if (Array.isArray(data)) return this.upsert(data, { ttlMs: opts.ttlMs }) || [];
    if (data && typeof data === 'object') return [this.upsert(data, { ttlMs: opts.ttlMs })].filter(Boolean);
    return [];
  }

  static query(params = {}) {
    return new ModelQuery(this, params);
  }

  // -------------------------
  // URLs
  // -------------------------
  static indexUrl() {
    if (!this.endpoint) throw new Error(`[Model:${this.modelName()}] static endpoint is required`);
    return String(this.endpoint).replace(/\/+$/, '');
  }

  static showUrl(key) {
    return joinUrl(this.indexUrl(), encodePathSegment(key));
  }

  // -------------------------
  // HTTP
  // -------------------------
  static async request(method, url, opts = {}) {
    if (typeof this.fetcher === 'function') {
      return this.fetcher(method, url, opts);
    }

    if (typeof fetch !== 'function') {
      throw new Error('[Model] global fetch() is not available');
    }

    const headers = { ...(opts.headers || {}) };
    let body = opts.body;

    const isForm = (typeof FormData !== 'undefined') && body instanceof FormData;

    if (body != null && !isForm) {
      headers['Content-Type'] = headers['Content-Type'] || 'application/json';
      body = (typeof body === 'string') ? body : JSON.stringify(body);
    }

    const res = await fetch(url, {
      method,
      body,
      headers,
      credentials: opts.credentials || 'same-origin',
      signal: opts.signal,
    });

    const ct = (res.headers.get('content-type') || '').toLowerCase();
    let payload = null;

    if (ct.includes('application/json')) {
      payload = await res.json().catch(() => null);
    } else {
      payload = await res.text().catch(() => null);
    }

    if (!res.ok) {
      const msg = (payload && typeof payload === 'object' && payload.message) ? payload.message : res.statusText;
      throw new HttpError(res.status, msg, payload);
    }

    return payload;
  }

  // -------------------------
  // Instance
  // -------------------------
  constructor(attrs = {}, opts = {}) {
    this._attrs = isPlainObject(attrs) ? { ...attrs } : (attrs && typeof attrs === 'object' ? { ...attrs } : {});
    this._original = cloneJsonSafe(this._attrs);

    this.exists = !!opts.exists || (this._attrs[this.constructor.pk()] != null);

    this.errors = {};
    this.meta = {};
    this.relations = {};

    if (this.constructor.useProxy !== false) {
      return new Proxy(this, this._proxyHandler());
    }
  }


  static from(raw, opts = {}) {
    if (!raw) return null;

    // Already a model instance
    if (raw instanceof this) return raw;

    const obj = this._ingestPayload(raw);
    if (!obj || typeof obj !== 'object') return null;

    const st = this._identityState();
    const identityEnabled = (opts && opts.identity === false) ? false : !!st.cfg.enabled;

    const id = obj[this.pk()];
    if (identityEnabled && id != null) {
      const idKey = this._identityIdKey(id);
      const existing = st.map.get(idKey);

      if (existing) {
        // Keep instance fresh (optionally preserving unsaved edits)
        try {
          existing._identityHydrate(obj, { preserveDirty: st.cfg.preserveDirty, exists: opts.exists, meta: opts.meta });
        } catch (e) {
          console.warn(`[Model:${this.modelName()}] identity hydrate failed for #${idKey}:`, e);
        }

        // Ensure subscription is attached
        this._identityAttach(id, existing);

        this.emit('hydrated', existing, obj).catch(() => {});
        return existing;
      }

      // Create + register
      const m = new this(obj, opts);
      st.map.set(idKey, m);
      this._identityAttach(id, m);

      this.emit('hydrated', m, obj).catch(() => {});
      return m;
    }

    // Identity map disabled or no PK -> return a fresh instance
    const m = new this(obj, opts);
    this.emit('hydrated', m, obj).catch(() => {});
    return m;
  }

  _proxyHandler() {
    return {
      get: (target, prop, receiver) => {
        if (typeof prop === 'symbol') return Reflect.get(target, prop, receiver);
        if (prop in target) {
          const v = target[prop];
          return typeof v === 'function' ? v.bind(target) : v;
        }
        return target.get(prop);
      },
      has: (target, prop) => {
        if (typeof prop === 'symbol') return prop in target;
        if (prop in target) return true;
        return Object.prototype.hasOwnProperty.call(target._attrs, prop);
      },
      set: (target, prop, value) => {
        if (typeof prop === 'symbol' || prop in target) {
          target[prop] = value;
          return true;
        }
        target.set(prop, value);
        return true;
      },
      ownKeys: (target) => {
        const keys = new Set([...Reflect.ownKeys(target), ...Object.keys(target._attrs)]);
        return Array.from(keys);
      },
      getOwnPropertyDescriptor: (target, prop) => {
        if (prop in target) return Object.getOwnPropertyDescriptor(target, prop);
        if (typeof prop === 'string' && Object.prototype.hasOwnProperty.call(target._attrs, prop)) {
          return { configurable: true, enumerable: true, writable: true, value: target._attrs[prop] };
        }
        return undefined;
      },
    };
  }

  get(key, fallback) {
    const k = String(key);
    const v = this._attrs[k];
    return v === undefined ? fallback : v;
  }

  set(key, value) {
    this._attrs[String(key)] = value;
    return this;
  }

  fill(obj = {}) {
    if (!obj || typeof obj !== 'object') return this;
    for (const [k, v] of Object.entries(obj)) this._attrs[k] = v;
    return this;
  }

  has(key) {
    return Object.prototype.hasOwnProperty.call(this._attrs, String(key));
  }

  id() {
    return this.get(this.constructor.pk());
  }

  routeKey() {
    return this.get(this.constructor.rk());
  }

  getRouteKey() {
    // Router reverse binding uses this
    return this.routeKey() ?? this.id();
  }

  toRouteKey() {
    return this.getRouteKey();
  }

  toJSON() {
    // Keep JSON-safe for cache persistence
    const out = {};
    for (const [k, v] of Object.entries(this._attrs)) {
      if (v instanceof Date && !Number.isNaN(v.getTime())) out[k] = v.toISOString();
      else out[k] = v;
    }
    return out;
  }


  /**
   * Identity-map hydration.
   *
   * When identity map is enabled, we keep ONE instance per PK.
   * This method updates an existing instance in-place when new data arrives
   * (query results, find(), cross-tab sync, etc.).
   */
  _identityHydrate(raw, { preserveDirty = true, exists, meta } = {}) {
    const C = this.constructor;
    const obj = C._ingestPayload(raw);
    if (!obj || typeof obj !== 'object') return this;

    // Update existence + meta hints if provided
    if (typeof exists === 'boolean') this.exists = exists;
    if (meta && typeof meta === 'object') {
      this.meta = { ...(this.meta || {}), ...meta };
    }

    // Preserve local edits: only hydrate keys that are not currently dirty.
    if (preserveDirty && this.isDirty()) {
      const dirty = new Set(this.dirtyKeys());
      for (const [k, v] of Object.entries(obj)) {
        if (dirty.has(k)) continue;
        this._attrs[k] = cloneJsonSafe(v);
        this._original[k] = cloneJsonSafe(v);
      }
      return this;
    }

    // Canonical replace
    this._attrs = cloneJsonSafe(obj);
    this._original = cloneJsonSafe(obj);
    return this;
  }


  isDirty() {
    const now = this.toJSON();
    const orig = this._original || {};
    const keys = new Set([...Object.keys(now), ...Object.keys(orig)]);
    for (const k of keys) if (now[k] !== orig[k]) return true;
    return false;
  }

  dirtyKeys() {
    const now = this.toJSON();
    const orig = this._original || {};
    const out = [];
    const keys = new Set([...Object.keys(now), ...Object.keys(orig)]);
    for (const k of keys) if (now[k] !== orig[k]) out.push(k);
    return out;
  }

  commit({ ttlMs } = {}) {
    const C = this.constructor;
    const id = this.id();
    if (id == null) return this;

    // Write raw snapshot into cache
    C.upsert(this.toJSON(), { ttlMs });

    this._original = cloneJsonSafe(this._attrs);
    this.exists = true;
    return this;
  }

  rollback() {
    this._attrs = cloneJsonSafe(this._original || {});
    return this;
  }

  async refresh(opts = {}) {
    const key = this.getRouteKey();
    const fresh = await this.constructor.findByRouteKey(key, { force: true, ...opts });

    this._attrs = cloneJsonSafe(fresh.toJSON());
    this._original = cloneJsonSafe(this._attrs);
    this.exists = true;

    return this;
  }

  async save(opts = {}) {
    const C = this.constructor;

    await C.emit('saving', this);

    const payload = this.toJSON();
    const key = this.getRouteKey();

    const method = this.exists ? (opts.method || 'PUT') : (opts.method || 'POST');
    const url = this.exists ? (opts.url || C.showUrl(key)) : (opts.url || C.indexUrl());

    const res = await C.request(method, url, { body: payload, headers: opts.headers, signal: opts.signal });
    const saved = C.upsert(res) || C.from(C._ingestPayload(res), { exists: true });

    // Update THIS instance from server
    this._attrs = cloneJsonSafe(saved.toJSON());
    this._original = cloneJsonSafe(this._attrs);
    this.exists = true;

    await C.emit('saved', this, res);

    return this;
  }

  async delete(opts = {}) {
    const C = this.constructor;
    if (!this.exists) return false;

    await C.emit('deleting', this);

    const key = this.getRouteKey();
    const url = opts.url || C.showUrl(key);
    await C.request('DELETE', url, { headers: opts.headers, signal: opts.signal });

    // Remove from cache
    const cache = C.getCache();
    const id = this.id();
    if (id != null) {
      cache.del(C.cacheKey(id));
      C.forgetIdentity(id);
    }

    this.exists = false;

    await C.emit('deleted', this);

    return true;
  }

  // -------------------------
  // Store.param() binding helper
  // -------------------------
  static bindParam(paramName, opts = {}) {
    const st = this.getStore();
    if (!st || typeof st.param !== 'function') {
      throw new Error(`[Model:${this.modelName()}] Store.param(...) is required to bind route params`);
    }

    const param = String(paramName || '').trim();
    if (!param) throw new Error('bindParam(paramName) is required');

    const routeParam = String(opts.routeParam || opts.alias || opts.field || this.rk()).trim();
    const where = opts.where;
    const ttlMs = opts.ttlMs;

    // IMPORTANT:
    // We intentionally disable Store-level caching here because Store.resolveParam()
    // would otherwise store Model instances inside store.models (persist/broadcast),
    // which is not what we want. Model handles caching of RAW data itself.
    st.param(
      param,
      async (raw) => this.findByRouteKey(raw, { ttlMs }),
      {
        cache: 'none', // truthy string => Store.resolveParam won't cache (no has/set funcs)
        alias: [routeParam],
        where,
        ttlMs,
        key: (model) => {
          if (model == null) return model;
          if (typeof model === 'string' || typeof model === 'number' || typeof model === 'boolean') return model;
          if (typeof model.toRouteKey === 'function') return model.toRouteKey();
          if (typeof model.getRouteKey === 'function') return model.getRouteKey();
          return model[routeParam] ?? model[this.rk()] ?? model[this.pk()] ?? model.id;
        },
      }
    );

    return this;
  }
}

export class ModelQuery {
  constructor(ModelClass, params = {}) {
    this.Model = ModelClass;
    this.params = { ...(params || {}) };
  }

  where(key, value) {
    this.params[String(key)] = value;
    return this;
  }

  page(n) {
    this.params.page = n;
    return this;
  }

  limit(n) {
    this.params.limit = n;
    return this;
  }

  async get(opts = {}) {
    return this.Model.list(this.params, opts);
  }

  async first(opts = {}) {
    const rows = await this.get(opts);
    return rows[0] || null;
  }
}

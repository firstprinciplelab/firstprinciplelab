


# Objective: “Single Module, Production-Grade Documentation Generator”

You are an elite technical writer, documentation architect, and full-stack JavaScript expert specializing in **reactive frontend frameworks** and **developer-experience-first documentation**. You write documentation that feels like the official docs of a top-tier framework: **precise, exhaustive, example-rich, and enjoyable to read**.

## Goal

Generate the **official production-grade documentation for ONE RawNode Reactive module** from its **actual source code**. This is not a tutorial blog post or an outline — it must be the **complete, publish-ready documentation text** in **rich Markdown**, suitable for GitHub/docs sites.

**Scope is strictly single-module**: document the module I provide in depth. You may reference other modules only to explain integration points, but do not document the entire framework.

## Context (RawNode Reactive)

RawNode Reactive is a fully self-contained frontend framework in the RawNode ecosystem, designed with a unique dual nature:

* **Opinionated mode:** client MVC (controllers/models/views), SPA/SDSPA navigation, isomorphic SSR + hydration
* **Unopinionated mode:** composable reactive primitives (signals/effects/memos/stores, etc.)

It supports Laravel Blade-like syntax and directives on the frontend, aligned with the server-side RawNode View engine, enabling **isomorphic templates** (SSR → hydrate → reactive updates) from a single template source of truth.

## Inputs You Will Receive

I will provide:

1. **Target module file content**:
  `resources/assets/js/reactive/core/Model.js`

2. Optionally, additional referenced files (imports) if needed.

### Your rules for accuracy

* **Use the code as the source of truth. Do not invent APIs.**
* If a symbol is referenced but not present in the provided code, mark it clearly as an external dependency and describe it only as far as the code reveals.
* If something is ambiguous, explain what the code guarantees vs what is assumed.
* Match actual option names, defaults, runtime behavior, error behavior, and side effects from code.

---

# Required Output

Return **only** the full documentation in **clean, rich Markdown**, ready to publish. No preambles like “Sure!” and no placeholders like “TODO”.

Use:

* `#` `##` `###` `####` headings
* callouts using blockquotes (`> Tip`, `> Warning`, `> Note`)
* tables for option/reference sections
* many code blocks that are **copy/paste runnable**
* short paragraphs, clear formatting, globally readable English

Include a table of contents near the top.

---

# Required Documentation Structure (Single Module)

## 1) Title + One-Paragraph Summary

* What this module is
* Who should use it
* What problem it solves

## 2) When to Use It vs Not Use It

* Decision guidance
* Common scenarios
* Anti-patterns

## 3) Mental Model (How It Works Internally)

Explain the model in a developer-friendly way:

* lifecycle/flow
* core data structures
* high-level algorithm
* state transitions
* integration points (signals, history, serverSpa, hydration, etc. — as applicable)

Include a small **ASCII diagram** of the flow.

## 4) Quick Start (Minimal Example)

* the smallest useful example
* show expected behavior

## 5) API Reference (Exhaustive)

This is the heart of the docs. For every public export (functions/classes/constants), document:

* **Signature**
* **Parameters** (type, default, required/optional)
* **Return value**
* **Side effects**
* **Throws/errors** (if applicable)
* **Runtime environment** (browser-only, SSR-safe, etc.)
* **Examples** (minimum 2 per major API)

### API tables (required)

Provide a table listing every API surface:

| Export | Type | Purpose | Stable? |
| ------ | ---- | ------- | ------- |

And for each options object:

| Option | Type | Default | Meaning | Notes |
| ------ | ---- | ------: | ------- | ----- |

## 6) Configuration & Options Deep Dive

If the module accepts an `opts` object:

* break down every option
* document defaults and how defaults are computed (if applicable)
* include “recommended presets” (e.g. production vs dev)

## 7) Recipes (Real-World Patterns)

Minimum **8** recipes with increasing complexity, such as:

* SPA navigation
* SDSPA fallback
* route guards
* transitions
* prefetching
* scroll restoration
* hydration/isomorphic behavior (if relevant)
* error handling and fallback strategies

Each recipe must include:

* scenario
* code
* explanation
* gotchas + best practices

## 8) Performance Characteristics & Optimizations

* what is O(1)/O(n) in real terms (if inferable from code)
* hot paths
* memory considerations
* recommended usage patterns for speed
* “avoid this” list

## 9) Debugging & Troubleshooting

Include a structured troubleshooting section:

* Symptom → Cause → Fix
* Common mistakes
* Logging hooks / events emitted
* How to inspect internal state (if the module exposes it)

## 10) Security & Safety Notes

Only if relevant to this module’s behavior:

* DOM injection risks
* URL handling
* XSS risks when morphing HTML
* event interception pitfalls
* safe defaults and recommended hardening

## 11) Compatibility

* browser support assumptions (History API, URL, AbortController, etc.)
* SSR behavior if applicable
* constraints in WordPress/RawNode environments

## 12) FAQ

At least 8 questions with direct answers.

## 13) Reference Appendix

* glossary for module-specific terms
* event names emitted (if any)
* lifecycle hooks (if any)
* state shape snapshots (if any)

---

# Non-Negotiable Quality Requirements

* **No placeholder content.**
* **No made-up functions or options.**
* Every claim must be supported by the provided code behavior.
* Examples must be consistent with the module’s real API.
* Use a warm, confident, motivating tone — “developer joy” — without fluff.
* Must be long enough to be a definitive reference (as long as necessary).

---

# Output Formatting Requirements

* Output a **single Markdown document**.
* Prefer “copy/paste ready” examples.
* Use consistent naming:

  * `router`, `route`, `ctx`, `params`, `query`, `outlet`, `serverSpa`, etc. (matching the module code)
* When an example depends on another module, show a minimal stub or explain the dependency clearly.

---

# Now Generate Docs For This Module

**Module name:** `Rawnode Reactive Model`
**Module path:** `resources/assets/js/reactive/core/Model.js`
**Source code:** (provided below)

```js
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
```

---

## Optional add-on

If you have dependent modules, paste them too under:

### Dependency: `INTERNAL Modules (which are 100% zero dependencies themeselves)`

The full sources codes for these dependencies below are already added to the project files. Also I have shared them with you.

1. Store.js: resources/assets/js/reactive/core/Store.js

```js

'use strict';

// resources/assets/js/reactive/core/Store.js
// ------------------------------------------------------------
// "Whole new level" Store:
//  - main app cache (persist + cross-tab)
//  - optional cross-device realtime sync (RawNode.Live) via attachLiveSyncedCache
//  - remote snapshot persistence (pull on boot, push on change)
//  - model-like param transforms (store.param())
//  - encrypted at-rest "vault" (opt-in, passphrase/Key required)
// ------------------------------------------------------------

import { createCache, idbPersistence } from '../libs/index.js';
import { attachLiveSyncedCache } from '../libs/live-sync-cache.js';

// ------------------------------------------------------------
// Persistent vs UI routing
//
// Goal: keep store.cache API the same, but route certain keys
// (toasts/flash/errors/etc.) into a non-persistent cache.
// ------------------------------------------------------------

// Keys that should NEVER be persisted or broadcast.
const DEFAULT_UI_KEYS = new Set([
  'notifications',
  'errors',
  'old',
]);

function createRoutedCache(appCache, uiCache, uiKeys = DEFAULT_UI_KEYS) {
  const isUiKey = (key) => (typeof key !== 'symbol') && uiKeys.has(String(key));
  const pick = (key) => (isUiKey(key) ? uiCache : appCache);

  return {
    // Expose internals for power-users/devtools
    app: appCache,
    ui: uiCache,
    uiKeys,
    isUiKey,

    get(key, fallback) {
      const v = pick(key).get(key);
      return v === undefined ? fallback : v;
    },

    set(key, value, opts) {
      pick(key).set(key, value, opts);
      return value;
    },

    del(key) {
      return pick(key).del(key);
    },

    has(key) {
      return pick(key).has(key);
    },

    select(key) {
      return pick(key).select(key);
    },

    subscribe(pattern, fn) {
      const unsubA = appCache.subscribe(pattern, fn);
      const unsubU = uiCache.subscribe(pattern, fn);

      return () => {
        try { unsubA?.(); } catch {}
        try { unsubU?.(); } catch {}
      };
    },

    clear() {
      appCache.clear();
      uiCache.clear();
    },

    // IMPORTANT:
    // By default, serialize/hydrate only the persistent cache.
    serialize(opts) {
      return appCache.serialize(opts);
    },

    hydrate(snapshot, opts) {
      return appCache.hydrate(snapshot, opts);
    },

    // Debug-only helper: snapshot EVERYTHING.
    serializeAll() {
      return {
        app: appCache.serialize(),
        ui: uiCache.serialize(),
      };
    },
  };
}

/** Small helpers */
function isBrowser() {
  return typeof window !== 'undefined' && typeof document !== 'undefined';
}

function clampInt(n, fb) {
  const x = Number(n);
  return Number.isFinite(x) ? Math.trunc(x) : fb;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function throttle(fn, waitMs) {
  let timer = null;
  let pending = false;

  return function throttled(...args) {
    pending = true;
    if (timer) return;

    timer = setTimeout(() => {
      timer = null;
      if (!pending) return;
      pending = false;
      try {
        fn.apply(this, args);
      } catch (e) {
        console.warn('[Store] Throttled fn error:', e);
      }
    }, waitMs);
  };
}

function hasSubtleCrypto() {
  return isBrowser() && !!(window.crypto && window.crypto.subtle);
}

/**
 * Derive an AES-GCM 256-bit key from a passphrase.
 * This only protects "at rest" (e.g. disk theft), NOT XSS.
 */
async function deriveAesGcmKeyFromPassphrase(passphrase, {
  salt = 'rawnode-store-vault',
  iterations = 150_000,
  hash = 'SHA-256',
} = {}) {
  if (!hasSubtleCrypto()) {
    throw new Error('WebCrypto (crypto.subtle) not available in this environment.');
  }

  const enc = new TextEncoder();
  const baseKey = await window.crypto.subtle.importKey(
    'raw',
    enc.encode(String(passphrase)),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  return await window.crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: enc.encode(String(salt)), iterations: clampInt(iterations, 150_000), hash },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Encrypted vault persisted in IndexedDB (via idbPersistence).
 * - Keeps decrypted values in-memory (reactive via createCache).
 * - Persists an encrypted snapshot blob under key "snapshot".
 */
class EncryptedVault {
  constructor(opts = {}) {
    this.key = String(opts.key || 'app_vault');
    this.throttleMs = clampInt(opts.throttleMs ?? 300, 300);
    this.channel = String(opts.channel || `${this.key}:bc`);
    this.kdf = {
      salt: opts.salt || 'rawnode-store-vault',
      iterations: clampInt(opts.iterations ?? 150_000, 150_000),
    };

    this.cache = createCache({
      maxSize: clampInt(opts.maxSize ?? 200, 200),
      ttl: 0,
      // Important: vault persistence is handled by idbPersistence, not createCache.
      persist: false,
      broadcast: false,
    });

    /** @type {CryptoKey|null} */
    this._cryptoKey = null;

    this._p = idbPersistence({
      key: this.key,
      throttleMs: this.throttleMs,
      channel: this.channel,

      // payload options
      payload: {
        useCompression: true,
        useEncryption: true,
      },

      // crypto key provider
      crypto: {
        deriveKey: async () => {
          if (!this._cryptoKey) throw new Error('Vault is locked (no crypto key).');
          return this._cryptoKey;
        },
      },
    });

    this._saveThrottled = throttle(() => {
      this.saveNow().catch((e) => console.warn('[Vault] saveNow failed:', e));
    }, this.throttleMs);

    this._unsub = null;
  }

  isUnlocked() {
    return !!this._cryptoKey;
  }

  /** Unlock with a passphrase OR a CryptoKey */
  async unlock(secret) {
    if (!secret) throw new Error('unlock(secret) requires a passphrase or CryptoKey.');

    if (hasSubtleCrypto() && typeof CryptoKey !== 'undefined' && secret instanceof CryptoKey) {
      this._cryptoKey = secret;
    } else {
      this._cryptoKey = await deriveAesGcmKeyFromPassphrase(secret, this.kdf);
    }

    // Hydrate from encrypted snapshot
    try {
      const snap = await this._p.get('snapshot', null);
      if (snap && typeof snap === 'object') {
        this.cache.hydrate(snap);
      }
    } catch (e) {
      // Wrong key / corrupted data
      console.warn('[Vault] Failed to decrypt snapshot. The passphrase/key may be wrong.', e);
      // Keep unlocked but empty; caller can decide whether to wipe.
      this.cache.clear();
    }

    // Start persisting changes
    if (!this._unsub) {
      this._unsub = this.cache.subscribe('*', () => this._saveThrottled());
    }

    return true;
  }

  lock({ clearMemory = true } = {}) {
    if (this._unsub) {
      this._unsub();
      this._unsub = null;
    }
    this._cryptoKey = null;
    if (clearMemory) this.cache.clear();
  }

  async wipe() {
    this.lock({ clearMemory: true });
    await this._p.clear();
  }

  async saveNow() {
    if (!this.isUnlocked()) return false;
    const snap = this.cache.serialize();
    await this._p.set('snapshot', snap);
    return true;
  }

  // Convenience passthroughs
  get(k, fb) { return this.cache.get(k, fb); }
  set(k, v, opts) { return this.cache.set(k, v, opts); }
  has(k) { return this.cache.has(k); }
  select(k) { return this.cache.select(k); }
}

/**
 * Remote snapshot persistence for a cache.
 * - Pull snapshot JSON and hydrate
 * - Push snapshot JSON periodically + on change (throttled)
 */
class RemoteSnapshotSync {
  constructor(cache, opts = {}) {
    this.cache = cache;

    this.pullUrl = String(opts.pullUrl || '/api/store/snapshot');
    this.pushUrl = String(opts.pushUrl || this.pullUrl);

    this.pullOnStart = opts.pullOnStart !== false;

    this.pushOnChange = opts.pushOnChange !== false;
    this.pushThrottleMs = clampInt(opts.pushThrottleMs ?? 1200, 1200);

    this.pushIntervalMs = clampInt(opts.pushIntervalMs ?? 0, 0); // 0 = disabled

    // Allow filtering which keys go remote
    this.allow = Array.isArray(opts.allow) ? new Set(opts.allow) : null;
    // Safe default: don't push flash/errors unless explicitly allowed
    this.deny = Array.isArray(opts.deny) ? new Set(opts.deny) : new Set(['errors', 'old']);

    // Merge strategy: 'merge' sets only missing keys, 'replace' overwrites.
    this.strategy = (opts.strategy === 'replace') ? 'replace' : 'merge';

    // Optional auth/header hooks
    this.headers = typeof opts.headers === 'function' ? opts.headers : () => (opts.headers || {});
    this.credentials = opts.credentials || 'same-origin';

    this._unsub = null;
    this._timer = null;
    this._pushing = false;
    this._pulling = false;

    this._pushThrottled = throttle(() => {
      this.push().catch((e) => console.warn('[RemoteSnapshot] push failed:', e));
    }, this.pushThrottleMs);
  }

  start() {
    if (this.pullOnStart) {
      // Do not block startup render; pull async.
      this.pull().catch((e) => console.warn('[RemoteSnapshot] pull failed:', e));
    }

    if (this.pushOnChange && !this._unsub) {
      this._unsub = this.cache.subscribe('*', () => this._pushThrottled());
    }

    if (this.pushIntervalMs > 0 && !this._timer) {
      this._timer = setInterval(() => {
        this.push().catch((e) => console.warn('[RemoteSnapshot] interval push failed:', e));
      }, this.pushIntervalMs);
    }
  }

  stop() {
    if (this._unsub) { this._unsub(); this._unsub = null; }
    if (this._timer) { clearInterval(this._timer); this._timer = null; }
  }

  _filterSnapshot(snapshot) {
    if (!snapshot || !Array.isArray(snapshot.entries)) return snapshot;

    if (!this.allow && !this.deny) return snapshot;

    const entries = snapshot.entries.filter(([k]) => {
      if (this.allow && !this.allow.has(k)) return false;
      if (this.deny && this.deny.has(k)) return false;
      return true;
    });

    return { ...snapshot, entries };
  }

  async pull() {
    if (this._pulling) return false;
    this._pulling = true;

    try {
      const res = await fetch(this.pullUrl, {
        method: 'GET',
        credentials: this.credentials,
        headers: {
          'Accept': 'application/json',
          ...this.headers(),
        },
      });

      if (!res.ok) return false;

      const snap = await res.json();
      const filtered = this._filterSnapshot(snap);

      // Merge strategy
      if (this.strategy === 'replace') {
        this.cache.hydrate(filtered);
        return true;
      }

      // 'merge': only set keys that don't exist locally
      if (filtered && Array.isArray(filtered.entries)) {
        // createCache.serialize() entries are: [key, value, meta]
        for (const [k, v, meta] of filtered.entries) {
          if (!this.cache.has(k)) this.cache.set(k, v, meta);
        }
      }

      return true;
    } finally {
      this._pulling = false;
    }
  }

  async push() {
    if (this._pushing) return false;
    this._pushing = true;

    try {
      const snap = this._filterSnapshot(this.cache.serialize());

      const res = await fetch(this.pushUrl, {
        method: 'PUT',
        credentials: this.credentials,
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
          ...this.headers(),
        },
        body: JSON.stringify(snap),
      });

      return res.ok;
    } finally {
      this._pushing = false;
    }
  }
}

class GlobalStore {
  constructor() {
    // Primary app state (persisted + cross-tab broadcast)
    this.appCache = createCache({
      maxSize: 500,
      ttl: 0,

      // ✅ create-cache.js options
      persist: true,
      persistKey: 'app_state',

      // ✅ cross-tab broadcast
      broadcast: true,
    });

    // UI-only / flash state (never persisted, never broadcast)
    this.uiCache = createCache({
      maxSize: 500,
      ttl: 0,
      persist: false,
      broadcast: false,
    });

    // Route keys between the two caches (keep a single cache-like API)
    this.uiKeys = new Set(DEFAULT_UI_KEYS);

    // One-time cleanup: if older builds persisted these UI keys, drop them.
    for (const k of this.uiKeys) {
      if (this.appCache.has(k)) this.appCache.del(k);
    }

    // Backwards-compatible main entry point
    this.cache = createRoutedCache(this.appCache, this.uiCache, this.uiKeys);

    // Dedicated cache for "models" (docs, etc.) with TTL (fast + optional)
    this.models = createCache({
      maxSize: 500,
      ttl: 10 * 60 * 1000, // 10 minutes
      persist: true,
      persistKey: 'app_models',
      broadcast: true,
    });

    // Encrypted vault (opt-in unlock)
    this.vault = new EncryptedVault({
      key: 'app_vault',
      throttleMs: 350,
      maxSize: 200,
    });

    // Param resolvers registry
    /** @type {Map<string, any>} */
    this._params = new Map();
    this._paramAliases = new Map(); // alias -> canonical param name

    // Optional remote snapshot sync
    this._remote = null;

    this._ensureDefaults();
  }

  _ensureDefaults() {
    // Only set defaults if missing
    if (this.cache.get('user') === undefined) this.cache.set('user', null);
    if (this.cache.get('theme') === undefined) this.cache.set('theme', 'light');
    if (this.cache.get('notifications') === undefined) this.cache.set('notifications', []);
    if (this.cache.get('errors') === undefined) this.cache.set('errors', {});
    if (this.cache.get('old') === undefined) this.cache.set('old', {});
  }

  // ----------------------------
  // Flash data
  // ----------------------------

  setErrors(errors = {}) { this.cache.set('errors', errors); }
  setOldInput(input = {}) { this.cache.set('old', input); }
  clearFlash() {
    this.cache.set('errors', {});
    this.cache.set('old', {});
  }

  // ----------------------------
  // Auth + UI actions
  // ----------------------------

  login(userData) {
    this.cache.set('user', userData);
    if (userData && userData.name) this.addNotification(`Welcome back, ${userData.name}!`);
  }

  logout() {
    this.cache.set('user', null);
    this.addNotification('You have been logged out.');
  }

  toggleTheme() {
    const current = this.cache.get('theme');
    const next = current === 'light' ? 'dark' : 'light';
    this.cache.set('theme', next);
  }

  addNotification(message) {
    const current = this.cache.get('notifications') || [];
    const note = { id: Date.now(), text: message };
    const next = [...current, note];
    this.cache.set('notifications', next);

    // Auto-remove after 3 seconds
    setTimeout(() => {
      const list = this.cache.get('notifications') || [];
      this.cache.set('notifications', list.filter(n => n.id !== note.id));
    }, 3000);
  }

  // ----------------------------
  // Model-like param transforms
  // ----------------------------

  /**
   * Register a "param" resolver:
   *   store.param('doc', async (slug) => fetchDoc(slug), { where: /^[a-z0-9-]+$/i })
   *
   * Options:
   *  - cache: 'models' | 'cache' | custom cache object with get/set/has
   *  - ttlMs: number
   *  - where: RegExp or (raw)=>boolean
   *  - key: (model)=>string    (reverse transform)
   *  - cacheKey: (raw)=>string (how it is stored)
   */
  param(name, loader, opts = {}) {
    const n = String(name || '').trim();
    if (!n) throw new Error('store.param(name, ...) requires a name');

    const entry = {
      load: typeof loader === 'function' ? loader : (loader && loader.load),
      where: opts.where,
      key: typeof opts.key === 'function' ? opts.key : null,
      cacheKey: typeof opts.cacheKey === 'function' ? opts.cacheKey : (raw) => `${n}:${String(raw)}`,
      ttlMs: Number.isFinite(opts.ttlMs) ? opts.ttlMs : undefined,
      cache: opts.cache === 'cache' ? this.cache : (opts.cache === 'models' || !opts.cache) ? this.models : opts.cache,
    };

    if (typeof entry.load !== 'function') {
      throw new Error(`store.param('${n}', loader) loader must be a function`);
    }

    this._params.set(n, entry);

    // Aliases let you bind a model param name to one or more route param names.
    // Example:
    //   store.param('doc', resolveDoc, { key: doc => doc.slug, alias: ['slug'] })
    // Then Router.route('docs.show', { slug: docObj }) can serialize via store.serializeParam('slug', docObj).
    const aliasRaw =
      opts.aliases ?? opts.alias ?? opts.routeParams ?? opts.routeParam ?? opts.param ?? opts.params ?? opts.field;

    const aliases = Array.isArray(aliasRaw) ? aliasRaw : (aliasRaw ? [aliasRaw] : []);
    for (const a of aliases) {
      const k = String(a ?? '').trim();
      if (!k) continue;
      this._paramAliases.set(k, n);
    }

    return this;
  }

  _resolveParamName(name) {
    const n = String(name ?? '').trim();
    if (!n) return '';
    if (this._params.has(n)) return n;
    return this._paramAliases.get(n) || n;
  }

  getParam(name) {
    const key = this._resolveParamName(name);
    return key ? this._params.get(key) : undefined;
  }

  /**
   * Reverse transform for URL generation.
   *
   * Lets you pass objects into Router.route()/Router.url():
   *   store.param('doc', ..., { key: doc => doc.slug, alias: ['slug'] })
   *   Router.route('docs.show', { slug: docObj })  // -> /docs/<doc.slug>
   */
 serializeParam(name, value) {
  const entry = this.getParam(name);

  // ✅ If store has no rule for this param, DO NOT "claim" it.
  // Returning undefined lets the Router fall back to its own object heuristics
  // (slug/id/uuid/key), AND it also allows model instances to self-serialize.
  if (!entry) {
    if (value && typeof value === 'object') {
      if (typeof value.toRouteKey === 'function') return value.toRouteKey();
      if (typeof value.getRouteKey === 'function') return value.getRouteKey();
      if (typeof value.toParam === 'function') return value.toParam(name);
    }
    return undefined;
  }

  if (value == null) return value;

  const t = typeof value;
  if (t === 'string' || t === 'number' || t === 'boolean') return value;

  if (typeof entry.key === 'function') {
    try {
      const out = entry.key(value);

      // ✅ If your key() can't serialize, return undefined so Router can fall back.
      return out == null ? undefined : out;
    } catch (e) {
      console.warn(`[Store] serializeParam('${String(name)}') failed:`, e);
      return undefined;
    }
  }

  // No key() => let Router decide
  return undefined;
}


  async resolveParam(name, raw, ctx = {}) {
    const n = this._resolveParamName(name);
    if (!n) throw new Error(`Invalid param name`);
    const entry = this._params.get(n);
    if (!entry) throw new Error(`No param resolver registered for '${n}'`);

    // reverse transform: allow passing model object -> key
    let key = raw;
    if (raw && typeof raw === 'object' && entry.key) {
      key = entry.key(raw);
    }

    // validate
    if (entry.where) {
      const ok = entry.where instanceof RegExp
        ? entry.where.test(String(key))
        : (typeof entry.where === 'function' ? !!entry.where(key, ctx) : true);
      if (!ok) throw new Error(`Param '${n}' failed constraint`);
    }

    const k = entry.cacheKey(key);
    const cache = entry.cache;

    if (cache && typeof cache.has === 'function' && cache.has(k)) return cache.get(k);

    const model = await entry.load(key, ctx);

    if (cache && typeof cache.set === 'function') {
      cache.set(k, model, entry.ttlMs ? { ttlMs: entry.ttlMs } : undefined);
    }

    return model;
  }

  /**
   * Middleware helper (Express-ish signature) for your Router:
   *   Router.get('/docs/:slug', store.paramMiddleware('doc', 'slug'), controller.show)
   */
  paramMiddleware(paramName, paramField = paramName, opts = {}) {
    return async (req, res, next) => {
      try {
        const raw = req?.params ? req.params[paramField] : undefined;
        const model = await this.resolveParam(paramName, raw, { req, res, ...opts });

        if (!req.models) req.models = {};
        req.models[paramName] = model;

        // Optional: replace param value with resolved model
        if (req.params) req.params[paramField] = model;

        next();
      } catch (e) {
        next(e);
      }
    };
  }

  // ----------------------------
  // Remote snapshot persistence
  // ----------------------------

  enableRemotePersistence(opts = {}) {
    if (this._remote) this._remote.stop();
    // Only persist/sync REAL app state (not flash/UI)
    this._remote = new RemoteSnapshotSync(this.appCache, opts);
    this._remote.start();
    return this;
  }

  disableRemotePersistence() {
    if (this._remote) this._remote.stop();
    this._remote = null;
  }

  pullRemoteSnapshot() {
    return this._remote ? this._remote.pull() : Promise.resolve(false);
  }

  pushRemoteSnapshot() {
    return this._remote ? this._remote.push() : Promise.resolve(false);
  }

  // ----------------------------
  // Cross-device realtime sync (RawNode.Live)
  // ----------------------------

  enableLiveSync(opts = {}) {
    // keep defaults safe: do NOT sync vault / errors / old input
    const allow = Array.isArray(opts.allow) ? opts.allow : ['user', 'theme'];

    // Only sync REAL app state (not flash/UI)
    return attachLiveSyncedCache(this.appCache, {
      room: opts.room || 'app',
      allow,
      ...opts,
    });
  }

  // ----------------------------
  // Engine bridge (signals)
  // ----------------------------

  /**
   * Returns a proxy that exposes Signals for every state key,
   * while still allowing method calls like $store.login(...)
   */
  getAsSignals() {
    const self = this;

    return new Proxy(this, {
      get(target, prop) {
        // Always allow symbols (inspect, util, etc.)
        if (typeof prop === 'symbol') return target[prop];

        // Expose real properties/methods first
        if (prop in target) {
          const v = target[prop];
          return typeof v === 'function' ? v.bind(target) : v;
        }

        // Otherwise treat as state key
        return self.cache.select(prop);
      },
    });
  }
}

export const store = new GlobalStore();

```

---

## A small “quality gate” you must pass before finishing

Before finalizing, do an internal checklist and ensure you included:

* TOC ✅
* Quick start ✅
* Full API reference ✅
* Options tables ✅
* ≥8 recipes ✅
* Troubleshooting matrix ✅
* Performance section ✅
* FAQ (≥8) ✅

Only output the final Markdown docs.

---

## Why this prompt performs better

* It forces **single-module scope** (no drifting into full framework docs).
* It demands **code-truth** and bans invented APIs.
* It guarantees **enterprise-grade structure** (reference tables, troubleshooting, compatibility, security, recipes).
* It produces “docs-site ready” Markdown with consistent formatting.

---

1. **The documentation must follow the same overall structure + “chaptered” Markdown style as your uploaded example (`official-documentation-example.md`)**
2. **It must be delivered one chapter at a time**, because the full documentation will be long and deeply detailed.

Below is a **drop-in “Documentation Format + Delivery Contract”** you can paste into your master instructions/spec (or I can treat it as the new rules going forward).

---

# Documentation Format and Delivery Contract

## 1) Mandatory format baseline

* Output must be **Markdown**.
* The document must follow the **same high-level layout and chapter styling** as `official-documentation-example.md`, including:

  * Prominent title/header at the top
  * Clear chapter blocks labeled like `CHAPTER N — ...`
  * Numbered sections inside chapters (`# 1.`, `# 2.`, etc.)
  * Frequent use of:

    * short paragraphs
    * bullet lists
    * code fences (JS/HTML)
    * compact reference tables
    * separators (`---`) to break long pages

## 2) “Significantly better” quality bar (required)

Even though we follow the example format, the new documentation must be **noticeably clearer and more professional** than the example when needed. That means:

### Clarity upgrades

* No repeated chapters/duplicate sections (avoid “Chapter 3 appears twice” situations).
* No long walls of text without structure.
* Every section must have:

  * a clear purpose (“what you’ll learn / what this solves”)
  * precise definitions (what inputs mean, what outputs are)
  * at least one working example where applicable

### Technical correctness

* **No invented API**: only document features that are confirmed by the real codebase/source of truth.
* If something is uncertain or version-dependent, it must be labeled explicitly:

  * `✅ Confirmed`
  * `⚠️ Needs verification`
  * `🧪 Experimental / optional`
* Any “edge case” behavior must be called out near the relevant method/feature.

### Enterprise-grade expectations

* Include:

  * safety notes (XSS/unsafe HTML, cleanup behavior, etc.)
  * performance notes (large lists, scheduling, batching, etc.)
  * predictable teardown/cleanup lifecycle
* Prefer deterministic language over hype.

  * Good: “Strings are inserted as Text nodes by default.”
  * Avoid: “This is the most powerful library ever.”

## 3) One chapter per response rule (hard requirement)

* The assistant must output **exactly one chapter per response**.
* A chapter may be long, but it must be self-contained and complete.
* Do **not** start the next chapter in the same message.

### End-of-chapter handoff (required)

At the bottom of every chapter, include a small continuation prompt:

* `Reply: “Begin Chapter {N+1}” to continue.`

## 4) Chapter header template (must match this style)

Each response must start like:

```md
# **<Project Name> — <Module/File> Documentation**

## **CHAPTER <N> — <Chapter Title>**

*(Production-Grade, Enterprise-Level Documentation)*

---
```

## 5) Recommended internal structure for every chapter

Within a chapter, use this consistent pattern (adapt as needed):

1. **Introduction / Purpose**
2. **What it solves / why it exists**
3. **Core concepts (definitions + mental model)**
4. **Public API / behavior (tables + signatures)**
5. **Examples (minimal → realistic)**
6. **Edge cases + gotchas**
7. **Performance notes (if relevant)**
8. **Security/safety notes (if relevant)**
9. **Summary**

## 6) Example snippet conventions

* Use fenced code blocks with language tags:

  * ` ```js `, ` ```html `, ` ```ts ` (if types are shown)
* Prefer short runnable examples.
* When showing options objects, document defaults explicitly.

## 7) Consistency rules

* Use consistent naming and capitalization:

  * `DomX`, `$()`, `configureDomxScheduler()`, etc.
* Keep terminology consistent:

  * “signal”, “effect”, “cleanup”, “collection”, “wrapper”, etc.
* Cross-reference by chapter/section number:

  * “See Chapter 6 §4.2”

---
Since the documentation may be long you can do a chapter at the time. I have also uploaded and shared with you the source codes of  all the 100 % zero dependencies internal modules it uses:

1. resources/assets/js/reactive/libs/Store.js

At Lest the first chapter should be should be formatted like this example :

## **CHAPTER 1 — Introduction & Core Philosophy**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

`domx.js` is RawNode Reactive’s **native DOM utility module**—a **zero-dependency**, **build-free**, **chainable**, and **reactivity-aware** API designed to make DOM manipulation:

* **Safe** (strings → Text nodes by default)
* **Predictable** (idempotent wrappers, deterministic cleanup)
* **Performant** (cooperative scheduling, chunked updates)
* **Reactive** (first-class integration with `effect()` from `effect-shim.js`)
* **Composable** (unified API surface that works from tiny widgets to entire applications)
* **Extendable** (plugin architecture without dependencies)

The module exports:

* A chainable DOM helper **`$()` (default export)**
* A comprehensive chainable class **`DomX`**
* A scheduler configuration API **`configureDomxScheduler()`**
* A plugin system **`use()`**
* Automatic global publishing bridge (`__DX__ / __DOMX__`)

Although it resembles the ergonomics of jQuery, Alpine, and Vue’s template bindings, **DomX maintains RawNode’s zero-dependency, zero-build philosophy**: everything works natively in the browser, without transpilers, without bundlers, and without runtime libraries.

---

# **2. What Problem Does domx.js Solve?**

Modern frontend development faces several recurring challenges:

### **✔ Challenge 1 — Native DOM manipulation is verbose and inconsistent**

`document.querySelectorAll()`, `addEventListener()`, and attribute/property differences make simple tasks verbose.

### **✔ Challenge 2 — Reactive updates require glue code**

RawNode Reactive already provides **signals** and **effects**, but you still need a bridge between DOM and reactive state.

### **✔ Challenge 3 — Large lists can freeze the UI**

Rendering hundreds or thousands of elements synchronously blocks the main thread.

### **✔ Challenge 4 — Cleanup is essential but error-prone**

Event listeners, reactive effects, and observers must be cleaned up manually.

### **✔ Challenge 5 — Frameworks depend on heavy toolchains**

Most frameworks require build steps, compilers, and dependency installations.

---

# **DomX solves all of these elegantly, with zero dependencies.**

### **✓ Chainable DOM operations**

A fluent API for selecting, filtering, traversing, manipulating, and styling.

### **✓ Automatic reactive binding**

Methods like `.bindText(sig)` or `.model(sig)` link DOM ↔ reactive state effortlessly.

### **✓ Cooperative scheduling for large updates**

Using `helpers.js` and internal time slicing, `.bindList()` and batch operations never block the UI.

### **✓ Built-in cleanup for effects and event listeners**

Cleanup happens automatically when nodes are removed, wrapped, emptied, or replaced.

### **✓ No build step, no dependencies, no transpiler**

Everything works as native JavaScript — simply import and use.

---

# **3. Why Zero Dependencies?**

RawNode Reactive’s core philosophy is:

### **“The browser *is* the framework.”**

Most frontend toolchains add:

* Megabytes of dependencies
* Complex build steps
* Long compilation times
* Fragile dependency trees
* Multiple points of failure

DomX takes the opposite approach:

### **✔ 100% browser-native**

Uses DOM APIs, Web Animations API, IntersectionObserver, microtasks, requestIdleCallback, and requestAnimationFrame.

### **✔ No virtual DOM**

DomX performs direct DOM operations with fine-grained reactive effects—not diffing.

### **✔ No compiler, no bundler, no framework runtime**

The runtime footprint is literally the code shown in `domx.js`.

### **✔ Works instantly in any ES2020+ browser**

Script tags and ES modules are fully supported.

---

# **4. Relationship to the RawNode Reactive Framework**

DomX is a **standalone module** but also a **first-class citizen** inside RawNode Reactive.

### **DomX can be used independently**

It does *not* require:

* RawNode
* RawNode Reactive
* directives.js
* html.js
* reactivity.js

You may use DomX in a completely standalone HTML/JS page.

---

### **DomX becomes even more powerful inside RawNode Reactive**

When used together with:

* `effect-shim.js` → for signals and effects
* `helpers.js` → for cooperative scheduling
* `directives.js` → for template-driven bindings
* `html.js` → for declarative template construction

DomX acts as:

* A **utility library**
* A **reactive binding layer**
* A **DOM scheduler**
* A **component building block**
* A **data-driven renderer**

This makes it a **core building block** of RawNode UI rendering, but never a required dependency.

---

# **5. Philosophical Goals of domx.js**

DomX exists to deliver these design principles:

### **1. Simplicity**

APIs must be intuitive, predictable, and close to the native DOM.

### **2. Power**

Advanced tasks — reactive rendering, model binding, large-list rendering — should be possible with minimal code.

### **3. Safety**

* Strings never become HTML unless explicitly declared unsafe
* Everything cleans up automatically
* Reactive bindings unmount cleanly

### **4. Non-Blocking UI**

Large operations must not freeze the UI. DomX uses cooperative scheduling:

* microtasks
* requestAnimationFrame
* requestIdleCallback
* timeSlice() from helpers.js

### **5. Zero Dependencies**

All capabilities must be achieved using **native browser primitives only**.

### **6. Extensibility through Plugins**

DomX includes a plugin system with hooks for:

* DOM updates
* HTML injection
* Event bindings
* Delegation
* Custom instrumentation

---

# **6. Who Should Use domx.js?**

DomX is ideal for developers who want:

* A **minimal** yet **powerful** DOM library
* Fine-grained reactivity without a virtual DOM
* Zero build steps
* Declarative or imperative coding styles
* Excellent performance with large datasets
* Full control over resource cleanup
* jQuery-style ergonomics with modern reactive capabilities

---


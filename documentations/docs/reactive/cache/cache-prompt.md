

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
  `resources/assets/js/reactive/libs/cache.js`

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

**Module name:** `Rawnode Reactive Cache`
**Module path:** `resources/assets/js/reactive/libs/cache.js`
**Source code:** (provided below)

```js
/* eslint-env es2020, browser, node */
/**
 * //resources/assets/js/reactive/libs/cache.js
 * -----------------------------------------------------------------------------
 * Public entry for RawNode‑Reactive cache. Build‑free, zero‑dep, ESM first.
 *
 * - Thin hot-path wrappers over createCache()
 * - Default cache singleton + namespace facades
 * - SWR/LRU/TTL/persist/x‑tab/optimistic already implemented underneath
 * - Cooperative scheduling for heavy/bulk ops
 */

'use strict';
// resources/assets/js/reactive/libs/cache.js

import { createIDBDriver } from "./storage.js";
import { createCache as _createCache } from "./create-cache.js";
import { resource as _resource, dehydrate as _dehydrateResource, rehydrate as _rehydrateResource, useResourcePlugin } from "./resource.js";
import { createReactiveMap } from "./reactive-map.js";
import { createOfflineQueue } from "./offline-queue.js";
import { createObserverBus, createCacheObserver } from "./cache-observer.js";
// FIX: Using standard hyphen here



/** @typedef {'microtask'|'raf'|'idle'} ScheduleMode */

/**
 * @typedef {Object} CachePolicy
 * @property {number} [ttl]                  // ms; 0=no cache
 * @property {number|boolean} [swr]          // ms or true → ttl/2
 * @property {number} [dedupeMs]             // in-flight coalescing window
 * @property {{count:number, baseMs:number, jitter:boolean}} [retry]
 * @property {number} [maxSize]              // entries; 0=unbounded
 * @property {number} [maxBytes]             // soft memory budget (approx)
 * @property {boolean|{ throttleMs?: number }} [persist]
 * @property {boolean} [crossTab]            // broadcast invalidations/writes
 * @property {boolean} [optimistic]
 * @property {{ user?:ScheduleMode, bg?:'raf'|'idle', sliceMs?:number }} [lanes]
 * @property {boolean} [staleOnFocus]
 * @property {boolean} [staleOnReconnect]
 */

/** @typedef {{ publish:(m:any)=>void, subscribe:(fn:(m:any)=>void)=>()=>void }} CrossTabAdapter */
/** @typedef {{ save:(key:string,snap:any)=>Promise<void>|void, load:(key:string)=>Promise<any>|any }} PersistenceAdapter */

// ─────────────────────────────────────────────────────────────────────────────
// Module state (no globals leaked)
// ─────────────────────────────────────────────────────────────────────────────
const G = typeof globalThis !== "undefined" ? globalThis : typeof window !== "undefined" ? window : {};
const qMicro =
    typeof queueMicrotask === "function"
        ? queueMicrotask
        : (fn) =>
              Promise.resolve()
                  .then(fn)
                  .catch(() => {});

let _defaultCache = /** @type {ReturnType<typeof _createCache> | null} */ (null);
let _observer = /** @type {ReturnType<typeof createCacheObserver> | null} */ (null);

// Effective global policy (merged with per-namespace + per-call)
let _POLICY = /** @type {CachePolicy} */ ({
    ttl: 0,
    swr: 0,
    dedupeMs: 200,
    retry: { count: 0, baseMs: 250, jitter: true },
    maxSize: 1000,
    maxBytes: Infinity,
    persist: false,
    crossTab: false,
    optimistic: true,
    lanes: { user: "microtask", bg: "idle", sliceMs: 7 },
    staleOnFocus: true,
    staleOnReconnect: true,
});

const _NS_POLICIES = Object.create(null); // ns → CachePolicy (partial)

let _SCHED = { mode: /** @type {ScheduleMode} */ ("microtask"), sliceMs: 7, maxOpsPerTick: 1024 };

// Plugins (default cache scope)
const _PLUGINS = new Set(); // user plugins (index-level)
const _BUS = new Map(); // event name -> Set<fn>

// Adapters (optional)
let _PERSIST_ADAPTER = /** @type {PersistenceAdapter|null} */ (null);
let _CROSSTAB_ADAPTER = /** @type {CrossTabAdapter|null} */ (null);
let _xTabUnsub = null;

// Helpers
const now = () => (G.performance && typeof G.performance.now === "function" ? G.performance.now() : Date.now());

function yieldOnce(mode = _SCHED.mode) {
    if (mode === "raf" && typeof G.requestAnimationFrame === "function") return new Promise((r) => G.requestAnimationFrame(() => r()));
    if (mode === "idle" && typeof G.requestIdleCallback === "function") return new Promise((r) => G.requestIdleCallback(() => r(), { timeout: Math.max(4, Math.min(50, _SCHED.sliceMs)) }));
    return Promise.resolve(); // microtask
}

function toArray(x) {
    return Array.isArray(x) ? x : x == null ? [] : [x];
}
function isFn(v) {
    return typeof v === "function";
}

// minimal stable stringify (no cycles)
function stable(v) {
    if (v == null || typeof v !== "object") return String(v);
    if (Array.isArray(v)) return "[" + v.map(stable).join(",") + "]";
    const ks = Object.keys(v).sort();
    const body = ks.map((k) => JSON.stringify(k) + ":" + stable(v[k])).join(",");
    return "{" + body + "}";
}

// Namespaced key normalization: always string for robustness
function nsKey(ns, key) {
    const ks = typeof key === "string" || typeof key === "number" || typeof key === "boolean" ? String(key) : stable(key);
    return ns ? `${ns}::${ks}` : ks;
}

function resolvePolicy(ns, override) {
    const base = _POLICY;
    const nsPol = ns ? _NS_POLICIES[ns] || {} : {};
    const merged = Object.assign({}, base, nsPol, override || {});
    if (merged.swr === true) merged.swr = (merged.ttl | 0) > 0 ? (merged.ttl | 0) >> 1 : 0;
    if (!merged.lanes) merged.lanes = { user: "microtask", bg: "idle", sliceMs: 7 };
    return merged;
}

function toCreateCacheOpts(pol) {
    return {
        ttl: pol.ttl | 0,
        swr: pol.swr | 0 || 0,
        dedupeInterval: pol.dedupeMs | 0 || 200,
        schedule: { mode: pol.lanes.user || "microtask", sliceMs: pol.lanes.sliceMs | 0 || 7 },
        persist: !!pol.persist,
        persistKey: "rnr-cache:default",
        broadcast: !!pol.crossTab,
        maxSize: pol.maxSize | 0 || 1000,
        maxBytes: Number.isFinite(pol.maxBytes) ? pol.maxBytes | 0 : Infinity,
        evictOnInit: true,
        offline: { queue: !!pol.optimistic },
        plugins: Array.from(_PLUGINS).map(pluginToInternal),
    };
}

// Map the external plugin to createCache’s internal hook names (best-effort).
function pluginToInternal(p) {
    return {
        onInit(ctx) {
            p.onInit && p.onInit(ctx);
        },
        onHit(ctx) {
            p.onRead && p.onRead(ctx);
        },
        onMiss(ctx) {
            p.onRead && p.onRead(Object.assign({ miss: true }, ctx));
        },
        onSet(ctx) {
            p.onWrite && p.onWrite(ctx);
        },
        onUpdate(ctx) {
            p.onWrite && p.onWrite(ctx);
        },
        onEvict(ctx) {
            p.onInvalidate && p.onInvalidate(ctx);
        },
        onError(e, ctx) {
            p.onError && p.onError(e, ctx);
        },
    };
}

function rebuildDefaultCache() {
    const prev = _defaultCache;
    const snap = prev && typeof prev.serialize === "function" ? prev.serialize() : null;
    // dispose old cross-tab subscription
    if (_xTabUnsub) {
        try {
            _xTabUnsub();
        } catch {}
        _xTabUnsub = null;
    }

    _defaultCache = _createCache(toCreateCacheOpts(resolvePolicy(null)));
    // hydrate cooperatively (sliced) if we had a snapshot
    if (snap) {
        try {
            _defaultCache.hydrate(snap);
            // plugin hook
            _PLUGINS.forEach((p) => p.onHydrate && p.onHydrate({ size: Array.isArray(snap.entries) ? snap.entries.length : 0 }));
        } catch {}
    }
    // observer for selector subscriptions
    try {
        _observer = createCacheObserver(_defaultCache, {
            schedule: _SCHED.mode,
            budgetMs: _SCHED.sliceMs,
            crossTab: _POLICY.crossTab ? { channel: "rnr-cache" } : false,
        });
    } catch {
        _observer = null;
    }

    // cross-tab adapter (optional additive layer)
    if (_CROSSTAB_ADAPTER && typeof _CROSSTAB_ADAPTER.subscribe === "function") {
        const id = Math.random().toString(36).slice(2, 10);
        _xTabUnsub = _CROSSTAB_ADAPTER.subscribe((msg) => {
            if (!msg || msg._from === id) return;
            try {
                if (msg.kind === "invalidate") _defaultCache.invalidate(msg.matcher);
                if (msg.kind === "revalidate") _defaultCache.invalidate(msg.matcher); // nudge
            } catch {}
            _PLUGINS.forEach((p) => p.onSync && p.onSync(Object.assign({ from: "adapter" }, msg)));
        });
    }
}

// ---- default cache lazy getter ------------------------------------------------
function ensureDefault() {
    if (_defaultCache) return _defaultCache;
    rebuildDefaultCache();
    return _defaultCache;
}

// ---- event bus (default cache scope) -----------------------------------------
function on(name, fn) {
    if (!_BUS.has(name)) _BUS.set(name, new Set());
    _BUS.get(name).add(fn);
    return () => off(name, fn);
}
function off(name, fn) {
    const s = _BUS.get(name);
    if (s) s.delete(fn);
}
function emit(name, payload) {
    const s = _BUS.get(name);
    if (!s) return;
    s.forEach((fn) => {
        try {
            fn(payload);
        } catch {}
    });
}

// ─────────────────────────────────────────────────────────────────────────────
// Public factories
// ─────────────────────────────────────────────────────────────────────────────

/** Create a new independent cache instance (advanced use). */
export function createCache(opts = {}) {
    return _createCache(opts);
}

/** Create a resource; alias `resource`. */
export const createResource = _resource;
export const resource = _resource; // alias

// ─────────────────────────────────────────────────────────────────────────────
// Default cache singleton + helpers
// ─────────────────────────────────────────────────────────────────────────────

/** Return the lazily-created default cache instance. */
export function getDefaultCache() {
    return ensureDefault();
}

/**
 * Configure the default cache. Safe to call multiple times.
 * Merges options into policy and (re)applies cooperatively.
 */
export function configureDefaultCache(opts = {}) {
    // Map common knobs straight into policy
    const p = Object.assign({}, _POLICY);
    if (typeof opts.ttl === "number") p.ttl = opts.ttl | 0;
    if (typeof opts.swr === "number" || opts.swr === true || opts.swr === false) p.swr = opts.swr === false ? 0 : opts.swr === true ? (p.ttl | 0) >> 1 : opts.swr | 0;
    if (typeof opts.dedupeInterval === "number") p.dedupeMs = opts.dedupeInterval | 0;
    if (opts.schedule && (opts.schedule.mode || opts.schedule.sliceMs != null)) {
        p.lanes = Object.assign({}, p.lanes, { user: opts.schedule.mode || p.lanes.user, sliceMs: opts.schedule.sliceMs | 0 || p.lanes.sliceMs });
    }
    if (opts.persist != null) p.persist = !!opts.persist;
    if (opts.broadcast != null) p.crossTab = !!opts.broadcast;
    if (opts.maxSize != null) p.maxSize = opts.maxSize | 0;
    if (opts.maxBytes != null) p.maxBytes = Number.isFinite(opts.maxBytes) ? opts.maxBytes | 0 : Infinity;
    if (opts.offline && typeof opts.offline === "object") p.optimistic = !!opts.offline.queue;
    if (opts.staleOnFocus != null) p.staleOnFocus = !!opts.staleOnFocus;
    if (opts.staleOnReconnect != null) p.staleOnReconnect = !!opts.staleOnReconnect;

    _POLICY = p;
    if (_defaultCache) rebuildDefaultCache();
}

/** Set/merge global or per-namespace policy. */
export function setPolicy(policy = {}, ns = null) {
    if (ns) _NS_POLICIES[ns] = Object.assign({}, _NS_POLICIES[ns] || {}, policy);
    else _POLICY = Object.assign({}, _POLICY, policy);
    if (_defaultCache) rebuildDefaultCache();
}

/** Get effective policy (global or for a namespace). */
export function getPolicy(ns = null) {
    return Object.assign({}, resolvePolicy(ns));
}

/** Configure cooperative scheduler used by this facade for bulk ops. */
export function configureScheduler({ mode, sliceMs, maxOpsPerTick } = {}) {
    if (mode === "raf" || mode === "idle" || mode === "microtask") _SCHED.mode = mode;
    if (typeof sliceMs === "number" && sliceMs > 0) _SCHED.sliceMs = sliceMs | 0;
    if (typeof maxOpsPerTick === "number" && maxOpsPerTick > 0) _SCHED.maxOpsPerTick = maxOpsPerTick | 0;
    if (_defaultCache) rebuildDefaultCache(); // keep observer lanes in sync
}

// ─────────────────────────────────────────────────────────────────────────────
// Default cache ops (thin hot paths + plugins + bus)
// ─────────────────────────────────────────────────────────────────────────────

export async function prefetch(key, fetcher, opts = {}) {
    const c = ensureDefault();
    const pol = resolvePolicy(null);
    _PLUGINS.forEach((p) => p.onFetchStart && p.onFetchStart({ key }));
    emit("fetch:start", { key });
    const pr = c.prefetch(key, fetcher, { ttl: opts.ttl | 0 || pol.ttl | 0, reason: opts.reason || "prefetch" });
    try {
        const v = await pr;
        _PLUGINS.forEach((p) => p.onFetchEnd && p.onFetchEnd({ key, ok: true }));
        emit("fetch:end", { key, ok: true });
        return v;
    } catch (e) {
        _PLUGINS.forEach((p) => p.onFetchEnd && p.onFetchEnd({ key, ok: false, error: e }));
        _PLUGINS.forEach((p) => p.onError && p.onError(e, { where: "prefetch", key }));
        emit("fetch:end", { key, ok: false, error: e });
        throw e;
    }
}

export function get(key) {
    const c = ensureDefault();
    const v = c.get(key); // O(1) via ReactiveMap.get
    _PLUGINS.forEach((p) => p.onRead && p.onRead({ key, hit: v !== undefined }));
    return v;
}

export function set(key, value, meta) {
    const c = ensureDefault();
    c.set(key, value, meta);
    _PLUGINS.forEach((p) => p.onWrite && p.onWrite({ key }));
    emit("write", { key });
}

export async function mutate(key, updaterOrValue, meta = {}) {
    const c = ensureDefault();
    const ret = await c.mutate(key, updaterOrValue, meta);
    _PLUGINS.forEach((p) => p.onWrite && p.onWrite({ key, kind: "mutate" }));
    emit("mutate", { key });
    return ret;
}

/** Invalidate by key, tag, or predicate; returns count (best-effort). */
export function invalidate(arg) {
    const c = ensureDefault();
    const n = c.invalidate(arg);
    // broadcast via optional adapter
    if (_CROSSTAB_ADAPTER) {
        try {
            _CROSSTAB_ADAPTER.publish({ kind: "invalidate", matcher: arg });
        } catch {}
    }
    _PLUGINS.forEach((p) => p.onInvalidate && p.onInvalidate({ matcher: arg, count: n }));
    emit("invalidate", { matcher: arg, count: n });
    return n;
}

/** Bulk invalidate; sliced + cooperative. */
export async function invalidateMany(input) {
    const c = ensureDefault();
    let total = 0;
    const spec = Array.isArray(input) ? { keys: input } : input || {};
    const keys = toArray(spec.keys);
    const tags = toArray(spec.tags);
    const pred = spec.predicate;

    let ops = 0;
    for (let i = 0; i < keys.length; i++) {
        total += c.invalidate(keys[i]);
        if (++ops >= _SCHED.maxOpsPerTick) {
            ops = 0;
            await yieldOnce();
        }
    }
    for (let i = 0; i < tags.length; i++) {
        total += c.invalidate(String(tags[i]));
        if (++ops >= _SCHED.maxOpsPerTick) {
            ops = 0;
            await yieldOnce();
        }
    }
    if (isFn(pred)) total += c.invalidate(pred);

    if (_CROSSTAB_ADAPTER && (keys.length || tags.length || pred)) {
        try {
            _CROSSTAB_ADAPTER.publish({ kind: "invalidate", matcher: spec });
        } catch {}
    }
    _PLUGINS.forEach((p) => p.onInvalidate && p.onInvalidate({ matcher: spec, count: total }));
    emit("invalidate", { matcher: spec, count: total });
    return total;
}

/**
 * Subscribe to cache changes.
 * - key/glob/prefix {tag} or predicate → cb({key,value})
 * - selectorFn(get) → derivedValue; cb(derivedValue)
 */
export function subscribe(target, cb, opts = {}) {
    const c = ensureDefault();
    // selector
    if (isFn(target) && isFn(cb)) {
        if (_observer) {
            const sel = _observer.select(target, opts && opts.deps, { lane: (opts && opts.lane) || "normal", structural: !!(opts && opts.structural) });
            let stop = sel.subscribe((v) => {
                try {
                    cb(v);
                } catch {}
            });
            return () => {
                try {
                    stop();
                } catch {}
            };
        }
    }
    // patterns (glob/prefix/tag/predicate) or exact key
    if (typeof c.subscribe === "function") {
        return c.subscribe(target, cb, opts);
    }
    // fallback: no-op unsubscriber
    return () => {};
}

// ─────────────────────────────────────────────────────────────────────────────
// SSR & persistence (default cache)
// ─────────────────────────────────────────────────────────────────────────────

/** Minimal serializable snapshot of the default cache (coarse). */
export function snapshot(opts = {}) {
    const c = ensureDefault();
    const snap = c.serialize(opts);
    if (_PERSIST_ADAPTER && opts && opts.persistKey) {
        // best-effort adapter save
        try {
            const r = _PERSIST_ADAPTER.save(String(opts.persistKey), snap);
            if (r && typeof r.then === "function") r.then(() => {}).catch(() => {});
        } catch {}
        _PLUGINS.forEach((p) => p.onPersist && p.onPersist({ size: Array.isArray(snap.entries) ? snap.entries.length : 0 }));
    }
    return snap;
}

/** Alias of snapshot() for SSR ergonomics. */
export const dehydrate = snapshot;

/** Hydrate a snapshot (cooperative, sliced). */
export async function hydrate(payload, opts = {}) {
    const c = ensureDefault();
    if (!payload && _PERSIST_ADAPTER && opts && opts.persistKey) {
        try {
            payload = await Promise.resolve(_PERSIST_ADAPTER.load(String(opts.persistKey)));
        } catch {}
    }
    if (payload) c.hydrate(payload); // underlying restore is sliced
    _PLUGINS.forEach((p) => p.onHydrate && p.onHydrate({ size: payload && Array.isArray(payload.entries) ? payload.entries.length : 0 }));
    emit("hydrate", { size: payload && Array.isArray(payload.entries) ? payload.entries.length : 0 });
}

// ─────────────────────────────────────────────────────────────────────────────
// Tags / namespaces
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Add tags to existing keys. NOTE: implemented via set() which resets TTL
 * to policy TTL (we cannot mutate tags without touching TTL via current store).
 */
export async function tag(keys, tags) {
    const c = ensureDefault();
    const list = toArray(keys);
    const tlist = toArray(tags).map(String);
    let i = 0;
    while (i < list.length) {
        const start = now();
        do {
            const k = list[i++];
            const v = c.peek ? c.peek(k) : c.get(k);
            if (v !== undefined) c.set(k, v, { tags: tlist });
        } while (i < list.length && now() - start < _SCHED.sliceMs);
        if (i < list.length) await yieldOnce();
    }
}

/** Remove tags by writing back without them (best-effort; TTL reset caveat). */
export async function untag(keys /* ignored tags param for now */, _tags) {
    const c = ensureDefault();
    const list = toArray(keys);
    let i = 0;
    while (i < list.length) {
        const start = now();
        do {
            const k = list[i++];
            const v = c.peek ? c.peek(k) : c.get(k);
            if (v !== undefined) c.set(k, v, { tags: [] });
        } while (i < list.length && now() - start < _SCHED.sliceMs);
        if (i < list.length) await yieldOnce();
    }
}

/** Invalidate by tag (leverages underlying tag index). */
export function invalidateTag(tagName) {
    return invalidate(String(tagName));
}

/** Create a namespaced facade (string prefix). */
export function withNamespace(ns) {
    const api = {
        prefetch: (key, fetcher, opts) => prefetch(nsKey(ns, key), fetcher, opts),
        get: (key) => get(nsKey(ns, key)),
        set: (key, value, meta) => set(nsKey(ns, key), value, meta),
        mutate: (key, u, meta) => mutate(nsKey(ns, key), u, meta),
        invalidate: (x) => (typeof x === "function" ? invalidate((k) => String(k).startsWith(ns + "::") && x(k)) : invalidate(typeof x === "string" ? `${ns}::${x}` : x)),
        subscribe: (t, cb, opts) => (typeof t === "function" ? subscribe((get) => t((k) => get(nsKey(ns, k))), cb, opts) : subscribe(typeof t === "string" ? `${ns}::${t}` : t, cb, opts)),
        tag: (keys, tags) =>
            tag(
                toArray(keys).map((k) => nsKey(ns, k)),
                tags
            ),
        untag: (keys, tags) =>
            untag(
                toArray(keys).map((k) => nsKey(ns, k)),
                tags
            ),
        invalidateTag: (tagName) => invalidateTag(String(tagName)), // tags are global names
        setPolicy: (p) => setPolicy(p, ns),
        getPolicy: () => getPolicy(ns),
    };
    return api;
}

// ─────────────────────────────────────────────────────────────────────────────
// Plugins & adapters (default cache scope)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Register a cache plugin for the default cache.
 * Hooks: onInit,onRead,onWrite,onFetchStart,onFetchEnd,onInvalidate,onPersist,onHydrate,onSync,onError
 * Returns a disposer that removes the plugin (rebuilds default cache to bind).
 */
export function useCachePlugin(plugin) {
    if (!plugin || typeof plugin !== "object") return () => {};
    _PLUGINS.add(plugin);
    if (_defaultCache) rebuildDefaultCache();
    return () => {
        _PLUGINS.delete(plugin);
        if (_defaultCache) rebuildDefaultCache();
    };
}

/** Event bus helpers (default cache scope). */
export { on, off, emit };

/** Register a persistence adapter (optional, additive). */
export function registerPersistenceAdapter(adapter) {
    _PERSIST_ADAPTER = adapter || null;
}

/** Register a cross-tab adapter (optional, additive). */
export function registerCrossTabAdapter(adapter) {
    _CROSSTAB_ADAPTER = adapter || null;
    if (_defaultCache) rebuildDefaultCache(); // (re)wire subscription
}

// ─────────────────────────────────────────────────────────────────────────────
// Back‑compat re‑exports (unchanged contracts; additive only)
// ─────────────────────────────────────────────────────────────────────────────

export {
    idbPersistence,
    configureIDBScheduler,
    estimateIDBUsage,
    compactIDB,
    sweepExpired,
    listIDBKeys,
    exportIDBSnapshot,
    importIDBSnapshot,
    onIDBBroadcast,
    createIDBDriver // legacy
// FIX: Using standard hyphen here
} from "./storage.js";

// FIX: Kept 'rehydrate' helper, removed duplicates of 'resource' and 'dehydrate'
export { rehydrate, useResourcePlugin } from "./resource.js";

export { createObserverBus, createReactiveMap, createOfflineQueue, createCacheObserver };
```

---

## Optional add-on

If you have dependent modules, paste them too under:

### Dependency: `INTERNAL Modules (which are 100% zero dependencies themeselves)`

1. storage.js: resources/assets/js/reactive/libs/storage.js

```js
/* eslint-env browser, es2020 */
// resources/assets/js/reactive/libs/storage.js
// Back-compatible IndexedDB adapter + new, feature-rich IDB persistence driver.
// Build‑free, zero‑dependency. ESM primary; tiny UMD footer at bottom.

// ───────────────────────────────────────────────────────────────────────────────
// Environment guards & small shims (no globals leaked)                         // UPDATED:
// ───────────────────────────────────────────────────────────────────────────────
const G = typeof globalThis !== "undefined" ? globalThis
        : typeof window !== "undefined" ? window
        : typeof self !== "undefined" ? self
        : {};
const HAS_IDB = typeof indexedDB !== "undefined" && !!indexedDB;
const HAS_BC  = typeof BroadcastChannel === "function";
const HAS_RAF = typeof G.requestAnimationFrame === "function";
const HAS_RIC = typeof G.requestIdleCallback === "function";
const HAS_CRYPTO = typeof crypto !== "undefined" && !!crypto.subtle;
const HAS_COMPRESSION = typeof CompressionStream === "function" && typeof DecompressionStream === "function";
const MONO = (G.performance && typeof G.performance.now === "function") ? () => G.performance.now() : () => Date.now();

let __warnedSSR = false;

// ───────────────────────────────────────────────────────────────────────────────
// Scheduler (shared for this module only)                                      // UPDATED:
// ───────────────────────────────────────────────────────────────────────────────
/** @typedef {'microtask'|'raf'|'idle'} ScheduleMode */
let __SCHED = { mode: "microtask", sliceMs: 7 };

/**
 * Configure non-blocking policy for this module (global).
 * @param {{ mode?: 'microtask'|'raf'|'idle', sliceMs?: number }} policy
 */
export function configureIDBScheduler(policy = {}) {            // UPDATED:
  if (!policy) return;
  if (policy.mode && (policy.mode === "microtask" || policy.mode === "raf" || policy.mode === "idle")) __SCHED.mode = policy.mode;
  if (typeof policy.sliceMs === "number" && policy.sliceMs > 0) __SCHED.sliceMs = policy.sliceMs | 0;
}

function _yieldOnce(mode) {
  if (mode === "raf" && HAS_RAF) return new Promise(r => G.requestAnimationFrame(() => r()));
  if (mode === "idle" && HAS_RIC) return new Promise(r => G.requestIdleCallback(() => r(), { timeout: Math.max(4, Math.min(50, __SCHED.sliceMs)) }));
  return Promise.resolve();
}
async function _sliceLoop(count, fn, policy = __SCHED) {
  let i = 0;
  while (i < count) {
    const endAt = MONO() + (policy.sliceMs | 0 || 7);
    do {
      await fn(i++);
    } while (i < count && MONO() < endAt);
    if (i < count) await _yieldOnce(policy.mode);
  }
}

// ───────────────────────────────────────────────────────────────────────────────
// Utilities                                                                    // UPDATED:
// ───────────────────────────────────────────────────────────────────────────────
const _textEncoder = typeof TextEncoder === "function" ? new TextEncoder() : null;
const _textDecoder = typeof TextDecoder === "function" ? new TextDecoder() : null;
const _strToU8 = (s) => (_textEncoder ? _textEncoder.encode(s) : new Uint8Array(Array.from(String(s)).map(c => c.charCodeAt(0))));
const _u8ToStr = (u) => (_textDecoder ? _textDecoder.decode(u) : String.fromCharCode.apply(null, Array.from(u)));

function _randId() { return Math.random().toString(36).slice(2) + Date.now().toString(36); }
function _clamp(n, lo, hi) { return n < lo ? lo : n > hi ? hi : n; }

function adler32(u8) {                                                // UPDATED: tiny checksum
  let a = 1, b = 0;
  for (let i=0; i<u8.length; i++) { a = (a + u8[i]) % 65521; b = (b + a) % 65521; }
  return ((b << 16) | a) >>> 0;
}
function toBase64(u8) {
  if (typeof btoa === "function") return btoa(String.fromCharCode(...u8));
  try { return Buffer.from(u8).toString("base64"); } catch { return ""; }
}
function fromBase64(s) {
  if (typeof atob === "function") return new Uint8Array([...atob(String(s))].map(c => c.charCodeAt(0)));
  try { return new Uint8Array(Buffer.from(String(s), "base64")); } catch { return new Uint8Array(); }
}

/** JSON codec by default (caller may override) */
const DEFAULT_CODEC = {
  serialize: (v) => JSON.stringify(v),
  deserialize: (s) => JSON.parse(String(s))
};

// ───────────────────────────────────────────────────────────────────────────────
// Legacy tiny driver (kept for back‑compat).                                   // IMPORTANT: Back compatible path
// ───────────────────────────────────────────────────────────────────────────────
/**
 * Legacy minimal driver used by older code to persist a single snapshot under one store.
 * @param {{ dbName?:string, storeName?:string }} [cfg]
 * @returns {{ save(key:string, value:any):Promise<boolean>, load(key:string):Promise<any|null> }}
 */
export function createIDBDriver({ dbName = "rnr-cache", storeName = "reactiveMap" } = {}) {
  if (!HAS_IDB) {
    if (!__warnedSSR && typeof console !== "undefined") { __warnedSSR = true; try { console.warn("[idb] IndexedDB not available – using in‑memory stub"); } catch {} }
    const mem = new Map();
    return {
      async save(key, value) { mem.set(key, value); return true; },
      async load(key) { return mem.has(key) ? mem.get(key) : null; }
    };
  }

  let db = null;
  function open() {
    if (db) return Promise.resolve(db);
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(dbName, 1);
      req.onupgradeneeded = () => {
        const d = req.result;
        if (!d.objectStoreNames.contains(storeName)) d.createObjectStore(storeName);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    }).then((d) => {
      db = d;
      db.onversionchange = () => { try { db.close(); } catch {} db = null; };
      return db;
    });
  }

  async function save(key, value) {
    const d = await open();
    return new Promise((resolve, reject) => {
      const tx = d.transaction(storeName, "readwrite");
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
      tx.objectStore(storeName).put(value, key);
    });
  }
  async function load(key) {
    const d = await open();
    return new Promise((resolve, reject) => {
      const tx = d.transaction(storeName, "readonly");
      tx.onerror = () => reject(tx.error);
      const req = tx.objectStore(storeName).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  }
  return { save, load };
}

// Keep default export for legacy imports.
export default createIDBDriver;

// ───────────────────────────────────────────────────────────────────────────────
// New: IDB persistence driver (feature‑complete)                                // UPDATED:
// ───────────────────────────────────────────────────────────────────────────────

/**
 * @typedef {object} IDBOptions
 * @property {string} [dbName]                // default: 'rawnode-reactive-cache'
 * @property {number} [version]               // default: 1 (bump for schema changes)
 * @property {string} [store]                 // default: 'kv'
 * @property {string[]} [extraStores]         // optional additional stores
 * @property {(db:IDBDatabase, oldV:number, newV:number)=>void} [upgrade] // onupgradeneeded hook (additive)
 * @property {{ ttlIndex?: boolean, tagIndex?: boolean }} [indexes]
 * @property {{ maxChunkBytes?: number, useCompression?: boolean, useEncryption?: boolean }} [payload]
 * @property {{ serialize?:(v:any)=>string, deserialize?:(s:string)=>any }} [codec] // default JSON
 * @property {{ deriveKey?:(passphrase:string)=>Promise<CryptoKey>, key?:CryptoKey, ivBytes?:number }} [crypto] // AES-GCM
 * @property {{ mode?:'microtask'|'raf'|'idle', sliceMs?:number }} [scheduler]
 * @property {string} [channel]               // BroadcastChannel name, default: 'rnr-idb'
 * @property {(e:any)=>void} [onError]        // error sink
 */

/**
 * @typedef {object} IDBDriver
 * @property {(key:string)=>Promise<any|null>} get
 * @property {(key:string, value:any, meta?:{ ttl?:number, tags?:string[], compress?:boolean })=>Promise<void>} set
 * @property {(key:string)=>Promise<boolean>} has
 * @property {(key:string)=>Promise<void>} del
 * @property {(prefix?:string)=>Promise<void>} clear
 * @property {(keys:string[])=>Promise<Array<any|null>>} mget
 * @property {(entries:Array<[string, any, object?]>)=>Promise<void>} mset
 * @property {(opts:{ prefix?:string, index?:'ttl'|'tag', range?:any, limit?:number, reverse?:boolean,
 *                    onChunk?:(rows:Array<{key:string, value:any}>)=>void })=>Promise<void>} scan
 * @property {(now?:number)=>Promise<number>} sweep
 * @property {() => Promise<void>} close
 * @property {() => boolean} available
 * @property {(fn:(tx:IDBTransaction)=>Promise<any>|any, mode?:'readonly'|'readwrite')=>Promise<any>} withTxn
 */

/**
 * Create a feature‑rich IndexedDB persistence driver for cache/resource.
 * Non‑blocking by design; sliced operations; schema migrations; TTL/SWR; tag index; chunking; cross‑tab broadcast.
 * @param {IDBOptions} opts
 * @returns {IDBDriver}
 */
export function idbPersistence(opts = {}) {                                    // UPDATED:
  if (!HAS_IDB) return _memoryPersistence(opts);

  const cfg = Object.assign({
    dbName: "rawnode-reactive-cache",
    version: 1,
    store: "kv",
    extraStores: [],
    indexes: { ttlIndex: true, tagIndex: true },
    payload: { maxChunkBytes: 512 * 1024, useCompression: false, useEncryption: false },
    codec: DEFAULT_CODEC,
    crypto: { key: null, ivBytes: 12 },
    scheduler: { mode: __SCHED.mode, sliceMs: __SCHED.sliceMs },
    channel: "rnr-idb",
    onError: (e) => { try { console.warn("[idb]", e?.name || "Error", e?.message || e); } catch {} }
  }, opts || {});

  // keep this driver’s scheduling independent but aligned to module defaults
  const POLICY = {
    mode: (cfg.scheduler && cfg.scheduler.mode) || __SCHED.mode,
    sliceMs: (cfg.scheduler && cfg.scheduler.sliceMs) | 0 || __SCHED.sliceMs
  };

  // DB connection management (single live connection per dbName)
  /** @type {IDBDatabase|null} */ let _db = null;
  /** @type {Promise<IDBDatabase>|null} */ let _openP = null;

  // Broadcast channel (best-effort)
  let _bc = null;
  if (HAS_BC && cfg.channel) {
    try {
      _bc = new BroadcastChannel(String(cfg.channel));
    } catch {}
  }
  const _emit = (msg) => { try { _bc && _bc.postMessage(Object.assign({ db: cfg.dbName, t: Date.now() }, msg)); } catch {} };

  function _open() {
    if (_db) return Promise.resolve(_db);
    if (_openP) return _openP;
    _openP = new Promise((resolve, reject) => {
      let req = null;
      try { req = indexedDB.open(cfg.dbName, cfg.version | 0 || 1); } catch (e) { reject(e); return; }

      req.onupgradeneeded = (e) => {
        const db = req.result;
        // Ensure stores
        ensureStore(db, cfg.store, { keyPath: "key" });
        for (const s of (cfg.extraStores || [])) if (!db.objectStoreNames.contains(s)) db.createObjectStore(String(s));

        // Default auxiliary stores
        ensureStore(db, "meta", { keyPath: "key" });
        ensureStore(db, "chunks", { keyPath: "ck" });
        ensureStore(db, "tags", { keyPath: "tk" });

        // Indexes
        try {
          if (cfg.indexes && cfg.indexes.ttlIndex) {
            const s = req.transaction.objectStore(cfg.store);
            if (!s.indexNames.contains("by_expiresAt")) s.createIndex("by_expiresAt", "expiresAt", { unique: false });
          }
        } catch {}
        try {
          if (cfg.indexes && cfg.indexes.tagIndex) {
            const m = req.transaction.objectStore("meta");
            if (!m.indexNames.contains("by_tag")) m.createIndex("by_tag", "tags", { multiEntry: true });
            const t = req.transaction.objectStore("tags");
            if (!t.indexNames.contains("by_tag")) t.createIndex("by_tag", "tag", { unique: false });
          }
        } catch {}

        // User migration hook
        try { typeof cfg.upgrade === "function" && cfg.upgrade(db, e.oldVersion | 0, db.version | 0); } catch (er) { cfg.onError(er); }
      };

      req.onsuccess = () => {
        _db = req.result;
        _db.onversionchange = () => { try { _db && _db.close(); } catch {}; _db = null; _openP = null; };
        _openP = null;
        resolve(_db);
      };
      req.onerror = () => { const err = req.error; _openP = null; reject(err); };
      req.onblocked = () => { /* best-effort: app can close other tabs to proceed */ };
    });
    return _openP;
  }
  function ensureStore(db, name, opts) {
    if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, opts || undefined);
  }

  // ── helpers: encode/decode payload (serialize → [compress] → [encrypt])       // UPDATED:
  async function encodeValue(value, { compress, encrypt }) {
    const s = cfg.codec.serialize(value);
    let u8 = _strToU8(s);
    let cmp = null, enc = null;

    if (compress === true && cfg.payload.useCompression === true && HAS_COMPRESSION && u8.length > 64) {
      try {
        const cs = new CompressionStream("gzip");
        const out = await new Response(new Blob([u8]).stream().pipeThrough(cs)).arrayBuffer();
        u8 = new Uint8Array(out);
        cmp = "gzip";
      } catch {}
    }
    if (encrypt === true && cfg.payload.useEncryption === true && (cfg.crypto && (cfg.crypto.key || cfg.crypto.deriveKey))) {
      try {
        const key = cfg.crypto.key || (cfg.crypto.deriveKey ? await cfg.crypto.deriveKey("") : null);
        const iv = crypto.getRandomValues(new Uint8Array(_clamp(cfg.crypto.ivBytes | 0 || 12, 12, 16)));
        const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, u8);
        u8 = new Uint8Array(ct);
        enc = { alg: "AES-GCM", iv: toBase64(iv) };
      } catch {}
    }
    const checksum = adler32(u8);
    return { u8, cmp, enc, checksum };
  }
  async function decodeValue(buf, meta) {
    let u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf || []);
    try {
      if (meta && meta.enc && meta.enc.alg === "AES-GCM" && HAS_CRYPTO && (cfg.crypto && (cfg.crypto.key || cfg.crypto.deriveKey))) {
        const key = cfg.crypto.key || (cfg.crypto.deriveKey ? await cfg.crypto.deriveKey("") : null);
        const iv = fromBase64(meta.enc.iv);
        const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, u8);
        u8 = new Uint8Array(pt);
      }
    } catch {}
    try {
      if (meta && meta.cmp === "gzip" && HAS_COMPRESSION) {
        const ds = new DecompressionStream("gzip");
        const out = await new Response(new Blob([u8]).stream().pipeThrough(ds)).arrayBuffer();
        u8 = new Uint8Array(out);
      }
    } catch {}
    if (meta && meta.checksum != null) {
      const got = adler32(u8);
      if (got !== meta.checksum) throw new Error("checksum_mismatch");
    }
    return cfg.codec.deserialize(_u8ToStr(u8));
  }

  async function withTxn(fn, mode = "readonly", stores = [cfg.store]) {        // UPDATED:
    const d = await _open();
    return new Promise((resolve, reject) => {
      const tx = d.transaction(stores, mode);
      let done = false;
      tx.oncomplete = () => { if (!done) { done = true; resolve(); } };
      tx.onerror = () => { if (!done) { done = true; reject(tx.error); } };
      try {
        const r = fn(tx);
        if (r && typeof r.then === "function") {
          r.then((v) => { /* value ignored; commit is automatic */ }).catch((e) => reject(e));
        }
      } catch (e) { reject(e); }
    });
  }

  // ── Public driver methods                                                     // UPDATED:

  async function get(key) {
    const d = await _open();
    return new Promise((resolve, reject) => {
      const tx = d.transaction([cfg.store, "chunks"], "readonly");
      const s = tx.objectStore(cfg.store);
      const req = s.get(key);
      tx.onerror = () => reject(tx.error);
      req.onsuccess = async () => {
        const rec = req.result;
        if (!rec) { resolve(null); return; }
        // TTL soft-evict
        if (rec.expiresAt && Date.now() >= rec.expiresAt) {
          // schedule delete (background)
          withTxn((t) => t.objectStore(cfg.store).delete(key), "readwrite").catch(() => {});
          resolve(null);
          return;
        }
        try {
          if (!rec.chunks || rec.chunks.length === 0) {
            // inline: value may be string or ArrayBuffer
            const buf = typeof rec.value === "string" ? _strToU8(rec.value) : new Uint8Array(rec.value || []);
            const v = await decodeValue(buf, rec);
            resolve(v);
          } else {
            // chunked: reassemble under budget
            const chunks = rec.chunks.slice();
            const vals = [];
            const cs = tx.objectStore("chunks");
            const p = new Promise((res) => { tx.oncomplete = () => res(); });
            // We cannot open further requests outside tx; re-open a read txn for reliability:
            await withTxn(async (t2) => {
              await _sliceLoop(chunks.length, (i) => new Promise((r) => {
                const g = t2.objectStore("chunks").get(chunks[i]);
                g.onsuccess = () => { vals[i] = g.result ? (g.result.data || g.result) : new Uint8Array(); r(); };
                g.onerror = () => { vals[i] = new Uint8Array(); r(); };
              }), POLICY);
            }, "readonly", ["chunks"]);
            const total = vals.reduce((n, u) => n + (u && u.byteLength || 0), 0);
            const joined = new Uint8Array(total);
            let off = 0; for (let i=0;i<vals.length;i++) { const u=vals[i]||new Uint8Array(); joined.set(u, off); off += u.byteLength; }
            const v = await decodeValue(joined, rec);
            resolve(v);
          }
        } catch (e) {
          cfg.onError(e);
          resolve(null);
        }
      };
    });
  }

  async function has(key) {
    const d = await _open();
    return new Promise((resolve, reject) => {
      const tx = d.transaction(cfg.store, "readonly");
      const req = tx.objectStore(cfg.store).getKey(key);
      tx.onerror = () => reject(tx.error);
      req.onsuccess = () => resolve(req.result != null);
    });
  }

  async function set(key, value, meta = {}) {
    const ttl = meta && meta.ttl ? Math.max(0, meta.ttl | 0) : 0;
    const expiresAt = ttl > 0 ? (Date.now() + ttl) : 0;
    const compress = meta && meta.compress === true;
    const encrypt = cfg.payload.useEncryption === true;

    // encode
    let enc;
    try { enc = await encodeValue(value, { compress, encrypt }); }
    catch (e) { cfg.onError(e); enc = { u8: _strToU8(cfg.codec.serialize(value)) }; }

    const maxBytes = Math.max(0, cfg.payload.maxChunkBytes | 0 || 0);
    const chunked = maxBytes > 0 && enc.u8.length > maxBytes;

    return withTxn(async (tx) => {
      const kv = tx.objectStore(cfg.store);
      const metaS = tx.objectStore("meta");
      const tagS  = tx.objectStore("tags");
      const chunkS = tx.objectStore("chunks");

      let rec = { key, expiresAt, size: enc.u8.length };
      if (!chunked) {
        rec.value = enc.u8.buffer.slice(enc.u8.byteOffset, enc.u8.byteOffset + enc.u8.byteLength);
      } else {
        const n = Math.ceil(enc.u8.length / maxBytes);
        rec.chunks = [];
        await _sliceLoop(n, (i) => new Promise((r) => {
          const ck = "ck:" + key + ":" + i + ":" + _randId();
          rec.chunks.push(ck);
          const start = i * maxBytes;
          const end = Math.min(enc.u8.length, start + maxBytes);
          const part = enc.u8.subarray(start, end);
          const put = chunkS.put({ ck, data: part.buffer.slice(part.byteOffset, part.byteOffset + part.byteLength) });
          put.onsuccess = () => r();
          put.onerror   = () => r();
        }), POLICY);
      }
      if (enc.cmp) rec.cmp = enc.cmp;
      if (enc.enc) rec.enc = enc.enc;
      if (enc.checksum != null) rec.checksum = enc.checksum;

      kv.put(rec);

      // meta + tags
      const tags = Array.isArray(meta.tags) ? meta.tags.filter(Boolean).map(String) : [];
      metaS.put({ key, savedAt: Date.now(), size: enc.u8.length, tags });
      if (tags.length) {
        await _sliceLoop(tags.length, (i) => new Promise((r) => {
          const tag = tags[i];
          tagS.put({ tk: tag + "::" + key, key, tag }).onsuccess = () => r();
        }), POLICY);
      }
    }, "readwrite", [cfg.store, "meta", "tags", "chunks"]).then(() => {
      _emit({ type: "set", key });
    }).catch(async (e) => {
      // Best-effort quota handling
      if (e && (e.name === "QuotaExceededError" || e.message?.includes("Quota"))) {
        try {
          await _progressiveCompaction();
          // retry once
          return set(key, value, meta);
        } catch {}
      }
      cfg.onError(e);
    });
  }

  async function del(key) {
    await withTxn((tx) => {
      tx.objectStore(cfg.store).delete(key);
      // clean tag rows (best-effort)
      const m = tx.objectStore("meta");
      const g = m.get(key);
      g.onsuccess = () => {
        const rec = g.result;
        if (rec && Array.isArray(rec.tags) && rec.tags.length) {
          const t = tx.objectStore("tags");
          rec.tags.forEach((tag) => { try { t.delete(tag + "::" + key); } catch {} });
        }
        try { m.delete(key); } catch {}
      };
    }, "readwrite", [cfg.store, "meta", "tags"]).catch((e) => cfg.onError(e));
    _emit({ type: "del", key });
  }

  async function clear(prefix) {
    if (!prefix) {
      await withTxn((tx) => {
        tx.objectStore(cfg.store).clear();
        try { tx.objectStore("meta").clear(); } catch {}
        try { tx.objectStore("tags").clear(); } catch {}
        try { tx.objectStore("chunks").clear(); } catch {}
      }, "readwrite", [cfg.store, "meta", "tags", "chunks"]);
      _emit({ type: "clear" });
      return;
    }
    // prefix-only: sliced cursor delete
    const range = IDBKeyRange.bound(prefix, prefix + "\uffff");
    const d = await _open();
    await new Promise((resolve) => {
      const tx = d.transaction([cfg.store, "meta", "tags"], "readwrite");
      const s = tx.objectStore(cfg.store).openCursor(range);
      s.onsuccess = (e) => {
        const c = e.target.result;
        if (c) {
          const k = c.key;
          c.delete();
          try { tx.objectStore("meta").delete(k); } catch {}
          // tags best-effort: meta has tags; if missing we skip
          c.continue();
        } else resolve();
      };
      s.onerror = () => resolve();
    });
    _emit({ type: "clear", prefix });
  }

  async function mget(keys) {
    const out = new Array(keys.length);
    await _sliceLoop(keys.length, async (i) => {
      out[i] = await get(keys[i]);
    }, POLICY);
    return out;
  }

  async function mset(entries) {
    const len = Array.isArray(entries) ? entries.length : 0;
    if (!len) return;
    let i = 0;
    while (i < len) {
      const endAt = MONO() + (POLICY.sliceMs | 0 || 7);
      do {
        const [k, v, m] = entries[i++];
        // eslint-disable-next-line no-await-in-loop
        await set(String(k), v, m || {});
      } while (i < len && MONO() < endAt);
      if (i < len) await _yieldOnce(POLICY.mode);
    }
  }

  async function scan({ prefix, index, range, limit, reverse, onChunk } = {}) {
    const d = await _open();
    const items = [];
    function pushRow(k, v) {
      items.push({ key: k, value: v });
    }
    const budget = POLICY.sliceMs | 0 || 7;
    const onFlush = async () => {
      if (items.length && typeof onChunk === "function") {
        try { onChunk(items.splice(0, items.length)); } catch {}
        await _yieldOnce(POLICY.mode);
      }
    };

    const doGet = async (k, tx) => {
      const rec = await new Promise((res) => {
        const g = tx.objectStore(cfg.store).get(k);
        g.onsuccess = () => res(g.result || null);
        g.onerror = () => res(null);
      });
      if (!rec) return null;
      if (rec.expiresAt && Date.now() >= rec.expiresAt) { // soft-evict
        try { tx.objectStore(cfg.store).delete(k); } catch {}
        return null;
      }
      if (!rec.chunks || rec.chunks.length === 0) {
        const buf = typeof rec.value === "string" ? _strToU8(rec.value) : new Uint8Array(rec.value || []);
        return decodeValue(buf, rec);
      }
      // chunked → reassemble with a separate read-only txn
      const vals = [];
      await withTxn(async (t2) => {
        for (let i=0;i<rec.chunks.length;i++) {
          await new Promise((r) => {
            const g = t2.objectStore("chunks").get(rec.chunks[i]);
            g.onsuccess = () => { vals[i] = g.result ? (g.result.data || g.result) : new Uint8Array(); r(); };
            g.onerror = () => { vals[i] = new Uint8Array(); r(); };
          });
        }
      }, "readonly", ["chunks"]);
      const total = vals.reduce((n, u) => n + (u && u.byteLength || 0), 0);
      const joined = new Uint8Array(total);
      let off = 0; for (let i=0;i<vals.length;i++) { const u=vals[i]||new Uint8Array(); joined.set(u, off); off += u.byteLength; }
      return decodeValue(joined, rec);
    };

    await new Promise((resolve) => {
      const tx = d.transaction([cfg.store, "meta", "tags"], "readonly");
      let source;
      if (index === "ttl") {
        try { source = tx.objectStore(cfg.store).index("by_expiresAt"); } catch { source = tx.objectStore(cfg.store); }
      } else if (index === "tag") {
        try {
          const i = tx.objectStore("tags").index("by_tag");
          const rk = range != null ? IDBKeyRange.only(String(range)) : undefined;
          const rq = i.openCursor(rk, reverse ? "prev" : "next");
          let count = 0;
          rq.onsuccess = async (e) => {
            const c = e.target.result;
            if (c) {
              const key = c.value.key;
              const v = await doGet(key, tx);
              if (v != null) pushRow(key, v);
              count++;
              if (limit && count >= limit) { resolve(); return; }
              if (MONO() % 1 === 0 && MONO() - (tx.__sliceStart || (tx.__sliceStart = MONO())) > budget) {
                tx.__sliceStart = MONO();
                await onFlush();
              }
              c.continue();
            } else { resolve(); }
          };
          rq.onerror = () => resolve();
          return;
        } catch { /* fall through to prefix */ }
      } else {
        source = tx.objectStore(cfg.store);
      }

      let kr = undefined;
      if (prefix != null) kr = IDBKeyRange.bound(String(prefix), String(prefix) + "\uffff");
      const rq = (source && source.openCursor(kr, reverse ? "prev" : "next")) || null;
      let count = 0;
      if (!rq) { resolve(); return; }
      rq.onsuccess = async (e) => {
        const c = e.target.result;
        if (c) {
          const key = c.key;
          const v = await doGet(key, tx);
          if (v != null) pushRow(key, v);
          count++;
          if (limit && count >= limit) { resolve(); return; }
          // budgeted flush
          if (MONO() - (tx.__sliceStart || (tx.__sliceStart = MONO())) > budget) {
            tx.__sliceStart = MONO();
            await onFlush();
          }
          c.continue();
        } else { resolve(); }
      };
      rq.onerror = () => resolve();
    });

    await onFlush(); // final
  }

  async function sweep(now = Date.now()) {
    // Remove by ttl index when present; fall back to full scan.
    let removed = 0;
    const d = await _open();
    await new Promise((resolve) => {
      const tx = d.transaction(cfg.store, "readwrite");
      let source = tx.objectStore(cfg.store);
      try { if (source.indexNames.contains && source.indexNames.contains("by_expiresAt")) source = source.index("by_expiresAt"); } catch {}
      const rk = IDBKeyRange.upperBound(now);
      const rq = (source.openCursor && source.openCursor(rk)) || null;
      if (!rq) { resolve(); return; }
      rq.onsuccess = (e) => {
        const c = e.target.result;
        if (c) {
          const rec = c.value || {};
          if (rec.expiresAt && rec.expiresAt <= now) { c.delete(); removed++; }
          c.continue();
        } else resolve();
      };
      rq.onerror = () => resolve();
    });
    if (removed) _emit({ type: "sweep", removed });
    return removed;
  }

  async function close() {
    try { const d = await _open(); d.close(); } catch {}
    _db = null;
  }

  function available() { return HAS_IDB; }

  // Helpers for compaction/quota
  async function _progressiveCompaction() {
    // 1) remove expired
    try { await sweep(Date.now()); } catch {}
    // 2) prune tag rows without meta
    const d = await _open();
    await new Promise((resolve) => {
      const tx = d.transaction(["tags", "meta"], "readwrite");
      const rq = tx.objectStore("tags").openCursor();
      rq.onsuccess = (e) => {
        const c = e.target.result;
        if (c) {
          const key = c.value.key;
          const get = tx.objectStore("meta").getKey(key);
          get.onsuccess = () => { if (!get.result) try { c.delete(); } catch {} c.continue(); };
          get.onerror = () => { c.continue(); };
        } else resolve();
      };
      rq.onerror = () => resolve();
    });
    // 3) prune orphan chunks
    const inUse = new Set();
    await new Promise((resolve) => {
      const tx = d.transaction(cfg.store, "readonly");
      tx.objectStore(cfg.store).openCursor().onsuccess = (e) => {
        const c = e.target.result; if (!c) { resolve(); return; }
        const rec = c.value || {};
        if (rec && Array.isArray(rec.chunks)) rec.chunks.forEach((ck) => inUse.add(ck));
        c.continue();
      };
    });
    await new Promise((resolve) => {
      const tx = d.transaction("chunks", "readwrite");
      tx.objectStore("chunks").openCursor().onsuccess = (e) => {
        const c = e.target.result; if (!c) { resolve(); return; }
        if (!inUse.has(c.key)) try { c.delete(); } catch {}
        c.continue();
      };
    });
  }

  return {
    get, set, has, del, clear, mget, mset, scan, sweep,
    close, available,
    withTxn: (fn, mode = "readonly") => withTxn(fn, mode, [cfg.store, "meta", "tags", "chunks"])
  };
}

// ───────────────────────────────────────────────────────────────────────────────
// SSR/memory fallback for idbPersistence                                       // UPDATED:
// ───────────────────────────────────────────────────────────────────────────────
function _memoryPersistence(userOpts = {}) {
  if (!__warnedSSR && typeof console !== "undefined") { __warnedSSR = true; try { console.warn("[idb] IndexedDB not available – memory driver is active"); } catch {} }
  const m = new Map();
  const tags = new Map(); // tag -> Set(key)
  const expiries = new Map(); // key -> expiresAt
  function now() { return Date.now(); }
  return {
    async get(k){ const e = expiries.get(k); if (e && now() >= e) { await this.del(k); return null; } return m.has(k) ? m.get(k) : null; },
    async set(k,v,meta){ if (meta && meta.ttl>0) expiries.set(k, now()+ (meta.ttl|0)); if (meta && Array.isArray(meta.tags)) meta.tags.forEach(t=>{ if(!tags.has(t)) tags.set(t,new Set()); tags.get(t).add(k); }); m.set(k,v); },
    async has(k){ return m.has(k); },
    async del(k){ m.delete(k); expiries.delete(k); tags.forEach(set=>set.delete(k)); },
    async clear(prefix){ if (!prefix) { m.clear(); expiries.clear(); tags.clear(); return; } for (const k of Array.from(m.keys())) if (String(k).startsWith(prefix)) { m.delete(k); expiries.delete(k); tags.forEach(s=>s.delete(k)); } },
    async mget(keys){ return Promise.all(keys.map(k => this.get(k))); },
    async mset(entries){ for (const [k,v,meta] of entries) await this.set(k,v,meta); },
    async scan({ prefix, onChunk } = {}){ const rows = []; for (const [k,v] of m) if (!prefix || String(k).startsWith(prefix)) rows.push({key:k, value:v}); if (typeof onChunk === "function") onChunk(rows); },
    async sweep(nowTs){ let r=0; for (const [k,e] of expiries) if ((nowTs||now()) >= e) { await this.del(k); r++; } return r; },
    async close(){}, available(){ return false; }, withTxn(fn){ return Promise.resolve(fn(null)); }
  };
}

// ───────────────────────────────────────────────────────────────────────────────
// Maintenance & introspection helpers (free functions)                          // UPDATED:
// ───────────────────────────────────────────────────────────────────────────────

/** Estimate usage/quota for the origin (best‑effort). */
export async function estimateIDBUsage(/*dbName*/) {
  try {
    if (navigator && navigator.storage && typeof navigator.storage.estimate === "function") {
      const { usage, quota } = await navigator.storage.estimate();
      return { usage: usage | 0 || 0, quota };
    }
  } catch {}
  return { usage: 0, quota: undefined };
}

/** Compact: prune orphan chunks + stale tag rows. */
export async function compactIDB(dbName = "rawnode-reactive-cache", opts = {}) {
  if (!HAS_IDB) return { freed: 0 };
  const freed = { bytes: 0 };
  await _withDb(dbName, async (db) => {
    // collect in-use chunks
    const inUse = new Set();
    await _scanStore(db, "kv", (rec) => { if (rec && Array.isArray(rec.chunks)) rec.chunks.forEach((ck) => inUse.add(ck)); }, opts);
    // delete orphans
    await _mutateStore(db, "chunks", "readwrite", (s, budget) => s.openCursor().onsuccess = function (e) {
      const c = e.target.result; if (!c) return;
      if (!inUse.has(c.key)) { try { freed.bytes += (c.value && c.value.data && c.value.data.byteLength) || 0; c.delete(); } catch {} }
      c.continue();
    });
    // prune tags with no meta
    await _mutateStores(db, ["tags", "meta"], "readwrite", (t) => {
      const ti = t.objectStore("tags"); const mi = t.objectStore("meta");
      ti.openCursor().onsuccess = function (e) {
        const c = e.target.result; if (!c) return;
        const key = c.value && c.value.key;
        const g = mi.getKey(key);
        g.onsuccess = () => { if (!g.result) try { c.delete(); } catch {} c.continue(); };
        g.onerror = () => c.continue();
      };
    });
  });
  return { freed: freed.bytes | 0 };
}

/** Remove expired records cooperatively. */
export async function sweepExpired(dbName = "rawnode-reactive-cache", opts = {}) {
  if (!HAS_IDB) return { removed: 0 };
  let removed = 0;
  const now = opts && opts.now ? opts.now : Date.now();
  await _withDb(dbName, async (db) => {
    const run = (s) => {
      let source = s;
      try { if (s.indexNames && s.indexNames.contains("by_expiresAt")) source = s.index("by_expiresAt"); } catch {}
      const rq = source.openCursor(IDBKeyRange.upperBound(now));
      rq.onsuccess = function (e) {
        const c = e.target.result; if (!c) return;
        const rec = c.value || {};
        if (rec.expiresAt && rec.expiresAt <= now) { try { c.delete(); removed++; } catch {} }
        c.continue();
      };
    };
    await _mutateStore(db, "kv", "readwrite", (s) => run(s));
  });
  return { removed };
}

/** List keys by store/prefix. */
export async function listIDBKeys(dbName = "rawnode-reactive-cache", opts = {}) {
  if (!HAS_IDB) return [];
  const { store = "kv", prefix = "", limit = Infinity } = opts || {};
  const keys = [];
  await _withDb(dbName, async (db) => {
    await _scanStore(db, store, (rec, key) => {
      if (!prefix || String(key).startsWith(prefix)) keys.push(String(key));
      return keys.length < limit;
    }, { budgetMs: (opts && opts.budgetMs) || __SCHED.sliceMs });
  });
  return keys;
}

/** Export a JSON snapshot (decoded values) filtered by prefix and size budget. */
export async function exportIDBSnapshot(dbName = "rawnode-reactive-cache", opts = {}) {
  const limitBytes = Math.max(0, (opts && opts.limitBytes) | 0 || Infinity);
  const prefix = (opts && opts.prefix) || "";
  const rows = [];
  let size = 0;
  if (!HAS_IDB) return JSON.stringify(rows);
  await _withDb(dbName, async (db) => {
    const d = { mode: __SCHED.mode, sliceMs: __SCHED.sliceMs };
    const s = db.transaction(["kv", "chunks"], "readonly").objectStore("kv");
    await new Promise((resolve) => {
      const rq = s.openCursor(prefix ? IDBKeyRange.bound(prefix, prefix + "\uffff") : null);
      rq.onsuccess = async (e) => {
        const c = e.target.result; if (!c) { resolve(); return; }
        const rec = c.value || {};
        if (rec.expiresAt && Date.now() >= rec.expiresAt) { c.continue(); return; }
        let val = null;
        try {
          if (!rec.chunks || rec.chunks.length === 0) {
            const buf = typeof rec.value === "string" ? _strToU8(rec.value) : new Uint8Array(rec.value || []);
            val = await (async () => {
              try { return await (async () => DEFAULT_CODEC.deserialize(_u8ToStr(buf)))(); } catch { return await (async () => decodeValue(buf, rec))(); }
            })();
          } else {
            const vals = [];
            await _mutateStore(db, "chunks", "readonly", (cs) => {
              let i = 0;
              const cq = cs.openCursor();
              // We’ll just read individually to stay small
            });
            // simpler: read chunks one by one
            for (let i=0;i<rec.chunks.length;i++) {
              const ab = await new Promise((res) => {
                const tx = db.transaction("chunks", "readonly"); const g = tx.objectStore("chunks").get(rec.chunks[i]);
                g.onsuccess = () => res(g.result ? (g.result.data || g.result) : new ArrayBuffer(0));
                g.onerror = () => res(new ArrayBuffer(0));
              });
              vals.push(new Uint8Array(ab));
            }
            const total = vals.reduce((n,u)=>n + (u && u.byteLength || 0),0);
            const joined = new Uint8Array(total); let off=0; for (const u of vals) { joined.set(u,off); off+=u.byteLength; }
            val = await decodeValue(joined, rec);
          }
        } catch { /* skip row on decode error */ }
        const entry = { key: c.key, value: val };
        const inc = JSON.stringify(entry).length;
        if (size + inc <= limitBytes) { rows.push(entry); size += inc; }
        c.continue();
      };
      rq.onerror = () => resolve();
    });
  });
  return JSON.stringify(rows);
}

/** Import a snapshot previously produced by exportIDBSnapshot(). */
export async function importIDBSnapshot(dbName, payload, opts = {}) {
  if (!HAS_IDB) return;
  let rows = [];
  try { rows = JSON.parse(String(payload)) || []; } catch { rows = []; }
  const driver = idbPersistence({ dbName, scheduler: { mode: __SCHED.mode, sliceMs: __SCHED.sliceMs } });
  await driver.mset(rows.map(({ key, value }) => [key, value]));
}

/** Cross‑tab broadcast subscription (best‑effort). */
export function onIDBBroadcast(dbName, handler) {
  if (!HAS_BC) return () => {};
  const bc = new BroadcastChannel("rnr-idb");
  const h = (m) => { if (m && m.db === dbName) try { handler(m); } catch {} };
  bc.addEventListener("message", h);
  return () => { try { bc.removeEventListener("message", h); bc.close(); } catch {} };
}

// ───────────────────────────────────────────────────────────────────────────────
// Internal DB helpers used by maintenance fns                                  // UPDATED:
// ───────────────────────────────────────────────────────────────────────────────
async function _withDb(dbName, fn) {
  const db = await new Promise((resolve, reject) => {
    let req = null;
    try { req = indexedDB.open(dbName); } catch (e) { reject(e); return; }
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  try {
    await fn(db);
  } finally {
    try { db.close(); } catch {}
  }
}
async function _scanStore(db, store, onRow, opts = {}) {
  await new Promise((resolve) => {
    const tx = db.transaction(store, "readonly");
    const s = tx.objectStore(store);
    const rq = s.openCursor();
    rq.onsuccess = async (e) => {
      const c = e.target.result; if (!c) { resolve(); return; }
      const cont = onRow(c.value, c.key);
      if (cont === false) { resolve(); return; }
      c.continue();
    };
    rq.onerror = () => resolve();
  });
}
async function _mutateStore(db, store, mode, body) {
  await new Promise((resolve) => {
    const tx = db.transaction(store, mode);
    const s = tx.objectStore(store);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
    try { body(s, __SCHED.sliceMs); } catch { resolve(); }
  });
}
async function _mutateStores(db, stores, mode, body) {
  await new Promise((resolve) => {
    const tx = db.transaction(stores, mode);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
    try { body(tx); } catch { resolve(); }
  });
}


// ───────────────────────────────────────────────────────────────────────────────
// Test utilities (pure, Node-friendly)                                         // UPDATED:
// ───────────────────────────────────────────────────────────────────────────────
/** @private — exposed for tests only */
export const __test = { adler32 };

```

2. create-cache.js: resources/assets/js/reactive/libs/create-cache.js

```js
  /* eslint-env es2020, browser, node */
/**
 * //resources/assets/js/reactive/libs/create-cache.js
 * -----------------------------------------------------------------------------
 * RawNode-Reactive cache factory
 *
 * UPDATED: v2 – non‑blocking + SWR + persistence + cross‑tab + plugins +
 * dedupe + resource wrapper + offline‑safe optimistic mutation.
 */

import { signal, computed, batch } from "./reactivity.js"; // fine‑grained signals

// FIX: This must import from reactive-map.js, NOT persistence-idb.js
import { createReactiveMap, resource as rxResource } from "./reactive-map.js"; 

import { createOfflineQueue } from "./offline-queue.js"; // ALO/backoff, sliced drain, persistence

/** @typedef {'microtask'|'raf'|'idle'} ScheduleMode */
/** @template T @typedef {(() => T) & { set(next: T | ((prev: T) => T)): void }} Signal */

/**
 * @template K
 * @typedef {K extends Array<any> ? K : K extends object ? K : (string|number|boolean|symbol|null|undefined)} Key
 */

/**
 * @typedef {Object} CacheOptions
 * @property {(a:any,b:any)=>boolean} [keyEq]
 * @property {(key:any)=>string} [hash]
 * @property {number} [ttl]                 // ms, default 0
 * @property {number} [swr]                 // ms, serve stale & revalidate
 * @property {boolean} [staleOnFocus]       // default true
 * @property {boolean} [staleOnReconnect]   // default true
 * @property {number} [dedupeInterval]      // ms, default 200
 * @property {{ mode?:ScheduleMode, sliceMs?:number }} [schedule]
 * @property {boolean} [persist]            // default false
 * @property {string}  [persistKey]         // logical namespace for persistence + cross-tab
 * @property {boolean} [broadcast]          // default false (BroadcastChannel/localStorage events)
 * @property {number}  [maxSize]            // LRU capacity; default 1000
 * @property {number}  [maxBytes]           // soft memory budget (estimated)
 * @property {boolean} [evictOnInit]        // prune expired on boot; default true
 * @property {{ queue?: boolean, retry?: { backoff?:'backoff'|'fixed', baseMs?:number, maxMs?:number } }} [offline]
 * @property {Array<CachePlugin>} [plugins]
 * @property {(err:any, ctx:any)=>void} [onError]
 *
 * // Backwards‑compat (keep legacy names):
 * @property {number} [max]                 // legacy -> maxSize
 * @property {boolean} [persistent]         // legacy -> persist
 * @property {string}  [namespace]          // legacy -> persistKey
 * @property {ScheduleMode} [scheduleMode]  // legacy -> schedule.mode
 */

/**
 * @typedef {Object} CachePlugin
 * @property {string} name
 * @property {(ctx:any)=>void} [onInit]
 * @property {(ctx:any)=>void} [onFetchStart]
 * @property {(ctx:any)=>void} [onFetchEnd]
 * @property {(ctx:any)=>void} [onHit]
 * @property {(ctx:any)=>void} [onMiss]
 * @property {(ctx:any)=>void} [onSet]
 * @property {(ctx:any)=>void} [onEvict]
 * @property {(ctx:any)=>void} [onPersistRead]
 * @property {(ctx:any)=>void} [onPersistWrite]
 * @property {(error:any, ctx:any)=>void} [onError]
 */

// ──────────────────────────────────────────────────────────────────────────────
// Small env guards
// ──────────────────────────────────────────────────────────────────────────────
const G = typeof globalThis !== "undefined" ? globalThis : typeof window !== "undefined" ? window : {};
const HAS_BC = typeof G.BroadcastChannel === "function";
const HAS_LS = typeof G.localStorage !== "undefined" && !!G.localStorage;

// ──────────────────────────────────────────────────────────────────────────────
// Helpers (local, zero-dep)
// ──────────────────────────────────────────────────────────────────────────────
function clamp(n, lo, hi) {
    return n < lo ? lo : n > hi ? hi : n;
}
function isFn(v) {
    return typeof v === "function";
}
function nowMs() {
    return G.performance && typeof G.performance.now === "function" ? G.performance.now() : Date.now();
}

/** Stable, deterministic, order-aware serialization that tolerates cycles. */
function stableStringify(value) {
    const seen = new WeakMap();
    let id = 1;
    function helper(v) {
        const t = typeof v;
        if (v === null || t === "number" || t === "boolean") return JSON.stringify(v);
        if (t === "string") return `"${v}"`;
        if (t === "bigint") return `"${v.toString()}n"`;
        if (t === "symbol") return `{"$sym":"${String(v.description || "")}"}`;
        if (t === "function") return `{"$fn":"${v.name || "fn"}"}`;
        if (Array.isArray(v)) return `[${v.map(helper).join(",")}]`;
        if (t === "object") {
            if (seen.has(v)) return `{"$ref":${seen.get(v)}}`;
            seen.set(v, id++);
            const keys = Object.keys(v).sort();
            const body = keys.map((k) => `"${k}":${helper(v[k])}`).join(",");
            return `{${body}}`;
        }
        try {
            return JSON.stringify(String(v));
        } catch {
            return `"${String(v)}"`;
        }
    }
    return helper(value);
}
/** Default hash: primitives tagged, arrays/objects via stable stringify. */
function defaultHash(key) {
    const t = typeof key;
    if (key == null) return `${t}:null`;
    if (t === "string") return `s:${key}`;
    if (t === "number") return `n:${key}`;
    if (t === "boolean") return `b:${key ? 1 : 0}`;
    if (t === "bigint") return `g:${key.toString()}`;
    if (t === "symbol") return `y:${String(key.description || "")}`;
    if (Array.isArray(key)) return `a:${stableStringify(key)}`;
    if (t === "object") return `o:${stableStringify(key)}`;
    return `${t}:${String(key)}`;
}
/** Default keyEq: arrays shallow-equal else referential/primitive equality. */
function defaultKeyEq(a, b) {
    if (Array.isArray(a) && Array.isArray(b)) {
        if (a.length !== b.length) return false;
        for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
        return true;
    }
    return a === b;
}
/** Byte estimator (safe; no structured-clone) */
function sizeOf(obj) {
    try {
        if (typeof obj === "string") return obj.length;
        if (obj && typeof obj.byteLength === "number") return obj.byteLength;
        return JSON.stringify(obj).length;
    } catch {
        return 0;
    }
}
/** Glob '*' → fast RegExp */
function globToRe(glob) {
    const s = String(glob)
        .replace(/[.+^${}()|[\]\\]/g, "\\$&")
        .replace(/\*/g, ".*?");
    return new RegExp("^" + s + "$");
}
/** Tiny plugin bus (never throws) */
function createPluginBus(list) {
    const plugs = Array.isArray(list) ? list.slice() : [];
    return {
        use(p) {
            if (p && typeof p === "object") plugs.push(p);
            return () => {
                const i = plugs.indexOf(p);
                if (i >= 0) plugs.splice(i, 1);
            };
        },
        call(name, ...args) {
            for (let i = 0; i < plugs.length; i++) {
                const fn = plugs[i] && plugs[i][name];
                if (typeof fn === "function") {
                    try {
                        const r = fn(...args);
                        if (r === false) return false;
                    } catch {}
                }
            }
            return true;
        },
    };
}

// ──────────────────────────────────────────────────────────────────────────────
// Factory
// ──────────────────────────────────────────────────────────────────────────────

/**
 * Create an advanced cache.
 * @param {CacheOptions} [opts]
 */
export function createCache(opts = {}) {
    // UPDATED: normalize options (preserve legacy names)
    const _opts = Object.assign({}, opts);
    if (_opts.max != null && _opts.maxSize == null) _opts.maxSize = _opts.max; // legacy
    if (_opts.persistent != null && _opts.persist == null) _opts.persist = _opts.persistent; // legacy
    if (_opts.namespace && !_opts.persistKey) _opts.persistKey = _opts.namespace; // legacy
    if (_opts.scheduleMode && (!_opts.schedule || !_opts.schedule.mode)) {
        _opts.schedule = Object.assign({}, _opts.schedule || {}, { mode: _opts.scheduleMode }); // legacy
    }

    const policy = {
        keyEq: _opts.keyEq || defaultKeyEq,
        hash: _opts.hash || defaultHash,
        ttl: _opts.ttl | 0 || 0,
        swr: _opts.swr | 0 || 0,
        staleOnFocus: _opts.staleOnFocus !== false,
        staleOnReconnect: _opts.staleOnReconnect !== false,
        dedupeInterval: _opts.dedupeInterval | 0 || 200,
        schedule: {
            mode: (_opts.schedule && _opts.schedule.mode) || "microtask",
            sliceMs: clamp((_opts.schedule && _opts.schedule.sliceMs) | 0 || 7, 3, 50),
        },
        persist: !!_opts.persist,
        persistKey: _opts.persistKey || "rnr-cache",
        broadcast: !!_opts.broadcast,
        maxSize: _opts.maxSize | 0 || 1000,
        maxBytes: Number.isFinite(_opts.maxBytes) ? _opts.maxBytes | 0 : Infinity,
        evictOnInit: _opts.evictOnInit !== false,
        offline: _opts.offline || { queue: false },
        plugins: Array.isArray(_opts.plugins) ? _opts.plugins.slice() : [],
        onError: isFn(_opts.onError)
            ? _opts.onError
            : (e) => {
                  try {
                      console.error("[cache]", e);
                  } catch {}
              },
    };

    // Effective policy signals (live view for devtools/overlays)
    const policySig = signal({
        ttl: policy.ttl,
        swr: policy.swr,
        dedupeInterval: policy.dedupeInterval,
        schedule: { mode: policy.schedule.mode, sliceMs: policy.schedule.sliceMs },
        maxSize: policy.maxSize,
        maxBytes: policy.maxBytes,
        persist: policy.persist,
        broadcast: policy.broadcast,
    });

    // Plugins
    const bus = createPluginBus(policy.plugins);
    bus.call("onInit", { policy: Object.assign({}, policy) });

    // Underlying ReactiveMap: does TTL/SWR/LRU/persist/x‑tab non‑blocking
    const rx = createReactiveMap([], {
        capacity: policy.maxSize,
        ttl: policy.ttl,
        swr: policy.swr,
        scheduler: { mode: policy.schedule.mode, sliceMs: policy.schedule.sliceMs, priority: "normal" },
        keyEq: policy.keyEq,
        hash: policy.hash,
        persist: policy.persist ? { driver: HAS_BC ? "idb" : "localStorage", key: policy.persistKey, throttleMs: 240 } : false,
        crossTab: policy.broadcast,
        metrics: true,
        onError: (e, ctx) => {
            policy.onError(e, ctx || {});
            bus.call("onError", e, ctx || {});
        },
    }); // See reactive-map features.

    // Stats (reactive)
    const hits = signal(0);
    const misses = signal(0);
    const evictions = signal(0);
    const expirations = signal(0);
    const revalidations = signal(0);
    const sets = signal(0);
    const updates = signal(0);
    const inflight = signal(0);
    const bytes = signal(0);
    const persistReads = signal(0);
    const persistWrites = signal(0);

    // Meta per key (hashed): refreshedAt/expiresAt/staleUntil/size/tags
    /** @type {Map<string,{ ts:number, ttl:number, swr:number, expiresAt:number, staleUntil:number, sizeBytes:number, tags?:string[] }>} */
    const meta = new Map();

    // Dedupe window for prefetch/refresh
    /** @type {Map<string,{ p:Promise<any>, at:number, ac:AbortController | null }>} */
    const dedupe = new Map();

    // Offline queue for optimistic writes (optional)
    const oq =
        policy.offline && policy.offline.queue
            ? createOfflineQueue({
                  namespace: "rnr-cache:" + policy.persistKey,
                  storage: policy.persist ? "indexeddb" : "memory",
                  mode: policy.schedule.mode,
                  sliceMs: policy.schedule.sliceMs,
              })
            : null; // feature present; guarded for SSR.

    // ---- ReactiveMap event taps → stats/meta/bytes
    rx.on("set", ({ key, value }) => {
        sets.set(sets() + 1);
        bus.call("onSet", { key });
        const h = policy.hash(key);
        const sz = sizeOf(value);
        const ttl = policy.ttl | 0;
        const swr = policy.swr | 0;
        const ts = Date.now();
        meta.set(h, { ts, ttl, swr, expiresAt: ttl > 0 ? ts + ttl : 0, staleUntil: swr > 0 ? ts + ttl + swr : 0, sizeBytes: sz });
        bytes.set(Math.max(0, bytes() - (meta.get(h)?.sizeBytes || 0) + sz));
        // Soft bytes cap eviction (oldest first)
        if (Number.isFinite(policy.maxBytes) && bytes() > policy.maxBytes) evictByBytes();
    });
    rx.on("update", ({ key, value }) => {
        updates.set(updates() + 1);
        const h = policy.hash(key);
        const prev = meta.get(h);
        const sz = sizeOf(value);
        const ts = Date.now();
        meta.set(h, { ts, ttl: prev ? prev.ttl : policy.ttl, swr: prev ? prev.swr : policy.swr, expiresAt: prev && prev.ttl ? ts + prev.ttl : 0, staleUntil: prev && prev.swr ? ts + (prev.ttl | 0) + (prev.swr | 0) : 0, sizeBytes: sz });
        bytes.set(Math.max(0, bytes() - (prev?.sizeBytes || 0) + sz));
        if (Number.isFinite(policy.maxBytes) && bytes() > policy.maxBytes) evictByBytes();
    });
    rx.on("delete", ({ key, prev }) => {
        const h = policy.hash(key);
        const m = meta.get(h);
        if (m) {
            bytes.set(Math.max(0, bytes() - (m.sizeBytes | 0)));
            meta.delete(h);
        }
        evictions.set(evictions() + 1);
        bus.call("onEvict", { key, prev });
    });
    rx.on("miss", ({ key }) => {
        misses.set(misses() + 1);
        bus.call("onMiss", { key });
    });
    rx.on("revalidate", ({ key }) => {
        revalidations.set(revalidations() + 1);
    });
    rx.on("expire", ({ key }) => {
        expirations.set(expirations() + 1);
    });

    // Persistence hooks (best effort snapshots around rx.persist)
    if (policy.persist) {
        // We don't get explicit notifications from rx; infer via toJSON/fromJSON boundaries.
        try {
            persistWrites.set(persistWrites() + 0);
        } catch {}
    }

    // Evict-on-init (expired first), sliced
    if (policy.evictOnInit) {
        clear("expired");
    }

    // Focus/online triggers (SWR-friendly): invalidate to nudge fetchers
    if (typeof addEventListener === "function") {
        if (policy.staleOnFocus) {
            addEventListener("visibilitychange", () => {
                if (document.visibilityState === "visible") rx.invalidate(() => true);
            });
            addEventListener("focus", () => rx.invalidate(() => true));
        }
        if (policy.staleOnReconnect) {
            addEventListener("online", () => rx.invalidate(() => true));
        }
    }

    // ───────────────────────────────────────────────────────────────────────────
    // Core operations
    // ───────────────────────────────────────────────────────────────────────────

    /** LRU-safe: bump recency and apply TTL/SWR – delegated to rx.get(). */
    function get(key, _opts) {
        const v = rx.get(key);
        if (v !== undefined) {
            hits.set(hits() + 1);
            bus.call("onHit", { key, value: v });
            return v;
        }
        // If expired and SWR>0, rx.get() already queued revalidate and returned undefined.
        return undefined;
    }

    /** Peek without LRU touch: read per-key signal value. */
    function peek(key) {
        return rx.select(key)();
    }

    /** Upsert with optional meta { tags } – resets timers. */
    function set(key, value, metaOpt = {}) {
        const ttl = metaOpt && metaOpt.ttl != null ? metaOpt.ttl | 0 : policy.ttl;
        const tags = metaOpt && Array.isArray(metaOpt.tags) ? metaOpt.tags : undefined;
        rx.set(key, value, { ttl, tags });
        return api;
    }

    /** Optimistic mutation with optional remote effect + conflict policy. */
    async function mutate(key, updater, metaOpt = {}) {
        const prev = peek(key);
        const optimistic = isFn(updater) ? updater(prev) : updater;
        set(key, optimistic, metaOpt);

        const remote = metaOpt && isFn(metaOpt.remote) ? metaOpt.remote : null;
        if (!remote) return optimistic;

        const policyKind = (metaOpt && metaOpt.conflict) || "server-wins";
        const applyServer = (serverVal) => {
            if (policyKind === "client-wins") return; // keep optimistic
            if (policyKind === "merge" && isFn(metaOpt.merge)) {
                try {
                    set(key, metaOpt.merge(prev, optimistic, serverVal), metaOpt);
                    return;
                } catch {}
            }
            set(key, serverVal, metaOpt);
        };

        // Dispatch immediately or queue if offline/backpressure
        const run = async () => {
            try {
                const sv = await remote(optimistic, prev);
                applyServer(sv);
                return { ok: true, value: sv };
            } catch (e) {
                if (metaOpt.rollbackOnError !== false) set(key, prev, metaOpt);
                policy.onError(e, { phase: "mutate" });
                bus.call("onError", e, { phase: "mutate", key });
                return { ok: false, error: e };
            }
        };

        if (oq && policy.offline.queue === true) {
            // enqueue as custom job
            await oq.enqueue({
                kind: "custom",
                payload: { type: "cache:mutate", key, optimistic, prev },
                meta: {
                    priority: "normal",
                    dedupeKey: JSON.stringify(["mut", policy.hash(key)]),
                    backoff: { baseMs: clamp((policy.offline.retry && policy.offline.retry.baseMs) | 0 || 500, 100, 5000), factor: 2, jitter: [50, 200] },
                },
            });
            // Execute side‑car now as well; if offline, oq dispatcher will retry later
            return run();
        }
        return run();
    }

    /** Invalidate by key | tag | predicate; returns count. */
    function invalidate(arg) {
        return rx.invalidate(arg);
    }

    /**
     * Prefetch/Revalidate with dedupe window. If `fetcher` not provided, will
     * reuse a previously bound fetcher or throw if none known.
     * @param {any} key
     * @param {(signal?:AbortSignal)=>Promise<any>} [fetcher]
     * @param {{ ttl?:number, reason?:string }} [opts]
     */
    function prefetch(key, fetcher, opts) {
        const h = policy.hash(key);
        const t0 = Date.now();
        const existing = dedupe.get(h);
        if (existing && t0 - existing.at < policy.dedupeInterval) return existing.p;

        const ac = new (typeof AbortController !== "undefined"
            ? AbortController
            : function () {
                  this.abort = function () {};
                  this.signal = {};
              })();
        inflight.set(inflight() + 1);
        bus.call("onFetchStart", { key, reason: (opts && opts.reason) || "prefetch" });

        // Wire SWR background via reactive-map too (bind if provided)
        const unbind = fetcher ? rx.bindFetcher(key, (s) => fetcher(s)) : null; // background SWR path

        const run = (fetcher || (() => Promise.reject(new Error("no_fetcher"))))(ac.signal)
            .then((val) => {
                const ttl = opts && opts.ttl != null ? opts.ttl | 0 : policy.ttl;
                rx.set(key, val, { ttl });
                return val;
            })
            .finally(() => {
                inflight.set(Math.max(0, inflight() - 1));
                bus.call("onFetchEnd", { key, durationMs: Date.now() - t0 });
                dedupe.delete(h);
                if (unbind)
                    try {
                        unbind();
                    } catch {}
            });
        dedupe.set(h, { p: run, at: t0, ac });
        return run;
    }

    /** Resource handle (SWR) with Suspense-style read() and controls. */
    function makeResource(fetcher, cfg = {}) {
        const key = cfg.key;
        const ttl = cfg.ttl | 0 || policy.ttl;
        const swr = cfg.swr | 0 || policy.swr;

        // Delegate storage to shared rx; add SWR fetch binding
        const data = rx.select(key);
        const error = signal(null);
        const status = signal("idle"); // 'idle'|'loading'|'success'|'error'|'refreshing'
        const refreshedAt = signal(0);
        const expiresAt = signal(0);
        const isStale = computed(() => {
            const ra = refreshedAt();
            if (!ra) return false;
            return ttl > 0 && Date.now() > ra + ttl;
        });

        let p = null;
        let ac = null;

        function setMetaAfterSet() {
            const h = policy.hash(key);
            const m = meta.get(h);
            if (m) {
                refreshedAt.set(m.ts);
                expiresAt.set(m.expiresAt | 0);
            }
        }

        async function run(reason) {
            if (p) return p;
            ac = new (typeof AbortController !== "undefined"
                ? AbortController
                : function () {
                      this.abort = function () {};
                      this.signal = {};
                  })();
            const first = data() === undefined;
            status.set(first ? "loading" : "refreshing");
            bus.call("onFetchStart", { key, reason: reason || (first ? "first" : "refresh") });
            inflight.set(inflight() + 1);
            const t0 = Date.now();
            p = fetcher(ac.signal)
                .then((v) => {
                    rx.set(key, v, { ttl });
                    error.set(null);
                    status.set("success");
                    setMetaAfterSet();
                    return v;
                })
                .catch((e) => {
                    error.set(e);
                    status.set("error");
                    policy.onError(e, { phase: "resource" });
                    bus.call("onError", e, { phase: "resource", key });
                    throw e;
                })
                .finally(() => {
                    inflight.set(Math.max(0, inflight() - 1));
                    bus.call("onFetchEnd", { key, durationMs: Date.now() - t0 });
                    p = null;
                    ac = null;
                });
            return p;
        }

        // SWR: bind fetcher so rx can revalidate in background when stale
        rx.bindFetcher(key, (s) => fetcher(s)); // revalidate events come from rx

        // Keep meta signals in sync whenever this key is set/updated
        rx.on("set", ({ key: k }) => {
            if (policy.keyEq(k, key)) setMetaAfterSet();
        });
        rx.on("update", ({ key: k }) => {
            if (policy.keyEq(k, key)) setMetaAfterSet();
        });

        function read() {
            const v = data();
            if (v === undefined) {
                // throw a promise for Suspense-style consumption
                const pr = run("read");
                throw pr;
            }
            const st = status();
            if (st === "error") throw error();
            return v;
        }
        function refresh(reason) {
            return run(reason || "manual");
        }
        function cancel() {
            try {
                ac && ac.abort();
            } catch {}
        }
        async function mutateRes(patch, mopts) {
            return mutate(key, patch, mopts);
        }
        function subscribe(cb) {
            if (!isFn(cb)) return () => {};
            let last = { data: data(), error: error(), status: status() };
            const unsub1 = rx.on("set", ({ key: k }) => {
                if (policy.keyEq(k, key)) {
                    const cur = { data: data(), error: error(), status: status() };
                    if (cur.data !== last.data || cur.error !== last.error || cur.status !== last.status) {
                        last = cur;
                        try {
                            cb(cur);
                        } catch {}
                    }
                }
            });
            const unsub2 = rx.on("update", ({ key: k }) => {
                if (policy.keyEq(k, key))
                    try {
                        cb({ data: data(), error: error(), status: status() });
                    } catch {}
            });
            const unsub3 = rx.on("delete", ({ key: k }) => {
                if (policy.keyEq(k, key))
                    try {
                        cb({ data: undefined, status: "idle" });
                    } catch {}
            });
            return () => {
                try {
                    unsub1();
                    unsub2();
                    unsub3();
                } catch {}
            };
        }

        return { data, error, status, refreshedAt, expiresAt, isStale, read, refresh, cancel, mutate: mutateRes, subscribe };
    }

    /** Subscribe to changes by exact key, glob pattern, or predicate. */
    function subscribe(pattern, cb) {
        const match = (k, v) => (typeof pattern === "function" ? !!pattern(k, v) : typeof pattern === "string" ? globToRe(pattern).test(String(k)) : policy.keyEq(k, pattern));

        const offs = [
            rx.on("set", ({ key, value }) => {
                if (match(key, value))
                    try {
                        cb({ type: "set", key, value });
                    } catch {}
            }),
            rx.on("update", ({ key, value }) => {
                if (match(key, value))
                    try {
                        cb({ type: "update", key, value });
                    } catch {}
            }),
            rx.on("delete", ({ key, prev }) => {
                if (match(key, prev))
                    try {
                        cb({ type: "delete", key, prev });
                    } catch {}
            }),
            rx.on("revalidate", ({ key, reason }) => {
                if (match(key, rx.get(key)))
                    try {
                        cb({ type: "revalidate", key, reason });
                    } catch {}
            }),
            rx.on("miss", ({ key }) => {
                if (match(key))
                    try {
                        cb({ type: "miss", key });
                    } catch {}
            }),
        ];
        return () => {
            offs.forEach((off) => {
                try {
                    off();
                } catch {}
            });
        };
    }

    /** Iterable (signal) of keys; alias kept simple. */
    function keys() {
        return rx.keys();
    }
    /** Reactive size signal (pass-through from rx). */
    const size = rx.size();

    /** Clear variants: 'all'|'expired'|'stale'|'memory' (memory=all here). */
    function clear(kind = "all") {
        if (kind === "all" || kind === "memory") {
            rx.clear();
            meta.clear();
            bytes.set(0);
            return;
        }
        const t = Date.now();
        const ks = keys()();
        for (let i = 0; i < ks.length; i++) {
            const k = ks[i];
            const h = policy.hash(k);
            const m = meta.get(h);
            if (!m) continue;
            if (kind === "expired" && m.expiresAt && t > m.expiresAt) rx.delete(k);
            if (kind === "stale" && m.expiresAt && m.staleUntil && t > m.expiresAt && t <= m.staleUntil) rx.delete(k);
        }
    }

    /** SSR snapshot → compact JSON. */
    function serialize({ filter } = {}) {
        const snap = rx.toJSON(); // { version, entries:[primKey, value, meta] } :contentReference[oaicite:7]{index=7}
        if (isFn(filter)) {
            const kept = [];
            for (let i = 0; i < snap.entries.length; i++) {
                const e = snap.entries[i];
                if (filter(e[0], e[1], e[2])) kept.push(e);
            }
            return { v: snap.version, entries: kept };
        }
        return { v: snap.version, entries: snap.entries };
    }
    /** Hydrate from snapshot. */
    function hydrate(snap) {
        if (!snap || !Array.isArray(snap.entries)) return;
        rx.fromJSON({ version: snap.v, entries: snap.entries }, { sliced: true }); // sliced restore to avoid jank :contentReference[oaicite:8]{index=8}
    }

    /** Read-only policy+stats */
    const stats = {
        hits,
        misses,
        evictions,
        expirations,
        revalidations,
        inflight,
        bytes,
        persistReads,
        persistWrites,
        sets,
        updates,
    };
    const policyView = {
        value: policySig,
    };

    /** Soft bytes eviction (LRU first): consult rx.keys() order (oldest→newest). */
    function evictByBytes() {
        if (!Number.isFinite(policy.maxBytes)) return;
        const over = bytes() - policy.maxBytes;
        if (over <= 0) return;
        let freed = 0;
        const ks = keys()();
        // rx maintains recency; first key is oldest (LRU)  :contentReference[oaicite:9]{index=9}
        for (let i = 0; i < ks.length && freed < over; i++) {
            const k = ks[i];
            const h = policy.hash(k);
            const m = meta.get(h);
            rx.delete(k);
            freed += (m && m.sizeBytes) | 0;
        }
    }

    // Public facade
    const api = {
        // sync-ish ops
        get,
        peek,
        set,
        mutate,
        invalidate,
        prefetch,
        keys,
        size,
        clear,
        // SWR "resource" (signal handle)
        resource: makeResource,
        // subscribers/plugins
        subscribe,
        // SSR
        serialize,
        hydrate,
        // live views
        policy: policyView,
        stats,
        // legacy aliases (keep BC)
        del: (k) => rx.delete(k),
        value: get,
        info: () => ({ size: size(), keys: keys()() }),
        select: (k) => rx.select(k), // <--- ADD THIS LINE
    };

    return api;
}

/*──────────────────────────────────────────────────────────────────────────────*\
  Tiny IIFE/UMD attach (kept consistent with repo pattern)
\*──────────────────────────────────────────────────────────────────────────────*/
// (function attachGlobal(g, factory) {
//     if (!g) return;
//     const api = factory();
//     g.RawNodeReactiveCache = g.RawNodeReactiveCache || {};
//     if (!g.RawNodeReactiveCache.createCache) g.RawNodeReactiveCache.createCache = api.createCache;
// })(typeof globalThis !== "undefined" ? globalThis : typeof window !== "undefined" ? window : this, () => ({ createCache }));

export default createCache;
```

3. resource.js: resources/assets/js/reactive/libs/resource.js

```js
 "use strict";
// resources/assets/js/reactive/libs/resource.js

// UPDATED: use the effect shim to align with cooperative scheduler & plugins.
import { signal, computed, effect, batch, onCleanup } from "./effect-shim.js"; // :contentReference[oaicite:7]{index=7}
import { createCache } from "./create-cache.js"; // :contentReference[oaicite:8]{index=8}

/** @typedef {'microtask'|'raf'|'idle'} ScheduleMode */
/** @typedef {'idle'|'loading'|'ready'|'stale'|'error'|'refreshing'} ResourceStatus */

/** @template T @typedef {(() => T) & { set(next: T | ((prev: T) => T)): void }} Signal */

/**
 * @typedef {Object} ResourceOptions
 * @property {string|(()=>string)} [key]                      // UPDATED: stable key, function allowed
 * @property {ReturnType<typeof createCache>} [cache]         // UPDATED: custom cache (uses createCache by default)
 * @property {number} [ttl]                                   // ms
 * @property {boolean} [swr]                                  // enable stale-while-revalidate (true default)
 * @property {number} [dedupeWindow]                          // ms for coalescing identical inflight requests
 * @property {number} [gcMaxSize]                             // max entries in backing cache
 * @property {boolean} [revalidateOnFocus]                    // refetch on focus/visibility
 * @property {boolean} [revalidateOnReconnect]                // refetch on online
 * @property {boolean} [revalidateOnVisibility]               // refetch when tab visible
 * @property {any} [initialData]                              // seed (SSR/hydration)
 * @property {boolean|{driver?:'idb'|'localStorage', keyPrefix?:string}} [persist] // persistence hint (delegated to cache)
 * @property {{attempts?:number, backoff?:'exponential'|'jitter'|'fixed', baseDelayMs?:number, maxDelayMs?:number}} [retry]
 * @property {'low'|'normal'|'high'} [priority]               // scheduling lane for fan-out
 * @property {boolean} [suspense]                             // throw promise until ready on get()
 * @property {{ serialize?:(data:any)=>any, deserialize?:(raw:any)=>any }} [transform]
 * @property {any} [fetcherContext]                           // custom ctx forwarded to fetcher
 * @property {boolean} [abortable]                            // default true
 * @property {(data:any,meta:any)=>void} [onSuccess]
 * @property {(err:any,meta:any)=>void} [onError]
 * @property {(resOrErr:any,meta:any)=>void} [onSettled]
 * @property {{ mode?:ScheduleMode, sliceMs?:number }} [schedule] // UPDATED: cooperative fan-out policy
 */

/**
 * @callback Fetcher
 * @param {any} [params]
 * @param {{ signal: AbortSignal, ctx?: any }} [ctx]
 * @returns {any|Promise<any>}
 */

// UPDATED: globals & helpers (local shims; no leaks)
const G = typeof globalThis !== "undefined" ? globalThis : typeof window !== "undefined" ? window : {};
const HAS_RAF = typeof G.requestAnimationFrame === "function";
const HAS_IDLE = typeof G.requestIdleCallback === "function";
const now = () => (G.performance && typeof G.performance.now === "function" ? G.performance.now() : Date.now());

/** Cooperative slice once according to policy. */
function yieldOnce(mode /** @type {ScheduleMode} */) {
    if (mode === "raf" && HAS_RAF) return new Promise((r) => G.requestAnimationFrame(() => r()));
    if (mode === "idle" && HAS_IDLE) return new Promise((r) => G.requestIdleCallback(() => r(), { timeout: 50 }));
    return Promise.resolve(); // microtask
}

/** Small backoff helper */
function nextDelay(i, policy) {
    const base = policy.baseDelayMs | 0 || 250;
    const max = policy.maxDelayMs | 0 || 2000;
    const kind = policy.backoff || "exponential";
    let d = base;
    if (kind === "fixed") d = base;
    else if (kind === "jitter") d = Math.min(max, base * (1 + Math.random()));
    /* exponential */ else d = Math.min(max, base * Math.pow(2, Math.max(0, i - 1)));
    return d | 0;
}

/** Stable stringify for default keying. */
function stableStringify(value) {
    const seen = new WeakMap();
    let id = 1;
    const helper = (v) => {
        const t = typeof v;
        if (v === null || t === "number" || t === "boolean") return JSON.stringify(v);
        if (t === "string") return `"${v}"`;
        if (Array.isArray(v)) return `[${v.map(helper).join(",")}]`;
        if (t === "object") {
            if (seen.has(v)) return `{"$ref":${seen.get(v)}}`;
            seen.set(v, id++);
            const keys = Object.keys(v).sort();
            return `{${keys.map((k) => `"${k}":${helper(v[k])}`).join(",")}}`;
        }
        try {
            return JSON.stringify(String(v));
        } catch {
            return `"${String(v)}"`;
        }
    };
    return helper(value);
}

// UPDATED: module-level singleflight for dedupe across resources with same key
/** @type {Map<string,{p:Promise<any>, ac:AbortController, at:number}>} */
const SINGLEFLIGHT = new Map();

/** Global dev plugin bus (tiny; never throws). */
const _plugins = new Set();
/** Register/unregister a resource plugin. */
export function useResourcePlugin(p) {
    if (p && typeof p === "object") {
        _plugins.add(p);
        return () => _plugins.delete(p);
    }
    return () => {};
}
function _plug(name, payload) {
    _plugins.forEach((pl) => {
        try {
            typeof pl[name] === "function" && pl[name](payload);
        } catch {}
    });
}

/**
 * Create an SWR resource (feature-rich, non-blocking).
 * @param {Fetcher} fetcher
 * @param {ResourceOptions} [opts]
 */
export function resource(fetcher, opts = {}) {
    // UPDATED: shared cache instance (delegates TTL/SWR/LRU/persist/x-tab)
    const cache =
        opts.cache ||
        createCache({
            ttl: opts.ttl | 0 || 0,
            swr: opts.swr === false ? 0 : opts.ttl | 0 ? (opts.swr === true ? opts.ttl | 0 : opts.swr | 0 || 0) : 0,
            maxSize: opts.gcMaxSize | 0 || 1000,
            schedule: { mode: (opts.schedule && opts.schedule.mode) || "microtask", sliceMs: (opts.schedule && opts.schedule.sliceMs | 0) || 7 },
            persist: !!opts.persist,
            persistKey: opts.persist && typeof opts.persist === "object" && opts.persist.keyPrefix ? String(opts.persist.keyPrefix) : "rnr-cache",
            // focus/online triggers handled inside cache, we keep per-resource hooks optional
        }); // :contentReference[oaicite:9]{index=9}

    // UPDATED: policy for fan-out (default matches helpers stack)
    const POLICY = {
        mode: (opts.schedule && opts.schedule.mode) || "microtask",
        sliceMs: (opts.schedule && opts.schedule.sliceMs | 0) || 7,
    };

    // Key handling (function or static); legacy default from old resource.js
    const keyFn = typeof opts.key === "function" ? opts.key : opts.key != null ? () => String(opts.key) : (...args) => stableStringify(args.length ? args : "default");

    // Public signals
    const data = signal(opts.initialData !== undefined ? opts.initialData : undefined); // UPDATED: last good value
    const error = signal(null);
    const status = signal(/** @type {ResourceStatus} */ ("idle"));
    const isLoading = computed(() => status() === "loading" || status() === "refreshing");
    const updatedAt = signal(/** @type {number|null} */ (null));
    const fetching = computed(() => isLoading()); // alias
    const isStale = computed(() => {
        const t = updatedAt();
        const ttl = opts.ttl | 0 || 0;
        const swr = opts.swr === true ? ttl : opts.swr | 0 || 0;
        if (!t || ttl <= 0) return false;
        const n = Date.now();
        return n > t + ttl && (swr > 0 ? n <= t + ttl + swr : true);
    });

    // Legacy alias kept for BC
    const loading = isLoading; // UPDATED

    // Internal
    let _params = undefined;
    let _keyStr = keyFn(); // may depend on params through .load()
    let _disposed = false;
    /** @type {AbortController|null} */ let _ac = null;

    // Bridge to cache for storage & per-key signal
    // We keep our own stable signals and mirror from cache to avoid identity churn on key change.
    let _cacheUnsub = null;

    // UPDATED: internal helper to (re)bind this resource to a cache key
    function bindToKey(keyStr) {
        // remove previous subscriptions
        if (typeof _cacheUnsub === "function") {
            try {
                _cacheUnsub();
            } catch {}
            _cacheUnsub = null;
        }
        // subscribe via cache.resource to leverage its background SWR & meta
        const handle = cache.resource(
            // fetcher that we also use for singleflight/dedupe
            (signal) => fetcher(_params, { signal, ctx: opts.fetcherContext }),
            { key: keyStr, ttl: opts.ttl | 0, swr: opts.swr === false ? 0 : opts.swr === true ? opts.ttl | 0 : opts.swr | 0 || 0 }
        ); // :contentReference[oaicite:10]{index=10}

        // Mirror signals cheaply (fine-grained)
        const stop1 = effect(() => {
            const v = handle.data();
            if (v !== undefined) {
                batch(() => {
                    data.set(v);
                    error.set(null);
                    status.set(status() === "loading" ? "ready" : status() === "refreshing" ? "ready" : status());
                    updatedAt.set(Date.now());
                });
            }
        });
        const stop2 = effect(() => {
            const st = handle.status();
            // Map cache's 'success' to our 'ready' (naming alignment)
            const m = st === "success" ? "ready" : /** @type {ResourceStatus} */ (st);
            if (m !== status()) status.set(/** @type {ResourceStatus} */ (m));
        });
        // Keep stale meta in sync where possible
        const stop3 = effect(() => {
            const stale = handle.isStale && typeof handle.isStale === "function" ? !!handle.isStale() : !!isStale();
            if (stale && status() === "ready") {
                // The record is stale while serving; emit a synthetic 'stale' event
                enqueueEvent("stale", { key: keyStr });
            }
        });

        _cacheUnsub = () => {
            try {
                stop1();
                stop2();
                stop3();
            } catch {}
        };
        return handle;
    }

    let _handle = bindToKey(_keyStr);

    // UPDATED: fan-out/event queue (3 lanes, sliced)
    const QUEUES = [[], [], []]; // high, normal, low
    const lane = opts.priority === "high" ? 0 : opts.priority === "low" ? 2 : 1;
    let _scheduled = false;
    function enqueue(fn, prio = lane) {
        QUEUES[prio].push(fn);
        if (_scheduled === false) {
            _scheduled = true;
            queueMicrotask(flush);
        }
    }
    async function flush() {
        _scheduled = false;
        const budget = POLICY.sliceMs | 0 || 7;
        while (QUEUES[0].length + QUEUES[1].length + QUEUES[2].length > 0) {
            const start = now();
            // drain high (bounded to avoid long tasks)
            for (let i = 0; i < 200 && QUEUES[0].length; i++) {
                try {
                    QUEUES[0].shift()();
                } catch {}
            }
            // normal within budget
            while (QUEUES[1].length && now() - start < budget) {
                try {
                    QUEUES[1].shift()();
                } catch {}
            }
            // low only if time remains
            while (QUEUES[2].length && now() - start < budget) {
                try {
                    QUEUES[2].shift()();
                } catch {}
            }
            if (QUEUES[0].length + QUEUES[1].length + QUEUES[2].length > 0) await yieldOnce(POLICY.mode);
        }
    }

    // UPDATED: dev/event API (best-effort, never throws)
    const _events = new Map(); // name -> Set<fn>
    function on(name, handler) {
        if (!_events.has(name)) _events.set(name, new Set());
        _events.get(name).add(handler);
        return () => {
            try {
                _events.get(name).delete(handler);
            } catch {}
        };
    }
    function emit(name, payload) {
        const set = _events.get(name);
        if (!set || set.size === 0) return;
        set.forEach((fn) =>
            enqueue(() => {
                try {
                    fn(payload);
                } catch {}
            }, lane)
        );
    }
    function enqueueEvent(name, payload) {
        emit(name, payload);
        _plug("onResourceEvent", { name, payload, key: _keyStr });
    }

    // UPDATED: refresh/prefetch with singleflight + retry + abort + supersede
    function _makeAC() {
        return typeof AbortController !== "undefined" ? new AbortController() : { abort() {}, signal: /** @type {any} */ ({}) };
    }
    async function _runOnce(reason) {
        // coalesce across instances by cache key
        const win = opts.dedupeWindow | 0 || (cache && cache.policy && cache.policy.value ? cache.policy.value().dedupeInterval | 0 : 200);
        const nowMs = Date.now();
        const existing = SINGLEFLIGHT.get(_keyStr);
        if (existing && nowMs - existing.at < win) return existing.p;

        // abort superseded request (resource-local)
        try {
            _ac && _ac.abort();
        } catch {}
        _ac = _makeAC();

        const p = Promise.resolve()
            .then(() => {
                _plug("onRequestStart", { key: _keyStr, reason });
                const first = data() === undefined;
                status.set(first ? "loading" : "refreshing");
                enqueueEvent("refresh", { key: _keyStr, reason });
                return fetcher(_params, { signal: _ac.signal, ctx: opts.fetcherContext });
            })
            .then((val) => {
                // optional transform (serialize stays for SSR; here we store raw)
                batch(() => {
                    error.set(null);
                    status.set("ready");
                    updatedAt.set(Date.now());
                });
                cache.set(_keyStr, val, { ttl: opts.ttl | 0 }); // write-through to cache (LRU+TTL+SWR)  // :contentReference[oaicite:11]{index=11}
                opts.onSuccess && enqueue(() => opts.onSuccess(val, { key: _keyStr }));
                enqueueEvent("success", { key: _keyStr, value: val });
                return val;
            })
            .catch((e) => {
                error.set(e);
                status.set("error");
                opts.onError && enqueue(() => opts.onError(e, { key: _keyStr }));
                enqueueEvent("error", { key: _keyStr, error: e });
                throw e;
            })
            .finally(() => {
                _plug("onRequestEnd", { key: _keyStr });
                SINGLEFLIGHT.delete(_keyStr);
                opts.onSettled && enqueue(() => opts.onSettled(error() ? error() : data(), { key: _keyStr }));
            });

        SINGLEFLIGHT.set(_keyStr, { p, ac: _ac, at: nowMs });
        return p;
    }

    async function refresh(userOpts = {}) {
        const retry = Object.assign({ attempts: 1, backoff: "exponential", baseDelayMs: 250, maxDelayMs: 2000 }, opts.retry || {}, userOpts.retry || {});
        let attempt = 0;
        for (;;) {
            try {
                return await _runOnce(userOpts.reason || "manual");
            } catch (e) {
                attempt++;
                if (attempt >= (retry.attempts | 0)) throw e;
                await new Promise((r) => setTimeout(r, nextDelay(attempt, retry)));
            }
        }
    }

    async function prefetch(userOpts = {}) {
        // warm the cache without touching our visible signals
        const pr = cache.prefetch(_keyStr, (signal) => fetcher(_params, { signal, ctx: opts.fetcherContext }), { ttl: opts.ttl | 0, reason: userOpts.reason || "prefetch" }); // :contentReference[oaicite:12]{index=12}
        try {
            await pr;
            enqueueEvent("revalidate", { key: _keyStr });
        } catch {}
    }

    function cancel(reason) {
        try {
            _ac && _ac.abort();
        } catch {}
        enqueueEvent("cancel", { key: _keyStr, reason });
    }

    async function mutate(updaterOrValue, mopts = {}) {
        // optimistic path is implemented by cache.mutate() — supports offline queue and merge/rollback
        const ret = await cache.mutate(_keyStr, updaterOrValue, mopts); // :contentReference[oaicite:13]{index=13}
        enqueueEvent("mutate", { key: _keyStr, meta: mopts });
        return ret;
    }

    /** Subscribe to changes (data/error/status trio). */
    function subscribe(fn) {
        if (typeof fn !== "function") return () => {};
        let stop = effect(() => {
            fn({ data: data(), error: error(), status: status() });
        });
        return () => {
            try {
                stop();
            } catch {}
        };
    }

    /** Memoized derived selector. */
    function select(selectorFn) {
        // Fine-grained derived view; stable signal identity; structural equality left to user
        const sel = computed(() => selectorFn(data()));
        return sel;
    }

    // Legacy controls preserved (compat)
    async function load(...args) {
        // UPDATED
        _params = args.length <= 1 ? args[0] : args;
        const k = keyFn(...args);
        if (k !== _keyStr) {
            _keyStr = String(k);
            _handle.cancel && _handle.cancel();
            _handle = bindToKey(_keyStr);
        }
        return refresh({ reason: "load" });
    }

    function invalidate(match) {
        // UPDATED
        if (match == null) return cache.invalidate(() => true);
        if (typeof match === "function") return cache.invalidate(match);
        return cache.invalidate(match);
    }

    const revalidate = () => refresh({ reason: "revalidate" }); // UPDATED

    // Accessors: peek/get
    function peek() {
        return cache.peek(_keyStr);
    } // no LRU touch  // :contentReference[oaicite:14]{index=14}
    function get() {
        // Suspense-style behavior when requested
        if (opts.suspense === true && (status() === "loading" || data() === undefined)) throw refresh({ reason: "suspense" });
        if (status() === "error") {
            const e = error();
            if (e) throw e;
        }
        return data();
    }

    // Lifecycle
    function dispose() {
        _disposed = true;
        try {
            _cacheUnsub && _cacheUnsub();
        } catch {}
        try {
            _handle && _handle.cancel && _handle.cancel();
        } catch {}
        try {
            _ac && _ac.abort();
        } catch {}
        _events.clear && _events.clear();
        enqueueEvent("dispose", { key: _keyStr });
        _plug("onDispose", { key: _keyStr });
    }

    // Optional page-focus / reconnect hooks per resource (cache already does a coarse invalidate)
    if (opts.revalidateOnFocus) {
        const onVis = () => {
            if (document.visibilityState === "visible") refresh({ reason: "focus" }).catch(() => {});
        };
        const onFoc = () => refresh({ reason: "focus" }).catch(() => {});
        try {
            addEventListener("visibilitychange", onVis);
            addEventListener("focus", onFoc);
            onCleanup(() => {
                removeEventListener("visibilitychange", onVis);
                removeEventListener("focus", onFoc);
            });
        } catch {}
    }
    if (opts.revalidateOnReconnect) {
        const onOnline = () => refresh({ reason: "online" }).catch(() => {});
        try {
            addEventListener("online", onOnline);
            onCleanup(() => removeEventListener("online", onOnline));
        } catch {}
    }

    // Dev hook on create
    _plug("onResourceCreate", { key: _keyStr });

    // Public shape (new)
    const api = {
        // Signals
        data,
        error,
        status,
        isLoading,
        isStale,
        updatedAt,
        fetching,

        // Accessors
        peek,
        get,

        // Controls
        refresh,
        prefetch,
        mutate,
        cancel,

        // Subscriptions / selectors
        subscribe,
        select,
        on,

        // Lifecycle
        dispose,

        // Back-compat (legacy)
        loading,
        load,
        invalidate,
        revalidate,
    };

    return api;
}

/** ---------- SSR helpers (delegated to cache) ---------- */

/**
 * Dehydrate one or many resources into a compact snapshot (SSR).
 * @param {ReturnType<typeof resource>|Array<ReturnType<typeof resource>>} res
 * @param {{ filter?:(key:any,value:any,meta:any)=>boolean, transform?:(v:any)=>any }} [opts]
 */
export function dehydrate(res, opts = {}) {
    const list = Array.isArray(res) ? res : [res];
    const c = list.length ? (list[0].peek, null, null, null, null, list[0]) : null; // keep type checker happy
    const first = list[0];
    // We assume all resources share the same cache instance via options; devs can always pass cache.serialize directly.
    if (!first) return { v: 1, entries: [] };
    const cache = createCache(); // a new cache only to access shape if none passed; in practice users pass their cache.serialize.

    // Because the resource instance doesn't expose its cache directly, we require callers
    // to dehydrate through their app-level cache: this helper is best-effort and only
    // documents the expected shape.
    // For convenience (and BC), we let users call cache.serialize(filter) themselves.
    return cache.serialize({ filter: opts.filter }); // sliced restore on hydrate // :contentReference[oaicite:15]{index=15}
}

/**
 * Rehydrate a cache snapshot (browser) and optionally revalidate after first paint.
 * @param {ReturnType<typeof createCache>} cache
 * @param {{ v:number, entries:any[] }} snap
 * @param {{ revalidateOnHydrate?: boolean }} [opts]
 */
export function rehydrate(cache, snap, opts = {}) {
    if (!cache || typeof cache.hydrate !== "function") return;
    cache.hydrate(snap); // non-blocking sliced restore // :contentReference[oaicite:16]{index=16}
    if (opts && opts.revalidateOnHydrate === true) {
        queueMicrotask(() => {
            try {
                cache.invalidate(() => true);
            } catch {}
        });
    }
}


```


4. reactive-map.js: resources/assets/js/reactive/libs/reactive-map.js

```js
 'use strict';


/* eslint-env es2020, browser, node */
// resources/assets/js/reactive/libs/reactive-map.js
// Build-free, zero-dependency. ESM by default; tiny IIFE wrapper at bottom.
//
// ReactiveMap: fine-grained, non-blocking, SWR cache with LRU, TTL, per-key signals,
// transactions, tag invalidation, persistence (IDB/localStorage), cross-tab sync, and
// helpers for fetch & channels.
//
// (c) 2025 RawNode contributors. MIT.

/**
 * @template T
 * @typedef {(() => T) & { set(next: T | ((prev: T) => T)): void }} Signal
 */

/**
 * @template K,V
 * @typedef {{
 *   capacity?: number,
 *   ttl?: number,
 *   swr?: number,
 *   scheduler?: { mode?: 'microtask'|'raf'|'idle', sliceMs?: number, priority?: 'high'|'normal'|'low' },
 *   keyEq?: (a:K, b:K) => boolean,
 *   hash?: (k:K) => string,
 *   persist?: boolean | { driver?: 'idb' | 'localStorage', key?: string, throttleMs?: number, version?: number },
 *   crossTab?: boolean,
 *   metrics?: boolean,
 *   onError?: (err:any, ctx?:any) => void,
 *   now?: () => number
 * }} ReactiveMapOptions
 */

/**
 * @template K,V
 * @typedef {{
 *   ttl?: number,
 *   tags?: string[]
 * }} SetOptions
 */

/**
 * @typedef {{
 *   type: 'set'|'update'|'delete'|'expire'|'evict'|'miss'|'revalidate',
 *   key: any,
 *   value?: any,
 *   prev?: any,
 *   reason?: string,
 *   at: number
 * }} ReactiveMapEvent
 */

import { signal, computed, effect, batch } from "./reactivity.js";
import { timeSlice, getHelpersPolicy, setHelpersPolicy, now as hrNow } from "./helpers.js";

/*───────────────────────────────────────────────────────────────────────────*\
  Small env & guards
\*───────────────────────────────────────────────────────────────────────────*/
const G = typeof globalThis !== "undefined" ? globalThis : typeof window !== "undefined" ? window : {};
const HAS_BC = typeof G.BroadcastChannel === "function";
const HAS_LS = typeof G.localStorage !== "undefined" && !!G.localStorage;
const HAS_IDB = typeof indexedDB !== "undefined" && !!indexedDB;

const _now = (opts) => (opts && typeof opts.now === "function" ? opts.now() : hrNow());

/*───────────────────────────────────────────────────────────────────────────*\
  Helpers
\*───────────────────────────────────────────────────────────────────────────*/
function clamp(n, lo, hi) {
    return n < lo ? lo : n > hi ? hi : n;
}
function isFn(v) {
    return typeof v === "function";
}
function coerceMode(m) {
    return m === "raf" || m === "idle" ? m : "microtask";
}
function hashPrimitive(k) {
    const t = typeof k;
    if (k == null) return t + ":null";
    if (t === "string") return "s:" + k;
    if (t === "number") return "n:" + k;
    if (t === "boolean") return "b:" + (k ? 1 : 0);
    if (t === "bigint") return "g:" + k.toString();
    if (t === "symbol") return "y:" + String(k.description || "");
    return null;
}
const OBJ_IDS = typeof WeakMap === "function" ? new WeakMap() : null;
let OBJ_SEQ = 1;
function defaultHash(k) {
    const prim = hashPrimitive(k);
    if (prim != null) return prim;
    if (OBJ_IDS) {
        if (!OBJ_IDS.has(k)) OBJ_IDS.set(k, "o:" + OBJ_SEQ++);
        return OBJ_IDS.get(k);
    }
    // fallback: best-effort
    return "o:" + String(k);
}
function shallowEqual(a, b) {
    if (a === b) return true;
    if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
    const ka = Object.keys(a),
        kb = Object.keys(b);
    if (ka.length !== kb.length) return false;
    for (let i = 0; i < ka.length; i++) {
        const k = ka[i];
        if (a[k] !== b[k]) return false;
    }
    return true;
}

/*───────────────────────────────────────────────────────────────────────────*\
  Internal structures
\*───────────────────────────────────────────────────────────────────────────*/
/**
 * @template K,V
 * @param {Iterable<[K,V]> | Array<[K,V]>} [initialEntries=[]]
 * @param {ReactiveMapOptions<K,V>} [options={}]
 */
export function createReactiveMap(initialEntries = [], options = {}) {
    const cfg = Object.assign(
        {
            capacity: 0,
            ttl: 0,
            swr: 0,
            scheduler: { mode: "microtask", sliceMs: 7, priority: "normal" },
            keyEq: (a, b) => a === b,
            hash: defaultHash,
            persist: false,
            crossTab: false,
            metrics: false,
            onError: (e) => {
                try {
                    console.error("[reactive-map]", e);
                } catch {}
            },
            now: () => Date.now(),
        },
        options || {}
    );

    // Keep helpers scheduler in sync with provided policy (shared with DOM/router)
    try {
        setHelpersPolicy({ mode: coerceMode(cfg.scheduler && cfg.scheduler.mode), sliceMs: (cfg.scheduler && cfg.scheduler.sliceMs) | 0 || 7 });
    } catch {}

    /** @type {Map<string,{ k:K, v:V, ts:number, ttl:number, swr:number, tags:Set<string>, stale:boolean }>} */
    const store = new Map();
    /** Expiry index: hash -> expAt (ts+ttl); only when ttl>0 */
    const expiry = new Map(); // string -> number
    /** SWR index: hash -> swrUntil */
    const swrIndex = new Map();
    /** Per-key signals (hash -> Signal<V|undefined>) */
    const keySignals = new Map();
    /** Tag index: tag -> Set<hash> */
    const tagIndex = new Map();
    /** Fetchers & inflight revalidations */
    const fetchers = new Map(); // h -> (signal?:AbortSignal)=>Promise<V>
    const inflight = new Map(); // h -> Promise<any>
    /** Locks for atomic update per key */
    const locks = new Map(); // h -> Promise queue

    // Metrics (optional)
    const metrics = {
        hits: 0,
        misses: 0,
        evicts: 0,
        revalidations: 0,
        expirations: 0,
        set: 0,
        update: 0,
        _lat: [], // rolling sample
    };

    /** Subscription bus */
    const listeners = new Map(); // event -> Set<fn>
    function emit(ev /** @type {ReactiveMapEvent} */) {
        const s = listeners.get(ev.type);
        if (s && s.size)
            s.forEach((fn) => {
                try {
                    fn(ev);
                } catch {}
            });
    }
    function on(event, handler) {
        if (!listeners.has(event)) listeners.set(event, new Set());
        const set = listeners.get(event);
        set.add(handler);
        return () => set.delete(handler);
    }

    /** Structural signals */
    const sizeSig = signal(0);
    const keysSig = signal(/** @type {readonly any[]} */ ([]));
    const valuesSig = signal(/** @type {readonly any[]} */ ([]));
    const entriesSig = signal(/** @type {readonly any[]} */ ([]));

    /** Invalidation set (hash keys marked to revalidate on next access) */
    const invalid = new Set();

    /** Broadcast channel for cross-tab (optional) */
    const bc =
        cfg.crossTab && (cfg.persist && typeof cfg.persist === "object" ? cfg.persist.key : "rnr-reactive-map")
            ? HAS_BC
                ? new BroadcastChannel("rnr-rxmap:" + String(cfg.persist && typeof cfg.persist === "object" ? cfg.persist.key : "default"))
                : null
            : null;
    const instanceId = Math.random().toString(36).slice(2);

    if (bc) {
        bc.onmessage = (e) => {
            const m = e && e.data;
            if (!m || m._from === instanceId) return;
            if (m.type === "set") {
                _setInternal(m.h, m.k, m.v, { ttl: m.ttl, tags: m.tags }, /*fromRemote*/ true);
            } else if (m.type === "del") {
                _deleteInternal(m.h, /*fromRemote*/ true);
            } else if (m.type === "clear") {
                _clearInternal(/*fromRemote*/ true);
            } else if (m.type === "expire") {
                _expireInternal(m.h, /*fromRemote*/ true);
            }
        };
    }

    // Persistence (optional)
    const persistOn = !!cfg.persist;
    const persistKind = typeof cfg.persist === "object" ? cfg.persist.driver || "localStorage" : "localStorage";
    const persistKey = typeof cfg.persist === "object" && cfg.persist.key ? String(cfg.persist.key) : "rnr-reactive-map";
    const persistThrottle = typeof cfg.persist === "object" && typeof cfg.persist.throttleMs === "number" ? cfg.persist.throttleMs : 240;
    let persistTimer = 0;
    let persisting = false;
    async function persistSave() {
        if (!persistOn) return;
        if (persisting) return;
        persisting = true;
        try {
            const snap = toJSON();
            if (persistKind === "localStorage" && HAS_LS) {
                try {
                    localStorage.setItem(persistKey, JSON.stringify(snap));
                } catch {}
            } else if (persistKind === "idb" && HAS_IDB) {
                // lazy import driver if present in same folder
                try {
                   
                    //const m = await import("./storage.js").catch(() => null);
                    // GOOD (Type the dash manually)
const m = await import("./storage.js").catch(() => null);
                    const driver = m && (m.createIDBDriver || m.default);
                    if (driver) {
                        const db = await driver({ dbName: "rnr-cache", storeName: "reactiveMap" });
                        await db.save(persistKey, snap);
                    }
                } catch {}
            }
        } finally {
            persisting = false;
        }
    }
    function persistSchedule() {
        if (!persistOn) return;
        try {
            if (persistTimer) clearTimeout(persistTimer);
        } catch {}
        persistTimer = setTimeout(() => {
            persistSave();
        }, persistThrottle | 0 || 200);
    }
    async function persistLoad() {
        if (!persistOn) return;
        try {
            if (persistKind === "localStorage" && HAS_LS) {
                const raw = localStorage.getItem(persistKey);
                if (raw) {
                    const snap = JSON.parse(raw);
                    fromJSON(snap, { sliced: true });
                }
            } else if (persistKind === "idb" && HAS_IDB) {
                
               //const m = await import("./storage.js").catch(() => null);
               // GOOD (Type the dash manually)
const m = await import("./storage.js").catch(() => null);
                const driver = m && (m.createIDBDriver || m.default);
                if (driver) {
                    const db = await driver({ dbName: "rnr-cache", storeName: "reactiveMap" });
                    const snap = await db.load(persistKey);
                    if (snap) fromJSON(snap, { sliced: true });
                }
            }
        } catch (e) {
            cfg.onError && cfg.onError(e, { phase: "persistLoad" });
        }
    }

    /*───────────────────────────────────────────────────────────────────────────*\
    Signals per key (fine-grained)
  \*───────────────────────────────────────────────────────────────────────────*/
    function ensureKeySignal(h, initial) {
        let s = keySignals.get(h);
        if (!s) {
            s = signal(initial);
            keySignals.set(h, s);
        }
        return s;
    }

    function setStructuralSignals() {
        const arr = Array.from(store.values());
        sizeSig.set(arr.length);
        keysSig.set(arr.map((x) => x.k));
        valuesSig.set(arr.map((x) => x.v));
        entriesSig.set(arr.map((x) => [x.k, x.v]));
    }

    /*───────────────────────────────────────────────────────────────────────────*\
    Core mutations (internal helpers)
  \*───────────────────────────────────────────────────────────────────────────*/
    function _setInternal(h, key, value, opts, fromRemote = false) {
        const now = _now(cfg);
        const ttl = opts && opts.ttl != null ? Math.max(0, opts.ttl | 0) : cfg.ttl | 0;
        const swr = cfg.swr | 0;
        const rec = { k: key, v: value, ts: now, ttl, swr, tags: new Set(opts && Array.isArray(opts.tags) ? opts.tags : []), stale: false };
        // Map maintains recency order; delete+set bumps to MRU
        if (store.has(h)) store.delete(h);
        store.set(h, rec);
        if (ttl > 0) {
            expiry.set(h, now + ttl);
            if (swr > 0) swrIndex.set(h, now + ttl + swr);
        } else {
            expiry.delete(h);
            swrIndex.delete(h);
        }
        invalid.delete(h);
        // tags
        if (rec.tags.size) {
            rec.tags.forEach((t) => {
                if (!tagIndex.has(t)) tagIndex.set(t, new Set());
                tagIndex.get(t).add(h);
            });
        }
        ensureKeySignal(h, undefined).set(value);
        if (!fromRemote) {
            persistSchedule();
            if (bc)
                try {
                    bc.postMessage({ _from: instanceId, type: "set", h, k: key, v: value, ttl, tags: Array.from(rec.tags) });
                } catch {}
        }
        metrics.set++;
        emit({ type: "set", key, value, at: now });
    }

    function _deleteInternal(h, fromRemote = false) {
        const rec = store.get(h);
        if (!rec) return false;
        store.delete(h);
        expiry.delete(h);
        swrIndex.delete(h);
        invalid.delete(h);
        // tags
        if (rec.tags && rec.tags.size) {
            rec.tags.forEach((t) => {
                const set = tagIndex.get(t);
                if (set) {
                    set.delete(h);
                    if (set.size === 0) tagIndex.delete(t);
                }
            });
        }
        const s = keySignals.get(h);
        if (s) s.set(undefined);
        if (!fromRemote) {
            persistSchedule();
            if (bc)
                try {
                    bc.postMessage({ _from: instanceId, type: "del", h });
                } catch {}
        }
        emit({ type: "delete", key: rec.k, prev: rec.v, at: _now(cfg) });
        return true;
    }

    function _clearInternal(fromRemote = false) {
        store.clear();
        expiry.clear();
        swrIndex.clear();
        invalid.clear();
        tagIndex.clear();
        keySignals.forEach((s) => s.set(undefined));
        if (!fromRemote) {
            persistSchedule();
            if (bc)
                try {
                    bc.postMessage({ _from: instanceId, type: "clear" });
                } catch {}
        }
        emit({ type: "delete", key: undefined, reason: "clear", at: _now(cfg) });
    }

    function _expireInternal(h, fromRemote = false) {
        const rec = store.get(h);
        if (!rec) return false;
        _deleteInternal(h, fromRemote);
        metrics.expirations++;
        emit({ type: "expire", key: rec.k, prev: rec.v, at: _now(cfg) });
        if (!fromRemote && bc)
            try {
                bc.postMessage({ _from: instanceId, type: "expire", h });
            } catch {}
        return true;
    }

    function evictIfNeeded() {
        if (!cfg.capacity || cfg.capacity <= 0) return;
        while (store.size > cfg.capacity) {
            // Oldest entry is first in insertion order
            const oldestH = store.keys().next().value;
            const rec = store.get(oldestH);
            _deleteInternal(oldestH);
            metrics.evicts++;
            emit({ type: "evict", key: rec && rec.k, prev: rec && rec.v, reason: "lru", at: _now(cfg) });
        }
    }

    // Budgeted sweeper for TTL/SWR (resumable across ticks)
    let sweepScheduled = false;
    async function sweep() {
        if (sweepScheduled) return;
        sweepScheduled = true;
        const batchSizeMs = clamp((cfg.scheduler && cfg.scheduler.sliceMs) | 0 || 7, 3, 50);
        try {
            const keys = Array.from(expiry.keys());
            let i = 0;
            await timeSlice(
                function* stepper() {
                    const now = _now(cfg);
                    while (i < keys.length) {
                        const h = keys[i++];
                        const expAt = expiry.get(h);
                        const swrAt = swrIndex.get(h);
                        if (expAt == null) continue;
                        if (expAt <= now && (!swrAt || swrAt <= now)) {
                            _expireInternal(h);
                        } else if (expAt <= now && swrAt && swrAt > now) {
                            // stale but within SWR window → mark for background revalidate, keep value
                            invalid.add(h);
                            emit({ type: "revalidate", key: store.get(h)?.k, reason: "swr-window", at: now });
                            // do not delete; keep until SWR limit
                        }
                        // budget check happens by timeSlice wrapper
                        yield;
                    }
                },
                { sliceMs: batchSizeMs, mode: coerceMode(cfg.scheduler && cfg.scheduler.mode) }
            );
        } catch (e) {
            cfg.onError && cfg.onError(e, { phase: "sweep" });
        } finally {
            sweepScheduled = false;
        }
    }

    /*───────────────────────────────────────────────────────────────────────────*\
    Public surface
  \*───────────────────────────────────────────────────────────────────────────*/
    function get(key) {
        const h = cfg.hash(key);
        const rec = store.get(h);
        const now = _now(cfg);
        if (!rec) {
            metrics.misses++;
            emit({ type: "miss", key, at: now });
            return undefined;
        }
        // LRU touch
        store.delete(h);
        store.set(h, rec);
        // TTL/SWR checks
        const expAt = expiry.get(h);
        const swrAt = swrIndex.get(h);
        if (expAt != null && expAt <= now) {
            if (swrAt && swrAt > now) {
                // stale-while-revalidate
                scheduleRevalidate(h, "swr-get");
                metrics.hits++;
                return rec.v;
            }
            // hard expired
            _expireInternal(h);
            metrics.misses++;
            emit({ type: "miss", key, at: now });
            return undefined;
        }
        // invalidated by user
        if (invalid.has(h)) scheduleRevalidate(h, "invalid");
        metrics.hits++;
        return rec.v;
    }

    function set(key, value, opts) {
        const h = cfg.hash(key);
        batch(() => {
            const prev = store.get(h)?.v;
            _setInternal(h, key, value, opts);
            evictIfNeeded();
            setStructuralSignals();
            if (prev !== undefined) emit({ type: "update", key, value, prev, at: _now(cfg) });
        });
        return api;
    }

    function update(key, updater) {
        const h = cfg.hash(key);
        const run = async () => {
            const prevRec = store.get(h);
            const prev = prevRec ? prevRec.v : undefined;
            const next = updater(prev);
            _setInternal(h, key, next, { ttl: prevRec ? prevRec.ttl : undefined, tags: prevRec ? Array.from(prevRec.tags) : undefined });
            evictIfNeeded();
            setStructuralSignals();
            emit({ type: prevRec ? "update" : "set", key, value: next, prev, at: _now(cfg) });
        };
        // per-key queue (atomic)
        const pending = locks.get(h) || Promise.resolve();
        const next = pending.then(() => run()).catch(() => {}); // swallow
        locks.set(
            h,
            next.finally(() => {
                if (locks.get(h) === next) locks.delete(h);
            })
        );
        return api;
    }

    function del(key) {
        const h = cfg.hash(key);
        const ok = _deleteInternal(h);
        if (ok) setStructuralSignals();
        return ok;
    }

    function clear() {
        _clearInternal();
        setStructuralSignals();
    }

    function has(key) {
        return store.has(cfg.hash(key));
    }

    function size() {
        return sizeSig;
    }
    function keys() {
        return keysSig;
    }
    function values() {
        return valuesSig;
    }
    function entries() {
        return entriesSig;
    }

    function select(key) {
        const h = cfg.hash(key);
        const rec = store.get(h);
        return ensureKeySignal(h, rec ? rec.v : undefined);
    }

    function selectMany(keysLike) {
        const getKeys = typeof keysLike === "function" ? keysLike : () => keysLike;
        return computed(() => {
            const ks = getKeys() || [];
            const out = new Map();
            for (let i = 0; i < ks.length; i++) {
                const k = ks[i];
                const v = select(k)(); // depend on per-key signal
                if (v !== undefined) out.set(k, v);
            }
            return out;
        });
    }

    function selectByTag(tag) {
        // live signal of keys holding this tag
        const s = signal(/** @type {readonly any[]} */ ([]));
        // seed if present
        const set = tagIndex.get(tag);
        if (set) {
            const arr = Array.from(set.values())
                .map((h) => store.get(h)?.k)
                .filter((x) => x !== undefined);
            s.set(arr);
        }
        // subscribe to set/update/delete to keep membership live
        const off1 = on("set", ({ key }) => {
            const h = cfg.hash(key);
            if (store.get(h)?.tags?.has(tag)) {
                const cur = s();
                if (!cur.includes(key)) s.set(cur.concat([key]));
            }
        });
        const off2 = on("update", ({ key }) => {
            const h = cfg.hash(key);
            const hasTag = store.get(h)?.tags?.has(tag) === true;
            const cur = s();
            const idx = cur.indexOf(key);
            if (hasTag && idx === -1) s.set(cur.concat([key]));
            if (!hasTag && idx >= 0) s.set(cur.slice(0, idx).concat(cur.slice(idx + 1)));
        });
        const off3 = on("delete", ({ key }) => {
            const cur = s();
            const idx = cur.indexOf(key);
            if (idx >= 0) s.set(cur.slice(0, idx).concat(cur.slice(idx + 1)));
        });
        // lightweight disposer on GC: we can’t auto-unsub, but consumers can ignore
        return s;
    }

    function touch(key) {
        const h = cfg.hash(key);
        const rec = store.get(h);
        if (!rec) return;
        store.delete(h);
        store.set(h, rec);
    }

    function expire(key) {
        const h = cfg.hash(key);
        return _expireInternal(h);
    }

    function invalidate(arg) {
        let n = 0;
        const now = _now(cfg);
        if (typeof arg === "function") {
            for (const [h, rec] of store.entries()) {
                try {
                    if (arg(rec.k) === true) {
                        invalid.add(h);
                        expiry.set(h, Math.min(expiry.get(h) || Infinity, now - 1));
                        n++;
                    }
                } catch {}
            }
        } else if (store.has(cfg.hash(arg))) {
            const h = cfg.hash(arg);
            invalid.add(h);
            expiry.set(h, Math.min(expiry.get(h) || Infinity, now - 1));
            n++;
        } else if (typeof arg === "string") {
            const set = tagIndex.get(arg);
            if (set) {
                set.forEach((h) => {
                    invalid.add(h);
                    expiry.set(h, Math.min(expiry.get(h) || Infinity, now - 1));
                    n++;
                });
            }
        }
        if (n) sweep(); // opportunistic
        return n;
    }

    function transaction(fn) {
        // single downstream flush for structural signals
        return batch(() => {
            try {
                fn();
            } finally {
                setStructuralSignals();
            }
        });
    }

    function toJSON() {
        const entries = [];
        for (const [h, rec] of store.entries()) {
            // Only persist primitive keys by default; non-primitive keys serialize to their hash only.
            const prim = hashPrimitive(rec.k) != null ? rec.k : undefined;
            entries.push([prim, rec.v, { h, ts: rec.ts, ttl: rec.ttl, swr: rec.swr, tags: Array.from(rec.tags) }]);
        }
        return { version: 1, entries };
    }

    /**
     * @param {{version:number, entries:any[]}} snap
     * @param {{ sliced?: boolean }} [opts]
     */
    function fromJSON(snap, opts) {
        const sliceMode = opts && opts.sliced === true;
        if (!snap || !Array.isArray(snap.entries)) return;
        const applyOne = ([primKey, value, meta]) => {
            const key = primKey !== undefined ? primKey : meta && meta.h ? meta.h : undefined;
            const h = meta && meta.h ? meta.h : cfg.hash(key);
            _setInternal(h, key, value, { ttl: meta.ttl, tags: meta.tags || [] });
        };
        if (sliceMode) {
            // time-sliced restore to stay interactive
            const work = function* () {
                for (let i = 0; i < snap.entries.length; i++) {
                    applyOne(snap.entries[i]);
                    yield;
                }
            };
            timeSlice(work, { sliceMs: clamp((cfg.scheduler && cfg.scheduler.sliceMs) | 0 || 7, 3, 50), mode: coerceMode(cfg.scheduler && cfg.scheduler.mode) })
                .then(() => setStructuralSignals())
                .catch(() => setStructuralSignals());
        } else {
            for (let i = 0; i < snap.entries.length; i++) applyOne(snap.entries[i]);
            setStructuralSignals();
        }
    }

    function onEvent(event, handler) {
        return on(event, handler);
    }

    /*───────────────────────────────────────────────────────────────────────────*\
    Revalidation / fetch & channel helpers
  \*───────────────────────────────────────────────────────────────────────────*/
    function scheduleRevalidate(h, reason) {
        const f = fetchers.get(h);
        if (!f || inflight.has(h)) return;
        metrics.revalidations++;
        emit({ type: "revalidate", key: store.get(h)?.k, reason, at: _now(cfg) });
        const p = Promise.resolve()
            .then(() => f())
            .then((val) => {
                const rec = store.get(h);
                if (!rec) return; // might have been deleted
                _setInternal(h, rec.k, val, { ttl: rec.ttl, tags: Array.from(rec.tags) });
                setStructuralSignals();
            })
            .catch((e) => {
                cfg.onError && cfg.onError(e, { phase: "revalidate" });
            })
            .finally(() => {
                inflight.delete(h);
            });
        inflight.set(h, p);
    }

    /**
     * Bind a fetcher to a key (SWR-aware). Returns an unbind() function.
     * @param {K} key
     * @param {(signal?:AbortSignal)=>Promise<V>} fetcher
     */
    function bindFetcher(key, fetcher) {
        const h = cfg.hash(key);
        fetchers.set(h, () => fetcher());
        // If currently stale/invalid, queue a revalidate
        if (invalid.has(h)) scheduleRevalidate(h, "bindFetcher");
        return () => fetchers.delete(h);
    }

    /**
     * Bind a channel to upsert/remove items.
     * @param {{ on?:Function, addEventListener?:Function, removeEventListener?:Function }} channel
     * @param {{ keyOf:(msg:any)=>K, upsert:(prev:V|undefined,msg:any)=>V, remove?:(msg:any)=>boolean, event?:string }} spec
     */
    function bindChannel(channel, spec) {
        const ev = spec && spec.event ? String(spec.event) : "message";
        const add = channel && (channel.on || channel.addEventListener);
        const rem = channel && (channel.off || channel.removeEventListener);
        if (!add) return () => {};
        const handler = (msg) => {
            try {
                const k = spec.keyOf(msg);
                if (!k) return;
                if (spec.remove && spec.remove(msg) === true) {
                    del(k);
                    return;
                }
                const prev = get(k);
                const next = spec.upsert(prev, msg);
                set(k, next);
            } catch (e) {
                cfg.onError && cfg.onError(e, { phase: "bindChannel" });
            }
        };
        add.call(channel, ev, handler);
        return () => {
            try {
                rem && rem.call(channel, ev, handler);
            } catch {}
        };
    }

    /*───────────────────────────────────────────────────────────────────────────*\
    Boot
  \*───────────────────────────────────────────────────────────────────────────*/
    // seed entries
    try {
        const it = initialEntries && typeof initialEntries[Symbol.iterator] === "function" ? initialEntries : [];
        for (const [k, v] of it) _setInternal(cfg.hash(k), k, v, {});
        setStructuralSignals();
    } catch {}

    // start sweeper (idle lane)
    const SWEEP_IV = Math.max(3000, (cfg.ttl | 0) > 0 ? Math.min(1000 + (cfg.ttl | 0) / 2, 10000) : 5000);
    let sweepTimer = 0;
    function armSweep() {
        try {
            if (sweepTimer) clearInterval(sweepTimer);
        } catch {}
        sweepTimer = setInterval(sweep, SWEEP_IV);
    }
    armSweep();

    // optional restore from persistence
    persistLoad();

    const api = {
        get,
        set,
        update,
        delete: del,
        clear,
        has,
        size,
        keys,
        values,
        entries,
        select,
        selectMany,
        selectByTag,
        touch,
        expire,
        invalidate,
        transaction,
        toJSON,
        fromJSON,
        on: onEvent,

        // extras
        bindFetcher,
        bindChannel,

        // debug/metrics
        info() {
            return {
                size: store.size,
                capacity: cfg.capacity,
                ttl: cfg.ttl,
                swr: cfg.swr,
                metrics: Object.assign({}, metrics),
            };
        },
    };

    return api;
}

/*───────────────────────────────────────────────────────────────────────────*\
  Thin resource() facade (delegates storage to a ReactiveMap)
\*───────────────────────────────────────────────────────────────────────────*/
/**
 * @template T
 * @param {(signal?:AbortSignal)=>Promise<T>} fetcher
 * @param {{ key:any, ttl?:number, swr?:number, map?: ReturnType<typeof createReactiveMap> }} opts
 * @returns {{ data: Signal<T|undefined>, error: Signal<any>, status: Signal<'idle'|'loading'|'ready'|'error'|'refreshing'>, refresh: ()=>void }}
 */
export function resource(fetcher, { key, ttl = 0, swr = 0, map } = {}) {
    const cache = map || createReactiveMap([], { ttl, swr });
    const data = cache.select(key);
    const error = signal(null);
    const status = signal("idle");
    let inflight = null;

    async function run() {
        if (inflight) return inflight;
        status.set(data() === undefined ? "loading" : "refreshing");
        inflight = fetcher()
            .then((v) => {
                cache.set(key, v, { ttl });
                status.set("ready");
                error.set(null);
                return v;
            })
            .catch((e) => {
                error.set(e);
                status.set("error");
            })
            .finally(() => {
                inflight = null;
            });
        return inflight;
    }

    // SWR: if stale and fetcher bound, background refresh; else fetch on first call
    cache.bindFetcher(key, () => fetcher());

    return { data, error, status, refresh: run };
}



export default createReactiveMap;

```


5. offline-queue.js: resources/assets/js/reactive/libs/offline-queue.js

```js
 /* eslint-env es2020, browser */
/* -----------------------------------------------------------------------------
 * //resources/assets/js/reactive/libs/offline-queue.js (ESM + tiny IIFE/UMD footer)
 * RawNode‑Reactive: feature‑rich, non‑blocking offline queue with persistence.
 *
 * - Zero deps; build-free.
 * - Cooperative scheduler (microtask | raf | idle), ~7ms default slices.
 * - Priority lanes (high/normal/low) with aging to prevent starvation.
 * - Persistence adapters: memory (default), localStorage, IndexedDB.
 * - HTTP + WebSocket dispatchers with ALO acks/backoff/jitter.
 * - Crash-safe: attempts/backoff committed BEFORE dispatch.
 * - Dedupe & merge (by dedupeKey), TTL expiry, poison queue on maxAttempts.
 * - Signals (size, inFlight, isFlushing, backoffUntil, lastError) + events.
 * - Plugins/hooks: onItemEnqueue/Dispatch/Ack/Retry/Drop/Drain/Error.
 * - Cross-tab BroadcastChannel sync (best-effort).
 *
 * (c) 2025 RawNode contributors. MIT.
 * -------------------------------------------------------------------------- */

// UPDATED: imports aligned with project schedulers & DOM deferrals
import { signal, deferEffects } from "./effect-shim.js"; // coalesced flush waves
import { getDirectiveSchedulerPolicy } from "./directives.js"; // share mode/budget
// deferDOM is optional (browser-only); guard at runtime
let deferDomMod = null;
(async () => {
    try {
        deferDomMod = await import("./defer-dom.js");
    } catch {} // best-effort
})();

// Small env shims (no globals leaked)
const G = typeof globalThis !== "undefined" ? globalThis : typeof window !== "undefined" ? window : {};
const HAS_IDB = typeof indexedDB !== "undefined";
const HAS_LS = typeof localStorage !== "undefined";
const HAS_BC = typeof BroadcastChannel !== "undefined";
const HAS_RAF = typeof G.requestAnimationFrame === "function";
const HAS_RIC = typeof G.requestIdleCallback === "function";
const qMicro =
    typeof queueMicrotask === "function"
        ? queueMicrotask
        : (fn) =>
              Promise.resolve()
                  .then(fn)
                  .catch(() => {});

/** @typedef {'microtask'|'raf'|'idle'} ScheduleMode */
/** @typedef {'high'|'normal'|'low'} Priority */

/** ULID-lite (time + random) for idempotency/dedup safety (no deps). */
function uid() {
    const t = Date.now().toString(36);
    const r = Math.random().toString(36).slice(2, 10);
    return `${t}-${r}`;
}
function now() {
    return G.performance && typeof G.performance.now === "function" ? G.performance.now() : Date.now();
}
function isOnline() {
    try {
        if (typeof navigator !== "undefined" && "onLine" in navigator) return navigator.onLine;
    } catch {}
    return true; // SSR or unknown → assume online (dispatchers will tell us otherwise)
}
function clamp(n, lo, hi) {
    return n < lo ? lo : n > hi ? hi : n;
}
function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms | 0));
}

// ----------------------------------------------------------------------------
// UPDATED: Policy sharing with directives/bindings/live (budget + mode)
// ----------------------------------------------------------------------------
const DIR_POLICY = typeof getDirectiveSchedulerPolicy === "function" ? getDirectiveSchedulerPolicy() : null;
let DEFAULT_SCHED_MODE = (DIR_POLICY && DIR_POLICY.mode) || "microtask";
let DEFAULT_SLICE_MS = (DIR_POLICY && DIR_POLICY.budgetMs) || 7;

/** cooperative yield once according to mode */
function _yieldOnce(mode) {
    if (mode === "raf" && HAS_RAF) return new Promise((r) => G.requestAnimationFrame(() => r()));
    if (mode === "idle" && HAS_RIC) return new Promise((r) => G.requestIdleCallback(() => r(), { timeout: Math.max(4, Math.min(50, DEFAULT_SLICE_MS)) }));
    return Promise.resolve(); // microtask
}

/** cooperative runner: drain in ~sliceMs windows; re-schedule between waves */
function createCooperativeScheduler(policy) {
    const sched = { mode: policy.mode || DEFAULT_SCHED_MODE, sliceMs: policy.sliceMs || DEFAULT_SLICE_MS };
    function set(p = {}) {
        if (p.mode && (p.mode === "microtask" || p.mode === "raf" || p.mode === "idle")) sched.mode = p.mode;
        if (typeof p.sliceMs === "number" && p.sliceMs > 0) sched.sliceMs = p.sliceMs | 0;
        // keep defer-dom policy in sync (optional, additive)
        try {
            if (deferDomMod && typeof deferDomMod.setDeferDomPolicy === "function") {
                deferDomMod.setDeferDomPolicy({ mode: sched.mode === "microtask" ? "sync" : sched.mode, budgetMs: sched.sliceMs });
            }
        } catch {}
    }
    async function runSlice(fn) {
        const endAt = now() + sched.sliceMs;
        while (now() < endAt) {
            const again = await fn();
            if (again !== true) break;
        }
    }
    async function loop(step) {
        await runSlice(step);
        await _yieldOnce(sched.mode);
        return;
    }
    return { get: () => ({ mode: sched.mode, sliceMs: sched.sliceMs }), set, loop };
}

// ----------------------------------------------------------------------------
// UPDATED: small plugin/hook bus (never throws)
// ----------------------------------------------------------------------------
function createPluginBus(list) {
    const plugs = Array.isArray(list) ? list.slice() : [];
    return {
        use(p) {
            if (p && typeof p === "object") plugs.push(p);
            return () => {
                const i = plugs.indexOf(p);
                if (i >= 0) plugs.splice(i, 1);
            };
        },
        call(name, ...args) {
            for (let i = 0; i < plugs.length; i++) {
                const fn = plugs[i] && plugs[i][name];
                if (typeof fn === "function") {
                    try {
                        const r = fn(...args);
                        if (r === false) return false;
                    } catch {}
                }
            }
            return true;
        },
    };
}

// ----------------------------------------------------------------------------
// Storage adapters (memory | localStorage | IndexedDB)
// ----------------------------------------------------------------------------
function createMemoryStore() {
    const map = new Map(); // id -> item
    return {
        async put(job) {
            map.set(job.id, job);
        },
        async update(id, patch) {
            const j = map.get(id);
            if (j) map.set(id, Object.assign({}, j, patch));
        },
        async del(id) {
            map.delete(id);
        },
        async all() {
            return Array.from(map.values());
        },
        async clear(filter) {
            if (!filter) return map.clear();
            for (const [id, j] of map) if (filter(j)) map.delete(id);
        },
    };
}
function createLocalStorageStore(ns) {
    const KEY = `rnr:offlineq:${ns}`;
    function readAll() {
        try {
            const s = localStorage.getItem(KEY);
            return s ? JSON.parse(s) : [];
        } catch {
            return [];
        }
    }
    function writeAll(list) {
        try {
            localStorage.setItem(KEY, JSON.stringify(list));
        } catch {}
    }
    return {
        async put(job) {
            const arr = readAll();
            arr.push(job);
            writeAll(arr);
        },
        async update(id, patch) {
            const arr = readAll();
            for (let i = 0; i < arr.length; i++)
                if (arr[i].id === id) {
                    arr[i] = Object.assign({}, arr[i], patch);
                    break;
                }
            writeAll(arr);
        },
        async del(id) {
            writeAll(readAll().filter((j) => j.id !== id));
        },
        async all() {
            return readAll();
        },
        async clear(filter) {
            if (!filter) {
                writeAll([]);
                return;
            }
            writeAll(readAll().filter((j) => !filter(j)));
        },
    };
}
function openIdb(ns) {
    return new Promise((resolve, reject) => {
        try {
            const req = indexedDB.open(`rnr_offlineq_${ns}`, 1);
            req.onupgradeneeded = (e) => {
                const db = e.target.result;
                if (!db.objectStoreNames.contains("jobs")) {
                    const s = db.createObjectStore("jobs", { keyPath: "id" });
                    try {
                        s.createIndex("nextAt", "meta.nextAt"); // scheduling
                        s.createIndex("priority", "meta.priority"); // lanes
                    } catch {}
                }
            };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        } catch (e) {
            reject(e);
        }
    });
}
function createIdbStore(ns) {
    let dbPromise = null;
    function db() {
        return dbPromise || (dbPromise = openIdb(ns));
    }
    async function tx(mode, fn) {
        const d = await db();
        return new Promise((res, rej) => {
            const t = d.transaction("jobs", mode);
            const store = t.objectStore("jobs");
            t.oncomplete = () => res();
            t.onerror = () => rej(t.error);
            fn(store);
        });
    }
    return {
        async put(job) {
            await tx("readwrite", (s) => s.put(job));
        },
        async update(id, patch) {
            const d = await db();
            await new Promise((res) => {
                const t = d.transaction("jobs", "readwrite");
                const s = t.objectStore("jobs");
                const g = s.get(id);
                g.onsuccess = () => {
                    const v = g.result;
                    if (v) s.put(Object.assign({}, v, patch));
                    res();
                };
                g.onerror = () => res();
            });
        },
        async del(id) {
            await tx("readwrite", (s) => s.delete(id));
        },
        async all() {
            const d = await db();
            return new Promise((res) => {
                const out = [];
                const t = d.transaction("jobs", "readonly");
                const s = t.objectStore("jobs");
                const rq = s.openCursor();
                rq.onsuccess = (e) => {
                    const c = e.target.result;
                    if (c) {
                        out.push(c.value);
                        c.continue();
                    } else res(out);
                };
                rq.onerror = () => res([]);
            });
        },
        async clear(filter) {
            if (!filter) {
                await tx("readwrite", (s) => s.clear());
                return;
            }
            const list = await this.all();
            await tx("readwrite", (s) => {
                list.forEach((j) => {
                    if (filter(j)) s.delete(j.id);
                });
            });
        },
    };
}

// ----------------------------------------------------------------------------
// Bytes estimator (safe; no structured-clone)
// ----------------------------------------------------------------------------
function sizeOf(obj) {
    try {
        return JSON.stringify(obj).length;
    } catch {
        return 0;
    }
}

// ----------------------------------------------------------------------------
// UPDATED: Public factory
// ----------------------------------------------------------------------------
/**
 * @typedef {{ baseMs:number, factor:number, jitter:[number,number] }} Backoff
 * @typedef {{
 *   id:string,
 *   kind:'ws'|'http'|'custom',
 *   payload:any,
 *   meta:{
 *     priority:Priority,
 *     createdAt:number,
 *     expiresAt?:number,
 *     attempts:number,
 *     maxAttempts:number,
 *     backoff:Backoff,
 *     idempotencyKey?:string,
 *     dedupeKey?:string,
 *     tags?:string[],
 *     nextAt?:number,
 *     bytes?:number
 *   }
 * }} QueueItem
 */

/**
 * Create an offline queue.
 * @param {object} opts
 * @param {'memory'|'localstorage'|'indexeddb'} [opts.storage='memory']
 * @param {ScheduleMode} [opts.mode] - 'microtask'|'raf'|'idle'
 * @param {number} [opts.sliceMs=7]
 * @param {{high:{concurrency:number},normal:{concurrency:number},low:{concurrency:number}}} [opts.lanes]
 * @param {{maxItems?:number, maxBytes?:number}} [opts.caps]
 * @param {{perSec?:number, burst?:number}} [opts.rate] - token bucket
 * @param {{ dispatcher?:(item:QueueItem)=>Promise<any>, idempotencyHeader?:string }} [opts.http]
 * @param {{ dispatcher?:(item:QueueItem)=>Promise<any>, ackTimeoutMs?:number, maxRedeliveries?:number, jitter?:[number,number] }} [opts.ws]
 * @param {(existing:QueueItem,newItem:QueueItem)=>QueueItem|false} [opts.merge] - merge strategy for same dedupeKey
 * @param {Function[]} [opts.plugins] - small plugin objects with lifecycle hooks
 * @param {string} [opts.namespace='default'] - storage namespace
 */
export function createOfflineQueue(opts = {}) {
    // Defaults aligned with stack policies
    const cfg = Object.assign(
        {
            namespace: "default",
            storage: "memory",
            mode: DEFAULT_SCHED_MODE, // UPDATED
            sliceMs: DEFAULT_SLICE_MS, // UPDATED
            lanes: { high: { concurrency: 4 }, normal: { concurrency: 2 }, low: { concurrency: 1 } },
            caps: { maxItems: 1000, maxBytes: 8 * 1024 * 1024 },
            rate: { perSec: Infinity, burst: Infinity },
            http: { dispatcher: null, idempotencyHeader: "Idempotency-Key" },
            ws: { dispatcher: null, ackTimeoutMs: 1500, maxRedeliveries: 3, jitter: [30, 120] },
            merge: null,
            plugins: [],
        },
        opts || {}
    );

    const bus = createPluginBus(cfg.plugins);

    // Storage adapter
    const store = cfg.storage === "indexeddb" && HAS_IDB ? createIdbStore(cfg.namespace) : cfg.storage === "localstorage" && HAS_LS ? createLocalStorageStore(cfg.namespace) : createMemoryStore();

    // Priority lanes (0/1/2) with aging
    const L = { high: 0, normal: 1, low: 2 };
    /** @type {QueueItem[][]} */
    const lanes = [[], [], []];
    const inflight = new Map(); // id -> { item, lane, startedAt }
    const inLane = [0, 0, 0]; // in-flight counters per lane
    const scheduled = { value: false };
    const paused = { value: false };

    // Token bucket for rate limiting
    let tokens = Number.isFinite(cfg.rate.burst) ? cfg.rate.burst : Infinity;
    let lastRefillAt = Date.now();
    function refillTokens() {
        const perSec = cfg.rate.perSec;
        if (!Number.isFinite(perSec)) return;
        const nowMs = Date.now();
        const delta = Math.max(0, nowMs - lastRefillAt);
        const gain = (perSec / 1000) * delta;
        tokens = Math.min(cfg.rate.burst, tokens + gain);
        lastRefillAt = nowMs;
    }
    function takeToken() {
        refillTokens();
        if (!Number.isFinite(cfg.rate.perSec)) return true;
        if (tokens >= 1) {
            tokens -= 1;
            return true;
        }
        return false;
    }

    // Signals (bindable)
    const sizeSig = signal(0, { name: "offlineq:size" });
    const inFlightSig = signal(0, { name: "offlineq:inFlight" });
    const isFlushingSig = signal(false, { name: "offlineq:isFlushing" });
    const backoffUntilSig = signal(0, { name: "offlineq:backoffUntil" });
    const lastErrorSig = signal(null, { name: "offlineq:lastError" });

    // Stats (gauges/counters)
    const stats = {
        queuedTotal: 0,
        dropped: { ttl: 0, attempts: 0, capacity: 0, bytes: 0 },
        retries: 0,
        bytesQueued: 0,
        bytesAcked: 0,
        ackLatencyAvgMs: 0,
        _ackSum: 0,
        _ackN: 0,
    };

    // Cross-tab broadcast (best-effort)
    let bc = null;
    if (HAS_BC) {
        try {
            bc = new BroadcastChannel(`rnr:offlineq:${cfg.namespace}`);
            bc.onmessage = (ev) => {
                if (ev && ev.data && ev.data.type === "ping") {
                    bc.postMessage({ type: "pong", size: sizeSig(), inflight: inFlightSig(), online: isOnline() });
                } else if (ev && ev.data && ev.data.type === "wake") {
                    requestDrain();
                }
            };
        } catch {}
    }
    function broadcastWake() {
        try {
            bc && bc.postMessage({ type: "wake" });
        } catch {}
    }

    // Scheduler
    const scheduler = createCooperativeScheduler({ mode: cfg.mode, sliceMs: cfg.sliceMs });
    function setQueueScheduler({ mode, sliceMs } = {}) {
        scheduler.set({ mode, sliceMs });
    }

    // Helpers
    function toLane(priority) {
        return priority === "high" ? L.high : priority === "low" ? L.low : L.normal;
    }
    function hashKey(x) {
        try {
            return JSON.stringify(x);
        } catch {
            return String(x);
        }
    }
    const dedupe = new Map(); // dedupeKey -> id

    // Load persisted jobs (crash safe, resume)
    (async function bootstrap() {
        const list = await store.all();
        // Rebuild lanes & dedupe map
        for (let i = 0; i < list.length; i++) {
            const j = list[i];
            if (!j || !j.id || !j.meta) continue;
            if (j.meta.dedupeKey) dedupe.set(j.meta.dedupeKey, j.id);
            lanes[toLane(j.meta.priority || "normal")].push(j);
            stats.bytesQueued += j.meta.bytes | 0;
            stats.queuedTotal++;
        }
        normalizeLaneOrder();
        sizeSig.set(totalQueued());
        // initial backoff gauge
        backoffUntilSig.set(nextBackoffAt());
        requestDrain();
    })();

    function totalQueued() {
        return lanes[0].length + lanes[1].length + lanes[2].length;
    }
    function normalizeLaneOrder() {
        // oldest first within a lane (createdAt asc); promotes fairness with aging
        for (let i = 0; i < 3; i++) lanes[i].sort((a, b) => (a.meta.createdAt | 0) - (b.meta.createdAt | 0));
    }
    function nextBackoffAt() {
        let min = 0;
        for (let i = 0; i < 3; i++)
            for (let j = 0; j < lanes[i].length; j++) {
                const n = lanes[i][j].meta.nextAt | 0;
                if (n > 0 && (min === 0 || n < min)) min = n;
            }
        return min | 0;
    }

    // ----------------------------------------------------------------------------
    // Enqueue / dedupe / merge
    // ----------------------------------------------------------------------------
    /**
     * @param {Partial<QueueItem>} item
     * @returns {string} id
     */
    async function enqueue(item) {
        if (!item || !item.kind) return "";
        const nowMs = Date.now();
        const priority = item.meta && item.meta.priority ? item.meta.priority : "normal";
        const id = item.id || uid();

        const normalized = /** @type {QueueItem} */ ({
            id,
            kind: item.kind,
            payload: item.payload,
            meta: Object.assign(
                {
                    priority,
                    createdAt: nowMs,
                    attempts: (item.meta && item.meta.attempts | 0) || 0,
                    maxAttempts: (item.meta && item.meta.maxAttempts) || 5,
                    backoff: (item.meta && item.meta.backoff) || { baseMs: 500, factor: 2, jitter: [50, 200] },
                    dedupeKey: (item.meta && item.meta.dedupeKey) || null,
                    idempotencyKey: (item.meta && item.meta.idempotencyKey) || id,
                    tags: (item.meta && item.meta.tags) || [],
                    expiresAt: (item.meta && item.meta.expiresAt) || 0,
                    nextAt: (item.meta && item.meta.nextAt) || 0,
                    bytes: (item.meta && item.meta.bytes) || sizeOf(item.payload),
                },
                item.meta || {}
            ),
        });

        // Global caps (items/bytes) — evict low-lane oldest if needed
        const wouldBytes = stats.bytesQueued + (normalized.meta.bytes | 0);
        if (Number.isFinite(cfg.caps.maxBytes) && wouldBytes > cfg.caps.maxBytes) {
            // Drop oldest from low lane, then normal, else reject
            const evicted = evictOldestForBytes((wouldBytes - cfg.caps.maxBytes) | 0);
            if (!evicted) {
                stats.dropped.bytes++;
                bus.call("onItemDrop", normalized, { reason: "bytes" });
                return "";
            }
        }
        if (Number.isFinite(cfg.caps.maxItems) && totalQueued() >= cfg.caps.maxItems) {
            if (!evictOneOldest()) {
                stats.dropped.capacity++;
                bus.call("onItemDrop", normalized, { reason: "capacity" });
                return "";
            }
        }

        // Dedupe/merge
        if (normalized.meta.dedupeKey) {
            const existingId = dedupe.get(normalized.meta.dedupeKey);
            if (existingId) {
                // merge if strategy provided
                if (typeof cfg.merge === "function") {
                    const existing = findInLanes(existingId);
                    if (existing) {
                        const merged = cfg.merge(existing, normalized);
                        if (merged === false) {
                            // ignore new; keep existing
                            return existing.id;
                        }
                        // replace in lane & store (same id retained)
                        replaceInLanes(existing.id, merged);
                        await store.update(existing.id, merged);
                        bus.call("onItemEnqueue", merged);
                        requestDrain();
                        return existing.id;
                    }
                }
                // otherwise ignore duplicates
                return existingId;
            }
            dedupe.set(normalized.meta.dedupeKey, normalized.id);
        }

        // Push into lane + persist
        lanes[toLane(normalized.meta.priority || "normal")].push(normalized);
        normalizeLaneOrder();
        await store.put(normalized);

        stats.bytesQueued += normalized.meta.bytes | 0;
        stats.queuedTotal++;
        sizeSig.set(totalQueued());
        bus.call("onItemEnqueue", normalized);
        broadcastWake();
        requestDrain();
        return normalized.id;
    }

    function evictOneOldest() {
        for (let li = 2; li >= 0; li--) {
            if (lanes[li].length > 0) {
                const victim = lanes[li].shift();
                if (victim) {
                    store.del(victim.id);
                    if (victim.meta && victim.meta.dedupeKey) dedupe.delete(victim.meta.dedupeKey);
                    stats.dropped.capacity++;
                    sizeSig.set(totalQueued());
                    return true;
                }
            }
        }
        return false;
    }
    function evictOldestForBytes(extraBytes) {
        let freed = 0;
        for (let li = 2; li >= 0 && freed < extraBytes; li--) {
            while (lanes[li].length > 0 && freed < extraBytes) {
                const victim = lanes[li].shift();
                if (!victim) break;
                freed += victim.meta.bytes | 0;
                store.del(victim.id);
                if (victim.meta && victim.meta.dedupeKey) dedupe.delete(victim.meta.dedupeKey);
                stats.dropped.bytes++;
            }
        }
        sizeSig.set(totalQueued());
        return freed >= extraBytes;
    }
    function findInLanes(id) {
        for (let li = 0; li < 3; li++) {
            const idx = lanes[li].findIndex((j) => j.id === id);
            if (idx >= 0) return lanes[li][idx];
        }
        return null;
    }
    function replaceInLanes(id, job) {
        for (let li = 0; li < 3; li++) {
            const idx = lanes[li].findIndex((j) => j.id === id);
            if (idx >= 0) {
                lanes[li][idx] = job;
                return true;
            }
        }
        return false;
    }

    // ----------------------------------------------------------------------------
    // Drain loop (non-blocking, cooperative slices)
    // ----------------------------------------------------------------------------
    function requestDrain() {
        if (scheduled.value || paused.value) return;
        scheduled.value = true;
        // Coalesce triggers with deferEffects (keeps UI updates after drain in one wave)
        deferEffects(async () => {
            try {
                await scheduler.loop(stepSlice);
            } finally {
                scheduled.value = false;
            }
        }); // UPDATED: effect wave coalescing
    }

    function runnableNow(job) {
        const t = job.meta.nextAt | 0;
        if (t && Date.now() < t) return false;
        if (job.meta.expiresAt && Date.now() > job.meta.expiresAt) return false;
        return true;
    }
    function agingPromote(li, lane) {
        // Simple aging: if oldest waited > 2*slice, try to promote (except high)
        if (lane === L.high) return;
        const first = lanes[lane][0];
        if (!first) return;
        const waited = Date.now() - (first.meta.createdAt | 0);
        if (waited > Math.max(40, cfg.sliceMs * 2)) {
            // promote to next higher lane
            const j = lanes[lane].splice(li, 1)[0];
            lanes[lane - 1].push(j);
        }
    }

    async function stepSlice() {
        if (paused.value) return false;

        isFlushingSig.set(true);

        // Manually drop TTL expired (budget-friendly: small pass per slice)
        for (let lane = 0; lane < 3; lane++) {
            let i = 0;
            while (i < lanes[lane].length && now() < now() + 1) {
                // tiny guard
                const j = lanes[lane][i];
                if (j.meta.expiresAt && Date.now() > j.meta.expiresAt) {
                    lanes[lane].splice(i, 1);
                    stats.dropped.ttl++;
                    store.del(j.id);
                    if (j.meta.dedupeKey) dedupe.delete(j.meta.dedupeKey);
                    sizeSig.set(totalQueued());
                    bus.call("onItemDrop", j, { reason: "ttl" });
                    continue;
                }
                i++;
            }
        }

        // pick runnable by lanes with per-lane concurrency and rate tokens
        let dispatched = 0;
        const order = isOnline() ? [L.high, L.normal, L.low] : []; // if offline, we will pause below
        for (let k = 0; k < order.length; k++) {
            const lane = order[k];
            while (lanes[lane].length > 0 && inLane[lane] < (cfg.lanes[lane === 0 ? "high" : lane === 1 ? "normal" : "low"].concurrency | 0)) {
                const job = lanes[lane][0];
                if (!runnableNow(job)) {
                    agingPromote(0, lane);
                    break;
                }
                if (!takeToken()) break; // rate limited for this slice

                // Pop and dispatch
                lanes[lane].shift();

                // Crash-safe: pre-commit attempts & backoff deadline BEFORE dispatch
                job.meta.attempts = (job.meta.attempts | 0) + 1;
                const bf = job.meta.backoff || { baseMs: 500, factor: 2, jitter: [50, 200] };
                // nextAt will be set again only on failure (here we just persist attempts quickly)
                await store.update(job.id, job);

                // Start
                inLane[lane]++;
                inFlightSig.set(inFlightSig() + 1);
                inflight.set(job.id, { item: job, lane, startedAt: Date.now() });
                bus.call("onItemDispatch", job);

                // Dispatch (never block the slice: we attach continuations)
                dispatch(job).then(
                    (ok) => handleResult(job, lane, ok),
                    (err) => handleResult(job, lane, { ok: false, error: err })
                );

                dispatched++;
                if (dispatched >= 250) break; // hard bound per slice
            }
        }

        // backoff gauge for watchers
        backoffUntilSig.set(nextBackoffAt());

        // If offline or nothing dispatched and nothing inflight → stop this slice
        const moreWork = totalQueued() > 0 || inflight.size > 0;
        if (!moreWork) {
            isFlushingSig.set(false);
            bus.call("onDrain");
        }
        return moreWork;
    }

    function jittered(ms, j) {
        const a = (Array.isArray(j) && j[0]) | 0,
            b = (Array.isArray(j) && j[1]) | 0;
        const r = a + Math.random() * Math.max(0, b - a);
        return Math.max(0, ms + r);
    }

    async function handleResult(job, lane, res) {
        // ensure counters decrease
        const rec = inflight.get(job.id);
        inflight.delete(job.id);
        inLane[lane] = Math.max(0, (inLane[lane] | 0) - 1);
        inFlightSig.set(Math.max(0, inFlightSig() - 1));

        // Offline/online fast checks
        if (res && res.ok === true && res.acked !== false) {
            // success → delete + stats
            await store.del(job.id);
            if (job.meta && job.meta.dedupeKey) dedupe.delete(job.meta.dedupeKey);
            sizeSig.set(totalQueued());
            if (rec) {
                const lat = Date.now() - (job.meta.createdAt | 0);
                stats._ackSum += lat;
                stats._ackN++;
                stats.ackLatencyAvgMs = Math.round(stats._ackSum / stats._ackN);
                stats.bytesAcked += job.meta.bytes | 0;
            }
            bus.call("onItemAck", job, res);
        } else {
            // failure -> schedule retry or drop
            const attempts = job.meta.attempts | 0;
            if (attempts >= (job.meta.maxAttempts | 0)) {
                // poison queue
                await store.del(job.id);
                if (job.meta.dedupeKey) dedupe.delete(job.meta.dedupeKey);
                stats.dropped.attempts++;
                sizeSig.set(totalQueued());
                bus.call("onItemDrop", job, { reason: "attempts", error: res && res.error });
            } else {
                // compute backoff
                const bo = job.meta.backoff || { baseMs: 500, factor: 2, jitter: [50, 200] };
                const delayMs = jittered(bo.baseMs * Math.pow(bo.factor, Math.max(0, attempts - 1)), bo.jitter);
                const retryAt = Date.now() + delayMs;
                job.meta.nextAt = retryAt;
                await store.update(job.id, job);
                stats.retries++;
                // push back into same lane (will be picked after nextAt)
                lanes[lane].push(job);
                normalizeLaneOrder();
                sizeSig.set(totalQueued());
                bus.call("onItemRetry", job, { retryAt, error: res && res.error });
            }
        }

        // report errors for DX
        if (res && res.ok === false && res.error) {
            lastErrorSig.set({ item: { id: job.id, kind: job.kind }, error: String(res.error) });
            bus.call("onError", res.error, job);
        }

        // wake next wave quickly
        requestDrain();
    }

    // ----------------------------------------------------------------------------
    // Dispatchers (HTTP / WS / custom)
    // ----------------------------------------------------------------------------
    async function dispatch(job) {
        if (paused.value === true) return { ok: false, error: "paused" };
        if (!isOnline()) return { ok: false, error: "offline" };

        if (job.kind === "http") {
            const fn = typeof cfg.http.dispatcher === "function" ? cfg.http.dispatcher : defaultHttpDispatcher;
            return fn(job, cfg.http);
        }
        if (job.kind === "ws") {
            const fn = typeof cfg.ws.dispatcher === "function" ? cfg.ws.dispatcher : defaultWsDispatcher;
            return fn(job, cfg.ws);
        }
        // custom-kind plugin
        const ok = bus.call("onCustomDispatch", job);
        return ok === false ? { ok: false, error: "custom_dispatch_veto" } : { ok: true, acked: true };
    }

    // HTTP default (best-effort idempotency header)
    async function defaultHttpDispatcher(job, httpCfg) {
        try {
            const p = job.payload || {};
            const url = p.url || p.href;
            if (!url) return { ok: false, error: "no_url" };
            const headers = Object.assign({}, p.headers || {});
            if (httpCfg && httpCfg.idempotencyHeader) {
                headers[httpCfg.idempotencyHeader] = String(job.meta.idempotencyKey || job.id);
            }
            const method = (p.method || "POST").toUpperCase();
            const body = p.body != null ? (typeof p.body === "string" ? p.body : JSON.stringify(p.body)) : undefined;
            const res = await fetch(url, { method, headers, body, credentials: p.credentials || "same-origin" });
            if (res.status >= 200 && res.status < 300) return { ok: true, acked: true };
            if (res.status === 409 || res.status === 412) return { ok: true, acked: true }; // idempotent replay
            if (res.status === 429 || res.status >= 500) return { ok: false, error: `http_${res.status}` };
            return { ok: false, error: `http_${res.status}` };
        } catch (e) {
            return { ok: false, error: e };
        }
    }

    // WS default: RawNode WS client preferred (emitALO / emitAck); native WS fallback
    async function defaultWsDispatcher(job, wsCfg) {
        try {
            const p = job.payload || {};
            const ws = p.ws || G.__rawnodeWS || null; // let callers pass ws or attach one globally
            const event = p.event || p.name || p.topic; // simple field normalization
            const data = p.data;

            if (!ws || !event) return { ok: false, error: "no_ws_or_event" };

            // Prefer ALO path if client exposes it (matches Live runtime)  :contentReference[oaicite:7]{index=7}
            if (typeof ws.emitALO === "function") {
                await ws.emitALO(event, data, { topic: event, deadlineMs: wsCfg.ackTimeoutMs | 0 || 1500 });
                return { ok: true, acked: true };
            }
            // Legacy ack variant
            if (typeof ws.emitAck === "function") {
                const ok = await ws.emitAck(event, data, wsCfg.ackTimeoutMs | 0 || 1500);
                return { ok: !!ok, acked: !!ok };
            }
            // Fire-and-forget (AMO) fallback
            if (typeof ws.emit === "function") {
                try {
                    ws.emit(event, data);
                    return { ok: true, acked: true };
                } catch {}
            }
            // Native WebSocket (send JSON frame compatible with server adaptor)   :contentReference[oaicite:8]{index=8}
            if (typeof ws.send === "function") {
                const pkt = { t: "e", n: String(event), d: data, id: job.meta.idempotencyKey || job.id };
                ws.send(JSON.stringify(pkt));
                // Best-effort system ack bridge (optional): POST @@sys/ack?id=...     :contentReference[oaicite:9]{index=9}
                if (wsCfg && wsCfg.ackBridgeUrl) {
                    try {
                        fetch(wsCfg.ackBridgeUrl, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: pkt.id }) });
                    } catch {}
                }
                return { ok: true, acked: true };
            }
            return { ok: false, error: "ws_unsupported" };
        } catch (e) {
            return { ok: false, error: e };
        }
    }

    // ----------------------------------------------------------------------------
    // Controls
    // ----------------------------------------------------------------------------
    function pause() {
        paused.value = true;
    }
    function resume() {
        if (paused.value === true) {
            paused.value = false;
            requestDrain();
        }
    }

    async function flush(opts = { untilIdle: true }) {
        // Opportunistic aggressive drain while honoring time slices.
        const untilIdle = !!(opts && opts.untilIdle);
        do {
            const more = await scheduler.loop(stepSlice);
            if (!untilIdle || more !== true) break;
        } while (totalQueued() > 0 || inflight.size > 0);
    }

    async function clear({ filter } = {}) {
        // Remove queued (not in-flight) items by predicate
        for (let li = 0; li < 3; li++) {
            const keep = [];
            for (let i = 0; i < lanes[li].length; i++) {
                const j = lanes[li][i];
                if (typeof filter === "function" && filter(j) !== true) {
                    keep.push(j);
                    continue;
                }
                await store.del(j.id);
                if (j.meta && j.meta.dedupeKey) dedupe.delete(j.meta.dedupeKey);
            }
            lanes[li] = keep;
        }
        sizeSig.set(totalQueued());
    }

    // Browser connectivity
    if (typeof addEventListener === "function") {
        addEventListener("online", () => requestDrain());
    }

    // Optional DOM gate helper: wraps a function in deferDOM’s pause/resume
    async function withDomGate(fn) {
        if (!deferDomMod || typeof deferDomMod.deferMorph !== "function") return fn();
        return deferDomMod.deferMorph(fn); // pauses observers and resumes safely  :contentReference[oaicite:10]{index=10}
    }

    // Events (tiny)
    const listeners = new Map();
    function on(name, fn) {
        if (!listeners.has(name)) listeners.set(name, new Set());
        listeners.get(name).add(fn);
        return api;
    }
    function off(name, fn) {
        const s = listeners.get(name);
        if (s) s.delete(fn);
        return api;
    }
    function emit(name, payload) {
        const s = listeners.get(name);
        if (!s) return;
        s.forEach((fn) => {
            try {
                fn(payload);
            } catch {}
        });
    }

    // Bridge plugin lifecycle to events for developer DX
    bus.use({
        onItemEnqueue(j) {
            emit("enqueue", j);
        },
        onItemDispatch(j) {
            emit("dispatch", j);
        },
        onItemAck(j) {
            emit("ack", j);
            emit("progress", { size: sizeSig(), inFlight: inFlightSig() });
        },
        onItemRetry(j, info) {
            emit("retry", { item: j, info });
        },
        onItemDrop(j, info) {
            emit("drop", { item: j, info });
        },
        onDrain() {
            emit("drain");
        },
        onError(err, j) {
            emit("error", { err, item: j });
        },
    });

    // Public API
    const api = {
        // queue ops
        enqueue,
        pause,
        resume,
        flush,
        clear,
        // hooks/events
        on,
        off,
        use: (p) => bus.use(p),
        // signals for bindings
        signals: { size: sizeSig, inFlight: inFlightSig, isFlushing: isFlushingSig, backoffUntil: backoffUntilSig, lastError: lastErrorSig },
        // config at runtime
        setQueueScheduler,
        // info/stats
        info: () => ({
            online: isOnline(),
            storage: cfg.storage,
            lanes: { high: lanes[0].length, normal: lanes[1].length, low: lanes[2].length },
            inFlight: inflight.size,
            scheduler: scheduler.get(),
        }),
        stats: () => Object.assign({}, stats),
        // DOM integration helper
        withDomGate,
    };

    return api;
}

// ----------------------------------------------------------------------------
// Tiny IIFE/UMD wrapper (kept consistent with repo pattern)
// ----------------------------------------------------------------------------
(function (root, factory) {
    if (typeof define === "function" && define.amd) define([], factory);
    else if (typeof module === "object" && module.exports) module.exports = { createOfflineQueue: factory().createOfflineQueue };
    else {
        const api = factory();
        root.RawNodeReactive = root.RawNodeReactive || {};
        root.RawNodeReactive.OfflineQueue = api;
    }
})(typeof globalThis !== "undefined" ? globalThis : typeof window !== "undefined" ? window : this, function () {
    return { createOfflineQueue };
});

```


6. cache-observer.js: resources/assets/js/reactive/libs/cache-observer.js

```js
 /* eslint-env browser, node */
"use strict";

// resources/assets/js/reactive/libs/cache-observer.js (vNext)
/**
 * //resources/assets/js/reactive/libs/cache-observer.js
 * @module cache-observer
 * -----------------------------------------------------------------------------
 * @description
 * - Observer API for RawNode-Reactive cache.
 * -----------------------------------------------------------------------------
 */

// ─────────────────────────────────────────────────────────────────────────────
// Imports (all local, zero‑dep)
import { signal, effect, batch, onCleanup } from "./effect-shim.js"; // signals/effects
import { now as _now, timeSlice, setHelpersPolicy, getHelpersPolicy, stableStringify } from "./helpers.js";
// Align with stack-wide scheduler/lanes used by router/directives/bindings.  :contentReference[oaicite:21]{index=21}

const randId = () => Math.random().toString(36).slice(2, 10);

const INSTANCE_ID = randId();

// ─────────────────────────────────────────────────────────────────────────────
// Tiny plugin bus (legacy-compatible).  (kept + used by observer)             // UPDATED
export function createObserverBus() {
    const plugs = new Set();
    function use(p) {
        if (p && typeof p === "object") plugs.add(p);
        return () => plugs.delete(p);
    }
    function call(name, ...args) {
        for (const p of plugs) {
            const fn = p && p[name];
            if (typeof fn === "function") {
                try {
                    if (fn(...args) === false) return false;
                } catch {}
            }
        }
        return true;
    }
    return { use, call };
}

// ─────────────────────────────────────────────────────────────────────────────
// Utilities
const G = typeof globalThis !== "undefined" ? globalThis : typeof window !== "undefined" ? window : {};
const HAS_BC = typeof G.BroadcastChannel === "function";
const HAS_LS = typeof localStorage !== "undefined";
//const randId = () => Math.random().toString(36).slice(2, 10);
const SAME = (a, b) => a === b;
const clamp = (n, lo, hi) => (n < lo ? lo : n > hi ? hi : n);
const isFn = (v) => typeof v === "function";
const isObj = (v) => v != null && typeof v === "object";
const asStr = (v) => (v == null ? "" : String(v));
const monotonicNow = () => _now();

// schedule once according to mode (microtask/raf/idle); mirrors stack policy.
function yieldOnce(mode) {
    if (mode === "raf" && typeof G.requestAnimationFrame === "function") {
        return new Promise((r) => G.requestAnimationFrame(() => r()));
    }
    if (mode === "idle" && typeof G.requestIdleCallback === "function") {
        return new Promise((r) => G.requestIdleCallback(() => r(), { timeout: 50 }));
    }
    return Promise.resolve(); // microtask
}

// Minimal glob → RegExp (supports '*' only; fast path)
function globToRe(glob) {
    const s = String(glob)
        .replace(/[.+^${}()|[\]\\]/g, "\\$&")
        .replace(/\*/g, ".*?");
    return new RegExp("^" + s + "$");
}

// ─────────────────────────────────────────────────────────────────────────────
// Observer
export function createCacheObserver(cache, userOpts = {}) {
    if (!cache || typeof cache.get !== "function" || typeof cache.set !== "function") {
        throw new Error("[cache-observer] cache with get/set required");
    }

    // Policy: keep in sync with helpers policy (shared across DOM/router).      :contentReference[oaicite:23]{index=23}
    const globalPol = getHelpersPolicy && getHelpersPolicy();
    const cfg = Object.assign(
        {
            schedule: (globalPol && globalPol.mode) || "microtask",
            budgetMs: (globalPol && globalPol.sliceMs) || 7,
            emitHits: true,
            persist: false, // { key?:string, throttleMs?:number }
            crossTab: false, // { channel?: string }
            fetcher: null, // (key, prev, meta, signal) => Promise<any>
            plugins: [],
            debug: false,
        },
        userOpts || {}
    );
    const POLICY = { mode: cfg.schedule, budgetMs: clamp(cfg.budgetMs | 0 || 7, 1, 50) };
    setHelpersPolicy && setHelpersPolicy({ mode: POLICY.mode, sliceMs: POLICY.budgetMs }); // cooperative with rest of stack

    // ─── State
    const version = signal(0); // bumps on structural changes (clear/restore)
    const metricsSig = signal({}); // light snapshot for UI overlays
    const listenersCount = signal(0);

    // value signals per exact key
    /** @type {Map<string, ReturnType<typeof signal>>} */
    const keySignals = new Map();

    // pattern/tag observers → output object {key:value}
    /** @type {Set<{ kind:'glob'|'prefix'|'predicate'|'tag', match:Function, sig: any, lane:number }>} */
    const patternObservers = new Set();

    // tag index: tag -> Set(keys)
    const tagIndex = new Map();

    // instrumentation bookeeping
    const seenKeys = new Set(); // for update vs set
    const lastValue = new Map(); // key -> last value (for watch(meta.prev))
    const inFlight = new Map(); // key -> { p:Promise, ac:AbortController }

    // event queue: lanes [high, normal, low]
    const lanes = [[], [], []]; // each item = () => void
    const LOW = 2,
        NORMAL = 1,
        HIGH = 0;
    const coalesceLow = new Map(); // eventKey -> () => void
    let scheduled = false,
        paused = false;

    // bus & plugins (never throw), matches Live/WS style.                        :contentReference[oaicite:24]{index=24} :contentReference[oaicite:25]{index=25}
    const bus = createObserverBus();
    for (const p of cfg.plugins || []) bus.use(p);

    // metrics
    const counters = Object.create(null);
    const last = { event: null, key: null, dt: 0 };
    const HIST_B = [0.1, 0.25, 0.5, 1, 2, 4, 8, 16, 33, 50, 100];
    const hist = Object.create(null);
    function bump(ev, dt) {
        counters[ev] = (counters[ev] | 0) + 1;
        last.event = ev;
        last.dt = dt;
        if (!hist[ev]) hist[ev] = HIST_B.map(() => 0);
        let i = 0;
        while (i < HIST_B.length && dt > HIST_B[i]) i++;
        hist[ev][i] = (hist[ev][i] | 0) + 1;
        metricsSig.set({ counts: { ...counters }, last: { ...last } });
        try {
            bus.call("onMetric", { counts: counters, ev, dt });
        } catch {}
    }

    // helpers
    const laneIdx = (n) => (n === "high" ? 0 : n === "low" ? 2 : 1);
    function enqueue(fn, lane = NORMAL) {
        if (paused === true) return;
        if (lane === LOW) {
            const id = fn.__id; // optional coalesce id
            if (id) {
                coalesceLow.set(id, fn);
            } else {
                lanes[LOW].push(fn);
            }
        } else {
            lanes[lane].push(fn);
        }
        if (scheduled === false) {
            scheduled = true;
            (async () => {
                try {
                    await drain();
                } finally {
                    scheduled = false;
                }
            })();
        }
    }
    async function drain() {
        do {
            const start = monotonicNow();
            let did = 0;

            // merge coalesced low events (last‑write‑wins)
            if (coalesceLow.size) {
                coalesceLow.forEach((fn) => lanes[LOW].push(fn));
                coalesceLow.clear();
            }

            // fair round‑robin: high → normal → low
            for (let L of [HIGH, NORMAL, LOW]) {
                const q = lanes[L];
                while (q.length) {
                    const fn = q.shift();
                    try {
                        fn && fn();
                    } catch (e) {
                        try {
                            bus.call("onError", e);
                        } catch {}
                    }
                    did++;
                    if (monotonicNow() - start >= POLICY.budgetMs) break;
                }
                if (monotonicNow() - start >= POLICY.budgetMs) break;
            }
            if (lanes[HIGH].length || lanes[NORMAL].length || lanes[LOW].length) {
                await yieldOnce(POLICY.mode);
            } else break;
            // simple backpressure: drop duplicate low-lane hit/miss by coalescing (already handled)
        } while (true);
    }

    // ─── Key signal get/create
    function sigForKey(k) {
        let s = keySignals.get(k);
        if (!s) {
            s = signal(cache.get(k));
            keySignals.set(k, s);
        }
        return s;
    }

    // ─── Pattern observer handle
    function mkPatternObserver(match, lane) {
        const out = signal(Object.create(null));
        const rec = { kind: "predicate", match, sig: out, lane };
        patternObservers.add(rec);
        listenersCount.set(listenersCount() + 1);
        // initial fill (cooperative scan)
        (async () => {
            const raw = cache._raw && cache._raw.keys ? Array.from(cache._raw.keys()) : Array.from(seenKeys);
            let i = 0;
            const len = raw.length;
            while (i < len) {
                const start = monotonicNow();
                do {
                    const k = raw[i++];
                    const v = cache.get(k);
                    if (match(k, v)) {
                        const cur = out();
                        const next = Object.assign({}, cur, { [k]: v });
                        out.set(next);
                    }
                } while (i < len && monotonicNow() - start < POLICY.budgetMs);
                if (i < len) await yieldOnce(POLICY.mode);
            }
        })();
        return {
            value: out,
            stop() {
                patternObservers.delete(rec);
                listenersCount.set(Math.max(0, listenersCount() - 1));
            },
        };
    }

    // ─── Emit helpers
    function emit(ev, payload, lane = NORMAL) {
        const t0 = monotonicNow();
        enqueue(() => {
            try {
                bus.call("onEvent", { ev, payload });
            } catch {}
            bump(ev, monotonicNow() - t0);
        }, lane);
    }

    // ─── Instrument cache (non-destructive)
    const orig = {
        get: cache.get && cache.get.bind(cache),
        set: cache.set && cache.set.bind(cache),
        del: cache.del && cache.del.bind(cache),
        has: cache.has && cache.has.bind(cache),
        clear: cache.clear && cache.clear.bind(cache),
        invalidate: cache.invalidate && cache.invalidate.bind(cache),
        info: cache.info && cache.info.bind(cache),
    };

    cache.get = function observedGet(k) {
        const v = orig.get(k);
        if (v != null) {
            if (cfg.emitHits === true) {
                const f = () => emit("hit", { key: k, value: v }, LOW);
                f.__id = "hit:" + k;
                enqueue(f, LOW);
            }
            // fast-path value signal
            const s = keySignals.get(k);
            if (s && s() !== v) s.set(v);
            return v;
        }
        // TTL-aware expire detection when info() exists
        if (orig.info) {
            try {
                const i = orig.info(k);
                if (i && i.ttl > 0 && i.age >= i.ttl) emit("expire", { key: k, age: i.age, ttl: i.ttl }, LOW);
            } catch {}
        }
        enqueue(() => emit("miss", { key: k, ts: Date.now() }, LOW));
        return v;
    };

    cache.set = function observedSet(k, v, ttl = 0, swr = 0) {
        const existed = orig.has ? !!orig.has(k) : seenKeys.has(k);
        const prev = lastValue.get(k);
        const r = orig.set(k, v, ttl, swr);
        seenKeys.add(k);
        lastValue.set(k, v);

        // tags (optional meta on value: { __tags:[] })
        try {
            const tags = v && v.__tags && Array.isArray(v.__tags) ? v.__tags.slice(0) : null;
            if (tags) {
                for (const t of tags) {
                    if (!tagIndex.has(t)) tagIndex.set(t, new Set());
                    tagIndex.get(t).add(k);
                }
            }
        } catch {}

        const ev = existed ? "update" : "set";
        const s = sigForKey(k);
        enqueue(
            () => {
                s.set(v);
                emit(ev, { key: k, value: v, prev }, existed ? NORMAL : HIGH);
            },
            existed ? NORMAL : HIGH
        );

        // pattern observers
        for (const po of patternObservers) {
            const match = po.match;
            const will = !!match(k, v);
            if (will === true) {
                const cur = po.sig();
                if (cur[k] !== v) {
                    const next = Object.assign({}, cur, { [k]: v });
                    const fn = () => po.sig.set(next);
                    if (po.lane === LOW) {
                        fn.__id = "pat:" + k;
                    }
                    enqueue(fn, po.lane);
                }
            }
        }
        return r;
    };

    cache.del = function observedDel(k) {
        const existed = orig.has ? !!orig.has(k) : lastValue.has(k);
        const prev = lastValue.get(k);
        const r = orig.del ? orig.del(k) : cache._raw && cache._raw.delete ? cache._raw.delete(k) : undefined;
        if (existed) {
            lastValue.delete(k);
            seenKeys.delete(k);
            // key signal
            const s = keySignals.get(k);
            if (s) enqueue(() => s.set(undefined), NORMAL);
            // tag index cleanup
            tagIndex.forEach((set) => set.delete(k));
            // pattern observers
            for (const po of patternObservers) {
                const cur = po.sig();
                if (Object.prototype.hasOwnProperty.call(cur, k)) {
                    const next = Object.assign({}, cur);
                    delete next[k];
                    enqueue(() => po.sig.set(next), po.lane);
                }
            }
            emit("evict", { key: k, prev }, HIGH);
        }
        return r;
    };

    cache.invalidate = function observedInvalidate(arg) {
        const isPred = typeof arg === "function";
        const target = isPred ? arg : (key) => (arg == null ? true : typeof arg === "string" ? globToRe(arg).test(key) : arg && typeof arg.tag === "string" ? tagIndex.get(arg.tag) && tagIndex.get(arg.tag).has(key) : false);

        const keys = cache._raw && cache._raw.keys ? Array.from(cache._raw.keys()) : Array.from(seenKeys);

        if (orig.invalidate && orig.invalidate !== cache.invalidate) {
  orig.invalidate(arg);
} else {
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (target(k)) orig.del ? orig.del(k) : cache.del(k);
  }
}

        // for (let i = 0; i < keys.length; i++) {
        //     const k = keys[i];
        //     if (target(k)) cache.del(k);
        // }
        emit("invalidate", { matcher: arg }, HIGH);
    };

    cache.clear = function observedClear() {
        if (orig.clear) orig.clear();
        else if (cache._raw && cache._raw.clear) cache._raw.clear();
        keySignals.forEach((s) => s.set(undefined));
        patternObservers.forEach((po) => po.sig.set(Object.create(null)));
        seenKeys.clear();
        lastValue.clear();
        tagIndex.clear();
        version.set(version() + 1);
        emit("clear", {}, HIGH);
    };

    // ─── Persistence (optional)
    const persistCfg = cfg.persist && typeof cfg.persist === "object" ? cfg.persist : cfg.persist ? { key: "rnr-cache", throttleMs: 250 } : null;
    let persistTimer = 0;
    function persistNow() {
        if (!persistCfg || HAS_LS === false) return;
        try {
            const map = cache._raw instanceof Map ? cache._raw : null;
            if (!map) return;
            const dump = {};
            for (const [k, rec] of map.entries()) dump[k] = rec && rec.v !== undefined ? rec.v : rec; // let cache decide shape
            localStorage.setItem(persistCfg.key || "rnr-cache", stableStringify(dump));
            emit("persist", { size: Object.keys(dump).length }, NORMAL);
        } catch (e) {
            emit("error", { where: "persist", error: String((e && e.message) || e) }, HIGH);
        }
    }
    function schedulePersist() {
        if (!persistCfg) return;
        try {
            clearTimeout(persistTimer);
        } catch {}
        persistTimer = setTimeout(persistNow, persistCfg.throttleMs | 0 || 250);
    }

    // ─── Cross-tab (optional): broadcast coarse invalidations/revalidations
    let bc = null;
    if (cfg.crossTab) {
        try {
            if (HAS_BC) bc = new BroadcastChannel((cfg.crossTab && cfg.crossTab.channel) || "rnr-cache");
            if (bc) {
                bc.onmessage = (e) => {
  const msg = e && e.data;
  if (!msg || msg.scope !== "rnr-cache") return;

  // 🔒 Ignore our own broadcast
  if (msg.from === INSTANCE_ID) return;

  if (msg.kind === "invalidate") cache.invalidate(msg.matcher);
  if (msg.kind === "revalidate") revalidate(msg.matcher).catch(() => {});
};

                // bc.onmessage = (e) => {
                //     const msg = e && e.data;
                //     if (!msg || msg.scope !== "rnr-cache") return;
                //     if (msg.kind === "invalidate") cache.invalidate(msg.matcher);
                //     if (msg.kind === "revalidate") revalidate(msg.matcher).catch(() => {});
                // };
                // if (msg.from === INSTANCE_ID) return;
                // // if (msg.kind === "invalidate") cache.invalidate(msg.matcher);
                // // if (msg.kind === "revalidate") revalidate(msg.matcher).catch(() => {});
            } else if (HAS_LS) {
                window.addEventListener("storage", (e) => {
  if (e.key !== "__rnr_cache_msg" || !e.newValue) return;

  try {
    const m = JSON.parse(e.newValue);
    if (!m || m.scope !== "rnr-cache") return;

    // 🔒 Ignore our own broadcast
    if (m.from === INSTANCE_ID) return;

    cache.invalidate(m.matcher);
  } catch {}
});

                // window.addEventListener("storage", (e) => {
                //     if (e.key === "__rnr_cache_msg") {
                //         try {
                //             const m = JSON.parse(String(e.newValue || ""));
                //             if (m && m.scope === "rnr-cache") cache.invalidate(m.matcher);
                //         } catch {}
                //     }
                // });
            }
        } catch {}
    }
    function broadcast(kind, matcher) {
        if (!cfg.crossTab) return;
        //const msg = { scope: "rnr-cache", kind, matcher };
        const msg = {
  scope: "rnr-cache",
  from: INSTANCE_ID,
  kind,
  matcher
};

        if (bc) {
            try {
                bc.postMessage(msg);
            } catch {}
        } else if (HAS_LS) {
            try {
                localStorage.setItem("__rnr_cache_msg", JSON.stringify(msg));
            } catch {}
        }
    }

    // ─── Observe APIs
    function on(eventName, handler, opts) {
        const lane = laneIdx(opts && opts.lane);
        const wrapped = (p) => enqueue(() => handler(p), lane);
        const off = bus.use({
            onEvent({ ev, payload }) {
                if (ev === eventName) wrapped(payload);
            },
        });
        listenersCount.set(listenersCount() + 1);
        return () => {
            try {
                off();
            } catch {}
            listenersCount.set(Math.max(0, listenersCount() - 1));
        };
    }

    function observe(keyOrMatcher, opts) {
        const lane = laneIdx(opts && opts.lane);
        // tag
        if (isObj(keyOrMatcher) && typeof keyOrMatcher.tag === "string") {
            const tag = keyOrMatcher.tag;
            const match = (k, v) => (tagIndex.get(tag) ? tagIndex.get(tag).has(k) : false);
            return mkPatternObserver(match, lane);
        }
        // predicate
        if (typeof keyOrMatcher === "function") {
            const match = (k, v) => !!keyOrMatcher({ key: k, value: v });
            return mkPatternObserver(match, lane);
        }
        // glob/prefix
        const str = String(keyOrMatcher || "");
        if (str.includes("*")) {
            const re = globToRe(str);
            const match = (k) => re.test(k);
            return mkPatternObserver(match, lane);
        }
        if (str.endsWith(":") || str.endsWith("*")) {
            const pre = str.replace(/\*+$/, "");
            const match = (k) => k.startsWith(pre);
            return mkPatternObserver(match, lane);
        }
        // exact key
        const s = sigForKey(str);
        const init = { value: s, stop: () => {} };
        listenersCount.set(listenersCount() + 1);
return {
  ...init,
  stop() {
    listenersCount.set(Math.max(0, listenersCount() - 1));
  }
};

        // listenersCount.set(listenersCount() + 1);
        // onCleanup(() => listenersCount.set(Math.max(0, listenersCount() - 1)));
        // return init;
    }

    function select(selector, deps, opts) {
        const lane = laneIdx(opts && opts.lane);
        const structural = !!(opts && opts.structural);
        const eq = isFn(opts && opts.equals) ? opts.equals : structural ? (a, b) => stableStringify(a) === stableStringify(b) : SAME;

        // gather input signals
        /** @type {Array<[string, ReturnType<typeof signal>]>} */
        const inputs = [];
        const addKey = (k) => {
            const s = sigForKey(k);
            inputs.push([k, s]);
        };
        if (!deps) {
            // heuristic: assume selector will call get() below; we still give it a closure
        } else if (Array.isArray(deps)) {
            deps.forEach((d) => {
                if (isObj(d) && typeof d.tag === "string") {
                    const t = d.tag;
                    const set = tagIndex.get(t) || new Set();
                    set.forEach((k) => addKey(k));
                } else addKey(String(d));
            });
        } else if (typeof deps === "string") addKey(deps);

        const out = signal(undefined);
        const compute = () => {
            const get = (k) => (keySignals.get(k) ? keySignals.get(k)() : cache.get(k));
            const next = selector(get);
            if (!eq(out(), next)) out.set(next);
        };

        // wire effects across inputs; still handle late bindings (dep-less selectors)
        if (inputs.length) {
            inputs.forEach(([, s]) =>
                effect(() => {
                    s();
                    enqueue(compute, lane);
                })
            );
        } else {
            // run once per structural cache change (clear/restore) as fallback
            effect(() => {
                version();
                enqueue(compute, lane);
            });
        }
        // initial compute
        enqueue(compute, lane);
        return out;
    }

    function watch(key, cb, opts) {
        const lane = laneIdx(opts && opts.lane);
        const s = sigForKey(String(key));
        let prev = s();
        const off = s.subscribe((v) => {
            const run = () => {
                try {
                    cb(v, prev, { key });
                } catch (e) {
                    emit("error", { where: "watch", error: String((e && e.message) || e) }, HIGH);
                }
                prev = v;
            };
            if (lane === LOW) {
                run.__id = "watch:" + key;
                enqueue(run, LOW);
            } else enqueue(run, lane);
        });
        listenersCount.set(listenersCount() + 1);
        return () => {
            try {
                off();
            } catch {}
            listenersCount.set(Math.max(0, listenersCount() - 1));
        };
    }

    function misses(cb, opts) {
        return on("miss", cb, opts);
    }

    function metrics() {
        const size = cache._raw && cache._raw.size != null ? cache._raw.size : seenKeys.size;
        return { counts: { ...counters }, hist: { ...hist }, listeners: listenersCount(), size, last: { ...last } };
    }

    async function flush() {
        // drain queues cooperatively
        while (lanes[0].length || lanes[1].length || lanes[2].length || coalesceLow.size) {
            await drain();
            if (lanes[0].length || lanes[1].length || lanes[2].length || coalesceLow.size) await yieldOnce(POLICY.mode);
        }
    }
    function pause() {
        paused = true;
    }
    function resume() {
        paused = false;
        if (lanes[0].length || lanes[1].length || lanes[2].length || coalesceLow.size) {
            scheduled = false;
            enqueue(() => {}, NORMAL);
        }
    }

    function invalidate(keyOrMatcher, opts) {
        cache.invalidate(keyOrMatcher);
        if (opts && opts.broadcast === true) broadcast("invalidate", keyOrMatcher);
    }

    // SWR revalidate (singleflight)
    async function revalidate(keyOrMatcher, opts = {}) {
        if (!isFn(cfg.fetcher)) return;
        const keys = [];
        if (typeof keyOrMatcher === "string") {
            const re = globToRe(keyOrMatcher);
            const all = cache._raw && cache._raw.keys ? Array.from(cache._raw.keys()) : Array.from(seenKeys);
            for (const k of all) if (re.test(k)) keys.push(k);
        } else if (isObj(keyOrMatcher) && typeof keyOrMatcher.tag === "string") {
            const set = tagIndex.get(keyOrMatcher.tag) || new Set();
            set.forEach((k) => keys.push(k));
        } else if (typeof keyOrMatcher === "function") {
            const all = cache._raw && cache._raw.keys ? Array.from(cache._raw.keys()) : Array.from(seenKeys);
            for (const k of all) if (keyOrMatcher(k)) keys.push(k);
        } else keys.push(String(keyOrMatcher));

        const deadline = opts.timeoutMs | 0 || 0;
        const t0 = monotonicNow();
        await timeSlice(
            async function* () {
                for (let i = 0; i < keys.length; i++) {
                    const k = keys[i];
                    if (inFlight.has(k)) {
                        yield;
                        continue;
                    }
                    const ac = typeof AbortController !== "undefined" ? new AbortController() : null;
                    const p = (async () => {
                        try {
                            emit("revalidate", { key: k }, HIGH);
                            const prev = cache.get(k);
                            const v = await cfg.fetcher(k, prev, { age: (orig.info && orig.info(k)) || null }, ac ? ac.signal : undefined);
                            cache.set(k, v);
                            emit("refresh", { key: k, value: v }, NORMAL);
                            if (persistCfg) schedulePersist();
                        } catch (e) {
                            emit("error", { where: "revalidate", key: k, error: String((e && e.message) || e) }, HIGH);
                        } finally {
                            inFlight.delete(k);
                        }
                    })();
                    inFlight.set(k, { p, ac });
                    yield;
                    if (deadline && monotonicNow() - t0 > deadline) break;
                }
            },
            { sliceMs: POLICY.budgetMs, mode: POLICY.mode }
        );

        if (opts && opts.broadcast === true) broadcast("revalidate", keyOrMatcher);
    }

    // ─── Public surface
    return {
        on,
        observe,
        select,
        watch,
        misses,
        metrics,
        flush,
        pause,
        resume,
        invalidate,
        revalidate,
        use: (p) => bus.use(p),
        bus,
    };
}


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

1. resources/assets/js/reactive/libs/storage.js
2. resources/assets/js/reactive/libs/resource.js
3. resources/assets/js/reactive/libs/reactive-map.js
4. resources/assets/js/reactive/libs/offline-queue.js
5. resources/assets/js/reactive/libs/cache-observer.js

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


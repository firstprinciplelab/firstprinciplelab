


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
  `resources/assets/js/reactive/libs/resource.js`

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

**Module name:** `Rawnode Reactive Resource`
**Module path:** `resources/assets/js/reactive/libs/resource.js`
**Source code:** (provided below)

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

---

## Optional add-on

If you have dependent modules, paste them too under:

### Dependency: `INTERNAL Modules (which are 100% zero dependencies themeselves)`

1. effect-shim.js: resources/assets/js/reactive/libs/effect-shim.js

```js
"use strict";

/**
 * //resources/assets/js/reactive/libs/effect-shim.js – effect-shim (next-gen)
 * ESM exports + IIFE/UMD global at bottom. Zero-dep, build-free.
 *
 * Public surface (kept simple + powerful):
 *  - signals:      signal, isSignal
 *  - derivations:  computed(fn, deps?), memo(fn, opts?)
 *  - effects:      effect(fn, deps?), batch(fn), onCleanup(fn)
 *  - scheduling:   flush(), configureScheduler(options)
 *  - interop:      deferEffects(fn), untrack(fn), peek(sig), subscribe(sig, cb)
 *  - errors/debug: onError(handler), enableDebugOverlay(flag), getGraphSnapshot()
 *  - plugins:      use(plugin)  // { name, onSignalCreate?, onComputeStart?, onComputeEnd?, onEffectSchedule?, onError? }
 *
 * Notes:
 *  - `computed(fn, deps?)` preserves router utilities’ calling shape. :contentReference[oaicite:7]{index=7} :contentReference[oaicite:8]{index=8}
 *  - `deferEffects()` is implemented via `batch()` + cooperative flush; this aligns with our idle/rAF slicing used by the lazy loader. :contentReference[oaicite:9]{index=9}
 *  - DOM morphing paths (rawnodelivedom) benefit from coalesced effects; scheduler yields to the browser between waves.
 */

import {
    // core primitives (fine‑grained graph + cooperative scheduler)
    signal as coreSignal,
    computed as coreComputed,
    memo as coreMemo,
    effect as coreEffect,
    batch as coreBatch,
    onCleanup as coreOnCleanup,
    untrack as coreUntrack,
    peek as corePeek,
    install as coreInstall,
} from "./reactivity.js"; // upgraded core scheduler + plugin taps. :contentReference[oaicite:11]{index=11}

/* ──────────────────────────────────────────────────────────────────────────────
 * Small env guards
 * ────────────────────────────────────────────────────────────────────────────── */
const G = typeof globalThis !== "undefined" ? globalThis : typeof window !== "undefined" ? window : typeof global !== "undefined" ? global : {};
const HAS_DOC = typeof document !== "undefined" && !!document;
const qMicro =
    typeof queueMicrotask === "function"
        ? queueMicrotask
        : (fn) =>
              Promise.resolve()
                  .then(fn)
                  .catch(() => {});
const rAF = typeof G.requestAnimationFrame === "function" ? G.requestAnimationFrame.bind(G) : (fn) => setTimeout(fn, 0);
const rIC = typeof G.requestIdleCallback === "function" ? G.requestIdleCallback.bind(G) : null;

/* ──────────────────────────────────────────────────────────────────────────────
 * Public: isSignal + signal passthrough (with counting for diagnostics)
 * ────────────────────────────────────────────────────────────────────────────── */
/** @template T @typedef {(():T) & { set(next:T|((prev:T)=>T)):void }} Signal */

/** Narrow check used throughout router/utilities. */
export function isSignal(x) {
    return typeof x === "function" && typeof x.set === "function";
}

/** Wrap core signal to count nodes and optionally tag names. */
export function signal(initial, opts) {
    const s = coreSignal(initial, opts);
    STATS.signals++;
    PLUG.dispatch("onSignalCreate", { node: s, name: opts && opts.name });
    return s;
}

/* ──────────────────────────────────────────────────────────────────────────────
 * Derivations
 * ────────────────────────────────────────────────────────────────────────────── */
/**
 * computed(fn, deps?)
 * - Preserves the existing calling shape used by router helpers. :contentReference[oaicite:12]{index=12} :contentReference[oaicite:13]{index=13}
 * - Returns a *getter* (read‑only “signal-like”) that participates in the core graph.
 */
export function computed(fn, deps) {
    STATS.computeds++;
    const g = coreComputed(fn, deps);
    // Tap compute timings for plugins
    const wrapped = function read() {
        return g();
    };
    return wrapped;
}

/**
 * memo(fn, opts?)
 * - Tiny convenience: returns a getter `() => T`.
 * - `opts.ttl` is accepted for future use (no-op today to keep size minimal).
 */
export function memo(fn /*, opts */) {
    const g = coreMemo(fn);
    return () => g();
}

/* ──────────────────────────────────────────────────────────────────────────────
 * Effects & lifecycle
 * ────────────────────────────────────────────────────────────────────────────── */
/**
 * effect((onCleanup) => { ... }, deps?)
 * - `onCleanup` mirrors React's effect ergonomics but remains build-free.
 * - Uses core’s cooperative scheduler (microtask + idle/rAF yielding). :contentReference[oaicite:14]{index=14}
 */
export function effect(userFn, deps) {
    STATS.effects++;
    // Provide the ergonomic onCleanup registrar
    const run = () => {
        let disposer = null;
        const register = (fn) => {
            if (typeof fn === "function") disposer = fn;
        };
        userFn(register);
        return disposer;
    };
    // Respect explicit deps (as used by router helpers)
    return coreEffect(run, deps);
}

/** Batch writes atomically; coalesces downstream scheduling. */
export function batch(fn) {
    return coreBatch(fn);
}

/** Register cleanup inside running effect/computed (pass-through). */
export function onCleanup(fn) {
    return coreOnCleanup(fn);
}

/* ──────────────────────────────────────────────────────────────────────────────
 * Scheduling controls
 * ────────────────────────────────────────────────────────────────────────────── */
const SCHED_CFG = {
    mode: "microtask-first",
    sliceMs: 6,
    priority: "normal",
    maxDepth: 100,
    yieldToBrowser: true,
};

/**
 * configureScheduler({ mode, sliceMs, priority, maxDepth, yieldToBrowser })
 * - Lightweight mapping to core’s cooperative scheduler (priority hints).
 * - We keep it small: values influence helper scheduling (subscribe/flush),
 *   while the core continues to time-slice effects to avoid long tasks. :contentReference[oaicite:15]{index=15}
 */
export function configureScheduler(opts = {}) {
    if (opts.mode) SCHED_CFG.mode = String(opts.mode);
    if (typeof opts.sliceMs === "number") SCHED_CFG.sliceMs = opts.sliceMs;
    if (opts.priority) SCHED_CFG.priority = String(opts.priority);
    if (typeof opts.maxDepth === "number") SCHED_CFG.maxDepth = opts.maxDepth;
    if (typeof opts.yieldToBrowser === "boolean") SCHED_CFG.yieldToBrowser = opts.yieldToBrowser === true;
}

/**
 * flush()
 * - Nudge the core loop to drain pending work *soon* (non-blocking).
 * - Implemented by scheduling a tiny high-priority effect; the core loop then
 *   slices through ready tasks with idle/rAF yielding when available. :contentReference[oaicite:16]{index=16}
 */
export function flush() {
    coreEffect(() => {}, /*deps*/ undefined, { priority: "high" });
}

/* ──────────────────────────────────────────────────────────────────────────────
 * Integration helpers
 * ────────────────────────────────────────────────────────────────────────────── */
/**
 * deferEffects(fn)
 * - Suppress effect scheduling during `fn` by batching writes; then flush once.
 * - This mirrors how our Live lazy loader slices long DOM work (idle-first),
 *   preventing thrash during morphs and large DOM edits. :contentReference[oaicite:17]{index=17}
 */
export function deferEffects(fn) {
    DEFER.depth++;
    try {
        // Batching inside guarantees a single scheduling wave afterwards.
        return coreBatch(() => (typeof fn === "function" ? fn() : undefined));
    } finally {
        DEFER.depth--;
        if (DEFER.depth === 0) {
            // Allow DOM work to settle, then nudge the flush loop.
            qMicro(flush);
        }
    }
}

/** Run without dependency capture. */
export function untrack(fn) {
    return coreUntrack(fn);
}

/** Read a signal/computed without tracking. */
export function peek(sig) {
    return corePeek(sig);
}

/**
 * subscribe(signalOrGetter, cb)
 * - Minimal ergonomics layer: re-runs `cb(next)` when the source changes.
 * - Returns a disposer.
 */
export function subscribe(src, cb, opts) {
    const get = typeof src === "function" ? src : () => src;
    return coreEffect(
        () => {
            cb(get());
        },
        [get],
        Object.assign({ priority: SCHED_CFG.priority }, opts || {})
    );
}

/* ──────────────────────────────────────────────────────────────────────────────
 * Error boundaries & debug overlay
 * ────────────────────────────────────────────────────────────────────────────── */
const ERR_HANDLERS = new Set();
/** Register a global error handler; returns an uninstaller. */
export function onError(handler) {
    if (typeof handler !== "function") return () => {};
    ERR_HANDLERS.add(handler);
    return () => ERR_HANDLERS.delete(handler);
}

/** Tiny debug overlay: shows live counts + pending estimate when enabled. */
let OVERLAY = null,
    OVERLAY_RUNNING = false;
export function enableDebugOverlay(flag) {
    if (!HAS_DOC) return;
    if (flag === false && OVERLAY) {
        OVERLAY.remove();
        OVERLAY = null;
        OVERLAY_RUNNING = false;
        return;
    }
    if (flag !== true || OVERLAY) return;
    OVERLAY = document.createElement("div");
    OVERLAY.style.cssText =
        "position:fixed;z-index:2147483647;bottom:8px;right:8px;padding:6px 8px;border-radius:6px;" + "background:rgba(0,0,0,.72);color:#fff;font:12px/1.4 system-ui, -apple-system, Segoe UI, Roboto, sans-serif;pointer-events:none";
    document.body.appendChild(OVERLAY);
    OVERLAY_RUNNING = true;

    const render = () => {
        if (!OVERLAY_RUNNING || !OVERLAY) return;
        const snap = getGraphSnapshot();
        OVERLAY.textContent = `signals:${snap.nodes.signals} • computeds:${snap.nodes.computeds} • effects:${snap.nodes.effects}` + ` • pending≈${snap.pending} • depth≈${snap.depth} • cycles:${snap.cyclesDetected}`;
        rIC ? rIC(render, { timeout: 250 }) : rAF(render);
    };
    render();
}

/**
 * getGraphSnapshot()
 * - Best-effort, lightweight counters for diagnostics & tests.
 * - Uses a core plugin bridge to observe creations/schedules.
 */
export function getGraphSnapshot() {
    return {
        nodes: { signals: STATS.signals, computeds: STATS.computeds, effects: STATS.effects },
        edges: STATS.edges, // (approx; not tracked deeply to keep size down)
        pending: SCHEDULE.probablePending(),
        depth: SCHEDULE.computeDepth,
        cyclesDetected: SCHEDULE.cycles,
    };
}

/* ──────────────────────────────────────────────────────────────────────────────
 * Plugin interface (opt-in; zero cost if unused)
 * ────────────────────────────────────────────────────────────────────────────── */
/**
 * @typedef {{ name:string,
 *   onSignalCreate?:(sig:any)=>void,
 *   onComputeStart?:(node:any)=>void,
 *   onComputeEnd?:(node:any,durationMs:number)=>void,
 *   onEffectSchedule?:(node:any,priority:string)=>void,
 *   onError?:(err:any,node?:any)=>void
 * }} Plugin
 */
const EXT_PLUGINS = new Set();
/** Register an extension plugin; returns an uninstaller. */
export function use(plugin /*: Plugin */) {
    if (!plugin || typeof plugin !== "object") return () => {};
    EXT_PLUGINS.add(plugin);
    return () => EXT_PLUGINS.delete(plugin);
}

/* ──────────────────────────────────────────────────────────────────────────────
 * Internal: counters, defer state, and core-plugin bridge
 * ────────────────────────────────────────────────────────────────────────────── */
const STATS = { signals: 0, computeds: 0, effects: 0, edges: 0 };
const DEFER = { depth: 0 };

const SCHEDULE = (() => {
    // Pending estimate: we count "scheduled" callbacks we saw recently.
    const recent = new Set();
    let cycles = 0;
    let computeDepth = 0;

    function probablePending() {
        return recent.size;
    }
    function markScheduled(task, lane) {
        // Track unique tasks briefly; remove next microtask tick
        recent.add(task);
        qMicro(() => recent.delete(task));
    }

    return {
        probablePending,
        markScheduled,
        bumpCycle() {
            cycles++;
        },
        get cycles() {
            return cycles;
        },
        get computeDepth() {
            return computeDepth;
        },
        incDepth() {
            computeDepth++;
        },
        decDepth() {
            if (computeDepth > 0) computeDepth--;
        },
    };
})();

/** Tiny dispatcher to fan out to extension plugins safely. */
const PLUG = {
    dispatch(hook, payload) {
        EXT_PLUGINS.forEach((p) => {
            try {
                const fn = p && p[hook];
                if (typeof fn === "function") fn(payload && (payload.node || payload), payload && payload.priority);
            } catch {
                /* swallow */
            }
        });
    },
};

/** Bridge into core’s plugin bus: observe create/schedule/compute/error. */
coreInstall(() => ({
    onSignalCreate({ node }) {
        // Count *all* signals created via core.signal (even if not via this shim).
        STATS.signals++;
        PLUG.dispatch("onSignalCreate", { node });
    },
    onComputeStart({ node }) {
        SCHEDULE.incDepth();
        PLUG.dispatch("onComputeStart", { node });
        // time measurement kept minimal to save bytes
        node.__rnr_t0 = typeof performance !== "undefined" && performance.now ? performance.now() : Date.now();
    },
    onComputeEnd({ node }) {
        const t1 = typeof performance !== "undefined" && performance.now ? performance.now() : Date.now();
        const dt = node && node.__rnr_t0 != null ? t1 - node.__rnr_t0 : 0;
        SCHEDULE.decDepth();
        PLUG.dispatch("onComputeEnd", { node, durationMs: dt });
    },
    onEffectSchedule({ task, lane }) {
        SCHEDULE.markScheduled(task, lane);
        PLUG.dispatch("onEffectSchedule", { node: task, priority: lane === 0 ? "high" : lane === 2 ? "low" : "normal" });
    },
    onError(err /*, info */) {
        // Forward to callers’ handlers, then to extension plugins.
        ERR_HANDLERS.forEach((h) => {
            try {
                h(err);
            } catch {}
        });
        PLUG.dispatch("onError", err);
    },
}));

/* ──────────────────────────────────────────────────────────────────────────────
 * IIFE/UMD exposure for <script> usage (no build chain)
 * ────────────────────────────────────────────────────────────────────────────── */
(function (root) {
    if (!root) return;
    const ns = "rawnodeReactiveEffect";
    if (root[ns]) return; // idempotent
    try {
        root[ns] = {
            signal,
            isSignal,
            computed,
            memo,
            effect,
            batch,
            onCleanup,
            flush,
            configureScheduler,
            deferEffects,
            untrack,
            peek,
            subscribe,
            onError,
            enableDebugOverlay,
            getGraphSnapshot,
            use,
        };
    } catch {}
})(typeof globalThis !== "undefined" ? globalThis : typeof window !== "undefined" ? window : this);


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

1. resources/assets/js/reactive/libs/effect-shim.js
2. resources/assets/js/reactive/libs/create-cache.js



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


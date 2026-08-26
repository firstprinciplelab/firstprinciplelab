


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
  `resources/assets/js/reactive/libs/create-cache.js`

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

**Module name:** `Rawnode Reactive Create Cache`
**Module path:** `resources/assets/js/reactive/libs/create-cache.js`
**Source code:** (provided below)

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

## Optional add-on

If you have dependent modules, paste them too under:

### Dependency: `INTERNAL Modules (which are 100% zero dependencies themeselves)`

1. reactivity.js: resources/assets/js/reactive/libs/reactivity.js

```js
  "use strict";

// resources/assets/js/reactive/libs/reactivity.js
/**
 * RawNode-Reactive
 * ----------------
 *  * The "Fine-Grained" Engine.
 *  * Now supports Lifecycle Hooks (onCleanup, onMount).
 */
// Zero-dep, fine-grained reactivity with a cooperative, priority-aware scheduler.
// Build-free: ESM exports below; IIFE/UMD wrapper follows at end.
// Updated regions are marked "UPDATED".


const _GLOBAL_SIGNAL_REGISTRY = new Map();
// ───────────────────────────────────────────────────────────────────────────────
// Small env shims
// ───────────────────────────────────────────────────────────────────────────────
const _g = typeof globalThis !== "undefined" ? globalThis : typeof window !== "undefined" ? window : typeof global !== "undefined" ? global : {};
const _raf = typeof _g.requestAnimationFrame === "function" ? _g.requestAnimationFrame.bind(_g) : (fn) => setTimeout(fn, 0);
const _ric = typeof _g.requestIdleCallback === "function" ? _g.requestIdleCallback.bind(_g) : null;
const _now = typeof _g.performance !== "undefined" && _g.performance && typeof _g.performance.now === "function" ? () => _g.performance.now() : () => Date.now();

const qMicro =
    typeof queueMicrotask === "function"
        ? queueMicrotask
        : (fn) =>
              Promise.resolve()
                  .then(fn)
                  .catch(() => {});


// ───────────────────────────────────────────────────────────────────────────────
// Dev flag (zero-build friendly)
// - Override explicitly with: globalThis.__RAWNODE_DEV__ = true|false
// - Node: respects process.env.NODE_ENV
// - Browser: treats localhost as dev by default
// ───────────────────────────────────────────────────────────────────────────────
const __DEV__ = (() => {
    // explicit global opt-in/out
    try {
        if (typeof _g !== "undefined" && _g && typeof _g.__RAWNODE_DEV__ !== "undefined") {
            return !!_g.__RAWNODE_DEV__;
        }
    } catch {}

    // Node (or bundlers that polyfill process.env)
    try {
        if (typeof process !== "undefined" && process && process.env && typeof process.env.NODE_ENV === "string") {
            return process.env.NODE_ENV !== "production";
        }
    } catch {}

    // Browser heuristic: localhost is dev; everything else defaults to false
    try {
        if (typeof location !== "undefined" && location && typeof location.hostname === "string") {
            const h = location.hostname;
            if (h === "localhost" || h === "127.0.0.1" || h === "[::1]") return true;
        }
    } catch {}

    return false;
})();

// ───────────────────────────────────────────────────────────────────────────────
// UPDATED: Plugin bus
// ───────────────────────────────────────────────────────────────────────────────
const _plugins = new Set();
function _call(hook, payload) {
    _plugins.forEach((p) => {
        try {
            if (typeof p[hook] === "function") p[hook](payload);
        } catch (e) {
            // plugin errors must never break the runtime
            // allow plugin to report via its own onError if any
            try {
                if (typeof p.onError === "function") p.onError(e, { hook, payload });
            } catch {}
        }
    });
}
export function install(plugin) {
    if (!plugin) return () => {};

    // Accept plain object plugins directly (no factory wrapper)
    if (typeof plugin === "object") {
        _plugins.add(plugin);
        return () => {
            _plugins.delete(plugin);
        };
    }

    if (typeof plugin !== "function") return () => {};

    const api = Object.freeze({
        onSignalCreate: null,
        onSignalSet: null,
        onEffectSchedule: null,
        onEffectRun: null,
        onEffectDispose: null,
        onComputeStart: null,
        onComputeEnd: null,
        onError: null,
        onIdle: null,
    });

    let added = null;
    try {
        const ret = plugin(api) || null;
        added = ret && typeof ret === "object" ? ret : api;
        _plugins.add(added);
    } catch (e) {
        /* swallow */
    }

    return () => {
        if (added) _plugins.delete(added);
    };
}


// ───────────────────────────────────────────────────────────────────────────────
// UPDATED: Priorities & scheduler
// ───────────────────────────────────────────────────────────────────────────────
const P_HIGH = 0,
    P_NORMAL = 1,
    P_LOW = 2;

/** Tunables (kept small for tiny footprint; adapt at runtime if needed). */
const SCHED = {
    sliceBudgetMs: 7, // target time per slice (normal/low)
    maxRunsPerSlice: 250, // back-pressure guard
    agingMs: 40, // bump priority if task waited too long
};

let _laneQueues = [new Set(), new Set(), new Set()]; // high/normal/low
let _flushScheduled = false;
let _flushing = false;
let _lastIdleAt = 0;
let _pendingIdleNotify = false;

// nextTick() queue (Vue-like): resolve after the scheduler reaches idle
const _nextTickQ = [];
function _drainNextTicks() {
    if (_nextTickQ.length === 0) return;
    const q = _nextTickQ.splice(0, _nextTickQ.length);
    for (let i = 0; i < q.length; i++) {
        try {
            q[i]();
        } catch (e) {
            handleError(e, { phase: "nextTick" });
        }
    }
}


function scheduleTask(task, prio) {
    const lane = prio === "high" ? P_HIGH : prio === "low" ? P_LOW : P_NORMAL;
    const q = _laneQueues[lane];
    if (q.has(task) === false) {
        task._queuedAt = _now();
        task._lane = lane;
        q.add(task);
        _call("onEffectSchedule", { task, lane });
    }
    if (_flushScheduled === false) {
        _flushScheduled = true;
        qMicro(flushLoop);
    }
}

function runOne(task) {
    // task is an EffectNode runner
    try {
        task();
    } catch (e) {
        handleError(e, { phase: "run", task });
    }
}

function moreWork() {
    return _laneQueues[0].size + _laneQueues[1].size + _laneQueues[2].size;
}

function takeFromLane(lane) {
    // Sets preserve insertion order; take first
    const q = _laneQueues[lane];
    const it = q.values().next();
    if (it.done) return null;
    const t = it.value;
    q.delete(t);
    return t;
}

function flushLoop() {
    if (_flushing === true) return; // re-entrancy guard
    _flushing = true;
    _flushScheduled = false;

    try {
        let runs = 0;
        while (moreWork() > 0) {
            const start = _now();

            // 1) Always drain HIGH without budget (but bounded by maxRunsPerSlice to avoid starvation).
            let drainedHigh = 0;
            while (_laneQueues[P_HIGH].size > 0 && drainedHigh < SCHED.maxRunsPerSlice) {
                const t = takeFromLane(P_HIGH);
                if (t) runOne(t);
                drainedHigh++;
                runs++;
            }
            if (moreWork() === 0) break;

            // 2) NORMAL with time budget
            let deadline = start + SCHED.sliceBudgetMs;
            while (_laneQueues[P_NORMAL].size > 0 && runs < SCHED.maxRunsPerSlice && _now() < deadline) {
                const t = takeFromLane(P_NORMAL) || null;
                if (!t) break;
                // aging: promote if waited too long
                if (_now() - (t._queuedAt || 0) > SCHED.agingMs) {
                    // run now (already in hand)
                }
                runOne(t);
                runs++;
            }
            if (moreWork() === 0) break;

            // 3) LOW only when time remains; else yield
            deadline = start + SCHED.sliceBudgetMs;
            while (_laneQueues[P_LOW].size > 0 && runs < SCHED.maxRunsPerSlice && _now() < deadline) {
                const t = takeFromLane(P_LOW) || null;
                if (!t) break;
                runOne(t);
                runs++;
            }

            // Yield to frame/idle
            if (moreWork() > 0) {
                // Use rAF when present; else a micro-yield to avoid long tasks.
                if (_ric) {
                    _ric(
                        () => {
                            qMicro(flushLoop);
                        },
                        { timeout: 16 }
                    );
                } else {
                    _raf(() => {
                        qMicro(flushLoop);
                    });
                }
                return; // exit this slice
            }
        }
    } finally {
        _flushing = false;
        // When empty, inform plugins once per idle period
        if (moreWork() === 0) {
            const now = _now();
            if (_pendingIdleNotify === false || now - _lastIdleAt > 8) {
                _lastIdleAt = now;
                _pendingIdleNotify = true;
               qMicro(() => {
    _pendingIdleNotify = false;
    _call("onIdle", { at: Date.now() });
    _drainNextTicks();
});

            }
        }
    }
}

// ───────────────────────────────────────────────────────────────────────────────
// UPDATED: Graph nodes & tracking
// ───────────────────────────────────────────────────────────────────────────────
let CURRENT = null; // current consumer (EffectNode | ComputedNode)
const STACK = []; // consumer stack
let TRACKING = true; // for untrack/peek
let BATCH = 0; // batch depth
let TRANSITIONS = 0; // transition depth (low lane routing)



// Nodes touched during a batch (effects + computed dependents)
const _BATCH_QUEUE = new Set();

// Vue-like Effect Scopes: group disposers for a whole component/route subtree.
let CURRENT_SCOPE = null;
const SCOPE_STACK = [];

export function effectScope(detached = false) {
    const parent = detached === true ? null : CURRENT_SCOPE;

    const scope = {
        active: true,
        _disposables: [],
        _cleanups: [],
        run(fn) {
            if (scope.active !== true) return;
            const prev = CURRENT_SCOPE;
            CURRENT_SCOPE = scope;
            SCOPE_STACK.push(scope);
            try {
                return typeof fn === "function" ? fn() : undefined;
            } finally {
                SCOPE_STACK.pop();
                CURRENT_SCOPE = prev;
            }
        },
        stop() {
            if (scope.active !== true) return;
            scope.active = false;

            // Stop effects/computeds/watchers (reverse order like Vue)
            for (let i = scope._disposables.length - 1; i >= 0; i--) {
                try {
                    scope._disposables[i]();
                } catch {}
            }
            scope._disposables.length = 0;

            // Then scope-level cleanups
            for (let i = scope._cleanups.length - 1; i >= 0; i--) {
                try {
                    scope._cleanups[i]();
                } catch {}
            }
            scope._cleanups.length = 0;
        },
        _record(dispose) {
            if (scope.active !== true) return;
            if (typeof dispose === "function") scope._disposables.push(dispose);
        },
    };

    // Parent owns child unless detached
    if (parent && parent.active === true) parent._record(() => scope.stop());

    return scope;
}

export function onScopeDispose(fn) {
    if (!CURRENT_SCOPE || CURRENT_SCOPE.active !== true) return;
    if (typeof fn !== "function") return;
    CURRENT_SCOPE._cleanups.push(fn);
}


// Dev graph (weak to keep memory safe)
const ALL_SIGNALS = new WeakSet();
const ALL_COMPUTEDS = new WeakSet();
const ALL_EFFECTS = new WeakSet();

function pushConsumer(node) {
    STACK.push(node);
    CURRENT = node;
}
function popConsumer() {
    STACK.pop();
    CURRENT = STACK.length ? STACK[STACK.length - 1] : null;
}

function defaultEquals(a, b) {
    return a === b;
}

// Shared error funnel
function handleError(err, info) {
    try {
        _call("onError", err, info || {});
    } catch {}
    if (info && typeof info.onError === "function") {
        try {
            info.onError(err);
            return;
        } catch {}
    }
    // last resort: console
    try {
        console.error("[rawnode-reactive] error", err);
    } catch {}
}

// ───────────────────────────────────────────────────────────────────────────────
// UPDATED: signal()
// ───────────────────────────────────────────────────────────────────────────────
export function signal(initial, opts) {
    const eq = opts && typeof opts.equals === "function" ? opts.equals : defaultEquals;
    const node = {
        kind: "signal",
        name: (opts && opts.name) || undefined,
        value: initial,
        subs: new Set(), // Set<EffectNode|ComputedNode>
        equals: eq,
    };
    ALL_SIGNALS.add(node);

    if (opts && opts.name && typeof opts.name === "string") {
        _GLOBAL_SIGNAL_REGISTRY.set(opts.name, read);
    }

    function read() {
        if (TRACKING === true && CURRENT !== null) {
            // link current consumer to this signal
            node.subs.add(CURRENT);
            //CURRENT._deps.add(node.subs);
            (CURRENT._deps ? CURRENT._deps : CURRENT._sources).add(node.subs);
        }
        return node.value;
    }
    read.set = function set(next) {
        const n = typeof next === "function" ? next(node.value) : next;
        if (node.equals(n, node.value) === true) return;
        node.value = n;
        _call("onSignalSet", { node, next: n });

        // notify dependents once
        // notify dependents once
        if (BATCH > 0) {
            // Mark dependents to be scheduled after batch exit
            node.subs.forEach((sub) => {
                if (sub._isComputed === true) {
                    sub._dirty = true;
                    sub._subs.forEach((d) => {
                        d._needsSchedule = true;
                        _BATCH_QUEUE.add(d);
                    });
                } else {
                    sub._needsSchedule = true;
                    _BATCH_QUEUE.add(sub);
                }
            });
            return;
        }

        node.subs.forEach((sub) => {
            // Computed nodes mark dirty + fanout; Effect nodes schedule
            if (sub._isComputed === true) {
                sub._dirty = true;
                // notify its own subscribers (effects or computeds)
                sub._subs.forEach((d) => {
                    d._needsSchedule = true;
                });
            } else {
                sub._needsSchedule = true;
            }
            scheduleNodeIfNeeded(sub);
        });
    };


    // Vue-like ergonomics (without breaking the existing callable signal() contract)
    try {
        Object.defineProperty(read, "_node", { value: node });
        Object.defineProperty(read, "__v_isRef", { value: true });
        Object.defineProperty(read, "__rn_isRef", { value: true });
        Object.defineProperty(read, "value", {
            get() {
                return read();
            },
            set(v) {
                read.set(v);
            },
        });
    } catch {}

    // Force-notify (useful for mutable objects + "triggerRef" flows)
    read.trigger = function trigger() {
        _call("onSignalSet", { node, next: node.value, forced: true });

        if (BATCH > 0) {
            node.subs.forEach((sub) => {
                if (sub._isComputed === true) {
                    sub._dirty = true;
                    sub._subs.forEach((d) => {
                        d._needsSchedule = true;
                        _BATCH_QUEUE.add(d);
                    });
                } else {
                    sub._needsSchedule = true;
                    _BATCH_QUEUE.add(sub);
                }
            });
            return;
        }

        node.subs.forEach((sub) => {
            if (sub._isComputed === true) {
                sub._dirty = true;
                sub._subs.forEach((d) => {
                    d._needsSchedule = true;
                });
            } else {
                sub._needsSchedule = true;
            }
            scheduleNodeIfNeeded(sub);
        });
    };


    _call("onSignalCreate", { node });
    return read;
}

function scheduleNodeIfNeeded(node) {
    if (node._isComputed === true) {
        // Computed doesn't schedule itself; its dependents do
        node._subs.forEach((d) => {
            if (d === node) return; // safety: never schedule self
            if (d._scheduled !== true && d._needsSchedule === true) {
                d._needsSchedule = false;
                d._scheduled = true;
                const pr = d._priority || "normal";
                scheduleTask(d._runner, pr);
            }
        });
    } else {
        // Effect
        if (node._scheduled !== true && node._needsSchedule === true) {
            node._needsSchedule = false;
            node._scheduled = true;
            const pr = node._priority || "normal";
            scheduleTask(node._runner, pr);
        }
    }
}

// ───────────────────────────────────────────────────────────────────────────────
// UPDATED: effect()
// ───────────────────────────────────────────────────────────────────────────────
export function effect(fn, deps, opts) {
    const node = {
        kind: "effect",
        name: (opts && opts.name) || undefined,
        _deps: new Set(), // Set<Set<Consumer>>
        _cleanup: null,
        _scheduled: false,
        _needsSchedule: false,
        _priority: (opts && opts.priority) || (TRANSITIONS > 0 ? "low" : "normal"),
        _sync: !!(opts && opts.sync === true),
        _runner: run,
    };
    ALL_EFFECTS.add(node);

    function cleanup() {
        const c = node._cleanup;
        if (c) {
            node._cleanup = null;
            try {
                c();
            } catch {}
        }
    }
    function unsubscribe() {
        node._deps.forEach((depSet) => {
            try {
                depSet.delete(node);
            } catch {}
        });
        node._deps.clear();
    }

    function run() {
        node._scheduled = false;
        cleanup();
        unsubscribe();
        pushConsumer(node);
        try {
        // UPDATED: profiler tap – tells plugins an effect is about to run
        _call("onEffectRun", { node });
            const ret = typeof fn === "function" ? fn() : undefined;
            if (typeof ret === "function") node._cleanup = ret;
        } catch (e) {
            handleError(e, { phase: "effect", onError: opts && opts.onError });
        } finally {
            popConsumer();
        }
    }

    if (Array.isArray(deps) && deps.length > 0) {
        // static deps: subscribe once
        deps.forEach((d) => {
            if (typeof d === "function" && d.set == null) {
                // computed-like getter: read once to register
                pushConsumer(node);
                try {
                    d();
                } finally {
                    popConsumer();
                }
            } else if (typeof d === "function" && d.set) {
                // signal: reading registers
                pushConsumer(node);
                try {
                    d();
                } finally {
                    popConsumer();
                }
            }
        });
    }

    if (node._sync === true) {
        // immediate run (synchronous)
        run();
    } else {
        node._scheduled = true;
        scheduleTask(node._runner, node._priority);
    }

   const dispose = function dispose() {
        try {
            cleanup();
            unsubscribe();
            _call("onEffectDispose", { node });
        } catch {}
    };

    // Expose internals (non-enumerable) for devtools/scopes without changing the runtime contract.
    try {
        Object.defineProperty(dispose, "_node", { value: node });
    } catch {}

    // Auto-register to the current effect scope (Vue-like)
    if (CURRENT_SCOPE && CURRENT_SCOPE.active === true) {
        CURRENT_SCOPE._record(dispose);
    }

    return dispose;

}

// ───────────────────────────────────────────────────────────────────────────────
// UPDATED: computed()
// ───────────────────────────────────────────────────────────────────────────────
export function computed(getter, deps, opts) {
    // Vue-style signature support:
    //   computed(() => ...)
    //   computed({ get(){...}, set(v){...} })
    const hasObjectSig = getter && typeof getter === "object";
    const getFn = hasObjectSig ? getter.get : getter;
    const setFn = hasObjectSig ? getter.set : undefined;

    const node = {
        kind: "computed",
        name: (opts && opts.name) || undefined,
        _isComputed: true,
        _dirty: true,
        _value: undefined,
        _sources: new Set(), // Set<Set<Consumer>>
        _subs: new Set(), // dependents (effects or computeds)
        _keepAlive: !!(opts && opts.keepAlive === true),
        _stopped: false,
    };
    ALL_COMPUTEDS.add(node);

    // Alias to match the consumer contract used by signal/computed read() paths:
    // Effects have `_deps`; computeds track sources in `_sources`.
    // The core assumes CURRENT._deps exists; this alias makes it uniform.
    node._deps = node._sources;

    function unsubscribeSources() {
        node._sources.forEach((s) => {
            try {
                s.delete(node);
            } catch {}
        });
        node._sources.clear();
    }

    function stop() {
        if (node._stopped === true) return;
        node._stopped = true;
        unsubscribeSources();
        try {
            node._subs.clear();
        } catch {}
    }

    function evaluate() {
        if (node._stopped === true) return;
        if (node._dirty !== true) return;
        unsubscribeSources();
        pushConsumer(node);
        _call("onComputeStart", { node });
        try {
            node._value = typeof getFn === "function" ? getFn() : undefined;
            node._dirty = false;
        } catch (e) {
            handleError(e, { phase: "compute" });
        } finally {
            _call("onComputeEnd", { node });
            popConsumer();
        }
    }

    function read() {
        if (node._stopped !== true && TRACKING === true && CURRENT !== null) {
            node._subs.add(CURRENT);
            (CURRENT._deps ? CURRENT._deps : CURRENT._sources).add(node._subs);
        }
        if (node._dirty === true) evaluate();
        return node._value;
    }

    // register static deps if provided (helpful for stable graphs)
    if (Array.isArray(deps) && deps.length > 0) {
        pushConsumer(node);
        try {
            deps.forEach((d) => {
                if (typeof d === "function") d();
            });
        } finally {
            popConsumer();
        }
    }

    // When a source signal/computed changes, they schedule this computed as a task.
    // We mark dirty and fanout to subscribers. If unused and not keepAlive, detach from sources to avoid leaks.
    node._runner = function markDirtyAndFanout() {
        if (node._stopped === true) return;

        node._dirty = true;

        // If nothing is subscribed, detach to avoid holding strong references forever.
        if (node._keepAlive !== true && node._subs.size === 0) {
            unsubscribeSources();
            return;
        }

        node._subs.forEach((d) => {
            d._needsSchedule = true;
            scheduleNodeIfNeeded(d);
        });
    };

    // Writable computed support (Vue-like)
    if (typeof setFn === "function") {
        read.set = function set(v) {
            try {
                setFn(v);
            } catch (e) {
                handleError(e, { phase: "compute:set" });
            }
        };
    }

    // Mark so template proxies can safely auto-unwrap computeds without calling arbitrary functions.
    read._isComputed = true;

    // Vue-like ergonomics (computed is a Ref)
    try {
        Object.defineProperty(read, "_node", { value: node });
        Object.defineProperty(read, "__v_isRef", { value: true });
        Object.defineProperty(read, "__rn_isRef", { value: true });
        Object.defineProperty(read, "value", {
            get() {
                return read();
            },
            set: typeof setFn === "function" ? (v) => read.set(v) : undefined,
        });
    } catch {}

    // Manual disposal + scope integration
    read.stop = stop;
    if (CURRENT_SCOPE && CURRENT_SCOPE.active === true) {
        CURRENT_SCOPE._record(stop);
    }

    return read;
}


// ───────────────────────────────────────────────────────────────────────────────
// UPDATED: memo()
// ───────────────────────────────────────────────────────────────────────────────
export function memo(fn, deps) {
    const val = computed(fn, deps);
    return function read() {
        return val();
    };
}


// ───────────────────────────────────────────────────────────────────────────────
// UPDATED: reactive() (Deep Proxy)
// ───────────────────────────────────────────────────────────────────────────────
// ───────────────────────────────────────────────────────────────────────────────
// UPDATED: reactive() (Vue-grade Proxy: cached + iteration aware + readonly/shallow)
// ───────────────────────────────────────────────────────────────────────────────
// Target -> { prim: Map<Key, Signal>, obj: WeakMap<object|function, Signal> }
const PROXY_SIGS = new WeakMap();

const ITERATE_KEY = Symbol("rn.iterate");
// Triggers key-specific readers on Map/Set clear without needing to fanout every key dep.
const CLEAR_KEY = Symbol("rn.clear");

// Vue parity: Map keys() iteration is tracked separately from values()/entries()/forEach() iteration.
const MAP_KEY_ITERATE_KEY = Symbol("rn.mapKeyIterate");



const RAW = Symbol("rn.raw");
const SKIP = Symbol("rn.skip");

const REACTIVE_CACHE = new WeakMap();
const SHALLOW_REACTIVE_CACHE = new WeakMap();
const READONLY_CACHE = new WeakMap();
const SHALLOW_READONLY_CACHE = new WeakMap();

function _getDepStore(target) {
    let store = PROXY_SIGS.get(target);
    if (!store) {
        store = { prim: new Map(), obj: new WeakMap() };
        PROXY_SIGS.set(target, store);
    }
    return store;
}

function getKeySignal(target, key) {
    const store = _getDepStore(target);
    const isObjKey = (typeof key === "object" && key !== null) || typeof key === "function";
    const map = isObjKey ? store.obj : store.prim;

    let s = map.get(key);
    if (!s) {
        s = signal(0); // Version counter
        map.set(key, s);
    }
    return s;
}

function _isObject(v) {
    return typeof v === "object" && v !== null;
}

function _isPlainOrArray(v) {
    const t = Object.prototype.toString.call(v);
    return t === "[object Object]" || t === "[object Array]";
}

// Vue parity helper: refs nested inside arrays/collections are NOT auto-unwrapped.
// (Vue only unwraps refs when nested inside reactive *objects*, and skips array numeric indices.)
function _isIntegerKey(key) {
    if (typeof key === "number") return Number.isInteger(key) && key >= 0;
    if (typeof key !== "string") return false;
    const n = Number(key);
    return Number.isInteger(n) && String(n) === key && n >= 0;
}

// Internal (stricter than isRef()):
// - For functions: trust isRef() (signals/refs/computeds are callable in this engine).
// - For objects: only unwrap if it's a real ref (flagged), not any `{ value: ... }` object.
function _isUnwrappableRef(v) {
    if (!v) return false;
    if (typeof v === "function") return isRef(v);
    if (typeof v === "object") return v.__v_isRef === true || v.__rn_isRef === true;
    return false;
}

function _unrefUnwrappable(v) {
    return typeof v === "function" ? v() : v.value;
}


function _track(target, key) {
    if (TRACKING && CURRENT) getKeySignal(target, key)();
}

function _trigger(target, key, type, alsoIterate) {
    // per-key
    getKeySignal(target, key).set((v) => v + 1);

    // iteration key for add/delete/clear and certain array ops
    if (alsoIterate === true || type === "add" || type === "delete" || type === "clear") {
        getKeySignal(target, ITERATE_KEY).set((v) => v + 1);
    }
    if (Array.isArray(target) && key === "length") {
        getKeySignal(target, ITERATE_KEY).set((v) => v + 1);
    }
}


export function markRaw(obj) {
    if (!_isObject(obj)) return obj;
    try {
        Object.defineProperty(obj, SKIP, { value: true });
    } catch {}
    return obj;
}

export function toRaw(v) {
    if (!v) return v;
    const prev = TRACKING;
    TRACKING = false;
    try {
        return v[RAW] || v;
    } finally {
        TRACKING = prev;
    }
}

export function isReactive(v) {
    const prev = TRACKING;
    TRACKING = false;
    try {
        return !!(v && v.__isReactive === true);
    } finally {
        TRACKING = prev;
    }
}
export function isReadonly(v) {
    const prev = TRACKING;
    TRACKING = false;
    try {
        return !!(v && v.__isReadonly === true);
    } finally {
        TRACKING = prev;
    }
}
export function isProxy(v) {
    return isReactive(v) || isReadonly(v);
}

// Vue-like helper
export function isShallow(v) {
    const prev = TRACKING;
    TRACKING = false;
    try {
        // shallow refs
        if (v && (v.__rn_isShallowRef === true || v.__v_isShallow === true)) return true;
        // shallow proxies
        return !!(v && v.__isShallow === true);
    } finally {
        TRACKING = prev;
    }
}

export function isShallowRef(v) {
    return isRef(v) && (v.__rn_isShallowRef === true || v.__v_isShallow === true);
}



// ───────────────────────────────────────────────────────────────────────────────
// Collection (Map/Set) instrumentation (Vue-like semantics, brand-safe)
// ───────────────────────────────────────────────────────────────────────────────

function _isMap(v) {
    return v instanceof Map;
}
function _isSet(v) {
    return v instanceof Set;
}

function _collectionIndex(ro, shallow) {
    return (ro ? 2 : 0) + (shallow ? 1 : 0);
}

function _wrapCollectionValue(v, ro, shallow) {
    if (shallow === true || !_isObject(v)) return v;
    return _createReactive(v, ro, false);
}


// ───────────────────────────────────────────────────────────────────────────────
// Dev-only invariant: warn about Set identity surprises with refs/signals.
// Problem: Sets are identity-based.
//   set.add(ref(1)); set.has(1) === false  (common “why??” for Vue/React folks)
//
// We warn only when:
//  - an operation fails (.has/.delete returns false)
//  - but the Set contains a ref/signal that unwraps to the queried value
//  - (or the inverse: queried a ref, but Set stores the unwrapped value)
// And we warn ONCE per Set instance to avoid noise.
// ───────────────────────────────────────────────────────────────────────────────
const _DEV_WARNED_SET_REF_IDENTITY =
    typeof WeakSet !== "undefined" ? new WeakSet() : new Set();

function _devWarnSetRefIdentity(rawSet, query, op) {
    if (__DEV__ !== true) return;
    if (!rawSet || !_isSet(rawSet)) return;
    if (_DEV_WARNED_SET_REF_IDENTITY.has(rawSet)) return;

    // Avoid accidentally participating in dependency tracking while warning.
    const prevTracking = TRACKING;
    TRACKING = false;

    try {
        const qIsRef = isRef(query);

        // Case A: user calls .has(unref(ref)) but Set stores the ref
        if (qIsRef !== true) {
            let match = false;

            // Only scan when it *might* be the ref/unref identity pitfall.
            // (still cheap enough for dev-only, and only on failed ops)
            for (const v of rawSet) {
                if (!isRef(v)) continue;

                let uv;
                try {
                    uv = unref(v);
                } catch {
                    continue;
                }

                if (Object.is(uv, query)) {
                    match = true;
                    break;
                }
            }

            if (!match) return;

            _DEV_WARNED_SET_REF_IDENTITY.add(rawSet);
            try {
                console.warn(
                    `[rawnode-reactive] Set.${op}() identity mismatch: this Set contains a ref/signal, but you passed its unwrapped value. ` +
                        `Sets use identity, so use Set.${op}(theRef) or store unref(theRef) instead.`
                );
            } catch {}
            return;
        }

        // Case B: user calls .has(ref) but Set stores unwrapped value
        let uq;
        try {
            uq = unref(query);
        } catch {
            return;
        }

        const uqRaw = toRaw(uq);
        const hasUnwrapped = rawSet.has(uqRaw) || (uqRaw !== uq && rawSet.has(uq));
        if (!hasUnwrapped) return;

        _DEV_WARNED_SET_REF_IDENTITY.add(rawSet);
        try {
            console.warn(
                `[rawnode-reactive] Set.${op}() identity mismatch: you passed a ref/signal, but the Set stores its unwrapped value. ` +
                    `Store the ref itself, or query with unref(ref).`
            );
        } catch {}
    } finally {
        TRACKING = prevTracking;
    }
}

function _wrapMapIterator(raw, method, ro, shallow) {
    const it = raw[method]();
    const wrap = (v) => _wrapCollectionValue(v, ro, shallow);
    const isEntries = method === "entries" || method === Symbol.iterator;

    return {
        next() {
            const r = it.next();
            if (r.done) return r;
            const v = r.value;
            if (isEntries) return { value: [wrap(v[0]), wrap(v[1])], done: false };
            return { value: wrap(v), done: false };
        },
        [Symbol.iterator]() {
            return this;
        },
    };
}

function _wrapSetIterator(raw, method, ro, shallow) {
    const it = raw[method]();
    const wrap = (v) => _wrapCollectionValue(v, ro, shallow);
    const isEntries = method === "entries";

    return {
        next() {
            const r = it.next();
            if (r.done) return r;
            const v = r.value;
            if (isEntries) return { value: [wrap(v[0]), wrap(v[1])], done: false };
            return { value: wrap(v), done: false };
        },
        [Symbol.iterator]() {
            return this;
        },
    };
}

function _createMapInstrumentations(ro, shallow) {
    const wrap = (v) => _wrapCollectionValue(v, ro, shallow);

    return {
        get(key) {
            const raw = toRaw(this);
            const rawKey = toRaw(key);

            _track(raw, rawKey);
            if (rawKey !== key) _track(raw, key);
            _track(raw, CLEAR_KEY);

            let res;
            if (raw.has(rawKey)) res = raw.get(rawKey);
            else if (rawKey !== key) res = raw.get(key);
            else res = raw.get(rawKey);

            return wrap(res);
        },

        has(key) {
            const raw = toRaw(this);
            const rawKey = toRaw(key);

            _track(raw, rawKey);
            if (rawKey !== key) _track(raw, key);
            _track(raw, CLEAR_KEY);

            return raw.has(rawKey) || (rawKey !== key && raw.has(key));
        },

        set(key, value) {
            if (ro === true) return this;

            const raw = toRaw(this);
            const rawKey = toRaw(key);
            const rawVal = toRaw(value);

            const hadRaw = raw.has(rawKey);
            const hadProxy = rawKey !== key && raw.has(key);

            const oldVal = hadRaw ? raw.get(rawKey) : hadProxy ? raw.get(key) : undefined;

            // If an old entry exists under the proxy-key, migrate it to the raw-key to avoid duplicates.
            if (hadProxy && !hadRaw) {
                try {
                    raw.delete(key);
                } catch {}
                raw.set(rawKey, rawVal);

                 _trigger(raw, rawKey, "set", true);
                _trigger(raw, key, "set", true);
                // Vue parity: key identity changed, so keys() iteration must update too.
                _trigger(raw, MAP_KEY_ITERATE_KEY, "set");
                return this;

            }

            raw.set(rawKey, rawVal);

                   if (!hadRaw && !hadProxy) {
                _trigger(raw, rawKey, "add");
                if (rawKey !== key) _trigger(raw, key, "add");
                // Vue parity: Map keys() observers should run when keys change.
                _trigger(raw, MAP_KEY_ITERATE_KEY, "set");
            } else if (Object.is(oldVal, rawVal) === false) {

                // Updating an existing key should also invalidate iteration observers.
                _trigger(raw, rawKey, "set", true);
                if (rawKey !== key) _trigger(raw, key, "set", true);
            }

            return this;
        },

        delete(key) {
            if (ro === true) return false;

            const raw = toRaw(this);
            const rawKey = toRaw(key);

            const hadRaw = raw.has(rawKey);
            const hadProxy = rawKey !== key && raw.has(key);
            const res = hadRaw ? raw.delete(rawKey) : hadProxy ? raw.delete(key) : false;

                       if (res) {
                _trigger(raw, rawKey, "delete");
                if (rawKey !== key) _trigger(raw, key, "delete");
                // Vue parity: keys() iteration must update when a key is removed.
                _trigger(raw, MAP_KEY_ITERATE_KEY, "set");
            }
            return res;

        },

               clear() {
            if (ro === true) return;
            const raw = toRaw(this);
            if (raw.size === 0) return;
            raw.clear();
            // Key-specific readers track CLEAR_KEY
            _trigger(raw, CLEAR_KEY, "clear");
            // Vue parity: keys() iteration must update when cleared.
            _trigger(raw, MAP_KEY_ITERATE_KEY, "set");
        },


        forEach(cb, thisArg) {
            const raw = toRaw(this);
            _track(raw, ITERATE_KEY);
            const proxy = this;

            raw.forEach((v, k) => {
                cb.call(thisArg, wrap(v), wrap(k), proxy);
            });
        },

               keys() {
            const raw = toRaw(this);
            // Vue parity: keys() should NOT retrigger on value-only updates.
            _track(raw, MAP_KEY_ITERATE_KEY);
            return _wrapMapIterator(raw, "keys", ro, shallow);
        },


        values() {
            const raw = toRaw(this);
            _track(raw, ITERATE_KEY);
            return _wrapMapIterator(raw, "values", ro, shallow);
        },

        entries() {
            const raw = toRaw(this);
            _track(raw, ITERATE_KEY);
            return _wrapMapIterator(raw, "entries", ro, shallow);
        },

        [Symbol.iterator]() {
            const raw = toRaw(this);
            _track(raw, ITERATE_KEY);
            return _wrapMapIterator(raw, Symbol.iterator, ro, shallow);
        },
    };
}

function _createSetInstrumentations(ro, shallow) {
    const wrap = (v) => _wrapCollectionValue(v, ro, shallow);

    return {
               has(value) {
            const raw = toRaw(this);
            const rawVal = toRaw(value);

            _track(raw, rawVal);
            if (rawVal !== value) _track(raw, value);
            _track(raw, CLEAR_KEY);

            const res = raw.has(rawVal) || (rawVal !== value && raw.has(value));
            if (res === false) _devWarnSetRefIdentity(raw, value, "has");
            return res;
        },

        add(value) {
            if (ro === true) return this;

            const raw = toRaw(this);
            const rawVal = toRaw(value);

            const hadRaw = raw.has(rawVal);
            const hadProxy = rawVal !== value && raw.has(value);

            if (hadProxy && !hadRaw) {
                try {
                    raw.delete(value);
                } catch {}
                raw.add(rawVal);

                _trigger(raw, rawVal, "add");
                _trigger(raw, value, "add");
                return this;
            }

            raw.add(rawVal);

            if (!hadRaw && !hadProxy) {
                _trigger(raw, rawVal, "add");
                if (rawVal !== value) _trigger(raw, value, "add");
            }

            return this;
        },

              delete(value) {
            if (ro === true) return false;

            const raw = toRaw(this);
            const rawVal = toRaw(value);

            const hadRaw = raw.has(rawVal);
            const hadProxy = rawVal !== value && raw.has(value);
            const res = hadRaw ? raw.delete(rawVal) : hadProxy ? raw.delete(value) : false;

            if (res) {
                _trigger(raw, rawVal, "delete");
                if (rawVal !== value) _trigger(raw, value, "delete");
            } else {
                _devWarnSetRefIdentity(raw, value, "delete");
            }

            return res;
        },

        clear() {
            if (ro === true) return;
            const raw = toRaw(this);
            if (raw.size === 0) return;
            raw.clear();
            _trigger(raw, CLEAR_KEY, "clear");
        },

        forEach(cb, thisArg) {
            const raw = toRaw(this);
            _track(raw, ITERATE_KEY);
            const proxy = this;

            raw.forEach((v) => {
                const vv = wrap(v);
                // Set.forEach(value, value, set)
                cb.call(thisArg, vv, vv, proxy);
            });
        },

        keys() {
            const raw = toRaw(this);
            _track(raw, ITERATE_KEY);
            // Set.keys() === Set.values()
            return _wrapSetIterator(raw, "values", ro, shallow);
        },

        values() {
            const raw = toRaw(this);
            _track(raw, ITERATE_KEY);
            return _wrapSetIterator(raw, "values", ro, shallow);
        },

        entries() {
            const raw = toRaw(this);
            _track(raw, ITERATE_KEY);
            return _wrapSetIterator(raw, "entries", ro, shallow);
        },

        [Symbol.iterator]() {
            const raw = toRaw(this);
            _track(raw, ITERATE_KEY);
            return _wrapSetIterator(raw, Symbol.iterator, ro, shallow);
        },
    };
}

const _MAP_INSTR = [
    _createMapInstrumentations(false, false),
    _createMapInstrumentations(false, true),
    _createMapInstrumentations(true, false),
    _createMapInstrumentations(true, true),
];

const _SET_INSTR = [
    _createSetInstrumentations(false, false),
    _createSetInstrumentations(false, true),
    _createSetInstrumentations(true, false),
    _createSetInstrumentations(true, true),
];

function _createCollectionProxy(target, ro, shallow) {
    const idx = _collectionIndex(ro, shallow);
    const instr = _isMap(target) ? _MAP_INSTR[idx] : _SET_INSTR[idx];

    return new Proxy(target, {
        get(t, key, receiver) {
            if (key === RAW) return t;

            if (key === "__isReactive") return ro !== true;
            if (key === "__isReadonly") return ro === true;
            if (key === "__isProxy") return true;

            if (key === "__raw") return t;
            if (key === "__isShallow") return shallow === true;

            // Map/Set size is a getter that must track iteration
            if (key === "size") {
                _track(t, ITERATE_KEY);
                return Reflect.get(t, key, t);
            }

            if (key in instr) return instr[key];

            return Reflect.get(t, key, receiver);
        },
    });
}


function _createReactive(target, ro, shallow) {
    if (!_isObject(target)) return target;
    if (target[SKIP] === true) return target;

    // Already a proxy of some kind
    if (isProxy(target)) return target;

    // Skip Map/Set/Date/etc (Proxy breaks built-in brand checks)
        const cache = ro
        ? shallow
            ? SHALLOW_READONLY_CACHE
            : READONLY_CACHE
        : shallow
            ? SHALLOW_REACTIVE_CACHE
            : REACTIVE_CACHE;

    const existing = cache.get(target);
    if (existing) return existing;

    // Collections: Map / Set are instrumented (brand-safe; methods bind to raw via toRaw(this))
    if (_isMap(target) || _isSet(target)) {
        const proxy = _createCollectionProxy(target, ro, shallow);
        cache.set(target, proxy);
        return proxy;
    }

    // Skip other exotic objects (Date/RegExp/etc) to avoid brand/slot issues
    if (_isPlainOrArray(target) !== true) return target;

    const proxy = new Proxy(target, {

               get(t, key, receiver) {
            if (key === RAW) return t;

            if (key === "__isReactive") return ro !== true;
            if (key === "__isReadonly") return ro === true;
            if (key === "__isProxy") return true;

            if (key === "__raw") return t;
            if (key === "__isShallow") return shallow === true;

            // Track property reads (readonly still tracks)
            _track(t, key);

            const val = Reflect.get(t, key, receiver);

            // Vue parity: shallow proxies do not unwrap refs.
            if (shallow === true) return val;

            // Vue parity: unwrap refs when nested inside reactive objects,
            // but do NOT unwrap refs inside arrays at numeric indices.
            if (_isUnwrappableRef(val)) {
                if (Array.isArray(t) && _isIntegerKey(key)) return val;
                return _unrefUnwrappable(val);
            }

            if (_isObject(val)) return _createReactive(val, ro, false);
            return val;
        },

        set(t, key, value, receiver) {
            if (ro === true) return true;

            const hadKey = Object.prototype.hasOwnProperty.call(t, key);
            const oldVal = Reflect.get(t, key, receiver);

            // Vue parity: write-through assignment for refs on reactive *objects*:
            // state.foo = 123 sets fooRef.value = 123 (doesn't replace the ref),
            // but arrays at numeric indices keep refs as-is.
            if (
                shallow !== true &&
                _isUnwrappableRef(oldVal) &&
                !_isUnwrappableRef(value) &&
                !(Array.isArray(t) && _isIntegerKey(key))
            ) {
                if (typeof oldVal === "function" && typeof oldVal.set === "function") oldVal.set(value);
                else oldVal.value = value;
                return true;
            }

            const res = Reflect.set(t, key, value, receiver);

            if (Object.is(oldVal, value) === false) {
                _trigger(t, key, hadKey ? "set" : "add");
            }
            return res;
        },


        deleteProperty(t, key) {
            if (ro === true) return true;

            const hadKey = Object.prototype.hasOwnProperty.call(t, key);
            const res = Reflect.deleteProperty(t, key);
            if (hadKey && res) _trigger(t, key, "delete");
            return res;
        },

        has(t, key) {
            _track(t, key);
            return Reflect.has(t, key);
        },

        ownKeys(t) {
            _track(t, ITERATE_KEY);
            return Reflect.ownKeys(t);
        },

        defineProperty(t, key, desc) {
            if (ro === true) return true;

            const hadKey = Object.prototype.hasOwnProperty.call(t, key);
            const res = Reflect.defineProperty(t, key, desc);
            _trigger(t, key, hadKey ? "set" : "add");
            return res;
        },
    });

    cache.set(target, proxy);
    return proxy;
}

export function reactive(target) {
    return _createReactive(target, false, false);
}

export function shallowReactive(target) {
    return _createReactive(target, false, true);
}

export function readonly(target) {
    return _createReactive(target, true, false);
}

export function shallowReadonly(target) {
    return _createReactive(target, true, true);
}

// Vue-like helper: unwrap refs on get, write-through to .value on set
export function proxyRefs(obj) {
    if (!_isObject(obj)) return obj;
    return new Proxy(obj, {
        get(t, key, r) {
            const v = Reflect.get(t, key, r);
            return isRef(v) ? unref(v) : v;
        },
        set(t, key, value, r) {
            const old = Reflect.get(t, key, r);
            if (isRef(old) && !isRef(value)) {
                if (typeof old === "function" && typeof old.set === "function") old.set(value);
                else old.value = value;
                return true;
            }
            return Reflect.set(t, key, value, r);
        },
    });
}

// Convenience: Vue-ish "setup state" ergonomics in one call
export function reactiveRefs(target) {
    return proxyRefs(reactive(target));
}
export function shallowReactiveRefs(target) {
    return proxyRefs(shallowReactive(target));
}


// ───────────────────────────────────────────────────────────────────────────────
// NEW: Optional "proxyRefs-style" unwrapping for Map/Set values
// NOTE: Vue intentionally does NOT unwrap refs inside collections by default.
// Our core collection proxies preserve that behavior.
// These wrappers are an explicit opt-in for "learning-curve win" ergonomics.
// ───────────────────────────────────────────────────────────────────────────────

const _MAP_REFS_PROXY_CACHE = new WeakMap();
const _SET_REFS_PROXY_CACHE = new WeakMap();

function _unwrapCollectionMaybe(v, shallow) {
    return shallow ? v : _isUnwrappableRef(v) ? _unrefUnwrappable(v) : v;
}

function _wrapProxyRefsValueIterator(it, shallow) {
    return {
        [Symbol.iterator]() {
            return this;
        },
        next() {
            const r = it.next();
            if (r.done) return r;
            return { value: _unwrapCollectionMaybe(r.value, shallow), done: false };
        },
    };
}

function _wrapProxyRefsEntryIterator(it, shallow) {
    return {
        [Symbol.iterator]() {
            return this;
        },
        next() {
            const r = it.next();
            if (r.done) return r;
            const v = r.value;
            // Map entries: [k, v] | Set entries: [v, v]
            if (Array.isArray(v)) {
                return { value: [v[0], _unwrapCollectionMaybe(v[1], shallow)], done: false };
            }
            return { value: v, done: false };
        },
    };
}

/**
 * proxyMapRefs(map, opts?)
 * - Unwraps ref values on .get(), iteration, .forEach()
 * - Optional write-through on .set() when existing value is a ref (default true)
 *
 * opts:
 *  - shallow: boolean (default false)
 *  - writeThrough: boolean (default true)
 */
export function proxyMapRefs(map, opts) {
    const raw = toRaw(map);
    if (!(raw instanceof Map)) return map;

    const cached = _MAP_REFS_PROXY_CACHE.get(map);
    if (cached) return cached;

    const shallow = !!(opts && opts.shallow === true);
    const writeThrough = opts ? opts.writeThrough !== false : true;

    const fnCache = new Map();

    const proxy = new Proxy(map, {
        get(t, key, receiver) {
            // Let toRaw(proxyMapRefs(...)) unwrap to the underlying raw Map.
            if (key === RAW) return toRaw(t);
            if (key === "__rn_isProxyMapRefs") return true;

            const hit = fnCache.get(key);
            if (hit) return hit;

            let out;

            if (key === "get") {
                out = function (k) {
                    const v = t.get(k);
                    return _unwrapCollectionMaybe(v, shallow);
                };
            } else if (key === "set") {
                out = function (k, v) {
                    if (writeThrough) {
                        const old = t.get(k);
                        if (_isUnwrappableRef(old) && !_isUnwrappableRef(v)) {
                            if (typeof old === "function" && typeof old.set === "function") old.set(v);
                            else old.value = v;
                            return receiver; // keep chaining on wrapper
                        }
                    }
                    t.set(k, v);
                    return receiver; // keep chaining on wrapper
                };
            } else if (key === "forEach") {
                out = function (cb, thisArg) {
                    if (typeof cb !== "function") return t.forEach(cb, thisArg);
                    return t.forEach((v, k) => cb.call(thisArg, _unwrapCollectionMaybe(v, shallow), k, receiver));
                };
            } else if (key === "values") {
                out = function () {
                    return _wrapProxyRefsValueIterator(t.values(), shallow);
                };
            } else if (key === "entries") {
                out = function () {
                    return _wrapProxyRefsEntryIterator(t.entries(), shallow);
                };
            } else if (key === Symbol.iterator) {
                out = function () {
                    return _wrapProxyRefsEntryIterator(t[Symbol.iterator](), shallow);
                };
            } else {
                // Critical: bind functions to the underlying Map/proxy to preserve brand checks.
                const val = Reflect.get(t, key, t);
                if (typeof val === "function") {
                    out = val.bind(t);
                } else {
                    return val; // do NOT cache dynamic getters like size
                }
            }

            fnCache.set(key, out);
            return out;
        },
    });

    _MAP_REFS_PROXY_CACHE.set(map, proxy);
    return proxy;
}

/**
 * proxySetRefs(set, opts?)
 * - Unwraps ref values on iteration + forEach.
 * - NOTE: This does not (and should not) “fix” identity semantics for has()/delete()
 *   if your Set stores refs — it remains an identity collection.
 *
 * opts:
 *  - shallow: boolean (default false)
 */
export function proxySetRefs(set, opts) {
    const raw = toRaw(set);
    if (!(raw instanceof Set)) return set;

    const cached = _SET_REFS_PROXY_CACHE.get(set);
    if (cached) return cached;

    const shallow = !!(opts && opts.shallow === true);
    const fnCache = new Map();

    const proxy = new Proxy(set, {
        get(t, key, receiver) {
            if (key === RAW) return toRaw(t);
            if (key === "__rn_isProxySetRefs") return true;

            const hit = fnCache.get(key);
            if (hit) return hit;

            let out;

            if (key === "forEach") {
                out = function (cb, thisArg) {
                    if (typeof cb !== "function") return t.forEach(cb, thisArg);
                    return t.forEach((v) => {
                        const u = _unwrapCollectionMaybe(v, shallow);
                        return cb.call(thisArg, u, u, receiver);
                    });
                };
            } else if (key === "values" || key === "keys") {
                out = function () {
                    return _wrapProxyRefsValueIterator(t.values(), shallow);
                };
            } else if (key === "entries") {
                out = function () {
                    const it = t.entries();
                    return {
                        [Symbol.iterator]() {
                            return this;
                        },
                        next() {
                            const r = it.next();
                            if (r.done) return r;
                            const v = r.value;
                            const u = _unwrapCollectionMaybe(v[0], shallow);
                            return { value: [u, u], done: false };
                        },
                    };
                };
            } else if (key === Symbol.iterator) {
                out = function () {
                    return _wrapProxyRefsValueIterator(t[Symbol.iterator](), shallow);
                };
            } else {
                const val = Reflect.get(t, key, t);
                if (typeof val === "function") {
                    out = val.bind(t);
                } else {
                    return val;
                }
            }

            fnCache.set(key, out);
            return out;
        },
    });

    _SET_REFS_PROXY_CACHE.set(set, proxy);
    return proxy;
}

/**
 * proxyCollectionRefs(target, opts?)
 * Convenience: route Map => proxyMapRefs, Set => proxySetRefs, else passthrough.
 */
export function proxyCollectionRefs(target, opts) {
    const raw = toRaw(target);
    if (raw instanceof Map) return proxyMapRefs(target, opts);
    if (raw instanceof Set) return proxySetRefs(target, opts);
    return target;
}

// Convenience constructors (opt-in unwrapping, keeps core semantics untouched)
export function reactiveMapRefs(iterable, opts) {
    return proxyMapRefs(reactive(new Map(iterable)), opts);
}
export function reactiveSetRefs(iterable, opts) {
    return proxySetRefs(reactive(new Set(iterable)), opts);
}







// ───────────────────────────────────────────────────────────────────────────────
// UPDATED: batching & helpers
// ───────────────────────────────────────────────────────────────────────────────
export function batch(fn) {
    BATCH++;
    try {
        return fn();
    } finally {
        BATCH--;
        if (BATCH === 0) {
            qMicro(() => {
                // Schedule nodes touched during the batch
                _BATCH_QUEUE.forEach((n) => {
                    try {
                        scheduleNodeIfNeeded(n);
                    } catch {}
                });
                _BATCH_QUEUE.clear();

                flushLoop();
            });
        }

    }
}

export function onCleanup(fn) {
    if (CURRENT === null || typeof fn !== "function") return;
    const node = CURRENT;
    const prev = node._cleanup;
    node._cleanup = prev
        ? () => {
              try {
                  prev();
              } finally {
                  try {
                      fn();
                  } catch {}
              }
          }
        : fn;
}

export function untrack(fn) {
    const prev = TRACKING;
    TRACKING = false;
    try {
        return fn();
    } finally {
        TRACKING = prev;
    }
}
export function peek(sig) {
    const prev = TRACKING;
    TRACKING = false;
    try {
        return typeof sig === "function" ? sig() : undefined;
    } finally {
        TRACKING = prev;
    }
}

export function startTransition(fn) {
    TRANSITIONS++;
    try {
        return fn();
    } finally {
        TRANSITIONS--;
        // ensure pending low-lane work progresses
        qMicro(flushLoop);
    }
}


export function nextTick(fn) {
    return new Promise((resolve) => {
        const task = () => {
            if (typeof fn === "function") {
                try {
                    fn();
                } catch (e) {
                    handleError(e, { phase: "nextTick" });
                }
            }
            resolve();
        };

        // If nothing is queued, resolve on next microtask (like Vue)
        if (moreWork() === 0 && _flushing !== true) {
            qMicro(task);
            return;
        }

        _nextTickQ.push(task);
        // ensure the scheduler progresses
        qMicro(flushLoop);
    });
}


// ───────────────────────────────────────────────────────────────────────────────
// Back-compat: createScheduler() (light wrapper around internal scheduler)
// ───────────────────────────────────────────────────────────────────────────────
export function createScheduler() {
    return {
        schedule(fn) {
            // Legacy API: always normal priority
            const t = () => {
                try {
                    fn();
                } catch {}
            };
            scheduleTask(t, "normal");
        },
    };
}

// ───────────────────────────────────────────────────────────────────────────────
// Lifecycle helpers (kept as before for function components)
// ───────────────────────────────────────────────────────────────────────────────
export function createLifecycle() {
    const onMountCbs = [];
    const onUnmountCbs = [];
    const onErrorCbs = [];
    return {
        onMount(fn) {
            onMountCbs.push(fn);
        },
        onUnmount(fn) {
            onUnmountCbs.push(fn);
        },
        onError(fn) {
            onErrorCbs.push(fn);
        },
        _runMount() {
            for (let i = 0; i < onMountCbs.length; i++) {
                try {
                    onMountCbs[i]();
                } catch {}
            }
        },
        _runUnmount() {
            for (let i = 0; i < onUnmountCbs.length; i++) {
                try {
                    onUnmountCbs[i]();
                } catch {}
            }
        },
        _runError(err) {
            for (let i = 0; i < onErrorCbs.length; i++) {
                try {
                    onErrorCbs[i](err);
                } catch {}
            }
        },
    };
}

// ───────────────────────────────────────────────────────────────────────────────
// Context API (kept, plus `useContext` alias)
// ───────────────────────────────────────────────────────────────────────────────
export function createContext(defaultValue) {
    return { _default: defaultValue, _stack: [] };
}
export function provide(ctx, value) {
    if (!ctx || !ctx._stack) return;
    ctx._stack.push(value);
}
export function useContext(ctx) {
    if (!ctx || !ctx._stack) return undefined;
    return ctx._stack.length ? ctx._stack[ctx._stack.length - 1] : ctx._default;
}
// Legacy alias
export const use = useContext;

// ───────────────────────────────────────────────────────────────────────────────
// Dev helpers
// ───────────────────────────────────────────────────────────────────────────────
export function markDirty(nodeLike) {
    // Accept a signal getter or computed getter; poke dependents
    try {
        const n = nodeLike && nodeLike.name != null ? nodeLike : null; // name is optional
        // we cannot reach internals directly without exposing; rely on scheduling loop to pick pending work
        qMicro(flushLoop);
    } catch {}
}
export function inspect(nodeLike) {
    // Best-effort anonymous inspection for devtools
    const info = {};
    try {
        if (typeof nodeLike === "function") {
            // Heuristics: signals have .set; computeds don't
            info.type = nodeLike.set ? "signal" : "computed";
        } else if (nodeLike && nodeLike.kind === "effect") {
            info.type = "effect";
        }
    } catch {}
    return info;
}
export function graphSnapshot() {
    // Note: weak containers prevent strong retention; snapshot is structural only.
    return {
        // cheap counters; detailed graphs would require tracked registries
        approx: "Signals/Computeds/Effects are weak-tracked; use plugins for deep inspection.",
    };
}


export function getActiveSignalsSnapshot() {
  const snap = {};
  for (const [key, sig] of _GLOBAL_SIGNAL_REGISTRY.entries()) {
    try { snap[key] = sig(); } catch {}
  }
  return snap;
}


export function restoreSignals(snapshot) {
  if (!snapshot || typeof snapshot !== "object") return;
  for (const [k, v] of Object.entries(snapshot)) {
    const sig = _GLOBAL_SIGNAL_REGISTRY.get(k);
    if (sig && typeof sig.set === "function") sig.set(v);
  }
}


// ───────────────────────────────────────────────────────────────────────────────
// NEW: Vue-like + React-like Compatibility Layer (additive; does not remove anything)
// ───────────────────────────────────────────────────────────────────────────────

// Aliases (Solid-ish familiarity)
export const createSignal = signal;
export const createEffect = effect;
export const createMemo = memo;

// Type guards
export function isSignal(v) {
    return typeof v === "function" && typeof v.set === "function";
}

export function isRef(v) {
    if (!v) return false;
    if (typeof v === "function") return v.__v_isRef === true || v.__rn_isRef === true || v._isComputed === true || isSignal(v);
    if (typeof v === "object") return v.__v_isRef === true || v.__rn_isRef === true || Object.prototype.hasOwnProperty.call(v, "value");
    return false;
}

export function unref(v) {
    if (typeof v === "function") return isRef(v) ? v() : v;
    if (v && typeof v === "object" && isRef(v)) return v.value;
    return v;
}

// Alias (Vue 3 has toValue in newer docs; this is the same idea)
export const toValue = unref;

// Vue-like refs (in this engine, refs are still callable functions to preserve existing ergonomics)
function _decorateCallableRef(read, extra) {
    try {
        Object.defineProperty(read, "__v_isRef", { value: true });
        Object.defineProperty(read, "__rn_isRef", { value: true });
        if (extra && typeof extra === "object") {
            for (const k of Object.keys(extra)) {
                try {
                    Object.defineProperty(read, k, { value: extra[k] });
                } catch {}
            }
        }
        Object.defineProperty(read, "value", {
            get() {
                return read();
            },
            set(v) {
                if (typeof read.set === "function") read.set(v);
            },
        });
    } catch {}
    return read;
}

function _refOpts(opts) {
    // Vue-ish identity semantics for refs by default
    if (opts && typeof opts.equals === "function") return opts;
    return Object.assign({ equals: Object.is }, opts);
}

// Vue-like refs (still callable functions to preserve existing ergonomics)
export function ref(value, opts) {
    const v = value && typeof value === "object" ? reactive(value) : value;

    const r = signal(v, _refOpts(opts));
    const baseSet = r.set;

    // Vue behavior: assigning objects to ref.value should make them reactive (deep)
    r.set = function set(next) {
        const cur = peek(r);
        const n = typeof next === "function" ? next(cur) : next;
        const wrapped = n && typeof n === "object" ? reactive(n) : n;
        baseSet(wrapped);
    };

    return _decorateCallableRef(r);
}

export function shallowRef(value, opts) {
    const r = signal(value, _refOpts(opts));
    return _decorateCallableRef(r, { __rn_isShallowRef: true, __v_isShallow: true });
}


// Vue-compatible: customRef(track, trigger) => { get, set }
export function customRef(factory) {
    if (typeof factory !== "function") return ref(undefined);

    const dep = signal(0);
    const track = () => dep();
    const trigger = () => dep.set((v) => v + 1);

    let _value;
    let get = () => _value;
    let set = (v) => {
        _value = v;
        trigger();
    };

    try {
        const res = factory(track, trigger);
        if (res && typeof res === "object") {
            if (typeof res.get === "function") get = res.get;
            if (typeof res.set === "function") set = res.set;
        }
    } catch (e) {
        handleError(e, { phase: "customRef" });
    }

    function read() {
        track();
        return get();
    }

    read.set = function setNext(next) {
        const cur = untrack(() => get());
        const n = typeof next === "function" ? next(cur) : next;
        try {
            set(n);
        } catch (e) {
            handleError(e, { phase: "customRef:set" });
        }
    };

    // ensure triggerRef(custom) works
    read.trigger = trigger;

    return _decorateCallableRef(read, { __rn_isCustomRef: true });
}

export function triggerRef(r) {
    if (!r) return;
    // callable refs/signals (primary shape in this engine)
    if (typeof r === "function" && typeof r.trigger === "function") return r.trigger();
    // allow object-shaped custom refs that expose trigger()
    if (typeof r === "object" && typeof r.trigger === "function") return r.trigger();
}


// Vue-like toRef / toRefs
export function toRef(obj, key, defaultValue) {
    return computed(
        {
            get() {
                const v = obj ? obj[key] : undefined;
                return v === undefined ? defaultValue : v;
            },
            set(v) {
                if (obj) obj[key] = v;
            },
        },
        null,
        { keepAlive: true }
    );
}

export function toRefs(obj) {
    if (!obj || typeof obj !== "object") return obj;
    const out = Array.isArray(obj) ? new Array(obj.length) : {};
    const keys = Object.keys(obj);
    for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        out[k] = toRef(obj, k);
    }
    return out;
}

// Deep traversal for watch(..., { deep:true })
function _traverse(v, seen) {
    if (!v || typeof v !== "object") return v;
    if (!seen) seen = new Set();
    if (seen.has(v)) return v;
    seen.add(v);

    if (Array.isArray(v)) {
        for (let i = 0; i < v.length; i++) _traverse(v[i], seen);
        return v;
    }

    // Collections (Map/Set)
    if (v instanceof Map) {
        v.forEach((val, key) => {
            _traverse(key, seen);
            _traverse(val, seen);
        });
        return v;
    }
    if (v instanceof Set) {
        v.forEach((val) => _traverse(val, seen));
        return v;
    }

    const keys = Object.keys(v);
    for (let i = 0; i < keys.length; i++) {
        _traverse(v[keys[i]], seen);
    }
    return v;
}


function _readSource(s) {
    if (typeof s === "function") return s();
    return unref(s);
}

// Vue-like watchEffect
export function watchEffect(fn, opts) {
    opts = opts || {};
    const flush = opts.flush || "pre";
    const priority = flush === "pre" ? "high" : flush === "post" ? "low" : "normal";
    const sync = flush === "sync" || opts.sync === true;

    return effect(
        () => {
            // Vue passes onCleanup; we mirror that (internally uses onCleanup())
            const ret = fn((cb) => onCleanup(cb));
            if (typeof ret === "function") onCleanup(ret);
        },
        null,
        { priority, sync, onError: opts.onError }
    );
}

// Vue-like watch
export function watch(source, cb, opts) {
    opts = opts || {};
    const flush = opts.flush || "pre";
    const priority = flush === "pre" ? "high" : flush === "post" ? "low" : "normal";
    const sync = flush === "sync" || opts.sync === true;

    const deepDefault =
        source && typeof source === "object" && !Array.isArray(source) && !isRef(source) && typeof source !== "function";
    const deep = opts.deep != null ? !!opts.deep : deepDefault;

    const equals = typeof opts.equals === "function" ? opts.equals : Object.is;

    const INIT = Symbol("rn.watch.init");
    let oldValue = INIT;

    let cleanup = null;
    const onInvalidate = (fn) => {
        cleanup = typeof fn === "function" ? fn : null;
    };

    let jobToken = 0;
    let stop = () => {};

    function getValue() {
        if (Array.isArray(source)) {
            const arr = new Array(source.length);
            for (let i = 0; i < source.length; i++) arr[i] = _readSource(source[i]);
            return arr;
        }
        if (typeof source === "function") return source();
        if (isRef(source)) return unref(source);
        return source;
    }

    function runCb(newVal, prevVal) {
        const token = ++jobToken;

        const job = () => {
            if (token !== jobToken) return;

            if (cleanup) {
                try {
                    cleanup();
                } catch {}
                cleanup = null;
            }

            try {
                untrack(() => cb(newVal, prevVal === INIT ? undefined : prevVal, onInvalidate));
            } catch (e) {
                handleError(e, { phase: "watch", onError: opts.onError });
            }

            if (opts.once === true) stop();
        };

        if (flush === "post") nextTick(job);
        else job();
    }

    stop = effect(
        () => {
            const v = getValue();
            if (deep) _traverse(v);

            if (oldValue === INIT) {
                oldValue = v;
                if (opts.immediate === true) runCb(v, INIT);
                return;
            }

            // For arrays, do element-level compare (closer to Vue behavior)
            let changed = false;
            if (Array.isArray(v) && Array.isArray(oldValue)) {
                if (v.length !== oldValue.length) changed = true;
                else {
                    for (let i = 0; i < v.length; i++) {
                        if (!equals(v[i], oldValue[i])) {
                            changed = true;
                            break;
                        }
                    }
                }
            } else {
                changed = deep || !equals(v, oldValue);
            }

            if (!changed) return;

            const prev = oldValue;
            oldValue = v;
            runCb(v, prev);
        },
        null,
        { priority, sync, onError: opts.onError }
    );

    return stop;
}

// Convenience wrappers
export function watchPostEffect(fn, opts) {
    return watchEffect(fn, Object.assign({}, opts, { flush: "post" }));
}
export function watchSyncEffect(fn, opts) {
    return watchEffect(fn, Object.assign({}, opts, { flush: "sync" }));
}

// ───────────────────────────────────────────────────────────────────────────────
// React-like hooks (not React; just familiar shapes)
// ───────────────────────────────────────────────────────────────────────────────

export function useState(initial, opts) {
    const init = typeof initial === "function" ? initial() : initial;
    const s = signal(init, opts);
    const setState = (v) => s.set(v);
    return [s, setState];
}

export function useReducer(reducer, initialArg, init, opts) {
    const initial = typeof init === "function" ? init(initialArg) : initialArg;
    const s = signal(initial, opts);
    const dispatch = (action) => s.set((prev) => reducer(prev, action));
    return [s, dispatch];
}

// React's useRef is NOT reactive; it's a stable box.
export function useRef(initialValue) {
    return { current: initialValue };
}

export function useMemo(factory, deps, opts) {
    return computed(
        () => {
            if (Array.isArray(deps)) {
                for (let i = 0; i < deps.length; i++) _readSource(deps[i]);
            }
            return factory();
        },
        null,
        opts
    );
}

export function useCallback(fn, deps, opts) {
    return useMemo(() => fn, deps, opts);
}

// React-like effect with dependency-array semantics:
// - useEffect(fn) => fine-grained effect (tracks reads), scheduled low priority (post-ish)
// - useEffect(fn, deps) => runs when deps change; callback body does NOT create dependencies.
export function useEffect(fn, deps, opts) {
    if (Array.isArray(deps)) {
        return watch(
            () => deps.map((d) => _readSource(d)),
            (_nv, _ov, onInvalidate) => {
                const ret = untrack(() => fn());
                if (typeof ret === "function") onInvalidate(ret);
            },
            Object.assign({ immediate: true, flush: "post" }, opts)
        );
    }

    // no deps array: treat as fine-grained effect (useful in a non-rerendering system)
    return effect(fn, null, Object.assign({ priority: "low" }, opts));
}

export function useLayoutEffect(fn, deps, opts) {
    if (Array.isArray(deps)) {
        return watch(
            () => deps.map((d) => _readSource(d)),
            (_nv, _ov, onInvalidate) => {
                const ret = untrack(() => fn());
                if (typeof ret === "function") onInvalidate(ret);
            },
            Object.assign({ immediate: true, flush: "sync" }, opts)
        );
    }

    return effect(fn, null, Object.assign({ sync: true, priority: "high" }, opts));
}

// React-ish transition: we expose a pending signal + startTransition wrapper.
export function useTransition() {
    const pending = signal(false);
    const start = (fn) => {
        pending.set(true);
        startTransition(() => {
            try {
                fn();
            } finally {
                // settle when the scheduler becomes idle
                nextTick(() => pending.set(false));
            }
        });
    };
    return [pending, start];
}

export function useTransitionState() {
    const state = signal("idle");
    const start = (fn) => {
        state.set("pending");
        startTransition(() => {
            fn();
            state.set("idle");
        });
    };
    return [state, start];
}



```

1. reactive-map.js: resources/assets/js/reactive/libs/reactive-map.js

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

1. offline-queue.js: resources/assets/js/reactive/libs/offline-queue.js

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
1. resources/assets/js/reactive/libs/reactivity.js
2. resources/assets/js/reactive/libs/reactive-map.js
3. resources/assets/js/reactive/libs/offline-queue.js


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


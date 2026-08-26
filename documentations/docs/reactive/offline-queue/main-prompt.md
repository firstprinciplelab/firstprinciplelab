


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
  `resources/assets/js/reactive/libs/offline-queue.js`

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

**Module name:** `Rawnode Reactive Offline Queue`
**Module path:** `resources/assets/js/reactive/libs/offline-queue.js`
**Source code:** (provided below)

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

1. directives: resources/assets/js/reactive/libs/directives

```js
  

/**
 * /resources/assets/js/reactive/libs/directives.js
 * Next‑gen directives layer for rawnode‑reactive.
 * - Zero deps; ESM by default; tiny UMD wrapper appended below.
 * - PUBLIC API: registry + core directives + compile helpers.
 *
 * Back‑compat: exports rif, rshow, rmodel, rlist mirroring legacy semantics.
 *
 * UPDATED REGIONS are marked "UPDATED".
 */

"use strict";

// ───────────────────────────────────────────────────────────────────────────────
// Imports (reactivity core)
// ───────────────────────────────────────────────────────────────────────────────
import { signal, effect, batch, onCleanup } from "./reactivity.js";
import $, { emit as domxEmit } from "./domx.js";


// ───────────────────────────────────────────────────────────────────────────────
// Internal helpers
// ───────────────────────────────────────────────────────────────────────────────
const _g = (typeof globalThis !== "undefined" ? globalThis : (typeof window !== "undefined" ? window : (typeof global !== "undefined" ? global : {})));


// DomX directive-phase bridge: emits `directive:*` lifecycle events for plugins/devtools.
function dxEmit(phase, payload) {
	try { typeof domxEmit === "function" && domxEmit(`directive:${phase}`, payload); } catch {}
}


// small util (no deps)
function toGetter(src) {
  if (typeof src === "function") return src;
  return () => src;
}
function asNode(x) {
  if (x == null) return document.createTextNode("");
  if (x.nodeType != null) return x;
  return document.createTextNode(String(x));
}
function noop() {}
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
/** Per‑node disposer bucket */
/** Per‑node disposer bucket (non-Element nodes). */
const DISPOSERS = new WeakMap();

/**
 * Track a disposer for a node.
 * - Elements: prefer DomX cleanup bucket so DomX auto-dispose can clean these up too.
 * - Non-elements (Comment/Text/DocumentFragment): fall back to local DISPOSERS.
 */
function trackDispose(target, fn) {
	if (!fn) return;

	// Prefer DomX cleanup for Elements so removals outside directive system still dispose correctly.
	try {
		if (target && target.nodeType === 1) {
			$(target).cleanup(fn);
			return;
		}
	} catch {}

	let arr = DISPOSERS.get(target);
	if (!arr) {
		arr = [];
		DISPOSERS.set(target, arr);
	}
	arr.push(fn);
}

export function disposeNode(target) {
	// First: if it's an Element, run DomX cleanup tree (covers directive effects + event listeners).
	try {
		if (target && target.nodeType === 1) {
			$(target).dispose();
		}
	} catch {}

	// Then: run any locally tracked disposers (for non-Element nodes or fallback cases).
	const arr = DISPOSERS.get(target);
	if (arr && arr.length) {
		for (let i = 0; i < arr.length; i++) {
			try { arr[i](); } catch {}
		}
		DISPOSERS.delete(target);
	}
}


// ───────────────────────────────────────────────────────────────────────────────
// Scheduler (UPDATED) – cooperative, non‑blocking
// ───────────────────────────────────────────────────────────────────────────────
const hasRIC = typeof _g.requestIdleCallback === "function";
const hasRAF = typeof _g.requestAnimationFrame === "function";
const _now = typeof _g.performance !== "undefined" && _g.performance && typeof _g.performance.now === "function"
  ? () => _g.performance.now() : () => Date.now();

/**
 * Policy: { mode: 'microtask'|'raf'|'idle', budgetMs?: number }
 */
let _policy = { mode: "microtask", budgetMs: 7 };
export function setDirectiveSchedulerPolicy(p) {
  _policy = Object.assign({}, _policy, p || {});
}
export function getDirectiveSchedulerPolicy() { return Object.assign({}, _policy); }

function _nextTick(fn) {
  Promise.resolve().then(fn).catch(noop);
}
function _schedule(fn, mode = _policy.mode) {
  if (mode === "raf" && hasRAF) return _g.requestAnimationFrame(() => fn());
  if (mode === "idle" && hasRIC) return _g.requestIdleCallback(() => fn(), { timeout: 100 });
  // microtask
  _nextTick(fn);
  return 0;
}

async function forEachArrayChunked(items, cb, budgetMs = _policy.budgetMs, maxPerSlice = 999999) {
  let i = 0;
  while (i < items.length) {
    const start = _now();
    let did = 0;
    for (; i < items.length; i++, did++) {
      await cb(items[i], i);
      if (did + 1 >= maxPerSlice) break;
      if (_now() - start >= budgetMs) { i++; break; }
    }
    if (i < items.length) await new Promise((r) => _schedule(r, _policy.mode));
  }
}

// ───────────────────────────────────────────────────────────────────────────────
// Directive Registry (UPDATED)
// ───────────────────────────────────────────────────────────────────────────────

/**
 * @typedef {Object} DirectiveHooks
 * @property {(el:HTMLElement, value:any, args:Object) => void|(()=>void)} [mount]
 * @property {(el:HTMLElement, value:any, args:Object) => void} [update]
 * @property {(el:HTMLElement) => void} [unmount]
 */

/**
 * @callback DirectiveFactory
 * @param {object} ctx { effect, signal, batch, onCleanup, schedule }
 * @returns {DirectiveHooks}
 */

const _REGISTRY = new Map();

/** register / get / has / unregister */
export function registerDirective(name, factory) {
  if (!name || typeof factory !== "function") throw new Error("[directives] registerDirective(name, factory) requires a function");
  _REGISTRY.set(String(name), factory);
  return () => _REGISTRY.delete(String(name));
}
export function getDirective(name) {
  return _REGISTRY.get(String(name)) || null;
}
export function hasDirective(name) { return _REGISTRY.has(String(name)); }
export function unregisterDirective(name) { return _REGISTRY.delete(String(name)); }

// Shared context object handed to every directive factory
function _ctxFor(el) {
  return {
    effect, signal, batch, onCleanup,
    schedule: (fn, mode) => _schedule(fn, mode),
    onCleanup(fn) { trackDispose(el, fn); },
  };
}

// ───────────────────────────────────────────────────────────────────────────────
// Attribute parser (UPDATED): r-foo[:arg][.mod[=v]...]="expr"
// ───────────────────────────────────────────────────────────────────────────────
const RX_R = /^r-([a-zA-Z0-9_-]+)(?::([a-zA-Z0-9_-]+))?((?:\.[a-zA-Z0-9_-]+(?:=[^.\s]+)?)*)$/;
function parseMods(s) {
  if (!s) return { mods: [], dict: {} };
  const raw = s.split(".").filter(Boolean);
  const mods = [];
  const dict = Object.create(null);
  for (const m of raw) {
    const eq = m.indexOf("=");
    if (eq > -1) {
      const k = m.slice(0, eq);
      let v = m.slice(eq + 1);
      const num = Number(v);
      v = String(num) === v ? num : v;
      dict[k] = v;
      mods.push(k);
    } else {
      dict[m] = true;
      mods.push(m);
    }
  }
  return { mods, dict };
}

/**
 * @typedef {object} AttrDescriptor
 * @property {string} name        // directive name e.g. "on", "bind", "if"
 * @property {string|null} arg    // optional arg e.g. "click", "class"
 * @property {string[]} mods      // list of modifiers
 * @property {Record<string,any>} mod           // modifiers as dict (truthy or value)
 * @property {string} expr        // attribute RHS (raw string)
 */
export function parseAttrDescriptor(attrName, attrValue) {
  const m = attrName.match(RX_R);
  if (!m) return null;
  const [, name, arg, rest] = m;
  const { mods, dict } = parseMods(rest || "");
  return { name, arg: arg || null, mods, mod: dict, expr: attrValue || "" };
}

// ───────────────────────────────────────────────────────────────────────────────
// Registry‑driven application helpers
// ───────────────────────────────────────────────────────────────────────────────
function getFromCtx(ctx, key) {
  if (!key) return undefined;
  if (ctx && Object.prototype.hasOwnProperty.call(ctx, key)) return ctx[key];
  // dotted path: a.b.c
  if (!ctx || key.indexOf(".") === -1) return ctx ? ctx[key] : undefined;
  try {
    const parts = key.split(".");
    let cur = ctx;
    for (let i = 0; i < parts.length; i++) cur = cur == null ? undefined : cur[parts[i]];
    return cur;
  } catch { return undefined; }
}

/**
 * Mount one directive attribute onto an element.
 * Returns a disposer.
 */
export function applyDirectiveAttr(el, descriptor, ctx, extraArgs = {}) {
	const def = getDirective(descriptor.name);
	if (!def) return () => {};

	const factory = def;
	const dctx = _ctxFor(el);
	const hooks = factory(dctx) || {};

	// resolve value from ctx; accept literal (numbers, booleans) and functions
	const raw = descriptor.expr;
	let value = getFromCtx(ctx, raw);

	// If undefined and the raw string looks literal, coerce
	if (value === undefined) {
		const v = raw;
		if (v === "true") value = true;
		else if (v === "false") value = false;
		else if (v === "null") value = null;
		else if (v === "undefined") value = undefined;
		else if (!isNaN(Number(v))) value = Number(v);
		else value = raw; // treat as string constant
	}

	const meta = {
		el,
		name: descriptor.name,
		arg: descriptor.arg || null,
		mods: descriptor.mods || [],
		mod: descriptor.mod || {},
		expr: descriptor.expr || "",
	};

	// mount lifecycle
	let cleanup = null;
	dxEmit("mount:start", Object.assign({ value }, meta));

	try {
		if (typeof hooks.mount === "function") {
			const ret = hooks.mount(
				el,
				value,
				Object.assign({ arg: descriptor.arg, mod: descriptor.mod, mods: descriptor.mods }, extraArgs)
			);
			if (typeof ret === "function") cleanup = ret;
		}
	} catch (err) {
		dxEmit("error", Object.assign({ phase: "mount", error: err, value }, meta));
		if (_g && _g.console) console.error(`[r-${descriptor.name}] mount error on`, el, err);
	}

	dxEmit("mount:end", Object.assign({ value }, meta));

	// reactive update lifecycle (value may be a signal or fn)
	try {
		if (typeof hooks.update === "function") {
			const get = typeof value === "function" ? value : () => value;
			const stop = effect(() => {
				const v = get();
				dxEmit("update:start", Object.assign({ value: v }, meta));
				try {
					hooks.update(
						el,
						v,
						Object.assign({ arg: descriptor.arg, mod: descriptor.mod, mods: descriptor.mods }, extraArgs)
					);
				} catch (err) {
					dxEmit("error", Object.assign({ phase: "update", error: err, value: v }, meta));
					if (_g && _g.console) console.error(`[r-${descriptor.name}] update error on`, el, err);
				} finally {
					dxEmit("update:end", Object.assign({ value: v }, meta));
				}
			});
			trackDispose(el, stop);
		}
	} catch (err) {
		dxEmit("error", Object.assign({ phase: "effect", error: err }, meta));
		if (_g && _g.console) console.error(`[r-${descriptor.name}] effect/update error on`, el, err);
	}

	// unmount
	let unmounted = false;
	const un = () => {
		if (unmounted) return;
		unmounted = true;

		dxEmit("unmount:start", meta);
		try { if (cleanup) cleanup(); } catch {}
		try { if (typeof hooks.unmount === "function") hooks.unmount(el); } catch {}
		dxEmit("unmount:end", meta);
	};

	trackDispose(el, un);
	return un;
}


/**
 * Scan an element, parse r-* attributes, and mount directives.
 * Returns a disposer to unbind all.
 */


// libs/directives.js

/**
 * Scans the DOM tree for elements with directives (r-* or x-model)
 * and applies the binding logic to them.
 */


/**
 * Scans the tree for 'r-on:*' and 'x-model' attributes.
 * Returns a cleanup function to remove listeners and stop effects.
 */
export function applyDirectivesTree(root, ctx) {
    if (!root || (root.nodeType !== 1 && root.nodeType !== 11)) return () => {};

    const disposers = [];
    const candidates = [];

    // Helper: does element have our attributes?
    const hasDirectives = (el) => {
        return Array.from(el.attributes || []).some(a => 
            a.name.startsWith("r-on:") || a.name === 'x-model'
        );
    };

    // 1. Find candidates (root + descendants)
    if (root.nodeType === 1 && hasDirectives(root)) candidates.push(root);
    if (root.querySelectorAll) {
        const all = root.querySelectorAll("*");
        for (const el of all) {
            if (hasDirectives(el)) candidates.push(el);
        }
    }

    // 2. Bind them
    for (const el of candidates) {
        // Prevent double-binding if we re-scan same nodes
        if (el._rnr_bound) continue;
        
        const off = applyDirectivesToElement(el, ctx);
        disposers.push(off);
        // Mark as bound (simple prevention, ideally cleaned up on morph)
        // Note: In a morphing setup, nodes might be replaced, so this is safe-ish.
    }

    // Return big cleanup function
    return function unbind() {
        for (let i = 0; i < disposers.length; i++) {
            try { disposers[i](); } catch {}
        }
    };
}

function applyDirectivesToElement(el, ctx) {
	const cleanups = [];

	// --- 1. Event Listeners (r-on:click="method") ---
	Array.from(el.attributes).forEach(attr => {
		if (attr.name.startsWith("r-on:")) {
			const eventName = attr.name.slice(5); // remove 'r-on:'
			const handlerName = attr.value;

			const meta = { el, name: "on", arg: eventName, expr: handlerName, mods: [], mod: {} };

			dxEmit("mount:start", meta);

			const handler = ctx[handlerName];
			if (typeof handler === "function") {
				const wrapper = (e) => handler.call(ctx, e);
				el.addEventListener(eventName, wrapper);

				const off = () => {
					dxEmit("unmount:start", meta);
					try { el.removeEventListener(eventName, wrapper); } catch {}
					dxEmit("unmount:end", meta);
				};

				cleanups.push(off);
				trackDispose(el, off);
				dxEmit("mount:end", meta);
			} else {
				dxEmit("error", Object.assign({ phase: "mount", error: new Error(`Method '${handlerName}' not found`) }, meta));
				if (_g && _g.console) console.warn(`[VanillaBlade] Method '${handlerName}' not found for event '${eventName}'`);
				dxEmit("mount:end", meta);
			}
		}
	});

	// --- 2. Two-Way Binding (x-model="signalName") ---
	if (el.hasAttribute("x-model")) {
		const prop = el.getAttribute("x-model");
		const sig = ctx[prop];

		const meta = { el, name: "model", arg: null, expr: prop, mods: [], mod: {} };

		dxEmit("mount:start", meta);

		if (sig && typeof sig === "function") {
			// A. State -> View (Reactivity)
			const stopEffect = effect(() => {
				const val = sig();
				dxEmit("update:start", Object.assign({ value: val }, meta));
				try {
					if (el.type === "checkbox") {
						el.checked = !!val;
					} else if (el.type === "radio") {
						el.checked = (String(el.value) === String(val));
					} else {
						el.value = (val === null || val === undefined) ? "" : val;
					}
				} catch (err) {
					dxEmit("error", Object.assign({ phase: "update", error: err, value: val }, meta));
				} finally {
					dxEmit("update:end", Object.assign({ value: val }, meta));
				}
			});
			cleanups.push(stopEffect);
			trackDispose(el, stopEffect);

			// B. View -> State (Input Event)
			const handler = () => {
				let val = el.type === "checkbox" ? el.checked : el.value;
				if (el.type === "number") val = Number(val);
				try {
					if (typeof sig.set === "function") {
						sig.set(val);
					}
				} catch (err) {
					dxEmit("error", Object.assign({ phase: "input", error: err, value: val }, meta));
				}
			};

			el.addEventListener("input", handler);
			el.addEventListener("change", handler);

			const off = () => {
				dxEmit("unmount:start", meta);
				try {
					el.removeEventListener("input", handler);
					el.removeEventListener("change", handler);
				} catch {}
				dxEmit("unmount:end", meta);
			};

			cleanups.push(off);
			trackDispose(el, off);

			dxEmit("mount:end", meta);
		} else {
			dxEmit("error", Object.assign({ phase: "mount", error: new Error(`x-model: '${prop}' is not a signal`) }, meta));
			if (_g && _g.console) console.warn(`[VanillaBlade] x-model: '${prop}' is not a signal.`);
			dxEmit("mount:end", meta);
		}
	}

	return () => cleanups.forEach(fn => fn());
}


/**
 * Walk a subtree and apply directives (non‑blocking on very large trees).
 */


// ───────────────────────────────────────────────────────────────────────────────
// Core directives (UPDATED)
// ───────────────────────────────────────────────────────────────────────────────

// ---- r-if ----
export function rif(el, source) {
  const get = toGetter(source);
  const start = document.createComment("r-if:start");
  const end = document.createComment("r-if:end");
  const parent = el.parentNode;
  if (parent) {
    parent.insertBefore(start, el);
    parent.insertBefore(end, el.nextSibling);
    parent.removeChild(el);
  }
  let inserted = false;
  let compiled = false;

  function insertNode() {
    if (inserted) return;
    if (end.parentNode) end.parentNode.insertBefore(el, end);
    inserted = true;
  }
  function removeNode() {
    if (!inserted) return;
    if (el.parentNode) el.parentNode.removeChild(el);
    inserted = false;
  }
  function ensureCompiledOnce(compileFn, ctx) {
    if (compiled) return;
    if (typeof compileFn === "function") {
      try { compileFn(el, ctx); } catch {}
    }
    compiled = true;
  }
  const stop = effect(() => {
    const on = !!get();
    if (on) insertNode(); else removeNode();
  });
  trackDispose(el, stop);
  return {
    anchors: { start, end },
    attachNested(compileFn, ctx) { ensureCompiledOnce(compileFn, ctx); }
  };
}
registerDirective("if", () => ({ mount: (el, v) => { /* handled by compile path */ } }));

// ---- r-show ----
export function rshow(el, source) {
  const get = toGetter(source);
  const prev = el.style.display;
  const stop = effect(() => {
    const on = !!get();
    el.style.display = on ? (prev || "") : "none";
  });
  trackDispose(el, stop);
}
registerDirective("show", (ctx) => ({
  mount(el, v) {
    const get = toGetter(v);
    const prev = el.style.display;
    const stop = effect(() => {
      const on = !!get();
      el.style.display = on ? (prev || "") : "none";
    });
    ctx.onCleanup(stop);
  }
}));

// ---- r-model ----
export function rmodel(el, sig, opts = {}) {
  const get = toGetter(sig);
  const isInput = el instanceof HTMLInputElement;
  const isText = (isInput && el.type !== "checkbox" && el.type !== "radio") || el instanceof HTMLTextAreaElement;
  const isCheckbox = isInput && el.type === "checkbox";
  const isRadio = isInput && el.type === "radio";
  const isSelect = el instanceof HTMLSelectElement;

  let composing = false;
  function readFromEl() {
    if (isCheckbox) return !!el.checked;
    if (isRadio) return el.checked === true ? el.value : get();
    if (isSelect && el.multiple === true) {
      const out = [];
      for (let i = 0; i < el.options.length; i++) if (el.options[i].selected) out.push(el.options[i].value);
      return out;
    }
    if (isSelect) return el.value;
    return el.value;
  }
  function writeToEl(v) {
    if (isCheckbox) { el.checked = !!v; return; }
    if (isRadio) { el.checked = String(v) === String(el.value); return; }
    if (isSelect && el.multiple && Array.isArray(v)) {
      const set = new Set(v.map(String));
      for (let i = 0; i < el.options.length; i++) el.options[i].selected = set.has(String(el.options[i].value));
      return;
    }
    if (isSelect) { el.value = v == null ? "" : String(v); return; }
    // preserve caret for textish
    if (isText) {
      const start = el.selectionStart, end = el.selectionEnd, dir = el.selectionDirection;
      const next = v == null ? "" : String(v);
      if (el.value !== next) {
        el.value = next;
        try { if (start != null && end != null) el.setSelectionRange(start, end, dir || "none"); } catch {}
      }
      return;
    }
    el.value = v == null ? "" : String(v);
  }

  const stop = effect(() => { writeToEl(get()); });
  trackDispose(el, stop);

  function coerce(v) {
    if (opts.trim === true && typeof v === "string") v = v.trim();
    if (opts.number === true) {
      const n = Number(v);
      v = Number.isFinite(n) ? n : v;
    }
    if (typeof opts.parse === "function") {
      try { v = opts.parse(v); } catch {}
    }
    return v;
  }

  // commit with IME safety + optional debounce
  let t = null;
  function commitNow() {
    if (composing) return;
    const cur = get();
    let next = readFromEl();
    next = coerce(next);
    if (typeof sig === "function" && typeof sig.set === "function") {
      if (next !== cur) sig.set(next);
    }
  }
  function scheduleCommit() {
    if (opts.lazy === true) return; // only change event
    if (opts.debounce && opts.debounce > 0) {
      clearTimeout(t);
      t = setTimeout(commitNow, opts.debounce);
    } else {
      commitNow();
    }
  }

  const onInput = () => scheduleCommit();
  const onChange = () => commitNow();
  const onCompStart = () => { composing = true; };
  const onCompEnd = () => { composing = false; commitNow(); };
  el.addEventListener("input", onInput, true);
  el.addEventListener("change", onChange, true);
  el.addEventListener("compositionstart", onCompStart, true);
  el.addEventListener("compositionend", onCompEnd, true);
  trackDispose(el, () => {
    el.removeEventListener("input", onInput, true);
    el.removeEventListener("change", onChange, true);
    el.removeEventListener("compositionstart", onCompStart, true);
    el.removeEventListener("compositionend", onCompEnd, true);
  });
}
registerDirective("model", () => ({
  mount(el, v, args) {
    const opts = {
      trim: !!args.mod.trim,
      number: !!args.mod.number,
      lazy: !!args.mod.lazy,
      debounce: typeof args.mod.debounce === "number" ? args.mod.debounce : undefined,
      parse: typeof v === "object" && typeof v.parse === "function" ? v.parse : undefined,
    };
    // v can be a signal or getter/setter pair; pass as‑is
    return rmodel(el, v, opts);
  }
}));

// ---- r-for (keyed, chunked) ----
function _lisIndices(arr) {
  const n = arr.length;
  const p = new Array(n);
  const result = [];
  let u, v, c;
  for (let i = 0; i < n; i++) {
    const x = arr[i];
    if (x < 0) { p[i] = -1; continue; } // ignore "new"
    u = 0; v = result.length;
    while (u < v) {
      c = ((u + v) / 2) | 0;
      if (arr[result[c]] < x) u = c + 1; else v = c;
    }
    if (u >= result.length) result.push(i); else result[u] = i;
    p[i] = u > 0 ? result[u - 1] : -1;
  }
  u = result.length; v = result[u - 1];
  const seq = new Array(u);
  while (u-- > 0) { seq[u] = v; v = p[v]; }
  return seq;
}

export function rlist(anchorParent, spec, anchorPair) {
  const eachGet = toGetter(spec && spec.each);
  const keyFn = spec && spec.key;
  const render = spec && spec.render;
  if (typeof keyFn !== "function" || typeof render !== "function") {
    throw new Error("[r-for] 'key' and 'render' functions are required");
  }

  const start = anchorPair && anchorPair.start ? anchorPair.start : document.createComment("r-for:start");
  const end = anchorPair && anchorPair.end ? anchorPair.end : document.createComment("r-for:end");
  if (!anchorPair) { anchorParent.appendChild(start); anchorParent.appendChild(end); }

  const byKey = new Map(); // key -> { node }
  const parentOf = () => end.parentNode;

  const stop = effect(async () => {
    const arr = eachGet() || [];
    const nextKeys = new Array(arr.length);
    // 1) Create missing
    for (let i = 0; i < arr.length; i++) {
      const it = arr[i];
      const k = String(keyFn(it, i));
      nextKeys[i] = k;
      if (!byKey.has(k)) {
        const n = render(it, i);
        const node = asNode(n);
        byKey.set(k, { node });
      }
    }
    // 2) Remove stale
    byKey.forEach((rec, k) => {
      if (nextKeys.indexOf(k) === -1) {
        try { rec.node.remove(); } catch {}
        byKey.delete(k);
      }
    });

    // 3) Minimal reordering (LIS over old positions)
    const oldIndexByKey = new Map();
    let idx = 0;
    byKey.forEach((_v, k) => { oldIndexByKey.set(k, idx++); });

    const pos = nextKeys.map(k => {
      const x = oldIndexByKey.has(k) ? oldIndexByKey.get(k) : -1;
      return x;
    });
    const lis = new Set(_lisIndices(pos));

    const parent = parentOf();
    if (!parent) return;

    // Insert/move in chunks to avoid long tasks
    const ops = [];
    for (let i = nextKeys.length - 1; i >= 0; i--) {
      const k = nextKeys[i];
      const rec = byKey.get(k);
      if (!rec) continue;
      const cur = rec.node;
      const anchor = end.previousSibling;
      const shouldStay = lis.has(i) && cur.nextSibling === end; // fast path
      ops.push({ cur, before: end, move: !lis.has(i) || cur.nextSibling !== end });
    }

    await forEachArrayChunked(ops, (op) => {
      if (op.move) parent.insertBefore(op.cur, op.before);
    }, _policy.budgetMs, 64);
  });
  trackDispose(end, stop);
  return { start, end, dispose: stop };
}
registerDirective("for", () => ({
  mount(el, spec) {
    const parent = el.parentNode;
    if (!parent) return;
    const start = document.createComment("r-for:start");
    const end = document.createComment("r-for:end");
    parent.insertBefore(start, el);
    parent.insertBefore(end, el.nextSibling);
    parent.removeChild(el);
    const ctl = rlist(parent, spec, { start, end });
    trackDispose(end, () => ctl.dispose && ctl.dispose());
  }
}));

// ---- r-on (delegated by default, modifiers) ----
const _handlersByType = new Map(); // type -> WeakMap<Element, Set<fn>>
const _rootListeners = new Map();

function _ensureRootListener(type) {
  if (_rootListeners.has(type)) return;
  const table = _handlersByType.get(type) || new WeakMap();
  _handlersByType.set(type, table);
  const rootHandler = (e) => {
    let n = e.target;
    // Traverse up and invoke handlers registered on any ancestor
    const visited = new Set();
    while (n && n !== document) {
      const set = table.get(n);
      if (set && set.size) {
        for (const rec of set) {
          if (visited.has(rec)) continue;
          visited.add(rec);
          // filter "self"
          if (rec.mod.self && e.target !== n) continue;
          // key filters
          if (rec.keyFilter && !rec.keyFilter(e)) continue;
          // run wrapper
          rec.invoke(e);
          if (e.cancelBubble) return;
        }
      }
      n = n.parentNode;
    }
  };
  document.addEventListener(type, rootHandler, { passive: true });
  _rootListeners.set(type, rootHandler);
}

function _addDelegated(el, type, rec) {
  _ensureRootListener(type);
  const table = _handlersByType.get(type);
  let set = table.get(el);
  if (!set) { set = new Set(); table.set(el, set); }
  set.add(rec);
  return () => {
    const s = table.get(el);
    if (!s) return;
    s.delete(rec);
  };
}

function _buildKeyFilter(mod) {
  const keyMap = {
    enter: (e) => e.key === "Enter",
    esc: (e) => e.key === "Escape" || e.key === "Esc",
    space: (e) => e.key === " " || e.key === "Spacebar" || e.code === "Space",
    tab: (e) => e.key === "Tab",
    up: (e) => e.key === "ArrowUp",
    down: (e) => e.key === "ArrowDown",
    left: (e) => e.key === "ArrowLeft",
    right: (e) => e.key === "ArrowRight",
  };
  const keys = Object.keys(keyMap).filter(k => !!mod[k]);
  if (keys.length === 0) return null;
  return (e) => keys.every(k => keyMap[k](e));
}

export function ron(el, type, handler, opts = {}) {
  if (!type || !handler) return () => {};
  // Outside, window, document → direct wiring
  const mod = opts.mod || {};
  const keyFilter = _buildKeyFilter(mod);
  const wrap = (e) => {
    if (mod.prevent) try { e.preventDefault(); } catch {}
    if (mod.stop) try { e.stopPropagation(); } catch {}
    if (mod.stopImmediate) try { e.stopImmediatePropagation(); } catch {}
    handler.call(el, e);
  };

  if (mod.window || mod.document || mod.capture || mod.once || mod.passive === true) {
    const target = mod.window ? window : (mod.document ? document : el);
    const options = { capture: !!mod.capture, once: !!mod.once, passive: !!mod.passive };
    const fn = (e) => {
      if (mod.self && e.target !== el) return;
      if (keyFilter && !keyFilter(e)) return;
      if (mod.outside) {
        if (el.contains(e.target)) return;
      }
      wrap(e);
    };
    target.addEventListener(type, fn, options);
    const off = () => { try { target.removeEventListener(type, fn, options); } catch {} };
    trackDispose(el, off);
    return off;
  }

  // Default: delegated
  const rec = {
    mod, keyFilter,
    invoke(e) {
      if (mod.outside) { if (el.contains(e.target)) return; }
      wrap(e);
      if (mod.once) off && off();
    }
  };
  const off = _addDelegated(el, type, rec);
  trackDispose(el, off);
  return off;
}
registerDirective("on", () => ({
  mount(el, value, args) {
    const arg = args.arg || "click";
    if (value && typeof value === "object" && !("set" in value) && !("call" in value)) {
      const offs = [];
      for (const evt in value) offs.push(ron(el, evt, value[evt], args));
      return () => offs.forEach((f) => f());
    }
    return ron(el, arg, value, args);
  }
}));

// ---- r-bind (attributes/props/text/class/style; escape by default) ----
function setClassList(el, v) {
  if (v && typeof v === "object" && !Array.isArray(v)) {
    for (const k in v) {
      if (v[k]) el.classList.add(k); else el.classList.remove(k);
    }
    return;
  }
  const list = Array.isArray(v) ? v : String(v || "").split(/\s+/g).filter(Boolean);
  el.className = list.join(" ");
}
function setStyle(el, v) {
  if (!v) { el.removeAttribute("style"); return; }
  if (typeof v === "string") { el.setAttribute("style", v); return; }
  for (const k in v) {
    const val = v[k];
    if (val == null || val === false) el.style.removeProperty(k);
    else el.style.setProperty(k, String(val));
  }
}
export function htmlUnsafe(html) { return { __htmlUnsafe: true, html: String(html) }; }

export function rbind(el, key, src) {
  const get = toGetter(src);
  const stop = effect(() => {
    const v = get();
    if (key === "text" || key === "textContent") {
      el.textContent = v == null ? "" : String(v);
      return;
    }
    if (key === "html" || key === "innerHTML") {
      if (v && v.__htmlUnsafe === true) el.innerHTML = v.html; else el.textContent = v == null ? "" : escapeHtml(String(v));
      return;
    }
    if (key === "class" || key === "className") { setClassList(el, v); return; }
    if (key === "style") { setStyle(el, v); return; }
    // attributes vs props
    if (key in el) {
      try { el[key] = v; } catch { if (v == null) el.removeAttribute(key); else el.setAttribute(key, String(v)); }
    } else {
      if (v == null || v === false) el.removeAttribute(key);
      else el.setAttribute(key, String(v === true ? "" : v));
    }
  });
  trackDispose(el, stop);
}
registerDirective("bind", () => ({
  mount(el, v, args) {
    const key = args.arg || "textContent";
    return rbind(el, key, v);
  }
}));

// ---- router helpers: link / prefetch (non‑intrusive) ----
export function rlink(el, router, path, opts = {}) {
  const href = String(path || "/");
  const on = (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (el.target && el.target !== "_self") return;
    e.preventDefault();
    router && router.navigate && router.navigate(href, { replace: !!opts.replace });
  };
  el.addEventListener("click", on);
  trackDispose(el, () => el.removeEventListener("click", on));
}
export function rprefetch(el, router, path, policy = "hover") {
  if (!router || !router.prefetch) return;
  const href = String(path || "/");
  const doPrefetch = () => router.prefetch(href).catch(noop);
  const cancel = () => { /* optional: router.abortPrefetch && router.abortPrefetch(href) */ };
  if (policy === "immediate") {
    _schedule(doPrefetch);
  } else if (policy === "hover") {
    el.addEventListener("mouseenter", doPrefetch, { passive: true });
    el.addEventListener("focus", doPrefetch, { passive: true });
    el.addEventListener("mouseleave", cancel, { passive: true });
    el.addEventListener("blur", cancel, { passive: true });
    trackDispose(el, () => {
      el.removeEventListener("mouseenter", doPrefetch);
      el.removeEventListener("focus", doPrefetch);
      el.removeEventListener("mouseleave", cancel);
      el.removeEventListener("blur", cancel);
    });
  } else if (policy === "visible" && "IntersectionObserver" in _g) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) {
          doPrefetch();
          io.unobserve(el);
        }
      });
    }, { rootMargin: "128px", threshold: 0 });
    _schedule(() => io.observe(el));
    trackDispose(el, () => io.disconnect());
  }
}
registerDirective("link", () => ({
  mount(el, value, { router, mod }) {
    return rlink(el, router, value, { replace: !!mod.replace });
  }
}));
registerDirective("prefetch", () => ({
  mount(el, _v, { mod, router }) {
    const policy = _v || (mod.immediate ? "immediate" : (mod.visible ? "visible" : "hover"));
    return rprefetch(el, router, el.getAttribute("href") || _v, policy);
  }
}));

// ───────────────────────────────────────────────────────────────────────────────
// compile helper (UPDATED) – registry first, keeps legacy exports too
// ───────────────────────────────────────────────────────────────────────────────
export function compile(root, ctx = {}, router = null) {
  return applyDirectivesTree(root, ctx, { router });
}

// ───────────────────────────────────────────────────────────────────────────────
// Back‑compat named exports (keep public behavior stable)
// ───────────────────────────────────────────────────────────────────────────────
export { rif as rifLegacy, rshow as rshowLegacy, rmodel as rmodelLegacy, rlist as rlistLegacy };


```

1. defer-dom.js: resources/assets/js/reactive/libs/defer-dom.js

```js
  "use strict";

// resources/assets/js/reactive/libs/defer-dom.js
//
// Pause RawNode Live’s MutationObserver while you do big DOM work,
// then resume it and (optionally) re‑bootstrap components under `root`.

/** @typedef {'sync'|'raf'|'idle'} DeferMode */

/**
 * @typedef {Object} DeferOptions
 * @property {DeferMode} [mode='sync']          Scheduling mode.
 * @property {number}    [budgetMs=7]           Per-slice budget (approx).
 * @property {boolean}   [rebootstrap=true]     Re-run Live bootstrap after resume (macro-task).
 * @property {(err:any)=>void} [onError]        Error handler (default console.error).
 * @property {AbortSignal} [signal]             Optional cancellation signal.
 * @property {Record<string, any>} [morph]      Forwarded to morph engine (deferMorph only).
 */

// ───────────────────────────────────────────────────────────────────────────────
// Environment + scheduler
// ───────────────────────────────────────────────────────────────────────────────

const _g = typeof globalThis !== "undefined" ? globalThis : typeof window !== "undefined" ? window : typeof self !== "undefined" ? self : {};

const hasRIC = typeof _g.requestIdleCallback === "function";
const hasRAF = typeof _g.requestAnimationFrame === "function";
const now = _g.performance && typeof _g.performance.now === "function" ? () => _g.performance.now() : () => Date.now();

/** @type {{ mode: DeferMode, budgetMs: number }} */
let _policy = { mode: "sync", budgetMs: 7 };

/** Set default scheduling policy (optional, additive). */ 
export function setDeferDomPolicy(p) {
    if (!p) return;
    if (p.mode === "sync" || p.mode === "raf" || p.mode === "idle") _policy.mode = p.mode;
    if (typeof p.budgetMs === "number" && p.budgetMs > 0) _policy.budgetMs = p.budgetMs;
}

/** Get current default policy. */ 
export function getDeferDomPolicy() {
    return { mode: _policy.mode, budgetMs: _policy.budgetMs };
}

function nextMicrotask() {
    return Promise.resolve();
}

function yieldOnce(mode) {
    if (mode === "raf" && hasRAF) return new Promise((r) => _g.requestAnimationFrame(() => r()));
    if (mode === "idle" && hasRIC) return new Promise((r) => _g.requestIdleCallback(() => r(), { timeout: 100 }));
    return nextMicrotask();
}

function abortError() {
    const e = new Error("aborted");
    e.name = "AbortError";
    return e;
}

/**
 * Run an iterator (sync or async) in budgeted time slices.
 * Used when user work returns a generator/asyncGenerator.
 */
async function runIteratorBudgeted(it, mode, budgetMs, signal) {
    const isAsync = typeof it[Symbol.asyncIterator] === "function";
    const next = (...args) => (isAsync ? it.next(...args) : Promise.resolve(it.next(...args)));
    while (true) {
        const sliceStart = now();
        do {
            if (signal && signal.aborted) throw abortError();
            const r = await next();
            if (r && r.done) return r.value;
        } while (now() - sliceStart < budgetMs);
        await yieldOnce(mode);
    }
}

/**
 * Normalize a function result into a stepper or `null` if not chunkable.
 */
function maybeRunBudgeted(result, mode, budgetMs, signal) {
    // generator / async generator
    if (result && (typeof result[Symbol.iterator] === "function" || typeof result[Symbol.asyncIterator] === "function")) {
        return runIteratorBudgeted(/** @type {any} */ (result), mode, budgetMs, signal);
    }
    // array of steps (functions or promises)
    if (Array.isArray(result)) {
        return (async () => {
            let i = 0;
            while (i < result.length) {
                const start = now();
                do {
                    if (signal && signal.aborted) throw abortError();
                    const step = result[i++];
                    if (typeof step === "function") {
                        const v = step();
                        if (v && typeof v.then === "function") await v;
                    } else if (step && typeof step.then === "function") {
                        await step;
                    }
                } while (i < result.length && now() - start < budgetMs);
                if (i < result.length) await yieldOnce(mode);
            }
            return undefined;
        })();
    }
    return null;
}

// ───────────────────────────────────────────────────────────────────────────────
// Nesting-safe pause/resume + macro rebootstrap
// ───────────────────────────────────────────────────────────────────────────────

let _PAUSE_COUNT = 0;
let _BOOT_REQUESTED = false; // set by any deferDOM() with rebootstrap=true; fulfilled when pause count drops to 0

function pauseObservers() {
    _PAUSE_COUNT++;
    const pause = typeof _g.pauseLiveComponentsObserver === "function" ? _g.pauseLiveComponentsObserver : null;
    try {
        if (_PAUSE_COUNT === 1 && pause) pause(); // only on first enter
    } catch {}
    callHooks("onPause");
}

function resumeObservers() {
    const resume = typeof _g.resumeLiveComponentsObserver === "function" ? _g.resumeLiveComponentsObserver : null;
    try {
        _PAUSE_COUNT = Math.max(0, _PAUSE_COUNT - 1);
        if (_PAUSE_COUNT === 0 && resume) resume(); // only on full exit
    } catch {}
    callHooks("onResume");
}

function resolveBoot() {
    const w = _g;
    // consolidated bootstrapper: bootstrapLiveComponents(...) / Works/New variants
    return (
        (typeof w.bootstrapLiveComponents === "function" && w.bootstrapLiveComponents) ||
        (typeof w.bootstrapLiveComponentsWorks === "function" && w.bootstrapLiveComponentsWorks) ||
        (typeof w.bootstrapLiveComponentsNew === "function" && w.bootstrapLiveComponentsNew) ||
        null
    );
}

function scheduleRebootstrapOnce(root) {
    if (!_BOOT_REQUESTED) return;
    _BOOT_REQUESTED = false;
    const boot = resolveBoot();
    if (!boot) return; // graceful degrade
    // Run after immediate DOM writes settle (macro-task).
    setTimeout(() => {
        try {
            boot(root);
            callHooks("onRebootstrap", root);
        } catch {}
    }, 0);
}

// ───────────────────────────────────────────────────────────────────────────────
// Tiny hook bus (zero‑overhead when unused)
// ───────────────────────────────────────────────────────────────────────────────

/** @type {Set<Partial<Record<'onPause'|'onBeforeWork'|'onAfterWork'|'onResume'|'onRebootstrap'|'onError', Function>>>} */
const _HOOKS = new Set();

/**
 * Register hooks and get an unsubscribe. Zero overhead if never called.
 */
export function useDeferDomHook(h) {
    if (!h || typeof h !== "object") return () => {};
    _HOOKS.add(h);
    return () => _HOOKS.delete(h);
}

function callHooks(name, arg) {
    if (_HOOKS.size === 0) return;
    _HOOKS.forEach((h) => {
        try {
            const fn = h && h[name];
            if (typeof fn === "function") fn(arg);
        } catch {}
    });
}

// ───────────────────────────────────────────────────────────────────────────────
// Core API
// ───────────────────────────────────────────────────────────────────────────────

/**
 * Defer heavy DOM work under `root` without blocking the event loop.
 * Pauses Live’s MO observer while `fn` runs, then resumes and optionally re‑bootstraps.
 * @param {Element|Document|ShadowRoot} root
 * @param {() => (void|any|Promise<any>)} fn
 * @param {DeferOptions} [opts]
 * @returns {Promise<any>}
 */
export async function deferDOM(root, fn, opts = {}) {
    // options, defaults
    const {
        mode = _policy.mode,
        budgetMs = _policy.budgetMs,
        rebootstrap = true,
        onError = (e) => {
            if (_g.console) _g.console.error("[deferDOM]", e);
        },
        signal,
    } = opts;

    // guard root
    const isElem = !!root && (root.nodeType === 1 || root.nodeType === 9 || root.nodeType === 11) /* ShadowRoot */;
    if (!isElem) throw new Error("deferDOM: root must be an Element or Document");

    const bootRoot = root && root.nodeType === 9 ? /** @type {Document} */ (root) : root;

    if (signal && signal.aborted) {
        callHooks("onError", abortError());
        throw abortError();
    }

    pauseObservers();
    // ensure boot requested is captured for this outer session
    if (rebootstrap === true) _BOOT_REQUESTED = true;

    let done = false;
    try {
        callHooks("onBeforeWork");

        // small breather if requested
        await yieldOnce(mode);

        // run user function (budgeted if it returns a generator/array)
        const ret = fn ? fn() : undefined;
        const maybe = maybeRunBudgeted(ret, mode, budgetMs, signal);
        const result = maybe ? await maybe : ret && typeof ret.then === "function" ? await ret : ret;

        callHooks("onAfterWork");
        done = true;
        return result;
    } catch (e) {
        try {
            onError(e);
        } catch {}
        callHooks("onError", e);
        throw e;
    } finally {
        // Always attempt to resume exactly once for this enter.
        try {
            resumeObservers();
        } finally {
            // Only when all deferrals have fully resumed do we rebootstrap (once).
            if (_PAUSE_COUNT === 0 && rebootstrap === true) {
                scheduleRebootstrapOnce(/** @type {any} */ (bootRoot));
            }
        }
    }
}

/**
 * Like deferDOM but also performs a DOM morph under `root`.
 * `toNodeOrHtml` may be Node|string; pass-through `morph` options forwarded to the Live DOM engine.
 * In 'raf'/'idle' modes we progressively morph children to avoid long tasks.
 * @param {Element|Document|ShadowRoot} root
 * @param {Node|string} toNodeOrHtml
 * @param {DeferOptions} [opts]
 * @returns {Promise<void>}
 */
export async function deferMorph(root, toNodeOrHtml, opts = {}) {
    const w = _g;
    const morph = (w && (w.rawnodelivedom || w.rawnodelivedomLIS)) || null;
    if (!morph) {
        throw new Error("[deferMorph] rawnodelivedom not found on window — include live/dom first");
    }
    // Live DOM defaults preserve focus & active values; we keep them.
    
    // Resolve a workable container element
    let rootEl = /** @type {any} */ (root);
    if (root && root.nodeType === 9) {
        rootEl = /** @type {Document} */ (root).body || /** @type {Document} */ (root).documentElement;
    }
    if (!rootEl || (rootEl.nodeType !== 1 && rootEl.nodeType !== 11)) {
        throw new Error("[deferMorph] root must be an Element/ShadowRoot/Document");
    }

    const { mode = _policy.mode, budgetMs = _policy.budgetMs } = opts;

    // Progressive morph strategy (frames/idle) to avoid long tasks:
    // 1) Update attrs only (skip children) quickly.
    // 2) Grow children in chunks with { childrenOnly:true }.
    async function progressiveMorph() {
        const to = typeof toNodeOrHtml === "string" ? (typeof morph.toElement === "function" ? morph.toElement(toNodeOrHtml) : stringToElement(toNodeOrHtml)) : toNodeOrHtml;

        // Step 1: attrs only (skip children) using hook override
        morph(rootEl, to, Object.assign({ onBeforeElChildrenUpdated: () => false }, opts.morph || {}));

        // Step 2: chunked children
        const kids = [];
        let n = to.firstChild;
        while (n) {
            kids.push(n);
            n = n.nextSibling;
        }

        // Heuristic chunk size (~ proportional to budget)
        const chunkSize = Math.max(50, Math.min(1000, Math.round(budgetMs * 60))); // ~frames*budget

        for (let i = 0; i < kids.length; i += chunkSize) {
            if (opts.signal && opts.signal.aborted) throw abortError();
            // clone subset into a lightweight container
            const tmp = to.cloneNode(false);
            const frag = document.createDocumentFragment();
            for (let j = i; j < Math.min(i + chunkSize, kids.length); j++) {
                frag.appendChild(kids[j].cloneNode(true));
            }
            tmp.appendChild(frag);
            morph(rootEl, tmp, Object.assign({ childrenOnly: true }, opts.morph || {}));
            await yieldOnce(mode);
        }
    }

    function stringToElement(html) {
        const div = document.createElement("div");
        div.innerHTML = String(html || "").trim();
        return div.firstChild || document.createTextNode("");
    }

    // In 'sync' mode the morph runs as one synchronous task.
    // In 'raf'/'idle' we run the progressive path.
    const work =
        mode === "sync"
            ? () => {
                  morph(rootEl, toNodeOrHtml, opts.morph || {});
              }
            : () => progressiveMorph();

    return deferDOM(rootEl, work, opts);
}

// ───────────────────────────────────────────────────────────────────────────────
// Global Attachment & Default Export
// ───────────────────────────────────────────────────────────────────────────────

// ───────────────────────────────────────────────────────────────────────────────
// Exports
// ───────────────────────────────────────────────────────────────────────────────

const api = { deferDOM, deferMorph, useDeferDomHook, setDeferDomPolicy, getDeferDomPolicy };

export default api;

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
2. resources/assets/js/reactive/libs/directives.js
3. resources/assets/js/reactive/libs/defer-dom.js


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


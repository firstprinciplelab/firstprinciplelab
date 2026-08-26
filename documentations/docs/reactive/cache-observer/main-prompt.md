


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
  `resources/assets/js/reactive/libs/cache-observer.js`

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

**Module name:** `Rawnode Reactive Cache Observer`
**Module path:** `resources/assets/js/reactive/libs/cache-observer.js`
**Source code:** (provided below)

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

1. helpers: resources/assets/js/reactive/libs/helpers

```js
'use strict';

// resources/assets/js/reactive/libs/helpers.js
/**
 * DomX Helpers Library
 * --------------------
 * Zero-deps, build-free. ESM by default; tiny UMD attach at bottom.
 * Non-blocking by default; SSR-safe (guards document/window).
 *
 * Public API:
 * - Scheduling: raf, idle, microtask, nextFrame, timeSlice, withBudget
 * - Safety: escapeHtml, escapeAttr, safeUrl
 * - Utilities: once, noop, assert
 * - DOM-lite: hasDoc, qs, qsa, on, off, delegate
 * - Objects: shallowMerge, deepMergeShallowLeaf, stableStringify, memoWeak, LRU, Ring
 * - Strings: kebabToCamel, camelToKebab, trimNullish
 * - Type guards: isPromise, isNode, isElement, isSignal
 * - Timing: sleep (wait), measure
 *
 * Advanced:
 * - setHelpersPolicy, getHelpersPolicy
 *
 * Extras:
/* eslint-env es2020 */
/* ───────────────────────────────────────────────────────────────────────────*\
 * DomX Helpers Library
 * Zero-deps, build-free. ESM by default; tiny UMD attach at bottom.
 * Non-blocking by default; SSR-safe (guards document/window).
 */

/** @typedef {'microtask'|'raf'|'idle'} ScheduleMode */

/*───────────────────────────────────────────────────────────────────────────*\
  Environment & policy
\*───────────────────────────────────────────────────────────────────────────*/
const G = typeof globalThis !== "undefined" ? globalThis : typeof window !== "undefined" ? window : typeof self !== "undefined" ? self : {};

const HAS_DOC = typeof document !== "undefined" && !!document;
const HAS_RAF = !!(G && typeof G.requestAnimationFrame === "function");
const HAS_RIC = !!(G && typeof G.requestIdleCallback === "function");
const qMicro =
    typeof queueMicrotask === "function"
        ? queueMicrotask
        : (fn) =>
              Promise.resolve()
                  .then(fn)
                  .catch(() => {});
const _now = G && G.performance && typeof G.performance.now === "function" ? () => G.performance.now() : () => Date.now();

/** @type {{ mode:ScheduleMode, sliceMs:number }} */
let _policy = { mode: "microtask", sliceMs: 7 };

/** Update shared policy (kept in sync with DOM/directives/bindings by callers). */
export function setHelpersPolicy(p = {}) {
    if (p.mode === "microtask" || p.mode === "raf" || p.mode === "idle") _policy.mode = p.mode;
    if (typeof p.sliceMs === "number" && p.sliceMs > 0) _policy.sliceMs = p.sliceMs | 0;
}

/** Read current policy (immutable copy). */
export function getHelpersPolicy() {
    return { mode: _policy.mode, sliceMs: _policy.sliceMs };
}

/** High-resolution time (perf.now if available). */
export function now() {
    return _now();
}

/*───────────────────────────────────────────────────────────────────────────*\
  Scheduler guards & yielding
\*───────────────────────────────────────────────────────────────────────────*/

/** Run in next animation frame (fallback to macrotask). */
export function raf(cb) {
    return HAS_RAF ? G.requestAnimationFrame(cb) : setTimeout(() => cb(now()), 0);
}

/** Run in next idle callback (fallback to microtask). */
export function idle(cb, opts = {}) {
    if (HAS_RIC) return G.requestIdleCallback(cb, { timeout: (opts && opts.timeout) | 0 || 50 });
    qMicro(() => cb({ didTimeout: true, timeRemaining: () => 0 }));
    return 0;
}

/** Run in next microtask. */
export function microtask(cb) {
    qMicro(cb);
}

/** Two RAFs to ensure layout+paint have happened before cb. */
export function nextFrame(cb) {
    if (!HAS_RAF) return setTimeout(() => setTimeout(cb, 0), 0);
    return G.requestAnimationFrame(() => G.requestAnimationFrame(cb));
}

/** Internal: await a yield once according to mode. */
function _yieldOnce(mode) {
    if (mode === "raf" && HAS_RAF) return new Promise((r) => G.requestAnimationFrame(() => r()));
    if (mode === "idle" && HAS_RIC) return new Promise((r) => G.requestIdleCallback(() => r(), { timeout: Math.max(4, Math.min(50, _policy.sliceMs)) }));
    return Promise.resolve(); // microtask
}

/**
 * Non-blocking time-sliced runner.
 * - Accepts: generator / asyncGenerator / array (of steps) / function that returns one of those.
 * - Returns a Promise for the final value (generators) or undefined (arrays/steps).
 */
export async function timeSlice(work, { sliceMs = _policy.sliceMs, mode = _policy.mode } = {}) {
    // Normalize "work" to an iterator-like stepper.
    let it = null;

    const asIterator = (v) => v && (typeof v[Symbol.asyncIterator] === "function" || typeof v[Symbol.iterator] === "function");

    if (typeof work === "function") {
        const r = work();
        if (asIterator(r)) it = r;
        else if (Array.isArray(r)) it = r[Symbol.iterator]();
        else if (r == null) return;
        else it = [r][Symbol.iterator]();
    } else if (Array.isArray(work)) {
        it = work[Symbol.iterator]();
    } else if (asIterator(work)) {
        it = work;
    } else {
        return;
    }

    const isAsync = typeof it[Symbol.asyncIterator] === "function";
    const next = (...args) => (isAsync ? it.next(...args) : Promise.resolve(it.next(...args)));

    while (true) {
        const start = now();
        do {
            const r = await next();
            if (r && r.done) return r.value;
        } while (now() - start < sliceMs);
        await _yieldOnce(mode);
    }
}

/** Run a CPU-heavy function cooperatively under a budget; returns fn’s return. */
export async function withBudget(fn, { sliceMs = _policy.sliceMs, mode = _policy.mode } = {}) {
    // If fn returns a generator/array, delegate to timeSlice; else execute in chunks if it yields a thunk.
    const r = fn && fn();
    if (r && (typeof r[Symbol.iterator] === "function" || typeof r[Symbol.asyncIterator] === "function" || Array.isArray(r))) {
        return timeSlice(r, { sliceMs, mode });
    }
    // trivial fast path
    return r;
}

/*───────────────────────────────────────────────────────────────────────────*\
  Safety & security
\*───────────────────────────────────────────────────────────────────────────*/

const _escMap = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const _escRe = /[&<>"']/g;

/** Escape a string for safe HTML text nodes. */
export function escapeHtml(str) {
    const s = String(str == null ? "" : str);
    return s.replace(_escRe, (ch) => _escMap[ch]);
}

/** Escape for safe attribute values (quotes + HTML specials). */
export function escapeAttr(str) {
    return escapeHtml(str);
}

/** Very small URL sanitizer (allow-list). */
export function safeUrl(url, fallback = "about:blank") {
    const s = String(url == null ? "" : url).trim();
    const m = s.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/);
    const scheme = m ? m[1].toLowerCase() : "relative";
    const ok = scheme === "relative" || scheme === "http" || scheme === "https" || scheme === "mailto" || scheme === "tel" || scheme === "ws" || scheme === "wss";
    return ok ? s : fallback;
}

/** Identity no-op. */
export function noop() {}

/** Call once; memoizes last result with no args; if fn expects args, memoizes per first-arg identity. */
export function once(fn) {
    let called = false,
        val,
        map;
    return function wrapped(first, ...rest) {
        if (arguments.length === 0) {
            if (called) return val;
            called = true;
            val = fn();
            return val;
        }
        if (!map) map = new WeakMap();
        if (first && typeof first === "object") {
            if (map.has(first)) return map.get(first);
            const v = fn(first, ...rest);
            map.set(first, v);
            return v;
        }
        if (!called) {
            called = true;
            val = fn(first, ...rest);
        }
        return val;
    };
}

/** Assert condition; throws Error on failure. */
export function assert(cond, msg = "Assertion failed") {
    if (!cond) throw new Error(msg);
}

/*───────────────────────────────────────────────────────────────────────────*\
  DOM-lite (SSR-safe)
\*───────────────────────────────────────────────────────────────────────────*/

export function hasDoc() {
    return HAS_DOC;
}

export function qs(root, sel) {
    if (!HAS_DOC || !root || !root.querySelector) return null;
    return root.querySelector(sel);
}
export function qsa(root, sel) {
    if (!HAS_DOC || !root || !root.querySelectorAll) return [];
    return Array.prototype.slice.call(root.querySelectorAll(sel));
}
export function on(el, type, fn, opts) {
    if (!HAS_DOC || !el || !el.addEventListener) return () => {};
    el.addEventListener(type, fn, opts);
    return () => {
        try {
            el.removeEventListener(type, fn, opts);
        } catch {}
    };
}
export function off(el, type, fn, opts) {
    if (!HAS_DOC || !el || !el.removeEventListener) return;
    try {
        el.removeEventListener(type, fn, opts);
    } catch {}
}
/** Event delegation (uses capture by default for robustness). */
export function delegate(root, type, selector, handler, opts) {
    if (!HAS_DOC || !root) return () => {};
    const wrap = (e) => {
        let n = e.target;
        while (n && n !== root) {
            if (n.matches && n.matches(selector)) {
                handler.call(n, e, n);
                break;
            }
            n = n.parentNode;
        }
    };
    root.addEventListener(type, wrap, Object.assign({ capture: true, passive: true }, opts || {}));
    return () => {
        try {
            root.removeEventListener(type, wrap, Object.assign({ capture: true }, opts || {}));
        } catch {}
    };
}

/*───────────────────────────────────────────────────────────────────────────*\
  Objects & collections
\*───────────────────────────────────────────────────────────────────────────*/

export function shallowMerge(a, b) {
    return Object.assign({}, a || {}, b || {});
}

/** Merge up to 'depth' levels; arrays are copied; leaves beyond depth are overwritten. */
export function deepMergeShallowLeaf(a, b, depth = 1) {
    if (depth <= 0 || a == null || b == null || typeof a !== "object" || typeof b !== "object") {
        return b;
    }
    const out = Array.isArray(a) ? a.slice() : Object.assign({}, a);
    for (const k in b)
        if (Object.prototype.hasOwnProperty.call(b, k)) {
            const av = out[k],
                bv = b[k];
            if (Array.isArray(bv)) out[k] = bv.slice();
            else if (bv && typeof bv === "object" && av && typeof av === "object") out[k] = deepMergeShallowLeaf(av, bv, depth - 1);
            else out[k] = bv;
        }
    return out;
}

/** Stable JSON stringify (sorted keys). Optional 'limit' truncates output length. */
export function stableStringify(x, limit) {
    const seen = new WeakSet();
    const s = JSON.stringify(x, function (k, v) {
        if (v && typeof v === "object") {
            if (seen.has(v)) return "[Circular]";
            seen.add(v);
            const keys = Object.keys(v).sort();
            const o = Array.isArray(v) ? v.slice() : {};
            if (!Array.isArray(v)) for (let i = 0; i < keys.length; i++) o[keys[i]] = v[keys[i]];
            return o;
        }
        return v;
    });
    if (typeof limit === "number" && limit > 0 && s.length > limit) return s.slice(0, limit) + "…";
    return s;
}

/** Memoize by first object argument (WeakMap) else by stringified first arg (Map). */
export function memoWeak(fn) {
    const wm = new WeakMap();
    const m = new Map();
    return function memo(first, ...rest) {
        if (first && typeof first === "object") {
            if (wm.has(first)) return wm.get(first);
            const v = fn(first, ...rest);
            wm.set(first, v);
            return v;
        }
        const k = String(first);
        if (m.has(k)) return m.get(k);
        const v = fn(first, ...rest);
        m.set(k, v);
        return v;
    };
}

/** Tiny LRU (Map-based). */
export function LRU(cap = 256) {
    const map = new Map();
    return {
        get(k) {
            if (!map.has(k)) return undefined;
            const v = map.get(k);
            map.delete(k);
            map.set(k, v);
            return v;
        },
        set(k, v) {
            if (map.has(k)) map.delete(k);
            map.set(k, v);
            if (map.size > cap) map.delete(map.keys().next().value);
            return this;
        },
        has(k) {
            return map.has(k);
        },
        delete(k) {
            return map.delete(k);
        },
        clear() {
            map.clear();
        },
        size() {
            return map.size;
        },
        keys() {
            return map.keys();
        },
    };
}

/** Fixed-size ring buffer for small histories. */
export function Ring(cap = 32) {
    let arr = new Array(Math.max(1, cap | 0)),
        i = 0,
        n = 0;
    return {
        push(v) {
            arr[i] = v;
            i = (i + 1) % arr.length;
            if (n < arr.length) n++;
            return n;
        },
        toArray() {
            const out = new Array(n);
            for (let k = 0; k < n; k++) out[k] = arr[(i - n + k + arr.length) % arr.length];
            return out;
        },
        clear() {
            arr = new Array(arr.length);
            i = 0;
            n = 0;
        },
        size() {
            return n;
        },
        capacity() {
            return arr.length;
        },
    };
}

/*───────────────────────────────────────────────────────────────────────────*\
  Strings & cases
\*───────────────────────────────────────────────────────────────────────────*/
export function kebabToCamel(s) {
    return String(s || "").replace(/-([a-z])/g, (_, c) => c.toUpperCase());
}
export function camelToKebab(s) {
    return String(s || "")
        .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
        .toLowerCase();
}
export function trimNullish(x, fallback = "") {
    return x == null ? fallback : typeof x === "string" ? x.trim() : x;
}

/*───────────────────────────────────────────────────────────────────────────*\
  Type guards
\*───────────────────────────────────────────────────────────────────────────*/
export function isPromise(x) {
    return !!(x && typeof x.then === "function");
}
export function isNode(x) {
    if (!HAS_DOC) return !!(x && typeof x === "object" && "nodeType" in x);
    return x instanceof Node;
}
export function isElement(x) {
    if (!HAS_DOC) return !!(x && typeof x === "object" && x.nodeType === 1);
    return x instanceof Element;
}
/** Heuristic signal detection: function with .set field (our signals), or {value,get,set} pattern. */
export function isSignal(x) {
    return !!(typeof x === "function" && typeof x.set === "function") || !!(x && typeof x === "object" && typeof x.get === "function" && typeof x.set === "function");
}

/*───────────────────────────────────────────────────────────────────────────*\
  Timing utilities (keeps legacy wait)
\*───────────────────────────────────────────────────────────────────────────*/
export function sleep(ms, signal) {
    return new Promise((res, rej) => {
        const id = setTimeout(res, ms | 0);
        if (signal && typeof signal.addEventListener === "function") {
            signal.addEventListener(
                "abort",
                () => {
                    clearTimeout(id);
                    rej(new DOMException("Aborted", "AbortError"));
                },
                { once: true }
            );
        }
    });
}
/** Back-compat alias. */
export const wait = sleep;

/*───────────────────────────────────────────────────────────────────────────*\
  Perf hook
\*───────────────────────────────────────────────────────────────────────────*/
/** Measure sync/async fn; returns {name,durationMs,result}. */
export async function measure(name, fn) {
    const t0 = now();
    const out = fn && fn();
    const r = isPromise(out) ? await out : out;
    return { name: String(name || ""), durationMs: now() - t0, result: r };
}


// tiny fallback if helpers are absent
export const timeSliceFallback = async (work) => {
  let it = typeof work === 'function' ? work() : work;
  if (Array.isArray(it)) it = it[Symbol.iterator]();
  // run to completion in microtasks
  for (let r = it.next(); !r.done; r = it.next()) { /* no-op yield */ }
};

/*───────────────────────────────────────────────────────────────────────────*\
  UMD attach (tiny, optional)
\*───────────────────────────────────────────────────────────────────────────*/
const __bundle = {
    setHelpersPolicy,
    getHelpersPolicy,
    now,
    raf,
    idle,
    microtask,
    nextFrame,
    timeSlice,
    withBudget,
    escapeHtml,
    escapeAttr,
    safeUrl,
    once,
    noop,
    assert,
    hasDoc,
    qs,
    qsa,
    on,
    off,
    delegate,
    shallowMerge,
    deepMergeShallowLeaf,
    stableStringify,
    memoWeak,
    LRU,
    Ring,
    kebabToCamel,
    camelToKebab,
    trimNullish,
    isSignal,
    isNode,
    isElement,
    isPromise,
    sleep,
    wait,
    measure,
    timeSliceFallback,
};

export default __bundle;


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
2. resources/assets/js/reactive/libs/helpers.js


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


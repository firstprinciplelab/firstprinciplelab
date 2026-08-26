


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
   `{{MODULE_PATH}}` (example: `resources/assets/js/reactive/router/createRouter.js`)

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

**Module name:** `Rawnode Reactive Helpers`
**Module path:** `resources/assets/js/reactive/libs/helpers.js`
**Source code:** (provided below)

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

## Optional add-on (if you want it even better)

If you have dependent modules, paste them too under:

### Dependency: `NO INTERNAL OR EXTERNAL DEPENDENCIES`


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
Since the documentation may be long you can do a chapter at the time. 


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


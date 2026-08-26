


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
  `resources/assets/js/reactive/component/mount.js`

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

**Module name:** `Rawnode Reactive Mount`
**Module path:** `resources/assets/js/reactive/component/mount.js`
**Source code:** (provided below)

```js
/* eslint-env browser */
// resources/assets/js/reactive/component/mount.js
"use strict";

import { createLiveDomAdapter } from "../libs/liveDomAdapter.js";
import { compileAll } from "../libs/compile-all.js";
import { applyDirectivesTree, disposeNode, getDirectiveSchedulerPolicy, setDirectiveSchedulerPolicy } from "../libs/directives.js";
import { compileOnBind } from "../libs/directives-on-bind.js";
import { setBindingScheduler } from "../libs/bindings.js";
import { deferEffects } from "../libs/effect-shim.js";
import { processScopedStyles } from "./styleScope.js";
import { _callPlugins as _legacyPluginCall } from "./plugins.js";

let setDeferDomPolicy = null;
try {
    ({ setDeferDomPolicy } = await import("../libs/defer-dom.js"));
} catch {}

let MOUNT_SCHED = { mode: "microtask", sliceMs: 7 };

export function setMountScheduler(p = {}) {
    if (p.mode === "microtask" || p.mode === "raf" || p.mode === "idle") MOUNT_SCHED.mode = p.mode;
    if (typeof p.sliceMs === "number" && p.sliceMs > 0) MOUNT_SCHED.sliceMs = p.sliceMs | 0;

    try { setDirectiveSchedulerPolicy({ mode: MOUNT_SCHED.mode, budgetMs: MOUNT_SCHED.sliceMs }); } catch {}
    try { setBindingScheduler({ mode: MOUNT_SCHED.mode, sliceMs: MOUNT_SCHED.sliceMs }); } catch {}
    try { if (typeof setDeferDomPolicy === "function") setDeferDomPolicy({ mode: MOUNT_SCHED.mode === "microtask" ? "sync" : MOUNT_SCHED.mode, budgetMs: MOUNT_SCHED.sliceMs }); } catch {}
}

function _yieldOnce() {
    if (MOUNT_SCHED.mode === "raf" && typeof requestAnimationFrame === "function") return new Promise((r) => requestAnimationFrame(() => r()));
    if (MOUNT_SCHED.mode === "idle" && typeof requestIdleCallback === "function") return new Promise((r) => requestIdleCallback(() => r(), { timeout: Math.max(4, Math.min(50, MOUNT_SCHED.sliceMs)) }));
    return Promise.resolve();
}

async function _runPhases(phases) {
    for (let i = 0; i < phases.length; i++) {
        const fn = phases[i];
        if (typeof fn !== "function") continue;
        await fn();
        if (i < phases.length - 1) await _yieldOnce();
    }
}

function createBus(list) {
    const plugs = Array.isArray(list) ? list.slice() : [];
    const map = new Map();
    function use(p) {
        if (p && typeof p === "object") {
            plugs.push(p);
            Object.keys(p).forEach((k) => { if (typeof p[k] === "function") on(k, p[k]); });
        }
        return () => {
            const i = plugs.indexOf(p);
            if (i >= 0) plugs.splice(i, 1);
            Object.keys(p || {}).forEach((k) => off(k, p[k]));
        };
    }
    function on(name, fn) {
        if (!map.has(name)) map.set(name, new Set());
        map.get(name).add(fn);
        return () => off(name, fn);
    }
    function off(name, fn) {
        const s = map.get(name);
        if (s) s.delete(fn);
    }
    function emit(name, ...args) {
        for (let i = 0; i < plugs.length; i++) {
            const h = plugs[i] && plugs[i][name];
            if (typeof h === "function") {
                try { if (h(...args) === false) return false; } catch {}
            }
        }
        const s = map.get(name);
        if (!s || s.size === 0) return true;
        for (const fn of s) {
            try { if (fn(...args) === false) return false; } catch {}
        }
        return true;
    }
    return { use, on, off, emit };
}

const INST = new WeakMap();

function _qs(elOrSel) {
    if (typeof elOrSel === "string") return document.querySelector(elOrSel);
    return elOrSel && elOrSel.nodeType === 1 ? elOrSel : null;
}

function _normalizeSlots(slots) {
    const out = Object.create(null);
    if (!slots) return out;
    Object.keys(slots).forEach((k) => {
        const v = slots[k];
        out[k] = typeof v === "function" ? v : () => v;
    });
    return out;
}
function _toNode(v) {
    if (v == null) return document.createTextNode("");
    if (v && v.nodeType != null) return v;
    if (typeof v === "string") {
        const tpl = document.createElement("template");
        tpl.innerHTML = v;
        return tpl.content;
    }
    if (typeof v === "function") return _toNode(v());
    return document.createTextNode(String(v));
}

function _mkCtx(meta, root, props, slots) {
    const policy = getDirectiveSchedulerPolicy && getDirectiveSchedulerPolicy();
    if (!policy) {
        setMountScheduler({
            mode: (policy && policy.mode) || MOUNT_SCHED.mode,
            sliceMs: (policy && policy.budgetMs) || MOUNT_SCHED.sliceMs,
        });
    } else {
        setMountScheduler({ mode: policy.mode, sliceMs: policy.budgetMs | 0 || MOUNT_SCHED.sliceMs });
    }

    const ev = new Map();
    const life = { m: [], u: [], e: [] };
    const bag = Object.create(null);
    const ctx = {
        name: meta.name,
        id: `c_${Math.random().toString(36).slice(2, 8)}`,
        root,
        props: props || {},
        slots: _normalizeSlots(slots),
        provide(k, v) { bag[k] = v; },
        use(k, fb) { return Object.prototype.hasOwnProperty.call(bag, k) ? bag[k] : fb; },
        onMount(fn) { if (typeof fn === "function") life.m.push(fn); },
        onUnmount(fn) { if (typeof fn === "function") life.u.push(fn); },
        onError(fn) { if (typeof fn === "function") life.e.push(fn); },
        emit(event, payload) {
            const set = ev.get(event);
            if (!set) return;
            set.forEach((fn) => { try { fn(payload); } catch {} });
        },
        on(event, fn) {
            if (!ev.has(event)) ev.set(event, new Set());
            ev.get(event).add(fn);
            return () => ev.get(event).delete(fn);
        },
        schedule: MOUNT_SCHED.mode,
        priority: (meta.options && meta.options.priority) || "normal",
        _fireMount() { life.m.forEach((fn) => { try { fn(); } catch {} }); },
        _fireUnmount() { life.u.forEach((fn) => { try { fn(); } catch {} }); },
        _fireError(err) { life.e.forEach((fn) => { try { fn(err); } catch {} }); },
    };
    return ctx;
}

export function mount(Factory, elOrSelector, options = {}) {
    const root = _qs(elOrSelector);
    if (!root) throw new Error("[component.mount] invalid mount target");
    if (!Factory || !Factory.__rnr || typeof Factory.__setup !== "function") {
        throw new TypeError("[component.mount] expected a ComponentFactory created by component()");
    }
    if (INST.has(root)) {
        try { unmount(INST.get(root).handle); } catch {}
    }

    if (options.scheduler) setMountScheduler(options.scheduler);

    const meta = Factory.__rnr;
    const ctx = _mkCtx(meta, root, options.props || {}, options.slots || {});
    if (_legacyPluginCall("onCreate", meta, ctx) === false) {
        return { root, dispose: async () => {}, context: ctx, rerender: async () => {}, setProps: async () => {}, plugin: () => () => {}, on: () => () => {} };
    }

    if (options.context && typeof options.context === "object") {
        Object.keys(options.context).forEach((k) => ctx.provide(k, options.context[k]));
    }

    const bus = createBus(options.plugins || []);
    const adapter = createLiveDomAdapter({
        schedule: MOUNT_SCHED.mode,
        morph: { childrenOnly: false, preserveFocus: true, preserveActiveValue: true, preserveScroll: false },
    });

    let alive = true;
    let inRender = false;
    let lastNode = null; 
    const rebindOnMorph = options.rebindOnMorph !== false;
    const htmlUnsafe = options.htmlUnsafe === true;

    const hasScoped = meta.options && meta.options.scopedStyles === true;
    if (hasScoped) root.__rnrScope = { name: meta.name };

    function projectSlots(frag, slotsObj) {
        if (!frag || !frag.querySelectorAll) return;
        const nodes = frag.querySelectorAll("slot");
        nodes.forEach((s) => {
            const name = s.getAttribute("name") || "default";
            const produce = slotsObj[name] || slotsObj.default;
            const repl = typeof produce === "function" ? produce() : null;
            const node = _toNode(repl);
            s.replaceWith(node || document.createTextNode(""));
        });
    }

    // 🔥 FIX: Pass 'dataContext' correctly to directives
    async function runDirectivePass(targetRoot, dataContext) {
        if (bus.emit("onDirectivePass", { root: targetRoot, phase: "start" }) === false) return;
        await _runPhases([
            async () => {
                try {
                    // 🔥 Pass the actual data context here!
                    compileAll(targetRoot, dataContext); 
                } catch (e) {
                    console.error("Advanced directives failed:", e);
                }
            },
            async () => {
                try {
                     // 🔥 And here!
                    applyDirectivesTree(targetRoot, dataContext);
                } catch (e) {
                    console.error("Core directives failed:", e);
                }
            },
            async () => {
                try {
                    compileOnBind(targetRoot, dataContext); 
                } catch (e) {
                    console.error("Bind/On directives failed:", e);
                }
            },
        ]);
        bus.emit("onDirectivePass", { root: targetRoot, phase: "end" });
    }

    async function renderOnce() {
        if (!alive || inRender) return;
        inRender = true;
        try {
            let view = Factory.__setup(ctx.props, ctx); 
            if (view && typeof view.then === "function") {
                if (meta.options && meta.options.suspense && ctx.slots && typeof ctx.slots.fallback === "function") {
                    await adapter.replace(root, _toNode(ctx.slots.fallback()), { schedule: MOUNT_SCHED.mode, ctx });
                }
                try {
                    view = await view;
                } catch (e) {
                    ctx._fireError(e);
                    bus.emit("onError", e, { phase: "setup" });
                    view = document.createTextNode("");
                }
            }

            let node = _toNode(view);
            projectSlots(node, ctx.slots);

            if (hasScoped && node && node.querySelectorAll) {
                processScopedStyles(root, node, meta.name);
            }

            await deferEffects(async () => {
                if (options.hydrate === true) {
                    if (bus.emit("onBeforeHydrate", { root, ctx }) === false) return;
                    await adapter.hydrate(root, ctx, {
                        schedule: MOUNT_SCHED.mode,
                        on: { afterHydrate() { try { bus.emit("onHydrated", { root, ctx }); } catch {} } },
                    });
                } else {
                    await adapter.replace(root, node, {
                        schedule: MOUNT_SCHED.mode,
                        ctx,
                        htmlUnsafe,
                        on: rebindOnMorph ? {
                            beforeMorph() { try { bus.emit("onMorphStart", { root, ctx }); } catch {} },
                            afterMorph(_mCtx) { try { bus.emit("onMorphEnd", { root, ctx, summary: _mCtx && _mCtx.summary }); } catch {} },
                        } : undefined,
                    });
                }
            });

            lastNode = node;

            // 🔥 FIX: Pass 'ctx' to runDirectivePass so compileAll can see props/methods
            await deferEffects(() => runDirectivePass(root, ctx));

            _legacyPluginCall("onMount", meta, ctx);
            ctx._fireMount();
            if (typeof options.onMounted === "function") {
                try { options.onMounted(ctx); } catch {}
            }

            await _yieldOnce();
        } finally {
            inRender = false;
        }
    }

    renderOnce();

    const handle = {
        root,
        context: ctx,
        async dispose() { return unmount(handle); },
        async rerender() { if (!alive) return; return renderOnce(); },
        async setProps(patch) { if (!alive) return; ctx.props = Object.assign({}, ctx.props, patch || {}); return renderOnce(); },
        plugin(p) { return bus.use(p); },
        on(name, fn) { return bus.on(name, fn); },
    };

    INST.set(root, {
        meta,
        ctx,
        adapter,
        bus,
        handle,
        dispose: async () => {
            try { await deferEffects(() => disposeNode(root)); } catch {}
            try { if (hasScoped && root && root.__rnrScope) { delete root.__rnrScope; } } catch {}
        },
    });

    return handle;
}

export async function unmount(target) {
    const root = target && target.root && target.root.nodeType === 1 ? target.root : target && target.nodeType === 1 ? target : null;
    if (!root) return;
    const rec = INST.get(root);
    if (!rec) return;

    const { ctx, meta, bus } = rec;
    try { ctx._fireUnmount(); } catch {}
    try { _legacyPluginCall("onUnmount", meta, ctx); } catch {}
    try { bus.emit("onBeforeUnmount", { root, ctx }); } catch {}

    try { await rec.dispose(); } catch {}

    try { bus.emit("onUnmounted", { root, ctx }); } catch {}
    INST.delete(root);
}
```

---

## Optional add-on

If you have dependent modules, paste them too under:

### Dependency: `INTERNAL Modules (which are 100% zero dependencies themeselves)`

1. liveDomAdapter.js: resources/assets/js/reactive/libs/liveDomAdapter.js

```js
"use strict";

// resources/assets/js/reactive/libs/liveDomAdapter.js

// UPDATED: forward LIS patch summary via afterMorph(meta.summary)
// UPDATED: forward LIS patch summary via afterMorph(meta.summary)

/**
 * liveDomAdapter.js
 * Feature-rich, non-blocking bridge for RawNode‑Reactive ↔ Live DOM morph.
 * - ESM by default.
 * - Attaches `window.RawNodeReactiveLiveDomAdapter` for global usage.
 */

// ───────────────────────────────────────────────────────────────────────────────
// Imports
// ───────────────────────────────────────────────────────────────────────────────
import { deferDOM, deferMorph } from "./defer-dom.js";
import { morphDefer, morphDeferLIS, morphDeferLISAsync } from "./morph-defer.js";
import { applyDirectivesTree } from "./directives.js";
import { disposeOnBind } from "./directives-on-bind.js";
import { deferEffects } from "./effect-shim.js";

// ───────────────────────────────────────────────────────────────────────────────
// Helpers
// ───────────────────────────────────────────────────────────────────────────────
const _g = typeof globalThis !== "undefined" ? globalThis : window;

/** @type {Config} */
const DEFAULTS = {
    schedule: "microtask",
    pauseObservers: true,
    rebootstrap: true,
    morph: {
        childrenOnly: false,
        staticAttr: "data-rn-nomorph",
        preserveFocus: true,
        preserveActiveValue: true,
        preserveScroll: false,
        diffClass: true,
        diffStyle: false,
        budgetMs: 7,
        engine: "auto",
    },
};

function toDeferMode(s) {
    return s === "raf" ? "raf" : s === "idle" ? "idle" : "sync";
}

// NEW: resolve engine runner with graceful fallback
function pickMorphRunner(engine) {
    const G = typeof globalThis !== "undefined" ? globalThis : window;
    switch (engine) {
        case "dom":
            return morphDefer;
        case "lis":
            return typeof G.rawnodelivedomLIS === "function" ? morphDeferLIS : morphDefer;
        case "lis-async":
            return typeof G.rawnodelivedomLISAsync === "function"
                ? morphDeferLISAsync
                : (typeof G.rawnodelivedomLIS === "function" ? morphDeferLIS : morphDefer);
        default:
            return morphDefer;
    }
}

// NEW: 'auto' chooser prefers async-LIS on raf/idle, then LIS, else DOM
function selectEngine(prefer, schedule) {
    const G = typeof globalThis !== "undefined" ? globalThis : window;
    if (prefer && prefer !== "auto") return prefer;
    const canAsync = typeof G.rawnodelivedomLISAsync === "function";
    const canLIS = typeof G.rawnodelivedomLIS === "function";
    if (canAsync && (schedule === "raf" || schedule === "idle")) return "lis-async";
    if (canLIS) return "lis";
    return "dom";
}

function nextTick() {
    return Promise.resolve();
}
function onIdle() {
    return new Promise((r) => (typeof requestIdleCallback === "function" ? requestIdleCallback(() => r(), { timeout: 100 }) : setTimeout(r, 0)));
}
function onRaf() {
    return new Promise((r) => (typeof requestAnimationFrame === "function" ? requestAnimationFrame(() => r()) : setTimeout(r, 0)));
}

/** slice a big list without long tasks (≈7ms budget) */
async function forEachChunked(items, cb, mode, budget = 7, maxPerSlice = 64) {
    let i = 0;
    const now = () => (typeof performance !== "undefined" && performance.now ? performance.now() : Date.now());
    while (i < items.length) {
        const start = now();
        let did = 0;
        for (; i < items.length; i++, did++) {
            await cb(items[i], i);
            if (did + 1 >= maxPerSlice) break;
            if (now() - start >= budget) {
                i++;
                break;
            }
        }
        if (i < items.length) {
            if (mode === "raf") await onRaf();
            else if (mode === "idle") await onIdle();
            else await nextTick();
        }
    }
}

function isElement(n) {
    return n && n.nodeType === 1;
}

// ───────────────────────────────────────────────────────────────────────────────
// Public factory
// ───────────────────────────────────────────────────────────────────────────────

/**
 * Create the Live DOM adapter.
 */
export function createLiveDomAdapter(config = {}) {
    /** @type {Config} */
    let CFG = deepMerge(DEFAULTS, config || {});

    // Plugin subscribers
    const listeners = new Map();

    function on(name, fn) {
        if (!listeners.has(name)) listeners.set(name, new Set());
        listeners.get(name).add(fn);
    }
    function off(name, fn) {
        const s = listeners.get(name);
        if (s) s.delete(fn);
    }

    function emit(name, ...args) {
        const s = listeners.get(name);
        if (!s || s.size === 0) return undefined;
        let last;
        for (const fn of s) {
            try {
                last = fn(...args);
            } catch (e) {
                if (_g.console) console.error("[liveDomAdapter hook]", name, e);
            }
        }
        return last;
    }

    function configure(next) {
        if (typeof next === "function") {
            next(CFG);
        } else {
            CFG = deepMerge(CFG, next || {});
        }
    }

    function use(plugin) {
        if (typeof plugin !== "function") return () => {};
        plugin({ on, configure });
        return () => {};
    }

    async function hydrate(root, ctx = {}, opts = {}) {
        const mode = opts.schedule || CFG.schedule || "microtask";

        // Prepare engine selection for hydrate
        const prefer = (opts.morph && opts.morph.engine) || (CFG.morph && CFG.morph.engine) || "auto";
        const engineKind = selectEngine(prefer, mode);
        const runMorph = pickMorphRunner(engineKind);

        // We don't need to pause the Live observer for pure hydration, but keeping it cheap & safe.
        await deferMorph(
            root,
            () => {
                return deferEffects(() => {
                    // Build engine options; map adapter hooks to engine hooks
                    const engineOpts = buildEngineOptions(CFG, opts, {}); // Empty hooks for hydrate default

                    // Async LIS honors schedule + budget
                    if (engineKind === "lis-async") {
                        engineOpts.schedule = mode;
                        const bm = (opts && opts.morph && opts.morph.budgetMs) || (CFG.morph && CFG.morph.budgetMs) || 7;
                        engineOpts.budgetMs = bm | 0;
                    }

                    // Hydration implies binding directives
                    applyDirectivesTree(root, ctx);
                    return Promise.resolve();
                });
            },
            { mode: toDeferMode(mode), rebootstrap: false }
        );
    }

    async function replace(root, to, opts = {}) {
        const mergedMorph = Object.assign({ childrenOnly: true }, CFG.morph, opts || {});
        const schedule = opts.schedule || CFG.schedule;
        return morph(root, to, Object.assign({}, opts, { childrenOnly: true, morph: mergedMorph, schedule }));
    }

    /**
     * Morph `root` → `to` (Node|string) without blocking the event loop.
     */
    async function morph(root, to, opts = {}) {
        if (!root || root.nodeType !== 1) throw new Error("[liveDomAdapter] root must be an Element");

        const schedule = (opts && opts.schedule) || CFG.schedule || "microtask";
        const ctx = opts && opts.ctx;

        // Instrumentation: per‑morph capture
        let _patchSummary = undefined;

        // NEW: resolve engine ('dom'|'lis'|'lis-async'|'auto')
        const prefer = (opts && opts.morph && opts.morph.engine) || (CFG.morph && CFG.morph.engine) || "auto";
        const engineKind = selectEngine(prefer, schedule);
        const runMorph = pickMorphRunner(engineKind);

        // Plugins may veto before the engine runs:
        const veto = emit("beforeMorph", root, to, api);
        if (veto === false) return;

        // Queue all added nodes; we will bind them AFTER the morph in slices.
        const addedQueue = [];

        // Build engine options with hook bridging
        const engineOpts = buildEngineOptions(CFG, opts, {
            // Tap the engine's commit end to capture summary
            onCommitEnd: (c) => {
                try { _patchSummary = c && c.summary; } catch {}
            },
            onBeforeMatch: (a, b) => emit("beforeMatch", a, b),
            onBeforeMorphEl: (a, b) => emit("beforeMorphEl", a, b),
            onAfterMorphEl: (a, b) => emit("afterMorphEl", a, b),
            onBeforeElUpdated: (a, b) => emit("beforeElUpdated", a, b),
            onElUpdated: (a) => emit("elUpdated", a),
            onBeforeElChildrenUpdated: (a, b) => emit("beforeElChildrenUpdated", a, b),
            onNodeMoved: (a, b) => emit("nodeMoved", a, b),
            onBeforeNodeAdded: (n) => emit("beforeNodeAdded", n),
            onNodeAdded: (n) => {
                // defer binding to a post-morph sliced pass
                addedQueue.push(n);
            },
            onBeforeNodeDiscarded: (n) => emit("beforeNodeDiscarded", n),
            onNodeDiscarded: (n) => {
                try { disposeOnBind(n); } catch {}
                emit("nodeDiscarded", n);
            },
        });

        // Apply budget for async engine
        if (engineKind === "lis-async") {
            engineOpts.schedule = schedule;
            engineOpts.budgetMs = (opts && opts.morph && opts.morph.budgetMs) || (CFG.morph && CFG.morph.budgetMs) || 7;
        }

        const t0 = typeof performance !== "undefined" && performance.now ? performance.now() : Date.now();

        // Execute morph under deferDOM (pause MO); engine runner already coalesces effects.
        const shouldPause = CFG.pauseObservers !== false;
        let _ret;

        if (shouldPause) {
            // _ret = await deferMorph(
            //     root,
            //     () => runMorph(root, to, engineOpts),
            //     { mode: toDeferMode(schedule), rebootstrap: CFG.rebootstrap !== false }
            // );
			_ret = await deferDOM(
  root,
  () => runMorph(root, to, engineOpts),
  { mode: toDeferMode(schedule), rebootstrap: CFG.rebootstrap !== false }
);

        } else {
            _ret = await runMorph(root, to, engineOpts);
        }

        emit("onMeasure", "morph", t0, typeof performance !== "undefined" && performance.now ? performance.now() : Date.now(), { root });

        // Secondary capture path: if engine returned a summary, prefer it
        try {
            if (_ret && typeof _ret === "object" && _ret.summary != null) {
                _patchSummary = _ret.summary;
            }
        } catch {}

        // Post‑morph: bind all added nodes in small slices; coalesce effects for each node.
        const items = addedQueue.filter(isElement);
        if (items.length) {
            await forEachChunked(
                items,
                async (node) => {
                    await deferEffects(() => applyDirectivesTree(node, ctx));
                    emit("nodeAdded", node, ctx);
                },
                schedule,
                /*budget*/ 7,
                /*maxPerSlice*/ 64
            );
        }

        // Forward instrumentation
        //emit("afterMorph", root, api, { summary: _patchSummary });
        emit("afterMorph", root, { summary: _patchSummary });


    }

    // Public API
    const api = { morph, replace, hydrate, configure, use, on };
    return api;
}

// ───────────────────────────────────────────────────────────────────────────────
// Back‑compat wrapper
// ───────────────────────────────────────────────────────────────────────────────
export function liveDomAdapter() {
    const adapter = createLiveDomAdapter();
    return function mountMorph(root, htmlOrNode, opts) {
        adapter.morph(root, htmlOrNode, { morph: opts || {} });
        return {
            update(next) {
                adapter.morph(root, next, { morph: opts || {} });
            },
        };
    };
}

// ───────────────────────────────────────────────────────────────────────────────
// Internals
// ───────────────────────────────────────────────────────────────────────────────
function deepMerge(a, b) {
    const out = Array.isArray(a) ? a.slice() : Object.assign({}, a);
    for (const k in b) {
        const v = b[k];
        if (v && typeof v === "object" && !Array.isArray(v)) out[k] = deepMerge(out[k] || {}, v);
        else out[k] = v;
    }
    return out;
}

function buildEngineOptions(CFG, callOpts, hooks) {
    const m = deepMerge(CFG.morph || {}, callOpts.morph || {});
    return {
        childrenOnly: !!m.childrenOnly,
        getNodeKey: typeof m.getNodeKey === "function" ? m.getNodeKey : undefined,
        staticAttr: m.staticAttr != null ? m.staticAttr : "data-rn-nomorph",
        preserveFocus: m.preserveFocus !== false,
        preserveActiveValue: m.preserveActiveValue !== false,
        preserveScroll: !!m.preserveScroll,
        diffClass: m.diffClass !== false,
        diffStyle: !!m.diffStyle,
        ...hooks
    };
}

// ───────────────────────────────────────────────────────────────────────────────
// Global Attachment & Default Export (Fixed)
// ───────────────────────────────────────────────────────────────────────────────

// Attach to global scope for non-module environments or global access
if (typeof globalThis !== "undefined") {
    globalThis.RawNodeReactiveLiveDomAdapter = { createLiveDomAdapter, liveDomAdapter };
}

// Standard ESM Default Export
export default { createLiveDomAdapter, liveDomAdapter };

```

2. compile-all.js: resources/assets/js/reactive/libs/compile-all.js

```js
  /**
 * /resources/assets/js/reactive/libs/compile-all.js  (CONSOLIDATED)
 * Mounts advanced directives first, then delegates to the Directive Registry.
 * Back‑compat: re-exports legacy helpers.
 */
"use strict";

import { compile as compileDirectives, hasDirective, rif as rifLegacy, rshow as rshowLegacy, rmodel as rmodelLegacy, rlist as rlistLegacy } from "./directives.js";

import { rtransition, rportal, rintersect, rresize, rdefer, ridle, rhotkey, rscroll, rsuspense } from "./directives-extra.js";

import { ron as ronLegacy, rbind as rbindLegacy, disposeOnBind } from "./directives-on-bind.js";
import { attachPageTransitions } from "./with-transitions.js";
import { ranimate } from "./directives-animate.js";

function mountAdvanced(root, ctx) {
    const disposers = [];
    const ADV_SEL = ["[r-transition]", "[r-portal]", "[r-intersect]", "[r-resize]", "[r-defer]", "[r-idle]", "[r-hotkey]", "[r-scroll]", "[r-suspense]", "[r-animate]", "[r-animate\\:enter]", "[r-animate\\:leave]"].join(",");

    const candidates = [];
    if (root.nodeType === 1) {
        const el = /** @type {Element} */ (root);
        if (el.matches && el.matches(ADV_SEL)) candidates.push(el);
    }
    if (root.querySelectorAll) candidates.push(...root.querySelectorAll(ADV_SEL));

    for (const el of candidates) {
        if (el.hasAttribute("r-transition")) {
            const preset = el.getAttribute("r-transition");
            const off = rtransition(el, preset);
            el.removeAttribute("r-transition");
            if (typeof off === "function") disposers.push(off);
        }
        if (el.hasAttribute("r-animate") || el.hasAttribute("r-animate:enter") || el.hasAttribute("r-animate:leave")) {
            const off = ranimate(el);
            ["r-animate", "r-animate:enter", "r-animate:leave"].forEach((a) => el.removeAttribute(a));
            if (typeof off === "function") disposers.push(off);
        }
        if (el.hasAttribute("r-portal")) {
            const sel = el.getAttribute("r-portal");
            const off = rportal(el, sel);
            el.removeAttribute("r-portal");
            if (typeof off === "function") disposers.push(off);
        }
        if (el.hasAttribute("r-intersect")) {
            const key = el.getAttribute("r-intersect");
            const handler = ctx ? ctx[key] : null;
            const off = rintersect(el, handler);
            el.removeAttribute("r-intersect");
            if (typeof off === "function") disposers.push(off);
        }
        if (el.hasAttribute("r-resize")) {
            const key = el.getAttribute("r-resize");
            const handler = ctx ? ctx[key] : null;
            const off = rresize(el, handler);
            el.removeAttribute("r-resize");
            if (typeof off === "function") disposers.push(off);
        }
        if (el.hasAttribute("r-defer")) {
            const ms = el.getAttribute("r-defer");
            const off = rdefer(el, ms);
            el.removeAttribute("r-defer");
            if (typeof off === "function") disposers.push(off);
        }
        if (el.hasAttribute("r-idle")) {
            const off = ridle(el);
            el.removeAttribute("r-idle");
            if (typeof off === "function") disposers.push(off);
        }
        if (el.hasAttribute("r-hotkey")) {
            const spec = el.getAttribute("r-hotkey");
            const off = rhotkey(el, spec, ctx);
            el.removeAttribute("r-hotkey");
            if (typeof off === "function") disposers.push(off);
        }
        if (el.hasAttribute("r-scroll")) {
            const spec = el.getAttribute("r-scroll");
            const off = rscroll(el, spec);
            el.removeAttribute("r-scroll");
            if (typeof off === "function") disposers.push(off);
        }
        if (el.hasAttribute("r-suspense")) {
            const key = el.getAttribute("r-suspense");
            const src = ctx ? ctx[key] : null;
            const off = rsuspense(el, src);
            el.removeAttribute("r-suspense");
            if (typeof off === "function") disposers.push(off);
        }
    }
    return disposers;
}

export function compileAll(root, ctx = {}, router = null) {
    if (!root || (root.nodeType !== 1 && root.nodeType !== 11)) return () => {};

    const advDisposers = mountAdvanced(root, ctx);
    const unbindRegistry = compileDirectives(root, ctx, router);

    // Auto-attach router page transitions once per root
    let offTransitions = null;
    if (router && root && !root.__rnr_page_transitions__) {
        root.__rnr_page_transitions__ = true;
        const outlet = root.querySelector?.("[data-router-outlet]") || root;
        offTransitions = attachPageTransitions(router, outlet);
    }

    const needLegacyOn = !hasDirective("on");
    const needLegacyBind = !hasDirective("bind");
    if ((needLegacyOn || needLegacyBind) && root.querySelectorAll) {
        const extras = root.querySelectorAll("[r-on],[r-on\\:*],[r-bind],[r-bind\\:*]");
        for (const el of extras) {
            for (const attr of Array.from(el.attributes)) {
                if (needLegacyOn && attr.name === "r-on") {
                    const ref = ctx ? ctx[attr.value] : null;
                    if (ref && typeof ref === "object") {
                        for (const evt in ref) ronLegacy(el, evt, ref[evt]);
                    } else if (typeof ref === "function") {
                        ronLegacy(el, "click", ref);
                    }
                    el.removeAttribute(attr.name);
                } else if (needLegacyOn && attr.name.startsWith("r-on:")) {
                    const evt = attr.name.slice(5);
                    const ref = ctx ? ctx[attr.value] : null;
                    ronLegacy(el, evt, ref);
                    el.removeAttribute(attr.name);
                } else if (needLegacyBind && attr.name === "r-bind") {
                    const src = ctx ? ctx[attr.value] : null;
                    rbindLegacy(el, "textContent", src);
                    el.removeAttribute(attr.name);
                } else if (needLegacyBind && attr.name.startsWith("r-bind:")) {
                    const key = attr.name.slice(7);
                    const src = ctx ? ctx[attr.value] : null;
                    rbindLegacy(el, key, src);
                    el.removeAttribute(attr.name);
                }
            }
        }
    }

    return function unbindAll() {
        try {
            unbindRegistry && unbindRegistry();
        } catch {}
        for (let i = 0; i < advDisposers.length; i++) {
            try {
                advDisposers[i]();
            } catch {}
        }
        try {
            offTransitions && offTransitions();
        } catch {}
        try {
            disposeOnBind && disposeOnBind(root);
        } catch {}
    };
}

export const rif = rifLegacy;
export const rshow = rshowLegacy;
export const rmodel = rmodelLegacy;
export const rlist = rlistLegacy;

export default compileAll;

```

3. directives.js: resources/assets/js/reactive/libs/directives.js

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

4. directives-on-bind.js: resources/assets/js/reactive/libs/directives-on-bind.js

```js
 
```

5. bindings.js: resources/assets/js/reactive/libs/bindings.js

```js
 "use strict";

// resources/assets/js/reactive/libs/bindings.js

/**
 * /bindings.js
 * Unified, non‑blocking bindings for RawNode Reactive — build‑free, zero‑deps.
 *
 * Exports (ESM):
 *   - bind(el, key, source, opts?)              // unified binder (overloaded: legacy 1‑arg → Text node)
 *   - classMap(el, mapOrGetter, opts?)
 *   - styleMap(el, mapOrGetter, opts?)
 *   - text(el, src, opts?)
 *   - attr(el, name, src, opts?)
 *   - prop(el, name, src, opts?)
 *   - dataset(el, mapOrGetter, opts?)
 *   - aria(el, mapOrGetter, opts?)
 *   - registerBinder(matcher, binderFn)         // per‑bindings.js registry (returns disposer)
 *   - setBindingScheduler({ mode, sliceMs, defaultPriority })
 *   - useBindingsPlugin(plugin)                 // { onBindCreate,onBindUpdate,onBindError,onIdle }
 *   - postMeasure(fn)                           // run after next rAF tick
 *
 * Integration notes:
 *   • Scheduling co‑operates with the directives layer (microtask/RAF/idle policy) and
 *     mirrors the non‑blocking micro‑queue used by r-on/r-bind. :contentReference[oaicite:0]{index=0} :contentReference[oaicite:1]{index=1}
 *   • Effects use the upgraded effect shim and defer/flush strategy used elsewhere
 *     (batch() + deferEffects())—keeps waves coalesced during morphs/SSR hydration. :contentReference[oaicite:2]{index=2}
 *   • Caret/focus preservation and “value‑like” semantics match the live DOM/morph paths. :contentReference[oaicite:3]{index=3}
 *
 * Perf notes:
 *   - Flush is time‑sliced (default ~7ms) and lane‑aware (high→normal→low). Heavy class/style churn
 *     is chunked; we never schedule long tasks > ~10ms by design.
 */

import { effect as rxEffect, batch, deferEffects, untrack } from "./effect-shim.js"; // scheduler + plugins + batch/defer. :contentReference[oaicite:4]{index=4}
import { getDirectiveSchedulerPolicy } from "./directives.js"; // share policy knobs (mode/budget). :contentReference[oaicite:5]{index=5}

/*──────────────────────────────────────────────────────────────────────────────
  Small environment shims (no globals leaked)
──────────────────────────────────────────────────────────────────────────────*/
const G = typeof globalThis !== "undefined" ? globalThis : typeof window !== "undefined" ? window : {};
const HAS_RIC = typeof G.requestIdleCallback === "function";
const HAS_RAF = typeof G.requestAnimationFrame === "function";
const qMicro =
    typeof queueMicrotask === "function"
        ? queueMicrotask
        : (fn) =>
              Promise.resolve()
                  .then(fn)
                  .catch(() => {});
const rAF = HAS_RAF ? G.requestAnimationFrame.bind(G) : (fn) => setTimeout(fn, 0);
const rIC = HAS_RIC ? G.requestIdleCallback.bind(G) : null;
const now = G.performance && typeof performance.now === "function" ? () => performance.now() : () => Date.now();

/*──────────────────────────────────────────────────────────────────────────────
  UPDATED: Plugin hooks (bindings‑local) — never throw
──────────────────────────────────────────────────────────────────────────────*/
const PLUGINS = new Set();
/**
 * @param {{onBindCreate?,onBindUpdate?,onBindError?,onIdle?}} plugin
 * @returns {() => void} disposer
 */
export function useBindingsPlugin(plugin) {
    if (!plugin || typeof plugin !== "object") return () => {};
    PLUGINS.add(plugin);
    return () => PLUGINS.delete(plugin);
}
function _plugCall(h, payload) {
    PLUGINS.forEach((p) => {
        try {
            typeof p[h] === "function" && p[h](payload);
        } catch {
            /* swallow */
        }
    });
}

/*──────────────────────────────────────────────────────────────────────────────
  UPDATED: Cooperative scheduler for bindings (lanes + time slicing)
  - Honors directives policy ('microtask' | 'raf' | 'idle') and budget
  - Lanes: high (0) → normal (1) → low (2)
──────────────────────────────────────────────────────────────────────────────*/
const L_HIGH = 0,
    L_NORMAL = 1,
    L_LOW = 2;
const Q = [[], [], []]; // FIFO per lane
let scheduled = false;

let SCHED = (function initSchedDefaults() {
    const pol = getDirectiveSchedulerPolicy(); // mirror directive policy. :contentReference[oaicite:6]{index=6}
    return {
        mode: (pol && pol.mode) || "microtask",
        sliceMs: (pol && pol.budgetMs) | 0 || 7,
        defaultPriority: "normal",
    };
})();

/** Allow callers/devtools to steer scheduling mode and budget. */
export function setBindingScheduler(p = {}) {
    SCHED.mode = p.mode === "raf" || (p.mode === "idle" && HAS_RIC) ? p.mode : p.mode === "microtask" ? "microtask" : SCHED.mode;
    if (typeof p.sliceMs === "number" && p.sliceMs > 0) SCHED.sliceMs = p.sliceMs | 0;
    if (p.defaultPriority === "high" || p.defaultPriority === "normal" || p.defaultPriority === "low") {
        SCHED.defaultPriority = p.defaultPriority;
    }
}

/** Schedule one unit of DOM work with a lane hint. */
function schedule(fn, lane /* 0|1|2 */) {
    const L = lane == null ? laneFromStr(SCHED.defaultPriority) : lane;
    Q[L].push(fn);
    if (scheduled === false) {
        scheduled = true;
        tick();
    }
}
function tick() {
    if (SCHED.mode === "raf") rAF(runSlice);
    else if (SCHED.mode === "idle" && rIC) rIC(runSlice, { timeout: Math.max(8, SCHED.sliceMs) });
    else qMicro(runSlice);
}
function drainLane(L, endAt) {
    const q = Q[L];
    while (q.length) {
        const fn = q.shift();
        try {
            fn();
        } catch {}
        if (now() >= endAt) break;
    }
}
function runSlice(deadline) {
    const budget = typeof deadline === "object" && typeof deadline.timeRemaining === "function" ? Math.max(1, deadline.timeRemaining()) : SCHED.sliceMs;
    const endAt = now() + budget;

    // DOM writes should be grouped; defer effect flush until after this wave
    deferEffects(() => {
        drainLane(L_HIGH, endAt);
        if (now() < endAt) drainLane(L_NORMAL, endAt);
        if (now() < endAt) drainLane(L_LOW, endAt);
    });

    if (Q[L_HIGH].length || Q[L_NORMAL].length || Q[L_LOW].length) {
        tick(); // more work pending — schedule next slice
    } else {
        scheduled = false;
        _plugCall("onIdle", { ts: Date.now() }); // advisory; tools overlay can listen
    }
}
function laneFromStr(p) {
    return p === "high" ? L_HIGH : p === "low" ? L_LOW : L_NORMAL;
}
export function postMeasure(fn) {
    rAF(() => {
        try {
            fn();
        } catch {}
    });
}

/*──────────────────────────────────────────────────────────────────────────────
  Utilities
──────────────────────────────────────────────────────────────────────────────*/
const KEBAB_RX = /[A-Z]/g;
const toKebab = (s) => String(s || "").replace(KEBAB_RX, (m) => "-" + m.toLowerCase());
function toGetter(src) {
    return typeof src === "function" ? src : () => src;
}
function same(a, b) {
    return a === b || (a == null && b == null);
}
function asString(v) {
    return v == null ? "" : String(v);
}
function isElement(n) {
    return !!(n && n.nodeType === 1);
}
function isTextishInput(el) {
    if (!el || el.nodeName !== "INPUT") return el && el.nodeName === "TEXTAREA";
    const t = String(el.type || "").toLowerCase();
    return t !== "checkbox" && t !== "radio" && t !== "file";
}
/** Carefully set input/textarea value; preserve caret when user is typing. */
function setInputValueSafely(el, next) {
    const active = typeof document !== "undefined" && document.activeElement === el;
    const str = asString(next);
    if (el.value !== str) {
        let sel = null;
        if (active === true && el.selectionStart != null) {
            try {
                sel = { s: el.selectionStart, e: el.selectionEnd, d: el.selectionDirection };
            } catch {}
        }
        el.value = str; // keep text node reflection if any aligned (mirrors live‑DOM handlers). :contentReference[oaicite:7]{index=7}
        if (sel) {
            try {
                el.setSelectionRange(sel.s, sel.e, sel.d || "none");
            } catch {}
        }
    }
}
function nsForAttr(name) {
    // minimal SVG/XLink support — add as needed
    if (name && name.indexOf(":") !== -1) {
        const [ns, local] = name.split(":");
        if (ns === "xlink") return ["http://www.w3.org/1999/xlink", local];
        if (ns === "xml") return ["http://www.w3.org/XML/1998/namespace", local];
    }
    return [null, name];
}

/*──────────────────────────────────────────────────────────────────────────────
  Local binder registry (bindings.js only) — last registered wins
  matcher: string | RegExp | (key) => boolean
  binderFn(el, key, get, opts) → disposer()
──────────────────────────────────────────────────────────────────────────────*/
const LOCAL_BINDERS = [];
export function registerBinder(matcher, binderFn) {
    const rec = { m: matcher, fn: binderFn };
    LOCAL_BINDERS.push(rec);
    return () => {
        const i = LOCAL_BINDERS.indexOf(rec);
        if (i >= 0) LOCAL_BINDERS.splice(i, 1);
    };
}
function findLocalBinder(key) {
    for (let i = LOCAL_BINDERS.length - 1; i >= 0; i--) {
        const m = LOCAL_BINDERS[i].m;
        const ok = typeof m === "string" ? m === key : m instanceof RegExp ? m.test(key) : typeof m === "function" ? !!m(key) : false;
        if (ok) return LOCAL_BINDERS[i].fn;
    }
    return null;
}

/*──────────────────────────────────────────────────────────────────────────────
  Core apply helper (shared by built‑ins)
──────────────────────────────────────────────────────────────────────────────*/
/**
 * @param {Element} el
 * @param {string} logicalKey
 * @param {() => any} get
 * @param {{priority?:'high'|'normal'|'low'}} [opts]
 * @param {(el:any,next:any,prev:any)=>void} apply
 * @returns {() => void}
 */
function mountReactive(el, logicalKey, get, opts, apply) {
    _plugCall("onBindCreate", { el, key: logicalKey });
    let prev = undefined;
    const lane = laneFromStr((opts && opts.priority) || SCHED.defaultPriority);

    const stop = rxEffect(() => {
        const t0 = now();
        const next = get();
        schedule(() => {
            try {
                if (!isElement(el)) return;
                apply(el, next, prev);
                const dt = now() - t0;
                _plugCall("onBindUpdate", { el, key: logicalKey, next, prev, durationMs: dt });
                prev = next;
            } catch (err) {
                _plugCall("onBindError", err || new Error("bind apply error"), { el, key: logicalKey });
            }
        }, lane);
    });

    return () => {
        try {
            stop();
        } catch {}
    };
}

/*──────────────────────────────────────────────────────────────────────────────
  UPDATED: Unified API — bind(el, key, source, opts?)
  (Overloaded: legacy bind(sig) → Text node)
──────────────────────────────────────────────────────────────────────────────*/
/**
 * Overload A (legacy): bind(sig) → Text node that tracks a signal/getter.
 * Overload B: bind(el, key, source, opts?) → disposer.
 */
export function bind(a, b, c, d) {
    // Legacy one‑arg form: bind(() => ...) → Text node
    if (arguments.length === 1 && typeof a === "function") {
        const n = document.createTextNode("");
        rxEffect(() => {
            n.nodeValue = asString(a());
        });
        return n;
    }
    // New form: bind(el,key,source,opts?)
    const el = a,
        key = String(b || "textContent");
    const get = toGetter(c);
    const opts = d || {};

    const local = findLocalBinder(key);
    if (local) return local(el, key, get, opts);

    // Routing shorthands
    if (key === "text" || key === "textContent") return text(el, get, opts);
    if (key === "class" || key === "className") return classMap(el, get, opts);
    if (key === "style") return styleMap(el, get, opts);

    if (key.startsWith("attr:")) return attr(el, key.slice(5), get, opts);
    if (key.startsWith("prop:")) return prop(el, key.slice(5), get, opts);

    if (key.startsWith("dataset."))
        return mountReactive(el, key, get, opts, (el2, v) => {
            const k = key.slice(8);
            if (v == null) delete el2.dataset[k];
            else el2.dataset[k] = String(v);
        });

    if (key.startsWith("aria.") || key.startsWith("aria-")) {
        const name = key.startsWith("aria.") ? "aria-" + toKebab(key.slice(5)) : key;
        return attr(el, name, get, opts);
    }

    // Default: prefer property if it exists, else attribute (escaped)
    return mountReactive(el, key, get, opts, (el2, v) => {
        if (key in el2) {
            try {
                el2[key] = v;
            } catch {
                if (v == null || v === false) el2.removeAttribute(key);
                else el2.setAttribute(key, String(v === true ? "" : v));
            }
        } else {
            if (v == null || v === false) el2.removeAttribute(key);
            else el2.setAttribute(key, String(v === true ? "" : v));
        }
    });
}

/*──────────────────────────────────────────────────────────────────────────────
  Shorthands & built‑ins
──────────────────────────────────────────────────────────────────────────────*/
/** Text binding */
export function text(el, src, opts) {
    const get = toGetter(src);
    return mountReactive(el, "textContent", get, Object.assign({ priority: "high" }, opts), (node, v) => {
        node.textContent = v == null ? "" : String(v);
    });
}

/** Property binding (value/checked/disabled/select[multiple]) with caret safety. */
export function prop(el, name, src, opts) {
    const key = "prop:" + name;
    const get = toGetter(src);
    return mountReactive(el, key, get, opts, (node, v) => {
        if (name === "checked" || name === "disabled") {
            const flag = !!v;
            node[name] = flag;
            if (flag === true) node.setAttribute(name, "");
            else node.removeAttribute(name);
            return;
        }
        if (name === "value") {
            if (isTextishInput(node)) setInputValueSafely(node, v);
            else node.value = asString(v);
            return;
        }
        // <select multiple> ← array of values
        if (name === "value" && node instanceof HTMLSelectElement && node.multiple === true && Array.isArray(v)) {
            const set = new Set(v.map((x) => String(x)));
            for (let i = 0; i < node.options.length; i++) node.options[i].selected = set.has(String(node.options[i].value));
            return;
        }
        node[name] = v;
    });
}

/** Attribute binding — boolean/nullish remove semantics; SVG/XLink safe. */
export function attr(el, name, src, opts) {
    const key = "attr:" + name;
    const get = toGetter(src);
    return mountReactive(el, key, get, opts, (node, v) => {
        const [ns, local] = nsForAttr(name);
        if (v == null || v === false) {
            if (ns) node.removeAttributeNS(ns, local);
            else node.removeAttribute(local);
        } else {
            const val = v === true && !name.startsWith("aria-") ? "" : String(v); // ARIA wants "true"/"false"
            if (ns) node.setAttributeNS(ns, local, val);
            else node.setAttribute(local, val);
        }
    });
}

/** Class map — diffed & chunked (array | Set | string | {name:boolean}). */
export function classMap(el, mapOrGetter, opts) {
    const get = toGetter(mapOrGetter);
    let prev = new Set();
    function toSet(v) {
        if (v == null || v === "") return new Set();
        if (typeof v === "string") return new Set(v.trim().split(/\s+/));
        if (Array.isArray(v) || (typeof Set !== "undefined" && v instanceof Set)) return new Set(v);
        if (typeof v === "object") {
            const s = new Set();
            for (const k in v) if (v[k]) s.add(k);
            return s;
        }
        return new Set([String(v)]);
    }
    return mountReactive(el, "class", get, Object.assign({ priority: "low" }, opts), (node, nextLike) => {
        const next = toSet(nextLike);
        // Chunk removals then adds (avoid long loops)
        const slice = Math.max(32, SCHED.sliceMs * 4);
        const rem = [];
        prev.forEach((c) => {
            if (!next.has(c)) rem.push(c);
        });
        const add = [];
        next.forEach((c) => {
            if (!prev.has(c)) add.push(c);
        });

        let i = 0;
        function stepRem() {
            const end = Math.min(i + slice, rem.length);
            for (; i < end; i++) node.classList.remove(rem[i]);
            if (i < rem.length) return schedule(stepRem, L_LOW);
            i = 0;
            stepAdd();
        }
        function stepAdd() {
            const end = Math.min(i + slice, add.length);
            for (; i < end; i++) node.classList.add(add[i]);
            if (i < add.length) return schedule(stepAdd, L_LOW);
            prev = next;
        }
        schedule(stepRem, L_LOW);
    });
}

/** Style map — diffed per property; values null/undefined remove property. */
export function styleMap(el, mapOrGetter, opts) {
    const get = toGetter(mapOrGetter);
    let prev = Object.create(null);
    return mountReactive(el, "style", get, Object.assign({ priority: "low" }, opts), (node, v) => {
        if (v == null) {
            for (const k in prev) node.style.removeProperty(k);
            prev = Object.create(null);
            return;
        }
        if (typeof v === "string") {
            node.style.cssText = v;
            prev = Object.create(null);
            return;
        }
        const next = v || {};
        for (const k in next) {
            const nv = next[k];
            if (prev[k] !== nv) {
                if (nv == null || nv === "") node.style.removeProperty(k);
                else node.style.setProperty(k, String(nv));
            }
        }
        for (const k in prev) {
            if (!(k in next)) node.style.removeProperty(k);
        }
        prev = { ...next };
    });
}

/** Dataset mapping — diff keys; nullish removes. */
export function dataset(el, mapOrGetter, opts) {
    const get = toGetter(mapOrGetter);
    let prev = Object.create(null);
    return mountReactive(el, "dataset", get, opts, (node, next) => {
        const v = next || {};
        for (const k in v) {
            const nv = v[k];
            if (prev[k] !== nv) {
                if (nv == null) delete node.dataset[k];
                else node.dataset[k] = String(nv);
            }
        }
        for (const k in prev) if (!(k in v)) delete node.dataset[k];
        prev = { ...v };
    });
}

/** ARIA helpers — boolean normalization; nullish removes. */
export function aria(el, mapOrGetter, opts) {
    const get = toGetter(mapOrGetter);
    let prev = Object.create(null);
    return mountReactive(el, "aria", get, opts, (node, next) => {
        const v = next || {};
        for (const k in v) {
            const name = "aria-" + toKebab(k);
            let nv = v[k];
            if (typeof nv === "boolean") nv = nv ? "true" : "false";
            if (prev[k] !== nv) {
                if (nv == null) node.removeAttribute(name);
                else node.setAttribute(name, String(nv));
            }
        }
        for (const k in prev) if (!(k in v)) node.removeAttribute("aria-" + toKebab(k));
        prev = { ...v };
    });
}

/*──────────────────────────────────────────────────────────────────────────────
  Built‑in binder overrides (register into local registry)
  - Upgrade 'prop:value' to handle <select multiple> arrays etc.
──────────────────────────────────────────────────────────────────────────────*/
registerBinder(/^prop:(value|checked|disabled)$/, (el, key, get, opts) => {
    const name = key.split(":")[1];
    return prop(el, name, get, opts);
});
registerBinder("text", (el, _k, get, opts) => text(el, get, opts));
registerBinder("textContent", (el, _k, get, opts) => text(el, get, opts));
registerBinder("class", (el, _k, get, opts) => classMap(el, get, opts));
registerBinder("style", (el, _k, get, opts) => styleMap(el, get, opts));

/*──────────────────────────────────────────────────────────────────────────────
  IIFE/UMD exposure for <script> usage (no build chain)
──────────────────────────────────────────────────────────────────────────────*/
(function (root) {
    if (!root) return;
    const ns = "rawnodeReactiveBindings";
    if (root[ns]) return; // idempotent
    try {
        root[ns] = {
            bind,
            classMap,
            styleMap,
            text,
            attr,
            prop,
            dataset,
            aria,
            registerBinder,
            setBindingScheduler,
            useBindingsPlugin,
            postMeasure,
        };
    } catch {}
})(typeof globalThis !== "undefined" ? globalThis : typeof window !== "undefined" ? window : this);

/*──────────────────────────────────────────────────────────────────────────────
  References:
  - r-on/r-bind micro‑queue & non‑blocking design (mirrored policy). :contentReference[oaicite:8]{index=8}
  - Directive scheduler policy (mode+budget). :contentReference[oaicite:9]{index=9}
  - Effect shim batch/defer & plugin taps (cooperative flush). :contentReference[oaicite:10]{index=10}
  - Caret/value preservation semantics align with live DOM morphers. :contentReference[oaicite:11]{index=11}
──────────────────────────────────────────────────────────────────────────────*/

```

6. effect-shim.js: resources/assets/js/reactive/libs/effect-shim.js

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

7. styleScope.js: resources/assets/js/reactive/component/styleScope.js

```js
 /* eslint-env browser */
"use strict";

// resources/assets/js/reactive/component/styleScope.js

/**
 * Runtime CSS scoping for RawNode‑Reactive.
 * - Zero deps, build-free.
 * - Non-blocking (time-sliced) rewriting + effect-coalesced mount/update.
 * - Respects directive scheduler policy (mode/budget) and plays with morph/defer.
 *
 * Security:
 * - CSP nonce on <style> tags.
 * - @import sanitized (disallow javascript:).
 * - Never rewrites url(...) or external imports.
 *
 * Notes:
 * - Advanced-first directive installer provided below (r-scope).
 * - Uses Constructable StyleSheets when available; falls back to <style>.
 */

const G = typeof globalThis !== "undefined" ? globalThis : typeof window !== "undefined" ? window : {};
const DOC = typeof document !== "undefined" ? document : null;
const HAS_ADOPT = !!(DOC && "adoptedStyleSheets" in Document.prototype && "replace" in CSSStyleSheet.prototype);
const HAS_SHADOW = !!(G && "attachShadow" in Element.prototype);

// ──────────────────────────────────────────────────────────────────────────────
// Lightweight integration: scheduler policy + deferEffects()
// ──────────────────────────────────────────────────────────────────────────────
let getPolicyOnce = null;
let deferEffects = (fn) => (typeof fn === "function" ? fn() : undefined);

// lazy wire to keep this module tiny & standalone when used in isolation
(async () => {
    try {
        const m = await import("../libs/directives.js"); // policy lives here (advanced-first compile)
        if (typeof m.getDirectiveSchedulerPolicy === "function") {
            getPolicyOnce = () => m.getDirectiveSchedulerPolicy() || { mode: "microtask", budgetMs: 7 };
        }
    } catch {}
    try {
        const s = await import("../libs/effect-shim.js");
        if (typeof s.deferEffects === "function") deferEffects = s.deferEffects;
    } catch {}
})();

// local yield by policy (microtask/RAF/Idle)
const qMicro = typeof queueMicrotask === "function" ? queueMicrotask : (f) => Promise.resolve().then(f);
const now = () => (G.performance && typeof G.performance.now === "function" ? performance.now() : Date.now());
function yieldOnce(mode) {
    if (mode === "raf" && typeof requestAnimationFrame === "function") {
        return new Promise((r) => requestAnimationFrame(() => r()));
    }
    if (mode === "idle" && typeof requestIdleCallback === "function") {
        return new Promise((r) => requestIdleCallback(() => r(), { timeout: 50 }));
    }
    return Promise.resolve(); // microtask
}

// ──────────────────────────────────────────────────────────────────────────────
// Plugin bus (never-throw)
// ──────────────────────────────────────────────────────────────────────────────
const PLUGS = new Set();
function plugCall(name, ...args) {
    PLUGS.forEach((p) => {
        try {
            const fn = p && p[name];
            if (typeof fn === "function") fn(...args);
        } catch {}
    });
}
export function useStyleScopePlugin(p) {
    if (!p || typeof p !== "object") return () => {};
    PLUGS.add(p);
    return () => PLUGS.delete(p);
}

// ──────────────────────────────────────────────────────────────────────────────
// Stable id: FNV-1a 32 → base36
// ──────────────────────────────────────────────────────────────────────────────
function hash32(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
}

// ──────────────────────────────────────────────────────────────────────────────
const ATTR = "data-rn-scope";
const SHEETS = new Map(); // id -> { css, sheet, el, refs, mode, nonce }
const MOUNTED = new WeakMap(); // root -> Set(ids)
const CRIT = { ids: [], css: "" }; // SSR collection (server-side)

// sanitize @import: ignore javascript: urls
function sanitizeImports(css) {
    // naive but safe: if "@import" has "javascript:" after url( or quoted, drop the whole line
    return css.replace(/@import\s+([^;]+);/g, (m, prelude) => {
        const s = String(prelude || "");
        const lower = s.toLowerCase();
        if (lower.includes("javascript:")) return "/* dropped unsafe @import */";
        return m;
    });
}

// split selectors on top-level commas (aware of [], (), and quoting)
function splitSelectors(sel) {
    const out = [];
    let buf = "",
        lvlSq = 0,
        lvlPar = 0,
        inStr = false,
        q = "";
    for (let i = 0; i < sel.length; i++) {
        const c = sel[i];
        if (inStr) {
            buf += c;
            if (c === q && sel[i - 1] !== "\\") inStr = false;
            continue;
        }
        if (c === '"' || c === "'") {
            inStr = true;
            q = c;
            buf += c;
            continue;
        }
        if (c === "[") {
            lvlSq++;
            buf += c;
            continue;
        }
        if (c === "]") {
            lvlSq = Math.max(0, lvlSq - 1);
            buf += c;
            continue;
        }
        if (c === "(") {
            lvlPar++;
            buf += c;
            continue;
        }
        if (c === ")") {
            lvlPar = Math.max(0, lvlPar - 1);
            buf += c;
            continue;
        }
        if (c === "," && lvlSq === 0 && lvlPar === 0) {
            out.push(buf.trim());
            buf = "";
            continue;
        }
        buf += c;
    }
    if (buf.trim()) out.push(buf.trim());
    return out;
}

function rewriteSelectorOne(s, prefix) {
    let x = s.trim();
    // map :host / :scope / :root to scope root
    x = x
        .replace(/:host\b/g, prefix)
        .replace(/:scope\b/g, prefix)
        .replace(/:root\b/g, prefix);
    // if already starts with prefix (after mapping), keep as-is
    const startsScoped = x.startsWith(prefix) || x.startsWith(`${prefix}`); // safe enough
    return startsScoped ? x : `${prefix} ${x}`;
}

function rewriteSelectorsGroup(sel, prefix) {
    const parts = splitSelectors(sel);
    const out = new Array(parts.length);
    for (let i = 0; i < parts.length; i++) out[i] = rewriteSelectorOne(parts[i], prefix);
    return out.join(", ");
}

function rewriteCss(css, prefix, { mode, budgetMs }) {
    // Non-blocking: tokenize to chunks, then slice rewrite
    const src = sanitizeImports(String(css || ""));
    const len = src.length;
    const chunks = []; // array of { kind:'at'|'rule', head, body }
    let i = 0;

    function skipWs() {
        while (i < len && /\s/.test(src[i])) i++;
    }

    while (i < len) {
        skipWs();
        if (i >= len) break;

        if (src[i] === "/" && src[i + 1] === "*") {
            i += 2;
            while (i < len && !(src[i] === "*" && src[i + 1] === "/")) i++;
            i += 2;
            continue;
        }

        if (src[i] === "@") {
            // at-rule
            const start = i;
            // read ident
            while (i < len && src[i] !== "{" && src[i] !== ";") i++;
            const head = src.slice(start, i).trim();
            if (src[i] === ";") {
                chunks.push({ kind: "raw", text: src.slice(start, i + 1) });
                i++;
                continue;
            }
            // block at-rule
            if (src[i] === "{") {
                let depth = 0;
                const bStart = i + 1;
                i++;
                depth++;
                while (i < len && depth > 0) {
                    if (src[i] === "/" && src[i + 1] === "*") {
                        // skip comments
                        i += 2;
                        while (i < len && !(src[i] === "*" && src[i + 1] === "/")) i++;
                        i += 2;
                        continue;
                    }
                    if (src[i] === "{") depth++;
                    else if (src[i] === "}") depth--;
                    i++;
                }
                const body = src.slice(bStart, i - 1);
                chunks.push({ kind: "at", head, body });
                continue;
            }
        }

        // normal rule (selector { body })
        const selStart = i;
        while (i < len && src[i] !== "{") i++;
        const sel = src.slice(selStart, i).trim();
        if (src[i] !== "{") {
            chunks.push({ kind: "raw", text: sel });
            break;
        }
        i++; // skip "{"
        const bodyStart = i;
        let depth2 = 1;
        while (i < len && depth2 > 0) {
            if (src[i] === "/" && src[i + 1] === "*") {
                i += 2;
                while (i < len && !(src[i] === "*" && src[i + 1] === "/")) i++;
                i += 2;
                continue;
            }
            if (src[i] === "{") depth2++;
            else if (src[i] === "}") depth2--;
            i++;
        }
        const body = src.slice(bodyStart, i - 1);
        chunks.push({ kind: "rule", head: sel, body });
    }

    const out = [];
    // slice under budget
    function isKeyframes(h) {
        return /^@(-\w+-)?keyframes\b/i.test(h);
    }
    function isFontFace(h) {
        return /^@font-face\b/i.test(h);
    }
    function isPage(h) {
        return /^@page\b/i.test(h);
    }
    function isScopedBlock(h) {
        // @media, @supports, @container, @layer → recurse
        return /^@(media|supports|container|layer)\b/i.test(h);
    }

    return (async () => {
        let idx = 0;
        while (idx < chunks.length) {
            const t0 = now();
            do {
                const c = chunks[idx++];
                if (!c) break;
                if (c.kind === "raw") {
                    out.push(c.text);
                    continue;
                }
                if (c.kind === "rule") {
                    const rSel = rewriteSelectorsGroup(c.head, prefix);
                    out.push(rSel + "{" + c.body + "}");
                    continue;
                }
                // at-rule with block
                if (isKeyframes(c.head) || isFontFace(c.head) || isPage(c.head)) {
                    out.push(c.head + "{" + c.body + "}");
                } else if (isScopedBlock(c.head)) {
                    const inner = await rewriteCss(c.body, prefix, { mode, budgetMs });
                    out.push(c.head + "{" + inner + "}");
                } else {
                    // unknown at-rule → pass-through
                    out.push(c.head + "{" + c.body + "}");
                }
            } while (idx < chunks.length && now() - t0 < (budgetMs || 7));
            if (idx < chunks.length) await yieldOnce(mode || "microtask");
        }
        return out.join("");
    })();
}

// ──────────────────────────────────────────────────────────────────────────────
// Sheet manager
// ──────────────────────────────────────────────────────────────────────────────
function ensureMountedSet(root) {
    let set = MOUNTED.get(root);
    if (!set) {
        set = new Set();
        MOUNTED.set(root, set);
    }
    return set;
}

async function ensureSheet(id, css, mode, nonce) {
    let rec = SHEETS.get(id);
    if (rec) return rec;

    const pol = (getPolicyOnce && getPolicyOnce()) || { mode: "microtask", budgetMs: 7 };
    const prefix = `[${ATTR}="${id}"]`;

    let finalCss = css;
    if (mode === "attr") {
        finalCss = await rewriteCss(css, prefix, { mode: pol.mode, budgetMs: pol.budgetMs | 0 || 7 });
    }

    // record
    rec = { css: finalCss, sheet: null, el: null, refs: 0, mode, nonce: nonce || null };
    SHEETS.set(id, rec);

    // Constructable if possible (attr/global both can live at document)
    if (HAS_ADOPT) {
        try {
            const sheet = new CSSStyleSheet();
            // replace() is async but yields off the main thread; fine here
            await sheet.replace(finalCss);
            rec.sheet = sheet;
            // adopt once at document level for attr/global
            if (DOC && DOC.adoptedStyleSheets && !DOC.adoptedStyleSheets.includes(sheet)) {
                DOC.adoptedStyleSheets = DOC.adoptedStyleSheets.concat([sheet]);
            }
            return rec;
        } catch (e) {
            plugCall("onError", e, { phase: "adopt" });
            // fall through to <style> on failure
        }
    }

    // <style> fallback
    if (DOC) {
        const tag = DOC.createElement("style");
        tag.setAttribute("data-rn-scope-sheet", id);
        if (nonce) tag.setAttribute("nonce", String(nonce));
        tag.textContent = finalCss;
        (DOC.head || DOC.documentElement).appendChild(tag);
        rec.el = tag;
    }

    return rec;
}

function incRef(id) {
    const r = SHEETS.get(id);
    if (r) r.refs++;
}
function decRef(id) {
    const r = SHEETS.get(id);
    if (!r) return;
    r.refs = Math.max(0, r.refs - 1);
    if (r.refs === 0) {
        // lazy GC on idle
        const pol = (getPolicyOnce && getPolicyOnce()) || { mode: "microtask", budgetMs: 7 };
        yieldOnce(pol.mode).then(() => {
            const rr = SHEETS.get(id);
            if (!rr || rr.refs !== 0) return;
            try {
                if (rr.sheet && DOC && Array.isArray(DOC.adoptedStyleSheets)) {
                    DOC.adoptedStyleSheets = DOC.adoptedStyleSheets.filter((s) => s !== rr.sheet);
                }
                if (rr.el && rr.el.parentNode) rr.el.parentNode.removeChild(rr.el);
            } catch {}
            SHEETS.delete(id);
        });
    }
}

// ──────────────────────────────────────────────────────────────────────────────
// Public factory
// ──────────────────────────────────────────────────────────────────────────────


// optional legacy shim (use only if you must keep <style scoped>)
export function applyScoped(root, view, name='cmp') {
  if (!root || !view) return null;
  const list = [];
  if (view.nodeType === 1 && view.matches && view.matches('style[scoped]')) {
    list.push(view.textContent || '');
    view.remove();
  }
  if (view.querySelectorAll) {
    view.querySelectorAll('style[scoped]').forEach(s => { list.push(s.textContent || ''); s.remove(); });
  }
  if (list.length === 0) return null;
  const scope = styleScope(list.join('\n'), { name });
  scope.mount(root);
  // r-scope is explicit; we mirror the attr so templates can target it
  try { root.setAttribute(scope.attr[0], scope.attr[1]); } catch {}
  return scope;
}


/**
 * processScopedStyles(root, frag, nameOrOpts?)
 * - Find <style scoped> / <style data-scope> in `frag`
 * - Hoist + scope CSS to `root` via styleScope()
 * - Remove consumed <style> tags to avoid duplicate inserts
 * - Remember scope for unmount; returns the created StyleScope or null
 *
 * @param {Element} root
 * @param {DocumentFragment|Element} frag
 * @param {string|{name?:string, mode?:'attr'|'shadow'|'global', nonce?:string}} [nameOrOpts]
 */
export function processScopedStyles(root, frag, nameOrOpts) {
  if (!root || !frag || !frag.querySelectorAll) return null;

  const styles = frag.querySelectorAll('style[scoped], style[data-scope], style[data-rn-scope-inline]');
  if (!styles || styles.length === 0) return null;

  // Preserve order
  let css = '';
  for (let i = 0; i < styles.length; i++) {
    const n = styles[i];
    css += '\n' + (n.textContent || '');
  }
  // Remove inline <style> blocks from the fragment we’re about to insert
  for (let i = 0; i < styles.length; i++) {
    const n = styles[i];
    if (n.parentNode) try { n.parentNode.removeChild(n); } catch {}
  }

  const opts = (nameOrOpts && typeof nameOrOpts === 'object')
    ? nameOrOpts
    : { name: nameOrOpts };

  // Create & mount the scoped sheet (non-blocking; effect-coalesced)
  const scope = styleScope(css, opts);
  scope.mount(root);

  // Track for unmount (multiple scopes are supported / nested)
  try {
    root.__rnrStyleScopes = root.__rnrStyleScopes || [];
    root.__rnrStyleScopes.push(scope);
  } catch {}

  return scope;
}
export function styleScope(cssText, opts = {}) {
    const mode = opts.mode === "shadow" || opts.mode === "global" ? opts.mode : "attr";
    const id = "s_" + hash32(String(cssText || "") + "|" + String(mode) + "|" + String(opts.name || ""));
    const attrPair = [ATTR, id];

    plugCall("onCreate", { id, mode });

    // Server-side: collect & return a shallow handle (no DOM)
    const IS_SERVER = !DOC || !DOC.createElement;
    if (IS_SERVER) {
        // attr mode rewrites to prefix at hydration time; for SSR we keep original
        if (!CRIT.ids.includes(id)) CRIT.ids.push(id);
        CRIT.css += (mode === "global" ? cssText : cssText) + "\n";
    }

    let record = null; // lazily created on first mount/update
    let currentCss = String(cssText || "");
    const mountedRoots = new WeakSet();

    function cx(...tokens) {
        let out = "";
        for (let i = 0; i < tokens.length; i++) {
            const v = tokens[i];
            if (!v) continue;
            out += (out ? " " : "") + String(v);
        }
        return out;
    }

    function toString() {
        return `${ATTR}="${id}"`;
    }

    function applyAttr(root) {
        if (!root) return;
        if (root.nodeType === 11) return; // fragment: ignore
        if (root.nodeType === 1) {
            const el = /** @type {Element} */ (root);
            if (mode === "attr") {
                // idempotent
                if (el.getAttribute(ATTR) !== id) el.setAttribute(ATTR, id);
            }
        }
    }

    async function doMount(root, mountOpts) {
        if (!DOC || !root) return;
        const pol = (getPolicyOnce && getPolicyOnce()) || { mode: "microtask", budgetMs: 7 };

        // shadow mode: upgrade to shadow root if supported; else fallback to attr
        let effectiveMode = mode;
        let attachTarget = root;
        if (mode === "shadow") {
            if (HAS_SHADOW && root.nodeType === 1) {
                const host = /** @type {Element} */ (root);
                // attach once
                let sr = host.shadowRoot;
                if (!sr) {
                    const open = mountOpts && mountOpts.shadow && mountOpts.shadow.open === true;
                    sr = host.attachShadow({ mode: open ? "open" : "closed" });
                }
                attachTarget = sr;
            } else {
                effectiveMode = "attr";
            }
        }

        // ensure (or rebuild) sheet
        if (!record || record.mode !== effectiveMode) {
            record = await ensureSheet(id, currentCss, effectiveMode, opts.nonce);
        }

        // adopt into a ShadowRoot when using constructables
        if (effectiveMode === "shadow" && attachTarget && attachTarget instanceof ShadowRoot) {
            if (HAS_ADOPT && record.sheet) {
                if (!attachTarget.adoptedStyleSheets.includes(record.sheet)) {
                    attachTarget.adoptedStyleSheets = attachTarget.adoptedStyleSheets.concat([record.sheet]);
                }
            } else if (record.el) {
                // clone a <style> into the shadow root to keep encapsulation
                const tag = DOC.createElement("style");
                if (opts.nonce) tag.setAttribute("nonce", String(opts.nonce));
                tag.textContent = record.css;
                attachTarget.appendChild(tag);
            }
        } else {
            // attr/global: attribute on host, sheet is already at document
            applyAttr(root);
        }

        // bookkeeping
        ensureMountedSet(root).add(id);
        mountedRoots.add(root);
        incRef(id);

        plugCall("onMount", api, root);
        return;
    }

    function doUnmount(root) {
        if (!DOC) return;
        if (root && mountedRoots.has(root)) {
            mountedRoots.delete(root);
            try {
                if (mode === "attr" && root.nodeType === 1) {
                    const el = /** @type {Element} */ (root);
                    if (el.getAttribute(ATTR) === id) el.removeAttribute(ATTR);
                }
            } catch {}
            const set = ensureMountedSet(root);
            set.delete(id);
            decRef(id);
            plugCall("onUnmount", api, root);
        }
    }

    async function doUpdate(nextCss) {
        currentCss = String(nextCss || "");
        const pol = (getPolicyOnce && getPolicyOnce()) || { mode: "microtask", budgetMs: 7 };
        // re-create/replace underlying sheet content non-blockingly
        const effectiveMode = mode;
        const prefix = `[${ATTR}="${id}"]`;
        deferEffects(async () => {
            // rewrite (attr) in slices; global/shadow pass-through
            const finalCss = effectiveMode === "attr" ? await rewriteCss(currentCss, prefix, { mode: pol.mode, budgetMs: pol.budgetMs | 0 || 7 }) : currentCss;

            if (!record) record = await ensureSheet(id, currentCss, effectiveMode, opts.nonce);
            record.css = finalCss;

            if (record.sheet) {
                try {
                    await record.sheet.replace(finalCss);
                } catch (e) {
                    plugCall("onError", e, { phase: "sheet.replace" });
                }
            } else if (record.el) {
                try {
                    record.el.textContent = finalCss;
                } catch {}
            }
            plugCall("onUpdate", api);
        });
    }

    const api = {
        id,
        mode,
        attr: attrPair,
        sheet: null,
        cx,
        mount(root, mountOpts) {
            deferEffects(() => {
                doMount(root, mountOpts);
            });
        },
        unmount(root) {
            deferEffects(() => {
                doUnmount(root);
            });
        },
        update(nextCss) {
            doUpdate(nextCss);
        },
        toString,
    };

    // NOTE: we expose the sheet lazily via getter to keep ref in sync
    Object.defineProperty(api, "sheet", {
        get() {
            const r = SHEETS.get(id);
            return (r && r.sheet) || null;
        },
    });

    return api;
}

// ──────────────────────────────────────────────────────────────────────────────
// SSR helpers
// ──────────────────────────────────────────────────────────────────────────────
export function collectCriticalCSS() {
    // This is deliberately tiny: we depend on the user calling styleScope() on the server.
    return { ids: Array.from(new Set(CRIT.ids)), css: String(CRIT.css || "") };
}
export function hydrateCriticalCSS(bundle) {
    if (!DOC || !bundle || !bundle.css) return;
    // De-dupe: if a sheet with the same id exists, skip
    const seen = new Set();
    (bundle.ids || []).forEach((id) => seen.add(String(id)));
    // one <style data-rn-critical> for simplicity (ordered early)
    const tag = DOC.createElement("style");
    tag.setAttribute("data-rn-critical", "true");
    tag.textContent = String(bundle.css || "");
    (DOC.head || DOC.documentElement).insertBefore(tag, (DOC.head && DOC.head.firstChild) || null);
}

// ──────────────────────────────────────────────────────────────────────────────
// Directive: r-scope (advanced-first; idempotent; safe)
// ──────────────────────────────────────────────────────────────────────────────
export async function installStyleScopeDirective() {
    try {
        const m = await import("../libs/directives.js");
        const pol = (typeof m.getDirectiveSchedulerPolicy === "function" && m.getDirectiveSchedulerPolicy()) || { mode: "microtask", budgetMs: 7 };

        const def = {
            name: "r-scope",
            // mark as advanced so it runs before base bindings (compileAll honors this order)
            advanced: true,
            scheduler: pol,
            mount(el, value /* StyleScope|string */, ctx) {
                let scope = value;
                if (!value || (typeof value !== "object" && typeof value !== "string")) return;
                if (typeof value === "string") scope = styleScope(value);
                try {
                    scope.mount(el);
                } catch (e) {
                    plugCall("onError", e, { phase: "directive.mount" });
                }
                // ensure attribute is present for declarative template usage too
                try {
                    el.setAttribute(scope.attr[0], scope.attr[1]);
                } catch {}
                return () => {
                    try {
                        scope.unmount(el);
                    } catch {}
                };
            },
        };

        if (typeof m.registerAdvancedDirective === "function") {
            m.registerAdvancedDirective("r-scope", def);
        } else if (typeof m.registerDirective === "function") {
            // fall back; most compilers check `advanced` flag
            m.registerDirective("r-scope", def);
        } else if (typeof G !== "undefined") {
            // last-resort: expose a global hook point if present
            G.RawNodeReactiveDirectives = G.RawNodeReactiveDirectives || new Map();
            G.RawNodeReactiveDirectives.set("r-scope", def);
        }
    } catch {
        /* isolate */
    }
}

// auto-install (best effort)
installStyleScopeDirective().catch(() => {});

```

8. plugins.js: resources/assets/js/reactive/component/plugins.js

```js
 /* eslint-env browser, node */
// resources/assets/js/reactive/component/plugins.js
// UPDATED: Full component plugin runtime with scheduler, capabilities, error isolation,
//          scoped usage, directive/binder bridges, SSR/hydration taps, and diagnostics.

"use strict";

// ───────────────────────────────────────────────────────────────────────────────
// Imports (kept minimal; zero deps; build‑free). We align with existing modules.
// These imports are used to build capability‑scoped ctx objects for plugins.
// ───────────────────────────────────────────────────────────────────────────────
// Reactive primitives (stable surface)
import { signal, computed, effect, memo, batch, onCleanup } from "../libs/reactivity.js"; // UPDATED
// DOM directives registry + scanner + policy
import {
  registerDirective,
  unregisterDirective,
  hasDirective,
  applyDirectivesTree,
  getDirectiveSchedulerPolicy,
} from "../libs/directives.js"; // UPDATED  :contentReference[oaicite:0]{index=0}  :contentReference[oaicite:1]{index=1}  :contentReference[oaicite:2]{index=2}
import { registerBinder } from "../libs/directives-on-bind.js"; // UPDATED  (matcher bridge)  :contentReference[oaicite:3]{index=3}
import { compileAll } from "../libs/compile-all.js"; // UPDATED  (re-scan helper)       :contentReference[oaicite:4]{index=4}
import { navigate as _nav, preload as _preload, createRouter as _createRouter } from "../router/router.js"; // light handles  :contentReference[oaicite:5]{index=5}

/**
 * @typedef {'microtask'|'raf'|'idle'} ScheduleMode
 * @typedef {'high'|'normal'|'low'} Priority
 * @typedef {() => void} Disposer
 *
 * @typedef {Object} ComponentPlugin
 * @property {string} name
 * @property {(ctx:PluginCtx) => void|Disposer=} setup         // once per app
 * @property {(inst:any, ctx:PluginCtx) => void|Disposer=} onCreate
 * @property {(inst:any, ctx:PluginCtx) => void|Disposer=} onMount
 * @property {(inst:any, ctx:PluginCtx) => void=} beforeUpdate
 * @property {(inst:any, ctx:PluginCtx) => void=} afterUpdate
 * @property {(inst:any, ctx:PluginCtx, error:any) => void=} onError
 * @property {(inst:any, ctx:PluginCtx) => void|Disposer=} onUnmount
 * @property {(meta:{name:string,hook:string,inst?:any,at:number}) => void=} onHookScheduled     // optional devtools tap
 * @property {(meta:{name:string,hook:string,inst?:any,at:number}) => void=} onHookStart         // optional devtools tap
 * @property {(meta:{name:string,hook:string,inst?:any,dt:number}) => void=} onHookEnd           // optional devtools tap
 * @property {number=} priority  // higher runs first
 * @property {string[]|undefined} capabilities // e.g. ['dom','router','ws','ssr']
 */

/**
 * @typedef {Object} PluginCtx
 * @property {any|null} app
 * @property {(fn:Function, opts?:{ lane?:ScheduleMode, priority?:Priority, tag?:string }) => void} schedule
 * @property {{ signal:typeof signal, computed:typeof computed, effect:typeof effect, memo:typeof memo, batch:typeof batch, onCleanup:typeof onCleanup }} signals
 * @property {undefined|{ registerDirective(name:string,factory:Function):Disposer, registerBinder(matcher:Function,binder:Function):Disposer, rebind(root:Element, ctx?:object):void, hasDirective(name:string):boolean }} dom
 * @property {undefined|{ navigate:(href:string,opts?:any)=>void, preload:(href:string)=>void, createRouter: typeof _createRouter }} router
 * @property {undefined|object} store
 * @property {undefined|object} cache
 * @property {undefined|object} ws
 * @property {undefined|object} ssr
 * @property {(msg?:any,...rest:any[])=>void} log
 * @property {(err:any,meta?:any)=>void} error
 */

// ───────────────────────────────────────────────────────────────────────────────
// Small env & timing helpers
// ───────────────────────────────────────────────────────────────────────────────
const G = typeof globalThis !== "undefined" ? globalThis : typeof window !== "undefined" ? window : {};
const HAS_PERF = !!(typeof performance !== "undefined" && performance && typeof performance.now === "function");
const now = () => (HAS_PERF ? performance.now() : Date.now());
const qMicro =
  typeof queueMicrotask === "function"
    ? queueMicrotask
    : (fn) =>
        Promise.resolve()
          .then(fn)
          .catch(() => {});
const rAF = typeof G.requestAnimationFrame === "function" ? G.requestAnimationFrame.bind(G) : (fn) => setTimeout(fn, 0);
const rIC = typeof G.requestIdleCallback === "function" ? G.requestIdleCallback.bind(G) : null;

// ───────────────────────────────────────────────────────────────────────────────
// UPDATED: Cooperative scheduler (lanes + time slicing; aligns with DOM policy)
// ───────────────────────────────────────────────────────────────────────────────
const Q = { high: [], normal: [], low: [] };
let scheduled = false;
/** @type {{ mode:ScheduleMode, sliceMs:number }} */
let SCHED = (() => {
  const pol = getDirectiveSchedulerPolicy && getDirectiveSchedulerPolicy(); // mirror DOM defaults  :contentReference[oaicite:6]{index=6}
  return { mode: (pol && pol.mode) || "microtask", sliceMs: (pol && (pol.budgetMs | 0)) || 7 };
})();

/** Schedule drain once in chosen lane */
function _tick(fn) {
  if (SCHED.mode === "raf") return rAF(() => fn());
  if (SCHED.mode === "idle" && rIC) return rIC(() => fn(), { timeout: Math.max(4, SCHED.sliceMs | 0) });
  qMicro(fn); // microtask
}

/** Drain within budget from high→normal→low */
function _drain(deadline) {
  scheduled = false;
  const endAt =
    deadline && typeof deadline.timeRemaining === "function"
      ? now() + Math.max(1, deadline.timeRemaining())
      : now() + (SCHED.sliceMs | 0);

  const laneOrder = ["high", "normal", "low"];
  outer: while (now() < endAt) {
    for (let l = 0; l < laneOrder.length; l++) {
      const lane = /** @type {'high'|'normal'|'low'} */ (laneOrder[l]);
      const q = Q[lane];
      if (q.length === 0) continue;
      const task = q.shift();
      try {
        task && task.fn();
      } catch (e) {
        _recordError(e, { hook: "schedule", plugin: task && task.plugin, tag: task && task.tag });
      }
      if (now() >= endAt) break outer;
    }
    // queues may be empty; done
    if (Q.high.length + Q.normal.length + Q.low.length === 0) break;
  }
  if (Q.high.length + Q.normal.length + Q.low.length > 0) _scheduleDrain();
}
function _scheduleDrain() {
  if (scheduled) return;
  scheduled = true;
  if (SCHED.mode === "raf") rAF(_drain);
  else if (SCHED.mode === "idle" && rIC) rIC(_drain, { timeout: Math.max(4, SCHED.sliceMs | 0) });
  else qMicro(_drain);
}

/**
 * Public: configure scheduler
 * @param {{ mode?:ScheduleMode, sliceMs?:number }} opts
 */
export function configurePluginScheduler(opts = {}) {
  if (opts.mode === "microtask" || opts.mode === "raf" || opts.mode === "idle") SCHED.mode = opts.mode;
  if (typeof opts.sliceMs === "number" && opts.sliceMs > 0) SCHED.sliceMs = opts.sliceMs | 0;
}

/** schedule helper exposed via ctx.schedule(...) */
function schedule(fn, opts) {
  const lane =
    opts && opts.lane
      ? opts.lane
      : SCHED.mode; // map schedule lane to current mode for yielding cadence
  const pr = (opts && opts.priority) || "normal";
  const bucket = pr === "high" ? Q.high : pr === "low" ? Q.low : Q.normal;
  bucket.push({ fn, plugin: (opts && opts.tag) || null, tag: (opts && opts.tag) || null });
  _scheduleDrain();
}

// ───────────────────────────────────────────────────────────────────────────────
// UPDATED: Plugin registry, scopes, diagnostics
// ───────────────────────────────────────────────────────────────────────────────
/** @type {Map<string, { name:string, plugin:ComponentPlugin, enabled:boolean, priority:number, caps:string[]|null, setupRan:boolean, setupDisposer:Disposer|null }>} */
const REG = new Map();
/** global scope at index 0; each scope is an ordered *list* of PluginMeta (extra to global) */
const SCOPES = [/** @type {Array<ReturnType<typeof _meta>>} */ ([])];

/** per-instance disposer buckets: WeakMap<instance, Map<pluginName, Disposer[]>> */
const INSTANCE_CLEANUPS = new WeakMap();

/** diagnostics (bounded) */
const DIAG = {
  errors: [],
  ring: 128,
  perf: new Map(), // name -> { calls:{[hook]:count}, time:{[hook]:totalMs}, max:{[hook]:max} }
};
function _recordError(err, meta) {
  const e = {
    ts: Date.now(),
    name: (meta && meta.plugin) || "unknown",
    hook: (meta && meta.hook) || "unknown",
    message: (err && err.message) || String(err),
    stack: err && (err.stack || null),
    meta: meta || null,
  };
  DIAG.errors.push(e);
  if (DIAG.errors.length > DIAG.ring) DIAG.errors.shift();
}
function _recordPerf(name, hook, dt) {
  let rec = DIAG.perf.get(name);
  if (!rec) {
    rec = { calls: Object.create(null), time: Object.create(null), max: Object.create(null) };
    DIAG.perf.set(name, rec);
  }
  rec.calls[hook] = (rec.calls[hook] | 0) + 1;
  rec.time[hook] = (rec.time[hook] | 0) + dt;
  rec.max[hook] = Math.max(rec.max[hook] | 0, dt);
}
function _meta(p) {
  return {
    name: String(p.name || `anon:${Math.random().toString(36).slice(2)}`),
    plugin: p,
    enabled: true,
    priority: typeof p.priority === "number" ? p.priority | 0 : 0,
    caps: Array.isArray(p.capabilities) ? p.capabilities.slice() : null,
    setupRan: false,
    setupDisposer: null,
  };
}
function _sortedEnabled(list) {
  const arr = list.filter((m) => m && m.enabled);
  arr.sort((a, b) => (b.priority | 0) - (a.priority | 0) || a.name.localeCompare(b.name));
  return arr;
}
function _allActiveInCurrentScope() {
  // union(global enabled from REG) + current scope extras
  const base = [];
  REG.forEach((m) => {
    if (m.enabled) base.push(m);
  });
  const scopeExtras = SCOPES[SCOPES.length - 1] || [];
  for (let i = 0; i < scopeExtras.length; i++) {
    const m = scopeExtras[i];
    if (m && m.enabled && !REG.has(m.name)) {
      // scoped ephemeral (not registered globally) – allow it
      base.push(m);
    } else if (m && m.enabled) {
      // ensure it's present once
      if (!base.some((x) => x.name === m.name)) base.push(REG.get(m.name));
    }
  }
  return _sortedEnabled(base);
}

/** Build minimal capability‑scoped ctx per plugin */
function _ctxFor(meta) {
  /** base logger/error sinks */
  const log = (...a) => {
    try {
      (G.console && console.log) ? console.log("[plugins]", ...a) : void 0;
    } catch {}
  };
  const error = (err, meta2) => _recordError(err, Object.assign({ plugin: meta.name }, meta2 || {}));

  /** signals are always safe to expose */
  const signalsApi = { signal, computed, effect, memo, batch, onCleanup };

  /** DOM capability (optional) – directive & binder registries + re-scan */
  const domApi =
    meta.caps && meta.caps.indexOf("dom") > -1
      ? {
          registerDirective(name, factory) {
            const un = registerDirective(name, factory); // returns disposer in DOM layer  :contentReference[oaicite:7]{index=7}
            return () => {
              try {
                un && un();
              } catch {}
              try {
                unregisterDirective(name);
              } catch {}
            };
          },
          registerBinder(matcher, binder) {
            if (typeof registerBinder !== "function") return () => {};
            // directives-on-bind API returns disposer (by convention)
            return registerBinder(matcher, binder); // UPDATED  :contentReference[oaicite:8]{index=8}
          },
          rebind(root, ctx = {}) {
            try {
              compileAll(root, ctx); // advanced then base compilers                     :contentReference[oaicite:9]{index=9}
              applyDirectivesTree(root, ctx);
            } catch (e) {
              error(e, { hook: "dom.rebind" });
            }
          },
          hasDirective,
        }
      : undefined;

  /** Router capability (optional) – tiny bridges (navigate/preload/createRouter) */
  const routerApi =
    meta.caps && meta.caps.indexOf("router") > -1
      ? {
          navigate: (href, opts) => {
            try {
              _nav(href, opts);
            } catch {}
          },
          preload: (href) => {
            try {
              _preload(href);
            } catch {}
          },
          createRouter: _createRouter,
        }
      : undefined;

  // Store/cache/ws/ssr left minimal by design (no heavy coupling; plugins may import their own).
  const storeApi = meta.caps && meta.caps.indexOf("store") > -1 ? {} : undefined;
  const cacheApi = meta.caps && meta.caps.indexOf("cache") > -1 ? {} : undefined;
  const wsApi = meta.caps && meta.caps.indexOf("ws") > -1 ? {} : undefined;
  const ssrApi = meta.caps && meta.caps.indexOf("ssr") > -1 ? {} : undefined;

  return Object.freeze({
    app: null, // an app ref can be installed by host via withPlugins(..., fn) in future
    schedule,
    signals: signalsApi,
    dom: domApi,
    router: routerApi,
    store: storeApi,
    cache: cacheApi,
    ws: wsApi,
    ssr: ssrApi,
    log,
    error,
  });
}

function _ensureSetup(meta) {
  if (meta.setupRan) return;
  meta.setupRan = true;
  if (typeof meta.plugin.setup === "function") {
    try {
      const d = meta.plugin.setup(_ctxFor(meta));
      meta.setupDisposer = typeof d === "function" ? d : null;
    } catch (e) {
      _recordError(e, { plugin: meta.name, hook: "setup" });
    }
  }
}

// ───────────────────────────────────────────────────────────────────────────────
// UPDATED: Public registration/enable/disable
// ───────────────────────────────────────────────────────────────────────────────
/**
 * Register or overwrite a plugin (idempotent). Enabled by default.
 * @param {ComponentPlugin} plugin
 */
export function register(plugin) {
  if (!plugin || typeof plugin !== "object") throw new Error("[plugins] register(plugin) requires an object");
  const name = String(plugin.name || "");
  if (!name) throw new Error("[plugins] plugin.name is required");
  const was = REG.get(name);
  if (was) {
    // overwrite definition but do not remove existing behavior; keep enabled flag
    was.plugin = plugin; // UPDATED
    was.priority = typeof plugin.priority === "number" ? plugin.priority | 0 : was.priority | 0; // UPDATED
    was.caps = Array.isArray(plugin.capabilities) ? plugin.capabilities.slice() : was.caps; // UPDATED
    return;
  }
  const m = _meta(plugin);
  REG.set(m.name, m);
  _ensureSetup(m);
}

/** Unregister by name; runs setup disposer if present. */
export function unregister(name) {
  const m = REG.get(String(name));
  if (!m) return;
  try {
    m.setupDisposer && m.setupDisposer();
  } catch {}
  REG.delete(String(name));
}

/** Enable a registered plugin (idempotent). */
export function enable(name) {
  const m = REG.get(String(name));
  if (!m) return;
  m.enabled = true;
  _ensureSetup(m);
}

/** Disable a registered plugin (idempotent). */
export function disable(name) {
  const m = REG.get(String(name));
  if (!m) return;
  m.enabled = false;
}

/**
 * use(pluginOrArray)
 * - Adds plugin(s) to the **current scope** (global by default).
 * - If the plugin is not yet registered, it is registered (enabled).
 * - Returns a disposer that removes them from the current scope.
 * @param {ComponentPlugin|ComponentPlugin[]} p
 * @returns {Disposer}
 */
export function use(p) {
  const list = Array.isArray(p) ? p : [p];
  const scope = SCOPES[SCOPES.length - 1];
  const added = [];
  for (let i = 0; i < list.length; i++) {
    const plug = list[i];
    if (!plug || typeof plug !== "object") continue;
    if (plug.name && !REG.has(plug.name)) register(plug);
    const meta = plug.name && REG.has(plug.name) ? REG.get(plug.name) : _meta(plug); // allow ephemeral
    _ensureSetup(meta);
    scope.push(meta);
    added.push(meta);
  }
  return () => {
    const s = SCOPES[SCOPES.length - 1];
    if (!s) return;
    for (let i = 0; i < added.length; i++) {
      const idx = s.indexOf(added[i]);
      if (idx > -1) s.splice(idx, 1);
    }
  };
}

/**
 * withPlugins(plugins, renderFn)
 * - Temporarily pushes a new scope (adds to global set) for subtree work.
 * - Always pops the scope.
 * @param {ComponentPlugin|ComponentPlugin[]} plugins
 * @param {() => any} renderFn
 */
export function withPlugins(plugins, renderFn) {
  const scope = [];
  SCOPES.push(scope);
  let un = null;
  try {
    un = use(plugins);
    return typeof renderFn === "function" ? renderFn() : undefined;
  } finally {
    try {
      un && un();
    } catch {}
    SCOPES.pop();
  }
}

/** Readonly view of installed plugins */
export function getInstalledPlugins() {
  const arr = [];
  REG.forEach((m) => {
    arr.push({ name: m.name, enabled: m.enabled, priority: m.priority, capabilities: m.caps ? m.caps.slice() : [] });
  });
  return Object.freeze(arr);
}

/** Diagnostics (bounded errors + basic perf counters) */
export function getPluginDiagnostics() {
  const plugins = [];
  REG.forEach((m) => {
    const p = DIAG.perf.get(m.name);
    plugins.push({
      name: m.name,
      enabled: m.enabled,
      priority: m.priority,
      calls: (p && p.calls) || {},
      timeMs: (p && p.time) || {},
      maxMs: (p && p.max) || {},
    });
  });
  return {
    scheduler: { mode: SCHED.mode, sliceMs: SCHED.sliceMs },
    plugins,
    errors: DIAG.errors.slice(),
  };
}

// ───────────────────────────────────────────────────────────────────────────────
// UPDATED: Hook dispatcher (sync, veto‑aware, error‑isolated + disposers)
// ───────────────────────────────────────────────────────────────────────────────
const KNOWN_HOOKS = new Set([
  "setup",
  "onCreate",
  "onMount",
  "beforeUpdate",
  "afterUpdate",
  "onError",
  "onUnmount",
  "onSSRRender",
  "onHydrateStart",
  "onHydrateEnd",
  "onHookScheduled",
  "onHookStart",
  "onHookEnd",
]);

function _callOne(meta, name, args, instForCleanups) {
  const fn = meta && meta.plugin && typeof meta.plugin[name] === "function" ? meta.plugin[name] : null;
  if (!fn) return true;
  // Devtools/profiler taps: notify on schedule/start/end
  try {
    typeof meta.plugin.onHookScheduled === "function" &&
      meta.plugin.onHookScheduled({ name: meta.name, hook: name, inst: instForCleanups, at: now() });
  } catch {}
  const t0 = now();
  let ret = undefined;
  try {
    // Always append capability‑scoped ctx as last arg (back‑compat safe).
    ret = fn.apply(meta.plugin, args.concat(_ctxFor(meta)));
  } catch (e) {
    _recordError(e, { plugin: meta.name, hook: name });
    try {
      typeof meta.plugin.onError === "function" && meta.plugin.onError(instForCleanups, _ctxFor(meta), e);
    } catch {}
  } finally {
    const dt = Math.max(0, now() - t0);
    _recordPerf(meta.name, name, dt);
    try {
      typeof meta.plugin.onHookStart === "function" &&
        meta.plugin.onHookStart({ name: meta.name, hook: name, inst: instForCleanups, at: t0 });
    } catch {}
    try {
      typeof meta.plugin.onHookEnd === "function" &&
        meta.plugin.onHookEnd({ name: meta.name, hook: name, inst: instForCleanups, dt });
    } catch {}
  }
  // collect disposers for instance
  if (typeof ret === "function" && instForCleanups) {
    let byPlugin = INSTANCE_CLEANUPS.get(instForCleanups);
    if (!byPlugin) {
      byPlugin = new Map();
      INSTANCE_CLEANUPS.set(instForCleanups, byPlugin);
    }
    const arr = byPlugin.get(meta.name) || [];
    arr.push(ret);
    byPlugin.set(meta.name, arr);
  }
  if (ret === false) return false;
  return true;
}

/**
 * INTERNAL (also used by legacy shim): call a hook across active plugins.
 * Returns false if any plugin vetoed (returned false).
 * All hooks are executed sync and error‑isolated.
 */
function dispatchHook(name, inst, ...rest) {
  const list = _allActiveInCurrentScope();
  let ok = true;
  for (let i = 0; i < list.length; i++) {
    const meta = list[i];
    if (!meta || !meta.enabled) continue;
    ok = _callOne(meta, name, [inst].concat(rest), inst);
    if (ok === false) break; // veto
  }
  // Auto‑run collected disposers on onUnmount (once)
  if (name === "onUnmount" && inst) {
    const byPlugin = INSTANCE_CLEANUPS.get(inst);
    if (byPlugin) {
      byPlugin.forEach((arr) => {
        for (let i = 0; i < arr.length; i++) {
          try {
            arr[i]();
          } catch {}
        }
      });
      INSTANCE_CLEANUPS.delete(inst);
    }
  }
  return ok;
}

// ───────────────────────────────────────────────────────────────────────────────
// Back‑compat shims (do NOT remove existing behavior)
// ───────────────────────────────────────────────────────────────────────────────
/** Legacy global array → replaced by scoped registry but preserved for API compat. */
// UPDATED: keep function but delegate into new `use()`
const _legacyUsed = new Set();

/** @deprecated */
export function useComponentPlugin(p) {
  if (!p || typeof p !== "object") return () => {};
  try {
    if (p.name && !REG.has(p.name)) register(p);
    const un = use(p);
    _legacyUsed.add(p);
    return () => {
      try {
        un && un();
      } catch {}
      _legacyUsed.delete(p);
    };
  } catch {
    return () => {};
  }
}

/** @deprecated — sync, veto‑aware, keeps old signature. */
export function _callPlugins(name, ...args) {
  // If called for unmount, the first arg is likely the component/inst → pass through.
  // We always append ctx as the last argument (safe for existing handlers).
  return dispatchHook(name, ...args);
}

// ───────────────────────────────────────────────────────────────────────────────
// UMD/IIFE attach (non‑enumerable): RawNodeReactive.ComponentPlugins = { … }
// ───────────────────────────────────────────────────────────────────────────────
(function umd(g) {
  if (!g) return;

  const api = {
    register,
    unregister,
    enable,
    disable,
    use,
    configurePluginScheduler,
    withPlugins,
    getInstalledPlugins,
    getPluginDiagnostics,
    // legacy
    useComponentPlugin,
    _callPlugins,
  };

  if (typeof define === "function" && define.amd) {
    define(() => api);
  } else {
    const root = (g.RawNodeReactive = g.RawNodeReactive || {});
    Object.defineProperty(root, "ComponentPlugins", {
      value: api,
      enumerable: false,
      configurable: true,
    });
  }
})(typeof globalThis !== "undefined" ? globalThis : typeof window !== "undefined" ? window : this);

/*───────────────────────────────────────────────────────────────────────────────
  Examples (copy‑paste ready)
───────────────────────────────────────────────────────────────────────────────*/

/**
 * LoggerPlugin — records lifecycle to console.
 * Usage:
 *   register(LoggerPlugin); // global
 *   // or withPlugins([LoggerPlugin], () => mount(...))
 */
export const LoggerPlugin = {
  name: "logger",
  priority: 0,
  setup(ctx) { ctx.log("[logger] setup"); },
  onCreate(inst, ctx) { ctx.log("[logger] onCreate", inst); },
  onMount(inst, ctx) { ctx.log("[logger] onMount", inst); },
  beforeUpdate(inst, ctx) { ctx.log("[logger] beforeUpdate", inst); },
  afterUpdate(inst, ctx) { ctx.log("[logger] afterUpdate", inst); },
  onUnmount(inst, ctx) { ctx.log("[logger] onUnmount", inst); },
};

/**
 * TimeSlicePlugin — yields after N ms; shows how to offload work via ctx.schedule.
 */
export const TimeSlicePlugin = {
  name: "timeslice",
  capabilities: [],
  setup(ctx) { ctx.log("[timeslice] setup"); },
  onMount(inst, ctx) {
    let i = 0;
    const work = () => {
      // do small chunk
      for (let k = 0; k < 1000; k++) i += k;
      if (i < 5e5) ctx.schedule(work, { lane: "raf", priority: "low", tag: "timeslice" });
    };
    ctx.schedule(work, { lane: "raf", priority: "low", tag: "timeslice:init" });
  },
};

/**
 * DirectivePlugin — adds r-hotkey directive and a binder.
 */
export const DirectivePlugin = {
  name: "dom.hotkey",
  capabilities: ["dom"],
  setup(ctx) {
    const unDir = ctx.dom.registerDirective("hotkey", ({ effect }) => ({
      mount(el, value) {
        const key = String(value || "Enter");
        const on = (e) => (e.key === key ? el.click() : 0);
        el.addEventListener("keydown", on);
        return () => el.removeEventListener("keydown", on);
      },
    }));
    const unBind = ctx.dom.registerBinder(
      // matcher: attribute name starts with data-hot-
      (attr) => /^data-hot-/.test(attr.name),
      (node, attr) => {
        // trivial binder example
        node.setAttribute(attr.name, attr.value || "");
      }
    );
    return () => {
      unBind && unBind();
      unDir && unDir();
    };
  },
};

/**
 * PresencePlugin — ws presence signals + offline queue (surface kept minimal).
 */
export const PresencePlugin = {
  name: "presence",
  capabilities: ["ws"],
  onCreate(inst, ctx) {
    // Pseudo‑code; in real apps, import your ws client and wire signals.
    const online = ctx.signals.signal(navigator.onLine);
    const on = () => online.set(true);
    const off = () => online.set(false);
    try {
      addEventListener("online", on);
      addEventListener("offline", off);
    } catch {}
    return () => {
      try {
        removeEventListener("online", on);
        removeEventListener("offline", off);
      } catch {}
    };
  },
};

/**
 * SSRHeadPlugin — collects head tags during SSR (capability 'ssr').
 */
export const SSRHeadPlugin = {
  name: "ssr.head",
  capabilities: ["ssr"],
  setup(ctx) {
    const tags = [];
    // The SSR renderer can call _callPlugins('onSSRRender', app, html)
    this.onSSRRender = (inst, ctx2, html) => {
      // very simple: collect <title>...</title>
      const m = /<title>(.*?)<\/title>/i.exec(String(html || ""));
      if (m) tags.push({ tag: "title", text: m[1] });
    };
    this.get = () => tags.slice();
  },
};



/*───────────────────────────────────────────────────────────────────────────────
  END
───────────────────────────────────────────────────────────────────────────────*/

```



9. defer-dom.js: resources/assets/js/reactive/component/defer-dom.js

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

1. resources/assets/js/reactive/libs/liveDomAdapter.js
2. resources/assets/js/reactive/libs/compile-all.js
3. resources/assets/js/reactive/libs/directives.js
4. resources/assets/js/reactive/libs/directives-on-bind.js
5. resources/assets/js/reactive/libs/bindings.js
6. resources/assets/js/reactive/libs/effect-shim.js
7. resources/assets/js/reactive/component/styleScope.js
8. resources/assets/js/reactive/component/plugins.js
9. resources/assets/js/reactive/libs/defer-dom.js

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


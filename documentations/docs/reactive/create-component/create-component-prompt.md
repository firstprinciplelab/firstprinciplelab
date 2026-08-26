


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
  `resources/assets/js/reactive/component/createComponent.js`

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

**Module name:** `Rawnode Reactive Create Component`
**Module path:** `resources/assets/js/reactive/component/createComponent.js`
**Source code:** (provided below)

```js
// resources/assets/js/reactive/component/createComponent.js

/* eslint-env browser, node */
/* ──────────────────────────────────────────────────────────────────────────────
 * rawnode-reactive – createComponent()
 * Build-free, zero-dep, fine-grained, non-blocking component factory.
 *
 * Compatibility:
 *  - Keeps legacy `component(name, setupOrRender, options?)` shim.
 *  - Does not remove behavior; everything here is additive & opt-in.
 *
 * Security/accessibility defaults:
 *  - Escapes by default (string templates only become DOM when user constructs
 *    nodes themselves; advanced HTML opt-ins live in directives).
 *
 * SSR/Hydration:
 *  - Safe hydration path that *attaches* effects & listeners without clobbering
 *    existing DOM (via the Live DOM adapter + compileAll bridge).
 * ───────────────────────────────────────────────────────────────────────────── */

"use strict";

// ───────────────────────────────────────────────────────────────────────────────
// Imports (kept minimal; zero deps; build-free)
// ───────────────────────────────────────────────────────────────────────────────
import { signal, computed, effect, memo, batch, onCleanup, deferEffects } from "../libs/effect-shim.js"; // cooperative scheduler + integration hooks. :contentReference[oaicite:3]{index=3}

import { createLiveDomAdapter } from "../libs/liveDomAdapter.js"; // hydration + morph bridge (non-blocking). :contentReference[oaicite:4]{index=4}
import { compileAll } from "../libs/compile-all.js"; // advanced-first, then registry. :contentReference[oaicite:5]{index=5}
import { getDirectiveSchedulerPolicy } from "../libs/directives.js"; // default scheduler policy. :contentReference[oaicite:6]{index=6}
import { _callPlugins } from "./plugins.js"; // scoped plugin bus; veto-aware. :contentReference[oaicite:7]{index=7}
import { styleScope as makeStyleScope } from "./styleScope.js"; // non-blocking scoped CSS. :contentReference[oaicite:8]{index=8}

const G = typeof globalThis !== "undefined" ? globalThis : typeof window !== "undefined" ? window : typeof global !== "undefined" ? global : {};
const HAS_DOC = typeof document !== "undefined" && !!document;

// ───────────────────────────────────────────────────────────────────────────────
// Types (JSDoc)
// ───────────────────────────────────────────────────────────────────────────────
/**
 * @typedef {'microtask'|'raf'|'idle'} ScheduleMode
 * @typedef {{ mode?:ScheduleMode, sliceMs?:number }} SchedulerOpts
 * @typedef {Object} ComponentDefinition
 * @property {string} name
 * @property {function(ComponentContext): (Node|DocumentFragment|HTMLElement|string|Promise<Node|DocumentFragment|HTMLElement|string>)} template
 * @property {(ctx:ComponentContext)=>({ state?:any, methods?:any, provide?:Record<string,any> }|void)=} setup
 * @property {string[]|Record<string,{default?:any,validate?:(v:any)=>boolean>=} } [props]
 * @property {string[]} [slots]
 * @property {string|(()=>string)} [style]                         // scoped (attr) by default
 * @property {boolean|Record<string,any>} [directives]             // pass-through to compile layer
 * @property {{ mode?:ScheduleMode, sliceMs?:number }} [scheduler] // per-component scheduler hint
 * @property {Array<any>} [plugins]                                // optional plugin instances (scoped)
 */

/**
 * @typedef {Object} ComponentContext
 * @property {string} name
 * @property {string} uid
 * @property {Element|null} el
 * @property {(():boolean)&{set(next:boolean):void}} isMounted
 * @property {Readonly<Record<string,any>>} props
 * @property {Record<string, () => Node[]>} slots
 * @property {(key:string, value:any)=>void} provide
 * @property {(key:string, fallback?:any)=>any} inject
 * @property {typeof signal} signal
 * @property {typeof computed} computed
 * @property {typeof effect} effect
 * @property {typeof memo} memo
 * @property {typeof batch} batch
 * @property {typeof onCleanup} onCleanup
 * @property {(fn:(err:any)=>void)=>void} onError
 * @property {(fn:()=>void)=>void} onMount
 * @property {(fn:()=>void)=>void} onUnmount
 * @property {(fn:()=>void)=>void} onBeforeUpdate
 * @property {(fn:()=>void)=>void} onUpdate
 * @property {{ setPolicy:(opts:SchedulerOpts)=>void, nextTick:(fn:Function)=>void, postMeasure:(fn:Function)=>void }} schedule
 */

// ───────────────────────────────────────────────────────────────────────────────
// Small utilities (no allocations on hot paths)
// ───────────────────────────────────────────────────────────────────────────────
const qMicro =
    typeof queueMicrotask === "function"
        ? queueMicrotask
        : (fn) =>
              Promise.resolve()
                  .then(fn)
                  .catch(() => {});

let _uidCounter = 0;
function newUid() {
    _uidCounter++;
    return "c_" + _uidCounter.toString(36);
}

// NOTE:
// Keep this module import-safe on Node/SSR:
// - Avoid top-level awaits / mount-time placeholders.
// - Live DOM adapter work happens inside mount() paths guarded by HAS_DOC.

/** Micro scheduler for ctx.schedule (policy inherits from directives). */
function buildScheduler(policy) {
    let mode = (policy && policy.mode) || "microtask";
    let sliceMs = (policy && policy.budgetMs | 0) || 7; // keep in sync with directives' default. :contentReference[oaicite:9]{index=9}

    function nextTick(fn) {
        if (typeof fn !== "function") return;
        if (mode === "raf" && typeof G.requestAnimationFrame === "function") {
            G.requestAnimationFrame(() => fn());
        } else if (mode === "idle" && typeof G.requestIdleCallback === "function") {
            G.requestIdleCallback(() => fn(), { timeout: Math.max(4, sliceMs) });
        } else {
            qMicro(fn);
        }
    }

    // Run after layout/paint; uses double-rAF when available.
    function postMeasure(fn) {
        if (typeof fn !== "function") return;
        if (typeof G.requestAnimationFrame === "function") {
            G.requestAnimationFrame(() => G.requestAnimationFrame(() => fn()));
        } else {
            setTimeout(() => setTimeout(() => fn(), 0), 0);
        }
    }

    function setPolicy(next = {}) {
        if (next && next.mode) mode = String(next.mode);
        if (next && typeof next.sliceMs === "number") sliceMs = next.sliceMs | 0;
    }

    return { setPolicy, nextTick, postMeasure };
}

/** Normalize slots: { name: () => Node[] } */
function normalizeSlots(slots) {
    const out = Object.create(null);
    if (!slots) return out;
    for (const k in slots) {
        const v = slots[k];
        out[k] = typeof v === "function" ? v : () => (Array.isArray(v) ? v : [v]);
    }
    return out;
}

/** Defensive function runner; sends errors to onError + plugins. */
function safe(fn, onError, label) {
    if (typeof fn !== "function") return;
    try {
        return fn();
    } catch (e) {
        try {
            onError && onError(e);
        } catch {}
        try {
            _callPlugins("onError", null, e);
        } catch {} // scoped plugins may ignore. :contentReference[oaicite:10]{index=10}
    }
    return undefined;
}

/** Resolve props with defaults + validators. No allocations on fast path. */
function resolveProps(def, incoming) {
    const src = incoming || {};
    const out = {};
    if (Array.isArray(def)) {
        for (let i = 0; i < def.length; i++) {
            const k = def[i];
            out[k] = Object.prototype.hasOwnProperty.call(src, k) ? src[k] : undefined;
        }
        return out;
    }
    const spec = def || {};
    for (const k in spec) {
        const rule = spec[k] || {};
        const has = Object.prototype.hasOwnProperty.call(src, k);
        const v = has ? src[k] : rule.default;
        if (typeof rule.validate === "function" && has) {
            try {
                if (rule.validate(v) !== true) {
                    // dev hint; non-fatal
                    try {
                        console.warn(`[createComponent] invalid prop "${k}" in "${(spec && spec.name) || ""}"`);
                    } catch {}
                }
            } catch {}
        }
        out[k] = v;
    }
    // include any extra keys (loose mode)
    for (const k in src) {
        if (!Object.prototype.hasOwnProperty.call(out, k)) out[k] = src[k];
    }
    return out;
}

/** Minimal slot filler: replaces <slot name="..."> with provided nodes (once). */
function fillSlots(root, slotsMap) {
    if (!root || !slotsMap) return;
    const slots = [];
    if (root.nodeType === 1 && /** @type {Element} */ (root).matches && /** @type {Element} */ (root).matches("slot")) {
        slots.push(/** @type {Element} */ (root));
    }
    if (root.querySelectorAll) {
        const all = /** @type {Element} */ (root).querySelectorAll("slot");
        for (let i = 0; i < all.length; i++) slots.push(all[i]);
    }
    for (let i = 0; i < slots.length; i++) {
        const s = slots[i];
        const name = s.getAttribute("name") || "default";
        const getNodes = slotsMap[name];
        if (typeof getNodes === "function") {
            const nodes = getNodes() || [];
            for (let j = 0; j < nodes.length; j++) {
                try {
                    s.parentNode && s.parentNode.insertBefore(nodes[j], s);
                } catch {}
            }
            try {
                s.parentNode && s.parentNode.removeChild(s);
            } catch {}
        }
    }
}

// ───────────────────────────────────────────────────────────────────────────────
// Public API
// ───────────────────────────────────────────────────────────────────────────────

/**
 * Create a RawNode Reactive component. Lightweight, build-free, non-blocking.
 * @param {ComponentDefinition} definition
 */
export function createComponent(definition) {
    if (!definition || typeof definition !== "object") throw new TypeError("[createComponent] definition object is required");
    if (typeof definition.template !== "function") throw new TypeError(`[createComponent] "${definition.name || "Component"}" requires a template(ctx)`);
    const NAME = String(definition.name || "Component");

    // Let plugins veto or decorate creation (factory-level tap).
    try {
        _callPlugins("onBeforeCreate", definition);
    } catch {} // optional hook; ignored by default. :contentReference[oaicite:11]{index=11}

    // Pre-compute scheduler policy (inherits from directives by default).
    const basePolicy = getDirectiveSchedulerPolicy() || { mode: "microtask", budgetMs: 7 }; // matches directives layer. :contentReference[oaicite:12]{index=12}
    const schedule = buildScheduler(Object.assign({}, basePolicy, definition.scheduler || {}));

    // Style scope handle (created lazily on first mount to keep factory cheap).
    let scopeFactory = null;

    /**
     * Component instance handle (returned by mount()).
     * We keep the surface small + stable and avoid capturing per-call closures in hot paths.
     */
    function makeInstance(target, rawProps, userChildren, runtime = {}) {
        if (HAS_DOC === false) throw new Error("[createComponent] mount() requires a DOM");

        /** @type {Element|DocumentFragment|null} */
        let root = null;
        /** @type {Element|null} */
        let el = null;

        const uid = newUid();
        const mounted = signal(false);
        const propsSig = signal(resolveProps(definition.props, rawProps));
        const slots = normalizeSlots(userChildren);
        const provideBag = Object.create((runtime.parentCtx && runtime.parentCtx.__bag) || null);

        const life = { onMount: [], onUnmount: [], onBeforeUpdate: [], onUpdate: [], onError: [] };

        // SSR/Hydration: allow the wrapper (web components / routers) to pass
        // an initial state bag that can be merged into ctx.state.
        // This is intentionally shallow (objects remain user-owned).
        const ssr = runtime && typeof runtime === "object" && runtime.ssr && typeof runtime.ssr === "object" ? runtime.ssr : null;
        const initialState = ssr && ssr.state && typeof ssr.state === "object" ? ssr.state : runtime && runtime.initialState && typeof runtime.initialState === "object" ? runtime.initialState : null;

        // --- ctx (stable shape; getters avoid reallocation) -----------------------
        /** @type {ComponentContext} */
        const ctx = {
            name: NAME,
            uid,
            el: null,
            isMounted: mounted,
            // ---- NEW: keep these always defined so templates never see `undefined`
            state: initialState && typeof initialState === "object" ? initialState : Object.create(null),
            methods: Object.create(null),
            get props() {
                return propsSig();
            },
            slots,

            provide(key, value) {
                provideBag[key] = value;
            },
            inject(key, fallback) {
                return Object.prototype.hasOwnProperty.call(provideBag, key)
                    ? provideBag[key]
                    : (provideBag[key] = provideBag[key] !== undefined ? provideBag[key] : runtime.parentCtx && runtime.parentCtx.inject ? runtime.parentCtx.inject(key, fallback) : fallback);
            },

            signal,
            computed,
            effect,
            memo,
            batch,
            onCleanup,
            onError(fn) {
                if (typeof fn === "function") life.onError.push(fn);
            },
            onMount(fn) {
                if (typeof fn === "function") life.onMount.push(fn);
            },
            onUnmount(fn) {
                if (typeof fn === "function") life.onUnmount.push(fn);
            },
            onBeforeUpdate(fn) {
                if (typeof fn === "function") life.onBeforeUpdate.push(fn);
            },
            onUpdate(fn) {
                if (typeof fn === "function") life.onUpdate.push(fn);
            },

            schedule,
        };
        // internal bag (for child propagation / SSR hydration)
        Object.defineProperty(ctx, "__bag", { value: provideBag });

        // instance record
        const inst = {
            uid,
            name: NAME,
            get el() {
                return el;
            },
            get ctx() {
                return ctx;
            },

            update(nextProps) {
                const prev = propsSig();
                const next = resolveProps(definition.props, nextProps || {});
                // Call beforeUpdate hooks *synchronously* (veto via plugins allowed).
                runPlugins("onBeforeUpdate", inst, ctx);
                safeList(life.onBeforeUpdate);
                propsSig.set(next);
                // Userland can read ctx.props in effects/handlers (fine-grained via signals core).
                safeList(life.onUpdate);
                runPlugins("onUpdated", inst, ctx); // extra tap for parity with router/store.
            },

            unmount() {
                // idempotent
                if (mounted() === false) return;
                runPlugins("onBeforeUnmount", inst, ctx);
                // style scope detach (coalesced)
                try {
                    if (scopeFactory && el) scopeFactory.unmount(el);
                } catch {}
                // unbind directives + event handlers
                try {
                    unbindAll && unbindAll();
                } catch {}
                // tell the adapter to dispose any per-node disposer buckets if needed
                // (compileAll already does this; adapter path is for morph/hydrate flows).
                // no-op guard.

                safeList(life.onUnmount);
                mounted.set(false);
                runPlugins("onUnmounted", inst, ctx);
            },
        };

        // Register instance with plugins.
        runPlugins("onCreate", inst, ctx);

        // --- NEW: run setup() BEFORE template(), so html`` can read ctx.state/methods
        if (typeof definition.setup === "function") {
            try {
                const bag = definition.setup(ctx) || {};
                if (bag && bag.provide && typeof bag.provide === "object") {
                    for (const k in bag.provide) ctx.provide(k, bag.provide[k]);
                }
                if (bag && bag.methods && typeof bag.methods === "object") {
                    // expose as ctx.methods and also flatten onto ctx for r-on:click=dec
                    ctx.methods = bag.methods;
                    for (const k in bag.methods) if (!(k in ctx)) ctx[k] = bag.methods[k];
                }
                if (bag && bag.state && typeof bag.state === "object") {
                    // Merge into existing state (keeps SSR-provided initial state)
                    // while still allowing setup() to extend/override.
                    if (ctx.state && typeof ctx.state === "object") Object.assign(ctx.state, bag.state);
                    else ctx.state = bag.state;
                }
                if (typeof bag.onCleanup === "function") {
                    onCleanup(bag.onCleanup);
                }
            } catch (e) {
                bubbleError(e);
            }
        }

        // 1) Materialize template (now safe: ctx.state/ctx.methods populated)
        let templateOut = definition.template(ctx);
        // NOTE: Users may return a Promise for lazy templates; attach non-blocking.
        // We avoid blocking the event loop by deferring heavy DOM insert + compile. :contentReference[oaicite:13]{index=13}
        const doAttach = (nodeOrStr) => {
            if (nodeOrStr == null) {
                root = document.createDocumentFragment();
            } else if (typeof nodeOrStr === "string") {
                // Safe-by-default: treat strings as text (no HTML parsing).
                root = document.createTextNode(String(nodeOrStr));
            } else {
                root = /** @type {Node} */ (nodeOrStr);
            }

            // Resolve root element for scoping + binding
            el = root && root.nodeType === 1 ? /** @type {Element} */ (root) : root && root.nodeType === 11 ? /** @type {DocumentFragment} */ (root) : target && target.nodeType === 1 ? /** @type {Element} */ (target) : null;
            ctx.el = el && el.nodeType === 1 ? /** @type {Element} */ (el) : target && target.nodeType === 1 ? /** @type {Element} */ (target) : null;

            // 2) Insert/morph/hydrate
            const policy = getDirectiveSchedulerPolicy() || { mode: "microtask", budgetMs: 7 }; // aligns with directives scheduler. :contentReference[oaicite:14]{index=14}
            const adapter = createLiveDomAdapter(); // provides hydrate + morph + rebind. :contentReference[oaicite:15]{index=15}

            // Style scope: lazily create and mount (idempotent per-instance).
            if (definition.style && el && el.nodeType === 1) {
                const css = typeof definition.style === "function" ? String(definition.style()) : String(definition.style);
                scopeFactory = makeStyleScope(css, { mode: "attr", name: NAME });
                // scope mount is effect-coalesced and non-blocking internally. :contentReference[oaicite:16]{index=16}
                try {
                    scopeFactory.mount(/** @type {Element} */ (ctx.el));
                } catch {}
            }

            // Fill <slot> nodes before binding directives (so r-* can see final subtree).
            try {
                fillSlots(root, slots);
            } catch {}

            // Choose attach mode
            const HYDRATE = runtime && runtime.hydrate === true;
            const CHILDREN_ONLY = runtime && runtime.childrenOnly === true;

            // Perform DOM attach in a coalesced wave; directive binding occurs after.
            deferEffects(async () => {
                try {
                    if (HYDRATE === true && target && target.nodeType === 1) {
                        // attach listeners/effects to the existing DOM only. :contentReference[oaicite:17]{index=17}
                        await adapter.hydrate(/** @type {Element} */ (target), ctx, { schedule: policy.mode });
                        runPlugins("onAfterHydrate", inst, ctx);
                    } else {
                        // Mount: replace/append into target without long tasks.
                        if (target && (target.nodeType === 1 || target.nodeType === 11)) {
                            if (CHILDREN_ONLY === true && target.nodeType === 1 && root && root.nodeType) {
                                // children-only replace to preserve attrs on target.
                                await adapter.morph(/** @type {Element} */ (target), /** @type {Node} */ (root), { morph: { childrenOnly: true }, schedule: policy.mode });
                            } else {
                                // Default: replace children of target with root subtree.
                                if (root && root.nodeType === 11) {
                                    // fragment: append its children
                                    target.textContent = "";
                                    target.appendChild(root);
                                } else if (root && root.nodeType) {
                                    target.textContent = "";
                                    target.appendChild(root);
                                }
                            }
                        }
                        runPlugins("onAfterMountDom", inst, ctx);
                    }

                    // After mount/hydrate, (re)bind directives across the root in small slices. :contentReference[oaicite:18]{index=18}
                    if (ctx.el) {
                        unbindAll = compileAll(/** @type {Element} */ (ctx.el), ctx);
                    } else if (target && target.nodeType === 1) {
                        unbindAll = compileAll(/** @type {Element} */ (target), ctx);
                    }

                    // mark mounted + fire lifecycles
                    mounted.set(true);
                    safeList(life.onMount);
                    runPlugins("onMounted", inst, ctx);
                } catch (e) {
                    bubbleError(e);
                }
            });
        };

        let unbindAll = null;

        function bubbleError(err) {
            // local handlers
            for (let i = 0; i < life.onError.length; i++) {
                try {
                    life.onError[i](err);
                } catch {}
            }
            try {
                _callPlugins("onError", inst, ctx, err);
            } catch {} // plugin-level error tap. :contentReference[oaicite:19]{index=19}
            try {
                console.error(`[${NAME}]`, err);
            } catch {}
        }

        function runPlugins(name, a, b) {
            try {
                _callPlugins(name, a, b);
            } catch {}
        }
        function safeList(list) {
            for (let i = 0; i < list.length; i++) {
                try {
                    list[i]();
                } catch (e) {
                    bubbleError(e);
                }
            }
        }

        // Resolve & attach (string/Node/Fragment or Promise thereof)
        if (templateOut && typeof templateOut.then === "function") {
            templateOut.then(doAttach).catch(bubbleError);
        } else {
            doAttach(templateOut);
        }

        return inst;
    } // makeInstance()

    // The factory surface (stable, minimal)
    return {
        /**
         * Mount into a DOM node or DocumentFragment.
         * @param {Element|DocumentFragment} target
         * @param {Record<string,any>=} props
         * @param {Record<string,()=>Node[]>=} children
         * @param {{ parentCtx?:ComponentContext, hydrate?:boolean, childrenOnly?:boolean }=} runtime
         * @returns {{ update:(next?:Record<string,any>)=>void, unmount:()=>void, readonly el:Element|null, readonly ctx:ComponentContext }}
         */
        mount(target, props, children, runtime) {
            return makeInstance(target, props, children, runtime || {});
        },
        // sugar so this factory is callable and returns the initial view (legacy-compatible)
        __call__(props = {}, children = {}) {
            return definition.template(makeFakeCtx(NAME, props, children, schedule));
        },

        // Expose for tooling/dev
        get name() {
            return NAME;
        },
    };
}

/**
 * Create a RawNode Reactive component. Lightweight, build-free, non-blocking.
 * @param {ComponentDefinition} definition
 */
export function createApp(definition) {
    if (!definition || typeof definition !== "object") throw new TypeError("[createComponent] definition object is required");
    if (typeof definition.template !== "function") throw new TypeError(`[createComponent] "${definition.name || "Component"}" requires a template(ctx)`);
    const NAME = String(definition.name || "Component");

    // Let plugins veto or decorate creation (factory-level tap).
    try {
        _callPlugins("onBeforeCreate", definition);
    } catch {} // optional hook; ignored by default. :contentReference[oaicite:11]{index=11}

    // Pre-compute scheduler policy (inherits from directives by default).
    const basePolicy = getDirectiveSchedulerPolicy() || { mode: "microtask", budgetMs: 7 }; // matches directives layer. :contentReference[oaicite:12]{index=12}
    const schedule = buildScheduler(Object.assign({}, basePolicy, definition.scheduler || {}));

    // Style scope handle (created lazily on first mount to keep factory cheap).
    let scopeFactory = null;

    /**
     * Component instance handle (returned by mount()).
     * We keep the surface small + stable and avoid capturing per-call closures in hot paths.
     */
    function makeInstance(target, rawProps, userChildren, runtime = {}) {
        if (HAS_DOC === false) throw new Error("[createComponent] mount() requires a DOM");

        /** @type {Element|DocumentFragment|null} */
        let root = null;
        /** @type {Element|null} */
        let el = null;

        const uid = newUid();
        const mounted = signal(false);
        const propsSig = signal(resolveProps(definition.props, rawProps));
        const slots = normalizeSlots(userChildren);
        const provideBag = Object.create((runtime.parentCtx && runtime.parentCtx.__bag) || null);

        const life = { onMount: [], onUnmount: [], onBeforeUpdate: [], onUpdate: [], onError: [] };

        // SSR/Hydration: allow the wrapper (web components / routers) to pass
        // an initial state bag that can be merged into ctx.state.
        // This is intentionally shallow (objects remain user-owned).
        const ssr = runtime && typeof runtime === "object" && runtime.ssr && typeof runtime.ssr === "object" ? runtime.ssr : null;
        const initialState = ssr && ssr.state && typeof ssr.state === "object" ? ssr.state : runtime && runtime.initialState && typeof runtime.initialState === "object" ? runtime.initialState : null;

        // --- ctx (stable shape; getters avoid reallocation) -----------------------
        /** @type {ComponentContext} */
        const ctx = {
            name: NAME,
            uid,
            el: null,
            isMounted: mounted,
            // ---- NEW: keep these always defined so templates never see `undefined`
            state: initialState && typeof initialState === "object" ? initialState : Object.create(null),
            methods: Object.create(null),
            get props() {
                return propsSig();
            },
            slots,

            provide(key, value) {
                provideBag[key] = value;
            },
            inject(key, fallback) {
                return Object.prototype.hasOwnProperty.call(provideBag, key)
                    ? provideBag[key]
                    : (provideBag[key] = provideBag[key] !== undefined ? provideBag[key] : runtime.parentCtx && runtime.parentCtx.inject ? runtime.parentCtx.inject(key, fallback) : fallback);
            },

            signal,
            computed,
            effect,
            memo,
            batch,
            onCleanup,
            onError(fn) {
                if (typeof fn === "function") life.onError.push(fn);
            },
            onMount(fn) {
                if (typeof fn === "function") life.onMount.push(fn);
            },
            onUnmount(fn) {
                if (typeof fn === "function") life.onUnmount.push(fn);
            },
            onBeforeUpdate(fn) {
                if (typeof fn === "function") life.onBeforeUpdate.push(fn);
            },
            onUpdate(fn) {
                if (typeof fn === "function") life.onUpdate.push(fn);
            },

            schedule,
        };
        // internal bag (for child propagation / SSR hydration)
        Object.defineProperty(ctx, "__bag", { value: provideBag });

        // instance record
        const inst = {
            uid,
            name: NAME,
            get el() {
                return el;
            },
            get ctx() {
                return ctx;
            },

            update(nextProps) {
                const prev = propsSig();
                const next = resolveProps(definition.props, nextProps || {});
                // Call beforeUpdate hooks *synchronously* (veto via plugins allowed).
                runPlugins("onBeforeUpdate", inst, ctx);
                safeList(life.onBeforeUpdate);
                propsSig.set(next);
                // Userland can read ctx.props in effects/handlers (fine-grained via signals core).
                safeList(life.onUpdate);
                runPlugins("onUpdated", inst, ctx); // extra tap for parity with router/store.
            },

            unmount() {
                // idempotent
                if (mounted() === false) return;
                runPlugins("onBeforeUnmount", inst, ctx);
                // style scope detach (coalesced)
                try {
                    if (scopeFactory && el) scopeFactory.unmount(el);
                } catch {}
                // unbind directives + event handlers
                try {
                    unbindAll && unbindAll();
                } catch {}
                // tell the adapter to dispose any per-node disposer buckets if needed
                // (compileAll already does this; adapter path is for morph/hydrate flows).
                // no-op guard.

                safeList(life.onUnmount);
                mounted.set(false);
                runPlugins("onUnmounted", inst, ctx);
            },
        };

        // Register instance with plugins.
        runPlugins("onCreate", inst, ctx);

        // --- NEW: run setup() BEFORE template(), so html`` can read ctx.state/methods
        if (typeof definition.setup === "function") {
            try {
                const bag = definition.setup(ctx) || {};
                if (bag && bag.provide && typeof bag.provide === "object") {
                    for (const k in bag.provide) ctx.provide(k, bag.provide[k]);
                }
                if (bag && bag.methods && typeof bag.methods === "object") {
                    // expose as ctx.methods and also flatten onto ctx for r-on:click=dec
                    ctx.methods = bag.methods;
                    for (const k in bag.methods) if (!(k in ctx)) ctx[k] = bag.methods[k];
                }
                if (bag && bag.state && typeof bag.state === "object") {
                    // Merge into existing state (keeps SSR-provided initial state)
                    // while still allowing setup() to extend/override.
                    if (ctx.state && typeof ctx.state === "object") Object.assign(ctx.state, bag.state);
                    else ctx.state = bag.state;
                }
                if (typeof bag.onCleanup === "function") {
                    onCleanup(bag.onCleanup);
                }
            } catch (e) {
                bubbleError(e);
            }
        }

        // 1) Materialize template (now safe: ctx.state/ctx.methods populated)
        let templateOut = definition.template(ctx);
        // NOTE: Users may return a Promise for lazy templates; attach non-blocking.
        // We avoid blocking the event loop by deferring heavy DOM insert + compile. :contentReference[oaicite:13]{index=13}
        const doAttach = (nodeOrStr) => {
            if (nodeOrStr == null) {
                root = document.createDocumentFragment();
            } else if (typeof nodeOrStr === "string") {
                // Safe-by-default: treat strings as text (no HTML parsing).
                root = document.createTextNode(String(nodeOrStr));
            } else {
                root = /** @type {Node} */ (nodeOrStr);
            }

            // Resolve root element for scoping + binding
            el = root && root.nodeType === 1 ? /** @type {Element} */ (root) : root && root.nodeType === 11 ? /** @type {DocumentFragment} */ (root) : target && target.nodeType === 1 ? /** @type {Element} */ (target) : null;
            ctx.el = el && el.nodeType === 1 ? /** @type {Element} */ (el) : target && target.nodeType === 1 ? /** @type {Element} */ (target) : null;

            // 2) Insert/morph/hydrate
            const policy = getDirectiveSchedulerPolicy() || { mode: "microtask", budgetMs: 7 }; // aligns with directives scheduler. :contentReference[oaicite:14]{index=14}
            const adapter = createLiveDomAdapter(); // provides hydrate + morph + rebind. :contentReference[oaicite:15]{index=15}

            // Style scope: lazily create and mount (idempotent per-instance).
            if (definition.style && el && el.nodeType === 1) {
                const css = typeof definition.style === "function" ? String(definition.style()) : String(definition.style);
                scopeFactory = makeStyleScope(css, { mode: "attr", name: NAME });
                // scope mount is effect-coalesced and non-blocking internally. :contentReference[oaicite:16]{index=16}
                try {
                    scopeFactory.mount(/** @type {Element} */ (ctx.el));
                } catch {}
            }

            // Fill <slot> nodes before binding directives (so r-* can see final subtree).
            try {
                fillSlots(root, slots);
            } catch {}

            // Choose attach mode
            const HYDRATE = runtime && runtime.hydrate === true;
            const CHILDREN_ONLY = runtime && runtime.childrenOnly === true;

            // Perform DOM attach in a coalesced wave; directive binding occurs after.
            deferEffects(async () => {
                try {
                    if (HYDRATE === true && target && target.nodeType === 1) {
                        // attach listeners/effects to the existing DOM only. :contentReference[oaicite:17]{index=17}
                        await adapter.hydrate(/** @type {Element} */ (target), ctx, { schedule: policy.mode });
                        runPlugins("onAfterHydrate", inst, ctx);
                    } else {
                        // Mount: replace/append into target without long tasks.
                        if (target && (target.nodeType === 1 || target.nodeType === 11)) {
                            if (CHILDREN_ONLY === true && target.nodeType === 1 && root && root.nodeType) {
                                // children-only replace to preserve attrs on target.
                                await adapter.morph(/** @type {Element} */ (target), /** @type {Node} */ (root), { morph: { childrenOnly: true }, schedule: policy.mode });
                            } else {
                                // Default: replace children of target with root subtree.
                                if (root && root.nodeType === 11) {
                                    // fragment: append its children
                                    target.textContent = "";
                                    target.appendChild(root);
                                } else if (root && root.nodeType) {
                                    target.textContent = "";
                                    target.appendChild(root);
                                }
                            }
                        }
                        runPlugins("onAfterMountDom", inst, ctx);
                    }

                    // After mount/hydrate, (re)bind directives across the root in small slices. :contentReference[oaicite:18]{index=18}
                    if (ctx.el) {
                        unbindAll = compileAll(/** @type {Element} */ (ctx.el), ctx);
                    } else if (target && target.nodeType === 1) {
                        unbindAll = compileAll(/** @type {Element} */ (target), ctx);
                    }

                    // mark mounted + fire lifecycles
                    mounted.set(true);
                    safeList(life.onMount);
                    runPlugins("onMounted", inst, ctx);
                } catch (e) {
                    bubbleError(e);
                }
            });
        };

        let unbindAll = null;

        function bubbleError(err) {
            // local handlers
            for (let i = 0; i < life.onError.length; i++) {
                try {
                    life.onError[i](err);
                } catch {}
            }
            try {
                _callPlugins("onError", inst, ctx, err);
            } catch {} // plugin-level error tap. :contentReference[oaicite:19]{index=19}
            try {
                console.error(`[${NAME}]`, err);
            } catch {}
        }

        function runPlugins(name, a, b) {
            try {
                _callPlugins(name, a, b);
            } catch {}
        }
        function safeList(list) {
            for (let i = 0; i < list.length; i++) {
                try {
                    list[i]();
                } catch (e) {
                    bubbleError(e);
                }
            }
        }

        // Resolve & attach (string/Node/Fragment or Promise thereof)
        if (templateOut && typeof templateOut.then === "function") {
            templateOut.then(doAttach).catch(bubbleError);
        } else {
            doAttach(templateOut);
        }

        return inst;
    } // makeInstance()

    // The factory surface (stable, minimal)
    return {
        /**
         * Mount into a DOM node or DocumentFragment.
         * @param {Element|DocumentFragment} target
         * @param {Record<string,any>=} props
         * @param {Record<string,()=>Node[]>=} children
         * @param {{ parentCtx?:ComponentContext, hydrate?:boolean, childrenOnly?:boolean }=} runtime
         * @returns {{ update:(next?:Record<string,any>)=>void, unmount:()=>void, readonly el:Element|null, readonly ctx:ComponentContext }}
         */
        mount(target, props, children, runtime) {
            return makeInstance(target, props, children, runtime || {});
        },
        // sugar so this factory is callable and returns the initial view (legacy-compatible)
        __call__(props = {}, children = {}) {
            return definition.template(makeFakeCtx(NAME, props, children, schedule));
        },

        // Expose for tooling/dev
        get name() {
            return NAME;
        },
    };
}

// ───────────────────────────────────────────────────────────────────────────────
// Legacy shim: component(name, setupOrRender, options?) → ComponentFactory
// Keeps existing code working unchanged. The returned object has .mount() etc.
// ───────────────────────────────────────────────────────────────────────────────
/**
 *
 */

/**
 * Define a component.
 * @param {string} name
 * @param {(props:any, ctx:{slots?:Record<string,any>}) => Node|DocumentFragment|string|{view:Node|DocumentFragment|string}} setupOrRender
 * @param {{ scopedStyles?:boolean, schedule?:'microtask'|'raf'|'idle' }} [options]
 * @returns {Function} ComponentFactory
 */

export function component(name, setupOrRender, options = {}) {
    if (typeof setupOrRender !== "function") throw new TypeError("[component] setupOrRender must be a function");
    const def = {
        name: String(name || "Component"),
        template(ctx) {
            // Keep legacy call-shape: (props, ctx) → Node|string|Fragment|Promise<...>
            return setupOrRender(ctx.props, ctx);
        },
        // pass through opt-ins additively
        props: options.props || undefined,
        style: options.style || undefined,
        directives: options.directives || undefined,
        scheduler: options.scheduler || undefined,
        setup: options.setup || undefined,
        plugins: options.plugins || undefined,
    };
    const api = createComponent(def);
    // Legacy callable behavior: factory(props, slots) → initial view
    function legacyCallable(userProps = {}, userSlots = {}) {
        return def.template(makeFakeCtx(def.name, userProps, userSlots, buildScheduler(getDirectiveSchedulerPolicy() || {})));
    }
    legacyCallable.mount = api.mount;
    legacyCallable.__rnr = { name: def.name, options };
    legacyCallable.__setup = setupOrRender;
    return legacyCallable;
}

// ───────────────────────────────────────────────────────────────────────────────
// Helpers (non-exported)
// ───────────────────────────────────────────────────────────────────────────────
function makeFakeCtx(name, props, slots, schedule) {
    // For callable factory preview; not used for mounted instances.
    const isMounted = signal(false);
    return {
        name,
        uid: "preview",
        el: null,
        isMounted,
        get props() {
            return props || {};
        },
        slots: normalizeSlots(slots),
        provide() {},
        inject() {},
        signal,
        computed,
        effect,
        memo,
        batch,
        onCleanup,
        onError() {},
        onMount() {},
        onUnmount() {},
        onBeforeUpdate() {},
        onUpdate() {},
        schedule,
    };
}
```

---

## Optional add-on

If you have dependent modules, paste them too under:

### Dependency: `INTERNAL Modules (which are 100% zero dependencies themeselves)`

The full sources codes for these dependencies below are already added to the project files. Also I have shared them with you.

1. liveDomAdapter.js: resources/assets/js/reactive/libs/liveDomAdapter.js

2. effect-shim.js: resources/assets/js/reactive/libs/effect-shim.js

3. compile-all.js: resources/assets/js/reactive/libs/compile-all.js

4. directives.js: resources/assets/js/reactive/libs/directives.js

5. plugins.js: resources/assets/js/reactive/component/plugins.js

6. styleScope.js: resources/assets/js/reactive/component/styleScope.js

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
2. resources/assets/js/reactive/libs/effect-shim.js
3. resources/assets/js/reactive/libs/directives.js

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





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
  `resources/assets/js/reactive/component/component.js`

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

**Module name:** `Rawnode Reactive Component`
**Module path:** `resources/assets/js/reactive/component/component.js`
**Source code:** (provided below)

```js
// resources/assets/js/reactive/component/component.js
/* eslint-env browser, node */
"use strict";

/**
 * src/reactive/component/component.js – public entry surface
 * Zero-dep, build-free, **tree-shakable** ESM + tiny browser UMD attach.
 *
 * This file **only aggregates/curates** symbols. No heavy work at import.
 * Scheduling & non-blocking behavior live in the underlying modules.
 *
 * Security & A11y: escaping by default in templating; safe event binding;
 * helpers provided for common patterns (e.g. classMap/styleMap).
 *
 * Compatibility: legacy `component(name, setupOrRender, options?)` & `slot(...)`
 * are preserved (opt-in, additive). No breaking changes.
 *
 * Updated regions are marked with `// UPDATED: ...`.
 */

// ───────────────────────────────────────────────────────────────────────────────
// Imports (lightweight; keep this file side-effect free)
// ───────────────────────────────────────────────────────────────────────────────

// DOM & templating
import { html as _html, h as _h } from "../libs/html.js"; // advanced template + h() with non-blocking compilers  :contentReference[oaicite:0]{index=0}
import { compileAll as _compileAll } from "../libs/compile-all.js"; // re-scan/re-bind pass (advanced-first)                 :contentReference[oaicite:1]{index=1}

// Component APIs
import { createComponent as _createComponent, component as _legacyComponentShim } from "./createComponent.js"; // build-free component factory + legacy shim  :contentReference[oaicite:2]{index=2}
import { mount as _mount, unmount as _unmount } from "./mount.js"; // sliced mount/unmount, scheduler-aware                 :contentReference[oaicite:3]{index=3}
import { styleScope as _styleScope } from "./styleScope.js"; // runtime CSS scoping (non-blocking)                    :contentReference[oaicite:4]{index=4}
import {
    defineWebComponent as _defineWebComponent,
    defineBladeComponent as _defineBladeComponent,
    defineWebComponents as _defineWebComponents,
    getWebComponent as _getWebComponent,
    hydrateWebComponents as _hydrateWebComponents,
    createWebComponentClass as _createWebComponentClass,
    defineSuspenseElement as _defineSuspenseElement,
} from "./webComponent.js"; // Web Components / SSR islands
// Web Components / SSR islands
import { register as _register, use as _use } from "./plugins.js"; // component plugin bus                                  :contentReference[oaicite:5]{index=5}

// Reactivity (thin interop surface)
import {
    signal as _signal,
    computed as _computed,
    effect as _effect,
    batch as _batch,
    onCleanup as _onCleanup,
} from "../libs/effect-shim.js"; // cooperative scheduler + primitives                    :contentReference[oaicite:6]{index=6}

// SSR (SSR-safe import; does not touch document/window in the synchronous path)
import {
    renderToString as _renderToString,
    renderWebComponentToString as _renderWebComponentToString,
} from "./ssr.js"; // server renderer (string), no browser globals required  :contentReference[oaicite:7]{index=7}

// ───────────────────────────────────────────────────────────────────────────────
// Templating & rendering exports
// ───────────────────────────────────────────────────────────────────────────────

/**
 * Tagged template for DOM with **fine-grained** updates and directive interop.
 * Escapes by default; opt-in unsafe HTML via `htmlUnsafe()` from directives layer.
 *
 * @example
 *   import { html, mount, component } from '.../component/index.js';
 *   const Counter = component('Counter', (props, ctx) => html`
 *     <button r-on:click=${() => props.onDec?.()}>-</button>
 *     <span r-bind:text=${props.count}></span>
 *     <button r-on:click=${() => props.onInc?.()}>+</button>
 *   `);
 *   mount(Counter, '#app', { props: { count: 0, onInc(){}, onDec(){} } });
 */
export const html = _html;

/**
 * Minimal element factory (no VDOM). Props may include `{ on: { click: fn } }`
 * or `bind:` shorthands; children can be functions/signals for reactive text.
 *
 * @example
 *   import { h, bind } from '.../component/index.js';
 *   const view = h('div', { class: { box: true } }, 'count: ', bind(count));
 */
export const h = _h;

/**
 * Re-run directive compilation under a node (advanced-first),
 * useful after manual DOM changes or morphs.
 *
 * Non-blocking: work slices are scheduled according to directive policy.
 *
 * @param {Element|Document|DocumentFragment} root
 * @param {object} [ctx]
 */
export const compileAll = _compileAll;

/**
 * Create a reactive getter consumable by `html`/`h` child slots.
 * Identity for signals (functions), getter wrapper for primitives.
 *
 * @template T
 * @param {T|(()=>T)} src
 * @returns {()=>T}
 */
export function bind(src) {
    // UPDATED: light ergonomic helper
    return typeof src === "function" ? src : () => src;
}

/**
 * Normalize `class` binding to a map (works with r-bind:class and h({class:...})).
 * @param {Record<string, boolean>|string|string[]} value
 * @returns {Record<string, boolean>|string|string[]}
 */
export function classMap(value) {
    // UPDATED: tiny normalizer (no heavy work)
    return value == null ? {} : value;
}

/**
 * Normalize `style` binding to a map (works with r-bind:style and h({style:...})).
 * @param {Record<string, string|number>|string} value
 * @returns {Record<string, string|number>|string}
 */
export function styleMap(value) {
    // UPDATED
    return value == null ? {} : value;
}

// ───────────────────────────────────────────────────────────────────────────────
// Component APIs
// ───────────────────────────────────────────────────────────────────────────────

/**
 * Define a component with **build-free** semantics and fine-grained updates.
 * Non-blocking by default (microtask lane; rAF/idle lanes available in internals).
 *
 * @example
 *   const App = createComponent({
 *     name: 'App',
 *     template(ctx){ return html`<h1>Hello ${ctx.props.name}</h1>`; }
 *   });
 *   App.mount(document.getElementById('app'), { name: 'World' });
 */
export const createComponent = _createComponent;

/**
 * Legacy convenience: `component(name, setupOrRender, options?)`.
 * Preserved for back-compat; prefer `createComponent({ ... })`.
 *
 * @deprecated Prefer `createComponent({ name, template, ... })`.
 */
export const component = _legacyComponentShim;

/**
 * Mount a component factory into a root element (or selector).
 * Fails fast on invalid roots; work is **sliced** to avoid long tasks.
 *
 * @param {ReturnType<typeof component>} Factory
 * @param {Element|string} rootOrSelector
 * @param {object} [options]
 * @returns {{root:Element, dispose:()=>Promise<void>, context:any, rerender:()=>Promise<void>, setProps:(patch:object)=>Promise<void>, plugin:(p:object)=>()=>void, on:(name:string,fn:Function)=>()=>void}}
 */
export const mount = _mount; // error message & slicing implemented in module  :contentReference[oaicite:8]{index=8}

/**
 * Unmount a previously mounted component handle returned by `mount()`.
 * Idempotent and non-throwing.
 *
 * @param {{ dispose:()=>Promise<void> }|Element|string} handleOrRoot
 * @returns {Promise<void>}
 */
export const unmount = _unmount;

/**
 * Runtime CSS scoping helper (build-free alternative to CSS Modules).
 * Non-blocking rewrite; nested scopes supported.
 */
export const styleScope = _styleScope;

/**
 * Register a component plugin globally (idempotent).
 * @param {object} plugin
 */
export const registerPlugin = _register;

/**
 * Enable plugin(s) for the current scope (returns disposer).
 * @param {object|object[]} pluginOrArray
 * @returns {() => void}
 */
export const usePlugin = _use;

// ───────────────────────────────────────────────────────────────────────────────
// Reactivity interop (thin)
// ───────────────────────────────────────────────────────────────────────────────

/** @template T @typedef {(():T) & { set(next:T|((prev:T)=>T)):void }} Signal */

/** Create a fine‑grained signal (value + setter). */
export const signal = _signal;
/** Computed derivation; memoized; recalculates only on dependency changes. */
export const computed = _computed;
/** Effect runs reactively on dependency changes; auto‑disposes via `onCleanup`. */
export const effect = _effect;
/** Batch multiple updates into a single propagation wave. */
export const batch = _batch;
/** Register an effect cleanup handler. */
export const onCleanup = _onCleanup;

// ───────────────────────────────────────────────────────────────────────────────
// SSR
// ───────────────────────────────────────────────────────────────────────────────

/**
 * Render to string (Node/edge friendly; no browser globals accessed on import).
 * @param {any} view
 * @param {object} [options]
 * @returns {{ html:string, head?:string, css?:string, data?:Record<string,any> }}
 */
export const renderToString = _renderToString; // SSR module avoids document/window in sync path  :contentReference[oaicite:9]{index=9}
export const renderWebComponentToString = _renderWebComponentToString; // SSR helper for <rn-*> islands

// Web Components
export const defineWebComponent = _defineWebComponent;
export const defineBladeComponent = _defineBladeComponent;
export const defineWebComponents = _defineWebComponents;
export const getWebComponent = _getWebComponent;
export const hydrateWebComponents = _hydrateWebComponents;
export const createWebComponentClass = _createWebComponentClass;
export const defineSuspenseElement = _defineSuspenseElement;

/* ──────────────────────────────────────────────────────────────────────────────
 * Optional legacy helper (kept for compatibility): slot(component,...)
 * Renders a component into a placeholder node (mounted on next microtask).
 * ──────────────────────────────────────────────────────────────────────────── */

/**
 * @deprecated Prefer composing via `html` or `h`. Kept for back-compat.
 * @param {ReturnType<typeof component>} Comp
 * @param {object} [props]
 * @param {object} [slots]
 * @returns {HTMLElement}
 */
export function slot(Comp, props = {}, slots = {}) {
    // UPDATED
    const host =
        typeof document !== "undefined"
            ? document.createElement("div")
            : /** @type {any} */ ({ nodeType: 1, appendChild() {} });
    Promise.resolve().then(() => {
        try {
            _mount(Comp, host, { props, slots });
        } catch (e) {
            try {
                console.error("[component.slot] mount failed:", e);
            } catch {}
        }
    });
    return host;
}

// ───────────────────────────────────────────────────────────────────────────────
// Default export (frozen object) – ergonomic convenience, mirrors named exports
// ───────────────────────────────────────────────────────────────────────────────

const __api = Object.freeze({
    html,
    h,
    compileAll,
    bind,
    classMap,
    styleMap,
    createComponent,
    component,
    mount,
    unmount,
    styleScope,
    registerPlugin,
    usePlugin,
    signal,
    computed,
    effect,
    batch,
    onCleanup,
    renderToString,
    renderWebComponentToString,

    // Web Components
    defineWebComponent,
    defineBladeComponent,
    defineWebComponents,
    getWebComponent,
    hydrateWebComponents,
    createWebComponentClass,
    defineSuspenseElement,
    slot, // legacy helper
});

export default __api;

// ───────────────────────────────────────────────────────────────────────────────
// Browser UMD/IIFE attach (guarded → no SSR side effects)
// Exposes: globalThis.RawNodeReactive.component = { ... } (frozen)
// ───────────────────────────────────────────────────────────────────────────────

// UPDATED: attach only when a real browser document exists; skip on Node/SSR.
(function attachUMD(g) {
    try {
        if (!g || typeof document === "undefined") return; // SSR-safe: do not attach in Node
        const api = __api; // already frozen
        const root = (g.RawNodeReactive = g.RawNodeReactive || {});
        // Idempotent: only define if missing or identical
        const existing = root.component;
        if (!existing || (existing && Object.keys(existing).length === 0)) {
            Object.defineProperty(root, "component", {
                value: api,
                enumerable: true,
                configurable: true,
                writable: false,
            });
        }
    } catch {} // never throw from entry attach
})(typeof globalThis !== "undefined" ? globalThis : typeof window !== "undefined" ? window : null);

```

---

## Optional add-on

If you have dependent modules, paste them too under:

### Dependency: `INTERNAL Modules (which are 100% zero dependencies themeselves)`

1. html.js: resources/assets/js/reactive/libs/html.js

```js
"use strict";

// /resources/assets/js/reactive/libs/html.js
// UPDATED: feature-rich, cached, fine-grained template engine with directive interop.

// ───────────────────────────────────────────────────────────────────────────────
// Imports
// ───────────────────────────────────────────────────────────────────────────────
import { effect } from "./reactivity.js"; // fine-grained updates (no VDOM)
import { deferEffects } from "./effect-shim.js"; // non-blocking flush batching
import { compile as compileRegistry, parseAttrDescriptor, applyDirectiveAttr, getDirectiveSchedulerPolicy } from "./directives.js"; // registry helpers + scheduler policy  // UPDATED  :contentReference[oaicite:10]{index=10}
import { compileAll } from "./compile-all.js"; // advanced directives first            // UPDATED  :contentReference[oaicite:11]{index=11}
import { compileOnBind } from "./directives-on-bind.js"; // r-on / r-bind legacy & non-blocking

// ───────────────────────────────────────────────────────────────────────────────
// Escaping & raw injection (keep back-compat)
// ───────────────────────────────────────────────────────────────────────────────
function escapeText(v) {
    const s = String(v == null ? "" : v);
    return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
export function htmlUnsafe(str) {
    return { __html: String(str == null ? "" : str) };
}

// --- SAFE SELECTORS FOR DIRECTIVE ATTRS (add near top of html.js) ---
function cssIdent(name) {
  // Prefer the platform escaper
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') return CSS.escape(String(name));
  // Minimal fallback: escape colon and other selector specials
  return String(name).replace(/([ !"#$%&'()*+,./:;<=>?@[\\\]^`{|}~])/g, '\\$1');
}
function attrSelector(name, value) {
  const n = cssIdent(name);
  const v = String(value).replace(/"/g, '\\"'); // safe value
  return `[${n}="${v}"]`;
}
function findByAttr(root, name, value) {
  // Try CSS first (fast), then a safe manual walk (always works)
  try {
    return root.querySelector(attrSelector(name, value));
  } catch {
    const doc = root.ownerDocument || document;
    const tw = doc.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    let el;
    while ((el = tw.nextNode())) {
      if (el.getAttribute && el.getAttribute(name) === value) return el;
    }
    return null;
  }
}
function findAllByName(root, name) {
  // For queries like [r-on:click], not matching a specific token
  const sel = `[${cssIdent(name)}]`;
  try {
    return root.querySelectorAll(sel);
  } catch {
    const out = [];
    const doc = root.ownerDocument || document;
    const tw = doc.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    let el;
    while ((el = tw.nextNode())) {
      if (el.hasAttribute && el.hasAttribute(name)) out.push(el);
    }
    return out;
  }
}

// Add near the top (helpers section)
function cssEsc(name) {
  try { if (globalThis.CSS && typeof globalThis.CSS.escape === 'function') {
    return globalThis.CSS.escape(String(name));
  } } catch {}
  // Minimal fallback: escape everything that's problematic in CSS attr selectors
  return String(name).replace(/[^a-zA-Z0-9_-]/g, '\\$&');
}



// ───────────────────────────────────────────────────────────────────────────────
// UPDATED: Template cache with deterministic hole markers
// ───────────────────────────────────────────────────────────────────────────────
const TPL_CACHE = new WeakMap(); // WeakMap<TemplateStringsArray, { markup, attrHoles: Array }>
const MARK_S = (i) => `<!--rnr:s ${i}-->`;
const MARK_E = (i) => `<!--rnr:e ${i}-->`;
const ATTR_SENT = (i) => `__RNR_ATTR_${i}__`;

// Heuristic: detect if interpolation point is at an r-* attribute value boundary.
// Matches suffix like … r-foo[:arg][.mods]?= "  OR  ='
const RX_ATTR_SUFFIX = /(r-[a-zA-Z0-9_-]+(?::[a-zA-Z0-9_-]+)?(?:\.[^=\s'"]+)*)\s*=\s*(?:["'])?$/;

/** Build (or fetch from cache) the static markup skeleton + attr holes. */
function getTemplatePlan(strings) {
    // UPDATED
    let rec = TPL_CACHE.get(strings);
    if (rec) return rec;

    let markup = "";
    const attrHoles = []; // { name, sentinel, index }
    for (let i = 0; i < strings.length; i++) {
        const head = strings[i];
        markup += head;
        if (i < strings.length - 1) {
            // attribute hole? (only for r-* attributes)
            const m = head.match(RX_ATTR_SUFFIX);
            if (m) {
                const name = m[1];
                const sentinel = ATTR_SENT(attrHoles.length);
                // Insert a harmless sentinel token into the attribute. Caller will mount directive programmatically.
                markup += sentinel;
                attrHoles.push({ name, sentinel, index: i }); // i == value index for this hole
            } else {
                // non-attribute hole → pair of anchors (handles text or node blocks)
                markup += MARK_S(i) + MARK_E(i);
            }
        }
    }
    rec = { markup: markup.trim(), attrHoles };
    TPL_CACHE.set(strings, rec);
    // zero-cost plugin tap
    try {
        globalThis.RawNodeReactiveBus?.emit?.("onTemplateCreate", { strings, plan: rec });
    } catch {}
    return rec;
}

// ───────────────────────────────────────────────────────────────────────────────
// UPDATED: Bind dynamic holes with cooperative scheduling
// ───────────────────────────────────────────────────────────────────────────────
function scheduleChunk(fn) {
    const pol = (getDirectiveSchedulerPolicy && getDirectiveSchedulerPolicy()) || { mode: "microtask", budgetMs: 7 };
    if (pol.mode === "raf" && typeof requestAnimationFrame === "function") {
        requestAnimationFrame(() => fn());
    } else if (pol.mode === "idle" && typeof requestIdleCallback === "function") {
        requestIdleCallback(() => fn(), { timeout: 100 });
    } else {
        Promise.resolve().then(fn);
    }
}

/** Locate comment anchors for a given hole index within a root fragment. */
function findAnchors(root, i) {
    const res = { start: null, end: null };
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_COMMENT, null);
    let n;
    while ((n = walker.nextNode())) {
        if (n.nodeValue === `rnr:s ${i}`) res.start = n;
        else if (n.nodeValue === `rnr:e ${i}`) {
            res.end = n;
            break;
        }
    }
    return res.start && res.end ? res : null;
}

function insertBetween(start, end, nodeOrNodes) {
    const parent = start.parentNode;
    if (!parent) return;
    // Remove existing content between anchors
    let cur = start.nextSibling;
    while (cur && cur !== end) {
        const next = cur.nextSibling;
        parent.removeChild(cur);
        cur = next;
    }
    // Insert new content before end
    if (nodeOrNodes == null) return;
    if (nodeOrNodes.nodeType === 11 /* DocumentFragment */) {
        parent.insertBefore(nodeOrNodes, end);
    } else if (nodeOrNodes.nodeType != null) {
        parent.insertBefore(nodeOrNodes, end);
    } else {
        parent.insertBefore(document.createTextNode(String(nodeOrNodes)), end);
    }
}

function asNodeLike(v) {
    if (v == null) return document.createTextNode("");
    if (v && v.nodeType != null) return v;
    return document.createTextNode(escapeText(v));
}

/** Wire one dynamic hole (text/node, or function/signal returning either). */
function bindHole(root, i, value, ctx) {
    // UPDATED
    const anchors = findAnchors(root, i);
    if (!anchors) return () => {};

    // Constant Node
    if (value && value.nodeType != null) {
        insertBetween(anchors.start, anchors.end, value);
        try {
            globalThis.RawNodeReactiveBus?.emit?.("onMountNode", value);
        } catch {}
        return () => {};
    }

    // Raw HTML opt-in
    if (value && typeof value === "object" && value.__html != null) {
        const el = document.createElement("div");
        el.innerHTML = String(value.__html);
        const frag = document.createDocumentFragment();
        while (el.firstChild) frag.appendChild(el.firstChild);
        insertBetween(anchors.start, anchors.end, frag);
        return () => {};
    }

    // Function or signal → live binding
    if (typeof value === "function") {
        let lastIsNode = false;
        const stop = effect(() => {
            let out = value();
            // If user returns html()`node`, it is already compiled; otherwise we only escape strings.
            if (out && out.nodeType != null) {
                if (!lastIsNode) lastIsNode = true;
                insertBetween(anchors.start, anchors.end, out);
                // compile newly inserted subtree (non-blocking)
                deferEffects(() => {
                    try {
                        compileAll(out, ctx || {});
                    } catch {}
                    try {
                        compileOnBind(out, ctx || {});
                    } catch {}
                });
            } else if (out && typeof out === "object" && out.__html != null) {
                const el = document.createElement("div");
                el.innerHTML = String(out.__html);
                const frag = document.createDocumentFragment();
                while (el.firstChild) frag.appendChild(el.firstChild);
                insertBetween(anchors.start, anchors.end, frag);
                lastIsNode = true;
            } else {
                lastIsNode = false;
                insertBetween(anchors.start, anchors.end, document.createTextNode(escapeText(out)));
            }
        });
        return () => {
            try {
                stop();
            } catch {}
        };
    }

    // Primitive → constant text
    insertBetween(anchors.start, anchors.end, asNodeLike(value));
    return () => {};
}

// ───────────────────────────────────────────────────────────────────────────────
// UPDATED: Build + stamp + bind + compile
// ───────────────────────────────────────────────────────────────────────────────
function build(strings, values, ctx, router) {
    const { markup, attrHoles } = getTemplatePlan(strings);

    const tpl = document.createElement("template");
    tpl.innerHTML = markup;
    const frag = tpl.content;

    const disposers = [];

    // 1) Programmatic directive mounting for r-* attribute holes (e.g., r-on:click=${...})
if (attrHoles.length > 0) {
    // IMPORTANT: run synchronously so sentinels are cleared before compileOnBind()
    for (let j = 0; j < attrHoles.length; j++) {
        const rec = attrHoles[j];

        // Safe lookup even for names containing ':' (e.g., r-on:click)
        const el = findByAttr(frag, rec.name, rec.sentinel);
        if (!el) continue;

        // Stash the actual value under a temp key on a shallow ctx overlay
        const key = `__rnr_val_${j}__`;
        const localCtx = Object.create(ctx || null);
        localCtx[key] = values[rec.index];

        // Build descriptor from attribute *name*; expr points to our temp key
        const desc = parseAttrDescriptor(rec.name, key);

        try { globalThis.RawNodeReactiveBus?.emit?.("onBindStart", { el, desc, value: localCtx[key] }); } catch {}
        try { applyDirectiveAttr(el, desc, localCtx, { router }); }
        //  try { applyDirectiveAttr(el, desc, ctx || {}, { router, value: values[rec.index] }); }
        catch (e) { console.error(`[${rec.name}] mount error`, e); }
        try { globalThis.RawNodeReactiveBus?.emit?.("onBindEnd", { el, desc }); } catch {}

        // Remove the attribute so downstream compilers don’t reprocess it
        try { el.removeAttribute(rec.name); } catch {}
    }
}


    // 2) Bind non-attribute holes: text & node blocks
    const liveHoles = [];
    for (let i = 0; i < values.length; i++) {
        // If this index belongs to an attribute hole we already handled, skip
        const isAttrIdx = attrHoles.some((h) => h.index === i);
        if (isAttrIdx) continue;
        liveHoles.push({ i, value: values[i] });
    }

    if (liveHoles.length > 0) {
        const BATCH = 64; // bind in small groups
        let k = 0;
        function step() {
            const until = Math.min(k + BATCH, liveHoles.length);
            for (; k < until; k++) {
                const h = liveHoles[k];
                const off = bindHole(frag, h.i, h.value, ctx);
                disposers.push(off);
            }
            if (k < liveHoles.length) scheduleChunk(step);
        }
        step();
    }

    // 3) Hand off to directives compilers in a single deferred flush
    deferEffects(() => {
        // advanced directives first, then registry compiler, then on/bind legacy
        try {
            compileAll(frag, ctx || {}, router || null);
        } catch {}
        try {
            compileRegistry(frag, ctx || {}, router || null);
        } catch {}
        try {
            compileOnBind(frag, ctx || {});
        } catch (e) {
            console.error("[r-on/r-bind]", e);
        }
    });

    // Return a single node if only one; else the fragment
    const node = frag.childNodes.length === 1 ? frag.firstChild : frag;

    // Track all disposers on the root for eventual unmount
    node.__rnr_dispose = function () {
        for (let i = 0; i < disposers.length; i++) {
            try {
                disposers[i]();
            } catch {}
        }
    };

    return node;
}

// ───────────────────────────────────────────────────────────────────────────────
// UPDATED: Public tag — overloaded: html`...` OR html(ctx)`...`
// ───────────────────────────────────────────────────────────────────────────────
export function html(ctxOrStrings, ...restValues) {
    if (Array.isArray(ctxOrStrings) && ctxOrStrings.raw) {
        return build(ctxOrStrings, restValues, null, null);
    }
    const ctx = ctxOrStrings;
    return function (strings, ...values) {
        return build(strings, values, ctx || {}, (ctx && ctx.router) || null);
    };
}

// ───────────────────────────────────────────────────────────────────────────────
// UPDATED: h() — minimal element factory with reactive children & bind shortcuts
// ───────────────────────────────────────────────────────────────────────────────
export function h(tag, props = {}, ...children) {
    const el = document.createElement(tag);

    // Map props → attributes or r-bind/on analogs
    for (const k in props) {
        const v = props[k];
        if (k === "on" && v && typeof v === "object") {
            // translate to r-on:* via attributes, compileOnBind will wire
            for (const evt in v) el.setAttribute(`r-on:${evt}`, `__h_on_${evt}`); // placeholder
            // stash handlers into a tiny ctx for compileOnBind
            el.__h_ctx = el.__h_ctx || {};
            for (const evt in v) el.__h_ctx[`__h_on_${evt}`] = v[evt];
        } else if (k.startsWith("on:")) {
            const evt = k.slice(3);
            el.setAttribute(`r-on:${evt}`, `__h_on_${evt}`);
            el.__h_ctx = el.__h_ctx || {};
            el.__h_ctx[`__h_on_${evt}`] = v;
        } else if (k === "bind" || k.startsWith("bind:")) {
            const key = k === "bind" ? "textContent" : k.slice(5);
            el.setAttribute(`r-bind:${key}`, `__h_bind_${key}`);
            el.__h_ctx = el.__h_ctx || {};
            el.__h_ctx[`__h_bind_${key}`] = v;
        } else if (v === true) {
            el.setAttribute(k, "");
        } else if (v != null && v !== false) {
            el.setAttribute(k, String(v));
        }
    }

    // Children (reactive where functions/signals)
    for (const ch of children) {
        if (ch == null) continue;
        if (ch && ch.nodeType != null) {
            el.appendChild(ch);
            continue;
        }
        if (typeof ch === "function") {
            // live text binding
            const t = document.createTextNode("");
            el.appendChild(t);
            const stop = effect(() => {
                t.textContent = escapeText(ch());
            });
            (el.__h_disposers = el.__h_disposers || []).push(() => {
                try {
                    stop();
                } catch {}
            });
        } else {
            el.appendChild(document.createTextNode(escapeText(ch)));
        }
    }

    // Compile binders/events on this node only (fast)
    deferEffects(() => {
        try {
            compileOnBind(el, el.__h_ctx || {});
        } catch {}
        try {
            compileAll(el, el.__h_ctx || {});
        } catch {}
        try {
            compileRegistry(el, el.__h_ctx || {});
        } catch {}
    });

    return el;
}

// ───────────────────────────────────────────────────────────────────────────────
// UPDATED: renderInto / hydrate
// ───────────────────────────────────────────────────────────────────────────────
export function renderInto(target, view, opts = {}) {
    if (!target) throw new Error("renderInto: target is required");
    const disposeList = [];
    const node = view;

    if (opts.append !== true) {
        // clear existing
        while (target.firstChild) target.removeChild(target.firstChild);
    }
    target.appendChild(node);

    if (node && typeof node.__rnr_dispose === "function") disposeList.push(node.__rnr_dispose);

    return {
        dispose() {
            for (let i = 0; i < disposeList.length; i++) {
                try {
                    disposeList[i]();
                } catch {}
            }
        },
    };
}

/** Hydrate: bind in place (SSR) or mount + bind if view provided. */
export function hydrate(target, view, opts = {}) {
    if (!target) throw new Error("hydrate: target is required");
    const { ctx = {}, router = null, append = false } = opts;
    let mounted = null;
    if (view) {
        mounted = renderInto(target, view, { append });
    }
    // Attach directives/binders in place without re‑creating DOM
    deferEffects(() => {
        try {
            compileAll(target, ctx, router);
        } catch {}
        try {
            compileRegistry(target, ctx, router);
        } catch {}
        try {
            compileOnBind(target, ctx);
        } catch {}
    });
    return {
        dispose() {
            try {
                mounted && mounted.dispose();
            } catch {}
        },
    };
}

// ───────────────────────────────────────────────────────────────────────────────
// Tiny UMD/global (no deps)
// ───────────────────────────────────────────────────────────────────────────────
// ───────────────────────────────────────────────────────────────────────────────
// Optional global exposure (browser-safe, ESM-compatible)
// ───────────────────────────────────────────────────────────────────────────────
const G =
  typeof globalThis !== "undefined" ? globalThis :
  typeof window !== "undefined" ? window :
  typeof global !== "undefined" ? global :
  null;

if (G) {
  G.RawNodeReactiveHTML = G.RawNodeReactiveHTML || {
    html,
    h,
    renderInto,
    hydrate,
    htmlUnsafe
  };
}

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

3. createComponent.js: resources/assets/js/reactive/component/createComponent.js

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


4. mount.js: resources/assets/js/reactive/component/mount.js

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


5. styleScope.js: resources/assets/js/reactive/component/styleScope.js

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

6. plugins.js: resources/assets/js/reactive/component/plugins.js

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


7. webComponent.js: resources/assets/js/reactive/component/webComponent.js

```js
 "use strict";


// resources/assets/js/reactive/component/webComponent.js

import { createComponent } from "./createComponent.js";
import { styleScope } from "./styleScope.js";

/**
 * RawNode Reactive Web Components
 *
 * Goals:
 * - Wrap RawNode Reactive components (createComponent factories or definitions) into Custom Elements.
 * - Optional Blade view renderer powered by core/ViewLoader + core/Engine (VanillaBlade-like).
 * - Zero deps, SSR-safe: no DOM access until connectedCallback.
 */

const G = typeof globalThis !== "undefined" ? globalThis : {};
const REGISTRY = G.__RAWNODE_WEB_COMPONENTS__ || (G.__RAWNODE_WEB_COMPONENTS__ = new Map());

// ─────────────────────────────────────────────────────────────────────────────
// DevTools + perf helpers (zero-dep)
// ─────────────────────────────────────────────────────────────────────────────

const WC_DEVTOOLS_KEY = Symbol.for("RawNodeReactive.__WebComponentDevTools__");

function perfNow() {
  try {
    const p = G.performance;
    if (p && typeof p.now === "function") return p.now();
  } catch {}
  return Date.now();
}

function getWcDevTools() {
  const g = G;
  if (g[WC_DEVTOOLS_KEY]) return g[WC_DEVTOOLS_KEY];

  /** @type {Map<HTMLElement, any>} */
  const instances = new Map();

  function emit(type, detail) {
    try {
      if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
        window.dispatchEvent(new CustomEvent("rnr:wc:devtools", { detail: { type, ...detail } }));
      }
    } catch {}
  }

  const api = {
    instances,

    /** Register or refresh metadata for an element instance. */
    register(el, meta = {}) {
      if (!el) return null;
      const rec = instances.get(el) || {
        id: "wc_" + Math.random().toString(36).slice(2),
        tag: el.tagName ? el.tagName.toLowerCase() : "",
        createdAt: Date.now(),
        mountCount: 0,
        updateCount: 0,
        renderCount: 0,
        lastUpdateMs: 0,
        lastRenderMs: 0,
        lastUpdatedAt: 0,
        lastRenderedAt: 0,
        props: {},
        state: null,
        mode: "component",
      };
      Object.assign(rec, meta || {});
      instances.set(el, rec);
      emit("register", { rec });
      return rec.id;
    },

    update(el, patch = {}) {
      const rec = instances.get(el);
      if (!rec) return;
      Object.assign(rec, patch || {});
      emit("update", { rec });
    },

    unregister(el) {
      const rec = instances.get(el);
      if (!rec) return;
      instances.delete(el);
      emit("unregister", { rec });
    },

    snapshot() {
      return Array.from(instances.values()).map((r) => ({ ...r }));
    },
  };

  g[WC_DEVTOOLS_KEY] = api;
  return api;
}

function safeJsonParse(text, fallback = null) {
  if (text == null) return fallback;
  try { return JSON.parse(String(text)); } catch { return fallback; }
}

/**
 * SSR payload reader (used for SSR islands + hydration).
 * Expected markup:
 *   <rn-foo data-rnr-ssr>
 *     ...server-rendered html...
 *     <script type="application/json" data-rnr-props>{"props":{...},"state":{...}}</script>
 *   </rn-foo>
 */
function readSSRPayload(host, { consume = true } = {}) {
  if (!host || typeof host.querySelector !== "function") return null;
  const node = host.querySelector(
    'script[type="application/json"][data-rnr-props], template[data-rnr-props]'
  );
  if (!node) return null;

  const raw = node.tagName === "TEMPLATE" ? node.innerHTML || node.textContent : node.textContent;
  const parsed = safeJsonParse(raw, null);
  if (!parsed || typeof parsed !== "object") {
    if (consume) { try { node.remove(); } catch {} }
    return null;
  }

  const props = parsed.props && typeof parsed.props === "object" ? parsed.props : (parsed.props === undefined ? parsed : null);
  const state = parsed.state && typeof parsed.state === "object" ? parsed.state : null;
  const hydrate = parsed.hydrate === true;

  if (consume) { try { node.remove(); } catch {} }
  return { props: props || null, state, hydrate };
}

function hasMeaningfulChildren(node, { ignoreJsonScripts = true } = {}) {
  if (!node) return false;
  const children = node.childNodes ? Array.from(node.childNodes) : [];
  for (let i = 0; i < children.length; i++) {
    const c = children[i];
    if (!c) continue;
    if (c.nodeType === 8) continue; // comment
    if (c.nodeType === 3) {
      if (String(c.textContent || "").trim()) return true;
      continue;
    }
    if (c.nodeType === 1) {
      const el = /** @type {Element} */ (c);
      if (
        ignoreJsonScripts &&
        el.tagName === "SCRIPT" &&
        el.getAttribute("type") === "application/json" &&
        (el.hasAttribute("data-rnr-props") || el.hasAttribute("data-rnr-state"))
      ) {
        continue;
      }
      return true;
    }
  }
  return false;
}

function hasDOM() {
  return typeof window !== "undefined" && typeof document !== "undefined";
}

function toKebab(str) {
  return String(str)
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/[\s_]+/g, "-")
    .toLowerCase();
}

function isCustomElementTag(tag) {
  // Custom elements MUST contain a dash.
  return typeof tag === "string" && tag.includes("-");
}

function upgradeProperty(el, prop) {
  if (!el) return;
  if (Object.prototype.hasOwnProperty.call(el, prop)) {
    const value = el[prop];
    try { delete el[prop]; } catch {}
    el[prop] = value;
  }
}

function normalizeShadowOption(shadow) {
  if (shadow === false) return { enabled: false, mode: null, delegatesFocus: false };
  if (shadow === true || shadow == null) return { enabled: true, mode: "open", delegatesFocus: false };
  if (typeof shadow === "object") {
    return {
      enabled: true,
      mode: shadow.mode === "closed" ? "closed" : "open",
      delegatesFocus: !!shadow.delegatesFocus,
    };
  }
  return { enabled: true, mode: "open", delegatesFocus: false };
}

function normalizePropDef(key, raw) {
  // Short forms:
  //   props: ['foo', 'bar']
  //   props: { count: Number, enabled: Boolean }
  //   props: { user: 'json' }
  // Long form:
  //   props: { count: { type:Number, default:0, reflect:true, attr:'count' } }
  if (raw == null) return { type: "any" };
  if (raw === String || raw === Number || raw === Boolean || raw === Object || raw === Array) return { type: raw };
  if (typeof raw === "function") return { type: raw };
  if (typeof raw === "string") return { type: raw };
  if (typeof raw === "object") {
    const out = Object.assign({ type: "any" }, raw);
    if (!out.attr && out.attribute) out.attr = out.attribute;
    if (!out.attr && out.reflect === true) out.attr = toKebab(key);
    return out;
  }
  return { type: "any" };
}

function normalizePropsSchema(schema) {
  /** @type {Record<string, any>} */
  const propDefs = Object.create(null);
  /** @type {Record<string, string>} */
  const attrToProp = Object.create(null);
  /** @type {Record<string, string>} */
  const propToAttr = Object.create(null);

  if (Array.isArray(schema)) {
    for (let i = 0; i < schema.length; i++) {
      const key = String(schema[i]);
      const def = normalizePropDef(key, String);
      propDefs[key] = def;
      const attr = def.attr || toKebab(key);
      attrToProp[attr] = key;
      propToAttr[key] = attr;
    }
    return { propDefs, attrToProp, propToAttr };
  }

  if (schema && typeof schema === "object") {
    for (const key in schema) {
      const def = normalizePropDef(key, schema[key]);
      propDefs[key] = def;
      const attr = def.attr || toKebab(key);
      attrToProp[attr] = key;
      propToAttr[key] = attr;
    }
  }

  return { propDefs, attrToProp, propToAttr };
}

function parseAttributeValue(raw, def) {
  if (typeof def.parse === "function") {
    try { return def.parse(raw); } catch { return def.default; }
  }

  const t = def.type;
  if (t === Boolean || t === "boolean") return raw !== null;

  if (raw === null || raw === undefined) return def.default;

  if (t === Number || t === "number") {
    const n = Number(raw);
    return Number.isFinite(n) ? n : def.default;
  }

  if (t === Object || t === Array || t === "json") {
    try { return JSON.parse(String(raw)); } catch { return def.default; }
  }

  // default: string/any
  return String(raw);
}

function serializeAttributeValue(value, def) {
  if (typeof def.serialize === "function") {
    try { return def.serialize(value); } catch { return null; }
  }

  const t = def.type;
  if (t === Boolean || t === "boolean") return value ? "" : null;
  if (value === null || value === undefined) return null;

  if (t === Object || t === Array || t === "json") {
    try { return JSON.stringify(value); } catch { return null; }
  }

  return String(value);
}

function buildEmitter(host) {
  return function emit(type, detail, init = {}) {
    try {
      host.dispatchEvent(
        new CustomEvent(String(type), {
          detail,
          bubbles: init.bubbles !== false,
          composed: init.composed !== false,
          cancelable: !!init.cancelable,
        })
      );
    } catch {}
  };
}

function takeLightDomSlots(host, { preserveLightDom = false } = {}) {
  /** @type {Record<string, Node[]>} */
  const buckets = Object.create(null);

  if (!host) return Object.create(null);

  const nodes = Array.from(host.childNodes);
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    // ignore empty whitespace nodes by default
    if (n.nodeType === 3 && String(n.textContent || "").trim() === "") continue;

    let name = "default";
    if (n.nodeType === 1) {
      const attr = /** @type {Element} */ (n).getAttribute("slot");
      if (attr) name = attr;
    }
    if (!buckets[name]) buckets[name] = [];
    buckets[name].push(n);
  }

  if (!preserveLightDom) {
    for (let i = 0; i < nodes.length; i++) {
      try { host.removeChild(nodes[i]); } catch {}
    }
  }

  /** @type {Record<string, ()=>Node[]>} */
  const out = Object.create(null);
  for (const k in buckets) {
    const arr = buckets[k];
    out[k] = () => arr;
  }
  return out;
}

let _compileAll = null;
async function getCompileAll() {
  if (_compileAll) return _compileAll;
  const mod = await import("../libs/compile-all.js");
  _compileAll = mod.compileAll;
  return _compileAll;
}

let _createLiveDomAdapter = null;
async function getLiveDomAdapterFactory() {
  if (_createLiveDomAdapter) return _createLiveDomAdapter;
  const mod = await import("../libs/liveDomAdapter.js");
  _createLiveDomAdapter = mod.createLiveDomAdapter;
  return _createLiveDomAdapter;
}

const ENGINE_KEY = Symbol.for("RawNodeReactive.__BladeEngine__");
async function getBladeEngine(config = {}) {
  if (G[ENGINE_KEY]) return G[ENGINE_KEY];
  const mod = await import("../core/Engine.js");
  const Engine = mod.VanillaBlade || mod.default || mod.Engine;
  if (!Engine) throw new Error("[webComponent] Could not import Blade engine from ../core/Engine.js");
  G[ENGINE_KEY] = new Engine(config);
  return G[ENGINE_KEY];
}

async function loadBladeView(viewName) {
  const mod = await import("../core/ViewLoader.js");
  if (typeof mod.loadView !== "function") throw new Error("[webComponent] ViewLoader.loadView missing");
  return mod.loadView(viewName);
}

/**
 * Define a Custom Element powered by RawNode Reactive.
 *
 * @param {string} tag
 * @param {any} componentOrDefinition - createComponent() factory, or a component definition object.
 * @param {object} [options]
 * @param {object|Array<string>} [options.props]
 * @param {boolean|{mode?:'open'|'closed',delegatesFocus?:boolean}} [options.shadow]
 * @param {'native'|'manual'} [options.slots] - default: 'native' when shadow enabled, else 'manual'
 * @param {boolean} [options.compileSlots] - compile directives in light DOM slot content
 * @param {string|(()=>string)} [options.style] - CSS string (scoped via styleScope)
 * @param {string} [options.view] - If set, renders a Blade view from resources/views/* (via ViewLoader)
 * @param {'microtask'|'raf'|'idle'} [options.schedule] - used for LiveDOM morphing (Blade view mode)
 * @param {any} [options.engine] - optional engine instance (Blade view mode)
 */
export function defineWebComponent(tag, componentOrDefinition, options = {}) {
  if (!hasDOM()) {
    // SSR-safe no-op.
    return null;
  }
  if (!isCustomElementTag(tag)) throw new Error(`[webComponent] "${tag}" is not a valid custom element tag (must include a dash)`);
  if (typeof customElements === "undefined") throw new Error("[webComponent] customElements is not available in this environment");

  // Already defined? return existing.
  const existing = customElements.get(tag);
  if (existing) return existing;

  const ElementClass = createWebComponentClass(tag, componentOrDefinition, options);
  customElements.define(tag, ElementClass);
  try { REGISTRY.set(tag, ElementClass); } catch {}
  return ElementClass;
}

/** Convenience for Blade view custom elements. */
export function defineBladeComponent(tag, viewName, options = {}) {
  return defineWebComponent(tag, null, Object.assign({}, options, { view: viewName }));
}

/** Bulk define: { 'rn-foo': FooComp, 'rn-bar': {template(){...}} } */
export function defineWebComponents(map, commonOptions = {}) {
  if (!map || typeof map !== "object") return;
  for (const tag in map) defineWebComponent(tag, map[tag], commonOptions);
}

export function getWebComponent(tag) {
  if (typeof customElements !== "undefined") return customElements.get(tag) || null;
  return REGISTRY.get(tag) || null;
}

/**
 * Eagerly upgrade + hydrate SSR-rendered RawNode Reactive Web Components already in the DOM.
 *
 * Primary use-case: **streaming HTML** (or any incremental DOM injection)
 * where you want deterministic upgrade timing rather than waiting for the browser’s
 * upgrade queue.
 *
 * Typical usage:
 *   container.insertAdjacentHTML('beforeend', chunkHtml);
 *   hydrateWebComponents(container);
 *
 * Notes:
 * - By default we scan for `[data-rnr-ssr]` (what renderWebComponentToString emits).
 * - Upgrading triggers `connectedCallback()` immediately for already-connected nodes,
 *   which triggers our SSR hydrate-in-place path when SSR markers exist.
 *
 * @param {Document|Element|DocumentFragment|null|undefined} [root]
 * @param {{
 *   selector?: string,
 *   includeRoot?: boolean,
 *   batchSize?: number,
 *   waitForDefine?: boolean,
 *   timeoutMs?: number,
 * }} [options]
 * @returns {Promise<void>|void}
 */
export function hydrateWebComponents(root = (typeof document !== "undefined" ? document : null), options = {}) {
  if (!hasDOM()) return;
  if (!root) return;
  if (typeof customElements === "undefined" || typeof customElements.upgrade !== "function") return;

  const selector =
    typeof options.selector === "string" && options.selector
      ? options.selector
      : "[data-rnr-ssr]";

  const includeRoot = options.includeRoot !== false;

  const batchSize =
    Number.isFinite(options.batchSize) && options.batchSize > 0
      ? Math.floor(options.batchSize)
      : 64;

  const waitForDefine = options.waitForDefine === true;

  const timeoutMs =
    Number.isFinite(options.timeoutMs) && options.timeoutMs > 0
      ? Math.floor(options.timeoutMs)
      : 0;

  const scheduleMicrotask =
    typeof queueMicrotask === "function"
      ? queueMicrotask
      : (fn) => Promise.resolve().then(fn);

  /** @type {any[]} */
  const nodes = [];
  const base = /** @type {any} */ (root);

  // Include root itself if it matches
  try {
    if (includeRoot && base && base.nodeType === 1 && typeof base.matches === "function" && base.matches(selector)) {
      nodes.push(base);
    }
  } catch {}

  // Scan subtree
  try {
    if (base && typeof base.querySelectorAll === "function") {
      nodes.push(...base.querySelectorAll(selector));
    }
  } catch {}

  if (!nodes.length) return waitForDefine ? Promise.resolve() : undefined;

  // De-dupe (preserves first-seen order)
  const uniq = [];
  const seen = new Set();
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (!n || seen.has(n)) continue;
    seen.add(n);
    uniq.push(n);
  }

  const upgradeOne = (el) => {
    try {
      const tag = String(el.tagName || "").toLowerCase();
      if (!tag || tag.indexOf("-") === -1) return null;

      // Defined → upgrade synchronously now (deterministic).
      if (customElements.get(tag)) {
        try { customElements.upgrade(el); } catch {}
        return null;
      }

      // Not defined yet → best-effort: upgrade once it is.
      if (typeof customElements.whenDefined === "function") {
        const p = customElements.whenDefined(tag).then(() => {
          try { customElements.upgrade(el); } catch {}
        });
        if (timeoutMs > 0) return Promise.race([p, new Promise((r) => setTimeout(r, timeoutMs))]);
        return p;
      }
    } catch {}
    return null;
  };

  // Default: don't await definitions; chunk work to avoid long tasks.
  if (!waitForDefine) {
    let i = 0;
    const step = () => {
      const end = Math.min(i + batchSize, uniq.length);
      for (; i < end; i++) upgradeOne(uniq[i]);
      if (i < uniq.length) scheduleMicrotask(step);
    };
    step();
    return;
  }

  // Await mode: resolve once we've attempted to upgrade all discovered nodes.
  return (async () => {
    let i = 0;
    while (i < uniq.length) {
      const end = Math.min(i + batchSize, uniq.length);
      const jobs = [];
      for (; i < end; i++) {
        const p = upgradeOne(uniq[i]);
        if (p && typeof p.then === "function") jobs.push(p);
      }
      if (jobs.length) await Promise.allSettled(jobs);
      if (i < uniq.length) await Promise.resolve(); // yield
    }
  })();
}


/**
 * Built-in async boundary: <rn-suspense>
 *
 * Features:
 * - Can render a Blade view (view="...") or a dynamic module (module="...")
 * - Shows fallback content while awaiting
 * - If the renderer returns an AsyncIterable, progressively morphs streamed chunks
 * - Rebinds RawNode directives after each chunk (compileAll)
 */
export function defineSuspenseElement(tag = "rn-suspense", options = {}) {
  if (!hasDOM()) return null;
  if (!isCustomElementTag(tag)) throw new Error(`[webComponent] Suspense tag must contain a dash: ${tag}`);
  if (typeof HTMLElement === "undefined") throw new Error("[webComponent] HTMLElement is not available");

  // Avoid redefining
  try {
    if (typeof customElements !== "undefined" && customElements.get(tag)) return customElements.get(tag);
  } catch {}

  const shadowOpt = normalizeShadowOption(options.shadow === undefined ? false : options.shadow);
  const scheduleDefault = options.schedule || "microtask";
  const consumeSSR = options.consumeSSRProps !== false;
  const devtoolsEnabled = options.devtools !== false;

  class RawNodeSuspense extends HTMLElement {
    static get observedAttributes() {
      return ["view", "module", "export", "props", "schedule", "mode"];
    }

    constructor() {
      super();
      this.__rnrRoot = null;
      this.__rnrShadow = null;
      this.__rnrUnmount = null;
      this.__rnrToken = 0;
      this.__rnrUnbind = null;
      this.__rnrDevId = null;
      this.__rnrPerf = { renderCount: 0, lastRenderMs: 0, lastRenderedAt: 0 };
    }

    connectedCallback() {
      // Build root
      if (shadowOpt.enabled) {
        this.__rnrShadow = this.shadowRoot || this.attachShadow({ mode: shadowOpt.mode, delegatesFocus: shadowOpt.delegatesFocus });
        let root = this.__rnrShadow.querySelector("[data-rnr-root]");
        if (!root) {
          root = document.createElement("div");
          root.setAttribute("data-rnr-root", "");
          this.__rnrShadow.appendChild(root);
        }
        this.__rnrRoot = root;
      } else {
        this.__rnrRoot = this;
      }

      // DevTools register
      if (devtoolsEnabled) {
        try { this.__rnrDevId = getWcDevTools().register(this, { tag, mode: "suspense" }); } catch {}
      }

      this.__render();
    }

    disconnectedCallback() {
      this.__rnrToken++;
      try { this.__rnrUnbind && this.__rnrUnbind(); } catch {}
      this.__rnrUnbind = null;
      if (devtoolsEnabled) {
        try { getWcDevTools().unregister(this); } catch {}
        this.__rnrDevId = null;
      }
    }

    attributeChangedCallback() {
      this.__render();
    }

    __readProps() {
      // 1) explicit JSON attribute
      const attrRaw = this.getAttribute("props");
      const fromAttr = attrRaw ? safeJsonParse(attrRaw, null) : null;

      // 2) SSR payload script/template (same convention as web components)
      const ssr = readSSRPayload(this, { consume: consumeSSR });
      const fromSSR = ssr && ssr.props && typeof ssr.props === "object" ? ssr.props : null;

      const merged = Object.assign({}, fromAttr || {}, fromSSR || {});
      return merged;
    }

    __readFallback() {
      // Prefer an explicit fallback template
      const tpl = this.querySelector("template[data-fallback], template[slot=\"fallback\"]");
      if (tpl) {
        try {
          return tpl.content ? tpl.content.cloneNode(true) : document.createDocumentFragment();
        } catch {}
      }

      // Otherwise, use current DOM as fallback snapshot
      try {
        const frag = document.createDocumentFragment();
        const kids = Array.from(this.__rnrRoot.childNodes || []);
        for (let i = 0; i < kids.length; i++) frag.appendChild(kids[i].cloneNode(true));
        return frag;
      } catch {
        return null;
      }
    }

    async __render() {
      const root = this.__rnrRoot;
      if (!root) return;

      const my = ++this.__rnrToken;
      const scheduleMode = this.getAttribute("schedule") || scheduleDefault;
      const streamMode = this.getAttribute("mode") || "morph"; // "morph" | "append"

      const props = this.__readProps();
      const viewName = this.getAttribute("view");
      const moduleRef = this.getAttribute("module");
      const exportName = this.getAttribute("export") || "default";

      // fallback
      const fallback = this.__readFallback();
      try {
        if (fallback) {
          root.textContent = "";
          root.appendChild(fallback);
        }
      } catch {}

      try { this.dispatchEvent(new CustomEvent("rnr:suspense:pending", { detail: { view: viewName, module: moduleRef }, bubbles: false, composed: false })); } catch {}

      const t0 = perfNow();

      const compileAll = await getCompileAll();
      const createLiveDomAdapter = await getLiveDomAdapterFactory();
      const adapter = createLiveDomAdapter();

      // Helper: apply a "chunk" (string | Node | DocumentFragment)
      const applyChunk = async (chunk) => {
        if (my !== this.__rnrToken) return;

        if (chunk == null) chunk = "";

        if (streamMode === "append") {
          // Append HTML chunks progressively
          if (typeof chunk === "string") {
            try { root.insertAdjacentHTML("beforeend", chunk); } catch {}
          } else {
            try { root.appendChild(chunk.nodeType ? chunk : document.createTextNode(String(chunk))); } catch {}
          }
        } else {
          // Morph (childrenOnly)
          let frag;
          if (typeof chunk === "string") {
            const tpl = document.createElement("template");
            tpl.innerHTML = chunk;
            frag = tpl.content;
          } else if (chunk && chunk.nodeType) {
            frag = chunk.nodeType === 11 ? chunk : (() => { const f = document.createDocumentFragment(); f.appendChild(chunk); return f; })();
          } else {
            const tpl = document.createElement("template");
            tpl.innerHTML = String(chunk);
            frag = tpl.content;
          }

          try {
            await adapter.morph(root, frag, { morph: { childrenOnly: true }, schedule: scheduleMode });
          } catch {
            try {
              root.textContent = "";
              root.appendChild(frag);
            } catch {}
          }
        }

        // Rebind directives after each chunk
        try { this.__rnrUnbind && this.__rnrUnbind(); } catch {}
        try {
          const $emit = (name, detail) => {
            try { this.dispatchEvent(new CustomEvent(String(name), { detail, bubbles: false, composed: false })); } catch {}
          };
          this.__rnrUnbind = compileAll(root, Object.assign({ $host: this, $el: this, $emit }, props));
        } catch {}
      };

      // Resolve renderer
      let out;
      if (viewName) {
        const engine =
          options.engine && typeof options.engine === "object" && typeof options.engine._executeView === "function"
            ? options.engine
            : await getBladeEngine(options.engineConfig || {});
        const viewFn = await loadBladeView(String(viewName));
        const ctx = Object.assign({ $host: this, $el: this }, props);
        out = await engine._executeView(viewFn, ctx);
      } else if (moduleRef) {
        const mod = await import(/* @vite-ignore */ String(moduleRef));
        const fn = (mod && (mod[exportName] || mod.default || mod.render)) || null;
        if (typeof fn !== "function") throw new Error(`[rn-suspense] module '${moduleRef}' has no export '${exportName}'/default/render()`);
        out = fn({ props, host: this, el: this });
        if (out && typeof out.then === "function") out = await out;
      } else {
        out = "";
      }

      // Stream support
      if (out && typeof out === "object" && typeof out[Symbol.asyncIterator] === "function") {
        for await (const chunk of out) {
          if (my !== this.__rnrToken) return;
          await applyChunk(chunk);
        }
      } else {
        await applyChunk(out);
      }

      const dt = perfNow() - t0;
      this.__rnrPerf.renderCount++;
      this.__rnrPerf.lastRenderMs = dt;
      this.__rnrPerf.lastRenderedAt = Date.now();

      if (devtoolsEnabled) {
        try {
          getWcDevTools().update(this, {
            renderCount: this.__rnrPerf.renderCount,
            lastRenderMs: dt,
            lastRenderedAt: this.__rnrPerf.lastRenderedAt,
            props: Object.assign({}, props),
          });
        } catch {}
      }

      try { this.dispatchEvent(new CustomEvent("rnr:suspense:resolved", { detail: { ms: dt }, bubbles: false, composed: false })); } catch {}
    }
  }

  try {
    if (typeof customElements !== "undefined") customElements.define(tag, RawNodeSuspense);
    else REGISTRY.set(tag, RawNodeSuspense);
  } catch {}

  return RawNodeSuspense;
}

export function createWebComponentClass(tag, componentOrDefinition, options = {}) {
  if (!hasDOM()) return class {};
  if (typeof HTMLElement === "undefined") throw new Error("[webComponent] HTMLElement is not available");

  const shadowOpt = normalizeShadowOption(options.shadow);
  const slotMode = options.slots || (shadowOpt.enabled ? "native" : "manual");
  const compileSlots = options.compileSlots === true;

  // SSR islands / hydration
  //  - "auto" (default): hydrate when SSR markers/content exist
  //  - false: always client-render
  //  - "always": force hydrate (only use when you guarantee SSR markup exists)
  const hydrateMode =
    options.hydrate === false
      ? false
      : options.hydrate === "always"
      ? "always"
      : options.hydrate === "auto" || options.hydrate === true || options.hydrate == null
      ? "auto"
      : String(options.hydrate);

  const consumeSSRProps = options.consumeSSRProps !== false;

  // Devtools + perf
  const devtoolsEnabled = options.devtools !== false;

  // Form-associated element support
  const formAssociated = options.formAssociated === true;
  const formValueProp = typeof options.formValueProp === "string" ? options.formValueProp : "value";
  const formValueSerializer = typeof options.formValueSerializer === "function" ? options.formValueSerializer : null;

  const { propDefs, attrToProp, propToAttr } = normalizePropsSchema(options.props || {});
  const propKeys = Object.keys(propDefs);
  const observedAttributes = Object.keys(attrToProp);

  const isBlade = typeof options.view === "string" && options.view.length > 0;

  // Normalize component factory if this is a component-backed element.
  /** @type {any} */
  let factory = null;
  if (!isBlade) {
    if (componentOrDefinition && typeof componentOrDefinition.mount === "function") {
      factory = componentOrDefinition;
    } else if (componentOrDefinition && typeof componentOrDefinition === "object" && typeof componentOrDefinition.template === "function") {
      factory = createComponent(componentOrDefinition);
    } else {
      throw new TypeError(`[webComponent] defineWebComponent(${tag}) expects a createComponent() factory or a {template(ctx){...}} definition`);
    }
  }

  class RawNodeElement extends HTMLElement {
    static get observedAttributes() {
      return observedAttributes;
    }

    constructor() {
      super();

      /** @type {Record<string, any>} */
      this.__rnrProps = Object.create(null);
      /** @type {Record<string, any>} */
      this.__rnrPending = Object.create(null);

      this.__rnrMounted = false;
      this.__rnrAttrSync = false;
      this.__rnrUpdateQueued = false;

      this.__rnrShadow = null;
      this.__rnrRoot = null;

      // renderer state
      this.__rnrHandle = null; // createComponent handle
      this.__rnrBlade = null;  // { stop, unbind, data }

      // SSR / hydration payload (parsed from <script type="application/json" data-rnr-props>)
      this.__rnrSSR = null;
      this.__rnrHydrate = false;

      // Devtools/perf counters (cheap; used only when devtoolsEnabled)
      this.__rnrPerf = {
        mountCount: 0,
        updateCount: 0,
        renderCount: 0,
        lastUpdateMs: 0,
        lastRenderMs: 0,
        lastUpdatedAt: 0,
        lastRenderedAt: 0,
      };
      this.__rnrDevId = null;

      // Form-associated custom elements
      this.__rnrInternals = null;
      if (formAssociated && typeof this.attachInternals === "function") {
        try { this.__rnrInternals = this.attachInternals(); } catch {}
      }

      // userland convenience
      this.emit = buildEmitter(this);

      // Define props as real properties on the instance.
      for (let i = 0; i < propKeys.length; i++) {
        const key = propKeys[i];
        if (key in this) continue;
        Object.defineProperty(this, key, {
          configurable: true,
          enumerable: true,
          get: () => this.__getProp(key),
          set: (v) => this.__setProp(key, v, { from: "prop" }),
        });
      }
    }

    connectedCallback() {
      if (this.__rnrMounted) return;
      this.__rnrMounted = true;

      // Upgrade any pre-set properties
      for (let i = 0; i < propKeys.length; i++) upgradeProperty(this, propKeys[i]);

      // Build root
      // - Shadow DOM: use (or create) a single [data-rnr-root] container.
      //   If declarative shadow DOM already produced content, we wrap it to preserve SSR markup.
      if (shadowOpt.enabled) {
        // closed shadowRoot: keep private reference
        this.__rnrShadow = this.shadowRoot || this.attachShadow({ mode: shadowOpt.mode, delegatesFocus: shadowOpt.delegatesFocus });

        let root = this.__rnrShadow.querySelector("[data-rnr-root]");
        if (!root) {
          root = document.createElement("div");
          root.setAttribute("data-rnr-root", "");

          // SSR: if the shadow root already has content (declarative shadow DOM),
          // move it into our canonical root container.
          try {
            const existing = Array.from(this.__rnrShadow.childNodes);
            for (let i = 0; i < existing.length; i++) {
              const n = existing[i];
              if (n === root) continue;
              root.appendChild(n);
            }
          } catch {}

          this.__rnrShadow.appendChild(root);
        }
        this.__rnrRoot = root;
      } else {
        this.__rnrRoot = this;
      }

      // Apply style (optional)
      if (options.style) {
        const css = typeof options.style === "function" ? String(options.style()) : String(options.style);

        // styleScope can't mount into a closed shadowRoot (host.shadowRoot is null)
        if (shadowOpt.enabled && shadowOpt.mode === "closed") {
          try {
            const style = document.createElement("style");
            style.textContent = css;
            this.__rnrShadow && this.__rnrShadow.appendChild(style);
          } catch {}
        } else {
          try {
            const scope = styleScope(css, { mode: shadowOpt.enabled ? "shadow" : "attr", name: tag });
            scope.mount(this, { shadow: { open: true } });
          } catch {}
        }
      }

      // Initial props from defaults + attributes + any pre-set property values.
      const initial = this.__collectInitialProps();

      // Decide SSR hydration (SSR islands) after reading SSR payload.
      this.__rnrHydrate = this.__shouldHydrate();

      // Mount renderer
      if (isBlade) {
        this.__mountBlade(initial);
      } else {
        this.__mountComponent(factory, initial, slotMode);
      }

      // Form-associated sync (initial)
      try { this.__syncFormValue(); } catch {}

      // DevTools register
      if (devtoolsEnabled) {
        try {
          const dt = getWcDevTools();
          this.__rnrPerf.mountCount++;
          this.__rnrDevId = dt.register(this, {
            tag,
            mode: isBlade ? "blade" : "component",
            mountCount: this.__rnrPerf.mountCount,
            props: Object.assign({}, initial),
            state: this.__rnrSSR && this.__rnrSSR.state ? this.__rnrSSR.state : null,
          });
        } catch {}
      }

      try { this.dispatchEvent(new CustomEvent("rnr:connected", { detail: { tag }, bubbles: false, composed: false })); } catch {}
    }

    disconnectedCallback() {
      this.__rnrMounted = false;
      this.__rnrUpdateQueued = false;

      // Unmount component-backed renderer
      try {
        if (this.__rnrHandle && typeof this.__rnrHandle.unmount === "function") {
          this.__rnrHandle.unmount();
        }
      } catch {}
      this.__rnrHandle = null;

      // Unmount Blade-backed renderer
      try {
        if (this.__rnrBlade) {
          try { this.__rnrBlade.stop && this.__rnrBlade.stop(); } catch {}
          try { this.__rnrBlade.unbind && this.__rnrBlade.unbind(); } catch {}
          try { this.__rnrBlade.unbindSlots && this.__rnrBlade.unbindSlots(); } catch {}
        }
      } catch {}
      this.__rnrBlade = null;

      // DevTools unregister
      if (devtoolsEnabled) {
        try { getWcDevTools().unregister(this); } catch {}
        this.__rnrDevId = null;
      }

      try { this.dispatchEvent(new CustomEvent("rnr:disconnected", { bubbles: false, composed: false })); } catch {}
    }

    attributeChangedCallback(name, oldValue, newValue) {
      if (this.__rnrAttrSync) return;
      if (oldValue === newValue) return;

      const prop = attrToProp[name];
      if (!prop) return;

      const def = propDefs[prop] || {};
      const parsed = parseAttributeValue(newValue, def);
      this.__setProp(prop, parsed, { from: "attr", reflect: false });
    }

    __getProp(key) {
      // Blade renderer keeps the reactive props bag inside __rnrBlade.data.
      if (this.__rnrBlade && this.__rnrBlade.data) return this.__rnrBlade.data[key];
      if (this.__rnrProps) return this.__rnrProps[key];
      return undefined;
    }

    __setProp(key, value, { from = "prop", reflect = true } = {}) {
      // If we aren't connected yet, stash in pending.
      if (!this.__rnrMounted) {
        this.__rnrPending[key] = value;
        if (reflect) this.__reflectPropToAttr(key, value);
        return;
      }

      // Blade: write straight into reactive data.
      if (this.__rnrBlade && this.__rnrBlade.data) {
        try { this.__rnrBlade.data[key] = value; } catch {}
        if (reflect && from !== "attr") this.__reflectPropToAttr(key, value);
        try { this.__syncFormValue(key); } catch {}
        return;
      }

      // Component: stage into props bag + schedule update.
      this.__rnrProps[key] = value;
      if (reflect && from !== "attr") this.__reflectPropToAttr(key, value);
      try { this.__syncFormValue(key); } catch {}
      this.__queueUpdate();
    }

    __reflectPropToAttr(key, value) {
      const def = propDefs[key];
      if (!def || def.reflect !== true) return;
      const attr = propToAttr[key] || toKebab(key);
      const next = serializeAttributeValue(value, def);

      try {
        this.__rnrAttrSync = true;
        if (next === null) {
          if (this.hasAttribute(attr)) this.removeAttribute(attr);
        } else {
          if (this.getAttribute(attr) !== next) this.setAttribute(attr, next);
        }
      } catch {}
      finally {
        this.__rnrAttrSync = false;
      }
    }

    __collectInitialProps() {
      /** @type {Record<string, any>} */
      const out = Object.create(null);

      // defaults
      for (let i = 0; i < propKeys.length; i++) {
        const k = propKeys[i];
        const def = propDefs[k] || {};
        if (def.default !== undefined) out[k] = typeof def.default === "function" ? def.default() : def.default;
      }

      // attributes
      for (let i = 0; i < observedAttributes.length; i++) {
        const attr = observedAttributes[i];
        const prop = attrToProp[attr];
        const def = propDefs[prop] || {};
        const raw = this.getAttribute(attr);

        // For boolean, presence means true.
        if ((def.type === Boolean || def.type === "boolean") && this.hasAttribute(attr)) {
          out[prop] = true;
        } else if (raw !== null) {
          out[prop] = parseAttributeValue(raw, def);
        }
      }

      // SSR payload (script/template) overrides defaults/attrs.
      // This is what enables "SSR islands": server can embed initial props/state.
      try {
        const ssr = readSSRPayload(this, { consume: consumeSSRProps });
        this.__rnrSSR = ssr;
        if (ssr && ssr.props && typeof ssr.props === "object") {
          Object.assign(out, ssr.props);
        }
      } catch {
        this.__rnrSSR = null;
      }

      // pending explicit properties override
      for (const k in this.__rnrPending) out[k] = this.__rnrPending[k];
      this.__rnrPending = Object.create(null);

      return out;
    }

    __shouldHydrate() {
      // Force off
      if (hydrateMode === false) return false;
      // Force on (advanced)
      if (hydrateMode === "always") return true;

      // Auto: explicit SSR markers win
      try {
        if (this.__rnrSSR && this.__rnrSSR.hydrate === true) return true;
        if (this.hasAttribute("data-rnr-ssr")) return true;
        if (this.hasAttribute("data-rnr-hydrate") || this.hasAttribute("data-rnr-hydrated")) return true;
      } catch {}

      // Auto: treat existing meaningful children as SSR markup
      return hasMeaningfulChildren(this.__rnrRoot, { ignoreJsonScripts: true });
    }

    __syncFormValue(changedKey) {
      if (!formAssociated || !this.__rnrInternals) return;
      if (changedKey && changedKey !== formValueProp) return;

      let value = this.__getProp(formValueProp);
      if (formValueSerializer) {
        try { value = formValueSerializer(value, this); } catch {}
      } else {
        if (value == null) value = null;
        else if (typeof value === "string") value = value;
        else if (typeof value === "number" || typeof value === "boolean") value = String(value);
        else {
          try { value = JSON.stringify(value); } catch { value = String(value); }
        }
      }

      try { this.__rnrInternals.setFormValue(value); } catch {}
    }

    // Form-associated callbacks (native custom element forms)
    formAssociatedCallback(form) {
      try { this.__rnrForm = form || null; } catch {}
    }

    formDisabledCallback(disabled) {
      try {
        if (disabled) this.setAttribute("disabled", "");
        else this.removeAttribute("disabled");
      } catch {}
    }

    formResetCallback() {
      // Reset value prop to its default if defined
      const def = propDefs[formValueProp] || {};
      const dv = def.default !== undefined ? (typeof def.default === "function" ? def.default() : def.default) : null;
      try { this.__setProp(formValueProp, dv, { from: "form", reflect: true }); } catch {}
    }

    formStateRestoreCallback(state /*, mode */) {
      // Restore value prop
      try { this.__setProp(formValueProp, state, { from: "form", reflect: true }); } catch {}
    }

    setValidity(flags = {}, message = "", anchor = null) {
      if (!this.__rnrInternals || typeof this.__rnrInternals.setValidity !== "function") return;
      try { this.__rnrInternals.setValidity(flags, message, anchor); } catch {}
    }

    setCustomValidity(message = "") {
      if (!this.__rnrInternals || typeof this.__rnrInternals.setValidity !== "function") return;
      try { this.__rnrInternals.setValidity(message ? { customError: true } : {}, message); } catch {}
    }

    __queueUpdate() {
      if (this.__rnrUpdateQueued) return;
      this.__rnrUpdateQueued = true;

      queueMicrotask(() => {
        this.__rnrUpdateQueued = false;
        if (!this.__rnrMounted) return;

        try {
          if (this.__rnrHandle && typeof this.__rnrHandle.update === "function") {
            // Pass a fresh object reference so signal setters always see a change.
            const next = Object.assign({}, this.__rnrProps);
            this.__rnrProps = next;
            const t0 = perfNow();
            this.__rnrHandle.update(next);
            const dt = perfNow() - t0;

            // perf counters
            this.__rnrPerf.updateCount++;
            this.__rnrPerf.lastUpdateMs = dt;
            this.__rnrPerf.lastUpdatedAt = Date.now();

            // devtools
            if (devtoolsEnabled) {
              try {
                getWcDevTools().update(this, {
                  updateCount: this.__rnrPerf.updateCount,
                  lastUpdateMs: dt,
                  lastUpdatedAt: this.__rnrPerf.lastUpdatedAt,
                  props: Object.assign({}, next),
                });
              } catch {}
            }
            try {
              this.dispatchEvent(new CustomEvent("rnr:updated", { detail: { props: next, ms: dt }, bubbles: false, composed: false }));
            } catch {}
          }
        } catch {}
      });
    }

    __mountComponent(componentFactory, initialProps, slotMode) {
      const root = this.__rnrRoot;
      if (!root) return;

      const emit = this.emit;
      const parentCtx = { $host: this, $emit: emit, emit };

      // Slot strategy
      const useNativeSlots = slotMode === "native";
      const slots = useNativeSlots
        ? Object.create(null)
        : (this.__rnrHydrate ? Object.create(null) : takeLightDomSlots(this, { preserveLightDom: false }));

      // runtime.nativeSlots prevents createComponent from replacing <slot> tags (for real Shadow DOM slots)
      const runtime = {
        parentCtx,
        nativeSlots: useNativeSlots,
        hydrate: !!this.__rnrHydrate,
        ssr: this.__rnrSSR && this.__rnrSSR.state ? { state: this.__rnrSSR.state } : null,
      };

      try {
        this.__rnrProps = Object.assign({}, initialProps);
        this.__rnrHandle = componentFactory.mount(root, this.__rnrProps, slots, runtime);
      } catch (e) {
        try { console.error(`[webComponent:${tag}] mount failed`, e); } catch {}
      }

      // Optionally compile directives in the light DOM slot content
      if (compileSlots && useNativeSlots) {
        getCompileAll()
          .then((compileAll) => {
            try {
              if (!this.__rnrHandle || !this.__rnrHandle.ctx) return;
              const unbind = compileAll(this, this.__rnrHandle.ctx);
              this.__rnrBlade = this.__rnrBlade || {};
              this.__rnrBlade.unbindSlots = unbind;
            } catch {}
          })
          .catch(() => {});
      }

      try { this.dispatchEvent(new CustomEvent("rnr:mounted", { bubbles: false, composed: false })); } catch {}
    }

    __mountBlade(initialProps) {
      const root = this.__rnrRoot;
      if (!root) return;
      const viewName = String(options.view);

      // Blade mode is async (lazy imports). We intentionally don't block connectedCallback.
      (async () => {
        try {
          const { reactive, effect, untrack } = await import("../libs/reactivity.js");
          const compileAll = await getCompileAll();
          const createLiveDomAdapter = await getLiveDomAdapterFactory();

          const engine =
            options.engine && typeof options.engine === "object" && typeof options.engine._executeView === "function"
              ? options.engine
              : await getBladeEngine(options.engineConfig || {});

          // reactive data bag (prop writes trigger rerenders)
          const data = reactive(Object.assign({}, initialProps, {
            $host: this,
            $el: this,
            $emit: this.emit,
          }));

          // Give Blade engine store if present
          try { if (engine && engine.store) data.$store = engine.store; } catch {}

          const viewFn = await loadBladeView(viewName);

          // Proxy with Engine-like behavior for signals/computed and env bridging.
          const reactiveCache = new WeakMap();
          const viewProxy = new Proxy(data, {
            get(target, prop, receiver) {
              try {
                if (prop === "$store") return target.$store;
                if (target.__env && prop in target.__env) return target.__env[prop];

                const val = Reflect.get(target, prop, receiver);

                // Effect-shim signals/computed are functions with .set or ._isComputed
                if (typeof val === "function" && ("set" in val || val._isComputed)) return val();

                // Deep reactive wrapping (Engine parity)
                if (val && typeof val === "object") {
                  if (reactiveCache.has(val)) return reactiveCache.get(val);
                  const rx = reactive(val);
                  reactiveCache.set(val, rx);
                  return rx;
                }

                return val;
              } catch {
                return undefined;
              }
            },
          });

          // Ensure env helpers are installed (idempotent)
          try { engine._setupEnv(data, viewProxy); } catch {}

          const adapter = createLiveDomAdapter();
          const scheduleMode = options.schedule || "microtask";

          let unbind = null;
          let unbindSlots = null;
          let renderToken = 0;

          // Optional: compile light DOM directives too (slot content)
          if (options.compileSlots) {
            try { unbindSlots = compileAll(this, viewProxy); } catch {}
          }

          const hydrating = !!this.__rnrHydrate;
          let didHydrate = false;

          const stop = effect(async () => {
            const my = ++renderToken;
            const t0 = perfNow();

            let res = await engine._executeView(viewFn, viewProxy);

            // Minimal layout support: if a view returns {layout, sections}
            if (res && typeof res === "object" && res.layout) {
              try {
                const layoutFn = await loadBladeView(res.layout);
                const layoutCtx = Object.create(viewProxy);
                layoutCtx.__sections = res.sections || {};
                res = await engine._executeView(layoutFn, layoutCtx);
              } catch {}
            }

            if (my !== renderToken) return;

            // SSR islands: on first run, bind directives into existing SSR DOM without morphing.
            // We still execute the view function above to establish reactive dependencies.
            if (hydrating && !didHydrate && hasMeaningfulChildren(root, { ignoreJsonScripts: true })) {
              didHydrate = true;

              // Bind directives on the SSR HTML in-place.
              try { unbind && unbind(); } catch {}
              try { unbind = compileAll(root, viewProxy); } catch {}

              const dt = perfNow() - t0;
              this.__rnrPerf.renderCount++;
              this.__rnrPerf.lastRenderMs = dt;
              this.__rnrPerf.lastRenderedAt = Date.now();

              if (devtoolsEnabled) {
                try {
                  const propsSnap = untrack(() => {
                    try { return Object.assign({}, data); } catch { return {}; }
                  });
                  getWcDevTools().update(this, {
                    renderCount: this.__rnrPerf.renderCount,
                    lastRenderMs: dt,
                    lastRenderedAt: this.__rnrPerf.lastRenderedAt,
                    props: propsSnap,
                    state: this.__rnrSSR && this.__rnrSSR.state ? this.__rnrSSR.state : null,
                  });
                } catch {}
              }

              try {
                this.dispatchEvent(new CustomEvent("rnr:hydrated", { detail: { ms: dt }, bubbles: false, composed: false }));
              } catch {}
              return;
            }

            const html = res == null ? "" : String(res);
            const tpl = document.createElement("template");
            tpl.innerHTML = html;

            // childrenOnly morph keeps <slot> tags intact inside the shadow root (native slots supported)
            try {
              await adapter.morph(root, tpl.content, { morph: { childrenOnly: true }, schedule: scheduleMode });
            } catch {
              // Fallback: synchronous replace
              try {
                root.textContent = "";
                root.appendChild(tpl.content);
              } catch {}
            }

            // Rebind directives after each morph
            try { unbind && unbind(); } catch {}
            try { unbind = compileAll(root, viewProxy); } catch {}

            const dt = perfNow() - t0;
            this.__rnrPerf.renderCount++;
            this.__rnrPerf.lastRenderMs = dt;
            this.__rnrPerf.lastRenderedAt = Date.now();

            if (devtoolsEnabled) {
              try {
                const propsSnap = untrack(() => {
                  try { return Object.assign({}, data); } catch { return {}; }
                });
                getWcDevTools().update(this, {
                  renderCount: this.__rnrPerf.renderCount,
                  lastRenderMs: dt,
                  lastRenderedAt: this.__rnrPerf.lastRenderedAt,
                  props: propsSnap,
                  state: this.__rnrSSR && this.__rnrSSR.state ? this.__rnrSSR.state : null,
                });
              } catch {}
            }

            try {
              this.dispatchEvent(new CustomEvent("rnr:rendered", { detail: { ms: dt }, bubbles: false, composed: false }));
            } catch {}
          });

          this.__rnrBlade = {
            data,
            viewProxy,
            stop,
            unbind: () => { try { unbind && unbind(); } catch {} },
            unbindSlots: () => { try { unbindSlots && unbindSlots(); } catch {} },
          };

          this.__rnrProps = data;

          try { this.dispatchEvent(new CustomEvent("rnr:mounted", { bubbles: false, composed: false })); } catch {}
        } catch (e) {
          try { console.error(`[webComponent:${tag}] blade mount failed`, e); } catch {}
        }
      })();
    }
  }

  // Optional: nicer name in DevTools
  try {
    Object.defineProperty(RawNodeElement, "name", { value: `RawNodeElement_${tag.replace(/\W+/g, "_")}` });
  } catch {}

  // Form-associated custom elements support
  if (formAssociated) {
    try {
      Object.defineProperty(RawNodeElement, "formAssociated", { value: true });
    } catch {
      try { RawNodeElement.formAssociated = true; } catch {}
    }
  }

  return RawNodeElement;
}
```



8. effect-shim.js: resources/assets/js/reactive/component/effect-shim.js: 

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


9. ssr.js: resources/assets/js/reactive/component/ssr.js: 

```js
/* eslint-env es2020 */
// resources/assets/js/reactive/component/ssr.js

// Shared helpers (SSR-safe)
import { escapeHtml } from "../libs/helpers.js"; // escaping primitives.  (safe for Node)
// import { scopeCssForSSR } from "./styleScope.js"; // stable scoping IDs (same as current)
import { styleScope } from './styleScope.js';

// ─────────────────────────────────────────────────────────────────────────────
// Types (JSDoc) — small and local to keep TS optional
// ─────────────────────────────────────────────────────────────────────────────
/**
 * @typedef {Object} SSRIslands
 * @property {string} selector
 * @property {string} module
 * @property {any} [props]
 */

/**
 * @typedef {Object} SSROptions
 * @property {string} [url='/']
 * @property {Record<string,string>} [headers]
 * @property {string} [lang]
 * @property {'ltr'|'rtl'} [dir]
 * @property {Array<string|Record<string,string>>} [meta]
 * @property {Array<Record<string,string>>} [links]
 * @property {Array<{href:string, as:string, type?:string, crossorigin?:''|'anonymous'|'use-credentials'}>} [preloads]
 * @property {string} [nonce]
 * @property {boolean} [inlineCriticalCss=false]
 * @property {Record<string,any>} [data]
 * @property {Array<SSRIslands>} [islands]
 * @property {(data:any)=>string} [serialize]
 */

// ─────────────────────────────────────────────────────────────────────────────
// Public API — server side
// ─────────────────────────────────────────────────────────────────────────────


// ADDED STARTS 
// --- SSR helper: extract scoped <style> and rewrite with the stable scope id ---
function extractScopedCss(v, scopeName) {
  let html = v == null ? '' : String(v);

  // Support <style scoped> and <style data-scope>
  const re = /<style\s+(?:scoped|data-scope)[^>]*>([\s\S]*?)<\/style>/gi;
  const blocks = html.match(re);
  if (!blocks || blocks.length === 0) return { html, css: '' };

  // Concatenate styles in document order, then remove them from the html
  let cssText = '';
  for (const s of blocks) {
    const body = (s.match(/<style[^>]*>([\s\S]*?)<\/style>/i) || [, ''])[1];
    cssText += (body || '') + '\n';
  }
  html = html.replace(re, '');

  // Ask runtime to derive the SAME id the client will use; server-safe.
  // styleScope() returns a handle whose .attr is ['data-rn-scope', id]
  const scope = styleScope(cssText, { name: scopeName || '' });
  const id = scope && scope.attr ? scope.attr[1] : null;
  const prefix = id ? `[data-rn-scope="${id}"]` : '';

  // Rewrite selectors so styles apply immediately but don’t leak globally.
  const scopedCss = id ? rewriteCssForSSR(cssText, prefix) : cssText;
  return { html, css: scopedCss };
}

/**
 * Server‑side CSS rewriter (sync, tiny).
 * Mirrors the runtime’s attr‑mode prefixing: `[data-rn-scope="<id>"]`
 * and maps :host/:scope/:root to the scope root. DOM‑free.
 */
function rewriteCssForSSR(css, prefix) {
  const src = String(css || '');
  let i = 0, out = '';
  const len = src.length;

  const mapSel = (sel) => sel
    .split(',')
    .map(s => s.trim())
    .filter(Boolean)
    .map(s => s
      .replace(/:host\b/g,  prefix)
      .replace(/:scope\b/g, prefix)
      .replace(/:root\b/g,  prefix)
    )
    .map(s => s.startsWith(prefix) ? s : (prefix ? `${prefix} ${s}` : s))
    .join(', ');

  function readBlock() {
    let depth = 1, body = '';
    for (; i < len && depth > 0; i++) {
      const c = src[i], n = src[i + 1];
      if (c === '/' && n === '*') { i += 2; while (i < len && !(src[i] === '*' && src[i+1] === '/')) i++; i += 2; continue; }
      if (c === '{') depth++;
      else if (c === '}') depth--;
      if (depth > 0) body += c;
    }
    return body;
  }

  while (i < len) {
    const c = src[i], n = src[i + 1];
    // skip comments + whitespace
    if (c === '/' && n === '*') { i += 2; while (i < len && !(src[i] === '*' && src[i+1] === '/')) i++; i += 2; continue; }
    if (/\s/.test(c)) { out += c; i++; continue; }

    if (c === '@') {
      // at‑rule with optional block
      const start = i;
      while (i < len && src[i] !== '{' && src[i] !== ';') i++;
      const head = src.slice(start, i);
      if (src[i] === ';') { out += head + ';'; i++; continue; }
      if (src[i] === '{') {
        i++; // skip "{"
        const body = readBlock();
        // rewrite nested one level deep
        const rewritten = body.replace(/([^{}]+)\{([^{}]*)\}/g, (_, sel, b) => `${mapSel(sel)}{${b}}`);
        out += head + '{' + rewritten + '}';
        continue;
      }
    }

    // normal rule
    const selStart = i;
    while (i < len && src[i] !== '{') i++;
    const sel = src.slice(selStart, i).trim();
    if (src[i] !== '{') { out += sel; break; }
    i++; // skip "{"
    const body = readBlock();
    out += mapSel(sel) + '{' + body + '}';
  }

  // Harden against accidental </script> if ever inlined
  return out.replace(/<\/(script)/gi, '<\\/$1');
}


// ADDED ENDS

/**
 * Synchronous HTML render (fast path). If the view is a legacy component factory,
 * we preserve the original behavior and CSS scoping.
 * @param {any} view
 * @param {SSROptions} [options]
 * @returns {{ html:string, head?:string, css?:string, data?:Record<string,any> }}
 */
export function renderToString(view, options = {}) {
    // Legacy factory compatibility (keeps existing behavior)
    const legacy = isLegacyFactory(view);
    if (legacy) {
        return { html: legacyRender(view, options) };
    }

    const ctx = normalizeOptions(options);
    const rendered = toHtml(view, ctx); // string only (safe-by-default)
    const { html, css } = extractScopedCss(rendered, view && view.name ? String(view.name) : "rnr");

    // Document vs fragment: we do not enforce a <html> wrapper; caller decides.
    // However we return head/css/data to enable split injection if desired.
    const head = buildHead(ctx, css);
    const payload = serializeData(ctx);
    const boot = buildCaptureBootstrap(ctx); // CSP-safe capture stub

    const doc =
        head || ctx.lang || ctx.dir
            ? ["<!doctype html>", `<html${ctx.lang ? ` lang="${attr(ctx.lang)}"` : ""}${ctx.dir ? ` dir="${attr(ctx.dir)}"` : ""}>`, "<head>", head, "</head>", "<body>", html, payload, boot, "</body></html>"].join("")
            : // Fragment mode (return the HTML as-is and let caller place head/payload)
              html;

    return {
        html: doc,
        head: head || undefined,
        css: css || undefined,
        data: ctx.data || undefined,
    };
}

/**
 * Progressive streaming renderer (Node core Readable + WHATWG ReadableStream).
 * Head and critical CSS flush first; respects backpressure naturally via async iterator.
 * @param {any} view
 * @param {SSROptions} [options]
 * @returns {Promise<{ node: any, web: ReadableStream, abortController: AbortController }>}
 */
export async function renderToStream(view, options = {}) {
    const ctx = normalizeOptions(options);
    const abortController = new AbortController();

    // Build all static head bits eagerly (small and deterministic).
    const headStr = buildHead(ctx, /*css*/ "");
    const payloadStr = serializeData(ctx);
    const bootStr = buildCaptureBootstrap(ctx);

    // We may need Node's stream only on Node; import lazily to keep the module browserable.
    const Readable = await importNodeReadable();

    // Async generator that yields chunks cooperatively.
    async function* chunks() {
        yield "<!doctype html>";
        yield `<html${ctx.lang ? ` lang="${attr(ctx.lang)}"` : ""}${ctx.dir ? ` dir="${attr(ctx.dir)}"` : ""}>`;
        yield "<head>";
        if (headStr) yield headStr;

        // If inlineCriticalCss is requested, extract now and inline before body.
        let bodyHtml = "";
        if (isLegacyFactory(view)) {
            bodyHtml = legacyRender(view, ctx);
        } else {
            const rendered = toHtml(view, ctx);
            const { html, css } = extractScopedCss(rendered, view && view.name ? String(view.name) : "rnr");
            bodyHtml = html;
            if (ctx.inlineCriticalCss && css) {
                yield `<style data-rnr-critical>${css}</style>`;
            } else {
                // caller may want css separately; we skip inlining here
            }
        }

        yield "</head><body>";

        // Yield body in slices to avoid long tasks (backpressure-aware for Node; cooperative for web)
        const sliceSize = 16 * 1024; // 16KB slices
        for (let i = 0; i < bodyHtml.length; i += sliceSize) {
            if (abortController.signal.aborted) return;
            yield bodyHtml.slice(i, i + sliceSize);
            // Yield to the loop between big chunks
            // (microtask — aligns with our default policy; idle/raf can be added if needed)
            /* eslint-disable no-await-in-loop */
            await Promise.resolve();
            /* eslint-enable no-await-in-loop */
        }

        // Emit bootstrap + data at the end of body so paints are not delayed.
        yield payloadStr;
        yield bootStr;
        yield "</body></html>";
    }

    // Node core stream (if available)
    const node = Readable ? Readable.from(chunks(), { encoding: "utf8" }) : null;

    // WHATWG ReadableStream (edge runtimes, workers)
    const web = new ReadableStream({
        start(controller) {
            const enc = new TextEncoder();
            (async () => {
                try {
                    for await (const c of chunks()) {
                        if (abortController.signal.aborted) break;
                        controller.enqueue(enc.encode(c));
                    }
                    controller.close();
                } catch (e) {
                    try {
                        controller.error(e);
                    } catch {}
                }
            })();
        },
        cancel() {
            try {
                abortController.abort();
            } catch {}
        },
    });

    return { node, web, abortController };
}

/**
 * SSR helper: wrap server-rendered HTML into a Web Component island, with embedded
 * initial props/state for client-side hydration.
 *
 * This pairs with `readSSRPayload()` in the web component runtime, enabling:
 *   - server: <rn-foo>...html...</rn-foo>
 *   - client: upgrade + bind directives in-place (no rerender)
 *
 * @param {string} tag Custom element tag (must include a dash), e.g. "rn-counter"
 * @param {string} [innerHTML] Already-rendered HTML for inside the component
 * @param {{
 *   props?: any,
 *   state?: any,
 *   attrs?: Record<string, any>,
 *   id?: string,
 *   hydrate?: boolean,
 *   shadow?: boolean | { mode?: 'open'|'closed', rootAttr?: string },
 * }} [options]
 */
export function renderWebComponentToString(tag, innerHTML = "", options = {}) {
    const t = String(tag || "").trim();
    if (!t || t.indexOf("-") === -1) throw new Error(`[ssr] Web component tag must contain a dash: ${t}`);

    const hydrate = options.hydrate !== false;
    const attrs = Object.assign({}, options.attrs || null);
    if (options.id) attrs.id = String(options.id);
    if (hydrate && attrs["data-rnr-ssr"] === undefined) attrs["data-rnr-ssr"] = "";

    const attrsStr = Object.keys(attrs || {}).reduce((s, k) => {
        const v = attrs[k];
        if (v === false || v == null) return s;
        if (v === true || v === "") return s + ` ${k}`;
        return s + ` ${k}="${attr(v)}"`;
    }, "");

    const payload = { props: options.props || {}, state: options.state || null };
    const json = safeSerializeJSON(payload);
    const payloadScript = hydrate ? `<script type="application/json" data-rnr-props>${json}</script>` : "";

    const shadowOpt = options.shadow;
    const useShadow = !!shadowOpt;
    if (useShadow) {
        const mode = typeof shadowOpt === "object" && shadowOpt.mode ? String(shadowOpt.mode) : "open";
        const rootAttr =
            typeof shadowOpt === "object" && typeof shadowOpt.rootAttr === "string" && /^[a-zA-Z][\w:-]*$/.test(shadowOpt.rootAttr)
                ? shadowOpt.rootAttr
                : "data-rnr-root";
        const rootAttrStr = rootAttr === "data-rnr-root" ? "data-rnr-root" : rootAttr;
        return `<${t}${attrsStr}><template shadowrootmode="${attr(mode)}"><div ${rootAttrStr}>${innerHTML}</div></template>${payloadScript}</${t}>`;
    }

    return `<${t}${attrsStr}>${innerHTML}${payloadScript}</${t}>`;
}

// ─────────────────────────────────────────────────────────────────────────────
// Public API — client side (browser ESM)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Minimal, attach‑in‑place hydration.
 * - Respects our cooperative schedulers.
 * - Hydrates islands lazily (dynamic import) and replays buffered events in order.
 * - Never re-renders the full page; binds directives and events in place.
 * @param {Element|Document} root
 * @param {{
 *   islands?: Array<SSRIslands>,
 *   schedule?: 'microtask'|'raf'|'idle',
 *   webComponents?: boolean | {
 *     selector?: string,
 *     includeRoot?: boolean,
 *     batchSize?: number,
 *     waitForDefine?: boolean,
 *     timeoutMs?: number,
 *   },
 *   hydrateWebComponents?: boolean | {
 *     selector?: string,
 *     includeRoot?: boolean,
 *     batchSize?: number,
 *     waitForDefine?: boolean,
 *     timeoutMs?: number,
 *   },
 * }} [options]
 */
export function hydrate(root, options = {}) {
    // Launch asynchronously; don't block caller (void return).
    (async () => {
        const G = typeof globalThis !== "undefined" ? globalThis : window;
        const doc = /** @type {Document} */ (root && root.ownerDocument ? root.ownerDocument : typeof document !== "undefined" ? document : null);
        if (!doc) return;

        // Load cooperative tools lazily to keep this file small & browser-friendly.
        let deferEffects = (fn) => fn();
        try {
            const eff = await import("../core/effect-shim.js");
            if (typeof eff.deferEffects === "function") deferEffects = eff.deferEffects; // coalesces effect waves
        } catch {}

        let deferDOM = null;
        try {
            const d = await import("../live/defer-dom.js");
            deferDOM = typeof d.deferDOM === "function" ? d.deferDOM : null;
        } catch {}

        // Compiler / (re)binder for directives/bindings (attach-in-place)
        let compileAll = null;
        try {
            const m = await import("../dom/compile-all.js");
            compileAll = m && (m.compileAll || m.default);
        } catch {}

        const dataEl = doc.getElementById("rnr-data");
        let payload = null;
        try {
            payload = dataEl ? JSON.parse(dataEl.textContent || "{}") : {};
        } catch {
            payload = {};
        }

        const islands = Array.isArray(options.islands) ? options.islands : payload && Array.isArray(payload.islands) ? payload.islands : [];

        // Hydrate the whole root first (fast) to attach static directives.
        const doHydrateRoot = async () => {
            if (!compileAll) return;
            if (deferDOM) {
                await deferDOM(doc, () => compileAll(root, { mode: options.schedule || "microtask" }), { rebootstrap: true });
            } else {
                compileAll(root, { mode: options.schedule || "microtask" });
            }
        };

        // Island loader + event replay
        const replay = G.__RNR && typeof G.__RNR.replayForRoot === "function" ? (sel) => G.__RNR.replayForRoot(sel) : () => {};

        const loadOneIsland = async (it) => {
            const target = doc.querySelector(it.selector);
            if (!target) return;
            // Mark for hydration (so capture stub knows which subtree to replay)
            if (!target.hasAttribute("data-rnr-hydrate")) target.setAttribute("data-rnr-hydrate", it.selector);

            // Lazy import the island module; call the most common hydrators if present.
            let mod = null;
                       try {
                mod = await import(/* @vite-ignore */ it.module);
            } catch {}
            return deferEffects(async () => {

                if (mod) {
                    if (typeof mod.hydrate === "function") {
                        await mod.hydrate(target, it.props || {});
                    } else if (typeof mod.mount === "function") {
                        await mod.mount(target, it.props || {});
                    } else if (typeof mod.default === "function") {
                        await mod.default(target, it.props || {});
                    } else {
                        // Fallback: just (re)bind directives under the island root
                        if (compileAll) compileAll(target, { mode: options.schedule || "microtask" });
                    }
                } else if (compileAll) {
                    compileAll(target, { mode: options.schedule || "microtask" });
                }
                replay(it.selector);
            });
        };

        // Hydration order: root first (fast), then islands (can be concurrent)
          // Hydration order: root first (fast), then islands (can be concurrent)
        await doHydrateRoot();
        await Promise.all(islands.map(loadOneIsland));

        // Deterministic upgrade pass for SSR Web Components (<rn-*>).
        // Enabled by default; disable with: hydrate(root, { webComponents: false })
        // const wcCfg = (options && options.webComponents === undefined) ? options.hydrateWebComponents : options.webComponents;

        // if (wcCfg !== false) {
        //     try {
        //         const wc = await import("../component/webComponent.js");
        //         const hydrateWc = wc && wc.hydrateWebComponents;

        //         if (typeof hydrateWc === "function") {
        //             const opt = wcCfg && typeof wcCfg === "object" ? wcCfg : {};
        //             const ret = hydrateWc(root, opt);
        //             if (ret && typeof ret.then === "function") await ret;
        //         }
        //     } catch {}
        // }
                // Deterministic upgrade pass for SSR Web Components (<rn-*>).
        // Enabled by default; disable with: hydrate(root, { webComponents: false })
        await maybeHydrateWebComponents(root, options);
    })();
}


// ─────────────────────────────────────────────────────────────────────────────
// Helpers (shared)
// ─────────────────────────────────────────────────────────────────────────────


async function maybeHydrateWebComponents(root, options) {
    // Enabled by default; disable with: hydrate(root, { webComponents: false })
    try {
        // Back-compat: allow `{ hydrateWebComponents: ... }` as the old option name.
        const o = options && typeof options === "object" ? options : {};
        const wcCfg = o.webComponents === undefined ? o.hydrateWebComponents : o.webComponents;

        if (wcCfg === false) return;

        const wc = await import("../component/webComponent.js");
        const hydrateWc = wc && wc.hydrateWebComponents;
        if (typeof hydrateWc !== "function") return;

        const opt = wcCfg && typeof wcCfg === "object" ? wcCfg : {};
        const ret = hydrateWc(root, opt);
        if (ret && typeof ret.then === "function") await ret;
    } catch {}
}

function isLegacyFactory(Factory) {
    return Factory && Factory.__rnr && typeof Factory.__setup === "function";
}

// Original minimal SSR path kept intact for legacy factories.
// NOTE: This preserves behavior (including scoped-CSS handling).
function legacyRender(Factory, { url = "/", props = {}, slots = {}, ctx = {} } = {}) {
    const meta = Factory.__rnr;
    const ssrSlots = normalizeSlots(slots);
    const sctx = {
        name: meta.name,
        id: "ssr",
        props,
        slots: ssrSlots,
        provide() {},
        use() {
            return undefined;
        },
        onMount() {},
        onUnmount() {},
        onError() {},
        emit() {},
        on() {
            return () => {};
        },
        schedule: (meta.options && meta.options.schedule) || "microtask",
        url,
    };
    let out = Factory.__setup(props, sctx);
    if (out && typeof out.then === "function") {
        out = ssrSlots.fallback ? ssrSlots.fallback() : "";
    }
    const { html, css } = extractScopedCss(out, meta.name);
    return css ? `<style data-rnr-scope="${escapeHtml(meta.name)}">${css}</style>${html}` : html;
}

function normalizeOptions(opt) {
    const o = Object.assign(
        {
            url: "/",
            headers: {},
            lang: "",
            dir: "",
            meta: [],
            links: [],
            preloads: [],
            nonce: "",
            inlineCriticalCss: false,
            data: {},
            islands: [],
        },
        opt || {}
    );
    return o;
}

function toHtml(view, ctx) {
    if (view == null) return "";
    if (typeof view === "string") return view;
    if (typeof view === "function") {
        const v = safeCall(() => view(ctx));
        return v == null ? "" : String(v);
    }
    return String(view);
}

function extractScopedCssss(v, scopeName) {
    let html = v == null ? "" : String(v);
    // pull out <style scoped>…</style> into CSS text, then scope it
    const m = html.match(/<style\s+scoped[^>]*>([\s\S]*?)<\/style>/gi);
    let cssText = "";
    if (m && m.length) {
        for (const s of m) {
            const body = (s.match(/<style[^>]*>([\s\S]*?)<\/style>/i) || [, ""])[1];
            cssText += body;
        }
        html = html.replace(/<style\s+scoped[^>]*>[\s\S]*?<\/style>/gi, "");
        const scoped = scopeCssForSSR(cssText, scopeName);
        return { html, css: scoped.cssText || "" };
    }
    return { html, css: "" };
}

function buildHead(ctx, cssInline) {
    const parts = [];
    parts.push('<meta charset="utf-8">');
    parts.push('<meta name="viewport" content="width=device-width, initial-scale=1">');

    if (Array.isArray(ctx.meta)) {
        for (const m of ctx.meta) {
            if (typeof m === "string") parts.push(m);
            else if (m && typeof m === "object") {
                const attrs = Object.keys(m)
                    .map((k) => `${k}="${attr(m[k])}"`)
                    .join(" ");
                parts.push(`<meta ${attrs}>`);
            }
        }
    }
    if (Array.isArray(ctx.links)) {
        for (const l of ctx.links) {
            const attrs = Object.keys(l || {})
                .map((k) => `${k}="${attr(l[k])}"`)
                .join(" ");
            parts.push(`<link ${attrs}>`);
        }
    }
    if (Array.isArray(ctx.preloads)) {
        for (const p of ctx.preloads) {
            const attrs = Object.keys(p || {})
                .map((k) => `${k}="${attr(p[k])}"`)
                .join(" ");
            parts.push(`<link rel="preload" ${attrs}>`);
            if (p.as === "script" && p.href) {
                // also emit modulepreload for ESM islands
                parts.push(`<link rel="modulepreload" href="${attr(p.href)}">`);
            }
        }
    }
    // if (ctx.inlineCriticalCss && cssInline) {
    //     parts.push(`<style data-rnr-critical>${cssInline}</style>`);
    // }
     if (ctx.inlineCriticalCss && cssInline) {
   parts.push(`<style data-rn-critical>${cssInline}</style>`);
 }
    return parts.join("");
}

function serializeData(ctx) {
    const data = Object.assign({}, ctx.data || {}, ctx.islands && ctx.islands.length ? { islands: ctx.islands } : {});
    const json = typeof ctx.serialize === "function" ? String(ctx.serialize(data)) : safeSerializeJSON(data);
    return `<script type="application/json" id="rnr-data"${ctx.nonce ? ` nonce="${attr(ctx.nonce)}"` : ""}>${json}</script>`;
}

/**
 * CSP-safe inline capture stub to buffer user events until islands hydrate.
 * The heavy hydrator lives in ESM (this module's hydrate()).
 */
function buildCaptureBootstrap(ctx) {
    // Tiny, no network, nonce'd.
    const code = `(function(){try{
    var W=typeof globalThis!=='undefined'?globalThis:window;
    var D=document;
    var Q=[];                       // queued serialized events
     var REPLAYING=false;            // guard against capturing synthetic events during replay
    var EV=['click','input','change','submit','keydown','keyup','pointerdown','pointerup'];
    function selFor(el){
      if(!el||!el.getAttribute) return '';
      var id=el.getAttribute('id'); if(id) return '#'+id;
      var nm=el.getAttribute('name'); if(nm) return el.tagName.toLowerCase()+'[name="'+nm.replace(/"/g,'\\"')+'"]';
      var cls=el.className&&typeof el.className==='string'?('.'+el.className.trim().split(/\\s+/).join('.')):'';
      return el.tagName?el.tagName.toLowerCase()+cls:'';
    }
    function serialize(e){
      var t=e.target;
      var r={t:e.type,p:[],v:null};
      for(var n=t;n&&n!==D;n=n.parentNode){
        var s=selFor(n); if(s) r.p.push(s);
        if(n.hasAttribute && n.hasAttribute('data-rnr-hydrate')) break; // bound inside island root
      }
      try{ if(t && ('value' in t)) r.v=t.value; }catch(_){}
      return r;
    }
    function pathFind(root, p){
      if(!root||!p||!p.length) return null;
      var cur=root; var i=p.length-1; // walk from inner -> outward target under root
      for(;i>=0;i--){
        var list=(cur.matches && cur.matches(p[i]))?[cur]:Array.prototype.slice.call(cur.querySelectorAll(p[i]));
        if(!list||list.length===0) return null;
        cur=list[0];
      }
      return cur;
    }
    EV.forEach(function(n){
      D.addEventListener(n,function(e){
        if(!e||!e.target) return;
        if(REPLAYING===true) return; // ← prevent recursion
        // only buffer events that happen inside an island subtree
        var node=e.target;
        while(node && node!==D){
          if(node.hasAttribute && node.hasAttribute('data-rnr-hydrate')) { Q.push(serialize(e)); break; }
          node=node.parentNode;
        }
      },{capture:true,passive:true});
    });
    W.__RNR=W.__RNR||{};
    W.__RNR.replayForRoot=function(sel){
      try{
              if(REPLAYING===true) return;
        REPLAYING=true;
        var root=D.querySelector(sel);
        if(!root) return;
        var left=[];
        for(var i=0;i<Q.length;i++){
          var rec=Q[i];
          var el=pathFind(root,rec.p);
          if(!el) { left.push(rec); continue; }
          if(rec.t==='click' && el.click) el.click();
          else if((rec.t==='input'||rec.t==='change') && ('value' in el)){
            try{ el.value=rec.v; }catch(_){}
            try{ el.dispatchEvent(new Event(rec.t,{bubbles:true})); }catch(_){}
          } else {
            try{ el.dispatchEvent(new Event(rec.t,{bubbles:true})); }catch(_){}
          }
        }
        Q=left; // keep any unreplayed (e.g., still not mounted)
      }catch(_){}
       finally{ REPLAYING=false; }
    };
  }catch(_){}})();`;

    return `<script${ctx.nonce ? ` nonce="${attr(ctx.nonce)}"` : ""}>${code}</script>`;
}

// Attr escaping (quotes + specials)
function attr(v) {
    const s = String(v == null ? "" : v);
    return s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function safeSerializeJSON(obj) {
    const json = JSON.stringify(obj == null ? {} : obj);
    // Prevent </script> and other breakers
    return json
        .replace(/</g, "\\u003c")
        .replace(/-->/g, "--\\u003e")
        .replace(/\u2028/g, "\\u2028")
        .replace(/\u2029/g, "\\u2029");
}

function safeCall(fn) {
    try {
        return fn();
    } catch {
        return "";
    }
}

function normalizeSlots(slots) {
    const out = Object.create(null);
    if (!slots) return out;
    Object.keys(slots).forEach((k) => {
        const v = slots[k];
        out[k] = typeof v === "function" ? () => String(v()) : () => String(v);
    });
    return out;
}

// Lazy Node import so browser can still import this module for `hydrate()`.
async function importNodeReadable() {
    try {
        const m = await import("node:stream");
        return (m && (m.Readable || (m.default && m.default.Readable))) || null;
    } catch {
        return null;
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// Tiny IIFE attach for browsers that just want hydrate() as a global.
// This does NOT add any new global singletons on Node.
// ─────────────────────────────────────────────────────────────────────────────
(function attachGlobal() {
    try {
        const g = typeof window !== "undefined" ? window : typeof globalThis !== "undefined" ? globalThis : null;
        if (!g) return;
        g.RawNodeReactiveSSR = g.RawNodeReactiveSSR || {};
        if (typeof g.RawNodeReactiveSSR.hydrate !== "function") g.RawNodeReactiveSSR.hydrate = hydrate;
    } catch {}
})();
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

1. resources/assets/js/reactive/libs/html.js
2. resources/assets/js/reactive/libs/compile-all.js
3. resources/assets/js/reactive/libs/createComponent.js
4. resources/assets/js/reactive/libs/mount.js
5. resources/assets/js/reactive/libs/styleScope.js
6. resources/assets/js/reactive/libs/webComponent.js
7. resources/assets/js/reactive/libs/plugins.js
8. resources/assets/js/reactive/libs/effect-shim.js
9. resources/assets/js/reactive/libs/ssr.js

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


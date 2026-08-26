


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

**Module name:** `Rawnode Reactive Create Component`
**Module path:** `resources/assets/js/reactive/component/component.js`
**Source code:** (provided below)

```js
// resources/assets/js/reactive/component/component.js
/* eslint-env browser, node */
"use strict";

/**
 * resources/assets/js/reactive/component/component.js – public entry surface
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

The full sources codes for these dependencies below are already added to the project files. Also I have shared them with you.

1. html.js: resources/assets/js/reactive/libs/html.js

2. compile-all.js: resources/assets/js/reactive/libs/compile-all.js

3. createComponent.js: resources/assets/js/reactive/component/createComponent.js

4. mount.js: resources/assets/js/reactive/component/mount.js

5. styleScope.js: resources/assets/js/reactive/component/styleScope.js

6. webComponent.js: resources/assets/js/reactive/component/webComponent.js

7. plugins.js: resources/assets/js/reactive/component/plugins.js

8. effect-shim.js: resources/assets/js/reactive/libs/effect-shim.js

9. ssr.js: resources/assets/js/reactive/component/ssr.js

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

1. resources/assets/js/reactive/libs/html.js.js
2. resources/assets/js/reactive/libs/compile-all.js
3. resources/assets/js/reactive/component/createComponent.js

4. resources/assets/js/reactive/component/mount.js
5. resources/assets/js/reactive/component/styleScope.js
6. resources/assets/js/reactive/component/webComponent.js



7. resources/assets/js/reactive/component/plugins.js
8. resources/assets/js/reactive/libs/effect-shim.js
9. resources/assets/js/reactive/component/ssr.js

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


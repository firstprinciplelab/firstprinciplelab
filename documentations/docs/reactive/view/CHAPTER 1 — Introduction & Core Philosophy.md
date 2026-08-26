# **RawNode Reactive — `renderer/view.js` Documentation**

## **CHAPTER 1 — Introduction & Core Philosophy**

*(Production-Grade, Enterprise-Level Documentation)*

---

> Note
> This documentation covers the **single bundled module** at `resources/assets/js/reactive/renderer/view.js` (built `2025-12-15T04:46:09.221Z`). 

---

## **Table of Contents (Full Document)**

* **CHAPTER 1 — Introduction & Core Philosophy**
* **CHAPTER 2 — When to Use It vs Not Use It**
* **CHAPTER 3 — Mental Model (How It Works Internally)**
* **CHAPTER 4 — Quick Start (Minimal Example)**
* **CHAPTER 5 — API Reference (Exhaustive)**
* **CHAPTER 6 — Configuration & Options Deep Dive**
* **CHAPTER 7 — Recipes (Real-World Patterns)**
* **CHAPTER 8 — Performance Characteristics & Optimizations**
* **CHAPTER 9 — Debugging & Troubleshooting**
* **CHAPTER 10 — Security & Safety Notes**
* **CHAPTER 11 — Compatibility**
* **CHAPTER 12 — FAQ**
* **CHAPTER 13 — Reference Appendix**

---

# **1. Introduction**

`renderer/view.js` (“**RawNode Reactive View**”) is RawNode Reactive’s **template + rendering runtime**, designed to turn **declarative templates** into **real DOM nodes** and keep them updated using **fine‑grained reactivity** (signals/effects), without a virtual DOM.

It provides two complementary templating lanes:

1. **`view(templateStr, ctx)`** — a **Blade-inspired** string template compiler + directive binder (`{{ }}`, `@if`, `@foreach`, plus `rn-*`, `@event`, and `:bind` attributes).
2. **`html\`...``** — a **tagged template** engine that returns:

   * **a string on the server**, and
   * **DOM nodes in the browser** (with marker-based binding).

Unlike many frameworks, this module’s “reactivity” is not an add-on: the View layer is built directly on top of:

* `createSignal()` / `createEffect()` / `createMemo()` (fine-grained reactive graph)
* lifecycle hooks: `onCleanup()` and `onMount()`
* `reconcile()` (DOM morphing / patching for efficient updates, especially lists)

The module exports a **single public surface** that includes the View engine *and* the supporting runtime utilities in the same file (signals, store, router, resources, client/socket helpers, SSR helper).

---

# **2. What Problem Does `renderer/view.js` Solve?**

Modern frontend development tends to force you into one of two extremes:

* **Build-heavy frameworks** (compiler, bundler, runtime, virtual DOM)
* **Manual DOM scripting** (verbose updates, brittle state sync, tricky cleanup)

RawNode Reactive View solves a specific set of recurring pain points:

### **✔ Challenge 1 — “I want Blade-like templates on the client.”**

Many teams love Blade-style ergonomics (`{{ }}`, `@if`, `@foreach`) but don’t want a heavy client framework.

✅ Confirmed: `view()` transpiles:

* `{{ expr }}` → `<rn-text data-expr="...">` placeholders
* `@if (cond)` / `@endif` → `<template rn-if="..."> ... </template>`
* `@foreach (list as item)` / `@endforeach` → `<template rn-foreach="..." rn-as="..."> ... </template>`

### **✔ Challenge 2 — “I need reactive updates without re-rendering everything.”**

Instead of re-rendering an entire tree, RawNode uses:

* dependency tracking (signals subscribe effects)
* targeted recomputation (effects re-run only when depended signals change)

✅ Confirmed: `createSignal()` tracks the “currently running effect” and subscribes it to the signal’s subscriber set.

### **✔ Challenge 3 — “Lists are hard — especially without a VDOM.”**

Updating lists safely without losing event handlers, input state, or DOM references is hard.

✅ Confirmed: `@foreach` builds a new fragment and then calls `reconcile(listContainer, newNodes, ...)` to patch rather than blindly replace.

> Note
> ⚠️ Needs verification (but code shows it clearly): `@foreach` passes `{ childrenOnly: true }` into `reconcile()`, but the current `reconcile()` implementation only reads `options.getNodeKey` and does not consume `childrenOnly`. This suggests a legacy option or future hook. Treat `childrenOnly` as **currently ignored**.

### **✔ Challenge 4 — “I want SSR-aware primitives, not SSR-fragile code.”**

RawNode Reactive View is **environment-aware** in key places:

* `onMount()` only schedules in the browser (`window` guard)
* `createPersistedSignal()` falls back to a normal signal on server (`window` guard)
* `html\`...``switches server vs client behavior via`typeof document === 'undefined'`

> Warning
> `view(templateStr)` returning a string on the server does **not** mean the template is fully server-rendered with evaluated expressions.
> ✅ Confirmed: `view()` returns the **transpiled HTML string** (with `<rn-text ...>` and `<template rn-if ...>` intact) when `document` is missing. It does *not* evaluate expressions in SSR mode.

---

# **3. Core Philosophy: “Real DOM + Fine-Grained Reactivity + Minimal Surface”**

RawNode Reactive View is built around a few “non-negotiables”:

### **1) Real DOM is the source of truth (no virtual DOM)**

* `view()` ultimately creates DOM nodes by parsing HTML into a `<template>` and cloning its content.
* Updates happen by running effects that mutate **specific nodes**, not by diffing virtual trees.

### **2) Reactivity is fine-grained, not component-grained**

A `signal` is not “state for a component.” It’s a reactive value node in a dependency graph.

✅ Confirmed: effects track dependencies via `context` stack and `subscribers` sets, with cleanup of previous subscriptions before re-running.

### **3) Templates are code, not magic**

Expressions like `{{ user.name }}` are executed via `new Function(...)`, using context keys as arguments.

✅ Confirmed:

* context keys are filtered to valid JS identifiers
* `$name` and `name` are auto-aliased in both directions
* evaluation errors log and return `""`

> Warning
> Because `view()` evaluates expressions with `new Function`, it is **not a sandbox**.
> This affects CSP (`unsafe-eval`) and security posture. (Deep dive in **CHAPTER 10**.)

### **4) “Signals unwrap naturally in templates”**

The view layer repeatedly follows the rule:

> If an evaluated expression returns a function, call it to get the value.

✅ Confirmed in multiple directives:

* `{{ }}` interpolation unwraps `function` values before printing
* `rn-show` unwraps before deciding display
* `rn-html` unwraps before setting `innerHTML`
* `:bind` unwraps before setting attributes/properties

---

# **4. Relationship to the RawNode Reactive Ecosystem**

Even though the file is named `renderer/view.js`, the build artifact exports a full “starter runtime”:

✅ Confirmed exports include (grouped conceptually):

### **Reactive core**

* `createSignal`, `createEffect`, `createMemo`
* `onCleanup`, `onMount`

### **State & data**

* `createStore` (Proxy-based deep store)
* `createResource` (async primitive with loading/error)
* `createPersistedSignal` (localStorage-synced signal, SSR-safe)

### **Rendering**

* `view` (Blade-like string templates + directives)
* `html` (tagged templates: SSR string / client DOM)
* `reconcile` (DOM patching)
* `renderToString` (SSR entry helper)

### **App utilities**

* `createRouter` (hash router; browser-only)
* `createClient` (HTTP client with reactive state and caching)
* `createSocket` (WebSocket wrapper)

> Note
> This documentation remains **single-module scope**: everything documented is **only what is exported by this file**, and every behavior described is derived from the file’s own implementation.

---

# **5. Philosophical Goals of RawNode Reactive View**

This module is designed to make frontends feel:

### **1. Familiar**

* Blade-like syntax (`{{ }}`, `@if`, `@foreach`) for teams coming from server-rendered RawNode patterns.

### **2. Immediate**

* DOM nodes are created directly (no compilation pipeline required at runtime beyond string → template parsing).
* Reactivity attaches via effects at bind time.

### **3. Deterministic**

* Effects re-run only when subscribed signals change.
* Prior subscriptions are cleaned up before each re-execution.

### **4. Practical**

* List reconciliation is built-in for `@foreach`.
* Input/value/checked are treated specially to preserve correct form behavior during DOM patching.

### **5. SSR-aware where it matters**

* The module avoids crashing in server environments in key areas (mount hooks, persisted signals, tagged templates).

---

# **6. Who Should Use This Module?**

RawNode Reactive View is ideal if you want:

* **Blade-like templates on the client** with a small directive set (`{{ }}`, `@if`, `@foreach`)
* **Fine-grained reactivity** without a virtual DOM
* A runtime that can support:

  * reactive text interpolation
  * conditional blocks
  * list rendering with DOM reconciliation
  * attribute/property binding and event binding

It’s also a strong fit for:

* dashboards
* admin UIs
* embedded widgets
* simple SPAs with hash routing

> Warning
> If your production environment enforces strict CSP without `unsafe-eval`, you should treat `view()` templates (string expressions) as **restricted** and prefer `html\`...``patterns that avoid runtime`new Function` evaluation. (Detailed guidance in **CHAPTER 10**.)

---

# **CHAPTER 1 SUMMARY**

In one file, `renderer/view.js` provides:

* a Blade-inspired client View engine (`view()`)
* a tagged template engine (`html\`...``)
* fine-grained reactivity primitives (signals/effects/memos + cleanup hooks)
* a DOM patcher (`reconcile()`)
* several pragmatic app utilities (store/router/resource/client/socket/persistence)

Next, we’ll make the “when should I use this?” decision crisp and operational.

---

## **Reply: “Begin Chapter 2” to continue.**

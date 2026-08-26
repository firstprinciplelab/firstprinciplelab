# **RawNode Reactive — `resources/assets/js/reactive/libs/directives.js` Documentation**

## **CHAPTER 1 — Introduction & Core Philosophy**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

`directives.js` is RawNode Reactive’s **next‑generation directives runtime**: a **zero-dependency**, **reactivity-aware** layer that turns declarative DOM attributes (the `r-*` family and `x-model`) into live behavior.

It’s built for the “RawNode way”:

* **No build step required** (native ESM in the source)
* **No runtime dependency tree** (only internal RawNode Reactive modules)
* **Fine‑grained updates** (via `signal()` + `effect()` from `reactivity.js`)
* **Predictable teardown** (disposers tracked per node, integrated with DomX cleanup)

This module exports:

* A **directive registry** (`registerDirective()`, `getDirective()`, …)
* A **directive attribute parser** (`parseAttrDescriptor()`)
* **Mount helpers** (`applyDirectiveAttr()`, `applyDirectivesTree()`, `compile()`)
* A **cooperative scheduler policy** for directives (`setDirectiveSchedulerPolicy()`)
* A set of **core directive primitives** you can call directly (`rif`, `rshow`, `rmodel`, `rlist`, `ron`, `rbind`, `rlink`, `rprefetch`)
* Back‑compat aliases (`rifLegacy`, `rshowLegacy`, `rmodelLegacy`, `rlistLegacy`)

> Note
> The top-of-file comment mentions a “tiny UMD wrapper appended below”. The provided source excerpt ends before any wrapper code is shown, so this is **⚠️ Needs verification** for your build/distribution output.

---

# **2. Table of Contents**

This documentation is delivered **one chapter at a time**, but it forms **one publish-ready document**.

* **CHAPTER 1** — Introduction & Core Philosophy *(you are here)*
* **CHAPTER 2** — When to Use It vs Not Use It
* **CHAPTER 3** — Mental Model (How It Works Internally)
* **CHAPTER 4** — Quick Start (Minimal Example)
* **CHAPTER 5** — API Reference (Exhaustive)
* **CHAPTER 6** — Configuration & Options Deep Dive
* **CHAPTER 7** — Recipes (Real‑World Patterns, ≥8)
* **CHAPTER 8** — Performance Characteristics & Optimizations
* **CHAPTER 9** — Debugging & Troubleshooting
* **CHAPTER 10** — Security & Safety Notes
* **CHAPTER 11** — Compatibility
* **CHAPTER 12** — FAQ (≥8)
* **CHAPTER 13** — Reference Appendix (events, lifecycle hooks, state shapes)

---

# **3. What Problem Does `directives.js` Solve?**

Modern UIs tend to hit the same set of issues:

### **✔ Challenge 1 — “Markup is declarative, behavior is not”**

You can write:

```html
<button r-on:click="save">Save</button>
<input x-model="name">
```

…but without a directives runtime, those attributes are just strings.

`directives.js` provides a runtime that:

* finds directive-like attributes in a DOM subtree
* binds them to a context object (`ctx`)
* wires up listeners and reactive effects
* tears everything down when the node is removed

### **✔ Challenge 2 — Reactive state needs lifecycle-safe DOM bindings**

RawNode Reactive gives you fine-grained primitives (`signal`, `effect`, `batch`, `onCleanup`), but you still need:

* a safe way to bind them to DOM
* deterministic cleanup so you don’t leak effects/listeners

This module bakes cleanup in as a first-class concern:

* elements prefer DomX cleanup buckets
* non-element nodes get a local WeakMap disposer bucket
* there’s a public `disposeNode()` escape hatch

### **✔ Challenge 3 — “Big updates freeze the UI”**

Some directive work (especially list rendering / reordering) can take long enough to block the main thread.

This module includes a **cooperative, non-blocking scheduler policy** with modes like:

* microtasks
* `requestAnimationFrame`
* `requestIdleCallback`

…and it can chunk large operations across frames/idle slices.

### **✔ Challenge 4 — Instrumentation is hard**

Debugging directives is painful without lifecycle visibility.

This module emits directive lifecycle events via DomX’s event bus:

* `directive:mount:start`, `directive:mount:end`
* `directive:update:start`, `directive:update:end`
* `directive:unmount:start`, `directive:unmount:end`
* `directive:error`

That makes it “devtools-ready” without forcing a logging dependency.

---

# **4. What “Directives” Mean in RawNode Reactive**

In this module, a “directive” is:

1. A **DOM attribute** starting with `r-…` (for registry-driven directives), optionally with:

   * an **argument** (`r-on:click`, `r-bind:class`)
   * **modifiers** (`r-on:click.prevent.stop`, `r-model.trim.debounce=150`)

2. A **registered directive factory** which returns lifecycle hooks:

   * `mount(el, value, args)`
   * `update(el, value, args)`
   * `unmount(el)`

3. A **binding strategy** that resolves the directive’s RHS (`expr`) against a `ctx` object.

### **Attribute shape (✅ Confirmed)**

The parser supports this grammar:

```
r-foo[:arg][.mod[=v]...]="expr"
```

Examples:

```html
<button r-on:click.prevent="save">Save</button>
<div r-bind:class="classes"></div>
<input r-model.trim.debounce=150="name">
```

> Note
> `x-model="signalName"` is also supported by the built-in tree scanner as a back-compat / alternative binding syntax (✅ Confirmed).

---

# **5. Core Philosophy**

This module’s design is opinionated in the best way: it aims for **developer joy** without sacrificing determinism.

## **5.1 Safety by Default**

* Text bindings write to `textContent` by default, never HTML.
* HTML binding **escapes** by default.
* You must opt-in to unsafe HTML with `htmlUnsafe(...)`.

That keeps your default directive code resistant to XSS footguns.

## **5.2 Deterministic Cleanup**

Bindings aren’t “fire and forget.” Every effect/listener is tracked.

The cleanup strategy is explicitly layered:

* **Elements**: disposers are attached to DomX cleanup buckets (`$(el).cleanup(fn)`), so DomX can auto-dispose on removal.
* **Non-Elements** (Text/Comment/Fragment): disposers go into an internal `WeakMap`.

This matters in real UIs where nodes can disappear due to:

* morphing / partial re-renders
* conditional rendering (`rif`)
* DOM replacement
* route transitions

## **5.3 Cooperative Scheduling, Not Blocking Work**

Long-running directive tasks must yield.

This module includes a policy-driven scheduler with:

* `mode: "microtask" | "raf" | "idle"`
* `budgetMs` time slices for chunked work (e.g. list reordering)

The goal: avoid “long tasks” and keep input + scrolling responsive.

## **5.4 Registry-Driven Extensibility**

Directives are not hard-coded. The registry enables:

* custom directives without changing core code
* plugins/devtools observing lifecycle events
* a clean separation between *parsing*, *binding*, and *behavior*

---

# **6. Relationship to the RawNode Reactive Ecosystem**

`directives.js` is deeply “RawNode Reactive,” but it’s also modular.

## **6.1 Tight integration with `reactivity.js`**

This module imports and exposes patterns based on:

* `signal()` for state
* `effect()` for reactive tracking + re-runs
* `batch()` for batching updates
* `onCleanup()` for effect lifecycle

It uses them internally for:

* `r-show` toggling display reactively
* `r-model` binding inputs reactively
* `r-for` list reconciliation reactively
* directive hook `update()` lifecycles

## **6.2 Tight integration with `domx.js` cleanup + event bus**

This module imports:

* default DomX selector `$` for cleanup tracking (`$(el).cleanup(fn)`)
* `emit` from DomX (aliased as `domxEmit`) to broadcast directive lifecycle phases

So:

* directives auto-dispose cleanly when DomX removes/replaces nodes
* devtools/plugins can listen on the DomX bus for directive events

## **6.3 Template engines and SSR/hydration**

This module itself is DOM-driven: it expects real DOM nodes (`document`, `HTMLElement`, etc.).

* ✅ Confirmed: it uses `document.createComment`, `document.createTextNode`, `document.addEventListener`, etc.
* Therefore: **it is browser-runtime code** unless you provide a DOM implementation (SSR shim).

> Note
> RawNode’s Blade-like syntax and isomorphic SSR/hydration are framework-level concerns. This file does not perform SSR/hydration by itself; it binds behaviors to whatever DOM you give it.

---

# **7. A Quick Reality Check on “Compile” Scope (Important)**

This file contains **two distinct layers**:

### **Layer A — Registry-driven directive infrastructure**

* directive registry + parser
* `applyDirectiveAttr()` to mount *any* registered directive on an element
* core directives registered: `if`, `show`, `model`, `for`, `on`, `bind`, `link`, `prefetch`

### **Layer B — A DOM tree scanner (`applyDirectivesTree`)**

The current tree scanner binds only:

* `r-on:*="methodName"` (direct event listeners, using `ctx[methodName]`)
* `x-model="signalName"` (two-way binding, using `ctx[signalName]`)

This is **✅ Confirmed** by its candidate detection logic:

* it only treats an element as a candidate if it has `r-on:*` or `x-model`
* it does not scan or apply general `r-*` attributes like `r-bind`, `r-show`, `r-if`, etc.

> Warning
> `compile(root, ctx, router)` currently delegates to `applyDirectivesTree(root, ctx, { router })`, but `applyDirectivesTree` only accepts `(root, ctx)` in this file and ignores extra parameters (✅ Confirmed).
> That means “router-aware” directives like `r-link` / `r-prefetch` won’t be activated by `compile()` unless you apply them through the registry APIs yourself.

Also note:

* ✅ Confirmed: the scanner checks `if (el._rnr_bound) continue;`
* ✅ Confirmed: the scanner never sets `el._rnr_bound = true` in this file

So repeated scans may re-bind unless another layer sets that flag.

---

# **8. Who Should Use `directives.js`?**

Use this module if you want:

* **Declarative behavior via attributes** (`r-on:*`, `x-model`, and the broader `r-*` system)
* **Fine-grained reactivity without a VDOM**
* **A directive registry** to extend behavior cleanly
* **Deterministic teardown** (no leaking effects/listeners)
* **Devtools/plugin hooks** via lifecycle events

It’s especially well-suited to:

* small “sprinkles of reactivity” on server-rendered pages
* reactive widgets embedded in CMS/WordPress-like environments
* SDSPA/SPAs where DOM is frequently replaced and cleanup matters
* large lists that must reconcile without freezing the UI

---

# **9. Summary**

`directives.js` is a **directive runtime** + **directive registry** + **core directive library**, designed to keep RawNode Reactive UIs:

* safe by default
* reactive by design
* easy to extend
* easy to debug
* resistant to memory leaks
* responsive under load

In the next chapter, we’ll draw clear decision lines for when to use it vs. when not to—and the anti-patterns that cause leaks or double-binding.

---

**Reply: “Begin Chapter 2” to continue.**

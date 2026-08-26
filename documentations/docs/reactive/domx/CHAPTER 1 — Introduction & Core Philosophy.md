# **RawNode Reactive — DomX (`resources/assets/js/reactive/libs/domx.js`) Documentation**

## **CHAPTER 1 — Introduction & Core Philosophy**

*(Production-Grade, Enterprise-Level Documentation)*

---

> Note: This documentation is generated directly from the actual `domx.js` module implementation (plus referenced internal modules). ✅ Confirmed by source. 

## Table of Contents

* **CHAPTER 1 — Introduction & Core Philosophy** *(you are here)*
* **CHAPTER 2 — When to Use DomX vs Not Use It**
* **CHAPTER 3 — Mental Model (How DomX Works Internally)**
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

`domx.js` (DomX) is RawNode Reactive’s **build‑free, chainable DOM utility** with:

* **Cooperative scheduling** (time-sliced work to avoid long tasks)
* **Signal-aware bindings** (DOM updates driven by reactive effects)
* **Safety-by-default DOM insertion** (strings become `Text` unless explicitly marked unsafe)

This is not a virtual DOM. DomX operates directly on real DOM nodes and leans on small, composable primitives to stay fast and predictable. ✅ Confirmed by module header and implementation. 

### **What DomX exports (high-level preview)**

DomX exposes both a **jQuery-like entry point** and a **powerful class**, plus scheduling and extension facilities:

* **`$()`** (default export) → select/wrap DOM elements and return a `DomX` collection 
* **`DomX`** (class) → the chainable collection implementation 
* **Scheduler control**: `configureDomxScheduler()` (global cooperative policy) 
* **Global event bus**: `on()`, `off()`, `emit()` (phases & instrumentation) 
* **Plugin system**: `use(plugin)` (install/uninstall + hook fan-out) 
* **Optional auto-dispose**: `configureDomxAutoDispose()` (MutationObserver cleanup when nodes leave DOM) 🧪 Optional 
* **Measure/mutate pipeline**: `measure()`, `mutate()`, `flushDomxPipeline()`, `configureDomxPipeline()` 🧪 Optional 
* **Directive lifecycle bridge**: `directivePhase()` (emit directive lifecycle events for tooling/plugins) ✅ Confirmed 
* **Namespace object**: `domx` (plugins may extend, holds policies + helpers) ✅ Confirmed 

> Tip: If you only remember one thing—**DomX is a tiny, chainable DOM layer that treats cleanup + scheduling as first-class concerns**, instead of afterthoughts. ✅ Confirmed by cleanup buckets + scheduling policy integration. 

---

# **2. What Problem Does `domx.js` Solve?**

DomX targets a specific set of problems that show up when you build UI directly on the DOM:

### **✔ Problem A — Native DOM manipulation is verbose and inconsistent**

The DOM API is powerful, but ergonomic friction accumulates quickly:

* selecting and iterating nodes
* attribute vs property differences
* event wiring and teardown
* common traversal patterns

DomX solves this with a **single chainable collection** (`DomX`) returned by `$()` and consistent, fluent methods. ✅ Confirmed (collection model + selection wrapper). 

### **✔ Problem B — Reactive updates need a stable “DOM binding” layer**

Signals/effects are only half the story—something has to *apply* updates to the DOM.

DomX integrates reactive updates by calling `effect()` for bindings like `.bindText()`, `.bindAttr()`, `.model()`, `.bindList()`, etc. ✅ Confirmed by `effect` import and binding implementations. 

### **✔ Problem C — Large DOM work can freeze the UI**

Two specific features exist to prevent “long task” UI stalls:

* **Time slicing** via `timeSlice()` and a global policy (`mode`, `sliceMs`) ✅ Confirmed 
* **FastDOM-like batching** via the `measure()`/`mutate()` pipeline (reads grouped before writes) 🧪 Optional ✅ Confirmed 

### **✔ Problem D — Cleanup is essential, but people forget**

DomX includes a first-class cleanup system:

* cleanup callbacks are stored per element (WeakMap → Set)
* DomX can run them explicitly (`dispose()`), or implicitly during DOM replacement/removal operations
* optional MutationObserver auto-dispose can catch removals that happen *outside* DomX APIs (e.g., morphing, template rerender) 🧪 Optional ✅ Confirmed 

### **✔ Problem E — You want extension points without a framework runtime**

DomX includes:

* a small, never-throw event bus: `on/off/emit`
* plugin install/uninstall with hook fan-out (`plug(name, ...)`) and lifecycle events (`plugin:install`, `plugin:uninstall`) ✅ Confirmed 

---

# **3. Why “Build‑Free” and “Zero External Dependencies”?**

DomX is designed to be small, portable, and directly usable in the browser.

### ✅ Confirmed: “Build‑free” does not mean “no modules”

This file is an **ES module** and imports internal RawNode Reactive modules:

* `effect-shim.js` (reactive effects)
* `helpers.js` (scheduling policy + timeSlice)
* optionally `directives.js` (scheduler policy sync)

✅ Confirmed by imports and the dynamic import logic. 

### ✅ Confirmed: DomX is designed to cooperate with the rest of RawNode Reactive

DomX keeps a scheduler policy (`POLICY`) and tries to sync it with:

* helper policy from `helpers.js`
* directive scheduler policy from `directives.js` if present

✅ Confirmed (policy initialization + auto-config). 

> ⚠️ Needs verification (runtime packaging): The dynamic `import("./directives.js")` requires that `directives.js` is reachable as an ES module at runtime (path + serving must match). The **logic exists** in DomX; whether your deployment layout supports that import depends on your build/serve setup. ✅ Confirmed that the import attempt exists. 

---

# **4. Relationship to the RawNode Reactive Framework**

DomX has a dual personality:

## **4.1 DomX can be used independently**

DomX does not require a router, controllers, or a templating compiler to be useful. The core usage is:

* wrap elements
* mutate DOM safely
* bind reactive updates
* auto-clean resources

✅ Confirmed: `$()` returns a `DomX` collection; selection is guarded by `HAS_DOC` and supports `$(fn)` as a DOM-ready callback. 

## **4.2 DomX becomes “framework-grade” when combined with internal modules**

DomX integrates directly with two internal building blocks:

* `effect()` from **`effect-shim.js`** for reactive bindings ✅ Confirmed 
* `timeSlice()` and policy sync from **`helpers.js`** for cooperative scheduling ✅ Confirmed 

## **4.3 DomX provides a directive lifecycle bridge**

If you use `directives.js`, DomX offers `directivePhase(phase, meta)` which simply emits events of the form:

* `directive:${phase}`

This is primarily for plugins/devtools to observe directive lifecycle without tightly coupling the systems. ✅ Confirmed. 

---

# **5. Philosophical Goals of `domx.js`**

DomX has a very opinionated set of defaults.

## **5.1 Safety: “Strings do not become HTML unless you opt in”**

### ✅ Confirmed behavior

When DomX turns arbitrary values into DOM nodes (`toNode()`):

* **strings become `Text` nodes by default**
* **HTML parsing only occurs if `{ unsafe: true }` is passed**

✅ Confirmed in `toNode()`. 

> Warning: “Unsafe HTML” is a feature, not a default. You must explicitly opt in (e.g. `.htmlUnsafe()` or `append(html, { unsafe: true })`). ✅ Confirmed by existence of unsafe path in `toNode()` and HTML methods. 

## **5.2 Predictability: cleanup is tracked and can be deterministically run**

DomX stores cleanup callbacks per element (`WeakMap<Element, Set<fn>>`) and provides utilities to run them:

* for an element
* for descendants
* for entire subtrees

✅ Confirmed by `CLEANUPS`, `keepCleanup`, `runCleanups`, and `runTreeCleanups`. 

## **5.3 Non-blocking UI: “time slicing is a first-class feature”**

DomX’s heavy/looping work is designed to yield control back to the browser:

* global scheduler policy (`POLICY`) syncs into helpers policy
* pipeline mode can use `microtask`, `raf`, or `idle`
* bulk work can be chunked with `timeSlice()`

✅ Confirmed by policy + pipeline implementations. 

## **5.4 Extensibility: plugins + a global bridge**

DomX is intentionally extensible:

* plugins can be installed via `use(plugin)` and optionally uninstalled
* a global bridge publishes `__DX__` / `__DOMX__` with `DomX.prototype` and the `domx` namespace pointer

✅ Confirmed. 

> Note: The global bridge is mainly about **prototype extension + plugin interoperability**, not about turning DomX into a legacy “global script” library. This file is still an ES module (it uses `import`). ✅ Confirmed by imports + global publish block. 

---

# **6. Who Should Use `domx.js`?**

DomX is a strong fit if you want:

* **Small, direct DOM manipulation** with a fluent API (`$()` → `DomX`)
* **Reactive bindings** without a component compiler or virtual DOM
* **Predictable teardown** (cleanup buckets + optional auto-dispose)
* **Time-sliced heavy operations** (lists, pipeline, batch processing)
* **A plugin surface** for transitions, devtools, instrumentation, or custom behaviors

✅ Confirmed that these capabilities exist in code (selection + class, effects, cleanup, auto-dispose, pipeline, plugin bus). 

---

## Minimal “feel” example (safe strings + reactive binding)

```html
<div id="app"></div>
```

```js
import $ from "./domx.js";
import { signal } from "./effect-shim.js";

const count = signal(0);

// ✅ Safe by default: this is inserted as TEXT, not HTML.
$("#app").append("<b>This will not be parsed as HTML</b>");

// Create a real element
const label = document.createElement("div");
$("#app").append(label);

// Reactive binding (updates when count changes)
$(label).bindText(() => `Count: ${count()}`);

setInterval(() => count.set((n) => n + 1), 1000);
```

✅ Confirmed: strings are safe by default in node conversion; reactive bindings use `effect()` from `effect-shim.js`. 

---

## Chapter 1 Summary

In this chapter you learned:

* DomX is a **chainable DOM collection** built around `$()` and `DomX`
* It is **safe by default** (strings → Text nodes unless `unsafe: true`)
* It has **first-class cleanup**, **cooperative scheduling**, and **extension points**
* It can run standalone, but it **cooperates** with `helpers.js` and `directives.js`

✅ Confirmed by module header + implementations (policy sync, cleanup, plugins, global bridge). 

---

Reply: **“Begin Chapter 2”** to continue.

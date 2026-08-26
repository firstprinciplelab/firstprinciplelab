# **RawNode Reactive — component/mount.js Documentation**

## **CHAPTER 1 — Introduction & Core Philosophy**

*(Production-Grade, Enterprise-Level Documentation)*

---

## **Table of Contents**

* **CHAPTER 1** — Introduction & Core Philosophy *(this chapter)*
* **CHAPTER 2** — When to Use It vs Not Use It
* **CHAPTER 3** — Mental Model (How Mounting Works Internally) + ASCII Flow Diagram
* **CHAPTER 4** — Quick Start (Minimal Example)
* **CHAPTER 5** — API Reference (Exhaustive)
* **CHAPTER 6** — Configuration & Options Deep Dive
* **CHAPTER 7** — Recipes (Real-World Patterns, ≥8)
* **CHAPTER 8** — Performance Characteristics & Optimizations
* **CHAPTER 9** — Debugging & Troubleshooting
* **CHAPTER 10** — Security & Safety Notes
* **CHAPTER 11** — Compatibility (Browser / Hydration / SSR Constraints)
* **CHAPTER 12** — FAQ (≥8)
* **CHAPTER 13** — Reference Appendix (Events, Lifecycle Hooks, State Shapes)

---

# **1. Introduction**

`component/mount.js` is RawNode Reactive’s **component runtime mount layer**—the glue that takes a **ComponentFactory** (created elsewhere, e.g. by `component()`) and:

* creates a **component context (`ctx`)**
* runs the component’s **setup** function (sync or async)
* patches the DOM using the **Live DOM morph adapter**
* runs the **directive compilation/binding passes**
* fires lifecycle hooks and plugin hooks
* guarantees teardown via **unmount + disposal**

In other words:

> **mount.js is the bridge between “component code” and “real DOM”.**
> No virtual DOM. No build chain required. Just DOM + time-sliced cooperative scheduling.

### ✅ Confirmed (from the code)

* **Exports**: `setMountScheduler()`, `mount()`, `unmount()`
* **Works on a mount target** given as an Element or a selector string.
* **Only one mounted instance per root element** (auto-unmounts if you mount again on the same root).
* **Supports async setup** (`__setup()` may return a Promise).
* **Supports a directive pipeline** after DOM update: `compileAll()` → `applyDirectivesTree()` → `compileOnBind()`.
* **Has an internal plugin/event bus** per mount (`options.plugins`, `handle.on(...)`, `handle.plugin(...)`).
* **Coordinates scheduling policy** across directives + bindings + (optionally) deferred DOM work.

---

# **2. What Problem Does mount.js Solve?**

Mounting a component “for real” is deceptively hard when you care about performance and correctness.

### **✔ Challenge 1 — Turning arbitrary component output into DOM**

A component’s setup may return:

* an actual `Node`
* a `DocumentFragment`
* a string of HTML
* a function that produces any of the above
* a Promise resolving to any of the above

`mount.js` normalizes all of that into DOM nodes and mounts it.

> **Note**
> In this module, **strings are parsed as HTML** via a `<template>` element (`template.innerHTML = ...`).
> That’s fast and ergonomic—but it’s a security boundary (covered later in **CHAPTER 10**).

---

### **✔ Challenge 2 — Keeping the UI responsive during mounting**

Mounting can involve:

* DOM insertion / morphing
* directive compilation and binding across the subtree
* reactive subscriptions (effects) attaching

`mount.js` addresses this with:

* a configurable **scheduler** (`microtask`, `raf`, `idle`)
* yielding between directive phases so the browser can breathe
* effect coalescing during DOM and directive work (`deferEffects(...)`)

---

### **✔ Challenge 3 — Hydration is not the same as rendering**

Hydrating server-rendered DOM is a special case:

* you often **don’t want to replace DOM**
* you do want to bind directives + events + reactive effects

`mount.js` supports a `hydrate` option that routes work through the adapter’s hydration path instead of replacement.

---

### **✔ Challenge 4 — Cleanup must be deterministic**

A component mount creates:

* directive effects
* event listeners
* internal cleanup hooks

`unmount()` ensures disposal runs (via `disposeNode(root)`), and lifecycle hooks fire.

---

### **✔ Challenge 5 — Extensibility without coupling**

RawNode Reactive wants “developer joy” without forcing an opinionated mega-runtime.

`mount.js` keeps extension points light:

* per-mount “bus plugins” (simple objects with hook methods)
* compatibility hooks into the broader component plugin system (`_callPlugins(...)`)

---

# **mount.js solves all of these without external dependencies.**

### **✓ DOM-first rendering via Live DOM morphing**

Instead of a virtual DOM, this module relies on the Live DOM adapter to **morph** the real DOM efficiently.

### **✓ Coalesced reactive effects during DOM churn**

All DOM patch work is wrapped in `deferEffects(...)` to minimize reactive thrash.

### **✓ Directive compilation as a post-render pass**

Directives are installed after the DOM update, ensuring the updated subtree is fully bindable.

### **✓ One root, one instance (safe remount)**

Mounting onto the same root automatically unmounts the previous instance.

---

# **3. Why Zero Dependencies?**

RawNode Reactive’s philosophy is consistent:

### **“The browser *is* the runtime.”**

`mount.js` follows that philosophy directly:

* It uses native browser primitives (`document`, `template`, `requestAnimationFrame`, `requestIdleCallback`)
* It avoids build-tool-only abstractions
* It composes internal RawNode modules instead of pulling external frameworks

### **What “zero dependencies” means here**

* **No npm runtime dependencies required**
* **Internal modules are imported by path** (e.g. `../libs/liveDomAdapter.js`)
* Everything is intended to run as native ESM in modern browsers

> **Warning**
> `mount.js` is **browser-only**. It reads and writes to the DOM directly (`document.querySelector`, `document.createElement`, etc.).
> It is not designed to execute in Node.js SSR without a DOM shim.

---

# **4. Relationship to the RawNode Reactive Framework**

`mount.js` sits at the intersection of several systems.

### **A) Component factories (input contract)**

`mount()` expects a `Factory` with:

* `Factory.__rnr` — metadata (name/options)
* `Factory.__setup(props, ctx)` — the setup function

If those are missing, mount throws.

This means `mount.js` does **not** define how components are authored—only how they’re executed and attached to the DOM.

---

### **B) Live DOM Adapter (DOM patching)**

`mount.js` does not “render” in the virtual DOM sense.

It delegates DOM updates to:

* `createLiveDomAdapter(...)`
* `adapter.replace(root, node, ...)` (normal mount/update)
* `adapter.hydrate(root, ctx, ...)` (hydration mode)

This is where DOM diffing/morphing happens.

---

### **C) Directives + bindings (post-render behavior)**

After patching DOM, `mount.js` runs a **directive pass** in phases:

1. `compileAll(root, ctx)` — advanced + registry directive compilation
2. `applyDirectivesTree(root, ctx)` — core binding scan
3. `compileOnBind(root, ctx)` — bind/on legacy compilation (bridge)

These phases may yield between steps based on scheduler mode to avoid long tasks.

---

### **D) Scheduling policy unification**

One subtle (but important) design choice:

### **mount scheduler policy is pushed into other subsystems**

Calling `setMountScheduler({ mode, sliceMs })` also tries to configure:

* directive scheduler policy (`setDirectiveSchedulerPolicy`)
* binding scheduler (`setBindingScheduler`)
* deferred DOM policy (`setDeferDomPolicy`) if available (loaded dynamically)

That means “how mounting yields” becomes consistent across:

* directive installation work
* binding updates
* deferred DOM work during morphing

---

### **E) Scoped styles**

If component metadata enables scoped styles, `mount.js`:

* marks the root as scoped (`root.__rnrScope = { name }`)
* processes scoped style blocks in the view output (`processScopedStyles(...)`)

This is how RawNode can ship **isomorphic templates** with scoped CSS behavior at runtime.

---

### **F) Plugin systems**

There are two distinct plugin concepts involved:

1. **Legacy/global plugin dispatch** via `_callPlugins(...)`

   * hooks used: `onCreate`, `onMount`, `onUnmount`

2. **Per-mount bus plugins** via `options.plugins` + `handle.plugin(...)` + `handle.on(...)`

   * used for mount-specific instrumentation and hooks (directive pass, hydration, errors, unmount events, etc.)

> **Note**
> These systems are intentionally lightweight: plugins are isolated (errors are swallowed), and can **veto** some phases by returning `false` from certain hooks.

---

# **5. Philosophical Goals of mount.js**

`mount.js` exists to make component mounting:

### **1) Predictable**

* Only one instance per root (safe remount)
* Deterministic teardown via `unmount()`

### **2) Fast**

* Live DOM morphing instead of full re-render
* Effect coalescing during DOM updates (`deferEffects`)

### **3) Non-blocking**

* Cooperative scheduling (`microtask` / `raf` / `idle`)
* Yielding between directive phases

### **4) Composable**

* Works with directives, bindings, scoped styles, plugins
* Context (`ctx`) is the common integration surface

### **5) Minimal in assumptions**

* `mount.js` doesn’t impose routing, state management, or templating rules
* It just executes a component factory and binds the result to DOM

---

# **6. Who Should Use mount.js?**

You should use `mount.js` when you want:

* **Widget-style mounting**: mount a component into a specific element (`#app`, `.sidebar-widget`)
* **SPA/SDSPA integration**: mount components into route outlets (router can sit above or beside this)
* **Hydration**: bind an already-rendered SSR subtree
* **Directive-powered templates**: `r-*`, `x-model`, bind/on bridges
* **Scoped CSS runtime behavior**
* **Non-blocking DOM work**: large trees, heavy directives, complex pages

You probably *shouldn’t* use it when:

* you need a pure SSR-only environment with no DOM (this module requires `document`)
* you want to manage DOM patching yourself without morphing/directives

*(We’ll make these decisions precise in **CHAPTER 2**.)*

---

## **Chapter 1 Summary**

`component/mount.js` is RawNode Reactive’s **mount runtime**: a DOM-first, scheduler-aware, directive-compatible component mounting layer that coordinates:

* component setup (sync/async)
* DOM patching/hydration
* directive compilation and binding
* lifecycle hooks + plugins
* teardown and disposal

It’s designed to deliver **predictable mounts**, **responsive UI**, and **framework-grade extensibility**—without dragging in external dependencies.

---

Reply: “Begin Chapter 2” to continue.

# **RawNode Reactive — `component/plugins.js` Documentation**

## **CHAPTER 1 — Introduction & Core Philosophy**

*(Production-Grade, Enterprise-Level Documentation)*

---

### **Document Table of Contents (Chapters)**

1. **Introduction & Core Philosophy** *(this chapter)*
2. **When to Use Plugins (and When Not To)**
3. **Mental Model: Scheduler, Scopes, Capabilities, and Hook Dispatch**
4. **Quick Start: Minimal Plugin + Scoped Usage**
5. **API Reference: Exports, Hook Signatures, Return Values, Side Effects**
6. **Configuration Deep Dive: Scheduler Policy, Capabilities, Diagnostics**
7. **Recipes (8+): Real-World Plugin Patterns**
8. **Performance Characteristics & Optimizations**
9. **Debugging & Troubleshooting Matrix**
10. **Security & Safety Notes**
11. **Compatibility (Browser/SSR)**
12. **FAQ**
13. **Reference Appendix (Hooks, Meta Shapes, State Snapshots)**

---

# **1. Introduction**

`resources/assets/js/reactive/component/plugins.js` is RawNode Reactive’s **component plugin runtime**: a **zero-external-dependency**, **build-free**, **capability-scoped** plugin system designed to let you extend component behavior without forking core.

It gives you:

* A **registration + enable/disable** registry for component plugins
* A **scoped plugin stack** (global + per-subtree) so plugins can be applied *locally*
* A **cooperative scheduler** (microtask / rAF / idle) with **priority queues**
* A **capability-gated context** (`ctx`) so plugins only receive APIs they explicitly opt into
* **Error isolation** so plugin failures don’t crash the host runtime
* Built-in **diagnostics** (bounded error ring buffer + per-hook timing counters)
* Optional **bridges** to:

  * directives / DOM rebinding (`compileAll()` + directive registry)
  * router navigation & preloading (`navigate()`, `preload()`, `createRouter()`)

In short: **plugins.js is the extensibility layer for component lifecycle + integration hooks**—small enough to stay “RawNode simple”, but structured enough for real production apps.

---

# **2. What Problem Does `plugins.js` Solve?**

Modern reactive apps accumulate cross-cutting concerns quickly:

### **✔ Challenge 1 — “Where do I put app-wide behaviors?”**

You often need global logic that isn’t part of any one component:

* analytics
* performance timing
* error monitoring
* feature flags
* hydration taps
* DOM directive extensions
* router integration

**plugins.js** provides a standardized place for those behaviors: **plugins with lifecycle hooks**.

---

### **✔ Challenge 2 — “I only want this behavior in one subtree”**

Global plugin systems are easy—but they’re blunt instruments.

**plugins.js** supports **scopes**:

* global plugins (installed once)
* “temporary” plugins for a subtree via `withPlugins(...)`
* scope-local activation via `use(...)`

This prevents the classic “everything becomes global middleware” trap.

---

### **✔ Challenge 3 — “Plugins shouldn’t crash the runtime”**

In production, plugin failures must be contained.

**plugins.js**:

* wraps every hook in `try/catch`
* records failures into a bounded diagnostic buffer
* optionally calls the plugin’s own `onError(...)`

---

### **✔ Challenge 4 — “I need non-blocking work scheduling”**

Plugins often do expensive work:

* scanning/rebinding DOM
* preloading routes
* batching effects
* incremental hydration tasks

**plugins.js** includes a cooperative scheduler with:

* three queues: `high`, `normal`, `low`
* a time-slice budget (`sliceMs`, default derived from directives policy)

---

### **✔ Challenge 5 — “Plugins should not get unlimited power by default”**

A plugin system is a security and stability boundary.

**plugins.js** introduces **capabilities**:

* a plugin declares `capabilities: ['dom', 'router', ...]`
* `ctx` only exposes the matching surfaces

This is a practical “least-privilege” pattern for app-level extensibility.

> **Note**
> Capabilities do not prevent a plugin from importing other modules directly (JavaScript can’t enforce that without sandboxing).
> What capabilities *do* guarantee is: **the host-provided plugin context remains minimal by default**.

---

# **3. Core Philosophy & Design Goals**

`plugins.js` is written with RawNode Reactive’s overall ethos:

### **1) Zero external dependencies**

Everything is built from **platform primitives**:

* microtasks (`queueMicrotask` / Promise fallback)
* `requestAnimationFrame` fallback to `setTimeout`
* `requestIdleCallback` when available

No runtime packages. No build tooling required.

---

### **2) Capability-scoped context**

Plugins don’t get a giant “god object”.

Instead:

* **signals API is always available** (`signal`, `computed`, `effect`, `memo`, `batch`, `onCleanup`)
* **DOM API is only present if `capabilities` includes `"dom"`**
* **Router API is only present if `capabilities` includes `"router"`**
* other caps (`store`, `cache`, `ws`, `ssr`) currently expose **minimal placeholder objects** by design

This keeps the plugin surface small and predictable.

---

### **3) Scoped usage, not just global middleware**

Plugins can be installed globally, but **activation is scope-driven**:

* Global registry (`register(...)`, `enable(...)`, `disable(...)`)
* Scope stack (`withPlugins(...)`)
* Scope insertion (`use(...)`) returns a disposer

This enables patterns like:

* “Enable tracing only for this page transition”
* “Install a directive plugin only for a specific mount root”
* “Use an SSR plugin only during SSR render pass”

---

### **4) Error isolation as a feature**

Plugin code is untrusted (even if you wrote it yourself).

So the runtime guarantees:

* plugin hook errors are caught
* diagnostic records are kept
* the dispatcher continues unless vetoed

---

### **5) Diagnostics are first-class**

The runtime collects:

* **Errors** in a bounded ring buffer (`ring = 128`)
* **Per-plugin per-hook** call counts and timing totals/max

This is production-friendly: you can inspect plugin overhead without attaching heavy profilers.

---

# **4. What This Module Is (and Isn’t)**

### ✅ Confirmed: What it *is*

* A **plugin registry** + **hook dispatcher** designed to be called by a component runtime
* A **capability-scoped ctx builder**
* A **cooperative scheduler** for plugin work
* A **diagnostics store** for plugin errors + timings
* A **UMD/IIFE global publish bridge** (`RawNodeReactive.ComponentPlugins`)

### ✅ Confirmed: What it *is not*

* It does **not** mount components.
* It does **not** define a component model.
* It does **not** automatically run hooks by itself.

Instead, the host runtime calls:

* `._callPlugins('onCreate', inst, ...)`
* `._callPlugins('onMount', inst, ...)`
* `._callPlugins('beforeUpdate', inst, ...)`
* etc.

> **Tip**
> Think of `plugins.js` like a **kernel extension interface**: it defines the lifecycle protocol, scopes, and safety rules—your component runtime decides when hooks run.

---

# **5. A Mental Model Preview**

You’ll get the full internal flow in Chapter 3, but here’s the “shape”:

```txt
┌──────────────────────────────┐
│ register(plugin)             │  (global registry; setup runs once)
└───────────────┬──────────────┘
                │
                ▼
┌──────────────────────────────┐
│ use(plugin)                  │  (adds to current scope; returns disposer)
└───────────────┬──────────────┘
                │
                ▼
┌──────────────────────────────┐
│ _callPlugins(hook, inst, ...) │  (sync dispatch across active plugins)
│  - build ctx per plugin       │  (capability-scoped)
│  - isolate errors             │
│  - collect disposers          │  (auto-run on onUnmount)
│  - record perf + errors       │
└───────────────┬──────────────┘
                │
                ▼
┌──────────────────────────────┐
│ getPluginDiagnostics()        │  (read errors + perf counters)
└──────────────────────────────┘
```

---

# **6. Exported Surface (High-Level Overview)**

This module exports **two categories** of things:

### **A) The plugin runtime API**

* `configurePluginScheduler(opts)`
* `register(plugin)`
* `unregister(name)`
* `enable(name)`
* `disable(name)`
* `use(pluginOrArray)`
* `withPlugins(plugins, renderFn)`
* `getInstalledPlugins()`
* `getPluginDiagnostics()`

### **B) Back-compat + example plugins**

* `useComponentPlugin(plugin)` *(deprecated)*
* `_callPlugins(name, ...args)` *(deprecated, but still the dispatch entrypoint used by legacy hosts)*
* `LoggerPlugin`
* `TimeSlicePlugin`
* `DirectivePlugin`
* `PresencePlugin`
* `SSRHeadPlugin`

> **Note**
> The “example plugins” are real exports (not pseudocode). They’re intentionally small and copy/paste friendly.

---

# **7. Key Behavioral Guarantees (from the Source Code)**

These details matter in production because they define what you can rely on.

### ✅ Confirmed: `setup(ctx)` runs once per registered plugin meta

* On `register(plugin)` and on first scoped use of an ephemeral plugin, the runtime ensures `setup(...)` is invoked once.
* The return value of `setup(...)` is treated as a disposer and called when the plugin is **unregistered**.

### ✅ Confirmed: Hook return values can act as:

* a **veto**: if a hook returns `false`, dispatch stops and the dispatcher returns `false`
* an **instance disposer**: if a hook returns a function and an `inst` exists, it will be stored and run automatically when `onUnmount` is dispatched

### ✅ Confirmed: Errors are isolated

If a hook throws:

* the error is recorded into diagnostics
* the plugin’s own `onError(inst, ctx, error)` is attempted (if present)
* dispatch continues unless vetoed by return `false`

---

### ✅ Confirmed: Context is capability-gated

Example: `ctx.dom` is only defined when the plugin includes `"dom"` in `capabilities`.

---

### ✅ Confirmed: Global publishing bridge exists

At module evaluation time, an IIFE attaches a non-enumerable global:

* `globalThis.RawNodeReactive.ComponentPlugins = { ...api }`

This is what makes the module usable in “script tag / no build step” environments.

---

### ⚠️ Needs attention (implementation detail): `ctx.schedule(..., { lane })` currently does **not** honor `lane`

The `lane` option is accepted in the signature, but the current implementation schedules draining using the **global scheduler mode** (`SCHED.mode`), not per-task lanes.

What *does* work today:

* `priority: 'high'|'normal'|'low'` affects queue ordering
* `configurePluginScheduler({ mode })` controls the yielding strategy (microtask/rAF/idle)

What is *currently a no-op*:

* `opts.lane` passed to `ctx.schedule(...)`

You’ll see this documented precisely in Chapter 6 §“Scheduler Deep Dive”.

---

# **8. Who Should Use `plugins.js`?**

Use it when you want:

* **Cross-cutting behaviors** that apply to multiple components
* A safe place for:

  * DOM directive extensions
  * router navigation helpers
  * hydration/SSR taps
  * instrumentation and diagnostics
* **Scoped behavior** (apply plugins only to a subtree / render pass)
* **Production-grade safety**: errors don’t kill the app, and diagnostics are built-in

---

# **9. When You Should NOT Use It**

Avoid plugins for concerns that belong inside a single component instance:

* local state modeling
* local effects that never escape the component
* purely presentational logic

Also avoid using plugins as a “global dependency injection container”:

* the context is intentionally minimal
* capabilities are about **host-provided surfaces**, not general-purpose service location

> **Tip**
> A good heuristic: **if you’d explain it as “app behavior”, it’s plugin-worthy**.
> If you’d explain it as “this component’s behavior”, keep it in the component.

---

# **10. Chapter 1 Summary**

`component/plugins.js` provides RawNode Reactive with a production-ready plugin runtime that is:

* **Scoped** (global + temporary subtree scopes)
* **Safe** (error-isolated hooks + bounded diagnostics)
* **Performant** (time-sliced scheduler + priority queues)
* **Least-privilege** (capability-scoped plugin contexts)
* **Build-free** (UMD global publishing for no-tooling environments)

---

Reply: **“Begin Chapter 2”** to continue.

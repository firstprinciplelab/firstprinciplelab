# **RawNode Reactive — Component Plugins (`resources/assets/js/reactive/component/plugins.js`) Documentation**

## **CHAPTER 2 — When to Use It vs Not Use It**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. What This Chapter Covers**

This chapter helps you decide whether **RawNode Reactive’s Component Plugins runtime** is the right tool for the job.

You’ll learn:

* The **best-fit use cases** for `plugins.js` (cross-cutting features, lifecycle instrumentation, directive bridges, router hooks, etc.)
* When **not** to use it (and what to use instead)
* Practical **decision guidance** and **anti-patterns**
* How **capabilities** shape what a plugin can do (DOM/router/ws/ssr gating)

✅ Confirmed: This module is built around **plugins as plain objects**, **capability-scoped contexts**, and **error-isolated lifecycle hook dispatch**. 

---

# **2. When You *Should* Use Component Plugins**

Use this module when you need **cross-cutting behavior** that:

* Must run **across many components/instances**
* Must hook into **component lifecycle phases** (create/mount/update/unmount)
* Should be **isolated** so plugin errors don’t break the app
* Benefits from a **capability-scoped API surface**, rather than a huge “everything is available” context

Below are the most “native” fits.

---

## **2.1 Cross-cutting instrumentation (logging, analytics, profiling, tracing)**

If you want to observe or instrument component lifecycles consistently—without sprinkling code through every component—plugins are ideal.

Examples:

* Log mount/unmount
* Measure hook durations
* Feed a devtools panel
* Report errors to a central sink

✅ Confirmed: The runtime records basic **perf counters** and stores a bounded **error ring buffer**, exposed via `getPluginDiagnostics()`. 

---

## **2.2 Centralized cleanup for lifecycle-tied resources**

If a hook returns a disposer function (like “unsubscribe”, “removeEventListener”, etc.), the runtime can associate it with the instance lifecycle.

Typical plugin-managed resources:

* Global event listeners tied to a component instance
* Observers (ResizeObserver, IntersectionObserver)
* Subscriptions (websocket presence, broadcast channel)
* Timers and intervals

✅ Confirmed: Hook return values that are functions are collected and later invoked during unmount handling. 

> Note
> You still need to *return a disposer* from the hook if you want that cleanup to be automatically run.

---

## **2.3 DOM integration as a “capability” (directives + binders + rebind)**

If your plugin’s goal is to extend the template/runtime DOM layer, this module gives you a clean bridge:

* Register custom directives (via the directives registry)
* Register binders (matcher-based binding bridges)
* Re-scan / rebind a subtree after morphing or dynamic insertion

✅ Confirmed: `ctx.dom` only exists when the plugin declares the `"dom"` capability. It contains `registerDirective`, `registerBinder`, `rebind`, and `hasDirective`.

---

## **2.4 Router integration as a “capability” (navigate / preload / createRouter)**

If you want plugins that augment navigation behavior (prefetching heuristics, logging route transitions, link interception strategies), the module provides a small router bridge.

✅ Confirmed: `ctx.router` is only present when the plugin declares `"router"` capability, and exposes `{ navigate, preload, createRouter }`.

---

## **2.5 SSR & hydration taps (when your runtime supports it)**

This module explicitly recognizes hooks like:

* `onSSRRender`
* `onHydrateStart`
* `onHydrateEnd`

✅ Confirmed: The hook dispatcher can call any hook name you dispatch through it; these hook names are included in the module’s “known hook” set (used as documentation/intent). 

⚠️ Needs verification: **SSR compatibility depends on your SSR environment**, because this module imports DOM-oriented modules (directives/compile helpers) at module load time. If your SSR runtime doesn’t provide DOM APIs (or doesn’t bundle them conditionally), importing may fail.

---

# **3. When You *Should Not* Use Component Plugins**

This runtime is powerful, but it’s intentionally opinionated in a few ways. Avoid it in these situations.

---

## **3.1 Component-specific UI logic**

If the behavior only applies to **one component** (or a tiny handful), a plugin often becomes:

* More indirection than value
* Harder to reason about than colocated logic

Prefer:

* Component-local logic (your component’s own lifecycle)
* Signals/effects directly inside the component

✅ Confirmed: Plugins are designed to run lifecycle hooks across the active plugin set, which is inherently “cross-cutting.” 

---

## **3.2 You need async hook ordering or awaiting**

Hooks in this runtime are invoked **synchronously**.

That means:

* Returning a Promise does **not** pause the pipeline
* There is no “await plugin hook before continuing” behavior in this module

If you need:

* A guaranteed async pipeline
* Transaction-like middleware (async guards, async reducers)

Prefer:

* Router-level guards/middleware (if your router provides them)
* Your own async orchestrator outside this plugin system

✅ Confirmed: Hook dispatch is implemented as a synchronous loop; it treats `false` as a veto, and it doesn’t await. 

---

## **3.3 You want scoped isolation from global plugins**

This is subtle but important.

✅ Confirmed: The “active plugin set” is built as:

* **All enabled registered plugins** (global registry)
* Plus any **extra scoped plugins** added via `withPlugins(...)`

This means:

* `withPlugins()` is great for *adding extras* for a subtree operation
* It is **not** (currently) a “sandbox that excludes global plugins”

If you need isolation, you’ll need to:

* `disable(name)` temporarily (if you control global state), or
* Structure your app so the plugin is not registered globally in the first place

✅ Confirmed: The active set is assembled from the global registry plus scope extras. 

> Warning
> Don’t assume that removing a registered plugin from a scope disposer deactivates it globally—registered plugins still participate as long as they are enabled.

---

## **3.4 You expect per-task scheduling lanes to work today**

The scheduler API accepts:

```js
ctx.schedule(fn, { lane: "raf" });
```

✅ Confirmed: In the current implementation, the `lane` option is read into a local variable but **is not used to choose the scheduling mechanism**. The draining mode is controlled by the global scheduler config (`configurePluginScheduler`) and defaults. 

So:

* Use `configurePluginScheduler({ mode: "raf" })` if you want rAF cadence globally
* Treat `{ lane: ... }` as **currently non-functional / future-facing**

---

# **4. Decision Matrix**

Use this quick matrix to choose the right approach.

| Scenario                                                    | Use `plugins.js`? | Why                                           | Prefer Instead                       |
| ----------------------------------------------------------- | ----------------: | --------------------------------------------- | ------------------------------------ |
| Add logging/perf tracing across all components              |             ✅ Yes | Centralized lifecycle observation             | N/A                                  |
| Register a custom directive (`r-*`) from one place          |             ✅ Yes | `ctx.dom.registerDirective()` bridge          | Direct import into your boot file    |
| Add router prefetching policy or navigation logging         |             ✅ Yes | `ctx.router.navigate/preload` bridge          | Router middleware (if available)     |
| Add behavior to a single component only                     |              ❌ No | Plugin adds indirection                       | Component-local code                 |
| You need async hook chain / await guarantees                |              ❌ No | Hooks are sync-only                           | Async orchestrator / router guards   |
| Collect SSR head tags during SSR                            |          🟡 Maybe | Hook exists, but SSR env must support imports | SSR pipeline-specific utilities      |
| Implement a real store/cache/ws client via ctx.store/ctx.ws |    ❌ Not directly | These are stubs/markers                       | Import your store/ws client directly |

✅ Confirmed: The module intentionally keeps `store/cache/ws/ssr` minimal (empty objects as capability markers). 

---

# **5. Capability Gating: “What You Get in `ctx` Depends on Declared Capabilities”**

A plugin can declare:

```js
export const MyPlugin = {
  name: "my.plugin",
  capabilities: ["dom", "router"], // etc
  setup(ctx) {
    // ctx.dom + ctx.router are now available
  }
};
```

✅ Confirmed: The context is **constructed per plugin** and frozen, exposing only the allowed capability bridges. 

---

## **5.1 Capability map**

| Capability | `ctx` field   | What you can do                                                            | Notes                              |
| ---------- | ------------- | -------------------------------------------------------------------------- | ---------------------------------- |
| *(always)* | `ctx.signals` | `{ signal, computed, effect, memo, batch, onCleanup }`                     | Stable reactive surface            |
| `dom`      | `ctx.dom`     | Register directives, register binders, rebind subtree, test for directives | Bridges directives + compile       |
| `router`   | `ctx.router`  | `navigate()`, `preload()`, `createRouter`                                  | Thin wrapper with try/catch        |
| `store`    | `ctx.store`   | `{}`                                                                       | Marker only (bring your own store) |
| `cache`    | `ctx.cache`   | `{}`                                                                       | Marker only                        |
| `ws`       | `ctx.ws`      | `{}`                                                                       | Marker only                        |
| `ssr`      | `ctx.ssr`     | `{}`                                                                       | Marker only                        |

✅ Confirmed: `ctx.dom` and `ctx.router` are only present if `meta.caps` contains the capability string.

---

## **5.2 Minimal examples by capability**

### **DOM capability example: register a directive + rebind**

```js
import { register } from "./component/plugins.js";

export const HotkeyPlugin = {
  name: "dom.hotkey",
  capabilities: ["dom"],
  setup(ctx) {
    // Register directive: r-hotkey="Enter"
    const unDir = ctx.dom.registerDirective("hotkey", () => ({
      mount(el, value) {
        const key = String(value || "Enter");
        const on = (e) => (e.key === key ? el.click() : 0);
        el.addEventListener("keydown", on);
        return () => el.removeEventListener("keydown", on);
      },
    }));

    // Later, you can ctx.dom.rebind(root, ctxValues) after DOM morph/replace.
    return () => unDir();
  },
};

register(HotkeyPlugin);
```

✅ Confirmed: `registerDirective()` returns a disposer from the directives layer; this runtime wraps it and also attempts to `unregisterDirective(name)` on disposal.

---

### **Router capability example: observe navigation intent**

```js
import { register } from "./component/plugins.js";

export const RouterLogger = {
  name: "router.logger",
  capabilities: ["router"],
  onMount(_inst, ctx) {
    // Example: preload “/dashboard” on mount
    ctx.router.preload("/dashboard");

    // Example: navigate later
    ctx.schedule(() => ctx.router.navigate("/dashboard"), { priority: "low", tag: "router.logger" });
  },
};

register(RouterLogger);
```

✅ Confirmed: The router bridge wraps `navigate()` and `preload()` in try/catch to avoid plugin crashes.

---

# **6. Anti-Patterns & Gotchas**

This section exists to save you time in real projects.

---

## **6.1 Missing `plugin.name` creates “ephemeral” plugins**

* `register(plugin)` **requires** `plugin.name` (throws if missing).
* `use(plugin)` can create an ephemeral plugin meta when `name` is missing/falsey.

✅ Confirmed: If `name` is missing, the runtime generates an `anon:<random>` name internally. 

> Tip
> Always provide a stable `name` so diagnostics, enable/disable, and ordering remain predictable.

---

## **6.2 Overwriting a plugin does *not* rerun `setup()`**

If you call `register()` with a name that already exists:

* The plugin object is replaced
* Priority/capabilities may be updated
* But `setup()` will **not** rerun if it already ran once

✅ Confirmed: Setup is guarded by `setupRan`. 

**Recommended approach in dev/hot reload scenarios:**

* `unregister(name)`
* then `register(newPlugin)`

---

## **6.3 Don’t assume `withPlugins()` means “only these plugins”**

✅ Confirmed: `withPlugins()` pushes a new scope (adds extras), executes `renderFn`, then pops the scope. Global plugins still exist as long as enabled. 

---

## **6.4 Don’t rely on `{ lane: "raf" }` per call (yet)**

✅ Confirmed: `ctx.schedule(fn, { lane })` currently ignores lane when selecting the scheduling mechanism. Use `configurePluginScheduler({ mode })` instead. 

---

# **7. Summary**

* Use `plugins.js` when you need **cross-cutting lifecycle behavior**: directives, router hooks, instrumentation, global cleanup, and error isolation.
* Avoid it for component-local logic, async pipelines, or “global plugin isolation.”
* Capabilities intentionally **limit what a plugin can touch**, keeping plugin contexts small and explicit.

In **Chapter 3**, we’ll build the **mental model**: the registry, scopes, hook dispatch rules, veto behavior, cleanup collection, and the cooperative scheduler flow.

---

Reply: **“Begin Chapter 3”** to continue.

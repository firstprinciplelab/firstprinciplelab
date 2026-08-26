# **RawNode Reactive — `resources/assets/js/reactive/component/plugins.js` Documentation**

## **CHAPTER 7 — Recipes & Patterns (Real-World Plugin Usage)**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **7.1 Quick Orientation (Read This Before Copy/Paste)**

This chapter is an **examples-first** guide to using the Component Plugins system effectively in real applications.

### ✅ Confirmed fundamentals (from the runtime)

* **`ctx` is always appended as the *last* argument** to plugin hook calls. In hooks that only receive the component instance, that means `(inst, ctx)`—but if you pass extra hook arguments, `ctx` comes last. 
* If a plugin hook **returns a function**, it is treated as a **per-instance disposer** and will be **auto-run when `onUnmount` is dispatched** for that instance. 
* If a plugin hook **returns `false`**, it **vetoes** (stops) further plugin execution for that hook, and the dispatcher returns `false`. 

### Important vocabulary refresher

| Term                  | Meaning                                                                         | Where it lives                                    |
| --------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------- |
| **Registered plugin** | Stored in the global registry (`REG`) and active (if enabled) everywhere        | `register()` / `enable()` / `disable()`           |
| **Scope plugin**      | Temporarily added on top of global registry for a subtree / block of work       | `use()` / `withPlugins()`                         |
| **Ephemeral plugin**  | A plugin object *without registration* (or without `name`) used in a scope only | `use()` allows “ephemeral” meta when not in `REG` |

---

# **7.2 Recipe Index**

Use this to jump straight to what you need.

| Recipe   | What you’re building                             | Core APIs                                                         |
| -------- | ------------------------------------------------ | ----------------------------------------------------------------- |
| **7.3**  | Global logger / boot-time instrumentation        | `register()`                                                      |
| **7.4**  | Side-effects with automatic per-instance cleanup | disposer-return → auto-run on `onUnmount`                         |
| **7.5**  | Scoped debug plugins (safe in tests)             | `withPlugins()`                                                   |
| **7.6**  | Runtime feature flags + ordering                 | `enable()` / `disable()` + priority ordering                      |
| **7.7**  | Time-slicing heavy work (no long tasks)          | `ctx.schedule()` + `configurePluginScheduler()`                   |
| **7.8**  | DOM directives via plugins                       | `capabilities:["dom"]` + `ctx.dom.registerDirective()`            |
| **7.9**  | Router-aware plugins                             | `capabilities:["router"]` + `ctx.router.preload()` / `navigate()` |
| **7.10** | Diagnostics dashboard                            | `getPluginDiagnostics()`                                          |
| **7.11** | Script-tag / non-module usage                    | `RawNodeReactive.ComponentPlugins` UMD attach                     |
| **7.12** | SSR + hydration hooks                            | `onSSRRender`, `onHydrateStart/End` (host-dispatched)             |

---

# **7.3 Recipe: Global “Boot Plugin” (Logger / Analytics / Tracing)**

### When to use

* You want a plugin active **everywhere** (all components, all mounts).
* You want one-time initialization via `setup()`.

### Pattern

```js
import { register } from "./component/plugins.js";
import { LoggerPlugin } from "./component/plugins.js";

// Global install (enabled by default)
register(LoggerPlugin);
```

✅ Confirmed: `register()` installs into the global registry, requires `plugin.name`, runs `setup()` once, and enables the plugin by default. 

### Use the built-in example plugin

`LoggerPlugin` is provided directly in the module and logs lifecycle hooks. 

---

# **7.4 Recipe: Side-Effects With Automatic Per-Instance Cleanup (The “Return a Disposer” Trick)**

### Why this matters

The plugin runtime collects disposer functions returned from hook handlers and automatically runs them on `onUnmount`. That means you can write clean, leak-free plugins without manually tracking instances.

✅ Confirmed behavior:

* If your hook returns `() => cleanup()`, it’s stored per instance. 
* When `onUnmount` runs for that instance, all stored cleanups run once. 

### Example: Window event listener cleanup without writing `onUnmount`

```js
export const WindowResizePlugin = {
  name: "window.resize",
  onMount(inst, ctx) {
    const onResize = () => {
      // do something with inst
      ctx.log("[window.resize] resize", inst);
    };

    window.addEventListener("resize", onResize);

    // ✅ returning a disposer is enough
    return () => window.removeEventListener("resize", onResize);
  },
};
```

### Gotchas

* **Cleanup only happens if your host calls `onUnmount`.** The plugin system can’t magically detect DOM removals by itself; it reacts to hook dispatch. (This mirrors common lifecycle-based cleanup systems.)

---

# **7.5 Recipe: Scoped Plugins for Tests, Debug Builds, and One-Off Instrumentation**

### When to use

* You want logging/instrumentation only in a specific subtree or operation.
* You need a plugin only during a test mount.
* You want to avoid “global state” side effects.

### Pattern A: `withPlugins(plugins, fn)` (recommended)

✅ Confirmed: `withPlugins()` pushes a new scope, uses the plugins for the duration of `renderFn`, and **always pops the scope** (even if `renderFn` throws). 

```js
import { withPlugins } from "./component/plugins.js";
import { LoggerPlugin } from "./component/plugins.js";

withPlugins([LoggerPlugin], () => {
  // mount / render your subtree here
  mountAppInto(document.querySelector("#app"));
});
```

### Pattern B: Manual `use()` + disposer

✅ Confirmed: `use()` returns a disposer that removes those plugins from the **current scope**. 

```js
import { use } from "./component/plugins.js";

const unuse = use({
  name: "debug.once",
  onCreate(inst, ctx) { ctx.log("[debug.once] created", inst); },
});

try {
  mountAppInto(document.querySelector("#app"));
} finally {
  unuse(); // remove from scope
}
```

---

# **7.6 Recipe: Runtime Feature Flags + Deterministic Hook Ordering**

## 7.6.1 Toggling behavior with `enable()` / `disable()`

✅ Confirmed:

* `enable(name)` re-enables a registered plugin and ensures `setup()` ran. 
* `disable(name)` turns it off without unregistering. 

```js
import { register, enable, disable } from "./component/plugins.js";

register({
  name: "analytics",
  setup(ctx) { ctx.log("[analytics] setup"); },
  afterUpdate(inst, ctx) { /* ... */ },
});

disable("analytics"); // user opted out
enable("analytics");  // user opted in
```

## 7.6.2 Ordering: priority wins (then name)

✅ Confirmed: enabled plugins are sorted by `priority` descending, then by name for stability. 

**Use this for:**

* auth/guard plugins that must run before observers/loggers
* metrics plugins that should wrap timing around others

```js
export const GuardPlugin = {
  name: "guard",
  priority: 100, // runs earlier than default priority 0 plugins
  beforeUpdate(inst, ctx) {
    const ok = canUpdate(inst);
    if (!ok) return false; // ✅ veto (if your host checks return)
  },
};
```

✅ Confirmed: returning `false` causes dispatch to stop and returns `false`. 

> Note: Whether a veto actually *prevents* an update depends on your component runtime checking the return value from `_callPlugins(...)`. The plugin dispatcher supports it; your host must opt into it.

---

# **7.7 Recipe: Time-Slicing Heavy Work With `ctx.schedule()`**

### What you get

A cooperative scheduler that runs queued tasks in slices and can use:

* microtasks (default)
* `requestAnimationFrame`
* `requestIdleCallback` (if available)

✅ Confirmed:

* `configurePluginScheduler({ mode, sliceMs })` sets the scheduling backend and slice duration. 
* The scheduler drains queues and yields once the slice budget expires (`sliceMs`). 

### Recommended pattern: break work into chunks

```js
import { configurePluginScheduler } from "./component/plugins.js";

configurePluginScheduler({ mode: "raf", sliceMs: 8 });

export const IndexBuildPlugin = {
  name: "index.build",
  onMount(inst, ctx) {
    const items = inst.items || [];
    let i = 0;

    const step = () => {
      const end = Math.min(i + 200, items.length);
      for (; i < end; i++) buildIndexFor(items[i]);

      if (i < items.length) {
        ctx.schedule(step, { priority: "low", tag: "index.build" });
      }
    };

    ctx.schedule(step, { priority: "low", tag: "index.build:init" });
  },
};
```

### ⚠️ Known nuance: `lane` is currently not an override

`ctx.schedule(fn, { lane: "raf" })` is accepted, but the scheduler ultimately uses **the global `SCHED.mode`** to decide whether it drains on microtask/raf/idle. The `lane` variable is computed but not used to choose the backend. 

So: **set the backend using `configurePluginScheduler()`**.

### Errors in scheduled tasks

✅ Confirmed: exceptions thrown inside scheduled tasks are caught and recorded as diagnostics (not thrown outward). 

---

# **7.8 Recipe: DOM Directives via Plugins**

This is how you ship directives as installable packages.

## 7.8.1 Enable DOM APIs via capabilities

✅ Confirmed: `ctx.dom` exists only if the plugin declares `capabilities` containing `"dom"`. 

```js
export const MyDomPlugin = {
  name: "dom.myPlugin",
  capabilities: ["dom"],
  setup(ctx) {
    // ctx.dom is available here
  },
};
```

## 7.8.2 Register a directive (example: `DirectivePlugin`)

A copy-paste directive example is already included in the module: it registers a `"hotkey"` directive. 

```js
import { register } from "./component/plugins.js";
import { DirectivePlugin } from "./component/plugins.js";

register(DirectivePlugin);
```

✅ Confirmed: `ctx.dom.registerDirective(name, factory)` exists in the DOM capability surface. 

## 7.8.3 Rebinding directives after DOM injection

✅ Confirmed: `ctx.dom.rebind(root)` runs `compileAll(root, ctx)` and then `applyDirectivesTree(root, ctx)`. 

**Use-case:** if your component injects HTML strings or clones nodes and you need directives re-applied.

```js
export const AutoRebindPlugin = {
  name: "dom.autoRebind",
  capabilities: ["dom"],
  afterUpdate(inst, ctx) {
    if (inst.root) ctx.dom.rebind(inst.root);
  },
};
```

> Performance tip: `rebind()` implies a subtree scan + directive work. Use it deliberately (e.g., on specific containers), not on every tiny update.

## 7.8.4 ⚠️ Binder unregistration may not exist in this build

The plugin runtime’s DOM API assumes `registerBinder(...)` returns a disposer “by convention”, but **`directives-on-bind.js` in this codebase does not return anything** (so it can’t be unregistered). 

If you need removable binders, you’ll either:

* keep binders registered for the life of the app (most common), or
* implement your own binder registry that returns an unregister function.

(There are hints of a build where `registerBinder` does return a disposer, but that’s not what `plugins.js` imports here.) 

---

# **7.9 Recipe: Router-Aware Plugins (Prefetch, Navigation Observability)**

## 7.9.1 Enable router APIs via capabilities

✅ Confirmed: `ctx.router` exists only if `"router"` is present in `capabilities`. It exposes:

* `navigate(href, opts)`
* `preload(href)`
* `createRouter` (bridged through) 

```js
export const RouterObserverPlugin = {
  name: "router.observer",
  capabilities: ["router"],
  onMount(inst, ctx) {
    ctx.router.preload("/dashboard");
  },
};
```

The underlying router module exports `navigate()` and `preload()`, which the plugin context calls internally. 

## 7.9.2 Combo pattern: DOM + router “prefetch on hover” directive

```js
export const PrefetchDirectivePlugin = {
  name: "dom.router.prefetch",
  capabilities: ["dom", "router"],
  setup(ctx) {
    // r-prefetch="/route"
    return ctx.dom.registerDirective("prefetch", () => ({
      mount(el, value) {
        const href = String(value || "");
        if (!href) return;

        const onEnter = () => ctx.router.preload(href);
        el.addEventListener("mouseenter", onEnter);

        return () => el.removeEventListener("mouseenter", onEnter);
      },
    }));
  },
};
```

---

# **7.10 Recipe: Diagnostics Dashboard (Perf Counters + Error Ring Buffer)**

✅ Confirmed: `getPluginDiagnostics()` returns:

* `scheduler: { mode, sliceMs }`
* `plugins: [{ name, enabled, priority, calls, timeMs, maxMs }]`
* `errors: [...]` (bounded ring buffer) 

### Minimal “print diagnostics” snippet

```js
import { getPluginDiagnostics } from "./component/plugins.js";

setInterval(() => {
  const diag = getPluginDiagnostics();
  console.table(diag.plugins.map(p => ({
    name: p.name,
    enabled: p.enabled,
    mountCalls: p.calls.onMount || 0,
    mountTimeMs: p.timeMs.onMount || 0,
    mountMaxMs: p.maxMs.onMount || 0,
  })));
  if (diag.errors.length) {
    console.log("Recent plugin errors:", diag.errors.slice(-3));
  }
}, 2000);
```

### Bonus: plugin-level profiler taps

The dispatcher calls optional:

* `onHookScheduled(...)` before the hook runs
* `onHookStart(...)` and `onHookEnd(...)` in the `finally` path with start time and duration 

You can build a plugin that *profiles other plugins* by implementing these methods.

---

# **7.11 Recipe: Non-Module Usage (UMD / Script Tag Builds)**

✅ Confirmed: The module attaches a non-enumerable API at:
`globalThis.RawNodeReactive.ComponentPlugins` (or `window.RawNodeReactive.ComponentPlugins`). 

That API includes:

* `register`, `unregister`, `enable`, `disable`, `use`, `withPlugins`, `configurePluginScheduler`, `getInstalledPlugins`, `getPluginDiagnostics`
* plus legacy shims `useComponentPlugin`, `_callPlugins` 

### Example (script tag)

```html
<script>
  const { register } = RawNodeReactive.ComponentPlugins;

  register({
    name: "logger",
    onMount(inst, ctx) { ctx.log("Mounted", inst); }
  });
</script>
```

---

# **7.12 Recipe: SSR + Hydration Hooks (Host-Dispatched Events)**

## 7.12.1 The hooks exist, but your host must call them

The plugin system recognizes hook names including:

* `onSSRRender`
* `onHydrateStart`
* `onHydrateEnd` 

…but `plugins.js` itself doesn’t “do SSR”—it only provides dispatch mechanics. Your SSR renderer / hydrator must dispatch them (typically via `_callPlugins`).

✅ Confirmed: `_callPlugins(name, ...args)` delegates to the dispatcher and preserves “ctx appended last” behavior. 

## 7.12.2 Example: collecting `<title>` from SSR HTML

A minimal example `SSRHeadPlugin` is included in the file. 

**Recommended hook signature to match actual call mechanics**
Because `ctx` is appended last, if your host does:

```js
_callPlugins("onSSRRender", app, htmlString);
```

Then the plugin method should be:

```js
onSSRRender(app, htmlString, ctx) { ... }
```

✅ Confirmed: ctx is appended last to the args array passed into the plugin handler. 

## 7.12.3 Hydration timing

```js
_callPlugins("onHydrateStart", app);
hydrate(app, root);
_callPlugins("onHydrateEnd", app);
```

---

# **Chapter 7 Completion Checklist**

If you implemented one or more recipes above, sanity-check these:

* ✅ Your plugin hooks treat `ctx` as the **last argument**, especially for hooks that receive payloads. 
* ✅ Any per-instance side-effect returns a disposer so unmount cleanup is automatic. 
* ✅ Heavy work is chunked using `ctx.schedule()` and the scheduler backend is configured globally (don’t rely on `lane`). 
* ✅ DOM plugins declare `capabilities:["dom"]` before calling `ctx.dom.*`. 
* ✅ Router plugins declare `capabilities:["router"]` before calling `ctx.router.*`. 

---

Reply: **“Begin Chapter 8”** to continue.

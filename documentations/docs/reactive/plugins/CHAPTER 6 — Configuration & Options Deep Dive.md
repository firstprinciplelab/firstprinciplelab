# **RawNode Reactive — plugins.js Documentation**

## **CHAPTER 6 — Configuration & Options Deep Dive**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **6.1 What’s Actually Configurable in `plugins.js`**

`plugins.js` is intentionally “small surface area” configuration-wise. In practice, you have three real levers:

1. **Global scheduling policy** (how `ctx.schedule()` yields work over time).
2. **Per-plugin “runtime configuration” fields** (enable/disable, priority, capabilities).
3. **Scope lifetime** (global vs temporary installation via `withPlugins()` / `use()`).

Everything else (hook names, lifecycle timing, etc.) is driven by the host component runtime that *calls* the plugin dispatcher.  

---

# **6.2 Global Scheduler Configuration**

## **6.2.1 `configurePluginScheduler(opts)`**

### **Signature**

```js
configurePluginScheduler(opts?: { mode?: 'microtask'|'raf'|'idle', sliceMs?: number }): void
```

 

### **What it changes**

This function updates the module-level scheduler state (`SCHED.mode`, `SCHED.sliceMs`). The scheduler governs **only** work that runs through **the cooperative queue** (i.e., tasks scheduled via `ctx.schedule(...)`).  

### **Options**

#### **`mode`**

Controls *how* the drain is triggered:

| mode          | What it uses                                     | Fallback behavior                                                            |
| ------------- | ------------------------------------------------ | ---------------------------------------------------------------------------- |
| `'microtask'` | `queueMicrotask` (or Promise microtask fallback) | Always available (via fallback)                                              |
| `'raf'`       | `requestAnimationFrame`                          | Falls back to `setTimeout(fn, 0)` when `requestAnimationFrame` doesn’t exist |
| `'idle'`      | `requestIdleCallback`                            | If `requestIdleCallback` is missing, it falls back to microtasks             |

 

#### **`sliceMs`**

* Integer-ish millisecond time budget per drain (the code truncates with `| 0`).
* Used as the default drain budget when `requestIdleCallback` is not providing `deadline.timeRemaining()`. 

---

## **6.2.2 Default scheduler values (important!)**

✅ **Confirmed behavior:** `plugins.js` initializes its scheduler defaults by reading the *directives* scheduler policy (DOM layer) at module initialization:

* `mode` defaults to `pol.mode` or `'microtask'`
* `sliceMs` defaults to `pol.budgetMs` or `7`

 

This is meant to keep plugin work-yielding aligned with directive scanning/binding defaults **at startup**.

---

# **6.3 `ctx.schedule()` Deep Dive (Queueing + Priorities)**

## **6.3.1 What scheduling actually does**

`ctx.schedule(fn, opts)` pushes a task into one of three priority queues:

* `high`
* `normal` (default)
* `low`

The drain then executes tasks in **high → normal → low** order until the time budget expires.  

## **6.3.2 `ctx.schedule(fn, opts)` options**

### **Signature (from `PluginCtx` typedef)**

```js
schedule(fn: Function, opts?: { lane?: ScheduleMode, priority?: Priority, tag?: string }): void
```



### **`priority`**

* `'high' | 'normal' | 'low'`
* Defaults to `'normal'` if not provided. 

### **`tag`**

* Stored onto the queued task as both `plugin` and `tag` fields.
* Used when recording scheduler errors (`hook: "schedule"`) to attribute failures.  

### **`lane`**

🧪 **Experimental / currently a no-op as implemented:**
The scheduler reads `opts.lane` into a local variable, but does not use it to select a scheduling mechanism. The drain trigger uses the **global** `SCHED.mode` only.  

**Practical consequence:** setting `{ lane: 'raf' }` on a task does *not* override `configurePluginScheduler({ mode: ... })`. (You can see the intent in `TimeSlicePlugin`, but the current implementation does not switch lanes per-task.)  

---

# **6.4 Keeping Scheduling Aligned Across Subsystems**

Because plugin scheduler defaults are *snapshotted* from `directives.js` policy at module init, this pattern matters:

## **6.4.1 Directive scheduler policy setters**

`directives.js` exposes:

* `setDirectiveSchedulerPolicy({ mode, budgetMs })`
* `getDirectiveSchedulerPolicy()`

with defaults `{ mode: 'microtask', budgetMs: 7 }`. 

## **6.4.2 What does NOT happen automatically**

⚠️ **Needs awareness:** If you change directive scheduler policy *after* `plugins.js` has already been evaluated/imported, plugin scheduling will **not** automatically follow—because `plugins.js` stores its own `SCHED` object.  

## **6.4.3 Recommended “stay aligned” approach**

When you change directive scheduling at runtime, also set plugin scheduling explicitly:

```js
import { setDirectiveSchedulerPolicy } from './libs/directives.js';
import { configurePluginScheduler } from './plugins.js';

setDirectiveSchedulerPolicy({ mode: 'raf', budgetMs: 10 });
configurePluginScheduler({ mode: 'raf', sliceMs: 10 });
```

That keeps DOM directive work and plugin-yielded work consistent.  

---

# **6.5 Per‑Plugin Runtime Configuration**

Each plugin can define configuration-like fields that alter how it participates.

## **6.5.1 `priority`**

* Higher runs first.
* Sorting is `priority desc`, then `name` as tie-breaker. 

## **6.5.2 `enabled`**

* Registered plugins can be toggled via `enable(name)` / `disable(name)`. 
* Disabled plugins are skipped during dispatch. 

## **6.5.3 `capabilities`**

A string array that shapes the **capability-scoped context (`ctx`)** a plugin receives (details in **6.6**).  

## **6.5.4 `setup(ctx)` is “configuration-time”**

`setup(ctx)`:

* Runs once per plugin meta when first ensured (`_ensureSetup(meta)`).
* May return a disposer stored as `setupDisposer`.
* `unregister(name)` runs that disposer. 

⚠️ **Gotcha (confirmed):** `register()` overwrites an existing plugin definition *without resetting* `setupRan`. If you “re-register” a plugin with a new `setup`, it won’t run again unless you `unregister()` first.  

---

# **6.6 Capabilities: What They Enable (and What They Don’t)**

## **6.6.1 Capability matrix**

| Capability | `ctx` field  | What you get                                                       |
| ---------- | ------------ | ------------------------------------------------------------------ |
| `'dom'`    | `ctx.dom`    | directive registry + binder bridge + `rebind()` + `hasDirective()` |
| `'router'` | `ctx.router` | `navigate`, `preload`, `createRouter`                              |
| `'store'`  | `ctx.store`  | currently `{}` placeholder                                         |
| `'cache'`  | `ctx.cache`  | currently `{}` placeholder                                         |
| `'ws'`     | `ctx.ws`     | currently `{}` placeholder                                         |
| `'ssr'`    | `ctx.ssr`    | currently `{}` placeholder                                         |

 

✅ **Confirmed:** `store/cache/ws/ssr` are intentionally minimal empty objects in this module (“no heavy coupling”). Treat them as capability *signals*, not full service containers. 

---

## **6.6.2 DOM capability (`ctx.dom`)**

### **`ctx.dom.registerDirective(name, factory)`**

Bridges to the directives registry (`registerDirective`, `unregisterDirective`). The returned disposer attempts both:

1. the disposer returned by the DOM layer, and
2. `unregisterDirective(name)`
   to ensure cleanup. 

### **`ctx.dom.registerBinder(matcher, binder)`**

Bridges to `directives-on-bind.js`’s `registerBinder`. 

⚠️ **Important reality check:** In the current `directives-on-bind.js`, `registerBinder(...)` does **not** return a disposer (it returns `undefined`). So your plugin should treat the return value as *optional*.  

✅ **Confirmed matcher input:** the matcher function is evaluated against a **binding key string** (not an `Attr` object). 

### **`ctx.dom.rebind(root, ctx?)`**

Runs:

1. `compileAll(root, ctx)`
2. `applyDirectivesTree(root, ctx)` 

`compileAll` itself composes multiple passes (advanced compile + directive compile + binder application) and returns an unbind function. 

⚠️ **Operational note:** Because `rebind()` invokes both `compileAll(...)` and `applyDirectivesTree(...)`, repeated calls can cause repeated binding unless the underlying directive system is idempotent for your directives. This module intentionally catches and records errors for this hook (`hook: "dom.rebind"`). 

---

## **6.6.3 Router capability (`ctx.router`)**

When enabled, `ctx.router` exposes:

* `navigate(href, opts)` → calls router’s `navigate` in a try/catch
* `preload(href)` → calls router’s `preload` in a try/catch
* `createRouter` → direct reference to router factory

Errors are swallowed by design here (so plugins can “try” router integration without taking down the render pipeline).  

---

# **6.7 Scope Lifetime as Configuration**

## **6.7.1 Global vs scoped installation**

* `register()` puts the plugin in the global registry.
* `use()` adds the plugin meta into the **current scope** (global scope by default).
* `withPlugins()` creates a temporary scope, installs plugins for the duration of `renderFn`, then pops the scope.  

## **6.7.2 Why this matters for “configuration”**

This is how you implement “feature flags” or “only for this subtree” behavior:

* Global: `register(plugin); use(plugin);`
* Subtree/one-shot: `withPlugins([plugin], () => mountOrRender(...))`

✅ `withPlugins` guarantees cleanup (it always calls the disposer + pops the scope in a `finally`). 

⚠️ **`use()` disposer scope note:** the disposer removes plugins from *whatever scope is current at disposer-call time* (it looks up `SCOPES[SCOPES.length - 1]`). So: **call the disposer while you’re still in the same scope** you installed into (which `withPlugins()` does correctly). 

---

# **6.8 Practical Tuning Recipes**

## **Recipe A: Keep UI smooth**

If plugins schedule non-trivial work, prefer RAF scheduling and a modest slice:

```js
import { configurePluginScheduler } from './plugins.js';

configurePluginScheduler({ mode: 'raf', sliceMs: 8 });
```



## **Recipe B: Background / “best effort” plugin tasks**

If the browser supports `requestIdleCallback`, you can bias tasks into idle time:

```js
configurePluginScheduler({ mode: 'idle', sliceMs: 12 });
```

(If `requestIdleCallback` doesn’t exist, this behaves like microtask mode.) 

## **Recipe C: Chunk large loops using `ctx.schedule()`**

This is the intended pattern for heavy plugin work (cooperative chunking):

```js
function processInChunks(ctx, items, i = 0) {
  const end = Math.min(i + 200, items.length);
  for (; i < end; i++) {
    // ...small unit of work...
  }
  if (i < items.length) {
    ctx.schedule(() => processInChunks(ctx, items, i), { priority: 'low', tag: 'chunk' });
  }
}

// somewhere in your plugin (setup or a hook)
processInChunks(ctx, bigArray);
```

This leverages priority ordering (low priority yields behind critical work).  

---

# **6.9 Validating Configuration with Diagnostics**

Even though “debugging” is a later chapter topic, configuration tuning usually needs quick verification.

## **`getPluginDiagnostics()` includes scheduler config**

It reports:

* `scheduler: { mode, sliceMs }`
* `plugins: [{ name, enabled, priority, calls, timeMs, maxMs }, ...]`
* `errors: [...]` (bounded ring)

 

This is the fastest way to confirm that:

* your scheduler mode/slice changes applied, and
* plugin hooks aren’t unexpectedly expensive (timeMs/maxMs). 

---

## **Chapter 6 Complete**

Reply: **“Begin Chapter 7”** to continue.

 

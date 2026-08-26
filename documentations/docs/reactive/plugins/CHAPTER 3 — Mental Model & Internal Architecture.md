# **RawNode Reactive — Component Plugins Documentation**

## **CHAPTER 3 — Mental Model & Internal Architecture**

*(Production-Grade, Enterprise-Level Documentation)*

---

# 1. What “Component Plugins” actually are

A **Component Plugin** is just an object with a **required** `name`, optional `priority`, optional `capabilities`, an optional one-time `setup(ctx)`, and any number of hook functions like `onMount(inst, ctx)` or `beforeUpdate(inst, ctx)`. The runtime then:

1. **Registers** plugins globally (the `REG` map).
2. **Activates** plugins for the current “scope” (the `SCOPES` stack).
3. **Dispatches** hook calls synchronously (the hook dispatcher).
4. **Collects** per-instance cleanup functions and auto-runs them on `onUnmount`.
5. **Records** diagnostics: bounded error ring + basic per-hook perf counters.

All of that is implemented in this module (no external container required).

✅ **Confirmed invariant:** A plugin is always represented internally as a **PluginMeta** record (name, enabled, priority, caps, setup state).

---

# 2. The “three layers” you should picture

Think of the system as three stacked layers:

### Layer A — Global registry (installed plugins)

* `REG` is a `Map<string, PluginMeta>` holding globally installed plugins (by `plugin.name`).
* A registered plugin is **enabled by default**.
* `register(plugin)` is **idempotent** by name. If a plugin with the same name already exists, its definition is overwritten *without* removing existing “behavior state” (notably: `setup()` will not be rerun).

✅ **Confirmed gotcha:** `register()` overwrites `was.plugin`, `was.priority`, `was.caps`, but does **not** reset `setupRan` / `setupDisposer`. That means swapping a plugin implementation at runtime will *not* automatically re-`setup()` it.

### Layer B — Scopes (temporary activation lists)

* `SCOPES` is a stack; index 0 is the global scope, and `withPlugins()` pushes a new scope temporarily.
* `use(pluginOrArray)` adds plugin metas to the **current scope** (global if you haven’t pushed a scope). It returns a disposer that removes those metas from *the current top scope*.

✅ **Confirmed:** The scope mechanism supports “ephemeral” plugins: if you pass a plugin object without a registered name (or with a name not in `REG` and you don’t register it), the runtime can wrap it as a meta anyway (randomized `anon:...` name) and scope it locally.

### Layer C — Dispatch (calling hook functions)

* When a hook fires, the runtime computes the “active list” as:
  **(all enabled plugins in `REG`) + (scope extras)**, then sorts by priority desc, then name.
* Hooks run **synchronously**, one plugin at a time, with **error isolation** per plugin. A plugin can **veto** by returning `false` (more below).

✅ **Confirmed:** Execution order is deterministic: `(priority desc) then (name ascending)` after combining registry + scope extras.

---

# 3. How plugins become “active” for a hook

When any hook is dispatched, the runtime builds the final list like this:

1. Start with **all enabled** plugins from the global registry `REG`.
2. Add extras from the current scope:

   * If a scoped meta is **not** registered globally, it’s treated as a true scoped/ephemeral plugin and added.
   * If it *is* registered globally, the runtime ensures it’s present **once** in the list (using the global copy from `REG`).

✅ **Confirmed:** If you have a global plugin `name="x"` registered in `REG`, and you “use” another plugin meta with the same `name="x"` in a scope, the dispatcher will prefer the registered plugin and keep only one entry (it will push `REG.get(name)` into the list).

---

# 4. Hook calling semantics: arguments, return values, veto

## 4.1 Hook function lookup

The dispatcher simply checks: does the plugin have a function at `plugin[name]`? If not, it skips it.

✅ **Confirmed:** The set `KNOWN_HOOKS` exists, but the dispatcher does not enforce it; dispatch is “string-based.” If the plugin defines a function matching the hook name, it can be called even if the name isn’t in `KNOWN_HOOKS`.

## 4.2 Hook call signature and `ctx` placement

When a hook runs, the runtime calls it like:

* `fn.apply(plugin, args.concat(ctx))`

So `ctx` is always appended as the **last argument**, which is explicitly designed to be back-compat safe (old hooks that don’t accept `ctx` still work).

✅ **Confirmed:** In practice, you’ll write hooks like:

```js
onMount(inst, ctx) { /* ... */ }
```

…but the runtime is robust if your hook ignores extra args.

## 4.3 Return values and veto

A hook can return:

* **`false`** → veto: the dispatcher stops calling remaining plugins and returns `false`.
* **a function** → treated as a **per-instance disposer** and stored for auto-run later on `onUnmount`.
* anything else → ignored for control flow.

✅ **Confirmed:** Veto is “first false wins.” Dispatcher breaks immediately when a plugin returns `false`.

---

# 5. Cleanup model: setup disposer vs per-instance disposers

There are **two** cleanup channels:

## 5.1 Setup disposer (global / per registration)

* `setup(ctx)` runs **once per plugin meta** (guarded by `setupRan`). If it returns a function, that is stored as `setupDisposer`.
* `unregister(name)` runs `setupDisposer()` if present, then removes the plugin from `REG`.

✅ **Confirmed:** `enable(name)` will call `_ensureSetup()` (so setup runs if it hadn’t yet), but `disable(name)` does **not** call the setup disposer; it only flips `enabled=false`.

Practical consequence: **Disabling is not teardown**. If your setup created global listeners or background timers, you should either:

* return a setup disposer and call `unregister()` when you want teardown, **or**
* design setup to be purely declarative and do the real “attach” work in lifecycle hooks that can be paired with per-instance disposers.

## 5.2 Per-instance disposers (hook returns)

If a hook returns a function and an instance is provided, the runtime stores it in:

* `INSTANCE_CLEANUPS: WeakMap<inst, Map<pluginName, Disposer[]>>`

Then, when the hook name is exactly `"onUnmount"`, it auto-runs all stored disposers for that instance once and deletes the entry.

✅ **Confirmed:** The “auto-cleanup sweep” only triggers on the `onUnmount` hook name and only if `inst` is truthy.

---

# 6. Capability-scoped `ctx`: what plugins can “see” and why

Every hook gets a **capability-scoped context object**, built per plugin meta by `_ctxFor(meta)` and frozen (`Object.freeze`).

### 6.1 Always available

* `ctx.schedule` (cooperative scheduler helper)
* `ctx.signals` exposing `{ signal, computed, effect, memo, batch, onCleanup }`
* `ctx.log` and `ctx.error` (error routes to diagnostics)

✅ **Confirmed:** `ctx.signals` is always available, regardless of plugin capabilities.

### 6.2 Optional capabilities (gated)

If a plugin lists `capabilities: ["dom"]`, it gets `ctx.dom`, including:

* `registerDirective()` which internally calls the DOM layer’s directive registry and guarantees `unregisterDirective(name)` on disposal
* `registerBinder()` bridging to the binder registry (if present)
* `rebind(root, ctx)` which runs compile + directive application
* `hasDirective`

If a plugin lists `capabilities: ["router"]`, it gets `ctx.router` with wrappers:

* `navigate(href, opts)`
* `preload(href)`
* `createRouter`

✅ **Confirmed:** `store/cache/ws/ssr` capabilities currently return minimal `{}` objects (placeholders) when enabled—by design to avoid heavy coupling.

---

# 7. Scheduler mental model (for `ctx.schedule(...)`)

The scheduler is a tiny cooperative “task drain” with:

* **Mode**: `"microtask" | "raf" | "idle"`
* **sliceMs**: budget per drain slice
* **3 priority queues**: `high`, `normal`, `low`

When tasks exist:

* `_scheduleDrain()` schedules `_drain()` using the selected mode:

  * `raf` → requestAnimationFrame
  * `idle` → requestIdleCallback (with timeout)
  * otherwise → microtask (queueMicrotask-like)

Then `_drain()` executes tasks in priority order until budget is consumed, yields, and repeats if tasks remain.

✅ **Confirmed:** Task errors are caught and recorded via `_recordError(...)` with `{hook:"schedule", plugin, tag}` metadata.

## 7.1 Default scheduler settings are aligned with directive scheduling

This plugin scheduler is initialized from the directive scheduler policy:

* Directive scheduler policy defaults to `{ mode: "microtask", budgetMs: 7 }`.
* Plugin scheduler uses a similar pair: `{ mode, sliceMs }` and exposes `configurePluginScheduler({mode, sliceMs})` to override.

✅ **Confirmed:** The directive system explicitly documents mode + budget and uses that budget to chunk work; plugins mirror the same conceptual knobs (mode + slice).

## 7.2 “lane” option is currently not operational

`ctx.schedule(fn, opts)` reads `opts.lane`, but the value is not used to choose the drain mode; scheduling always uses the global `SCHED.mode` in `_scheduleDrain()`.

✅ **Confirmed:** `lane` is assigned but not used for routing; treat it as a future-facing option (or a no-op) in the current implementation.

---

# 8. Error isolation, diagnostics, and devtool taps

## 8.1 Error isolation

Each plugin hook call is wrapped in try/catch. If it throws:

* the error is recorded into the diagnostics ring with `{ plugin, hook }`
* then the runtime attempts to call `plugin.onError(inst, ctx, e)` (also guarded by try/catch).

✅ **Confirmed:** One plugin throwing does not prevent later plugins from running (unless the throwing plugin also returns `false`, which it cannot if it throws before returning).

## 8.2 Diagnostics data model

* Errors are stored in a bounded ring: `ring: 128`, with push + shift logic.
* Perf counters are recorded per plugin per hook:

  * `calls[hook]`
  * `time[hook]` (total ms)
  * `max[hook]` (max single call ms)

`getPluginDiagnostics()` returns `{ scheduler, plugins, errors }`.

✅ **Confirmed:** Diagnostics are snapshot-based (`errors: DIAG.errors.slice()`), so callers can safely read without mutating internal arrays.

## 8.3 Devtool/profiler tap hooks

The runtime also supports (optional) “tap hooks” on the plugin object:

* `onHookScheduled({ name, hook, inst, at })`
* `onHookStart({ name, hook, inst, at })`
* `onHookEnd({ name, hook, inst, dt })`

✅ **Confirmed (ordering detail):** `onHookStart` and `onHookEnd` are invoked in the `finally` block after the hook ran, with `onHookStart` receiving the recorded start time `t0`. Treat these as “instrumentation callbacks,” not necessarily real-time begin/end notifications.

---

# 9. Practical “rules of thumb” that fall out of this mental model

### ✔ Rule 1: Use `setup()` for global wiring, use hook-returned disposers for instance wiring

* `setup()` is one-time and only torn down on `unregister()`.
* Per-instance returned disposers are guaranteed to run on `onUnmount`.

### ✔ Rule 2: Don’t treat `disable()` like teardown

`disable()` only flips the enabled bit. It does not run any disposers.

### ✔ Rule 3: If you rely on ordering, set `priority` explicitly

Sort order is deterministic, but *only* if you control priority and names. Otherwise, you may get surprises after plugin additions.

### ⚠️ Needs verification: Which hooks are fired by the host runtime

This module *supports* hooks like `onSSRRender`, `onHydrateStart`, and `onHydrateEnd` (they’re listed in `KNOWN_HOOKS` and shown in examples), but the actual component/SSR host must call into the dispatcher for those to fire.

---

Reply: **“Begin Chapter 4”** to continue.

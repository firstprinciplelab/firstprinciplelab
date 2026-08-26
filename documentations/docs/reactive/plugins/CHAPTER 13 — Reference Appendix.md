# **RawNode Reactive — `resources/assets/js/reactive/component/plugins.js` Documentation**

## **CHAPTER 13 — Reference Appendix**

*(Production-Grade, Enterprise-Level Documentation)*

---

This appendix is a **quick-reference** for the component plugin runtime: terminology, hook semantics, context capabilities, scheduler details, diagnostics schemas, and internal state layouts.

---

## **13.1 Glossary**

### **ComponentPlugin**

A plain object that declares **lifecycle hooks** (e.g., `setup`, `onMount`) plus optional **priority** and **capabilities**. The required identity field is `name`.

### **PluginCtx (`ctx`)**

The capability-scoped context that the runtime **appends as the last argument** to every hook call. It includes stable primitives like `signals`, plus optional surfaces like `dom`/`router`, and helper utilities like `schedule`, `log`, and `error`.

### **Capability**

A string flag that controls what optional surfaces appear on `ctx` (e.g., `"dom"`, `"router"`, `"ws"`, `"ssr"`). Capabilities are declared on a plugin as `capabilities: string[]`.

### **PluginMeta**

An internal record stored in the registry (by name) that tracks:

* plugin identity (`name`)
* the plugin object (`plugin`)
* enabled status (`enabled`)
* hook ordering (`priority`)
* declared capability list (`caps`)
* setup bookkeeping (`setupRan`, `setupDisposer`)

### **Registry (`REG`)**

A `Map<string, PluginMeta>` holding globally-installed plugins (i.e., installed with `register()`).

### **Scope (`SCOPES`)**

A stack of arrays used to support **temporary/scoped plugin application** (primarily via `withPlugins`). The active scope is the top of the stack. **Scope plugins are merged with enabled registered plugins** when dispatching hooks.

### **Disposer**

A cleanup function `() => void`.

* **If returned by `setup()`**, it is stored and run on `unregister()`.
* **If returned by any per-instance hook**, it is collected and run automatically during `onUnmount`.

### **Veto**

If a hook returns `false`, dispatch stops (short-circuit) and the dispatcher returns `false` to the caller.

---

## **13.2 Hook Names and Semantics**

### **13.2.1 Canonical hook names**

The module defines a canonical set of hook names (mostly for reference; dispatch is not restricted to these names).

* Lifecycle-ish: `setup`, `onCreate`, `onMount`, `beforeUpdate`, `afterUpdate`, `onError`, `onUnmount`
* SSR/Hydration taps: `onSSRRender`, `onHydrateStart`, `onHydrateEnd`
* Devtools taps: `onHookScheduled`, `onHookStart`, `onHookEnd`

### **13.2.2 Argument order (critical)**

The dispatcher calls hooks like this:

> `plugin[hook](inst, ...restArgs, ctx)`

Meaning: **`ctx` is always appended as the final argument**.

This is intentionally “back-compat safe” because many simple hooks only take `(inst, ctx)` and `restArgs` is typically empty.

#### **Practical rule**

* If a hook will receive extra args, declare it as:

  ```js
  onSSRRender(inst, ssrCtx, html, ctx) { /* ... */ }
  ```

  (i.e., always treat `ctx` as the last parameter).

### **13.2.3 Return values**

For **any hook**:

* Return `undefined` / `void`: normal.
* Return a **function**: registered as a per-instance cleanup (auto-run on `onUnmount`).
* Return `false`: **veto** (stops dispatch and returns `false`).

### **13.2.4 Error isolation**

Hook calls are error-isolated:

* Exceptions are recorded into diagnostics with `{ plugin: meta.name, hook: name }`.
* If the plugin provides `onError`, it will be invoked as `onError(inst, ctx, error)`.

### **13.2.5 Devtools/profiler taps**

If provided, these are called around each hook invocation:

* `onHookScheduled({ name, hook, inst, at })` is called before the hook executes.
* `onHookStart({ name, hook, inst, at })` and `onHookEnd({ name, hook, inst, dt })` are called after the hook finishes (in `finally`).

> Note: In the current implementation, `onHookStart` happens in the `finally` block (after the hook), so treat it as an instrumentation callback rather than a strict “start” moment.

---

## **13.3 Capability Matrix**

Capabilities control which optional surfaces appear on `ctx`. The base ctx always includes `signals`, `schedule`, `log`, and `error`.

### **Always available**

#### **`ctx.signals`**

Reactive primitives surface: `signal`, `computed`, `effect`, `memo`, `batch`, `onCleanup`.

#### **`ctx.schedule(fn, opts?)`**

Schedules work via the plugin scheduler; supports priority and tagging. (See §13.4.)

#### **`ctx.log(msg, ...rest)`**

Logging helper (namespaced by plugin).

#### **`ctx.error(err, meta?)`**

Records an error into plugin diagnostics; you may include metadata such as `{ hook: "…" }`.

### **Capability: `dom` → `ctx.dom`**

Available only when `"dom"` is in `capabilities`. Provides:

* `registerDirective(name, factory): Disposer`
* `registerBinder(matcher, binder): Disposer`
* `rebind(root, ctx?)`
* `hasDirective(name): boolean`

### **Capability: `router` → `ctx.router`**

Available only when `"router"` is in `capabilities`. Provides:

* `navigate(href, opts?)`
* `preload(href)`
* `createRouter`

### **Capabilities: `store`, `cache`, `ws`, `ssr`**

These are intentionally minimal “attachment points”. If enabled, the runtime currently provides an empty object for the property; integrations can layer in real implementations.

* `ctx.store`, `ctx.cache`, `ctx.ws`, `ctx.ssr`

---

## **13.4 Scheduler Reference**

### **13.4.1 Scheduling modes**

Scheduler mode type: `ScheduleMode = 'microtask' | 'raf' | 'idle'`.

The plugin scheduler aligns its defaults with the directives scheduler policy:

* `SCHED.mode` defaults to `getDirectiveSchedulerPolicy().mode` or `"microtask"`
* `SCHED.sliceMs` defaults to `getDirectiveSchedulerPolicy().budgetMs` or `7` ms

### **13.4.2 Priority**

Priority type: `Priority = 'high' | 'normal' | 'low'`.

The scheduler queue has three buckets: `Q.high`, `Q.normal`, `Q.low`. Work is drained **high → normal → low** within the time budget.

### **13.4.3 `ctx.schedule(fn, opts)` options**

The documented type is:

```ts
opts?: { lane?: ScheduleMode, priority?: Priority, tag?: string }
```



**Actual behavior notes (per current implementation):**

* `priority` selects the bucket (`high`/`normal`/`low`).
* `tag` is stored on the scheduled task and appears in diagnostic metadata on scheduler errors.
* `lane` is currently read but **not used to select the scheduling lane**; the scheduler uses the global `SCHED.mode` for how drains are scheduled.

### **13.4.4 Time budgeting**

A drain cycle runs until:

* Idle callback `timeRemaining()` drops below ~1ms, **or**
* the configured `sliceMs` time budget is exceeded

If work remains after a drain slice, another drain is scheduled.

---

## **13.5 Diagnostics Schemas**

### **13.5.1 `getInstalledPlugins()`**

Returns a frozen array of the installed registry view:

```js
[{ name, enabled, priority, capabilities: [...] }, ...]
```



### **13.5.2 `getPluginDiagnostics()`**

Returns:

```js
{
  scheduler: { mode, sliceMs },
  plugins: [
    { name, enabled, priority, calls: {...}, timeMs: {...}, maxMs: {...} },
    ...
  ],
  errors: [...]
}
```



### **13.5.3 Error entry shape**

Errors are recorded as objects with at least:

* `ts` (timestamp)
* `name` (plugin name)
* `hook` (hook name)
* `message`
* `stack` (best-effort)
* `meta` (arbitrary metadata)

Errors are bounded to a ring buffer of **128 entries** (older entries shift off).

### **13.5.4 Perf counters**

For each plugin, perf counters track:

* `calls[hook]`: number of invocations
* `time[hook]`: cumulative time in ms
* `max[hook]`: max single-call time in ms

---

## **13.6 Installation, Scoping, and Resolution Rules**

### **13.6.1 `register(plugin)`**

* Requires `plugin` be an object and have a non-empty string `name` (throws otherwise).
* If new: creates meta, stores in `REG`, runs `setup()` once (if present).
* If existing: updates `plugin`, `priority`, and `caps`, but preserves `enabled` and does not re-run setup (because setup is tracked by `setupRan`).

### **13.6.2 `unregister(name)`**

* Runs the stored `setupDisposer` (if any) and removes from `REG`.

### **13.6.3 `use(plugin | plugin[])`**

Adds plugin(s) to the **current scope** (top of `SCOPES`) and returns a disposer that removes them from that scope.

* If a plugin has a name and is not registered, `use()` will register it first (enabled).
* If a plugin does not have a name, it is treated as an anonymous scoped plugin (internally assigned a generated name).

### **13.6.4 `withPlugins(plugins, renderFn)`**

Pushes a new empty scope, applies `use(plugins)`, runs `renderFn`, then always disposes and pops the scope in `finally`.

### **13.6.5 Active list resolution**

When dispatching hooks, the runtime builds a list as:

1. All enabled registered plugins (`REG`)
2. Plus enabled plugins in the current scope (including unregistered scoped plugins)
3. Sorted by `priority` descending (higher priority runs first)

---

## **13.7 Cleanup Model**

### **13.7.1 Setup disposer (app-level)**

If `setup(ctx)` returns a function, it becomes `setupDisposer` and runs on `unregister(name)`.

### **13.7.2 Instance disposers (component-level)**

If any hook returns a function, it is collected for that `inst` in `INSTANCE_CLEANUPS`.

When `dispatchHook("onUnmount", inst, ...)` runs, all collected disposers for that instance are executed (best-effort, error swallowed), and the entry is deleted (runs once).

---

## **13.8 Legacy/Interop Reference**

### **13.8.1 `useComponentPlugin(p)` (deprecated)**

Legacy helper that delegates into the new scoped system:

* Registers `p` if it has a `name` and isn’t in `REG`
* Calls `use(p)` and returns a disposer that also updates a legacy set

### **13.8.2 `_callPlugins(name, ...args)` (deprecated)**

A legacy synchronous hook dispatcher that simply forwards to `dispatchHook`.

Remember the dispatch signature:

```js
_callPlugins(name, inst, ...restArgs)
// plugin receives: (inst, ...restArgs, ctx)
```



---

## **13.9 Global Export Surface (UMD/IIFE attach)**

At runtime, the module attaches a non-enumerable API to:

* `globalThis.RawNodeReactive.ComponentPlugins` (or `window.RawNodeReactive.ComponentPlugins`), **or**
* AMD via `define(() => api)` if `define.amd` is present.

The exported API includes:

* `register`, `unregister`, `enable`, `disable`, `use`, `configurePluginScheduler`, `withPlugins`,
* `getInstalledPlugins`, `getPluginDiagnostics`,
* plus legacy: `useComponentPlugin`, `_callPlugins`.

---

## **13.10 Built-in Example Plugins (Reference Only)**

The file includes several copy-paste examples:

* **`LoggerPlugin`**: logs lifecycle hooks.
* **`TimeSlicePlugin`**: demonstrates yielding work with `ctx.schedule` (note: uses `lane: "raf"` even though lane is currently not used by the scheduler implementation).
* **`DirectivePlugin`**: demonstrates registering a directive and a binder via `ctx.dom`.
* **`PresencePlugin`**: demonstrates wiring signals and returning an instance disposer (uses `"ws"` capability).
* **`SSRHeadPlugin`**: illustrates an SSR-capability plugin and a possible `onSSRRender` tap (be mindful of the “ctx is last arg” rule when deciding your SSR call signature).

---

# 🎉 CHAPTER 13 COMPLETE

Reply: **“Begin Chapter 14”** to continue.

# **RawNode Reactive — plugins.js Documentation**

## **CHAPTER 5 — Public API Reference (Registry, Scopes, Scheduler, Diagnostics)**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **5.1 API Index**

This module exposes a compact, capability-scoped plugin runtime designed to be:

* **Deterministic** (priority ordering + stable naming)
* **Scoped** (temporary “subtree” plugin enablement)
* **Isolated** (hook errors don’t crash dispatch)
* **Observable** (bounded diagnostics + perf counters)

### **Public exports (ESM + UMD attach)**

| Export                           |                      Kind | Purpose                                                                         |
| -------------------------------- | ------------------------: | ------------------------------------------------------------------------------- |
| `register(plugin)`               |                  function | Register (or overwrite) a named plugin globally (enabled by default).           |
| `unregister(name)`               |                  function | Remove a registered plugin and run its `setup()` disposer if present.           |
| `enable(name)`                   |                  function | Enable a registered plugin and ensure `setup()` has run.                        |
| `disable(name)`                  |                  function | Disable a registered plugin (does **not** run cleanup).                         |
| `use(pluginOrArray)`             |                  function | Add plugin(s) to the **current scope** (global by default); returns a disposer. |
| `withPlugins(plugins, renderFn)` |                  function | Push a temporary scope, `use()` plugins, run `renderFn`, then pop scope.        |
| `configurePluginScheduler(opts)` |                  function | Configure the internal cooperative task scheduler (mode + slice budget).        |
| `getInstalledPlugins()`          |                  function | Readonly snapshot of registered plugins (enabled, priority, capabilities).      |
| `getPluginDiagnostics()`         |                  function | Snapshot of scheduler config, perf counters, and a bounded error ring.          |
| `useComponentPlugin(p)`          | function (**deprecated**) | Legacy shim that delegates to `use()`.                                          |
| `_callPlugins(name, ...args)`    | function (**deprecated**) | Legacy shim that dispatches a hook across active plugins.                       |

The runtime also attaches these exports to `RawNodeReactive.ComponentPlugins` in “UMD/IIFE” mode (non-enumerable).

---

# **5.2 Core Types and Contracts**

## **5.2.1 `ComponentPlugin`**

A plugin is an object with a **required** `name` plus optional lifecycle hooks. The module documents the intended shape via typedefs:

```js
/**
 * @typedef {Object} ComponentPlugin
 * @property {string} name
 * @property {(ctx:PluginCtx) => void|Disposer=} setup         // once per app
 * @property {(inst:any, ctx:PluginCtx) => void|Disposer=} onCreate
 * @property {(inst:any, ctx:PluginCtx) => void|Disposer=} onMount
 * @property {(inst:any, ctx:PluginCtx) => void=} beforeUpdate
 * @property {(inst:any, ctx:PluginCtx) => void=} afterUpdate
 * @property {(inst:any, ctx:PluginCtx, error:any) => void=} onError
 * @property {(inst:any, ctx:PluginCtx) => void|Disposer=} onUnmount
 * @property {(meta:{name:string,hook:string,inst?:any,at:number}) => void=} onHookScheduled
 * @property {(meta:{name:string,hook:string,inst?:any,at:number}) => void=} onHookStart
 * @property {(meta:{name:string,hook:string,inst?:any,dt:number}) => void=} onHookEnd
 * @property {number=} priority
 * @property {string[]|undefined} capabilities
 */
```

### Hook return values

* Hooks may return **void** (most common)
* Hooks may return a **Disposer function** (`() => void`)
  Those disposers are collected per component instance and auto-run on `onUnmount`.
* Returning **`false`** from a hook is treated as a **veto**, causing hook dispatch to stop early and return `false`.

> **Enterprise note:** Veto is a *transport-level* signal. It only matters if the caller of `_callPlugins/dispatchHook` respects the boolean return.

## **5.2.2 `PluginCtx` (Capability-scoped context)**

Every hook receives a context object as the **last argument** (always appended).

The typedef describes the exposed surface:

* `signals`: always present (reactivity primitives)
* `dom`: present only if plugin has `"dom"` capability
* `router`: present only if plugin has `"router"` capability
* `store/cache/ws/ssr`: present only if the capability exists, but intentionally minimal placeholders (`{}`)

The module builds the ctx dynamically per plugin meta:

## **5.2.3 Scheduling Types**

* `ScheduleMode`: `'microtask' | 'raf' | 'idle'`
* `Priority`: `'high' | 'normal' | 'low'`

Scheduler defaults are initialized from the directive scheduler policy: `getDirectiveSchedulerPolicy()` → `{ mode, budgetMs }` (fallbacks: mode `"microtask"`, slice/budget `7ms`).

---

# **5.3 Registry Management APIs**

## **5.3.1 `register(plugin)`

### Signature

```js
register(plugin: ComponentPlugin): void
```

### Behavior

* Requires `plugin` to be an object, and `plugin.name` to be a non-empty string; otherwise **throws**.
* If a plugin with the same name is already registered, `register()` **overwrites**:

  * the `plugin` object reference,
  * the `priority` (if provided),
  * the `capabilities` snapshot (if provided),
  * and **preserves** the existing enabled flag.
* If newly registered, it is **enabled by default** and `setup()` is ensured immediately.

### `setup()` semantics (important)

`setup()` is guaranteed to run **at most once** per registered plugin meta. The runtime tracks this via `setupRan`; when `setup()` returns a disposer, it is stored as `setupDisposer`.

> **Hot reload / plugin replacement:** If you need `setup()` to re-run after changing a plugin definition, prefer `unregister(name)` then `register(newPlugin)` rather than overwriting via `register()` alone.

### Example

```js
import { register } from "./component/plugins.js";

register({
  name: "telemetry",
  priority: 50,
  capabilities: ["dom"],
  setup(ctx) {
    ctx.log("telemetry boot");
    return () => ctx.log("telemetry shutdown");
  }
});
```

---

## **5.3.2 `unregister(name)`

### Signature

```js
unregister(name: string): void
```

### Behavior

* If not found: no-op.
* If found: runs `setupDisposer()` (if present), then removes from registry.

**Notably:**

* `unregister()` does **not** walk scopes to remove scoped instances of the plugin.
* If the plugin was used as an ephemeral scoped plugin meta (rare, but possible), that meta can continue to exist until removed from its scope (or scope is popped).

---

## **5.3.3 `enable(name)` and `disable(name)`

### Signatures

```js
enable(name: string): void
disable(name: string): void
```

### Behavior

* `enable()` sets `enabled = true` and ensures `setup()` has run.
* `disable()` sets `enabled = false`. It does **not** run `setupDisposer()` and does not retroactively undo side-effects.

**Best practice:** Treat `disable()` as “stop participating in future hooks,” not as “teardown.” If you need teardown, use `unregister()`.

---

## **5.3.4 `getInstalledPlugins()`

### Signature

```js
getInstalledPlugins(): ReadonlyArray<{
  name: string,
  enabled: boolean,
  priority: number,
  capabilities: string[]
}>
```

### Behavior

Returns a frozen snapshot of the registry (one entry per registered name). Capabilities are returned as a **copy**, defaulting to `[]` if none.

---

# **5.4 Scope Management APIs**

The registry (`REG`) is global; scopes (`SCOPES`) are a stack of ordered lists used to temporarily add plugins (including ephemeral plugins). Active plugin selection is:

> **union( enabled plugins in `REG` ) + ( enabled extras in current scope ) → sorted by priority desc then name**

## **5.4.1 `use(pluginOrArray)`

### Signature

```js
use(p: ComponentPlugin | ComponentPlugin[]): Disposer
```

### Behavior

* Adds plugin(s) to the **current scope** (`SCOPES[SCOPES.length - 1]`).
* If a plugin has `name` and is not registered, `use()` calls `register()` automatically (which also ensures setup).
* If a plugin has no name, or isn’t in the registry, it is allowed as an **ephemeral** scoped plugin via `_meta(plug)`. `_meta()` assigns a generated name like `anon:<random>` and defaults `enabled = true`.

Returns a disposer that removes the added plugin meta objects from the **current scope at disposer-call time** (important nuance).

### Pitfall: disposer timing vs scope stack

Because the disposer re-reads `SCOPES[SCOPES.length - 1]` when invoked, you should generally call the disposer:

* **within the same scope lifetime** in which `use()` was called, or
* inside `withPlugins()` which guarantees correct ordering.

## **5.4.2 `withPlugins(plugins, renderFn)`

### Signature

```js
withPlugins(plugins: ComponentPlugin|ComponentPlugin[], renderFn: () => any): any
```

### Behavior

* Pushes a new scope.
* Calls `use(plugins)` within that scope.
* Runs `renderFn()`.
* Ensures cleanup (`un()` and scope pop) in `finally`, even if `renderFn` throws.

### Example

```js
import { withPlugins } from "./component/plugins.js";

withPlugins([myPluginA, myPluginB], () => {
  // render/mount a subtree or perform a batch of component work
});
```

---

# **5.5 Scheduler APIs**

## **5.5.1 `configurePluginScheduler(opts)`

### Signature

```js
configurePluginScheduler(opts?: { mode?: ScheduleMode, sliceMs?: number }): void
```

### Behavior

* `mode` may be `"microtask" | "raf" | "idle"` (ignored otherwise).
* `sliceMs` must be a positive number; stored as an integer (`| 0`).

### What “mode” means

The scheduler drains queued tasks using:

* `requestAnimationFrame` when mode is `"raf"`
* `requestIdleCallback` when mode is `"idle"` and supported
* otherwise a microtask queue (`queueMicrotask` or `Promise.then`)

The drain loop yields when `now() >= endAt` based on `sliceMs`, then schedules another drain if queues are not empty.

## **5.5.2 `ctx.schedule(fn, opts)`**

Exposed inside `PluginCtx` as `schedule(fn, opts?)`. The typedef shows the public options: `{ lane?: ScheduleMode, priority?: Priority, tag?: string }`.

### Runtime behavior

* Tasks are bucketed into three queues: high / normal / low, drained in that order.
* `opts.priority` controls queue selection; default `"normal"`.
* `opts.tag` is stored on the task record and used in error metadata if a scheduled task throws.

> **Note on `lane`:** The current implementation reads `lane` (defaults to `SCHED.mode`) but does not route tasks to different lanes beyond the global drain strategy. Treat `lane` today as informational / forward-compatible. (This is visible in the current `schedule()` body.)

---

# **5.6 Diagnostics and Observability**

## **5.6.1 `getPluginDiagnostics()`

### Signature

```js
getPluginDiagnostics(): {
  scheduler: { mode: ScheduleMode, sliceMs: number },
  plugins: Array<{
    name: string,
    enabled: boolean,
    priority: number,
    calls: Record<string, number>,
    timeMs: Record<string, number>,
    maxMs: Record<string, number>,
  }>,
  errors: Array<{
    ts: number,
    name: string,
    hook: string,
    message: string,
    stack: string|null,
    meta: any|null,
  }>
}
```

### Behavior

* `plugins[]` includes perf counters (calls/time/max) per hook name from an internal map keyed by plugin name.
* `errors` is a snapshot of a **bounded ring buffer** (default ring size: 128). When exceeded, oldest errors are shifted off.

## **5.6.2 Perf counters and hook timing**

Every hook invocation measures duration via `now()` (performance.now when available; else Date.now).

The module records:

* `calls[hook]`
* `time[hook]` (total ms)
* `max[hook]` (max ms)

## **5.6.3 Error capture and isolation**

When a hook throws:

* It is recorded into the diagnostics ring (`_recordError`).
* If the plugin implements `onError`, it is invoked safely (wrapped in try/catch).

Scheduled task errors are also recorded, with meta including `{ hook: "schedule", plugin, tag }`.

---

# **5.7 Legacy APIs and Global Attach**

## **5.7.1 `useComponentPlugin(p)` (deprecated)

A backward-compatible wrapper around `use()`:

* Registers plugin if named and not present.
* Calls `use(p)`.
* Returns a disposer that calls the underlying disposer and removes from a legacy set.

If anything goes wrong, returns a no-op disposer. (This is intentional defensive behavior.)

## **5.7.2 `_callPlugins(name, ...args)` (deprecated)

Dispatches a hook to active plugins through the internal dispatcher (sync + veto-aware).

It keeps the “old signature” while preserving the new invariant:

> **ctx is appended as the last argument** to hook functions.

## **5.7.3 `RawNodeReactive.ComponentPlugins` (UMD/IIFE attach)

An IIFE attaches an API bag containing the major exports (including legacy) to a global namespace.

---

# **5.8 Enterprise Notes, Guarantees, and Edge Cases**

## **5.8.1 Ordering guarantees**

Active plugins are sorted by:

1. **priority descending** (`higher runs first`)
2. **name ascending** (stable tie-break)

## **5.8.2 Cleanup guarantees**

* If a hook returns a disposer and an instance is supplied, it is recorded per instance and run automatically when `onUnmount` dispatch occurs for that instance.
* This cleanup is performed even if a plugin is later disabled (because cleanup execution is keyed off the `onUnmount` event and the instance cleanup bucket, not the plugin’s enabled state).

## **5.8.3 Capability gating**

A plugin only receives certain APIs if it explicitly declares capabilities:

* `"dom"` → `ctx.dom` with directive/binder registry bridges and `rebind()` which calls `compileAll()` then `applyDirectivesTree()`
* `"router"` → `ctx.router` with `navigate`, `preload`, `createRouter` bridges

Store/cache/ws/ssr are intentionally minimal placeholders when enabled (decoupling by design).

## **5.8.4 Ephemeral plugins**

Plugins used without registering (or without a stable name) are supported via `_meta()` and can be scope-only:

* They get an auto-generated name `anon:<random>`.
* They are enabled by default.
* They cannot be managed via `enable/disable/unregister` unless you keep a reference to the meta via the scope disposer. (In practice, prefer named plugins.)

---

## **Source Files**

* Primary implementation: `resources/assets/js/reactive/component/plugins.js` 
* Directive registry dependency: `resources/assets/js/reactive/libs/directives.js` 

---

Reply: “Begin Chapter 6” to continue.

# **RawNode Reactive — `component/plugins.js` Documentation**

## **CHAPTER 12 — FAQ (Common Questions & Clear Answers)**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **12.1 FAQ Index**

This chapter answers the questions that come up most often when integrating **Component Plugins** into a RawNode Reactive app (or building internal tooling on top of them). 

* **Q1:** Do I need `use()` if I already called `register()`?
* **Q2:** What’s the difference between `disable()` and `unregister()`?
* **Q3:** When exactly does `setup()` run? Can I re-run it?
* **Q4:** How do I run plugins only for a subtree (scoped)?
* **Q5:** Where should cleanup go (setup vs instance hooks)?
* **Q6:** How does `ctx.schedule()` *really* schedule work?
* **Q7:** What do “capabilities” actually control?
* **Q8:** How do I add directives/binders from a plugin safely?
* **Q9:** How are plugin errors isolated and reported?
* **Q10:** How do I profile plugin hooks (timings + counts)?
* **Q11:** Can I call plugins without importing anything (UMD/global)?
* **Q12:** Is this SSR-safe?

---

# **12.2 Q1 — Do I need `use()` if I already called `register()`?**

**Answer:** Usually **no**.

✅ **Confirmed behavior:** `register(plugin)` adds the plugin to the global registry (`REG`) and (if enabled) it becomes part of the active plugin set automatically. The dispatcher builds its active list from **all enabled plugins in `REG`**, plus any scope extras.

So:

* `register()` is **global install** (and runs `setup()` once).
* `use()` is **scope injection** (useful for temporary scopes and for *unnamed/ephemeral* plugins).

### Practical guidance

* If your plugin has a stable name and should run globally: **use `register()`**.
* If you want a plugin only during a specific render/mount or “subtree operation”: **use `withPlugins()`** (see Q4).

> Tip
> In this runtime, calling `use()` with a named plugin that isn’t registered will **register it anyway** (making it global), because `use()` internally calls `register()` for named plugins that aren’t already in `REG`.

---

# **12.3 Q2 — What’s the difference between `disable()` and `unregister()`?**

✅ **Confirmed behavior:**

### `disable(name)`

* Marks a registered plugin as `enabled = false`.
* The plugin stays in the registry.
* **Does not** run the plugin’s `setup()` disposer. 

### `unregister(name)`

* Removes the plugin from the registry.
* If `setup()` returned a disposer, **it is executed** during `unregister()`. 

### Why it matters

If your plugin’s `setup()` installs global listeners/resources:

* Use `unregister()` to actually tear down that global work.
* Use `disable()` when you just want to **stop hook participation** without tearing down setup. 

> Warning
> If you rely on `disable()` as a “teardown”, you may leak global resources created in `setup()` because the `setup()` disposer is only invoked on `unregister()`. 

---

# **12.4 Q3 — When does `setup()` run? Can I re-run it?**

✅ **Confirmed behavior:**

* `setup(ctx)` runs **once per plugin meta** (tracked via `setupRan`). 
* The first run can happen via:

  * `register(plugin)` (immediately ensures setup), 
  * `enable(name)` (ensures setup), 
  * `use(plugin)` (ensures setup).

### Can I re-run `setup()`?

✅ **Confirmed:** Not directly.
Even if you “overwrite” a plugin via `register()` (when a plugin name already exists), the runtime updates the stored plugin object and metadata, but **does not reset** `setupRan`.

**Recommended reset pattern:**

```js
import { unregister, register } from "./component/plugins.js";

unregister("myPlugin");
register(MyPlugin);
```



---

# **12.5 Q4 — How do I run plugins only for a subtree (scoped)?**

✅ **Confirmed behavior:** Use `withPlugins(plugins, renderFn)`.

`withPlugins()` pushes a new scope on the internal `SCOPES` stack, calls `use(plugins)`, runs your function, then always pops the scope (even if an error occurs).

### Example: scope a plugin to one mount

```js
import { withPlugins } from "./component/plugins.js";

withPlugins([LoggerPlugin], () => {
  // Anything that dispatches plugin hooks *inside this call*
  // will see LoggerPlugin active.
  mountApp();
});
```

> Note
> If you pass a **named plugin** that isn’t registered yet, `use()` will register it (making it global).
> For truly ephemeral scoped plugins, omit `name` (the runtime assigns an `anon:*` name).

---

# **12.6 Q5 — Where should cleanup go (setup vs instance hooks)?**

✅ **Confirmed behavior:**

## Cleanup from `setup()`

* If `setup()` returns a function, it’s stored as `setupDisposer`.
* That disposer is called only when `unregister(name)` happens.

## Cleanup from instance hooks (`onCreate`, `onMount`, etc.)

* If a hook returns a function **and an instance is provided**, that function is stored in `INSTANCE_CLEANUPS`.
* When `onUnmount` is dispatched for that instance, **all stored disposers are executed** and the instance bucket is deleted. 

### Rule of thumb

* **Global resources** → create in `setup()`, dispose via `unregister()`.
* **Per-component/per-instance resources** → return a disposer from `onCreate` or `onMount`, and rely on `onUnmount` dispatch. 

---

# **12.7 Q6 — How does `ctx.schedule()` really schedule work?**

✅ **Confirmed behavior:** Plugins get a `ctx.schedule(fn, opts)` helper that queues tasks into a cooperative scheduler with:

* `priority`: `"high" | "normal" | "low"` (drained in that order) 
* global scheduler config:

  * `configurePluginScheduler({ mode, sliceMs })`
  * `mode`: `"microtask" | "raf" | "idle"`
  * `sliceMs`: time budget per drain slice

### Important gotcha: `lane` currently does not affect execution

✅ **Confirmed in code:** `ctx.schedule(fn, { lane })` accepts a `lane`, but the computed `lane` value is **not used** to choose a different scheduling mechanism for that specific task. Draining behavior is controlled by the global scheduler mode. 

So treat `lane` as:

* 🧪 **Experimental / optional** (accepted but not yet functional per-task)

### Example: schedule low-priority work

```js
import { configurePluginScheduler } from "./component/plugins.js";

configurePluginScheduler({ mode: "raf", sliceMs: 8 });

MyPlugin.onMount = (inst, ctx) => {
  ctx.schedule(() => {
    // do small chunk of work
  }, { priority: "low", tag: "myPlugin:chunk" });
};
```

> Tip
> If a scheduled task throws, it is caught and recorded as a diagnostics error under hook `"schedule"`.

---

# **12.8 Q7 — What do “capabilities” actually control?**

✅ **Confirmed behavior:** Capabilities determine which optional sub-APIs appear in `ctx`.

* `ctx.signals` is **always present**
* `ctx.schedule` is **always present**
* `ctx.dom` exists only if plugin capabilities include `"dom"`
* `ctx.router` exists only if capabilities include `"router"`
* `ctx.store/cache/ws/ssr` are **currently minimal placeholders** (empty objects) if enabled by capability 

### Example: capability-scoped ctx

```js
export const MyPlugin = {
  name: "my.plugin",
  capabilities: ["dom", "router"],

  setup(ctx) {
    // ctx.dom and ctx.router are available here
    ctx.dom?.registerDirective?.("foo", () => ({ /* ... */ }));
    ctx.router?.preload?.("/somewhere");
  }
};
```

> Note
> This is a *security and stability feature*: plugins only get powerful APIs when they explicitly opt into the capability. 

---

# **12.9 Q8 — How do I add directives/binders from a plugin safely?**

✅ **Confirmed behavior:** With `"dom"` capability, plugins get:

* `ctx.dom.registerDirective(name, factory) → disposer`
* `ctx.dom.registerBinder(matcher, binder) → disposer?`
* `ctx.dom.rebind(root, ctx?) → void`
* `ctx.dom.hasDirective(name) → boolean`

### Directive registration is safe (disposer exists)

✅ **Confirmed:** `registerDirective()` in the directives layer returns a disposer (removes the directive factory). The plugin runtime wraps that and also attempts `unregisterDirective(name)` as a safety net. 

### Binder registration is currently “write-only”

⚠️ **Needs careful handling:** In `directives-on-bind.js`, `registerBinder()` **does not return a disposer**; it just pushes into an internal binder list. 

Because the plugin runtime simply returns whatever `registerBinder()` returns, your plugin may receive `undefined` and cannot reliably unregister.

#### Safe patterns for binders

* Register binders **once** (in global plugin setup).
* Use matchers that are very specific (avoid accidental binding overlap).
* Treat binders as permanent unless/until the binder API adds removal. 

> Warning
> If you expect binder cleanup from a returned disposer, you may silently leak binder registrations, because the current binder registry has no removal mechanism. 

---

# **12.10 Q9 — How are plugin errors isolated and reported?**

✅ **Confirmed behavior:**

* Every plugin hook call is wrapped in `try/catch`.
* Errors are stored in a bounded ring buffer (`DIAG.errors`, default size 128).
* When a hook throws, the runtime attempts to call the plugin’s `onError(inst, ctx, error)` hook.

### Reading errors

```js
import { getPluginDiagnostics } from "./component/plugins.js";

const diag = getPluginDiagnostics();
console.log(diag.errors); // [{ ts, name, hook, message, stack, meta }, ...]
```



> Note
> Scheduled tasks also isolate errors. They are recorded with `hook: "schedule"`.

---

# **12.11 Q10 — How do I profile plugin hooks (timings + counts)?**

✅ **Confirmed behavior:** The runtime tracks:

* calls per hook
* total time per hook (`timeMs`)
* max time per hook (`maxMs`)

### Example: print per-plugin timing summary

```js
import { getPluginDiagnostics } from "./component/plugins.js";

const { plugins } = getPluginDiagnostics();

for (const p of plugins) {
  console.log(p.name, p.timeMs, p.calls, p.maxMs);
}
```



### About `onHookScheduled`, `onHookStart`, `onHookEnd`

✅ **Confirmed behavior:**

* `onHookScheduled` runs *before* the hook body is invoked. 
* `onHookStart` and `onHookEnd` are invoked in the `finally` block (after the hook call completes). They still receive timestamps/durations that let you build devtools, but the naming is a bit misleading (it behaves more like “reportStartTime” + “reportEndTime”). 

---

# **12.12 Q11 — Can I call plugins without importing anything (UMD/global)?**

✅ **Confirmed behavior:** The module attaches a non-enumerable API to:

* `globalThis.RawNodeReactive.ComponentPlugins` (or `window.RawNodeReactive.ComponentPlugins`) 

### Example: browser global usage

```js
// After the module loads:
const P = globalThis.RawNodeReactive.ComponentPlugins;

P.register({
  name: "logger",
  onMount(inst, ctx) {
    ctx.log("mounted", inst);
  },
});
```



> Note
> AMD is also supported via `define(() => api)`. 

---

# **12.13 Q12 — Is this SSR-safe?**

✅ / ⚠️ **Answer:** The core runtime is *designed* to be browser + node friendly, but “SSR-safe” depends on what you call.

✅ **Confirmed:**

* The module uses safe environment checks (`globalThis`, `performance.now`, `requestAnimationFrame` fallback) and is annotated for browser + node.
* Most DOM behavior is gated behind the `"dom"` capability (so you can avoid exposing DOM APIs in SSR contexts).

⚠️ **Needs verification in your SSR runtime:**

* If you enable `"dom"` and call `ctx.dom.rebind()` (or register directives that assume `document`), you obviously require a DOM (browser or DOM shim). 

### Recommended SSR posture

* In SSR, avoid `"dom"` capability plugins unless you know a DOM exists.
* Use SSR-specific hooks (`onSSRRender`, `onHydrateStart`, `onHydrateEnd`) only when your renderer actually dispatches them (this module defines hook names, but the host must call them). 

---

# **12.14 Chapter Summary**

By now you should have a clear, code-accurate understanding of:

* how global vs scoped plugin installation works (`register` vs `withPlugins`)
* what cleanup runs where (setup disposer vs instance disposers)
* how `ctx.schedule()` behaves today (priority queues + global mode; per-task `lane` currently not functional) 
* how capabilities gate access to DOM/router bridges
* how to inspect diagnostics and performance counters 
* which parts are “sharp edges” (binder unregistration in particular) 

---

Reply: **“Begin Chapter 13”** to continue.

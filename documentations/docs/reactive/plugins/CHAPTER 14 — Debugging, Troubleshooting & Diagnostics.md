# **RawNode Reactive — `resources/assets/js/reactive/component/plugins.js` Documentation**

## **CHAPTER 14 — Debugging, Troubleshooting & Diagnostics**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

`plugins.js` is designed to be **hard to break** and **easy to observe**.

It achieves this through a few deliberately “production-first” choices:

* **Error isolation**: a failing plugin hook can’t crash the whole render/update pipeline; errors are captured and recorded. 
* **Bounded diagnostics**: a ring-buffer error log (default size **128**) prevents memory bloat in long-running apps. 
* **Built-in performance counters**: per-plugin/per-hook totals and max durations are recorded automatically. 
* **Scoped plugin activation**: you can narrow plugin activation to a subtree execution using `withPlugins()` to isolate issues. 

This chapter shows how to **find what’s wrong quickly**, using only the module’s confirmed behavior and public exports.

---

# **2. The “Debug Surface” You Actually Have**

## **2.1 ✅ Confirmed: Read installed plugin inventory**

### `getInstalledPlugins()`

Returns a **frozen** array of objects containing:

* `name`
* `enabled`
* `priority`
* `capabilities` (always an array; copied from plugin registration)

This list includes **registered** plugins (in `REG`) only. 

```js
import { getInstalledPlugins } from "./component/plugins.js";

console.table(getInstalledPlugins());
```

> Note
> Because the returned array is frozen, you can’t mutate it to change plugin state. Use `enable()` / `disable()` instead. 

---

## **2.2 ✅ Confirmed: Get runtime diagnostics (scheduler + perf + errors)**

### `getPluginDiagnostics()`

Returns an object shaped like:

* `scheduler`: `{ mode, sliceMs }`
* `plugins`: per-plugin perf counters (`calls`, `timeMs`, `maxMs`)
* `errors`: a **copy** of the bounded error ring buffer

All values are derived from the current runtime state. 

```js
import { getPluginDiagnostics } from "./component/plugins.js";

const diag = getPluginDiagnostics();
console.log("Scheduler:", diag.scheduler);
console.table(diag.plugins);
console.table(diag.errors);
```

---

## **2.3 ✅ Confirmed: Built-in perf counters (what they mean)**

Perf is recorded **per plugin name** and **per hook name**, tracking:

* `calls[hook]`: total number of invocations
* `time[hook]`: cumulative ms
* `max[hook]`: worst single call duration

These are updated after each hook call completes. 

> Tip
> Use `maxMs` first to find spikes, then `timeMs` to find consistent slow drains.

---

## **2.4 ✅ Confirmed: Error ring buffer (what’s captured)**

Errors are recorded with:

* `ts` (epoch ms)
* `name` (plugin name, or `"unknown"`)
* `hook` (hook name, or `"unknown"`)
* `message`
* `stack` (if present)
* `meta` (optional metadata)

And the buffer stays bounded at `DIAG.ring` (default `128`). 

---

## **2.5 ✅ Confirmed: A global debug handle (UMD/IIFE attach)**

In non-AMD environments, the module attaches:

```js
globalThis.RawNodeReactive.ComponentPlugins
```

as a **non-enumerable** property containing the public API. 

Example (browser console-friendly):

```js
// In DevTools console:
RawNodeReactive.ComponentPlugins.getPluginDiagnostics();
```

---

# **3. A Practical Debug Workflow (Fast Isolation)**

## **3.1 Verify registration + enablement**

If a plugin “isn’t running,” it’s usually one of these:

* Not registered (never added to `REG`)
* Registered but disabled
* Only added as a scoped plugin (and you’re looking in the wrong scope)

Start with:

```js
import { getInstalledPlugins } from "./component/plugins.js";

const installed = getInstalledPlugins();
console.table(installed.map(p => ({
  name: p.name,
  enabled: p.enabled,
  priority: p.priority,
  caps: p.capabilities.join(",")
})));
```

If the plugin is present but disabled, enable it:

```js
import { enable } from "./component/plugins.js";
enable("my.plugin");
```

`enable()` is idempotent and also ensures `setup()` runs (once). 

---

## **3.2 Check errors first (they’re already captured for you)**

```js
import { getPluginDiagnostics } from "./component/plugins.js";

const { errors } = getPluginDiagnostics();
errors.forEach(e => {
  console.group(`[${new Date(e.ts).toISOString()}] ${e.name}.${e.hook}`);
  console.log(e.message);
  if (e.meta) console.log("meta:", e.meta);
  if (e.stack) console.log(e.stack);
  console.groupEnd();
});
```

This works because plugin hook exceptions are caught and recorded centrally. 

---

## **3.3 Disable suspicious plugins to isolate**

When you suspect a plugin is breaking something indirectly (DOM directives, router interception, etc.), isolate quickly:

```js
import { disable, enable } from "./component/plugins.js";

disable("dom.hotkey");
// reproduce issue
enable("dom.hotkey");
```

`disable()` is idempotent and simply flips the enabled flag. 

---

## **3.4 Find slow hooks (real bottlenecks, not guesses)**

```js
import { getPluginDiagnostics } from "./component/plugins.js";

const diag = getPluginDiagnostics();

// Sort by worst single hook time across all hooks
const worst = diag.plugins
  .map(p => ({
    name: p.name,
    enabled: p.enabled,
    worstHookMs: Math.max(0, ...Object.values(p.maxMs || {})),
    totalMs: Object.values(p.timeMs || {}).reduce((a, b) => a + b, 0),
  }))
  .sort((a, b) => b.worstHookMs - a.worstHookMs);

console.table(worst);
```

Perf is recorded automatically on each hook call. 

---

# **4. Hook-Level Debugging (What the Runtime Guarantees)**

## **4.1 ✅ Confirmed: Hooks are synchronous and isolated**

Hook dispatch is:

* **sync**
* **error isolated**
* **veto-aware**: returning `false` stops further hook propagation for that dispatch call

This is explicitly described and implemented in the dispatcher. 

> Note
> Veto (`return false`) is only meaningful for hooks that the host respects. The dispatcher returns `false`, but it’s up to the component/runtime caller to use it. 

---

## **4.2 ✅ Confirmed: What hooks exist (canonical names)**

The module defines a known set including SSR/hydration taps:

* `setup`
* `onCreate`, `onMount`, `beforeUpdate`, `afterUpdate`, `onUnmount`
* `onError`
* `onSSRRender`, `onHydrateStart`, `onHydrateEnd`
* devtools taps: `onHookScheduled`, `onHookStart`, `onHookEnd` 

---

## **4.3 ⚠️ Important gotcha: “devtools taps” are *self taps*, not global taps**

The runtime calls:

* `meta.plugin.onHookScheduled(...)`
* `meta.plugin.onHookStart(...)`
* `meta.plugin.onHookEnd(...)`

…but only **when that same plugin** is being invoked for a hook. 

That means:

* A “profiler plugin” that only defines `onHookStart/onHookEnd` will **not** receive anything unless it also defines the actual lifecycle hooks it wants to observe (because `_callOne()` returns early if the hook function doesn’t exist). 

> Tip
> For cross-plugin profiling, rely on `getPluginDiagnostics()`—that’s the global aggregator. 

---

## **4.4 ⚠️ Important gotcha: `onHookStart` is invoked after the hook completes**

The code emits `onHookStart` and `onHookEnd` inside the `finally` block, after recording `dt`. 

* `onHookStart` receives `{ at: t0 }` (start timestamp), but the callback fires **after execution**.
* `onHookEnd` receives `{ dt }` (duration), also firing after execution.

This is still useful for logging/perf, but it is **not a true “pre-hook start event.”** 

---

# **5. Scheduler Debugging (When Things Feel “Delayed”)**

## **5.1 ✅ Confirmed: What the plugin scheduler does**

The plugin scheduler:

* uses priority buckets: `high`, `normal`, `low`
* drains cooperatively within a time budget (`sliceMs`)
* uses a “mode” for when drains run (`microtask`, `raf`, `idle`) 

If scheduled tasks throw, they are recorded as diagnostics errors with `hook: "schedule"`. 

---

## **5.2 ✅ Confirmed: Configure scheduling mode + slice budget**

```js
import { configurePluginScheduler } from "./component/plugins.js";

configurePluginScheduler({ mode: "raf", sliceMs: 10 });
```

The function only accepts `mode` in `{ microtask | raf | idle }` and `sliceMs > 0`. 

---

## **5.3 ⚠️ Important gotcha: `ctx.schedule(..., { lane })` currently does not change the scheduler lane**

The `schedule()` helper accepts:

* `opts.lane?: 'microtask' | 'raf' | 'idle'`
* `opts.priority?: 'high' | 'normal' | 'low'`

…but the computed `lane` variable is not used to select drain timing; drain timing is driven by the global scheduler configuration (`SCHED.mode`). 

So:

* Treat `priority` as the effective control for ordering (`high/normal/low`)
* Treat `configurePluginScheduler({ mode })` as the effective control for yield mechanism

> Tip
> If you see “lane: 'raf'” in plugin code, verify the scheduler mode is actually `'raf'` via `getPluginDiagnostics().scheduler`. 

---

## **5.4 ⚠️ Gotcha: Scheduled-task errors are attributed to `opts.tag`**

Scheduled tasks store `{ plugin, tag }` from the same `opts.tag` value. If a scheduled task throws, `_recordError()` receives `plugin: task.plugin` and `tag: task.tag`. 

In practice:

* If you want diagnostics to be readable, always set a meaningful `tag`.

```js
ctx.schedule(doWork, { priority: "low", tag: "presence:flushQueue" });
```

---

# **6. Scoped Plugin Debugging (When “It Works Here But Not There”)**

## **6.1 ✅ Confirmed: `withPlugins()` creates a temporary scope**

`withPlugins(plugins, fn)`:

* pushes a new scope
* `use()`s the provided plugins for that scope
* always pops the scope (even if `fn` throws)
* calls the disposer returned by `use()` in a `finally` block 

This is your best tool for isolating whether a bug is plugin-related:

```js
import { withPlugins } from "./component/plugins.js";
import { LoggerPlugin } from "./component/plugins.js";

withPlugins([LoggerPlugin], () => {
  // mount / render subtree work here
});
```

---

## **6.2 ✅ Confirmed: The active set is “global + current scope extras”**

When dispatching hooks, the runtime unions:

* all enabled plugins in the global registry (`REG`)
* plus “scope extras” (including ephemeral/unregistered plugins) 

This means scoped plugins can run even if they are not globally registered.

---

## **6.3 ⚠️ Gotcha: Ephemeral plugins may not show up in `getInstalledPlugins()` / plugin perf list**

If you pass a plugin object to `use()` that isn’t registered (or has no `name`), the runtime can create a meta record with an auto name like:

```
anon:<random>
```



But:

* `getInstalledPlugins()` iterates only the global registry (`REG`) 
* `getPluginDiagnostics().plugins` also iterates only `REG` for its plugin list 

So ephemeral plugins can be “in play” but not appear in those lists.

> Best practice
> Always provide a stable `plugin.name` and register it in dev/prod so diagnostics and perf attribution stay usable.

---

# **7. Cleanup Debugging (The “Why Is This Still Running?” Problem)**

## **7.1 ✅ Confirmed: Hook return values can become auto-cleanups**

If a hook returns a function, it is collected as an instance cleanup disposer for that plugin+instance. 

On `onUnmount`, the runtime automatically runs all collected disposers for that instance and clears the WeakMap entry. 

This gives you a reliable rule:

* **Return a function from `onCreate/onMount/onUnmount/setup` when you allocate resources** (listeners, observers, timers, effects).

> Tip
> If cleanup isn’t happening, verify the host is actually dispatching `onUnmount` for that instance. The plugin runtime only auto-disposes when it sees the `onUnmount` dispatch. 

---

## **7.2 Debug pattern: make cleanup visible**

```js
export const CleanupTracer = {
  name: "dev.cleanupTracer",
  priority: 999,

  onMount(inst, ctx) {
    ctx.log("[cleanupTracer] mounted", inst);

    const id = setInterval(() => {
      ctx.log("[cleanupTracer] tick", inst);
    }, 1000);

    return () => {
      clearInterval(id);
      ctx.log("[cleanupTracer] cleaned up", inst);
    };
  }
};
```

If you never see `cleaned up`, then either:

* the plugin isn’t active for this instance, or
* the host never dispatched `onUnmount` for it.

Both are straightforward to confirm with `getInstalledPlugins()` and/or host-side lifecycle tracing. 

---

# **8. Troubleshooting Matrix (Symptom → Cause → Fix)**

| Symptom                                                 | Likely Cause                                                  | Fix                                                                               |
| ------------------------------------------------------- | ------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Plugin “does nothing”                                   | Not registered or not enabled                                 | Check `getInstalledPlugins()`; call `register()` and/or `enable()`                |
| Plugin runs in one subtree but not another              | Scope differences (`withPlugins` / `use`)                     | Wrap the subtree with `withPlugins([...], fn)` to confirm scope behavior          |
| Plugin errors don’t crash app (but behavior breaks)     | Error isolation is working; errors are recorded, not thrown   | Inspect `getPluginDiagnostics().errors` ring buffer                               |
| Perf feels “laggy” after enabling a plugin              | A hook is slow or called too often                            | Use `getPluginDiagnostics().plugins[*].timeMs/maxMs` to locate culprit            |
| Scheduled work runs “later than expected”               | Scheduler mode/budget not tuned                               | Inspect `getPluginDiagnostics().scheduler`, then `configurePluginScheduler(...)`  |
| Setting `lane: "raf"` in `ctx.schedule()` has no effect | `lane` is accepted but not used for drain timing              | Set the global scheduler mode with `configurePluginScheduler({ mode: "raf" })`    |
| Scheduled task error attributed to “weird name”         | Errors from scheduled tasks use `opts.tag` as “plugin”        | Always set a clear `tag` in scheduled jobs                                        |
| Cleanup isn’t happening (listeners/timers leak)         | Hook disposer wasn’t returned OR `onUnmount` never dispatched | Return disposer functions; ensure host dispatches `onUnmount`                     |
| Plugin perf stats missing                               | Plugin is ephemeral/unregistered                              | Give it a real `name` and register it so it appears in registry-derived lists     |

---

# **9. Debugging DOM/Directive Integrations (When “Bindings Don’t Apply”)**

If a plugin uses the `dom` capability, it can call:

* `compileAll(root, ctx)`
* then `applyDirectivesTree(root, ctx)`

via `ctx.dom.rebind(root, ctx)` to rescan. 

Typical “nothing binds” causes:

* plugin lacks `"dom"` capability → `ctx.dom` is `undefined`
* plugin used `registerDirective` but forgot to return disposer (so directive removed/overwritten later)
* host never called `rebind` after DOM was morphed/replaced

Minimal defensive pattern:

```js
export const SafeDomPlugin = {
  name: "dev.safeDom",
  capabilities: ["dom"],

  onMount(inst, ctx) {
    if (!ctx.dom) {
      ctx.log("[dev.safeDom] dom capability missing; nothing to do");
      return;
    }

    // Rebind a root (example only; you supply a real Element)
    // ctx.dom.rebind(document.body, { /* directive ctx */ });
  }
};
```

The capability gating is explicit: DOM helpers are only exposed when the plugin declares `"dom"` in `capabilities`. 

---

# **10. Summary**

You can debug almost every plugin issue with a consistent flow:

1. **Inventory**: `getInstalledPlugins()` (registered/enablement) 
2. **Errors**: `getPluginDiagnostics().errors` (bounded, structured) 
3. **Perf**: `getPluginDiagnostics().plugins` (time/calls/max) 
4. **Isolation**: `disable()` / `enable()` and `withPlugins()` scopes 
5. **Scheduling**: verify scheduler mode/budget, don’t rely on `lane` today 

The module’s core promise is: **plugins should be powerful, but failures should be containable and observable**—and the built-in diagnostics API is your main tool for maintaining that promise in production. 

---

Reply: **“Begin Chapter 15”** to continue.

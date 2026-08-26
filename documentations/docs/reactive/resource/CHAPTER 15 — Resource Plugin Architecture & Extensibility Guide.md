# **RawNode Reactive — `resources/assets/js/reactive/libs/resource.js` Documentation**

## **CHAPTER 15 — Resource Plugin Architecture & Extensibility Guide**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **15.1 Introduction — What the Resource Plugin System Is**

`resource.js` includes a **tiny, global, best-effort plugin bus** designed for:

* **Instrumentation** (timings, metrics, tracing)
* **Devtools** (logging, overlays, event streams)
* **Cross-cutting behavior** (global policy observation, analytics hooks)
* **Diagnostics** in production (error aggregation, request audit)

Unlike your app’s normal usage (`resource(...).on(...)`), the plugin system is **global** (module-level) and **observes all resources** created within that module instance. It is intentionally **crash-proof**: plugin errors are swallowed and never allowed to take down runtime behavior. 

> Note
> This plugin system is **separate** from:
>
> * The **per-resource event emitter** (`api.on(...)`) inside each resource instance (handlers scheduled via the cooperative fan-out queue). 
> * The cache-layer plugin system (if any) on `createCache()`—that’s a different abstraction and not part of this module.

---

# **15.2 The Public Entry Point — `useResourcePlugin()`**

## **15.2.1 Signature**

```js
useResourcePlugin(pluginObject) -> () => void
```

## **15.2.2 Behavior (Exact From Source)**

* Accepts **any object** as a plugin.
* Registers it into a global `Set`.
* Returns an **uninstall function** that removes the same object reference from the `Set`.
* If the input is not an object (or falsy), it returns a **no-op** uninstall function (it does not throw). 

## **15.2.3 Minimal Example**

```js
import { useResourcePlugin } from "./resource.js";

const off = useResourcePlugin({
  onResourceCreate({ key }) {
    console.log("[resource:create]", key);
  }
});

// later
off(); // unregister the plugin
```

---

# **15.3 Plugin Hook Surface (Confirmed Hooks Only)**

The module calls plugin hooks via an internal `_plug(name, payload)` dispatcher:

* For each registered plugin object:

  * If `plugin[name]` is a function → it is called with `payload`.
  * Any thrown error is swallowed. 

## **15.3.1 Hook Table**

| Hook Method Name   | When It Fires                                                                       | Payload Shape                                 |
| ------------------ | ----------------------------------------------------------------------------------- | --------------------------------------------- |
| `onResourceCreate` | Immediately when a resource instance is created                                     | `{ key: string }`                             |
| `onRequestStart`   | Right before the user `fetcher()` is invoked during refresh                         | `{ key: string, reason: string }`             |
| `onRequestEnd`     | Always in `.finally()` after refresh completes (success or error)                   | `{ key: string }`                             |
| `onDispose`        | When `resource.dispose()` is called                                                 | `{ key: string }`                             |
| `onResourceEvent`  | Whenever the resource emits an internal event (`refresh`, `success`, `error`, etc.) | `{ name: string, payload: any, key: string }` |

All of the above are **✅ Confirmed** by direct calls in `resource.js`.  

---

# **15.4 The Resource Event Stream (What `onResourceEvent` Sees)**

Inside each resource instance, internal events are emitted via `enqueueEvent(name, payload)`:

1. It schedules user handlers registered by `api.on(name, ...)`.
2. It **immediately** calls the global plugin hook:
   `onResourceEvent({ name, payload, key: _keyStr })`. 

## **15.4.1 Event Names & Payloads**

These are the event names **actually emitted** by the module:

| Event Name   | When It Happens                                                            | Payload Shape      |
| ------------ | -------------------------------------------------------------------------- | ------------------ |
| `refresh`    | A refresh begins (manual, load, suspense, focus, etc.)                     | `{ key, reason }`  |
| `success`    | Refresh finished successfully                                              | `{ key, value }`   |
| `error`      | Refresh failed                                                             | `{ key, error }`   |
| `revalidate` | A `prefetch()` completed successfully (cache warmed)                       | `{ key }`          |
| `mutate`     | `mutate()` was invoked (delegated to cache)                                | `{ key, meta }`    |
| `cancel`     | `cancel()` called (AbortController aborted)                                | `{ key, reason }`  |
| `dispose`    | `dispose()` called                                                         | `{ key }`          |
| `stale`      | Synthetic: underlying cache handle reports stale while status is `"ready"` | `{ key }`          |

> Warning
> `stale` is a **synthetic** event produced by an internal effect watching cache stale state. It may fire more than once while a key remains stale (treat it as a “staleness signal”, not necessarily a one-time notification). 

---

# **15.5 Execution Semantics (Order, Scheduling, Safety)**

## **15.5.1 Global plugin hooks are “best-effort” and never crash the app**

The dispatcher wraps every call in `try { ... } catch {}`. That means:

* A plugin can fail silently without affecting resource behavior.
* You must be careful to log errors yourself if you want to detect plugin failures. 

## **15.5.2 `onResourceEvent` is immediate, but `api.on(...)` handlers are scheduled**

* `onResourceEvent(...)` is called **synchronously** inside `enqueueEvent(...)`. 
* Local resource event handlers registered via `api.on(...)` are executed through the resource’s cooperative fan-out queue (`enqueue(...)` → `flush(...)`), meaning:

  * They run **later** (microtask scheduled, then time-sliced as needed).
  * They inherit the resource’s priority lane (`high` / `normal` / `low`). 

> Tip
> Use the plugin system for **global, lightweight observation**. Use `api.on(...)` for **resource-local reactions** that can safely run in the resource’s scheduled lane.

## **15.5.3 Request lifecycle order (refresh path)**

During a refresh attempt:

1. `onRequestStart({ key, reason })`
2. `enqueueEvent("refresh", { key, reason })` → triggers:

   * resource-local handlers (scheduled)
   * plugin `onResourceEvent` (immediate)
3. Fetcher is invoked: `fetcher(_params, { signal, ctx })`
4. On success:

   * `enqueueEvent("success", ...)`
5. On error:

   * `enqueueEvent("error", ...)`
6. Always:

   * `onRequestEnd({ key })`
   * singleflight record is removed
   * `opts.onSettled(...)` is scheduled via the fan-out queue 

---

# **15.6 Reference — The “Plugin Object” Pattern**

A resource plugin is simply:

```ts
type ResourcePlugin = {
  onResourceCreate?: (payload: { key: string }) => void;
  onRequestStart?: (payload: { key: string; reason: string }) => void;
  onRequestEnd?: (payload: { key: string }) => void;
  onDispose?: (payload: { key: string }) => void;
  onResourceEvent?: (payload: { name: string; payload: any; key: string }) => void;
}
```

✅ This is a *documentation-friendly typing* of the **actual call sites** (not an invented runtime type).  

---

# **15.7 Recipes — Real Plugins You’ll Actually Use**

Below are practical, copy/paste-friendly plugins.

## **15.7.1 Recipe: Console Logger (Dev Mode)**

### Scenario

You want a consistent log stream for all resources (create/refresh/success/error/dispose).

```js
import { useResourcePlugin } from "./resource.js";

export function installResourceLogger({ prefix = "[rnr]" } = {}) {
  return useResourcePlugin({
    onResourceCreate({ key }) {
      console.log(prefix, "create", key);
    },
    onRequestStart({ key, reason }) {
      console.log(prefix, "request:start", key, { reason });
    },
    onRequestEnd({ key }) {
      console.log(prefix, "request:end", key);
    },
    onResourceEvent({ name, payload, key }) {
      // Note: payload.key usually equals key, but you get both.
      console.log(prefix, "event", name, "key=", key, payload);
    },
    onDispose({ key }) {
      console.log(prefix, "dispose", key);
    }
  });
}
```

### Gotchas / Best Practices

* Keep logging behind a dev flag; plugins run inline and can get noisy.
* Prefer `onResourceEvent` for high-level event capture; it fires for success/error/mutate/cancel too. 

---

## **15.7.2 Recipe: Timing & Latency Metrics (Request Duration Histogram)**

### Scenario

You want to measure request durations per key.

```js
import { useResourcePlugin } from "./resource.js";

export function installResourceTimingMetrics(report) {
  const t0 = new Map(); // key -> startMs

  return useResourcePlugin({
    onRequestStart({ key }) {
      t0.set(key, performance.now());
    },
    onRequestEnd({ key }) {
      const start = t0.get(key);
      t0.delete(key);
      if (start == null) return;

      const ms = performance.now() - start;
      report({ key, ms });
    }
  });
}
```

### Notes

* `onRequestEnd` is guaranteed to run in `.finally()` for refresh attempts, whether successful or not. 
* If you need success vs error separation, also listen to `onResourceEvent` for `success` / `error`. 

---

## **15.7.3 Recipe: Global Error Aggregation (Send to Monitoring)**

### Scenario

Centralize failures across all resources and forward them to a monitoring pipeline.

```js
import { useResourcePlugin } from "./resource.js";

export function installResourceErrorReporter(send) {
  return useResourcePlugin({
    onResourceEvent({ name, payload, key }) {
      if (name !== "error") return;
      // payload: { key, error }
      send({
        type: "resource_error",
        key,
        error: payload && payload.error
      });
    }
  });
}
```

### Gotchas

* Aborts may present as errors depending on the fetcher implementation.
* This module does not normalize errors; you get what the fetcher throws. 

---

## **15.7.4 Recipe: “Stale Watcher” (Detect SWR Staleness While Serving Data)**

### Scenario

You want to know when users are seeing stale data (SWR window behavior).

```js
import { useResourcePlugin } from "./resource.js";

export function installStaleWatcher(onStale) {
  return useResourcePlugin({
    onResourceEvent({ name, payload }) {
      if (name === "stale") onStale(payload.key);
    }
  });
}
```

> Warning
> The `stale` event is emitted from an internal effect and may fire repeatedly while stale state remains true. If you only want “first time stale”, dedupe on your side with a `Set` + time window. 

---

## **15.7.5 Recipe: Build a Minimal Devtools Overlay (Non-Blocking)**

### Scenario

You want a lightweight overlay that shows “last event per key”.

```js
import { useResourcePlugin } from "./resource.js";

export function installResourceOverlay() {
  const latest = new Map(); // key -> { name, at }

  // Very tiny rendering loop (idle-ish)
  let el = null;
  function ensure() {
    if (el) return el;
    el = document.createElement("div");
    el.style.cssText =
      "position:fixed;z-index:2147483647;bottom:8px;left:8px;" +
      "padding:6px 8px;border-radius:6px;background:rgba(0,0,0,.72);" +
      "color:#fff;font:12px/1.4 system-ui;max-width:45vw;white-space:pre;";
    document.body.appendChild(el);
    return el;
  }

  let scheduled = false;
  function scheduleRender() {
    if (scheduled) return;
    scheduled = true;
    queueMicrotask(() => {
      scheduled = false;
      const node = ensure();
      const lines = [];
      for (const [k, v] of latest.entries()) lines.push(`${k}: ${v.name} @ ${new Date(v.at).toLocaleTimeString()}`);
      node.textContent = lines.slice(-8).join("\n");
    });
  }

  return useResourcePlugin({
    onResourceEvent({ name, key }) {
      latest.set(key, { name, at: Date.now() });
      scheduleRender();
    },
    onDispose({ key }) {
      latest.delete(key);
      scheduleRender();
    }
  });
}
```

### Best Practices

* Render in a microtask or idle callback; **never** do expensive DOM work directly inside hooks.
* Consider only tracking recent keys to avoid unbounded memory usage.

---

# **15.8 Anti-Patterns & Gotchas**

## **15.8.1 Anti-pattern: Heavy work inside hooks**

Hooks run inline (or at least on the same microtask chain for request start), and plugin errors are swallowed—so it’s easy to accidentally “hide” performance regressions.

**Avoid**:

* long loops
* deep cloning
* synchronous JSON serialization of huge objects
* DOM queries per event

## **15.8.2 Gotcha: Uninstall requires the same object reference**

`useResourcePlugin()` uses a `Set` and removes via `Set.delete(plugin)`. If you don’t keep the plugin object reference, you can’t uninstall it later. 

## **15.8.3 Gotcha: Multiple bundles → multiple plugin sets**

Because `_plugins` is a module-level variable, installing a plugin only affects resources created by that **same module instance** (same import/bundle graph). 

---

# **15.9 Performance Notes for Plugin Authors**

* **Time complexity per hook call:** `O(P)` where `P` is the number of installed plugins (iteration over the `Set`). 
* If you attach 10 plugins and a hot resource refreshes frequently, you will feel it.
* If you need heavy processing:

  * Buffer events and drain later (`queueMicrotask`, `requestIdleCallback`, or your own scheduler).
  * Keep payloads small (don’t store `value` snapshots unless necessary).

> Tip
> For deeper caching metrics (hits/misses/evictions), prefer cache-layer instrumentation. The resource plugin system is best for **resource lifecycle and request flow**, not storage internals.

---

# **15.10 Security & Safety Notes**

The plugin system itself:

* Does not evaluate strings as code
* Does not touch DOM
* Does not mutate resource state directly

However, **your plugin can**—so treat plugins as privileged code:

* Don’t log sensitive payloads (`success.value`) in production.
* Don’t forward raw errors to third parties without scrubbing.

---

# **15.11 Summary**

In `resource.js`, the plugin architecture is intentionally minimal and production-safe:

* `useResourcePlugin(plugin)` installs a global plugin object and returns an uninstall function. 
* Hooks are called with small payloads at well-defined lifecycle points:

  * `onResourceCreate`, `onRequestStart`, `onRequestEnd`, `onDispose`
  * `onResourceEvent` for the internal event stream (`refresh`, `success`, `error`, `mutate`, etc.)  
* All plugin errors are swallowed to keep the runtime stable. 
* Local resource `.on(...)` handlers are scheduled through the cooperative fan-out queue, but plugin `onResourceEvent` is immediate.  

---

Reply: **“Begin Chapter 16”** to continue.

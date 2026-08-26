# **RawNode Reactive — `resources/assets/js/reactive/libs/cache-observer.js` Documentation**

## **CHAPTER 14 — Plugin Architecture, Instrumentation & Extensibility**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **14.1 Why cache-observer Has a Plugin System**

`cache-observer.js` doesn’t just “watch the cache” — it’s designed to be a **shared instrumentation and coordination layer** across:

* reactive UI overlays
* app-level analytics (hit rate, miss storms, invalidation patterns)
* error reporting (revalidate failures, persist failures, handler crashes)
* multi-module observability (router/directives/bindings can align scheduling policy)

To achieve this without adding dependencies (and without forcing a particular logging/telemetry stack), the module ships a **tiny plugin bus**:

✅ **Confirmed** by code:

* Plugins are just plain objects.
* Hooks are invoked safely (errors are swallowed).
* Plugins can be installed/uninstalled at runtime.
* Hooks can short-circuit further plugin calls by returning `false`.

---

# **14.2 The Core Primitive: `createObserverBus()`**

Even if you never use `createCacheObserver()`, you can use the plugin bus independently.

## **14.2.1 Signature**

```js
export function createObserverBus(): {
  use(plugin: object): () => void,
  call(name: string, ...args: any[]): boolean
}
```

## **14.2.2 Behavior Guarantees**

### ✅ Confirmed

* `use(plugin)`:

  * adds `plugin` to an internal `Set`
  * returns an `off()` function that removes it

* `call(name, ...args)`:

  * iterates installed plugins in insertion order
  * if `plugin[name]` is a function → it is called with `(...args)`
  * if any hook returns `false`, iteration stops and `call()` returns `false`
  * any exception thrown inside a plugin hook is swallowed

> **Warning**
> Plugin hook errors are swallowed intentionally. If you need visibility, **log inside the plugin** or emit your own diagnostic events through your app.

## **14.2.3 Minimal Example (Standalone Bus)**

```js
import { createObserverBus } from "./cache-observer.js";

const bus = createObserverBus();

const off = bus.use({
  onHello(name) {
    console.log("Hello", name);
  }
});

bus.call("onHello", "RawNode"); // logs: Hello RawNode

off();
bus.call("onHello", "Again"); // nothing
```

---

# **14.3 Plugin Hooks in `createCacheObserver()`**

`createCacheObserver()` creates a bus internally and calls three hook names:

✅ **Confirmed hook names used by the observer:**

* `onEvent`
* `onMetric`
* `onError`

Everything else is optional and only matters if **you** manually call `observer.bus.call(...)`.

---

## **14.3.1 Hook: `onEvent({ ev, payload })`**

### When it fires (✅ Confirmed)

Whenever the observer “emits” an event (hit/miss/set/update/evict/etc.), it schedules a queued task that calls:

```js
bus.call("onEvent", { ev, payload })
```

### Hook signature

```ts
onEvent(input: { ev: string, payload: any }): void | false
```

### Notes

* Returning `false` does **not** cancel the event in the system.
* Returning `false` **only prevents later plugins** from receiving the same hook call (short-circuit).

> **Tip**
> Use `onEvent` when you want a **single place** to observe everything:
>
> * logging
> * telemetry
> * devtools overlays
> * feature flags reacting to cache activity

---

## **14.3.2 Hook: `onMetric({ counts, ev, dt })`**

### When it fires (✅ Confirmed)

Every time an event emission is processed, the observer updates counters and calls:

```js
bus.call("onMetric", { counts: counters, ev, dt })
```

Where:

* `ev` is the event name (string)
* `dt` is the measured runtime of the queued emission task
* `counts` is the internal counter object (mutated over time)

### Hook signature

```ts
onMetric(input: { counts: Record<string, number>, ev: string, dt: number }): void | false
```

### Gotcha (✅ Confirmed)

`counts` is the live internal object.

> **Warning**
> Do not store `counts` by reference.
> Clone it if you keep it:
>
> ```js
> onMetric({ counts }) {
>   const snapshot = { ...counts };
> }
> ```

---

## **14.3.3 Hook: `onError(error)`**

### When it fires (✅ Confirmed)

When a queued function throws while draining lanes, the observer catches and calls:

```js
bus.call("onError", e)
```

### Hook signature

```ts
onError(error: unknown): void | false
```

### Important distinction

This hook is **not** the same as the emitted `"error"` event.

✅ **Confirmed**:

* `onError(err)` is for *internal thrown exceptions* in queued work.
* `"error"` events are emitted intentionally via `emit("error", payload)` (for persist/revalidate/watch failures).

> **Tip**
> In production, you usually want both:
>
> * `onError` → unexpected crashes inside observer tasks
> * `onEvent` (ev === "error") → structured operational errors

---

# **14.4 Installing Plugins**

You have three equivalent installation routes.

## **14.4.1 Install at construction time: `plugins: []`**

✅ **Confirmed**

```js
import { createCacheObserver } from "./cache-observer.js";

const cache = makeCacheSomehow();

const observer = createCacheObserver(cache, {
  plugins: [
    {
      onEvent({ ev, payload }) {
        console.log("[cache]", ev, payload);
      }
    }
  ]
});
```

## **14.4.2 Install at runtime: `observer.use(plugin)`**

✅ **Confirmed**

```js
const off = observer.use({
  onMetric({ ev, dt }) {
    console.log("metric", ev, dt);
  }
});

// later
off();
```

## **14.4.3 Install directly on the bus: `observer.bus.use(plugin)`**

✅ **Confirmed**

```js
const off = observer.bus.use({
  onError(err) {
    console.warn("observer internal error", err);
  }
});
```

> **Note**
> `observer.use(...)` is just a convenience wrapper that calls `bus.use(...)`.

---

# **14.5 Ordering, Short-Circuiting, and Safety Model**

## **14.5.1 Plugin call order**

✅ **Confirmed**

Plugins are stored in a `Set`, and iteration is performed with `for (const p of plugs)`.

In modern JS, `Set` iteration preserves insertion order.

Practical implication:

* “first installed” plugins run first
* “last installed” plugins run last

## **14.5.2 Short-circuiting with `return false`**

✅ **Confirmed**

If a plugin hook returns `false`, the bus stops calling later plugins for that hook invocation.

This is useful for:

* building a “firewall plugin” that blocks sensitive events from reaching other plugins
* implementing a “single handler wins” strategy

Example:

```js
observer.use({
  onEvent({ ev }) {
    if (ev === "hit") return false; // later plugins won't see hits
  }
});
```

## **14.5.3 Error isolation**

✅ **Confirmed**

Plugin exceptions are swallowed per hook call:

* a broken plugin won’t crash the observer
* a broken plugin won’t break other plugins

Tradeoff:

* silent failures unless you log inside the plugin

---

# **14.6 Production-Grade Plugin Recipes**

All examples below are **copy/paste runnable** if you have any Map-backed cache with `get()` / `set()`.

To keep examples complete, here’s a tiny “demo cache” you can use.

## **14.6.0 Minimal Demo Cache (Map-backed)**

```js
function createDemoCache() {
  const _raw = new Map();

  return {
    _raw,

    get(k) { return _raw.get(k); },
    set(k, v) { _raw.set(k, v); return v; },
    del(k) { return _raw.delete(k); },
    has(k) { return _raw.has(k); },
    clear() { _raw.clear(); },

    // optional; observer can fall back if missing
    invalidate(matcher) {
      const keys = Array.from(_raw.keys());
      const pred =
        typeof matcher === "function"
          ? matcher
          : matcher == null
            ? () => true
            : typeof matcher === "string"
              ? (k) => new RegExp("^" + matcher.replace(/\*/g, ".*?") + "$").test(k)
              : (k) => false;

      for (const k of keys) if (pred(k)) _raw.delete(k);
    }
  };
}
```

---

## **14.6.1 Plugin: Event Logger (with filtering)**

Scenario: you want **full visibility** into cache activity, but you don’t want hit spam.

```js
import { createCacheObserver } from "./cache-observer.js";

const cache = createDemoCache();

const observer = createCacheObserver(cache, {
  emitHits: false, // reduce noise at the source
  plugins: [
    {
      onEvent({ ev, payload }) {
        console.log(`[cache:${ev}]`, payload);
      }
    }
  ]
});

cache.set("user:1", { id: 1, name: "Ada" });
cache.get("user:1");
cache.get("missing:key");
cache.del("user:1");
```

Best practices:

* Prefer `emitHits: false` for production unless you truly need hit-level metrics.
* If you keep `emitHits: true`, implement filtering in the plugin:

```js
observer.use({
  onEvent({ ev }) {
    if (ev === "hit") return; // ignore
    // ...
  }
});
```

---

## **14.6.2 Plugin: Miss Storm Detector**

Scenario: you want to detect “miss storms” (bad keys, routing bugs, TTL misconfig).

```js
const missCount = new Map(); // key -> count

observer.use({
  onEvent({ ev, payload }) {
    if (ev !== "miss") return;

    const k = payload.key;
    missCount.set(k, (missCount.get(k) || 0) + 1);

    if (missCount.get(k) === 10) {
      console.warn("[cache] repeated miss ×10:", k);
    }
  }
});
```

Gotchas:

* Miss events can be frequent and are enqueued in the **low lane**.
* Keep your handler O(1), no heavy serialization.

---

## **14.6.3 Plugin: Structured Error Forwarding**

Scenario: send all operational cache errors to a logging backend.

✅ **Confirmed**: structured errors are emitted with `ev === "error"` and payload includes `where`.

```js
observer.use({
  onEvent({ ev, payload }) {
    if (ev !== "error") return;

    // payload example (confirmed fields used in code):
    // { where: "persist"|"revalidate"|"watch", key?: string, error: string }
    fetch("/log", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        scope: "cache",
        where: payload.where,
        key: payload.key || null,
        message: payload.error
      })
    }).catch(() => {});
  },

  onError(err) {
    // internal thrown errors in observer queues
    console.warn("[cache-observer] internal queue error", err);
  }
});
```

---

## **14.6.4 Plugin: Real-Time Metrics Overlay (DevTools UI)**

Scenario: show a tiny overlay in the browser with live counts.

```js
import { signal, effect } from "./effect-shim.js";

const overlayState = signal({ counts: {}, last: null });

observer.use({
  onMetric({ counts, ev }) {
    overlayState.set({
      counts: { ...counts }, // clone
      last: ev
    });
  }
});

const el = document.createElement("div");
el.style.cssText =
  "position:fixed;bottom:10px;right:10px;z-index:2147483647;" +
  "background:rgba(0,0,0,.7);color:#fff;padding:8px;border-radius:8px;" +
  "font:12px/1.4 system-ui;pointer-events:none;";
document.body.appendChild(el);

effect(() => {
  const s = overlayState();
  const c = s.counts || {};
  el.textContent =
    `cache events — last:${s.last || "-"} | ` +
    `set:${c.set || 0} update:${c.update || 0} miss:${c.miss || 0} hit:${c.hit || 0} ` +
    `evict:${c.evict || 0} invalidate:${c.invalidate || 0} clear:${c.clear || 0}`;
});
```

Performance notes:

* This overlay updates on every metric bump → for heavy traffic, throttle yourself:

  * store in a signal, but write at most every ~100ms
  * or ignore low-value events like `hit`

---

## **14.6.5 Plugin: “Short-Circuit” Firewall Plugin**

Scenario: you have multiple plugins installed, but you must prevent some events from reaching downstream plugins (privacy / noise control).

```js
observer.use({
  onEvent({ ev, payload }) {
    if (ev === "hit") return false; // block all later plugins from seeing hit
    if (ev === "set" && payload?.key?.startsWith("auth:")) return false;
  }
});
```

✅ **Confirmed**: returning `false` stops the bus iteration.

> **Warning**
> This does **not** stop the cache observer itself from operating.
> It only stops later plugins from receiving that hook call.

---

## **14.6.6 Plugin: Auto-Revalidate on Miss (SWR-style)**

Scenario: on miss, request a refresh and populate cache.

This requires you configured `fetcher` when creating the observer.

✅ **Confirmed**: `revalidate()` is a no-op if `cfg.fetcher` is not a function.

```js
const observer = createCacheObserver(cache, {
  fetcher: async (key) => {
    const res = await fetch(`/api/cache/${encodeURIComponent(key)}`);
    if (!res.ok) throw new Error("fetch failed");
    return res.json();
  }
});

// plugin
observer.use({
  onEvent({ ev, payload }) {
    if (ev !== "miss") return;
    observer.revalidate(payload.key).catch(() => {});
  }
});
```

Gotchas:

* This can create thundering herds if your miss keys are unbounded.
* Use a key allowlist or pattern filter.

---

## **14.6.7 Plugin: Persist Activity Monitor**

Scenario: you enabled persistence and want to know when it writes and how large.

✅ **Confirmed**: observer emits `"persist"` with `{ size }`.

```js
observer.on("persist", ({ size }) => {
  console.log("[cache] persisted keys:", size);
});
```

Plugin equivalent:

```js
observer.use({
  onEvent({ ev, payload }) {
    if (ev === "persist") console.log("[cache] persisted keys:", payload.size);
  }
});
```

---

# **14.7 Plugin Authoring Rules (What to Do and Avoid)**

## ✅ Do

* Keep hook bodies fast and side-effect controlled.

* Filter early:

  ```js
  onEvent({ ev }) { if (ev !== "miss") return; }
  ```

* Clone mutable inputs (`counts`) if you store them.

* Prefer emitting your own app-level events rather than mutating observer internals.

## ❌ Avoid

* Heavy JSON serialization in `onEvent` for every hit/miss.
* Throwing inside hooks (it’s swallowed, and you’ll lose signal).
* Calling `cache.get()` repeatedly inside `onEvent("hit")` handlers (creates self-noise).

> **Tip**
> If you need heavy work (analytics batching, compression, etc.), enqueue it yourself:
>
> * `queueMicrotask(...)`
> * `requestIdleCallback(...)`
> * or ship it to a worker

---

# **14.8 Chapter Summary**

In this chapter you learned:

* how `createObserverBus()` works (install, call, uninstall)
* which hooks `createCacheObserver()` actually uses:

  * `onEvent`, `onMetric`, `onError`
* how hook ordering and `return false` short-circuiting behave
* how to build production-grade plugins:

  * loggers, detectors, overlays, firewalls, auto-revalidate

---

Reply: **“Begin Chapter 15”** to continue.

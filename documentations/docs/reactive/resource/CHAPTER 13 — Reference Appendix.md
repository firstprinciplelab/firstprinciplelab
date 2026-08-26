# **RawNode Reactive — `resources/assets/js/reactive/libs/resource.js` Documentation**

## **CHAPTER 13 — Reference Appendix**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Glossary (Module-Specific Terms)**

This appendix is a compact, code-truth reference for the terms you’ll see across the Resource module and its integration with the underlying cache.

### **1.1 Resource**

A **Resource** is the object returned by `resource(fetcher, opts)`. It exposes:

* **signals** (`data`, `error`, `status`, `updatedAt`)
* **computed getters** (`isLoading`, `isStale`, `fetching`)
* **controls** (`refresh`, `prefetch`, `mutate`, `cancel`)
* **subscriptions** (`subscribe`, `select`, `on`)
* **lifecycle** (`dispose`)
* **legacy aliases** (`loading`, `load`, `invalidate`, `revalidate`) 

✅ Confirmed in `resource.js`.

---

### **1.2 Fetcher**

A `fetcher` is your function that retrieves data:

```js
/**
 * (params?, ctx?) => any | Promise<any>
 * ctx = { signal: AbortSignal, ctx?: any }
 */
```

The Resource passes:

* `params` from `.load(...)` (or `undefined` before load)
* `ctx.signal` (AbortSignal)
* `ctx.ctx` from `opts.fetcherContext` 

✅ Confirmed.

---

### **1.3 Key / Key String**

A **key string** identifies the cached entry. It is derived via:

* `opts.key` (string) → used as constant key
* `opts.key` (function) → called as `keyFn(...args)`
* no `opts.key` → default stable key is `stableStringify(args)` or `"default"` when no args 

✅ Confirmed.

> Note
> Keys are always coerced to `String(...)` when the resource rebinds after `load()`. 

---

### **1.4 TTL**

**TTL (time-to-live)** controls how long cached data is considered fresh.

* Resource writes through to cache with `{ ttl: opts.ttl | 0 }`
* Resource’s own `isStale` uses `updatedAt + ttl` to decide staleness  

✅ Confirmed.

---

### **1.5 SWR (Stale-While-Revalidate)**

**SWR** allows serving stale data while a background refresh is possible.

In this module:

* Cache-level SWR is configured via `cache.resource(..., { swr })`.
* Resource-level `isStale` also respects an SWR window (if configured). 

✅ Confirmed (behavior is split: cache owns background SWR; resource exposes stale awareness).

---

### **1.6 Dedupe Window**

A **dedupe window** avoids duplicate concurrent requests:

* `opts.dedupeWindow` if provided
* otherwise falls back to `cache.policy.value().dedupeInterval` (or 200ms fallback) 

✅ Confirmed.

---

### **1.7 Singleflight**

**Singleflight** is a *module-level* map that coalesces inflight refreshes by key across **multiple resource instances**.

If two resources share `_keyStr` and refresh within the dedupe window, they can share the same promise. 

✅ Confirmed.

---

### **1.8 Scheduling Policy**

The resource uses an internal **fan-out queue** to deliver callbacks/events without blocking the UI:

* `opts.schedule.mode`: `"microtask" | "raf" | "idle"`
* `opts.schedule.sliceMs`: time budget per flush loop
* `opts.priority`: `"high" | "normal" | "low"` affects the event lane  

✅ Confirmed.

---

### **1.9 Suspense**

If `opts.suspense === true`, calling `resource.get()` may **throw a Promise** until the data is ready, or **throw an Error** if the resource is in error state. 

✅ Confirmed.

---

# **2. Resource Event Names (Developer Event Bus)**

Resources expose an internal event system:

```js
const off = res.on("success", (payload) => { ... });
off(); // unsubscribe
```

Events are delivered via the resource’s **cooperative fan-out queue** (not synchronously). 

✅ Confirmed.

---

## **2.1 Event Delivery Guarantees**

### ✅ Confirmed

* Handlers are invoked **asynchronously** via the internal scheduler (`queueMicrotask(flush)`).
* Handlers are wrapped in `try/catch` and **never throw outward**.
* Handlers may be time-sliced depending on `schedule.mode` / `sliceMs`. 

### ⚠️ Needs verification (by integration tests)

* Exact ordering *between* signal updates and event delivery when microtasks interleave with other framework work (the code strongly implies “status set, then event enqueued”, but actual paint timing depends on environment). 

---

## **2.2 Event Reference Table**

| Event        | When it fires                                       | Payload shape     | Notes                                               |
| ------------ | --------------------------------------------------- | ----------------- | --------------------------------------------------- |
| `refresh`    | When a fetch starts (manual, load, suspense, etc.)  | `{ key, reason }` | `status` is set to `loading` or `refreshing` first. |
| `success`    | When fetch resolves successfully                    | `{ key, value }`  | Cache is written-through before event.              |
| `error`      | When fetch rejects                                  | `{ key, error }`  | `status` becomes `error`.                           |
| `cancel`     | When `.cancel(reason)` is called                    | `{ key, reason }` | Aborts current AbortController (if any).            |
| `mutate`     | After `await cache.mutate(...)` returns             | `{ key, meta }`   | Actual data changes flow from cache signals.        |
| `revalidate` | After a successful `.prefetch()`                    | `{ key }`         | This event name is *semantic* (“cache warmed”).     |
| `stale`      | When cache handle indicates staleness while serving | `{ key }`         | Emitted while `status() === "ready"`.               |
| `dispose`    | When `.dispose()` is called                         | `{ key }`         | Also triggers plugin hook `onDispose`.              |

✅ Confirmed from implementation.    

> Note
> Although `ResourceStatus` typedef includes `"stale"`, the current implementation **does not set** `status()` to `"stale"`—it emits a `stale` event instead and exposes `isStale`.  

---

## **2.3 Minimal “Log Everything” Snippet**

```js
import { resource } from "./resource.js";

const r = resource(async () => {
  const res = await fetch("/api/user");
  if (!res.ok) throw new Error("bad_response");
  return res.json();
});

[
  "refresh", "success", "error", "cancel",
  "mutate", "revalidate", "stale", "dispose"
].forEach((name) => {
  r.on(name, (payload) => console.log("[resource event]", name, payload));
});
```

---

# **3. Resource Plugins (Global Hook Bus)**

In addition to per-resource `.on(...)`, there is a **module-level plugin bus**:

```js
import { useResourcePlugin } from "./resource.js";

const uninstall = useResourcePlugin({
  onResourceCreate(payload) {},
  onRequestStart(payload) {},
  onRequestEnd(payload) {},
  onResourceEvent(payload) {},
  onDispose(payload) {},
});

uninstall();
```

✅ Confirmed. Plugins never throw outward; hook calls are wrapped in `try/catch`.  

---

## **3.1 Plugin Hook Reference**

| Hook               | Called when                           | Payload                  |
| ------------------ | ------------------------------------- | ------------------------ |
| `onResourceCreate` | Immediately after resource is created | `{ key }`                |
| `onRequestStart`   | When `_runOnce` begins a fetch        | `{ key, reason }`        |
| `onRequestEnd`     | In `.finally()` after fetch completes | `{ key }`                |
| `onResourceEvent`  | For *any* resource event enqueued     | `{ name, payload, key }` |
| `onDispose`        | When `.dispose()` is called           | `{ key }`                |

✅ Confirmed.   

---

## **3.2 Plugin Example: Lightweight Trace + Timing**

```js
import { useResourcePlugin } from "./resource.js";

useResourcePlugin({
  onRequestStart({ key, reason }) {
    console.log("[rnr][start]", key, reason);
  },
  onRequestEnd({ key }) {
    console.log("[rnr][end]", key);
  },
  onResourceEvent({ name, payload, key }) {
    if (name === "error") console.warn("[rnr][error]", key, payload.error);
  }
});
```

> Tip
> Keep plugin work tiny: the resource already time-slices fan-out, but heavy logging can still be expensive.

---

# **4. State Snapshots (What the Resource “Looks Like”)**

This section gives you canonical “what’s inside” snapshots so you can debug quickly.

---

## **4.1 Public API Shape**

A resource instance is a plain object with these keys (stable across lifetime):

```js
{
  // Signals
  data, error, status, isLoading, isStale, updatedAt, fetching,

  // Accessors
  peek, get,

  // Controls
  refresh, prefetch, mutate, cancel,

  // Subscriptions / selectors
  subscribe, select, on,

  // Lifecycle
  dispose,

  // Back-compat
  loading, load, invalidate, revalidate
}
```

✅ Confirmed. 

---

## **4.2 Initial State**

### **Case A: No `initialData`**

```js
status()     // "idle"
data()       // undefined
error()      // null
updatedAt()  // null
isLoading()  // false
isStale()    // false
```

✅ Confirmed by initialization. 

### **Case B: With `initialData` (SSR/hydration seed)**

```js
data()       // initialData
status()     // still "idle" initially
updatedAt()  // still null until a mirrored value write occurs
```

✅ Confirmed (`data` is seeded, but `updatedAt` is not). 

> Note
> `updatedAt` is only set when a value is mirrored from the cache handle (or after a successful `_runOnce`).  

---

## **4.3 Status Transitions**

### ✅ Confirmed status values you’ll see in practice

* `"idle"`
* `"loading"`
* `"refreshing"`
* `"ready"`
* `"error"`

✅ Confirmed. The underlying cache resource uses `"success"`, which is mapped to `"ready"` by this module.  

### ⚠️ “stale” status

Although the typedef includes `"stale"`, the implementation emits a `stale` **event** and expects you to rely on `isStale()` instead. 

---

## **4.4 `isStale()` Interpretation**

`isStale()` is computed from:

* `updatedAt()`
* `opts.ttl`
* `opts.swr` (if `true`, it uses `ttl`; otherwise numeric; if `false`, treated as `0`) 

✅ Confirmed.

> Warning
> `isStale()` depends on `updatedAt()`. If you seed `initialData` but never refresh/mirror, `updatedAt()` remains `null`, so `isStale()` stays `false`. 

---

# **5. SSR Snapshot Format (and What `dehydrate()` Really Does)**

The Resource module provides SSR helpers, but the cache is the real source of truth.

---

## **5.1 Cache Snapshot Shape**

`createCache().serialize()` returns:

```js
{
  v: number,
  entries: Array<[key, value, meta]>
}
```

✅ Confirmed. 

### About `meta`

* ✅ Confirmed: `meta` exists as the 3rd tuple item.
* ⚠️ Needs verification: exact `meta` fields (it’s owned by the underlying ReactiveMap serialization). 

---

## **5.2 `rehydrate(cache, snap, opts)` Behavior**

`rehydrate(...)`:

1. calls `cache.hydrate(snap)` (non-blocking sliced restore)
2. if `opts.revalidateOnHydrate === true`, it schedules a microtask to `cache.invalidate(() => true)` (forcing revalidation) 

✅ Confirmed.

---

## **5.3 `dehydrate(res)` Caveat (Important)**

### ✅ Confirmed limitation

The `resource` instance **does not expose its cache**, and `dehydrate()` currently creates a **new cache** and serializes it—so it does **not** actually extract live resource data.

That means `dehydrate()` is best understood as a **shape helper**, not a full SSR extractor. 

### Recommended SSR pattern (what this code implies)

Use your **app-level cache** (the one you pass as `opts.cache`) and call:

```js
const snap = cache.serialize(/* optional filter */);
```

Then in the browser:

```js
rehydrate(cache, snap, { revalidateOnHydrate: true });
```

(Chapter 11 covered SSR/hydration patterns in depth.)

---

# **6. Debugging / Inspection Cheat Sheet**

This is the “what do I print right now?” section.

---

## **6.1 Inspect Current State**

```js
console.log({
  keyKnownByEvents: "(not directly exposed)",
  status: r.status(),
  data: r.data(),
  error: r.error(),
  updatedAt: r.updatedAt(),
  isLoading: r.isLoading(),
  isStale: r.isStale(),
  peek: r.peek(),      // cache peek
});
```

✅ Confirmed `peek()` reads from cache without LRU touch. 

---

## **6.2 Subscribe to Reactive Changes**

```js
const off = r.subscribe((s) => {
  console.log("[subscribe]", s.status, s.data, s.error);
});

// later:
off();
```

✅ Confirmed: `subscribe()` is implemented via an effect that re-runs when any of `data()`, `error()`, or `status()` changes. 

> Note
> The callback is invoked within the reactive effect system. It is not guaranteed to fire synchronously on the same tick as your write—expect microtask scheduling behavior.

---

## **6.3 Watch Network Lifecycle (Events > Subscribe)**

If you want “fetch started / fetch ended” semantics, prefer `.on("refresh")`, `.on("success")`, `.on("error")`, plus plugins for global tracing. 

---

## **6.4 Suspense Debugging**

If `opts.suspense === true`, `get()` can throw:

* a **Promise** (while loading / no data)
* an **Error** (if status is `"error"` and error exists) 

This is expected; you must catch at a boundary that supports Suspense semantics.

---

# **7. Summary (What to Remember)**

* The Resource module is “signals-first”: **watch `status()` / `isLoading()` / `error()` / `isStale()`** for truth.
* “Stale” is represented by `isStale()` + `stale` event, **not** by setting `status="stale"`.
* Event delivery and plugins are **best-effort, non-throwing**, and **time-sliced** for UI safety.
* SSR snapshots are fundamentally a **cache concern** (`cache.serialize()` / `cache.hydrate()`); `dehydrate()` is primarily a shape/documentation helper in the current implementation. 

---

Reply: “Begin Chapter 14” to continue.

# **RawNode Reactive — `resources/assets/js/reactive/libs/cache.js` Documentation**

## **CHAPTER 8 — Performance Characteristics & Optimizations**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

`cache.js` is designed to stay **fast on the hot path** and **non-blocking on bulk paths**.

It achieves this through a deliberate split:

1. **Hot-path wrappers** (`get`, `set`, `mutate`, `prefetch`, `invalidate`) that keep call overhead low
2. **Cooperative scheduling** for bulk work (`invalidateMany`, `tag`, `untag`, and snapshot/hydration paths)
3. **Optional observability** (plugins + event bus + observer-based selector subscriptions) that can be enabled without changing consumer code

This chapter explains what operations are truly “cheap”, what operations scale with cache size, and how to tune the module to keep your UI responsive.

---

# **2. Big‑O at a Glance (Real-World Complexity)**

Below, **N** means “current number of entries in the underlying cache” and **T** means “number of tags involved”.

> ✅ Confirmed: `cache.js` *itself* does not store values; it delegates to the underlying cache created by `create-cache.js` (which delegates to `reactive-map.js`). Any complexity that depends on cache size is ultimately driven by those internals.

## **2.1 Operation complexity table**

| Operation                                   |                               Typical Cost | What it depends on                      | Notes                                                              |
| ------------------------------------------- | -----------------------------------------: | --------------------------------------- | ------------------------------------------------------------------ |
| `get(key)`                                  |                                   **O(1)** | Hash lookup + LRU touch                 | Very fast reads. Extra overhead if observer/plugins are enabled.   |
| `prefetch(key, fetcher)`                    |                         **O(1) + network** | Dedupe window + fetch cost              | Coalesces inflight requests (dedupe) on the underlying cache.      |
| `invalidate(key)`                           |                                   **O(1)** | Exact key lookup                        | Tag/predicate forms can be higher; see below.                      |
| `invalidateTag(tag)`                        |                      **O(#keys with tag)** | Tag index cardinality                   | Tag invalidation is as expensive as the number of matching keys.   |
| `invalidate(predicateFn)`                   |                                   **O(N)** | Full scan                               | Any predicate invalidation needs to test keys.                     |
| `invalidateMany({ keys, tags, predicate })` | **O(keys + matches(tags) + N(predicate))** | Input size + internal invalidation      | Cooperative yields reduce jank, but total work still scales.       |
| `set(key, value)`                           |                       **O(N)** in practice | Structural signal rebuild               | Underlying reactive map rebuilds structural arrays on mutations.   |
| `mutate(key, updater)`                      |                       **O(N)** in practice | Same as `set` + optional remote/offline | Can add offline-queue overhead if enabled below.                   |
| `tag(keys, tags)`                           |                                **O(keys)** | Number of keys you pass                 | Writes back each key (TTL reset caveat) → triggers mutation costs. |
| `untag(keys)`                               |                                **O(keys)** | Number of keys you pass                 | Same as `tag()` but writes empty tags.                             |
| `snapshot()` / `dehydrate()`                |                                   **O(N)** | Number of entries serialized            | Potentially large JSON payload.                                    |
| `hydrate(payload)`                          |                                   **O(N)** | Number of entries restored              | Restore is **sliced** by the underlying cache to reduce blocking.  |

---

# **3. The Real Hot Paths (What Actually Runs on Each Call)**

Even when the underlying map is fast, `cache.js` adds **optional layers**. Knowing which layers you’re using is the key to predictable performance.

## **3.1 The baseline hot path**

When you call:

```js
import { get, set } from "./cache.js";

set("user:1", { id: 1, name: "Ada" });
const u = get("user:1");
```

The facade does:

* `ensureDefault()` (lazy singleton init once)
* delegates to underlying cache:

  * `c.set(key, value, meta)`
  * `c.get(key)`
* then runs **plugin hooks** (`_PLUGINS.forEach(...)`)
* may emit **bus events** (`emit("write", ...)`, `emit("mutate", ...)`, etc.)

### Performance implication

* **No plugins, no bus listeners** → minimal extra overhead
* **Many plugins/bus listeners** → call cost grows with listener count

> Tip: Treat plugins and bus listeners like “middleware”: keep them small and push expensive work into a microtask or idle callback.

---

## **3.2 The “observer tax” (selector subscriptions)**

The default cache is rebuilt with a `createCacheObserver(...)` instance (best-effort). This observer enables selector-based subscriptions:

```js
import { subscribe, get } from "./cache.js";

const stop = subscribe(
  (get) => {
    const a = get("a");
    const b = get("b");
    return (a || 0) + (b || 0);
  },
  (sum) => console.log("sum:", sum),
  { deps: ["a", "b"] }
);
```

### Why this can cost performance

Even if you never call `subscribe(selector...)`, the observer may still be installed and wrap underlying cache methods (implementation detail of `cache-observer.js`).

**That means each `get()` can emit “hit/miss” events and update internal per-key signals.**

> ✅ Confirmed: The observer queues low-priority events and coalesces duplicates to reduce thrash.
> ⚠️ Needs verification: Whether the observer is always successfully created depends on runtime environment and whether `createCacheObserver` throws (it’s wrapped in a try/catch).

### Best practice

* If you need **maximum raw throughput**, prefer an **independent cache instance** created with `createCache()` and avoid attaching observers unless you need selector subscriptions:

```js
import { createCache } from "./cache.js";

const c = createCache({ ttl: 30_000, maxSize: 2000 });
// Use c.get/c.set directly for “data plane” hot loops.
```

---

# **4. Cooperative Scheduling (How Bulk Ops Avoid UI Jank)**

`cache.js` uses a cooperative scheduler (`yieldOnce`) to break long loops into smaller slices.

## **4.1 What uses the scheduler**

* `invalidateMany(...)` yields after `maxOpsPerTick` operations
* `tag(...)` / `untag(...)` yield based on a **time budget** (`sliceMs`)
* The observer layer is configured with the scheduler too (so selector updates can be budgeted)

### Default scheduling policy (facade)

* mode: `"microtask"`
* sliceMs: `7`
* maxOpsPerTick: `1024`

---

## **4.2 Tuning bulk operations with `configureScheduler()`**

### **Scenario: invalidating 50,000 keys without freezing the UI**

```js
import { configureScheduler, invalidateMany } from "./cache.js";

// Prefer idle slices so the browser can paint between invalidation waves.
configureScheduler({
  mode: "idle",
  sliceMs: 8,
  maxOpsPerTick: 250,
});

await invalidateMany({ keys: Array.from({ length: 50_000 }, (_, i) => `row:${i}`) });
```

**What this does**

* Smaller `maxOpsPerTick` → yields more frequently
* `"idle"` mode → work is scheduled when the browser is less busy (when supported)

> Note: If `requestIdleCallback` is unavailable, the scheduler falls back to microtasks.

---

## **4.3 Two schedulers exist (don’t confuse them)**

`cache.js` has **two distinct scheduling concepts**:

1. **Facade scheduler** (`configureScheduler`)
   Controls cooperative slicing for:

   * `invalidateMany`
   * `tag` / `untag`
   * observer budget settings

2. **Underlying cache scheduler** (via policy → `createCache(...)` options)
   Set through:

   * `configureDefaultCache({ schedule: { mode, sliceMs } })`
   * `setPolicy({ lanes: { user, sliceMs } })`

**Rule of thumb:**

* If the slowdown is in *your bulk loop* → tune `configureScheduler()`
* If the slowdown is in *cache internals* (TTL sweep / hydration / background revalidate) → tune default policy schedule

---

# **5. Memory & Allocation Behavior (Where Performance Often Goes)**

## **5.1 Capacity vs bytes: what really matters**

* `maxSize` caps **entry count** (LRU eviction)
* `maxBytes` is a **soft memory budget** (approximate)

> ✅ Confirmed: `maxBytes` in the facade is coerced with bitwise operations when building internal options.
> Practical implication: keep `maxBytes` within **32-bit integer range** (under ~2GB) to avoid surprising coercion.

---

## **5.2 Mutation cost is not just “write to a Map”**

Although lookup and storage are Map-based, the underlying reactive map maintains **structural signals** (`keys()`, `values()`, `entries()`) and updates them on mutations.

That means repeated writes can allocate:

* arrays of keys
* arrays of values
* arrays of entries

### Optimization tactics

* Prefer **fewer writes**, and group changes when possible.
* Use **namespaces** to avoid collisions instead of storing mega objects as keys.
* Avoid calling `tag()` / `untag()` on very large key lists frequently (they rewrite values).

---

# **6. Key Design: A Huge Lever for Performance**

## **6.1 Avoid object keys in the facade (unless tiny)**

The `withNamespace()` facade uses `nsKey(ns, key)` which normalizes keys:

* primitives → `String(key)`
* objects/arrays → a stable stringify (sorted keys, recursive)

This is robust, but it can become expensive if you pass large objects as keys.

✅ Preferred:

```js
const key = `user:${id}`;
```

⚠️ Avoid in hot paths:

```js
const key = { type: "user", id, filters: hugeObject };
```

If you must use object identity, create a **pre-hashed** key string yourself.

---

## **6.2 Use namespaces for locality and bulk operations**

Namespacing reduces key collisions and makes invalidation patterns simpler (and faster to reason about).

```js
import { withNamespace } from "./cache.js";

const users = withNamespace("users");

users.set(1, { id: 1, name: "Ada" });
users.set(2, { id: 2, name: "Linus" });

// Invalidate one logical namespace quickly
users.invalidate((k) => true); // predicate wrapped to namespace prefix
```

> Tip: Namespaces also let you attach per-namespace policy via `users.setPolicy(...)`.

---

# **7. Plugins & Events: How to Keep Observability Cheap**

## **7.1 Plugin guidelines**

Plugins are called synchronously inside operations like `get`, `set`, `prefetch`, `invalidate`, etc.

Good plugin pattern (fast hook, defer heavy work):

```js
import { useCachePlugin } from "./cache.js";

useCachePlugin({
  name: "perf-lite",
  onRead({ key, hit }) {
    // Cheap counter only
    if (hit) window.__hits = (window.__hits || 0) + 1;
  },
  onError(err, ctx) {
    // Defer heavy formatting/IO
    queueMicrotask(() => console.warn("[cache error]", ctx, err));
  },
});
```

Avoid:

* JSON serializing large objects inside hooks
* writing to IndexedDB/localStorage in hooks
* heavy DOM work

---

## **7.2 Event bus guidelines**

The internal bus (`on/emit/off`) is synchronous and catches errors, but it does **not** time-slice.

If you attach a handler like:

```js
import { on } from "./cache.js";

on("write", ({ key }) => {
  // If this is expensive, you will pay for it on every write.
  console.log("write:", key);
});
```

…that handler executes in the write call stack.

Best practice:

```js
on("write", ({ key }) => {
  queueMicrotask(() => {
    // heavy instrumentation safely deferred
    console.log("write:", key);
  });
});
```

---

# **8. “Avoid This” List (Predictable Foot-Guns)**

1. **Repeatedly calling `setPolicy()` or `configureDefaultCache()` in a loop**
   These can rebuild the default cache (serializing + hydrating) which is inherently heavier than normal operations.

2. **Using large object keys** (especially for namespaced facades)
   Stable key normalization is robust, but not free.

3. **Using `invalidate(predicateFn)` frequently on large caches**
   Predicate invalidation scales with entry count.

4. **Calling `tag()` / `untag()` as a high-frequency operation**
   It rewrites entries and resets TTL (see earlier caveat).

5. **Setting a huge `maxSize` + enabling persistence**
   Persistence snapshots scale with entry count; large snapshots can become your bottleneck.

---

# **9. Practical Performance Presets**

## **9.1 UI-first preset (keep the main thread responsive)**

```js
import { configureDefaultCache, configureScheduler } from "./cache.js";

// Keep internal cache slices short; prefer background-friendly lanes.
configureDefaultCache({
  ttl: 30_000,
  swr: true,
  schedule: { mode: "microtask", sliceMs: 7 },
  maxSize: 1000,
  maxBytes: 2_000_000, // keep within 32-bit
  persist: false,
  broadcast: false,
});

// Make bulk ops yield in idle time.
configureScheduler({
  mode: "idle",
  sliceMs: 8,
  maxOpsPerTick: 250,
});
```

## **9.2 Throughput-first preset (data-heavy, fewer UI constraints)**

```js
import { configureDefaultCache, configureScheduler } from "./cache.js";

configureDefaultCache({
  ttl: 60_000,
  swr: 0,
  schedule: { mode: "microtask", sliceMs: 10 },
  maxSize: 2000,
  persist: false,
  broadcast: false,
});

configureScheduler({
  mode: "microtask",
  sliceMs: 10,
  maxOpsPerTick: 2000,
});
```

> Warning: Higher `maxOpsPerTick` increases the risk of long tasks during bulk invalidation.

---

# **10. Summary**

* **Reads** (`get`) are designed to be fast and predictable.
* **Writes** (`set`, `mutate`, tagging) can scale with cache size due to structural updates in the underlying reactive map.
* **Bulk ops** are cooperative and tunable via `configureScheduler`.
* **Observer + plugins + event bus** are powerful but should be treated as “paid features” — keep them light, or isolate heavy work off the hot path.
* **Key design matters**: strings win for both speed and debuggability.

---

Reply: **“Begin Chapter 9”** to continue.

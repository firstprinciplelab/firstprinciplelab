# **RawNode Reactive — cache.js Documentation**

## **CHAPTER 4 — Configuration, Policy, and Scheduler**

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter documents **how the cache is configured** at runtime, how **policy** is resolved and applied, and how the built-in **cooperative scheduler** prevents heavy operations from blocking the UI thread.

**You’ll learn:**

* The difference between **`createCache()`** (independent instances) and the **default singleton cache**
* How **`configureDefaultCache()`**, **`setPolicy()`**, and **`getPolicy()`** work
* What the **policy fields mean**, what defaults are, and which ones are actually applied
* How **`configureScheduler()`** affects *bulk operations* and *selector subscriptions* (observer lane)

---

# **1. Public API Export Map**

This file (`cache.js`) is the **public entrypoint** for the RawNode Reactive cache. It provides:

* A **default singleton cache** (lazy-created)
* A **factory** for independent caches
* Configuration helpers (policy + scheduling)
* Back-compat re-exports for storage/resource helpers
* Advanced low-level building blocks (observer bus, reactive map, offline queue)

The module’s intent is explicitly stated in its header: *thin wrappers over `createCache()`, default singleton + namespaces, and cooperative scheduling for bulk ops*.

---

## **1.1 Factories and the Default Singleton**

| Export            | Type     | Signature                                         | Purpose                                                               | Stable?  |
| ----------------- | -------- | ------------------------------------------------- | --------------------------------------------------------------------- | -------- |
| `createCache`     | function | `createCache(opts?: CacheOptions): CacheInstance` | Create a **new independent** cache instance (advanced use).           | ✅ Public |
| `getDefaultCache` | function | `getDefaultCache(): CacheInstance`                | Return the **lazy-created default cache singleton**.                  | ✅ Public |
| `createResource`  | const    | `createResource === resource`                     | Convenience alias for resource creation (delegated to `resource.js`). | ✅ Public |
| `resource`        | const    | `resource(fetcher, opts?): Resource`              | Resource constructor (delegated to `resource.js`).                    | ✅ Public |

The default cache is lazy-created: `getDefaultCache()` simply triggers a build on first use.

---

## **1.2 Default Cache Configuration and Policy**

| Export                  | Type     | Signature                                                           | Purpose                                                                                           | Stable?  |
| ----------------------- | -------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | -------- |
| `configureDefaultCache` | function | `configureDefaultCache(opts?: CacheOptions): void`                  | Convenience: maps common cache options into the module policy and (re)builds the default cache.   | ✅ Public |
| `setPolicy`             | function | `setPolicy(policy?: Partial<CachePolicy>, ns?: string\|null): void` | Merge policy into global or per-namespace policy store; rebuild default cache if already created. | ✅ Public |
| `getPolicy`             | function | `getPolicy(ns?: string\|null): CachePolicy`                         | Return effective policy (merged).                                                                 | ✅ Public |
| `configureScheduler`    | function | `configureScheduler(opts?: SchedulerOptions): void`                 | Tune cooperative scheduling for **bulk ops** and **selector subscriptions**.                      | ✅ Public |

These functions are defined as the primary “knobs” for default behavior.

---

# **2. The Default Cache Singleton Lifecycle**

Understanding the singleton’s lifecycle is critical because many configuration calls **rebuild** the default cache.

---

## **2.1 Lazy Initialization**

The default cache is not created at module load time. It is created the first time any default-cache operation is used (or you explicitly call `getDefaultCache()`):

* `ensureDefault()` returns `_defaultCache` if present.
* Otherwise it calls `rebuildDefaultCache()` and then returns `_defaultCache`.

This ensures **zero startup cost** unless you actually use the cache.

---

## **2.2 Rebuild Semantics**

A rebuild does four major things:

1. **Snapshot** the old cache (if present) using `serialize()`
2. **Dispose** any existing cross-tab adapter subscription
3. Create a new cache instance using `createCache(toCreateCacheOpts(resolvePolicy(null)))`
4. **Hydrate** the snapshot into the new cache (best-effort)
5. Re-create a **cache observer** for selector subscriptions (best-effort)
6. Optionally configure observer-level cross-tab signaling (if enabled globally)

All of this is implemented in `rebuildDefaultCache()`.

### **Practical implications**

* A rebuild preserves stored entries *best-effort* (via `serialize()` → `hydrate()`).
* A rebuild **does not preserve in-flight fetches** as “in-flight”; it only restores serialized state.
* Rebuild is triggered by several configuration APIs (documented below).

---

## **2.3 Fixed Persist Key for the Default Cache**

The default cache always uses the same `persistKey`:

* `persistKey: "rnr-cache:default"`

This is important because:

* It scopes built-in persistence (when enabled).
* It scopes built-in cross-tab broadcast (when enabled).
* You cannot rename it via the default-cache policy; you’d use `createCache()` for a different persistence namespace.

---

# **3. Policy System**

This module uses a **CachePolicy** object as the canonical configuration model, plus a per-namespace policy store.

---

## **3.1 CachePolicy Type and Defaults**

### **CachePolicy fields (declared)**

`CachePolicy` is documented in the source with these fields: TTL, SWR, dedupe window, retry, max size/bytes, persistence, cross-tab, optimistic mode, lanes, and focus/reconnect staleness toggles.

### **Default policy values**

The module initializes an effective global policy like this:

* `ttl: 0`, `swr: 0`, `dedupeMs: 200`
* `retry: { count: 0, baseMs: 250, jitter: true }`
* `maxSize: 1000`, `maxBytes: Infinity`
* `persist: false`, `crossTab: false`
* `optimistic: true`
* `lanes: { user: "microtask", bg: "idle", sliceMs: 7 }`
* `staleOnFocus: true`, `staleOnReconnect: true`

---

## **3.2 Global vs Per-Namespace Policies**

The module maintains:

* `_POLICY` (global)
* `_NS_POLICIES` (namespace → partial policy)

Namespace policies are stored via `setPolicy(policy, ns)` and retrieved via `getPolicy(ns)`.

### **Critical nuance: namespace policy is not applied to default-cache behavior**

At the facade level, the default-cache operations explicitly resolve policy with `ns = null` (global), for example:

* `prefetch()` always uses `resolvePolicy(null)`

Similarly, the default-cache instance is created using `resolvePolicy(null)` (global) during rebuild.

So:

* **Global policy controls the default cache behavior**
* **Namespace policy is currently bookkeeping** (retrievable via `getPolicy(ns)`), but it does not automatically change the TTL/SWR/dedupe of calls made through `withNamespace()` unless you manually pass per-call overrides.

You can still use namespace policy as:

* A configuration registry your app reads from
* A future-proof pattern if you later introduce per-namespace caches (via `createCache()`)

---

## **3.3 How Policy is Resolved**

Policy resolution merges in this order:

1. global base policy (`_POLICY`)
2. namespace policy (`_NS_POLICIES[ns]`, if `ns` is provided)
3. per-call override (if provided)

Additionally:

* If `swr === true`, it becomes `ttl / 2` (only if TTL > 0)
* If `lanes` is missing, a default lanes object is injected

---

## **3.4 Which Policy Fields Actually Affect the Default Cache**

The default cache is built from `toCreateCacheOpts(pol)`, which maps policy into `createCache()` options like this:

* `ttl`, `swr`, `dedupeInterval`
* `schedule.mode` from `pol.lanes.user`
* `schedule.sliceMs` from `pol.lanes.sliceMs`
* `persist` (boolean coercion)
* `broadcast` from `pol.crossTab`
* `maxSize`, `maxBytes`
* `evictOnInit: true`
* `offline.queue` from `pol.optimistic`
* plugins mapped into internal hook names

### **Applied vs not applied (default cache facade)**

| Policy Field       |                                      Meaning |         Default | Applied to default cache? | Notes                                                                          |        |   |                            |
| ------------------ | -------------------------------------------: | --------------: | :-----------------------: | ------------------------------------------------------------------------------ | ------ | - | -------------------------- |
| `ttl`              |                        Freshness window (ms) |             `0` |             ✅             | `0` means “no caching” at TTL level.                                           |        |   |                            |
| `swr`              | Stale-while-revalidate window (ms or `true`) |             `0` |             ✅             | `true` becomes `ttl/2`.                                                        |        |   |                            |
| `dedupeMs`         |                      In-flight dedupe window |           `200` |             ✅             | Mapped to `dedupeInterval`.                                                    |        |   |                            |
| `maxSize`          |                           Entry count budget |          `1000` |             ✅             | Coerced by `                                                                   | 0`and` |   | 1000`(so`0`becomes`1000`). |
| `maxBytes`         |                         Approx memory budget |      `Infinity` |             ✅             | Coerced to 32-bit int when finite (`                                           | 0`).   |   |                            |
| `persist`          |                  Enable built-in persistence |         `false` |       ✅ (as boolean)      | Object form is coerced to boolean; throttle config is not forwarded.           |        |   |                            |
| `crossTab`         |                    Enable built-in broadcast |         `false` |             ✅             | Also affects observer cross-tab (global only).                                 |        |   |                            |
| `optimistic`       |                Enable offline queue behavior |          `true` |             ✅             | Mapped to `offline.queue`.                                                     |        |   |                            |
| `lanes.user`       |            Scheduler mode for cache instance |   `"microtask"` |             ✅             | Mapped to `schedule.mode`.                                                     |        |   |                            |
| `lanes.sliceMs`    |                  Cache instance slice budget |             `7` |             ✅             | Mapped to `schedule.sliceMs`.                                                  |        |   |                            |
| `lanes.bg`         |                         Background lane hint |        `"idle"` |             ❌             | Not used in `toCreateCacheOpts`.                                               |        |   |                            |
| `retry`            |                          Retry configuration | `{count:0,...}` |             ❌             | Not used in `toCreateCacheOpts`.                                               |        |   |                            |
| `staleOnFocus`     |                      Refresh-on-focus toggle |          `true` |     ❌ (in this facade)    | Stored by `configureDefaultCache()`, but not forwarded in `toCreateCacheOpts`. |        |   |                            |
| `staleOnReconnect` |                  Refresh-on-reconnect toggle |          `true` |     ❌ (in this facade)    | Same caveat as above.                                                          |        |   |                            |

> **Important gotcha (32-bit coercion):** `maxSize` and `maxBytes` use bitwise coercion (`|0`) when mapped into create-cache options, which forces them into a 32-bit signed integer range when finite.

---

# **4. Configuring the Default Cache**

There are two primary ways to configure default-cache behavior:

1. **`configureDefaultCache(opts)`** — convenience mapping from `createCache()` options
2. **`setPolicy(policy, ns?)`** — direct policy merging

---

## **4.1 `configureDefaultCache(opts)`**

### **Signature**

```js
configureDefaultCache(opts = {})
```

### **What it does**

* Starts from current `_POLICY`
* Maps a subset of cache options directly into policy fields
* Stores the result into `_POLICY`
* Rebuilds the default cache **only if it already exists**

### **Mapped fields**

| `configureDefaultCache` option | Expected type                    | Policy field updated | Notes                                             |     |
| ------------------------------ | -------------------------------- | -------------------- | ------------------------------------------------- | --- |
| `ttl`                          | `number`                         | `ttl`                | Coerced to int: `opts.ttl                         | 0`. |
| `swr`                          | `number \| true \| false`        | `swr`                | `true` becomes `ttl/2`; `false` becomes `0`.      |     |
| `dedupeInterval`               | `number`                         | `dedupeMs`           | Coerced to int.                                   |     |
| `schedule.mode`                | `"microtask" \| "raf" \| "idle"` | `lanes.user`         | Applies to default-cache instance scheduling.     |     |
| `schedule.sliceMs`             | `number`                         | `lanes.sliceMs`      | Coerced to int; falls back to existing.           |     |
| `persist`                      | any                              | `persist`            | Stored as boolean (`!!opts.persist`).             |     |
| `broadcast`                    | any                              | `crossTab`           | Stored as boolean (`!!opts.broadcast`).           |     |
| `maxSize`                      | `number`                         | `maxSize`            | Coerced to int.                                   |     |
| `maxBytes`                     | `number \| Infinity`             | `maxBytes`           | Finite coerced to 32-bit int.                     |     |
| `offline.queue`                | `boolean`                        | `optimistic`         | Stored as boolean.                                |     |
| `staleOnFocus`                 | `boolean`                        | `staleOnFocus`       | Stored, but not forwarded by `toCreateCacheOpts`. |     |
| `staleOnReconnect`             | `boolean`                        | `staleOnReconnect`   | Stored, but not forwarded by `toCreateCacheOpts`. |     |

All mapping behavior is visible in the function body.

### **Example**

```js
import { configureDefaultCache } from "./cache.js";

// App-wide defaults for the singleton cache:
configureDefaultCache({
  ttl: 60_000,                // 1 minute
  swr: true,                  // swr = ttl/2
  dedupeInterval: 250,         // coalesce in-flight calls for 250ms
  schedule: { mode: "idle", sliceMs: 8 },
  persist: true,
  broadcast: true,
  maxSize: 2000,
});
```

---

## **4.2 `setPolicy(policy, ns)` and `getPolicy(ns)`**

### **Signatures**

```js
setPolicy(policy = {}, ns = null)
getPolicy(ns = null): CachePolicy
```

### **Behavior**

* If `ns` is provided, `setPolicy` merges into `_NS_POLICIES[ns]`
* Otherwise, merges into the global `_POLICY`
* If the default cache already exists, it rebuilds it

### **Example: global policy**

```js
import { setPolicy } from "./cache.js";

setPolicy({
  ttl: 30_000,
  dedupeMs: 150,
  crossTab: true,
});
```

### **Example: namespace policy (registry pattern)**

```js
import { setPolicy, getPolicy } from "./cache.js";

setPolicy({ ttl: 10_000, swr: 5_000 }, "users");

// You can read it back:
console.log(getPolicy("users"));
```

> **Reminder:** namespace policy is merged and returned by `getPolicy(ns)`, but default-cache operations resolve policy as `resolvePolicy(null)` (global). If you need per-namespace policy enforcement today, pass per-call overrides (for APIs that support it) or create a per-namespace cache instance with `createCache()`.

---

# **5. Cooperative Scheduler**

This module has a small cooperative scheduler used to avoid long blocking loops in:

* **Bulk operations** (e.g., tag/untag, invalidateMany)
* **Selector subscriptions** (cache observer scheduling lane)

---

## **5.1 Scheduler Defaults**

The scheduler state is:

```js
{ mode: "microtask", sliceMs: 7, maxOpsPerTick: 1024 }
```

This is defined as module state.

---

## **5.2 `configureScheduler({ mode, sliceMs, maxOpsPerTick })`**

### **Signature**

```js
configureScheduler({ mode, sliceMs, maxOpsPerTick } = {})
```

### **What it does**

* Validates and applies:

  * `mode` in `{ "microtask", "raf", "idle" }`
  * `sliceMs > 0`
  * `maxOpsPerTick > 0`
* Rebuilds the default cache if it exists **to keep observer scheduling in sync**

### **Example**

```js
import { configureScheduler } from "./cache.js";

// Prefer idle slices to reduce UI jank during heavy bulk operations:
configureScheduler({
  mode: "idle",
  sliceMs: 10,
  maxOpsPerTick: 500,
});
```

---

## **5.3 How Yielding Works**

The internal `yieldOnce()` uses the configured scheduling mode:

* `"raf"` uses `requestAnimationFrame` when available
* `"idle"` uses `requestIdleCallback` with a timeout derived from `sliceMs`
* otherwise falls back to a microtask (`Promise.resolve()`)

This means:

* On environments without `requestIdleCallback` / `requestAnimationFrame`, the scheduler gracefully degrades to microtasks.
* `sliceMs` impacts both how long a slice runs and the idle callback timeout (bounded between 4 and 50ms).

---

# **6. `createCache()` vs `getDefaultCache()`**

The module intentionally supports **two usage modes**:

---

## **6.1 Use the Default Cache Singleton when…**

* You want a single, app-wide cache
* You want global plugins and a single event bus
* You want configuration from `configureDefaultCache()` / `setPolicy()`

This is the “easy path” for most apps.

---

## **6.2 Use `createCache()` when…**

* You need **multiple isolated caches** (e.g., per feature area, per tab, per tenant)
* You need a **custom persistence key**
* You want different TTL/SWR/dedupe schedules per instance
* You want instance-specific plugins and error handling

`createCache()` is explicitly described as “advanced use” in the source.

### **Example: isolated cache instance**

```js
import { createCache } from "./cache.js";

const mediaCache = createCache({
  ttl: 5 * 60_000,
  swr: true,
  dedupeInterval: 200,
  persist: true,
  persistKey: "myapp:media",
  broadcast: true,
  schedule: { mode: "idle", sliceMs: 8 },
  maxSize: 5000,
});
```

> Tip: If you need “namespaces with real policy differences,” using multiple cache instances is the most reliable approach.

---

---

# 🎉 **CHAPTER 4 COMPLETE**

You now have a precise understanding of **how configuration flows** through `cache.js`, what **policy fields are real vs stored**, and how the **scheduler** prevents blocking.

**Reply: “Begin Chapter 5” to continue.**

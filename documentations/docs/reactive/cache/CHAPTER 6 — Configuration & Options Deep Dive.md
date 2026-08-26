# **RawNode Reactive — Rawnode Reactive Cache (`resources/assets/js/reactive/libs/cache.js`) Documentation**

## **CHAPTER 6 — Configuration & Options Deep Dive**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter is the definitive guide to configuring **Rawnode Reactive Cache** at the *facade level* (`cache.js`)—including:

* The **default cache singleton** (lazy-created)
* **Global policy** and (stored) **namespace policy**
* The **cooperative scheduler** used for bulk operations
* **Plugins** (instrumentation, DX hooks, custom side effects)
* **Persistence + SSR hydration helpers**
* **Cross-tab sync**, including an optional adapter layer

> Note
> `cache.js` is a *thin, high-level facade* over the underlying cache factory (`create-cache.js`) plus optional observer tooling (`cache-observer.js`).
> It adds global policy + convenience APIs, but it does **not** expose every underlying knob automatically.

---

# **2. Mental Model: Two Layers of Configuration**

There are two distinct configuration layers you must understand:

## **2.1 Layer A — `cache.js` Facade Policy (Global Module State)**

`cache.js` maintains a module-level policy object (and scheduler config). This policy is used to:

* Build/rebuild the **default cache singleton**
* Choose scheduling behavior for **bulk ops** like `invalidateMany()`, `tag()`, `untag()`
* Configure the optional **cache observer** used for selector subscriptions

✅ Confirmed behaviors:

* Policy changes can trigger a rebuild of the default cache **if it already exists**.
* If the default cache does not exist yet, policy changes are stored and will be applied on first creation.

## **2.2 Layer B — Underlying Cache Instance Options (`createCache()` from `create-cache.js`)**

The underlying cache factory supports a wider set of options (TTL/SWR/LRU/persistence/cross-tab/etc.).
`cache.js` forwards **some** policy to that factory when building the default cache.

✅ Confirmed behavior:

* `cache.js` forwards a subset of values (TTL/SWR/dedupe/schedule/persist/broadcast/maxSize/maxBytes/offline.queue/plugins).
* Some facade-level knobs are currently **stored but not forwarded** (details below).

---

# **3. Default Global Policy (What You Start With)**

`cache.js` has an internal global policy with these defaults:

* `ttl: 0` (no caching unless you configure it)
* `swr: 0` (stale-while-revalidate disabled unless configured)
* `dedupeMs: 200`
* `retry: { count: 0, baseMs: 250, jitter: true }`
* `maxSize: 1000`
* `maxBytes: Infinity`
* `persist: false`
* `crossTab: false`
* `optimistic: true`
* `lanes: { user: "microtask", bg: "idle", sliceMs: 7 }`
* `staleOnFocus: true`
* `staleOnReconnect: true`

> Warning
> Some defaults are *policy defaults*, not necessarily what the underlying cache ends up using if the value is **not forwarded**.
> This is particularly important for `staleOnFocus` / `staleOnReconnect` (see §5.6).

---

# **4. `configureDefaultCache(opts)`**

`configureDefaultCache()` is the “ergonomic” config function for most apps.
It accepts an options object shaped like the underlying cache factory (not exactly like `CachePolicy`).

### **4.1 Signature**

```js
configureDefaultCache(opts?: {
  ttl?: number
  swr?: number | true | false
  dedupeInterval?: number
  schedule?: { mode?: "microtask" | "raf" | "idle", sliceMs?: number }
  persist?: boolean
  broadcast?: boolean
  maxSize?: number
  maxBytes?: number
  offline?: { queue?: boolean }
  staleOnFocus?: boolean
  staleOnReconnect?: boolean
})
```

### **4.2 What It Does**

✅ Confirmed:

* Updates the facade’s global policy.
* If the default cache has already been created, it **rebuilds** it immediately.
* If not created yet, it only updates stored settings (applied later on first use).

### **4.3 Options Table**

| Option             | Type                             |       Default | Meaning                                                | Notes                                                          |             |   |                         |
| ------------------ | -------------------------------- | ------------: | ------------------------------------------------------ | -------------------------------------------------------------- | ----------- | - | ----------------------- |
| `ttl`              | `number`                         |           `0` | Default time-to-live in ms                             | `0` means “don’t cache by TTL”                                 |             |   |                         |
| `swr`              | `number \| true \| false`        |           `0` | Stale-while-revalidate window                          | `true` maps to `ttl/2` **at config time**                      |             |   |                         |
| `dedupeInterval`   | `number`                         |         `200` | In-flight coalescing window (ms)                       | Stored into policy as `dedupeMs`                               |             |   |                         |
| `schedule.mode`    | `"microtask" \| "raf" \| "idle"` | `"microtask"` | Default cache scheduling mode                          | Forwarded to underlying cache                                  |             |   |                         |
| `schedule.sliceMs` | `number`                         |           `7` | Slice budget                                           | Forwarded to underlying cache                                  |             |   |                         |
| `persist`          | `boolean`                        |       `false` | Enable underlying persistence layer                    | Uses underlying cache persistence (ReactiveMap persistence)    |             |   |                         |
| `broadcast`        | `boolean`                        |       `false` | Enable underlying cross-tab write propagation          | Stored into policy as `crossTab`                               |             |   |                         |
| `maxSize`          | `number`                         |        `1000` | LRU capacity                                           | ⚠️ Passing `0` becomes `1000` due to `                         | 0           |   | 1000` coercion patterns |
| `maxBytes`         | `number`                         |    `Infinity` | Soft memory cap (approx)                               | ⚠️ Finite values are coerced using `                           | 0` (32-bit) |   |                         |
| `offline.queue`    | `boolean`                        |       depends | Controls offline queue support for optimistic mutation | Mapped into policy as `optimistic`                             |             |   |                         |
| `staleOnFocus`     | `boolean`                        |        `true` | Revalidate on focus/visibility                         | ⚠️ Currently stored but not forwarded by the facade build step |             |   |                         |
| `staleOnReconnect` | `boolean`                        |        `true` | Revalidate on `online` event                           | ⚠️ Currently stored but not forwarded by the facade build step |             |   |                         |

---

## **4.4 `swr: true` Computation**

If you set:

```js
configureDefaultCache({ ttl: 60_000, swr: true })
```

✅ Confirmed:

* `swr` is computed as `ttl / 2` (bitshift right by 1 in code; effectively `Math.floor(ttl / 2)`).

If `ttl <= 0`, `swr` becomes `0`.

---

## **4.5 Rebuild Semantics & Snapshot Carry-Over**

When configuration triggers a rebuild:

✅ Confirmed:

* The previous default cache is serialized (if it supports `serialize()`).
* The new cache is created.
* The snapshot is hydrated into the new cache (best-effort; errors swallowed).
* `plugin.onHydrate({ size })` is called if present.

> Tip
> This rebuild behavior is intentionally “hot” so you can tweak policy without fully losing cache state (in most cases).

---

# **5. `setPolicy(policy, ns?)` and `getPolicy(ns?)`**

`setPolicy()` is the lower-level policy API. It accepts the facade’s `CachePolicy` shape.

### **5.1 Signature**

```js
setPolicy(policy?: CachePolicy, ns?: string | null): void
getPolicy(ns?: string | null): CachePolicy
```

* If `ns` is provided: the policy is merged into a stored namespace policy bucket.
* If `ns` is not provided: the policy is merged into global policy.

✅ Confirmed:

* If the default cache exists, `setPolicy()` rebuilds it immediately.

---

## **5.2 Policy Merge Precedence**

Internally, the effective policy is resolved like this:

```
effective = {
  ...GLOBAL_POLICY,
  ...NAMESPACE_POLICY[ns],
  ...override   // (only used by internal resolver; facade ops rarely pass overrides)
}
```

✅ Confirmed: `swr: true` becomes `ttl/2` during policy resolution.

> Warning
> Although `cache.js` stores namespace policies, **the default facade operations (get/set/prefetch/...) do not currently consult namespace policy automatically**.
> Namespace policies are primarily visible via `getPolicy(ns)` and are future-facing unless you manually apply policy values per call (see §7.4).

---

## **5.3 `CachePolicy` Options Table**

| Option             | Type                             |        Default | Meaning                                    | Status                                                  |
| ------------------ | -------------------------------- | -------------: | ------------------------------------------ | ------------------------------------------------------- |
| `ttl`              | `number`                         |            `0` | Default TTL (ms)                           | ✅ Used for default cache construction                   |
| `swr`              | `number \| true`                 |            `0` | SWR window (ms) or `true → ttl/2`          | ✅ Used for default cache construction                   |
| `dedupeMs`         | `number`                         |          `200` | In-flight dedupe window                    | ✅ Used for default cache construction                   |
| `retry`            | `{count, baseMs, jitter}`        | `{0,250,true}` | Retry policy placeholder                   | ⚠️ Stored but not used by the facade build              |
| `maxSize`          | `number`                         |         `1000` | LRU entry cap                              | ✅ Used (but see caveat on `0`)                          |
| `maxBytes`         | `number`                         |     `Infinity` | Soft memory budget                         | ✅ Used (finite values coerced to 32-bit int)            |
| `persist`          | `boolean \| { throttleMs? }`     |        `false` | Enable persistence                         | ✅ Boolean used; object form ignored                     |
| `crossTab`         | `boolean`                        |        `false` | Broadcast writes/invalidations across tabs | ✅ Used (`broadcast`)                                    |
| `optimistic`       | `boolean`                        |         `true` | Enable offline queue support for mutation  | ✅ Used (`offline.queue`)                                |
| `lanes.user`       | `"microtask" \| "raf" \| "idle"` |  `"microtask"` | Default cache schedule mode                | ✅ Used                                                  |
| `lanes.bg`         | `"raf" \| "idle"`                |       `"idle"` | Background lane hint                       | ⚠️ Stored but not used by this facade                   |
| `lanes.sliceMs`    | `number`                         |            `7` | Schedule slice budget                      | ✅ Used                                                  |
| `staleOnFocus`     | `boolean`                        |         `true` | Revalidate on focus                        | ⚠️ Stored but not forwarded when building default cache |
| `staleOnReconnect` | `boolean`                        |         `true` | Revalidate on online                       | ⚠️ Stored but not forwarded when building default cache |

---

## **5.4 `dedupeMs` vs `dedupeInterval` Naming**

This module uses two naming conventions:

* Facade policy uses: `dedupeMs`
* Underlying cache factory option uses: `dedupeInterval`

✅ Confirmed:

* `configureDefaultCache({ dedupeInterval })` writes to `dedupeMs`.
* `setPolicy({ dedupeMs })` is the direct policy route.

> Tip
> Prefer `configureDefaultCache()` for app-level config; use `setPolicy()` for advanced policy management.

---

## **5.5 `maxBytes` Coercion Caveat**

Both the facade and the underlying cache use bitwise coercion (`| 0`) for finite numeric inputs.

✅ Confirmed implication:

* Any finite value is truncated to a signed 32-bit integer.
* Very large numbers may overflow (becoming negative) and behave unexpectedly.

> Best practice
> If you want “no memory cap”, use `Infinity` (default), not a huge integer.

---

## **5.6 `staleOnFocus` / `staleOnReconnect` Caveat**

Although these flags exist in `cache.js` policy and in the underlying cache factory, the facade’s default-cache builder currently does **not** forward them.

✅ Confirmed behavior:

* Default cache will use the underlying defaults (which are `true`) unless you create your own cache instance via `createCache()` and pass explicit values.

If you need to disable those triggers, do this:

```js
import { createCache } from "./cache.js";

// Independent cache instance (not the singleton)
const cache = createCache({
  ttl: 60_000,
  staleOnFocus: false,
  staleOnReconnect: false,
});
```

---

# **6. `configureScheduler({ mode, sliceMs, maxOpsPerTick })`**

This configures the **facade’s cooperative scheduler**, not the underlying cache’s internal scheduler.

This affects:

* `invalidateMany()` chunking/yielding
* `tag()` / `untag()` time-slicing
* The observer created for selector subscriptions (kept “in sync” by rebuilding)

### **6.1 Signature**

```js
configureScheduler(opts?: {
  mode?: "microtask" | "raf" | "idle"
  sliceMs?: number
  maxOpsPerTick?: number
}): void
```

### **6.2 Options Table**

| Option          | Type                             |       Default | Meaning                                                           |
| --------------- | -------------------------------- | ------------: | ----------------------------------------------------------------- |
| `mode`          | `"microtask" \| "raf" \| "idle"` | `"microtask"` | Yield mode between chunks                                         |
| `sliceMs`       | `number`                         |           `7` | Time budget for `tag()` / `untag()` loops and idle timeout tuning |
| `maxOpsPerTick` | `number`                         |        `1024` | Max invalidate operations before yielding in `invalidateMany()`   |

✅ Confirmed:

* Changing scheduler settings rebuilds the default cache **if it already exists** so the observer uses the same lane/budget.

### **6.3 Example: Make Bulk Invalidations UI-Friendly**

```js
import { configureScheduler, invalidateMany } from "./cache.js";

// Yield during big operations so the UI stays responsive
configureScheduler({ mode: "idle", sliceMs: 10, maxOpsPerTick: 250 });

await invalidateMany({
  keys: Array.from({ length: 5000 }, (_, i) => `user:${i}`),
});
```

---

# **7. Namespaces: `withNamespace(ns)`**

Namespaces in `cache.js` are **key-prefix facades** over the same default cache singleton.

### **7.1 Signature**

```js
const api = withNamespace(ns: string)
```

It returns an API containing:

* `prefetch`, `get`, `set`, `mutate`, `invalidate`, `subscribe`
* `tag`, `untag`, `invalidateTag`
* `setPolicy`, `getPolicy`

✅ Confirmed:

* Namespaced keys are stored as `"${ns}::${normalizedKey}"`.

---

## **7.2 Key Normalization Rules**

Keys are normalized into stable strings:

* Primitive (`string | number | boolean`) → `String(key)`
* Objects/arrays → a small stable stringify that:

  * sorts object keys
  * serializes arrays recursively

> Warning
> The facade’s stable stringify is **minimal** and **does not handle cycles**.
> Do not use cyclic objects as cache keys.

---

## **7.3 Example: Separate “User” and “Feed” Keys**

```js
import { withNamespace } from "./cache.js";

const userCache = withNamespace("user");
const feedCache = withNamespace("feed");

userCache.set(42, { id: 42, name: "Ada" });
feedCache.set("home", { items: [1, 2, 3] });

console.log(userCache.get(42));     // { id: 42, name: "Ada" }
console.log(feedCache.get("home")); // { items: [1,2,3] }
```

---

## **7.4 Namespace Policy Reality Check**

`withNamespace(ns)` exposes `setPolicy()` and `getPolicy()` helpers, but:

✅ Confirmed:

* The returned facade methods (`get`, `set`, `prefetch`, etc.) do **not automatically apply namespace policy** when deciding TTL/SWR/etc.
* Only the key prefix is guaranteed.

If you want a namespace to have different TTL, you must apply it manually per call:

```js
import { withNamespace, getPolicy } from "./cache.js";

const posts = withNamespace("posts");

// Store a namespace policy (useful for central config + introspection)
posts.setPolicy({ ttl: 30_000 });

// Manually apply it where it matters (example: prefetch TTL)
const pol = getPolicy("posts");

await posts.prefetch("frontpage", () => fetch("/api/posts").then(r => r.json()), {
  ttl: pol.ttl,
});
```

> Tip
> If you truly need independent policy enforcement per domain, create **independent cache instances** with `createCache()` rather than relying on namespace policy.

---

# **8. Plugins: `useCachePlugin(plugin)`**

Plugins are registered **only for the default cache singleton**.

### **8.1 Signature**

```js
useCachePlugin(plugin: object): () => void
```

✅ Confirmed:

* Adding/removing a plugin rebuilds the default cache (if it exists) so hooks can bind to the underlying cache instance.

---

## **8.2 Supported Plugin Hooks (Facade-Level Contract)**

Plugins may implement these hooks:

* `onInit(ctx)`
* `onRead(ctx)`
* `onWrite(ctx)`
* `onFetchStart(ctx)`
* `onFetchEnd(ctx)`
* `onInvalidate(ctx)`
* `onPersist(ctx)`
* `onHydrate(ctx)`
* `onSync(ctx)`
* `onError(error, ctx)`

> Note
> `cache.js` maps these hooks into the underlying cache plugin hook names (best-effort).
> For example: `onRead` is used for both “hit” and “miss” paths.

---

## **8.3 Example: Lightweight Instrumentation Plugin**

```js
import { useCachePlugin, get, set, invalidate } from "./cache.js";

const dispose = useCachePlugin({
  onRead({ key, hit }) {
    console.log("[cache] read", { key, hit });
  },
  onWrite({ key }) {
    console.log("[cache] write", key);
  },
  onInvalidate({ matcher, count }) {
    console.log("[cache] invalidate", { matcher, count });
  },
  onError(err, ctx) {
    console.warn("[cache] error", ctx, err);
  },
});

set("a", 1);
get("a");
invalidate("a");

// later
dispose();
```

---

# **9. Persistence: `registerPersistenceAdapter()` + `snapshot()` / `hydrate()`**

There are **two** persistence stories:

1. **Underlying persistence** (configured via `persist: true` in the cache factory)
2. **Facade adapter persistence** (only used by `snapshot()` / `hydrate()` helpers)

This section is about (2).

---

## **9.1 Adapter Interface**

```ts
type PersistenceAdapter = {
  save(key: string, snap: any): Promise<void> | void
  load(key: string): Promise<any> | any
}
```

Register it:

```js
registerPersistenceAdapter(adapter)
```

✅ Confirmed:

* `snapshot({ persistKey })` will call `adapter.save(persistKey, snap)` best-effort.
* `hydrate(null, { persistKey })` will attempt `adapter.load(persistKey)` if no payload is passed.

---

## **9.2 Example: Use the Legacy IDB Driver as an Adapter**

```js
import {
  registerPersistenceAdapter,
  snapshot,
  hydrate,
} from "./cache.js";

import { createIDBDriver } from "./storage.js";

// Create driver (will fall back to in-memory map if IDB is unavailable)
const idb = createIDBDriver({ dbName: "rnr-cache", storeName: "reactiveMap" });

registerPersistenceAdapter({
  save: (key, snap) => idb.save(key, snap),
  load: (key) => idb.load(key),
});

// Save snapshot
snapshot({ persistKey: "app:cache:snap" });

// Restore snapshot later
await hydrate(null, { persistKey: "app:cache:snap" });
```

> Tip
> The adapter is intentionally generic. You can back it with IndexedDB, localStorage, filesystem (Node), or a server bridge—whatever your environment allows.

---

# **10. Cross-Tab Sync: Built-In vs Adapter Layer**

There are **three** cross-tab mechanisms you might encounter:

1. **Underlying cache broadcast** (policy `crossTab` / option `broadcast`)
   Propagates writes/clears via underlying infrastructure (BroadcastChannel / localStorage events via ReactiveMap).

2. **Observer cross-tab support** (created internally when default cache is built and cross-tab is enabled)
   Helps selector subscriptions stay consistent across tabs.

3. **Facade cross-tab adapter** (`registerCrossTabAdapter`)
   Used by `invalidate()` / `invalidateMany()` to publish invalidation messages, and to subscribe to remote invalidations.

---

## **10.1 CrossTab Adapter Interface**

```ts
type CrossTabAdapter = {
  publish(m: any): void
  subscribe(fn: (m: any) => void): () => void
}
```

Register it:

```js
registerCrossTabAdapter(adapter)
```

✅ Confirmed:

* `invalidate()` publishes `{ kind: "invalidate", matcher }` via adapter if present.
* The adapter subscriber can trigger local invalidations (messages from self are ignored).

---

## **10.2 Example: Simple BroadcastChannel Adapter for Invalidations**

```js
import { registerCrossTabAdapter, invalidate } from "./cache.js";

const bc = new BroadcastChannel("my-cache-bus");

registerCrossTabAdapter({
  publish(msg) {
    bc.postMessage(msg);
  },
  subscribe(fn) {
    const handler = (e) => fn(e.data);
    bc.addEventListener("message", handler);
    return () => bc.removeEventListener("message", handler);
  },
});

// Now invalidations will propagate
invalidate("user::*");
```

> Warning
> This adapter layer is for **invalidations/revalidation nudges**.
> It does not automatically replicate full cache values unless you also enable underlying broadcast persistence and/or write propagation.

---

# **11. Recommended Configuration Presets**

These presets are written to match what `cache.js` actually forwards and controls.

## **11.1 Minimal In-Memory (Default-ish)**

```js
import { configureDefaultCache } from "./cache.js";

configureDefaultCache({
  ttl: 0,
  swr: false,
  persist: false,
  broadcast: false,
  maxSize: 1000,
});
```

Use when:

* You only need memoization-like behavior
* You don’t want background refresh or persistence

---

## **11.2 Production “Fast & Fresh” (TTL + SWR + Cross-Tab Writes)**

```js
import { configureDefaultCache } from "./cache.js";

configureDefaultCache({
  ttl: 60_000,
  swr: true,          // ttl/2
  persist: true,      // underlying persistence layer
  broadcast: true,    // underlying cross-tab write propagation
  dedupeInterval: 250,
  maxSize: 2000,
});
```

Use when:

* You want fewer network calls
* You want stale-but-fast reads with background revalidation
* You want multiple tabs to stay in sync

---

## **11.3 Bulk-Heavy Apps (Tune Facade Scheduler Too)**

```js
import { configureScheduler } from "./cache.js";

configureScheduler({
  mode: "idle",
  sliceMs: 10,
  maxOpsPerTick: 250,
});
```

Use when:

* You call `invalidateMany()` a lot
* You tag/untag many keys (large lists)
* You want to reduce main-thread spikes

---

# **12. Chapter Summary**

In `cache.js`, configuration is divided into:

* **Default-cache construction policy** (`configureDefaultCache`, `setPolicy`, `getPolicy`)
* **Facade cooperative scheduling** (`configureScheduler`)
* **Key-space organization** (`withNamespace`)
* **Extensibility hooks** (`useCachePlugin`, `on/off/emit`)
* **SSR/persistence glue** (`registerPersistenceAdapter`, `snapshot`, `hydrate`)
* **Cross-tab invalidation glue** (`registerCrossTabAdapter`)

The biggest practical rules:

* Configure **before** the default cache is first used to avoid rebuild churn.
* Use `configureScheduler()` if you do bulk ops and care about UI responsiveness.
* Treat namespaces primarily as **key prefixes** (policy-per-namespace is not auto-applied by facade ops).
* Use adapters when you need custom persistence or cross-tab invalidation routing.

---

Reply: “Begin Chapter 7” to continue.

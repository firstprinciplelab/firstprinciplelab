# **RawNode Reactive — `create-cache.js` Documentation**

## **CHAPTER 6 — Configuration & Options Deep Dive**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. What This Chapter Covers**

This chapter is the definitive guide to **every configuration option** accepted by:

```js
import createCache from "./create-cache.js";

const cache = createCache(/* CacheOptions */);
```

You’ll learn:

* How `createCache(opts)` **normalizes defaults** (including legacy option aliases)
* How **freshness** works (`ttl`, `swr`, focus/reconnect invalidation)
* How **identity** works (`hash` vs `keyEq`) and why it matters
* How **non-blocking scheduling** is controlled (`schedule.mode`, `schedule.sliceMs`)
* How **persistence** and **cross-tab** behavior is wired (`persist`, `persistKey`, `broadcast`)
* What “offline-safe optimistic mutation” actually does **in the current code**
* How to use the **plugin hooks** safely (and what they can/can’t do)

> Note
> `createCache()` reads options **once at construction time**. The returned API exposes `cache.policy.value` as a signal for “live views”, but the cache does not rebind internal behavior from that signal.

---

# **2. Option Normalization Rules**

`createCache(opts)` applies a normalization pass before building the internal policy.

## **2.1 Legacy options are supported (backwards compatibility)**

These legacy keys are mapped:

| Legacy option  | New option      | Behavior                                                                     |
| -------------- | --------------- | ---------------------------------------------------------------------------- |
| `max`          | `maxSize`       | If `max` is provided and `maxSize` is not, `maxSize = max`                   |
| `persistent`   | `persist`       | If `persistent` is provided and `persist` is not, `persist = persistent`     |
| `namespace`    | `persistKey`    | If `namespace` is provided and `persistKey` is not, `persistKey = namespace` |
| `scheduleMode` | `schedule.mode` | If `scheduleMode` provided and `schedule.mode` missing, it is injected       |

✅ Confirmed: these mappings happen unconditionally during `createCache()` initialization.

---

## **2.2 Numeric options are coerced to 32-bit integers**

Several options use `x | 0` coercion:

* `ttl`, `swr`, `dedupeInterval`
* `maxSize`
* `schedule.sliceMs` (then clamped)

**Implications (important):**

* Floats are truncated (`12.9 → 12`)
* Very large numbers may overflow 32-bit signed range
* `0` is often treated as “use default” because of `|| default`

> Warning
> `maxSize: 0` does **not** mean “disable capacity”. Because the code uses `(_opts.maxSize | 0 || 1000)`, passing `0` results in the default `1000`.
> If you want “no capacity eviction” behavior, a **non-positive** value like `-1` will flow through and becomes `capacity <= 0` inside `ReactiveMap` (which disables LRU eviction there).

---

# **3. `CacheOptions` Reference Table**

This is the complete options surface supported by `createCache(opts)`.

| Option             | Type                             |                 Default | Meaning                                                                                | Notes / Status                                                                        |
| ------------------ | -------------------------------- | ----------------------: | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `keyEq`            | `(a:any,b:any)=>boolean`         |          `defaultKeyEq` | Equality used for matching keys in **resource meta sync** and **subscribe()** patterns | ✅ Confirmed. Does **not** affect internal storage identity (hash does).               |
| `hash`             | `(key:any)=>string`              |           `defaultHash` | Converts keys into a deterministic string identity                                     | ✅ Confirmed. This is the **true identity** for storage.                               |
| `ttl`              | `number`                         |                     `0` | Time-to-live in ms                                                                     | ✅ Confirmed. `0` means “no TTL”.                                                      |
| `swr`              | `number`                         |                     `0` | Stale-while-revalidate window in ms                                                    | ✅ Confirmed. Most useful when `ttl > 0`.                                              |
| `staleOnFocus`     | `boolean`                        |                  `true` | On focus/visibility, invalidate all keys to encourage refresh                          | ✅ Confirmed. Can evict when `ttl=0` (see §4.3).                                       |
| `staleOnReconnect` | `boolean`                        |                  `true` | On `online`, invalidate all keys                                                       | ✅ Confirmed. Same caveat as focus.                                                    |
| `dedupeInterval`   | `number`                         |                   `200` | Time window (ms) to dedupe `prefetch()` calls per key                                  | ✅ Confirmed. Only affects `prefetch()`.                                               |
| `schedule.mode`    | `'microtask' \| 'raf' \| 'idle'` |           `'microtask'` | How internal sweeping / restore is time-sliced                                         | ✅ Confirmed. Used by internal `ReactiveMap` scheduler (and offline queue if enabled). |
| `schedule.sliceMs` | `number`                         |      `7` (clamped 3–50) | Slice budget (ms) for cooperative work                                                 | ✅ Confirmed. Clamped.                                                                 |
| `persist`          | `boolean`                        |                 `false` | Enable persistence of entries                                                          | ✅ Confirmed (best-effort). Delegated to `ReactiveMap`.                                |
| `persistKey`       | `string`                         |           `'rnr-cache'` | Namespace key used for persistence (and sometimes cross-tab channel naming)            | ✅ Confirmed.                                                                          |
| `broadcast`        | `boolean`                        |                 `false` | Enable cross-tab sync                                                                  | ✅ Confirmed. Uses `BroadcastChannel` when available via `ReactiveMap`.                |
| `maxSize`          | `number`                         |                  `1000` | LRU capacity (max entries)                                                             | ✅ Confirmed. Enforced by underlying `ReactiveMap`.                                    |
| `maxBytes`         | `number`                         |              `Infinity` | “Soft” memory budget (estimated)                                                       | 🧪 Best-effort. Byte estimation is approximate (see §4.6).                            |
| `evictOnInit`      | `boolean`                        |                  `true` | Prune expired entries on boot                                                          | ✅ Confirmed. Runs `clear("expired")` immediately after construction.                  |
| `offline.queue`    | `boolean`                        |                 `false` | Enable offline queue integration for `mutate()`                                        | 🧪 Present but limited (see §4.8).                                                    |
| `offline.retry`    | `{ backoff?, baseMs?, maxMs? }`  |                    `{}` | Retry tuning for offline mode                                                          | ⚠️ Only `baseMs` is read by `create-cache.js` currently.                              |
| `plugins`          | `CachePlugin[]`                  |                    `[]` | Lifecycle hooks (hit/miss/fetch/set/evict/error…)                                      | ✅ Confirmed. Hooks never throw outward.                                               |
| `onError`          | `(err:any, ctx:any)=>void`       | `console.error` wrapper | Error sink for internal errors                                                         | ✅ Confirmed. Receives partial context.                                                |

---

# **4. Deep Dive by Category**

## **4.1 Key Identity: `hash` is the real key (not `keyEq`)**

### **How keys are actually stored**

Internally, `createCache()` delegates storage to `createReactiveMap()`, which stores values by:

* `h = hash(key)` → used as the internal map key
* no collision resolution is performed at the `ReactiveMap` layer

✅ Confirmed: the identity of an entry is effectively the string returned by `hash(key)`.

### **What `keyEq` is used for**

`keyEq` is used only in places like:

* matching events to a `resource()` key (to sync `refreshedAt`, `expiresAt`)
* matching keys in `cache.subscribe(pattern, cb)` when pattern is not a string glob or predicate

✅ Confirmed: `keyEq` does not change which record is returned by `get()`—that depends on `hash()`.

---

### **Default behavior (important semantics)**

The default `hash` uses:

* tagged primitives (`s:`, `n:`, `b:`, etc.)
* arrays/objects via a stable, deterministic stringify that:

  * sorts object keys
  * preserves array order
  * tolerates cycles (`{"$ref":...}`)

✅ Confirmed: objects/arrays become **value-ish keys** by default.

That means:

```js
const a = { id: 1, role: "admin" };
const b = { role: "admin", id: 1 }; // different object, same structure

// With defaultHash, these hashes match.
// So get(b) can return the value set under set(a).
```

> Warning
> Because storage identity is hash-based, if your `hash()` maps two distinct keys to the same string, they will overwrite each other. Use a strong hash for complex keys.

---

### **Recommended pattern: make `keyEq` consistent with `hash`**

If you frequently use object keys and also rely on `subscribe()` / `resource()` event matching, consider:

```js
const cache = createCache({
  hash: (k) => /* your deterministic key */,
  keyEq: (a, b) => /* compare using the same identity rule */,
});

// Common approach:
keyEq: (a, b) => hash(a) === hash(b)
```

✅ Confirmed: this aligns the “event matching” layer with the “storage identity” layer.

---

## **4.2 Freshness: `ttl` + `swr` + invalidation triggers**

### **`ttl` (time-to-live)**

* `ttl: 0` means entries do not expire on time
* `ttl > 0` means entries will expire after `ttl` ms
* per-entry TTL can be overridden by passing `{ ttl }` to `cache.set(key, value, metaOpt)`

✅ Confirmed.

### **`swr` (stale-while-revalidate window)**

When `ttl > 0` and `swr > 0`, the cache can:

* serve stale data after TTL expires
* trigger background revalidation if a fetcher is bound (via `prefetch(fetcher)` or `resource(fetcher, { key })`)

✅ Confirmed at the delegation layer (handled by `ReactiveMap`).

> Tip
> In practice, `swr` only has meaningful effect if you also have a fetcher bound for that key (via `prefetch()` with a fetcher or `resource()`).

---

## **4.3 `staleOnFocus` / `staleOnReconnect` can evict data when `ttl=0`**

When enabled, these options register listeners that call:

```js
rx.invalidate(() => true);
```

✅ Confirmed: this invalidates **all keys**.

**Important consequence:**
Invalidation forces expiry timestamps inside the underlying map. If your cache is configured with `ttl: 0`, invalidation can behave like “expire on next access,” which may cause entries to disappear rather than revalidate.

> Warning
> If you want “forever cache” semantics (`ttl: 0`), consider disabling these:
>
> * `staleOnFocus: false`
> * `staleOnReconnect: false`
>
> Or set a real `ttl` and use `swr` to keep the UI stable.

---

## **4.4 Prefetch dedupe: `dedupeInterval`**

`dedupeInterval` only applies to:

* `cache.prefetch(key, fetcher, opts)`

Behavior:

* If `prefetch()` is called repeatedly for the same `hash(key)` inside the window, it returns the same in-flight Promise.
* Default window is `200ms`.

✅ Confirmed.

Example:

```js
const cache = createCache({ dedupeInterval: 500 });

const fetchUser = () => fetch("/api/user").then(r => r.json());

// These will dedupe if called within 500ms
cache.prefetch("user", fetchUser);
cache.prefetch("user", fetchUser);
```

---

## **4.5 Scheduling: `schedule.mode` + `schedule.sliceMs`**

These options shape how **non-blocking work** is done in the delegated systems:

* `ReactiveMap` sweeps TTL/SWR state in time slices
* `ReactiveMap` hydrates from persistence in slices (`fromJSON(..., { sliced:true })`)
* Optional offline queue (if enabled) also uses the same mode/budget

✅ Confirmed.

### **Modes**

| Mode        | Intent                                               | When to use                          |
| ----------- | ---------------------------------------------------- | ------------------------------------ |
| `microtask` | Fastest perceived updates; may run more aggressively | Small caches, data-heavy apps, tests |
| `raf`       | Align slicing with animation frames                  | UI-heavy pages                       |
| `idle`      | Prefer idle time (when available)                    | Background caches, minimal UI impact |

### **Slice budget**

`sliceMs` is clamped to `[3..50]`, default `7`.

✅ Confirmed.

> Tip
> If you render large lists and also hydrate caches at startup, `raf` or `idle` with a slightly larger `sliceMs` (e.g. `10–16`) can reduce jank.

---

## **4.6 Size limits: `maxSize` and `maxBytes`**

### **`maxSize` (LRU capacity)**

Passed directly to the underlying map as `capacity`.

✅ Confirmed.

* Default `1000`
* LRU eviction is “oldest first” by recency tracking

### **`maxBytes` (soft budget)**

This module tracks an estimated `bytes` gauge based on:

* `string.length` for strings
* `obj.byteLength` if present
* else `JSON.stringify(obj).length`

✅ Confirmed (estimation strategy).

> Note
> This is not real memory usage—just a rough estimate.

🧪 Implementation detail: `bytes` is maintained via event hooks and is best-effort. Treat it as an **observability hint**, not an enforcement-grade limiter.

---

## **4.7 Persistence: `persist` + `persistKey`**

When `persist: true`, the cache passes a persistence config to `ReactiveMap`:

* driver selection is automatic:

  * `"idb"` when `BroadcastChannel` exists
  * otherwise `"localStorage"`
* key namespace: `persistKey`
* throttle: `240ms`

✅ Confirmed.

### **Practical guidance**

* Use persistence for:

  * SSR hydration snapshots that can be reused
  * offline-first UIs (read-only caches)
  * “warm start” performance

* Avoid persistence for:

  * sensitive data (tokens, secrets)
  * high-churn data that changes constantly (write amplification)

> Warning
> Persistence is best-effort. If the target storage API isn’t available, persistence will silently degrade (no hard crash).

---

## **4.8 Cross-tab sync: `broadcast`**

When `broadcast: true`, the cache passes `crossTab: true` to `ReactiveMap`, which uses `BroadcastChannel` when supported.

✅ Confirmed.

### **Namespacing nuance**

* If `persist` is enabled, the cross-tab channel name is derived from the persistence key.
* If `persist` is **disabled**, the channel may fall back to a default channel name (less isolated).

✅ Confirmed as an integration behavior.

> Tip
> If you want strong cross-tab isolation, enable both:
>
> * `persist: true`
> * `persistKey: "your-app-cache-v1"`

---

## **4.9 Offline integration: `offline.queue` and `offline.retry`**

If `offline.queue === true`, `createCache()` constructs an internal offline queue instance and uses it when `cache.mutate()` is called with a remote function.

✅ Confirmed: the queue is created and `enqueue()` is called.

### **What is currently honored**

Inside `create-cache.js`, only this is read from `offline.retry`:

* `offline.retry.baseMs` → used to seed exponential backoff base

✅ Confirmed.

### **What is currently *not* applied by this module**

These fields exist in the option shape but are not used by `create-cache.js` today:

* `offline.retry.backoff` (`'backoff'|'fixed'`)
* `offline.retry.maxMs`

⚠️ Needs verification as a “feature promise,” but code-wise: they are **accepted** and **ignored** by this module.

> Warning
> The offline queue instance is **not exposed** on the returned cache API. That means you can’t currently attach a custom dispatcher through `createCache()` itself.
> Treat `offline.queue` as **experimental** unless your app has an external integration point.

---

## **4.10 Plugins: `plugins`**

Plugins are small objects:

```js
const plugin = {
  name: "metrics",
  onInit(ctx) {},
  onHit(ctx) {},
  onMiss(ctx) {},
  onSet(ctx) {},
  onEvict(ctx) {},
  onFetchStart(ctx) {},
  onFetchEnd(ctx) {},
  onError(error, ctx) {},
};
```

✅ Confirmed: hooks exist and are invoked by a small plugin bus.

### **Critical behavior of the plugin bus**

* Plugin hooks are executed in order.
* Hook exceptions are swallowed (never crash the cache).
* If a plugin hook returns `false`, the bus stops calling **later plugins** for that hook.
* **But:** the cache does not use the boolean return value to cancel the underlying operation.

✅ Confirmed.

> Tip
> Use “return false” only if you intentionally want to stop *other plugins* from observing that event.

---

## **4.11 Errors: `onError(err, ctx)`**

If you don’t provide `onError`, the default logs:

```js
console.error("[cache]", e);
```

✅ Confirmed.

Some internal calls attach a small context object, for example:

* `{ phase: "mutate" }`
* `{ phase: "resource" }`
* `{ phase: "mutate", key }`

✅ Confirmed (partial contexts).

> Note
> Error contexts are not a stable schema yet. They are best-effort diagnostic hints.

---

# **5. Recommended Presets**

These are “good defaults” you can copy/paste and then tune.

## **5.1 UI-first in-memory cache**

* No persistence
* No cross-tab
* Focus/reconnect invalidation disabled (avoid surprise evictions when `ttl=0`)

```js
import createCache from "./create-cache.js";

export const cache = createCache({
  ttl: 0,
  swr: 0,
  staleOnFocus: false,
  staleOnReconnect: false,
  maxSize: 500,
  schedule: { mode: "raf", sliceMs: 7 },
});
```

✅ Confirmed-compatible.

---

## **5.2 SWR data cache with persistence + cross-tab**

* TTL + SWR enabled
* persists across reloads
* syncs across tabs (when supported)

```js
import createCache from "./create-cache.js";

export const cache = createCache({
  ttl: 30_000,
  swr: 120_000,
  persist: true,
  persistKey: "myapp:cache:v1",
  broadcast: true,
  schedule: { mode: "idle", sliceMs: 10 },
  maxSize: 2000,
});
```

✅ Confirmed-compatible.

---

## **5.3 “Structural keys” preset for object keys**

Use this when you want object keys to behave like “value keys” consistently across storage and matching.

```js
import createCache from "./create-cache.js";

function stableHash(k) {
  // If you have your own stable serializer, use it.
  // Otherwise, keep the default hash and just align keyEq.
  return typeof k === "string" ? `s:${k}` : JSON.stringify(k);
}

export const cache = createCache({
  hash: stableHash,
  keyEq: (a, b) => stableHash(a) === stableHash(b),
});
```

> Warning
> If your custom hash is not collision-resistant, you can corrupt cache identity. Only do this if you control your key shapes.

---

# **6. Configuration Examples (Realistic)**

## **6.1 Namespaced persisted cache per “domain”**

A common approach is to have separate caches by persistKey:

```js
import createCache from "./create-cache.js";

export const userCache = createCache({
  persist: true,
  persistKey: "myapp:user",
  ttl: 60_000,
  swr: 300_000,
});

export const productCache = createCache({
  persist: true,
  persistKey: "myapp:product",
  ttl: 10 * 60_000,
  swr: 60 * 60_000,
});
```

Why this helps:

* prevents key collisions across domains
* makes it easier to invalidate or clear a domain

---

## **6.2 Plugin instrumentation (no app crashes)**

```js
import createCache from "./create-cache.js";

const logPlugin = {
  name: "logger",
  onHit: ({ key }) => console.log("[cache hit]", key),
  onMiss: ({ key }) => console.log("[cache miss]", key),
  onFetchStart: ({ key, reason }) => console.log("[fetch start]", key, reason),
  onFetchEnd: ({ key, durationMs }) => console.log("[fetch end]", key, durationMs),
  onError: (err, ctx) => console.warn("[cache error]", ctx, err),
};

export const cache = createCache({
  plugins: [logPlugin],
});
```

✅ Confirmed: plugin errors are swallowed, so this won’t destabilize runtime even if logging throws.

---

# **7. Edge Cases & Gotchas**

## **7.1 `ttl=0` + `staleOnFocus=true` may behave like eviction**

As explained in §4.3, invalidation can force expiry timestamps. If you want “never expire,” disable focus/reconnect invalidation.

---

## **7.2 `maxSize: 0` does not disable eviction**

Because of `|0 || 1000`, passing `0` becomes `1000`.

If you truly want no capacity eviction semantics, a non-positive integer like `-1` will flow into the underlying map (which treats `capacity <= 0` as “no eviction”).

---

## **7.3 Object / array keys: subscribe/resource matching can surprise you**

Default hashing is structural for objects/arrays, but default `keyEq` is referential for non-arrays.

If you:

* set using `{ id: 1 }`
* subscribe using `{ id: 1 }` (different instance)

Storage will match (hash), but subscription matching may not (keyEq). Align them if this matters (see §4.1).

---

## **7.4 `broadcast: true` without `persist: true` is less isolated**

Cross-tab channel naming is tighter when persistence is enabled (because a key namespace exists).

If you run multiple caches with broadcast enabled but no persist, they may share the same default broadcast channel.

---

## **7.5 Offline queue is not a full “replay engine” via `createCache()` alone**

The cache does not expose the queue instance. Treat it as experimental unless you have a known integration path.

---

# **8. Performance Notes**

* **Hash cost matters.**
  The default structural hashing is safe but can be expensive for deep objects. Prefer:

  * stable primitive keys (strings/numbers)
  * pre-hashed IDs (`user:123`)

* **Scheduler mode impacts UI responsiveness.**

  * `microtask` can feel snappy but may be more aggressive.
  * `raf` / `idle` can reduce long tasks during heavy background work (hydration/sweeps).

* **Large `maxSize` increases sweep and invalidation costs.**
  Invalidation on focus/reconnect touches many keys. If you have huge caches, consider:

  * scoping caches per domain
  * limiting `maxSize`
  * disabling global invalidation triggers

---

# **9. Security & Safety Notes**

* **Persistence stores raw values** (best-effort).
  Do not persist:

  * access tokens
  * secrets
  * user PII you wouldn’t store in local browser storage

* **Cross-tab sync broadcasts values between tabs** (when supported).
  Any tab on the same origin can receive the updates.

> Tip
> Treat persisted caches as “public to the browser environment.” Persist only what you’d be comfortable existing in local storage / IndexedDB.

---

# **10. Chapter Summary**

In `create-cache.js`, configuration breaks down into:

* **Identity:** `hash` is the true key; `keyEq` affects matching for resources/subscriptions
* **Freshness:** `ttl` and `swr` are delegated to `ReactiveMap`, plus optional focus/reconnect invalidation
* **Non-blocking behavior:** `schedule.mode` and `schedule.sliceMs` shape cooperative slicing
* **Storage & multi-tab:** `persist`, `persistKey`, `broadcast` wire persistence and BroadcastChannel sync
* **Limits:** `maxSize` is reliable LRU capacity; `maxBytes` is best-effort
* **Extensibility:** plugins observe lifecycle without risking runtime stability
* **Offline:** present, but currently limited through the public `createCache()` surface

---

Reply: **“Begin Chapter 7”** to continue.

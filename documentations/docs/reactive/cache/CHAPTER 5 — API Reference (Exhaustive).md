# **RawNode Reactive Cache — `resources/assets/js/reactive/libs/cache.js` Documentation**

## **CHAPTER 5 — API Reference (Exhaustive)**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. What This Chapter Covers**

This chapter is the **complete public API reference** for `cache.js`:

* ✅ Every public export (including re-exports)
* ✅ Signatures + parameters + return values
* ✅ Side effects + error behavior
* ✅ Runtime notes (browser/SSR-safe paths)
* ✅ Options tables (policy, scheduler, bulk ops)
* ✅ Copy/paste examples for the major APIs

> Note
> This module is a **facade** over the underlying cache engine created by `create-cache.js`. Many calls are thin wrappers that add:
>
> * A **lazy default cache singleton**
> * A module-level **policy** concept
> * A small **event bus** (`on/off/emit`)
> * A **plugin registry**
> * Cooperative scheduling for **bulk operations**
> * Optional **persistence** and **cross-tab adapters** (additive layers)

---

# **2. Export Map**

## **2.1 Full API Surface Table**

| Export                       | Type               | Purpose                                                                                     | Stable?              |
| ---------------------------- | ------------------ | ------------------------------------------------------------------------------------------- | -------------------- |
| `createCache`                | `function`         | Create an independent cache instance (advanced). Thin wrapper over internal factory.        | ✅ Stable             |
| `createResource`             | `function`         | Alias of `resource()` from `resource.js`.                                                   | ✅ Stable             |
| `resource`                   | `function`         | Create an SWR resource (reactive fetch + cache storage).                                    | ✅ Stable             |
| `getDefaultCache`            | `function`         | Get the **lazy default cache singleton**.                                                   | ✅ Stable             |
| `configureDefaultCache`      | `function`         | Configure global default-cache policy (rebuilds singleton if already created).              | ✅ Stable             |
| `setPolicy`                  | `function`         | Merge global policy or store per-namespace policy.                                          | ✅ Stable             |
| `getPolicy`                  | `function`         | Read effective global policy (or namespace policy view).                                    | ✅ Stable             |
| `configureScheduler`         | `function`         | Configure cooperative scheduler for bulk operations + observer wiring.                      | ✅ Stable             |
| `prefetch`                   | `function (async)` | Fetch + seed cache (dedupe handled by underlying cache). Adds events + plugin hooks.        | ✅ Stable             |
| `get`                        | `function`         | Read from default cache.                                                                    | ✅ Stable             |
| `set`                        | `function`         | Write to default cache. Adds events + plugin hooks.                                         | ✅ Stable             |
| `mutate`                     | `function (async)` | Optimistic update wrapper over underlying `cache.mutate()`. Adds events + plugin hooks.     | ✅ Stable             |
| `invalidate`                 | `function`         | Invalidate by key/tag/predicate. Adds events + optional cross-tab adapter publish.          | ✅ Stable             |
| `invalidateMany`             | `function (async)` | Bulk invalidation (sliced + cooperative). Adds events + optional cross-tab adapter publish. | ✅ Stable             |
| `subscribe`                  | `function`         | Subscribe to changes via patterns or selector observers (best-effort).                      | ✅ Stable             |
| `snapshot`                   | `function`         | Serialize default cache snapshot (optionally persist via adapter).                          | ✅ Stable             |
| `dehydrate`                  | `const`            | Alias of `snapshot()`.                                                                      | ✅ Stable             |
| `hydrate`                    | `function (async)` | Hydrate snapshot into default cache (optionally load via adapter).                          | ✅ Stable             |
| `tag`                        | `function (async)` | Add tags to keys (best-effort; **resets TTL**).                                             | ✅ Stable             |
| `untag`                      | `function (async)` | Remove tags from keys (best-effort; **resets TTL**).                                        | ✅ Stable             |
| `invalidateTag`              | `function`         | Invalidate by tag name (tags are global).                                                   | ✅ Stable             |
| `withNamespace`              | `function`         | Build a namespaced facade (prefix-based).                                                   | ✅ Stable             |
| `useCachePlugin`             | `function`         | Register plugin hooks for default cache (rebuilds singleton to bind).                       | ✅ Stable             |
| `on` / `off` / `emit`        | `function`         | Tiny event bus for default-cache facade events.                                             | ✅ Stable             |
| `registerPersistenceAdapter` | `function`         | Register adapter used by `snapshot()` / `hydrate()` when `persistKey` is provided.          | 🧪 Optional          |
| `registerCrossTabAdapter`    | `function`         | Register custom cross-tab adapter (additive layer).                                         | 🧪 Optional          |
| `rehydrate`                  | `function`         | Re-export from `resource.js` (cache snapshot hydration helper).                             | ✅ Stable (re-export) |
| `useResourcePlugin`          | `function`         | Re-export from `resource.js` (resource plugin registry).                                    | ✅ Stable (re-export) |
| `createObserverBus`          | `function`         | Re-export from `cache-observer.js`.                                                         | ✅ Stable (re-export) |
| `createCacheObserver`        | `function`         | Re-export from `cache-observer.js`.                                                         | ✅ Stable (re-export) |
| `createReactiveMap`          | `function`         | Re-export from `reactive-map.js`.                                                           | ✅ Stable (re-export) |
| `createOfflineQueue`         | `function`         | Re-export from `offline-queue.js`.                                                          | ✅ Stable (re-export) |
| `idbPersistence`             | `function`         | Re-export from `storage.js` (feature-rich IndexedDB driver).                                | ✅ Stable (re-export) |
| `configureIDBScheduler`      | `function`         | Re-export from `storage.js` (IDB cooperative scheduling).                                   | ✅ Stable (re-export) |
| `estimateIDBUsage`           | `function (async)` | Re-export from `storage.js` (quota/usage estimate).                                         | ✅ Stable (re-export) |
| `compactIDB`                 | `function (async)` | Re-export from `storage.js` (prune orphan chunks/tags).                                     | ✅ Stable (re-export) |
| `sweepExpired`               | `function (async)` | Re-export from `storage.js` (remove expired records).                                       | ✅ Stable (re-export) |
| `listIDBKeys`                | `function (async)` | Re-export from `storage.js`.                                                                | ✅ Stable (re-export) |
| `exportIDBSnapshot`          | `function (async)` | Re-export from `storage.js`.                                                                | ✅ Stable (re-export) |
| `importIDBSnapshot`          | `function (async)` | Re-export from `storage.js`.                                                                | ✅ Stable (re-export) |
| `onIDBBroadcast`             | `function`         | Re-export from `storage.js` (BroadcastChannel listener).                                    | ✅ Stable (re-export) |
| `createIDBDriver`            | `function`         | Re-export from `storage.js` (legacy minimal driver).                                        | ✅ Stable (re-export) |

---

# **3. Core Types and Concepts**

## **3.1 ScheduleMode**

```ts
type ScheduleMode = "microtask" | "raf" | "idle";
```

Used by the facade to decide **how to yield** during heavy/bulk operations and observer work:

* `"microtask"` → `Promise.resolve()` (fastest, no frame yield)
* `"raf"` → `requestAnimationFrame` (best for UI-heavy pages)
* `"idle"` → `requestIdleCallback` when available (background-friendly)

## **3.2 CachePolicy**

`cache.js` maintains a module-global policy object that is used to (re)build the default cache and to power a few facade behaviors.

### **CachePolicy Options Table**

| Option             | Type                                            |                              Default | Meaning                                                             | Notes                                                                                                     |                                                                                           |
| ------------------ | ----------------------------------------------- | -----------------------------------: | ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `ttl`              | `number`                                        |                                  `0` | TTL in ms; `0` means “no caching” (in underlying engine).           | ✅ Used for default cache creation.                                                                        |                                                                                           |
| `swr`              | `number \| true`                                |                                  `0` | SWR window. `true` resolves to `ttl/2` (if `ttl>0`).                | ✅ Used for default cache creation.                                                                        |                                                                                           |
| `dedupeMs`         | `number`                                        |                                `200` | In-flight coalescing window (ms).                                   | ✅ Used for default cache creation (mapped to `dedupeInterval`).                                           |                                                                                           |
| `retry`            | `{count:number, baseMs:number, jitter:boolean}` | `{count:0, baseMs:250, jitter:true}` | Retry policy placeholder.                                           | ✅ Confirmed: **not wired** by this facade today.                                                          |                                                                                           |
| `maxSize`          | `number`                                        |                               `1000` | Max entries (LRU) in default cache.                                 | ✅ Used for default cache creation.                                                                        |                                                                                           |
| `maxBytes`         | `number`                                        |                           `Infinity` | Soft memory budget (approx).                                        | ✅ Used for default cache creation.                                                                        |                                                                                           |
| `persist`          | `boolean \| { throttleMs?: number }`            |                              `false` | Enable persistence.                                                 | ✅ Confirmed: forwarded as boolean only (`!!persist`). `throttleMs` is **ignored** here.                   |                                                                                           |
| `crossTab`         | `boolean`                                       |                              `false` | Enable cross-tab sync in underlying cache + observer.               | ✅ Used.                                                                                                   |                                                                                           |
| `optimistic`       | `boolean`                                       |                               `true` | Enable offline queue optimistic behavior (underlying cache option). | ✅ Used (mapped into `offline.queue`).                                                                     |                                                                                           |
| `lanes`            | `{ user?:ScheduleMode, bg?:("raf"               |          "idle"), sliceMs?:number }` | `{ user:"microtask", bg:"idle", sliceMs:7 }`                        | Scheduling lanes for facade + underlying engine.                                                          | ✅ Confirmed: `lanes.user` + `lanes.sliceMs` are used. `lanes.bg` is **currently unused**. |
| `staleOnFocus`     | `boolean`                                       |                               `true` | Intended to nudge staleness on focus.                               | ✅ Confirmed: tracked in policy but **not forwarded** to underlying default cache creation in this facade. |                                                                                           |
| `staleOnReconnect` | `boolean`                                       |                               `true` | Intended to nudge staleness on reconnect.                           | ✅ Confirmed: tracked in policy but **not forwarded** to underlying default cache creation in this facade. |                                                                                           |

> Warning
> **Per-namespace policies (`setPolicy(policy, ns)`) are stored and returned by `getPolicy(ns)`, but this facade’s default operations (`get/set/prefetch/...`) do not currently resolve namespace policy automatically.**
> If you need per-namespace TTL/SWR behavior today, prefer:
>
> * separate cache instances via `createCache({ ... })`, or
> * passing per-call overrides where available (e.g. `prefetch(..., { ttl })`, `set(..., meta)`).

## **3.3 PersistenceAdapter**

Used only by **`snapshot()`** and **`hydrate()`** when `opts.persistKey` is provided.

```ts
type PersistenceAdapter = {
  save: (key: string, snap: any) => Promise<void> | void;
  load: (key: string) => Promise<any> | any;
};
```

## **3.4 CrossTabAdapter**

A custom, additive cross-tab mechanism (beyond the underlying cache’s built-in broadcast support).

```ts
type CrossTabAdapter = {
  publish: (m: any) => void;
  subscribe: (fn: (m:any)=>void) => () => void;
};
```

> Note
> The default-cache facade **publishes** messages like `{ kind: "invalidate", matcher }` but does **not** attach an origin id (e.g. `_from`).
> The subscription handler **will ignore** a message only if `msg._from === <local id>`.
> Best practice: your adapter should inject `_from` on outgoing messages if it echoes to the sender.

---

# **4. Core Factories**

## **4.1 `createCache(opts?)`**

Create an **independent** cache instance. This does **not** touch the default singleton.

### **Signature**

```js
export function createCache(opts = {}) => CacheInstance
```

### **Parameters**

* `opts: object` (optional) — forwarded to the underlying cache factory (see `create-cache.js` contract)

### **Returns**

* A cache instance exposing methods like `get`, `set`, `prefetch`, `mutate`, `invalidate`, `subscribe`, `serialize`, `hydrate`, etc.

### **Side Effects**

* None at the facade level.

### **Examples**

**Example A — Independent cache for a subsystem**

```js
import { createCache } from "./cache.js";

const cache = createCache({
  ttl: 10_000,
  swr: 5_000,
  maxSize: 200,
  broadcast: false,
});

cache.set("user:1", { id: 1, name: "Ava" });
console.log(cache.get("user:1")); // { id: 1, name: "Ava" }
```

**Example B — Disable focus/reconnect invalidation for this cache**

```js
import { createCache } from "./cache.js";

const cache = createCache({
  ttl: 30_000,
  swr: 10_000,
  staleOnFocus: false,
  staleOnReconnect: false,
});
```

> Tip
> If you need behavior that `configureDefaultCache()` does not forward today (like `staleOnFocus`), **use an independent cache** and wire it explicitly in your app.

---

## **4.2 `resource(fetcher, opts?)` and `createResource`**

These are **aliases** re-exported from `resource.js`.

### **Signature**

```js
export const resource = (fetcher, opts = {}) => ResourceHandle
export const createResource = resource
```

### **What it does**

Creates an SWR-style resource that:

* uses a cache for storage
* exposes reactive signals (`data`, `status`, `error`, etc.)
* can `refresh()`, `prefetch()`, `mutate()`, `cancel()`

> Note
> `cache.js` does not wrap this export—`resource()` is the underlying implementation.

---

# **5. Default Cache Singleton**

## **5.1 `getDefaultCache()`**

Returns the lazy default cache instance. It is created on first use.

### **Signature**

```js
export function getDefaultCache() => CacheInstance
```

### **Side Effects**

* If called before any default cache exists, it **creates** it using current policy.
* If plugins are registered, they are bound into the created cache.
* An internal observer may be created for selector subscriptions (best-effort).

### **Example**

```js
import { getDefaultCache } from "./cache.js";

const c = getDefaultCache();
c.set("hello", "world");
console.log(c.get("hello")); // "world"
```

---

# **6. Configuration APIs**

## **6.1 `configureDefaultCache(opts?)`**

Updates the global facade policy and **rebuilds** the default cache if it already exists.

### **Signature**

```js
export function configureDefaultCache(opts = {}) => void
```

### **Accepted Options Table (`opts`)**

This function accepts a subset of options shaped like the underlying cache’s options object.

| Option             | Type                             |       Default | Meaning                                                    | Notes                                                                                 |
| ------------------ | -------------------------------- | ------------: | ---------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `ttl`              | `number`                         | *(unchanged)* | Sets global policy TTL.                                    | ✅ Applied on rebuild.                                                                 |
| `swr`              | `number \| true \| false`        | *(unchanged)* | Sets SWR; `true` → `ttl/2`, `false` → `0`.                 | ✅ Applied on rebuild.                                                                 |
| `dedupeInterval`   | `number`                         | *(unchanged)* | Sets policy `dedupeMs`.                                    | ✅ Applied on rebuild.                                                                 |
| `schedule.mode`    | `"microtask" \| "raf" \| "idle"` | *(unchanged)* | Sets policy `lanes.user`.                                  | ✅ Applied on rebuild.                                                                 |
| `schedule.sliceMs` | `number`                         | *(unchanged)* | Sets policy `lanes.sliceMs`.                               | ✅ Applied on rebuild.                                                                 |
| `persist`          | `boolean`                        | *(unchanged)* | Enables underlying persistence.                            | ✅ Applied on rebuild.                                                                 |
| `broadcast`        | `boolean`                        | *(unchanged)* | Enables underlying cross-tab broadcast.                    | ✅ Applied on rebuild.                                                                 |
| `maxSize`          | `number`                         | *(unchanged)* | LRU size.                                                  | ✅ Applied on rebuild.                                                                 |
| `maxBytes`         | `number`                         | *(unchanged)* | Soft memory budget.                                        | ✅ Applied on rebuild.                                                                 |
| `offline.queue`    | `boolean`                        | *(unchanged)* | Enables optimistic offline queue path in underlying cache. | ✅ Applied on rebuild (mapped to `optimistic`).                                        |
| `staleOnFocus`     | `boolean`                        | *(unchanged)* | Intended focus invalidation toggle.                        | ✅ Confirmed: **tracked, but not forwarded** to default cache creation by this facade. |
| `staleOnReconnect` | `boolean`                        | *(unchanged)* | Intended reconnect invalidation toggle.                    | ✅ Confirmed: **tracked, but not forwarded** to default cache creation by this facade. |

### **Behavior Notes**

* If the default cache already exists, the facade:

  1. serializes the previous cache (best-effort)
  2. creates a new cache with updated policy
  3. hydrates the snapshot into the new cache (best-effort)
* This preserves data across config changes where possible.

### **Examples**

**Example A — Enable TTL + SWR globally**

```js
import { configureDefaultCache } from "./cache.js";

configureDefaultCache({
  ttl: 15_000,
  swr: true, // resolves to ttl/2 (7_500) when ttl > 0
});
```

**Example B — Enable persistence + cross-tab broadcast**

```js
import { configureDefaultCache } from "./cache.js";

configureDefaultCache({
  persist: true,
  broadcast: true,
  maxSize: 2000,
});
```

---

## **6.2 `setPolicy(policy, ns?)` and `getPolicy(ns?)`**

### **Signatures**

```js
export function setPolicy(policy = {}, ns = null) => void
export function getPolicy(ns = null) => CachePolicy
```

### **Behavior**

* `setPolicy(policy)` merges into the global policy.
* `setPolicy(policy, ns)` stores a **partial namespace policy** under that namespace.
* If the default cache already exists, `setPolicy()` **rebuilds** it.

> Warning
> Namespace policies are stored and returned, but the default facade operations do not automatically apply namespace policy today.

### **Examples**

**Example A — Raise global limits**

```js
import { setPolicy, getPolicy } from "./cache.js";

setPolicy({ maxSize: 5000, maxBytes: 8 * 1024 * 1024 });
console.log(getPolicy());
```

**Example B — Store a namespace policy (retrievable)**

```js
import { setPolicy, getPolicy } from "./cache.js";

setPolicy({ ttl: 60_000 }, "users");
console.log(getPolicy("users")); // includes merged view (global + namespace)
```

---

## **6.3 `configureScheduler({ mode, sliceMs, maxOpsPerTick }?)`**

Configures the **facade’s** cooperative scheduler for bulk operations like `invalidateMany()`, `tag()`, and `untag()` and keeps observer scheduling aligned.

### **Signature**

```js
export function configureScheduler({ mode, sliceMs, maxOpsPerTick } = {}) => void
```

### **Options Table**

| Option          | Type                             |       Default | Meaning                                                 |
| --------------- | -------------------------------- | ------------: | ------------------------------------------------------- |
| `mode`          | `"microtask" \| "raf" \| "idle"` | `"microtask"` | Yield strategy between slices.                          |
| `sliceMs`       | `number`                         |           `7` | Budget window for time-sliced loops.                    |
| `maxOpsPerTick` | `number`                         |        `1024` | Hard cap for “ops per tick” in bulk invalidation loops. |

### **Example**

```js
import { configureScheduler } from "./cache.js";

// Prefer not blocking rendering:
configureScheduler({ mode: "idle", sliceMs: 10, maxOpsPerTick: 300 });
```

---

# **7. Default Cache Operations**

## **7.1 `prefetch(key, fetcher, opts?)`**

Fetch data and store it into the default cache.

### **Signature**

```js
export async function prefetch(key, fetcher, opts = {}) => Promise<any>
```

### **Parameters**

* `key: any`
* `fetcher: (signal?: AbortSignal) => Promise<any>`
* `opts?: { ttl?: number, reason?: string }`

### **Return**

* Resolves to the fetched value.
* Throws if the fetcher rejects.

### **Side Effects**

* Calls plugin hooks:

  * `onFetchStart({ key })`
  * `onFetchEnd({ key, ok, error? })`
  * `onError(error, { where: "prefetch", key })` on failure
* Emits events on the facade bus:

  * `"fetch:start"` with `{ key }`
  * `"fetch:end"` with `{ key, ok, error? }`

### **Examples**

**Example A — Prefetch and then read**

```js
import { prefetch, get } from "./cache.js";

await prefetch("profile:me", async () => {
  return { id: "me", name: "Sam" };
});

console.log(get("profile:me")); // { id: "me", name: "Sam" }
```

**Example B — Prefetch with a shorter TTL and reason**

```js
import { prefetch } from "./cache.js";

await prefetch(
  "search:top",
  async () => ["a", "b", "c"],
  { ttl: 2_000, reason: "hover-prefetch" }
);
```

---

## **7.2 `get(key)`**

Read a value from the default cache.

### **Signature**

```js
export function get(key) => any | undefined
```

### **Return**

* Value or `undefined` if missing/expired.

### **Side Effects**

* Calls plugin `onRead({ key, hit: boolean })`

### **Example**

```js
import { get, set } from "./cache.js";

set("k", 123);
console.log(get("k")); // 123
console.log(get("missing")); // undefined
```

---

## **7.3 `set(key, value, meta?)`**

Write a value into the default cache.

### **Signature**

```js
export function set(key, value, meta) => void
```

### **Parameters**

* `meta` is forwarded to underlying cache `set()` (commonly `{ ttl?, tags? }` in the underlying engine)

### **Side Effects**

* Calls plugin `onWrite({ key })`
* Emits `"write"` with `{ key }`

### **Example**

```js
import { set, get } from "./cache.js";

set("counter", 1);
set("counter", 2);

console.log(get("counter")); // 2
```

---

## **7.4 `mutate(key, updaterOrValue, meta?)`**

Optimistic update wrapper. For advanced options like remote commit and conflict resolution, the underlying engine supports additional fields (see notes below).

### **Signature**

```js
export async function mutate(key, updaterOrValue, meta = {}) => Promise<any>
```

### **Parameters**

* `updaterOrValue`:

  * a value, or
  * `(prev) => next`
* `meta` is forwarded to underlying cache `mutate()`.

### **Known Meta Options (Confirmed from underlying engine)**

| Meta field        | Type                                        | Meaning                                   |
| ----------------- | ------------------------------------------- | ----------------------------------------- |
| `ttl`             | `number`                                    | TTL for the optimistic write.             |
| `tags`            | `string[]`                                  | Tags to attach to the record.             |
| `remote`          | `(optimistic, prev) => Promise<any>`        | Remote commit function (server call).     |
| `conflict`        | `"server-wins" \| "client-wins" \| "merge"` | Conflict policy when remote resolves.     |
| `merge`           | `(prev, optimistic, serverVal) => any`      | Merge function when `conflict:"merge"`.   |
| `rollbackOnError` | `boolean`                                   | If not `false`, rollback on remote error. |

### **Side Effects**

* Calls plugin `onWrite({ key, kind: "mutate" })`
* Emits `"mutate"` with `{ key }`

### **Examples**

**Example A — Pure optimistic update**

```js
import { set, mutate, get } from "./cache.js";

set("likes", 0);

await mutate("likes", (n) => (n || 0) + 1);
console.log(get("likes")); // 1
```

**Example B — Optimistic update + remote commit + rollback on error**

```js
import { mutate } from "./cache.js";

await mutate(
  "profile:me",
  (prev) => ({ ...(prev || {}), name: "New Name (optimistic)" }),
  {
    remote: async (optimistic, prev) => {
      // pretend server returns canonical object
      return { ...optimistic, updatedAt: Date.now(), name: "New Name" };
    },
    conflict: "server-wins",
    rollbackOnError: true,
  }
);
```

---

## **7.5 `invalidate(arg)`**

Invalidate by:

* exact key
* tag name (string tags are treated as tag invalidation by the underlying engine)
* predicate function matcher

### **Signature**

```js
export function invalidate(arg) => number
```

### **Return**

* A count (best-effort) returned from underlying invalidation.

### **Side Effects**

* Optional adapter publish: `_CROSSTAB_ADAPTER.publish({ kind:"invalidate", matcher: arg })`
* Plugin: `onInvalidate({ matcher: arg, count })`
* Event: `"invalidate"` with `{ matcher: arg, count }`

### **Examples**

**Example A — Invalidate exact key**

```js
import { invalidate } from "./cache.js";

invalidate("profile:me");
```

**Example B — Invalidate by predicate**

```js
import { invalidate } from "./cache.js";

// Drop all search caches
invalidate((key) => String(key).startsWith("search:"));
```

---

## **7.6 `invalidateMany(input)`**

Bulk invalidation with cooperative yields. Useful when you need to clear thousands of keys without freezing the UI.

### **Signature**

```js
export async function invalidateMany(input) => Promise<number>
```

### **Accepted Input Forms**

1. An array of keys:

```js
invalidateMany(["a", "b", "c"])
```

2. A spec object:

```ts
type InvalidateManySpec = {
  keys?: any | any[];
  tags?: any | any[];
  predicate?: (key:any) => boolean;
}
```

### **Side Effects**

* Uses `configureScheduler()` settings (`maxOpsPerTick`, yielding mode)
* Optional cross-tab adapter publish with `{ kind:"invalidate", matcher: spec }`
* Emits `"invalidate"` with `{ matcher: spec, count: total }`

### **Examples**

**Example A — Invalidate a big key list without blocking**

```js
import { invalidateMany } from "./cache.js";

const keys = Array.from({ length: 10_000 }, (_, i) => `row:${i}`);
await invalidateMany(keys);
```

**Example B — Invalidate by tags and predicate together**

```js
import { invalidateMany } from "./cache.js";

await invalidateMany({
  tags: ["users", "feeds"],
  predicate: (k) => String(k).includes(":draft"),
});
```

---

# **8. Subscriptions**

## **8.1 `subscribe(target, cb, opts?)`**

This facade supports **two subscription modes**:

1. **Selector subscription (derived)** — requires observer availability
2. **Pattern/key subscription** — forwarded to underlying cache `subscribe()`

### **Signature**

```js
export function subscribe(target, cb, opts = {}) => () => void
```

---

## **8.2 Selector Subscription Mode**

### **When it activates**

If:

* `target` is a function
* `cb` is a function
* an internal observer was successfully created for the default cache

### **Behavior**

* `target` is called like: `target(get)` where `get(key)` reads from cache
* When derived value changes, `cb(derivedValue)` runs

### **Selector Options Table**

| Option       | Type                          |     Default | Meaning                                                                |
| ------------ | ----------------------------- | ----------: | ---------------------------------------------------------------------- |
| `deps`       | `any \| any[]`                | `undefined` | Dependency keys (or tags via observer rules). Speeds up recomputation. |
| `lane`       | `"high" \| "normal" \| "low"` |  `"normal"` | Observer scheduling lane.                                              |
| `structural` | `boolean`                     |     `false` | Use structural equality (observer decides how).                        |

### **Example A — Derived subscription**

```js
import { subscribe, set } from "./cache.js";

const stop = subscribe(
  (get) => {
    const a = get("a") || 0;
    const b = get("b") || 0;
    return a + b;
  },
  (sum) => {
    console.log("sum changed:", sum);
  },
  { deps: ["a", "b"], lane: "normal" }
);

set("a", 1);
set("b", 2);
// logs: sum changed: 3

stop();
```

### **Example B — Structural derived subscription**

```js
import { subscribe, set } from "./cache.js";

const stop = subscribe(
  (get) => ({ user: get("user:me"), theme: get("theme") }),
  (v) => console.log("ui model:", v),
  { deps: ["user:me", "theme"], structural: true }
);

set("theme", "dark");
stop();
```

> Note
> If the observer cannot be created (environment limits), the facade falls back to pattern subscriptions (if supported) or a no-op disposer.

---

## **8.3 Pattern / Key Subscription Mode**

If the underlying default cache exposes `.subscribe`, this facade calls it:

```js
return c.subscribe(target, cb, opts)
```

**Common patterns (from underlying cache behavior):**

* exact key
* glob pattern (`"user:*"`)
* predicate `(key, value) => boolean`

> Note
> The exact callback payload depends on the underlying cache. In the engine provided (`create-cache.js`), callbacks receive event objects like:
> `{ type: "set"|"update"|"delete"|"revalidate"|"miss", key, value?, prev?, reason? }`.

---

# **9. SSR Snapshots & Adapter Persistence**

## **9.1 `snapshot(opts?)` / `dehydrate`**

### **Signature**

```js
export function snapshot(opts = {}) => any
export const dehydrate = snapshot
```

### **Behavior**

* Calls `defaultCache.serialize(opts)` and returns the snapshot.
* If a persistence adapter is registered and `opts.persistKey` exists:

  * best-effort `adapter.save(persistKey, snap)`
  * plugin `onPersist({ size })`

### **Snapshot Options**

This facade forwards `opts` into the underlying cache’s `serialize()`.

Additionally used by this facade:

| Option       | Type     | Meaning                                                               |
| ------------ | -------- | --------------------------------------------------------------------- |
| `persistKey` | `string` | If provided and adapter registered, snapshot is saved under this key. |

### **Example A — SSR embed**

```js
import { snapshot } from "./cache.js";

const snap = snapshot();
// In SSR, you’d JSON.stringify(snap) into HTML:
const html = `<script>window.__CACHE__=${JSON.stringify(snap)}</script>`;
console.log(html);
```

### **Example B — Persist snapshot via adapter**

```js
import { registerPersistenceAdapter, snapshot, createIDBDriver } from "./cache.js";

const idb = createIDBDriver({ dbName: "rnr-cache", storeName: "reactiveMap" });

registerPersistenceAdapter({
  save: (k, v) => idb.save(k, v),
  load: (k) => idb.load(k),
});

snapshot({ persistKey: "app:cache:snap" });
```

---

## **9.2 `hydrate(payload?, opts?)`**

### **Signature**

```js
export async function hydrate(payload, opts = {}) => Promise<void>
```

### **Behavior**

* If `payload` is falsy **and** an adapter exists **and** `opts.persistKey` exists:

  * it loads `payload = await adapter.load(persistKey)`
* If `payload` exists:

  * calls `defaultCache.hydrate(payload)`
* Emits `"hydrate"` event with `{ size }`
* Calls plugin hook `onHydrate({ size })`

### **Examples**

**Example A — Hydrate from SSR global**

```js
import { hydrate } from "./cache.js";

await hydrate(window.__CACHE__);
/* cache now warm */
```

**Example B — Hydrate by loading from adapter**

```js
import { hydrate } from "./cache.js";

// if an adapter is registered:
await hydrate(null, { persistKey: "app:cache:snap" });
```

---

# **10. Tags & Namespaces**

## **10.1 `tag(keys, tags)`**

Adds tags to existing keys by re-setting values with `{ tags: [...] }`.

### **Signature**

```js
export async function tag(keys, tags) => Promise<void>
```

### **Important Caveat**

> Warning
> `tag()` is implemented via `set()` under the hood. That means it **resets TTL** for the entry to policy/default TTL (unless your underlying cache preserves TTL, which is not guaranteed here).

### **Example**

```js
import { set, tag } from "./cache.js";

set("post:1", { id: 1, title: "Hello" });
await tag(["post:1"], ["posts", "homepage"]);
```

---

## **10.2 `untag(keys)`**

Removes tags by re-setting the value with `{ tags: [] }`.

### **Signature**

```js
export async function untag(keys, _tagsIgnored) => Promise<void>
```

> Note
> The second argument is currently ignored by this facade.

---

## **10.3 `invalidateTag(tagName)`**

### **Signature**

```js
export function invalidateTag(tagName) => number
```

### **Behavior**

Equivalent to:

```js
invalidate(String(tagName))
```

---

## **10.4 `withNamespace(ns)`**

Creates a **prefix-based** namespaced facade. Keys become:

```
<ns>::<normalizedKey>
```

### **Signature**

```js
export function withNamespace(ns) => {
  prefetch, get, set, mutate, invalidate, subscribe,
  tag, untag, invalidateTag,
  setPolicy, getPolicy
}
```

### **Key Normalization**

* primitive keys become `String(key)`
* non-primitive keys are serialized with a minimal stable serializer

> Warning
> The stable serializer used for namespacing **does not support cyclic objects**. Cyclic keys can cause recursion errors.

### **Examples**

**Example A — Simple namespaced cache**

```js
import { withNamespace } from "./cache.js";

const users = withNamespace("users");

users.set(1, { id: 1, name: "Ava" });
console.log(users.get(1)); // { id: 1, name: "Ava" }

// Under the hood key is: "users::1"
```

**Example B — Namespaced selector subscription**

```js
import { withNamespace } from "./cache.js";

const users = withNamespace("users");

const stop = users.subscribe(
  (get) => {
    // get() here expects *un-namespaced* keys; wrapper adds namespace
    const u1 = get(1);
    return u1 ? u1.name : "none";
  },
  (name) => console.log("user 1 name:", name)
);

users.set(1, { id: 1, name: "Mina" });
// logs: user 1 name: Mina

stop();
```

---

# **11. Plugins & Event Bus**

## **11.1 `useCachePlugin(plugin)`**

Registers a plugin **for the default cache**.

### **Signature**

```js
export function useCachePlugin(plugin) => () => void
```

### **Plugin Hooks (Supported by facade)**

```ts
type CachePlugin = {
  onInit?: (ctx:any)=>void
  onRead?: (ctx:{ key:any, hit?:boolean, miss?:boolean })=>void
  onWrite?: (ctx:{ key:any, kind?:string })=>void
  onFetchStart?: (ctx:{ key:any })=>void
  onFetchEnd?: (ctx:{ key:any, ok:boolean, error?:any })=>void
  onInvalidate?: (ctx:{ matcher:any, count?:number })=>void
  onPersist?: (ctx:{ size:number })=>void
  onHydrate?: (ctx:{ size:number })=>void
  onSync?: (ctx:any)=>void
  onError?: (err:any, ctx?:any)=>void
}
```

### **Behavior**

* Adding/removing a plugin triggers a **default cache rebuild** (if already created) to bind plugin hooks into the underlying engine.
* Hooks are mapped internally to the underlying cache plugin lifecycle (best-effort mapping).

### **Examples**

**Example A — Basic instrumentation**

```js
import { useCachePlugin, get, set } from "./cache.js";

const dispose = useCachePlugin({
  name: "logger",
  onRead: ({ key, hit }) => console.log("[cache read]", key, hit ? "HIT" : "MISS"),
  onWrite: ({ key }) => console.log("[cache write]", key),
});

set("x", 1);
get("x");      // logs HIT
get("missing"); // logs MISS

dispose();
```

**Example B — Observe hydrate + persist**

```js
import { useCachePlugin, snapshot, hydrate } from "./cache.js";

useCachePlugin({
  name: "hydration-metrics",
  onHydrate: ({ size }) => console.log("hydrated entries:", size),
  onPersist: ({ size }) => console.log("persisted entries:", size),
});

const snap = snapshot();
await hydrate(snap);
```

---

## **11.2 Event Bus: `on`, `off`, `emit`**

A tiny event bus scoped to this facade (default cache ops emit a few events).

### **Signatures**

```js
export function on(name, fn) => () => void
export function off(name, fn) => void
export function emit(name, payload) => void
```

### **Known Emitted Events (Confirmed)**

| Event           | Payload               |
| --------------- | --------------------- |
| `"fetch:start"` | `{ key }`             |
| `"fetch:end"`   | `{ key, ok, error? }` |
| `"write"`       | `{ key }`             |
| `"mutate"`      | `{ key }`             |
| `"invalidate"`  | `{ matcher, count }`  |
| `"hydrate"`     | `{ size }`            |

### **Example**

```js
import { on, prefetch } from "./cache.js";

const stop = on("fetch:end", (e) => {
  console.log("fetch finished:", e.key, e.ok);
});

await prefetch("k", async () => 123);
stop();
```

---

# **12. Adapters**

## **12.1 `registerPersistenceAdapter(adapter)`**

Registers an adapter used by `snapshot({ persistKey })` and `hydrate(null, { persistKey })`.

### **Signature**

```js
export function registerPersistenceAdapter(adapter) => void
```

### **Example**

```js
import { registerPersistenceAdapter, createIDBDriver } from "./cache.js";

const idb = createIDBDriver({ dbName: "rnr-cache", storeName: "reactiveMap" });

registerPersistenceAdapter({
  save: (k, v) => idb.save(k, v),
  load: (k) => idb.load(k),
});
```

---

## **12.2 `registerCrossTabAdapter(adapter)`**

Registers a custom cross-tab layer (additive). If the default cache already exists, it is rebuilt to wire the subscription.

### **Signature**

```js
export function registerCrossTabAdapter(adapter) => void
```

### **Example — BroadcastChannel-backed adapter**

```js
import { registerCrossTabAdapter, invalidate } from "./cache.js";

const bc = new BroadcastChannel("my-cache-bus");
const ID = Math.random().toString(36).slice(2);

registerCrossTabAdapter({
  publish(m) {
    bc.postMessage({ ...m, _from: ID });
  },
  subscribe(fn) {
    const onMsg = (ev) => fn(ev.data);
    bc.addEventListener("message", onMsg);
    return () => {
      bc.removeEventListener("message", onMsg);
      bc.close();
    };
  },
});

// Now invalidations can be mirrored cross-tab through your adapter:
invalidate("profile:me");
```

> Tip
> You generally don’t need a custom adapter if the underlying cache broadcast is enough. Use this when you want to:
>
> * route invalidations through your own message bus
> * unify cross-tab + worker + websocket topologies
> * apply custom filtering / logging / batching

---

# **13. Re-Exports**

This module re-exports several internal tools “as-is”. They keep their original contracts.

## **13.1 Storage / IndexedDB (from `storage.js`)**

* `idbPersistence`
* `configureIDBScheduler`
* `estimateIDBUsage`
* `compactIDB`
* `sweepExpired`
* `listIDBKeys`
* `exportIDBSnapshot`
* `importIDBSnapshot`
* `onIDBBroadcast`
* `createIDBDriver`

## **13.2 Resources (from `resource.js`)**

* `rehydrate`
* `useResourcePlugin`

## **13.3 Reactive primitives (re-exports)**

* `createReactiveMap`
* `createOfflineQueue`
* `createObserverBus`
* `createCacheObserver`

> Note
> This chapter intentionally does not document those modules in depth (single-module scope).
> Their presence here is primarily for **ergonomics**: importing from `cache.js` provides a “one-stop” cache/persistence surface.

---

# **14. Chapter Summary**

In `cache.js`, you now have a complete reference for:

* The **default cache singleton** (lazy, rebuildable, plugin-aware)
* The **configuration layer** (policy + cooperative scheduling)
* The **hot-path operations** (`get/set/prefetch/mutate/invalidate`)
* Subscription modes (pattern + selector when observer is available)
* SSR-friendly snapshot/hydrate
* Optional adapter layers (persistence + cross-tab)
* All re-exported utilities available from this module

---

Reply: **“Begin Chapter 6”** to continue.

# **RawNode Reactive — create-cache.js Documentation**

## **CHAPTER 5 — API Reference (Exhaustive)**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Public Module Exports**

`create-cache.js` exports **one factory** (`createCache`) and also exposes it as the **default export**.

## **1.1 Export Surface Table**

| Export        | Type       | Purpose                                                                                                                                                    | Stable?     |
| ------------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| `createCache` | `function` | Creates a cache instance (ReactiveMap-powered) with TTL/SWR/LRU, dedupe, persistence, cross-tab sync, plugins, prefetching, and an SWR “resource” wrapper. | ✅ Confirmed |
| `default`     | `function` | Default export alias of `createCache`.                                                                                                                     | ✅ Confirmed |

> Note
> Everything else in this chapter describes the **object returned by `createCache()`**.

---

# **2. `createCache(opts?)`**

## **2.1 Signature**

```ts
type ScheduleMode = "microtask" | "raf" | "idle";

type CacheOptions = {
  keyEq?: (a: any, b: any) => boolean;
  hash?: (key: any) => string;

  ttl?: number;              // ms (default 0)
  swr?: number;              // ms (default 0)

  staleOnFocus?: boolean;    // default true
  staleOnReconnect?: boolean;// default true

  dedupeInterval?: number;   // ms (default 200)

  schedule?: { mode?: ScheduleMode; sliceMs?: number };

  persist?: boolean;         // default false
  persistKey?: string;       // default "rnr-cache"
  broadcast?: boolean;       // default false

  maxSize?: number;          // default 1000
  maxBytes?: number;         // default Infinity (estimated bytes)
  evictOnInit?: boolean;     // default true

  offline?: { 
    queue?: boolean;
    retry?: { backoff?: "backoff" | "fixed"; baseMs?: number; maxMs?: number };
  };

  plugins?: CachePlugin[];
  onError?: (err: any, ctx: any) => void;

  // Legacy compatibility aliases (normalized internally):
  max?: number;              // -> maxSize
  persistent?: boolean;      // -> persist
  namespace?: string;        // -> persistKey
  scheduleMode?: ScheduleMode;// -> schedule.mode
};

type CacheAPI = ReturnType<typeof createCache>;

declare function createCache(opts?: CacheOptions): CacheAPI;
export { createCache };
export default createCache;
```

## **2.2 What It Returns**

`createCache()` returns a **single cache instance** with:

* **Read APIs**: `get()`, `peek()`, `select()`
* **Write APIs**: `set()`, `del()`, `clear()`, `invalidate()`, `mutate()`
* **SWR / async helpers**: `prefetch()`, `resource()`
* **Subscriptions**: `subscribe()`
* **SSR**: `serialize()`, `hydrate()`
* **Observability**: `stats` (signals), `policy.value` (signal)
* **Compatibility aliases**: `value`, `info`

---

# **3. `CacheOptions` Deep Reference**

This section documents **exact option names**, **defaults**, and how they’re interpreted at runtime.

## **3.1 Options Table**

| Option                 | Type              |                 Default | Meaning                                                                                                        | Notes                                                                                                                                                            |
| ---------------------- | ----------------- | ----------------------: | -------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `keyEq`                | `(a,b)=>boolean`  |          `defaultKeyEq` | Equality function used for **event/key matching** in parts of the wrapper (subscriptions, resource meta sync). | ⚠️ Storage lookup is hash-based (ReactiveMap); `keyEq` does **not** control primary indexing. Make `keyEq` consistent with `hash` if you use non-primitive keys. |
| `hash`                 | `(key)=>string`   |           `defaultHash` | Converts a cache key into a stable string hash.                                                                | Default hash is **value-based** for arrays/objects via stable stringify (cycle-tolerant), not identity-based.                                                    |
| `ttl`                  | `number`          |                     `0` | Time-to-live in ms. `0` means “no expiry”.                                                                     | Internally coerced to 32-bit int. Values `<= 0` behave like “no TTL”.                                                                                            |
| `swr`                  | `number`          |                     `0` | Stale-while-revalidate window in ms.                                                                           | Only meaningful when `ttl > 0`.                                                                                                                                  |
| `staleOnFocus`         | `boolean`         |                  `true` | On focus/visibility, invalidates all keys to encourage background refresh.                                     | Browser-only events. See §3.4.                                                                                                                                   |
| `staleOnReconnect`     | `boolean`         |                  `true` | On `online`, invalidates all keys to encourage refresh.                                                        | Browser-only events.                                                                                                                                             |
| `dedupeInterval`       | `number`          |                   `200` | Dedupe window for `prefetch()` calls per key.                                                                  | Used in wrapper-level dedupe map.                                                                                                                                |
| `schedule.mode`        | `ScheduleMode`    |           `"microtask"` | Scheduling mode for internal time-slicing in the underlying store/queue.                                       | `"microtask"` is fastest; `"raf"`/`"idle"` reduce UI jank.                                                                                                       |
| `schedule.sliceMs`     | `number`          |                     `7` | Slice budget (clamped 3..50).                                                                                  | Larger = fewer yields; smaller = more responsive UI.                                                                                                             |
| `persist`              | `boolean`         |                 `false` | Enables persistence for the underlying store.                                                                  | Persistence driver selection is environment-dependent (see §3.3).                                                                                                |
| `persistKey`           | `string`          |           `"rnr-cache"` | Namespace key for persistence (and cross-tab channel naming).                                                  | Use per-app/per-feature to avoid collisions.                                                                                                                     |
| `broadcast`            | `boolean`         |                 `false` | Enables cross-tab sync (BroadcastChannel/localStorage events via ReactiveMap).                                 | Requires browser capabilities; best-effort.                                                                                                                      |
| `maxSize`              | `number`          |                  `1000` | LRU capacity (max entries).                                                                                    | Enforced in underlying ReactiveMap.                                                                                                                              |
| `maxBytes`             | `number`          |              `Infinity` | Soft memory budget (estimated). When exceeded, wrapper attempts to evict oldest keys first.                    | Estimation uses JSON/string length heuristics; treat as **approximate**.                                                                                         |
| `evictOnInit`          | `boolean`         |                  `true` | On creation, calls `clear("expired")`.                                                                         | Uses wrapper meta; persistence restore is time-sliced and may occur after init.                                                                                  |
| `offline.queue`        | `boolean`         |                 `false` | Enables creation of an internal offline queue used by `mutate()` when remote work is provided.                 | 🧪 The queue is created but not exposed; see §6.4 for practical implications.                                                                                    |
| `offline.retry.baseMs` | `number`          |       `500` (effective) | Base delay used when enqueueing offline mutate jobs.                                                           | Other retry fields exist but are not used by this module directly.                                                                                               |
| `plugins`              | `CachePlugin[]`   |                    `[]` | Plugin hooks for cache lifecycle and fetch events.                                                             | Plugin failures are swallowed; see §4.                                                                                                                           |
| `onError`              | `(err,ctx)=>void` | `console.error` wrapper | Central error handler.                                                                                         | Also forwards errors to plugin `onError` hook.                                                                                                                   |

### **3.2 Legacy Option Aliases (Backwards Compatibility)**

These legacy names are normalized **before** policy is computed:

| Legacy         | Maps To         | Behavior                                                                      |
| -------------- | --------------- | ----------------------------------------------------------------------------- |
| `max`          | `maxSize`       | If `max` is provided and `maxSize` is not, `maxSize = max`.                   |
| `persistent`   | `persist`       | If `persistent` is provided and `persist` is not, `persist = persistent`.     |
| `namespace`    | `persistKey`    | If `namespace` is provided and `persistKey` is not, `persistKey = namespace`. |
| `scheduleMode` | `schedule.mode` | If `scheduleMode` is provided and `schedule.mode` isn’t, it is applied.       |

> Tip
> Prefer the modern names in new code. The legacy aliases exist to keep older apps working.

### **3.3 Persistence Driver Selection**

When `persist: true`, the wrapper passes a persistence config to the underlying ReactiveMap:

* `driver: "idb"` **if `BroadcastChannel` exists**
* `driver: "localStorage"` otherwise
* `key: persistKey`
* `throttleMs: 240`

> Note
> The driver selection is **exactly** as above (it uses BroadcastChannel presence as a proxy signal). Persistence is best-effort: if the chosen backend is unavailable (e.g., IDB blocked), writes may silently fail in the lower layer.

### **3.4 Focus / Reconnect Invalidations**

If running in a browser-like environment where `addEventListener` exists:

* `visibilitychange` + `focus` will invalidate all keys when focus returns (`staleOnFocus: true`)
* `online` will invalidate all keys when connectivity returns (`staleOnReconnect: true`)

> Warning
> In worker-like environments that have `addEventListener` but **no `document`**, the `visibilitychange` handler would reference `document.visibilityState`. If you run in such an environment, set `staleOnFocus: false`.

---

# **4. Plugin System**

Plugins are passed via `opts.plugins` and are invoked through a small internal plugin bus.

## **4.1 `CachePlugin` Shape**

```ts
type CachePlugin = {
  name: string;

  onInit?: (ctx: { policy: any }) => void;

  onFetchStart?: (ctx: { key: any; reason?: string }) => void;
  onFetchEnd?: (ctx: { key: any; durationMs: number }) => void;

  onHit?: (ctx: { key: any; value: any }) => void;
  onMiss?: (ctx: { key: any }) => void;

  onSet?: (ctx: { key: any }) => void;
  onEvict?: (ctx: { key: any; prev?: any }) => void;

  onPersistRead?: (ctx: any) => void;   // not emitted by this module currently
  onPersistWrite?: (ctx: any) => void;  // not emitted by this module currently

  onError?: (error: any, ctx: any) => void;
};
```

## **4.2 Hook Call Sites (What You Actually Receive)**

| Hook           | When it fires                                                          | Payload (what the module passes)                           |
| -------------- | ---------------------------------------------------------------------- | ---------------------------------------------------------- |
| `onInit`       | Immediately after cache creation, after policy normalization           | `{ policy: <shallow copy of computed policy> }`            |
| `onHit`        | `get(key)` returns a non-`undefined` value                             | `{ key, value }`                                           |
| `onMiss`       | Underlying store emits a miss event                                    | `{ key }`                                                  |
| `onSet`        | Underlying store emits a set event                                     | `{ key }`                                                  |
| `onEvict`      | Underlying store emits a delete event                                  | `{ key, prev }`                                            |
| `onFetchStart` | `prefetch()` begins, or `resource()` begins a run                      | `{ key, reason }`                                          |
| `onFetchEnd`   | `prefetch()` or `resource()` ends                                      | `{ key, durationMs }`                                      |
| `onError`      | Underlying store error, `mutate()` remote error, or `resource()` error | `(error, ctx)` where `ctx` often includes `{ phase, key }` |

> Note
> The plugin bus is designed to be **non-fatal**: plugin exceptions are swallowed to avoid breaking runtime behavior.

---

# **5. Returned Cache API**

This is the object returned by `createCache()`. It is the primary API you use.

## **5.1 API Surface Table**

| Member       | Type                                                                                                       | Purpose                                                                        | Stable?                             |
| ------------ | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ----------------------------------- |
| `get`        | `(key:any, _opts?:any)=>any \| undefined`                                                                  | Read a value (touches LRU, respects TTL/SWR behavior in the underlying store). | ✅ Confirmed                         |
| `peek`       | `(key:any)=>any \| undefined`                                                                              | Read a value **without** touching LRU (reads per-key signal).                  | ✅ Confirmed                         |
| `select`     | `(key:any)=>Signal<any \| undefined>`                                                                      | Get a **reactive signal** for a key’s value.                                   | ✅ Confirmed                         |
| `set`        | `(key:any, value:any, metaOpt?:{ttl?:number,tags?:string[]})=>CacheAPI`                                    | Store a value with optional TTL override and tags.                             | ✅ Confirmed                         |
| `del`        | `(key:any)=>boolean`                                                                                       | Delete a key (legacy alias).                                                   | ✅ Confirmed                         |
| `invalidate` | `(arg:any)=>number`                                                                                        | Invalidate by key, by tag, or by predicate. Returns count invalidated.         | ✅ Confirmed                         |
| `clear`      | `(kind?:"all"\|"expired"\|"stale"\|"memory")=>void`                                                        | Clear entries (all/expired/stale).                                             | ✅ Confirmed                         |
| `prefetch`   | `(key:any, fetcher:(signal?:AbortSignal)=>Promise<any>, opts?:{ttl?:number,reason?:string})=>Promise<any>` | Fetch + populate (deduped).                                                    | ✅ Confirmed                         |
| `mutate`     | `(key:any, updater:any, metaOpt?:MutateOptions)=>Promise<any \| {ok:boolean,value?:any,error?:any}>`       | Optimistic update + optional remote side-effect.                               | ✅ Confirmed (offline queue path 🧪) |
| `resource`   | `(fetcher:(signal?:AbortSignal)=>Promise<any>, cfg:{key:any,ttl?:number,swr?:number})=>ResourceHandle`     | SWR resource wrapper with `read()` (Suspense-style).                           | ✅ Confirmed                         |
| `subscribe`  | `(pattern:any, cb:(e:any)=>void)=>()=>void`                                                                | Subscribe to set/update/delete/miss/revalidate events with key matching.       | ✅ Confirmed                         |
| `keys`       | `()=>Signal<readonly any[]>`                                                                               | Returns a signal of current keys (LRU order).                                  | ✅ Confirmed                         |
| `size`       | `Signal<number>`                                                                                           | Reactive size signal (count of entries).                                       | ✅ Confirmed                         |
| `serialize`  | `({filter}?:{filter?:(k:any,v:any,m:any)=>boolean})=>{v:number,entries:any[]}`                             | SSR snapshot exporter.                                                         | ✅ Confirmed                         |
| `hydrate`    | `(snap:{v:number,entries:any[]})=>void`                                                                    | SSR snapshot importer (time-sliced).                                           | ✅ Confirmed                         |
| `stats`      | `{ hits, misses, ... } (signals)`                                                                          | Reactive counters/gauges for observability.                                    | ✅ Confirmed                         |
| `policy`     | `{ value: Signal<object> }`                                                                                | Read-only-ish “policy view” signal for tooling/overlays.                       | ✅ Confirmed                         |
| `value`      | alias of `get`                                                                                             | Legacy convenience alias.                                                      | ✅ Confirmed                         |
| `info`       | `()=>{size:number, keys:any[]}`                                                                            | Convenience info snapshot.                                                     | ✅ Confirmed                         |

---

# **6. Method Reference**

## **6.1 `cache.get(key, _opts?)`**

### **Signature**

```ts
get(key: any, _opts?: any): any | undefined
```

### **Behavior**

* Delegates to the underlying ReactiveMap `get()`.
* **Touches LRU recency** (a read makes the key “most recently used”).
* If a value is found and is not `undefined`:

  * increments `stats.hits`
  * triggers plugin `onHit({ key, value })`
* If `undefined`, returns `undefined`.

> Warning
> `undefined` is treated as “not present”. If you `set(key, undefined)`, `get(key)` cannot distinguish that from “missing”.

### **Side Effects**

* Updates hit counters (wrapper-level).
* May cause background SWR revalidate scheduling in the underlying store if the key is stale and a fetcher is bound (depending on configuration).

### **Examples**

```js
import createCache from "./create-cache.js";

const cache = createCache({ ttl: 5_000 });

cache.set("user:1", { id: 1, name: "Ada" });

console.log(cache.get("user:1")); // -> { id: 1, name: "Ada" }
console.log(cache.get("missing")); // -> undefined
```

```js
// Demonstrate LRU “touch” behavior (conceptual):
// - get() touches recency, peek() does not.
cache.set("a", 1).set("b", 2).set("c", 3);

// Access "a" to make it MRU
cache.get("a");

// Keys order is managed in the underlying store.
// Read it via: cache.keys()()  (keys() returns signal, then call signal)
console.log(cache.keys()()); 
```

---

## **6.2 `cache.peek(key)`**

### **Signature**

```ts
peek(key: any): any | undefined
```

### **Behavior**

* Reads the per-key signal (`rx.select(key)()`) from the underlying store.
* Does **not** touch LRU recency.

### **Example**

```js
cache.set("token", "abc");

// peek() reads without recency side-effects
console.log(cache.peek("token")); // "abc"
```

---

## **6.3 `cache.select(key)`**

### **Signature**

```ts
select(key: any): Signal<any | undefined>
```

### **Behavior**

Returns a fine-grained signal for a specific key.

* Call the returned function to read: `cache.select(k)()`
* Subscribe via your reactive engine/effects as needed.

### **Example**

```js
import { effect } from "./reactivity.js";
import createCache from "./create-cache.js";

const cache = createCache();
cache.set("count", 1);

const countSig = cache.select("count");

effect(() => {
  console.log("count changed:", countSig());
});

cache.set("count", 2); // logs: count changed: 2
```

---

## **6.4 `cache.set(key, value, metaOpt?)`**

### **Signature**

```ts
set(
  key: any,
  value: any,
  metaOpt?: { ttl?: number; tags?: string[] }
): CacheAPI
```

### **Behavior**

* Stores a value for `key`.
* Allows per-write TTL override (`metaOpt.ttl`).
* Allows tags (`metaOpt.tags`) for tag-based invalidation in the underlying store.
* Returns the cache API for chaining.

### **Examples**

```js
cache
  .set("profile:1", { id: 1 }, { ttl: 30_000, tags: ["profile"] })
  .set("profile:2", { id: 2 }, { ttl: 30_000, tags: ["profile"] });
```

```js
// Tag invalidation
cache.invalidate("profile"); // invalidates all entries tagged "profile"
```

> Note
> Tags are passed to the underlying store. This wrapper also maintains its own lightweight meta tracking, but tag indexing is not re-implemented here.

---

## **6.5 `cache.del(key)` (legacy alias)**

### **Signature**

```ts
del(key: any): boolean
```

### **Behavior**

* Calls the underlying store delete (`rx.delete(key)`).
* Returns `true` if an entry existed and was removed; else `false`.

### **Example**

```js
cache.set("tmp", 123);
cache.del("tmp"); // true
cache.del("tmp"); // false
```

---

## **6.6 `cache.invalidate(arg)`**

### **Signature**

```ts
invalidate(arg: any): number
```

### **Accepted Forms**

* **Exact key**: `invalidate(key)`
* **Tag string**: `invalidate("tagName")`
* **Predicate**: `invalidate((key) => boolean)`

### **Return**

* Number of entries marked invalidated.

### **Example**

```js
// Invalidate by key
cache.invalidate("user:1");

// Invalidate by tag
cache.invalidate("profile");

// Invalidate by predicate
cache.invalidate((key) => String(key).startsWith("user:"));
```

> Warning
> Invalidation forces the underlying store’s expiry index for matches into the past.
> If your cache is configured with `ttl: 0` (no TTL), invalidation can cause the next `get()` to behave like a “drop and miss” for those keys.

---

## **6.7 `cache.clear(kind?)`**

### **Signature**

```ts
clear(kind?: "all" | "expired" | "stale" | "memory"): void
```

### **Behavior**

* `"all"` / `"memory"`:

  * clears the underlying store entirely
  * clears wrapper meta
  * resets wrapper `bytes` estimate to `0`
* `"expired"`:

  * scans current keys and deletes those whose wrapper meta shows expired
* `"stale"`:

  * deletes those inside the SWR stale window (expired but not beyond staleUntil)

### **Example**

```js
cache.clear();          // same as "all"
cache.clear("expired"); // remove entries past ttl
cache.clear("stale");   // remove entries within SWR window
```

---

## **6.8 `cache.prefetch(key, fetcher, opts?)`**

### **Signature**

```ts
prefetch(
  key: any,
  fetcher: (signal?: AbortSignal) => Promise<any>,
  opts?: { ttl?: number; reason?: string }
): Promise<any>
```

### **Behavior**

* Dedupe window per-key (`opts.dedupeInterval` policy):

  * If called again within the interval, returns the same in-flight Promise.
* Increments `stats.inflight` while running.
* Calls plugin hooks:

  * `onFetchStart({ key, reason })`
  * `onFetchEnd({ key, durationMs })`
* Writes result into cache (`rx.set`) with:

  * `ttl: opts.ttl ?? policy.ttl`

> Warning
> Despite the comment in the source, the current implementation does **not** auto-reuse a previously bound fetcher if you omit `fetcher`.
> If `fetcher` is missing, it rejects with `Error("no_fetcher")`.

### **Examples**

```js
await cache.prefetch(
  "user:1",
  async (signal) => {
    const res = await fetch("/api/users/1", { signal });
    return res.json();
  },
  { ttl: 10_000, reason: "route-enter" }
);

console.log(cache.get("user:1"));
```

```js
// Dedupe: multiple calls in the window share the same promise
const p1 = cache.prefetch("cfg", () => fetch("/api/cfg").then(r => r.json()));
const p2 = cache.prefetch("cfg", () => fetch("/api/cfg").then(r => r.json()));

console.log(p1 === p2); // true (within dedupe interval)
```

---

## **6.9 `cache.mutate(key, updater, metaOpt?)`**

### **Signature**

```ts
type MutateOptions = {
  ttl?: number;
  tags?: string[];

  remote?: (optimistic: any, prev: any) => Promise<any>;

  conflict?: "server-wins" | "client-wins" | "merge";
  merge?: (prev: any, optimistic: any, server: any) => any;

  rollbackOnError?: boolean; // default true
};

mutate(
  key: any,
  updater: any | ((prev: any) => any),
  metaOpt?: MutateOptions
): Promise<
  // If no remote:
  any
  // If remote:
  | { ok: true; value: any }
  | { ok: false; error: any }
>
```

### **Behavior**

1. Reads the previous value via `peek(key)`.
2. Computes an optimistic value:

   * if `updater` is a function: `updater(prev)`
   * else: `updater`
3. Writes optimistic value into cache immediately.
4. If `metaOpt.remote` is not provided:

   * resolves to the optimistic value
5. If `metaOpt.remote` is provided:

   * executes it as `remote(optimistic, prev)`
   * applies server result using conflict strategy:

     * `"client-wins"`: keep optimistic
     * `"server-wins"`: overwrite with server
     * `"merge"`: if `merge()` provided, uses `merge(prev, optimistic, server)`
6. On remote error:

   * rolls back to `prev` unless `rollbackOnError === false`
   * calls `onError(err, { phase: "mutate" })` and plugin `onError(err, { phase: "mutate", key })`
   * returns `{ ok:false, error }`

### **Examples**

```js
// Optimistic-only (no remote)
await cache.mutate("likes:post:1", (prev = 0) => prev + 1);
console.log(cache.get("likes:post:1")); // incremented
```

```js
// Optimistic + remote “server-wins”
const res = await cache.mutate(
  "profile:1",
  (prev) => ({ ...prev, displayName: "Ada" }),
  {
    remote: async (optimistic) => {
      const r = await fetch("/api/profile/1", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(optimistic),
      });
      return r.json(); // server canonical
    },
    conflict: "server-wins",
  }
);

if (res.ok) console.log("server saved:", res.value);
else console.error("save failed:", res.error);
```

> Warning — Offline queue mode is not a full replay solution by itself
> If `opts.offline.queue === true`, `mutate()` enqueues a `kind:"custom"` job into an internal offline queue.
> This module does **not** expose that queue instance, and it does **not** register a custom dispatcher here.
> In practice, treat `offline.queue` as **🧪 Experimental** unless your wider runtime already wires custom offline-queue dispatch.

---

## **6.10 `cache.resource(fetcher, cfg)`**

This is the SWR “resource handle” wrapper. It uses shared cache storage, but exposes a Suspense-style API.

### **Signature**

```ts
type ResourceStatus = "idle" | "loading" | "success" | "error" | "refreshing";

type ResourceHandle = {
  data: Signal<any | undefined>;
  error: Signal<any>;
  status: Signal<ResourceStatus>;

  refreshedAt: Signal<number>;
  expiresAt: Signal<number>;
  isStale: Signal<boolean>; // computed

  read(): any;                 // throws Promise while loading; throws error on error
  refresh(reason?: string): Promise<any>;
  cancel(): void;

  mutate(patch: any, mopts?: MutateOptions): Promise<any>;

  subscribe(cb: (state: { data?: any; error?: any; status: ResourceStatus }) => void): () => void;
};

resource(
  fetcher: (signal?: AbortSignal) => Promise<any>,
  cfg: { key: any; ttl?: number; swr?: number }
): ResourceHandle
```

### **Behavior Highlights**

* `data` is backed by `cache.select(cfg.key)` (shared storage).
* `read()`:

  * returns value if present
  * **throws a Promise** if value is missing (Suspense-style)
  * throws error if status is `"error"`
* `refresh()` triggers fetch explicitly.
* A fetcher is also bound into the underlying store for background revalidation.

> Note
> The `cfg.swr` value is currently not used to reconfigure the underlying store per-resource. SWR behavior is primarily controlled by the cache-level policy passed to `createCache()`.

### **Examples**

```js
const user = cache.resource(
  async (signal) => fetch("/api/users/1", { signal }).then(r => r.json()),
  { key: "user:1", ttl: 10_000 }
);

// Imperative consumption:
await user.refresh();
console.log(user.data()); // user object
```

```js
// Suspense-style consumption:
function renderUser() {
  try {
    const u = user.read(); // returns data OR throws a Promise OR throws an Error
    return `Hello ${u.name}`;
  } catch (thrown) {
    if (thrown && typeof thrown.then === "function") {
      // Promise: show loading UI, then retry render
      thrown.then(() => console.log("ready, re-render now"));
      return "Loading...";
    }
    // Error
    return "Error loading user";
  }
}

console.log(renderUser());
```

---

## **6.11 `cache.subscribe(pattern, cb)`**

### **Signature**

```ts
subscribe(
  pattern: any | string | ((key:any, value:any) => boolean),
  cb: (event: {
    type: "set" | "update" | "delete" | "revalidate" | "miss";
    key: any;
    value?: any;
    prev?: any;
    reason?: string;
  }) => void
): () => void
```

### **Pattern Matching Rules**

* If `pattern` is a function: `pattern(key, value)` must return truthy.
* If `pattern` is a string: it’s treated as a glob (`*` wildcard) matched against `String(key)`.
* Otherwise: it is treated as an exact key and compared using `policy.keyEq(key, pattern)`.

### **Example**

```js
// Subscribe to all user:* keys
const off = cache.subscribe("user:*", (e) => {
  console.log("user event:", e.type, e.key);
});

cache.set("user:1", { id: 1 });
cache.del("user:1");

off();
```

---

## **6.12 `cache.keys()` and `cache.size`**

### **Signatures**

```ts
keys(): Signal<readonly any[]>
size: Signal<number>
```

### **Usage**

```js
const keysSig = cache.keys();
console.log(keysSig());  // current keys (LRU order)

console.log(cache.size()); // current count
```

---

## **6.13 `cache.serialize({ filter }?)` and `cache.hydrate(snap)`**

### **Signatures**

```ts
serialize(opts?: {
  filter?: (primKey: any, value: any, meta: any) => boolean
}): { v: number; entries: any[] }

hydrate(snap: { v: number; entries: any[] }): void
```

### **Important Serialization Semantics**

* Snapshot is delegated to the underlying store (`toJSON()` / `fromJSON()`).
* Each entry is shaped like: `[primKey, value, meta]`

  * `primKey` is only present for **primitive keys**
  * Non-primitive keys serialize as `primKey = undefined` and rely on `meta.h` (hash)

> Warning
> If you cache values that are not JSON-serializable (functions, DOM nodes, cyclic objects), persistence/serialization may be lossy or fail silently in lower layers. Prefer serializable data for SSR snapshots.

### **Example**

```js
// Server-side: serialize
const snap = cache.serialize({
  filter: (k, v, m) => m?.tags?.includes?.("ssr") // best-effort: depends on meta format
});

// Send snap to client somehow...
```

```js
// Client-side: hydrate
cache.hydrate(window.__CACHE_SNAP__);
```

---

## **6.14 `cache.stats` and `cache.policy.value`**

### **`stats`**

`cache.stats` is a collection of **signals**:

* `hits`, `misses`
* `evictions`, `expirations`, `revalidations`
* `inflight`
* `bytes` (estimated)
* `sets`, `updates`
* `persistReads`, `persistWrites` (present but not actively incremented by this module)

```js
console.log("hits:", cache.stats.hits());
console.log("inflight:", cache.stats.inflight());
```

### **`policy`**

`cache.policy.value` is a signal containing a **live view** of effective policy fields (for overlays/devtools):

```js
console.log(cache.policy.value());
```

> Note
> Updating `cache.policy.value.set(...)` only updates the signal value. It does **not** reconfigure the cache instance’s internal policy.

---

# **7. Edge Cases & API Guarantees**

## **7.1 `undefined` Is “Missing”**

* `get()` treats `undefined` as a miss.
* Avoid caching `undefined` if you need a meaningful stored value.

## **7.2 Hashing vs Key Equality Must Agree**

Default behavior is **value-based hashing** for arrays/objects, but `keyEq` defaults to referential equality for non-arrays.

If you pass object keys like:

```js
cache.set({ a: 1 }, "X");
console.log(cache.get({ a: 1 })); // may hit due to hash equality
```

You can get surprising behavior in places that use `keyEq` (subscriptions, resource key matching).

> Tip
> If you use structural hashing for object keys, also provide a structural `keyEq` (or just don’t use object keys).

## **7.3 Abort Signals Are Best-Effort**

* `prefetch()` passes an `AbortSignal` to your fetcher.
* `resource.cancel()` aborts its current `AbortController`.
* Background SWR revalidation binding depends on the underlying store and may not propagate abort signals.

## **7.4 Browser Event Hooks**

If you don’t want global invalidations on focus/online, disable:

```js
createCache({
  staleOnFocus: false,
  staleOnReconnect: false,
});
```

---

# **8. Chapter Summary**

In this chapter you now have the **complete, code-truth API reference** for:

* `createCache(opts?)` (including normalized legacy options)
* Cache plugins + hook payload shapes
* Every method/property on the returned cache instance
* SSR snapshot semantics
* Observability signals (`stats`) and policy view (`policy.value`)
* Critical edge cases around `undefined`, hashing, and environment support

---

Reply: “Begin Chapter 6” to continue.

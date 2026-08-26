# **RawNode Reactive — create-cache.js Documentation**

## **CHAPTER 13 — Reference Appendix**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Glossary (Module-Specific Terms)**

This appendix uses terms exactly as they behave in `create-cache.js` (and the underlying `reactive-map.js`).

| Term                               | Meaning in this module                                                                                                                                                                                  |       |                                                                                                     |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- | --------------------------------------------------------------------------------------------------- |
| **Cache**                          | The object returned by `createCache(opts)`. A facade over a `ReactiveMap`, plus stats, plugins, deduped prefetch, SSR snapshotting, and an SWR-friendly `resource()` wrapper. ✅ Confirmed               |       |                                                                                                     |
| **Key**                            | Any JS value used to identify an entry. Keys are “normalized” internally by a `hash(key)` function into a string key. ✅ Confirmed                                                                       |       |                                                                                                     |
| **`hash(key)`**                    | A function that converts any key into a stable string ID. Default hash tags primitives and uses a deterministic `stableStringify()` for arrays/objects. ✅ Confirmed                                     |       |                                                                                                     |
| **`keyEq(a,b)`**                   | A comparison function used for *key matching* (not storage lookup). Default: shallow array equality; else strict `===`. ✅ Confirmed                                                                     |       |                                                                                                     |
| **TTL** (*time to live*)           | `ttl` (ms). If `ttl > 0`, data is considered expired after `refreshedAt + ttl`. Storage-level TTL/SWR enforcement is delegated to `ReactiveMap.get()`. ✅ Confirmed                                      |       |                                                                                                     |
| **SWR** (*stale while revalidate*) | `swr` (ms). During `(ttl, ttl+swr]` window, stale entries may be served while a background revalidation is queued (if a fetcher is bound). ✅ Confirmed (implemented in `reactive-map.js`)               |       |                                                                                                     |
| **Invalidate**                     | Marks entries as stale to “nudge” revalidation on next access (or background sweeps). `cache.invalidate(arg)` delegates to `rx.invalidate(arg)`. ✅ Confirmed                                            |       |                                                                                                     |
| **Tag**                            | Optional string labels stored per entry. Used for invalidation by tag and (in `ReactiveMap`) tag index membership. ✅ Confirmed                                                                          |       |                                                                                                     |
| **LRU** (*least recently used*)    | `ReactiveMap` keeps insertion order as recency order; reads (`get`) “touch” items. Eviction removes the oldest when capacity exceeded. ✅ Confirmed                                                      |       |                                                                                                     |
| **Dedupe window**                  | `dedupeInterval` (ms). `cache.prefetch()` calls within this window return the same in-flight Promise for that key. ✅ Confirmed                                                                          |       |                                                                                                     |
| **Scheduler mode**                 | `schedule.mode`: `'microtask'                                                                                                                                                                           | 'raf' | 'idle'`. Passed through into `ReactiveMap` time slicing to prevent long blocking tasks. ✅ Confirmed |
| **Slice budget**                   | `schedule.sliceMs` (3–50ms). Caps time per cooperative chunk in background work. ✅ Confirmed                                                                                                            |       |                                                                                                     |
| **Persistence**                    | `persist` enables `ReactiveMap` persistence using either `localStorage` or IndexedDB (IDB). `create-cache.js` chooses driver `'idb'` when `BroadcastChannel` exists, else `'localStorage'`. ✅ Confirmed |       |                                                                                                     |
| **Broadcast / cross-tab sync**     | `broadcast` enables cross-tab propagation via `BroadcastChannel` (or best-effort mechanisms inside `ReactiveMap`). ✅ Confirmed                                                                          |       |                                                                                                     |
| **`resource(fetcher, cfg)`**       | Cache-level SWR “resource handle” that exposes signals (`data`, `error`, `status`, `isStale`) + `read()` that throws a Promise when not ready (Suspense-style). ✅ Confirmed                             |       |                                                                                                     |
| **Optimistic mutation**            | `cache.mutate(key, updater, metaOpt)` writes an optimistic value immediately, then optionally runs a remote side-effect and resolves conflicts. ✅ Confirmed                                             |       |                                                                                                     |
| **Conflict policy**                | `metaOpt.conflict`: `'server-wins'` (default), `'client-wins'`, `'merge'`. ✅ Confirmed                                                                                                                  |       |                                                                                                     |
| **Offline queue**                  | Optional integration via `createOfflineQueue()` when `opts.offline.queue === true`. Used during `mutate()` to enqueue a “custom” job. ✅ Confirmed                                                       |       |                                                                                                     |
| **Stats signals**                  | `cache.stats.*` are fine-grained signals (callables) tracking counts and gauges (hits, misses, inflight, etc.). ✅ Confirmed                                                                             |       |                                                                                                     |

> Note: “Confirmed” means the behavior is directly visible in `create-cache.js` and/or the included `reactive-map.js` dependency.

---

# **2. Events, Hooks, and Payload Shapes**

## **2.1 Cache-Level Subscription Events (`cache.subscribe`)**

`cache.subscribe(pattern, cb)` calls `cb(event)` for the following `event.type` values:

### **Event union (TypeScript-style)**

```ts
type CacheSubscribeEvent =
  | { type: "set"; key: any; value: any }
  | { type: "update"; key: any; value: any }
  | { type: "delete"; key: any; prev: any }
  | { type: "revalidate"; key: any; reason?: string }
  | { type: "miss"; key: any };
```

### **When each fires**

|       `type` | Trigger                                                             | Notes                                                                                                             |
| -----------: | ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
|        `set` | When the underlying `ReactiveMap` emits `"set"`. ✅ Confirmed        | In `ReactiveMap`, `"set"` fires even when updating an existing key; an `"update"` event may also fire after it.   |
|     `update` | When the underlying `ReactiveMap` emits `"update"`. ✅ Confirmed     | In `ReactiveMap.set()`, `"update"` fires only if there was a previous value.                                      |
|     `delete` | When the underlying `ReactiveMap` emits `"delete"`. ✅ Confirmed     | Includes explicit deletes, clears, expirations, and LRU evictions (because those all go through internal delete). |
| `revalidate` | When the underlying `ReactiveMap` emits `"revalidate"`. ✅ Confirmed | This is a *signal* that revalidation was queued, not that it completed.                                           |
|       `miss` | When the underlying `ReactiveMap` emits `"miss"`. ✅ Confirmed       | Misses are emitted when a key is absent or hard-expired.                                                          |

### **Pattern matching rules**

`pattern` may be:

* **Exact key**: matched via `policy.keyEq(k, pattern)` ✅ Confirmed
* **Glob string**: `"user:*"` → converted to RegExp and tested against `String(key)` ✅ Confirmed
* **Predicate function**: `(key, value) => boolean` ✅ Confirmed

> Warning: For `type: "miss"`, the matcher is called without a value (`match(key)`), so predicate functions receive `value === undefined` for misses. ✅ Confirmed

### **Example: subscribe to a key**

```js
import { createCache } from "./create-cache.js";

const cache = createCache();

const off = cache.subscribe("profile", (e) => {
  console.log("[profile event]", e.type, e);
});

cache.set("profile", { id: 1, name: "Ada" });
cache.set("profile", { id: 1, name: "Ada Lovelace" }); // likely "set" + "update"
cache.del("profile");

off(); // stop listening
```

### **Example: subscribe with a glob**

```js
const off = cache.subscribe("user:*", (e) => {
  console.log("[user:*]", e.type, e.key);
});

cache.set("user:1", { id: 1 });
cache.set("user:2", { id: 2 });
cache.clear(); // will emit delete events from ReactiveMap
```

> Note: Glob patterns are matched against `String(key)`. If your keys are objects, their string form is usually `"[object Object]"` unless you use a custom key type with a meaningful `toString()`.

---

## **2.2 Resource Subscription Events (`cache.resource(...).subscribe`)**

A resource handle returned by `cache.resource(fetcher, cfg)` exposes:

```ts
type ResourceSnapshot = {
  data: any;                   // value or undefined
  error?: any;                 // error when status === "error"
  status: "idle" | "loading" | "success" | "error" | "refreshing";
};
```

### **When resource subscribers are notified**

The resource subscribes to underlying `ReactiveMap` `"set"`, `"update"`, and `"delete"` events for its configured key and calls your callback with snapshots. ✅ Confirmed

```js
const userRes = cache.resource(
  async () => ({ id: 1, name: "Ada" }),
  { key: "user:1", ttl: 30_000 }
);

const off = userRes.subscribe((snap) => {
  console.log("[resource]", snap.status, snap.data);
});

try {
  // If not in cache yet, read() throws a Promise:
  userRes.read();
} catch (p) {
  await p;
  console.log("Now ready:", userRes.read());
}

off();
```

---

## **2.3 Cache Plugins (Hook Names + Context)**

Plugins are passed as `opts.plugins = [plugin1, plugin2, ...]`. A plugin is a plain object with hook functions.

### **Hook call behavior**

* Hooks are invoked via an internal bus that **swallows exceptions** (plugin errors never crash cache operations). ✅ Confirmed
* If a hook returns `false`, the bus stops calling remaining plugins for that hook. ✅ Confirmed
* **Returning `false` does not cancel cache work**, because this module does not use the return value to abort operations. ✅ Confirmed

### **Hooks this module actually calls**

| Hook                  | Called by `create-cache.js`?                    | When                                                                    |
| --------------------- | ----------------------------------------------- | ----------------------------------------------------------------------- |
| `onInit(ctx)`         | ✅ Confirmed                                     | Once during `createCache()` initialization.                             |
| `onSet(ctx)`          | ✅ Confirmed                                     | When underlying map emits `"set"`.                                      |
| `onEvict(ctx)`        | ✅ Confirmed *(but “evict” means “delete” here)* | When underlying map emits `"delete"` (includes clears/expirations/LRU). |
| `onHit(ctx)`          | ✅ Confirmed                                     | When `cache.get(key)` returns a non-`undefined` value.                  |
| `onMiss(ctx)`         | ✅ Confirmed                                     | When underlying map emits `"miss"`.                                     |
| `onFetchStart(ctx)`   | ✅ Confirmed                                     | At the start of `prefetch()` and resource fetch runs.                   |
| `onFetchEnd(ctx)`     | ✅ Confirmed                                     | After `prefetch()` and resource fetch completes (success or failure).   |
| `onError(error, ctx)` | ✅ Confirmed                                     | On ReactiveMap errors, mutate errors, and resource errors.              |

### **Hooks declared in typedef but NOT emitted here**

These appear in the `CachePlugin` typedef, but are not invoked in the current `create-cache.js` implementation:

* `onPersistRead(ctx)` ⚠️ Not emitted by this module
* `onPersistWrite(ctx)` ⚠️ Not emitted by this module
* `onFetchStart/onFetchEnd` **are** emitted; persist hooks are not.

> Note: The file contains a comment about “best effort snapshots around rx.persist”, but no actual persist-read/write hook calls are performed in the module.

### **Context payloads (what you actually receive)**

The module passes different shapes per hook:

```ts
// onInit
{ policy: { ...normalizedPolicy } }

// onSet / onMiss
{ key: any }  // onSet only includes key (not value)

// onHit
{ key: any, value: any }

// onEvict (triggered on "delete")
{ key: any, prev: any }

// onFetchStart
{ key: any, reason: string }

// onFetchEnd
{ key: any, durationMs: number }

// onError
(error: any, ctx: any)
// ctx is best-effort and can include { phase, key } or ReactiveMap error context.
```

---

## **2.4 Browser Event Triggers**

If `addEventListener` exists (browser runtime), and options allow it:

* `visibilitychange` + `focus` → `rx.invalidate(() => true)` when `staleOnFocus !== false` ✅ Confirmed
* `online` → `rx.invalidate(() => true)` when `staleOnReconnect !== false` ✅ Confirmed

These are SWR-friendly nudges: they mark everything stale so the next access can revalidate (if fetchers are bound).

---

# **3. Lifecycle Phases and Internal State Transitions**

This is the “mental map” of what happens across operations, focusing on the phases you can observe via hooks, stats, and subscriptions.

## **3.1 Cache Initialization Phases**

Order (high-level):

1. **Normalize options**

   * Applies legacy aliases: `max → maxSize`, `persistent → persist`, `namespace → persistKey`, `scheduleMode → schedule.mode`. ✅ Confirmed
2. **Build policy**

   * Defaults: `staleOnFocus=true`, `staleOnReconnect=true`, `dedupeInterval=200`, `maxSize=1000`, `persist=false`, `broadcast=false`. ✅ Confirmed
3. **Create plugin bus**

   * Calls `onInit({ policy })`. ✅ Confirmed
4. **Create underlying ReactiveMap**

   * Passes capacity/ttl/swr/scheduler/hash/keyEq/persist/crossTab/metrics/onError. ✅ Confirmed
5. **Attach event taps**

   * Listens to ReactiveMap events to update signals & call plugin hooks. ✅ Confirmed
6. **Evict on init**

   * If `evictOnInit !== false`, calls `clear("expired")`. ✅ Confirmed
7. **Attach focus/online listeners**

   * If enabled, invalidates cache on focus/visibility/online. ✅ Confirmed

---

## **3.2 Prefetch Lifecycle (Deduped)**

Observable phases:

1. Dedupe check (if in-window, returns existing Promise)
2. `inflight += 1`
3. Plugin `onFetchStart({ key, reason })`
4. Optional `rx.bindFetcher(key, fetcher)` (to allow ReactiveMap SWR background revalidations)
5. `fetcher(signal)` runs
6. On success → `rx.set(key, value, { ttl })`
7. `onFetchEnd({ key, durationMs })`
8. `inflight -= 1`, dedupe cleared, fetcher unbound

✅ Confirmed

---

## **3.3 Resource Lifecycle (SWR handle)**

A resource maintains:

* `data = rx.select(key)` (signal)
* `status` transitions: `"idle" → "loading" → "success"` or `"idle" → "loading" → "error"`
* Refresh transitions: `"success" → "refreshing" → "success"` (or `"error"`) ✅ Confirmed

The special part:

* `read()` throws a Promise when `data()` is `undefined`. ✅ Confirmed
* `read()` throws an error when `status() === "error"`. ✅ Confirmed

---

## **3.4 Optimistic Mutation Lifecycle**

`cache.mutate(key, updater, metaOpt)`:

1. Reads `prev = cache.peek(key)`
2. Applies optimistic value immediately: `cache.set(key, optimistic)`
3. If no `metaOpt.remote`, returns optimistic immediately ✅ Confirmed
4. Else runs `remote(optimistic, prev)`:

   * On success: applies result using conflict policy:

     * `"server-wins"` (default): overwrite with server
     * `"client-wins"`: keep optimistic
     * `"merge"`: call `metaOpt.merge(prev, optimistic, serverVal)` and set that result ✅ Confirmed
   * On error:

     * If `rollbackOnError !== false`, restores `prev`
     * Calls `policy.onError(e, { phase: "mutate" })` and plugin `onError(e, { phase:"mutate", key })` ✅ Confirmed

### **Offline queue integration nuance**

If `opts.offline.queue === true`, the module enqueues a **custom** job in the offline queue. ✅ Confirmed

⚠️ Needs verification (integration expectation): This module enqueues a job with payload `{ type: "cache:mutate", ... }`, but does **not** provide a dispatcher/handler for processing that payload within this module. In the provided `offline-queue.js`, `kind:"custom"` dispatch requires a plugin hook (`onCustomDispatch`) *to do real work*. Without such a plugin elsewhere, the queued job is primarily useful for offline gating/retry bookkeeping rather than replaying the remote mutation by itself.

---

# **4. State Shape Snapshots (Public + Observable)**

## **4.1 The Cache API Object Shape**

`createCache()` returns an object with these stable keys (public surface):

```ts
type CacheApi = {
  // core
  get(key:any): any | undefined;
  peek(key:any): any | undefined;
  set(key:any, value:any, metaOpt?: { ttl?:number; tags?:string[] }): CacheApi;
  mutate(key:any, updater:any, metaOpt?: any): Promise<any>;

  // staleness + fetch
  invalidate(arg:any): number;
  prefetch(key:any, fetcher?: (signal?:AbortSignal)=>Promise<any>, opts?: { ttl?:number; reason?:string }): Promise<any>;

  // structure
  keys(): (() => readonly any[]);
  size: (() => number);
  clear(kind?: "all"|"expired"|"stale"|"memory"): void;

  // resource handle
  resource(fetcher: Function, cfg: any): ResourceHandle;

  // observe
  subscribe(pattern:any, cb: Function): () => void;

  // SSR snapshot
  serialize(opts?: { filter?: Function }): { v:number; entries:any[] };
  hydrate(snap: { v:number; entries:any[] }): void;

  // introspection
  policy: { value: (() => any) };
  stats: Record<string, (() => number)>;

  // legacy/aliases
  del(key:any): boolean;
  value(key:any): any | undefined;
  info(): { size:number; keys:any[] };

  // fine-grained select
  select(key:any): (() => any | undefined);
};
```

✅ Confirmed (shape reflects the literal object returned by the module)

---

## **4.2 Policy “Live View” Snapshot**

`cache.policy.value` is a **signal** that returns:

```js
{
  ttl: number,
  swr: number,
  dedupeInterval: number,
  schedule: { mode: "microtask" | "raf" | "idle", sliceMs: number },
  maxSize: number,
  maxBytes: number | Infinity,
  persist: boolean,
  broadcast: boolean
}
```

✅ Confirmed

Usage:

```js
const pol = cache.policy.value();
console.log("ttl:", pol.ttl, "swr:", pol.swr);
```

---

## **4.3 Stats Snapshot**

Each stat is a **signal**; read via `cache.stats.hits()` etc.

```js
const snapshot = {
  hits: cache.stats.hits(),
  misses: cache.stats.misses(),
  evictions: cache.stats.evictions(),
  expirations: cache.stats.expirations(),
  revalidations: cache.stats.revalidations(),
  inflight: cache.stats.inflight(),
  bytes: cache.stats.bytes(),
  sets: cache.stats.sets(),
  updates: cache.stats.updates(),
  persistReads: cache.stats.persistReads(),
  persistWrites: cache.stats.persistWrites(),
};
```

✅ Confirmed

> Note: In the current implementation, `persistReads` / `persistWrites` are present but not actively incremented in this module (they remain at their initial values). ✅ Confirmed

---

## **4.4 SSR Snapshot Shape (`serialize()` / `hydrate()`)**

### **Serialized snapshot**

`cache.serialize()` returns:

```ts
type CacheSnapshot = {
  v: number;       // ReactiveMap snapshot version
  entries: any[];  // array of [primKey, value, meta]
};
```

✅ Confirmed

The underlying entry shape (from `ReactiveMap.toJSON()`) is:

```ts
type RxEntry = [
  primKey: string | number | boolean | null | undefined, // primitives only; else undefined
  value: any,
  meta: { h: string; ts: number; ttl: number; swr: number; tags: string[] }
];
```

✅ Confirmed (from included `reactive-map.js`)

### **Hydration**

`cache.hydrate(snapshot)` calls `rx.fromJSON({ version: snapshot.v, entries: snapshot.entries }, { sliced: true })`. ✅ Confirmed

> Warning (important for object keys):
> `ReactiveMap.toJSON()` only stores primitive keys directly. For non-primitive keys, the snapshot stores `primKey === undefined` and relies on `meta.h` (the hash string). On hydrate, the stored key becomes the hash string, **not your original object**. ✅ Confirmed
>
> Practical effect: you can still `cache.get(originalObjectKey)` *if* your `hash()` is deterministic (the default in `create-cache.js` is), but `cache.keys()()` will show hash strings for those hydrated entries.

### **Example snapshot**

```js
const cache = createCache({ ttl: 1000, persist: false });

cache.set("user:1", { id: 1 });
cache.set({ complex: ["key"] }, { ok: true });

const snap = cache.serialize();
console.log(snap.v);        // usually 1
console.log(snap.entries);  // [ [ "user:1", {...}, {...meta} ], [ undefined, {...}, {h:"o:{...}", ...} ] ]

// later…
cache.hydrate(snap);
```

---

## **4.5 Internal State Shapes (Not Public, But Useful for Debugging)**

These structures exist inside the closure and are **not directly accessible** from the returned API:

* `meta: Map<string, { ts, ttl, swr, expiresAt, staleUntil, sizeBytes, tags? }>` ✅ Confirmed
* `dedupe: Map<string, { p: Promise<any>, at: number, ac: AbortController|null }>` ✅ Confirmed

> Note: Because these are private, the supported way to observe behavior is via `cache.subscribe(...)`, `cache.stats.*`, and plugins.

---

# **5. Quick Reference: “What Fires When?”**

If you’re instrumenting the cache, this is the shortest reliable mapping:

| Action                                    | Subscribe event(s)           | Plugin hook(s)               | Stats signal(s)                                              |
| ----------------------------------------- | ---------------------------- | ---------------------------- | ------------------------------------------------------------ |
| `cache.get(k)` hit                        | *(none)*                     | `onHit({key,value})`         | `hits += 1`                                                  |
| `cache.get(k)` miss                       | `miss`                       | `onMiss({key})`              | `misses += 1`                                                |
| `cache.set(k,v)`                          | `set` *(and maybe `update`)* | `onSet({key})`               | `sets += 1`                                                  |
| entry removed (delete/clear/expire/evict) | `delete`                     | `onEvict({key,prev})`        | `evictions += 1` *(and maybe `expirations += 1` if expired)* |
| `cache.prefetch(k, fetcher)`              | *(none by default)*          | `onFetchStart`, `onFetchEnd` | `inflight` gauge changes                                     |
| background SWR revalidate queued          | `revalidate`                 | *(none)*                     | `revalidations += 1`                                         |

✅ Confirmed mapping, with the caveat that `"delete"` is a broad “removal” event in this module.

---

# **6. Chapter Summary**

This appendix gives you the “wiring diagram” of:

* The exact **event types** you can observe (`subscribe`)
* The exact **plugin hooks** this module actually calls (and which are only declared)
* The **resource** snapshot contract and Suspense-style `read()`
* The **SSR snapshot shape** and its implications for non-primitive keys
* The “observable state” surfaces: `policy.value`, `stats.*`, `size`, `keys()`, and `select(key)`

---

Reply: **“Begin Chapter 14”** to continue.

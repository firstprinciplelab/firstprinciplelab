# **RawNode Reactive — `resources/assets/js/reactive/libs/create-cache.js` Documentation**

## **CHAPTER 15 — Reference Appendix (Glossary, Events, State Shapes, Snapshots)**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Glossary (Module-Specific Terms)**

This chapter is a **reference appendix** for `create-cache.js` — a place to quickly look up terms, payload shapes, and “what exactly is emitted/returned”.

### **Core concepts**

* **Cache**
  The high-level facade returned by `createCache()`. Internally it delegates storage, TTL/SWR, LRU ordering, and persistence to a `ReactiveMap`.

* **ReactiveMap**
  The underlying engine created via `createReactiveMap()` (from `reactive-map.js`). It owns:

  * recency ordering (LRU)
  * TTL + SWR invalidation mechanics
  * per-key signals (`select(key)`)
  * persistence (localStorage / IndexedDB) and cross-tab (BroadcastChannel)

* **Key / Hash**

  * A **key** is what you pass to `get(key)`, `set(key, ...)`, `select(key)`, etc.

  * A **hash** is the string produced by `policy.hash(key)` and used as the internal map index.

  > Note
  > In this module, the default `hash()` is **structural** for arrays/objects via a “stable stringify” function (cycle-tolerant). That means two different objects with the same shape can hash the same.

* **TTL (Time To Live)**
  The “freshness window” for a value. After `ttl` ms, the entry becomes **expired**.

* **SWR (Stale While Revalidate)**
  The “stale window” after TTL expiration (for `swr` ms). During SWR, `ReactiveMap.get()` may **return stale data** and schedule a **background revalidation** (if a fetcher is bound).

* **Revalidation**
  A background refresh triggered by SWR expiration or explicit invalidation. In `create-cache.js`, revalidations happen via the underlying `ReactiveMap` **only if a fetcher is bound** for that key.

* **Dedupe window**
  `dedupeInterval` (default `200ms`) is used by `prefetch()` to prevent duplicate concurrent fetches for the same hashed key.

* **Cross-tab**
  When enabled via `broadcast: true`, the underlying `ReactiveMap` will attempt to synchronize changes between tabs using `BroadcastChannel` (best effort, environment dependent).

* **Persistence**
  When enabled via `persist: true`, the underlying `ReactiveMap` will store its snapshot periodically using:

  * `driver: "idb"` if `BroadcastChannel` exists (as written in this module)

  * otherwise `driver: "localStorage"`

  > Warning
  > The driver selection is **exactly** what the code does, even though it may look surprising: it chooses `"idb"` based on `BroadcastChannel` presence, not IndexedDB presence.

---

# **2. Event & Hook Reference**

`create-cache.js` has **two** “event surfaces”:

1. A **plugin hook bus** (`plugins`) — calls optional methods on your plugins.
2. A **runtime subscription API** (`cache.subscribe(pattern, cb)`) — emits normalized events derived from the internal `ReactiveMap`.

---

## **2.1 CachePlugin hooks (the `plugins` option)**

Plugins are plain objects with a required `name` and optional hook functions.

### Hook table

| Hook                  | Called when                                               | Payload (shape)       | Notes                                                                             |
| --------------------- | --------------------------------------------------------- | --------------------- | --------------------------------------------------------------------------------- |
| `onInit(ctx)`         | once during `createCache()`                               | `{ policy }`          | Called immediately after options normalization.                                   |
| `onFetchStart(ctx)`   | `prefetch()` begins OR `resource()` starts a run          | `{ key, reason }`     | `reason` is `"prefetch"`, `"first"`, `"refresh"`, `"read"`, `"manual"`, etc.      |
| `onFetchEnd(ctx)`     | `prefetch()` / `resource()` finishes                      | `{ key, durationMs }` | Called in a `.finally()`.                                                         |
| `onHit(ctx)`          | `get(key)` returns a defined value                        | `{ key, value }`      | Only for `get()`, not `peek()`.                                                   |
| `onMiss(ctx)`         | underlying map emits a miss                               | `{ key }`             | Misses come from the `ReactiveMap` miss event.                                    |
| `onSet(ctx)`          | underlying map emits a set event                          | `{ key }`             | Fired on `ReactiveMap` `"set"` (not `"update"`).                                  |
| `onEvict(ctx)`        | underlying map emits a delete event                       | `{ key, prev }`       | Fired on `"delete"` events (includes manual delete, eviction, expiration, clear). |
| `onError(error, ctx)` | `ReactiveMap` reports an error OR resource/mutate catches | `(error, ctx)`        | `ctx.phase` may be `"mutate"` or `"resource"`.                                    |
| `onPersistRead(ctx)`  | **Defined in typedef only**                               | —                     | 🧪 Not called by this module currently.                                           |
| `onPersistWrite(ctx)` | **Defined in typedef only**                               | —                     | 🧪 Not called by this module currently.                                           |

> Note
> Hook invocation is “never-throw”: the internal plugin bus **swallows plugin errors** to avoid breaking cache behavior.

---

## **2.2 Subscription events (`cache.subscribe(pattern, cb)`)**

`subscribe()` is a **consumer-facing** API that turns internal `ReactiveMap` events into a small set of event types.

### Event types you can receive

* `set`
* `update`
* `delete`
* `revalidate`
* `miss`

> Note
> You will **not** receive an explicit `expire` or `evict` event from `cache.subscribe()`. Those appear as `delete` events (because the cache listens to `ReactiveMap` `"delete"`).

---

# **3. `subscribe()` Payload Shapes**

The callback receives **one object** per event:

```ts
type CacheEvent =
  | { type: "set"; key: any; value: any }
  | { type: "update"; key: any; value: any }
  | { type: "delete"; key: any; prev: any }
  | { type: "revalidate"; key: any; reason?: string }
  | { type: "miss"; key: any };
```

### Matching behavior (`pattern`)

`pattern` may be:

* **exact key**: `cache.subscribe(key, cb)` → uses `policy.keyEq(eventKey, patternKey)`
* **glob string**: `cache.subscribe("user:*", cb)` → uses `globToRe(pattern).test(String(key))`
* **predicate function**: `cache.subscribe((key, value) => boolean, cb)`

> Warning
> For glob patterns, the code rebuilds the RegExp inside the matcher function call path (it uses `globToRe(pattern)` inside the match function). If you have a *very hot* subscription with lots of events, prefer a predicate function.

### Example: subscribe by glob

```js
import { createCache } from "./create-cache.js";

const cache = createCache();

const off = cache.subscribe("user:*", (ev) => {
  console.log("[cache event]", ev.type, ev.key);
});

cache.set("user:1", { name: "Ada" });
cache.set("post:1", { title: "Ignored" }); // doesn't match
off();
```

### Example: subscribe by predicate

```js
const off = cache.subscribe((key, value) => {
  return typeof key === "string" && key.startsWith("todos:");
}, (ev) => {
  console.log(ev);
});
```

---

# **4. Observable State Shapes (Signals You Can Read)**

This module uses **fine-grained signals** from `reactivity.js`. Many parts of the API are signals, which means:

* read: `sig()`
* write: `sig.set(next)` (only for writable signals)

---

## **4.1 `cache.policy.value`**

A signal containing a **read-only view** of effective policy (a subset of the full config):

```js
const p = cache.policy.value();
```

Shape:

```ts
{
  ttl: number,
  swr: number,
  dedupeInterval: number,
  schedule: { mode: "microtask" | "raf" | "idle", sliceMs: number },
  maxSize: number,
  maxBytes: number,
  persist: boolean,
  broadcast: boolean
}
```

> Note
> This is a “devtools friendly” signal snapshot. Mutating it does **not** reconfigure the cache.

---

## **4.2 `cache.stats`**

`cache.stats` is an object of **signals**:

```js
const s = cache.stats;

console.log("hits", s.hits());
console.log("misses", s.misses());
console.log("inflight", s.inflight());
```

Signals included:

* `hits`
* `misses`
* `evictions` *(counts `ReactiveMap` `"delete"` events; includes “evict”, “expire”, manual delete, and clear)*
* `expirations` *(counts `ReactiveMap` `"expire"` events only)*
* `revalidations`
* `inflight` *(fetches started by `prefetch()` / `resource()` only)*
* `bytes` *(estimated; see §7.2)*
* `persistReads` *(present but not actively incremented here)*
* `persistWrites` *(present but not actively incremented here)*
* `sets`
* `updates`

---

## **4.3 Key-level signals: `cache.select(key)`**

`select(key)` returns a **Signal** for that specific key.

```js
const userSig = cache.select("user:1");

console.log(userSig());       // read
// userSig.set(...)           // ❌ not writable (Signal comes from ReactiveMap; no `.set`)
```

> Tip
> `select(key)` is the lowest-level, most reactive way to “bind” UI to cache values without polling.

---

## **4.4 Structural signals: `cache.size` and `cache.keys()`**

* `cache.size` is a **Signal<number>**
* `cache.keys()` returns a **Signal<readonly any[]>**

```js
console.log("size =", cache.size());
console.log("keys =", cache.keys()());
```

---

# **5. SSR Snapshot Format (`serialize()` / `hydrate()`)**

This cache supports a minimal SSR/hydration story by delegating snapshotting to `ReactiveMap`.

## **5.1 `serialize({ filter }?)` return shape**

```ts
type CacheSnapshot = {
  v: number,                // version
  entries: Array<[any, any, any]> // forwarded from ReactiveMap
}
```

In practice:

* `v` is `snap.version` from `ReactiveMap.toJSON()`
* `entries` is `snap.entries` (or a filtered subset)

### Filter signature

```ts
filter?: (key, value, meta) => boolean
```

If it returns truthy, the entry is kept.

---

## **5.2 Entry shape (what’s inside `entries[]`)**

Each entry is:

```ts
[
  primKeyOrUndefined,
  value,
  meta
]
```

Where `meta` includes (from `ReactiveMap.toJSON()`):

```ts
{
  h: string,        // hash
  ts: number,       // stored timestamp
  ttl: number,
  swr: number,
  tags: string[]
}
```

---

## **5.3 Important key preservation rule**

`ReactiveMap.toJSON()` only preserves **primitive keys** (string/number/boolean/bigint/symbol/null/undefined).

* If your key is primitive → it is saved as `primKey`
* If your key is an object/array/function → `primKey` becomes `undefined` and only `meta.h` is persisted

On hydration (`hydrate()`), non-primitive keys are restored as:

* `key = meta.h` (a string hash)

### What this means for `create-cache.js`

✅ **Accessing values still works** after hydration for object keys, because:

* `get(objectKey)` hashes the object into the same `h`
* the underlying store is indexed by `h`

⚠️ **But `keys()` will now return hash strings** for those keys, not the original objects.

> Recommendation
> For SSR snapshots, prefer **string keys** (or other primitives) if you need to enumerate keys after hydration.

---

## **5.4 Example: serialize → embed → hydrate**

```js
// server-side render phase (or before navigation)
const snap = cache.serialize({
  filter: (key, value, meta) => typeof key === "string" && key.startsWith("ssr:")
});

// Embed `snap` into HTML:
const html = `
<script>
  window.__CACHE_SNAPSHOT__ = ${JSON.stringify(snap)};
</script>
`;

// client hydrate
cache.hydrate(window.__CACHE_SNAPSHOT__);
```

---

# **6. Compatibility Notes (Browser APIs & SSR Constraints)**

This module is build-free and works in ES2020+ environments, but some features depend on platform APIs.

## **6.1 Used (or optionally used) platform APIs**

* `BroadcastChannel`
  Used for “cross-tab” features in the underlying `ReactiveMap` when enabled.

* `localStorage`
  Used for persistence if persistence is enabled and the selected driver is `"localStorage"`.

* `indexedDB`
  Used by `ReactiveMap` persistence if driver `"idb"` is selected *and* IndexedDB exists.

* `AbortController` / `AbortSignal`
  Used by `prefetch()` and `resource()` to allow cancellation. If absent, the module provides a stub controller.

* `addEventListener` + `document.visibilityState`
  Used for `staleOnFocus` and `staleOnReconnect` behaviors.

## **6.2 SSR behavior (what is safe to do)**

Generally SSR-safe behaviors:

* Creating the cache (`createCache()`) is safe as long as you don’t enable browser-only integrations.
* Avoid enabling `offline.queue` in SSR unless you control the environment, because the offline queue module is browser-oriented.

Browser-only behaviors (guarded but functionally no-op in SSR):

* Focus/visibility/online listeners (only attached if `addEventListener` exists)

---

# **7. Known Edge Cases & “Code-Truth” Clarifications**

This section documents behaviors that are important when you’re pushing the cache hard or relying on deep semantics.

---

## **7.1 `keyEq` vs `hash` mismatch**

This cache uses **both**:

* `hash(key)` → determines storage identity
* `keyEq(a, b)` → used by:

  * `resource()` internal meta syncing (it checks if a `set/update` event’s key matches the resource key)
  * `subscribe(exactKey, cb)` matching
  * some internal comparisons

If you use a **structural hash** (default) but leave `keyEq` as default (referential for objects), you can hit surprises such as:

* `subscribe(objectKey, cb)` not firing if the event key is a different object instance that hashes the same.
* resource meta sync (`refreshedAt`, `expiresAt`) potentially missing updates coming from cross-tab restores where keys are reconstructed differently.

> Best practice
> If you override `hash` to be structural, strongly consider overriding `keyEq` to match your identity semantics.

---

## **7.2 `stats.bytes` is an estimate (and may be under-counted)**

The byte estimator is:

* `string.length` for strings
* `obj.byteLength` if present
* `JSON.stringify(obj).length` otherwise

Additionally, in the `"set"` event tap, the code updates `meta` and then reads `meta.get(h)` to compute the previous size, which means the first-time size accounting per key may not increment as intended.

> Practical guidance
> Treat `stats.bytes()` as **best-effort telemetry**, not a strict memory budget meter. If you enforce `maxBytes`, test with your workload.

---

## **7.3 `evictOnInit` and persisted caches**

`evictOnInit` calls:

```js
clear("expired");
```

…but `clear("expired")` relies on the module-local `meta` map, which is primarily populated via runtime `"set"`/`"update"` events.

If the underlying `ReactiveMap` restores persisted entries before `meta` is built, `evictOnInit` may not prune as much as you expect.

> Note
> The underlying `ReactiveMap` already runs periodic TTL sweeping, so expiration correctness still holds — this is mainly about “prune immediately at boot”.

---

## **7.4 Background SWR revalidations don’t receive AbortSignals**

`create-cache.js` passes an AbortSignal to your `fetcher(signal)` for:

* direct `prefetch(key, fetcher)` calls
* `resource(fetcher).refresh()` / `read()`

But the underlying `ReactiveMap.bindFetcher()` currently calls the stored fetcher without arguments, so background revalidations triggered by SWR/invalidations will not receive the abort signal.

---

## **7.5 Offline queue integration is present but not self-contained**

When `offline.queue: true`, `mutate()` enqueues a `custom` job in the offline queue **and also** calls the remote function immediately.

However:

* The enqueued job uses `kind: "custom"`.
* The offline queue’s default behavior for `custom` jobs is effectively “ack immediately unless a plugin vetoes”.

Because `create-cache.js` does **not** expose the offline queue instance or install a dispatcher plugin, offline replays are not automatically executed by default.

> 🧪 Interpretation (code-truth)
> Offline queue usage here is best understood as **a future-proof hook point** rather than a complete “offline mutation replay” feature.

---

# **8. Quick Reference Cheat Sheet**

### **The returned cache object exposes**

* Data operations:

  * `get(key)`
  * `peek(key)`
  * `set(key, value, metaOpt?)`
  * `del(key)` *(legacy alias; forwards to internal delete)*
  * `invalidate(key | tag | predicate)`
  * `clear(kind?)`

* Fetch/SWR operations:

  * `prefetch(key, fetcher?, opts?)`
  * `resource(fetcher, cfg)` *(SWR handle)*

* Signals:

  * `select(key)` → signal for key
  * `size` → signal for count
  * `keys()` → signal for key list

* Observability:

  * `subscribe(pattern, cb)`
  * `stats` (signals)
  * `policy.value` (signal)

* SSR:

  * `serialize({ filter }?)`
  * `hydrate(snapshot)`

---

# **9. Summary**

In this appendix you now have:

* A clear glossary of cache terms used by `create-cache.js`
* The complete list of **plugin hooks** (and which ones are actually invoked)
* The exact `subscribe()` event payload shapes
* The precise **signal shapes** exposed through `policy`, `stats`, `select()`, `keys()`, and `size`
* The SSR snapshot format — including the key-preservation rule for non-primitive keys
* A set of “code-truth” edge cases worth knowing before relying on advanced behaviors

---

Reply: **“Begin Chapter 16”** to continue.

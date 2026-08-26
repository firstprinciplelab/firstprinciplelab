# **RawNode Reactive — `resources/assets/js/reactive/libs/cache.js` Documentation**

## **CHAPTER 15 — Contracts, Protocols, and Shape Appendix**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Why This Appendix Exists**

`cache.js` is a **facade module**: it exposes a “nice” DX layer (default singleton cache + plugins + events + namespaces + cooperative bulk ops), while delegating the heavy lifting to internal engines like:

* `create-cache.js` (core cache instance)
* `reactive-map.js` (TTL/SWR/LRU + per-key signals + persistence + cross-tab sync)
* `cache-observer.js` (selector subscriptions + observation utilities)

That makes a few things *easy to use* but *easy to misremember*:

* **Which events are emitted and their payload shapes**
* **Which plugin hooks exist and what they receive**
* **How adapter interfaces must behave**
* **What the snapshot/hydration payload actually looks like**
* **How namespacing normalizes keys**
* **How cooperative scheduling yields in bulk operations**

This chapter is a **hard-reference appendix** for those contracts.

> Note
> Everything in this chapter is derived strictly from `cache.js` behavior and the dependent modules you provided. Items are marked:
>
> * `✅ Confirmed` — enforced by code paths shown
> * `⚠️ Needs verification` — depends on external adapter behavior not implemented here
> * `🧪 Experimental / optional` — purely additive APIs, not required for baseline cache usage

---

# **2. Default Cache Event Bus Contract (`on` / `off` / `emit`)**

## **2.1 What it is**

`cache.js` includes a tiny in-module event bus scoped to the **default cache** (not to arbitrary cache instances).

✅ Confirmed characteristics:

* Events are stored in a `Map<string, Set<Function>>`.
* `emit()` is **best-effort**:

  * It catches handler errors and continues.
  * It does not await async handlers.
* `on()` returns an **unsubscribe function** that removes the handler.

## **2.2 Event names and payload shapes**

These events are emitted by the facade functions:

| Event name      | Emitted by                          | Payload shape                                      | Notes       |
| --------------- | ----------------------------------- | -------------------------------------------------- | ----------- |
| `"fetch:start"` | `prefetch()`                        | `{ key }`                                          | ✅ Confirmed |
| `"fetch:end"`   | `prefetch()`                        | `{ key, ok: true }` or `{ key, ok: false, error }` | ✅ Confirmed |
| `"write"`       | `set()`                             | `{ key }`                                          | ✅ Confirmed |
| `"mutate"`      | `mutate()`                          | `{ key }`                                          | ✅ Confirmed |
| `"invalidate"`  | `invalidate()` / `invalidateMany()` | `{ matcher, count }`                               | ✅ Confirmed |
| `"hydrate"`     | `hydrate()`                         | `{ size }`                                         | ✅ Confirmed |

> Tip
> The event bus is intentionally small and is **not** a full telemetry system. For richer instrumentation (hits/misses/revalidate events), use plugins (see §3) or the observer layer (`createCacheObserver`, re-exported).

## **2.3 Usage examples**

### Example A — Log invalidations + fetch lifecycle

```js
import { on, prefetch, invalidate } from "./cache.js";

const offInvalidate = on("invalidate", ({ matcher, count }) => {
  console.log("[cache] invalidated", { matcher, count });
});

const offFetchEnd = on("fetch:end", ({ key, ok, error }) => {
  console.log("[cache] fetch finished", { key, ok, error });
});

await prefetch("user:1", async () => ({ id: 1, name: "Ava" }));
invalidate("user:1");

// Later:
offInvalidate();
offFetchEnd();
```

### Example B — Emit your own events (advanced / internal tooling)

```js
import { emit, on } from "./cache.js";

on("debug", (p) => console.log("debug event:", p));

emit("debug", { where: "devtools", ts: Date.now() });
```

> Warning
> If you `emit()` custom events, keep names unique (e.g. `"devtools:*"`). There is no namespace isolation in the bus.

---

# **3. Default Cache Plugin Contract (`useCachePlugin`)**

## **3.1 The plugin shape**

`useCachePlugin(plugin)` registers a plugin object for the **default cache scope**.

✅ Confirmed:

* Plugins live in a module-level `Set` (`_PLUGINS`).
* Adding/removing a plugin **rebuilds the default cache** if it already exists.
* Rebuild attempts to serialize/hydrate the previous cache so state is preserved best-effort.

### **Facade plugin hooks (supported)**

The docs comment in `cache.js` lists these hooks:

* `onInit`
* `onRead`
* `onWrite`
* `onFetchStart`
* `onFetchEnd`
* `onInvalidate`
* `onPersist`
* `onHydrate`
* `onSync`
* `onError`

✅ Confirmed: every one of these names is referenced by `cache.js`.

## **3.2 What “rebuild default cache” really means**

When plugins change, `cache.js`:

1. Serializes the existing default cache (if it has `serialize()`).
2. Creates a brand-new cache instance from the current global policy.
3. Hydrates the snapshot into the new cache (best-effort).
4. Recreates the observer layer (selector subscriptions).
5. Rewires cross-tab adapter subscription (if registered).

✅ Confirmed side effects:

* In-flight `prefetch()` dedupe windows and internal state in the old instance are lost.
* Snapshot hydration is attempted, but failures are swallowed.

> Note
> Rebuild is designed to keep the hot path clean (no dynamic plugin dispatch overhead per op beyond hook calls).

## **3.3 Hook payloads (what you actually receive)**

The facade calls hooks with these payloads:

### Read/Write hooks

* `onRead({ key, hit })` is called by `get()`.

  * `hit` is `true` if the returned value is not `undefined`.
* `onWrite({ key })` is called by `set()`.
* `onWrite({ key, kind: "mutate" })` is called by `mutate()`.

### Fetch hooks

* `onFetchStart({ key })` is called by `prefetch()`.
* `onFetchEnd({ key, ok: true })` or `onFetchEnd({ key, ok: false, error })` is called by `prefetch()`.

### Invalidate hooks

* `onInvalidate({ matcher, count })` is called by `invalidate()` and `invalidateMany()`.

### Hydration / persistence hooks

* `onHydrate({ size })` is called by `hydrate()` and also during rebuild hydration.
* `onPersist({ size })` is called by `snapshot()` **only** when a persistence adapter is registered and `opts.persistKey` is provided (see §4.1).

### Sync hooks (cross-tab adapter layer)

* `onSync({ from: "adapter", ...msg })` is called when the optional cross-tab adapter delivers messages.

### Error hooks

* `onError(error, ctx)` is called by `prefetch()` on failures with:

  * `ctx = { where: "prefetch", key }`

✅ Confirmed: these payloads are exactly how the facade invokes hooks.

## **3.4 Mapping to the internal cache plugin system**

Internally, `cache.js` maps your facade plugin into the underlying cache’s plugin hooks:

✅ Confirmed mapping behavior (best-effort):

| Underlying hook (create-cache) | Facade hook invoked                     |
| ------------------------------ | --------------------------------------- |
| `onInit(ctx)`                  | `plugin.onInit(ctx)`                    |
| `onHit(ctx)`                   | `plugin.onRead(ctx)`                    |
| `onMiss(ctx)`                  | `plugin.onRead({ miss: true, ...ctx })` |
| `onSet(ctx)`                   | `plugin.onWrite(ctx)`                   |
| `onUpdate(ctx)`                | `plugin.onWrite(ctx)`                   |
| `onEvict(ctx)`                 | `plugin.onInvalidate(ctx)`              |
| `onError(err, ctx)`            | `plugin.onError(err, ctx)`              |

> Tip
> This is why `onRead` can receive `{ miss: true }` in some cases (coming from underlying misses), even though facade-level `get()` uses `{ hit: boolean }`.

## **3.5 Plugin examples**

### Example A — Minimal metrics plugin

```js
import { useCachePlugin, get, set } from "./cache.js";

const counts = { reads: 0, writes: 0, invalidates: 0 };

const dispose = useCachePlugin({
  onRead({ key }) {
    counts.reads++;
    console.log("[cache] read", key, counts);
  },
  onWrite({ key }) {
    counts.writes++;
    console.log("[cache] write", key, counts);
  },
  onInvalidate({ matcher, count }) {
    counts.invalidates++;
    console.log("[cache] invalidate", matcher, count, counts);
  }
});

set("a", 1);
get("a");

// Later:
dispose();
```

### Example B — Error sink plugin (prefetch/mutate errors)

```js
import { useCachePlugin, prefetch } from "./cache.js";

useCachePlugin({
  onError(err, ctx) {
    console.warn("[cache plugin error]", { err, ctx });
  }
});

await prefetch("boom", async () => {
  throw new Error("network down");
});
```

---

# **4. Adapter Contracts**

`cache.js` supports two optional “adapter” interfaces:

* `PersistenceAdapter` — for saving/loading snapshots *outside* the built-in cache persistence
* `CrossTabAdapter` — for broadcasting invalidations *outside* BroadcastChannel/localStorage implementations

These are optional and purely additive.

## **4.1 `PersistenceAdapter`**

### Interface

```ts
type PersistenceAdapter = {
  save: (key: string, snap: any) => Promise<void> | void
  load: (key: string) => Promise<any> | any
}
```

✅ Confirmed:

* Registered via `registerPersistenceAdapter(adapter)`.
* Used only by:

  * `snapshot({ persistKey })` → calls `adapter.save(persistKey, snap)`
  * `hydrate(null, { persistKey })` → calls `adapter.load(persistKey)` when `payload` is falsy

### Behavioral notes

* All adapter operations are **best-effort**:

  * save/load errors are caught and ignored.
  * async results are not awaited in `snapshot()` (it fire-and-forgets safely).
* Hook integration:

  * `snapshot()` calls `plugin.onPersist({ size })` after attempting save.

### Example — Adapter that persists to `localStorage`

```js
import { registerPersistenceAdapter, snapshot, hydrate } from "./cache.js";

registerPersistenceAdapter({
  save(key, snap) {
    localStorage.setItem(key, JSON.stringify(snap));
  },
  load(key) {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  }
});

// Save a snapshot:
snapshot({ persistKey: "rnr:snap:main" });

// Restore later:
await hydrate(null, { persistKey: "rnr:snap:main" });
```

> Warning
> This adapter saves the full snapshot as JSON. If your cache contains large values, prefer IDB (see §8 re-exports).

---

## **4.2 `CrossTabAdapter`**

### Interface

```ts
type CrossTabAdapter = {
  publish: (msg: any) => void
  subscribe: (fn: (msg: any) => void) => () => void
}
```

✅ Confirmed:

* Registered via `registerCrossTabAdapter(adapter)`.
* Subscription is wired during default cache rebuild (`rebuildDefaultCache()`).
* Messages are expected to look like:

```js
{ kind: "invalidate", matcher: any }
{ kind: "revalidate", matcher: any }
```

When received:

* `"invalidate"` triggers: `_defaultCache.invalidate(msg.matcher)`
* `"revalidate"` triggers: `_defaultCache.invalidate(msg.matcher)` (a “nudge”)

### Self-message suppression

⚠️ Needs verification (adapter-dependent):

`cache.js` ignores messages if `msg._from === id`, where `id` is a random instance id created at subscription time.

However, `cache.js` does **not** attach `_from` when publishing:

```js
_CROSSTAB_ADAPTER.publish({ kind: "invalidate", matcher: arg });
```

So **either**:

* Your adapter should attach a `_from` field when publishing (recommended), **or**
* Your adapter’s `subscribe()` should not deliver messages to the same sender context.

### Example — BroadcastChannel adapter with `_from` auto-stamping

```js
import { registerCrossTabAdapter, invalidate } from "./cache.js";

const channel = new BroadcastChannel("rnr-cache:adapter");
const INSTANCE = Math.random().toString(36).slice(2);

registerCrossTabAdapter({
  publish(msg) {
    channel.postMessage({ ...msg, _from: INSTANCE });
  },
  subscribe(fn) {
    const handler = (e) => fn(e.data);
    channel.addEventListener("message", handler);
    return () => channel.removeEventListener("message", handler);
  }
});

// This invalidation will broadcast:
invalidate("user:*");
```

> Tip
> Use the cross-tab adapter if you need to integrate with an existing app-level bus (Service Worker postMessage, shared worker, custom channels), not just BroadcastChannel.

---

# **5. Snapshot & Hydration Payload Shape**

## **5.1 `snapshot()` / `dehydrate`**

`snapshot(opts)` calls the default cache’s `serialize(opts)` and returns the result.

✅ Confirmed return type is “whatever `create-cache.js` serialize returns”.

From the provided internal code, the canonical snapshot shape is:

```ts
type CacheSnapshot = {
  v: number,
  entries: Array<[primKeyOrUndefined, value, meta]>
}
```

Where:

* `v` is the internal version.
* `entries` come from `reactive-map.toJSON()` and look like:

  * `[primKey, value, { h, ts, ttl, swr, tags: string[] }]`

### Key caveat: non-primitive keys

✅ Confirmed behavior from `reactive-map.js`:

* Only primitive keys are preserved as actual keys in the snapshot.
* Non-primitive keys (objects/arrays/functions) are persisted as `primKey = undefined` and `meta.h = <hash>`.
* On hydrate, `meta.h` becomes the restored key string.

> Warning
> If you use object/array keys, **snapshot → hydrate will not restore them as objects**. They will come back as a hash string key (by design, for persistence safety).

## **5.2 `hydrate(payload, opts)`**

`hydrate()` behavior:

✅ Confirmed:

* If `payload` is falsy and a `PersistenceAdapter` is set and `opts.persistKey` is provided:

  * it tries `payload = await adapter.load(persistKey)`
* If `payload` exists:

  * it calls `c.hydrate(payload)` on the default cache instance
* It calls:

  * `plugin.onHydrate({ size })`
  * `emit("hydrate", { size })`

---

# **6. Namespace Key Normalization (`withNamespace`)**

## **6.1 How namespacing works**

`withNamespace(ns)` returns a facade whose methods prefix keys using:

```js
`${ns}::${normalizedKey}`
```

✅ Confirmed key normalization rules:

* If key is a `string | number | boolean` → it uses `String(key)`
* Otherwise it uses a minimal “stable stringify” that:

  * sorts object keys
  * recursively stringifies arrays and objects
  * **does not support cycles** (it’s explicitly “no cycles”)

> Warning
> Namespaced keys built from objects must be acyclic. If you pass a cyclic object as a key into the namespace facade, normalization will throw (and the facade does not wrap that in try/catch).

## **6.2 Predicate invalidation in namespaces**

✅ Confirmed behavior:

* `ns.invalidate(fn)` wraps your predicate so it only matches keys that start with `ns + "::"`.

Meaning:

```js
const api = withNamespace("users");
api.invalidate((k) => /* your condition */);
```

…will only see keys in that namespace.

---

# **7. Cooperative Bulk Scheduling (Facade-Level)**

The facade has its own scheduler config for bulk operations:

✅ Confirmed knobs:

* `configureScheduler({ mode, sliceMs, maxOpsPerTick })`

  * `mode`: `"microtask" | "raf" | "idle"`
  * `sliceMs`: time budget used by `tag()` / `untag()` loops
  * `maxOpsPerTick`: op budget used by `invalidateMany()`

Where cooperative yielding occurs:

* `invalidateMany()` yields after `maxOpsPerTick` operations.
* `tag()` / `untag()` yield based on elapsed time (`sliceMs`) using `performance.now()` if available.

> Tip
> If you’re invalidating tens of thousands of keys (e.g. during log out, tenant switch, or large content updates), prefer `invalidateMany()` over repeated `invalidate()` calls and tune `maxOpsPerTick`.

---

# **8. Re-export Index (What This Module Also Exposes)**

`cache.js` is also the “public barrel” for a few internal utilities. These names are part of the exported surface, but the implementations live elsewhere.

> Note
> This is a scope-conscious list: it tells you what exists and why you’d use it, without re-documenting the entire dependency modules in depth.

## **8.1 Re-exports from `./storage.js`**

| Export                  | Type     | Purpose                                                                  | Stability   |
| ----------------------- | -------- | ------------------------------------------------------------------------ | ----------- |
| `idbPersistence`        | function | Feature-rich IndexedDB persistence driver (cache/resource backing store) | 🧪 Additive |
| `configureIDBScheduler` | function | Configure cooperative scheduling inside the storage module               | 🧪 Additive |
| `estimateIDBUsage`      | function | Best-effort quota/usage estimate via `navigator.storage.estimate()`      | 🧪 Additive |
| `compactIDB`            | function | Compaction utilities: orphan chunks + stale tag rows cleanup             | 🧪 Additive |
| `sweepExpired`          | function | Remove expired records cooperatively                                     | 🧪 Additive |
| `listIDBKeys`           | function | List persisted keys by store/prefix                                      | 🧪 Additive |
| `exportIDBSnapshot`     | function | Export decoded IDB values as JSON snapshot                               | 🧪 Additive |
| `importIDBSnapshot`     | function | Import snapshot produced by `exportIDBSnapshot`                          | 🧪 Additive |
| `onIDBBroadcast`        | function | Subscribe to IDB broadcast channel events                                | 🧪 Additive |
| `createIDBDriver`       | function | Legacy minimal driver (back-compat)                                      | 🧪 Additive |

## **8.2 Re-exports from `./resource.js`**

| Export              | Type     | Purpose                                                             | Stability   |
| ------------------- | -------- | ------------------------------------------------------------------- | ----------- |
| `rehydrate`         | function | Helper to hydrate a cache snapshot + optional invalidate-on-hydrate | 🧪 Additive |
| `useResourcePlugin` | function | Register resource-level plugin hooks                                | 🧪 Additive |

## **8.3 Re-exports from other internal libs**

| Export                | Type     | Purpose                                                        | Stability   |
| --------------------- | -------- | -------------------------------------------------------------- | ----------- |
| `createObserverBus`   | function | Tiny plugin bus used by observer layer                         | 🧪 Additive |
| `createCacheObserver` | function | Advanced cache observer (selectors, watch, metrics, cross-tab) | 🧪 Additive |
| `createReactiveMap`   | function | Low-level reactive map engine powering cache                   | 🧪 Additive |
| `createOfflineQueue`  | function | Offline job queue used for optimistic mutation + retry/backoff | 🧪 Additive |

---

# **9. Glossary (Cache-Facade Terms)**

* **Default cache**: the lazily-created singleton returned by `getDefaultCache()` and used by `get/set/prefetch/mutate/...` in this module.
* **Facade plugin**: a plugin registered via `useCachePlugin()` (hooks like `onRead`, `onWrite`).
* **Underlying cache**: the instance produced by `create-cache.js` (`_createCache()`).
* **Observer layer**: the `cache-observer.js` wrapper created internally for selector subscriptions and instrumentation.
* **Namespace facade**: the object returned by `withNamespace(ns)` that prefixes keys with `ns::`.

---

# **10. Summary**

This appendix defines the “sharp edges” that matter in production:

* The default cache event bus is small, synchronous, and best-effort.
* Facade plugins are rebuilt into the default cache, and are mapped into internal hook names.
* Persistence and cross-tab adapters are optional and must obey simple contracts.
* Snapshots preserve primitive keys directly; non-primitive keys hydrate back as hashes.
* Namespaces prefix keys with `ns::` and normalize non-primitive keys via stable stringify (no cycles).
* Bulk ops yield cooperatively and can be tuned with `configureScheduler()`.

---

Reply: **“Begin Chapter 16”** to continue.

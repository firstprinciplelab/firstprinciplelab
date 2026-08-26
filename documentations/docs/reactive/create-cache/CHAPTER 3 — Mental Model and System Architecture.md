# **RawNode Reactive — create-cache.js Documentation**

## **CHAPTER 3 — Mental Model and System Architecture**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Architecture at a Glance**

`createCache()` is a **policy + orchestration layer** built on top of `createReactiveMap()` (“ReactiveMap”). ReactiveMap provides the **actual cache storage semantics**: LRU ordering, TTL + SWR behavior, per-key reactive signals, tag invalidation, persistence, and (optional) BroadcastChannel cross-tab sync. `create-cache.js` adds: **deduped prefetch**, **optimistic mutation**, a richer **resource wrapper**, **observable stats**, and a **plugin hook surface**. 

**High-level data flow:**

```
Your app
  |
  |  get / set / peek / invalidate / prefetch / mutate / resource(...)
  v
createCache()  ── policy normalization + stats + plugin hooks
  |
  v
ReactiveMap (createReactiveMap)
  |   - TTL + SWR
  |   - LRU (recency)
  |   - per-key signals
  |   - tags + invalidate(tag|key|predicate)
  |   - persistence + optional cross-tab broadcast
  v
(optional) localStorage / IndexedDB persistence
(optional) BroadcastChannel cross-tab sync
(optional) Offline queue sidecar for mutate()
```

✅ Confirmed: `createCache()` always instantiates a ReactiveMap and delegates the core operations (get/set/delete/clear/invalidate/select/keys/size) to it. 

---

# **2. The Core State Objects Inside createCache()**

Even if you never touch internals, understanding these objects explains “why the cache behaves the way it does.”

| Internal object   | Type                       | Role                                                                                                            |             |
| ----------------- | -------------------------- | --------------------------------------------------------------------------------------------------------------- | ----------- |
| `policy`          | plain object               | Normalized configuration (ttl/swr/maxEntries/etc.).                                                             |             |
| `rx`              | ReactiveMap instance       | The underlying cache engine.                                                                                    |             |
| `meta`            | `Map<string, Meta>`        | “Side metadata” keyed by the cache hash (expiresAt, staleUntil, size estimate). Used mainly by `clear("expired" | "stale")`.  |
| `dedupe`          | `Map<string, {p, at, ac}>` | Prefetch de-duplication window per hash.                                                                        |             |
| `hits/misses/...` | Signals                    | Reactive counters for observability. Updated via `rx.on(...)`.                                                  |             |
| `bus`             | plugin bus                 | Calls `onHit/onMiss/onFetchStart/...` hooks.                                                                    |             |
| `oq`              | Offline queue or `null`    | Optional sidecar queue for `mutate()` custom jobs.                                                              |             |

✅ Confirmed: the public `cache.stats.*` values are **signals** (reactive), not plain numbers. They are incremented via ReactiveMap events (`miss`, `evict`, `expire`, `revalidate`, etc.). 

---

# **3. Key Identity: Hashing and Equality**

## **3.1 The one rule that matters**

Internally, everything is keyed by a **hash string**:

* `policy.hash(key) -> string`
* ReactiveMap stores entries by that hash and uses it for lookups/eviction/persistence.
* A hash collision means two distinct keys are treated as the same entry (last write wins). ✅ Confirmed by design. 

## **3.2 Default hashing behavior**

`create-cache.js` provides its own default hasher that:

* hashes primitives with `hashPrimitive(k)`
* hashes non-primitives with a **stable, cycle-tolerant stringify** (`stableStringify`) 

✅ Confirmed: `stableStringify()` handles cycles by returning `"[Circular]"` when the same object is encountered again during stringification. 

## **3.3 Equality policy**

`policy.keyEq` is used when you compare keys in *some* higher-level operations (for example, the resource’s internal subscriptions compare emitted keys to the resource key). 

✅ Confirmed: the default equality treats arrays specially (shallow element-by-element compare) and otherwise uses strict equality (`===`). 

**Practical guidance (mental model):**

* If your keys are objects, you’re really relying on **hash stability**, not referential equality.
* If keys can be “logically equal” but structurally different, supply a custom `hash()`.

---

# **4. Lifecycle of a Cache Entry: Fresh → Stale → Expired → Evicted**

ReactiveMap is the “truth” for TTL/SWR behavior.

## **4.1 TTL + SWR in ReactiveMap.get()**

When you call `cache.get(key)`, it calls `rx.get(key)`. ReactiveMap then:

1. **Touches LRU** by doing `store.delete(h); store.set(h, rec)` (this bumps the entry to MRU). 
2. Checks TTL/SWR:

   * If expired but still within SWR window, it **returns the stale value** and schedules a background revalidate. 
   * If hard-expired (TTL passed and SWR window also passed), it expires the entry and returns `undefined`. 

✅ Confirmed: **SWR “hit” returns a value** (stale) and triggers background work. This means `createCache.get()` will count it as a hit because it only checks `v !== undefined`. 

## **4.2 Invalidation**

Invalidation does not necessarily delete data immediately. ReactiveMap’s `invalidate(...)`:

* marks entries invalid (`invalid.add(h)`)
* forces their effective expiry earlier: `expiry.set(h, now - 1)`
* then calls `sweep()` opportunistically. 

✅ Confirmed: create-cache uses this to “nudge” revalidation on focus/online by invalidating **all** keys via `rx.invalidate(() => true)`. 

**Mental model:**
Invalidation is “make it stale *right now*,” and then:

* if SWR is enabled, the stale value can still be served while a revalidate is scheduled
* if SWR is disabled, reads will miss once expired/cleared

---

# **5. Recency and Eviction: LRU is Driven by get(), Not peek()**

Two reads, two very different impacts:

* `cache.get(key)` → delegates to ReactiveMap.get() → **bumps recency** (LRU touch). 
* `cache.peek(key)` → reads `rx.select(key)()` → **does not touch** LRU order. 

✅ Confirmed: ReactiveMap maintains recency by delete+set bumps to MRU (comment in `_setInternal` and the same strategy in `get()`). 

**Why you should care:**

* Use `peek()` for “check without keeping it hot.”
* Use `get()` when the entry is actually being consumed and should be protected from LRU eviction.

---

# **6. Prefetch Concurrency: Dedupe + Inflight Accounting**

`cache.prefetch(key, fetcher, opts)` is a *front-door* to load + store data, with a simple concurrency model:

## **6.1 Dedupe interval**

Prefetch uses `dedupe: Map<hash, {p, at, ac}>`:

* If the same key is prefetched again within `policy.dedupeInterval`, it returns the existing promise instead of starting a new request. 

Default dedupe window is **200ms**, unless overridden. 

## **6.2 Abort signal**

Prefetch constructs an AbortController (or a tiny fallback) and passes `ac.signal` into your fetcher. 

✅ Confirmed: the fetcher signature is `(signal?: AbortSignal) => Promise<any>` for prefetch. 

## **6.3 “Temporary SWR wiring”**

Prefetch optionally binds the fetcher to ReactiveMap via `rx.bindFetcher(...)`, but then **unbinds it** in `finally`. 

✅ Confirmed: this makes SWR revalidate possible *during the prefetch window*, but it is not a permanent binding. 

**Important nuance (ReactiveMap behavior):**
ReactiveMap’s `bindFetcher` stores the fetcher as a **no-arg function** (`fetchers.set(h, () => fetcher())`), and `scheduleRevalidate()` calls it as `f()`. That means **background revalidations won’t receive an AbortSignal** even if your original fetcher accepted one. 

---

# **7. Resource Wrapper: Turning a Key into a “Reactive Data Handle”**

`cache.resource(key, fetcher, opts)` builds a higher-level “resource” object with signals and lifecycle helpers.

At a glance, a resource:

* stores data in the cache (ReactiveMap)
* exposes `data`, `error`, and `status` signals
* supports `read()` (Suspense-style), `refresh()`, and `cancel()`
* can subscribe to reactive-map events for that key

✅ Confirmed: the resource returns `{ data, error, status, refreshedAt, expiresAt, isStale, read, refresh, cancel, mutate, subscribe }`. 

## **7.1 Resource status model**

Resource uses a finite set of status strings such as:

* `"idle"`, `"loading"`, `"ready"`, `"error"`, `"refreshing"` (and it emits these through a `status` signal). 

## **7.2 Resource reads vs cache reads**

* `cache.get()` returns data *or undefined* (never throws). 
* Resource `read()` is designed to integrate with Suspense-style flows: if data is missing, it triggers `refresh()` and **throws the in-flight promise**. 

✅ Confirmed: `read()` checks `data()` and `error()`; if `data` is undefined and no error, it calls `refresh()` and throws `inflight`. 

---

# **8. Serialization and Hydration: What Actually Round-Trips**

`create-cache.js` exposes:

* `cache.serialize(filter?)` → snapshot
* `cache.hydrate(snapshot)` → restore

These are wrappers around ReactiveMap’s `toJSON()` / `fromJSON()`. 

## **8.1 Primitive keys vs object keys**

ReactiveMap serialization stores entries as `[primKey, value, meta]`. On hydration:

* if `primKey !== undefined`, it uses that as the key
* otherwise it falls back to `meta.h` (the hash) as the key 

✅ Confirmed: non-primitive keys cannot fully round-trip as objects; they round-trip by **hash string** if the primitive key is not present. 

**Mental model implication:**
If you use object keys, SSR/rehydration may restore them under a hash-string key, not the original object identity.

---

# **9. Offline Queue Sidecar: What It Does and What It Doesn’t**

If `policy.offline.queue === true`, `mutate()` enqueues a **custom** offline-queue job:

```js
{ kind: "custom",
  payload: { type: "cache:mutate", key, optimistic, prev },
  meta: { dedupeKey: ["mut", hash(key)], backoff: ... } }
```

✅ Confirmed in code. 

### **Critical mental model**

This queue entry is a **record + hook point**, not “automatic replay of your remote() function.”

* The queued job is `kind: "custom"`.
* OfflineQueue dispatch for custom jobs calls `onCustomDispatch` plugins (if you installed any). If no plugin vetoes, it treats the dispatch as ok. 

✅ Confirmed: OfflineQueue will refuse dispatch when offline (`error: "offline"`), which causes retries/backoff, but what happens *when it becomes online* depends on your custom dispatch logic. 

**What you should assume by default:**

* ✅ Confirmed: while offline, the job won’t be dispatched and will be retried later. 
* ✅ Confirmed: once online, a custom job dispatch is only meaningful if you have a custom dispatcher plugin that *does something with* `{ type: "cache:mutate", ... }`. Otherwise it will “succeed” without applying a remote side effect. 

---

# **10. Common Gotchas (Mental Model Checkpoints)**

1. **SWR reads count as “hits.”**
   If the cache is stale-but-within-SWR, ReactiveMap returns the stale value and schedules a background revalidate; create-cache counts `v !== undefined` as a hit. 

2. **`peek()` does not protect entries from eviction.**
   Only `get()` touches LRU order. 

3. **Background revalidations don’t get AbortSignal.**
   ReactiveMap binds fetchers as no-arg functions and calls them as `f()`. 

4. **Hydration of object keys restores by hash string.**
   `fromJSON()` uses `meta.h` when `primKey` is undefined. 

5. **Focus/online invalidates everything (if enabled).**
   This is intentional “nudge behavior” and can cause broad revalidation pressure in large caches. 

---

Reply: **“Begin Chapter 4”** to continue.

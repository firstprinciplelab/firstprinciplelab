# **RawNode Reactive — `resources/assets/js/reactive/libs/cache.js` Documentation**

## **CHAPTER 14 — Master Index (Searchable, Cross-Referenced API Index)**

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter is a **fast, scan-friendly index** of the **entire public surface** of **Rawnode Reactive Cache** (`cache.js`) — including:

* ✅ Confirmed exports from this module
* ✅ Confirmed re-exports from internal zero-dependency modules (`storage.js`, `resource.js`, etc.)
* ✅ Confirmed event names + plugin hooks exposed by this facade

It is designed for:

* Quick lookup / “what’s the name of that function?”
* IDE autocomplete guidance
* Team onboarding (browse by category)
* Linkable references to earlier chapters (where behavior is fully explained)

> Note
> The **reference chapters** assume the canonical chapter layout used in this documentation set (Ch. 1–13 cover the full narrative + reference; this chapter is purely index).

---

# **14.1 Top-Level Exports Index (This Module Only)**

| Export                                | Type               | Primary Purpose                                           | Reference Chapters |
| ------------------------------------- | ------------------ | --------------------------------------------------------- | ------------------ |
| `createCache(opts?)`                  | `function`         | Create an **independent cache instance** (advanced)       | Ch. 5, Ch. 6       |
| `createResource`                      | `function` (alias) | Alias of `resource()` from `resource.js`                  | Ch. 5, Ch. 7       |
| `resource`                            | `function`         | Create an SWR resource handle                             | Ch. 5, Ch. 7       |
| `getDefaultCache()`                   | `function`         | Access the lazily-created **default cache singleton**     | Ch. 5              |
| `configureDefaultCache(opts?)`        | `function`         | Configure the default cache via facade-style knobs        | Ch. 6              |
| `setPolicy(policy?, ns?)`             | `function`         | Set/merge global policy or per-namespace policy           | Ch. 6              |
| `getPolicy(ns?)`                      | `function`         | Read the **effective** policy (global or namespace)       | Ch. 6              |
| `configureScheduler(opts?)`           | `function`         | Configure cooperative slicing used by **facade bulk ops** | Ch. 6, Ch. 8       |
| `prefetch(key, fetcher, opts?)`       | `async function`   | Fetch + cache (with hooks + events)                       | Ch. 5, Ch. 7       |
| `get(key)`                            | `function`         | Read from default cache (hot-path)                        | Ch. 5              |
| `set(key, value, meta?)`              | `function`         | Write into default cache (hot-path)                       | Ch. 5              |
| `mutate(key, updaterOrValue, meta?)`  | `async function`   | Optimistic mutation (delegates to underlying cache)       | Ch. 5, Ch. 7       |
| `invalidate(arg)`                     | `function`         | Invalidate by key/tag/predicate (best-effort count)       | Ch. 5, Ch. 7       |
| `invalidateMany(input)`               | `async function`   | Bulk invalidation with cooperative yielding               | Ch. 7, Ch. 8       |
| `subscribe(target, cb, opts?)`        | `function`         | Subscribe by key/pattern/predicate or selector            | Ch. 5, Ch. 9       |
| `snapshot(opts?)`                     | `function`         | Serialize default cache snapshot (SSR/persist helper)     | Ch. 5, Ch. 11      |
| `dehydrate`                           | `function` (alias) | Alias of `snapshot()`                                     | Ch. 5, Ch. 11      |
| `hydrate(payload, opts?)`             | `async function`   | Hydrate default cache snapshot (or load via adapter)      | Ch. 5, Ch. 11      |
| `tag(keys, tags)`                     | `async function`   | Add tags to keys (TTL reset caveat)                       | Ch. 7              |
| `untag(keys)`                         | `async function`   | Remove tags by rewriting values (TTL reset caveat)        | Ch. 7              |
| `invalidateTag(tagName)`              | `function`         | Convenience tag invalidation                              | Ch. 7              |
| `withNamespace(ns)`                   | `function`         | Create a namespaced facade (`ns::key` prefixing)          | Ch. 6, Ch. 7       |
| `useCachePlugin(plugin)`              | `function`         | Register plugin hooks for default cache scope             | Ch. 6, Ch. 9       |
| `on(name, fn)`                        | `function`         | Subscribe to facade event bus events                      | Ch. 9              |
| `off(name, fn)`                       | `function`         | Remove event bus handler                                  | Ch. 9              |
| `emit(name, payload)`                 | `function`         | Emit event bus event (internal DX + testing)              | Ch. 9              |
| `registerPersistenceAdapter(adapter)` | `function`         | Attach external persistence adapter (best-effort)         | Ch. 11             |
| `registerCrossTabAdapter(adapter)`    | `function`         | Attach external cross-tab adapter (best-effort)           | Ch. 11             |

---

# **14.2 Namespaces & Tags Index**

| API                      | Category    | Purpose                                                 | Reference Chapters |
| ------------------------ | ----------- | ------------------------------------------------------- | ------------------ |
| `withNamespace(ns)`      | Namespacing | Namespaced get/set/prefetch/mutate/invalidate/subscribe | Ch. 6, Ch. 7       |
| `invalidateTag(tagName)` | Tags        | Tag-based invalidation shortcut                         | Ch. 7              |
| `tag(keys, tags)`        | Tags        | Adds tags to entries by rewriting values                | Ch. 7              |
| `untag(keys)`            | Tags        | Removes tags by rewriting values (empty tags array)     | Ch. 7              |

> Warning
> `tag()` and `untag()` are implemented via **`set()` rewrite** and therefore **reset TTL** to policy TTL (this is an explicit behavior in the code).

---

# **14.3 Policy & Scheduler Controls Index**

| API                                                    | Category      | Purpose                                                           | Reference Chapters |
| ------------------------------------------------------ | ------------- | ----------------------------------------------------------------- | ------------------ |
| `configureDefaultCache(opts)`                          | Facade config | Maps common knobs → global policy → rebuild default cache         | Ch. 6              |
| `setPolicy(policy, ns?)`                               | Policy        | Merge policy (global or namespace) and rebuild                    | Ch. 6              |
| `getPolicy(ns?)`                                       | Policy        | Read effective policy (global + namespace + SWR normalization)    | Ch. 6              |
| `configureScheduler({ mode, sliceMs, maxOpsPerTick })` | Scheduling    | Controls cooperative yielding for facade bulk ops + observer sync | Ch. 6, Ch. 8       |

---

# **14.4 Default Cache Operations Index**

| API                                  |    Read/Write | Purpose                                                 | Reference Chapters |
| ------------------------------------ | ------------: | ------------------------------------------------------- | ------------------ |
| `get(key)`                           |          Read | O(1) get via underlying map (hit/miss hooks)            | Ch. 5              |
| `set(key, value, meta?)`             |         Write | Store a value (write hooks + event bus)                 | Ch. 5              |
| `mutate(key, updaterOrValue, meta?)` |         Write | Optimistic + remote conflict strategies (delegated)     | Ch. 5, Ch. 7       |
| `prefetch(key, fetcher, opts?)`      | Fetch → Write | Warm cache from fetcher (with hooks/events)             | Ch. 5, Ch. 7       |
| `invalidate(arg)`                    |    Invalidate | Invalidate key/tag/predicate; may broadcast via adapter | Ch. 5, Ch. 7       |
| `invalidateMany(input)`              |    Invalidate | Bulk invalidation with cooperative yield                | Ch. 7, Ch. 8       |
| `subscribe(target, cb, opts?)`       |       Observe | Subscribe to cache changes / selector derived state     | Ch. 5, Ch. 9       |

---

# **14.5 SSR & Snapshot Lifecycle Index**

| API                                   | Direction | Purpose                                             | Reference Chapters |
| ------------------------------------- | --------- | --------------------------------------------------- | ------------------ |
| `snapshot(opts?)`                     | Serialize | Minimal serializable snapshot (`cache.serialize`)   | Ch. 11             |
| `dehydrate`                           | Serialize | Alias of `snapshot()`                               | Ch. 11             |
| `hydrate(payload, opts?)`             | Restore   | Hydrate snapshot (or load from persistence adapter) | Ch. 11             |
| `registerPersistenceAdapter(adapter)` | Adapter   | Optional: persist snapshot externally               | Ch. 11             |

---

# **14.6 Plugins & Observability Index**

## **14.6.1 Default Cache Plugin Registration**

| API                      | Purpose                                                     | Reference Chapters |
| ------------------------ | ----------------------------------------------------------- | ------------------ |
| `useCachePlugin(plugin)` | Register hooks in default cache scope (rebuild binds hooks) | Ch. 6, Ch. 9       |

## **14.6.2 Facade Event Bus**

| API                    | Purpose                          | Reference Chapters |
| ---------------------- | -------------------------------- | ------------------ |
| `on(event, handler)`   | Subscribe to facade events       | Ch. 9              |
| `off(event, handler)`  | Unsubscribe                      | Ch. 9              |
| `emit(event, payload)` | Emit event (internal DX/testing) | Ch. 9              |

---

# **14.7 Facade Event Names Index**

These are the **only event names emitted by this module’s built-in event bus** (`on/off/emit`) — ✅ Confirmed.

| Event Name      | Emitted By                          | Payload Shape         | Notes                                                       | Reference Chapters |
| --------------- | ----------------------------------- | --------------------- | ----------------------------------------------------------- | ------------------ |
| `"fetch:start"` | `prefetch()`                        | `{ key }`             | Emitted before underlying cache prefetch begins             | Ch. 5, Ch. 9       |
| `"fetch:end"`   | `prefetch()`                        | `{ key, ok, error? }` | Emitted after prefetch finishes; `error` only on failure    | Ch. 5, Ch. 9       |
| `"write"`       | `set()`                             | `{ key }`             | Emitted after `set()`                                       | Ch. 5, Ch. 9       |
| `"mutate"`      | `mutate()`                          | `{ key }`             | Emitted after mutation resolves                             | Ch. 5, Ch. 9       |
| `"invalidate"`  | `invalidate()` / `invalidateMany()` | `{ matcher, count }`  | Count is best-effort (depends on underlying impl)           | Ch. 5, Ch. 9       |
| `"hydrate"`     | `hydrate()`                         | `{ size }`            | `size` counts entries if snapshot includes `.entries` array | Ch. 11             |

> Note
> This event bus is **module-local** (in-memory). It is **not** the same as cross-tab broadcast. Cross-tab invalidations are handled either by the underlying cache broadcast or the optional cross-tab adapter. (See Ch. 11.)

---

# **14.8 Plugin Hook Names Index**

`useCachePlugin(plugin)` supports these hook names (✅ Confirmed by the facade):

| Hook                  | Called When                                                                   | Typical Payload                                                                    |
| --------------------- | ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `onInit(ctx)`         | When default cache is (re)built and underlying cache initializes              | Underlying create-cache context (best-effort passthrough)                          |
| `onRead(ctx)`         | After `get()` (hit) and internally on miss via plugin mapping                 | `{ key, hit }` for facade reads; `{ miss:true, ... }` for underlying mapped misses |
| `onWrite(ctx)`        | After `set()` and `mutate()` and underlying set/update                        | Often `{ key }`, sometimes `{ key, kind:'mutate' }`                                |
| `onFetchStart(ctx)`   | Before `prefetch()` begins                                                    | `{ key }`                                                                          |
| `onFetchEnd(ctx)`     | After `prefetch()` ends                                                       | `{ key, ok, error? }`                                                              |
| `onInvalidate(ctx)`   | After invalidation                                                            | `{ matcher, count }`                                                               |
| `onPersist(ctx)`      | After snapshot is saved via persistence adapter                               | `{ size }`                                                                         |
| `onHydrate(ctx)`      | After rebuild hydration and after `hydrate()`                                 | `{ size }`                                                                         |
| `onSync(ctx)`         | When cross-tab adapter delivers a remote message                              | `{ from:'adapter', ...msg }`                                                       |
| `onError(error, ctx)` | When facade catches an error in `prefetch()` or passes through mapped onError | `error` + contextual object                                                        |

> 🧪 Experimental / optional
> The **exact shape** of `ctx` for `onInit` and the internal mapped hooks depends on the underlying `create-cache.js` plugin interface. The facade maps external hooks into the underlying hook names on a **best-effort** basis.

---

# **14.9 External Adapter Interfaces Index**

## **14.9.1 Persistence Adapter**

| Adapter                               | Shape                            | Used By                                                       | Reference Chapters |
| ------------------------------------- | -------------------------------- | ------------------------------------------------------------- | ------------------ |
| `registerPersistenceAdapter(adapter)` | `{ save(key, snap), load(key) }` | `snapshot()` (save) and `hydrate()` (load if payload omitted) | Ch. 11             |

## **14.9.2 Cross-Tab Adapter**

| Adapter                            | Shape                                          | Used By                                                                     | Reference Chapters |
| ---------------------------------- | ---------------------------------------------- | --------------------------------------------------------------------------- | ------------------ |
| `registerCrossTabAdapter(adapter)` | `{ publish(msg), subscribe(fn)->unsubscribe }` | `invalidate()` / `invalidateMany()` publish, and rebuild wires subscription | Ch. 11             |

Messages published by this facade (✅ Confirmed):

* `{ kind: "invalidate", matcher: <arg or spec> }`
* `{ kind: "revalidate", matcher: <arg or spec> }` *(sent only by external adapter sources; facade treats it as invalidate “nudge”)*

---

# **14.10 Re-Exports Index (Internal Zero-Dependency Modules)**

This module re-exports APIs for convenience. They remain **owned by their source module** (you should treat those modules as the source of truth for deep behavior), but the re-export names are ✅ Confirmed.

## **14.10.1 Re-Exports from `./storage.js`**

| Export                  | Type             | Purpose                                             | Reference Chapters |
| ----------------------- | ---------------- | --------------------------------------------------- | ------------------ |
| `idbPersistence`        | `function`       | Feature-rich IndexedDB persistence driver           | Ch. 11             |
| `configureIDBScheduler` | `function`       | Configure cooperative scheduler for IDB driver      | Ch. 11, Ch. 8      |
| `estimateIDBUsage`      | `async function` | Best-effort origin quota usage estimate             | Ch. 11             |
| `compactIDB`            | `async function` | Prune orphan chunks + stale tag rows                | Ch. 11             |
| `sweepExpired`          | `async function` | Remove expired records from IDB                     | Ch. 11             |
| `listIDBKeys`           | `async function` | List keys by store/prefix                           | Ch. 11             |
| `exportIDBSnapshot`     | `async function` | Export decoded snapshot rows (prefix + size budget) | Ch. 11             |
| `importIDBSnapshot`     | `async function` | Import snapshot rows into IDB                       | Ch. 11             |
| `onIDBBroadcast`        | `function`       | Subscribe to IDB cross-tab broadcast channel        | Ch. 11             |
| `createIDBDriver`       | `function`       | Legacy minimal IDB snapshot driver                  | Ch. 11             |

## **14.10.2 Re-Exports from `./resource.js`**

| Export              | Type       | Purpose                                        | Reference Chapters |
| ------------------- | ---------- | ---------------------------------------------- | ------------------ |
| `rehydrate`         | `function` | Hydrate a cache snapshot + optional invalidate | Ch. 11             |
| `useResourcePlugin` | `function` | Register resource-level dev plugins            | Ch. 7, Ch. 9       |

## **14.10.3 Re-Exports from Observer / Map / Offline Queue Modules**

| Export                | Type       | Purpose                                                                     | Reference Chapters  |
| --------------------- | ---------- | --------------------------------------------------------------------------- | ------------------- |
| `createObserverBus`   | `function` | Tiny plugin bus used by observer tooling                                    | Ch. 9               |
| `createCacheObserver` | `function` | Observer wrapper for cache, selectors, structured subscriptions             | Ch. 9               |
| `createReactiveMap`   | `function` | Fine-grained reactive key/value map with TTL/SWR/LRU                        | Ch. 5 (integration) |
| `createOfflineQueue`  | `function` | Persistent offline queue (used by optimistic mutations in underlying cache) | Ch. 7               |

---

# **14.11 Quick “Where Do I Find…?” Index**

| You want to…                    | Use…                                                            | Reference Chapters |
| ------------------------------- | --------------------------------------------------------------- | ------------------ |
| Cache a fetch result            | `prefetch()` or `resource()`                                    | Ch. 5, Ch. 7       |
| Read/write synchronously        | `get()` / `set()`                                               | Ch. 5              |
| Do optimistic updates           | `mutate()`                                                      | Ch. 7              |
| Invalidate by tag               | `invalidateTag()`                                               | Ch. 7              |
| Bulk invalidate without UI jank | `invalidateMany()` + `configureScheduler()`                     | Ch. 8              |
| Subscribe to derived state      | `subscribe(selectorFn, cb, { deps, structural })`               | Ch. 9              |
| Serialize for SSR               | `snapshot()` / `dehydrate`                                      | Ch. 11             |
| Rehydrate on client             | `hydrate()` (and optionally `rehydrate()`)                      | Ch. 11             |
| Add logging/metrics hooks       | `useCachePlugin()` or `on("write", ...)`                        | Ch. 9              |
| Sync invalidations across tabs  | enable policy broadcast/crossTab or `registerCrossTabAdapter()` | Ch. 11             |

---

# **14.12 Chapter Summary**

You now have a **complete index** of:

* All exports from `cache.js`
* All facade event names
* All facade plugin hook names
* All re-exported internal module APIs

This index is intentionally compact so you can **navigate the docs quickly** without re-reading long explanations.

---

**Reply: “Begin Chapter 15” to continue.**

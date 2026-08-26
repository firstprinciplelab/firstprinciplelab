# **RawNode Reactive Cache — `resources/assets/js/reactive/libs/cache.js` Documentation**

## **CHAPTER 13 — Reference Appendix**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. What This Appendix Covers**

This appendix is a **precision reference** for the “small but sharp” concepts that tend to matter once you’re integrating the cache deeply:

* A **glossary** of cache-specific terms (as used by `cache.js`)
* The **default-cache event bus**: event names + payload shapes
* **Plugin hooks** supported by `useCachePlugin()` (and when they fire)
* **Adapter interfaces** (persistence + cross-tab) and recommended message shapes
* **Snapshot / hydration payload shapes** (what `snapshot()` / `hydrate()` actually move around)
* **Scheduler / policy state snapshots** (the *real* defaults and how they map into the underlying cache)

> Note
> This module is a facade over `create-cache.js` (the underlying cache), plus optional observer and adapter layers. This appendix stays scoped to **what `cache.js` guarantees**.

---

# **2. Glossary**

### **Default cache**

The singleton cache instance lazily created by `getDefaultCache()` (internally via `ensureDefault()` → `rebuildDefaultCache()`).

* It is rebuilt when you call:

  * `configureDefaultCache()`
  * `setPolicy()`
  * `configureScheduler()`
  * `useCachePlugin()` (add/remove)
  * `registerCrossTabAdapter()` (rewire subscription)

### **Policy**

A `CachePolicy` object that describes cache behavior at three levels:

1. **Global policy** (`_POLICY`)
2. **Namespace policy** (partial overrides in `_NS_POLICIES[ns]`)
3. **Per-call override** (only where an API accepts overrides)

The effective policy is computed by:

```js
resolvePolicy(ns, override)
```

…and includes a special case:

* If `swr === true`, then `swr` becomes `ttl / 2` (bitshifted).

### **TTL**

`ttl` (time-to-live) is a **milliseconds** duration:

* `ttl: 0` means “no caching” at the policy level.
* At storage level (underlying map), `ttl` drives expiration scheduling.

### **SWR**

Stale-While-Revalidate window:

* `swr: 0` disables SWR behavior.
* `swr: true` becomes “half of TTL” (only when TTL > 0).
* `swr: <number>` is a millisecond SWR grace window after expiration.

### **Dedupe window**

A small window to coalesce identical in-flight fetches:

* `dedupeMs` in facade policy maps to `dedupeInterval` in the underlying cache.

### **Namespace**

A facade created by `withNamespace(ns)`.

* Keys are stored as strings prefixed with `ns + "::"` (via `nsKey(ns, key)`).
* Tags are **not namespaced** (tags are global).

### **Tag**

A string label applied to entries (implemented by underlying cache/map).

This facade provides:

* `tag(keys, tags)` — implemented by `set()` rewriting values (TTL reset caveat)
* `untag(keys)` — also implemented by rewriting

### **Matcher**

A “match spec” used for invalidation/subscription, which can be:

* a key
* a tag string
* a predicate function
* a pattern (depending on underlying cache implementation)

### **Snapshot / Dehydrate**

A compact export of cache entries (plus metadata) for SSR/persistence.

In this module:

* `snapshot()` is the primary export
* `dehydrate` is an alias of `snapshot()`

### **Hydrate**

Restores entries from a snapshot payload.

* `hydrate(payload)` also supports pulling from a persistence adapter if you omit `payload`.

### **Scheduler (facade-level)**

A cooperative slicing policy used by this facade for bulk work:

* bulk invalidation (`invalidateMany`)
* tag/untag loops
* observer coordination

Configured via `configureScheduler({ mode, sliceMs, maxOpsPerTick })`.

### **Observer**

When available, the facade builds a cache observer (`createCacheObserver`) used primarily for **selector subscriptions**:

```js
subscribe(selectorFn, cb, { deps, lane, structural })
```

If observer construction fails, selector subscriptions degrade (the facade tries best-effort).

---

# **3. Default Cache Event Bus**

The facade includes a **tiny internal event bus** scoped to the **default cache** only:

* `on(name, fn)` — subscribe
* `off(name, fn)` — unsubscribe
* `emit(name, payload)` — publish
* Exported publicly: `export { on, off, emit }`

> Note
> All event handlers are invoked in a `try/catch` and **errors are swallowed**. This bus is intended for DX instrumentation, not critical control flow.

---

## **3.1 Event Names (Confirmed)**

| Event name    | Emitted by                         | Payload shape                       |
| ------------- | ---------------------------------- | ----------------------------------- |
| `fetch:start` | `prefetch()`                       | `{ key }`                           |
| `fetch:end`   | `prefetch()`                       | `{ key, ok: boolean, error?: any }` |
| `write`       | `set()`                            | `{ key }`                           |
| `mutate`      | `mutate()`                         | `{ key }`                           |
| `invalidate`  | `invalidate()`, `invalidateMany()` | `{ matcher, count }`                |
| `hydrate`     | `hydrate()`                        | `{ size }`                          |

---

## **3.2 Payload Details**

### `fetch:start`

```js
{ key }
```

* Emitted immediately before calling the underlying cache’s `prefetch()`.

### `fetch:end`

```js
{ key, ok: true }
// or
{ key, ok: false, error }
```

* Fired after `prefetch()` resolves/rejects.

### `write`

```js
{ key }
```

* Fired after the underlying `set()` call completes (synchronous).

### `mutate`

```js
{ key }
```

* Fired after the underlying mutation promise resolves.

### `invalidate`

```js
{ matcher, count }
```

* `count` is returned from the underlying `invalidate()` and is explicitly “best-effort.”

### `hydrate`

```js
{ size }
```

* `size` is computed as: `payload?.entries?.length || 0`.

---

## **3.3 Example: Logging All Facade Events**

```js
import { on } from "./cache.js";

const offFetchStart = on("fetch:start", ({ key }) => console.log("[cache] fetch:start", key));
const offFetchEnd   = on("fetch:end",   ({ key, ok }) => console.log("[cache] fetch:end", key, ok));
const offWrite      = on("write",       ({ key }) => console.log("[cache] write", key));
const offMutate     = on("mutate",      ({ key }) => console.log("[cache] mutate", key));
const offInvalidate = on("invalidate",  ({ matcher, count }) => console.log("[cache] invalidate", matcher, count));
const offHydrate    = on("hydrate",     ({ size }) => console.log("[cache] hydrate size=", size));

// Later:
offFetchStart(); offFetchEnd(); offWrite(); offMutate(); offInvalidate(); offHydrate();
```

---

# **4. Plugin Hooks Reference (`useCachePlugin`)**

`cache.js` supports registering plugins for the **default cache**:

```js
useCachePlugin(plugin) -> () => void
```

Plugins are stored in a facade-level set (`_PLUGINS`). When the default cache is rebuilt, plugins are also mapped into the underlying cache via `pluginToInternal()`.

> Warning
> Some hooks can fire **more than once** for a single logical operation, because:
>
> * the **facade** calls some plugin hooks directly, and
> * the **underlying cache** can also call mapped hooks through `pluginToInternal()`.
>
> If your plugin records metrics, you may want to dedupe or detect context shape.

---

## **4.1 Plugin Shape (Public Contract)**

`useCachePlugin()` expects a plain object. The module documents these hook names:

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

---

## **4.2 Hook Timing and Context (Confirmed vs Experimental)**

### ✅ `onInit(ctx)`

**Where it fires:**

* Underlying cache init (via `pluginToInternal.onInit`)

**Typical ctx:**

* Whatever `create-cache.js` calls plugins with on init (in provided code, it calls `onInit({ policy })`).

---

### ✅ `onRead(ctx)`

**Where it fires:**

* **Facade**: `get(key)` calls `onRead({ key, hit: boolean })`
* **Underlying cache (mapped)**:

  * hit → mapped from internal `onHit(ctx)` → `onRead(ctx)`
  * miss → mapped from internal `onMiss(ctx)` → `onRead({ miss:true, ...ctx })`

**Implication:**

* For `get()`, you may see:

  * one `onRead` with `{ key, value }` (hit) from underlying cache **and**
  * one `onRead` with `{ key, hit:true }` from facade

---

### ✅ `onWrite(ctx)`

**Where it fires:**

* **Facade**:

  * `set()` calls `onWrite({ key })`
  * `mutate()` calls `onWrite({ key, kind: "mutate" })`
* **Underlying cache (mapped)**:

  * internal `onSet(ctx)` maps to `onWrite(ctx)`

> Note
> The underlying `create-cache.js` code provided calls `onSet`, but does **not** obviously call `onUpdate`. See below.

---

### 🧪 `onWrite` via internal `onUpdate`

`pluginToInternal()` defines an `onUpdate(ctx)` mapping.

However, in the provided `create-cache.js`, there is no `bus.call("onUpdate", ...)`.

* **Status:** 🧪 Experimental / optional
* **Why it exists:** likely forward-compat (or for older cache engines).

---

### ✅ `onFetchStart(ctx)` / `onFetchEnd(ctx)`

**Where it fires:**

* **Facade only**, inside `prefetch()` wrapper:

  * `onFetchStart({ key })`
  * `onFetchEnd({ key, ok: boolean, error? })`

> Note
> These are not mapped through `pluginToInternal()`, so they will **not** fire from underlying `cache.prefetch()` unless the facade wrapper is used.

---

### ✅ `onInvalidate(ctx)`

**Where it fires:**

* **Facade**:

  * `invalidate(arg)` and `invalidateMany(spec)` call:

    * `onInvalidate({ matcher: argOrSpec, count })`
* **Underlying cache (mapped)**:

  * internal `onEvict(ctx)` maps to `onInvalidate(ctx)`

**Implication:**

* Your `onInvalidate` may receive:

  * `{ matcher, count }` (facade-level invalidation summary)
  * `{ key, prev }` (underlying eviction events)

---

### ✅ `onPersist(ctx)`

**Where it fires:**

* In `snapshot(opts)` when:

  * a persistence adapter exists **and**
  * `opts.persistKey` is provided

**Typical ctx:**

```js
{ size: number }
```

---

### ✅ `onHydrate(ctx)`

**Where it fires:**

* After `hydrate(payload)` runs
* After a default-cache rebuild rehydrates from a previous snapshot (`rebuildDefaultCache()`)

**Typical ctx:**

```js
{ size: number }
```

---

### ✅ `onSync(ctx)`

**Where it fires:**

* When a **CrossTabAdapter** subscription receives a message
* Called with:

  * `Object.assign({ from: "adapter" }, msg)`

---

### ✅ `onError(error, ctx)`

**Where it fires:**

* In `prefetch()` error path: `onError(e, { where: "prefetch", key })`
* Also mapped into underlying cache’s error hook (via `pluginToInternal.onError`)

---

## **4.3 Minimal Plugin Example (Safe, Dedupe-Friendly)**

```js
import { useCachePlugin } from "./cache.js";

const dispose = useCachePlugin({
  name: "logger",

  onRead(ctx) {
    // Dedupe heuristic: facade-read uses {hit}, internal-hit uses {value}
    if ("hit" in ctx) return;
    console.log("[cache] read", ctx.key, ctx.miss ? "MISS" : "HIT");
  },

  onWrite(ctx) {
    console.log("[cache] write", ctx.key, ctx.kind || "set");
  },

  onInvalidate(ctx) {
    if ("matcher" in ctx) console.log("[cache] invalidate", ctx.matcher, ctx.count);
    else console.log("[cache] evict", ctx.key);
  },

  onError(err, ctx) {
    console.warn("[cache] error", ctx, err);
  },
});

// later:
dispose();
```

---

# **5. Adapter Interfaces**

`cache.js` supports two optional “additive layer” adapters:

* Persistence adapter (manual persistence hook)
* Cross-tab adapter (custom transport for invalidations)

---

## **5.1 `PersistenceAdapter` (Confirmed)**

**Type:**

```ts
type PersistenceAdapter = {
  save: (key: string, snap: any) => Promise<void> | void,
  load: (key: string) => Promise<any> | any
}
```

**Registered via:**

```js
registerPersistenceAdapter(adapter)
```

**Used by:**

* `snapshot({ persistKey })` → calls `adapter.save(persistKey, snap)` best-effort
* `hydrate(null, { persistKey })` → calls `adapter.load(persistKey)` best-effort

> Note
> Errors are swallowed. If `save()` returns a promise, the facade attaches `.catch(() => {})`.

---

## **5.2 `CrossTabAdapter` (Confirmed)**

**Type:**

```ts
type CrossTabAdapter = {
  publish: (m: any) => void,
  subscribe: (fn: (m: any) => void) => () => void
}
```

**Registered via:**

```js
registerCrossTabAdapter(adapter)
```

**Behavior:**

* On `invalidate(arg)`, facade best-effort publishes:

  ```js
  { kind: "invalidate", matcher: arg }
  ```
* On `invalidateMany(spec)`, publishes:

  ```js
  { kind: "invalidate", matcher: spec }
  ```

**Receiving messages:**

* When the adapter subscription receives `msg`, the facade:

  * ignores if `msg._from` matches its own instance id
  * if `msg.kind === "invalidate"` → calls `_defaultCache.invalidate(msg.matcher)`
  * if `msg.kind === "revalidate"` → also calls invalidate (nudge)

> Tip
> If you’re implementing an adapter, include a sender id:
>
> ```js
> { _from: "<tab-id>", kind: "invalidate", matcher: ... }
> ```
>
> The facade will suppress loopback when `_from` matches its own generated id.

---

## **5.3 Built-in Storage Helpers (Re-exports)**

`cache.js` re-exports a suite of IndexedDB helpers from `storage.js`:

* `idbPersistence(...)`
* `configureIDBScheduler(...)`
* `estimateIDBUsage(...)`
* `compactIDB(...)`
* `sweepExpired(...)`
* `listIDBKeys(...)`
* `exportIDBSnapshot(...)`
* `importIDBSnapshot(...)`
* `onIDBBroadcast(...)`
* `createIDBDriver` (legacy)

> Note
> These are **additive**: they don’t automatically wire into the default cache unless you attach them via adapters or underlying cache options.

---

# **6. Snapshot & Hydration Payload Shapes**

This module exposes:

* `snapshot(opts)` (alias: `dehydrate`)
* `hydrate(payload, opts)`

Both call through to the underlying cache instance methods:

* `cache.serialize(opts)`
* `cache.hydrate(payload)`

---

## **6.1 Default Snapshot Shape (Confirmed)**

From the provided underlying cache source (`create-cache.js`), the cache serializer returns:

```ts
type CacheSnapshot = {
  v: number,
  entries: Array<[primKey: any, value: any, meta: {
    h: string,
    ts: number,
    ttl: number,
    swr: number,
    tags: string[]
  }]>
}
```

### **Important Keying Caveat (Confirmed)**

When the underlying ReactiveMap serializes:

* **Primitive keys** (string/number/boolean/etc.) are stored as `primKey`
* **Non-primitive keys** (objects/arrays) are not preserved; `primKey` becomes `undefined`

  * The hash `meta.h` is stored
  * On hydration, the key is reconstructed as:

    * `primKey` if present, otherwise `meta.h`
  * That means non-primitive keys rehydrate as a **string hash key**, not the original object.

> Warning
> If you intend to SSR dehydrate/hydrate and need stable key identity across server/client, prefer **string keys** (or namespace-prefixed string keys).

---

## **6.2 Snapshot Serialization Expectations**

The facade describes snapshots as “serializable”, but **values are not transformed** by this module.

* If your cache holds DOM nodes, functions, class instances, etc., `JSON.stringify(snapshot())` may fail or lose fidelity.
* The cache snapshot is “serializable” in the sense of being **plain objects/arrays** (shape-wise), not in the sense that every stored value is JSON-safe.

---

## **6.3 Example Snapshot Payload**

```js
{
  v: 1,
  entries: [
    ["user:42", { id: 42, name: "Ava" }, { h: "s:user:42", ts: 1730000000000, ttl: 60000, swr: 30000, tags: ["user"] }]
  ]
}
```

---

## **6.4 Hydrate-from-Adapter Behavior**

When you call:

```js
await hydrate(null, { persistKey: "my-app" })
```

The facade does:

1. If `payload` is falsy and `_PERSIST_ADAPTER` exists → `payload = await adapter.load("my-app")`
2. If `payload` exists → `cache.hydrate(payload)`
3. Fires plugin hooks + bus event:

   * `plugin.onHydrate({ size })`
   * `emit("hydrate", { size })`

---

# **7. Default Policy & Scheduler State Snapshots**

## **7.1 Default Global Policy (Confirmed)**

The module’s global default policy is initialized as:

```js
{
  ttl: 0,
  swr: 0,
  dedupeMs: 200,
  retry: { count: 0, baseMs: 250, jitter: true },
  maxSize: 1000,
  maxBytes: Infinity,
  persist: false,
  crossTab: false,
  optimistic: true,
  lanes: { user: "microtask", bg: "idle", sliceMs: 7 },
  staleOnFocus: true,
  staleOnReconnect: true
}
```

> Note
> The `retry` policy exists in `CachePolicy`, but this facade does not directly apply it to `prefetch()` calls in `cache.js`. Treat it as “reserved” unless you confirm usage in the deeper stack you’re running.

---

## **7.2 Default Facade Scheduler (Confirmed)**

The cooperative scheduler used for bulk operations:

```js
{ mode: "microtask", sliceMs: 7, maxOpsPerTick: 1024 }
```

Used by:

* `invalidateMany()`
* `tag()` / `untag()`
* observer scheduling budget (when building `createCacheObserver(...)`)

---

## **7.3 How Policy Maps into the Underlying Cache (Confirmed)**

When building the default cache, `cache.js` converts policy → `createCache` options:

```js
{
  ttl: pol.ttl | 0,
  swr: pol.swr | 0 || 0,
  dedupeInterval: pol.dedupeMs | 0 || 200,
  schedule: { mode: pol.lanes.user || "microtask", sliceMs: pol.lanes.sliceMs | 0 || 7 },
  persist: !!pol.persist,
  persistKey: "rnr-cache:default",
  broadcast: !!pol.crossTab,
  maxSize: pol.maxSize | 0 || 1000,
  maxBytes: Number.isFinite(pol.maxBytes) ? pol.maxBytes | 0 : Infinity,
  evictOnInit: true,
  offline: { queue: !!pol.optimistic },
  plugins: Array.from(_PLUGINS).map(pluginToInternal)
}
```

### Key takeaways:

* `lanes.bg` is **not** passed into the underlying cache here (only the user lane is).
* `persistKey` is forced to `"rnr-cache:default"` for the default cache instance.
* `optimistic` controls whether offline queue support is enabled in the underlying cache (`offline.queue`).

---

# **8. Namespace Key Normalization**

## **8.1 Namespaced Keys (Confirmed)**

`withNamespace(ns)` uses:

```js
nsKey(ns, key) => `${ns}::${stringKey}`
```

`stringKey` is computed as:

* `String(key)` if key is `string|number|boolean`
* otherwise a deterministic `stable(key)` string

---

## **8.2 `stable(value)` Determinism and Limits**

This facade’s `stable()` stringify has these properties:

### ✅ Deterministic for plain JSON-like values

* object keys are sorted
* arrays are ordered
* primitive values become `String(v)` (not JSON-escaped)

### ⚠️ No cycle handling

* it is explicitly “minimal stable stringify (no cycles)”
* cyclic objects will recurse until a runtime error

### ⚠️ Not a JSON encoding

Example:

```js
stable({ a: "x" }) // -> {"a":x}  (note: x is unquoted)
```

> Tip
> For long-lived keys and SSR friendliness, prefer explicit string keys:
>
> ```js
> const key = `user:${id}`;
> ```

---

# **9. Default Cache Rebuild Lifecycle**

Whenever the module decides the default cache must be rebuilt (`rebuildDefaultCache()`), the lifecycle is:

1. **Serialize the previous cache** (if it exists and supports `serialize()`):

   * `snap = prev.serialize()`
2. **Unsubscribe from cross-tab adapter** (if subscribed)
3. **Create a new cache instance** with the latest mapped policy:

   * `_defaultCache = _createCache(...)`
4. **Hydrate the new cache** with the previous snapshot (best-effort):

   * `_defaultCache.hydrate(snap)`
   * plugin hook: `onHydrate({ size })`
5. **Create observer wrapper** (best-effort):

   * `_observer = createCacheObserver(_defaultCache, { schedule, budgetMs, crossTab?... })`
   * failures are swallowed → `_observer = null`
6. **Wire cross-tab adapter subscription** (optional):

   * ignore loopback messages by `_from`
   * process `invalidate` and `revalidate` kinds
   * plugin hook: `onSync({ from:"adapter", ...msg })`

> Note
> This rebuild behavior is why “global config” and “plugins” are safe to apply multiple times: they are *policy-driven* and can be reapplied by replacing the underlying instance.

---

# **10. Summary**

* The **event bus** in `cache.js` is small, explicit, and scoped to the default cache.
* Plugins can be called from both:

  * the **facade** (direct calls) and
  * the **underlying cache** (via internal hook mapping)
* Snapshots are compact and structured, but **key fidelity depends on key type**:

  * primitive keys survive round-trip
  * object keys rehydrate as hash strings
* Bulk operations are cooperative by default (`microtask`, sliced), and configurable.

---

Reply: **“Begin Chapter 14”** to continue.

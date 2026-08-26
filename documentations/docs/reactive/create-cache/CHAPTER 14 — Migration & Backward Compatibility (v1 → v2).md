# **RawNode Reactive — create-cache.js Documentation**

## **CHAPTER 14 — Migration & Backward Compatibility (v1 → v2)**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

`create-cache.js` is explicitly marked as **UPDATED: v2** and ships with a strong “don’t break existing apps” posture:

* It **accepts legacy option names** and normalizes them to the v2 policy model.
* It **keeps legacy method aliases** on the returned cache facade.
* It adds modern behavior (SWR, non-blocking scheduling, cross-tab, plugins, dedupe, offline-safe mutation) while keeping the API ergonomics simple.

This chapter is a **practical upgrade guide**: what changed, what still works, what you should rename, and what to watch out for.

> Note
> This chapter focuses on what `create-cache.js` itself guarantees. Under the hood it delegates storage + SWR/LRU/TTL/persistence/cross-tab mechanics to `createReactiveMap()` (internal dependency), but you do not need to migrate to `createReactiveMap()` directly.

---

# **2. v2 Feature Surface (What You’re Upgrading *Into*)**

From the module’s header comment and exposed facade, v2 is designed around:

### **✅ Confirmed v2 capabilities (present in code)**

* **Non-blocking maintenance** via a cooperative scheduler policy (`schedule.mode`, `schedule.sliceMs`)
* **TTL + SWR (stale-while-revalidate)** caching behavior
* **Persistence** (best-effort; via the underlying reactive map)
* **Cross-tab coordination** (optional broadcast)
* **Fetch deduping** via a short dedupe window (default 200ms)
* **A `resource()` wrapper** for “SWR + Suspense-style read()”
* **Offline-safe optimistic mutation** via an optional offline queue
* **Plugins** with lifecycle hooks (`onHit`, `onMiss`, `onSet`, `onFetchStart`, etc.)

### **⚠️ Practical note about persistence counters**

`stats.persistReads` and `stats.persistWrites` exist, but at the `create-cache.js` layer they are **not wired to real “read/write” events** (because the underlying map doesn’t emit explicit persist events). Treat these counters as **reserved/placeholder signals** unless you add your own instrumentation via plugins.

---

# **3. Legacy Option Names Still Work (and the v2 Names You Should Prefer)**

v2 performs **option normalization** before building the policy.

## **3.1 Legacy → v2 mapping table**

| Legacy Option  | v2 Option       | What it means                                   | Migration status          |
| -------------- | --------------- | ----------------------------------------------- | ------------------------- |
| `max`          | `maxSize`       | LRU capacity (max number of entries)            | ✅ Supported (auto-mapped) |
| `persistent`   | `persist`       | Enables persistence in the underlying map       | ✅ Supported (auto-mapped) |
| `namespace`    | `persistKey`    | Persistence key namespace (and x-tab namespace) | ✅ Supported (auto-mapped) |
| `scheduleMode` | `schedule.mode` | Scheduler mode (`microtask`/`raf`/`idle`)       | ✅ Supported (auto-mapped) |

> Tip
> You can migrate gradually: keep legacy names today, then rename them later. Behavior remains the same because normalization happens up front.

## **3.2 Recommended v2 option names**

Prefer these in new code:

```js
import createCache from "./create-cache.js";

const cache = createCache({
  maxSize: 1000,
  ttl: 30_000,
  swr: 60_000,
  schedule: { mode: "microtask", sliceMs: 7 },
  persist: true,
  persistKey: "my-app-cache",
  broadcast: true,
});
```

---

# **4. Legacy Method Aliases Still Exist (Drop-In Compatibility)**

The returned cache facade in v2 exposes **new methods** and also retains **old names**.

## **4.1 Legacy alias table**

| Legacy Alias                             | v2 Preferred                                         | Behavior                                                |
| ---------------------------------------- | ---------------------------------------------------- | ------------------------------------------------------- |
| `cache.del(key)`                         | `rx.delete(key)` (internal) / `cache.clear()` (bulk) | Deletes a single key                                    |
| `cache.value(key)`                       | `cache.get(key)`                                     | Reads a value (with LRU touch + TTL/SWR behavior)       |
| `cache.info()`                           | `cache.stats` + `cache.size()`/`cache.keys()`        | Returns `{ size, keys }` snapshot                       |
| *(new in v2 facade)* `cache.select(key)` | `cache.select(key)`                                  | Returns a per-key signal (from underlying reactive map) |

> Note
> `cache.select(key)` is the “reactive” read primitive: it returns a signal you can subscribe to, without building your own polling.

---

# **5. Behavioral Changes That Can Surprise You**

Even with backward-compatible names, **defaults and automatic side-effects** can change how your app behaves.

## **5.1 Default “stale on focus / reconnect” is enabled**

By default:

* `staleOnFocus` is **true**
* `staleOnReconnect` is **true**

When enabled, the cache registers event listeners:

* `visibilitychange` (when document becomes visible)
* `focus`
* `online`

…and calls `rx.invalidate(() => true)` to mark everything invalid.

### Why this matters

If you are relying on “cache stays warm forever,” this changes that assumption:

* With **SWR enabled**, invalidation tends to keep stale data while nudging background revalidation (best UX).
* With **SWR disabled (`swr: 0`)**, invalidation can behave like “force expiry,” causing `get()` to return `undefined` until something refetches.

**Migration recommendation:**

```js
const cache = createCache({
  ttl: 60_000,
  swr: 0, // no SWR window
  staleOnFocus: false,
  staleOnReconnect: false,
});
```

> Tip
> If you want “auto-refresh when user returns,” enable SWR and keep the defaults. If you want “strict TTL only,” turn these off.

---

## **5.2 Dedupe window affects rapid repeated prefetch/refresh**

`prefetch()` uses a dedupe map keyed by the cache hash:

* Calls within `dedupeInterval` (default `200ms`) return the **same in-flight Promise**.

This is usually good, but if your app previously relied on “every prefetch triggers a real request,” you’ll see fewer network calls.

To emulate “always fetch,” set:

```js
const cache = createCache({ dedupeInterval: 0 });
```

---

## **5.3 Hashing got stronger (and may change key identity semantics)**

The default hash:

* Tags primitives (`s:`, `n:`, `b:`, etc.)
* Hashes arrays/objects using a **stable stringify** that:

  * is **order-aware**
  * tolerates **cycles**
  * sorts object keys for determinism

This is a major DX win, but it can affect apps that previously depended on **reference identity** for object keys.

**Migration recommendation:**

* If you used object keys and expected **reference-only identity**, provide a custom `hash()` that uses IDs.
* Or provide a custom `keyEq()` that implements your identity policy.

Example: use a stable `id` field as identity:

```js
const cache = createCache({
  hash: (k) => (k && typeof k === "object" && "id" in k ? `id:${k.id}` : String(k)),
  keyEq: (a, b) => a === b || (a && b && a.id === b.id),
});
```

---

# **6. Migration Recipes (Drop-In Upgrades)**

## **6.1 Minimal “v1 style” upgrade (no code changes)**

If v1 used `max`, `persistent`, `namespace`, or `scheduleMode`, v2 will map them:

```js
const cache = createCache({
  max: 500,
  persistent: true,
  namespace: "app-cache",
  scheduleMode: "raf",
});
```

This works, but you should prefer v2 names.

---

## **6.2 Clean rename (recommended)**

```js
const cache = createCache({
  maxSize: 500,
  persist: true,
  persistKey: "app-cache",
  schedule: { mode: "raf", sliceMs: 7 },
});
```

---

## **6.3 “Old API reads” still work**

```js
cache.del("user:1");     // still valid
cache.value("user:1");   // still valid
cache.info();            // still valid
```

…but prefer:

```js
cache.get("user:1");
cache.set("user:1", { id: 1, name: "Ada" });
```

---

## **6.4 Enable SWR in a safe way**

If you’re upgrading from strict TTL to SWR:

```js
const cache = createCache({
  ttl: 15_000,     // fresh for 15s
  swr: 60_000,     // then “stale but serve + revalidate” for 60s
});
```

> Warning
> SWR only revalidates automatically if a fetcher is bound (via `prefetch(key, fetcher)` or `resource(fetcher, { key })`), or if your app triggers revalidation intentionally.

---

## **6.5 Upgrade mutation to offline-safe mode (opt-in)**

If you enable:

```js
const cache = createCache({
  persist: true,
  persistKey: "app-cache",
  offline: { queue: true },
});
```

then `mutate()` can enqueue an offline job and retry later. Without enabling `offline.queue`, `mutate()` still works, but it executes remote immediately.

---

# **7. Deprecation Guidance (What to Avoid in New Code)**

Even though these still work:

* `max`
* `persistent`
* `namespace`
* `scheduleMode`
* `del()`, `value()`, `info()`

Prefer the v2 surface:

* `maxSize`
* `persist`
* `persistKey`
* `schedule: { mode, sliceMs }`
* `get()`, `set()`, `keys()`, `size()`, `stats`, `policy`

This keeps your app aligned with the engine’s internal policy model and reduces “surprise defaults” during future upgrades.

---

# **8. Summary**

In v2, `createCache()` is designed to be a **drop-in upgrade**:

* ✅ Legacy option names are normalized to v2 equivalents.
* ✅ Legacy method aliases are preserved.
* ✅ New v2 capabilities (SWR, prefetch dedupe, plugins, offline-safe mutate, resource wrapper) are additive.
* ⚠️ Watch out for default `staleOnFocus` / `staleOnReconnect` behavior if you don’t use SWR.

---

Reply: “Begin Chapter 15” to continue.

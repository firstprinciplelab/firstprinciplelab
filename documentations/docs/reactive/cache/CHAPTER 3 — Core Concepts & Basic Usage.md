# **RawNode Reactive Cache — `resources/assets/js/reactive/libs/cache.js` Documentation**

## **CHAPTER 3 — Core Concepts & Basic Usage**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. What You’re Building With**

`cache.js` is the **public “developer-facing” entry** for RawNode Reactive’s caching layer.

It exposes two complementary layers:

1. **A default, lazily-created cache singleton** (the “app cache”) with ergonomic helpers:

   * `get()`, `set()`, `prefetch()`, `mutate()`, `invalidate()`, `subscribe()`, `snapshot()/hydrate()`
   * Namespacing via `withNamespace()`
   * Global policy knobs via `configureDefaultCache()` / `setPolicy()` / `getPolicy()`

2. **Advanced factories / re-exports** for building custom setups:

   * `createCache()` → creates a new independent cache instance
   * `resource()` / `createResource()` → SWR resources (re-exported from `resource.js`)
   * Persistence helpers (re-exported from `storage.js`)
   * Observer utilities (re-exported from `cache-observer.js`)

> Note
> This chapter is about **concepts + the “happy-path” usage**.
> The exhaustive API reference and option tables are covered in later chapters.

---

# **2. Mental Model (The Cache Stack)**

RawNode Reactive Cache is intentionally layered:

* **`cache.js`** *(this module)* is the **facade**:

  * Keeps a **singleton default cache**.
  * Applies a **policy** (TTL/SWR/dedupe/scheduler/persist/cross-tab/etc.).
  * Adds **plugins** and a small **event bus**.
  * Provides **cooperative scheduling** for bulk operations (`invalidateMany()`, `tag()`, `untag()`).

* **`create-cache.js`** is the **engine**:

  * Implements the actual cache instance you interact with.
  * Delegates storage + TTL/SWR/LRU + persistence to **`createReactiveMap()`**.

* **`reactive-map.js`** is the **data structure & reactivity core**:

  * Map-like store with TTL, SWR, LRU eviction, tag invalidation, per-key signals, persistence, cross-tab sync.

* **`offline-queue.js`** *(optional)* powers “optimistic/offline-safe” patterns.

* **`cache-observer.js`** *(optional)* provides a selector/observer layer that can compute derived values and schedule notifications cooperatively.

### **How requests flow**

```
Your code
  │
  │  get/set/prefetch/mutate/invalidate/subscribe
  ▼
cache.js facade (default singleton)
  │  - merges policy
  │  - triggers plugins + bus events
  │  - yields cooperatively for bulk ops
  ▼
create-cache.js instance
  │  - dedupe in-flight fetches
  │  - SWR refresh bindings
  │  - optimistic mutation (optional)
  ▼
reactive-map.js store
  - O(1) reads on hot path
  - TTL/SWR/LRU + tag index
  - persistence + cross-tab sync
```

### **What’s “reactive” here?**

✅ Confirmed: The engine uses fine-grained signals internally (via `reactivity.js` / `effect-shim.js` depending on module), so the store can expose:

* **per-key signals** (`select()` in lower layers)
* **subscriptions** (`subscribe()` for patterns/events)
* **derived selectors** via observer (`createCacheObserver(...).select(...)`)

---

# **3. Core Concepts You Must Understand**

## **3.1 Keys**

✅ Confirmed: Cache keys can be **any type supported by the engine** (strings, numbers, objects, arrays…), because the underlying cache uses a hash strategy.

✅ Confirmed: Namespaced facades convert keys to **strings** using a stable serializer for objects/arrays.

### Key rules of thumb

* Use **simple string keys** when you can.
* Use **namespaces** for “feature partitions” (auth, users, feed, settings).
* If you use objects as keys inside a namespace, ensure they are **acyclic**.

> Warning
> Namespace key serialization uses a minimal stable stringify that **does not handle cyclic objects**.
> Cycles will cause recursion issues.

---

## **3.2 TTL and SWR**

### **TTL**

✅ Confirmed: `ttl` is milliseconds.

* `ttl: 0` means “don’t cache” (effectively disables TTL caching semantics).

### **SWR (stale-while-revalidate)**

✅ Confirmed: `swr` can be:

* a number (ms), or
* `true` meaning “derive SWR window from TTL”.

✅ Confirmed behavior:

* If `swr === true`, SWR becomes **`ttl / 2`** (bit-shifted, effectively floor(ttl/2)), but only when `ttl > 0`.

**In practice:**

* Fresh window: `[0 … ttl]`
* Stale-but-servable window: `(ttl … ttl + swr]`
* After that: entry is expired and removed / treated as missing.

> Tip
> If you want “serve stale briefly while background refresh happens”, set:
>
> * `ttl` to your freshness requirement
> * `swr` to your acceptable “stale grace” window

---

## **3.3 In-flight Deduping**

✅ Confirmed: The engine supports a dedupe window (`dedupeMs` in policy → `dedupeInterval` in engine) to coalesce identical in-flight fetches.

That means if two parts of your app call `prefetch(key, fetcher)` at the same time:

* only one actual fetch is performed
* both callers await the same promise (within the dedupe window)

---

## **3.4 Tags**

✅ Confirmed: Tags exist as metadata on entries and can be used for invalidation.

### Important nuance in this facade

✅ Confirmed: `tag(keys, tags)` and `untag(keys)` are implemented by **reading the current value and writing it back with new tags**.

> Warning
> `tag()` / `untag()` **reset the entry’s TTL** because they re-`set()` the value.
> This is explicitly called out in the source and is a real behavioral constraint.

---

## **3.5 Invalidation**

✅ Confirmed: You can invalidate:

* a single key
* many keys/tags (bulk)
* via predicate (function)

Invalidation is not “deletion only”—it’s a **staleness nudge** depending on the engine’s TTL/SWR state.

> Note
> Invalidation behavior depends on the engine (`reactive-map.js`) rules:
>
> * If the argument matches an existing key, it invalidates that key.
> * If it’s a string and matches a tag index, it invalidates keys for that tag.
>   This can create ambiguity if a key name collides with a tag name.

---

## **3.6 Cooperative Scheduling (No UI Jank)**

✅ Confirmed: This facade uses a cooperative scheduler for heavy loops:

* `invalidateMany()`
* `tag()`
* `untag()`

Modes:

* `"microtask"` (fastest, least yielding)
* `"raf"` (yields to next frame)
* `"idle"` (yields to idle time, best for large work)

This is designed so bulk work doesn’t block rendering.

---

## **3.7 Default Cache vs Independent Cache Instances**

### Default singleton

✅ Confirmed:

* Created lazily on first access (`getDefaultCache()` or any default op)
* Rebuilt when policy changes (so options/plugins bind correctly)

### Independent instances

✅ Confirmed:

* `createCache(opts)` returns a new cache instance not tied to the default singleton
* Useful for:

  * isolated widgets
  * tests
  * multiple caches with different persistence keys/policies

> Tip
> Use the default singleton for “application state cache”.
> Use independent instances for “component-local cache” or sandboxed behavior.

---

# **4. Quick Start (The Smallest Useful Setup)**

This example is intentionally minimal: it uses the default singleton and caches user data.

```js
import {
  configureDefaultCache,
  prefetch,
  get,
  subscribe,
  invalidate
} from "./reactive/libs/cache.js";

// 1) Configure global behavior (safe to call multiple times)
configureDefaultCache({
  ttl: 30_000,          // cache for 30s
  swr: true,            // serve stale for ttl/2 while revalidating
  dedupeInterval: 200,  // coalesce in-flight fetches
});

// 2) Fetcher
async function fetchUser(signal) {
  const res = await fetch("/api/me", { signal });
  if (!res.ok) throw new Error("Failed to load /api/me");
  return res.json();
}

const KEY = "auth:me";

// 3) Prefetch (stores result)
await prefetch(KEY, fetchUser);

// 4) Read cached value
console.log("Cached user:", get(KEY));

// 5) Subscribe to changes
const stop = subscribe(KEY, (evt) => {
  // Underlying engine emits structured events here (type/set/update/delete/etc.)
  console.log("Cache change:", evt);
});

// 6) Force refresh later by invalidating
invalidate(KEY);

// cleanup
stop();
```

Expected behavior:

* First `prefetch()` fetches and stores.
* `get()` returns immediately (hot path).
* `invalidate()` marks the entry stale so SWR mechanisms can refresh it on next access.

---

# **5. Basic Usage Patterns (Minimal → Practical)**

## **5.1 Plain `get()` / `set()`**

Use this for data you already have and want to share reactively.

```js
import { set, get } from "./reactive/libs/cache.js";

set("ui:theme", "dark");
console.log(get("ui:theme")); // "dark"
```

---

## **5.2 `prefetch()` as “request memoization”**

```js
import { prefetch, get } from "./reactive/libs/cache.js";

async function fetchPosts(signal) {
  const res = await fetch("/api/posts", { signal });
  return res.json();
}

await prefetch("posts:list", fetchPosts, { reason: "route-enter" });

console.log(get("posts:list"));
```

✅ Confirmed: `prefetch()` triggers plugin hooks and emits facade events (`fetch:start`, `fetch:end`) on the internal bus.

---

## **5.3 `mutate()` for optimistic updates**

`mutate()` is the “cache-first” way to implement optimistic UI.

```js
import { mutate, get } from "./reactive/libs/cache.js";

set("counter", 0);

await mutate("counter", (prev) => (prev ?? 0) + 1);

console.log(get("counter")); // 1
```

> Note
> The underlying engine supports “remote mutation effects” and rollback/merge policies, but those are part of the engine’s `mutate()` contract (documented later).
> This facade forwards `meta` through.

---

## **5.4 Namespaces: `withNamespace("users")`**

This is the safest way to avoid accidental key collisions.

```js
import { withNamespace } from "./reactive/libs/cache.js";

const users = withNamespace("users");

users.set(42, { id: 42, name: "Ada" });

// namespaced keys are stored as "users::<normalized>"
console.log(users.get(42)); // { id: 42, name: "Ada" }
```

✅ Confirmed: namespace keys normalize primitives with `String(...)` and objects/arrays with a stable stringify.

---

## **5.5 Tagging for broad invalidation**

```js
import { set, tag, invalidateTag } from "./reactive/libs/cache.js";

set("post:1", { id: 1, title: "Hello" });
set("post:2", { id: 2, title: "World" });

// Attach a tag to both keys (TTL will be reset when tags are applied)
await tag(["post:1", "post:2"], "posts");

// Later invalidate by tag
invalidateTag("posts");
```

> Warning
> Because tags are applied via `set()`, TTL is reset as a side-effect.

---

## **5.6 Bulk invalidation without freezing the UI**

`invalidateMany()` is cooperative and yields between chunks.

```js
import { invalidateMany, configureScheduler } from "./reactive/libs/cache.js";

configureScheduler({ mode: "idle", sliceMs: 7, maxOpsPerTick: 512 });

await invalidateMany({
  keys: Array.from({ length: 5000 }, (_, i) => `item:${i}`),
  tags: ["posts", "users"],
});
```

✅ Confirmed: bulk invalidation yields after `maxOpsPerTick` operations.

---

# **6. Edge Cases & Gotchas (You’ll Thank Yourself Later)**

## **6.1 Namespace key serialization is “stable”, not “cycle-safe”**

* Good: `{ a: 1, b: 2 }` and `{ b: 2, a: 1 }` stringify the same.
* Bad: cyclic objects will break.

**Best practice:** never pass cyclic objects into `withNamespace(ns).get/set/...`.

---

## **6.2 `invalidateTag(tag)` can collide with a key named `tag`**

The engine decides whether a string is a key vs a tag based on whether the key exists.

**Best practice:** prefix tags (e.g. `tag:posts`) or keep tag names in a separate naming convention.

---

## **6.3 `tag()` / `untag()` reset TTL**

If you need “tag changes without TTL reset”, that capability would require a different lower-level API.

**Best practice:** apply tags at write time:

```js
import { set } from "./reactive/libs/cache.js";

set("post:1", { id: 1, title: "Hello" }, { tags: ["posts"] });
```

---

## **6.4 `subscribe(selectorFn, cb)` depends on observer availability**

✅ Confirmed: selector subscriptions use an internal `_observer` if creation succeeds.

If observer creation fails (best-effort), selector subscriptions may become a no-op.

**Best practice:** treat selector subscriptions as “progressive enhancement” unless you explicitly manage your own observer instance.

---

# **7. Performance Notes (Basic)**

✅ Confirmed characteristics from the code design:

* **Hot path**: `get(key)` is designed to be O(1) and minimal overhead.
* **Bulk paths**: operations that touch many keys are sliced and yield (`invalidateMany`, `tag`, `untag`).
* **Avoid**:

  * tagging thousands of keys in one synchronous loop without cooperative scheduling
  * high-frequency invalidations when you could instead invalidate by tag/prefix

> Tip
> If you expect thousands of entries or frequent churn, configure:
>
> * `maxSize` (LRU)
> * `maxBytes` (soft memory cap, approximation)
> * scheduler mode `"idle"` for bulk operations

---

# **8. Security & Safety Notes (This Chapter’s Scope)**

This cache layer is fundamentally “data-only” and does not inject HTML into the DOM.

Still, two important safety guidelines apply:

* **Do not cache untrusted HTML strings** and later treat them as safe elsewhere.
* If you use cross-tab adapters or persistence adapters, treat payloads as potentially stale or attacker-controlled if your environment is compromised.

> Note
> Cross-tab messaging is “best-effort” and intentionally swallow-errors to avoid crashing the app.

---

# **9. Chapter Summary**

In this chapter you learned the essentials:

* The cache stack is **layered**: facade → engine → reactive map → optional observer/offline queue.
* The default singleton cache is **lazy**, policy-driven, pluginable, and designed for **fast hot paths**.
* The key concepts are:

  * **keys**, **TTL**, **SWR**, **dedupe**
  * **tags** and invalidation
  * **namespaces**
  * **cooperative scheduling** to protect UI responsiveness

---

Reply: “Begin Chapter 4” to continue.

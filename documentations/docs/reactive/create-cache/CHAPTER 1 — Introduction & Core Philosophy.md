# **RawNode Reactive — `create-cache.js` Documentation**

## **CHAPTER 1 — Introduction & Core Philosophy**

*(Production-Grade, Enterprise-Level Documentation)*

---

## Table of Contents (This Documentation)

* **CHAPTER 1** — Introduction & Core Philosophy *(this chapter)*
* **CHAPTER 2** — When to Use It vs Not Use It
* **CHAPTER 3** — Mental Model (How It Works Internally)
* **CHAPTER 4** — Quick Start (Minimal Example)
* **CHAPTER 5** — API Reference (Exhaustive)
* **CHAPTER 6** — Configuration & Options Deep Dive
* **CHAPTER 7** — Recipes (Real-World Patterns)
* **CHAPTER 8** — Performance Characteristics & Optimizations
* **CHAPTER 9** — Debugging & Troubleshooting
* **CHAPTER 10** — Security & Safety Notes
* **CHAPTER 11** — Compatibility (Browser + SSR)
* **CHAPTER 12** — FAQ
* **CHAPTER 13** — Reference Appendix

---

# **1. Introduction**

`resources/assets/js/reactive/libs/create-cache.js` is RawNode Reactive’s **production-grade cache factory** — a **non-blocking**, **SWR-capable**, **persistable**, **cross-tab-aware**, and **reactivity-friendly** cache layer built on top of the framework’s fine-grained primitives.

It exists for one goal:

### **Make “data caching” feel like a first-class reactive primitive.**

This module doesn’t just store values. It also provides:

* **TTL (time-to-live)** expiration
* **SWR (stale-while-revalidate)** behavior
* **LRU eviction** (capacity-based, and a *soft* bytes budget)
* **Dedupe windows** for overlapping fetches/prefetches
* **Reactive stats** (`hits`, `misses`, `inflight`, etc.) via signals
* **Persistence + hydration** via `serialize()` / `hydrate()`
* **Cross-tab sync** (when enabled)
* **A plugin hook surface** (for logging/metrics/instrumentation)
* **An ergonomic “resource” wrapper** for fetch + read/refresh patterns
* **Optimistic mutation** with optional remote reconciliation and conflict policies

Even though it can power SPA routing data, controllers/models, or component-level caching, this module is intentionally **framework-agnostic inside RawNode Reactive**: it’s a utility you can use anywhere you can import an ES module.

---

# **2. What Problem Does `create-cache.js` Solve?**

Modern reactive UIs repeatedly hit the same problems:

### **✔ Challenge 1 — You need caching, but you still want fine-grained reactivity**

If your UI is signal-driven, you don’t want to bolt on a black-box cache that doesn’t integrate with your reactive graph.

`createCache()` exposes signals for key data, plus reactive stats, so the cache can be **observed** (not just queried).

---

### **✔ Challenge 2 — “Fresh vs stale” is not binary**

Real apps need nuanced behavior:

* Use cached data immediately (even if stale)
* Refresh in the background
* Avoid duplicate requests when multiple components ask for the same key
* Revalidate on focus/online reconnection

This module is built around **TTL + SWR semantics** and **deduped revalidation**.

---

### **✔ Challenge 3 — “Cache invalidation” must be ergonomic**

In real apps, invalidation happens by:

* exact key
* tags (“invalidate everything related to `users`”)
* predicates (“invalidate everything matching this rule”)

This cache exposes invalidation as a first-class operation (delegated to the underlying reactive map).

---

### **✔ Challenge 4 — Persistence and hydration need to be deliberate**

If you do SSR or “server → client hydration”, you need a way to:

* serialize a cache snapshot on the server (or after fetch)
* hydrate it on the client without blocking rendering

This module includes **`serialize()`** + **`hydrate()`**, and the underlying storage restore is **time-sliced** (non-blocking).

---

### **✔ Challenge 5 — Observability is not optional in production**

Caches can silently do the wrong thing for weeks if you can’t observe them.

This module keeps reactive counters for:

* hits / misses
* inflight fetches
* sets / updates
* expirations / evictions / revalidations
* approximate memory bytes (best-effort)

…and a plugin system for deeper instrumentation.

---

# **3. Core Philosophy (Design Goals)**

`create-cache.js` follows a very “RawNode Reactive” set of design values:

### **1) Reactive by default**

The cache is not just “storage”.

* Key selection is signal-driven (via the underlying map’s per-key signals)
* Stats are **signals** you can bind into UI/devtools
* The “resource” wrapper exposes signals like `status`, `error`, `refreshedAt`

---

### **2) Non-blocking by default**

The module is designed to **avoid long tasks**:

* It delegates sweeping/restore and other heavy work to cooperative scheduling
* It supports scheduling modes:
  **`microtask` | `raf` | `idle`** (with a `sliceMs` budget)

> Tip
> If you expect thousands of entries or large hydration snapshots, prefer `schedule.mode: "idle"` with a reasonable `sliceMs` (e.g. `7–12ms`) so the UI remains interactive.

---

### **3) Safe defaults**

By default, the cache is:

* **in-memory**
* **not broadcast across tabs**
* **not persisted**
* **TTL/SWR off** unless configured

This keeps behavior predictable and avoids “surprise persistence”.

---

### **4) Deterministic keys (with a real hashing strategy)**

A cache is only as good as its key behavior.

This module defaults to a **deterministic hash**:

* primitives: tagged (`s:...`, `n:...`, etc.)
* arrays/objects: stable stringify (order-aware, cycle-tolerant)

This is intentionally more *value-like* than identity hashing.

> Warning
> Hashing is powerful — and dangerous if misunderstood.
> If your keys include functions, symbols, or objects with non-stable structure, you should consider supplying your own `hash(key)` function for correctness and performance (Chapter 6 goes deep here).

---

### **5) “SWR as a workflow”, not a buzzword**

SWR here means:

* stale values may still be served
* revalidation can happen in the background
* focus/online can nudge invalidation to refresh your data layer

The underlying map handles the SWR window behavior; this cache adds:

* dedupe windows
* a “resource” convenience layer
* a friendlier facade for common app patterns

---

# **4. Relationship to the RawNode Reactive Stack**

This module is a **facade** over RawNode Reactive primitives:

### **Dependency 1 — `reactivity.js`**

Used for:

* signals (`signal()`)
* derived values (`computed()`)
* batched updates (`batch()`)

In this module, signals are primarily used for:

* live stats counters
* resource status/error metadata
* “policy view” snapshots for devtools

---

### **Dependency 2 — `reactive-map.js`**

This is the real engine underneath.

`createCache()` uses `createReactiveMap()` for:

* storage
* TTL expiration + SWR window logic
* LRU capacity eviction
* tag invalidation
* persistence and restore
* optional cross-tab sync
* per-key signals (the source of truth for `select()`)

`create-cache.js` focuses on developer ergonomics:

* `prefetch()` with dedupe
* `mutate()` with optimistic update + conflict policies
* `resource()` wrapper with Suspense-style `read()`
* a friendlier `subscribe()` matcher (key/glob/predicate)
* a coherent stats/policy surface

---

### **Dependency 3 — `offline-queue.js` (optional integration)**

If `offline.queue === true`, the cache creates an internal offline queue instance.

This is used as a **best-effort persistence/backpressure layer** around optimistic mutation workflows.

> Note
> ✅ Confirmed: the cache can enqueue mutation “intent” items when offline queueing is enabled.
> ⚠️ Needs verification (behavioral expectation): because functions (like your `remote()` callback) cannot be serialized, this module cannot “replay” your exact remote mutation after a reload **without additional system-level wiring**. In practice, offline queueing mainly helps **retain local optimistic state** (especially when persistence is enabled), and can serve as an intent log.

(We’ll treat this carefully and precisely in Chapter 7 recipes.)

---

# **5. What This Module Exports**

This module has a deliberately small top-level API:

* **Named export:** `createCache(opts?)`
* **Default export:** `createCache`

That’s it. Everything else is behind the returned cache instance.

```js
import createCache, { createCache as createCacheNamed } from "./create-cache.js";

const a = createCache();
const b = createCacheNamed();

console.log(typeof a.get); // "function"
console.log(typeof b.prefetch); // "function"
```

---

# **6. What You Get (Feature Snapshot)**

Here’s what `createCache()` is designed to deliver, at a glance:

### **Core caching**

* TTL expiration (optional)
* LRU eviction (by capacity)
* Soft eviction by approximate byte budget (optional)

### **SWR (Stale-While-Revalidate)**

* Serve stale values within SWR window
* Revalidation hooks
* Focus/online triggers that invalidate keys to “nudge” refresh flows

### **Async ergonomics**

* `prefetch()` with dedupe window
* `resource()` wrapper with:

  * `read()` (Suspense-style: throws a Promise until ready)
  * `refresh()`
  * reactive `status` and `error`

### **Mutation ergonomics**

* optimistic `mutate(key, updater, meta)`
* optional `remote()` reconciliation
* conflict policies: `"server-wins" | "client-wins" | "merge"`

### **Observability**

* reactive signals for hits/misses/inflight/etc.
* plugin hooks (`onHit`, `onMiss`, `onFetchStart`, `onFetchEnd`, etc.)
* `policy.value` signal as a devtools-friendly “policy snapshot”

> Note
> Some counters are “best-effort” and intentionally non-fatal. If a plugin throws, it is swallowed; if persistence bookkeeping is unavailable, the cache continues to work.

---

# **7. Who Should Use `createCache()`?**

Use this module when you want any of the following:

### **1) A shared cache for async data in a signal-driven UI**

Examples:

* API responses (`["user", id]`, `["posts", page]`)
* computed “view models” derived from raw responses
* template-level caches for expensive derived structures

### **2) A cache that can survive navigation and hydration**

Examples:

* SSR snapshot → hydrate cache on client → UI is immediately consistent
* persist across reloads (when persistence is enabled)

### **3) A cache you can instrument**

Examples:

* log cache hit rates per key prefix
* emit analytics when eviction occurs
* debug SWR revalidation patterns

### **4) A cache that plays well with “reactive resources”**

If you like the ergonomics of “resource handles” (status/error/read/refresh), this module gives you that without needing a separate library.

---

# **8. When NOT to Use It (High-Level Anti-Patterns)**

There are cases where this module is the wrong tool:

### **1) You only need a dumb map**

If you just want a `Map()` with no TTL/SWR/persistence/invalidation, use `Map` directly or the underlying `createReactiveMap()`.

### **2) You need strict, audited memory accounting**

This module uses **best-effort byte estimation** (`JSON.stringify`-style sizing). That’s good for “soft budgets,” not for strict memory enforcement.

### **3) You want offline mutation replay across reloads with guaranteed remote dispatch**

This module supports optimistic mutation workflows and can optionally queue “intent”, but remote execution is a function callback and is not serializable. If you need guaranteed replay, you’ll want an application-level outbox strategy designed specifically for that (we’ll cover safe patterns later).

---

# **9. Summary**

`create-cache.js` is the **DX layer** over RawNode Reactive’s caching engine:

* reactive by design (signals everywhere that matter)
* SWR-ready (stale data + revalidation workflows)
* non-blocking (time-sliced where it counts)
* optionally persistent and cross-tab aware
* built for production observability (stats + plugins)
* includes ergonomic async patterns (prefetch + resource + mutate)

---

**Reply: “Begin Chapter 2” to continue.**

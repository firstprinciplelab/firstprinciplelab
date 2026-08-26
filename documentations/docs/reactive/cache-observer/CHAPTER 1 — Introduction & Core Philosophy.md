# **RawNode Reactive — `cache-observer.js` Documentation**

## **CHAPTER 1 — Introduction & Core Philosophy**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **Table of Contents (Full Document)**

* **CHAPTER 1 — Introduction & Core Philosophy** *(you are here)*
* **CHAPTER 2 — When to Use It vs Not Use It**
* **CHAPTER 3 — Mental Model (How It Works Internally)**
* **CHAPTER 4 — Quick Start (Minimal Example)**
* **CHAPTER 5 — API Reference (Exhaustive)**
* **CHAPTER 6 — Configuration & Options Deep Dive**
* **CHAPTER 7 — Recipes (Real-World Patterns)**
* **CHAPTER 8 — Performance Characteristics & Optimizations**
* **CHAPTER 9 — Debugging & Troubleshooting**
* **CHAPTER 10 — Security & Safety Notes**
* **CHAPTER 11 — Compatibility**
* **CHAPTER 12 — FAQ**
* **CHAPTER 13 — Reference Appendix**

---

# **1. Introduction**

`resources/assets/js/reactive/libs/cache-observer.js` (“**Cache Observer**”) is RawNode Reactive’s **instrumentation + observation layer** for a cache object.

It turns a plain cache (something with `get()` / `set()`) into a **reactive, observable, scheduler-aware data source**, without requiring you to rewrite your cache or adopt a new storage abstraction.

### ✅ Confirmed (from source)

Cache Observer:

* **Wraps an existing cache instance in-place** by overriding methods such as:

  * `cache.get`, `cache.set`, `cache.del`, `cache.invalidate`, `cache.clear`
* **Emits structured cache events** like:

  * `hit`, `miss`, `expire`, `set`, `update`, `evict`, `invalidate`, `clear`, `revalidate`, `refresh`, `persist`, `error`
* **Provides reactive accessors (signals)** for:

  * specific keys (exact key observation)
  * patterns (glob/prefix/predicate/tag observation)
  * derived selectors (`select()`)
* **Cooperatively schedules observer work** using:

  * `microtask` / `raf` / `idle` yielding
  * a time budget per drain slice (`budgetMs`)
  * priority lanes (high/normal/low)
* Supports (optional) **cross-tab invalidation / revalidation** using:

  * `BroadcastChannel` when available
  * `localStorage` “storage event” fallback when not

### What this module exports

This module exports two public functions:

* **`createObserverBus()`** — tiny plugin bus used internally (and also useful standalone)
* **`createCacheObserver(cache, userOpts?)`** — instruments a cache and returns the observer API

> Note
> Cache Observer is **zero-dependency in practice**, but it intentionally relies on two **internal** RawNode Reactive utilities:
>
> * `effect-shim.js` → provides `signal()`, `effect()`, `batch()`, `onCleanup()`
> * `helpers.js` → provides cooperative scheduling (`timeSlice`, helpers policy, `stableStringify`, etc.)

### The “big idea”

### **“Your cache is your reactive store — if it’s observable.”**

Cache Observer makes the cache observable and reactive *without* turning it into a different thing.

You keep:

* your current cache interface
* your current keys
* your current TTL/SWR semantics (if your cache supports them)

…and you gain:

* reactive subscriptions
* instrumentation hooks
* cross-tab coherence tools
* SWR-style revalidation pipelines

---

# **2. What Problem Does Cache Observer Solve?**

Caching is easy.

**Correct caching in real applications** is where it gets painful.

Cache Observer exists because modern client apps repeatedly hit the same problems:

---

## **✔ Problem 1 — “I can’t tell what my cache is doing.”**

Without instrumentation, you have no visibility into:

* cache hit rate
* miss storms
* frequent evictions
* accidental invalidation loops
* whether “stale” data is being served too long

Cache Observer introduces a consistent event stream:

* `hit`, `miss`, `expire` (read-side)
* `set`, `update`, `evict` (write-side)
* `invalidate`, `clear` (structural)
* `revalidate`, `refresh` (SWR pipeline)
* `error` (failures from plugins/watchers/revalidate/persist)

---

## **✔ Problem 2 — “I want reactive UI from cached data without wiring everything manually.”**

You often want to build UI that reacts to cache state:

* debug overlays (“what keys exist right now?”)
* status chips (“data is stale / fresh / missing”)
* offline banners (“misses increasing”)
* skeleton/placeholder logic tied to cache fills

Cache Observer provides **signal-backed access to cache values**, enabling:

* reactive reads for an exact key
* reactive aggregation for patterns/tags
* derived selections across keys

---

## **✔ Problem 3 — “Scanning or updating lots of cache keys freezes the UI.”**

Caches can be big:

* search results
* hydrated SSR payloads
* route-level prefetches
* multi-tenant API responses
* component memoization keys

Cache Observer handles heavy work using **cooperative time slicing**:

* process a little work
* yield to browser (`microtask`/`raf`/`idle`)
* continue later

This applies to:

* pattern observer initial scans
* revalidation scheduling across many keys
* queued events / handlers

---

## **✔ Problem 4 — “Multiple tabs drift out of sync.”**

In multi-tab environments, one tab may:

* invalidate a key
* refresh a response
* clear a cache namespace

Other tabs still think the data is valid.

Cache Observer can broadcast **coarse coherence events** across tabs:

* invalidate matchers
* (optionally) trigger revalidation pipelines

---

## **✔ Problem 5 — “I need SWR-like refresh without stampedes.”**

Real UIs frequently want:

* show cached content now (even if stale)
* refresh quietly in the background
* avoid 10 identical network requests for the same key

Cache Observer includes a **singleflight revalidate pipeline**:

* only one fetch per key at a time (`inFlight` map)
* refresh writes back into cache
* emits `revalidate` then `refresh`

> ⚠️ Needs careful reading (confirmed behavior, but surprising)
> `await observer.revalidate(...)` waits for **scheduling**, not for every fetch to finish.
> It schedules revalidation tasks cooperatively; fetch promises continue running afterward.
> (This will be documented precisely in the API chapter.)

---

# **3. Why “Zero Dependencies” Matters Here**

RawNode Reactive’s philosophy is:

### **“The browser is the runtime. The framework is the policy.”**

Cache Observer follows that:

### ✅ Confirmed traits

* **No third-party packages**
* **No bundler assumptions**
* **No runtime “event emitter” dependency**
* Uses only:

  * internal RawNode Reactive modules (`effect-shim.js`, `helpers.js`)
  * native platform APIs when present (`BroadcastChannel`, `localStorage`, timers)

### Why this matters for caches specifically

Caches sit at the center of your app:

* if cache instrumentation is heavy, everything slows down
* if cache instrumentation throws, everything breaks
* if cache instrumentation requires external libs, your app becomes fragile

Cache Observer stays:

* **tiny**
* **defensive**
* **fail-safe** (plugins and errors are isolated and swallowed)

> Note
> The plugin bus is intentionally “never-throw”: plugin hook exceptions are caught and ignored so instrumentation cannot take down the UI.

---

# **4. Relationship to the RawNode Reactive Framework**

Cache Observer is designed as a **library module** that fits into both sides of RawNode Reactive:

### **Unopinionated mode (reactive primitives)**

It directly uses:

* `signal()` → to represent observable cache values and snapshots
* `effect()` → to recompute derived selectors over time
* cooperative scheduling policy shared via helpers

This means you can build purely composable reactive logic around cache changes.

---

### **Opinionated mode (SPA + SSR + hydration ecosystems)**

Even though Cache Observer does not implement routing, SSR, or hydration itself:

* it aligns its scheduling policy with the shared `helpers.js` policy
* it is “stack-cooperative” (same yield modes and slice budgeting)

So when the rest of the system is busy (DOM morphing, route transitions, directive bindings), Cache Observer tries not to introduce long tasks.

---

## **4.1 The required cache interface (minimum contract)**

### ✅ Confirmed required methods

Cache Observer **requires** the cache object to provide:

* `cache.get(key)`
* `cache.set(key, value, ttl?, swr?)`

If missing, it throws:

* `"[cache-observer] cache with get/set required"`

### 🧩 Optional methods (capability-based behavior)

If present, Cache Observer will use:

* `cache.del(key)` — for eviction behavior
* `cache.has(key)` — to distinguish `set` vs `update`
* `cache.clear()` — for full resets
* `cache.invalidate(matcher)` — for bulk invalidation (otherwise it deletes keys itself)
* `cache.info(key)` — for TTL expiration detection on misses (`age`/`ttl` semantics)

### ⚠️ External dependency (not defined here)

The module also *optionally* inspects:

* `cache._raw`

…and assumes it may be a `Map` or map-like store with `.keys()`, `.size`, `.entries()`, `.delete()`, `.clear()`.

This is **not guaranteed** by this module; it is an integration point with the underlying cache implementation.

> Note
> If `_raw` does not exist, Cache Observer still works, but:
>
> * some scans fall back to a “seen keys” set
> * persistence snapshotting becomes unavailable
> * some metrics (like size) become estimates

---

# **5. Philosophical Goals of `cache-observer.js`**

Cache Observer is designed around these principles:

---

## **1) Instrument without rewriting**

You should be able to do this:

* bring your cache
* wrap it
* observe it

…without having to adopt a new cache type.

This is why the module instruments the cache **non-destructively** (captures bound originals, then overrides methods).

---

## **2) Never block the UI**

Observer work is intentionally:

* queued
* sliced
* yielded

Even event emissions themselves are treated as scheduled work, and lower priority work is coalesced.

---

## **3) Priority lanes reflect real product needs**

Cache events are not equal:

* `clear` / `evict` / `invalidate` should be fast and high priority
* `hit` / `miss` noise should not dominate the main thread

The module models this with:

* **HIGH** lane
* **NORMAL** lane
* **LOW** lane (supports coalescing)

---

## **4) Extensions must be safe**

Plugins are allowed to be buggy.

Your cache system must not be.

So Cache Observer isolates plugin failure:

* plugin hooks are wrapped in `try { } catch { }`
* errors are optionally surfaced via an `onError` hook, but are not allowed to crash the observer loop

---

## **5) Cross-tab correctness is opt-in**

Cross-tab broadcasting can be powerful — and dangerous.

So:

* it is disabled by default (`crossTab: false`)
* it uses “ignore own broadcasts” via an instance ID
* it uses coarse events (matcher-based), not per-write replication

> 🧪 Experimental / optional
> Cross-tab behavior depends heavily on platform support (`BroadcastChannel` vs `localStorage` fallback).
> Exact differences (and gotchas) will be documented in later chapters.

---

# **6. Who Should Use Cache Observer?**

Cache Observer is ideal if you want:

### ✅ You should use it when…

* You have a client-side cache and want **reactive UI** tied to cached values
* You want cache instrumentation for:

  * debugging
  * analytics hooks
  * performance overlays
  * visibility into invalidation patterns
* You need **SWR revalidation** (fetch → refresh → emit events) with singleflight per key
* You operate in multi-tab contexts and want optional:

  * invalidation broadcast
  * revalidation triggers
* You care about responsiveness under load (large caches / many events)

---

### 🚫 You probably should NOT use it when…

* You cannot allow **in-place patching** of the cache object (this module overrides cache methods)
* You need a fully featured persistence layer with:

  * automatic restore
  * schema migrations
  * structured storage formats
    *(this module’s persistence is snapshot-oriented and capability-limited; details later)*
* You require strict deterministic cross-tab behavior in environments without `BroadcastChannel`

  * the fallback strategy is intentionally minimal

---

## **End of Chapter 1**

Reply: **“Begin Chapter 2”** to continue.

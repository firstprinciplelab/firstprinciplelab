# **RawNode Reactive Cache — `resources/assets/js/reactive/libs/cache.js` Documentation**

## **CHAPTER 1 — Introduction & Core Philosophy**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **0. Table of Contents**

* **CHAPTER 1 — Introduction & Core Philosophy**
* **CHAPTER 2 — When to Use It vs Not Use It**
* **CHAPTER 3 — Mental Model: How the Cache Facade Works**
* **CHAPTER 4 — Quick Start: Minimal, Useful Examples**
* **CHAPTER 5 — API Surface Map**
* **CHAPTER 6 — Default Cache Singleton API**
* **CHAPTER 7 — Policies, Scheduler, and Namespaces**
* **CHAPTER 8 — SSR, Snapshot/Hydrate, and Persistence**
* **CHAPTER 9 — Plugins, Event Bus, and Observability**
* **CHAPTER 10 — Recipes: Real-World Patterns**
* **CHAPTER 11 — Performance Characteristics & Optimizations**
* **CHAPTER 12 — Debugging & Troubleshooting**
* **CHAPTER 13 — Security & Safety Notes**
* **CHAPTER 14 — Compatibility**
* **CHAPTER 15 — FAQ**
* **CHAPTER 16 — Reference Appendix**

---

# **1. Introduction**

`cache.js` is RawNode Reactive’s **public cache facade**: a **build-free**, **zero-dependency**, **ESM-first** entry point that exposes a **high-level caching API** while delegating the heavy lifting (TTL/SWR/LRU/persistence/cross-tab/offline/observer integration) to internal modules like `create-cache.js`, `reactive-map.js`, `storage.js`, and `cache-observer.js`.

This module exists for developers who want a **single, stable, production-grade cache surface** that:

* feels ergonomic for everyday app usage (`get`, `set`, `prefetch`, `mutate`)
* supports **SSR → hydrate** workflows (`snapshot` / `hydrate`)
* supports **namespaces** (`withNamespace()`) without forcing custom key design
* supports **pluggability** and observability (plugins + event bus + optional observer)

It also provides a **default singleton cache** that is created lazily and can be configured and rebuilt safely as policy changes—without leaking globals.

---

## **1.1 What this module exports (high-level)**

This module is intentionally split into two layers:

### **A) The “default cache singleton” facade (most apps use this)**

* `getDefaultCache()`
* `configureDefaultCache()`
* `setPolicy()` / `getPolicy()`
* `configureScheduler()`
* `prefetch()`, `get()`, `set()`, `mutate()`
* `invalidate()`, `invalidateMany()`, `invalidateTag()`
* `subscribe()`
* `snapshot()` / `dehydrate` (alias), `hydrate()`
* `tag()`, `untag()`
* `withNamespace()`
* Plugins + events:

  * `useCachePlugin()`
  * `on()`, `off()`, `emit()`
  * `registerPersistenceAdapter()`
  * `registerCrossTabAdapter()`

### **B) “Advanced / escape hatch” factory exports**

* `createCache(opts)` → create a completely independent cache instance (no singleton)
* `resource()` / `createResource` → create an SWR resource (re-exported alias)

### **C) Back-compat / additive re-exports**

From `storage.js` (IndexedDB tooling + maintenance helpers):

* `idbPersistence`, `configureIDBScheduler`, `estimateIDBUsage`, `compactIDB`, `sweepExpired`,
  `listIDBKeys`, `exportIDBSnapshot`, `importIDBSnapshot`, `onIDBBroadcast`, `createIDBDriver`

From `resource.js`:

* `rehydrate`, `useResourcePlugin`

From other internal libs (exposed as utilities):

* `createObserverBus`, `createCacheObserver`
* `createReactiveMap`
* `createOfflineQueue`

> Note
> The full export list, signatures, and behavioral contracts are documented in later chapters—especially **CHAPTER 5–9**.

---

# **2. What Problem Does `cache.js` Solve?**

Modern reactive apps repeatedly face the same caching and state-sync problems. `cache.js` is the “front door” solution for those problems.

## **✔ Challenge 1 — Fetching the same data repeatedly wastes time and bandwidth**

Without caching, views and components tend to re-fetch identical data across:

* route changes
* re-renders
* multiple widgets needing the same dataset

**`prefetch()` + TTL** solves the “duplicate network” problem.

## **✔ Challenge 2 — You need Stale-While-Revalidate (SWR) without a heavy dependency**

Apps want the UX of:

* show cached data immediately (even if stale)
* refresh in the background
* update reactive consumers when fresh data arrives

This is handled under the hood by the underlying cache engine; `cache.js` provides **the stable public API**.

## **✔ Challenge 3 — Multiple tabs must stay coherent**

If a user has your app open in 2+ tabs:

* invalidations must propagate
* writes should not leave other tabs stale for long

`cache.js` supports cross-tab invalidation in two ways:

* via underlying cache broadcast options
* via an **optional cross-tab adapter** you can register at this facade level

## **✔ Challenge 4 — SSR/hydration needs a reliable snapshot format**

SSR apps need:

* server-generated cache snapshots (dehydrate)
* client hydration (rehydrate/hydrate)
* minimal, serializable payloads

This module exposes `snapshot()`/`dehydrate` and `hydrate()` for that workflow.

## **✔ Challenge 5 — Bulk operations can freeze the UI if done synchronously**

Invalidating or tagging thousands of entries at once can block the main thread.

This facade includes **cooperative scheduling** for bulk ops like:

* `invalidateMany()`
* `tag()` / `untag()`

…and it exposes a scheduler policy knob so apps can tune responsiveness.

## **✔ Challenge 6 — You need observability without rewriting your cache usage**

Production apps need visibility:

* “what keys are being read/written?”
* “how often are we invalidating?”
* “what fetches are failing?”

This module supports:

* a lightweight **event bus** (`on/off/emit`)
* a plugin surface (`useCachePlugin`)
* and optional integration with a cache observer

---

# **3. Core Philosophy**

`cache.js` follows the same “RawNode Reactive” engineering values as the rest of the stack: **native-first**, **build-free**, **cooperative**, and **composable**.

## **3.1 Build-free, zero dependency, and ESM-first**

This module is designed to work as:

* a direct ESM import in the browser
* SSR-safe (it guards optional browser APIs)
* a thin stable facade over internal modules

There is no dependency chain to install and no bundler requirement to function.

## **3.2 A single “default cache” for 95% of applications**

Most apps want one shared cache:

* consistent TTL/SWR policy
* consistent persistence behavior
* shared invalidation surface
* shared plugin hooks

So `cache.js` provides a **lazy default singleton**, created only when first needed.

> Tip
> If you’re building an app, prefer the default cache facade first. Reach for `createCache()` only when you need isolation (multi-tenant, test harnesses, or specialized caches with different policies).

## **3.3 Policy-driven behavior, without forcing global mutable state**

While the default cache is a singleton, `cache.js` avoids leaking unstable globals:

* It stores configuration internally.
* It rebuilds the singleton safely when configuration changes.
* It supports **global policy** + **per-namespace policy** + **per-call overrides**.

This yields a practical “global configuration” feel without requiring users to manually plumb options everywhere.

## **3.4 Cooperative scheduling is a first-class feature**

This module treats **responsiveness** as part of correctness.

Bulk operations yield back to the browser using a scheduling mode:

* `microtask` (fastest, least interruption)
* `raf` (align with frames)
* `idle` (background / best-effort idle time)

You can configure this scheduler for operations like:

* `invalidateMany()`
* `tag()` / `untag()`

…and keep your UI interactive even under heavy cache workloads.

---

# **4. Confirmed Capabilities**

The following capabilities are explicitly supported by this module’s design and its imported internal implementations.

> Note
> “Confirmed” means **the behavior is directly implied by the provided source code paths** (facade + underlying modules). If something is optional, it’s marked accordingly.

## **4.1 Feature matrix**

| Capability                          | Status      | What it means (in this facade)                                                         |
| ----------------------------------- | ----------- | -------------------------------------------------------------------------------------- |
| TTL caching                         | ✅ Confirmed | Global/namespace policy controls TTL; passed through to the underlying cache engine.   |
| SWR (stale-while-revalidate)        | ✅ Confirmed | SWR is supported through underlying cache engine and the `resource()` patterns.        |
| Dedupe for in-flight fetches        | ✅ Confirmed | `prefetch()` uses underlying dedupe window to coalesce identical requests.             |
| LRU eviction                        | ✅ Confirmed | Capacity is policy-driven; enforced by underlying reactive map/cache.                  |
| Soft memory budget (`maxBytes`)     | ✅ Confirmed | Policy supports a soft byte budget; enforced under the hood.                           |
| Bulk invalidation (cooperative)     | ✅ Confirmed | `invalidateMany()` yields cooperatively to avoid long blocking loops.                  |
| Tagging + invalidation by tag       | ✅ Confirmed | `tag()`, `untag()`, and `invalidateTag()` are exposed.                                 |
| Cross-tab invalidation              | ✅ Confirmed | Underlying broadcast + optional adapter layer supported.                               |
| Persistence                         | ✅ Confirmed | Underlying persistence supported; plus optional facade-level persistence adapter hook. |
| Offline/optimistic mutation support | ✅ Confirmed | Default policy supports optimistic behavior via underlying offline queue integration.  |
| SSR snapshot/hydrate                | ✅ Confirmed | `snapshot()` / `dehydrate` and `hydrate()` are first-class exports.                    |
| Plugins / lifecycle hooks           | ✅ Confirmed | `useCachePlugin()` registers plugins and rebuilds default cache to bind them.          |
| Event bus                           | ✅ Confirmed | `on/off/emit` provides simple instrumentation hooks at the facade layer.               |

---

# **5. Relationship to the RawNode Reactive Framework**

`cache.js` is **standalone**, but becomes significantly more powerful inside a full RawNode Reactive application.

## **5.1 Standalone usage**

You can use this cache module without:

* router
* controllers/views
* directives
* DomX
* template compilation

It is just a cache facade plus optional resource/persistence tools.

## **5.2 Within the RawNode Reactive ecosystem**

When used as part of the full stack:

* **SSR** can dehydrate cache state on the server and hydrate on the client.
* **Resources** (`resource()` and `rehydrate`) can connect data fetching to reactive consumption.
* **Cross-tab coherence** can keep multi-tab sessions consistent.
* **Directives / UI bindings** (elsewhere in the stack) can subscribe to derived cache values via observer/selector patterns.

> Note
> This documentation stays strictly scoped to `cache.js`. Other modules are mentioned only as integration points where the facade explicitly connects to them.

---

# **6. Who Should Use `cache.js`?**

This module is ideal for developers who want:

* a **single shared cache** for API results, computed payloads, or normalized data
* stale-while-revalidate UX without pulling in external libraries
* SSR-friendly “snapshot → hydrate” workflows
* controlled, predictable invalidation and cache hygiene
* a plugin/event surface for observability and debugging
* bulk operations that don’t freeze the UI

It’s especially useful in apps that have:

* SPA navigation (cache persists across route transitions)
* multi-tab usage (cross-tab invalidation helps coherence)
* offline-tolerant UX (optimistic updates and queued work)
* performance-sensitive UIs (cooperative scheduling prevents jank)

---

# **7. Chapter Summary**

In short, `cache.js` is the **production facade** for RawNode Reactive’s caching layer:

* **one default cache** for most apps
* **policy-driven behavior** (global + namespace)
* **SWR/TTL/LRU/persistence/cross-tab** supported via internal engines
* **SSR snapshot/hydrate** ergonomics built in
* **plugins + events + observer integration** for professional-grade DX
* **cooperative scheduling** for bulk operations

---

Reply: **“Begin Chapter 2”** to continue.

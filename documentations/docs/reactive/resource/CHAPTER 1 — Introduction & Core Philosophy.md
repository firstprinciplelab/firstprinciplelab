# **RawNode Reactive — `resources/assets/js/reactive/libs/resource.js` Documentation**

## **CHAPTER 1 — Introduction & Core Philosophy**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

`resource.js` is RawNode Reactive’s **zero-external-dependency async data primitive**—a **reactive**, **cache-backed**, **SWR-enabled** resource layer designed to make data fetching:

* **Predictable** (explicit status + abort + retry + dedupe semantics)
* **Reactive** (first-class signals for `data`, `error`, `status`)
* **Non-blocking** (cooperative scheduling for fan-out callbacks + events)
* **Cache-aware** (delegates TTL/SWR/LRU/persistence to `create-cache.js`)
* **Composable** (works as a standalone primitive or inside the full RawNode Reactive ecosystem)
* **Instrumentable** (plugin bus + event emitter designed to never throw)

This module is the “missing middle layer” between:

* “I can `fetch()` data”
  and
* “I want a stable, deduped, cache-backed, reactive view of that data across my app.”

The module exports:

* **`resource(fetcher, opts?)`** — create a resource instance (signals + controls)
* **`useResourcePlugin(plugin)`** — opt-in instrumentation hooks for resources
* **`dehydrate(res, opts?)`** — SSR snapshot helper (**best-effort / shape-focused**, see below)
* **`rehydrate(cache, snap, opts?)`** — hydrate a cache snapshot on the client + optional revalidate

---

### **Table of Contents (Full Documentation Roadmap)**

* **CHAPTER 1** — Introduction & Core Philosophy *(you are here)*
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
* **CHAPTER 13** — Reference Appendix (Events, Hooks, State Shapes)

---

# **2. What Problem Does `resource.js` Solve?**

Modern apps repeat the same painful pattern:

1. Fetch data
2. Manage loading state
3. Prevent duplicate requests
4. Cache results
5. Revalidate stale data
6. Cancel in-flight requests when superseded
7. Handle errors + retry
8. Keep UI reactive and consistent

Without a dedicated resource layer, you end up rebuilding this logic in every controller/view/component.

### **✔ Challenge 1 — Duplicate requests across the same UI state**

If two parts of your app ask for the same thing at the same time, you want **one request** and **shared results** (not a thundering herd).

### **✔ Challenge 2 — Stale data without jank**

Users want instant UI (serve cached/stale data), but you still need correctness (revalidate in background).

### **✔ Challenge 3 — Async state must be reactive, not manual**

“Loading booleans” and “error variables” become inconsistent quickly unless they’re **part of your reactive graph**.

### **✔ Challenge 4 — Cancellation is essential**

If a new request supersedes an old one, you want:

* old request aborted (when possible)
* no late results overwriting newer data

### **✔ Challenge 5 — Fan-out effects should not freeze the UI**

When many subscribers/plugins/listeners react to resource events, you need a **cooperative scheduler** so instrumentation and UI updates don’t create long tasks.

---

# **`resource.js` solves all of these—without external dependencies.**

### **✓ Reactive state as a first-class contract**

A resource instance exposes stable signals:

* `data()` — last known value (optionally seeded by SSR/hydration)
* `status()` — `'idle' | 'loading' | 'refreshing' | 'ready' | 'error'` *(and `'stale'` exists as a named status, but stale is primarily represented via `isStale()` + events in the current implementation)*
* `error()` — last error (if any)

### **✓ Cache-backed SWR behavior (delegated, not reinvented)**

`resource.js` intentionally **does not implement storage/LRU/persistence itself**.

Instead, it uses `createCache()` as the backing engine and mirrors cache signals into the resource’s stable signal identities.

### **✓ Singleflight request dedupe across resource instances**

A module-level singleflight map coalesces inflight requests **by resource key string**, so multiple resources (or multiple consumers) can share the same inflight promise when appropriate.

### **✓ Abort + supersede semantics**

When a refresh is started, the previous resource-local request is aborted (if `AbortController` is available). This prevents stale network responses from “winning” after a newer request.

### **✓ Cooperative scheduling for fan-out**

Resource events, callbacks, and plugin hooks are queued into priority lanes and flushed in slices. You can choose:

* `"microtask"` (default)
* `"raf"` (if `requestAnimationFrame` exists)
* `"idle"` (if `requestIdleCallback` exists)

This lets resources stay responsive under heavy UI instrumentation and large subscriber graphs.

---

# **3. Why “Zero Dependencies” Here Matters**

The ecosystem already has famous resource libraries (React Query, SWR, etc.), but RawNode Reactive’s philosophy is:

### **“Async state should be framework-native—not framework-owned.”**

This module is built from:

* **browser primitives** (`fetch`, `AbortController`, microtasks, rAF/idle callbacks)
* **RawNode Reactive primitives** (`signal`, `computed`, `effect`, `batch`, `onCleanup`)
* **a local cache engine** (`create-cache.js`)

That gives you:

### **✔ Auditable behavior**

Every decision is in your repository, not hidden in a dependency tree.

### **✔ No supply-chain upgrades for core correctness**

Your cache semantics and retry/dedupe behavior won’t change because an upstream library shipped a breaking “minor” update.

### **✔ Unified scheduling philosophy**

The resource’s scheduling model aligns with RawNode Reactive’s cooperative effect scheduling, avoiding “two schedulers fighting” in the same app.

> **Note**
> `resource.js` has *no external dependencies*, but it **does depend on internal RawNode Reactive modules** (`effect-shim.js` and `create-cache.js`). These are treated as first-party, zero-external-dependency building blocks.

---

# **4. Relationship to the RawNode Reactive Ecosystem**

`resource.js` is a standalone primitive **and** a first-class citizen inside the ecosystem.

### **`resource.js` can be used independently**

You do *not* need:

* a router
* controllers/models/views
* SSR/hydration
* directives/template compilation

If you can run ES modules in the browser, you can use resources.

### **`resource.js` becomes more powerful inside RawNode Reactive**

When used together with:

* **`effect-shim.js`** → cooperative scheduling + cleanup hooks
* **`create-cache.js`** → TTL/SWR/LRU + persistence + invalidation + optimistic mutation
* **SSR/hydration pipeline** → seed `initialData`, hydrate cache snapshots, then revalidate

You get a complete “server → client reactive data continuity” story:

* seed initial view from SSR (`initialData` or cache hydration)
* keep UI responsive and reactive
* revalidate in background as needed

> **Warning**
> The exported `dehydrate()` helper is explicitly described in the source as **best-effort and shape-focused** because a resource instance does **not** expose its cache directly. In practice, the intended production approach is:
>
> * dehydrate via your **app-level cache** (call `cache.serialize()` yourself)
> * rehydrate via `rehydrate(cache, snap)`
>
> This will be covered precisely (and honestly) in the SSR section later in the documentation.

---

# **5. Philosophical Goals of `resource.js`**

This module is designed around a few principles that show up repeatedly in the code:

### **1. Stable identities**

Signals returned by a resource instance remain stable—even when the resource key changes—so downstream consumers don’t churn identities.

### **2. “Last good value” wins**

`data()` is treated as the last known good value. Refreshing should not force UI to “forget” stable data.

### **3. Stale is a *mode*, not a failure**

Staleness should be detectable (`isStale()`), observable (events), and recoverable (revalidate), without destabilizing the UI.

### **4. No unbounded fan-out**

Subscribers, event listeners, and plugin hooks are scheduled in slices to prevent long tasks.

### **5. Cleanup must be explicit and safe**

The resource exposes `dispose()`, and also integrates with `onCleanup()` for auto-unbinding in reactive lifecycles.

### **6. Instrumentation should never break production**

Plugins and event handlers are invoked in best-effort mode: errors are swallowed intentionally to protect app stability.

---

# **6. Who Should Use `resource.js`?**

`resource.js` is ideal for developers who want:

* A **cache-backed** reactive fetch primitive without importing external libraries
* SWR-style behavior (serve cached data, revalidate in the background)
* Deduped inflight requests across the app
* Abortable refresh semantics (superseding requests)
* A resource you can **observe**, **instrument**, and **test**
* A clean bridge into SSR/hydration via `initialData` + cache hydration

### A tiny taste (not the full quick start yet)

```js
import { resource } from "./resource.js";
import { effect } from "./effect-shim.js";

// Fetcher signature: (params?, { signal, ctx? }) => any | Promise<any>
const userRes = resource(
  (userId, { signal }) =>
    fetch(`/api/users/${userId}`, { signal }).then((r) => r.json()),
  {
    key: () => "user:42",     // stable cache key
    ttl: 30_000,              // 30s fresh window (cache-backed)
    swr: true,                // serve stale while revalidating (delegated to cache policy)
  }
);

// Back-compat loader (also sets params)
userRes.load(42).catch(() => {});

// React to state changes
effect(() => {
  console.log("status:", userRes.status());
  console.log("data:", userRes.data());
  console.log("error:", userRes.error());
});
```

> **Tip**
> If you want more than one resource to share storage/TTL/persistence rules, pass the **same cache instance** via `opts.cache`. That’s the clean “app-level cache” pattern.

---

# 🎉 **CHAPTER 1 COMPLETE**

Reply: “Begin Chapter 2” to continue.

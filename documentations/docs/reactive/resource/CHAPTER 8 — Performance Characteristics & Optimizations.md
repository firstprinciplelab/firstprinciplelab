# **RawNode Reactive — `resources/assets/js/reactive/libs/resource.js` Documentation**

## **CHAPTER 8 — Performance Characteristics & Optimizations**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Performance Goals (What This Module Optimizes For)**

`resource.js` is built to make “data fetching + caching + revalidation” feel **instant** and **non-blocking** in real apps.

Its performance design is centered around five principles:

### **1.1 Stable reactive identity**

A `resource()` instance exposes **stable signal identities** (`data`, `error`, `status`, etc.) even when the underlying cache key changes (via `load(...)`). Internally it “rebinds” to a new cache handle and mirrors values into the same signals, instead of replacing signal objects.

### **1.2 Cooperative, time-sliced fan-out**

User callbacks (events, lifecycle hooks, plugin hooks) are **enqueued** and drained in **priority lanes** using a time budget (`sliceMs`) and a yield policy (`microtask` / `raf` / `idle`).

This is the core reason `resource.js` scales gracefully when:

* lots of resources resolve at once
* many subscribers are attached
* instrumentation is enabled

### **1.3 Request deduplication (singleflight)**

In-flight requests are **coalesced by cache key**, even across *different* resource instances, using a module-level singleflight map.

### **1.4 Cache-first reads with explicit warmup**

The module is designed for “serve cached → background refresh” patterns. You can **prefetch** to warm the cache without touching UI state.

### **1.5 Abort superseded work**

When a new request supersedes an old one, the old one is **aborted** (if `AbortController` exists), preventing wasted bandwidth and wasted CPU.

---

# **2. Cost Model (O(1)/O(n) in Real Terms)**

When you’re optimizing, the goal isn’t “everything must be O(1)”, it’s:

* keep *UI work* bounded and cooperative
* keep *keying* cheap and stable
* keep *cache writes* reasonable
* ensure *bursts* dedupe and slice properly

## **2.1 Complexity table**

| Operation / feature                   | Typical complexity | What it scales with                 | Practical meaning                                                                           |                         |
| ------------------------------------- | -----------------: | ----------------------------------- | ------------------------------------------------------------------------------------------- | ----------------------- |
| `resource(fetcher, opts)` creation    |           **O(1)** | constant allocations                | Creates signals, computeds, queues, and binds to a cache key once.                          |                         |
| Key generation with `opts.key: string |                fn` | **O(1)** (usually)                  | size of your key string                                                                     | Fast path. Prefer this. |
| Key generation with default keying    |           **O(n)** | size/shape of your `load(...)` args | Default keying uses a stable stringify of args. Don’t feed huge objects.                    |                         |
| `refresh()` (local overhead)          |           **O(1)** | constant                            | The *network + parsing + cache write* dominates, not the resource wrapper.                  |                         |
| `refresh()` with retries              |           **O(k)** | retry attempts                      | `k = attempts`. Each attempt waits backoff delay.                                           |                         |
| `prefetch()`                          |   **O(1)** (local) | constant                            | Warms cache in background; avoids UI signal churn.                                          |                         |
| Singleflight dedupe                   |           **O(1)** | number of in-flight keys            | Prevents duplicate requests for same key in a short window.                                 |                         |
| Fan-out flush                         |           **O(m)** | queued callbacks                    | Drains `m` scheduled callbacks, sliced by time budget.                                      |                         |
| Cache write-through (`cache.set`)     |           **O(v)** | size of the cached value            | Cache measures value “size” using `JSON.stringify(...)` fallback. Large payloads cost more. |                         |

> Note
> The *real* hot path is almost always **your fetcher** (network, JSON parsing, normalization) and the **size/frequency** of cache writes—not the reactive wrapper itself.

---

# **3. Hot Paths (Where Performance Is Won or Lost)**

## **3.1 Keying and cache identity**

**✅ Confirmed behavior:** if you don’t pass `opts.key`, the default key function derives a key by stable-stringifying the arguments you pass to `load(...)`.

This is safe and deterministic, but it can be expensive if you pass deep objects.

**Performance rule:**

* Prefer **small, explicit keys** (`"user:42"`, `"posts?u=42"`)
* Or provide a `key(...args)` function that returns a compact string

### Practical impact

* Keys affect **dedupe** (singleflight) and **cache reuse**
* Unstable keys = duplicate cache entries + duplicate fetches + memory bloat

---

## **3.2 Fan-out queue: priority lanes + time slicing**

Every event handler (`res.on(...)`) and callback hook (`onSuccess`, `onError`, `onSettled`) is executed through a **3-lane queue**:

* `high`
* `normal`
* `low`

And drained using:

* a **time budget** (`sliceMs`, default ~7ms)
* a **yield policy** (`microtask`, `raf`, or `idle`)

This prevents long synchronous callback storms from freezing rendering.

### Why it matters

If your app attaches a lot of listeners (metrics, UI invalidations, devtools hooks), the queue:

* prevents one “success burst” from blocking the UI thread
* gives you a knob to bias background work into `idle` time

---

## **3.3 Cache bridging effects (per resource, per key)**

When a resource binds to a key, it installs multiple reactive effects to mirror cache signals into stable public signals:

* mirror `handle.data()` → `data`
* mirror `handle.status()` → `status`
* detect staleness and emit “stale” events

This is cheap, but it’s still *work*.

### Practical guidance

* If you call `load(...)` frequently with different keys, you will churn bindings.
* If keys change often, make sure you’re not generating keys from unstable objects.

---

## **3.4 Cache write-through overhead**

On success, `resource.js` writes through to the cache:

* `cache.set(key, value, { ttl })`

The cache implementation (`create-cache.js`) tracks metadata and estimates entry size.

**✅ Confirmed behavior:** the cache’s size estimator falls back to `JSON.stringify(obj).length` for most objects.

### Practical guidance

If you cache very large objects frequently (huge lists, deeply nested graphs):

* you pay serialization cost on every write
* you inflate memory quickly even with LRU capacity

Prefer:

* normalized data
* smaller derived subsets in UI (`select(...)`)
* caching only what you need

---

## **3.5 Dedupe: module-level SINGLEFLIGHT vs cache-level dedupe**

There are *two* layers of coalescing:

1. **Resource-level singleflight** (module-level map keyed by `_keyStr`)
2. **Cache-level dedupe** (inside `create-cache.js` for `prefetch()` and resource handles)

### Practical guidance

* If you have multiple instances of a resource (or multiple components) hitting the same key:

  * you’ll typically get one network request
* Tune `dedupeWindow` (or cache `dedupeInterval`) when you see refresh storms

---

# **4. Memory Characteristics (What Allocates, What Must Be Disposed)**

## **4.1 What a resource allocates**

Per `resource()` instance, you get:

* Signals: `data`, `error`, `status`, `updatedAt`
* Computeds: `isLoading`, `fetching`, `isStale`
* A per-instance `_events` map (handlers)
* Three callback queues (high/normal/low)
* A cache handle subscription (effects)
* An AbortController for in-flight work (when available)

### The biggest memory factor is usually:

1. **the cache entries**
2. **how many caches you accidentally created**

---

## **4.2 The “hidden cache multiplication” trap**

If you don’t pass `opts.cache`, `resource()` creates its own cache instance.

That means if you do this in 10 components:

```js
const res = resource(fetcher);
```

…you may have created **10 caches**, each with:

* its own storage
* its own meta maps
* its own capacity and eviction behavior
* its own persistence configuration

> Tip
> In real apps, you almost always want **one shared cache per app** (or per logical domain), and pass it to every resource.

---

## **4.3 Disposal and cleanup**

**✅ Confirmed behavior:** `dispose()` attempts to:

* unsubscribe cache mirror effects
* cancel the bound cache handle
* abort in-flight request
* clear all event handlers
* emit “dispose” events + plugin hooks

### Practical guidance

If a resource is view-scoped (created when a screen mounts), always dispose it when leaving the view.

If you don’t, you may keep:

* subscriptions alive
* cached signals referenced
* event handlers retained

---

# **5. Optimization Playbook (Practical, Copy/Paste Patterns)**

## **5.1 Use one shared cache**

This is the single biggest real-world improvement.

```js
import { createCache } from "./create-cache.js";
import { resource } from "./resource.js";

const cache = createCache({
  ttl: 30_000,            // 30s hard TTL
  swr: 30_000,            // allow stale serving for another 30s (cache-level)
  dedupeInterval: 250,    // collapse refresh bursts
  maxSize: 500,           // cap entries
  schedule: { mode: "idle", sliceMs: 10 }, // reduce jank under load
});

export const userResource = resource(
  (id, { signal }) =>
    fetch(`/api/users/${id}`, { signal }).then((r) => r.json()),
  {
    cache,
    key: (id) => `user:${id}`, // small, stable, dedupe-friendly
    ttl: 30_000,               // also enable resource-level staleness tracking
    swr: true,                 // swr window == ttl (resource-level)
  }
);
```

**Why it’s faster:**

* fewer caches
* better hit rate
* unified LRU eviction
* unified dedupe behavior

---

## **5.2 Make keys cheap and explicit**

Bad key strategy (expensive + unstable):

```js
// Avoid: key derived from large objects by default stable stringify.
await userResource.load({ id: 42, include: ["posts", "friends"], huge: bigObject });
```

Better:

```js
await userResource.load(42);
```

Or:

```js
const userResource = resource(fetchUser, {
  key: (params) => `user:${params.id}`, // reduce key to essentials
});
```

---

## **5.3 Use `prefetch()` to avoid UI churn**

If you know the user is likely to need data soon (hover, intent, routing), warm cache first.

```js
// Warm cache in background (does not toggle your visible signals)
await userResource.load(42);        // sets params + refresh
await userResource.prefetch();      // later, warm again without UI churn
```

A more common pattern:

```js
function onLinkHoverUser42() {
  // establish params/key first (load changes key + refresh)
  userResource.load(42).catch(() => {});
  // or if already loaded for 42:
  userResource.prefetch({ reason: "hover" }).catch(() => {});
}
```

> Tip
> For “predictive” fetching, prefer `prefetch()` over `refresh()` because it intentionally avoids touching `data/status/error` directly.

---

## **5.4 Prefer `select()` over broad `subscribe()`**

**✅ Confirmed behavior:** `subscribe(fn)` re-runs when **any** of `data`, `error`, or `status` changes.

If you only need one small field, derive it:

```js
import { effect } from "./effect-shim.js";

const userName = userResource.select((u) => u?.name);

const stop = effect(() => {
  console.log("user name:", userName());
});

// later
stop();
```

This keeps recomputation narrow and avoids “callback storms” when status flips.

---

## **5.5 Tune fan-out scheduling under heavy load**

If your app does a lot of work when resources resolve (invalidate views, animate, log), put the resource into a cooperative scheduling mode:

```js
const heavyResource = resource(fetchHugeThing, {
  cache,
  key: "huge",
  priority: "low", // event handlers, callbacks, plugin hooks drain in low lane
  schedule: {
    mode: "idle",  // yield to browser
    sliceMs: 8,    // short slices
  },
});
```

**When to use each schedule mode:**

* `microtask`: fastest throughput; best for small workloads
* `raf`: align bursts to frames; good for UI-heavy callbacks
* `idle`: best when you have lots of background fan-out and want minimal jank

---

## **5.6 Don’t enable per-resource focus refresh globally**

`resource.js` supports:

* `revalidateOnFocus`
* `revalidateOnReconnect`

But those attach event listeners per resource.

If you have many resources, it’s often better to:

* rely on cache-level focus/online invalidation
* revalidate strategically for only critical resources

Use per-resource focus/reconnect only when it’s truly needed.

---

## **5.7 Collapse refresh storms with dedupe**

If many components call `refresh()` at once, use a slightly longer dedupe window:

```js
const res = resource(fetcher, {
  cache,
  key: "dashboard",
  dedupeWindow: 400, // collapse repeated refresh calls into one in-flight request
});
```

This is especially useful when:

* multiple widgets share the same underlying endpoint
* navigation triggers multiple revalidations

---

# **6. Avoid This (Performance Anti-Patterns)**

### **❌ Creating resources inside hot render paths**

```js
function render() {
  // Avoid: creates a new cache unless opts.cache passed
  return resource(fetcher);
}
```

**✅ Fix:** create resources once (module scope or view init), pass shared cache.

---

### **❌ Passing huge objects into `load(...)` without a key function**

If you rely on default keying, big objects cause expensive stringify and unstable keys.

**✅ Fix:** pass `opts.key` or reduce `load` args to small primitives.

---

### **❌ Caching enormous payloads at high frequency**

Cache writes can involve size estimation and meta updates. If you cache massive blobs frequently, you’ll feel it.

**✅ Fix:** normalize data; cache smaller; debounce refresh; use `select()`.

---

### **❌ Using `priority: "high"` everywhere**

High lane is drained aggressively. If everything is high, nothing is.

**✅ Fix:** reserve high for truly critical resources (above-the-fold).

---

### **❌ Attaching heavy plugin instrumentation in production**

Plugins are intentionally safe and “never throw,” but every hook still costs CPU.

**✅ Fix:** load plugins conditionally (dev only), or reduce events recorded.

---

# **7. Profiling and Observability (Performance-Focused)**

## **7.1 Use the global resource plugin bus for timing**

`useResourcePlugin(...)` is the best place to measure lifecycle without polluting your fetcher.

```js
import { useResourcePlugin } from "./resource.js";

const t0 = new Map();

const stop = useResourcePlugin({
  onRequestStart({ key, reason }) {
    t0.set(key, performance.now());
    console.log("[resource] start:", key, reason);
  },
  onRequestEnd({ key }) {
    const dt = t0.has(key) ? performance.now() - t0.get(key) : null;
    t0.delete(key);
    console.log("[resource] end:", key, dt != null ? `${dt.toFixed(1)}ms` : "");
  },
  onResourceEvent({ name, key }) {
    // Useful to see fan-out behavior during storms:
    // refresh / success / error / stale / mutate / cancel / dispose
    // (events are drained through the cooperative queue)
    // console.log("[resource] event:", name, key);
  },
});

// Later
// stop();
```

> Note
> Resource event handlers and plugin hooks are scheduled through the cooperative queue, so their execution may lag behind the exact moment the network promise resolves. For precise timing, measure around fetcher execution *or* use `onRequestStart/onRequestEnd` and interpret results as “request lifecycle timing,” not “DOM commit timing.”

---

## **7.2 Observe cache stats when using a shared cache**

If you pass a shared cache from `create-cache.js`, you can observe:

* `hits`, `misses`
* `inflight`
* `bytes`
* `evictions`, `revalidations`, etc.

That gives you immediate insight into whether your app is:

* refetching too often
* missing cache reuse
* evicting too aggressively

(See Chapter 9 for a troubleshooting matrix using these signals.)

---

# **8. Summary**

To make `resource.js` scream in production:

* **Share one cache** across resources (avoid accidental cache multiplication).
* Use **cheap, explicit keys** (or a compact `key(...)` function).
* Use **prefetch** to warm cache without UI churn.
* Prefer **`select()`** for narrow derived reads instead of broad subscriptions.
* Tune **schedule + priority** when you have heavy fan-out.
* Use **dedupeWindow** to collapse refresh storms.
* Dispose view-scoped resources to avoid retaining subscriptions and handlers.

---

Reply: **“Begin Chapter 9”** to continue.

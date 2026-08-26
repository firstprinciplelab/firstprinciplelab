# **RawNode Reactive — Rawnode Reactive Create Cache (`create-cache.js`) Documentation**

## **CHAPTER 8 — Performance Characteristics & Optimizations**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Chapter Overview**

This chapter is about **predictable performance** when using `createCache()` in real applications.

You’ll learn:

* What operations are **O(1)** vs **O(n)** in practice
* Where CPU time goes (hashing, structural signals, JSON serialization, eviction)
* How the **scheduler policy** (`microtask | raf | idle`) impacts UI responsiveness
* How to tune `maxSize`, `maxBytes`, `ttl`, `swr`, `dedupeInterval`, persistence, and cross-tab sync
* Concrete “do this / avoid this” guidance for high-throughput caches

> Note
> This module is intentionally **build-free** and uses **native primitives** (`Map`, signals, `BroadcastChannel`, `localStorage`, `indexedDB`) plus cooperative scheduling to avoid long tasks. The goal is “fast enough by default” with **clear tuning knobs** when you need them.

---

# **2. The Two Performance “Layers” You’re Actually Using**

`createCache()` is a **thin orchestrator** around two main internal workloads:

### **Layer A — Storage + TTL/SWR/LRU**

* Delegated to **`createReactiveMap()`** (ReactiveMap)
* Uses a `Map<string, Record>` keyed by `hash(key)`
* Maintains recency by `delete + set` (LRU via insertion order)
* Performs TTL/SWR sweeping **time-sliced** (non-blocking)

✅ Confirmed: The cache delegates `get/set/delete/invalidate/serialize/hydrate` to `rx = createReactiveMap(...)` and wires configuration through.

### **Layer B — Metrics + meta bookkeeping**

Handled in `create-cache.js`:

* `meta: Map<hash, {...timestamps, expiresAt, staleUntil, sizeBytes...}>`
* `dedupe: Map<hash, {p, at, ac}>` for `prefetch()` dedupe window
* Reactive stats signals like `hits`, `misses`, `evictions`, `inflight`, etc.
* Optional `offlineQueue` (optimistic mutation job queue)

✅ Confirmed: These are implemented directly in `create-cache.js` via `Map` + signals.

> Tip
> If you’re optimizing, always ask:
> “Is this cost coming from ReactiveMap’s structural signals + TTL sweeps, or from create-cache’s hashing/size estimation/meta/eviction loop?”

---

# **3. Big‑O Reality Check (What’s Fast vs What Scales With Cache Size)**

Below is the **practical complexity** you should expect in typical browser engines.

> Note
> Big‑O here describes algorithmic scaling. **Actual cost** also depends on:
>
> * your `hash()` function (especially for objects/arrays)
> * value size (for `sizeOf()` and serialization)
> * frequency of structural signal rebuilds in ReactiveMap

## **3.1 Complexity Table**

| Operation                             |                 Typical Time | What dominates                        | Notes                                                                                                              |
| ------------------------------------- | ---------------------------: | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `cache.get(key)`                      |                 **O(1)** avg | hash + `Map.get` + LRU touch          | LRU touch is `delete+set` under the hood.                                                                          |
| `cache.peek(key)`                     |                 **O(1)** avg | per-key signal read                   | No LRU touch; reads `rx.select(key)()`.                                                                            |
| `cache.set(key, value)`               |         **O(n)** *amortized* | **ReactiveMap structural signals**    | ReactiveMap updates `keys/values/entries` snapshots on writes (array rebuild). Capacity default keeps `n` bounded. |
| `cache.mutate(...)`                   |          **O(n)** like `set` | same as `set` + optional network      | If `offline.queue` enabled: enqueue overhead + eventual dispatch cost.                                             |
| `cache.invalidate(key/predicate/tag)` |               **O(n)** worst | scan store (predicate), or tag set    | Tag invalidation is closer to **O(m)** for matching keys.                                                          |
| `cache.prefetch(key, fetcher)`        | **O(1)** bookkeeping + fetch | dedupe map + network + `set`          | Has a `dedupeInterval` window to collapse bursts.                                                                  |
| `cache.resource(fetcher, { key })`    |                      depends | fetch + `set` + SWR binds             | Adds reactive bookkeeping signals (`status`, `error`, `isStale`, etc.).                                            |
| `cache.keys()`                        |                **O(1)** read | reading a signal                      | But the signal contents were rebuilt on each write.                                                                |
| `cache.clear('all')`                  |                     **O(n)** | store clear + signal resets           | Fastest clear path (single clear).                                                                                 |
| `cache.clear('expired'/'stale')`      |              **O(n²)** worst | loops keys → deletes one-by-one       | Each delete may trigger another structural rebuild. Use sparingly.                                                 |
| `cache.serialize()`                   |                     **O(n)** | iterating entries + JSON encode later | Returned object is JS; stringifying it is your choice.                                                             |
| `cache.hydrate(snapshot)`             |         **O(n)** time-sliced | sliced restore                        | Designed to avoid jank.                                                                                            |

✅ Confirmed (structure): All core storage ops are `Map`-based and event-driven.
⚠️ Needs verification (engine-dependent): exact constant factors in `Map` ops and microtask scheduling across browsers.

---

# **4. The Real Hot Paths (What You’ll Feel Under Load)**

## **4.1 Hashing cost can dominate**

If you use default hashing:

* primitives are cheap (`string/number/boolean`)
* **arrays/objects** are hashed via a **stable stringify** that:

  * sorts keys
  * tolerates cycles via `WeakMap`
  * recurses through the structure

✅ Confirmed: `defaultHash()` uses `stableStringify()` for arrays/objects.

### **Best practice**

* Prefer **primitive keys** (strings/numbers) for high-throughput caches.
* If you must use object keys, provide a **custom `hash(key)`** that’s:

  * deterministic
  * stable across sessions (especially if persistence is enabled)
  * cheap (ideally O(1) or O(k) with small k)

**Example: cheap hash for object keys**

```js
import createCache from "./create-cache.js";

// Example: keys are { id: string } objects
const cache = createCache({
  hash: (key) => {
    if (typeof key === "string") return `k:${key}`;
    if (key && typeof key === "object" && "id" in key) return `id:${key.id}`;
    return `fallback:${String(key)}`;
  },
});

// Now "hashing" is basically O(1)
cache.set({ id: "u:123" }, { name: "Ada" });
console.log(cache.get({ id: "u:123" })); // ⚠️ won't match by identity; hash works but keyEq also matters
```

> Warning
> Hashing alone does not solve equality. ReactiveMap stores by `hash(key)` but also relies on `keyEq` in some key comparisons (e.g. resource meta sync and some matching flows).
> For non-primitive keys, you should align **both**:
>
> * `hash(key)` (for lookup)
> * `keyEq(a,b)` (for identity semantics you want)

---

## **4.2 Structural signal rebuilds are the main “O(n) tax”**

ReactiveMap maintains “structural signals” (`keys`, `values`, `entries`, `size`) by rebuilding arrays from the store.

This is great for **reactive UIs** (signals always represent a snapshot), but it means:

* every `set/update/delete` can allocate new arrays
* on large `maxSize`, write-heavy workloads can churn memory

✅ Confirmed: ReactiveMap updates structural snapshots by `Array.from(store.values())` → map into `keysSig/valuesSig/entriesSig`.

### **Best practice**

* Keep `maxSize` realistic (default `1000` is intentional).
* Don’t treat this cache as a 100k-entry data warehouse.
* If you’re doing extremely write-heavy workloads, consider:

  * raising `ttl` to reduce churn
  * writing less frequently (debounce inputs upstream)
  * batching writes (see §6.2)

---

## **4.3 Eviction by bytes can become expensive**

When `maxBytes` is finite, `create-cache.js` may call `evictByBytes()`.

`evictByBytes()`:

* reads `keys()()` (array)
* deletes oldest keys until enough bytes are freed

Worst-case, this becomes heavy because:

* each `rx.delete(key)` may rebuild structural signals again

✅ Confirmed: eviction loops over `keys()` order and calls `rx.delete(k)` repeatedly.

### **Best practice**

* Prefer `maxSize` as your primary cap.
* Use `maxBytes` as a *soft guardrail*, not your main eviction driver.
* If you enable `maxBytes`, keep it high enough that eviction is rare.

---

# **5. Scheduler Policy (Mode + Slice Budget) and UI Smoothness**

`createCache()` exposes:

```js
schedule: { mode?: "microtask"|"raf"|"idle", sliceMs?: number }
```

This policy is forwarded to:

* ReactiveMap scheduler (`sweep`, sliced restore, etc.)
* Offline queue scheduler (if enabled)

✅ Confirmed: `schedule.mode` and `schedule.sliceMs` are wired to `createReactiveMap(... scheduler ...)` and `createOfflineQueue(...)`.

## **5.1 Mode guidance**

### `mode: "microtask"` (default)

* Lowest latency for reactive updates
* Best for small/medium workloads
* Can cause jank if you do heavy hydration/large restores

### `mode: "raf"`

* Yields to the next animation frame
* Great for UI-centric apps where you want smoother frames
* Slightly more latency than microtask

### `mode: "idle"`

* Uses idle time when available
* Best for large cache restores / background sweeps / low-priority updates
* Most forgiving for main-thread responsiveness

✅ Confirmed: ReactiveMap and OfflineQueue both support `microtask | raf | idle` scheduling patterns.

## **5.2 Slice budget (`sliceMs`)**

`sliceMs` is clamped and normalized:

* default around ~7ms
* clamped to **[3..50]** in `create-cache.js`

✅ Confirmed: slice clamp is applied in cache policy normalization.

### **Recommended presets**

**“UI-first” preset**

```js
const cache = createCache({
  schedule: { mode: "raf", sliceMs: 7 },
  maxSize: 500,
});
```

**“Background-first” preset**

```js
const cache = createCache({
  schedule: { mode: "idle", sliceMs: 12 },
  maxSize: 1000,
});
```

> Tip
> If you’re seeing frame drops during hydration or bulk operations, switching to `"idle"` is often the fastest win.

---

# **6. High-Throughput Optimization Patterns**

## **6.1 Use `prefetch()` dedupe to collapse bursts**

`prefetch()` keeps a `dedupeInterval` (default `200ms`) window per key hash.

✅ Confirmed: if a prefetch is already in `dedupe` and within the interval, it returns the same promise.

### **When it matters**

* route transitions that trigger multiple “same request” prefetches
* list views with “hover prefetch” behavior
* repeated focus/online invalidation patterns

**Example**

```js
const cache = createCache({ dedupeInterval: 400 });

function fetchUser(signal) {
  return fetch("/api/user", { signal }).then((r) => r.json());
}

// Only one network request within 400ms for the same key
cache.prefetch("user", fetchUser);
cache.prefetch("user", fetchUser);
cache.prefetch("user", fetchUser);
```

---

## **6.2 Batch bursts of writes to reduce downstream reactive churn**

`create-cache.js` imports `batch()` from `reactivity.js`. Even though the cache API doesn’t expose a `batch()` method, you can still batch at the call site.

✅ Confirmed: cache stats and derived signals are RawNode signals, so batching reduces effect scheduling waves.

**Example**

```js
import { batch } from "./reactivity.js";
import createCache from "./create-cache.js";

const cache = createCache();

batch(() => {
  cache.set("a", 1);
  cache.set("b", 2);
  cache.set("c", 3);
});

// Effects depending on cache.stats / cache.size may update in a single wave.
```

> Note
> This does **not** eliminate ReactiveMap’s internal structural rebuild per write, but it *does* reduce reactivity “fanout” cost in many UI setups.

---

## **6.3 Prefer `peek()` over `get()` in tight loops**

* `get()` touches LRU recency (it “bumps” the key)
* `peek()` reads the per-key signal without recency touch

✅ Confirmed: `peek()` uses `rx.select(key)()` while `get()` uses `rx.get(key)`.

**Example**

```js
// Tight loop / analytics read path:
const v = cache.peek("expensiveKey");

// Normal business logic / want LRU to reflect reads:
const v2 = cache.get("expensiveKey");
```

---

## **6.4 Keep persistence and cross-tab features intentional**

Enabling:

* `persist: true`
* `broadcast: true`

…adds overhead:

* throttled persistence writes (localStorage or IDB)
* cross-tab message broadcasts on set/delete/expire/clear

✅ Confirmed: persistence and cross-tab sync are implemented in ReactiveMap and enabled through the options passed by `create-cache.js`.

### **Guidance**

* Turn on persistence for “offline-first” or “fast boot” experiences.
* Turn on broadcast if you truly need multi-tab coherence.
* Keep both off for simple pages and ephemeral data.

**Example**

```js
const cache = createCache({
  persist: true,
  persistKey: "my-app-cache",
  broadcast: true, // only if you want multiple tabs to sync
});
```

---

# **7. Memory Characteristics (What Actually Lives in RAM)**

A `createCache()` instance holds:

* ReactiveMap store records (key/value/meta)
* `meta` map (per hashed key):

  * timestamps + expiry windows + estimated size
* `dedupe` map:

  * promises + abort controllers for in-flight prefetches
* Per-key signals (in ReactiveMap)
* Stats signals:

  * `hits`, `misses`, `evictions`, etc.

### **Important nuance: byte tracking is best-effort**

The cache uses a `sizeOf(value)` helper that estimates bytes using:

* string length for strings
* `.byteLength` if present
* else `JSON.stringify(value).length`

✅ Confirmed: size estimation is JSON-based and may return `0` on stringify errors.

> Warning
> Because size estimation relies on JSON stringify, the “bytes” gauge should be treated as an **approximation**, not a precise memory meter.
> Values with circular references, functions, DOM nodes, etc. may not be measured meaningfully.

---

# **8. “Avoid This” List (Common Performance Anti‑Patterns)**

### **Avoid 1 — Using deep objects as keys without a custom hash**

Default hashing for objects can be expensive (`stableStringify`).

✅ Confirmed: object/array keys go through stable stringify.

**Do instead**

* Use string keys like `"user:123"`
* Or provide a fast `hash(key)` function

---

### **Avoid 2 — Huge `maxSize` (10k+) with heavy write churn**

Writes rebuild structural arrays inside ReactiveMap.

✅ Confirmed: structural signals rebuild on writes.

**Do instead**

* Keep `maxSize` moderate (hundreds to low thousands)
* Store big datasets in specialized stores; cache only computed/derived chunks

---

### **Avoid 3 — Calling `clear('expired')` or `clear('stale')` repeatedly in a hot loop**

Those clears walk keys and delete one-by-one.

✅ Confirmed: `clear(kind)` loops over keys and calls `rx.delete` for matches.

**Do instead**

* Let TTL/SWR sweeper handle expiry
* Use `clear('all')` when you truly need a reset

---

### **Avoid 4 — Enabling persistence for extremely volatile data**

If your cache is basically a stream of transient values, persistence creates unnecessary work.

**Do instead**

* Persist only stable, meaningful subsets (via `serialize({ filter })` patterns from earlier chapters)
* Or disable persistence for volatile namespaces

---

### **Avoid 5 — Enabling cross-tab broadcast “just in case”**

Cross-tab sync is useful, but it’s not free.

**Do instead**

* Enable broadcast only for data that truly must remain in sync across tabs (auth/session, notifications, etc.)

---

# **9. Summary (Performance Mental Checklist)**

When performance matters, tune in this order:

1. **Key shape**

   * Use primitive keys or provide a cheap `hash()`
2. **Cache bounds**

   * Keep `maxSize` realistic
   * Use `maxBytes` only as a rare safety valve
3. **Scheduling**

   * `"raf"` for UI smoothness
   * `"idle"` for background-heavy workloads / hydration
4. **Network efficiency**

   * Use `prefetch()` + dedupe interval
5. **Feature flags**

   * Turn on persistence and broadcast only when needed

---

Reply: **“Begin Chapter 9”** to continue.

# **RawNode Reactive — `resources/assets/js/reactive/libs/offline-queue.js` Documentation**

## **CHAPTER 8 — Performance Characteristics & Optimizations**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Performance Philosophy (What This Module Optimizes For)**

RawNode Reactive’s Offline Queue is built around one non-negotiable goal:

### **Keep the UI responsive while reliably draining work.**

It does this with a combination of:

* **Cooperative time-slicing** (`microtask | raf | idle`) so queue draining does not become a long task. 
* **Priority lanes with per-lane concurrency** (high/normal/low) to keep critical items moving. 
* **Rate limiting** (token bucket: `perSec` + `burst`) to avoid flooding the network or your backend. 
* **Crash-safe attempt accounting** (“commit attempts before dispatch”). This is reliability, but it also improves stability under failure loops. 

> Note
> The drain trigger is deliberately **coalesced** using `deferEffects()` so a burst of “enqueue → drain” calls doesn’t thrash reactive updates or UI bindings. 

---

# **2. The “Hot Paths” and Their Real Costs**

This queue’s runtime cost is dominated by a few specific operations. Here’s what matters in practice.

## **2.1 Complexity Snapshot**

| Operation                    |      Cost (In-Memory Lane) | Persistence Cost Depends On         | Notes                                                  |
| ---------------------------- | -------------------------: | ----------------------------------- | ------------------------------------------------------ |
| `enqueue(item)`              | **O(n log n)** (lane sort) | `store.put()`                       | Lane order is normalized via `.sort()` after enqueue.  |
| Dedupe check (`dedupeKey`)   |                   **O(1)** | —                                   | Map lookup; merge path may scan lanes.                 |
| Merge existing (`merge()`)   |                   **O(n)** | `store.update()`                    | Must find existing job by ID across lanes.             |
| Dispatch selection per slice |  **O(k)** where `k <= 250` | `store.update()` per dispatched job | Hard cap: **250 dispatches per slice**.                |
| Retry scheduling             | **O(n log n)** (lane sort) | `store.update()`                    | Reinsert and normalize ordering.                       |
| TTL cleanup pass             |       Potentially **O(n)** | `store.del()` per expired item      | Intended to be “budget-friendly”, but see §9.2.        |
| `clear({filter})`            |                   **O(n)** | Many `store.del()` calls            | Can be expensive with localStorage adapter.            |

✅ Confirmed by code: **sorting lanes** and **persistence adapter behavior** are the two biggest multipliers on large queues. 

---

# **3. Cooperative Scheduling (Mode + Slice Budget)**

## **3.1 Time Slicing Basics**

Internally, the queue uses a “run for ~`sliceMs`, then yield” model:

* It runs `stepSlice()` repeatedly **until the slice budget is exhausted**
* Then yields once according to the configured mode (`microtask`, `raf`, `idle`) 

This yields a predictable tradeoff:

* **Lower `sliceMs`** → more responsive UI, less throughput
* **Higher `sliceMs`** → more throughput, higher risk of jank

## **3.2 The 250-Dispatch Safety Brake**

Even inside a time slice, dispatching is capped:

```js
dispatched++;
if (dispatched >= 250) break; // hard bound per slice
```

This prevents “fast loop” scenarios (tiny jobs + huge queue) from monopolizing a slice. 

## **3.3 Default Mode and Budget Are Shared With Directives**

Offline Queue *adopts the directive scheduler policy* if available:

* `DEFAULT_SCHED_MODE` uses `DIR_POLICY.mode` or falls back to `"microtask"`
* `DEFAULT_SLICE_MS` uses `DIR_POLICY.budgetMs` or falls back to `7` 

This policy comes from `directives.js`:

* `getDirectiveSchedulerPolicy()` returns a `{ mode, budgetMs }` object. 

> Tip
> This is a deliberate ecosystem-level optimization: directives, bindings, and the offline queue can share the same “cooperative budget” so you don’t accidentally configure one subsystem to be smooth while another creates long tasks.

## **3.4 Recommended Mode Choices**

| Mode        | Best For                                     | Tradeoffs                                            |
| ----------- | -------------------------------------------- | ---------------------------------------------------- |
| `microtask` | Maximum throughput, minimal latency          | Can compete with rendering if you drain aggressively |
| `raf`       | UI-friendly draining that yields to frames   | Slightly lower throughput                            |
| `idle`      | Background draining when the browser is idle | Not supported everywhere; can be delayed under load  |

---

# **4. Coalescing Drain Triggers (Reactive-Friendly)**

Every “wake the queue” signal (enqueue, ack, retry, cross-tab wake) routes into `requestDrain()`. That function:

1. Prevents double-scheduling with `scheduled.value`
2. Wraps the actual loop in `deferEffects()` to coalesce reactive updates 

`deferEffects()` itself batches work and triggers a flush on the next microtask tick. 

### Why this matters performance-wise

If you enqueue 200 items quickly, you want:

* **one UI update wave**
* not 200 independent “size changed” cascades

This design gives you that.

---

# **5. Priority Lanes, Concurrency, and Fairness**

## **5.1 Lane Model**

The queue uses 3 lanes:

* `high`
* `normal`
* `low`

Each has an independent **concurrency limit**, and dispatch selection loops lanes in priority order when online. 

## **5.2 Oldest-First Ordering Inside Each Lane**

Jobs in each lane are sorted by `meta.createdAt` ascending (“oldest first”) via:

```js
lanes[i].sort((a, b) => (a.meta.createdAt | 0) - (b.meta.createdAt | 0))
```

✅ Confirmed fairness mechanism. 

### Performance implication

This is fairness-positive, but it is also the reason `enqueue()` and retry reinsertion are **not O(1)** on large lanes.

## **5.3 Aging Promotion Prevents Starvation**

If a job sits too long in a lower lane, it can be promoted upward:

* Threshold: `waited > max(40ms, cfg.sliceMs * 2)` 

✅ Confirmed starvation prevention mechanism. 

---

# **6. Rate Limiting (Token Bucket)**

Rate limiting is enforced per-dispatch attempt using a token bucket:

* `tokens` starts at `burst` (or Infinity)
* tokens refill over time based on `perSec`
* dispatch requires `takeToken()` to succeed 

## **6.1 Practical Tuning**

* For user-interactive actions: moderate `perSec`, moderate `burst`
* For background telemetry: low `perSec`, small `burst`

Example:

```js
import { createOfflineQueue } from "./libs/offline-queue.js";

const q = createOfflineQueue({
  rate: { perSec: 4, burst: 8 },        // <= 4 dispatches/sec sustained
  lanes: {
    high:   { concurrency: 2 },
    normal: { concurrency: 1 },
    low:    { concurrency: 1 },
  },
});
```

✅ Confirmed supported options. 

---

# **7. Persistence Adapter Performance (Memory vs localStorage vs IndexedDB)**

## **7.1 Adapter Selection Rules (Fallback Behavior)**

The store is selected like this:

* `indexeddb` if requested **and** `indexedDB` exists
* else `localstorage` if requested **and** `localStorage` exists
* else memory store fallback 

✅ Confirmed: you can request IndexedDB, but on unsupported platforms it silently falls back.

---

## **7.2 Memory Store (Fastest, Volatile)**

* Uses a `Map` and simple operations
* Best for short-lived queues or where persistence isn’t required

✅ Confirmed: memory store uses `Map` (`id -> item`). 

---

## **7.3 localStorage Store (Simple, But O(n) Per Operation)**

The localStorage adapter:

* Stores the entire queue array under `rnr:offlineq:${namespace}`
* Every `put`, `update`, and `del` performs:

  * `JSON.parse()` the whole array
  * modify it
  * `JSON.stringify()` the whole array back 

### Performance guidance

> Warning
> **localStorage is not a good fit for large queues.** Because it rewrites the full list frequently, large queue sizes can become slow (and can block the main thread).

If you expect:

* hundreds+ items
* frequent retries
* large payload bodies

…use IndexedDB instead.

---

## **7.4 IndexedDB Store (Best for Large/Long-Lived Queues)**

IndexedDB operations are per-record:

* `put(job)` does `objectStore.put(job)`
* `del(id)` does `objectStore.delete(id)`
* `all()` iterates cursor and returns a list
* `clear(filter)` either `clear()` or deletes matching IDs 

✅ Confirmed: uses `id` as keyPath in `"jobs"` object store. 

---

# **8. Payload Size, Byte Caps, and JSON Costs**

## **8.1 Bytes Are Estimated Using JSON.stringify**

Default byte estimation is:

```js
return JSON.stringify(obj).length
```

✅ Confirmed estimator. 

### Optimization: Provide `meta.bytes` Yourself

If your payload is large (or not stringify-safe), set bytes explicitly so `enqueue()` doesn’t stringify.

```js
await q.enqueue({
  kind: "http",
  payload: { url: "/api/log", method: "POST", body: { /* ... */ } },
  meta: {
    bytes: 2048,           // skip JSON.stringify estimator
    priority: "low",
  }
});
```

✅ Confirmed: `meta.bytes` is accepted and defaulted only if absent.

---

## **8.2 Byte and Item Caps Affect Eviction Work**

When caps are exceeded, the queue will attempt to evict:

* byte pressure → evict oldest from low lane, then normal, etc. 
* capacity pressure → evict one oldest across lanes (low → high). 

This is helpful for memory stability, but eviction can become expensive under localStorage due to repeated deletes (each delete rewrites the full array). 

---

# **9. Advanced Performance Tuning Patterns**

## **9.1 Tune Scheduler Mode at Runtime**

You can switch modes without recreating the queue:

```js
q.setQueueScheduler({ mode: "idle", sliceMs: 8 });
```

✅ Confirmed runtime setter. 

### Bonus: defer-dom policy is auto-synced (if available)

When scheduler config changes, the queue *tries* to sync `defer-dom` policy:

* microtask → `"sync"`
* raf/idle → passthrough
* budgetMs → `sliceMs` 

🧪 Optional (runtime-guarded): only happens if `defer-dom.js` is present and exposes `setDeferDomPolicy`. 

---

## **9.2 ⚠️ TTL Cleanup Loop May Not Be Properly Budget-Bounded**

TTL cleanup is labeled “budget-friendly” in comments, but the loop guard is:

```js
while (i < lanes[lane].length && now() < now() + 1)
```

This condition is effectively always true in most clocks, meaning the TTL scan may walk the full lane. 

⚠️ Needs verification (implementation-level): if you rely heavily on TTL with very large lanes, measure this path in your app.

**Mitigations:**

* Keep caps reasonable (`maxItems`, `maxBytes`)
* Prefer IndexedDB store for large persistent queues
* Avoid massive TTL-churn in low lanes

---

## **9.3 Implement a “Backoff Wake Timer” (No Internal Timer Exists)**

The queue tracks the next retry time via `backoffUntil` signal:

* `backoffUntilSig.set(nextBackoffAt())` runs after slices and bootstrap. 

But the module does **not** schedule a timer to wake itself at that time—meaning retries may not resume until another wake trigger happens (enqueue, online event, ack, etc.). ✅ Confirmed by absence of timer usage and by how `backoffUntil` is treated as a “gauge for watchers.” 

A performant pattern is to add your own lightweight wake timer:

```js
import { createOfflineQueue } from "./libs/offline-queue.js";
import { subscribe } from "./libs/effect-shim.js";

const q = createOfflineQueue({ storage: "indexeddb" });

let wakeTimer = null;

subscribe(q.signals.backoffUntil, (ts) => {
  if (wakeTimer) clearTimeout(wakeTimer);

  const when = ts | 0;
  if (!when) return;

  const delay = Math.max(0, when - Date.now());
  // Small buffer avoids “exact millisecond” edge cases.
  wakeTimer = setTimeout(() => q.flush(), delay + 10);
});
```

* `subscribe()` is part of `effect-shim.js`. 
* `flush()` exists on the queue API. 

> Note
> `flush()` is intentionally time-sliced (it calls the same scheduler loop). It should be treated as a **“kick”**, not a blocking “drain everything and wait for network” call. 

---

## **9.4 Reduce Lane Sorting Pressure With Dedupe + Merge**

Because lane normalization sorts arrays, the easiest way to improve performance at scale is to **avoid growing lanes unnecessarily**.

Use `dedupeKey` + `merge()`:

```js
const q = createOfflineQueue({
  merge(existing, next) {
    // Keep same ID (existing job), but merge payloads.
    return {
      ...existing,
      payload: {
        ...existing.payload,
        ...next.payload,
        // example: merge bodies shallowly
        body: { ...(existing.payload?.body || {}), ...(next.payload?.body || {}) },
      },
      meta: {
        ...existing.meta,
        // keep earliest createdAt, but refresh tags
        tags: Array.from(new Set([...(existing.meta.tags || []), ...(next.meta.tags || [])])),
      },
    };
  },
});
```

✅ Confirmed: merge signature and behavior: can return merged item or `false` to ignore new. 

---

# **10. “Avoid This” List (Common Performance Mistakes)**

### **Avoid 1: Using `localstorage` for large queues**

Repeated `JSON.parse/stringify` becomes the bottleneck. 

### **Avoid 2: Unlimited caps with large payloads**

If you enqueue huge payloads without `maxBytes`/`maxItems`, you’ll eventually hit memory pressure (and lane sorts become costly). 

### **Avoid 3: Letting retries “stall” without a wake strategy**

Because backoff is tracked as a signal/gauge (not a timer), implement the backoff wake timer if you need deterministic retries. 

### **Avoid 4: Very high `concurrency` with tight `sliceMs`**

This can increase in-flight churn and storage update frequency (`store.update()` happens before each dispatch). 

### **Avoid 5: Calling `clear()` repeatedly on large localStorage queues**

`clear()` deletes per item (`store.del(id)` per match), which is especially expensive on localStorage. 

---

# **11. Chapter Summary**

In production, Offline Queue performance comes down to a few key principles:

* Tune **scheduler mode + slice budget** to match UI sensitivity. 
* Prefer **IndexedDB** for large or persistent queues. 
* Use **dedupe + merge** to prevent lane growth and reduce sorting overhead. 
* Set **caps** and consider providing **`meta.bytes`** to avoid costly `JSON.stringify` size estimation. 
* Add a **backoff wake timer** if you require deterministic retry timing (the queue exposes the gauge, not the timer). 

---

Reply: **“Begin Chapter 9”** to continue.

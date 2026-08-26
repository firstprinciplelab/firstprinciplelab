# **RawNode Reactive — Offline Queue (`offline-queue.js`) Documentation**

## **CHAPTER 3 — Mental Model & Internal Architecture**

*(Production-Grade, Enterprise-Level Documentation)*

---

### **Chapter Mini‑TOC**

* **1. Mental model in one paragraph**
* **2. The item lifecycle (state machine)**
* **3. Core data structures**
* **4. Cooperative scheduling (non‑blocking drain waves)**
* **5. Priority lanes, concurrency, and aging**
* **6. Persistence & crash recovery**
* **7. Dispatch semantics (HTTP / WS / custom)**
* **8. Retries, backoff, TTL, and poisoning**
* **9. Observability: signals, plugins, and events**
* **10. Cross‑tab behavior & online detection**
* **11. Integration points: directives policy + defer‑dom**
* **12. Summary**

---

# **1. Mental Model in One Paragraph**

`createOfflineQueue()` builds a **persistent, priority‑aware job queue** that drains in **cooperative time slices** (microtask / `requestAnimationFrame` / `requestIdleCallback`). Jobs are stored in **three in‑memory lanes** (`high`, `normal`, `low`), mirrored to a **storage adapter** (memory, `localStorage`, or IndexedDB), and dispatched via **HTTP** or **WebSocket** dispatchers. Each dispatch resolves into a single handler that either **acknowledges** the job (delete from storage), **retries** it later (set `meta.nextAt` + persist), or **drops/poisons** it (max attempts / TTL / capacity/byte caps). Reactive **signals** and a small **plugin bus + event emitter** make the queue observable and integrable with the rest of RawNode Reactive’s scheduling ecosystem.  

---

# **2. The Item Lifecycle (State Machine)**

Think of each queued item as moving through a small, explicit lifecycle:

```
enqueue()
  └─ normalize meta + caps + dedupe/merge
      └─ persist (store.put/update)
          └─ requestDrain()
              └─ drain wave (scheduler.loop(stepSlice))
                  ├─ TTL sweep (drop expired)
                  ├─ pick runnable by lane + concurrency + rate token
                  ├─ pre-commit attempts (store.update)  ← crash-safety anchor
                  ├─ dispatch(job)
                  └─ handleResult(job, res)
                      ├─ ok && acked !== false → ACK → store.del
                      ├─ !ok (or acked === false) && attempts < max → RETRY → nextAt + store.update + requeue
                      └─ attempts >= max → DROP/POISON → store.del
```

✅ **Confirmed:** The “ack decision” is controlled by the dispatch result shape: success means `res.ok === true` **and** `res.acked !== false`. Anything else is treated as a failure path (retry or drop).  

> Note
> This module intentionally treats “acked: false” as a failure so that custom dispatchers can differentiate between “request sent” and “server confirmed.” 

---

# **3. Core Data Structures**

Internally, the queue is not magic—just a few well-chosen structures:

## **3.1 In‑memory lane queues**

* `lanes: [high[], normal[], low[]]`
* Lane mapping: `L.high=0`, `L.normal=1`, `L.low=2`
* Within each lane, items are sorted **oldest-first** by `meta.createdAt` via `normalizeLaneOrder()`.  

✅ **Confirmed:** Order is by `createdAt` ascending (oldest first). 

## **3.2 In-flight tracking**

* `inflight: Map<id, { item, lane, startedAt }>`
* `inLane: [countHigh, countNormal, countLow]` (per-lane concurrency counters)
* `inFlightSig` is updated alongside `inflight.size` changes.  

## **3.3 Dedupe index**

* `dedupe: Map<dedupeKey, id>`
* Only affects the **current queue instance** (not a distributed lock).  

## **3.4 Scheduler state**

* `scheduled.value`: prevents duplicate drain scheduling
* `paused.value`: hard stop for draining/dispatching until resumed  

## **3.5 Rate limiter (token bucket)**

* `rate.perSec` + `rate.burst`
* `takeToken()` must succeed before dispatch starts.  

## **3.6 Signals (reactive observability)**

Five signals are created (signal getter functions with `.set()`):

* `offlineq:size`
* `offlineq:inFlight`
* `offlineq:isFlushing`
* `offlineq:backoffUntil`
* `offlineq:lastError`  

✅ **Confirmed:** `backoffUntil` is explicitly described as a “gauge for watchers” and is set to the minimum `meta.nextAt` across all queued items.  

---

# **4. Cooperative Scheduling (Non‑Blocking Drain Waves)**

The queue drains work in **short time slices** via a cooperative scheduler that:

* runs `stepSlice()` repeatedly until the slice budget is consumed
* yields once between waves according to mode (`microtask`, `raf`, `idle`)  

## **4.1 Scheduler modes**

✅ **Confirmed:**

* `microtask` → resolves immediately (`Promise.resolve()`)
* `raf` → `requestAnimationFrame`
* `idle` → `requestIdleCallback` (with a timeout derived from the slice budget) 

## **4.2 Drain coalescing with `deferEffects()`**

Drain requests are wrapped in `deferEffects(...)`, which batches effect scheduling so UI reactivity updates occur in a consolidated wave after drain work.  

✅ **Confirmed:** `requestDrain()` refuses to schedule if already scheduled or paused, then wraps `scheduler.loop(stepSlice)` inside `deferEffects`, and finally clears the `scheduled` flag. 

> Tip
> This batching is the “secret sauce” that keeps large offline flushes from thrashing reactive UI bindings—especially when the queue is used alongside directive-driven DOM updates.  

---

# **5. Priority Lanes, Concurrency, and Aging**

## **5.1 Lane selection**

✅ **Confirmed:** When online, dispatch order preference is:

1. high
2. normal
3. low 

If offline, dispatch order becomes an empty list, so **no dispatch occurs**. 

## **5.2 Concurrency limits per lane**

Each lane has an independent concurrency cap (`cfg.lanes.<lane>.concurrency`). A job is only started if `inLane[lane] < concurrency`.  

## **5.3 Aging promotion (anti-starvation)**

There’s an “aging” mechanism that can promote work from:

* `low → normal`
* `normal → high`

✅ **Confirmed:** If the oldest item in a non-high lane waited longer than `max(40ms, cfg.sliceMs * 2)`, it may be promoted. 

> Note
> Aging uses `createdAt` (time since original enqueue), not “time since last retry.” This makes long-lived low priority items eventually climb lanes, even if they’ve been retrying for a while.  

---

# **6. Persistence & Crash Recovery**

## **6.1 Storage adapters**

✅ **Confirmed:** The queue chooses a store based on `opts.storage` **and** environment availability:

* IndexedDB if requested and `indexedDB` exists
* else `localStorage` if requested and `localStorage` exists
* else memory store 

Each adapter implements:

* `put(job)`
* `update(id, patch)`
* `del(id)`
* `all()`
* `clear(filter?)` 

## **6.2 Bootstrap load**

On creation, the queue immediately runs an async bootstrap:

* `store.all()` loads persisted jobs
* lanes are rebuilt by `priority`
* `dedupe` map is rebuilt
* `sizeSig` and `backoffUntilSig` are set
* draining is requested  

✅ **Confirmed:** Because the store is authoritative, a page reload resumes queued jobs. 

## **6.3 Crash-safety “anchor point”**

Just before dispatching, the job is:

* removed from its lane (`shift()`)
* `meta.attempts` is incremented
* the updated job is persisted with `store.update(job.id, job)`
* only then does dispatch begin 

✅ **Confirmed:** This design means a crash mid-flight will not “forget” that an attempt started; the job will reload from storage with a higher attempt count.  

---

# **7. Dispatch Semantics (HTTP / WS / Custom)**

Dispatch is selected by `job.kind`:

* `"http"` → `cfg.http.dispatcher` or `defaultHttpDispatcher`
* `"ws"` → `cfg.ws.dispatcher` or `defaultWsDispatcher`
* anything else → plugin bus `onCustomDispatch` (veto-able) 

## **7.1 Default HTTP behavior**

✅ **Confirmed:**

* Adds an idempotency header (default `"Idempotency-Key"`) using `meta.idempotencyKey || id`
* Treats **2xx** as success
* Treats **409 / 412** as success (idempotent replay accepted)
* Treats **429 / 5xx** as retryable failures (`ok:false`)
* Treats other statuses as failures (still handled by retry logic unless max attempts reached) 

## **7.2 Default WS behavior**

✅ **Confirmed:** The dispatcher tries, in order:

1. `ws.emitALO(event, data, { deadlineMs })`
2. `ws.emitAck(event, data, timeout)`
3. `ws.emit(event, data)` (fire-and-forget)
4. native `ws.send(JSON.stringify({ t:"e", n, d, id }))` 

🧪 **Confirmed but not declared in the JSDoc options shape:** `wsCfg.ackBridgeUrl` is referenced only in the native `ws.send` branch (best-effort POST). 

⚠️ **Needs verification:** `opts.ws.maxRedeliveries` and `opts.ws.jitter` exist in defaults/JSDoc but are not used in the current module logic. (They may be planned for future redelivery strategies.)  

## **7.3 “Custom” dispatch**

✅ **Confirmed:** For non-`http`/`ws` kinds, dispatch calls plugin hook `onCustomDispatch(job)`.

* If any plugin returns `false`, dispatch becomes `{ ok:false, error:"custom_dispatch_veto" }`
* Otherwise it returns `{ ok:true, acked:true }` immediately 

> Warning
> Because `onCustomDispatch` is invoked via the plugin bus (no awaited promise), “custom kinds” are effectively **synchronous/veto-based** in this module version. If you need async custom dispatch, provide a real dispatcher by using `kind: "http"` or `kind:"ws"` and custom `cfg.http.dispatcher/cfg.ws.dispatcher`.  

---

# **8. Retries, Backoff, TTL, and Poisoning**

## **8.1 TTL expiry**

A job may include `meta.expiresAt`. Expired jobs are dropped during the drain slice, removed from store, and trigger a drop hook with reason `"ttl"`. 

⚠️ **Needs verification (implementation detail):** The TTL sweep intends to be “budget-friendly,” but the current loop guard (`now() < now() + 1`) is effectively always true, so TTL scanning may walk more items than expected per slice. 

## **8.2 Retry scheduling**

On failure:

* if `attempts >= maxAttempts` → the job is deleted (“poisoned”) and dropped with reason `"attempts"`
* else compute delay using exponential backoff:

  * `delay = baseMs * factor^(attempts-1)` + random jitter
  * `meta.nextAt = Date.now() + delay`
  * persist updated job
  * push back into same lane 

✅ **Confirmed:** Retry uses `meta.backoff` default `{ baseMs: 500, factor: 2, jitter: [50,200] }`.  

## **8.3 “Backoff until” signal is a hint, not a timer**

✅ **Confirmed:** The module computes `backoffUntilSig` as the soonest `nextAt` among queued jobs, explicitly “for watchers.”  

⚠️ **Important behavioral implication (confirmed by implementation):** The module does **not** schedule an internal `setTimeout` to wake the drain loop at `backoffUntil`. (The only `setTimeout` in the file is an unused `sleep()` helper.)
If you want “time-based wakeups,” subscribe to `signals.backoffUntil` and schedule your own wake call (example below).  

### Example: Use `backoffUntil` to schedule a wake

```js
import { createOfflineQueue } from "./offline-queue.js";
import { effect } from "./effect-shim.js";

const queue = createOfflineQueue();

let t = null;

effect(() => {
  const at = queue.signals.backoffUntil();
  if (!at) return;

  const ms = Math.max(0, at - Date.now());

  clearTimeout(t);
  t = setTimeout(() => {
    // `flush()` is the public “do work now” entrypoint.
    queue.flush({ untilIdle: false }).catch(() => {});
  }, ms);
});
```

---

# **9. Observability: Signals, Plugins, and Events**

## **9.1 Plugin bus (never throws)**

✅ **Confirmed:** Plugins are just objects. Hook calls:

* swallow errors
* stop early if a hook returns `false` 

This is used for:

* lifecycle hooks (`onItemEnqueue`, `onItemDispatch`, `onItemAck`, `onItemRetry`, `onItemDrop`, `onDrain`, `onError`)
* custom dispatch veto (`onCustomDispatch`)  

## **9.2 Tiny event emitter**

The queue exposes `on(name, fn)` / `off(name, fn)` and emits events by bridging plugin hooks into a developer-friendly event surface. 

✅ **Confirmed event names:**

* `"enqueue"`
* `"dispatch"`
* `"ack"`
* `"retry"`
* `"drop"`
* `"drain"`
* `"error"`
* `"progress"` (emitted on ack, includes `{ size, inFlight }`) 

### Example: Log the lifecycle

```js
import { createOfflineQueue } from "./offline-queue.js";

const q = createOfflineQueue();

q.on("enqueue", (item) => console.log("ENQ", item.id, item.kind));
q.on("dispatch", (item) => console.log("DISPATCH", item.id));
q.on("ack", (item) => console.log("ACK", item.id));
q.on("retry", ({ item, info }) => console.log("RETRY", item.id, "at", new Date(info.retryAt).toISOString()));
q.on("drop", ({ item, info }) => console.log("DROP", item.id, info.reason));
q.on("error", ({ err, item }) => console.warn("ERROR", item?.id, err));
q.on("drain", () => console.log("DRAIN (queue empty)"));
```

---

# **10. Cross‑Tab Behavior & Online Detection**

## **10.1 Online detection**

✅ **Confirmed:** `isOnline()` uses `navigator.onLine` if available; otherwise assumes online (SSR/unknown). 

A browser `"online"` event triggers `requestDrain()` automatically. 

## **10.2 BroadcastChannel protocol**

✅ **Confirmed:** If `BroadcastChannel` exists, the queue opens:

* channel name: `rnr:offlineq:${namespace}`
* listens for:

  * `{ type:"ping" }` → responds with `{ type:"pong", size, inflight, online }`
  * `{ type:"wake" }` → calls `requestDrain()`  

🧪 **Practical interpretation:** This is a **best-effort wake mechanism**, not a distributed lock. Multiple tabs can still process the same persisted jobs if each maintains its own in-memory lane copy.

---

# **11. Integration Points: Directives Policy + Defer‑DOM**

## **11.1 Scheduler policy sharing with directives**

✅ **Confirmed:** On module load, it reads directive scheduler policy (if available) and uses it to set default queue scheduling:

* `DEFAULT_SCHED_MODE = policy.mode || "microtask"`
* `DEFAULT_SLICE_MS = policy.budgetMs || 7` 

This means the offline queue’s defaults can align with directive-driven rendering budgets and modes.

## **11.2 Keeping defer‑dom in sync**

✅ **Confirmed:** The scheduler’s `.set()` attempts to call `deferDomMod.setDeferDomPolicy(...)` when defer‑dom is available, mapping:

* queue `microtask` → defer-dom `sync`
* otherwise uses the same mode, and forwards the slice budget as `budgetMs`  

## **11.3 `withDomGate()` caveat**

✅ **Confirmed:** `withDomGate(fn)` attempts to call `deferDomMod.deferMorph(fn)` when available. 

⚠️ **Needs verification:** In the provided `defer-dom.js`, `deferMorph` expects `(root, toNodeOrHtml, opts)`—not a single callback. If these modules are used together as-is, `withDomGate(fn)` may not behave as the comment suggests unless the defer-dom module shape differs at runtime.  

> Note
> This chapter documents what the code *does today*, even when it hints at a possible mismatch. Chapter 9 (Troubleshooting) will include safe workarounds.

---

# **12. Summary**

In this module, “offline queue” really means:

* **Three in-memory lanes** + **in-flight tracking**
* **Store-backed persistence** (memory / localStorage / IndexedDB)
* **Cooperative drain waves** that avoid long main-thread tasks
* **Deterministic retry mechanics** (`attempts`, `maxAttempts`, `nextAt`, jittered exponential backoff)
* **Idempotency-first dispatching** (especially important for multi-tab / duplicate dispatch tolerance)
* **First-class observability** via signals, events, and plugin hooks   

---

**Reply: “Begin Chapter 4” to continue.**

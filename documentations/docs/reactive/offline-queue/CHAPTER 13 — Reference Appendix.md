# **RawNode Reactive — `offline-queue.js` Documentation**

## **CHAPTER 13 — Reference Appendix**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Appendix Goals (What This Chapter Is)**

This appendix is a **reference-only** chapter for `resources/assets/js/reactive/libs/offline-queue.js`.

It gives you:

* A **glossary** for queue-specific terms used throughout the docs
* A definitive list of **events** (`api.on(...)`)
* A definitive list of **plugin hooks** (`opts.plugins` / `api.use(...)`)
* **Data shape snapshots** (items, stats, info, signals)
* A small list of **confirmed quirks** you should know about

> Note
> This chapter documents only what is **guaranteed by the code** in `offline-queue.js`.
> Anything marked `⚠️ Needs verification` is an integration assumption or a suspicious mismatch that the code hints at but does not fully guarantee.

---

# **2. Glossary (Module-Specific Terms)**

### **2.1 Queue / Job / Item**

A **QueueItem** (also called “job” in internal variables) is the unit of work stored in the queue and later dispatched. It has:

* a stable `id`
* a `kind` (`"http"`, `"ws"`, or any custom string)
* a `payload` (dispatcher-specific)
* a `meta` object (priority, retries, TTL, backoff, etc.)

✅ Confirmed: the queue persists items through a store adapter and **rebuilds lanes on boot**.

---

### **2.2 Lanes**

The queue has **three priority lanes**:

* `high`
* `normal`
* `low`

Internally, these are mapped to indices:

* `high → 0`
* `normal → 1`
* `low → 2`

Each lane is an array: `lanes[0..2]`, sorted by `meta.createdAt` ascending.

✅ Confirmed: a **per-lane concurrency limit** controls how many in-flight items can dispatch from that lane at once.

---

### **2.3 Aging / Promotion**

“Aging” is the starvation-prevention mechanism.

If the oldest item in a non-high lane has waited long enough:

* `low` can be promoted to `normal`
* `normal` can be promoted to `high`

✅ Confirmed rule (from code): promotion happens when:

* `waitedMs > max(40, cfg.sliceMs * 2)`

> Tip
> Aging only triggers when the lane’s head item is not runnable yet (`nextAt` in the future). It’s a fairness nudge, not a global resort each time.

---

### **2.4 In-Flight**

An item is **in-flight** once it has been removed from a lane and dispatched asynchronously.

Internally tracked as:

* `inflight: Map<id, { item, lane, startedAt }>`
* `inLane[laneIndex]` counters
* `signals.inFlight` (reactive counter)

✅ Confirmed: dispatch is never awaited inside the slice loop; continuations are attached via `.then(...)`.

---

### **2.5 Cooperative Scheduling / Slices**

The drain loop is cooperative. Work is done in time windows (“slices”) and then yields according to the selected scheduler mode.

Scheduler modes:

* `"microtask"` (default)
* `"raf"`
* `"idle"`

A “slice” is approximately `sliceMs` (default ~7ms).

✅ Confirmed: scheduling triggers are **coalesced** via `deferEffects(...)` from `effect-shim.js`.

---

### **2.6 Backoff / `nextAt`**

Backoff determines when a failed item may be retried.

* `meta.nextAt` is an absolute timestamp (ms since epoch)
* If `Date.now() < nextAt`, the item is **not runnable**

Backoff config:

```js
meta.backoff = { baseMs: 500, factor: 2, jitter: [50, 200] }
```

Retry delay formula (simplified):

```
delay = jitter( baseMs * factor^(attempts-1), jitterRange )
nextAt = Date.now() + delay
```

✅ Confirmed: attempts are incremented and persisted **before** dispatch (crash-safe behavior).

---

### **2.7 TTL / Expiry (`expiresAt`)**

TTL is supported via:

* `meta.expiresAt` (absolute timestamp, ms since epoch)

If expired:

* items are dropped (removed from lane + deleted from store)
* “drop” hooks/events fire with `{ reason: "ttl" }`

✅ Confirmed: expiration is checked both:

* in `runnableNow(...)`
* and via a periodic TTL cleanup pass during slices

---

### **2.8 Dedupe (`dedupeKey`)**

If `meta.dedupeKey` exists:

* A map `dedupe: Map<dedupeKey, id>` is used to detect duplicates.

Default dedupe behavior:

* If a dedupeKey already exists and **no merge strategy**, the new enqueue is ignored and the **existing id** is returned.

✅ Confirmed.

---

### **2.9 Merge Strategy (`opts.merge`)**

If `opts.merge(existing, newItem)` is provided and a duplicate is detected:

* If it returns `false` → ignore the new item, keep existing
* Otherwise → replace the existing queued item with the merged result, and persist update

⚠️ Needs verification (edge constraint): the merge return should **keep the original `id`**.
The queue replaces the existing item by searching for the original id, and updates storage by that id. Returning a new object with a different `id` can produce inconsistent state.

---

### **2.10 Poison Drop (Max Attempts)**

If `attempts >= maxAttempts` after a failure:

* the item is deleted from the store
* removed from dedupe map (if needed)
* drop hook/event fires with `{ reason: "attempts" }`

✅ Confirmed.

---

### **2.11 Idempotency (`idempotencyKey`)**

For HTTP and WS dispatchers, the queue carries an idempotency identity:

* `meta.idempotencyKey` (defaults to the item id)

Default HTTP dispatcher sets a header:

* `Idempotency-Key: <idempotencyKey>`

✅ Confirmed.

---

### **2.12 Namespace**

`opts.namespace` scopes:

* localStorage key: `rnr:offlineq:<namespace>`
* IndexedDB database: `rnr_offlineq_<namespace>`
* BroadcastChannel name: `rnr:offlineq:<namespace>`

✅ Confirmed.

---

# **3. Events Reference (`api.on(...)`)**

## **3.1 Event System Rules**

Events are emitted via an internal `emit(name, payload)`:

* Each listener call is wrapped in `try/catch`
* Listener exceptions are **swallowed**
* `on(name, fn)` returns the **queue API object** (chainable), not an unsubscribe
* `off(name, fn)` removes the listener (also returns API)

✅ Confirmed.

> Tip
> If you prefer unsubscribe ergonomics, wrap it:
>
> ```js
> function onOff(q, name, fn) {
>   q.on(name, fn);
>   return () => q.off(name, fn);
> }
> ```

---

## **3.2 Event Names & Payload Shapes**

| Event      | When it fires                                                                      | Payload                                                       |
| ---------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `enqueue`  | After an item is accepted into the queue (including merged replacement)            | `QueueItem`                                                   |
| `dispatch` | Immediately before calling the dispatcher                                          | `QueueItem`                                                   |
| `ack`      | When a dispatched item is treated as successful (`ok === true && acked !== false`) | `QueueItem`                                                   |
| `progress` | After `ack` is emitted                                                             | `{ size: number, inFlight: number }`                          |
| `retry`    | When a dispatched item fails and is rescheduled                                    | `{ item: QueueItem, info: { retryAt: number, error?: any } }` |
| `drop`     | When an item is dropped (TTL / capacity / bytes / attempts)                        | `{ item: QueueItem, info: { reason: string, error?: any } }`  |
| `drain`    | When the queue reaches idle (`queued === 0` and `inflight === 0`)                  | `undefined`                                                   |
| `error`    | When a dispatch resolves with `{ ok:false, error }`                                | `{ err: any, item: QueueItem }`                               |

✅ Confirmed.

---

## **3.3 Minimal “Event Log” Example**

```js
import { createOfflineQueue } from "./offline-queue.js";

const q = createOfflineQueue({ storage: "memory" });

q.on("enqueue", (j) => console.log("[enqueue]", j.id, j.kind));
q.on("dispatch", (j) => console.log("[dispatch]", j.id));
q.on("ack", (j) => console.log("[ack]", j.id));
q.on("retry", ({ item, info }) => console.log("[retry]", item.id, "at", new Date(info.retryAt)));
q.on("drop", ({ item, info }) => console.warn("[drop]", item.id, info.reason));
q.on("drain", () => console.log("[drain] queue is empty"));
q.on("error", ({ err, item }) => console.error("[error]", item.id, err));
```

---

# **4. Plugin Hook Reference (`opts.plugins` / `api.use(...)`)**

## **4.1 Plugin Rules**

Plugins are plain objects. Hooks are optional function properties.

* Plugins are installed at creation via `opts.plugins: []`
* Additional plugins can be installed later via `api.use(plugin)`
* Any hook exceptions are swallowed (never throw out of the queue)
* If a hook returns `false`, it can act as a **veto** only where the queue checks for it

✅ Confirmed.

---

## **4.2 Hook Names, Signatures, and Semantics**

| Hook               | Signature                                                                  | Purpose                                                                | Return semantics                                                                      |
| ------------------ | -------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `onItemEnqueue`    | `(item: QueueItem) => void \| false`                                       | Called after enqueue (and after merge replacement)                     | return `false` is ignored by core enqueue path                                        |
| `onItemDispatch`   | `(item: QueueItem) => void \| false`                                       | Called before dispatch begins                                          | return `false` is ignored                                                             |
| `onItemAck`        | `(item: QueueItem, res: any) => void \| false`                             | Called on success                                                      | return `false` is ignored                                                             |
| `onItemRetry`      | `(item: QueueItem, info: { retryAt:number, error?:any }) => void \| false` | Called when retry is scheduled                                         | return `false` is ignored                                                             |
| `onItemDrop`       | `(item: QueueItem, info: { reason:string, error?:any }) => void \| false`  | Called when item is dropped                                            | return `false` is ignored                                                             |
| `onDrain`          | `() => void \| false`                                                      | Called when queue reaches idle                                         | return `false` is ignored                                                             |
| `onError`          | `(err:any, item: QueueItem) => void \| false`                              | Called when `res.ok === false` and `res.error` is present              | return `false` is ignored                                                             |
| `onCustomDispatch` | `(item: QueueItem) => boolean \| void`                                     | Custom-kind dispatch gate (when `kind !== "http"` and `kind !== "ws"`) | **return `false` vetoes**: queue returns `{ ok:false, error:"custom_dispatch_veto" }` |

✅ Confirmed.

> Warning
> `onCustomDispatch` is the only hook whose return value is used as a behavioral gate by default.

---

## **4.3 Installing a Plugin (Copy/Paste Example)**

```js
const metricsPlugin = {
  onItemDispatch(item) {
    item.__t0 = Date.now();
  },
  onItemAck(item) {
    const dt = Date.now() - (item.__t0 || Date.now());
    console.log("Ack in", dt, "ms for", item.id);
  },
  onItemDrop(item, info) {
    console.warn("Dropped", item.id, info.reason);
  }
};

const q = createOfflineQueue({ plugins: [metricsPlugin] });

// Later:
const uninstall = q.use({ onDrain: () => console.log("drained!") });
// uninstall();
```

---

# **5. Dispatch Protocol & Result Shapes**

## **5.1 Dispatcher Return Contract**

Dispatchers (HTTP/WS/custom) return an object interpreted by `handleResult(...)`.

Success condition:

```js
res && res.ok === true && res.acked !== false
```

So:

* `{ ok: true }` ✅ success
* `{ ok: true, acked: true }` ✅ success
* `{ ok: true, acked: false }` ❌ treated as failure (will retry/drop)
* `{ ok: false, error: ... }` ❌ failure
* throwing also becomes failure (`{ ok:false, error: err }`)

✅ Confirmed.

---

## **5.2 Default HTTP Payload Shape**

The default HTTP dispatcher expects `payload` like:

```js
{
  url: "/api/submit",      // or "href"
  method: "POST",          // optional, default "POST"
  headers: { ... },        // optional
  body: any,               // optional: string or JSON-serializable
  credentials: "same-origin" // optional, default "same-origin"
}
```

It sets an idempotency header if configured:

* `opts.http.idempotencyHeader` (default `"Idempotency-Key"`)

✅ Confirmed.

---

## **5.3 Default WS Payload Shape**

The default WS dispatcher normalizes event fields:

* `event` or `name` or `topic` → event name
* `data` → payload
* `ws` → explicit client (optional)
* fallback: `globalThis.__rawnodeWS` (if set)

It prefers these capabilities in order:

1. `ws.emitALO(event, data, { topic, deadlineMs })` ✅ (ack required)
2. `ws.emitAck(event, data, timeout)` ✅ (ack required)
3. `ws.emit(event, data)` ✅ (fire-and-forget)
4. native `ws.send(JSON.stringify({t:"e", n:event, d:data, id }))` ✅ (fire-and-forget)

✅ Confirmed.

### **Optional `ackBridgeUrl` (Undocumented Field)**

`defaultWsDispatcher` also checks:

* `wsCfg.ackBridgeUrl` → if present, it POSTs `{ id }`

⚠️ Needs verification
This field is referenced by code but is **not declared** in the `opts.ws` JSDoc.

---

# **6. State Shape Snapshots**

## **6.1 Normalized Queue Item (After `enqueue(...)`)**

The queue normalizes and fills defaults into `meta`.

Example snapshot:

```js
{
  id: "m8k4n2r-3x8f1k9z",
  kind: "http",
  payload: {
    url: "/api/metrics",
    method: "POST",
    body: { t: Date.now() }
  },
  meta: {
    priority: "normal",
    createdAt: 1730000000000,
    attempts: 0,
    maxAttempts: 5,
    backoff: { baseMs: 500, factor: 2, jitter: [50, 200] },

    // optional:
    dedupeKey: null,
    idempotencyKey: "m8k4n2r-3x8f1k9z",
    tags: [],
    expiresAt: 0,
    nextAt: 0,

    // estimated bytes of payload JSON:
    bytes: 42
  }
}
```

✅ Confirmed.

---

## **6.2 `api.info()` Snapshot**

`api.info()` returns:

```js
{
  online: true, // based on navigator.onLine if present; else assumes true
  storage: "memory" | "localstorage" | "indexeddb",
  lanes: { high: 0, normal: 2, low: 0 },
  inFlight: 1,
  scheduler: { mode: "microtask" | "raf" | "idle", sliceMs: 7 }
}
```

✅ Confirmed.

---

## **6.3 `api.stats()` Snapshot**

`api.stats()` returns a shallow copy of an internal `stats` object:

```js
{
  queuedTotal: 12, // number of items ever enqueued (and loaded from storage at boot)
  dropped: {
    ttl: 0,
    attempts: 1,
    capacity: 0,
    bytes: 0
  },
  retries: 4,
  bytesQueued: 12345,
  bytesAcked: 6789,
  ackLatencyAvgMs: 814,

  // internal accumulators (still present in stats())
  _ackSum: 9768,
  _ackN: 12
}
```

✅ Confirmed.

> Note
> `ackLatencyAvgMs` is computed using `Date.now() - meta.createdAt` (time from creation → ack), not dispatch-start → ack.

---

## **6.4 Signals Snapshot (`api.signals`)**

Signals are provided for binding/observability:

```js
api.signals = {
  size,         // signal<number>
  inFlight,     // signal<number>
  isFlushing,   // signal<boolean>
  backoffUntil, // signal<number> (timestamp ms) - earliest pending nextAt
  lastError     // signal<null | { item: {id, kind}, error: string }>
}
```

Read them by calling:

```js
const size = api.signals.size();
```

They are set internally using `.set(...)`:

```js
api.signals.size.set(42);
```

✅ Confirmed: these are created via `signal(...)` from `effect-shim.js`.

---

## **6.5 `lastError` Value Shape**

When a dispatch fails with `res.ok === false` and `res.error` exists:

```js
api.signals.lastError.set({
  item: { id: "<id>", kind: "<kind>" },
  error: "<stringified error>"
});
```

✅ Confirmed.

---

## **6.6 BroadcastChannel Message Shapes (Cross-Tab Sync)**

If `BroadcastChannel` exists, the queue uses channel:

* `rnr:offlineq:<namespace>`

Messages:

* inbound `{ type: "ping" }` → queue replies with:

  * `{ type: "pong", size, inflight, online }`
* inbound `{ type: "wake" }` → queue calls `requestDrain()`
* outbound `{ type: "wake" }` → emitted on enqueue to wake other tabs

✅ Confirmed.

---

# **7. Confirmed Quirks & Edge Behaviors (Read This Once)**

These are not “opinions” — they are **direct consequences of the code as written**.

## **7.1 `stats.bytesQueued` Is Monotonic**

✅ Confirmed:

* `stats.bytesQueued` is incremented:

  * when bootstrapping persisted jobs
  * when enqueueing new jobs
* It is **not decremented** when items are acked, dropped, cleared, or evicted

**Impact:** `caps.maxBytes` compares against `stats.bytesQueued`, so long-running sessions may hit a bytes cap even if the queue drains.

> Tip
> If you rely on `caps.maxBytes`, consider supplying `meta.bytes` yourself and/or resetting the queue instance periodically.

---

## **7.2 TTL Cleanup Loop “Budget Guard” Doesn’t Actually Budget**

✅ Confirmed:

The TTL drop loop uses:

```js
while (i < lanes[lane].length && now() < now() + 1) { ... }
```

That second condition is effectively always true, so the TTL loop may scan the full lane in one slice.

**Impact:** very large queues with many expired items may cause a longer slice than intended.

---

## **7.3 `ws.maxRedeliveries` and `ws.jitter` Are Not Used**

✅ Confirmed:

Defaults include:

```js
ws: { ackTimeoutMs, maxRedeliveries, jitter }
```

But `defaultWsDispatcher(...)` only uses:

* `ackTimeoutMs`
* plus optional `ackBridgeUrl` (undocumented)

---

## **7.4 `withDomGate(...)` Calls `deferDomMod.deferMorph(fn)`**

✅ Confirmed code path:

```js
async function withDomGate(fn) {
  if (!deferDomMod || typeof deferDomMod.deferMorph !== "function") return fn();
  return deferDomMod.deferMorph(fn);
}
```

⚠️ Needs verification
In the provided `defer-dom.js`, `deferMorph(root, toNodeOrHtml, opts)` expects `(root, htmlOrNode, opts)` — not a function.

**Impact:** depending on your actual `defer-dom.js` version, `withDomGate(fn)` may throw if `deferMorph` does not accept a function.

> Tip
> If you want a guaranteed “pause observers while I work” wrapper today, call `deferDOM(root, fn, opts)` directly from `defer-dom.js` (or patch `withDomGate` to do so).

---

## **7.5 `clear({ filter })` Deletes When Filter Returns `true`**

✅ Confirmed semantics:

* If `filter(j) === true` → delete
* Otherwise → keep

This is a common point of confusion because some APIs interpret filters as “keep when true”.

---

# **8. Summary**

This appendix gave you the “source of truth” reference layer for `offline-queue.js`:

* glossary
* all emitted events + payload shapes
* all plugin hooks + veto semantics
* dispatcher result protocol
* state snapshots (`info()`, `stats()`, signals)
* confirmed quirks you can plan around

---

Reply: **“Begin Chapter 14”** to continue.

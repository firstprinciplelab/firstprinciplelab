# **RawNode Reactive — `resources/assets/js/reactive/libs/offline-queue.js` Documentation**

## **CHAPTER 14 — Master Index (Searchable, Cross-Referenced API Index)**

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter is a **complete, cross-referenced master index** for **RawNode Reactive Offline Queue**.

It’s designed for:

* Fast lookup
* Docs-site search
* IDE autocomplete guidance
* Linking to the exact chapter where an API is explained in full

**No deep explanations here** — only **precise references** to the earlier chapters where each API is fully documented. 

---

# **14.1 Top-Level Exports Index**

| Export                                                           | Type     | Purpose                                                        | Reference Chapters      |
| ---------------------------------------------------------------- | -------- | -------------------------------------------------------------- | ----------------------- |
| `createOfflineQueue`                                             | Function | Factory that creates a queue instance (the only public export) | Chapter 5, Chapter 6    |
| *(UMD global)* `RawNodeReactive.OfflineQueue.createOfflineQueue` | Function | `<script>` / no-build global exposure                          | Chapter 11, Chapter 13  |

---

# **14.2 Queue Instance API Index**

The object returned from `createOfflineQueue()` has the following surface. 

## **14.2.1 Core queue operations**

| API                        | Type                                                    | Purpose                                                            | Reference Chapters               |
| -------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------ | -------------------------------- |
| `queue.enqueue(item)`      | `async (Partial<QueueItem>) => Promise<string>`         | Enqueue an item (supports dedupe/merge/caps/persistence)           | Chapter 5, Chapter 6, Chapter 7  |
| `queue.flush(opts?)`       | `async ({ untilIdle?: boolean }) => Promise<void>`      | Aggressively drain until idle (or one cycle) while honoring slices | Chapter 5, Chapter 8, Chapter 9  |
| `queue.clear({ filter }?)` | `async ({ filter?: (item)=>boolean }) => Promise<void>` | Remove queued (not in-flight) items by predicate                   | Chapter 5, Chapter 9             |
| `queue.pause()`            | `() => void`                                            | Pause dispatching and scheduling                                   | Chapter 5, Chapter 9             |
| `queue.resume()`           | `() => void`                                            | Resume dispatching and trigger drain                               | Chapter 5, Chapter 9             |

## **14.2.2 Events & plugin registration**

| API                   | Type                          | Purpose                                   | Reference Chapters                |
| --------------------- | ----------------------------- | ----------------------------------------- | --------------------------------- |
| `queue.on(name, fn)`  | `(string, Function) => queue` | Subscribe to queue events (chainable)     | Chapter 5, Chapter 9, Chapter 13  |
| `queue.off(name, fn)` | `(string, Function) => queue` | Unsubscribe from queue events (chainable) | Chapter 5, Chapter 9, Chapter 13  |
| `queue.use(plugin)`   | `(object) => () => void`      | Install a plugin (returns uninstaller)    | Chapter 5, Chapter 7, Chapter 13  |

## **14.2.3 Reactive signals**

| API                          | Type              | Purpose                                          | Reference Chapters                |
| ---------------------------- | ----------------- | ------------------------------------------------ | --------------------------------- |
| `queue.signals.size`         | `Signal<number>`  | Queue size gauge (see semantics notes)           | Chapter 5, Chapter 9, Chapter 13  |
| `queue.signals.inFlight`     | `Signal<number>`  | Current in-flight jobs                           | Chapter 5, Chapter 9              |
| `queue.signals.isFlushing`   | `Signal<boolean>` | Whether drain loop is currently running          | Chapter 5, Chapter 9              |
| `queue.signals.backoffUntil` | `Signal<number>`  | Earliest `nextAt` across queued items (ms epoch) | Chapter 5, Chapter 6              |
| `queue.signals.lastError`    | `Signal<any>`     | Best-effort last error record                    | Chapter 5, Chapter 9              |

## **14.2.4 Runtime configuration, inspection & helpers**

| API                                           | Type                                                    | Purpose                                            | Reference Chapters                |
| --------------------------------------------- | ------------------------------------------------------- | -------------------------------------------------- | --------------------------------- |
| `queue.setQueueScheduler({ mode, sliceMs }?)` | `({mode?:ScheduleMode, sliceMs?:number}) => void`       | Update cooperative scheduler policy at runtime     | Chapter 6, Chapter 8              |
| `queue.info()`                                | `() => { online, storage, lanes, inFlight, scheduler }` | Quick runtime snapshot                             | Chapter 5, Chapter 9, Chapter 13  |
| `queue.stats()`                               | `() => StatsSnapshot`                                   | Counters/gauges snapshot (copy of internal object) | Chapter 5, Chapter 8, Chapter 9   |
| `queue.withDomGate(fn)`                       | `async (Function) => Promise<any>`                      | Optional integration helper for Live DOM deferrals | Chapter 7, Chapter 9, Chapter 13  |

> Note: `withDomGate()` is **best-effort** and only activates if `./defer-dom.js` loads and exposes the expected function. The queue calls `deferDomMod.deferMorph(fn)` as written. 
> In the provided `defer-dom.js`, `deferMorph(root, toNodeOrHtml, opts)` expects different parameters, so treat this as **version-sensitive**.

---

# **14.3 `createOfflineQueue(opts)` Options Index**

Defaults and option names come directly from the factory’s `cfg` merge.

## **14.3.1 Top-level options**

| Option      | Type                                                        | Default                                                                      | Reference Chapters     |
| ----------- | ----------------------------------------------------------- | ---------------------------------------------------------------------------- | ---------------------- |
| `namespace` | `string`                                                    | `"default"`                                                                  | Chapter 6, Chapter 11  |
| `storage`   | `"memory" \| "localstorage" \| "indexeddb"`                 | `"memory"`                                                                   | Chapter 6, Chapter 11  |
| `mode`      | `"microtask" \| "raf" \| "idle"`                            | `DEFAULT_SCHED_MODE` (from directives policy or `"microtask"`)               | Chapter 6, Chapter 8   |
| `sliceMs`   | `number`                                                    | `DEFAULT_SLICE_MS` (from directives policy or `7`)                           | Chapter 6, Chapter 8   |
| `lanes`     | `{ high, normal, low }`                                     | `{ high:{4}, normal:{2}, low:{1} }` (concurrency)                            | Chapter 6, Chapter 8   |
| `caps`      | `{ maxItems?, maxBytes? }`                                  | `{ maxItems:1000, maxBytes: 8MiB }`                                          | Chapter 6, Chapter 8   |
| `rate`      | `{ perSec?, burst? }`                                       | `{ perSec: Infinity, burst: Infinity }`                                      | Chapter 6, Chapter 8   |
| `http`      | `{ dispatcher?, idempotencyHeader? }`                       | `{ dispatcher:null, idempotencyHeader:"Idempotency-Key" }`                   | Chapter 6, Chapter 7   |
| `ws`        | `{ dispatcher?, ackTimeoutMs?, maxRedeliveries?, jitter? }` | `{ dispatcher:null, ackTimeoutMs:1500, maxRedeliveries:3, jitter:[30,120] }` | Chapter 6, Chapter 7   |
| `merge`     | `null \| (existing,newItem)=>QueueItem \| false`            | `null`                                                                       | Chapter 6, Chapter 7   |
| `plugins`   | `Array<object>`                                             | `[]`                                                                         | Chapter 5, Chapter 7   |

## **14.3.2 “Hidden but supported” option fields (present in runtime use)**

These are **not** listed in the JSDoc options block, but are referenced by runtime logic.

| Option            | Type     | Default  | Notes                                                        | Reference              |
| ----------------- | -------- | -------- | ------------------------------------------------------------ | ---------------------- |
| `ws.ackBridgeUrl` | `string` | *(none)* | Used only by the **native WebSocket `send()`** fallback path | Chapter 7, Chapter 11  |

---

# **14.4 Type & Shape Index**

The module defines these JSDoc types and runtime shapes.

## **14.4.1 Scheduling and priority types**

| Type           | Values                           | Reference Chapters    |
| -------------- | -------------------------------- | --------------------- |
| `ScheduleMode` | `"microtask" \| "raf" \| "idle"` | Chapter 6, Chapter 8  |
| `Priority`     | `"high" \| "normal" \| "low"`    | Chapter 6, Chapter 8  |

## **14.4.2 `Backoff`**

| Field    | Type               | Meaning                                   | Reference Chapters    |
| -------- | ------------------ | ----------------------------------------- | --------------------- |
| `baseMs` | `number`           | Base delay (ms) for retry #1              | Chapter 6, Chapter 9  |
| `factor` | `number`           | Exponential factor applied per attempt    | Chapter 6, Chapter 9  |
| `jitter` | `[number, number]` | Adds randomized jitter within `[min,max]` | Chapter 6, Chapter 9  |

## **14.4.3 `QueueItem`**

| Field                 | Type                         | Meaning                                       | Reference Chapters    |
| --------------------- | ---------------------------- | --------------------------------------------- | --------------------- |
| `id`                  | `string`                     | Job identifier (generated if not provided)    | Chapter 5, Chapter 6  |
| `kind`                | `"http" \| "ws" \| "custom"` | Dispatch strategy selection                   | Chapter 5, Chapter 7  |
| `payload`             | `any`                        | Dispatcher-specific payload                   | Chapter 5, Chapter 7  |
| `meta.priority`       | `Priority`                   | Lane selection                                | Chapter 6, Chapter 8  |
| `meta.createdAt`      | `number`                     | Creation timestamp (ms epoch)                 | Chapter 6, Chapter 8  |
| `meta.expiresAt`      | `number?`                    | TTL expiration (ms epoch)                     | Chapter 6, Chapter 9  |
| `meta.attempts`       | `number`                     | Attempt counter (incremented before dispatch) | Chapter 6, Chapter 9  |
| `meta.maxAttempts`    | `number`                     | Drop threshold (poison)                       | Chapter 6, Chapter 9  |
| `meta.backoff`        | `Backoff`                    | Retry timing strategy                         | Chapter 6, Chapter 9  |
| `meta.idempotencyKey` | `string?`                    | Idempotency key used by dispatchers           | Chapter 6, Chapter 7  |
| `meta.dedupeKey`      | `string?`                    | Dedupe/merge key                              | Chapter 6, Chapter 7  |
| `meta.tags`           | `string[]?`                  | Freeform classification                       | Chapter 6, Chapter 7  |
| `meta.nextAt`         | `number?`                    | Next eligible run time (ms epoch)             | Chapter 6, Chapter 9  |
| `meta.bytes`          | `number?`                    | Payload size estimate (JSON length)           | Chapter 6, Chapter 8  |

---

# **14.5 Queue Event Names Index**

Queue events are emitted via the internal event emitter, bridged from the plugin bus lifecycle. 

| Event Name   | Payload Shape                                                 | Reference Chapters                |
| ------------ | ------------------------------------------------------------- | --------------------------------- |
| `"enqueue"`  | `QueueItem`                                                   | Chapter 5, Chapter 7, Chapter 13  |
| `"dispatch"` | `QueueItem`                                                   | Chapter 5, Chapter 7, Chapter 13  |
| `"ack"`      | `QueueItem`                                                   | Chapter 5, Chapter 7, Chapter 13  |
| `"progress"` | `{ size: number, inFlight: number }`                          | Chapter 5, Chapter 9              |
| `"retry"`    | `{ item: QueueItem, info: { retryAt: number, error?: any } }` | Chapter 5, Chapter 9              |
| `"drop"`     | `{ item: QueueItem, info: { reason: string, error?: any } }`  | Chapter 5, Chapter 9              |
| `"drain"`    | `void`                                                        | Chapter 5, Chapter 8              |
| `"error"`    | `{ err: any, item: QueueItem }`                               | Chapter 5, Chapter 9              |

---

# **14.6 Plugin Hook Names Index**

Plugins are installed via `queue.use(plugin)` and may implement any of the following hooks.

| Hook               | Called When                             | Arguments                                                 | Reference Chapters                |
| ------------------ | --------------------------------------- | --------------------------------------------------------- | --------------------------------- |
| `onItemEnqueue`    | After enqueue/merge/store               | `(item: QueueItem)`                                       | Chapter 7, Chapter 9, Chapter 13  |
| `onItemDispatch`   | When a job begins dispatch              | `(item: QueueItem)`                                       | Chapter 7, Chapter 9, Chapter 13  |
| `onItemAck`        | When dispatch succeeds                  | `(item: QueueItem, result?: any)`                         | Chapter 7, Chapter 9              |
| `onItemRetry`      | When dispatch fails and schedules retry | `(item: QueueItem, info: { retryAt:number, error?:any })` | Chapter 7, Chapter 9              |
| `onItemDrop`       | When job is dropped (ttl/attempts/caps) | `(item: QueueItem, info: { reason:string, error?:any })`  | Chapter 7, Chapter 9              |
| `onDrain`          | When queue becomes idle                 | `()`                                                      | Chapter 8, Chapter 9              |
| `onError`          | When a dispatch returns an error        | `(err: any, item: QueueItem)`                             | Chapter 9, Chapter 13             |
| `onCustomDispatch` | When `kind:"custom"` item dispatches    | `(item: QueueItem)` *(return `false` to veto)*            | Chapter 7, Chapter 13             |

## **14.6.1 Standard `onItemDrop` reasons**

| Reason       | Meaning                                          | Reference Chapters    |
| ------------ | ------------------------------------------------ | --------------------- |
| `"bytes"`    | Rejected due to `caps.maxBytes` pressure         | Chapter 6, Chapter 8  |
| `"capacity"` | Rejected/evicted due to `caps.maxItems` pressure | Chapter 6, Chapter 8  |
| `"ttl"`      | Dropped because `expiresAt` elapsed              | Chapter 6, Chapter 9  |
| `"attempts"` | Dropped because `attempts >= maxAttempts`        | Chapter 6, Chapter 9  |

---

# **14.7 Cross-Tab BroadcastChannel Message Index**

If `BroadcastChannel` is available, the queue opens:

* Channel name: `rnr:offlineq:${namespace}` 

| Message `type` | Direction              | Payload                                   | Meaning                                     | Reference Chapters     |
| -------------- | ---------------------- | ----------------------------------------- | ------------------------------------------- | ---------------------- |
| `"wake"`       | any tab → all tabs     | `{ type:"wake" }`                         | Prompts other tabs to call `requestDrain()` | Chapter 7, Chapter 11  |
| `"ping"`       | any tab → queue tab(s) | `{ type:"ping" }`                         | Queue replies with `"pong"` snapshot        | Chapter 13             |
| `"pong"`       | queue tab → sender     | `{ type:"pong", size, inflight, online }` | Best-effort diagnostics snapshot            | Chapter 13             |

---

# **14.8 Persistence Layer Index (Adapters & Storage Names)**

| Storage Mode     | Backing Store  | Namespace / Keying                               | Reference Chapters     |
| ---------------- | -------------- | ------------------------------------------------ | ---------------------- |
| `"memory"`       | `Map`          | Process-memory only                              | Chapter 6, Chapter 11  |
| `"localstorage"` | `localStorage` | Key: `rnr:offlineq:${namespace}`                 | Chapter 6, Chapter 11  |
| `"indexeddb"`    | `indexedDB`    | DB: `rnr_offlineq_${namespace}`, store: `"jobs"` | Chapter 6, Chapter 11  |

---

# **14.9 Scheduler Policy Sync Index (Cross-Module Integration)**

| Integration Point                               | What Syncs                                                      | Why it matters                                          | Reference Chapters                |
| ----------------------------------------------- | --------------------------------------------------------------- | ------------------------------------------------------- | --------------------------------- |
| `directives.js → getDirectiveSchedulerPolicy()` | Default `mode` + `sliceMs` (via `budgetMs`)                     | Keeps queue slicing consistent with directive rendering | Chapter 6, Chapter 8, Chapter 11  |
| `effect-shim.js → deferEffects()`               | Coalesces drain triggers into one effect wave                   | Prevents UI thrash when queue activity is heavy         | Chapter 3, Chapter 8              |
| `defer-dom.js → setDeferDomPolicy()`            | Mirrors scheduler policy into DOM deferral policy (best-effort) | Shared “budget feel” across DOM morph + queue drains    | Chapter 6, Chapter 8, Chapter 11  |

---

# **14.10 Quick “Where Do I Find…?” Index**

| You want to…                                              | Go to…                            |
| --------------------------------------------------------- | --------------------------------- |
| Add items, dedupe, merge, TTL, caps                       | Chapter 5 + Chapter 6 + Chapter 7 |
| Implement HTTP dispatcher patterns (idempotency, retries) | Chapter 7 + Chapter 9             |
| Implement WS dispatch + acks                              | Chapter 7 + Chapter 11            |
| Tune throughput (lanes, rate limit, slice policy)         | Chapter 6 + Chapter 8             |
| Debug stuck queues, failures, max-attempt drops           | Chapter 9                         |
| Understand persistence semantics & crash recovery         | Chapter 6 + Chapter 11            |
| See full event/hook payload shapes                        | Chapter 13                        |

---

Reply: **“Begin Chapter 15”** to continue.

# **RawNode Reactive — offline-queue.js Documentation**

## **CHAPTER 5 — Complete API Reference**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **5.1 Module Exports**

`offline-queue.js` exports **one public factory**:

* `createOfflineQueue(opts?)` → returns an **OfflineQueue instance** (a plain object API)

This is the **only ESM export** from this file. 

### **UMD / Global Bridge (when the module is evaluated in a browser)**

At the bottom of the file, a tiny wrapper attaches the export to a global namespace:

* `globalThis.RawNodeReactive.OfflineQueue.createOfflineQueue`

> Note
> This file is still written as ESM (it uses `import` / `export`), so you typically evaluate it as a module. The global bridge is an additional convenience once it *has* been evaluated. 

---

## **5.1.1 Export Table (Required)**

| Export               | Type       | Purpose                                                                     | Stable?     |
| -------------------- | ---------- | --------------------------------------------------------------------------- | ----------- |
| `createOfflineQueue` | `function` | Creates a persistent, priority-lane offline queue with cooperative draining | ✅ Confirmed |

---

# **5.2 `createOfflineQueue(opts?)`**

Creates and bootstraps an offline queue instance.

* Loads persisted jobs (if storage is persistent)
* Starts a cooperative drain loop (non-blocking)
* Exposes **signals** and an **event emitter**
* Supports HTTP / WS dispatch by default, plus a “custom” kind via hooks



---

## **5.2.1 Signature**

```ts
export function createOfflineQueue(opts?: OfflineQueueOptions): OfflineQueue
```

**Runtime environment**

* Designed for browsers (`/* eslint-env ... browser */`) but guards most browser-only globals.
* Persistence and cross-tab features are *capability-based* (enabled only when available). 

---

## **5.2.2 Parameters**

### **`opts`**

An options object. Any missing fields are filled via defaults.

> Tip
> `opts.mode` and `opts.sliceMs` default to the **shared directive scheduler policy** if available (`getDirectiveSchedulerPolicy()`), otherwise `"microtask"` / `7`. This is how the queue stays consistent with directive/binding scheduling across the framework. 

---

## **5.2.3 Options Reference (Required Tables)**

### **Top-Level Options**

| Option      | Type                                               |              Default | Meaning                                            | Notes                                                             |
| ----------- | -------------------------------------------------- | -------------------: | -------------------------------------------------- | ----------------------------------------------------------------- |
| `namespace` | `string`                                           |          `"default"` | Storage namespace and BroadcastChannel name suffix | Affects persistence keys + cross-tab channel.                     |
| `storage`   | `"memory" \| "localstorage" \| "indexeddb"`        |           `"memory"` | Persistence backend                                | Falls back to memory if the requested backend isn’t available.    |
| `mode`      | `"microtask" \| "raf" \| "idle"`                   | `DEFAULT_SCHED_MODE` | Cooperative scheduling mode                        | Default may come from directives policy.                          |
| `sliceMs`   | `number`                                           |   `DEFAULT_SLICE_MS` | Time slice window (approx)                         | Default may come from directives policy.                          |
| `lanes`     | `LaneConfig`                                       |        *(see below)* | Per-priority concurrency                           | Concurrency is enforced by **in-flight** counts.                  |
| `caps`      | `CapsConfig`                                       |        *(see below)* | Global capacity caps                               | Items/bytes caps may evict older lower-priority jobs.             |
| `rate`      | `RateConfig`                                       |        *(see below)* | Token bucket limiter                               | Global across all lanes.                                          |
| `http`      | `HttpConfig`                                       |        *(see below)* | HTTP dispatcher config                             | Default dispatcher uses `fetch`.                                  |
| `ws`        | `WsConfig`                                         |        *(see below)* | WS dispatcher config                               | Default dispatcher supports `emitALO`, `emitAck`, `emit`, `send`. |
| `merge`     | `((existing, next) => QueueItem \| false) \| null` |               `null` | Dedupe merge strategy                              | Only used when `meta.dedupeKey` collides.                         |
| `plugins`   | `Array<object>`                                    |                 `[]` | Initial plugins                                    | Lifecycle hooks, best-effort (never throws).                      |



---

### **`lanes` (Per-Priority Concurrency)**

**Default**

```js
{
  high:   { concurrency: 4 },
  normal: { concurrency: 2 },
  low:    { concurrency: 1 }
}
```

| Option                     | Type     | Default | Meaning                                          | Notes                                                                |
| -------------------------- | -------- | ------: | ------------------------------------------------ | -------------------------------------------------------------------- |
| `lanes.high.concurrency`   | `number` |     `4` | Max simultaneous in-flight jobs in `high` lane   | Coerced using bitwise `\| 0` internally; non-numeric can become `0`. |
| `lanes.normal.concurrency` | `number` |     `2` | Max simultaneous in-flight jobs in `normal` lane | Same coercion behavior.                                              |
| `lanes.low.concurrency`    | `number` |     `1` | Max simultaneous in-flight jobs in `low` lane    | Same coercion behavior.                                              |



---

### **`caps` (Global Queue Limits)**

**Default**

```js
{ maxItems: 1000, maxBytes: 8 * 1024 * 1024 }
```

| Option          | Type     |   Default | Meaning                               | Notes                                                                       |
| --------------- | -------- | --------: | ------------------------------------- | --------------------------------------------------------------------------- |
| `caps.maxItems` | `number` |    `1000` | Maximum queued items across all lanes | If exceeded, oldest items are evicted (low → normal → high) if possible.    |
| `caps.maxBytes` | `number` | `8388608` | Maximum queued payload bytes          | Byte size is computed via `JSON.stringify(payload).length` unless provided. |

> Warning
> Implementation detail: the internal `stats.bytesQueued` counter is **incremented** when items are loaded/enqueued, but is not decremented when items are removed. Since cap enforcement uses this counter, `maxBytes` behaves like a **running budget** rather than a perfect “current bytes” gauge. Plan accordingly (especially for long-lived sessions). 

---

### **`rate` (Token Bucket Rate Limiting)**

**Default**

```js
{ perSec: Infinity, burst: Infinity }
```

| Option        | Type     |    Default | Meaning                      | Notes                                       |
| ------------- | -------- | ---------: | ---------------------------- | ------------------------------------------- |
| `rate.perSec` | `number` | `Infinity` | Token refill rate per second | When not finite, rate limiting is disabled. |
| `rate.burst`  | `number` | `Infinity` | Maximum stored tokens        | Tokens start at `burst`.                    |

---

### **`http` (HTTP Dispatcher)**

**Default**

```js
{ dispatcher: null, idempotencyHeader: "Idempotency-Key" }
```

| Option                   | Type                                                  |             Default | Meaning                     | Notes                                                                            |
| ------------------------ | ----------------------------------------------------- | ------------------: | --------------------------- | -------------------------------------------------------------------------------- |
| `http.dispatcher`        | `((job, httpCfg) => Promise<DispatchResult>) \| null` |              `null` | Custom HTTP dispatcher      | Invoked as `dispatcher(job, cfg.http)` (2 args).                                 |
| `http.idempotencyHeader` | `string`                                              | `"Idempotency-Key"` | Header name for idempotency | Default dispatcher sets this header using `job.meta.idempotencyKey \|\| job.id`. |



---

### **`ws` (WebSocket Dispatcher)**

**Default**

```js
{
  dispatcher: null,
  ackTimeoutMs: 1500,
  maxRedeliveries: 3,
  jitter: [30, 120]
}
```

| Option               | Type                                                |     Default | Meaning                                               | Notes                                                                              |
| -------------------- | --------------------------------------------------- | ----------: | ----------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `ws.dispatcher`      | `((job, wsCfg) => Promise<DispatchResult>) \| null` |      `null` | Custom WS dispatcher                                  | Invoked as `dispatcher(job, cfg.ws)` (2 args).                                     |
| `ws.ackTimeoutMs`    | `number`                                            |      `1500` | Ack deadline used by built-in WS paths                | Used for `emitALO` and `emitAck`.                                                  |
| `ws.maxRedeliveries` | `number`                                            |         `3` | Reserved / caller-defined                             | Present in config defaults; not used by the built-in dispatcher logic.             |
| `ws.jitter`          | `[number, number]`                                  | `[30, 120]` | Reserved / caller-defined                             | Present in config defaults; not used by the built-in dispatcher logic.             |
| `ws.ackBridgeUrl`    | `string`                                            |    *(none)* | Optional bridge URL used by the native `ws.send` path | 🧪 Exists in code path but is not part of the JSDoc header; treat as experimental. |



---

## **5.2.4 Return Value**

Returns an **OfflineQueue instance** (plain object) containing:

* Queue operations: `enqueue`, `pause`, `resume`, `flush`, `clear`
* Events: `on`, `off`
* Plugins: `use`
* Signals: `signals.{size,inFlight,isFlushing,backoffUntil,lastError}`
* Runtime tuning: `setQueueScheduler`
* Introspection: `info`, `stats`
* Optional DOM integration helper: `withDomGate`



---

## **5.2.5 Side Effects**

Creating a queue performs side effects immediately:

1. **Bootstraps persisted jobs** via `store.all()` (async IIFE)
2. **Creates a BroadcastChannel** (best-effort) and subscribes to `"wake"` / `"ping"` messages
3. **Registers a browser `"online"` event listener** (if `addEventListener` exists)
4. **Schedules drain waves** (coalesced via `deferEffects`) when work exists



---

## **5.2.6 Example A — Minimal HTTP Queue**

```js
import { createOfflineQueue } from "./offline-queue.js";

const q = createOfflineQueue({
  storage: "memory",
  http: {
    // optional: custom dispatcher
    dispatcher: null,
    idempotencyHeader: "Idempotency-Key",
  }
});

// enqueue an HTTP job
await q.enqueue({
  kind: "http",
  payload: {
    url: "/api/metrics",
    method: "POST",
    body: { event: "page_view" },
    headers: { "content-type": "application/json" },
  },
  meta: {
    priority: "normal",
    dedupeKey: "metrics:page_view", // optional
  }
});

// Observe queue progress
q.on("progress", ({ size, inFlight }) => {
  console.log("queued:", size, "inFlight:", inFlight);
});
```

What you should expect:

* `enqueue()` returns a job id string (or an existing id if deduped).
* The queue will attempt to dispatch while online.
* If dispatch fails, the job will be retried with backoff until `maxAttempts`.



---

## **5.2.7 Example B — Persistent Queue (IndexedDB if available)**

```js
import { createOfflineQueue } from "./offline-queue.js";

const q = createOfflineQueue({
  namespace: "app",
  storage: "indexeddb", // falls back to memory if indexedDB is unavailable
});

q.on("enqueue", (job) => console.log("enqueued:", job.id));
q.on("ack", (job) => console.log("acked:", job.id));
q.on("drop", ({ item, info }) => console.warn("dropped:", item.id, info));
```

What you should expect on reload:

* The queue bootstraps jobs from storage automatically.
* `signals.size()` may start at `0` and then update after bootstrap completes.



---

# **5.3 OfflineQueue Instance — API Table (Required)**

| Member              | Type                           | Purpose                                      | Stable?                               |
| ------------------- | ------------------------------ | -------------------------------------------- | ------------------------------------- |
| `enqueue`           | `(item) => Promise<string>`    | Add a job (dedupe/merge/caps + persistence)  | ✅ Confirmed                           |
| `pause`             | `() => void`                   | Pause dispatching                            | ✅ Confirmed                           |
| `resume`            | `() => void`                   | Resume dispatching and request drain         | ✅ Confirmed                           |
| `flush`             | `(opts?) => Promise<void>`     | Run a drain wave                             | ✅ Confirmed (behavior is slice-based) |
| `clear`             | `({filter}?) => Promise<void>` | Remove queued (not in-flight) items          | ✅ Confirmed                           |
| `on`                | `(name, fn) => OfflineQueue`   | Subscribe to queue events                    | ✅ Confirmed                           |
| `off`               | `(name, fn) => OfflineQueue`   | Unsubscribe from queue events                | ✅ Confirmed                           |
| `use`               | `(plugin) => () => void`       | Register a plugin hook object                | ✅ Confirmed                           |
| `signals`           | `object`                       | Reactive gauges: size, inFlight, etc.        | ✅ Confirmed                           |
| `setQueueScheduler` | `({mode, sliceMs}?) => void`   | Update cooperative scheduler policy          | ✅ Confirmed                           |
| `info`              | `() => object`                 | Snapshot: online, lanes, inFlight, scheduler | ✅ Confirmed                           |
| `stats`             | `() => object`                 | Snapshot: counters and averages              | ✅ Confirmed                           |
| `withDomGate`       | `(fn) => Promise<any>`         | Optional Live DOM “gate” wrapper             | ⚠️ Needs verification (see §5.8.3)    |



---

# **5.4 Queue Operations**

---

## **5.4.1 `enqueue(item)`**

Adds an item to the queue (and persists it immediately).

### **Signature**

```ts
enqueue(item: Partial<QueueItem>): Promise<string>
```

### **Parameters**

| Param  | Type     | Required | Meaning                                               |
| ------ | -------- | -------- | ----------------------------------------------------- |
| `item` | `object` | ✅        | Must include `kind` (`"http"`, `"ws"`, or `"custom"`) |

If `item` is missing or `item.kind` is missing, `enqueue()` returns an empty string.

### **Return value**

A `string` job id:

* `""` (empty string) → rejected (invalid input or cap rejection)
* `"abc-123"` → new job id
* `"existing-id"` → dedupe hit (existing job retained)



### **Side effects**

`enqueue()` may:

* Enforce caps (evict lower-priority jobs, or reject this item)
* Apply dedupe and optional merge
* Persist to the chosen storage adapter
* Update signals (`size`)
* Notify plugins: `onItemEnqueue`
* Broadcast `"wake"` to other tabs (best-effort)
* Schedule a drain wave



### **Important behavior: dedupe + merge**

If `item.meta.dedupeKey` is set:

* If no existing job has that key → new job is enqueued and `dedupeKey → id` mapping is stored.
* If an existing job has that key:

  * If `opts.merge` is **not** provided → **new job is ignored**, existing id returned.
  * If `opts.merge(existing, next)` is provided:

    * If it returns `false` → **new job is ignored**, existing id returned.
    * If it returns a `QueueItem` → the existing lane entry is replaced and storage updated.

> Warning
> If you implement `merge()`, ensure the returned job keeps the **same `id`** as the existing job. The queue updates storage under the existing id. Returning a different id will desynchronize in-memory lanes vs persistence. 

---

### **Example A — Dedupe “first wins” (no merge)**

```js
import { createOfflineQueue } from "./offline-queue.js";

const q = createOfflineQueue();

const id1 = await q.enqueue({
  kind: "http",
  payload: { url: "/api/tick", method: "POST", body: { n: 1 } },
  meta: { dedupeKey: "tick" }
});

const id2 = await q.enqueue({
  kind: "http",
  payload: { url: "/api/tick", method: "POST", body: { n: 2 } },
  meta: { dedupeKey: "tick" }
});

console.log(id1 === id2); // true (duplicate ignored, existing id returned)
```

---

### **Example B — Dedupe + merge (coalesce payload)**

```js
import { createOfflineQueue } from "./offline-queue.js";

const q = createOfflineQueue({
  merge(existing, next) {
    // keep existing id
    return {
      ...existing,
      payload: {
        ...existing.payload,
        // merge bodies (example strategy)
        body: { ...existing.payload?.body, ...next.payload?.body },
      },
      meta: {
        ...existing.meta,
        // optional: update bytes (if you rely on it)
        bytes: existing.meta.bytes,
      }
    };
  }
});

await q.enqueue({
  kind: "http",
  payload: { url: "/api/profile", method: "PATCH", body: { name: "A" } },
  meta: { dedupeKey: "profile:update" }
});

await q.enqueue({
  kind: "http",
  payload: { url: "/api/profile", method: "PATCH", body: { city: "Denver" } },
  meta: { dedupeKey: "profile:update" }
});

// Only one job exists; it now contains merged body fields.
```

> Note
> Because the queue sorts lane order by `meta.createdAt`, merging does not automatically “bump” the job unless you also change `meta.createdAt` (not recommended unless you understand fairness implications). 

---

## **5.4.2 `pause()`**

Stops new dispatch attempts (queue items remain queued).

### **Signature**

```ts
pause(): void
```

### **Behavior**

* Sets internal `paused` flag.
* Drain waves will early-stop (no dispatching).



---

## **5.4.3 `resume()`**

Resumes dispatching and requests a drain wave.

### **Signature**

```ts
resume(): void
```

### **Behavior**

* Clears `paused` flag
* Calls `requestDrain()` to continue work



---

## **5.4.4 `flush(opts?)`**

Runs a drain wave.

### **Signature**

```ts
flush(opts?: { untilIdle?: boolean }): Promise<void>
```

### **Behavior (code-truth)**

* Calls `scheduler.loop(stepSlice)` and returns.
* The `untilIdle` loop is present, but `scheduler.loop()` does not return a boolean, so `flush()` effectively performs a **single scheduled drain wave**.

> Tip
> Treat `flush()` as “kick the queue” rather than “await until everything is delivered”. Use the `"drain"` event and/or `signals.size()` + `signals.inFlight()` for completion semantics. 

---

## **5.4.5 `clear({ filter }?)`**

Deletes queued (not in-flight) items.

### **Signature**

```ts
clear(opts?: { filter?: (job: QueueItem) => boolean }): Promise<void>
```

### **Semantics**

* If no `filter` is provided → clears **all queued items**.
* If `filter(job) === true` → that item is removed.
* If `filter(job) !== true` → that item is kept.

> Note
> In-flight items are not canceled by `clear()`. They’ll complete (ack/retry/drop) normally. 

### **Example — Clear only a tag group**

```js
await q.clear({
  filter(job) {
    return Array.isArray(job.meta?.tags) && job.meta.tags.includes("analytics");
  }
});
```

---

# **5.5 Events API**

The queue includes a tiny event emitter:

* `on(name, fn)` adds a handler
* `off(name, fn)` removes a handler

Handlers are stored per event name in a `Set`.



---

## **5.5.1 `on(name, fn)`**

### **Signature**

```ts
on(
  name: "enqueue" | "dispatch" | "ack" | "progress" | "retry" | "drop" | "drain" | "error",
  fn: (payload: any) => void
): OfflineQueue
```

### **Return value**

Returns `api` for chaining:

```js
q.on("drain", () => console.log("done"))
 .on("error", ({ err }) => console.error(err));
```

---

## **5.5.2 `off(name, fn)`**

### **Signature**

```ts
off(name: string, fn: Function): OfflineQueue
```

---

## **5.5.3 Event Names + Payload Shapes**

| Event        | Payload                                                                                            | When it fires                                                      |
| ------------ | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `"enqueue"`  | `QueueItem`                                                                                        | After enqueue (including merge-replacement enqueue hook)           |
| `"dispatch"` | `QueueItem`                                                                                        | Right before dispatch begins                                       |
| `"ack"`      | `QueueItem`                                                                                        | When an item is acknowledged as successful                         |
| `"progress"` | `{ size: number, inFlight: number }`                                                               | After `"ack"` (a convenience progress emission)                    |
| `"retry"`    | `{ item: QueueItem, info: { retryAt: number, error?: any } }`                                      | When a job is scheduled for retry                                  |
| `"drop"`     | `{ item: QueueItem, info: { reason: "ttl" \| "attempts" \| "capacity" \| "bytes", error?: any } }` | When a job is dropped/evicted/poisoned                             |
| `"drain"`    | `undefined`                                                                                        | When queue becomes idle (`size===0` and `inFlight===0`)            |
| `"error"`    | `{ err: any, item: QueueItem }`                                                                    | When a dispatch attempt errors (`res.ok===false` with `res.error`) |



### **Example — Show UI badge using signals + events**

```js
const badge = document.querySelector("#offlineCount");

q.on("enqueue", () => {
  badge.textContent = String(q.signals.size());
});

q.on("ack", () => {
  badge.textContent = String(q.signals.size());
});

q.on("drop", ({ info }) => {
  console.warn("offline queue dropped item:", info.reason);
});
```

---

# **5.6 Plugins / Hooks**

Plugins are plain objects. The queue calls hook methods by name and **never throws** from plugin code (errors are swallowed).

You can install plugins in two ways:

1. Pass `opts.plugins: [...]` at creation time
2. Call `queue.use(plugin)` at runtime



---

## **5.6.1 `use(plugin)`**

### **Signature**

```ts
use(plugin: object): () => void
```

### **Return value**

An **uninstaller function** that removes the plugin.

```js
const uninstall = q.use({
  onItemEnqueue(job) {
    console.log("queued:", job.id);
  }
});

// later:
uninstall();
```

---

## **5.6.2 Hook Table (Recommended Reference)**

| Hook               | Signature                                                                 | Purpose                                         | Veto?                                                                 |
| ------------------ | ------------------------------------------------------------------------- | ----------------------------------------------- | --------------------------------------------------------------------- |
| `onItemEnqueue`    | `(job: QueueItem) => void \| false`                                       | Called after enqueue                            | Return value is ignored by enqueue path.                              |
| `onItemDispatch`   | `(job: QueueItem) => void \| false`                                       | Called before dispatch begins                   | Return value is ignored by dispatch path.                             |
| `onItemAck`        | `(job: QueueItem, res: DispatchResult) => void \| false`                  | Called on success/ack                           | Return value ignored.                                                 |
| `onItemRetry`      | `(job: QueueItem, info: { retryAt:number, error?:any }) => void \| false` | Called when scheduling retry                    | Return value ignored.                                                 |
| `onItemDrop`       | `(job: QueueItem, info: { reason:string, error?:any }) => void \| false`  | Called when dropping/evicting/poisoning         | Return value ignored.                                                 |
| `onDrain`          | `() => void \| false`                                                     | Called when queue fully drains                  | Return value ignored.                                                 |
| `onError`          | `(err:any, job:QueueItem) => void \| false`                               | Called when dispatch returns `{ok:false,error}` | Return value ignored.                                                 |
| `onCustomDispatch` | `(job: QueueItem) => void \| false`                                       | Called for `kind:"custom"`                      | ✅ Returning `false` causes dispatch failure (`custom_dispatch_veto`). |



> Warning
> The “custom dispatch” path is **veto-only**: the queue does not await a plugin promise or accept a plugin-provided `{ok,acked}` result. If no plugin vetoes, the queue treats the custom job as immediately successful. Use this for side effects that don’t require acknowledgment, or provide `"http"` / `"ws"` kinds with real dispatchers. 

---

## **5.6.3 Plugin Example A — Metrics + Timing**

```js
q.use({
  onItemDispatch(job) {
    job.__t0 = Date.now();
  },
  onItemAck(job) {
    const ms = Date.now() - (job.__t0 || Date.now());
    console.log("[offlineq] ack", job.id, "in", ms, "ms");
  },
  onItemRetry(job, { retryAt, error }) {
    console.warn("[offlineq] retry", job.id, "at", new Date(retryAt).toISOString(), "error:", error);
  }
});
```

---

## **5.6.4 Plugin Example B — Custom Kind Veto Gate**

```js
q.use({
  onCustomDispatch(job) {
    // Only allow custom jobs when a feature flag is enabled
    const enabled = Boolean(window.__FEATURE_CUSTOM_JOBS__);
    if (!enabled) return false; // causes "custom_dispatch_veto" failure → backoff → retry
  }
});

await q.enqueue({
  kind: "custom",
  payload: { anything: true },
  meta: { maxAttempts: 2 }
});
```

---

# **5.7 Signals**

The queue exposes **bindable signals** powered by `effect-shim.js`.

In RawNode Reactive, a signal is a function:

* `sig()` reads
* `sig.set(next)` writes



---

## **5.7.1 `signals` Shape**

```ts
signals: {
  size: Signal<number>,
  inFlight: Signal<number>,
  isFlushing: Signal<boolean>,
  backoffUntil: Signal<number>,
  lastError: Signal<any>
}
```



---

## **5.7.2 Signal Reference Table**

| Signal                 | Type      | Meaning                                             | Update triggers                                             |
| ---------------------- | --------- | --------------------------------------------------- | ----------------------------------------------------------- |
| `signals.size`         | `number`  | Total queued items across all lanes                 | enqueue / drop / ack / bootstrap / clear                    |
| `signals.inFlight`     | `number`  | Current in-flight dispatch count                    | increments on dispatch start; decrements on completion      |
| `signals.isFlushing`   | `boolean` | Whether the drain loop is actively processing       | set `true` during drain slices; set `false` when fully idle |
| `signals.backoffUntil` | `number`  | Minimum `meta.nextAt` among queued items (epoch ms) | recalculated during drain slices                            |
| `signals.lastError`    | `any`     | Last dispatch error summary                         | set on dispatch failure with an `error` value               |



> Note
> These signals are **writable** (they’re real signals), but you should treat them as **read-only** gauges. Manually setting them will desynchronize the queue’s internal state from its instrumentation. 

---

## **5.7.3 Example — Subscribe to signals**

If you want reactive subscriptions, use `subscribe()` from `effect-shim.js`:

```js
import { subscribe } from "./effect-shim.js";

subscribe(q.signals.size, (n) => {
  console.log("queue size changed:", n);
});
```



---

# **5.8 Runtime Configuration & Introspection**

---

## **5.8.1 `setQueueScheduler({ mode, sliceMs }?)`**

Updates the cooperative scheduler policy used for drain waves.

### **Signature**

```ts
setQueueScheduler(opts?: { mode?: "microtask" | "raf" | "idle", sliceMs?: number }): void
```

### **Behavior**

* Validates `mode` to `"microtask" | "raf" | "idle"`
* Coerces `sliceMs` to an integer (`| 0`) if provided and `> 0`
* Best-effort syncs defer-dom policy if that module is available



### **Example — Prefer idle slices**

```js
q.setQueueScheduler({ mode: "idle", sliceMs: 10 });
```

---

## **5.8.2 `info()`**

Returns a snapshot describing current state.

### **Signature**

```ts
info(): {
  online: boolean,
  storage: string,
  lanes: { high:number, normal:number, low:number },
  inFlight: number,
  scheduler: { mode: string, sliceMs: number }
}
```

### **Example**

```js
console.log(q.info());
```



---

## **5.8.3 `stats()`**

Returns a snapshot of internal counters.

### **Signature**

```ts
stats(): {
  queuedTotal: number,
  dropped: { ttl:number, attempts:number, capacity:number, bytes:number },
  retries: number,
  bytesQueued: number,
  bytesAcked: number,
  ackLatencyAvgMs: number
}
```

> Note
> These are counters/gauges for instrumentation. Some (like `bytesQueued`) behave like running totals per the current implementation (see caps warning in §5.2.3). 

---

## **5.8.4 `withDomGate(fn)`**

### **Signature**

```ts
withDomGate<T>(fn: () => (T | Promise<T>)): Promise<T>
```

### **Intended purpose (as commented in code)**

“Wrap a function in deferDOM’s pause/resume” for safe DOM work around Live observers. 

### **⚠️ Needs verification (important)**

`offline-queue.js` calls:

* `deferDomMod.deferMorph(fn)` when `deferMorph` exists. 

But the provided `defer-dom.js` defines `deferMorph(root, toNodeOrHtml, opts)` (expects a DOM root and content), not a function-only wrapper. 

**Practical implication (based on these sources):**

* If `defer-dom.js` loads successfully, calling `withDomGate(() => ...)` may throw due to signature mismatch.

> Recommendation
> Until this is aligned, treat `withDomGate` as **experimental** and test it in your environment. If you need a safe wrapper today, call `deferDOM(root, fn)` directly from `defer-dom.js`. 

---

# **5.9 Dispatchers Contract**

Dispatchers are responsible for delivering jobs and reporting success/failure back to the queue.

---

## **5.9.1 `DispatchResult` shape (what the queue expects)**

The queue treats a result as successful when:

* `res.ok === true` **and**
* `res.acked !== false`

Everything else is treated as a failure and may be retried until `maxAttempts`. 

A practical “contract”:

```ts
type DispatchResult =
  | { ok: true;  acked?: true }                 // success
  | { ok: true;  acked: false; error?: any }    // treated as failure (explicitly unacked)
  | { ok: false; error?: any };                 // failure
```

> Tip
> If your dispatcher wants to force a retry, return `{ ok:false, error:any }` (or throw; thrown errors are caught and converted into a failure result by the queue). 

---

## **5.9.2 Default HTTP dispatcher payload**

When `job.kind === "http"`, the default dispatcher reads:

* `job.payload.url` (or `job.payload.href`)
* `job.payload.method` (default `"POST"`)
* `job.payload.headers`
* `job.payload.body` (string or JSON-serialized object)
* `job.payload.credentials` (default `"same-origin"`)

It also sets the idempotency header:

* `headers[cfg.http.idempotencyHeader] = job.meta.idempotencyKey || job.id`



### **HTTP status handling**

* `2xx` → success
* `409` or `412` → treated as success (idempotent replay)
* `429` or `>= 500` → failure (`http_429`, `http_500`, etc.)
* other non-2xx → failure (`http_400`, `http_404`, etc.)

---

## **5.9.3 Default WS dispatcher payload**

When `job.kind === "ws"`, the default dispatcher tries:

* `const ws = payload.ws || globalThis.__rawnodeWS || null`
* `event = payload.event || payload.name || payload.topic`
* `data = payload.data`

Dispatch preference order:

1. `ws.emitALO(event, data, { topic:event, deadlineMs: ackTimeoutMs })` → success
2. `ws.emitAck(event, data, ackTimeoutMs)` → ok iff resolved truthy
3. `ws.emit(event, data)` → fire-and-forget success
4. `ws.send(JSON.stringify({ t:"e", n:event, d:data, id }))` → fire-and-forget success

   * optional `wsCfg.ackBridgeUrl` POST bridge



---

## **5.9.4 Example — Custom HTTP dispatcher**

```js
const q = createOfflineQueue({
  http: {
    idempotencyHeader: "Idempotency-Key",
    async dispatcher(job, httpCfg) {
      const { url, method = "POST", body } = job.payload || {};
      if (!url) return { ok: false, error: "no_url" };

      // You can still honor the configured idempotency header:
      const headers = {
        "content-type": "application/json",
        [httpCfg.idempotencyHeader]: String(job.meta.idempotencyKey || job.id),
      };

      const res = await fetch(url, {
        method,
        headers,
        body: JSON.stringify(body ?? {}),
      });

      if (res.ok) return { ok: true, acked: true };
      return { ok: false, error: `http_${res.status}` };
    }
  }
});
```

---

# **5.10 Data Shapes (Reference Appendix for This Chapter)**

These types are defined as JSDoc typedefs and are the canonical shape used by the queue.



---

## **5.10.1 `ScheduleMode`**

```ts
type ScheduleMode = "microtask" | "raf" | "idle";
```

---

## **5.10.2 `Priority`**

```ts
type Priority = "high" | "normal" | "low";
```

---

## **5.10.3 `Backoff`**

```ts
type Backoff = {
  baseMs: number,
  factor: number,
  jitter: [number, number]
}
```

Default per job (if not provided):

```js
{ baseMs: 500, factor: 2, jitter: [50, 200] }
```

---

## **5.10.4 `QueueItem`**

```ts
type QueueItem = {
  id: string,
  kind: "ws" | "http" | "custom",
  payload: any,
  meta: {
    priority: Priority,
    createdAt: number,

    // TTL (epoch ms); falsy/0 disables expiry
    expiresAt?: number,

    // attempts are incremented before dispatch
    attempts: number,
    maxAttempts: number,

    backoff: Backoff,

    // idempotency and dedupe
    idempotencyKey?: string,
    dedupeKey?: string | null,

    // optional tags for filtering/ops
    tags?: string[],

    // retry scheduling (epoch ms); falsy/0 means “runnable now”
    nextAt?: number,

    // estimated payload size
    bytes?: number
  }
}
```

> Tip
> You can precompute `meta.bytes` yourself if your payload isn’t JSON-stringifiable (or if you want a custom accounting strategy). Otherwise the queue estimates bytes using `JSON.stringify(payload).length`. 

---

# **5.11 Chapter Summary**

In this chapter you now have the full “surface area” contract for `offline-queue.js`:

* The only module export is `createOfflineQueue(opts?)`.
* The queue instance is a plain-object API (no classes), with:

  * `enqueue/pause/resume/flush/clear`
  * `on/off` events
  * `use()` plugin hooks
  * bindable `signals`
  * `setQueueScheduler`, `info()`, `stats()`
* Dispatchers must return a `{ ok, acked, error }`-shaped result.
* Default HTTP and WS payload conventions are defined and ready to use.



---

Reply: **“Begin Chapter 6”** to continue.

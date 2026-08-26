# **RawNode Reactive — Offline Queue (`offline-queue.js`) Documentation**

## **CHAPTER 9 — Debugging & Troubleshooting**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Debugging Philosophy (What the Module Optimizes For)**

RawNode Reactive’s Offline Queue is designed to be **hard to break** in production:

* Most plugin hooks are executed in **`try/catch` and never throw**, so queue work continues even if instrumentation is buggy. ✅ Confirmed
* Event listeners registered via `.on()` are also invoked inside **`try/catch`**, so one bad listener won’t crash the queue loop. ✅ Confirmed
* Dispatch errors are surfaced via:

  * a **signal** (`signals.lastError`)
  * an **event** (`"error"`)
  * a **plugin hook** (`onError`) ✅ Confirmed

> **Warning**
> Because both plugins and events swallow exceptions by design, “nothing happened” is often a *diagnostics* issue, not a queue issue.
>
> In practice: **attach logging hooks first**, then reproduce.

---

# **2. Your Observability Toolkit (Signals, Events, Hooks, Snapshots)**

This module intentionally provides multiple debugging surfaces. Use the one that matches your workflow.

## **2.1 Signals (Reactive, bindable) — best for UI + dashboards**

The queue exposes a `signals` object:

* `signals.size()` → total queued count (not including in-flight)
* `signals.inFlight()` → number currently dispatched, awaiting result
* `signals.isFlushing()` → whether the drain loop is active
* `signals.backoffUntil()` → earliest scheduled `nextAt` among queued items (ms epoch)
* `signals.lastError()` → last failure summary (or `null`) ✅ Confirmed

> **Note**
> Signals are *functions* (call to read). They also have `.set(...)` internally (from `effect-shim.js`), but **treat them as read-only** from app code. ✅ Confirmed

### Minimal signal watcher (recommended)

```js
import { createOfflineQueue } from "./offline-queue.js";
import { subscribe } from "./effect-shim.js";

const queue = createOfflineQueue();

subscribe(queue.signals.size, (n) => {
  console.log("[offlineq] size =", n);
});

subscribe(queue.signals.lastError, (e) => {
  if (e) console.warn("[offlineq] lastError =", e);
});
```

✅ Confirmed (`signals` exposed; `subscribe` exists)

---

## **2.2 Events (`queue.on(...)`) — best for timeline debugging**

The queue emits these developer-facing events:

| Event      | When it fires                                | Payload shape                        |
| ---------- | -------------------------------------------- | ------------------------------------ |
| `enqueue`  | item enqueued (or merged replacement)        | `QueueItem`                          |
| `dispatch` | item removed from lane and dispatched        | `QueueItem`                          |
| `ack`      | item acknowledged / completed successfully   | `QueueItem`                          |
| `progress` | emitted after each `ack`                     | `{ size, inFlight }`                 |
| `retry`    | dispatch failed but will retry               | `{ item, info: { retryAt, error } }` |
| `drop`     | item dropped (ttl/capacity/bytes/attempts)   | `{ item, info }`                     |
| `drain`    | queue becomes idle (no queued + no inflight) | `undefined`                          |
| `error`    | dispatch failed (error surfaced)             | `{ err, item }`                      |

✅ Confirmed

### Minimal event logger (copy/paste)

```js
import { createOfflineQueue } from "./offline-queue.js";

const queue = createOfflineQueue();

const log = (name) => (payload) => console.log(`[offlineq:${name}]`, payload);

queue
  .on("enqueue", log("enqueue"))
  .on("dispatch", log("dispatch"))
  .on("ack", log("ack"))
  .on("retry", log("retry"))
  .on("drop", log("drop"))
  .on("error", log("error"))
  .on("drain", () => console.log("[offlineq:drain] idle"));
```

✅ Confirmed (`on()` returns `api` enabling chaining)

---

## **2.3 Plugins (`queue.use(...)`) — best for structured instrumentation & control**

Plugins are objects with hook methods. Hooks are called safely and **may return `false` to veto** (for specific hooks like custom dispatch). ✅ Confirmed

Common hooks you can rely on:

* `onItemEnqueue(item)`
* `onItemDispatch(item)`
* `onItemAck(item, res)`
* `onItemRetry(item, { retryAt, error })`
* `onItemDrop(item, { reason, ... })`
* `onDrain()`
* `onError(err, item)`
* `onCustomDispatch(item)` (only for `kind === "custom"`) ✅ Confirmed

### A structured plugin (timestamps + reasons)

```js
import { createOfflineQueue } from "./offline-queue.js";

const queue = createOfflineQueue();

queue.use({
  onItemDispatch(item) {
    console.debug("[dispatch]", item.id, item.kind, item.meta.priority);
  },
  onItemRetry(item, info) {
    console.warn("[retry]", item.id, "at", new Date(info.retryAt).toISOString(), "err=", info.error);
  },
  onItemDrop(item, info) {
    console.error("[drop]", item.id, "reason=", info.reason, info.error || "");
  },
  onError(err, item) {
    console.error("[error]", item.id, String(err));
  },
});
```

---

## **2.4 Snapshots (`queue.info()` and `queue.stats()`) — best for quick “what’s going on?”**

### `queue.info()` includes:

* `online` (derived from `navigator.onLine` when available)
* `storage` mode
* lane counts `{ high, normal, low }`
* `inFlight` count
* scheduler policy `{ mode, sliceMs }` ✅ Confirmed

### `queue.stats()` includes counters like:

* `queuedTotal`, `retries`, `bytesQueued`, `bytesAcked`
* `dropped` breakdown (`ttl`, `attempts`, `capacity`, `bytes`)
* `ackLatencyAvgMs` ✅ Confirmed

```js
console.log("info:", queue.info());
console.log("stats:", queue.stats());
```

✅ Confirmed

---

# **3. Quick Triage Checklist (90 Seconds to a Diagnosis)**

When “the queue isn’t doing anything”, run this checklist in order:

1. **Is it paused?**

   * If you called `queue.pause()`, dispatch returns `{ ok:false, error:"paused" }`. ✅ Confirmed

2. **Is the browser offline?**

   * Dispatch returns `{ ok:false, error:"offline" }` when `navigator.onLine` says offline. ✅ Confirmed
   * The queue listens for the `"online"` event and automatically re-drains. ✅ Confirmed

3. **Is it rate-limited?**

   * If token bucket has no tokens, dispatch is skipped for this slice. ✅ Confirmed
   * Tokens are refilled over time based on `rate.perSec` and capped by `rate.burst`. ✅ Confirmed

4. **Are jobs in backoff?**

   * Items with `meta.nextAt` in the future are not runnable. ✅ Confirmed
   * The earliest pending backoff is exposed as `signals.backoffUntil()`. ✅ Confirmed

5. **Are jobs getting dropped?**

   * Drops happen due to `ttl`, `capacity`, `bytes`, or `attempts`. ✅ Confirmed

6. **Are you accidentally deduping?**

   * If you enqueue with the same `dedupeKey`, new items may be ignored or merged. ✅ Confirmed

---

# **4. Troubleshooting Matrix (Symptom → Cause → Fix)**

| Symptom                                                      | Most likely cause                                                                   | How to confirm                                                                         | Fix                                                                               |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `enqueue()` returns `""`                                     | Item invalid (`!kind`) or rejected due to caps (bytes/capacity)                     | Add `console.log(await enqueue(...))`; listen for `drop` event                         | Set `kind`, or raise `caps.maxItems/maxBytes`, or reduce payload size ✅           |
| Queue size increases, but nothing dispatches                 | Offline or paused                                                                   | `queue.info().online === false` or listen for `error` payload `"offline"` / `"paused"` | Call `resume()`, restore network; queue auto re-drains on `"online"` ✅            |
| Dispatch happens but keeps retrying                          | Dispatcher failing (HTTP status 429/5xx, fetch errors, WS missing, etc.)            | Listen for `retry` event and `signals.lastError()`                                     | Provide custom dispatcher, or fix endpoint; increase `maxAttempts` if needed ✅    |
| Items disappear “randomly”                                   | TTL expiration or caps eviction                                                     | Listen for `drop` and inspect `info.reason` (`ttl/capacity/bytes/attempts`)            | Increase TTL, caps; reduce payload bytes; or lower enqueue volume ✅               |
| `flush({ untilIdle:true })` returns but queue still has work | `flush()` performs a single scheduler loop; `untilIdle` currently doesn’t extend it | Compare `queue.signals.size()` before/after; wait for `"drain"`                        | For “wait until done”, await a `"drain"` Promise (pattern below) ✅                |
| `drop.reason === "attempts"`                                 | Hit `meta.maxAttempts` (poison drop)                                                | Check `item.meta.attempts` and `maxAttempts`                                           | Increase `maxAttempts`, fix dispatcher failure, or route to dead-letter storage ✅ |
| Queue seems “stuck” with size > 0                            | All jobs are backoff-scheduled (`nextAt`) or rate-limited                           | Check `signals.backoffUntil()` and `queue.stats().retries`                             | Reduce backoff, raise rate limits, or manually wait until `backoffUntil` ✅        |
| Your debug plugin “does nothing”                             | Plugin exceptions are swallowed                                                     | Temporarily add `console.log` at top of each hook                                      | Wrap plugin logic with explicit logging; don’t rely on exceptions surfacing ✅     |

---

# **5. Proven Debug Patterns (Copy/Paste Utilities)**

## **5.1 Await “queue drained” deterministically**

Because the drain loop is cooperative and `flush()` is intentionally opportunistic, the clean “I need to wait” approach is: **await a `"drain"` event**. ✅ Confirmed (`drain` event exists)

```js
function waitForDrain(queue) {
  return new Promise((resolve) => {
    const done = () => {
      queue.off("drain", done);
      resolve();
    };
    queue.on("drain", done);
  });
}

// usage:
await waitForDrain(queue);
console.log("Queue idle!");
```

✅ Confirmed (`off()` exists)

> **Tip**
> If you need “drain after *this specific enqueue*”, pair the above with a correlation tag in `payload` or `meta.tags`, and check it in `ack/retry/drop` handlers.

---

## **5.2 Print a high-signal “dispatch timeline” (with deltas)**

```js
const t0 = performance.now();

queue
  .on("enqueue", (j) => console.log("+", ms(), j.id, j.kind))
  .on("dispatch", (j) => console.log(">", ms(), j.id, "attempt", j.meta.attempts))
  .on("ack", (j) => console.log("✓", ms(), j.id))
  .on("retry", ({ item, info }) => console.log("↻", ms(), item.id, "retryAt", info.retryAt))
  .on("drop", ({ item, info }) => console.log("✗", ms(), item.id, info.reason))
  .on("error", ({ err, item }) => console.log("!", ms(), item.id, String(err)));

function ms() {
  return Math.round(performance.now() - t0) + "ms";
}
```

✅ Confirmed (payload shapes, event names)

---

## **5.3 Show why an item is not runnable: backoff + TTL**

The queue won’t dispatch items when:

* `Date.now() < meta.nextAt` (backoff)
* `Date.now() > meta.expiresAt` (TTL) ✅ Confirmed

Pattern: record backoff/expiry information at enqueue time.

```js
const id = await queue.enqueue({
  kind: "http",
  payload: { url: "/api/ping", method: "POST", body: { x: 1 } },
  meta: {
    nextAt: Date.now() + 10_000,   // force backoff
    expiresAt: Date.now() + 60_000 // 1 min TTL
  }
});

console.log("enqueued id=", id, "backoffUntil=", queue.signals.backoffUntil());
```

✅ Confirmed (fields + `backoffUntil`)

---

## **5.4 Debug drop reasons with a single handler**

Drop reasons you’ll see:

* `ttl`
* `capacity`
* `bytes`
* `attempts` ✅ Confirmed

```js
queue.on("drop", ({ item, info }) => {
  console.warn("[drop]", info.reason, {
    id: item.id,
    kind: item.kind,
    attempts: item.meta.attempts,
    maxAttempts: item.meta.maxAttempts,
    bytes: item.meta.bytes,
    expiresAt: item.meta.expiresAt,
    error: info.error ? String(info.error) : null
  });
});
```

---

# **6. Persistence Debugging (Where to Look in DevTools)**

## **6.1 localStorage adapter**

If `storage: "localstorage"`, the key is:

* `rnr:offlineq:${namespace}` ✅ Confirmed

**DevTools → Application → Local Storage →** search for `rnr:offlineq:`.

> **Note**
> The localStorage adapter is best-effort: JSON parse/write failures are swallowed and treated as “empty”. ✅ Confirmed (try/catch read/write)

---

## **6.2 IndexedDB adapter**

If `storage: "indexeddb"`, the DB name is:

* `rnr_offlineq_${namespace}`
  And it creates an object store named `jobs` (keyPath `"id"`). ✅ Confirmed

**DevTools → Application → IndexedDB →** `rnr_offlineq_default` (for namespace `"default"`), then inspect `jobs`.

> **Tip**
> To verify persistence end-to-end:
>
> 1. enqueue an item
> 2. refresh the page
> 3. confirm `signals.size()` rebuilds after bootstrap ✅ Confirmed (bootstrap loads `store.all()` then rebuilds lanes)

---

# **7. Known Gotchas (Confirmed by Code)**

## **7.1 `flush({ untilIdle: true })` is “one loop”, not a hard drain**

`flush()` calls `scheduler.loop(stepSlice)` and breaks unless that call returns `true`. ✅ Confirmed

But the scheduler’s `.loop(...)` currently returns `undefined` (no explicit return value). ✅ Confirmed

**Practical consequence:** treat `flush()` as a **kick**, not a “block until idle”.

✅ Fix: use the `waitForDrain(queue)` helper in §5.1.

---

## **7.2 TTL cleanup loop “time guard” doesn’t cap work**

The TTL cleanup uses this condition:

* `while (i < lanes[lane].length && now() < now() + 1)` ✅ Confirmed

Because `now()` is called twice, `now() < now() + 1` is effectively always true, so the loop can scan the full lane in one slice.

✅ Fix (usage-side): if you enqueue extremely large queues with TTL, prefer:

* lower enqueue volume per burst,
* or avoid very short TTL windows,
* or attach `drop` listeners to verify TTL churn.

---

## **7.3 `withDomGate(fn)` may not match the provided `defer-dom.js` signature**

`withDomGate(fn)` calls `deferDomMod.deferMorph(fn)` when `defer-dom` is available. ✅ Confirmed

However, the provided `defer-dom.js` exports `deferMorph(root, toNodeOrHtml, opts)` and requires a DOM root. ✅ Confirmed

> **Warning**
> If you see errors like “root must be an Element/ShadowRoot/Document” while using `withDomGate`, this mismatch is the first thing to check.

✅ Fix (explicit call): use `deferDOM(...)` yourself around DOM-heavy work instead of `withDomGate`.

---

# **8. Summary**

To debug the Offline Queue efficiently:

* **Start with events** for a timeline (`dispatch → ack/retry/drop/error`). ✅ Confirmed
* Use **signals** for reactive dashboards and “is it stuck?” checks (`size`, `inFlight`, `backoffUntil`, `lastError`). ✅ Confirmed
* Use **`info()` and `stats()`** for quick snapshots of lanes, scheduler policy, and drop/retry counters. ✅ Confirmed
* Prefer “await drain” patterns over assuming `flush()` blocks. ✅ Confirmed

---

Reply: **“Begin Chapter 10”** to continue.

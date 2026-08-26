# **RawNode Reactive — `offline-queue.js` Documentation**

## **CHAPTER 19 — Known Limitations, Edge Cases & Hardening Recommendations**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **19.1. Purpose of This Chapter**

This chapter collects the important “code-truth” limitations and edge cases of `offline-queue.js`.

These are not criticisms. They are the practical details that help you operate the module correctly in production.

You’ll learn:

* what the queue guarantees
* what it intentionally does not guarantee
* which behaviors are best-effort
* where usage patterns must compensate
* which implementation details deserve caution
* how to harden the queue without changing its public API

---

# **19.2. Guarantee Boundaries**

`offline-queue.js` is a robust **page-runtime offline outbox**, but it is not a distributed job system.

## **19.2.1. What the queue guarantees**

Within a single queue instance, the module provides:

* job normalization on enqueue
* lane assignment by priority
* persistence through the selected adapter
* dedupe map tracking for queued jobs
* cooperative drain scheduling
* HTTP / WS dispatch routing
* retry with exponential backoff + jitter
* max-attempt poisoning
* TTL dropping
* plugin and event notifications
* reactive signal updates
* best-effort cross-tab wake notifications

These are the module’s core responsibilities.

---

## **19.2.2. What the queue does not guarantee**

The queue does **not** guarantee:

* exactly-once delivery
* cross-tab locking
* service-worker background sync
* permanent offline delivery when the page is closed
* cryptographic job integrity
* automatic payload migrations
* automatic retry timers for every `nextAt`
* strict total ordering under concurrency
* server-side idempotency enforcement
* safe custom dispatch unless you implement policy

> Warning
> The queue gives you **at-least-once delivery behavior**. Your backend and application logic must make replay safe.

---

# **19.3. Exactly-Once Delivery Is Not Provided**

The queue retries failed jobs. It can also reload persisted jobs after a crash or page refresh.

That means duplicate dispatch is possible.

Duplicate dispatch can happen when:

* a request succeeds server-side but the browser never receives the response
* a page crashes after dispatch but before the queue deletes the item
* multiple tabs load the same namespace
* multiple queue instances are created with the same persistent storage
* the user refreshes during in-flight work
* a custom dispatcher reports failure after doing side effects

## **19.3.1. Hardening rule**

Every important mutation should have a stable idempotency key.

```js
await queue.enqueue({
  kind: "http",
  payload: {
    url: "/api/orders/submit",
    method: "POST",
    headers: { "content-type": "application/json" },
    body: { draftId, items },
  },
  meta: {
    priority: "high",
    idempotencyKey: `order-submit:${draftId}`,
  },
});
```

## **19.3.2. Backend rule**

Your backend should treat repeated requests with the same idempotency key as the same logical operation.

A safe backend response model:

* first request performs the mutation
* later duplicate requests return the same success result or a safe replay response
* `409` or `412` may be used to indicate idempotent replay, since the default HTTP dispatcher treats those as acknowledged success

---

# **19.4. Cross-Tab Coordination Is Best-Effort Only**

The queue uses `BroadcastChannel` when available.

It can:

* broadcast `wake`
* respond to `ping`
* emit `pong` with size/inflight/online diagnostics

It does **not**:

* claim jobs atomically
* lease jobs
* lock storage
* coordinate in-flight ownership
* elect a leader tab

## **19.4.1. Practical consequence**

If two tabs create queues with the same namespace and persistent store, both can bootstrap the same jobs.

That can create duplicate dispatch attempts.

## **19.4.2. Hardening options**

### Option A — Rely on idempotency

This is the simplest and usually best option.

```js
meta: {
  idempotencyKey: `profile:${userId}:revision:${revision}`
}
```

### Option B — App-level leader tab

You can implement leadership outside the module and only allow the leader to resume.

```js
const queue = createOfflineQueue({
  namespace: "myapp:offlineq:v1",
  storage: "indexeddb",
});

queue.pause();

if (window.__IS_OFFLINE_QUEUE_LEADER__) {
  queue.resume();
}
```

### Option C — Per-tab namespaces

Use this only when duplicate dispatch is worse than losing shared persistence.

```js
const tabId =
  sessionStorage.getItem("tab-id") ||
  Math.random().toString(36).slice(2);

sessionStorage.setItem("tab-id", tabId);

const queue = createOfflineQueue({
  namespace: `myapp:offlineq:${tabId}`,
  storage: "indexeddb",
});
```

> Warning
> Per-tab namespaces reduce cross-tab duplication, but they also split the queue across tabs.

---

# **19.5. `flush()` Is a Kick, Not a Full Completion Barrier**

The public API includes:

```js
await queue.flush({ untilIdle: true });
```

The implementation is cooperative and slice-based. In the current code, `flush()` is best understood as:

> “Run a drain wave now.”

It should not be treated as:

> “Wait until every queued network operation is completely delivered.”

## **19.5.1. Safe completion pattern**

Use the `drain` event instead.

```js
function waitForDrain(queue) {
  if (queue.signals.size() === 0 && queue.signals.inFlight() === 0) {
    return Promise.resolve();
  }

  return new Promise((resolve) => {
    const done = () => {
      queue.off("drain", done);
      resolve();
    };

    queue.on("drain", done);
  });
}

queue.flush();
await waitForDrain(queue);
```

## **19.5.2. Why this matters**

Network dispatch continues asynchronously after a slice starts work.

So a function that only starts a slice cannot reliably promise that every fetch/WebSocket operation has completed.

---

# **19.6. Backoff Does Not Install a Guaranteed Timer**

When a job fails and is retryable, the queue sets:

```js
job.meta.nextAt = retryAt;
```

and exposes the earliest pending retry via:

```js
queue.signals.backoffUntil()
```

However, the queue does not guarantee that it will wake exactly at `retryAt`.

It wakes when:

* a job completes
* a job is enqueued
* `resume()` is called
* `flush()` is called
* an online event fires
* a BroadcastChannel wake arrives

## **19.6.1. Hardening pattern: install a backoff wake helper**

```js
import { subscribe } from "./effect-shim.js";

let timer = null;

subscribe(queue.signals.backoffUntil, (ts) => {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }

  const nextAt = Number(ts) || 0;
  if (!nextAt) return;

  timer = setTimeout(() => {
    queue.flush().catch(() => {});
  }, Math.max(0, nextAt - Date.now()) + 10);
});
```

> Tip
> This pattern is strongly recommended for production queues where retries must happen predictably.

---

# **19.7. `stats.bytesQueued` Should Be Treated Carefully**

The internal stats object includes:

```js
stats.bytesQueued
stats.bytesAcked
```

The queue increments `bytesQueued` when items are enqueued or loaded from persistence.

In the current implementation, `bytesQueued` behaves like a running accumulation rather than a perfect “current queued bytes” gauge.

## **19.7.1. Practical impact**

If `caps.maxBytes` is enforced using a running `bytesQueued` value, a long-lived queue instance may become more conservative over time.

You may see new jobs rejected for byte pressure even after older jobs have already been acked or cleared.

## **19.7.2. Hardening options**

### Option A — Use reasonable session lifetimes

Recreating the queue instance after a page reload naturally resets runtime counters.

### Option B — Prefer item caps for simple workloads

```js
const queue = createOfflineQueue({
  caps: {
    maxItems: 1000,
    maxBytes: Infinity,
  },
});
```

### Option C — Keep payloads small

Store references instead of large objects.

```js
await queue.enqueue({
  kind: "http",
  payload: {
    url: "/api/files/process",
    method: "POST",
    body: { fileId },
  },
});
```

### Option D — Provide `meta.bytes`

If your payload accounting is domain-specific, set `meta.bytes` yourself.

```js
await queue.enqueue({
  kind: "http",
  payload,
  meta: {
    bytes: 1024,
  },
});
```

---

# **19.8. localStorage Is Simple but Not Scalable**

The localStorage adapter stores the entire queue as one JSON array.

That means each write can involve:

* reading the full array
* parsing JSON
* modifying the array
* stringifying the full array
* writing it back

## **19.8.1. Best use cases**

Use `storage: "localstorage"` for:

* small queues
* simple demos
* debugging
* low-frequency persistence
* environments where IndexedDB is undesirable

## **19.8.2. Avoid localStorage for**

Avoid it for:

* hundreds or thousands of jobs
* large payloads
* frequent retry loops
* high-throughput sync
* mobile devices with slower storage
* performance-sensitive UI paths

## **19.8.3. Production recommendation**

For durable production queues, prefer:

```js
const queue = createOfflineQueue({
  storage: "indexeddb",
  namespace: "myapp:offlineq:v1",
});
```

---

# **19.9. IndexedDB Is Better for Scale, but Still Asynchronous**

IndexedDB is the better persistence adapter for large queues.

However, it still has constraints:

* opening the database is asynchronous
* transactions can fail
* browser privacy settings can interfere
* deletion can be blocked by open tabs
* stored values must be structured-clone-compatible

## **19.9.1. Bootstrap timing**

The queue loads persisted jobs asynchronously after creation.

So this may be misleading:

```js
const queue = createOfflineQueue({
  storage: "indexeddb",
});

console.log(queue.signals.size()); // may still be 0 before bootstrap completes
```

Prefer event/signal-driven observations:

```js
queue.on("dispatch", (job) => {
  console.log("Loaded and dispatching persisted job:", job.id);
});
```

---

# **19.10. Custom Job Kinds Are Veto-Based**

If a job is not `"http"` and not `"ws"`, the dispatch logic calls:

```js
onCustomDispatch(job)
```

If a plugin returns `false`, the custom job fails and follows retry/drop behavior.

If no plugin returns `false`, the custom job is treated as successful.

## **19.10.1. Risk**

This means a custom job can be acknowledged without any real work happening.

```js
await queue.enqueue({
  kind: "custom",
  payload: { important: true },
});
```

If no plugin handles it, it may be considered done.

## **19.10.2. Hardening rule**

Only enqueue custom kinds through wrapper functions that guarantee a plugin exists.

```js
let customDispatchInstalled = false;

const queue = createOfflineQueue();

queue.use({
  onCustomDispatch(job) {
    if (job.kind !== "local-cache") return;

    customDispatchInstalled = true;

    try {
      localStorage.setItem(job.payload.key, JSON.stringify(job.payload.value));
      return;
    } catch {
      return false;
    }
  },
});

export function enqueueLocalCacheWrite(key, value) {
  if (!customDispatchInstalled) {
    throw new Error("Custom dispatch plugin is not installed.");
  }

  return queue.enqueue({
    kind: "local-cache",
    payload: { key, value },
  });
}
```

> Note
> `onCustomDispatch` is synchronous. For async custom work with real acknowledgments, prefer a custom `http.dispatcher` or `ws.dispatcher`.

---

# **19.11. Plugin Return Values Can Suppress Later Hooks**

The plugin bus stops calling later plugins if a hook returns `false`.

This is useful for veto behavior, but it can accidentally suppress:

* logging plugins
* metrics plugins
* the internal event bridge plugin

## **19.11.1. Risky plugin**

```js
queue.use({
  onItemAck(job) {
    console.log("ack", job.id);
    return false; // risky: stops later plugins for this hook
  },
});
```

## **19.11.2. Safer plugin**

```js
queue.use({
  onItemAck(job) {
    console.log("ack", job.id);
    // return nothing
  },
});
```

## **19.11.3. Rule**

Return `false` only when you intentionally want to short-circuit behavior.

The most appropriate hook for that is usually:

```js
onCustomDispatch(job) {
  return false;
}
```

---

# **19.12. Event Handlers and Plugins Swallow Errors**

The event emitter and plugin bus catch and ignore handler exceptions.

This keeps the queue reliable, but it can hide bugs in diagnostics code.

## **19.12.1. Problem**

```js
queue.on("ack", () => {
  throw new Error("This will be swallowed.");
});
```

The queue will continue normally.

## **19.12.2. Safer diagnostic style**

```js
queue.on("ack", (job) => {
  try {
    console.log("acked", job.id);
  } catch (err) {
    console.error("ack handler failed", err);
  }
});
```

For plugins:

```js
queue.use({
  onItemRetry(job, info) {
    try {
      sendMetric("offlineq.retry", {
        id: job.id,
        retryAt: info.retryAt,
      });
    } catch (err) {
      console.error("metrics plugin failed", err);
    }
  },
});
```

---

# **19.13. TTL Cleanup Can Be More Expensive Than Expected**

The TTL cleanup loop is intended to be budget-friendly.

However, in the current implementation, the tiny guard uses a condition that can effectively scan a full lane.

## **19.13.1. Practical risk**

A huge queue with many expired items may do more cleanup work in one slice than expected.

## **19.13.2. Hardening options**

* keep `caps.maxItems` reasonable
* prefer IndexedDB for large queues
* avoid very short TTL values for high-volume jobs
* use low priority for disposable work
* monitor `stats().dropped.ttl`

Example TTL monitoring:

```js
setInterval(() => {
  const { dropped } = queue.stats();

  if (dropped.ttl > 100) {
    console.warn("[offlineq] high TTL drop count", dropped.ttl);
  }
}, 10_000);
```

---

# **19.14. Lane Head Blocking Can Delay Runnable Jobs Behind Backoff Jobs**

The drain loop checks the first item in a lane.

If that job has `meta.nextAt` in the future, the loop breaks for that lane after aging logic.

## **19.14.1. Practical impact**

A lane can contain a runnable item behind a delayed item, but the delayed head item prevents scanning deeper into that lane in that slice.

## **19.14.2. Hardening options**

### Use priorities strategically

Put immediate important jobs in a higher lane:

```js
await queue.enqueue({
  kind: "http",
  payload: { url: "/api/critical", method: "POST" },
  meta: { priority: "high" },
});
```

### Avoid manual future `nextAt` for large batches

Instead of enqueueing many delayed items in one lane, consider controlling enqueue timing in application code.

### Use separate queues for distinct workload classes

```js
export const writesQueue = createOfflineQueue({
  namespace: "myapp:writes:v1",
  storage: "indexeddb",
});

export const analyticsQueue = createOfflineQueue({
  namespace: "myapp:analytics:v1",
  storage: "indexeddb",
});
```

---

# **19.15. `withDomGate()` Is Version-Sensitive**

The queue exposes:

```js
queue.withDomGate(fn)
```

The code attempts to use `defer-dom.js` when available.

However, in the provided dependency source, `deferMorph()` expects:

```js
deferMorph(root, toNodeOrHtml, opts)
```

not:

```js
deferMorph(fn)
```

## **19.15.1. Recommendation**

Treat `withDomGate()` as experimental unless you have verified your deployed `defer-dom.js` supports the call shape.

Prefer direct defer-dom usage when you need DOM observer gating:

```js
import { deferDOM } from "./defer-dom.js";

await deferDOM(document.body, async () => {
  // DOM-heavy work here
});
```

---

# **19.16. Shallow Options Merge Can Surprise You**

`createOfflineQueue(opts)` applies options with a shallow merge.

That means nested config objects are replaced, not deeply merged.

## **19.16.1. Risky config**

```js
const queue = createOfflineQueue({
  rate: { perSec: 5 },
});
```

If `burst` is omitted, token bucket behavior can break because the rate object no longer has the default `burst`.

## **19.16.2. Safe config**

```js
const queue = createOfflineQueue({
  rate: {
    perSec: 5,
    burst: 10,
  },
});
```

Similarly, if overriding `lanes`, provide all lane objects:

```js
const queue = createOfflineQueue({
  lanes: {
    high: { concurrency: 4 },
    normal: { concurrency: 2 },
    low: { concurrency: 1 },
  },
});
```

---

# **19.17. Default HTTP Dispatcher Retries Most Non-2xx Responses**

The built-in HTTP dispatcher treats:

* `2xx` as success
* `409` and `412` as success
* `429` and `>= 500` as failure
* other non-2xx statuses as failure too

So a permanent `400` may retry until max attempts.

## **19.17.1. Hardening pattern**

Use a custom dispatcher to classify permanent client errors:

```js
const queue = createOfflineQueue({
  http: {
    idempotencyHeader: "Idempotency-Key",

    async dispatcher(job, httpCfg) {
      const p = job.payload || {};
      const url = p.url || p.href;

      if (!url) return { ok: false, error: "no_url" };

      const headers = { ...(p.headers || {}) };

      if (httpCfg?.idempotencyHeader) {
        headers[httpCfg.idempotencyHeader] = String(job.meta.idempotencyKey || job.id);
      }

      const res = await fetch(url, {
        method: p.method || "POST",
        headers,
        body: p.body == null ? undefined : typeof p.body === "string" ? p.body : JSON.stringify(p.body),
        credentials: p.credentials || "same-origin",
      });

      if (res.status >= 200 && res.status < 300) return { ok: true, acked: true };
      if (res.status === 409 || res.status === 412) return { ok: true, acked: true };

      // Retry only rate-limit and server errors.
      if (res.status === 429 || res.status >= 500) {
        return { ok: false, error: `http_${res.status}` };
      }

      // Permanent client error: remove from queue, but log.
      console.warn("[offlineq] permanent HTTP error", {
        id: job.id,
        status: res.status,
      });

      return { ok: true, acked: true, permanentError: true, status: res.status };
    },
  },
});
```

---

# **19.18. Best-Practice Hardening Checklist**

Use this checklist when reviewing a production integration.

## **Reliability**

* [ ] Every important mutation has a stable `idempotencyKey`.
* [ ] Backend idempotency is enforced.
* [ ] Duplicate dispatch is safe.
* [ ] Multi-tab behavior is understood.
* [ ] `maxAttempts` is chosen per workload.

## **Performance**

* [ ] Persistent production queues use IndexedDB.
* [ ] localStorage is only used for small queues.
* [ ] `rate` includes both `perSec` and `burst`.
* [ ] `lanes` includes all three lane configs if overridden.
* [ ] `caps` are set intentionally.
* [ ] Large “latest wins” workloads use `dedupeKey` + `merge()`.

## **Retry**

* [ ] Backoff wake helper is installed if deterministic retry timing matters.
* [ ] Retry backoff is appropriate for server capacity.
* [ ] Permanent 4xx responses are handled intentionally.

## **Security**

* [ ] Payloads do not contain long-lived secrets.
* [ ] URLs are allowlisted in custom dispatchers.
* [ ] Logs redact payloads.
* [ ] Plugins are trusted first-party code.

## **Observability**

* [ ] `retry`, `drop`, and `error` events are logged.
* [ ] `queue.info()` is available in diagnostics.
* [ ] `queue.stats()` is sampled when investigating incidents.
* [ ] UI explains queued/syncing/delayed state.

---

# **19.19. Summary**

`offline-queue.js` is intentionally powerful, small, and flexible.

Its most important limitations are also predictable:

* delivery is at-least-once, not exactly-once
* cross-tab is best-effort, not locked
* `flush()` is a drain kick, not a full completion barrier
* backoff exposes a signal, not a guaranteed wake timer
* localStorage is simple, not scalable
* custom kinds are veto-based
* plugin errors are swallowed
* options are shallow-merged
* `withDomGate()` is version-sensitive

When you harden around these boundaries, the module becomes a safe, production-grade offline delivery layer.

---

Reply: **“Begin Chapter 20”** to continue.

# **RawNode Reactive — `offline-queue.js` Documentation**

## **CHAPTER 16 — Testing, Verification & Production Readiness**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **16.1. Purpose of This Chapter**

This chapter gives you a practical testing strategy for `offline-queue.js`.

You’ll learn how to verify:

* enqueue behavior
* HTTP dispatch success/failure
* retry and backoff behavior
* dedupe + merge behavior
* queue events
* signals
* persistence adapters
* pause/resume behavior
* max-attempt poisoning
* production hardening before deployment

The examples are written as **plain JavaScript test patterns** so you can adapt them to any runner: browser test harnesses, Vitest, Jest with a browser-like environment, Playwright, Cypress component tests, or RawNode’s own test tooling.

> Note
> The queue is asynchronous by design. Most tests should wait for **events** (`ack`, `retry`, `drop`, `drain`) instead of assuming a fixed delay.

---

# **16.2. Testing Philosophy**

Offline queues are easy to test poorly and hard to test well.

The safest testing approach is to avoid testing implementation internals directly. Instead, test the public contract:

* `enqueue()` returns an id
* dispatchers are called
* events are emitted
* signals update
* failed jobs retry
* exhausted jobs drop
* persisted jobs reload
* `pause()` prevents dispatch
* `resume()` restarts dispatch

You should not rely on private variables like `lanes`, `dedupe`, `inflight`, or `scheduled`, because they are not public API.

---

# **16.3. Minimal Test Utilities**

These helpers make queue tests deterministic and readable.

## **16.3.1. Wait for one event**

```js
function once(queue, name, timeoutMs = 2000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      queue.off(name, handler);
      reject(new Error(`Timed out waiting for offline queue event: ${name}`));
    }, timeoutMs);

    function handler(payload) {
      clearTimeout(timer);
      queue.off(name, handler);
      resolve(payload);
    }

    queue.on(name, handler);
  });
}
```

Because `queue.on()` and `queue.off()` are public API, this helper works without touching internals.

---

## **16.3.2. Wait until the queue is idle**

```js
function waitForDrain(queue, timeoutMs = 5000) {
  if (queue.signals.size() === 0 && queue.signals.inFlight() === 0) {
    return Promise.resolve();
  }

  return once(queue, "drain", timeoutMs);
}
```

> Tip
> Prefer `waitForDrain(queue)` over `await queue.flush({ untilIdle: true })`. The current `flush()` implementation is best treated as a **manual drain kick**, not a hard “wait until everything is delivered” guarantee.

---

## **16.3.3. Create a controlled dispatcher**

```js
function createControlledDispatcher() {
  const calls = [];
  const responses = [];

  async function dispatcher(job) {
    calls.push(job);

    if (responses.length > 0) {
      const next = responses.shift();

      if (typeof next === "function") {
        return next(job);
      }

      if (next instanceof Error) {
        throw next;
      }

      return next;
    }

    return { ok: true, acked: true };
  }

  dispatcher.calls = calls;
  dispatcher.push = (...items) => responses.push(...items);

  return dispatcher;
}
```

Usage:

```js
const dispatcher = createControlledDispatcher();

dispatcher.push(
  { ok: false, error: "first_failure" },
  { ok: true, acked: true }
);
```

---

# **16.4. Test: Basic Enqueue → Dispatch → Ack**

## **Scenario**

Verify that an HTTP job:

1. is accepted by `enqueue()`
2. is dispatched
3. is acknowledged
4. leaves the queue

## **Test Code**

```js
import { createOfflineQueue } from "./offline-queue.js";

async function testBasicAck() {
  const dispatcher = createControlledDispatcher();

  const queue = createOfflineQueue({
    storage: "memory",
    http: { dispatcher, idempotencyHeader: "Idempotency-Key" },
  });

  const ackPromise = once(queue, "ack");

  const id = await queue.enqueue({
    kind: "http",
    payload: {
      url: "/api/test",
      method: "POST",
      body: { hello: "world" },
    },
  });

  if (!id) throw new Error("Expected enqueue() to return an id.");

  const ackedItem = await ackPromise;

  if (ackedItem.id !== id) {
    throw new Error("Acked item id did not match enqueued id.");
  }

  if (dispatcher.calls.length !== 1) {
    throw new Error(`Expected dispatcher to be called once, got ${dispatcher.calls.length}.`);
  }

  await waitForDrain(queue);

  if (queue.signals.size() !== 0) {
    throw new Error("Expected queue size to be 0 after ack.");
  }
}
```

## **What This Verifies**

* `enqueue()` accepts a valid item.
* Custom HTTP dispatchers are called.
* `{ ok:true, acked:true }` completes the job.
* The `ack` event fires.
* Queue size eventually returns to `0`.

---

# **16.5. Test: Invalid Enqueue Returns Empty String**

## **Scenario**

`enqueue()` requires an item with a `kind`. If `kind` is missing, it returns `""`.

## **Test Code**

```js
import { createOfflineQueue } from "./offline-queue.js";

async function testInvalidEnqueue() {
  const queue = createOfflineQueue({ storage: "memory" });

  const id = await queue.enqueue({
    payload: { url: "/api/no-kind" },
  });

  if (id !== "") {
    throw new Error(`Expected empty string for invalid enqueue, got ${id}`);
  }

  if (queue.signals.size() !== 0) {
    throw new Error("Invalid item should not increase queue size.");
  }
}
```

## **Gotcha**

An empty string does not mean “queued with an empty id.” It means the item was rejected.

---

# **16.6. Test: Retry After Failure**

## **Scenario**

Verify that a failed dispatch schedules a retry and emits a `retry` event.

## **Test Code**

```js
import { createOfflineQueue } from "./offline-queue.js";

async function testRetryEvent() {
  const dispatcher = createControlledDispatcher();

  dispatcher.push(
    { ok: false, error: "network_failure" }
  );

  const queue = createOfflineQueue({
    storage: "memory",
    http: { dispatcher, idempotencyHeader: "Idempotency-Key" },
  });

  const retryPromise = once(queue, "retry");

  await queue.enqueue({
    kind: "http",
    payload: { url: "/api/retry", method: "POST", body: { n: 1 } },
    meta: {
      maxAttempts: 3,
      backoff: { baseMs: 20, factor: 2, jitter: [0, 0] },
    },
  });

  const retryPayload = await retryPromise;

  if (!retryPayload.item) {
    throw new Error("Expected retry payload to include item.");
  }

  if (!retryPayload.info || typeof retryPayload.info.retryAt !== "number") {
    throw new Error("Expected retry payload to include info.retryAt.");
  }

  if (queue.stats().retries < 1) {
    throw new Error("Expected retry counter to increment.");
  }
}
```

## **What This Verifies**

* Failed dispatcher result enters retry path.
* `meta.nextAt` is computed.
* `retry` event is emitted.
* `stats().retries` increments.

---

# **16.7. Test: Max Attempts Causes Drop**

## **Scenario**

Verify that a job is dropped when attempts reach `maxAttempts`.

## **Test Code**

```js
import { createOfflineQueue } from "./offline-queue.js";

async function testDropAfterMaxAttempts() {
  const dispatcher = createControlledDispatcher();

  dispatcher.push(
    { ok: false, error: "permanent_failure" }
  );

  const queue = createOfflineQueue({
    storage: "memory",
    http: { dispatcher, idempotencyHeader: "Idempotency-Key" },
  });

  const dropPromise = once(queue, "drop");

  await queue.enqueue({
    kind: "http",
    payload: { url: "/api/drop", method: "POST" },
    meta: {
      maxAttempts: 1,
      backoff: { baseMs: 1, factor: 1, jitter: [0, 0] },
    },
  });

  const dropPayload = await dropPromise;

  if (dropPayload.info.reason !== "attempts") {
    throw new Error(`Expected drop reason "attempts", got ${dropPayload.info.reason}`);
  }

  if (queue.stats().dropped.attempts < 1) {
    throw new Error("Expected dropped.attempts counter to increment.");
  }
}
```

## **What This Verifies**

* `maxAttempts` is enforced.
* Failed job is removed instead of retried forever.
* Drop reason is `"attempts"`.

---

# **16.8. Test: Dedupe Without Merge**

## **Scenario**

If two jobs share the same `meta.dedupeKey` and no `merge` function exists, the second enqueue returns the first id and does not add a second item.

## **Test Code**

```js
import { createOfflineQueue } from "./offline-queue.js";

async function testDedupeWithoutMerge() {
  const queue = createOfflineQueue({
    storage: "memory",
    http: {
      dispatcher: async () => {
        // Keep it slow enough that the second enqueue happens before ack.
        await new Promise((r) => setTimeout(r, 100));
        return { ok: true, acked: true };
      },
      idempotencyHeader: "Idempotency-Key",
    },
  });

  queue.pause();

  const id1 = await queue.enqueue({
    kind: "http",
    payload: { url: "/api/a", body: { value: 1 } },
    meta: { dedupeKey: "same-job" },
  });

  const id2 = await queue.enqueue({
    kind: "http",
    payload: { url: "/api/a", body: { value: 2 } },
    meta: { dedupeKey: "same-job" },
  });

  if (id1 !== id2) {
    throw new Error("Expected duplicate enqueue to return existing id.");
  }

  if (queue.signals.size() !== 1) {
    throw new Error(`Expected one queued item, got ${queue.signals.size()}`);
  }

  queue.resume();
  await waitForDrain(queue);
}
```

## **Why `pause()` Is Used Here**

Without `pause()`, the first job may dispatch and leave the lane quickly, which can make dedupe timing harder to test. Pausing gives you deterministic queue state.

---

# **16.9. Test: Dedupe With Merge**

## **Scenario**

Verify that `merge(existing, incoming)` replaces the queued item.

## **Test Code**

```js
import { createOfflineQueue } from "./offline-queue.js";

async function testDedupeWithMerge() {
  let dispatchedBody = null;

  const queue = createOfflineQueue({
    storage: "memory",

    merge(existing, incoming) {
      return {
        ...existing,
        payload: {
          ...existing.payload,
          body: {
            ...(existing.payload.body || {}),
            ...(incoming.payload.body || {}),
          },
        },
      };
    },

    http: {
      async dispatcher(job) {
        dispatchedBody = job.payload.body;
        return { ok: true, acked: true };
      },
      idempotencyHeader: "Idempotency-Key",
    },
  });

  queue.pause();

  await queue.enqueue({
    kind: "http",
    payload: { url: "/api/profile", method: "PATCH", body: { name: "Ada" } },
    meta: { dedupeKey: "profile" },
  });

  await queue.enqueue({
    kind: "http",
    payload: { url: "/api/profile", method: "PATCH", body: { city: "Denver" } },
    meta: { dedupeKey: "profile" },
  });

  queue.resume();
  await waitForDrain(queue);

  if (!dispatchedBody || dispatchedBody.name !== "Ada" || dispatchedBody.city !== "Denver") {
    throw new Error("Expected merged body to contain both fields.");
  }
}
```

## **Important Merge Rule**

Keep the existing item’s `id` when returning a merged item. Returning a different id can desynchronize identity expectations.

---

# **16.10. Test: Pause Prevents Dispatch**

## **Scenario**

Verify that `pause()` stops new dispatches until `resume()` is called.

## **Test Code**

```js
import { createOfflineQueue } from "./offline-queue.js";

async function testPauseResume() {
  const dispatcher = createControlledDispatcher();

  const queue = createOfflineQueue({
    storage: "memory",
    http: { dispatcher, idempotencyHeader: "Idempotency-Key" },
  });

  queue.pause();

  await queue.enqueue({
    kind: "http",
    payload: { url: "/api/paused", method: "POST" },
  });

  await new Promise((r) => setTimeout(r, 50));

  if (dispatcher.calls.length !== 0) {
    throw new Error("Expected no dispatch while paused.");
  }

  const ackPromise = once(queue, "ack");

  queue.resume();

  await ackPromise;

  if (dispatcher.calls.length !== 1) {
    throw new Error("Expected dispatch after resume.");
  }
}
```

## **What This Verifies**

* `pause()` blocks scheduling/draining.
* `resume()` restarts drain.
* Queued jobs remain queued while paused.

---

# **16.11. Test: Capacity Drop**

## **Scenario**

Verify that caps can reject/evict jobs and emit a `drop` event.

## **Test Code**

```js
import { createOfflineQueue } from "./offline-queue.js";

async function testCapacityCap() {
  const queue = createOfflineQueue({
    storage: "memory",
    caps: { maxItems: 1, maxBytes: Infinity },
    http: {
      dispatcher: async () => {
        await new Promise((r) => setTimeout(r, 100));
        return { ok: true, acked: true };
      },
      idempotencyHeader: "Idempotency-Key",
    },
  });

  queue.pause();

  await queue.enqueue({
    kind: "http",
    payload: { url: "/api/first" },
    meta: { priority: "low" },
  });

  const dropPromise = once(queue, "drop");

  await queue.enqueue({
    kind: "http",
    payload: { url: "/api/second" },
    meta: { priority: "low" },
  });

  const dropped = await dropPromise;

  if (dropped.info.reason !== "capacity") {
    throw new Error(`Expected capacity drop, got ${dropped.info.reason}`);
  }

  queue.resume();
}
```

## **What This Verifies**

* `caps.maxItems` is applied.
* Queue attempts eviction when full.
* Drop reason is `"capacity"`.

---

# **16.12. Test: TTL Expiration**

## **Scenario**

Verify that expired items are dropped with reason `"ttl"`.

## **Test Code**

```js
import { createOfflineQueue } from "./offline-queue.js";

async function testTtlDrop() {
  const queue = createOfflineQueue({
    storage: "memory",
    http: {
      dispatcher: async () => ({ ok: true, acked: true }),
      idempotencyHeader: "Idempotency-Key",
    },
  });

  const dropPromise = once(queue, "drop");

  await queue.enqueue({
    kind: "http",
    payload: { url: "/api/expired" },
    meta: {
      expiresAt: Date.now() - 1,
    },
  });

  const dropped = await dropPromise;

  if (dropped.info.reason !== "ttl") {
    throw new Error(`Expected ttl drop, got ${dropped.info.reason}`);
  }
}
```

## **Gotcha**

TTL cleanup happens during drain slices. If your test environment does not automatically run the scheduled drain quickly enough, call:

```js
await queue.flush();
```

after enqueueing.

---

# **16.13. Test: Event Order Sanity**

## **Scenario**

A successful job should normally emit:

1. `enqueue`
2. `dispatch`
3. `ack`
4. `progress`
5. `drain`

## **Test Code**

```js
import { createOfflineQueue } from "./offline-queue.js";

async function testEventOrder() {
  const seen = [];

  const queue = createOfflineQueue({
    storage: "memory",
    http: {
      dispatcher: async () => ({ ok: true, acked: true }),
      idempotencyHeader: "Idempotency-Key",
    },
  });

  queue.on("enqueue", () => seen.push("enqueue"));
  queue.on("dispatch", () => seen.push("dispatch"));
  queue.on("ack", () => seen.push("ack"));
  queue.on("progress", () => seen.push("progress"));
  queue.on("drain", () => seen.push("drain"));

  await queue.enqueue({
    kind: "http",
    payload: { url: "/api/order" },
  });

  await waitForDrain(queue);

  const expected = ["enqueue", "dispatch", "ack", "progress", "drain"];

  for (const name of expected) {
    if (!seen.includes(name)) {
      throw new Error(`Expected event "${name}" to be emitted. Seen: ${seen.join(", ")}`);
    }
  }

  if (seen.indexOf("ack") > seen.indexOf("progress")) {
    throw new Error("Expected ack before progress.");
  }
}
```

## **Important Note**

Because the queue is asynchronous and cooperative, avoid writing tests that require every event to be immediately adjacent. Test for meaningful ordering, not exact microtask placement.

---

# **16.14. Testing Persistence**

Persistence tests require a real browser-like environment.

## **16.14.1. localStorage persistence test**

```js
import { createOfflineQueue } from "./offline-queue.js";

async function testLocalStoragePersistence() {
  const namespace = "test-localstorage-" + Date.now();

  const q1 = createOfflineQueue({
    namespace,
    storage: "localstorage",
  });

  q1.pause();

  const id = await q1.enqueue({
    kind: "http",
    payload: { url: "/api/persisted" },
  });

  if (!id) throw new Error("Expected id.");

  const q2 = createOfflineQueue({
    namespace,
    storage: "localstorage",
    http: {
      dispatcher: async () => ({ ok: true, acked: true }),
      idempotencyHeader: "Idempotency-Key",
    },
  });

  const acked = await once(q2, "ack");

  if (acked.id !== id) {
    throw new Error("Expected second queue to load persisted job.");
  }

  await waitForDrain(q2);

  // cleanup
  localStorage.removeItem(`rnr:offlineq:${namespace}`);
}
```

## **Gotcha**

The queue bootstraps persisted jobs asynchronously after creation. Your tests should wait for events or signals, not assume state is ready immediately after `createOfflineQueue()`.

---

## **16.14.2. IndexedDB persistence test**

```js
import { createOfflineQueue } from "./offline-queue.js";

async function testIndexedDbPersistence() {
  if (typeof indexedDB === "undefined") {
    console.warn("Skipping IndexedDB test: indexedDB unavailable.");
    return;
  }

  const namespace = "test-idb-" + Date.now();

  const q1 = createOfflineQueue({
    namespace,
    storage: "indexeddb",
  });

  q1.pause();

  const id = await q1.enqueue({
    kind: "http",
    payload: { url: "/api/idb" },
  });

  if (!id) throw new Error("Expected id.");

  const q2 = createOfflineQueue({
    namespace,
    storage: "indexeddb",
    http: {
      dispatcher: async () => ({ ok: true, acked: true }),
      idempotencyHeader: "Idempotency-Key",
    },
  });

  const acked = await once(q2, "ack", 5000);

  if (acked.id !== id) {
    throw new Error("Expected second queue to ack persisted item.");
  }

  await waitForDrain(q2);
}
```

> Warning
> Avoid running persistence tests with the default namespace. Use unique test namespaces to prevent cross-test contamination.

---

# **16.15. Testing WebSocket Dispatch**

## **Scenario**

Verify that the default WS path calls `emitALO` when available.

## **Test Code**

```js
import { createOfflineQueue } from "./offline-queue.js";

async function testWsEmitAlo() {
  const calls = [];

  const ws = {
    async emitALO(event, data, opts) {
      calls.push({ event, data, opts });
    },
  };

  const queue = createOfflineQueue({
    storage: "memory",
  });

  const ackPromise = once(queue, "ack");

  await queue.enqueue({
    kind: "ws",
    payload: {
      ws,
      event: "chat:send",
      data: { text: "hello" },
    },
  });

  await ackPromise;

  if (calls.length !== 1) {
    throw new Error("Expected emitALO to be called once.");
  }

  if (calls[0].event !== "chat:send") {
    throw new Error("Unexpected WS event name.");
  }
}
```

## **What This Verifies**

* WS jobs use the built-in WS dispatcher when no `opts.ws.dispatcher` is provided.
* `emitALO` is preferred over lower-level send paths.
* Success emits `ack`.

---

# **16.16. Testing Custom Kinds**

## **Scenario**

Verify that `onCustomDispatch` can veto a custom job.

## **Test Code**

```js
import { createOfflineQueue } from "./offline-queue.js";

async function testCustomDispatchVeto() {
  const queue = createOfflineQueue({
    storage: "memory",
    plugins: [
      {
        onCustomDispatch(item) {
          if (item.kind === "custom") return false;
        },
      },
    ],
  });

  const retryPromise = once(queue, "retry");

  await queue.enqueue({
    kind: "custom",
    payload: { work: "example" },
    meta: {
      maxAttempts: 2,
      backoff: { baseMs: 10, factor: 1, jitter: [0, 0] },
    },
  });

  const retry = await retryPromise;

  if (retry.info.error !== "custom_dispatch_veto") {
    throw new Error(`Expected custom_dispatch_veto, got ${retry.info.error}`);
  }
}
```

## **Gotcha**

If no plugin returns `false`, custom jobs are treated as successful immediately. That is intentional in this implementation.

---

# **16.17. Production Readiness Checklist**

Before shipping a queue-backed flow, verify these items.

## **16.17.1. Reliability**

* [ ] HTTP jobs include stable `meta.idempotencyKey` values.
* [ ] Backend endpoints enforce idempotency.
* [ ] `maxAttempts` is chosen intentionally.
* [ ] Retry backoff is appropriate for your backend.
* [ ] Permanent client errors are handled by a custom dispatcher if needed.

## **16.17.2. Storage**

* [ ] Persistent queues use a unique `namespace`.
* [ ] Sensitive payloads are not stored in `localstorage` or `indexeddb`.
* [ ] Large queues use `indexeddb`, not `localstorage`.
* [ ] Test namespaces are never reused in production.

## **16.17.3. Performance**

* [ ] `lanes` are tuned for your API capacity.
* [ ] `rate` is configured if replay bursts can overload the backend.
* [ ] `caps.maxItems` and `caps.maxBytes` are set intentionally.
* [ ] `dedupeKey` + `merge()` are used for “latest wins” workloads.
* [ ] Backoff wake timer is implemented if deterministic retries matter.

## **16.17.4. Observability**

* [ ] `drop` event is logged.
* [ ] `retry` event is logged or measured.
* [ ] `signals.lastError()` is surfaced in dev/debug UI.
* [ ] `queue.stats()` is sampled in diagnostics.
* [ ] Production logs redact payloads.

## **16.17.5. Multi-tab**

* [ ] Duplicate dispatch is safe via idempotency.
* [ ] You understand BroadcastChannel is wake-only, not a lock.
* [ ] If strict single-drain behavior is required, you implement leader election outside this module.

---

# **16.18. Common Test Mistakes**

## **Mistake 1 — Waiting with arbitrary timeouts**

Avoid:

```js
await new Promise((r) => setTimeout(r, 1000));
```

Prefer:

```js
await once(queue, "ack");
await waitForDrain(queue);
```

---

## **Mistake 2 — Assuming `flush()` means “fully delivered”**

Avoid:

```js
await queue.flush({ untilIdle: true });
// then assume everything is done
```

Prefer:

```js
queue.flush();
await waitForDrain(queue);
```

---

## **Mistake 3 — Testing persistent storage with default namespace**

Avoid:

```js
createOfflineQueue({ storage: "indexeddb" });
```

Prefer:

```js
createOfflineQueue({
  storage: "indexeddb",
  namespace: "test-" + crypto.randomUUID(),
});
```

When `crypto.randomUUID()` is not available:

```js
namespace: "test-" + Date.now() + "-" + Math.random().toString(36).slice(2)
```

---

## **Mistake 4 — Forgetting that bootstrap is async**

The queue loads persisted jobs in an async bootstrap after creation.

Avoid:

```js
const q = createOfflineQueue({ storage: "indexeddb" });
console.log(q.signals.size()); // may still be 0 before bootstrap finishes
```

Prefer waiting for observable behavior:

```js
const q = createOfflineQueue({ storage: "indexeddb" });
q.on("enqueue", console.log);
q.on("dispatch", console.log);
q.on("ack", console.log);
```

---

# **16.19. Summary**

This chapter gave you a practical testing toolkit for `offline-queue.js`:

* event-based waits (`once`, `waitForDrain`)
* controlled dispatchers
* tests for enqueue, ack, retry, drop, dedupe, merge, pause/resume, persistence, WS, and custom kinds
* production readiness checklists
* common async testing mistakes to avoid

A reliable offline queue is only as good as its tests. Treat queue tests as integration tests for your network model, not just unit tests for a helper.

---

Reply: **“Begin Chapter 17”** to continue.

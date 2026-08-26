# **RawNode Reactive Offline Queue — `resources/assets/js/reactive/libs/offline-queue.js` Documentation**

## **CHAPTER 7 — Recipes (Real-World Patterns)**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **7. Introduction**

This chapter is a collection of **real-world patterns** for using `createOfflineQueue()` in production apps: offline-first HTTP dispatch, WebSocket event delivery, dedupe/merge strategies, cross-tab behavior, rate limiting, and UI integration using signals + events.

Every recipe is designed to be **copy/paste friendly**, while still reflecting the module’s **exact runtime behavior** (priority lanes, persistence, scheduler slicing, hooks, and events). 

> Tip
> If you haven’t read the full API yet, jump back to **Chapter 5 (API Reference)** and **Chapter 6 (Options Deep Dive)**. This chapter assumes you already know what `enqueue()`, `signals`, and `on(...)` do. 

---

# **7.0 Recipe Index**

| Recipe | What it solves                         | Key features used                                 |
| ------ | -------------------------------------- | ------------------------------------------------- |
| 7.1    | Offline-safe form submission           | HTTP dispatcher + persistence                     |
| 7.2    | “Only keep the latest” updates         | `dedupeKey` + `merge()`                           |
| 7.3    | Make important jobs win                | priority lanes + per-lane concurrency             |
| 7.4    | Don’t DOS your own backend             | token-bucket rate limiting                        |
| 7.5    | WS delivery with best-effort acks      | `ws.emitALO` / `emitAck` / native WS              |
| 7.6    | Multi-tab coordination                 | BroadcastChannel `wake` + `ping/pong`             |
| 7.7    | Pause queue during sensitive UI phases | `pause()` / `resume()`                            |
| 7.8    | Reliable backoff wakeups               | `signals.backoffUntil` + `setTimeout` + `flush()` |
| 7.9    | Permanent 4xx handling                 | custom `http.dispatcher()` returning “ack”        |
| 7.10   | UX dashboard + error surfacing         | signals + events                                  |

---

# **7.1 Recipe — Offline-safe Form Submission (HTTP POST + IndexedDB persistence)**

## **Scenario**

You have a form (e.g. “Contact Us”, “Create Comment”, “Checkout address”), and you want to:

* accept submissions while offline
* persist them across reloads/crashes
* replay them when the browser comes back online
* rely on server-side idempotency to prevent duplicates

This is the “classic” offline queue use case. The module was designed for exactly this. 

## **Code**

```js
import { createOfflineQueue } from "./offline-queue.js";

const queue = createOfflineQueue({
  storage: "indexeddb",
  namespace: "myapp:v1",
});

// Optional: UX hooks
queue.on("enqueue", (job) => console.log("[queued]", job.id));
queue.on("ack", (job) => console.log("[delivered]", job.id));
queue.on("retry", ({ item, info }) => console.log("[retry]", item.id, "at", new Date(info.retryAt)));
queue.on("drop", ({ item, info }) => console.warn("[dropped]", item.id, info));
queue.on("error", ({ err, item }) => console.warn("[dispatch error]", item?.id, err));

async function submitContactForm({ name, email, message }) {
  const id = await queue.enqueue({
    kind: "http",
    payload: {
      url: "/api/contact",
      method: "POST",
      headers: { "content-type": "application/json" },
      body: { name, email, message },
      // credentials defaults to "same-origin" if omitted
    },
    meta: {
      priority: "high",
      // Strongly recommended: stable idempotency key derived from your own client-side submission id.
      // If omitted, the queue defaults idempotencyKey to the job id.
      idempotencyKey: `contact:${Date.now()}:${Math.random().toString(16).slice(2)}`,
      maxAttempts: 8,
    },
  });

  if (!id) {
    // enqueue() returns "" when it rejects the item (capacity/bytes caps) or invalid input
    throw new Error("Queue rejected the submission.");
  }

  return id;
}
```

## **Explanation**

* `storage: "indexeddb"` makes the queue crash-safe and reload-safe. On startup it loads persisted jobs and attempts to drain. 
* Default HTTP dispatch:

  * reads `payload.url` (or `payload.href`)
  * sets `Idempotency-Key` header by default (configurable)
  * JSON-stringifies `payload.body` if it’s not a string
  * treats `2xx`, `409`, and `412` as “acked” successes (idempotent replay). 

## **Gotchas & Best Practices**

* **Always use an idempotency key you can reproduce** (e.g. submission GUID). If two tabs dispatch the same job, the module does not lock across tabs; server idempotency is your safety net. 
* `enqueue()` can return an empty string `""` if the queue drops the item due to caps (items/bytes). Treat `""` as “not queued”. 
* If your API returns “permanent failure” (e.g. `400`), the default dispatcher still returns `{ ok:false }` and the job will retry until `maxAttempts`. If you want to treat 4xx as final, use Recipe **7.9**. 

---

# **7.2 Recipe — Dedupe & Merge (“Keep only the latest update”)**

## **Scenario**

You have state updates where only the *latest* value matters, e.g.:

* “update profile settings”
* “save draft”
* “set notification preferences”
* “sync current cart snapshot”

If a user changes the same thing 10 times while offline, you don’t want 10 POSTs. You want **one job**, continuously updated.

## **Code**

```js
import { createOfflineQueue } from "./offline-queue.js";

// Re-implement the queue’s internal bytes estimator (not exported)
function approxBytes(x) {
  try { return JSON.stringify(x).length; } catch { return 0; }
}

const queue = createOfflineQueue({
  storage: "indexeddb",
  namespace: "myapp:v1",

  // Merge strategy for jobs sharing the same dedupeKey.
  merge(existing, incoming) {
    // Keep existing id + scheduling metadata; replace payload body with the newest snapshot.
    const nextPayload = {
      ...existing.payload,
      ...incoming.payload,
      body: {
        ...(existing.payload?.body || {}),
        ...(incoming.payload?.body || {}),
      },
    };

    return {
      ...existing,
      payload: nextPayload,
      meta: {
        ...existing.meta,
        // Important if you use caps.maxBytes: update meta.bytes yourself when you change payload.
        bytes: approxBytes(nextPayload),
      },
    };
  },
});

async function queueProfileSave(userId, patch) {
  return queue.enqueue({
    kind: "http",
    payload: {
      url: `/api/users/${userId}`,
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: patch,
    },
    meta: {
      priority: "high",
      dedupeKey: `user:${userId}:profile`, // <-- all profile saves collapse into one
      idempotencyKey: `user:${userId}:profile`,
    },
  });
}
```

## **Explanation**

When `meta.dedupeKey` is present:

* if no job exists, the queue registers it in an internal dedupe map
* if a job exists:

  * if `merge()` is provided, it merges and **replaces the queued item**
  * otherwise, it **ignores the new enqueue** and returns the existing job id 

## **Gotchas & Best Practices**

* **Merge only works for items still in lanes.** If the deduped job is currently in-flight, it won’t be found in the lane arrays, so the new enqueue is ignored (you’ll get the existing id back, but no merge). This is a direct consequence of `findInLanes(...)` only searching queued lanes. 
* **Update `meta.bytes` when merging** if you rely on `caps.maxBytes`. The queue’s bytes estimator is internal and only runs during initial normalization. 
* If you want *strict last-write-wins*, prefer `dedupeKey` + merge **and** set `maxAttempts` to something sane, because repeated failure can keep an old snapshot stuck for a while. 

---

# **7.3 Recipe — Priority Lanes & Concurrency (“Make critical jobs win”)**

## **Scenario**

You need:

* “must go out ASAP”: purchases, auth refresh, critical audits (`priority: "high"`)
* “normal background”: form submissions, analytics (`priority: "normal"`)
* “nice-to-have”: prefetch, telemetry batches (`priority: "low"`)

And you want different concurrency per lane.

## **Code**

```js
import { createOfflineQueue } from "./offline-queue.js";

const queue = createOfflineQueue({
  storage: "indexeddb",
  namespace: "myapp:v1",

  lanes: {
    high:   { concurrency: 6 },
    normal: { concurrency: 2 },
    low:    { concurrency: 1 },
  },
});

// Critical: audit event
queue.enqueue({
  kind: "http",
  payload: { url: "/api/audit", method: "POST", headers: { "content-type": "application/json" }, body: { action: "login" } },
  meta: { priority: "high" },
});

// Background: telemetry batch
queue.enqueue({
  kind: "http",
  payload: { url: "/api/telemetry", method: "POST", headers: { "content-type": "application/json" }, body: { page: "/dashboard" } },
  meta: { priority: "low" },
});
```

## **Explanation**

* The queue uses three lanes: `high`, `normal`, `low`, mapped internally to indices 0/1/2. 
* Dispatch order prefers high → normal → low while online. 
* Each lane enforces its own in-flight concurrency (`inLane[lane] < cfg.lanes.<lane>.concurrency`). 
* The queue also includes “aging” promotion to prevent starvation (low/normal items can be promoted if they waited long enough). 

## **Gotchas & Best Practices**

* Concurrency is **per lane**, not global. You can set `high.concurrency` too high and overwhelm your backend if you don’t also use `rate` (next recipe). 
* Lane sizes show up in `queue.info()`. Use it to observe real load. 

---

# **7.4 Recipe — Rate Limiting (Token Bucket)**

## **Scenario**

You want offline replay to be “polite”:

* don’t slam `/api/*` with 200 queued requests at once
* smooth delivery even if you have high concurrency

The queue includes a built-in **token bucket** (`rate.perSec`, `rate.burst`). 

## **Code**

```js
import { createOfflineQueue } from "./offline-queue.js";

const queue = createOfflineQueue({
  storage: "indexeddb",
  namespace: "myapp:v1",

  // Allow up to 10 quick bursts, refilling 5 tokens per second.
  rate: { perSec: 5, burst: 10 },
});
```

## **Explanation**

* `burst` sets the initial token capacity.
* `perSec` refills tokens over time based on `Date.now()`.
* A dispatch attempt consumes 1 token; if no token is available, dispatching pauses for that slice. 

## **Gotchas & Best Practices**

* Rate limiting is enforced only while the queue is actively draining. If you want strict “wake at backoff time” semantics, pair with Recipe **7.8**. 
* If you set `perSec: Infinity`, the limiter is effectively disabled. That’s also the default. 

---

# **7.5 Recipe — WebSocket Dispatch (ALO ack → emitAck → emit → native WS)**

## **Scenario**

You have a “Live” channel or websocket-backed system, and you want to queue events offline and replay them once connected.

The default WS dispatcher supports several progressively less-structured WS APIs:

1. `ws.emitALO(event, data, { deadlineMs })` (preferred)
2. `ws.emitAck(event, data, ackTimeoutMs)`
3. `ws.emit(event, data)` (fire-and-forget)
4. native `WebSocket#send(JSON.stringify(...))` (fire-and-forget) 

## **Code**

```js
import { createOfflineQueue } from "./offline-queue.js";

const queue = createOfflineQueue({
  storage: "indexeddb",
  namespace: "myapp:v1",
  ws: {
    ackTimeoutMs: 1500,
    // Optional: a custom dispatcher can be injected here (see Chapter 6)
    dispatcher: null,
  },
});

// Example: RawNode-style ws client (or any object exposing emitALO/emitAck/emit)
const wsClient = {
  async emitALO(event, data, { deadlineMs }) {
    // You implement this using your websocket client.
    // Must resolve on ack success; throw or reject on failure.
    console.log("emitALO", event, data, deadlineMs);
  },
};

async function queueWsEvent(topic, data) {
  return queue.enqueue({
    kind: "ws",
    payload: {
      ws: wsClient,     // or omit to fall back to global __rawnodeWS
      event: topic,     // or name/topic
      data,
    },
    meta: {
      priority: "high",
      dedupeKey: `ws:${topic}`, // optional: collapse bursts by topic
    },
  });
}
```

## **Explanation**

The default WS dispatcher:

* normalizes the event name from `payload.event || payload.name || payload.topic`
* normalizes the ws instance from `payload.ws || globalThis.__rawnodeWS`
* returns `{ ok:false }` if `ws` or `event` is missing 

## **Gotchas & Best Practices**

* The WS default path is often “best-effort” fire-and-forget. If you need strict delivery guarantees, provide a custom `ws.dispatcher` that returns `{ ok:true }` only after a real server ack. 
* If you use native `WebSocket#send`, the module sends a JSON frame shaped like:

  * `{ t:"e", n:event, d:data, id: idempotencyKey || id }` 

---

# **7.6 Recipe — Cross-tab Coordination (BroadcastChannel `wake` + `ping/pong`)**

## **Scenario**

You run the queue in multiple tabs and want:

* “wake other tabs when a new job is queued”
* lightweight “is anyone else draining?” checks

The queue uses a `BroadcastChannel` named:

* `rnr:offlineq:${namespace}` 

…and listens for:

* `{ type: "wake" }` → triggers a drain attempt
* `{ type: "ping" }` → responds with `{ type:"pong", size, inflight, online }` 

## **Code**

```js
import { createOfflineQueue } from "./offline-queue.js";

const namespace = "myapp:v1";

const queue = createOfflineQueue({
  storage: "indexeddb",
  namespace,
});

// Debug/status: ask other tabs what they see
const bc = new BroadcastChannel(`rnr:offlineq:${namespace}`);

bc.onmessage = (ev) => {
  if (ev?.data?.type === "pong") {
    console.log("[other tab status]", ev.data);
  }
};

function pingTabs() {
  bc.postMessage({ type: "ping" });
}

// Wake other tabs is automatic on enqueue(), but you can also do it explicitly:
function wakeTabs() {
  bc.postMessage({ type: "wake" });
}
```

## **Explanation**

* On enqueue, the queue broadcasts `{ type:"wake" }` (best-effort). 
* Each queue instance that receives `wake` calls its internal `requestDrain()`. 

## **Gotchas & Best Practices**

> Warning
> **There is no cross-tab lock.** If two tabs share the same storage namespace, they can both attempt to drain the same persisted jobs, which can cause duplicate dispatch. Use server idempotency keys (HTTP) or strict ack mechanisms (WS) if you operate multi-tab. 

* Consider a “single leader tab” design if you need strict once-only delivery. The module itself does not implement leader election.

---

# **7.7 Recipe — Pause/Resume During Sensitive App Phases**

## **Scenario**

You want to temporarily stop new dispatch while:

* the user is in a critical UI transition
* you are hydrating SSR markup
* you are morphing large DOM regions
* you are about to log out / rotate auth tokens

## **Code**

```js
import { createOfflineQueue } from "./offline-queue.js";

const queue = createOfflineQueue({ storage: "indexeddb", namespace: "myapp:v1" });

// Example: pause when tab is hidden, resume when visible
document.addEventListener("visibilitychange", () => {
  if (document.hidden) queue.pause();
  else queue.resume();
});

// Example: pause around a “critical section”
async function criticalSection(fn) {
  queue.pause();
  try {
    return await fn();
  } finally {
    queue.resume();
  }
}
```

## **Explanation**

* `pause()` flips an internal flag so `requestDrain()` won’t schedule new drain work. 
* `resume()` clears the flag and triggers a drain attempt immediately. 
* Dispatch also checks `paused` and returns `{ ok:false, error:"paused" }` if a dispatch is attempted while paused. 

## **Gotchas & Best Practices**

* `pause()` does **not** cancel in-flight jobs already dispatched. It only prevents new ones from starting. 
* If you call `clear()` while paused, it still removes queued items from lanes (not in-flight). 

---

# **7.8 Recipe — Reliable Backoff Wakeups (Use `signals.backoffUntil` to schedule `flush()`)**

## **Scenario**

You want reliable “try again later” behavior even when:

* the queue is idle
* there are no new enqueues to trigger draining
* the only queued jobs are waiting for `meta.nextAt`

The queue tracks the earliest `nextAt` among queued jobs and exposes it as `signals.backoffUntil`. 

## **Code**

```js
import { createOfflineQueue } from "./offline-queue.js";
import { subscribe } from "./effect-shim.js";

const queue = createOfflineQueue({
  storage: "indexeddb",
  namespace: "myapp:v1",
});

let t = null;

// When backoffUntil changes, schedule a wakeup that calls flush() once.
subscribe(queue.signals.backoffUntil, (ts) => {
  if (t) clearTimeout(t);

  const next = Number(ts) || 0;
  if (!next) return;

  const delay = Math.max(0, next - Date.now());
  t = setTimeout(() => {
    // untilIdle:false => do one aggressive drain wave, then yield
    queue.flush({ untilIdle: false }).catch(() => {});
  }, delay);
});
```

## **Explanation**

* On failures, the queue sets `job.meta.nextAt = Date.now() + delayMs` and requeues it. 
* The queue also updates the `backoffUntil` signal to the minimum `nextAt` across all lanes. 
* `flush()` runs drain waves while honoring the cooperative scheduler. 

## **Gotchas & Best Practices**

> Note
> The queue **does not** create its own `setTimeout` to wake up at `nextAt`. If nothing else triggers draining, a backoff-only queue can sit idle until you call `flush()`, enqueue something, resume, or the browser fires `online`. This pattern makes retries deterministic. 

* Always clear prior timers; `backoffUntil` can change frequently during dispatch waves.

---

# **7.9 Recipe — Custom HTTP Dispatcher That Treats 4xx as Final (“Ack permanent errors”)**

## **Scenario**

By default, any non-2xx (except `409`/`412`) becomes `{ ok:false }`, which means retry until max attempts. That’s not what you want for typical permanent client errors (`400`, `401`, `403`, `404`). 

You want:

* retry on `429` and `5xx`
* **ack (remove job)** on other `4xx`
* still surface the problem to the app

## **Code**

```js
import { createOfflineQueue } from "./offline-queue.js";

const queue = createOfflineQueue({
  storage: "indexeddb",
  namespace: "myapp:v1",

  http: {
    idempotencyHeader: "Idempotency-Key",

    // Note: dispatch() calls your dispatcher as fn(job, cfg.http)
    async dispatcher(job, httpCfg) {
      const p = job.payload || {};
      const url = p.url || p.href;
      if (!url) return { ok: false, error: "no_url" };

      const headers = { ...(p.headers || {}) };
      if (httpCfg?.idempotencyHeader) {
        headers[httpCfg.idempotencyHeader] = String(job.meta.idempotencyKey || job.id);
      }

      const res = await fetch(url, {
        method: String(p.method || "POST").toUpperCase(),
        headers,
        body: p.body != null ? (typeof p.body === "string" ? p.body : JSON.stringify(p.body)) : undefined,
        credentials: p.credentials || "same-origin",
      });

      // Success
      if (res.status >= 200 && res.status < 300) return { ok: true, acked: true, status: res.status };

      // Idempotent replay
      if (res.status === 409 || res.status === 412) return { ok: true, acked: true, status: res.status };

      // Retry-worthy
      if (res.status === 429 || res.status >= 500) return { ok: false, error: `http_${res.status}` };

      // Permanent client error: ACK it (remove from queue), but annotate.
      return { ok: true, acked: true, status: res.status, permanentError: true };
    },
  },
});

// Optional: watch for permanent errors via ack hook
queue.on("ack", (job) => {
  // If you want this, your dispatcher can also embed details in job.payload or tags.
  // The queue itself does not interpret permanentError — that's your convention.
});
```

## **Explanation**

* `dispatch()` calls your custom HTTP dispatcher if provided. 
* A job is considered successful only if `res.ok === true` **and** `res.acked !== false`. So “ack” semantics are controlled by `{ ok:true, acked:true }`. 

## **Gotchas & Best Practices**

* The module has **no “drop immediately” return type** for dispatchers. If you want a job to disappear, you must “ack” it (treat it as done), or set `maxAttempts: 1` and return `{ ok:false }`. 
* If you “ack” permanent errors, you should still log/observe them (e.g. `queue.on("ack", ...)` + your custom flags).

---

# **7.10 Recipe — A Small UX Dashboard (Signals + Events)**

## **Scenario**

You want a tiny UI widget that shows:

* queued job count
* in-flight count
* whether flushing is happening
* next backoff time
* last error (human readable)

This module exposes all those as **signals**. 

## **Code**

```js
import { createOfflineQueue } from "./offline-queue.js";
import { effect } from "./effect-shim.js";

const queue = createOfflineQueue({ storage: "indexeddb", namespace: "myapp:v1" });

const el = document.createElement("div");
el.style.cssText = "position:fixed;bottom:10px;left:10px;padding:8px;border:1px solid #ccc;background:#fff;font:12px/1.4 system-ui;z-index:99999;";
document.body.appendChild(el);

effect(() => {
  const size = queue.signals.size();
  const inFlight = queue.signals.inFlight();
  const flushing = queue.signals.isFlushing();
  const backoffUntil = queue.signals.backoffUntil();
  const lastError = queue.signals.lastError();

  el.textContent =
    `offlineq: size=${size} inFlight=${inFlight} flushing=${flushing}` +
    (backoffUntil ? ` nextAt=${new Date(backoffUntil).toLocaleTimeString()}` : "") +
    (lastError ? ` lastError=${lastError.error}` : "");
});

// Optional: event-based toast / log
queue.on("drop", ({ item, info }) => {
  console.warn("Dropped job", item.id, info.reason);
});
```

## **Explanation**

* Signals are created via `signal(...)` and exposed as `queue.signals.{size,inFlight,isFlushing,backoffUntil,lastError}`. 
* Events are bridged from plugin lifecycle hooks, emitting:

  * `enqueue`, `dispatch`, `ack`, `progress`, `retry`, `drop`, `drain`, `error` 

## **Gotchas & Best Practices**

* For UI rendering, prefer signals (pull model) over event listeners unless you need discrete notifications (“toast on drop”).
* `lastError` stores `{ item:{id,kind}, error:String(...) }` and is overwritten each time. It’s a “latest error”, not a log. 

---

# **7. Summary**

In this chapter you learned production patterns for:

* building offline-first HTTP flows with idempotency
* reducing noise via dedupe/merge
* tuning fairness and throughput using lanes + rate limiting
* WS replay strategies and ack semantics
* multi-tab behavior and its limits
* pausing and resuming dispatch safely
* making retries deterministic using `signals.backoffUntil`
* surfacing queue health in the UI with minimal code

These recipes are composable: in real apps you’ll usually combine **7.1 + 7.3 + 7.4 + 7.8 + 7.10** for a “default production posture”. 

---

Reply: **“Begin Chapter 8”** to continue.

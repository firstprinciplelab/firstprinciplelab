# **RawNode Reactive — `offline-queue.js` Documentation**

## **CHAPTER 17 — Production Deployment & Operational Playbook**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **17.1. Purpose of This Chapter**

This chapter turns everything from the previous chapters into a practical **production operating model**.

You’ll learn how to deploy `offline-queue.js` in a real application with:

* a safe singleton setup
* predictable namespace/versioning
* production-grade HTTP dispatch
* idempotency discipline
* queue health monitoring
* retry/backoff wakeups
* graceful shutdown patterns
* environment-specific presets
* operational runbooks for common incidents

This chapter does **not** introduce new APIs. It only composes the confirmed public API:

```js
createOfflineQueue({
  namespace,
  storage,
  mode,
  sliceMs,
  lanes,
  caps,
  rate,
  http,
  ws,
  merge,
  plugins,
});
```

…and the returned queue instance:

```js
queue.enqueue();
queue.pause();
queue.resume();
queue.flush();
queue.clear();
queue.on();
queue.off();
queue.use();
queue.signals;
queue.setQueueScheduler();
queue.info();
queue.stats();
queue.withDomGate();
```

---

# **17.2. The Production Mindset**

An offline queue is not “just a helper.” In production, it becomes part of your application’s delivery pipeline.

That means it should be treated like infrastructure:

* It needs **namespacing**
* It needs **observability**
* It needs **rate limits**
* It needs **idempotency**
* It needs **safe payload rules**
* It needs **fallback behavior**
* It needs **testing**
* It needs **incident procedures**

The core principle:

> **The queue may retry. The server must tolerate replay. The UI must explain delay.**

If those three are true, your offline queue becomes a strength instead of a hidden risk.

---

# **17.3. Recommended Production Architecture**

A good production setup usually has one module that owns the queue instance.

## **17.3.1. Create one queue singleton**

```js
// resources/assets/js/app/offlineQueue.js
import { createOfflineQueue } from "../reactive/libs/offline-queue.js";

export const offlineQueue = createOfflineQueue({
  namespace: "myapp:v1",
  storage: "indexeddb",

  mode: "raf",
  sliceMs: 8,

  lanes: {
    high: { concurrency: 4 },
    normal: { concurrency: 2 },
    low: { concurrency: 1 },
  },

  caps: {
    maxItems: 1000,
    maxBytes: 8 * 1024 * 1024,
  },

  rate: {
    perSec: 5,
    burst: 10,
  },

  http: {
    dispatcher: null,
    idempotencyHeader: "Idempotency-Key",
  },

  ws: {
    dispatcher: null,
    ackTimeoutMs: 1500,
    maxRedeliveries: 3,
    jitter: [30, 120],
  },

  merge: null,
  plugins: [],
});
```

Then import this singleton everywhere:

```js
import { offlineQueue } from "./offlineQueue.js";

await offlineQueue.enqueue({
  kind: "http",
  payload: {
    url: "/api/activity",
    method: "POST",
    headers: { "content-type": "application/json" },
    body: { action: "clicked-save", at: Date.now() },
  },
});
```

## **17.3.2. Why singleton ownership matters**

A singleton gives you:

* one namespace policy
* one rate limit policy
* one observability setup
* one place to install plugins
* one place to enforce payload rules
* fewer duplicate dispatch risks inside a single tab

> Warning
> Multiple queue instances using the same persistent namespace can load the same persisted jobs. If you create multiple instances in the same page, make sure you understand the duplicate-dispatch implications.

---

# **17.4. Namespace Strategy**

The `namespace` option scopes:

* localStorage key
* IndexedDB database name
* BroadcastChannel name

A production namespace should include enough information to avoid collisions.

## **17.4.1. Recommended namespace format**

```js
const namespace = "myapp:offlineq:v1";
```

Good namespace examples:

```js
"rawnode-admin:offlineq:v1"
"shopfront:checkout:v2"
"crm:activity-sync:v1"
"analytics:events:v3"
```

Poor namespace examples:

```js
"default"       // too generic for production
"queue"         // too broad
"test"          // risky if accidentally shipped
"user"          // unclear and collision-prone
```

## **17.4.2. Version your namespace intentionally**

Use namespace versioning when the persisted job shape changes.

Example:

```js
createOfflineQueue({
  namespace: "myapp:offlineq:v2",
  storage: "indexeddb",
});
```

This avoids mixing old persisted jobs with a new dispatcher contract.

> Tip
> Namespace versioning is the simplest safe migration strategy. Old queues remain in browser storage, but the new app stops reading them.

---

# **17.5. Production HTTP Dispatcher Pattern**

The built-in HTTP dispatcher is useful and simple, but production apps often need:

* URL allowlisting
* CSRF headers
* auth refresh handling
* permanent error handling
* structured logging
* payload validation

Use a custom HTTP dispatcher when you need those controls.

## **17.5.1. Safe production HTTP dispatcher**

```js
function createProductionHttpDispatcher({
  allowedOrigins = [location.origin],
  csrfTokenProvider = () => null,
  onPermanentError = () => {},
} = {}) {
  return async function productionHttpDispatcher(job, httpCfg) {
    const payload = job.payload || {};
    const rawUrl = payload.url || payload.href;

    if (!rawUrl) {
      return { ok: false, error: "no_url" };
    }

    const url = new URL(rawUrl, location.origin);

    if (!allowedOrigins.includes(url.origin)) {
      return { ok: true, acked: true, blocked: true, reason: "blocked_origin" };
    }

    const headers = {
      ...(payload.headers || {}),
    };

    headers["content-type"] ||= "application/json";

    if (httpCfg?.idempotencyHeader) {
      headers[httpCfg.idempotencyHeader] = String(job.meta.idempotencyKey || job.id);
    }

    const csrf = csrfTokenProvider();
    if (csrf) {
      headers["x-csrf-token"] = csrf;
    }

    const method = String(payload.method || "POST").toUpperCase();

    const body =
      payload.body == null
        ? undefined
        : typeof payload.body === "string"
          ? payload.body
          : JSON.stringify(payload.body);

    const res = await fetch(url.toString(), {
      method,
      headers,
      body,
      credentials: payload.credentials || "same-origin",
    });

    // Success
    if (res.status >= 200 && res.status < 300) {
      return { ok: true, acked: true, status: res.status };
    }

    // Idempotent replay accepted
    if (res.status === 409 || res.status === 412) {
      return { ok: true, acked: true, status: res.status };
    }

    // Retry-worthy statuses
    if (res.status === 429 || res.status >= 500) {
      return { ok: false, error: `http_${res.status}` };
    }

    // Permanent client-side/application error.
    // Ack it so it does not retry forever, but report it.
    onPermanentError(job, res.status);

    return {
      ok: true,
      acked: true,
      status: res.status,
      permanentError: true,
    };
  };
}
```

Use it:

```js
import { createOfflineQueue } from "../reactive/libs/offline-queue.js";

export const offlineQueue = createOfflineQueue({
  namespace: "myapp:offlineq:v1",
  storage: "indexeddb",

  http: {
    idempotencyHeader: "Idempotency-Key",
    dispatcher: createProductionHttpDispatcher({
      allowedOrigins: [location.origin],
      csrfTokenProvider() {
        return document.querySelector('meta[name="csrf-token"]')?.content || null;
      },
      onPermanentError(job, status) {
        console.warn("[offlineq] permanent HTTP error", {
          id: job.id,
          status,
          kind: job.kind,
        });
      },
    }),
  },
});
```

## **17.5.2. Why permanent 4xx often should ack**

The default dispatcher treats most non-2xx statuses as failures. That means a `400`, `401`, `403`, or `404` can retry until `maxAttempts`.

In production, that may be undesirable.

For many APIs:

* `400` means malformed request
* `401` means auth/session issue
* `403` means forbidden
* `404` means resource missing

Retrying those may not help.

A custom dispatcher can classify permanent failures as “complete” by returning:

```js
{ ok: true, acked: true, permanentError: true }
```

This removes the item from the queue while still letting you log or alert.

---

# **17.6. Idempotency Policy**

Every mutating queued job should have a stable idempotency key.

## **17.6.1. Basic policy**

Use:

```js
meta: {
  idempotencyKey: "domain-specific-stable-key"
}
```

Examples:

```js
meta: {
  idempotencyKey: `order:${orderDraftId}:submit`
}
```

```js
meta: {
  idempotencyKey: `profile:${userId}:save:${revision}`
}
```

```js
meta: {
  idempotencyKey: `comment:${clientGeneratedCommentId}`
}
```

## **17.6.2. Do not rely only on random generated ids for critical operations**

The queue automatically generates an id when you do not provide one. That is convenient, but a generated id is not always the best idempotency key.

For critical operations, prefer a key derived from your domain:

```js
await offlineQueue.enqueue({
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

This lets the server recognize the same logical action even if the app reloads or recreates queue items.

---

# **17.7. Backoff Wake Policy**

The queue exposes `signals.backoffUntil`, but it does not install a guaranteed internal timer that wakes exactly at that timestamp.

In production, if deterministic retries matter, install a wake helper.

## **17.7.1. Production backoff wake helper**

```js
import { subscribe } from "../reactive/libs/effect-shim.js";
import { offlineQueue } from "./offlineQueue.js";

let backoffTimer = null;

subscribe(offlineQueue.signals.backoffUntil, (timestamp) => {
  if (backoffTimer) {
    clearTimeout(backoffTimer);
    backoffTimer = null;
  }

  const nextAt = Number(timestamp) || 0;
  if (!nextAt) return;

  const delay = Math.max(0, nextAt - Date.now());

  backoffTimer = setTimeout(() => {
    offlineQueue.flush().catch((err) => {
      console.warn("[offlineq] flush after backoff failed", err);
    });
  }, delay + 10);
});
```

## **17.7.2. Why add 10ms?**

The `+ 10` buffer avoids edge cases where the timer fires at the exact same millisecond as `nextAt`, but `Date.now()` inside the queue still reports a value slightly before the retry deadline.

---

# **17.8. Visibility and Page Lifecycle Policy**

Queue draining is page-runtime work. That means you may want different behavior depending on tab visibility.

## **17.8.1. Pause while hidden, resume when visible**

```js
import { offlineQueue } from "./offlineQueue.js";

document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    offlineQueue.pause();
  } else {
    offlineQueue.resume();
  }
});
```

This is useful for UI-first apps where background tabs should not compete for bandwidth.

## **17.8.2. Keep syncing while hidden**

For apps where background delivery matters more than battery or bandwidth, do **not** pause on hidden tabs.

Instead, use lower concurrency and rate limits:

```js
createOfflineQueue({
  storage: "indexeddb",
  namespace: "myapp:offlineq:v1",

  lanes: {
    high: { concurrency: 2 },
    normal: { concurrency: 1 },
    low: { concurrency: 1 },
  },

  rate: {
    perSec: 2,
    burst: 4,
  },

  mode: "idle",
  sliceMs: 8,
});
```

---

# **17.9. Observability Setup**

A production queue should emit diagnostics without leaking sensitive payloads.

## **17.9.1. Redacted queue logging plugin**

```js
function summarizeJob(job) {
  return {
    id: job.id,
    kind: job.kind,
    priority: job.meta?.priority,
    attempts: job.meta?.attempts,
    maxAttempts: job.meta?.maxAttempts,
    tags: job.meta?.tags || [],
    dedupeKey: job.meta?.dedupeKey || null,
  };
}

export const offlineQueueLoggingPlugin = {
  onItemEnqueue(job) {
    console.debug("[offlineq] enqueue", summarizeJob(job));
  },

  onItemDispatch(job) {
    console.debug("[offlineq] dispatch", summarizeJob(job));
  },

  onItemAck(job) {
    console.debug("[offlineq] ack", summarizeJob(job));
  },

  onItemRetry(job, info) {
    console.warn("[offlineq] retry", {
      job: summarizeJob(job),
      retryAt: info.retryAt,
      error: info.error ? String(info.error) : null,
    });
  },

  onItemDrop(job, info) {
    console.error("[offlineq] drop", {
      job: summarizeJob(job),
      reason: info.reason,
      error: info.error ? String(info.error) : null,
    });
  },

  onError(err, job) {
    console.error("[offlineq] error", {
      job: summarizeJob(job),
      error: String(err),
    });
  },
};
```

Install it:

```js
import { createOfflineQueue } from "../reactive/libs/offline-queue.js";
import { offlineQueueLoggingPlugin } from "./offlineQueueLoggingPlugin.js";

export const offlineQueue = createOfflineQueue({
  namespace: "myapp:offlineq:v1",
  storage: "indexeddb",
  plugins: [offlineQueueLoggingPlugin],
});
```

## **17.9.2. Metrics snapshot interval**

```js
import { offlineQueue } from "./offlineQueue.js";

setInterval(() => {
  const info = offlineQueue.info();
  const stats = offlineQueue.stats();

  console.debug("[offlineq] health", {
    online: info.online,
    storage: info.storage,
    lanes: info.lanes,
    inFlight: info.inFlight,
    scheduler: info.scheduler,
    queuedTotal: stats.queuedTotal,
    retries: stats.retries,
    dropped: stats.dropped,
    ackLatencyAvgMs: stats.ackLatencyAvgMs,
  });
}, 10_000);
```

> Warning
> Do not log full payloads in production. Payloads may contain user data, URLs, or internal metadata.

---

# **17.10. UI Status Widget for Production Apps**

A small status widget helps users understand when work is queued or delayed.

## **17.10.1. Minimal status model**

```js
import { effect } from "../reactive/libs/effect-shim.js";
import { offlineQueue } from "./offlineQueue.js";

const status = document.querySelector("[data-offline-queue-status]");

effect(() => {
  const size = offlineQueue.signals.size();
  const inFlight = offlineQueue.signals.inFlight();
  const flushing = offlineQueue.signals.isFlushing();
  const lastError = offlineQueue.signals.lastError();

  if (!status) return;

  if (size === 0 && inFlight === 0) {
    status.textContent = "";
    status.hidden = true;
    return;
  }

  status.hidden = false;

  if (lastError) {
    status.textContent = `Sync pending (${size} queued, ${inFlight} sending). Last error: ${lastError.error}`;
    return;
  }

  if (flushing || inFlight > 0) {
    status.textContent = `Syncing… ${size} queued, ${inFlight} sending`;
    return;
  }

  status.textContent = `${size} item(s) waiting to sync`;
});
```

HTML:

```html
<div data-offline-queue-status hidden></div>
```

## **17.10.2. UX guidance**

Use clear language:

* “Saved locally. Will sync when online.”
* “Syncing…”
* “Still trying. Your changes are queued.”
* “Some changes could not be delivered.”

Avoid vague language:

* “Error”
* “Failed”
* “Broken”
* “Unknown state”

The queue gives you enough state to explain what’s happening.

---

# **17.11. Payload Governance**

Production queues should have rules about what can be enqueued.

## **17.11.1. Recommended payload validator**

```js
function validateQueuePayload(item) {
  if (!item || typeof item !== "object") {
    throw new Error("Queue item must be an object.");
  }

  if (!item.kind) {
    throw new Error("Queue item requires kind.");
  }

  if (item.kind === "http") {
    const url = item.payload?.url || item.payload?.href;
    if (!url) {
      throw new Error("HTTP queue item requires payload.url or payload.href.");
    }
  }

  if (item.meta?.priority) {
    const allowed = new Set(["high", "normal", "low"]);
    if (!allowed.has(item.meta.priority)) {
      throw new Error(`Invalid queue priority: ${item.meta.priority}`);
    }
  }

  return item;
}
```

Use it in a wrapper:

```js
import { offlineQueue } from "./offlineQueue.js";

export async function enqueueSafe(item) {
  validateQueuePayload(item);
  return offlineQueue.enqueue(item);
}
```

## **17.11.2. Why wrap `enqueue()`?**

The raw queue is intentionally flexible. A wrapper lets your application enforce:

* allowed endpoints
* required idempotency keys
* max payload size by domain
* required tags
* safe priorities
* default TTL

---

# **17.12. Domain-Specific Queue Helpers**

Instead of calling `queue.enqueue()` everywhere, create intent-based helper functions.

## **17.12.1. Example: queue analytics event**

```js
import { offlineQueue } from "./offlineQueue.js";

export function queueAnalyticsEvent(type, data = {}) {
  return offlineQueue.enqueue({
    kind: "http",
    payload: {
      url: "/api/analytics/events",
      method: "POST",
      headers: { "content-type": "application/json" },
      body: {
        type,
        data,
        at: Date.now(),
      },
    },
    meta: {
      priority: "low",
      tags: ["analytics"],
      maxAttempts: 3,
      expiresAt: Date.now() + 60 * 60 * 1000,
    },
  });
}
```

## **17.12.2. Example: queue profile update**

```js
import { offlineQueue } from "./offlineQueue.js";

export function queueProfileUpdate(userId, patch, revision) {
  return offlineQueue.enqueue({
    kind: "http",
    payload: {
      url: `/api/users/${encodeURIComponent(userId)}`,
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: patch,
    },
    meta: {
      priority: "high",
      dedupeKey: `profile:${userId}`,
      idempotencyKey: `profile:${userId}:${revision}`,
      tags: ["profile", "user-write"],
      maxAttempts: 8,
    },
  });
}
```

## **17.12.3. Example: queue draft save with merge**

```js
import { createOfflineQueue } from "../reactive/libs/offline-queue.js";

function approxBytes(value) {
  try {
    return JSON.stringify(value).length;
  } catch {
    return 0;
  }
}

export const draftQueue = createOfflineQueue({
  namespace: "myapp:drafts:v1",
  storage: "indexeddb",

  merge(existing, incoming) {
    const payload = {
      ...existing.payload,
      body: {
        ...(existing.payload?.body || {}),
        ...(incoming.payload?.body || {}),
      },
    };

    return {
      ...existing,
      payload,
      meta: {
        ...existing.meta,
        bytes: approxBytes(payload),
      },
    };
  },
});

export function queueDraftSave(documentId, patch) {
  return draftQueue.enqueue({
    kind: "http",
    payload: {
      url: `/api/documents/${encodeURIComponent(documentId)}/draft`,
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: patch,
    },
    meta: {
      priority: "normal",
      dedupeKey: `draft:${documentId}`,
      idempotencyKey: `draft:${documentId}`,
      tags: ["draft"],
      maxAttempts: 10,
    },
  });
}
```

---

# **17.13. Incident Runbooks**

Production queues need simple runbooks for common failures.

---

## **17.13.1. Incident: Queue size keeps growing**

### Symptoms

* `signals.size()` increases over time
* `stats().retries` increases
* few or no `ack` events

### Likely causes

* network offline
* API returning 429/5xx
* dispatcher misconfigured
* auth expired
* rate limit too strict
* `payload.url` missing or blocked

### Immediate checks

```js
console.log(offlineQueue.info());
console.log(offlineQueue.stats());
console.log(offlineQueue.signals.lastError());
```

### Recommended response

1. Check `info().online`.
2. Check `signals.lastError()`.
3. Attach event logging for `retry`, `drop`, and `error`.
4. Verify endpoint availability.
5. Verify auth/CSRF headers.
6. If the problem is permanent 4xx, use a custom dispatcher that acks permanent errors.

---

## **17.13.2. Incident: Jobs are being dropped**

### Symptoms

* `drop` event fires frequently
* `stats().dropped` counters increase

### Possible drop reasons

* `"ttl"` — expired before delivery
* `"attempts"` — reached max attempts
* `"capacity"` — queue item cap pressure
* `"bytes"` — queue byte cap pressure

### Debug handler

```js
offlineQueue.on("drop", ({ item, info }) => {
  console.warn("[offlineq drop]", {
    id: item.id,
    kind: item.kind,
    reason: info.reason,
    attempts: item.meta.attempts,
    maxAttempts: item.meta.maxAttempts,
    tags: item.meta.tags,
    error: info.error ? String(info.error) : null,
  });
});
```

### Recommended response

* For `ttl`: increase TTL or reduce backlog.
* For `attempts`: fix dispatcher/API failure or increase `maxAttempts`.
* For `capacity`: raise `caps.maxItems` or add dedupe/merge.
* For `bytes`: reduce payload size or raise `caps.maxBytes`.

---

## **17.13.3. Incident: Duplicate server operations**

### Symptoms

* duplicate orders
* duplicate messages
* repeated analytics events
* repeated writes after reload

### Likely causes

* missing server idempotency
* multi-tab dispatch
* app creates multiple queue instances
* unstable idempotency keys

### Recommended response

1. Verify the request includes the configured idempotency header.
2. Verify the server actually enforces idempotency.
3. Use stable `meta.idempotencyKey`.
4. Avoid creating multiple same-namespace queue instances.
5. Consider a single-tab leader pattern outside this module if strict once-only dispatch is required.

---

## **17.13.4. Incident: Queue appears stuck after retry**

### Symptoms

* `signals.size()` > 0
* `signals.inFlight()` === 0
* `signals.backoffUntil()` is in the past or near future
* no dispatch occurs

### Likely cause

The queue exposes backoff as a signal but does not guarantee a wake timer at `nextAt`.

### Recommended response

Install the backoff wake helper from §17.7.

---

# **17.14. Deployment Presets**

## **17.14.1. General web app preset**

```js
export const offlineQueue = createOfflineQueue({
  namespace: "myapp:offlineq:v1",
  storage: "indexeddb",

  mode: "raf",
  sliceMs: 8,

  lanes: {
    high: { concurrency: 4 },
    normal: { concurrency: 2 },
    low: { concurrency: 1 },
  },

  caps: {
    maxItems: 1000,
    maxBytes: 8 * 1024 * 1024,
  },

  rate: {
    perSec: 5,
    burst: 10,
  },

  http: {
    dispatcher: null,
    idempotencyHeader: "Idempotency-Key",
  },
});
```

---

## **17.14.2. Low-bandwidth mobile preset**

```js
export const offlineQueue = createOfflineQueue({
  namespace: "myapp:offlineq:v1",
  storage: "indexeddb",

  mode: "idle",
  sliceMs: 8,

  lanes: {
    high: { concurrency: 2 },
    normal: { concurrency: 1 },
    low: { concurrency: 1 },
  },

  caps: {
    maxItems: 500,
    maxBytes: 3 * 1024 * 1024,
  },

  rate: {
    perSec: 2,
    burst: 4,
  },
});
```

---

## **17.14.3. Analytics-only preset**

```js
export const analyticsQueue = createOfflineQueue({
  namespace: "myapp:analytics:v1",
  storage: "indexeddb",

  mode: "idle",
  sliceMs: 6,

  lanes: {
    high: { concurrency: 1 },
    normal: { concurrency: 1 },
    low: { concurrency: 1 },
  },

  caps: {
    maxItems: 2000,
    maxBytes: 2 * 1024 * 1024,
  },

  rate: {
    perSec: 3,
    burst: 10,
  },
});
```

Recommended analytics enqueue:

```js
export function trackQueued(type, data) {
  return analyticsQueue.enqueue({
    kind: "http",
    payload: {
      url: "/api/analytics",
      method: "POST",
      headers: { "content-type": "application/json" },
      body: { type, data, at: Date.now() },
    },
    meta: {
      priority: "low",
      tags: ["analytics"],
      maxAttempts: 3,
      expiresAt: Date.now() + 60 * 60 * 1000,
    },
  });
}
```

---

# **17.15. Final Production Checklist**

Before shipping, verify:

## **Reliability**

* [ ] Every important job has a stable `idempotencyKey`.
* [ ] The server enforces idempotency.
* [ ] Retry/backoff values are intentional.
* [ ] Permanent errors are classified correctly.
* [ ] `maxAttempts` is appropriate per job type.

## **Persistence**

* [ ] `namespace` is unique and versioned.
* [ ] `indexeddb` is used for large/durable queues.
* [ ] `localstorage` is only used for small/simple queues.
* [ ] Sensitive payloads are not persisted.

## **Performance**

* [ ] `lanes` concurrency matches backend capacity.
* [ ] `rate` prevents replay storms.
* [ ] `caps` prevents unbounded growth.
* [ ] `dedupeKey` + `merge()` are used where only the latest state matters.
* [ ] Scheduler mode matches app needs (`raf`/`idle` for UI-heavy apps).

## **Observability**

* [ ] `retry`, `drop`, and `error` are logged.
* [ ] Logs redact payload data.
* [ ] `queue.info()` and `queue.stats()` are available in diagnostics.
* [ ] UI communicates queued/syncing state to users.

## **Operational Safety**

* [ ] Backoff wake helper is installed if deterministic retries matter.
* [ ] Multi-tab duplicate dispatch is safe.
* [ ] Queue instances are centralized.
* [ ] Test namespaces do not overlap with production namespaces.

---

# **17.16. Summary**

A production-ready Offline Queue deployment is not just:

```js
createOfflineQueue();
```

It is a complete operating model:

* stable namespace
* durable storage
* idempotent server contracts
* safe dispatcher rules
* bounded concurrency
* bounded rate
* bounded storage
* observable lifecycle
* user-visible sync state
* incident runbooks

With these pieces in place, `offline-queue.js` becomes a reliable delivery layer for offline-tolerant RawNode Reactive applications.

---

Reply: **“Begin Chapter 18”** to continue.

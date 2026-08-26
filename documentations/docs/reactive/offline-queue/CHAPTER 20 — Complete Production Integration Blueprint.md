# **RawNode Reactive — `offline-queue.js` Documentation**

## **CHAPTER 20 — Complete Production Integration Blueprint**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **20.1. Purpose of This Chapter**

This chapter brings the entire documentation together into a complete, production-ready integration blueprint.

You’ll build a realistic Offline Queue setup with:

* a centralized queue singleton
* safe HTTP dispatching
* stable idempotency keys
* payload validation
* dedupe + merge for “latest wins” workloads
* backoff wake scheduling
* queue health logging
* UI status binding
* domain-specific enqueue helpers
* safe cleanup utilities

This is not a new API surface. Every example uses the confirmed public module API:

```js
import { createOfflineQueue } from "./offline-queue.js";
```

And the returned queue methods:

```js
queue.enqueue();
queue.pause();
queue.resume();
queue.flush();
queue.clear();
queue.on();
queue.off();
queue.use();
queue.info();
queue.stats();
queue.setQueueScheduler();
queue.signals;
```

---

# **20.2. The Final Architecture**

A production Offline Queue integration should usually be split into small files:

```txt
app/
├─ offline/
│  ├─ offlineQueue.js          // creates the singleton
│  ├─ dispatcher.js            // safe HTTP dispatcher
│  ├─ backoffWake.js           // deterministic retry wake helper
│  ├─ loggingPlugin.js         // redacted diagnostics
│  ├─ validators.js            // enqueue payload validation
│  ├─ statusWidget.js          // UI binding
│  └─ jobs.js                  // domain-specific enqueue helpers
```

The goal is to avoid scattering raw `queue.enqueue(...)` calls everywhere.

Instead, your app calls domain helpers:

```js
queueProfileUpdate(userId, patch, revision);
queueAnalyticsEvent("button_click", { id: "save" });
queueDraftSave(documentId, patch);
```

This keeps queue usage consistent, safe, and easy to test.

---

# **20.3. `dispatcher.js` — Safe HTTP Dispatcher**

The default HTTP dispatcher is useful, but production apps often need stricter control.

This dispatcher adds:

* same-origin URL enforcement
* idempotency header forwarding
* JSON body handling
* retry classification
* permanent error acknowledgement
* optional CSRF header support

```js
// app/offline/dispatcher.js

export function createSafeHttpDispatcher({
  allowedOrigins = [location.origin],
  csrfTokenProvider = () => null,
  onPermanentError = () => {},
  onBlockedOrigin = () => {},
} = {}) {
  return async function safeHttpDispatcher(job, httpCfg) {
    const payload = job.payload || {};
    const rawUrl = payload.url || payload.href;

    if (!rawUrl) {
      return { ok: false, error: "no_url" };
    }

    let url;

    try {
      url = new URL(rawUrl, location.origin);
    } catch {
      return { ok: false, error: "invalid_url" };
    }

    if (!allowedOrigins.includes(url.origin)) {
      onBlockedOrigin(job, url);

      // Ack instead of retrying forever.
      // The job is considered complete because it is unsafe to send.
      return {
        ok: true,
        acked: true,
        blocked: true,
        reason: "blocked_origin",
      };
    }

    const headers = {
      ...(payload.headers || {}),
    };

    headers["content-type"] ||= "application/json";

    if (httpCfg && httpCfg.idempotencyHeader) {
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

    let res;

    try {
      res = await fetch(url.toString(), {
        method,
        headers,
        body,
        credentials: payload.credentials || "same-origin",
      });
    } catch (err) {
      return { ok: false, error: err };
    }

    if (res.status >= 200 && res.status < 300) {
      return { ok: true, acked: true, status: res.status };
    }

    // Idempotent replay responses are treated as complete.
    if (res.status === 409 || res.status === 412) {
      return { ok: true, acked: true, status: res.status };
    }

    // Retry-worthy responses.
    if (res.status === 429 || res.status >= 500) {
      return { ok: false, error: `http_${res.status}` };
    }

    // Permanent client/application error.
    // Ack it so it does not retry forever, but surface it to your app.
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

---

# **20.4. `loggingPlugin.js` — Redacted Diagnostics Plugin**

Plugins can see full jobs, so production logging must avoid printing full payloads.

```js
// app/offline/loggingPlugin.js

function summarizeJob(job) {
  return {
    id: job.id,
    kind: job.kind,
    priority: job.meta?.priority,
    attempts: job.meta?.attempts,
    maxAttempts: job.meta?.maxAttempts,
    dedupeKey: job.meta?.dedupeKey || null,
    tags: job.meta?.tags || [],
  };
}

export function createOfflineQueueLoggingPlugin({
  debug = false,
  warn = console.warn.bind(console),
  error = console.error.bind(console),
} = {}) {
  return {
    onItemEnqueue(job) {
      if (debug) {
        console.debug("[offlineq] enqueue", summarizeJob(job));
      }
    },

    onItemDispatch(job) {
      if (debug) {
        console.debug("[offlineq] dispatch", summarizeJob(job));
      }
    },

    onItemAck(job) {
      if (debug) {
        console.debug("[offlineq] ack", summarizeJob(job));
      }
    },

    onItemRetry(job, info) {
      warn("[offlineq] retry", {
        job: summarizeJob(job),
        retryAt: info?.retryAt,
        error: info?.error ? String(info.error) : null,
      });
    },

    onItemDrop(job, info) {
      error("[offlineq] drop", {
        job: summarizeJob(job),
        reason: info?.reason,
        error: info?.error ? String(info.error) : null,
      });
    },

    onError(err, job) {
      error("[offlineq] error", {
        job: summarizeJob(job),
        error: String(err),
      });
    },

    onDrain() {
      if (debug) {
        console.debug("[offlineq] drain");
      }
    },
  };
}
```

> Warning
> Do not log full `payload.body` values in production unless you have reviewed the data handling implications.

---

# **20.5. `validators.js` — Safe Enqueue Validation**

The queue itself is intentionally flexible. Your app should be stricter.

```js
// app/offline/validators.js

const VALID_PRIORITIES = new Set(["high", "normal", "low"]);

export function validateOfflineJob(item) {
  if (!item || typeof item !== "object") {
    throw new Error("Offline job must be an object.");
  }

  if (!item.kind) {
    throw new Error("Offline job requires a kind.");
  }

  if (item.kind === "http") {
    const payload = item.payload || {};
    const url = payload.url || payload.href;

    if (!url) {
      throw new Error("HTTP offline job requires payload.url or payload.href.");
    }

    const method = String(payload.method || "POST").toUpperCase();

    if (!["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
      throw new Error(`Unsupported offline HTTP method: ${method}`);
    }
  }

  if (item.kind === "ws") {
    const payload = item.payload || {};
    const event = payload.event || payload.name || payload.topic;

    if (!event) {
      throw new Error("WS offline job requires payload.event, payload.name, or payload.topic.");
    }
  }

  const priority = item.meta?.priority;

  if (priority && !VALID_PRIORITIES.has(priority)) {
    throw new Error(`Invalid offline queue priority: ${priority}`);
  }

  return item;
}

export function assertIdempotencyKey(item, reason = "Queued mutation requires meta.idempotencyKey.") {
  if (!item.meta || !item.meta.idempotencyKey) {
    throw new Error(reason);
  }

  return item;
}
```

---

# **20.6. `offlineQueue.js` — Central Singleton**

This is the main production queue module.

It composes:

* `createOfflineQueue`
* safe dispatcher
* redacted logging plugin
* merge strategy
* complete nested options (avoids shallow merge surprises)

```js
// app/offline/offlineQueue.js

import { createOfflineQueue } from "../../reactive/libs/offline-queue.js";
import { createSafeHttpDispatcher } from "./dispatcher.js";
import { createOfflineQueueLoggingPlugin } from "./loggingPlugin.js";

function approxBytes(value) {
  try {
    return JSON.stringify(value).length;
  } catch {
    return 0;
  }
}

function mergeLatestWins(existing, incoming) {
  const payload = {
    ...(existing.payload || {}),
    ...(incoming.payload || {}),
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
      // Keep the existing id and createdAt.
      // Update byte accounting for the new payload shape.
      bytes: approxBytes(payload),
      tags: Array.from(
        new Set([
          ...(existing.meta?.tags || []),
          ...(incoming.meta?.tags || []),
        ])
      ),
    },
  };
}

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
    idempotencyHeader: "Idempotency-Key",
    dispatcher: createSafeHttpDispatcher({
      allowedOrigins: [location.origin],

      csrfTokenProvider() {
        return document.querySelector('meta[name="csrf-token"]')?.content || null;
      },

      onPermanentError(job, status) {
        console.warn("[offlineq] permanent HTTP error", {
          id: job.id,
          status,
          tags: job.meta?.tags || [],
        });
      },

      onBlockedOrigin(job, url) {
        console.warn("[offlineq] blocked queued request origin", {
          id: job.id,
          origin: url.origin,
        });
      },
    }),
  },

  ws: {
    dispatcher: null,
    ackTimeoutMs: 1500,
    maxRedeliveries: 3,
    jitter: [30, 120],
  },

  merge: mergeLatestWins,

  plugins: [
    createOfflineQueueLoggingPlugin({
      debug: false,
    }),
  ],
});
```

---

# **20.7. `backoffWake.js` — Deterministic Retry Wake Helper**

The queue exposes `signals.backoffUntil`, but it does not install a guaranteed timer for retry deadlines.

This helper adds one.

```js
// app/offline/backoffWake.js

import { subscribe } from "../../reactive/libs/effect-shim.js";
import { offlineQueue } from "./offlineQueue.js";

let timer = null;

export function installOfflineQueueBackoffWake() {
  return subscribe(offlineQueue.signals.backoffUntil, (timestamp) => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }

    const nextAt = Number(timestamp) || 0;
    if (!nextAt) return;

    const delay = Math.max(0, nextAt - Date.now());

    timer = setTimeout(() => {
      offlineQueue.flush().catch((err) => {
        console.warn("[offlineq] scheduled flush failed", err);
      });
    }, delay + 10);
  });
}
```

Use it once during app startup:

```js
import { installOfflineQueueBackoffWake } from "./offline/backoffWake.js";

installOfflineQueueBackoffWake();
```

---

# **20.8. `statusWidget.js` — User-Facing Queue Status**

Signals make it easy to show sync status.

```js
// app/offline/statusWidget.js

import { effect } from "../../reactive/libs/effect-shim.js";
import { offlineQueue } from "./offlineQueue.js";

export function mountOfflineQueueStatus(el) {
  if (!el) return () => {};

  const stop = effect(() => {
    const size = offlineQueue.signals.size();
    const inFlight = offlineQueue.signals.inFlight();
    const isFlushing = offlineQueue.signals.isFlushing();
    const lastError = offlineQueue.signals.lastError();
    const backoffUntil = offlineQueue.signals.backoffUntil();

    if (size === 0 && inFlight === 0) {
      el.hidden = true;
      el.textContent = "";
      return;
    }

    el.hidden = false;

    if (lastError) {
      el.textContent = `Sync pending: ${size} queued, ${inFlight} sending. Last error: ${lastError.error}`;
      return;
    }

    if (inFlight > 0 || isFlushing) {
      el.textContent = `Syncing… ${size} queued, ${inFlight} sending`;
      return;
    }

    if (backoffUntil && Date.now() < backoffUntil) {
      const seconds = Math.max(1, Math.ceil((backoffUntil - Date.now()) / 1000));
      el.textContent = `Waiting to retry… ${size} queued. Next attempt in ~${seconds}s`;
      return;
    }

    el.textContent = `${size} item(s) waiting to sync`;
  });

  return stop;
}
```

HTML:

```html
<div data-offline-queue-status hidden></div>
```

Startup:

```js
import { mountOfflineQueueStatus } from "./offline/statusWidget.js";

mountOfflineQueueStatus(document.querySelector("[data-offline-queue-status]"));
```

---

# **20.9. `jobs.js` — Domain-Specific Enqueue Helpers**

Raw `enqueue()` calls should be rare in application code. Prefer typed helper functions.

## **20.9.1. Shared safe enqueue wrapper**

```js
// app/offline/jobs.js

import { offlineQueue } from "./offlineQueue.js";
import { validateOfflineJob, assertIdempotencyKey } from "./validators.js";

export async function enqueueSafe(item, { requireIdempotency = false } = {}) {
  validateOfflineJob(item);

  if (requireIdempotency) {
    assertIdempotencyKey(item);
  }

  const id = await offlineQueue.enqueue(item);

  if (!id) {
    throw new Error("Offline queue rejected the job.");
  }

  return id;
}
```

---

## **20.9.2. Queue profile update**

```js
export function queueProfileUpdate(userId, patch, revision) {
  return enqueueSafe(
    {
      kind: "http",
      payload: {
        url: `/api/users/${encodeURIComponent(userId)}`,
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: {
          patch,
          revision,
        },
      },
      meta: {
        priority: "high",
        dedupeKey: `profile:${userId}`,
        idempotencyKey: `profile:${userId}:revision:${revision}`,
        tags: ["profile", "user-write"],
        maxAttempts: 8,
        backoff: { baseMs: 500, factor: 2, jitter: [50, 200] },
      },
    },
    { requireIdempotency: true }
  );
}
```

---

## **20.9.3. Queue analytics event**

```js
export function queueAnalyticsEvent(type, data = {}) {
  return enqueueSafe({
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
      backoff: { baseMs: 1000, factor: 2, jitter: [100, 500] },
    },
  });
}
```

---

## **20.9.4. Queue draft save**

```js
export function queueDraftSave(documentId, patch) {
  return enqueueSafe(
    {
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
        tags: ["draft", "latest-wins"],
        maxAttempts: 10,
        backoff: { baseMs: 700, factor: 2, jitter: [100, 300] },
      },
    },
    { requireIdempotency: true }
  );
}
```

---

## **20.9.5. Queue WebSocket event**

```js
export function queueWsEvent(ws, event, data, idempotencyKey) {
  return enqueueSafe(
    {
      kind: "ws",
      payload: {
        ws,
        event,
        data,
      },
      meta: {
        priority: "high",
        idempotencyKey,
        tags: ["ws"],
        maxAttempts: 5,
        backoff: { baseMs: 500, factor: 2, jitter: [50, 200] },
      },
    },
    { requireIdempotency: true }
  );
}
```

---

# **20.10. `health.js` — Diagnostics and Support Snapshot**

A support snapshot helps debug user reports.

```js
// app/offline/health.js

import { offlineQueue } from "./offlineQueue.js";

export function getOfflineQueueHealthSnapshot() {
  const info = offlineQueue.info();
  const stats = offlineQueue.stats();

  return {
    time: new Date().toISOString(),

    online: info.online,
    storage: info.storage,
    lanes: info.lanes,
    inFlight: info.inFlight,
    scheduler: info.scheduler,

    signals: {
      size: offlineQueue.signals.size(),
      inFlight: offlineQueue.signals.inFlight(),
      isFlushing: offlineQueue.signals.isFlushing(),
      backoffUntil: offlineQueue.signals.backoffUntil(),
      lastError: offlineQueue.signals.lastError(),
    },

    stats: {
      queuedTotal: stats.queuedTotal,
      retries: stats.retries,
      dropped: stats.dropped,
      bytesQueued: stats.bytesQueued,
      bytesAcked: stats.bytesAcked,
      ackLatencyAvgMs: stats.ackLatencyAvgMs,
    },
  };
}
```

Example use:

```js
console.table(getOfflineQueueHealthSnapshot());
```

---

# **20.11. `startup.js` — Bootstrapping Everything**

This is how a browser app might install the queue system at startup.

```js
// app/startup.js

import { offlineQueue } from "./offline/offlineQueue.js";
import { installOfflineQueueBackoffWake } from "./offline/backoffWake.js";
import { mountOfflineQueueStatus } from "./offline/statusWidget.js";
import { getOfflineQueueHealthSnapshot } from "./offline/health.js";

export function bootOfflineQueue() {
  installOfflineQueueBackoffWake();

  mountOfflineQueueStatus(
    document.querySelector("[data-offline-queue-status]")
  );

  window.addEventListener("online", () => {
    offlineQueue.resume();
    offlineQueue.flush().catch(() => {});
  });

  window.addEventListener("beforeunload", () => {
    // This does not cancel in-flight work.
    // It simply avoids starting new dispatches during page shutdown.
    offlineQueue.pause();
  });

  if (location.search.includes("offlineq-debug=1")) {
    window.__offlineQueue = offlineQueue;
    window.__offlineQueueHealth = getOfflineQueueHealthSnapshot;

    console.info("[offlineq] debug globals installed:", {
      queue: "__offlineQueue",
      health: "__offlineQueueHealth()",
    });
  }
}
```

HTML:

```html
<div data-offline-queue-status hidden></div>

<script type="module">
  import { bootOfflineQueue } from "/assets/js/app/startup.js";

  bootOfflineQueue();
</script>
```

---

# **20.12. Full Usage Example**

Once the integration is installed, app code stays clean.

```js
import {
  queueProfileUpdate,
  queueAnalyticsEvent,
  queueDraftSave,
} from "./offline/jobs.js";

document.querySelector("#save-profile").addEventListener("click", async () => {
  const userId = "user-123";
  const revision = Date.now();

  await queueProfileUpdate(
    userId,
    {
      displayName: document.querySelector("#display-name").value,
    },
    revision
  );
});

document.querySelector("#save-draft").addEventListener("click", async () => {
  await queueDraftSave("doc-456", {
    title: document.querySelector("#title").value,
    body: document.querySelector("#body").value,
  });
});

document.addEventListener("click", (event) => {
  const target = event.target.closest("[data-track]");
  if (!target) return;

  queueAnalyticsEvent("click", {
    id: target.getAttribute("data-track"),
  }).catch(() => {});
});
```

---

# **20.13. Production Behavior Walkthrough**

When the user clicks “Save Profile”:

1. `queueProfileUpdate(...)` creates an HTTP job.
2. `enqueueSafe(...)` validates it.
3. `offlineQueue.enqueue(...)` normalizes it.
4. The queue assigns it to the `high` lane.
5. The queue persists it to IndexedDB.
6. The queue broadcasts a best-effort cross-tab wake.
7. The drain scheduler starts a cooperative slice.
8. The HTTP dispatcher sends it with an idempotency header.
9. If the server returns success, the queue deletes it.
10. The queue emits `ack` and `progress`.
11. The status widget updates from signals.
12. If it fails, the queue schedules backoff and emits `retry`.
13. The backoff wake helper schedules the next `flush()`.

This is the complete Offline Queue loop in production form.

---

# **20.14. Final Review Checklist for the Blueprint**

Before copying this blueprint into your app, confirm:

## **Environment**

* [ ] `offline-queue.js`, `effect-shim.js`, `directives.js`, and optional `defer-dom.js` paths resolve correctly.
* [ ] The app loads these files as ES modules or through a bundler that preserves semantics.
* [ ] IndexedDB works in your target browsers.

## **Queue**

* [ ] Namespace is unique and versioned.
* [ ] Persistent storage is intentionally chosen.
* [ ] Concurrency and rate limits match backend capacity.
* [ ] Caps match expected backlog size.

## **HTTP**

* [ ] URL allowlisting is correct.
* [ ] CSRF headers are included if required.
* [ ] Permanent 4xx errors are classified intentionally.
* [ ] Backend idempotency is implemented.

## **Jobs**

* [ ] Important jobs have stable `idempotencyKey`.
* [ ] “Latest wins” jobs have `dedupeKey`.
* [ ] Payloads do not contain secrets.
* [ ] TTL is set for disposable work.

## **Observability**

* [ ] Retry/drop/error paths are logged.
* [ ] Payloads are redacted in logs.
* [ ] UI shows queued/syncing state.
* [ ] Health snapshot is available for support/debugging.

---

# **20.15. Summary**

This chapter provided a complete Offline Queue integration blueprint:

* a safe dispatcher
* redacted logging plugin
* singleton queue module
* deterministic backoff wake helper
* user-facing status widget
* domain-specific enqueue helpers
* diagnostics snapshot
* startup wiring
* production review checklist

This is the recommended shape for using `offline-queue.js` in a real RawNode Reactive application: centralize the queue, validate jobs, make replay safe, observe everything, and keep the UI honest about sync state.

---

Reply: **“Begin Chapter 21”** to continue.

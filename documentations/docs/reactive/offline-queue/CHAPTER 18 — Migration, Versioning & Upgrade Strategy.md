# **RawNode Reactive — `offline-queue.js` Documentation**

## **CHAPTER 18 — Migration, Versioning & Upgrade Strategy**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **18.1. Purpose of This Chapter**

This chapter explains how to safely evolve applications that use `offline-queue.js`.

Offline queues are different from normal runtime utilities because they can persist work across:

* page reloads
* browser restarts
* app deployments
* JavaScript bundle changes
* backend API changes

That means your queue configuration is not only runtime state. It is also part of your **application data contract**.

This chapter covers:

* namespace versioning
* persisted payload compatibility
* safe upgrade strategies
* schema evolution
* dispatcher migration
* old queue cleanup
* rollback safety
* what the module does **not** provide as migration API

---

# **18.2. The Core Rule: Persisted Jobs Are a Contract**

When you enqueue a job, the queue may store it in `localStorage` or IndexedDB.

A persisted job contains:

```js
{
  id,
  kind,
  payload,
  meta
}
```

That job might be dispatched seconds later — or days later — depending on browser usage, network state, retries, and max attempts.

So this payload:

```js
await queue.enqueue({
  kind: "http",
  payload: {
    url: "/api/profile",
    method: "PATCH",
    body: { displayName: "Ada" }
  },
  meta: {
    idempotencyKey: "profile:user-123:rev-8"
  }
});
```

is not just “temporary JavaScript data.”

It is a **durable contract** between:

* the current frontend version
* future frontend versions
* the backend endpoint
* the queue dispatcher
* the persistence adapter

> Warning
> If you change payload shape, endpoint behavior, or dispatcher assumptions without a migration strategy, old queued jobs may fail, retry, or be dropped after `maxAttempts`.

---

# **18.3. Namespace Versioning Is the Safest Migration Tool**

The module does not expose a first-class migration API for persisted jobs.

There is no public method like:

```js
queue.all()
queue.migrate()
queue.export()
queue.import()
```

So the safest upgrade strategy is usually:

```js
createOfflineQueue({
  namespace: "myapp:offlineq:v2",
  storage: "indexeddb",
});
```

Instead of continuing to read old persisted jobs from:

```js
"myapp:offlineq:v1"
```

## **18.3.1. When to bump the namespace**

Bump the namespace when you change any of these:

* job payload schema
* endpoint URL strategy
* HTTP method semantics
* idempotency key format
* expected `meta.tags`
* dispatcher classification rules
* backend idempotency behavior
* queue purpose

### Example: v1 → v2

```js
// v1
export const queue = createOfflineQueue({
  namespace: "myapp:offlineq:v1",
  storage: "indexeddb",
});
```

```js
// v2
export const queue = createOfflineQueue({
  namespace: "myapp:offlineq:v2",
  storage: "indexeddb",
});
```

This prevents the new dispatcher from accidentally processing old jobs with outdated payload assumptions.

---

# **18.4. Version Payloads Explicitly**

Namespace versioning protects the storage boundary. Payload versioning protects the dispatcher boundary.

Recommended payload shape:

```js
await queue.enqueue({
  kind: "http",
  payload: {
    version: 2,
    url: "/api/profile",
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: {
      userId: "user-123",
      patch: { displayName: "Ada" }
    }
  },
  meta: {
    priority: "high",
    idempotencyKey: "profile:user-123:rev-8",
    tags: ["profile", "v2"]
  }
});
```

Then your dispatcher can classify versions intentionally.

```js
const queue = createOfflineQueue({
  namespace: "myapp:offlineq:v2",
  storage: "indexeddb",

  http: {
    idempotencyHeader: "Idempotency-Key",

    async dispatcher(job, httpCfg) {
      const p = job.payload || {};

      if (p.version !== 2) {
        // Treat unknown/old payloads as complete so they do not retry forever.
        return {
          ok: true,
          acked: true,
          ignored: true,
          reason: "unsupported_payload_version",
        };
      }

      const headers = { ...(p.headers || {}) };

      if (httpCfg?.idempotencyHeader) {
        headers[httpCfg.idempotencyHeader] = String(job.meta.idempotencyKey || job.id);
      }

      const res = await fetch(p.url, {
        method: p.method || "POST",
        headers,
        body: p.body == null ? undefined : JSON.stringify(p.body),
        credentials: p.credentials || "same-origin",
      });

      if (res.status >= 200 && res.status < 300) return { ok: true, acked: true };
      if (res.status === 409 || res.status === 412) return { ok: true, acked: true };
      if (res.status === 429 || res.status >= 500) return { ok: false, error: `http_${res.status}` };

      return { ok: true, acked: true, permanentError: true, status: res.status };
    },
  },
});
```

> Tip
> Payload versioning and namespace versioning are complementary. Use both for high-value queues.

---

# **18.5. Migration Strategies**

There are three practical strategies.

---

## **18.5.1. Strategy A — Hard Namespace Cutover**

This is the safest and simplest strategy.

### What you do

* Create a new queue namespace.
* Stop reading old persisted jobs.
* Let old storage remain until browser storage cleanup or manual cleanup.

```js
export const queue = createOfflineQueue({
  namespace: "myapp:offlineq:v2",
  storage: "indexeddb",
});
```

### Best for

* breaking API changes
* new backend contracts
* rewritten dispatchers
* changed payload schema
* high risk of old jobs being invalid

### Tradeoff

Old jobs from the previous namespace will not be sent by the new queue instance.

> Note
> This is often acceptable if old queued work is low priority, stale, or unsafe to replay under the new contract.

---

## **18.5.2. Strategy B — Backward-Compatible Dispatcher**

This strategy keeps the same namespace but makes the dispatcher understand multiple payload versions.

```js
const queue = createOfflineQueue({
  namespace: "myapp:offlineq:v1",
  storage: "indexeddb",

  http: {
    idempotencyHeader: "Idempotency-Key",

    async dispatcher(job, httpCfg) {
      const p = job.payload || {};

      if (p.version === 1 || p.version == null) {
        return dispatchV1(job, httpCfg);
      }

      if (p.version === 2) {
        return dispatchV2(job, httpCfg);
      }

      return { ok: true, acked: true, ignored: true, reason: "unknown_version" };
    },
  },
});

async function dispatchV1(job, httpCfg) {
  const p = job.payload || {};

  const headers = { ...(p.headers || {}) };
  if (httpCfg?.idempotencyHeader) {
    headers[httpCfg.idempotencyHeader] = String(job.meta.idempotencyKey || job.id);
  }

  const res = await fetch(p.url, {
    method: p.method || "POST",
    headers,
    body: p.body == null ? undefined : JSON.stringify(p.body),
    credentials: p.credentials || "same-origin",
  });

  if (res.ok || res.status === 409 || res.status === 412) {
    return { ok: true, acked: true };
  }

  if (res.status === 429 || res.status >= 500) {
    return { ok: false, error: `http_${res.status}` };
  }

  return { ok: true, acked: true, permanentError: true, status: res.status };
}

async function dispatchV2(job, httpCfg) {
  const p = job.payload || {};

  const headers = { ...(p.headers || {}) };
  if (httpCfg?.idempotencyHeader) {
    headers[httpCfg.idempotencyHeader] = String(job.meta.idempotencyKey || job.id);
  }

  const res = await fetch(p.url, {
    method: p.method || "POST",
    headers,
    body: p.body == null ? undefined : JSON.stringify(p.body),
    credentials: p.credentials || "same-origin",
  });

  if (res.ok || res.status === 409 || res.status === 412) {
    return { ok: true, acked: true };
  }

  return { ok: false, error: `http_${res.status}` };
}
```

### Best for

* minor payload changes
* gradual rollout
* queues with important pending work
* deployments where old jobs must still complete

### Tradeoff

The dispatcher becomes more complex.

---

## **18.5.3. Strategy C — Dual Queue Window**

Use two queues temporarily:

* old queue drains old jobs
* new queue accepts new jobs

```js
export const oldQueue = createOfflineQueue({
  namespace: "myapp:offlineq:v1",
  storage: "indexeddb",
  http: {
    dispatcher: oldDispatcher,
    idempotencyHeader: "Idempotency-Key",
  },
});

export const newQueue = createOfflineQueue({
  namespace: "myapp:offlineq:v2",
  storage: "indexeddb",
  http: {
    dispatcher: newDispatcher,
    idempotencyHeader: "Idempotency-Key",
  },
});
```

New writes go only to `newQueue`:

```js
export function queueProfileUpdate(userId, patch) {
  return newQueue.enqueue({
    kind: "http",
    payload: {
      version: 2,
      url: `/api/users/${encodeURIComponent(userId)}`,
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: { patch },
    },
    meta: {
      priority: "high",
      idempotencyKey: `profile:${userId}:v2`,
      tags: ["profile", "v2"],
    },
  });
}
```

The old queue is allowed to drain naturally:

```js
oldQueue.on("drain", () => {
  console.log("Old offline queue namespace drained.");
});
```

### Best for

* preserving old important work
* gradual migration
* production cutovers where data loss is unacceptable

### Tradeoff

Two queue instances can increase complexity and duplicate network activity. Use clear namespaces and monitoring.

---

# **18.6. Cleaning Up Old Queues**

The public queue API does not expose a direct “delete this namespace” helper.

But cleanup is possible in environment-specific ways.

## **18.6.1. localStorage cleanup**

If the old queue used `storage: "localstorage"`, the key is predictable:

```js
localStorage.removeItem("rnr:offlineq:myapp:offlineq:v1");
```

Because the key format is:

```js
`rnr:offlineq:${namespace}`
```

> Warning
> Only remove old storage after you are certain old queued work no longer needs to be delivered.

---

## **18.6.2. IndexedDB cleanup**

If the old queue used `storage: "indexeddb"`, the database name is:

```js
`rnr_offlineq_${namespace}`
```

So you can delete it manually:

```js
function deleteOfflineQueueDatabase(namespace) {
  if (typeof indexedDB === "undefined") return Promise.resolve(false);

  return new Promise((resolve, reject) => {
    const req = indexedDB.deleteDatabase(`rnr_offlineq_${namespace}`);

    req.onsuccess = () => resolve(true);
    req.onerror = () => reject(req.error);
    req.onblocked = () => {
      console.warn("Offline queue DB delete blocked. Close other tabs using this queue.");
      resolve(false);
    };
  });
}

// Example:
await deleteOfflineQueueDatabase("myapp:offlineq:v1");
```

> Note
> IndexedDB deletion can be blocked if other tabs still hold the database open.

---

# **18.7. Migration Safety With Tags**

`meta.tags` are not interpreted by the core queue except for your own code. But they are useful for:

* filtering with `queue.clear({ filter })`
* debugging
* logging
* migration classification
* drop analysis

## **18.7.1. Add migration tags to jobs**

```js
await queue.enqueue({
  kind: "http",
  payload: {
    version: 2,
    url: "/api/profile",
    method: "PATCH",
    body: { displayName: "Ada" },
  },
  meta: {
    tags: ["profile", "schema:v2"],
    idempotencyKey: "profile:user-123:v2",
  },
});
```

## **18.7.2. Clear queued items by tag**

```js
await queue.clear({
  filter(job) {
    return job.meta?.tags?.includes("schema:v1");
  },
});
```

> Warning
> `clear({ filter })` deletes queued items when the filter returns `true`. It does not delete in-flight jobs.

---

# **18.8. Rollback Strategy**

A rollback is when you deploy an older frontend after a newer version has already enqueued newer jobs.

This can be dangerous if both versions share the same namespace.

## **18.8.1. Rollback-safe namespace rule**

Use versioned namespaces:

```js
"myapp:offlineq:v1"
"myapp:offlineq:v2"
```

If you roll back from v2 to v1:

* v1 reads only v1 jobs
* v2 jobs remain stored but inactive
* no old dispatcher tries to process unknown v2 payloads

This is usually safer than sharing one namespace forever.

## **18.8.2. Rollback-safe dispatcher rule**

If you must share a namespace, make the dispatcher reject unknown future payloads safely:

```js
async function dispatcher(job) {
  const version = job.payload?.version || 1;

  if (version > 1) {
    // This older app cannot safely dispatch future jobs.
    // Acking removes it. Returning false would retry until maxAttempts.
    return {
      ok: true,
      acked: true,
      ignored: true,
      reason: "future_payload_version",
    };
  }

  return dispatchKnownV1(job);
}
```

> Warning
> Acking unknown future jobs means they will be removed. Only do this if it is safer than retrying or dispatching incorrectly.

---

# **18.9. Backend Contract Migration**

Frontend queue migration is only half of the story.

The backend must also support replay.

## **18.9.1. Backend should accept old idempotency keys**

If old jobs may still dispatch after deployment, the backend should recognize old idempotency key formats.

Example formats:

```txt
profile:user-123:rev-8
profile:user-123:v2:rev-8
```

During migration, support both until old queues drain.

## **18.9.2. Backend should tolerate duplicate submissions**

The queue is at-least-once.

Your backend should handle:

* duplicate POSTs
* duplicate WS events
* retry after timeout
* retry after user refresh
* multi-tab duplicate dispatch

## **18.9.3. Backend should classify permanent errors clearly**

If the backend returns permanent client errors, decide whether the frontend dispatcher should:

* retry
* ack and log
* drop by `maxAttempts`
* send to a separate error-reporting endpoint

The built-in dispatcher retries non-2xx except `409`/`412`, so custom classification is often a production requirement.

---

# **18.10. Migration Checklist**

Use this checklist before changing queue behavior.

## **18.10.1. Before deploying a new queue version**

* [ ] Did the payload shape change?
* [ ] Did endpoint URLs change?
* [ ] Did idempotency key format change?
* [ ] Did the dispatcher classification change?
* [ ] Did max attempts/backoff expectations change?
* [ ] Did persistence storage change?
* [ ] Should the namespace be bumped?
* [ ] Can old jobs still be safely dispatched?
* [ ] Is rollback safe?

## **18.10.2. If you keep the same namespace**

* [ ] Dispatcher supports old and new payloads.
* [ ] Unknown payload versions are handled safely.
* [ ] Backend supports old and new idempotency formats.
* [ ] Logs include payload version and tags.
* [ ] Drop/retry rates are monitored after deployment.

## **18.10.3. If you bump the namespace**

* [ ] New jobs use the new namespace.
* [ ] Old queued work can be abandoned or drained separately.
* [ ] Cleanup plan exists for old storage.
* [ ] Rollback behavior is understood.
* [ ] Users are informed if old queued work may not sync.

---

# **18.11. Example: Full Versioned Queue Module**

This is a production-friendly pattern.

```js
// offlineQueue.v2.js
import { createOfflineQueue } from "../reactive/libs/offline-queue.js";

const QUEUE_SCHEMA_VERSION = 2;

function makeIdempotencyKey(type, id, revision) {
  return `${type}:${id}:v${QUEUE_SCHEMA_VERSION}:rev:${revision}`;
}

function makeHttpDispatcher() {
  return async function dispatcher(job, httpCfg) {
    const p = job.payload || {};

    if (p.version !== QUEUE_SCHEMA_VERSION) {
      return {
        ok: true,
        acked: true,
        ignored: true,
        reason: "unsupported_payload_version",
      };
    }

    const url = new URL(p.url, location.origin);

    if (url.origin !== location.origin) {
      return {
        ok: true,
        acked: true,
        blocked: true,
        reason: "blocked_origin",
      };
    }

    const headers = { ...(p.headers || {}) };

    if (httpCfg?.idempotencyHeader) {
      headers[httpCfg.idempotencyHeader] = String(job.meta.idempotencyKey || job.id);
    }

    const res = await fetch(url.toString(), {
      method: p.method || "POST",
      headers,
      body: p.body == null ? undefined : JSON.stringify(p.body),
      credentials: p.credentials || "same-origin",
    });

    if (res.status >= 200 && res.status < 300) return { ok: true, acked: true };
    if (res.status === 409 || res.status === 412) return { ok: true, acked: true };
    if (res.status === 429 || res.status >= 500) return { ok: false, error: `http_${res.status}` };

    return { ok: true, acked: true, permanentError: true, status: res.status };
  };
}

export const offlineQueue = createOfflineQueue({
  namespace: `myapp:offlineq:v${QUEUE_SCHEMA_VERSION}`,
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
    dispatcher: makeHttpDispatcher(),
    idempotencyHeader: "Idempotency-Key",
  },
});

export function queueProfileUpdate(userId, patch, revision) {
  return offlineQueue.enqueue({
    kind: "http",
    payload: {
      version: QUEUE_SCHEMA_VERSION,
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
      idempotencyKey: makeIdempotencyKey("profile", userId, revision),
      tags: ["profile", `schema:v${QUEUE_SCHEMA_VERSION}`],
      maxAttempts: 8,
    },
  });
}
```

---

# **18.12. Summary**

Migration is where offline queues become serious.

The safest rules are:

* Treat queued payloads as durable contracts.
* Version your namespaces.
* Version your payloads.
* Use stable idempotency keys.
* Make dispatchers backward-compatible when old jobs must survive.
* Use new namespaces for breaking changes.
* Never assume persisted jobs belong to the current frontend version.
* Plan rollback behavior before deploying.

`offline-queue.js` gives you the primitives: storage, retries, signals, events, hooks, and dispatchers.

Your application owns the migration policy.

---

Reply: **“Begin Chapter 19”** to continue.

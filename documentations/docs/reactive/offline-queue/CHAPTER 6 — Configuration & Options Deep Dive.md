# **RawNode Reactive — offline-queue.js Documentation**

## **CHAPTER 6 — Configuration & Options Deep Dive**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **6.1. Purpose: Why Configuration Matters for Offline Queues**

`createOfflineQueue(opts)` is intentionally “small surface, high leverage.”

A good offline queue is *not* just “retry later” — it’s a careful balance of:

* **Persistence** (memory vs `localStorage` vs IndexedDB)
* **Responsiveness** (time-sliced draining and yielding)
* **Fairness** (priority lanes + aging)
* **Safety** (idempotency keys, crash-safe pre-commit, TTL)
* **Backpressure** (caps + rate limiting)
* **DX hooks** (plugins + events + signals)

This chapter documents **every `opts` field**, how defaults are computed, and the configuration gotchas that matter in production. Defaults and option names are taken directly from the module source. 

---

# **6.2. The Configuration Model: Shallow Merge (Important!)**

`createOfflineQueue(opts)` builds `cfg` like this:

* A **default object** is defined.
* Then `Object.assign(defaults, opts)` is applied. 

That means:

✅ Confirmed

* **Top-level keys** override defaults as expected.

⚠️ Needs careful handling

* **Nested objects are NOT deep-merged.** If you pass `opts.rate` or `opts.lanes`, you are replacing the entire object.

> ⚠️ Warning
> Because `cfg` is built with a shallow merge, you must provide *complete* nested objects for certain options (`lanes`, `rate`, often `http`/`ws`), otherwise you can accidentally create invalid runtime states. 

### **6.2.1. Example: What Shallow Merge Means**

```js
import { createOfflineQueue } from "./offline-queue.js";

// ❌ Risky: replaces cfg.rate entirely; cfg.rate.burst becomes undefined
// and token math may break.
const q = createOfflineQueue({
  rate: { perSec: 10 },
});
```

Instead:

```js
import { createOfflineQueue } from "./offline-queue.js";

// ✅ Safe: provide both keys
const q = createOfflineQueue({
  rate: { perSec: 10, burst: 20 },
});
```

Why? Because the token bucket uses both `cfg.rate.perSec` and `cfg.rate.burst` (including `Math.min(cfg.rate.burst, ...)`). If `burst` is missing, that math can turn tokens into `NaN` and effectively stall dispatch. 

---

# **6.3. Full Options Reference (Exhaustive)**

## **6.3.1. `createOfflineQueue(opts)` Defaults (Source of Truth)**

These are the defaults applied when `opts` omits a field: 

```js
{
  namespace: "default",
  storage: "memory",
  mode: DEFAULT_SCHED_MODE,
  sliceMs: DEFAULT_SLICE_MS,
  lanes: { high: { concurrency: 4 }, normal: { concurrency: 2 }, low: { concurrency: 1 } },
  caps: { maxItems: 1000, maxBytes: 8 * 1024 * 1024 },
  rate: { perSec: Infinity, burst: Infinity },
  http: { dispatcher: null, idempotencyHeader: "Idempotency-Key" },
  ws: { dispatcher: null, ackTimeoutMs: 1500, maxRedeliveries: 3, jitter: [30, 120] },
  merge: null,
  plugins: [],
}
```

## **6.3.2. Options Table**

| Option      | Type                                                    |                                Default | Meaning                                    | Notes                                                                                          |
| ----------- | ------------------------------------------------------- | -------------------------------------: | ------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| `namespace` | `string`                                                |                            `"default"` | Namespaces persistence + cross-tab channel | Affects storage key and BroadcastChannel name.                                                 |
| `storage`   | `"memory" \| "localstorage" \| "indexeddb"`             |                             `"memory"` | Persistence adapter selection              | Falls back to memory if the environment lacks the API.                                         |
| `mode`      | `"microtask" \| "raf" \| "idle"`                        | from directive policy or `"microtask"` | Cooperative scheduling yield strategy      | Default is read from directives scheduler policy (see §6.4).                                   |
| `sliceMs`   | `number`                                                |           from directive budget or `7` | Per-slice time budget for draining         | Also syncs to defer-dom policy (if available).                                                 |
| `lanes`     | `{ high, normal, low }`                                 |                `{4,2,1}` concurrencies | Per-priority lane concurrency              | Provide all three keys (shallow merge).                                                        |
| `caps`      | `{ maxItems, maxBytes }`                                |                         `{1000, 8MiB}` | Capacity + memory pressure control         | Enqueue may evict old jobs or reject.                                                          |
| `rate`      | `{ perSec, burst }`                                     |                               `{∞, ∞}` | Token bucket rate limiting                 | Provide both keys (shallow merge).                                                             |
| `http`      | `{ dispatcher, idempotencyHeader }`                     |            `{null, "Idempotency-Key"}` | HTTP dispatcher config                     | Dispatcher is called as `fn(job, cfg.http)`.                                                   |
| `ws`        | `{ dispatcher, ackTimeoutMs, maxRedeliveries, jitter }` |               `{null,1500,3,[30,120]}` | WS dispatcher config                       | Default dispatcher uses `ackTimeoutMs`; other fields are currently unused by core (see §6.9).  |
| `merge`     | `(existing, next) => QueueItem \| false`                |                                 `null` | Dedupe merge strategy                      | Only used when `meta.dedupeKey` collides.                                                      |
| `plugins`   | `Array<object>`                                         |                                   `[]` | Lifecycle hook objects                     | Hook calls never throw; returning `false` can veto some paths.                                 |

---

# **6.4. Scheduler Defaults: Policy Sharing with `directives.js`**

A key design choice: **Offline Queue scheduling defaults are aligned with directive scheduling defaults.**

At module load time, offline-queue reads directive scheduler policy:

* `DEFAULT_SCHED_MODE = DIR_POLICY.mode || "microtask"`
* `DEFAULT_SLICE_MS = DIR_POLICY.budgetMs || 7` 

In `directives.js`, the default policy is:

* `{ mode: "microtask", budgetMs: 7 }` 

✅ Confirmed

* If directives exports `getDirectiveSchedulerPolicy()`, offline-queue uses it.
* Otherwise it falls back to `"microtask"` and `7`.

> Note
> Offline-queue reads the directive policy **once at module evaluation**, not per `createOfflineQueue()` call. If you want offline-queue to inherit a custom directive policy, set that policy *before importing* `offline-queue.js` (see below). 

### **6.4.1. Aligning Defaults (Top-Level Await / Dynamic Import)**

```js
import { setDirectiveSchedulerPolicy } from "./directives.js";

// ✅ Set policy first
setDirectiveSchedulerPolicy({ mode: "idle", budgetMs: 10 });

// ✅ Then import offline-queue so it picks up the policy at module init
const { createOfflineQueue } = await import("./offline-queue.js");

const queue = createOfflineQueue();
console.log(queue.info().scheduler); // { mode: 'idle', sliceMs: 10 } (expected)
```

---

# **6.5. `mode` + `sliceMs`: Choosing Responsiveness vs Throughput**

## **6.5.1. `mode`**

Supported modes: `"microtask" | "raf" | "idle"` (confirmed by scheduler validation). 

* **`microtask`**

  * Yields via an already-resolved Promise (fastest throughput).
  * Best for: background sync, low UI sensitivity.
* **`raf`**

  * Yields on `requestAnimationFrame` when available.
  * Best for: UI-heavy apps that must preserve frame budget.
* **`idle`**

  * Yields on `requestIdleCallback` when available.
  * Best for: “do it when the browser has time” behavior.

## **6.5.2. `sliceMs`**

`sliceMs` sets the **maximum time budget per drain slice**. The queue repeatedly runs the slice loop until:

* the slice budget is exhausted, or
* `stepSlice()` reports no more work. 

### Recommended `sliceMs` presets

> Tip
> These are *recommended* usage patterns; the queue does not enforce them. Your app’s CPU profile is the deciding factor.

* **UI-first (smoothness)**: `mode: "raf"`, `sliceMs: 6–10`
* **Battery-friendly**: `mode: "idle"`, `sliceMs: 7–12`
* **Throughput-first**: `mode: "microtask"`, `sliceMs: 10–20`

### Example: change scheduler at runtime

```js
import { createOfflineQueue } from "./offline-queue.js";

const queue = createOfflineQueue({ mode: "raf", sliceMs: 8 });

// Later (e.g., user opened a heavy page)
queue.setQueueScheduler({ mode: "idle", sliceMs: 10 });
```

✅ Confirmed: `setQueueScheduler({ mode, sliceMs })` calls into the cooperative scheduler. 

---

# **6.6. `storage` + `namespace`: Persistence Strategy**

## **6.6.1. Storage adapters**

`storage` supports:

* `"memory"` (default)
* `"localstorage"`
* `"indexeddb"` 

Adapter selection is environment-safe:

* If you request `"indexeddb"` but IndexedDB is missing → it silently falls back.
* If you request `"localstorage"` but `localStorage` is missing → it silently falls back. 

### Memory store

* Map-backed in-memory store. 
* Lost on refresh/navigation.
* Great for: unit tests, ephemeral queues, SSR-safe usage.

### LocalStorage store

* Stores jobs as a JSON array under key: `rnr:offlineq:${namespace}`. 
* Every `put/update/del` reads and rewrites the array (simple, but can be costly).

> Warning
> Use `"localstorage"` only for **small queues**. Large queues mean large JSON rewrites, which can become slow and may hit quota limits.

### IndexedDB store

* DB name: `rnr_offlineq_${namespace}` (version `1`). 
* Object store `jobs` keyed by `id`.
* Creates indexes (best-effort): `meta.nextAt` and `meta.priority`. 

✅ Confirmed: the queue loads persisted jobs on startup by `store.all()` and rebuilds lanes/dedupe. 

## **6.6.2. `namespace` impacts more than storage**

`namespace` also scopes:

* BroadcastChannel name: `rnr:offlineq:${namespace}` (if supported). 

If your app has multiple independent queues, always set distinct namespaces:

```js
import { createOfflineQueue } from "./offline-queue.js";

const analyticsQ = createOfflineQueue({
  namespace: "analytics-v1",
  storage: "indexeddb",
});

const writesQ = createOfflineQueue({
  namespace: "writes-v1",
  storage: "indexeddb",
});
```

---

# **6.7. `lanes`: Priority & Concurrency Tuning**

The queue maintains three priority lanes internally:

* `high`
* `normal`
* `low` 

Defaults: `{ high: 4, normal: 2, low: 1 }` concurrency. 

> ⚠️ Warning
> Because `lanes` is shallow-merged, you should always provide **all three lane objects** if you override it. 

### Safe override example

```js
import { createOfflineQueue } from "./offline-queue.js";

const queue = createOfflineQueue({
  lanes: {
    high: { concurrency: 8 },
    normal: { concurrency: 4 },
    low: { concurrency: 2 },
  },
});
```

### How to think about lane concurrency

* Higher concurrency improves throughput but can:

  * increase server load
  * saturate client bandwidth
  * create more simultaneous in-flight work (memory pressure)
* The queue enforces concurrency **per lane** (`inLane[lane] < cfg.lanes[...].concurrency`). 

---

# **6.8. `caps`: Preventing Unbounded Growth (maxItems / maxBytes)**

Defaults:

* `caps.maxItems = 1000`
* `caps.maxBytes = 8 * 1024 * 1024` (8 MiB) 

Bytes are estimated as: `JSON.stringify(payload).length` (best-effort). 

## **6.8.1. What happens when caps are exceeded?**

On enqueue:

* If `maxBytes` would be exceeded:

  * the queue tries to **evict oldest items** starting in the **low** lane, then normal.
  * if it can’t free enough, the new item is rejected and enqueue returns `""`. 

* If `maxItems` would be exceeded:

  * it evicts one oldest item (low → normal → high).
  * if it can’t evict, the new item is rejected and enqueue returns `""`. 

### Practical guidance

* Use `maxBytes` when payload sizes vary (e.g., “sync a blob of edits”).
* Use `maxItems` when payloads are small but volume can spike (e.g., analytics events).

---

# **6.9. `rate`: Token Bucket Rate Limiting**

Defaults: infinite throughput:

* `rate.perSec = Infinity`
* `rate.burst = Infinity` 

When finite, the queue uses a token bucket:

* `burst` initializes tokens.
* `perSec` refills tokens over time.
* Each dispatch consumes 1 token. 

> ⚠️ Warning
> Always provide both `perSec` and `burst` if you set `rate`, because both are used in token math. Shallow merge makes partial overrides risky. 

### Example: 5 requests/sec with burst up to 10

```js
import { createOfflineQueue } from "./offline-queue.js";

const queue = createOfflineQueue({
  rate: { perSec: 5, burst: 10 },
});
```

---

# **6.10. `http` Configuration: Idempotency & Custom Dispatch**

Defaults:

* `http.dispatcher = null` (meaning: use built-in fetch dispatcher)
* `http.idempotencyHeader = "Idempotency-Key"` 

✅ Confirmed: For HTTP jobs, dispatch is:

* `cfg.http.dispatcher` if it’s a function
* otherwise `defaultHttpDispatcher` (built-in). 

✅ Confirmed: The dispatcher is called with **two arguments**:

```js
fn(job, cfg.http)
```



### 6.10.1. Built-in HTTP behavior (important for config)

Built-in dispatcher:

* Requires `payload.url` or `payload.href`
* Sets `idempotencyHeader` if configured, using `job.meta.idempotencyKey || job.id`
* Treats `2xx`, `409`, `412` as success/acked
* Treats everything else as failure (including `4xx`), which will retry until max attempts. 

> Tip
> If you want “don’t retry on `4xx`”, supply a custom dispatcher that classifies errors explicitly.

### Example: Custom HTTP dispatcher that drops on 4xx

```js
import { createOfflineQueue } from "./offline-queue.js";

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
        method: String(p.method || "POST").toUpperCase(),
        headers,
        body: p.body == null ? undefined : (typeof p.body === "string" ? p.body : JSON.stringify(p.body)),
        credentials: p.credentials || "same-origin",
      });

      // ✅ Treat 4xx (except 429) as "acked" so it leaves the queue.
      if (res.status >= 200 && res.status < 300) return { ok: true, acked: true };
      if (res.status === 409 || res.status === 412) return { ok: true, acked: true };
      if (res.status >= 400 && res.status < 500 && res.status !== 429) return { ok: true, acked: true };

      return { ok: false, error: `http_${res.status}` };
    },
  },
});
```

---

# **6.11. `ws` Configuration: Ack Timeout and Optional Ack Bridge**

Defaults: 

* `ws.dispatcher = null` → use built-in
* `ws.ackTimeoutMs = 1500`
* `ws.maxRedeliveries = 3`
* `ws.jitter = [30, 120]`

✅ Confirmed: WS dispatcher is also called as:

```js
fn(job, cfg.ws)
```



## **6.11.1. What the built-in WS dispatcher actually uses**

From the code path:

* It reads `payload.ws` or `globalThis.__rawnodeWS`. 
* It reads event name from `payload.event || payload.name || payload.topic`. 
* If `ws.emitALO` exists, it uses it with `{ deadlineMs: wsCfg.ackTimeoutMs | 0 || 1500 }`. 
* Else if `ws.emitAck` exists, it awaits and uses the boolean. 
* Else it falls back to `ws.emit(...)` fire-and-forget.
* Else, if `ws.send(...)` exists (native WS), it sends a JSON packet and optionally posts an ack to `wsCfg.ackBridgeUrl`. 

🧪 Experimental / optional

* `ws.ackBridgeUrl` is not listed in the JSDoc options, but the default WS dispatcher checks for it and uses it. 

✅ Confirmed but currently unused by core

* `ws.maxRedeliveries` and `ws.jitter` exist in defaults, but **no core logic references them** in the provided module. They may be intended for custom WS dispatchers or future logic. 

---

# **6.12. `merge`: Dedupe Strategy Configuration**

Dedupe is driven by **per-item** `meta.dedupeKey`. When a new job is enqueued:

* If `dedupeKey` is already present:

  * If `cfg.merge` is a function:

    * It calls `cfg.merge(existing, normalizedNew)`
    * If the merge returns `false`, the new item is ignored.
    * Otherwise it replaces the existing item and persists via `store.update(existing.id, merged)`. 

> ⚠️ Warning
> If you return a merged item, keep the existing `id`. The code updates the store under `existing.id` and expects the dedupe map to still match that identity. 

### Example: Merge “latest payload wins” with preserved identity

```js
import { createOfflineQueue } from "./offline-queue.js";

const queue = createOfflineQueue({
  merge(existing, next) {
    return {
      ...existing,
      payload: next.payload,            // latest wins
      meta: {
        ...existing.meta,
        // preserve id + createdAt; update nextAt if you want
        nextAt: Math.min(existing.meta.nextAt || 0, next.meta.nextAt || 0) || 0,
      },
    };
  },
});
```

---

# **6.13. `plugins`: Lifecycle Hook Configuration**

Plugins are small objects with optional hook functions. Internally:

* Hooks are called through a bus that **never throws**.
* If a hook returns `false`, `bus.call(...)` returns `false` and may veto a path (notably `onCustomDispatch`). 

### Example: Install plugins at creation time

```js
import { createOfflineQueue } from "./offline-queue.js";

const logPlugin = {
  onItemEnqueue(item) {
    console.log("[offlineq] enqueue", item.id, item.kind);
  },
  onItemRetry(item, info) {
    console.log("[offlineq] retry", item.id, "at", new Date(info.retryAt).toISOString());
  },
  onItemDrop(item, info) {
    console.warn("[offlineq] drop", item.id, info.reason);
  },
};

const queue = createOfflineQueue({
  plugins: [logPlugin],
});
```

### Example: Add plugin later

```js
const off = queue.use({
  onError(err, item) {
    console.error("[offlineq] error", String(err), item?.id);
  },
});

// Later:
off();
```

✅ Confirmed: `use(p)` returns an uninstaller that removes the plugin object. 

---

# **6.14. Recommended Configuration Presets**

These are complete option objects designed to avoid shallow-merge pitfalls.

## **6.14.1. Production Default (Balanced)**

```js
import { createOfflineQueue } from "./offline-queue.js";

export const queue = createOfflineQueue({
  namespace: "app-v1",
  storage: "indexeddb",

  mode: "raf",
  sliceMs: 8,

  lanes: {
    high: { concurrency: 4 },
    normal: { concurrency: 2 },
    low: { concurrency: 1 },
  },

  caps: { maxItems: 1000, maxBytes: 8 * 1024 * 1024 },

  // Infinite by default; keep explicit if you want a hard guarantee:
  rate: { perSec: Infinity, burst: Infinity },

  http: { dispatcher: null, idempotencyHeader: "Idempotency-Key" },
  ws: { dispatcher: null, ackTimeoutMs: 1500, maxRedeliveries: 3, jitter: [30, 120] },

  merge: null,
  plugins: [],
});
```

## **6.14.2. Mobile / Battery-Friendly**

```js
import { createOfflineQueue } from "./offline-queue.js";

export const queue = createOfflineQueue({
  namespace: "app-v1",
  storage: "indexeddb",

  mode: "idle",
  sliceMs: 10,

  lanes: {
    high: { concurrency: 2 },
    normal: { concurrency: 1 },
    low: { concurrency: 1 },
  },

  caps: { maxItems: 600, maxBytes: 3 * 1024 * 1024 },

  // Keep a modest network budget
  rate: { perSec: 3, burst: 6 },
});
```

## **6.14.3. High-Throughput Background Sync**

```js
import { createOfflineQueue } from "./offline-queue.js";

export const queue = createOfflineQueue({
  namespace: "sync-v1",
  storage: "indexeddb",

  mode: "microtask",
  sliceMs: 16,

  lanes: {
    high: { concurrency: 10 },
    normal: { concurrency: 6 },
    low: { concurrency: 2 },
  },

  caps: { maxItems: 5000, maxBytes: 16 * 1024 * 1024 },

  rate: { perSec: 20, burst: 50 },
});
```

---

# **6.15. Edge Cases & Gotchas (Configuration Edition)**

## **6.15.1. Using the wrong `storage` string silently falls back**

Valid values are lowercase:

* `"memory"`
* `"localstorage"`
* `"indexeddb"` 

If you pass `"localStorage"` (camelCase), it will not match and will fall back to memory.

## **6.15.2. Partial nested overrides can break runtime behavior**

Most important offenders:

* `rate` must include **both** `perSec` and `burst` if you want finite rate limiting. 
* `lanes` should include all three keys. 

## **6.15.3. Built-in HTTP retries 4xx**

Built-in HTTP treats most non-2xx statuses as `ok:false` and will retry until `maxAttempts`, potentially “poison dropping” the job later. Customize the dispatcher if your backend uses `4xx` for permanent failures. 

---

# **6.16. Summary**

In this chapter you learned how to configure the offline queue in a way that is:

* **Correct** (avoids shallow-merge pitfalls)
* **Performant** (scheduler + concurrency tuned to your app)
* **Safe under pressure** (caps + rate limiting + idempotency)
* **Observable** (plugins and event bridging)

Next up: we’ll move from configuration into production usage patterns and real-world recipes.

---

Reply: “Begin Chapter 7” to continue.

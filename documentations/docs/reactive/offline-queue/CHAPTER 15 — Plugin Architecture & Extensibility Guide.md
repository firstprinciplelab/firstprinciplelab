# **RawNode Reactive — `offline-queue.js` Documentation**

## **CHAPTER 15 — Plugin Architecture & Extensibility Guide**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **15.1. Why Plugins Exist (and What They’re For)**

`offline-queue.js` ships with a **tiny, zero-dependency plugin bus** that lets you “tap into” the queue lifecycle without forking the module.

Plugins are meant for:

* **Observability** (logging, metrics, tracing, devtools)
* **Policy enforcement** (dropping items, vetoing custom dispatch, tagging)
* **Interop** (bridging queue lifecycle to your app, service worker, analytics)
* **DX glue** (mapping lifecycle → UI events)

> Note
> Plugins are intentionally **small and synchronous**. The queue’s core is designed to be non-blocking; plugins should not reintroduce long tasks.

---

# **15.2. Mental Model: Plugins vs Events vs Signals**

The offline queue exposes **three extension surfaces**, each with a different purpose.

## **15.2.1. Signals (reactive state)**

Use `queue.signals` when you want **UI bindings** or reactive views:

* `size`
* `inFlight`
* `isFlushing`
* `backoffUntil`
* `lastError`

Signals are best for **rendering**, **loading indicators**, and **reactive debugging panels**.

## **15.2.2. Events (developer-friendly notifications)**

Use `queue.on(name, fn)` when you want **simple callbacks**:

* `"enqueue"`, `"dispatch"`, `"ack"`, `"retry"`, `"drop"`, `"drain"`, `"error"`, `"progress"`

Events are emitted via an internal “bridge plugin” (see §15.6).

## **15.2.3. Plugins (deep lifecycle hooks)**

Use plugins when you need:

* multiple hook points
* strict ordering
* the ability to **short-circuit** later plugins (advanced)
* custom dispatch handling (via `onCustomDispatch`)

> Tip
> **Most apps should start with events and signals.** Reach for plugins when you need **structured lifecycle hooks** or **custom-kind dispatch**.

---

# **15.3. Plugin Registration & Lifetime**

You can install plugins in two ways:

## **15.3.1. Static install (constructor option)**

```js
import { createOfflineQueue } from "./offline-queue.js";

const queue = createOfflineQueue({
  plugins: [
    {
      onItemEnqueue(item) {
        console.log("[offlineq] enqueue", item.id);
      },
    },
  ],
});
```

## **15.3.2. Dynamic install (runtime)**

```js
import { createOfflineQueue } from "./offline-queue.js";

const queue = createOfflineQueue();

const plugin = {
  onItemAck(item) {
    console.log("[offlineq] ack", item.id);
  },
};

const uninstall = queue.use(plugin);

// Later (optional)
uninstall();
```

### **✅ Confirmed behaviors**

* `opts.plugins` is copied into an internal list (mutating your original array later does nothing).
* `queue.use(plugin)` appends to the plugin list and returns an **uninstall function**.
* Plugins are called in **registration order**.

---

# **15.4. Hook Execution Semantics (The Rules That Matter)**

The plugin bus is intentionally tiny. Understanding its rules helps you avoid subtle surprises.

## **15.4.1. Hooks never throw**

If your plugin throws, the queue will **swallow the error** and continue. Your exception will not crash the drain loop.

> Warning
> Because plugin errors are swallowed, **you must self-report** (console/logging/telemetry) if you care about plugin failures.

## **15.4.2. Returning `false` short-circuits other plugins**

If a hook returns `false`, the bus stops calling later plugins for that hook.

This is a powerful control mechanism—but easy to misuse.

> Warning
> Returning `false` can also suppress the built-in event bridge plugin (see §15.6), meaning queue events like `"ack"` or `"drop"` may never fire.

## **15.4.3. Hooks are synchronous**

If a hook returns a `Promise`, the bus **does not await it** (it is treated as a truthy value).

> Tip
> If you want async work from a hook, schedule it:
>
> * `queueMicrotask(() => ...)`
> * `setTimeout(() => ...)`
> * `requestIdleCallback(() => ...)` (if available)

---

# **15.5. Plugin Hook Reference**

## **15.5.1. Hook table**

| Hook               | Signature                       | Called when                                                        | Return value meaning                                                  | Stability              |
| ------------------ | ------------------------------- | ------------------------------------------------------------------ | --------------------------------------------------------------------- | ---------------------- |
| `onItemEnqueue`    | `(item) => void \| false`       | After an item is accepted + persisted/merged                       | `false` stops later plugins for this hook                             | ✅ Confirmed            |
| `onItemDispatch`   | `(item) => void \| false`       | Right before a dispatcher is invoked                               | `false` stops later plugins for this hook                             | ✅ Confirmed            |
| `onItemAck`        | `(item, res?) => void \| false` | After a dispatcher reports success (and item is deleted)           | `false` stops later plugins for this hook                             | ✅ Confirmed            |
| `onItemRetry`      | `(item, info) => void \| false` | When a job fails and is re-queued with backoff                     | `false` stops later plugins for this hook                             | ✅ Confirmed            |
| `onItemDrop`       | `(item, info) => void \| false` | When a job is dropped (TTL, max attempts, capacity/bytes eviction) | `false` stops later plugins for this hook                             | ✅ Confirmed            |
| `onDrain`          | `() => void \| false`           | When the queue becomes fully idle (no queued + no inflight)        | `false` stops later plugins for this hook                             | ✅ Confirmed            |
| `onError`          | `(err, item) => void \| false`  | When dispatch fails with an error (or promise rejects)             | `false` stops later plugins for this hook                             | ✅ Confirmed            |
| `onCustomDispatch` | `(item) => void \| false`       | When dispatching a non-`http` and non-`ws` job                     | `false` converts this dispatch into a failure (retries/backoff apply) | ✅ Confirmed (optional) |

---

## **15.5.2. Payload shapes (what you actually receive)**

### `QueueItem` (simplified)

```ts
type QueueItem = {
  id: string;
  kind: "http" | "ws" | "custom" | string; // code treats others as "custom-kind"
  payload: any;
  meta: {
    priority: "high" | "normal" | "low";
    createdAt: number;
    attempts: number;
    maxAttempts: number;
    backoff: { baseMs: number; factor: number; jitter: [number, number] };
    expiresAt?: number;
    nextAt?: number;
    bytes?: number;

    // optional controls
    dedupeKey?: string;
    idempotencyKey?: string;
    tags?: string[];
  };
};
```

### `onItemRetry(item, info)`

```ts
type RetryInfo = {
  retryAt: number; // epoch ms
  error?: any;     // whatever the dispatcher returned/threw
};
```

### `onItemDrop(item, info)`

```ts
type DropInfo =
  | { reason: "ttl" }
  | { reason: "attempts"; error?: any }
  | { reason: "capacity" }
  | { reason: "bytes" };
```

### `onItemAck(item, res)`

`res` is whatever the dispatcher resolved to. The queue treats it as success if:

* `res.ok === true`, and
* `res.acked !== false`

---

# **15.6. Built-in Event Bridge Plugin (Important Detail)**

The queue installs an internal plugin using `bus.use(...)` to emit developer events:

* `onItemEnqueue` → `emit("enqueue", item)`
* `onItemDispatch` → `emit("dispatch", item)`
* `onItemAck` → `emit("ack", item)` and `emit("progress", { size, inFlight })`
* `onItemRetry` → `emit("retry", { item, info })`
* `onItemDrop` → `emit("drop", { item, info })`
* `onDrain` → `emit("drain")`
* `onError` → `emit("error", { err, item })`

This makes **events a “friendly wrapper” over plugins**.

> Warning
> Because the bridge is “just another plugin,” a plugin earlier in the chain that returns `false` for a hook can prevent events from emitting.

If you want a plugin that blocks later plugins, do it **surgically** (ideally only in `onCustomDispatch`).

---

# **15.7. Real Plugin Patterns (Copy/Paste Recipes)**

## **15.7.1. Pattern: Structured logger (non-blocking)**

**Scenario:** You want consistent lifecycle logs without slowing the drain loop.

```js
import { createOfflineQueue } from "./offline-queue.js";

const queue = createOfflineQueue({
  plugins: [
    {
      onItemEnqueue(item) {
        queueMicrotask(() => console.debug("[offlineq] enqueue", item.id, item.kind, item.meta.priority));
      },
      onItemDispatch(item) {
        queueMicrotask(() => console.debug("[offlineq] dispatch", item.id, item.kind, "attempt", item.meta.attempts));
      },
      onItemRetry(item, info) {
        queueMicrotask(() => console.warn("[offlineq] retry", item.id, "at", new Date(info.retryAt).toISOString(), info.error));
      },
      onItemDrop(item, info) {
        queueMicrotask(() => console.error("[offlineq] drop", item.id, info.reason, info.error));
      },
      onDrain() {
        queueMicrotask(() => console.debug("[offlineq] drain"));
      },
    },
  ],
});
```

**Gotcha:** Don’t log synchronously in hot hooks if you’re dispatching many items per slice.

---

## **15.7.2. Pattern: Metrics plugin (counters + latency)**

**Scenario:** You want your own metrics pipeline. The queue already tracks stats internally, but plugins let you export them.

```js
import { createOfflineQueue } from "./offline-queue.js";

const metrics = {
  enqueued: 0,
  acked: 0,
  retries: 0,
  dropped: 0,
};

const queue = createOfflineQueue({
  plugins: [
    {
      onItemEnqueue() { metrics.enqueued++; },
      onItemAck() { metrics.acked++; },
      onItemRetry() { metrics.retries++; },
      onItemDrop() { metrics.dropped++; },
    },
  ],
});

// Example: export every 5s
setInterval(() => {
  console.log("offlineq metrics", { ...metrics, internal: queue.stats() });
}, 5000);
```

> Tip
> Prefer `queue.stats()` for deep queue stats, and plugins only for app-specific counters.

---

## **15.7.3. Pattern: Drop-policy enforcement by tag**

**Scenario:** You want to detect when “sensitive” items are about to be dropped and alert telemetry.

This doesn’t prevent dropping (drop behavior is internal), but it lets you observe and react.

```js
import { createOfflineQueue } from "./offline-queue.js";

const queue = createOfflineQueue({
  plugins: [
    {
      onItemDrop(item, info) {
        const tags = item?.meta?.tags || [];
        if (tags.includes("sensitive")) {
          queueMicrotask(() => {
            console.warn("[offlineq] sensitive item dropped", item.id, info.reason);
            // sendTelemetry(...)
          });
        }
      },
    },
  ],
});
```

---

## **15.7.4. Pattern: Custom-kind dispatcher (sync side effects)**

**Scenario:** You want a “custom” job kind that writes to a Service Worker (or other local runtime) synchronously.

> Warning
> `onCustomDispatch` is synchronous. If you need async dispatch with real ack/failure semantics, use `opts.http.dispatcher` or `opts.ws.dispatcher`.

```js
import { createOfflineQueue } from "./offline-queue.js";

const queue = createOfflineQueue({
  plugins: [
    {
      onCustomDispatch(item) {
        // Example: forward to Service Worker via postMessage (sync)
        if (item.kind !== "sw") return;

        if (!navigator.serviceWorker?.controller) {
          // Veto: treat as failure => backoff/retry kicks in
          return false;
        }

        navigator.serviceWorker.controller.postMessage({
          type: "offlineq:job",
          id: item.id,
          payload: item.payload,
        });

        // Returning nothing => treated as success (acked)
      },
    },
  ],
});

// Enqueue a custom kind
queue.enqueue({
  kind: "sw",
  payload: { action: "cacheWarm", url: "/api/bootstrap" },
  meta: { priority: "low" },
});
```

---

## **15.7.5. Pattern: Prevent event emissions accidentally**

**Scenario:** You wrote a plugin and noticed `"ack"`/`"drop"` events stopped firing.

The likely cause is returning `false` in a hook other than `onCustomDispatch`.

✅ Good (only veto custom kinds):

```js
const plugin = {
  onCustomDispatch(item) {
    if (item.kind === "sw" && !navigator.serviceWorker?.controller) return false;
  },
};
```

🚫 Risky (suppresses other plugins + built-in event bridge):

```js
const plugin = {
  onItemAck() {
    return false; // stops later plugins, including the internal event bridge
  },
};
```

---

# **15.8. Plugin Performance Rules (Non-Negotiable in Production)**

Plugins run inside the queue’s hot paths:

* enqueue flow
* dispatch scheduling
* retry/drop bookkeeping

To keep the queue “non-blocking” end-to-end:

### ✅ Do this

* keep hooks **O(1)** and tiny
* move heavy work off-hook using microtasks/timeouts
* avoid JSON stringify in hooks (the queue already tracks bytes)

### ❌ Avoid this

* synchronous network calls inside hooks
* big loops over DOM or large arrays
* `await` inside hooks (it won’t be awaited anyway, but it creates misleading code)
* returning `false` except for deliberate short-circuiting (mostly `onCustomDispatch`)

> Tip
> If you need complex processing, combine:
>
> * plugin hook → enqueue lightweight record into your own buffer
> * periodic flush using `requestIdleCallback` or `setInterval`

---

# **15.9. Chapter Summary**

In this chapter you learned:

* how the offline queue’s **plugin bus** works (safe, tiny, synchronous)
* how plugins differ from **events** and **signals**
* the complete set of lifecycle hooks (`onItemEnqueue`, `onItemDispatch`, `onItemAck`, `onItemRetry`, `onItemDrop`, `onDrain`, `onError`, `onCustomDispatch`)
* why returning `false` is powerful—and dangerous if misused
* real-world plugin patterns you can copy/paste today

---

### **Source**

* Module: `resources/assets/js/reactive/libs/offline-queue.js` 

---

Reply: **“Begin Chapter 16”** to continue.

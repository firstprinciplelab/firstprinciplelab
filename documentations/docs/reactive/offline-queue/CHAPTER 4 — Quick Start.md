# **RawNode Reactive — resources/assets/js/reactive/libs/offline-queue.js Documentation**

## **CHAPTER 4 — Quick Start**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. What You’ll Build in This Chapter**

By the end of this chapter you’ll have a working **Offline Queue “send pipeline”** that:

* Creates a queue via **`createOfflineQueue()`** (the module’s only public export).
* Enqueues work items with **`queue.enqueue({ kind, payload, meta })`** and gets back an **ID string**.
* Watches the queue in real-time using:

  * **events** like `enqueue`, `dispatch`, `ack`, `retry`, `drop`, `drain`, `error`
  * **signals** like `signals.size`, `signals.inFlight`, `signals.isFlushing`

You’ll start with a “no network required” dispatcher (perfect for local dev and tests), then switch to real `fetch()` dispatching.

> Note
> The queue auto-bootstraps persisted jobs and immediately requests a drain wave on startup, and also requests a drain wave after each enqueue.

---

# **2. Minimal ESM Quick Start (No Network Required)**

This is the smallest “useful” setup: enqueue an HTTP-shaped job, dispatch it with your own function, and watch events + signals update.

### ✅ Confirmed behavior in this module

* `enqueue()` returns `""` if `item` is missing or has no `kind`
* Your HTTP dispatcher must return an object like `{ ok: true, acked: true }` to count as success

## **2.1 Copy/paste runnable demo**

> Tip
> This demo uses `storage: "memory"` so it’s fully self-contained.

```html
<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>Offline Queue Quick Start</title>
    <style>
      body { font-family: system-ui, sans-serif; padding: 16px; }
      pre { background: #111; color: #eee; padding: 10px; border-radius: 8px; overflow: auto; }
      .row { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; }
      .kpi { padding: 6px 10px; border: 1px solid #ddd; border-radius: 8px; }
      button { padding: 8px 12px; }
    </style>
  </head>
  <body>
    <h1>Offline Queue — Quick Start</h1>

    <div class="row">
      <button id="send">Enqueue “HTTP job”</button>
      <div class="kpi">size: <span id="size">0</span></div>
      <div class="kpi">inFlight: <span id="inFlight">0</span></div>
      <div class="kpi">isFlushing: <span id="flushing">false</span></div>
    </div>

    <h3>Log</h3>
    <pre id="log"></pre>

    <script type="module">
      import { createOfflineQueue } from "/libs/offline-queue.js";
      import { effect } from "/libs/effect-shim.js";

      const $log = document.querySelector("#log");
      const log = (msg, data) => {
        $log.textContent += msg + (data ? " " + JSON.stringify(data) : "") + "\n";
      };

      const queue = createOfflineQueue({
        storage: "memory",
        http: {
          // Custom HTTP dispatcher (no network required)
          dispatcher: async (job) => {
            // Simulate latency
            await new Promise((r) => setTimeout(r, 200));

            // "job.payload" is whatever you enqueued (you define the contract)
            log("HTTP dispatcher ran", { id: job.id, payload: job.payload });

            // Success MUST look like this (ok:true and acked not false)
            return { ok: true, acked: true };
          },
        },
      });

      // Events: enqueue → dispatch → ack → drain (when queue empties)
      queue
        .on("enqueue", (item) => log("event: enqueue", { id: item.id, kind: item.kind }))
        .on("dispatch", (item) => log("event: dispatch", { id: item.id }))
        .on("ack", (item) => log("event: ack", { id: item.id }))
        .on("drain", () => log("event: drain"));

      // Signals: bind to UI (signals are functions; call them to read)
      effect(() => {
        document.querySelector("#size").textContent = String(queue.signals.size());
        document.querySelector("#inFlight").textContent = String(queue.signals.inFlight());
        document.querySelector("#flushing").textContent = String(queue.signals.isFlushing());
      });

      document.querySelector("#send").addEventListener("click", async () => {
        const id = await queue.enqueue({
          kind: "http",
          payload: {
            url: "/api/feedback",     // your app’s convention (not required by the queue)
            method: "POST",
            body: { message: "Hello from Offline Queue", at: Date.now() },
          },
          meta: {
            priority: "normal",
            dedupeKey: "feedback:latest", // optional: dedupe by key (see next section)
          },
        });

        log("enqueue() returned", { id });
      });

      // Helpful introspection
      log("queue.info()", queue.info());
    </script>
  </body>
</html>
```

### Expected output flow

When you click the button once, you should see:

* `event: enqueue`
* `event: dispatch`
* `HTTP dispatcher ran`
* `event: ack`
* `event: drain`

…and the KPI values should briefly show `inFlight: 1` during dispatch.

---

# **3. The Minimal Item Shape You Actually Need**

The queue’s code only *requires*:

* `kind` (string) — used to select the dispatcher path
* everything else is optional

If you provide nothing else, `enqueue()` normalizes defaults into `meta` (attempts, maxAttempts, backoff, etc.).

## **3.1 Quick reference table (minimal)**

| Field     | Required | Meaning                                               | Example                   |
| --------- | -------: | ----------------------------------------------------- | ------------------------- |
| `kind`    |        ✅ | Dispatch route selector (`"http"`, `"ws"`, or custom) | `"http"`                  |
| `payload` |        ⛔ | Your job payload (dispatcher-specific)                | `{ url, method, body }`   |
| `meta`    |        ⛔ | Scheduling & safety metadata                          | `{ priority, dedupeKey }` |
| `id`      |        ⛔ | Optional explicit ID; otherwise generated             | `"abc123"`                |

> Warning
> If you call `enqueue()` without `kind`, you get an empty string ID and nothing is queued.

---

# **4. Add Dedupe in 30 Seconds (Prevent Double Submits)**

If you provide `meta.dedupeKey`, the queue remembers it:

* If an item with that `dedupeKey` is already present:

  * With **no `merge` strategy**, the new item is ignored and `enqueue()` returns the existing ID
  * With a **`merge(existing, newItem)`** function, you can replace/merge instead

## **4.1 Example: “Only keep the latest draft”**

```js
const queue = createOfflineQueue({
  merge(existing, next) {
    // Replace payload, keep existing ID (idempotency stays stable)
    return {
      ...existing,
      payload: next.payload,
      meta: {
        ...existing.meta,
        // optional: bump priority if new item is urgent
        priority: next.meta?.priority ?? existing.meta.priority,
      },
    };
  },
});
```

> Note
> If your `merge()` returns `false`, the queue keeps the existing item and ignores the new one (still returning the existing ID).

---

# **5. Switch to Real HTTP Dispatch (Built-in `fetch()` Dispatcher)**

If you *don’t* provide `opts.http.dispatcher`, the module uses its default HTTP dispatcher which:

* Reads `payload.url` (or `payload.href`)
* Uses `fetch(url, { method, headers, body, credentials })`
* Adds an idempotency header (default header name is `"Idempotency-Key"`)

### ✅ Confirmed: response handling

* `2xx` → success
* `409` / `412` → treated as success (“idempotent replay”)
* `429` or `>= 500` → failure (eligible for retry)

## **5.1 Minimal real HTTP configuration**

```js
import { createOfflineQueue } from "/libs/offline-queue.js";

const queue = createOfflineQueue({
  // You can leave http.dispatcher unset to use fetch()
  http: {
    idempotencyHeader: "Idempotency-Key", // default value
  },
});

await queue.enqueue({
  kind: "http",
  payload: {
    url: "/api/feedback",
    method: "POST",
    headers: { "content-type": "application/json" },
    body: { message: "Hello!", at: Date.now() },
    credentials: "same-origin", // default if omitted
  },
});
```

> Tip
> If your backend supports idempotency keys, leave the default header enabled. The queue will set the header value to `meta.idempotencyKey` or fall back to the job `id`.

---

# **6. Persistence in One Line (Reload Safe)**

By default, the queue uses an in-memory store. But it supports:

* `"memory"`
* `"localstorage"`
* `"indexeddb"`

### ✅ Confirmed fallback behavior

If you request `"localstorage"` or `"indexeddb"` but the environment doesn’t support it, the module falls back to `"memory"` automatically.

## **6.1 Persist to `localStorage`**

```js
const queue = createOfflineQueue({
  storage: "localstorage",
  namespace: "my-app", // affects storage key + BroadcastChannel name
});
```

## **6.2 Persist to `IndexedDB`**

```js
const queue = createOfflineQueue({
  storage: "indexeddb",
  namespace: "my-app",
});
```

> Note
> On startup, the queue loads all persisted jobs, rebuilds internal lane state, and requests a drain wave automatically.

---

# **7. Quick Start Gotchas (Read This Once)**

### **7.1 Queue “wakeups” are event-driven (not timer-driven)**

The queue requests drain waves when:

* it boots (after loading persisted items)
* you enqueue an item
* a job finishes (success or failure)
* the browser fires an `online` event
* another tab broadcasts a “wake” over `BroadcastChannel` (best-effort)

But if a job is delayed via `meta.nextAt` (backoff), it is simply **skipped until the next drain wave runs** (see Chapter 3 for the internal model). The module exposes `signals.backoffUntil` specifically so you can schedule your own wake if you want exact retry timing.

### **7.2 `flush({ untilIdle: true })` does not currently “block until empty”**

`flush()` calls `scheduler.loop(stepSlice)` and then breaks unless the loop returns `true`—but `scheduler.loop(...)` does not return that value in this implementation.

✅ Confirmed takeaway: treat `flush()` as a **manual kick / single drain wave**, not a “drain fully then resolve”.

### **7.3 Enqueue can be rejected by caps**

If caps are exceeded and nothing can be evicted, the queue drops the new item and returns `""` (empty string).

---

# **8. Summary**

You now have a working Offline Queue setup that can:

* enqueue items (`kind: "http"`) and dispatch them
* expose state via signals (`size`, `inFlight`, `isFlushing`, etc.)
* emit lifecycle events for observability (`enqueue`, `dispatch`, `ack`, `retry`, `drop`, `drain`, `error`)
* persist across reloads using `localStorage` or `IndexedDB` when available

In the next chapter, we’ll move from “getting it running” to **documenting the full API surface and behaviors precisely** (signatures, return values, side effects, and runtime constraints).

---

Reply: **“Begin Chapter 5”** to continue.

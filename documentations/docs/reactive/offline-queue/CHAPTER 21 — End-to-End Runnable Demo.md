# **RawNode Reactive — `offline-queue.js` Documentation**

## **CHAPTER 21 — End-to-End Runnable Demo**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **21.1. Purpose of This Chapter**

This chapter gives you a complete, copy/paste-ready demo of `offline-queue.js` in action.

It demonstrates:

* creating an Offline Queue instance
* enqueueing HTTP jobs
* simulating success and failure
* observing events
* binding signals to UI
* retry/backoff behavior
* dedupe behavior
* pause/resume behavior
* manual flushing
* clearing queued jobs

This demo is intentionally written as a single HTML page using ES modules, because `offline-queue.js` is designed to work build-free in the browser.

> Note
> This chapter does not introduce new APIs. It only uses APIs documented in previous chapters.

---

# **21.2. What This Demo Shows**

The demo includes four buttons:

| Button                  | What it does                           |
| ----------------------- | -------------------------------------- |
| **Enqueue Success Job** | Adds a job that succeeds on dispatch   |
| **Enqueue Failing Job** | Adds a job that fails once and retries |
| **Enqueue Dedupe Job**  | Adds/merges a “latest wins” job        |
| **Pause / Resume**      | Stops and restarts dispatching         |

It also displays:

* queue size
* in-flight count
* flushing state
* next backoff time
* last error
* queue info snapshot
* queue stats snapshot
* event timeline

---

# **21.3. File Layout**

Assume this structure:

```txt
public/
├─ demo-offline-queue.html
└─ libs/
   ├─ offline-queue.js
   ├─ effect-shim.js
   ├─ directives.js
   ├─ reactivity.js
   └─ defer-dom.js
```

At minimum, `offline-queue.js` requires:

```js
import { signal, deferEffects } from "./effect-shim.js";
import { getDirectiveSchedulerPolicy } from "./directives.js";
```

So those files must be present at matching relative paths.

---

# **21.4. Complete Demo Page**

Save this as:

```txt
demo-offline-queue.html
```

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>RawNode Reactive Offline Queue Demo</title>
    <meta name="viewport" content="width=device-width, initial-scale=1" />

    <style>
      :root {
        font-family:
          system-ui,
          -apple-system,
          BlinkMacSystemFont,
          "Segoe UI",
          sans-serif;
      }

      body {
        margin: 0;
        padding: 24px;
        background: #f7f7f8;
        color: #171717;
      }

      main {
        max-width: 1100px;
        margin: 0 auto;
      }

      h1 {
        margin-top: 0;
      }

      .panel {
        background: #fff;
        border: 1px solid #ddd;
        border-radius: 12px;
        padding: 16px;
        margin: 16px 0;
        box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04);
      }

      .grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
        gap: 12px;
      }

      .metric {
        border: 1px solid #e3e3e3;
        border-radius: 10px;
        padding: 12px;
        background: #fafafa;
      }

      .metric strong {
        display: block;
        font-size: 12px;
        opacity: 0.65;
        margin-bottom: 4px;
      }

      .metric span {
        font-size: 20px;
        font-weight: 700;
      }

      .actions {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }

      button {
        border: 1px solid #bbb;
        border-radius: 8px;
        background: white;
        padding: 9px 12px;
        cursor: pointer;
        font: inherit;
      }

      button:hover {
        background: #f0f0f0;
      }

      pre {
        max-height: 360px;
        overflow: auto;
        padding: 12px;
        border-radius: 10px;
        background: #111;
        color: #eee;
        font-size: 13px;
        line-height: 1.45;
      }

      .status {
        padding: 10px 12px;
        border-radius: 10px;
        background: #eef6ff;
        border: 1px solid #b7dcff;
      }

      .muted {
        opacity: 0.7;
      }
    </style>
  </head>

  <body>
    <main>
      <h1>RawNode Reactive Offline Queue Demo</h1>

      <p class="muted">
        This page demonstrates queueing, dispatch, retry, dedupe, pause/resume,
        signals, events, stats, and diagnostics.
      </p>

      <section class="panel">
        <h2>Queue Status</h2>

        <div id="status" class="status">
          Starting…
        </div>

        <div class="grid" style="margin-top: 12px;">
          <div class="metric">
            <strong>size</strong>
            <span id="size">0</span>
          </div>

          <div class="metric">
            <strong>inFlight</strong>
            <span id="inFlight">0</span>
          </div>

          <div class="metric">
            <strong>isFlushing</strong>
            <span id="isFlushing">false</span>
          </div>

          <div class="metric">
            <strong>backoffUntil</strong>
            <span id="backoffUntil">0</span>
          </div>
        </div>
      </section>

      <section class="panel">
        <h2>Actions</h2>

        <div class="actions">
          <button id="enqueueSuccess">Enqueue Success Job</button>
          <button id="enqueueFailOnce">Enqueue Failing Job</button>
          <button id="enqueueDedupe">Enqueue Dedupe Job</button>
          <button id="pause">Pause</button>
          <button id="resume">Resume</button>
          <button id="flush">Flush</button>
          <button id="clear">Clear Queued</button>
          <button id="printInfo">Print Info</button>
          <button id="printStats">Print Stats</button>
        </div>
      </section>

      <section class="panel">
        <h2>Last Error</h2>
        <pre id="lastError">null</pre>
      </section>

      <section class="panel">
        <h2>Event Log</h2>
        <pre id="log"></pre>
      </section>
    </main>

    <script type="module">
      import { createOfflineQueue } from "./libs/offline-queue.js";
      import { effect, subscribe } from "./libs/effect-shim.js";

      const els = {
        status: document.querySelector("#status"),
        size: document.querySelector("#size"),
        inFlight: document.querySelector("#inFlight"),
        isFlushing: document.querySelector("#isFlushing"),
        backoffUntil: document.querySelector("#backoffUntil"),
        lastError: document.querySelector("#lastError"),
        log: document.querySelector("#log"),

        enqueueSuccess: document.querySelector("#enqueueSuccess"),
        enqueueFailOnce: document.querySelector("#enqueueFailOnce"),
        enqueueDedupe: document.querySelector("#enqueueDedupe"),
        pause: document.querySelector("#pause"),
        resume: document.querySelector("#resume"),
        flush: document.querySelector("#flush"),
        clear: document.querySelector("#clear"),
        printInfo: document.querySelector("#printInfo"),
        printStats: document.querySelector("#printStats"),
      };

      function log(message, value) {
        const line =
          `[${new Date().toLocaleTimeString()}] ${message}` +
          (value === undefined ? "" : " " + JSON.stringify(value, null, 2));

        els.log.textContent += line + "\n";
        els.log.scrollTop = els.log.scrollHeight;
      }

      function pretty(value) {
        return JSON.stringify(value, null, 2);
      }

      let failOnceUsed = false;
      let dedupeCounter = 0;

      const queue = createOfflineQueue({
        namespace: "demo:offlineq:v1",
        storage: "memory",

        mode: "raf",
        sliceMs: 8,

        lanes: {
          high: { concurrency: 2 },
          normal: { concurrency: 2 },
          low: { concurrency: 1 },
        },

        caps: {
          maxItems: 100,
          maxBytes: 512 * 1024,
        },

        rate: {
          perSec: 10,
          burst: 10,
        },

        merge(existing, incoming) {
          log("merge(existing, incoming)", {
            existing: existing.id,
            incoming: incoming.id,
          });

          return {
            ...existing,
            payload: {
              ...existing.payload,
              body: {
                ...(existing.payload?.body || {}),
                ...(incoming.payload?.body || {}),
              },
            },
            meta: {
              ...existing.meta,
              tags: Array.from(
                new Set([
                  ...(existing.meta.tags || []),
                  ...(incoming.meta.tags || []),
                ])
              ),
            },
          };
        },

        http: {
          idempotencyHeader: "Idempotency-Key",

          async dispatcher(job, httpCfg) {
            log("dispatcher called", {
              id: job.id,
              url: job.payload?.url,
              attempt: job.meta.attempts,
              idempotencyHeader: httpCfg?.idempotencyHeader,
              idempotencyKey: job.meta.idempotencyKey,
            });

            await new Promise((resolve) => setTimeout(resolve, 350));

            if (job.payload?.body?.mode === "fail-once" && !failOnceUsed) {
              failOnceUsed = true;
              return { ok: false, error: "simulated_failure_once" };
            }

            return { ok: true, acked: true };
          },
        },

        plugins: [
          {
            onItemEnqueue(item) {
              log("plugin:onItemEnqueue", {
                id: item.id,
                kind: item.kind,
                priority: item.meta.priority,
              });
            },

            onItemRetry(item, info) {
              log("plugin:onItemRetry", {
                id: item.id,
                retryAt: new Date(info.retryAt).toLocaleTimeString(),
                error: String(info.error),
              });
            },

            onItemDrop(item, info) {
              log("plugin:onItemDrop", {
                id: item.id,
                reason: info.reason,
                error: info.error ? String(info.error) : null,
              });
            },
          },
        ],
      });

      // Event timeline
      queue
        .on("enqueue", (item) => log("event:enqueue", { id: item.id }))
        .on("dispatch", (item) => log("event:dispatch", { id: item.id, attempts: item.meta.attempts }))
        .on("ack", (item) => log("event:ack", { id: item.id }))
        .on("progress", (p) => log("event:progress", p))
        .on("retry", ({ item, info }) =>
          log("event:retry", {
            id: item.id,
            retryAt: new Date(info.retryAt).toLocaleTimeString(),
            error: String(info.error),
          })
        )
        .on("drop", ({ item, info }) =>
          log("event:drop", {
            id: item.id,
            reason: info.reason,
          })
        )
        .on("error", ({ err, item }) =>
          log("event:error", {
            id: item.id,
            error: String(err),
          })
        )
        .on("drain", () => log("event:drain"));

      // Reactive UI binding
      effect(() => {
        const size = queue.signals.size();
        const inFlight = queue.signals.inFlight();
        const isFlushing = queue.signals.isFlushing();
        const backoffUntil = queue.signals.backoffUntil();
        const lastError = queue.signals.lastError();

        els.size.textContent = String(size);
        els.inFlight.textContent = String(inFlight);
        els.isFlushing.textContent = String(isFlushing);
        els.backoffUntil.textContent = backoffUntil
          ? new Date(backoffUntil).toLocaleTimeString()
          : "0";

        els.lastError.textContent = pretty(lastError);

        if (size === 0 && inFlight === 0) {
          els.status.textContent = "Queue idle.";
        } else if (lastError) {
          els.status.textContent = `Queue has pending work. Last error: ${lastError.error}`;
        } else if (inFlight > 0 || isFlushing) {
          els.status.textContent = `Syncing… ${size} queued, ${inFlight} in-flight.`;
        } else if (backoffUntil && Date.now() < backoffUntil) {
          const seconds = Math.max(1, Math.ceil((backoffUntil - Date.now()) / 1000));
          els.status.textContent = `Waiting to retry. Next attempt in ~${seconds}s.`;
        } else {
          els.status.textContent = `${size} item(s) queued.`;
        }
      });

      // Deterministic backoff wake helper
      let backoffTimer = null;

      subscribe(queue.signals.backoffUntil, (timestamp) => {
        if (backoffTimer) {
          clearTimeout(backoffTimer);
          backoffTimer = null;
        }

        const nextAt = Number(timestamp) || 0;
        if (!nextAt) return;

        const delay = Math.max(0, nextAt - Date.now());

        backoffTimer = setTimeout(() => {
          log("backoff wake: queue.flush()");
          queue.flush().catch((err) => log("flush error", String(err)));
        }, delay + 10);
      });

      els.enqueueSuccess.addEventListener("click", async () => {
        const id = await queue.enqueue({
          kind: "http",
          payload: {
            url: "/demo/success",
            method: "POST",
            headers: { "content-type": "application/json" },
            body: {
              mode: "success",
              at: Date.now(),
            },
          },
          meta: {
            priority: "normal",
            tags: ["demo", "success"],
            idempotencyKey: `demo:success:${Date.now()}`,
          },
        });

        log("enqueue success returned", { id });
      });

      els.enqueueFailOnce.addEventListener("click", async () => {
        failOnceUsed = false;

        const id = await queue.enqueue({
          kind: "http",
          payload: {
            url: "/demo/fail-once",
            method: "POST",
            headers: { "content-type": "application/json" },
            body: {
              mode: "fail-once",
              at: Date.now(),
            },
          },
          meta: {
            priority: "high",
            tags: ["demo", "retry"],
            idempotencyKey: `demo:fail-once:${Date.now()}`,
            maxAttempts: 3,
            backoff: {
              baseMs: 1000,
              factor: 2,
              jitter: [0, 0],
            },
          },
        });

        log("enqueue fail-once returned", { id });
      });

      els.enqueueDedupe.addEventListener("click", async () => {
        dedupeCounter++;

        const id = await queue.enqueue({
          kind: "http",
          payload: {
            url: "/demo/dedupe",
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: {
              mode: "dedupe",
              latestCounter: dedupeCounter,
              updatedAt: Date.now(),
            },
          },
          meta: {
            priority: "normal",
            dedupeKey: "demo:dedupe:latest",
            idempotencyKey: "demo:dedupe:latest",
            tags: ["demo", "dedupe"],
            maxAttempts: 5,
          },
        });

        log("enqueue dedupe returned", { id, dedupeCounter });
      });

      els.pause.addEventListener("click", () => {
        queue.pause();
        log("queue.pause()");
      });

      els.resume.addEventListener("click", () => {
        queue.resume();
        log("queue.resume()");
      });

      els.flush.addEventListener("click", () => {
        log("queue.flush()");
        queue.flush().catch((err) => log("flush error", String(err)));
      });

      els.clear.addEventListener("click", async () => {
        await queue.clear();
        log("queue.clear()");
      });

      els.printInfo.addEventListener("click", () => {
        log("queue.info()", queue.info());
      });

      els.printStats.addEventListener("click", () => {
        log("queue.stats()", queue.stats());
      });

      log("demo ready", queue.info());
    </script>
  </body>
</html>
```

---

# **21.5. Expected Behavior**

## **21.5.1. Enqueue Success Job**

Click **Enqueue Success Job**.

Expected event flow:

```txt
plugin:onItemEnqueue
event:enqueue
event:dispatch
dispatcher called
event:ack
event:progress
event:drain
```

Expected state:

* `size` returns to `0`
* `inFlight` returns to `0`
* status says `Queue idle.`

---

## **21.5.2. Enqueue Failing Job**

Click **Enqueue Failing Job**.

The demo dispatcher intentionally fails the first attempt, then succeeds after retry.

Expected event flow:

```txt
event:enqueue
event:dispatch
dispatcher called
event:retry
event:error
backoff wake: queue.flush()
event:dispatch
dispatcher called
event:ack
event:progress
event:drain
```

Expected state:

* `lastError` shows `simulated_failure_once`
* `backoffUntil` shows the next retry time
* after retry, queue returns to idle

---

## **21.5.3. Enqueue Dedupe Job**

Click **Pause**, then click **Enqueue Dedupe Job** multiple times, then click **Resume**.

Because all dedupe jobs use:

```js
dedupeKey: "demo:dedupe:latest"
```

the queue keeps one job and calls `merge(existing, incoming)` for later enqueues.

Expected behavior:

* one queued item remains while paused
* repeated clicks log merge activity
* when resumed, only the merged/latest job dispatches

---

## **21.5.4. Pause and Resume**

Click **Pause**, then enqueue jobs.

Expected behavior:

* `size` increases
* `inFlight` remains `0`
* no dispatch occurs

Then click **Resume**.

Expected behavior:

* jobs begin dispatching
* `inFlight` increases temporarily
* queue eventually drains

---

# **21.6. What to Modify for Your Own App**

## **21.6.1. Use persistent storage**

The demo uses memory storage:

```js
storage: "memory"
```

For production-like testing, switch to:

```js
storage: "indexeddb"
```

and use a namespace:

```js
namespace: "myapp:offlineq:v1"
```

---

## **21.6.2. Replace the demo dispatcher with real HTTP**

The demo dispatcher does not call `fetch()`.

For real HTTP, either:

1. remove `http.dispatcher` and let the built-in dispatcher handle `fetch()`, or
2. provide your own production dispatcher.

Minimal built-in dispatcher setup:

```js
const queue = createOfflineQueue({
  storage: "indexeddb",
  namespace: "myapp:offlineq:v1",
  http: {
    dispatcher: null,
    idempotencyHeader: "Idempotency-Key",
  },
});
```

Then enqueue:

```js
await queue.enqueue({
  kind: "http",
  payload: {
    url: "/api/example",
    method: "POST",
    headers: { "content-type": "application/json" },
    body: { hello: "world" },
  },
});
```

---

## **21.6.3. Keep the backoff wake helper**

The demo includes:

```js
subscribe(queue.signals.backoffUntil, ...)
```

Keep this pattern if deterministic retries matter. It ensures the queue gets a public `flush()` kick near the next retry deadline.

---

## **21.6.4. Keep logs redacted**

The demo logs payload details because it is a local demo.

In production, avoid logging full `payload.body`.

Use redacted logs like:

```js
function summarizeJob(job) {
  return {
    id: job.id,
    kind: job.kind,
    priority: job.meta?.priority,
    attempts: job.meta?.attempts,
    tags: job.meta?.tags || [],
  };
}
```

---

# **21.7. Troubleshooting the Demo**

## **Problem: Nothing dispatches**

Check:

```js
queue.info()
```

Likely causes:

* the queue is paused
* the job is delayed by `nextAt`
* rate limit tokens are unavailable
* browser reports offline
* required dependency paths are wrong

---

## **Problem: Import fails**

Make sure the paths match the source imports:

```js
import { signal, deferEffects } from "./effect-shim.js";
import { getDirectiveSchedulerPolicy } from "./directives.js";
```

If `offline-queue.js` is under `./libs/`, then `effect-shim.js` and `directives.js` should also be under `./libs/`.

---

## **Problem: Dedupe does not merge**

Dedupe merge only applies while the existing job is still queued in lanes.

For deterministic testing:

1. click **Pause**
2. enqueue duplicate jobs
3. click **Resume**

If the first job already dispatched, it may no longer be in the lane where merge lookup happens.

---

## **Problem: Retry does not happen immediately**

That is expected. Failed jobs use `meta.nextAt`.

The demo’s backoff wake helper calls `queue.flush()` after the retry time arrives.

---

# **21.8. Why This Demo Is Useful**

This demo exercises the most important production behaviors:

* queue normalization
* event emission
* plugin hooks
* reactive signals
* custom dispatchers
* retry/backoff
* dedupe/merge
* pause/resume
* manual flush
* stats/info snapshots

It is a good smoke test before integrating Offline Queue into a larger RawNode Reactive application.

---

# **21.9. Summary**

This chapter provided a complete runnable demo page for `offline-queue.js`.

You can use it to:

* validate local setup
* experiment with queue behavior
* teach team members the queue lifecycle
* reproduce retry and dedupe behavior
* test UI integration with signals
* prototype custom dispatchers

Once this demo works, the next step is to replace the fake dispatcher with a production dispatcher and move queue setup into a central singleton module.

---

Reply: **“Begin Chapter 22”** to continue.

# **RawNode Reactive — `resources/assets/js/reactive/libs/offline-queue.js` Documentation**

## **CHAPTER 12 — FAQ**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. How to Use This FAQ**

This chapter answers the “what happens if…?” questions that come up once you’ve already integrated **RawNode Reactive Offline Queue** into a real app.

Use it when you’re debugging behavior like:

* “Why didn’t it retry?”
* “Why did a job run twice?”
* “Why does it look stuck?”
* “What’s the safest storage mode for production?”

> Note
> This FAQ is **code-truth** for the module as provided. Where the implementation is surprising or incomplete, it’s called out explicitly.

---

# **2. FAQ — Questions & Answers**

## **2.1 Does this queue guarantee exactly-once delivery?**

No. **✅ Confirmed**: the queue is **at-least-once by design**.

Reasons (from behavior, not marketing):

* A job can be dispatched again after a crash/reload because persisted items are reloaded on startup.
* If multiple tabs load the same persistent store, they can both dispatch the same job (there is no distributed lock).
* Network errors and retries inherently create re-delivery scenarios.

### What you should do instead

* For HTTP jobs, rely on **server-side idempotency** using the built-in idempotency header.
* For WS jobs, include an **idempotency key** in your message payload, and have the server dedupe.

> Tip
> Treat the queue as “**reliable eventually**, not magically unique”. Use idempotency to make replays safe.

---

## **2.2 What does `idempotencyKey` do, and how is it different from `dedupeKey`?**

They solve different problems:

### `meta.idempotencyKey`

**✅ Confirmed behavior:**

* **HTTP**: added as a request header named by `opts.http.idempotencyHeader` (default `"Idempotency-Key"`).
* **WS**: used as the `id` field in the fallback JSON frame (`ws.send(JSON.stringify({ …, id }))`).

If you don’t provide one, it defaults to the job’s `id`.

### `meta.dedupeKey`

**✅ Confirmed behavior:**

* Only affects **enqueue-time behavior** (prevents duplicates entering the queue).
* If a job with the same `dedupeKey` already exists:

  * If `opts.merge` exists: it can merge/replace.
  * If `opts.merge` is not provided: the new job is ignored and you get the existing job id back.

### Practical guidance

* Use `idempotencyKey` to make retries safe *server-side*.
* Use `dedupeKey` to prevent UI spam or redundant jobs *client-side*.

---

## **2.3 If I enable persistence, is cross-tab usage safe?**

**Safe-ish, but not exclusive. ✅ Confirmed.**

What exists:

* **Persistent stores** (`localStorage` / `IndexedDB`) are shared across tabs (by browser design).
* The queue uses a **BroadcastChannel** (if available) for:

  * `wake` (prompt other tabs to run `requestDrain()`)
  * `ping`/`pong` status checks

What does *not* exist:

* ❌ No lock / lease / ownership system for jobs
* ❌ No “inflight” flag stored durably
* ❌ No atomic claim operation per job

### Result

Two tabs can bootstrap from the same store and both dispatch the same job.

### Recommended pattern

* Keep **persistence enabled** (so jobs survive reloads).
* Make jobs **idempotent** (server dedupe).
* Optionally: decide one “leader tab” (your app-level logic) and only flush from that tab.

---

## **2.4 Why did my job get dropped immediately on enqueue?**

There are **three enqueue-time drop reasons**:

### 1) Capacity (`opts.caps.maxItems`)

If the queue is at `maxItems`, it tries to evict an old item from low → normal → high.
If it can’t evict anything, the new item is rejected.

**Drop reason:** `"capacity"`

### 2) Bytes cap (`opts.caps.maxBytes`)

If the queued bytes would exceed the cap, it tries to evict old items to free space.

**Drop reason:** `"bytes"`

### 3) Invalid item

If you enqueue without a `kind`, enqueue returns `""` and does nothing.

> Note
> Enqueue returns `""` (empty string) when it rejects an item. That is your “enqueue failed” signal.

---

## **2.5 How do retries and backoff work?**

**✅ Confirmed behavior:**

* The queue increments `meta.attempts` **before dispatch** and persists that update immediately (“crash-safe attempts”).
* On failure:

  * If attempts ≥ `meta.maxAttempts`: job is deleted and treated as poisoned.
  * Else: job gets a `meta.nextAt = Date.now() + backoffDelay` and is re-queued.

Backoff delay is:

```
delay = baseMs * factor^(attempts - 1) + jitter
```

Where `jitter` is a random number between `backoff.jitter[0]` and `backoff.jitter[1]` added on top.

### Common gotcha: “Why didn’t it retry later?”

The queue **does not schedule a timer** to wake up exactly at `nextAt`.

That means:

* It retries when something triggers a drain:

  * a new `enqueue()`
  * a job finishing (`handleResult()` calls `requestDrain()`)
  * a tab broadcast `wake`
  * the browser `online` event

> Tip
> Use `signals.backoffUntil()` to schedule your own wake-up:
>
> ```js
> const q = createOfflineQueue();
>
> // Naive wake scheduler
> setInterval(() => {
>   const t = q.signals.backoffUntil();
>   if (t && Date.now() >= t) q.flush(); // “kick” the drain loop
> }, 250);
> ```

---

## **2.6 Why is my queue “stuck” showing items, but nothing is sending?**

This almost always means one of these conditions:

### A) You’re offline

* The queue avoids dispatch when `navigator.onLine` is `false` (when available).
* `dispatch()` also returns `{ ok:false, error:"offline" }` if offline.

**Fix:** reconnect; the module listens for the browser `"online"` event and will attempt to drain.

### B) The head-of-lane job is delayed (`meta.nextAt`)

The dispatch loop checks the *first* job in a lane. If the first job isn’t runnable yet, it stops scanning that lane for now.

**Fix:** avoid “blocking the lane” with delayed items:

* Don’t enqueue lots of delayed items into the same lane if you also need immediate work.
* Consider using priority lanes strategically (see Chapter 7 recipes).

### C) Rate limiting is active (`opts.rate`)

If `perSec` is finite and tokens are empty, dispatch pauses.

**Fix:** increase `burst` or `perSec`.

---

## **2.7 How do I observe queue state in the UI?**

You have two layers:

### Signals (reactive primitives)

**✅ Confirmed exports:**

* `signals.size()` — queued items count
* `signals.inFlight()` — currently inflight count
* `signals.isFlushing()` — whether a drain slice is running
* `signals.backoffUntil()` — earliest `nextAt` timestamp among queued jobs (or `0`)
* `signals.lastError()` — last error record `{ item:{id,kind}, error:string }` (or `null`)

Signals are ideal for bindings, effects, and UI indicators.

### Events (imperative)

You can subscribe to:

* `"enqueue"`
* `"dispatch"`
* `"ack"`
* `"progress"` (emitted on ack)
* `"retry"`
* `"drop"`
* `"drain"`
* `"error"`

Example:

```js
const q = createOfflineQueue();

q.on("progress", ({ size, inFlight }) => {
  console.log("queue progress:", { size, inFlight });
});

q.on("error", ({ err, item }) => {
  console.warn("queue error:", item.id, String(err));
});
```

> Note
> `"progress"` is emitted on `"ack"` only (not on retry/drop), by design.

---

## **2.8 What’s the difference between plugins and `.on()` events?**

### Plugins (`opts.plugins` or `queue.use(plugin)`)

Plugins are lifecycle hooks that run *inside queue logic* and can optionally influence behavior.

**✅ Confirmed hooks used by this module:**

* `onItemEnqueue(item)`
* `onItemDispatch(item)`
* `onItemAck(item, res)`
* `onItemRetry(item, info)`
* `onItemDrop(item, info)`
* `onDrain()`
* `onError(err, item)`
* `onCustomDispatch(item)` *(special: can veto by returning `false`)*

### Events (`queue.on(name, fn)`)

Events are a DX/UI layer emitted by an internal bridging plugin.

They are great for:

* analytics
* debug logs
* UI status

They **do not** affect dispatch decisions.

> Tip
> Use plugins for “policy” (drop/merge/veto/metrics). Use events for “presentation” (UI + logging).

---

## **2.9 My `http.dispatcher` / `ws.dispatcher` only expects one argument — why does it receive two?**

The queue calls custom dispatchers like this:

* `http.dispatcher(job, cfg.http)`
* `ws.dispatcher(job, cfg.ws)`

So your dispatcher may receive a second config argument.

This is safe in JavaScript: a function declared with one param will simply ignore extras.

Example dispatcher:

```js
const q = createOfflineQueue({
  http: {
    dispatcher: async (job, httpCfg) => {
      // You can ignore httpCfg, or use it (idempotencyHeader, etc.)
      const { url, body } = job.payload;
      const res = await fetch(url, { method: "POST", body: JSON.stringify(body) });
      return { ok: res.ok, acked: res.ok };
    }
  }
});
```

---

## **2.10 Are `ws.maxRedeliveries` and `ws.jitter` used?**

**✅ Confirmed (by inspection):**

* They are present in defaults and config shape…
* …but **they are not used** by the built-in WebSocket dispatcher logic.

The queue uses:

* `ws.ackTimeoutMs` (passed into `emitALO` / `emitAck`)
* (Undocumented but supported) `ws.ackBridgeUrl` for the native `ws.send` fallback path

> Note
> Treat `ws.maxRedeliveries` and `ws.jitter` as **🧪 Experimental / optional** config placeholders unless you provide a custom WS dispatcher that uses them.

---

## **2.11 Can I enqueue “custom kinds” beyond `"http"` and `"ws"`?**

Yes.

If `job.kind` is neither `"http"` nor `"ws"`, the queue will call the plugin hook:

* `onCustomDispatch(job)`

If any plugin returns `false`, it’s treated as a veto:

* `{ ok:false, error:"custom_dispatch_veto" }`

Otherwise it assumes success:

* `{ ok:true, acked:true }`

Minimal pattern:

```js
const q = createOfflineQueue();

q.use({
  onCustomDispatch(job) {
    if (job.kind !== "telemetry") return true;
    // do something custom here
    // return false to veto / mark failure
    return true;
  }
});

q.enqueue({ kind: "telemetry", payload: { event: "opened" } });
```

---

## **2.12 What is `withDomGate()` and do I need it?**

It’s intended as an “optional DOM-safe wrapper” that integrates with `defer-dom.js`.

However:

* **⚠️ Needs verification:** the current implementation checks for `deferDomMod.deferMorph` and then calls it as `deferMorph(fn)` even though `deferMorph` (as provided) expects `(root, toNodeOrHtml, opts)` and not a function.

### Recommendation

* If you need DOM gating, use `deferDOM()` / `deferMorph()` directly from `defer-dom.js`.
* Treat `queue.withDomGate()` as **experimental** unless your local `defer-dom` API matches what `withDomGate` expects.

---

# **3. Summary**

By design, Offline Queue is a **non-blocking, persistence-capable, at-least-once dispatcher**:

* It’s reliable across reloads (with persistence).
* It favors UI responsiveness (time-sliced cooperative draining).
* It assumes you’ll use idempotency for replay safety.
* Cross-tab is “best effort wake”, not distributed locking.
* Signals + events make it easy to integrate with reactive UI.

---

Reply: **“Begin Chapter 13”** to continue.

# **RawNode Reactive — offline-queue.js Documentation**

## **CHAPTER 2 — When to Use Offline Queue vs Not Use It**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. What You’ll Decide in This Chapter**

This chapter helps you decide whether `offline-queue.js` is the right tool for your problem *before* you invest in wiring it into your app.

You’ll leave with:

* A clear “✅ use it / ❌ don’t use it” decision rule-set
* Practical scenarios that match the module’s **real behavior**
* Anti-patterns and traps that come directly from how the queue actually dispatches, retries, persists, and dedupes

`offline-queue.js` is explicitly designed as a **feature-rich, non-blocking offline queue** with persistence, a cooperative scheduler, priority lanes, retry/backoff, and both HTTP + WebSocket dispatch paths. ✅ Confirmed. 

---

# **2. When You SHOULD Use Offline Queue**

Use this module when you want **eventual dispatch** without blocking the UI thread, and you’re okay with the operational model:

* “Try now when online”
* “Retry later when not”
* “Persist jobs between reloads”
* “Drop jobs when TTL expires or attempts are exhausted”
* “Prefer higher priority work, but prevent starvation over time”

All of those behaviors are part of the declared design and implemented runtime flow. ✅ Confirmed. 

## **2.1 Offline-first HTTP mutations**

**Scenario:** Users submit forms (POST/PUT/PATCH), click “like”, add to cart, save drafts, etc. You want to enqueue the intent and deliver it when connectivity is good.

This is a first-class path: jobs with `kind: "http"` dispatch through either your custom HTTP dispatcher or the built-in `fetch`-based dispatcher. ✅ Confirmed. 

**Why it fits:**
The default HTTP dispatcher automatically applies a best-effort idempotency header using `job.meta.idempotencyKey || job.id`. ✅ Confirmed. 

> Tip
> If your backend supports idempotency keys, you can safely tolerate retries without creating duplicate side effects.

## **2.2 WebSocket event buffering while reconnecting**

**Scenario:** You have a Live / WS client and want to buffer outbound events while offline or during reconnect churn.

Jobs with `kind: "ws"` dispatch via:

* `ws.emitALO(...)` when available (preferred)
* `ws.emitAck(...)` if available
* `ws.emit(...)` fire-and-forget fallback
* `ws.send(JSON.stringify(pkt))` native WebSocket fallback
  ✅ Confirmed. 

This makes the module a practical “outbox” for event-style messaging.

## **2.3 You need priority lanes + concurrency control**

**Scenario:** Some jobs must go out ASAP (high priority), some can lag (normal/low), and you don’t want low-priority work to starve forever.

The queue uses **three lanes** (`high`, `normal`, `low`) with configurable concurrency per lane and an **aging promotion** mechanism. ✅ Confirmed. 

Default lane concurrency (if you don’t override `opts.lanes`) is:

* high: 4
* normal: 2
* low: 1
  ✅ Confirmed. 

This fits applications like:

* “Flush auth refresh + critical writes first”
* “Ship analytics later”
* “Let low-priority sync trickle”

## **2.4 You want persistence without pulling dependencies**

**Scenario:** You want the queue to survive reloads without bringing in a third-party job library.

The module includes built-in storage adapters:

* `memory` (default)
* `localstorage` (JSON-based)
* `indexeddb` (structured storage)
  ✅ Confirmed. 

On boot it loads persisted jobs, rebuilds lanes/dedupe, updates signals, and immediately schedules draining. ✅ Confirmed.

> Note
> If you pick `indexeddb` but `indexedDB` is unavailable, the queue automatically falls back to `memory` store selection logic. ✅ Confirmed. 

## **2.5 You want UI-friendly, non-blocking scheduling**

**Scenario:** Your app already does reactive rendering (signals/effects), and you refuse to introduce “long tasks” that freeze interaction.

The queue uses a cooperative scheduler with modes:

* `microtask`
* `raf`
* `idle`
  ✅ Confirmed. 

It also integrates with RawNode’s directive scheduler policy (so time slicing budgets can align across systems). ✅ Confirmed. 

And it explicitly coalesces drain triggers using `deferEffects(...)`, to keep reactive updates in a single wave after queue work. ✅ Confirmed.

## **2.6 You need reactive observability**

**Scenario:** You want your UI to show:

* queued size
* in-flight count
* whether flushing is active
* next backoff deadline
* last error

This is exactly why the module exposes bindable signals:
✅ Confirmed. 

---

# **3. When You Should NOT Use Offline Queue**

This module is powerful, but it is not a distributed message bus, and it does not magically provide “exactly once” delivery.

Use a different approach (or add server-side guarantees) in the following cases.

## **3.1 You need “exactly once” effects without server idempotency**

The queue retries. That means **duplicate deliveries are possible by design**.

* HTTP retries happen on errors / retryable statuses.
* WS retries happen when dispatch fails (depending on your dispatcher/client behavior).
  ✅ Confirmed (retry scheduling exists; HTTP considers 429/5xx failure). 

The default HTTP path *helps* by sending an idempotency header. But **your server must enforce it**. ✅ Confirmed (header injection). 

> Warning
> If your server is not idempotent and you enqueue mutations (payments, emails, irreversible operations), you can create duplicates during retries.

## **3.2 You need strict ordering guarantees**

The queue sorts jobs within lanes by `createdAt`, but it also dispatches concurrently per lane, and completion order is not guaranteed under concurrency. ✅ Confirmed (lane concurrency + inflight). 

If you need strict sequencing:

* set lane concurrency to `1`
* or enforce ordering at the server level

## **3.3 You need reliable multi-tab coordination (no locking)**

Cross-tab sync is explicitly “best-effort” using `BroadcastChannel`. ✅ Confirmed. 

BroadcastChannel messages include:

* `{ type: "ping" }` → responds with `{ type: "pong", size, inflight, online }`
* `{ type: "wake" }` → triggers a drain request
  ✅ Confirmed. 

There is **no distributed lock** across tabs here. So don’t assume:

* “only one tab will dispatch”
* “the queue is transactional across tabs”
* “jobs are de-duplicated across tabs beyond best-effort wake-ups”

## **3.4 You need to persist non-JSON payloads in localStorage mode**

The localStorage store uses `JSON.parse` / `JSON.stringify` for persistence. ✅ Confirmed. 

Also, the module estimates job “bytes” using `JSON.stringify(obj).length`. ✅ Confirmed. 

So in practice:

* Functions, DOM nodes, cyclic objects will not serialize
* Large payloads will inflate storage risk and can trigger queue byte caps

> Tip
> If you need durable large payloads, prefer `indexeddb` storage (and store only references/IDs in `payload` where possible).

## **3.5 You plan to use custom job kinds but haven’t installed a dispatcher plugin**

This is subtle and important:

If `job.kind` is neither `"http"` nor `"ws"`, dispatch does:

1. `bus.call("onCustomDispatch", job)`
2. If any plugin returns `false` → dispatch fails
3. Otherwise → dispatch returns `{ ok: true, acked: true }`
   ✅ Confirmed. 

That means: **a custom kind with no plugin is treated as “successfully acked” and will be removed**, even though nothing actually happened.

> Warning
> Do not enqueue `{ kind: "custom" }` (or any non-http/ws kind) unless you have a plugin implementing `onCustomDispatch` and you understand its return semantics.

## **3.6 You need “Background Sync” / Service Worker delivery**

This module runs in the page runtime and relies on:

* in-page scheduling
* browser connectivity events (`online`)
* in-page dispatch (`fetch`, WS client)
  ✅ Confirmed (uses `addEventListener("online", ...)` and in-page dispatchers). 

If you require service-worker-driven background delivery, you’ll need a different architecture (or explicitly integrate one).

---

# **4. Decision Matrix**

Use this as a quick “green light / red light” guide.

| Requirement / Constraint                                  | Offline Queue Fit? | Why                                                                    |
| --------------------------------------------------------- | ------------------ | ---------------------------------------------------------------------- |
| Offline-first HTTP writes with eventual send              | ✅ Yes              | First-class `kind:"http"` + retry/backoff + persistence.               |
| WS event outbox for Live-like systems                     | ✅ Yes              | Native WS dispatcher supports `emitALO`, `emitAck`, `emit`, `send`.    |
| UI must remain responsive during draining                 | ✅ Yes              | Cooperative scheduler + `deferEffects` coalescing.                     |
| Need “exactly once” without server support                | ❌ No               | Retries can duplicate; idempotency requires backend enforcement.       |
| Need strict ordering across multiple concurrent jobs      | ⚠️ Depends         | Concurrency breaks strict ordering; set concurrency to 1 if required.  |
| Need safe custom job kinds without extra code             | ❌ No               | Non-http/ws kinds auto-ack unless vetoed by plugin.                    |
| Need deterministic cross-tab single-dispatch behavior     | ❌ No               | BroadcastChannel is best-effort; no locking.                           |
| Need to persist complex/non-JSON payloads in localStorage | ❌ No               | localStorage store is JSON stringify/parse.                            |

---

# **5. Recommended “Start Here” Config Choices**

You’ll do the full deep-dive later (Chapter 6+), but for decision-making:

### **If you want reliability across reloads**

Use `storage: "indexeddb"` (when available). ✅ Confirmed (supported adapter). 

### **If you only need “buffer until next request”**

Use `storage: "memory"` (default). ✅ Confirmed (default). 

### **If you need “tiny persistence” and simple debugging**

Use `storage: "localstorage"` for small queues and easy inspection. ✅ Confirmed (supported adapter). 

### **If you care about UI smoothness**

Use `mode: "raf"` or `mode: "idle"` with an appropriate `sliceMs` budget (the queue supports both). ✅ Confirmed. 

> Note
> If your RawNode directives system has a shared scheduler policy, Offline Queue adopts that mode/budget by default. ✅ Confirmed. 

---

# **6. Summary**

Offline Queue is a strong match when you need:

* **Offline-tolerant network outbox**
* **Non-blocking draining**
* **Persistence**
* **Retry/backoff**
* **Priority + concurrency controls**
* **Reactive visibility (signals + events)**
  ✅ Confirmed. 

It is *not* a fit when you need:

* strict exactly-once semantics without server idempotency
* strict ordering under concurrency
* service-worker background sync delivery
* safe custom job kinds “by default”
* strong multi-tab transactional coordination
  ✅ Confirmed where applicable. 

---

Reply: **“Begin Chapter 3”** to continue.

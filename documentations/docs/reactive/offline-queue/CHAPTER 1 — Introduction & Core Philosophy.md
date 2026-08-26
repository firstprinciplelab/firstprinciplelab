# **RawNode Reactive — offline-queue.js Documentation**

## **CHAPTER 1 — Introduction & Core Philosophy**

*(Production-Grade, Enterprise-Level Documentation)*

---

### **Table of Contents (Full Module Documentation)**

* **CHAPTER 1** — Introduction & Core Philosophy *(this chapter)*
* **CHAPTER 2** — When to Use It vs Not Use It
* **CHAPTER 3** — Mental Model (How It Works Internally)
* **CHAPTER 4** — Quick Start (Minimal Example)
* **CHAPTER 5** — API Reference (Exhaustive)
* **CHAPTER 6** — Configuration & Options Deep Dive
* **CHAPTER 7** — Recipes (Real-World Patterns)
* **CHAPTER 8** — Performance Characteristics & Optimizations
* **CHAPTER 9** — Debugging & Troubleshooting
* **CHAPTER 10** — Security & Safety Notes
* **CHAPTER 11** — Compatibility
* **CHAPTER 12** — FAQ
* **CHAPTER 13** — Reference Appendix

---

# **1. Introduction**

`offline-queue.js` is RawNode Reactive’s **feature-rich, non-blocking offline queue**—a **build-free**, **no-third-party-deps** runtime designed to reliably deliver work (HTTP, WebSocket, and custom jobs) even when connectivity is unreliable. It’s specifically engineered to keep the UI responsive while it drains a queue in the background using a **cooperative scheduler** (microtask / rAF / idle) with small default time slices (~7ms).

At a high level, this module gives you one thing:

* A **factory**: `createOfflineQueue(opts?)` (ESM export)
* Plus a **UMD/IIFE global bridge** for `<script>` usage via `RawNodeReactive.OfflineQueue.createOfflineQueue`

It is built around a few “DX-first” and “production-first” promises:

* **Non-blocking by design** (work is sliced and rescheduled instead of running as one long task).
* **Persistent by default** (memory store always works; optional `localStorage` / `IndexedDB` when available).
* **Predictably retryable** (attempt counting + backoff scheduling + max-attempt poisoning).
* **Dedupable & mergeable** (via `dedupeKey` and an optional merge strategy).
* **Observable** (signals + events + plugin hooks).
* **Cross-tab “wake up” support** (best-effort `BroadcastChannel` pings to prompt draining).

> Note
> “Zero deps” here means **no external packages**. `offline-queue.js` does import internal RawNode Reactive modules (`effect-shim.js`, `directives.js`, and an optional `defer-dom.js`) that ship with the framework and stay build-free.

---

## **1.1 What the Module Exports**

This module intentionally keeps the public surface compact:

* **`createOfflineQueue(opts?)`** → returns a queue instance (methods, signals, runtime controls)
* **Global attach (UMD/IIFE)** → `RawNodeReactive.OfflineQueue.createOfflineQueue`

Even though the export surface is small, the returned queue instance is feature-rich (lanes, persistence, dispatchers, hooks, signals). You’ll see the full API in **Chapter 5**.

---

## **1.2 Confirmed Capabilities (From Code, Not Marketing)**

The following capabilities are **explicitly present in the implementation**:

* ✅ **Cooperative scheduler modes**: `"microtask" | "raf" | "idle"`, defaulting to `"microtask"` with a ~7ms slice budget (and it can inherit defaults from directive scheduling policy).
* ✅ **Priority lanes**: `high`, `normal`, `low` with separate concurrency limits and simple aging/promotion to reduce starvation.
* ✅ **Persistence adapters**: in-memory fallback + `localStorage` + `IndexedDB` (chosen by config and feature detection).
* ✅ **Dispatchers**:

  * HTTP dispatcher uses `fetch()` with an idempotency header (default header name is `"Idempotency-Key"`).
  * WS dispatcher supports multiple client shapes (`emitALO`, `emitAck`, `emit`, or `send`).
* ✅ **Crash-safety posture**: attempts are incremented and persisted **before** dispatch is started (so a crash won’t “forget” that an attempt happened).
* ✅ **Dedupe & merge**:

  * `dedupeKey` prevents duplicates
  * optional `merge(existing, next)` can merge/replace/ignore incoming duplicates
* ✅ **TTL expiry**: items can expire via `meta.expiresAt` and get dropped during draining.
* ✅ **Poisoning**: items are dropped after reaching `maxAttempts`.
* ✅ **Observability**:

  * **signals**: `size`, `inFlight`, `isFlushing`, `backoffUntil`, `lastError`
  * **events**: enqueue/dispatch/ack/retry/drop/drain/error/progress
  * **plugins/hooks**: lifecycle hooks like `onItemEnqueue`, `onItemDispatch`, `onItemAck`, `onItemRetry`, `onItemDrop`, `onDrain`, `onError`, plus `onCustomDispatch` for custom kinds

And a small “optional integration” is present:

* 🧪 **Optional DOM gate integration**: a best-effort dynamic import of `defer-dom.js`, plus a helper `withDomGate(fn)` meant to run work under Live’s observer pausing. This is **optional** and guarded at runtime.

> Warning
> In the provided sources, `withDomGate(fn)` calls `deferDomMod.deferMorph(fn)` with a **single argument**.
> But `defer-dom.js`’s `deferMorph` signature is `deferMorph(root, toNodeOrHtml, opts?)` and validates that `root` is an Element/Document/ShadowRoot.
> Treat `withDomGate()` as **experimental** until you confirm your local `defer-dom.js` version matches the intended call shape.

---

# **2. What Problem Does offline-queue.js Solve?**

Modern apps need to behave correctly when the network does not.

`offline-queue.js` exists because production user flows tend to break in the same ways:

### **✔ Challenge 1 — “Offline” should not equal “App is broken”**

If a user submits a form, clicks “save”, or performs an action while offline, the app should:

* accept the action,
* persist it,
* retry later automatically,
* and show progress.

This module provides a durable queue with retry/backoff, TTL, and max-attempt drop behavior to support that.

### **✔ Challenge 2 — Retry logic becomes unmaintainable when scattered**

Without a central queue, you end up with:

* ad-hoc retries per endpoint,
* inconsistent backoff behavior,
* duplicated events,
* no single place to observe failure reasons.

`offline-queue.js` standardizes that behavior with one shared queue and dispatchers.

### **✔ Challenge 3 — Background draining can freeze the UI**

Large queues + synchronous loops = long tasks.

This queue is explicitly designed to drain **cooperatively**, yielding between slices using microtasks / rAF / idle callback depending on mode.

### **✔ Challenge 4 — Offline queues must be observable**

You can’t build good UX without state:

* “how many are queued?”
* “how many are in flight?”
* “are we flushing?”
* “what’s the next backoff deadline?”
* “what was the last error?”

Those are exposed as **signals**, plus a tiny event layer for lifecycle events.

### **✔ Challenge 5 — Cross-tab reality**

Users open multiple tabs. You want “best effort” tab awareness so one tab can “wake” another to drain.

This module uses `BroadcastChannel` when available to send wake messages (without attempting full queue replication).

---

# **3. Why “Build-Free / No Third-Party Dependencies”?**

RawNode Reactive’s philosophy is:

### **“The browser is the runtime — ship primitives, not pipelines.”**

`offline-queue.js` leans fully into native platform APIs:

* scheduling primitives (`queueMicrotask`, `requestAnimationFrame`, `requestIdleCallback`)
* storage primitives (`localStorage`, `indexedDB`) guarded by feature detection
* networking primitives (`fetch`, WebSocket-like clients)
* cross-tab primitive (`BroadcastChannel`) when present

This gives you:

* **small footprint**
* **predictable behavior**
* **no dependency drift**
* **no “bundler required” constraint**

> Tip
> The module ships both **ESM** and an **IIFE/UMD footer**, so you can adopt it incrementally—import it in modern builds, or drop it into legacy pages without a bundler.

---

# **4. Relationship to the RawNode Reactive Framework**

Even though the queue can be used as a standalone primitive, it plugs into the RawNode Reactive ecosystem in three important ways:

## **4.1 Reactivity Integration via `effect-shim.js`**

The queue exposes bindable state via signals like:

* `offlineq:size`
* `offlineq:inFlight`
* `offlineq:isFlushing`
* `offlineq:backoffUntil`
* `offlineq:lastError`

These signals come from `effect-shim.js`’s `signal()` export (not from a third-party reactive library).

## **4.2 Flush Coalescing via `deferEffects()`**

Drain scheduling is wrapped in `deferEffects(...)`, which is designed to **coalesce downstream reactive updates into a single wave** after drain work. This matters when queue progress updates are driving UI bindings. (You’ll see this in action in later recipes.)

## **4.3 Shared Scheduling Policy with `directives.js`**

The queue reads scheduling defaults from `getDirectiveSchedulerPolicy()` when available, which allows directives, bindings, and queue draining to share a consistent “budget + mode” mental model across the app.

This is a subtle but important “framework cohesion” move: your template bindings and your queue drain don’t fight over the main thread—they follow the same policy baseline.

---

# **5. Philosophical Goals of offline-queue.js**

`offline-queue.js` is designed around production constraints, not toy examples:

### **1) Reliability Without Blocking**

Deliver queued work without freezing the UI. The queue’s scheduler explicitly yields between slices. 

### **2) Fairness Under Load**

Priority lanes exist, but starvation prevention exists too (simple aging/promotion). This keeps “low” priority work from becoming “never”.

### **3) Crash/Reload Survivability**

Persistence is not an afterthought: items can be stored in memory, localStorage, or IndexedDB depending on config and environment support.

### **4) Idempotency as a First-Class Concept**

The default HTTP dispatcher attaches an idempotency header keyed by `idempotencyKey` (or item id) so that retries can be safe when your server supports it.

### **5) Developer Joy Through Observability**

Signals, events, and plugins exist so that:

* UI can reflect “what’s happening”
* instrumentation can be added without forking the module
* lifecycle hooks can be used for analytics, logging, and policy enforcement

---

# **6. Who Should Use offline-queue.js?**

Use this module if you’re building any of the following:

* **Offline-first** or **network-resilient** experiences (forms, drafts, actions that must be delivered eventually).
* Apps that must avoid long tasks while processing background work (large backlogs, many queued operations).
* Systems where **dedupe** and **idempotency** matter (avoiding double submissions).
* Products that want **clean integration with reactive UI** (signals and effect-driven state).
* Multi-tab apps that benefit from best-effort cross-tab wake signaling.

> Note
> This module is written for **ES2020 browsers** and uses browser APIs when available (fetch, BroadcastChannel, indexedDB, localStorage). It contains runtime guards and fallbacks (e.g., to memory storage, or assuming online in unknown environments).

---

### **End of Chapter 1**

Reply: **“Begin Chapter 2”** to continue.

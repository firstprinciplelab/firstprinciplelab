# **RawNode Reactive — `reactivity.js` Documentation**

## **CHAPTER 4 — Cooperative Scheduler, Priorities, Batching & `nextTick()`**

*(Production-Grade, Enterprise-Level Documentation)*

**Source of truth:** `resources/assets/js/reactive/libs/reactivity.js` 

---

# **1. Why This Chapter Exists**

This module doesn’t “just” do fine-grained reactivity — it also ships a **cooperative, priority-aware scheduler** that controls *when* effects/computeds re-run, and *how* work yields to keep the main thread responsive. The scheduler is the difference between:

* ✅ smooth UI under heavy reactive churn
* ❌ long tasks, jank, and “why did my effect run 200 times?”

This chapter documents:

* **Task lanes** (`high` / `normal` / `low`)
* The **flush loop** and how yielding works
* **Batching** (`batch(fn)`) and its “schedule-on-exit” semantics
* **Transitions** (`startTransition(fn)`) and how they influence priority defaults
* **`nextTick(fn?)`** and what “tick” *actually* means in this engine

Everything below is **✅ Confirmed by source code**. 

---

# **2. Scheduler Mental Model**

## **2.1 What is “a task”?**

Internally, “tasks” are just **functions** placed into a lane queue. For reactive updates, those functions are typically **effect runners** (e.g. `node._runner`). 

A task is **deduped** (queued at most once per lane) because lane queues are implemented as `Set`s. 

## **2.2 The three lanes**

The scheduler maintains **three lane queues**:

* `P_HIGH` (lane index `0`)
* `P_NORMAL` (lane index `1`)
* `P_LOW` (lane index `2`)

Each lane is a `Set`, preserving insertion order while deduping tasks. 

### **Lane selection**

Lane selection is driven by a *priority string* passed to the internal scheduler:

* `"high"` → `P_HIGH`
* `"low"` → `P_LOW`
* anything else (including `"normal"` or `undefined`) → `P_NORMAL` 

> Note
> There is **no exported** `scheduleTask()` API. Priorities are mainly controlled through higher-level exports such as `effect(..., { priority })`, `watch(..., { flush })`, and transition helpers. 

---

# **3. Environment & Yielding Primitives**

This scheduler is intentionally “zero-dep” and works across environments by using small shims:

* Microtasks: `queueMicrotask` if available, else `Promise.resolve().then(...)` 
* Yielding:

  * `requestIdleCallback` if present
  * otherwise `requestAnimationFrame`
  * otherwise `setTimeout(fn, 0)` as a fallback rAF shim 

What this means in practice:

* In **modern browsers**, long reactive runs will yield to **idle time** when possible.
* In **older browsers / non-window envs**, yielding still happens via `requestAnimationFrame` or `setTimeout`. 

---

# **4. The Flush Loop Algorithm**

## **4.1 The core guarantee**

When work is scheduled, the scheduler:

1. Queues tasks into a lane (`high`/`normal`/`low`)
2. Ensures exactly one microtask “flush” is scheduled (`qMicro(flushLoop)`)
3. Runs tasks in slices, yielding between slices if work remains 

## **4.2 Key scheduler tunables**

The scheduler has a small fixed “policy” object:

| Field             | Meaning                                            | Default |
| ----------------- | -------------------------------------------------- | ------: |
| `sliceBudgetMs`   | time budget for `normal` and `low` lanes per slice |     `7` |
| `maxRunsPerSlice` | hard cap on total runs per slice (back-pressure)   |   `250` |
| `agingMs`         | “aging” threshold (see note below)                 |    `40` |

✅ Confirmed: `sliceBudgetMs: 7`, `maxRunsPerSlice: 250`, `agingMs: 40`. 

> Note
> “Aging” is currently **checked** but does not actively move tasks between lanes. The code checks `now - _queuedAt > agingMs` but does not change lane; it simply continues to run the task already in-hand. ✅ Confirmed. 

## **4.3 ASCII flow diagram**

```txt
scheduleTask(fn, prio)
   |
   v
Lane Set (deduped)  ---> ensure microtask flushLoop()
   |
   v
flushLoop():
  - drain HIGH (bounded by maxRunsPerSlice)
  - drain NORMAL (time-budget sliceBudgetMs + maxRunsPerSlice)
  - drain LOW (time-budget sliceBudgetMs + maxRunsPerSlice)
  - if more work: yield (idle -> raf -> microtask)
  - when empty: emit onIdle + drain nextTick queue
```

✅ Matches the implemented structure. 

## **4.4 Detailed lane behavior**

### **(1) HIGH lane**

* Runs **without a time budget**
* Still bounded by `maxRunsPerSlice` to avoid infinite starvation scenarios 

### **(2) NORMAL lane**

* Runs under a **deadline**: `start + sliceBudgetMs`
* Stops when:

  * queue is empty, or
  * `runs >= maxRunsPerSlice`, or
  * `_now() >= deadline` 

### **(3) LOW lane**

* Same deadline model as normal, runs only while time remains 

### **Yielding**

If queues are still non-empty, the scheduler yields:

* Prefer `requestIdleCallback(..., { timeout: 16 })` when available
* Else use `requestAnimationFrame`
* Then reschedules the next slice via a microtask `qMicro(flushLoop)` 

This is the core “cooperative scheduling” guarantee.

---

# **5. Idle Semantics & the `onIdle` Phase**

When the flush loop finishes and there is no more scheduled work, the scheduler triggers an “idle” phase:

* It throttles notifications so it doesn’t spam within the same idle period (`_lastIdleAt` / `_pendingIdleNotify`) 
* It schedules a microtask that:

  1. Calls plugin hook `onIdle` with payload `{ at: Date.now() }`
  2. Drains the `nextTick()` queue 

✅ This is where “Vue-like `nextTick` after flush” behavior comes from. 

---

# **6. Public API Reference (Scheduler-Facing Exports)**

This chapter covers the exports that directly influence scheduling:

| Export            | Type       | Purpose                                                                   | Status      |
| ----------------- | ---------- | ------------------------------------------------------------------------- | ----------- |
| `batch`           | `function` | Coalesce reactive notifications and schedule once on exit                 | ✅ Confirmed |
| `startTransition` | `function` | Mark a low-priority “transition window” affecting default effect priority | ✅ Confirmed |
| `nextTick`        | `function` | Promise that resolves after scheduler reaches idle                        | ✅ Confirmed |
| `createScheduler` | `function` | Back-compat wrapper (legacy scheduling API)                               | ✅ Confirmed |

All are present and exported in-module. 

---

# **7. `batch(fn)` — Coalescing Reactive Work**

## **7.1 Signature**

```js
batch(fn) -> any
```

* Increments internal `BATCH` depth
* Runs `fn()`
* On outermost exit (`BATCH === 0`), schedules a microtask that:

  * schedules nodes accumulated in `_BATCH_QUEUE`
  * clears the batch queue
  * calls `flushLoop()` 

✅ Confirmed. 

## **7.2 What `batch()` actually guarantees**

Inside a batch, signal writes do **not** immediately schedule effects; they are collected, and only scheduled once batching completes (outermost batch ends). ✅ Confirmed via batch mechanics + batched signal fanout behavior. 

> Tip
> Use `batch()` when you are about to do multiple `.set()` operations that would otherwise cause redundant re-runs.

## **7.3 Example: coalescing multiple sets**

```js
import { signal, effect, batch } from "./reactivity.js";

const a = signal(1);
const b = signal(2);

effect(() => {
  // Runs once after the batch completes (not twice).
  console.log("sum =", a() + b());
});

batch(() => {
  a.set(10);
  b.set(20);
});
```

Why it works: the scheduler defers re-running dependents until batch exit. 

## **7.4 Nested batching behavior**

Batching is **depth-based**:

* inner batches do not flush
* only the outermost batch triggers scheduling work on exit (`BATCH === 0`) 

---

# **8. `startTransition(fn)` — Low Priority Update Windows**

## **8.1 Signature**

```js
startTransition(fn) -> any
```

* Increments `TRANSITIONS`
* Runs `fn()`
* Decrements `TRANSITIONS`
* Ensures pending low-lane work progresses by scheduling a microtask flush (`qMicro(flushLoop)`) 

✅ Confirmed. 

## **8.2 What transitions influence (and what they don’t)**

### ✅ What it does

Effects created while `TRANSITIONS > 0` default to `"low"` priority *unless you override it*. ✅ Confirmed: `_priority: opts.priority || (TRANSITIONS > 0 ? "low" : "normal")`. 

### ❌ What it does not do

It does **not** automatically “downgrade” already-existing effects. It’s a *creation-time default*. ✅ Inferred directly from how `_priority` is computed in `effect()`. 

## **8.3 Example: defer “non-urgent” effects**

```js
import { signal, effect, startTransition } from "./reactivity.js";

const query = signal("");
const results = signal([]);

effect(() => {
  // This effect is "normal" priority.
  console.log("Query changed:", query());
});

startTransition(() => {
  // Effects created here default to low priority unless overridden.
  effect(() => {
    // expensive-ish derived work
    const q = query();
    results.set(q ? ["fake", "results", "for", q] : []);
  });
});
```

Why this matters: low-priority tasks are executed after high/normal work within the scheduler slice model. 

---

# **9. `nextTick(fn?)` — “After the Scheduler is Idle”**

## **9.1 Signature**

```js
nextTick(fn?) -> Promise<void>
```

* Always returns a `Promise`
* If `fn` is provided, it is called before the promise resolves
* If there is no queued work and the scheduler is not flushing, it resolves on the next microtask
* Otherwise, it queues a task into `_nextTickQ` and resolves it when the scheduler becomes idle (via `_drainNextTicks()`) 

✅ Confirmed. 

## **9.2 The key semantic**

`nextTick()` in this engine means:

> “Run after the current reactive work queue drains and the scheduler reaches idle.”

It is **not** tied to:

* DOM rendering completion
* animation frames
* “one event loop turn”

It’s scheduler-idle-based. ✅ Confirmed by the idle-drain design. 

## **9.3 Example: wait until all effects settle**

```js
import { signal, effect, nextTick } from "./reactivity.js";

const n = signal(0);

effect(() => {
  // scheduled; will rerun when n changes
  console.log("effect saw n =", n());
});

n.set(1);

// Wait for the scheduler to become idle again.
await nextTick();

console.log("scheduler idle after n.set(1)");
```

## **9.4 Example: using callback form**

```js
import { nextTick } from "./reactivity.js";

await nextTick(() => {
  console.log("runs before promise resolves");
});
```

---

# **10. `createScheduler()` — Back-Compat Wrapper**

## **10.1 Signature**

```js
createScheduler() -> { schedule(fn): void }
```

This is a legacy-friendly wrapper with a single method:

* `schedule(fn)` schedules a wrapped task at **normal priority**, swallowing task errors. ✅ Confirmed. 

```js
import { createScheduler } from "./reactivity.js";

const sched = createScheduler();

sched.schedule(() => {
  console.log("runs in normal lane");
});
```

> Note
> The wrapper always schedules with `"normal"` priority and does not expose lane choice. ✅ Confirmed. 

---

# **11. Edge Cases & Gotchas (Important in Production)**

## **11.1 “Why didn’t my `nextTick()` wait?”**

If the scheduler has **no work queued** and is **not flushing**, `nextTick()` resolves on the next microtask immediately. ✅ Confirmed. 

That is intentional: it behaves like “microtask tick” when idle, and “after flush” when busy.

## **11.2 High priority can delay normal/low**

If you schedule a lot of high-priority tasks, `normal` and `low` may not run within the same slice due to the global `maxRunsPerSlice` constraint. ✅ Confirmed by the shared `runs` counter across lanes. 

## **11.3 “Aging” is not lane promotion**

There is a wait-time check (`agingMs`), but no lane promotion logic is implemented right now. Don’t rely on it to “eventually promote” low tasks. ✅ Confirmed. 

## **11.4 Yielding differs by environment**

* If `requestIdleCallback` exists, the scheduler can yield to idle time.
* If it doesn’t, it yields to rAF.
* If neither exists, it yields via `setTimeout`. ✅ Confirmed via shims + yield path. 

---

# **12. Performance Notes (How to Keep Things Fast)**

## **12.1 Task deduping is a feature — use it**

Because lanes are `Set`s, scheduling the same task multiple times collapses into one queued instance. This drastically reduces “update storms” for effects that are dirtied repeatedly in a tight loop. ✅ Confirmed. 

## **12.2 Use `batch()` around loops**

If you are updating many signals, `batch()` prevents re-running dependents repeatedly. ✅ Confirmed. 

## **12.3 Prefer low priority for non-urgent work**

Use transition windows or explicit effect priorities for expensive “background” derivations so user interactions remain smooth. ✅ Confirmed that low lane exists and is drained after high/normal in the flush loop. 

---

# **13. Safety & Error Containment**

The scheduler is designed to **not crash the runtime** when tasks throw:

* `runOne(task)` catches exceptions and routes them to `handleError(...)` ✅ Confirmed. 
* `nextTick` callback execution is also wrapped in try/catch and routed to `handleError` ✅ Confirmed. 

This is intentional for production safety: one bad effect shouldn’t destroy all reactive progress.

---

# **14. Summary**

In this module, the scheduler is a first-class engine component:

* **Three priority lanes** (`high` / `normal` / `low`)
* A **cooperative flush loop** that time-slices work and yields
* An **idle phase** that drains `nextTick()` and notifies plugins
* `batch()` for deterministic coalescing
* `startTransition()` for defaulting work into low-priority lanes
* `nextTick()` for “after scheduler idle” semantics

✅ Everything above is grounded directly in `reactivity.js`. 

---

Reply: **“Begin Chapter 5”** to continue.

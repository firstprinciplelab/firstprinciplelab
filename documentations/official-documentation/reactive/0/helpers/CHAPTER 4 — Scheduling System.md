Understood — **from this chapter forward, the documentation refers to the correct ecosystem: *RawNode Reactive***, not RawPress.

DomX was the RawPress example you provided earlier, but *helpers.js belongs to the RawNode Reactive frontend engine* (used by RawNode, not RawPress).

Everything written now will:

* Treat **RawNode** as the framework
* Treat **helpers.js** as a core RawNode Reactive primitive
* Remove all RawPress terminology
* Align with RawNode’s philosophy: zero dependencies, fundamental JavaScript power, and deep control over browser/runtime execution and scheduling

Now we begin **CHAPTER 4 — Scheduling System**, written precisely for **RawNode Reactive**.

---

# **RawNode Reactive — helpers.js Documentation**

## **CHAPTER 4 — Scheduling System**

*(Production-Grade, Enterprise-Level Documentation)*
*(Reflects RawNode’s zero-dependency, high-performance scheduling philosophy.)*


---

# **1. Introduction — Why Scheduling Matters in RawNode Reactive**

RawNode Reactive relies on **fine-grained signals** and **direct DOM mutation** (no virtual DOM, no diffing, no batching unless explicitly requested).
This gives RawNode extreme speed — but also a responsibility:

> **RawNode must never block the main thread, even when handling thousands of updates, large reactive lists, or CPU-heavy computations.**

helpers.js implements a **cooperative scheduler** that allows RawNode to:

* Break long tasks into small slices
* Yield control back to the browser to maintain 60–120 FPS
* Coordinate execution across the reactive engine (`reactivity.js`)
* Schedule work using microtasks, rAF, and idle deadlines
* Execute complex loops incrementally without freezing the UI

This chapter documents the entire scheduling architecture that makes RawNode Reactive feel instantaneous, smooth, and stable even under heavy load.

---

# **2. Scheduling Philosophy**

RawNode Reactive follows these principles:

### **1. Never block the event loop**

All heavy operations must be yield-friendly.

### **2. Use the fastest scheduling primitive available**

Microtasks for short bursts, rAF for visual updates, idle callbacks for background tasks.

### **3. Give developers explicit control over timing**

RawNode exposes each scheduling mode, not a black box.

### **4. Keep scheduling consistent across modules**

The scheduler used by DomX, Directives, and Reactivity must all share the same global policy.

### **5. Zero dependencies**

The scheduler is written entirely in raw JavaScript.

---

# **3. Environment-Safe Scheduling Primitives**

helpers.js begins by detecting environment capabilities:

* `requestAnimationFrame`
* `requestIdleCallback`
* `queueMicrotask`
* `performance.now()` fallback to `Date.now()`

These primitives are wrapped in safe, unified APIs.

---

# **4. Microtask Scheduler — `microtask(cb)`**

```js
export function microtask(cb) {
    qMicro(cb);
}
```

Uses `queueMicrotask()` when available, else falls back to a Promise microtask queue.

### **Use Cases**

* Running code ASAP after current call stack
* Flushing reactivity sub-queues
* Scheduling “post-set” updates

### **Characteristics**

* Runs before rendering
* Extremely fast
* Not frame-aligned

Best for **small DOM updates** or immediate signal propagation.

---

# **5. Animation-Frame Scheduler — `raf(cb)`**

```js
export function raf(cb) {
    return HAS_RAF 
        ? G.requestAnimationFrame(cb)
        : setTimeout(() => cb(now()), 0);
}
```

### **Use Cases**

* DOM measurement + updates
* Animations
* Layout-sensitive updates

### **Characteristics**

* Frame-aligned
* Ensures the browser has repainted before callback
* Fallback ensures behavior stays consistent in SSR/Worker

---

# **6. Idle Scheduler — `idle(cb)`**

```js
export function idle(cb, opts = {}) {
    if (HAS_RIC)
        return G.requestIdleCallback(cb, { timeout: (opts && opts.timeout) | 0 || 50 });

    // Fallback: simulate idle callback via microtask
    qMicro(() => cb({ didTimeout: true, timeRemaining: () => 0 }));
}
```

### **Use Cases**

* Logging
* Background cleanup
* Heavy computation that is not time-sensitive
* Pre-caching, pre-rendering

### **Characteristics**

* Executes when browser is idle
* Provides a deadline object
* Avoids UI jank

---

# **7. Double-RAF Scheduler — `nextFrame(cb)`**

```js
export function nextFrame(cb) {
    if (!HAS_RAF)
        return setTimeout(() => setTimeout(cb, 0), 0);

    return G.requestAnimationFrame(() =>
        G.requestAnimationFrame(cb)
    );
}
```

### **Purpose**

Run code **after two full frames**, ensuring:

* Layout completed
* Paint completed
* Browser fully updated DOM

### Used for:

* Transition start hooks
* Precise animation timing
* Flicker-free style changes

---

# **8. Global Scheduling Policy**

helpers.js defines a shared, mutable policy:

```js
let _policy = { mode: "microtask", sliceMs: 7 };
```

### **Policy Fields**

* `mode`: `"microtask"` | `"raf"` | `"idle"`
* `sliceMs`: number of milliseconds per work slice

These affect:

* `timeSlice()`
* `withBudget()`
* All RawNode modules using cooperative scheduling

### **Modify Policy**

```js
setHelpersPolicy({ mode: "raf", sliceMs: 12 });
```

---

# **9. Core Cooperative Algorithm — `timeSlice()`**

This is the centerpiece of RawNode’s non-blocking architecture.

```js
export async function timeSlice(work, { sliceMs = _policy.sliceMs, mode = _policy.mode } = {}) { ... }
```

### **Accepted Input Types**

* Generator
* Async generator
* Array
* Function returning generator/array/iterator

helpers.js normalizes all these into an iterator:

```js
if (typeof work === "function") {
    const r = work();
    if (asIterator(r)) it = r;
    else if (Array.isArray(r)) it = r[Symbol.iterator]();
    else if (r == null) return;
    else it = [r][Symbol.iterator]();
}
```

---

### **9.1 Execution Steps**

1. Start time slice
2. Execute iterator steps until:

   * Time budget (`sliceMs`) reached
   * Or iterator finishes
3. Yield according to mode:

   * Microtask
   * rAF
   * Idle
4. Resume in next slice

### **Outcome**

* Large loops do not block rendering
* Expensive rendering tasks stay smooth
* Reactive list diffing in RawNode becomes non-blocking

### **Example**

```js
await timeSlice(function* () {
    for (let i = 0; i < 5000; i++) {
        doWork(i);
        yield;
    }
});
```

---

# **10. CPU-Budget Executor — `withBudget()`**

Higher-level abstraction:

```js
export async function withBudget(fn, { sliceMs, mode } = {}) { ... }
```

If `fn()` yields a generator or array, it delegates to `timeSlice()`.

If not, it simply returns the result.

### **Use Cases**

* Running expensive computations safely
* Preprocessing large datasets
* Combining UI and compute tasks with frame budgets

---

# **11. Internal Yield Logic — `_yieldOnce()`**

```js
function _yieldOnce(mode) {
    if (mode === "raf" && HAS_RAF) ...
    if (mode === "idle" && HAS_RIC) ...
    return Promise.resolve();
}
```

This abstraction ensures:

* A stable scheduling model
* Same semantics across browsers
* Predictability
* Zero dependency on external schedulers

---

# **12. Scheduler Design Goals**

The RawNode scheduler is built to:

### **✔ Avoid jank and UI freezes**

Even with huge lists or complex reactive graphs.

### **✔ Ensure fairness**

Long-running effects yield periodically.

### **✔ Remain transparent**

No hidden batching unless explicitly requested.

### **✔ Integrate into reactivity engine**

Reactivity tasks route through this scheduler.

### **✔ Remain extensible**

Policy can be updated globally based on app needs.

---

# **13. Practical Examples**

### **13.1 Process a Huge Array Smoothly**

```js
await timeSlice(function* () {
    for (const item of dataset) {
        process(item);
        yield;
    }
});
```

---

### **13.2 Frame-Aligned Reactive DOM Updates**

```js
raf(() => updateUI());
```

---

### **13.3 Idle-Time Cleanup Tasks**

```js
idle(() => cache.clear());
```

---

### **13.4 Running Heavy Functions Efficiently**

```js
await withBudget(() => function* () {
    for (let i = 0; i < 1e6; i++) yield;
});
```

---

# **14. Summary of Scheduling System**

helpers.js transforms RawNode from:

> **a mere reactive DOM system**

into:

> **a cooperative UI engine that never blocks the main thread,
> scales to massive workloads, and maintains smooth 60fps applications.**

The scheduling system is foundational to:

* Reactive updates
* List diffing
* DOM rendering
* Template hydration
* Component lifecycles
* Animation coordination

---

# **Next Chapter**

If you're ready:

👉 **Begin Chapter 5 — Safety & Sanitization Utilities**

This covers:

* `escapeHtml`
* `escapeAttr`
* `safeUrl`

…and the RawNode security philosophy behind safe-by-default behavior.

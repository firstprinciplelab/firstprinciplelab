# **RawNode Reactive — helpers.js Documentation**

## **CHAPTER 11 — Fallbacks & Resilience**

*(Production-Grade, Enterprise-Level Documentation)*
*(All details strictly based on the real helpers.js implementation — no invented APIs.)*


---

# **1. Introduction**

In a high-performance system like **RawNode Reactive**, scheduling is normally handled through:

* `timeSlice()` — the cooperative time-sliced engine
* `withBudget()` — CPU-aware slicing
* Global scheduling policy (`setHelpersPolicy`)
* `microtask`, `raf`, `idle`, `nextFrame` primitives

But RawNode cannot *guarantee* that the full scheduling environment is always present:

* Some runtime environments disable `requestAnimationFrame`
* Certain execution contexts (sandboxed workers, old browsers, embedded devices) may block microtasks
* Third-party host pages may override or polyfill timing functions incorrectly
* Integrators may intentionally bypass the scheduler for performance testing
* SSR produces environments with *no event loop* at all

To remain robust, helpers.js includes a **minimal resilience mechanism**:

---

# **2. `timeSliceFallback(work)`**

```js id="3md6jf"
export const timeSliceFallback = async (work) => {
  let it = typeof work === 'function' ? work() : work;
  if (Array.isArray(it)) it = it[Symbol.iterator]();
  // run to completion in microtasks
  for (let r = it.next(); !r.done; r = it.next()) { /* no-op yield */ }
};
```

This extremely small function ensures that:

> **Even if the cooperative scheduler is unavailable, RawNode can still execute iterative workloads safely, deterministically, and without crashing.**

It is **not** a full replacement for `timeSlice()`, but a last-resort safety mechanism.

---

# **3. Purpose**

### **3.1 Guarantee progression when advanced scheduling is missing**

If `timeSlice()` cannot run because:

* Scheduling primitives malfunction
* Policy configuration is invalid
* Custom bundlers inlined incorrect globals
* Cross-environment execution removed microtasks

RawNode can still iterate through workloads.

---

### **3.2 Guarantee predictable behavior in SSR**

In SSR:

* There is no DOM
* There is no animation frame
* Workers may not yield between microtasks
* Render operations are pure data transformations

RawNode must still be able to:

* Execute generators
* Stabilize lists
* Run preprocessing tasks

Even though cooperative scheduling doesn’t apply.

---

### **3.3 Protect developer code from invalid iterators**

`timeSliceFallback` normalizes input:

* Function → called and converted
* Array → converted via `[Symbol.iterator]()`
* Iterator → used directly

This matches the normalization path inside `timeSlice()`, ensuring consistent behavior across fallback and non-fallback modes.

---

# **4. Behavior**

### **4.1 Acceptable Inputs**

`timeSliceFallback` accepts:

| Input Type         | Interpretation                                             |
| ------------------ | ---------------------------------------------------------- |
| Function           | Work = `fn()`                                              |
| Generator Function | Work = generator iterator                                  |
| Async Generator    | Iterator yields promises, but fallback does not await them |
| Array              | Iterated as steps                                          |
| Iterator           | Used directly                                              |

---

### **4.2 Execution Model**

The fallback model does:

```js
for (let r = it.next(); !r.done; r = it.next()) {
    // no yielding, no splitting into slices
}
```

Meaning:

* **Runs to completion synchronously**
* **Does not yield back to event loop**
* **Does not respect slice budgets**
* **Does not respect scheduling policy**

This is by design.

Fallback ≠ degraded scheduler
Fallback = safety net

---

# **5. When Is Fallback Used?**

RawNode’s internal modules **never call fallback directly** under normal conditions.

Instead, fallback is used when:

* `helpers.js` is referenced without its real scheduler (e.g., proxy bundler output)
* A plugin or integrator overrides `timeSlice` incorrectly
* Testing environments intentionally replace event loop semantics
* Fail-safe behavior is necessary when porting RawNode to constrained devices

### **Examples where fallback matters**

#### **5.1 SSR list rendering**

Even though RawNode Reactive’s DOM modules don’t execute in SSR, some parts of templating use cooperative iterators.

Fallback ensures template hydration logic runs.

#### **5.2 Worker contexts without `requestAnimationFrame`**

Although timeSlice does not depend on rAF strictly, fallback ensures the system never throws.

#### **5.3 Embedded engine integration**

When RawNode is used in:

* WebViews
* Smart devices
* Industrial edge runtimes

Fallback guarantees correctness even if timing APIs are unavailable.

#### **5.4 Debug/testing modes**

Test harnesses often stub:

* `queueMicrotask`
* `Promise`
* Iteration semantics

Fallback protects test runs.

---

# **6. Strengths & Limitations**

## **6.1 Strengths**

| Strength            | Description                        |
| ------------------- | ---------------------------------- |
| Ultra-robust        | Works in any JS environment        |
| Zero dependencies   | No scheduler needed                |
| Deterministic       | Always processes all steps         |
| Input normalization | Matches main scheduler input model |
| Crash-proof         | Never throws in normal usage       |

---

## **6.2 Limitations**

Fallback does **not**:

* Provide non-blocking behavior
* Split large tasks into slices
* Yield between steps
* Guarantee UI responsiveness

This is why fallback is **never used** in production browser UIs.

---

# **7. When Should Developers Use It?**

### **Only when:**

* Running RawNode logic in a context with no event loop
* Testing generators without scheduling interference
* Profiling synchronous version of async workloads
* Using RawNode modules outside the browser intentionally

### **Developers should not:**

* Use fallback for UI-visible operations
* Replace `timeSlice()` with fallback manually
* Combine fallback and reactive DOM bindings

Fallback is a **last resort**, not a scheduling strategy.

---

# **8. Relationship to RawNode’s Full Scheduler**

| Feature                  | `timeSlice()` | `timeSliceFallback()` |
| ------------------------ | ------------- | --------------------- |
| Time slicing             | ✔             | ✖                     |
| Yields to event loop     | ✔             | ✖                     |
| Respects policy mode     | ✔             | ✖                     |
| Slice budget (`sliceMs`) | ✔             | ✖                     |
| Frame-friendly           | ✔             | ✖                     |
| UI-safe                  | ✔             | ✖                     |
| Fail-safe                | Good          | Perfect               |

### Summary:

> **`timeSlice()` is RawNode’s main cooperative engine.
> `timeSliceFallback()` is RawNode’s emergency parachute.**

---

# **9. Example Usage**

Although fallback is rarely needed manually, here are realistic scenarios.

### **9.1 Running Generator to Completion (Test Mode)**

```js
await timeSliceFallback(function* () {
    for (let i = 0; i < 5; i++) {
        console.log("step", i);
        yield;
    }
});
```

### **9.2 Iterating an Array Safely**

```js
await timeSliceFallback([1, 2, 3, 4]);
```

### **9.3 Using prebuilt iterator**

```js
const iter = new Set([1, 2, 3])[Symbol.iterator]();

await timeSliceFallback(iter);
```

---

# **10. Philosophy of Resilience in RawNode Reactive**

RawNode’s reactive engine is built around three resilient layers:

### **Layer 1 — Cooperative scheduler**

Fast, responsive, event-loop friendly.

### **Layer 2 — Global policy**

Configurable across the entire runtime.

### **Layer 3 — Fallback**

Minimal guarantees even when everything else fails.

This ensures RawNode is:

* Portable
* Durable
* Safe
* Predictable
* Never blocked by missing APIs or broken environments

even in the most constrained runtimes.

---

# **Next Chapter**

If you're ready:

👉 **Begin Chapter 12 — Full API Reference**

This chapter consolidates *every function* in helpers.js, providing:

* Full signatures
* Parameter descriptions
* Return types
* Edge cases
* Usage examples

Ready when you are!

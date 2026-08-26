# **RawNode Reactive — helpers.js Documentation**

## **CHAPTER 10 — Timing & Measurement Tools**

*(Production-Grade, Enterprise-Level Documentation)*
*(Accurate to the real helpers.js implementation — no invented APIs.)*


---

# **1. Introduction**

Timing is a critical part of modern reactive UIs. RawNode Reactive frequently needs to:

* Delay operations
* Abort delayed tasks safely
* Measure performance of reactive updates
* Profile hydration and rendering
* Execute UI-side timers without blocking
* Implement transition systems
* Support async workflows across Node + Browser + Worker environments

helpers.js implements **three foundational timing utilities**:

1. **`sleep(ms, signal?)`** — abortable delay (Promise-based)
2. **`wait`** — legacy alias for `sleep`
3. **`measure(name, fn)`** — high-precision performance measurement

These utilities are extremely small, framework-agnostic, and require **zero dependencies**, yet form the backbone of timing and profiling throughout RawNode’s reactive engine.

---

# **2. `sleep(ms, signal)` — Abortable Delay**

```js id="72zav8"
export function sleep(ms, signal) {
    return new Promise((res, rej) => {
        const id = setTimeout(res, ms | 0);
        if (signal && typeof signal.addEventListener === "function") {
            signal.addEventListener(
                "abort",
                () => {
                    clearTimeout(id);
                    rej(new DOMException("Aborted", "AbortError"));
                },
                { once: true }
            );
        }
    });
}
```

---

## **2.1 Purpose**

`sleep()` provides a **Promise-based delay** that is:

* Abortable via `AbortController`
* Safe across browser, Node, and Worker environments
* Guaranteed not to leak timers
* Designed for reactive workflows and transitions

### Why RawNode uses `sleep()` instead of native `setTimeout` directly:

* `sleep()` composes naturally with `async/await`
* `sleep()` supports abort signals
* `sleep()` is standardized & SSR-safe
* RawNode’s watcher and scheduler integrations use this pattern

---

## **2.2 Behavior**

### **Normal resolution**

```js id="hjm59l"
await sleep(500);
console.log("500ms passed");
```

### **Abortable**

```js id="d6prya"
const controller = new AbortController();

sleep(3000, controller.signal)
  .then(() => console.log("done"))
  .catch(err => console.log(err.name));  // "AbortError"

controller.abort(); // Cancels timer
```

### **Invalid or missing signal**

If no abort signal is passed, sleep is equivalent to a normal `setTimeout`.

---

## **2.3 Use Cases in RawNode Reactive**

* Debounce & throttle utilities in UI components
* Transitions (`startTransition`, route animations, etc.)
* Async directive operations
* Delayed DOM state changes
* Tear-down timers during unmount
* Polling loops

Because `sleep()` integrates abort semantics, it avoids the long-standing issue of timers firing after a component unmounts.

---

# **3. `wait` (Alias for sleep)**

```js id="hbkocj"
export const wait = sleep;
```

### **Purpose**

Backward compatibility for older RawNode code.

Modern RawNode Reactive code should prefer `sleep()` unless explicit aliasing is desired.

---

# **4. `measure(name, fn)` — High-Precision Task Profiler**

```js id="6x4luq"
export async function measure(name, fn) {
    const t0 = now();
    const out = fn && fn();
    const r = isPromise(out) ? await out : out;
    return { name: String(name || ""), durationMs: now() - t0, result: r };
}
```

---

## **4.1 Purpose**

`measure()` wraps synchronous or asynchronous functions and returns:

* **Task name**
* **Execution duration in milliseconds**
* **The function result**

This gives RawNode a tiny, dependency-free profiling tool used in:

* Devtools
* Debug logs
* Performance testing
* Hydration profiling
* Transition timing
* Render cycle analysis
* Slow task diagnostics

While extremely small, this function provides **high-impact insight** into application runtime behavior.

---

## **4.2 Behavior**

### **Sync Function**

```js id="cl5m5a"
const result = measure("compute", () => heavySyncTask());
console.log(result);
// { name: "compute", durationMs: 12.54, result: ... }
```

### **Async Function**

```js id="r1mp6b"
const stats = await measure("fetchUsers", async () => {
    return fetch("/api/users").then(r => r.json());
});
```

### **Output Schema**

```ts
interface MeasureResult<T> {
    name: string;
    durationMs: number;
    result: T;
}
```

### **Clock Source**

* Uses `performance.now()` when available
* Falls back to `Date.now()` in non-browser environments

---

## **4.3 Accuracy**

Because RawNode uses `now()`:

```js id="nka3b3"
const _now = G.performance?.now ? () => G.performance.now() : () => Date.now();
```

Measurement resolution adapts to environment:

| Environment | Resolution                                    |
| ----------- | --------------------------------------------- |
| Browser     | Sub-millisecond                               |
| Node.js     | Sub-millisecond (when performance API exists) |
| Workers     | Sub-millisecond                               |
| Legacy/SSR  | Millisecond                                   |

---

## **4.4 Use Cases**

### **Profiling Reactive Updates**

```js id="yvmw4f"
measure("effect-run", () => {
    myEffect();
});
```

### **Benchmarking UI operations**

```js id="ox6pfq"
await measure("dom-update", () => {
    list.forEach(updateNode);
});
```

### **Tracking animation durations**

```js id="z0jtnp"
const fadeStats = await measure("fade-animation", () =>
    fadeElement(el, 300)
);
```

### **Logging expensive operations**

```js id="0o3url"
const out = await measure("load-products", fetchProducts);
if (out.durationMs > 100) console.warn("Slow API:", out);
```

---

# **5. Timing Tools & RawNode’s Reactor Model**

These utilities integrate tightly with the RawNode scheduler and reactivity system:

### **`sleep()`**

* Used by transition logic
* Defers reactive updates safely
* Plays well with batch scheduling

### **`measure()`**

* Helps profile effects, computeds, DOM updates
* Supports RawNode devtools & debug plugins

Together, they provide temporal control that is:

* Precise
* Portable
* Safe
* Zero dependency
* Fully compatible with concurrent reactive tasks

---

# **6. Summary Table**

| Utility             | Purpose                  | Async? | Abortable? | Notes                                  |
| ------------------- | ------------------------ | ------ | ---------- | -------------------------------------- |
| `sleep(ms, signal)` | Promise-based timer      | ✔      | ✔          | Uses `AbortSignal`                     |
| `wait`              | Alias for `sleep`        | ✔      | ✔          | Legacy support                         |
| `measure(name, fn)` | Profile sync/async tasks | ✔      | N/A        | Returns `{ name, durationMs, result }` |

helpers.js treats timing as a first-class concern in RawNode’s architecture.

---

# **Next Chapter**

If you're ready:

👉 **Begin Chapter 11 — Fallbacks & Resilience**

This covers `timeSliceFallback` and the design of resilient execution paths when cooperative scheduling is unavailable or disabled.

Just say the word!

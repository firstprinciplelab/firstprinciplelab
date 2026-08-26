# **RawPress Reactive — helpers.js Documentation**

## **CHAPTER 3 — Core Concepts & Mental Model**

*(Production-Grade, Enterprise-Level Documentation)*
*(All descriptions grounded strictly in the real source code — no invented APIs.)*


---

# **Overview**

`helpers.js` is not a collection of random utilities — it is a **coherent foundation** for the RawPress Reactive runtime. The module is structured around **five core pillars**:

1. **Environment Awareness & SSR Safety**
2. **Cooperative Scheduling & Time-Sliced Execution**
3. **Safe-by-Default Operations**
4. **Lightweight DOM-Lite Utilities**
5. **Robust, Functional Utility Primitives**

These five pillars explain **why every function exists** and **how they fit together**.

This chapter breaks down the conceptual architecture and mental models you need before diving into the API surface.

---

# **1. Environment Awareness & SSR Safety**

helpers.js must run in:

* Browser
* Web Worker
* Node.js SSR
* Hybrid environments

Because of this, the file begins by detecting the environment:

```js id="yjs7qu"
const G = typeof globalThis !== "undefined" ? globalThis
        : typeof window !== "undefined" ? window
        : typeof self !== "undefined" ? self
        : {};
```

Using `G`:

* The module accesses globals safely (`performance`, `requestAnimationFrame`, etc.)
* No “ReferenceError: window is not defined”
* Same behavior in SSR and browser

### **1.1 DOM detection**

```js id="epomxg"
const HAS_DOC = typeof document !== "undefined" && !!document;
```

This powers all DOM utilities:

* `qs`, `qsa` → return `null` or `[]` on SSR
* `on`, `off`, `delegate` → return no-op cleanup functions
* No environment ever throws due to missing DOM primitives

### **Mental Model:**

> **helpers.js never assumes the presence of the DOM.
> Everything it does must work in SSR, Node, Workers, and browsers.**

This is critical to RawPress’s “unified full-stack” philosophy.

---

# **2. Cooperative Scheduling & Non-Blocking Execution**

This is the **most important conceptual pillar** of helpers.js.

RawPress Reactive requires that:

* **Large workloads never block the main thread**
* **Rendering stays responsive**
* **Reactivity updates run smoothly**
* **Animations do not stutter**
* **Long loops do not freeze the UI**

helpers.js implements a lightweight, dependency-free scheduler built entirely around **time slicing** and **microtask/RAF/idle** yielding.

---

## **2.1 Scheduling Modes**

helpers.js supports three modes:

| Mode        | Yield Mechanism                     | Use Case                                      |
| ----------- | ----------------------------------- | --------------------------------------------- |
| `microtask` | `queueMicrotask()` or Promise       | Fastest; very responsive, may compete with UI |
| `raf`       | `requestAnimationFrame()`           | UI-aligned updates, animation-friendly        |
| `idle`      | `requestIdleCallback()` or fallback | Background tasks, large computations          |

The global policy:

```js id="bjw3br"
let _policy = { mode: "microtask", sliceMs: 7 };
```

controls the behavior of both:

* `timeSlice(work)`
* `withBudget(fn)`

This ensures consistent workload scheduling across DOM directives, reactivity effects, and component rendering.

---

## **2.2 Yielding Logic**

The internal `_yieldOnce()` function chooses the appropriate yield mechanism:

```js id="u3z5iy"
if (mode === "raf") ...
if (mode === "idle") ...
return Promise.resolve(); // microtask fallback
```

### Yield guarantees:

* **microtask** → resume ASAP
* **raf** → next animation frame
* **idle** → when browser has spare cycles

### Mental Model:

> **helpers.js gives the developer control over *when* long operations pause and resume**,
> enabling smooth UI even when processing 10k+ elements or complex computation.

---

## **2.3 timeSlice() — The Core Scheduling Engine**

This is the most important function in helpers.js:

```js id="xu2m0i"
export async function timeSlice(work, { sliceMs, mode } = {}) { ... }
```

### Inputs:

* A generator function
* An async generator
* An array of steps
* A function returning any of the above

### Output:

* A Promise resolving when all slices finish

### Behavior Summary:

1. Convert `work` → iterator
2. While the current time slice hasn’t exceeded `sliceMs`, continue `next()` steps
3. When time budget is exceeded, yield via `_yieldOnce()`
4. Continue until iterator indicates `done: true`

### Mental Model:

> **Large workloads become “chunked” into small slices that yield back to the event loop,
> so the UI stays interactive at all times.**

This is central to RawPress's ability to handle large lists and dynamic UIs without freezing.

---

## **2.4 withBudget() — High-Level Cooperative Execution**

`withBudget()` makes long-running functions automatically use time slicing if they:

* Return a generator
* Return an array
* Return an async iterator

Otherwise, it runs them normally.

This provides **an ergonomic way to make expensive operations responsive**.

---

## **2.5 nextFrame(), microtask(), idle(), raf()**

These functions give developers **precise control over scheduling**, offering:

* Layout/paint synchronization (`nextFrame`)
* Idle-phase operations (`idle`)
* Stable microtask queuing (`microtask`)
* UI frame scheduling (`raf`)

These are primitives used internally by RawPress’s:

* DOM diffs
* Directive rendering
* Transition animations
* Async bindings

---

# **3. Safe-by-Default Behavior**

helpers.js treats all external input as **potentially unsafe**.

### **3.1 HTML Escaping**

```js id="r8jpw5"
escapeHtml("<div>") // "&lt;div&gt;"
```

### **3.2 Attribute Escaping**

```js id="pcaudo"
escapeAttr('"test"') // "&quot;test&quot;"
```

### **3.3 URL Sanitization**

Only allows trusted schemes:

```js id="61su0d"
safeUrl("javascript:alert(1)")  // "about:blank"
safeUrl("https://google.com")  // "https://google.com"
```

### Mental Model:

> **helpers.js assumes all user-controlled strings are dangerous until proven otherwise.**

This is the security foundation for RawPress's HTML rendering pipeline.

---

# **4. DOM-lite Utilities (SSR-Safe DOM Handling)**

helpers.js defines minimal DOM utilities that:

* Never throw in SSR
* Provide consistent behavior across environments
* Reduce boilerplate in higher-level modules

### Included:

| Utility    | Purpose                                       |
| ---------- | --------------------------------------------- |
| `qs`       | SSR-safe `querySelector`                      |
| `qsa`      | SSR-safe `querySelectorAll`                   |
| `on`       | Add event listener with safe cleanup          |
| `off`      | Remove event listener                         |
| `delegate` | Event delegation with auto-bubbling traversal |
| `hasDoc`   | Detect whether DOM is available               |

### Why not use native DOM directly?

Because RawPress must run *everywhere*:

* Browser
* SSR
* Web Worker
* Script-tag mode
* ES module

DOM-lite utilities guarantee uniform behavior.

---

# **5. Object & Collection Utilities**

helpers.js implements specialized utilities for RawPress internal behavior.

### **5.1 shallowMerge()**

Simple, predictable, immutable merge:

```js id="v3kjq6"
shallowMerge({ a: 1 }, { b: 2 }) // { a: 1, b: 2 }
```

### **5.2 deepMergeShallowLeaf()**

Merges objects up to a fixed depth, then overwrites:

```js id="g4ke63"
deepMergeShallowLeaf({ a: { x: 1 } }, { a: { y: 2 } }, 1)
// { a: { x: 1, y: 2 } }
```

### **5.3 stableStringify()**

Deterministic JSON stringify with sorted keys and circular detection.

Used for:

* Caching keys
* Debug output
* State snapshotting

### **5.4 memoWeak()**

WeakMap + Map hybrid memoizer.

### **5.5 LRU()**

A tiny, efficient Least-Recently-Used cache:

```js id="etzszx"
const cache = LRU(256);
cache.set("a", 1);
cache.get("a"); // 1
```

### **5.6 Ring()**

Fixed-size ring buffer for small history tracking.

---

# **6. String & Case Utilities**

helpers.js implements the three most common case-conversion and nullish-handling helpers used by RawPress:

### `camelToKebab("fontSize") → "font-size"`

### `kebabToCamel("font-size") → "fontSize"`

### `trimNullish(null) → ""`

These utilities keep template processing, directive parsing, and style manipulation predictable.

---

# **7. Type Guards**

helpers.js includes internal-type guards used by domx.js, reactivity.js, and directives:

| Guard       | Meaning                                              |
| ----------- | ---------------------------------------------------- |
| `isPromise` | Value is a Promise-like object                       |
| `isNode`    | Value is DOM Node or SSR-compatible node-like object |
| `isElement` | Value is DOM Element or SSR-compatible node-like     |
| `isSignal`  | Heuristic detection of RawPress signals or refs      |

These guards allow RawPress to detect:

* Whether something can be appended to DOM
* Whether a value represents reactive state
* Whether a function returns a promise
* Whether bindings are compatible with DOM operations

---

# **8. Timing & Profiling Utilities**

### **sleep(ms, signal)**

Abortable delay (AbortSignal-aware).

### **measure(name, fn)**

Returns:

```js id="kmt1mq"
{ name, durationMs, result }
```

Used heavily in:

* Performance diagnostics
* Router transitions
* Development tooling

---

# **9. Fallbacks & Resilience**

### **timeSliceFallback()**

If helpers are not available, RawPress can still:

* Run iterators
* Avoid catastrophic failure
* Perform microtask-based iteration in degraded mode

This ensures the system degrades gracefully even in constrained environments.

---

# **10. Mental Model Summary**

helpers.js embodies the following conceptual guarantees:

---

## **✔ Guarantee 1: “Never block the main thread.”**

Time slicing, scheduling modes, and microtask yielding ensure UI responsiveness.

---

## **✔ Guarantee 2: “Be safe by default.”**

Escape HTML, attributes, and URL schemes unless explicitly unsafe.

---

## **✔ Guarantee 3: “Work everywhere.”**

SSR-safe, worker-safe, browser-safe, dependency-free.

---

## **✔ Guarantee 4: “Utilities should be simple, predictable, and pure.”**

No side effects. No hidden caches (except intentional ones like memoWeak or LRU).

---

## **✔ Guarantee 5: “Expose the minimal primitives other modules rely on.”**

helpers.js is the *shared foundation* across RawPress frontend modules.

---

# **Next Step**

If you are ready:

👉 **“Begin Chapter 4 — Scheduling System”**

This is the largest and most important chapter, covering:

* raf
* idle
* microtask
* nextFrame
* timeSlice
* withBudget
* scheduling policy

And deep-dive examples on real-world usage.

# **RawNode Reactive — `helpers.js` Documentation**

## **CHAPTER 3 — Mental Model & Internal Architecture**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. What This Chapter Explains**

This chapter explains **how `helpers.js` actually works internally**, so you can use it predictably across:

* **Browser** runtime (full DOM available)
* **SSR / non-DOM** runtime (no `document`, no `Node`, no `Element`)
* **Performance-critical** flows (chunked work via generators)

You’ll learn:

* The **environment snapshot model** (`HAS_DOC`, `HAS_RAF`, `HAS_RIC`) and what it implies.
* The **shared scheduling policy** (`mode`, `sliceMs`) and who it affects.
* The **actual time slicing algorithm** used by `timeSlice()` and what “work” really means here.
* Where safety/escaping and DOM-lite utilities fit in the system.

✅ Confirmed by source: `resources/assets/js/reactive/libs/helpers.js`. 

---

# **2. The Module’s Core Design Pattern**

At a high level, `helpers.js` is built around one recurring pattern:

## **A. Snapshot environment once, then guard everything**

On module evaluation (import time), it captures:

* A global object reference `G` (`globalThis` → `window` → `self` → `{}`)
* Feature flags:

  * `HAS_DOC` (`document` exists)
  * `HAS_RAF` (`requestAnimationFrame` exists)
  * `HAS_RIC` (`requestIdleCallback` exists)
* A high-resolution clock `now()` using `performance.now()` when available.

This means the module behaves like a **stable platform adapter**: it doesn’t constantly re-check the environment.

> **Warning**
> Because feature detection happens **once at import time**, adding polyfills *after* importing `helpers.js` will not update `HAS_RAF/HAS_RIC/HAS_DOC`. If you rely on polyfills, load them **before** importing this module. 

---

# **3. Internal Building Blocks**

## **3.1 Environment shims**

### **Global pointer (`G`)**

`G` is chosen once from:

1. `globalThis`
2. `window`
3. `self`
4. fallback `{}`

This is what the module uses to access browser APIs safely (e.g. `G.requestAnimationFrame`). 

### **Microtask queue (`qMicro`)**

Microtasks are scheduled via:

* `queueMicrotask` if available
* otherwise a Promise chain: `Promise.resolve().then(fn).catch(() => {})`

That final `.catch(() => {})` is important: it prevents *unhandled rejection noise* in some environments if `fn` throws. 

### **Clock (`now`)**

`now()` uses:

* `performance.now()` if available
* else `Date.now()`

This clock is used by `raf()` fallback and by `timeSlice()` for budgeting. 

---

## **3.2 Shared policy (`_policy`)**

The module owns a single shared policy object:

```js
{ mode: "microtask", sliceMs: 7 }
```

* `mode` is a **scheduler yield strategy** (`"microtask" | "raf" | "idle"`)
* `sliceMs` is the **time budget per slice** (integer milliseconds)

You can mutate it via `setHelpersPolicy()` and read it via `getHelpersPolicy()`. 

> **Note**
> Policy is global *within this module instance*. Any caller importing the same module instance shares the same policy.

---

# **4. The Scheduling Mental Model**

`helpers.js` exports three “one-shot scheduling” helpers and two “cooperative” helpers:

* **One-shot:**

  * `microtask(cb)`
  * `raf(cb)`
  * `idle(cb)`
  * `nextFrame(cb)` (double-RAF)
* **Cooperative / chunking:**

  * `timeSlice(work, opts)`
  * `withBudget(fn, opts)`

### **Core idea: you choose how often to yield**

* `microtask` yields the least (fastest, but can still block painting)
* `raf` yields to the next frame
* `idle` yields to idle periods (when available)

✅ Confirmed scheduling functions and fallbacks exist exactly as exported. 

---

## **4.1 One-shot scheduling**

### **`microtask(cb)`**

* Always schedules `cb` “soon” via `qMicro`.
* No return value is specified.
* No DOM required.

### **`raf(cb)`**

* If `requestAnimationFrame` exists: uses it directly.
* Otherwise: `setTimeout(() => cb(now()), 0)`

**Important detail:** in the fallback, the callback receives a timestamp from `now()`, matching rAF’s “timestamp argument” convention. 

### **`idle(cb, opts)`**

* If `requestIdleCallback` exists:

  * calls it with `{ timeout: (opts.timeout|0) || 50 }`
* Otherwise:

  * microtasks a fake idle deadline: `{ didTimeout: true, timeRemaining: () => 0 }`
  * returns `0`

> **Gotcha**
> Passing `timeout: 0` does **not** mean “no timeout” here — because `(0|0) || 50` becomes `50`. Use a positive number if you want a tiny timeout (e.g. `1`). 

### **`nextFrame(cb)`**

* In browsers: runs `cb` after **two** animation frames.
* Without rAF: falls back to `setTimeout(() => setTimeout(cb, 0), 0)`.

The purpose is to ensure layout + paint opportunities have happened before the callback. 

---

## **4.2 Cooperative yielding (`_yieldOnce`)**

Internally, `timeSlice()` yields using `_yieldOnce(mode)`:

* `"raf"` → await next animation frame (if available)
* `"idle"` → await next idle callback (if available) with timeout derived from `_policy.sliceMs` (clamped 4..50)
* otherwise → `Promise.resolve()` (microtask boundary)

> **Warning**
> When yielding in `"idle"` mode, the idle callback timeout is **not taken from the per-call `sliceMs` option**. It uses the module policy `_policy.sliceMs` (clamped). This can matter if you pass a custom `sliceMs` to `timeSlice()` but expect the idle timeout to follow it. 

---

# **5. The `timeSlice()` Algorithm**

This is the most important “mental model” function in the file.

## **5.1 What counts as “work”? (Critical)**

Despite the comment “array (of steps)”, the implementation treats work as:

* A **generator** / **async generator** where the generator body does work, and `yield` marks safe breakpoints
* Any iterator/asyncIterator-like object
* An array (iterated, but the yielded values are not executed)

**Key reality: `timeSlice()` does not run yielded values.**
It simply advances the iterator by calling `next()` repeatedly until it reaches the time budget, then yields control, and continues.

✅ Confirmed: the loop calls `next()` and ignores `r.value` unless `r.done`. 

---

## **5.2 Normalization: how inputs become an iterator**

`timeSlice(work, opts)` accepts:

* `work` as:

  * function returning iterator/array/value/null
  * an iterator / async iterator
  * an array

Normalization rules:

1. If `work` is a **function**:

   * call it: `const r = work()`
   * if `r` is iterator-like → use it
   * else if `r` is an array → convert to iterator
   * else if `r == null` → return immediately
   * else → wrap single value into a one-item iterator
2. If `work` is an **array** → `work[Symbol.iterator]()`
3. If iterator-like → use it
4. Else → return immediately

✅ Confirmed by source. 

---

## **5.3 Main loop (budgeted slices)**

Pseudocode of the real loop:

```
normalize(work) -> iterator it
isAsync = it has Symbol.asyncIterator

while true:
  start = now()

  do:
    r = await it.next()
    if r.done: return r.value
  while now() - start < sliceMs

  await yieldOnce(mode)
```

### **ASCII flow diagram**

```
 work input
    |
    v
 [normalize]
    |
    v
 iterator / asyncIterator
    |
    v
+------------------------------+
| while (true)                 |
|   start = now()              |
|   do                         |
|     r = await next()         |
|     if r.done -> return      |
|   while (now()-start<slice)  |
|   await yieldOnce(mode)      |
+------------------------------+
```

✅ Confirmed implementation and defaults (`sliceMs` / `mode` default from policy). 

---

## **5.4 Returns and observable behavior**

### **Return value**

* If `work` is a generator/async generator that `return`s a value → `timeSlice()` resolves to that value.
* For arrays / iterables that end naturally without a `return value` → resolves to `undefined`.

### **Side effects**

* `timeSlice()` itself performs no side effects except advancing the iterator.
* The *work* happens inside the generator body as it runs between yields.

---

# **6. The `withBudget()` Mental Model**

`withBudget(fn, opts)` is intentionally minimal:

1. Calls `fn()` (no args)
2. If the return value is:

   * iterator / async iterator / array
     → delegates to `timeSlice(...)`
3. Otherwise:

   * returns the value directly (fast path)

✅ Confirmed by source. 

> **Warning**
> `withBudget()` does **not** automatically chunk a heavy synchronous function unless it returns a generator/iterator/array.
> If your function does heavy work and returns a plain value, it will run to completion and can still block the main thread. 

---

# **7. How “Safety” Utilities Fit the Architecture**

The security-related functions are simple, deterministic, and intentionally conservative:

* `escapeHtml(str)` escapes `& < > " '`
* `escapeAttr(str)` is an alias of `escapeHtml`
* `safeUrl(url, fallback)` is an allow-list URL sanitizer

### **`safeUrl()` scheme allow-list**

Allowed schemes:

* relative (no scheme)
* `http`, `https`
* `mailto`, `tel`
* `ws`, `wss`

Any other scheme returns the fallback (`"about:blank"` by default). 

> **Security note**
> `safeUrl()` is a **scheme allow-list**, not a full URL parser. It does not attempt to normalize Unicode tricks, decode entities, or validate hostnames. It’s meant as a small “do not allow `javascript:`” guard. 

---

# **8. DOM-lite Architecture (SSR-Safe by Construction)**

All DOM-lite helpers are guarded by `HAS_DOC`, which is captured at import time:

* `hasDoc()` returns that snapshot boolean.
* `qs/qsa/on/off/delegate` no-op safely when `HAS_DOC === false`.

✅ Confirmed: every DOM-lite function checks `HAS_DOC` and/or DOM capabilities. 

## **8.1 Event cleanup is a first-class feature**

* `on(...)` returns an unsubscribe function even in success cases.
* In SSR, `on(...)` returns a no-op cleanup function so call sites can always call it safely.

## **8.2 Delegation details that matter**

`delegate(root, type, selector, handler, opts)`:

* Attaches a capturing listener by default: `{ capture: true, passive: true }`
* Walks from `e.target` up to (but not including) `root`
* Calls handler as:

  * `handler.call(matchedNode, e, matchedNode)`

> **Gotcha**
> Because the traversal stops when `n === root`, the handler will **not** fire if the `root` itself matches the selector and is the event target. It’s delegation to descendants, not root-self matching. 

---

# **9. Data Utilities: Why They Exist Here**

`helpers.js` also provides small, predictable building blocks used across modules:

* **Object merge strategies**

  * `shallowMerge(a, b)`
  * `deepMergeShallowLeaf(a, b, depth)`
* **Stable serialization**

  * `stableStringify(x, limit)`
* **Memo and cache structures**

  * `memoWeak(fn)`
  * `LRU(cap)`
  * `Ring(cap)`

These utilities are colocated here so higher-level systems (DOM bindings, router, directives) don’t reinvent them.

> **Note**
> Several of these utilities rely on identity semantics (`WeakMap`, `Map`, object identity). This aligns with how signals, DOM nodes, and component instances behave in practice.

---

# **10. Signal / Promise / Node Detection Philosophy**

This module includes a few “type guard” helpers used as **pragmatic heuristics**, not as hard runtime contracts.

* `isPromise(x)` → checks for `.then` function
* `isNode(x)` / `isElement(x)` → uses `instanceof` when DOM exists, else checks `nodeType`
* `isSignal(x)` → heuristic:

  * function with `.set` function, OR
  * object with `.get` and `.set` functions

✅ Confirmed by source. 

> **Integration note**
> RawNode Reactive’s signal shape in `reactivity.js` is a callable function with `.set`, which matches this heuristic. 

---

# **11. Timing: `sleep()` and Abort Semantics**

`sleep(ms, signal)` returns a Promise that resolves after `ms|0` milliseconds.

If an AbortSignal is provided, it adds a one-time `"abort"` listener and rejects with:

* `new DOMException("Aborted", "AbortError")`

✅ Confirmed behavior. 

> **Gotcha**
> If the signal is **already aborted before calling `sleep()`**, this implementation does not check `signal.aborted`, so it will still resolve after the timeout unless the abort event fires again (it won’t). If you need “abort immediately,” check `signal.aborted` yourself before calling. 

`wait` is a back-compat alias of `sleep`. 

---

# **12. Perf Hook: `measure()`**

`measure(name, fn)`:

* captures a start time via `now()`
* runs `fn()`
* awaits if the result is promise-like
* returns `{ name, durationMs, result }`

✅ Confirmed: it does not swallow errors; thrown/rejected errors propagate. 

---

# **13. `timeSliceFallback`: What It’s For (and What It Isn’t)**

`timeSliceFallback` exists as a “tiny fallback if helpers are absent,” but in this module it is exported anyway.

What it does:

* Accepts `work` (function or iterator-like)
* If array → converts to iterator
* Iterates to completion via repeated `.next()`
* Does not yield control
* Does not return the iterator’s final value

✅ Confirmed by implementation. 

> **Warning**
> Despite the comment “run to completion in microtasks”, the loop runs synchronously inside the async function body (it will still block until the loop finishes).

---

# **14. Summary**

By design, `helpers.js` is:

* A **snapshot-based environment adapter**
* A **policy-driven cooperative scheduler**
* A set of **SSR-safe DOM-lite utilities**
* A set of **small deterministic safety + data helpers**

Most importantly:

* `timeSlice()` is a **generator driver**. Your generator does the work; yields are your “breakpoints.”
* The shared policy (`setHelpersPolicy`) sets defaults for the cooperative scheduler behavior across call sites.

---

Reply: “Begin Chapter 4” to continue.

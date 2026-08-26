# **RawNode Reactive — `resources/assets/js/reactive/libs/helpers.js` Documentation**

## **CHAPTER 9 — Debugging & Troubleshooting**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

`helpers.js` is deliberately **quiet**: it does not emit events, it does not log to the console, and it does not expose deep internal state beyond a few safe surfaces (like `getHelpersPolicy()`). That’s great for production stability—but it means **debuggability is on you** via:

* Small inspection helpers (`getHelpersPolicy()`, `hasDoc()`)
* Measurable primitives (`now()`, `measure()`)
* Deterministic dump tools (`stableStringify()`)
* Controlled history/caching (`Ring()`, `LRU()`)

This chapter gives you a production-grade troubleshooting playbook: **symptom → cause → fix**, plus instrumentation patterns that work in RawNode Reactive apps and standalone usage. 

---

# **2. What You Can Observe (and What You Can’t)**

## **2.1 Observable surfaces (✅ Confirmed)**

| What you want to know                         | What you can use                                   | Notes                                   |
| --------------------------------------------- | -------------------------------------------------- | --------------------------------------- |
| Current cooperative scheduling defaults       | `getHelpersPolicy()`                               | Returns `{ mode, sliceMs }` as a copy   |
| Whether you’re in a DOM-capable runtime       | `hasDoc()`                                         | Snapshot taken at import time           |
| How long something took                       | `measure(name, fn)` or `now()`                     | `measure` supports sync/async functions |
| What an object “looks like” deterministically | `stableStringify(x, limit?)`                       | Stable ordering, circular-safe          |
| Cache sizes / contents                        | `LRU().size()`, `LRU().keys()`, `Ring().toArray()` | For caches you create                   |



## **2.2 Not directly observable (by design)**

These are internal and **not exported**:

* `HAS_RAF` / `HAS_RIC` (feature snapshots)
* `_policy` (the internal mutable object)
* `_yieldOnce()` internals

> Note
> You can still *infer* some of this by checking the environment **before importing** the module (e.g. `typeof globalThis.requestIdleCallback === "function"`), but remember: `helpers.js` snapshots features at import time. 

---

# **3. Troubleshooting Matrix (Symptom → Cause → Fix)**

Everything in this table is grounded in actual `helpers.js` behavior.

| Symptom                                                                      | Likely Cause                                                                                                              | Fix                                                                                         |   |                        |                                                                              |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | - | ---------------------- | ---------------------------------------------------------------------------- |
| `timeSlice([fn1, fn2])` “does nothing”                                       | `timeSlice()` advances iterators but does **not** execute yielded values; arrays are iterated, not invoked                | Wrap steps in a generator that calls the thunks, and `yield` between calls                  |   |                        |                                                                              |
| `withBudget(() => heavySync())` still blocks the UI                          | `withBudget()` only time-slices when `fn()` returns iterator/asyncIterator/array; otherwise it returns the value directly | Use a generator or async generator to create yield points and pass that to `withBudget()`   |   |                        |                                                                              |
| `idle(cb, { timeout: 0 })` behaves like 50ms                                 | `idle()` computes timeout as `(opts.timeout                                                                               | 0)                                                                                          |   | 50`, so `0`becomes`50` | Use `{ timeout: 1 }` (or any positive int) if you want “as soon as possible” |
| `delegate()` handler never fires when clicking the root itself               | Delegation loop stops when `n === root`; it matches descendants only                                                      | If you need root matching, attach a direct listener with `on()` in addition to `delegate()` |   |                        |                                                                              |
| `delegate()` can’t call `preventDefault()`                                   | Delegation attaches `{ passive: true }` by default                                                                        | Pass `{ passive: false }` in `opts` for events where you need `preventDefault()`            |   |                        |                                                                              |
| `qs()` always returns `null` in SSR tests even after setting up JSDOM        | `HAS_DOC` is a snapshot taken when the module was imported                                                                | Ensure DOM shims/polyfills are installed **before** importing `helpers.js`                  |   |                        |                                                                              |
| `sleep(ms, signal)` doesn’t abort immediately when signal is already aborted | `sleep()` does not check `signal.aborted` up front; it only listens for `"abort"`                                         | Check `signal.aborted` before calling `sleep()` if you need “instant abort” semantics       |   |                        |                                                                              |
| `sleep()` abort throws / behaves weirdly in Node                             | Abort path rejects using `DOMException`, which may not exist in some non-browser runtimes                                 | Provide a `DOMException` polyfill, or wrap `sleep` with a custom rejection type in SSR      |   |                        |                                                                              |
| `stableStringify(x, limit)` output can’t be parsed as JSON                   | Truncation slices the string and appends `…`                                                                              | Use truncation only for logs, never for parsing                                             |   |                        |                                                                              |
| `memoWeak(fn)` returns “wrong” results when first arg is primitive           | Primitive keys are cached by `String(first)` causing collisions (`1` vs `"1"`)                                            | Use object keys, or build your own key function and wrap the object                         |   |                        |                                                                              |
| `deepMergeShallowLeaf()` “drops” nested keys                                 | Depth default is `1`; beyond depth, leaves are overwritten                                                                | Increase `depth` intentionally (e.g. `2`), or merge manually for complex schemas            |   |                        |                                                                              |
| `safeUrl()` allows empty string                                              | No scheme → treated as `"relative"` → allowed                                                                             | Wrap `safeUrl()` to enforce non-empty when needed                                           |   |                        |                                                                              |



---

# **4. Debugging Playbooks (Step-by-Step)**

## **4.1 Debugging `timeSlice()` when work “isn’t running”**

### **The core rule (✅ Confirmed)**

`timeSlice()` drives an iterator by calling `.next()`.
It does **not** execute yielded values or array entries. 

### **Correct pattern: generator does the work; `yield` marks breakpoints**

```js
import { timeSlice, measure } from "./helpers.js";

const steps = [
  () => console.log("step 1"),
  () => console.log("step 2"),
  () => console.log("step 3"),
];

function* runThunks(thunks) {
  for (const fn of thunks) {
    fn();     // ✅ you execute the work
    yield;    // ✅ timeSlice can pause here
  }
  return "done";
}

const m = await measure("run steps", () =>
  timeSlice(runThunks(steps), { mode: "raf", sliceMs: 7 })
);

console.log(m);
```

### **Gotcha**

If your generator body does too much work *between* yields, you’ll still block. Yield more frequently.

---

## **4.2 Debugging UI jank (choosing `mode` and `sliceMs`)**

### **How to see what defaults you’re using**

```js
import { getHelpersPolicy } from "./helpers.js";

console.log(getHelpersPolicy()); // { mode, sliceMs }
```

### **Practical tuning guide**

* **UI-visible work** (list rendering, layout-affecting updates): use `mode: "raf"`
* **Background-ish work** (prefetch, cache warming): use `mode: "idle"` (when available)
* **Tiny bursts**: `mode: "microtask"` can be fine (but can starve paint if abused)

### **Budget tuning**

* Smaller `sliceMs` = more yielding, less jank, slower total completion
* Larger `sliceMs` = faster completion, higher risk of long tasks

```js
import { setHelpersPolicy } from "./helpers.js";

// A common “UI-friendly” default:
setHelpersPolicy({ mode: "raf", sliceMs: 8 });
```

> Warning
> `setHelpersPolicy()` coerces `sliceMs` using `| 0`. Keep it small (single digits to low teens). 

---

## **4.3 Debugging `delegate()` issues**

### **Checklist**

1. Is DOM available? (`hasDoc()`)
2. Is `root` correct and stable?
3. Does `selector` match actual descendants?
4. Are you blocked by passive listeners?
5. Are you expecting the root itself to match? (It won’t.)

### **Instrumented delegation (debug wrapper)**

```js
import { delegate, hasDoc } from "./helpers.js";

console.log("hasDoc:", hasDoc());

const stop = delegate(
  document,
  "click",
  "a",
  (e, el) => {
    console.log("matched:", el, "href:", el.getAttribute("href"));
  },
  { passive: true } // set false if you plan to preventDefault
);

// later:
stop();
```

### **Gotcha: root self-matching**

`delegate()` stops when the traversal reaches `root`, so it won’t match the root itself. 

---

## **4.4 Debugging SSR / “DOM missing” behavior**

### **Symptom**

`qs()` returns `null`, `qsa()` returns `[]`, and `on()` returns a no-op cleanup.

### **Cause (✅ Confirmed)**

All DOM-lite methods gate behind a module-level snapshot: `HAS_DOC`. 

### **Fix**

Install your DOM shim **before** importing:

```js
// ✅ Pseudocode example (Node test runner)
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><div id='app'></div>");
globalThis.window = dom.window;
globalThis.document = dom.window.document;

// ✅ Now import helpers AFTER document exists:
const { qs } = await import("./helpers.js");

console.log(qs(document, "#app")); // should be non-null
```

> Note
> This “import after shim” rule applies equally to polyfilling `requestIdleCallback`/`requestAnimationFrame`: `helpers.js` snapshots those too.

---

# **5. Debug Instrumentation Patterns**

## **5.1 Use `measure()` to profile real production flows**

Because `measure()` awaits promise-like results, it works for both sync and async pipelines. 

```js
import { measure, timeSlice } from "./helpers.js";

function* heavy(n) {
  for (let i = 0; i < n; i++) {
    // work...
    if (i % 500 === 0) yield;
  }
  return n;
}

const m = await measure("heavy slices", () =>
  timeSlice(heavy(200_000), { mode: "raf", sliceMs: 7 })
);

console.log(`${m.name} took ${m.durationMs.toFixed(2)}ms, result=${m.result}`);
```

## **5.2 Keep a rolling debug history with `Ring()`**

When debugging complex flows (router transitions, directive lifecycles), a small ring buffer is gold.

```js
import { Ring, stableStringify } from "./helpers.js";

const trace = Ring(25);

function logEvent(type, payload) {
  trace.push({
    at: Date.now(),
    type,
    payload: stableStringify(payload, 200),
  });
}

function dumpTrace() {
  console.table(trace.toArray());
}
```

## **5.3 Add a dev-only wrapper around `setHelpersPolicy()`**

```js
import { setHelpersPolicy, getHelpersPolicy } from "./helpers.js";

export function configureSchedulerDev(patch) {
  setHelpersPolicy(patch);
  const p = getHelpersPolicy();
  console.log("[helpers] policy:", p.mode, p.sliceMs);
}
```

> Note
> `helpers.js` itself never logs—wrappers like this are the intended way to instrument without polluting production output. 

---

# **6. Common Mistakes (and the Correct Fix)**

## **6.1 Mistake: treating `timeSlice()` like it runs a queue of functions**

**Wrong**

```js
await timeSlice([() => doA(), () => doB()]);
```

**Right**

```js
function* work() {
  doA(); yield;
  doB(); yield;
}
await timeSlice(work());
```

## **6.2 Mistake: assuming `withBudget()` chunks arbitrary CPU work**

`withBudget()` doesn’t rewrite your function; it only delegates to `timeSlice()` when the return value is iterable. 

## **6.3 Mistake: using `stableStringify(..., limit)` as a data format**

Truncation is for logs. If you need a stable, parseable format, don’t truncate.

## **6.4 Mistake: using `memoWeak()` with primitive keys expecting uniqueness**

Primitive keys are string-coerced; collisions are expected. Use object keys if correctness matters.

---

# **7. Summary**

* `helpers.js` is silent by design—debugging happens via **wrappers + measurement + deterministic dumps**.
* Your primary observability tools are:

  * `getHelpersPolicy()`, `hasDoc()`
  * `measure()`, `now()`
  * `stableStringify()`
  * `Ring()` / `LRU()` (for state you create)
* Most tricky bugs come from **misunderstanding what `timeSlice()` advances** (iterators) vs what it **executes** (your generator body).

---

Reply: **“Begin Chapter 10”** to continue.


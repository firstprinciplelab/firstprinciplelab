# **RawNode Reactive — `resources/assets/js/reactive/libs/helpers.js` Documentation**

## **CHAPTER 4 — Scheduling APIs (Cooperative, Non‑Blocking Execution)**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter documents **every scheduling-related export** in `helpers.js`, strictly from the actual implementation:

* Shared scheduler policy: `setHelpersPolicy()`, `getHelpersPolicy()`
* Clocks: `now()`
* One-shot scheduling: `microtask()`, `raf()`, `idle()`, `nextFrame()`
* Cooperative chunking: `timeSlice()`, `withBudget()`
* Fallback runner: `timeSliceFallback`

Everything below is **✅ Confirmed** by the source code. 

---

# **2. API Index (Full Module Exports)**

> Note
> This is the **single full export index** for `helpers.js`. Later chapters will deep-dive each category without repeating this full table.

| Export                 | Type           | Purpose                                                                   | Stable?            |
| ---------------------- | -------------- | ------------------------------------------------------------------------- | ------------------ |
| `default`              | object         | Bundled namespace object containing all exports                           | ✅ Confirmed        |
| `setHelpersPolicy`     | function       | Set shared scheduling defaults (`mode`, `sliceMs`)                        | ✅ Confirmed        |
| `getHelpersPolicy`     | function       | Get current shared scheduling defaults                                    | ✅ Confirmed        |
| `now`                  | function       | High-resolution time (`performance.now()` when available)                 | ✅ Confirmed        |
| `raf`                  | function       | Schedule callback next animation frame (fallback: macrotask)              | ✅ Confirmed        |
| `idle`                 | function       | Schedule callback in idle time (fallback: microtask)                      | ✅ Confirmed        |
| `microtask`            | function       | Schedule callback in a microtask                                          | ✅ Confirmed        |
| `nextFrame`            | function       | Schedule callback after **two** animation frames (fallback: two timeouts) | ✅ Confirmed        |
| `timeSlice`            | async function | Run iterator work cooperatively under a time budget                       | ✅ Confirmed        |
| `withBudget`           | async function | Convenience wrapper: delegates to `timeSlice()` when possible             | ✅ Confirmed        |
| `escapeHtml`           | function       | Escape text for HTML text nodes                                           | ✅ Confirmed        |
| `escapeAttr`           | function       | Escape text for attribute values (alias of `escapeHtml`)                  | ✅ Confirmed        |
| `safeUrl`              | function       | Allow-list URL scheme sanitizer                                           | ✅ Confirmed        |
| `noop`                 | function       | Identity no-op                                                            | ✅ Confirmed        |
| `once`                 | function       | “Call once” helper with special memoization rules                         | ✅ Confirmed        |
| `assert`               | function       | Throw `Error` if condition is falsy                                       | ✅ Confirmed        |
| `hasDoc`               | function       | Returns whether `document` exists (snapshot)                              | ✅ Confirmed        |
| `qs`                   | function       | SSR-safe `querySelector`                                                  | ✅ Confirmed        |
| `qsa`                  | function       | SSR-safe `querySelectorAll` (returns array)                               | ✅ Confirmed        |
| `on`                   | function       | SSR-safe `addEventListener` returning cleanup                             | ✅ Confirmed        |
| `off`                  | function       | SSR-safe `removeEventListener`                                            | ✅ Confirmed        |
| `delegate`             | function       | SSR-safe event delegation (capture by default)                            | ✅ Confirmed        |
| `shallowMerge`         | function       | Shallow object merge (`Object.assign`)                                    | ✅ Confirmed        |
| `deepMergeShallowLeaf` | function       | Depth-limited merge (arrays copied; deep only to `depth`)                 | ✅ Confirmed        |
| `stableStringify`      | function       | Stable JSON stringify (sorted keys), with optional length limit           | ✅ Confirmed        |
| `memoWeak`             | function       | Memoize by object identity (WeakMap) else by `String(first)` (Map)        | ✅ Confirmed        |
| `LRU`                  | function       | Tiny LRU cache (Map-based)                                                | ✅ Confirmed        |
| `Ring`                 | function       | Fixed-size ring buffer                                                    | ✅ Confirmed        |
| `kebabToCamel`         | function       | Convert `kebab-case` → `camelCase`                                        | ✅ Confirmed        |
| `camelToKebab`         | function       | Convert `camelCase` → `kebab-case`                                        | ✅ Confirmed        |
| `trimNullish`          | function       | Trim string or return fallback when nullish                               | ✅ Confirmed        |
| `isPromise`            | function       | “Promise-like” check (`then` function)                                    | ✅ Confirmed        |
| `isNode`               | function       | Node check (DOM-aware, SSR fallback)                                      | ✅ Confirmed        |
| `isElement`            | function       | Element check (DOM-aware, SSR fallback)                                   | ✅ Confirmed        |
| `isSignal`             | function       | Heuristic signal detection (`.set` or `{get,set}`)                        | ✅ Confirmed        |
| `sleep`                | function       | Promise-based timeout with optional AbortSignal                           | ✅ Confirmed        |
| `wait`                 | const alias    | Back-compat alias of `sleep`                                              | ✅ Confirmed        |
| `measure`              | async function | Measure sync/async function duration                                      | ✅ Confirmed        |
| `timeSliceFallback`    | async function | Tiny fallback runner that iterates to completion                          | 🧪 Fallback export |

---

# **3. Scheduler Concepts You Must Know**

## **3.1 `ScheduleMode`**

Internally, the module defines:

```js
/** @typedef {'microtask'|'raf'|'idle'} ScheduleMode */
```

Meaning:

* **`"microtask"`**: yield using `await Promise.resolve()` (fast, but can still delay paint)
* **`"raf"`**: yield to the next animation frame when available
* **`"idle"`**: yield to `requestIdleCallback` when available

✅ Confirmed: these are the only policy modes accepted by `setHelpersPolicy()`, and the only modes used by `timeSlice()` defaults. 

## **3.2 Shared policy defaults**

The module maintains a shared internal policy:

* `mode`: `"microtask"`
* `sliceMs`: `7`

These are used as **defaults** by `timeSlice()` and `withBudget()` when you don’t pass options.

✅ Confirmed by `_policy = { mode: "microtask", sliceMs: 7 }`. 

---

# **4. `setHelpersPolicy(p)`**

## **4.1 Signature**

```js
setHelpersPolicy(p = {}) => void
```

✅ Confirmed. 

## **4.2 Parameters**

### `p` options

| Option    | Type                             |       Default | Meaning                             | Notes                                                     |
| --------- | -------------------------------- | ------------: | ----------------------------------- | --------------------------------------------------------- |
| `mode`    | `"microtask" \| "raf" \| "idle"` | *(no change)* | Sets shared default scheduling mode | Any other value is ignored                                |
| `sliceMs` | `number`                         | *(no change)* | Sets shared default slice budget    | Must be `> 0`; coerced to 32-bit int via `p.sliceMs \| 0` |

✅ Confirmed: mode validation is strict, and sliceMs is integer-coerced only when valid. 

## **4.3 Return value**

* Returns `undefined`.

## **4.4 Side effects**

* Mutates the module’s internal `_policy` object.

## **4.5 Errors / throws**

* Does not throw on its own.
* Any errors would come from user-land getters/proxies in `p` (rare).

## **4.6 Runtime environment**

* **SSR-safe**. No DOM required.

## **4.7 Examples**

### Example A — Prefer rAF-yielding for UI-heavy pages

```js
import { setHelpersPolicy } from "./helpers.js";

// Yield between slices at animation frame boundaries.
setHelpersPolicy({ mode: "raf", sliceMs: 10 });
```

### Example B — Use idle time when available (background-ish work)

```js
import { setHelpersPolicy } from "./helpers.js";

// Great for prefetching or low-priority processing.
setHelpersPolicy({ mode: "idle", sliceMs: 7 });
```

> Warning
> `sliceMs` is stored with `| 0` (32-bit integer coercion). Extremely large numbers can overflow into negative territory in JS bitwise operations. Keep budgets small and realistic (single-digit to low tens of ms). ✅ Confirmed behavior of `| 0`. 

---

# **5. `getHelpersPolicy()`**

## **5.1 Signature**

```js
getHelpersPolicy() => { mode: ScheduleMode, sliceMs: number }
```

✅ Confirmed. 

## **5.2 Return value**

* Returns an **immutable copy** (a new object) containing the current `mode` and `sliceMs`.

## **5.3 Side effects**

* None.

## **5.4 Errors / throws**

* None.

## **5.5 Runtime environment**

* **SSR-safe**.

## **5.6 Examples**

### Example A — Read the current defaults

```js
import { getHelpersPolicy } from "./helpers.js";

console.log(getHelpersPolicy());
// -> { mode: "microtask", sliceMs: 7 } (unless changed)
```

### Example B — Snapshot policy for logging/diagnostics

```js
import { getHelpersPolicy } from "./helpers.js";

function debugScheduler(label) {
  const p = getHelpersPolicy();
  console.log(`[${label}] mode=${p.mode} sliceMs=${p.sliceMs}`);
}

debugScheduler("startup");
```

---

# **6. `now()`**

## **6.1 Signature**

```js
now() => number
```

✅ Confirmed. 

## **6.2 Behavior**

* Uses `performance.now()` when available; otherwise falls back to `Date.now()`.

## **6.3 Return value**

* A timestamp in milliseconds (floating point for `performance.now()`).

## **6.4 Runtime environment**

* **SSR-safe**.

## **6.5 Examples**

### Example A — Simple timing

```js
import { now } from "./helpers.js";

const t0 = now();
// do work...
const t1 = now();

console.log("Elapsed ms:", (t1 - t0).toFixed(2));
```

### Example B — Pass a timestamp to your own instrumentation

```js
import { now } from "./helpers.js";

function mark(name) {
  return { name, at: now() };
}

console.log(mark("beforeRender"));
```

---

# **7. `microtask(cb)`**

## **7.1 Signature**

```js
microtask(cb: Function) => void
```

✅ Confirmed. 

## **7.2 Parameters**

* `cb`: function to run in the next microtask.

## **7.3 Return value**

* `undefined`.

## **7.4 Side effects**

* Schedules `cb` via:

  * `queueMicrotask(cb)` if available, else
  * `Promise.resolve().then(cb).catch(() => {})`

That `.catch(() => {})` prevents unhandled rejection noise if `cb` throws in the Promise fallback. ✅ Confirmed. 

## **7.5 Errors / throws**

* `microtask()` does not catch `cb` errors in the `queueMicrotask` path.
* In the Promise fallback path, errors are swallowed by `.catch(() => {})`.

✅ Confirmed by implementation. 

## **7.6 Runtime environment**

* **SSR-safe**.

## **7.7 Examples**

### Example A — Defer work until current call stack ends

```js
import { microtask } from "./helpers.js";

console.log("A");
microtask(() => console.log("B (microtask)"));
console.log("C");

// A, C, B (microtask)
```

### Example B — Batch synchronous updates (microtask boundary)

```js
import { microtask } from "./helpers.js";

let pending = false;

export function scheduleFlush(flush) {
  if (pending) return;
  pending = true;
  microtask(() => {
    pending = false;
    flush();
  });
}
```

---

# **8. `raf(cb)`**

## **8.1 Signature**

```js
raf(cb: (ts?: number) => void) => number
```

✅ Confirmed. 

## **8.2 Behavior**

* If `requestAnimationFrame` exists: `requestAnimationFrame(cb)`
* Else: `setTimeout(() => cb(now()), 0)`

Important detail: in fallback mode, `cb` receives a timestamp from `now()` to mimic the rAF timestamp argument pattern. ✅ Confirmed. 

## **8.3 Return value**

* In rAF environments: returns the rAF handle.
* In fallback: returns the timeout ID.

## **8.4 Runtime environment**

* **SSR-safe** (it will fallback to `setTimeout` if no rAF exists on the captured global).

## **8.5 Examples**

### Example A — Schedule DOM reads/writes before paint

```js
import { raf } from "./helpers.js";

raf(() => {
  // Great spot for DOM measurements or visual updates.
  // (Browser only — DOM must exist at runtime)
  document.body.classList.add("ready");
});
```

### Example B — Use the timestamp argument (works in fallback too)

```js
import { raf } from "./helpers.js";

raf((ts) => {
  console.log("Frame timestamp:", ts);
});
```

---

# **9. `idle(cb, opts)`**

## **9.1 Signature**

```js
idle(
  cb: (deadline: { didTimeout: boolean, timeRemaining: () => number }) => void,
  opts?: { timeout?: number }
) => number
```

✅ Confirmed. 

## **9.2 Options**

| Option    | Type     | Default | Meaning                       | Notes                           |   |                        |
| --------- | -------- | ------: | ----------------------------- | ------------------------------- | - | ---------------------- |
| `timeout` | `number` |    `50` | `requestIdleCallback` timeout | Computed as `(opts.timeout | 0) |   | 50`, so `0`becomes`50` |

✅ Confirmed. 

## **9.3 Behavior**

* If `requestIdleCallback` exists:

  * schedules `cb` via `requestIdleCallback(cb, { timeout })`
* Otherwise:

  * schedules a microtask that calls `cb({ didTimeout: true, timeRemaining: () => 0 })`
  * returns `0`

✅ Confirmed fallback deadline shape. 

## **9.4 Return value**

* In rIC environments: returns idle callback handle.
* In fallback: returns `0`.

## **9.5 Runtime environment**

* **SSR-safe**.

## **9.6 Examples**

### Example A — Prefetch or warm caches without blocking UI

```js
import { idle } from "./helpers.js";

idle(() => {
  // Low priority work:
  // - precompute templates
  // - warm caches
  // - prepare diff maps
  console.log("Did some background-ish work");
});
```

### Example B — Respect a timeout budget (when rIC exists)

```js
import { idle } from "./helpers.js";

// If the browser doesn't become idle soon, run anyway.
idle(
  (deadline) => {
    console.log("didTimeout?", deadline.didTimeout);
  },
  { timeout: 25 }
);
```

> Gotcha
> Passing `{ timeout: 0 }` will be treated as `50` because of `(timeout|0) || 50`. ✅ Confirmed. 

---

# **10. `nextFrame(cb)`**

## **10.1 Signature**

```js
nextFrame(cb: Function) => number
```

✅ Confirmed. 

## **10.2 Behavior**

* In rAF environments: schedules `cb` after **two** animation frames:

  * `requestAnimationFrame(() => requestAnimationFrame(cb))`
* Without rAF: falls back to:

  * `setTimeout(() => setTimeout(cb, 0), 0)`

This is used when you want to be “more sure” layout/paint opportunities have happened before running. ✅ Confirmed comment + implementation. 

## **10.3 Return value**

* In rAF environments: returns the **outer** rAF handle.
* In fallback: returns the **outer** timeout ID.

## **10.4 Runtime environment**

* **SSR-safe**.

## **10.5 Examples**

### Example A — Run after the browser had a chance to paint

```js
import { nextFrame } from "./helpers.js";

document.body.classList.add("open");

// Wait for layout + paint-ish before measuring.
nextFrame(() => {
  const rect = document.body.getBoundingClientRect();
  console.log("Body rect after paint-ish:", rect.width, rect.height);
});
```

### Example B — Pair with CSS transitions

```js
import { nextFrame } from "./helpers.js";

const el = document.querySelector("#panel");
el.classList.add("prepare");

// Ensure style applied, then toggle the class that triggers transition.
nextFrame(() => {
  el.classList.add("enter");
});
```

---

# **11. `timeSlice(work, opts)`**

This is the core cooperative runner in `helpers.js`.

## **11.1 Signature**

```js
timeSlice(
  work:
    | Iterator<any>
    | AsyncIterator<any>
    | Iterable<any>
    | AsyncIterable<any>
    | any[]
    | (() => any),
  opts?: { sliceMs?: number, mode?: "microtask" | "raf" | "idle" }
) => Promise<any>
```

✅ Confirmed by normalization logic and defaults. 

## **11.2 Options**

| Option    | Type           |                                Default | Meaning                     | Notes                                                               |
| --------- | -------------- | -------------------------------------: | --------------------------- | ------------------------------------------------------------------- |
| `sliceMs` | `number`       |        `_policy.sliceMs` (default `7`) | Time budget per slice       | Not integer-coerced here; pass a finite positive number             |
| `mode`    | `ScheduleMode` | `_policy.mode` (default `"microtask"`) | How to yield between slices | If unsupported in env, it falls back effectively to microtask yield |

✅ Confirmed. 

## **11.3 What `work` can be (exact rules)**

`timeSlice()` normalizes input into an iterator-like “stepper”:

* If `work` is a **function**, it calls it and then:

  * uses it if it’s iterator-like
  * if it’s an array, iterates it
  * if it’s `null/undefined`, returns early
  * otherwise wraps the value as a 1-item iterator
* If `work` is an **array**, iterates it.
* If `work` is iterator/iterable/async variants (has `Symbol.iterator` or `Symbol.asyncIterator`), uses it.
* Otherwise returns early.

✅ Confirmed by `asIterator()` + branching. 

## **11.4 Return value**

* Returns a Promise that:

  * resolves to the iterator’s final `.value` when `.done === true`
  * resolves to `undefined` if `work` was invalid or completes without a return value

## **11.5 Side effects**

* `timeSlice()` itself has no side effects besides advancing the iterator.
* **Your generator/iterator body** is where side effects happen.

## **11.6 Errors / throws**

* Errors thrown by `it.next()` (sync) or rejections from `await next()` (async) propagate as a rejected Promise.
* `timeSlice()` does not swallow work errors.

✅ Confirmed by lack of try/catch around `await next()`. 

## **11.7 Runtime environment**

* **SSR-safe**.
* `"raf"` and `"idle"` yields depend on the presence of those APIs on the captured global; otherwise yield becomes a microtask boundary.

## **11.8 Examples**

### Example A — The canonical pattern: generator that yields breakpoints

```js
import { timeSlice } from "./helpers.js";

async function doubleLargeArray(arr) {
  function* work() {
    for (let i = 0; i < arr.length; i++) {
      arr[i] *= 2;

      // This yield is the "breakpoint" where timeSlice can stop the slice.
      yield;
    }
    return arr.length;
  }

  const n = await timeSlice(work(), { sliceMs: 7, mode: "raf" });
  console.log("Processed items:", n);
}
```

### Example B — Async generator (mix I/O + CPU) without blocking

```js
import { timeSlice } from "./helpers.js";

async function hydrateInChunks(nodes, fetchData) {
  async function* steps() {
    for (const node of nodes) {
      const data = await fetchData(node.dataset.id);
      node.textContent = data.title;

      // yield after each node
      yield;
    }
    return "done";
  }

  return timeSlice(steps(), { sliceMs: 10, mode: "idle" });
}
```

> Warning
> Despite the header comment “array (of steps)”, the implementation does **not** “execute step functions” from an array. If you pass `[fn1, fn2]`, the iterator advances but the functions are not invoked by `timeSlice()`. If you want executed steps, wrap them in a generator that calls them. ✅ Confirmed by the fact that yielded values are ignored unless `.done`. 

### Example C — Executing an array of thunks correctly (wrap in generator)

```js
import { timeSlice } from "./helpers.js";

const steps = [
  () => console.log("step 1"),
  () => console.log("step 2"),
  () => console.log("step 3"),
];

function* runThunks(thunks) {
  for (const fn of thunks) {
    fn();
    yield;
  }
}

await timeSlice(runThunks(steps), { mode: "microtask" });
```

---

# **12. `withBudget(fn, opts)`**

`withBudget()` is a convenience: it runs `fn()` and **only** time-slices if the result is iterator-like or an array.

## **12.1 Signature**

```js
withBudget(
  fn: () => any,
  opts?: { sliceMs?: number, mode?: "microtask" | "raf" | "idle" }
) => Promise<any>
```

✅ Confirmed. 

## **12.2 Options**

Same shape as `timeSlice()`:

| Option    | Type           |           Default | Meaning                                      | Notes                                      |
| --------- | -------------- | ----------------: | -------------------------------------------- | ------------------------------------------ |
| `sliceMs` | `number`       | `_policy.sliceMs` | Slice budget passed through to `timeSlice()` | Used only if `fn()` returns iterator/array |
| `mode`    | `ScheduleMode` |    `_policy.mode` | Yield mode passed through to `timeSlice()`   | Used only if `fn()` returns iterator/array |

✅ Confirmed. 

## **12.3 Behavior**

1. Calls `fn()` (if `fn` is truthy).
2. If the return value is:

   * iterator / async iterator / array → `return timeSlice(r, { sliceMs, mode })`
3. Otherwise returns the result directly.

✅ Confirmed by implementation. 

## **12.4 Return value**

* Always returns a Promise (because it is `async`), resolving to:

  * the final value from `timeSlice()` if delegated
  * otherwise the direct `fn()` return value

## **12.5 Errors / throws**

* Errors thrown inside `fn()` propagate as rejected Promise.
* If delegated to `timeSlice()`, iterator errors propagate as well.

## **12.6 Runtime environment**

* **SSR-safe**.

## **12.7 Examples**

### Example A — Fast path (non-iterable return)

```js
import { withBudget } from "./helpers.js";

const value = await withBudget(() => 123);
console.log(value); // 123
```

### Example B — Delegate path (generator return)

```js
import { withBudget } from "./helpers.js";

const sum = await withBudget(function* () {
  let s = 0;
  for (let i = 0; i < 1_000_000; i++) {
    s += i;
    if (i % 10_000 === 0) yield;
  }
  return s;
}, { mode: "raf", sliceMs: 8 });

console.log("sum:", sum);
```

> Warning
> The comment says “execute in chunks if it yields a thunk,” but there is no thunk-execution logic in the implementation—only delegation to `timeSlice()` when the return is iterator-like/array. Treat `withBudget()` as a tiny convenience wrapper, not a full scheduler. ✅ Confirmed by code structure. 

---

# **13. `timeSliceFallback(work)`**

This is a “tiny fallback runner” exported by the module.

## **13.1 Signature**

```js
timeSliceFallback(work: any) => Promise<void>
```

✅ Confirmed. 

## **13.2 Behavior**

* Normalizes `work` similarly:

  * if `work` is a function → calls it
  * if it’s an array → converts to iterator
* Then runs:

```js
for (let r = it.next(); !r.done; r = it.next()) { /* no-op */ }
```

Meaning:

* It **advances the iterator to completion**
* It does **not** yield between steps
* It does **not** return the iterator’s final value

✅ Confirmed. 

## **13.3 Examples**

### Example A — Synchronous “run to completion” (no yielding)

```js
import { timeSliceFallback } from "./helpers.js";

function* work() {
  console.log("A");
  yield;
  console.log("B");
  yield;
  console.log("C");
}

await timeSliceFallback(work());
// A B C (runs synchronously inside the async function)
```

### Example B — Fallback path with function input

```js
import { timeSliceFallback } from "./helpers.js";

await timeSliceFallback(() => [1, 2, 3]); // iterates values; does not execute them
```

> Warning
> Despite a comment suggesting “run to completion in microtasks”, the `for` loop runs synchronously. The function is `async`, but it does not `await` inside the loop. ✅ Confirmed by implementation. 

---

# **14. Practical Gotchas & Best Practices**

## **14.1 Prefer generators for real work**

If you want cooperative chunking, the “intended” pattern is:

* Put the heavy work **inside a generator loop**
* `yield` at safe points
* Let `timeSlice()` drive it

✅ This matches how `timeSlice()` actually works. 

## **14.2 Pick a mode intentionally**

* `"microtask"`: fastest turnover; may still delay paint under heavy load
* `"raf"`: great for UI-visible work (animation-friendly)
* `"idle"`: great for background-ish work (prefetching, caching), when supported

## **14.3 `idle({ timeout: 0 })` is not what you think**

Because of `(timeout|0) || 50`, use `1` if you mean “basically immediate.” ✅ Confirmed. 

## **14.4 `withBudget()` will not save you from a heavy synchronous function**

If `fn()` returns a plain value, the work has already happened synchronously. Use a generator if you need non-blocking behavior. ✅ Confirmed. 

---

# **15. Chapter Summary**

You now have the full scheduling toolset in `helpers.js`:

* **Policy**: `setHelpersPolicy()` / `getHelpersPolicy()`
* **One-shot scheduling**: `microtask()` / `raf()` / `idle()` / `nextFrame()`
* **Cooperative chunking**: `timeSlice()` (core) + `withBudget()` (convenience)
* **Fallback**: `timeSliceFallback()` (runs to completion, no yielding)

These functions are intentionally tiny and composable—the “RawNode way”: **the browser is the scheduler**, and your code cooperates with it.

---

Reply: **“Begin Chapter 5”** to continue.


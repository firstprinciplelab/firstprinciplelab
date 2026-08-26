# **RawNode Reactive — `resources/assets/js/reactive/libs/helpers.js` Documentation**

## **CHAPTER 13 — Reference Appendix (Glossary, Shapes, Contracts, and Export Map)**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Glossary (Module-Specific Terms)**

### **1.1 ScheduleMode**

A scheduling “yield mode” used by cooperative utilities:

* `"microtask"` — yield via microtasks (default)
* `"raf"` — yield via `requestAnimationFrame` when available
* `"idle"` — yield via `requestIdleCallback` when available

✅ Confirmed: internal typedef and policy validation only accept these values. 

---

### **1.2 Helpers Policy**

A shared module-level config object controlling scheduling defaults:

* `mode: ScheduleMode`
* `sliceMs: number` (integer milliseconds)

You read it with `getHelpersPolicy()` and update it with `setHelpersPolicy()`.
✅ Confirmed defaults: `{ mode: "microtask", sliceMs: 7 }`. 

---

### **1.3 Time Slice**

A “cooperative slice” of work bounded by `sliceMs`, after which `timeSlice()` yields control (according to `mode`) before continuing.

✅ Confirmed: `timeSlice()` runs `.next()` in a loop until time budget exceeded, then awaits a yield. 

---

### **1.4 Iterator-like Work**

In this module, “iterator-like” means:

* an object with `Symbol.iterator` (sync iterator / generator)
* an object with `Symbol.asyncIterator` (async iterator / async generator)

✅ Confirmed: `timeSlice()` detects these via `typeof v[Symbol.iterator] === "function"` or async variant. 

---

### **1.5 Disposer / Cleanup Function**

A function that reverses an effect or binding.

In `helpers.js`, disposers most commonly come from:

* `on(...) → () => off(...)`
* `delegate(...) → () => removeEventListener(...)`

✅ Confirmed: both return cleanup functions; they swallow removal errors. 

---

### **1.6 Thenable**

A value treated “promise-like” if it has a `.then` function.

✅ Confirmed: `isPromise(x)` checks `x && typeof x.then === "function"`. 

---

# **2. Export Map (Complete Surface, Grouped)**

> Note
> This appendix is a **map**, not a re-documentation. Full behavioral details live in the earlier chapters.

## **2.1 Advanced policy**

* `setHelpersPolicy(p?)`
* `getHelpersPolicy()`

## **2.2 Timing core**

* `now()`

## **2.3 Scheduling**

* `raf(cb)`
* `idle(cb, opts?)`
* `microtask(cb)`
* `nextFrame(cb)`
* `timeSlice(work, opts?)`
* `withBudget(fn, opts?)`

## **2.4 Safety**

* `escapeHtml(str)`
* `escapeAttr(str)`
* `safeUrl(url, fallback?)`

## **2.5 Utilities**

* `noop()`
* `once(fn)`
* `assert(cond, msg?)`

## **2.6 DOM-lite (SSR-safe)**

* `hasDoc()`
* `qs(root, sel)`
* `qsa(root, sel)`
* `on(el, type, fn, opts?)`
* `off(el, type, fn, opts?)`
* `delegate(root, type, selector, handler, opts?)`

## **2.7 Objects & collections**

* `shallowMerge(a, b)`
* `deepMergeShallowLeaf(a, b, depth?)`
* `stableStringify(x, limit?)`
* `memoWeak(fn)`
* `LRU(cap?)`
* `Ring(cap?)`

## **2.8 Strings**

* `kebabToCamel(s)`
* `camelToKebab(s)`
* `trimNullish(x, fallback?)`

## **2.9 Type guards**

* `isPromise(x)`
* `isNode(x)`
* `isElement(x)`
* `isSignal(x)`

## **2.10 Timing utilities**

* `sleep(ms, signal?)`
* `wait` (alias of `sleep`)
* `measure(name, fn)`

## **2.11 Extras**

* `timeSliceFallback(work)`

## **2.12 Default export**

* `export default __bundle` (an object containing all exports above)

✅ Confirmed: all of the above are part of the public API surface and/or `__bundle`. 

---

# **3. Public Options Shapes (Exactly What This Module Accepts)**

## **3.1 `setHelpersPolicy(p = {})`**

Only these keys are recognized:

| Option    | Type                             |     Default | Meaning                                              | Notes                               |    |
| --------- | -------------------------------- | ----------: | ---------------------------------------------------- | ----------------------------------- | -- |
| `mode`    | `"microtask" \| "raf" \| "idle"` | (unchanged) | Default scheduling mode for `timeSlice`/`withBudget` | Invalid values are ignored          |    |
| `sliceMs` | `number`                         | (unchanged) | Default slice budget in ms                           | Must be `> 0`, coerced to int via ` | 0` |

✅ Confirmed validation + coercion behavior. 

---

## **3.2 `idle(cb, opts = {})`**

Recognized key:

| Option    | Type     | Default | Meaning                         | Notes                          |   |              |
| --------- | -------- | ------: | ------------------------------- | ------------------------------ | - | ------------ |
| `timeout` | `number` |    `50` | Passed to `requestIdleCallback` | `0` becomes `50` due to `(...) |   | 50` coercion |

✅ Confirmed. 

---

## **3.3 `timeSlice(work, opts = {})`**

Recognized keys:

| Option    | Type           |                      Default | Meaning               | Notes                                        |
| --------- | -------------- | ---------------------------: | --------------------- | -------------------------------------------- |
| `sliceMs` | `number`       | `getHelpersPolicy().sliceMs` | Time budget per slice | Compared against `now()` deltas              |
| `mode`    | `ScheduleMode` |    `getHelpersPolicy().mode` | Yield mode            | `"idle"`/`"raf"` fall back when APIs missing |

✅ Confirmed. 

---

## **3.4 `withBudget(fn, opts = {})`**

Same option shape as `timeSlice`:

| Option    | Type           |        Default | Meaning                                       |
| --------- | -------------- | -------------: | --------------------------------------------- |
| `sliceMs` | `number`       | policy default | Passed to `timeSlice` when delegation happens |
| `mode`    | `ScheduleMode` | policy default | Passed to `timeSlice` when delegation happens |

✅ Confirmed: it delegates only when `fn()` returns an iterator/asyncIterator/array. 

---

# **4. Callback & Payload Contracts**

## **4.1 `raf(cb)` callback signature**

* In native rAF: browser calls `cb(timestamp)`
* In fallback: `helpers.js` calls `cb(now())`

So in both cases, your callback receives a “time-like number,” but the **source differs**. ✅ Confirmed. 

**Contract:**

```ts
type RafCallback = (t: number) => void;
```

---

## **4.2 `idle(cb)` callback signature**

* In native idle: browser calls `cb(deadline)`
* In fallback: module calls:

  ```js
  cb({ didTimeout: true, timeRemaining: () => 0 })
  ```

**Contract (minimum safe subset you can rely on):**

```ts
type IdleDeadlineLike = {
  didTimeout: boolean;
  timeRemaining: () => number;
};
type IdleCallback = (deadline: IdleDeadlineLike) => void;
```

✅ Confirmed fallback payload shape. 

---

## **4.3 `delegate(root, type, selector, handler)` handler signature**

When a descendant matches:

* calls `handler.call(matchedNode, event, matchedNode)`

So:

* `this` is the matched element
* second argument is also the matched element

**Contract:**

```ts
type DelegateHandler = (e: Event, matched: Element) => void;
// called as handler.call(matched, e, matched)
```

✅ Confirmed. 

---

## **4.4 `timeSlice(work)` work “step” contract**

`timeSlice()` advances an iterator by calling `.next()` repeatedly until:

* `r.done === true` → returns `r.value`

It does **not** execute yielded values for you. ✅ Confirmed. 

**Safe mental signature:**

```ts
type IteratorWork<T> = Iterator<any, T, any> | AsyncIterator<any, T, any>;
timeSlice(work: IteratorWork<T> | any[] | (() => IteratorWork<T> | any[] | any), opts?): Promise<T | undefined>
```

---

# **5. State Shape Snapshots (Objects You Can Inspect or Store)**

## **5.1 Scheduling policy snapshot**

Returned by `getHelpersPolicy()`:

```js
{
  mode: "microtask" | "raf" | "idle",
  sliceMs: number
}
```

✅ Confirmed. 

---

## **5.2 LRU instance shape**

Returned by `LRU(cap)`:

```js
{
  get(k) -> v | undefined,
  set(k, v) -> this,
  has(k) -> boolean,
  delete(k) -> boolean,
  clear() -> void,
  size() -> number,
  keys() -> Iterator
}
```

✅ Confirmed Map-based LRU API. 

---

## **5.3 Ring instance shape**

Returned by `Ring(cap)`:

```js
{
  push(v) -> number,      // current stored count
  toArray() -> any[],     // oldest -> newest
  clear() -> void,
  size() -> number,
  capacity() -> number
}
```

✅ Confirmed. 

---

## **5.4 `measure()` result shape**

Returned by `measure(name, fn)`:

```js
{
  name: string,
  durationMs: number,
  result: any
}
```

✅ Confirmed. 

---

## **5.5 Default export bundle shape**

The default export is a plain object containing the full public API. In practice:

```js
import helpers from "./helpers.js";

helpers.timeSlice;
helpers.safeUrl;
helpers.LRU;
// ...etc
```

✅ Confirmed: `export default __bundle`. 

---

# **6. Events Emitted**

## **6.1 Module-level events**

**None.**

`helpers.js` does not include an event bus, logging hooks, or lifecycle emitter. ✅ Confirmed by the absence of any event emission system; it only provides utilities. 

## **6.2 DOM events**

The only “events” relevant here are **native DOM events** you bind via:

* `on(...)`
* `delegate(...)`

These are the browser’s events; the module itself does not define custom event names.

---

# **7. Lifecycle Hooks**

## **7.1 Module-defined lifecycle hooks**

**None.**

There are no hooks like `onMount`, `onCleanup`, etc. in this file.

## **7.2 Practical lifecycle pattern (disposers)**

The module’s intended lifecycle mechanism is:

* create work/bindings
* keep the disposer
* call it when you’re done

Example:

```js
import { on, delegate } from "./helpers.js";

const stopResize = on(window, "resize", () => {/*...*/});
const stopClicks = delegate(document, "click", "a", (e, a) => {/*...*/});

// teardown
stopResize();
stopClicks();
```

✅ Confirmed by the return types of `on()` and `delegate()`. 

---

# **8. Known “Sharp Edges” Checklist (Compact)**

These are behaviors you should remember when integrating:

* `HAS_DOC` is computed at import time (DOM-lite is snapshot-based). ✅ 
* `timeSlice()` advances iterators; it doesn’t execute yielded values/array items. ✅ 
* `idle(..., { timeout: 0 })` becomes `50` due to `|| 50` fallback semantics. ✅ 
* `memoWeak()` uses `String(first)` for primitive keys (collisions possible). ✅ 
* `safeUrl("")` returns `""` (treated as “relative”). ✅ 
* `sleep(ms, signal)` rejects with `DOMException("AbortError")` on abort; ensure your runtime has `DOMException` if you rely on this in SSR. ✅ 

---

# **9. Appendix Summary**

You now have a compact, authoritative reference for:

* terminology used throughout the module docs
* the complete export map (including the default bundle)
* option object shapes (exact keys recognized)
* callback payload contracts
* “state snapshots” you can store/inspect
* confirmation that `helpers.js` emits no internal events and defines no lifecycle hooks beyond disposer patterns

---

Reply: **“Begin Chapter 14”** to continue. 

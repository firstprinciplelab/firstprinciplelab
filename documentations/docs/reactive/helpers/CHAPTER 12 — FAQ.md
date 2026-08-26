# **RawNode Reactive — `resources/assets/js/reactive/libs/helpers.js` Documentation**

## **CHAPTER 12 — FAQ**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. What This FAQ Covers**

This chapter answers the “you will definitely ask this in production” questions about `helpers.js`:

* SSR behavior and environment snapshots
* Scheduling modes and time slicing
* Safety utilities (`escapeHtml`, `safeUrl`)
* Memoization and caching primitives
* Timing helpers (`sleep`, `measure`)
* Common pitfalls (arrays in `timeSlice`, primitive collisions in `memoWeak`, etc.)

All answers below are **code-truth** based on the actual module implementation. ✅ Confirmed 

---

# **2. FAQ**

## **2.1 Is `helpers.js` safe to import in SSR / Node?**

✅ **Confirmed:** Yes. The module is explicitly designed to be SSR-safe by guarding DOM access and selecting a safe global (`globalThis` → `window` → `self` → `{}`).

* DOM-lite functions (`qs`, `qsa`, `on`, `delegate`, etc.) become no-ops / empty returns when there is no `document`.
* Pure utilities (merge, caches, escaping, time slicing, etc.) still work.

> Tip
> “SSR-safe” here means “won’t crash when `document` is absent,” not “provides a DOM.” If you need DOM behavior in SSR tests, install your DOM shim **before importing** the module.



---

## **2.2 Why does `hasDoc()` stay `false` even after I create a DOM (JSDOM)?**

✅ **Confirmed:** Because `HAS_DOC` is computed **once at module import time**.

If you import `helpers.js` before creating your test DOM globals, `hasDoc()` will keep reporting `false` because the module already snapshotted the environment.

**Fix pattern (test runner / Node):**

```js
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><div id='app'></div>");
globalThis.window = dom.window;
globalThis.document = dom.window.document;

// import AFTER globals exist
const helpers = await import("./helpers.js");
console.log(helpers.hasDoc()); // true
```



---

## **2.3 What are the default scheduler settings, and who uses them?**

✅ **Confirmed defaults:**

* `mode: "microtask"`
* `sliceMs: 7`

These defaults feed:

* `timeSlice(work, { sliceMs, mode })` (when you don’t pass overrides)
* `withBudget(fn, { sliceMs, mode })` (when it delegates to `timeSlice`)
* `_yieldOnce(mode)` uses `_policy.sliceMs` to pick an idle timeout range when `mode === "idle"`

You can change the shared defaults with:

```js
import { setHelpersPolicy, getHelpersPolicy } from "./helpers.js";

setHelpersPolicy({ mode: "raf", sliceMs: 10 });
console.log(getHelpersPolicy()); // { mode: "raf", sliceMs: 10 }
```



---

## **2.4 What’s the difference between `microtask()`, `raf()`, `idle()`, and `nextFrame()`?**

✅ **Confirmed:**

* `microtask(cb)`
  Schedules `cb` in a microtask (`queueMicrotask` or Promise fallback).

* `raf(cb)`
  Schedules `cb` in the next animation frame if available; otherwise uses `setTimeout(() => cb(now()), 0)`.

* `idle(cb, opts)`
  Uses `requestIdleCallback` if available (default timeout ~50ms). If unavailable, it calls `cb({ didTimeout: true, timeRemaining: () => 0 })` in a microtask.

* `nextFrame(cb)`
  Waits for **two** animation frames (double-rAF) to increase likelihood that layout + paint have completed before `cb`. Falls back to nested `setTimeout`s if rAF isn’t available.

**When to use which (practical):**

* Use `microtask` for tiny follow-up work that must run ASAP.
* Use `raf` when work affects layout/paint and you want frame alignment.
* Use `idle` for “background-ish” tasks that can wait.
* Use `nextFrame` for “after paint” logic (measurements, transitions, etc.).



---

## **2.5 Why doesn’t `timeSlice([() => step()])` execute my functions?**

✅ **Confirmed:** Because `timeSlice()` iterates a generator/iterator/array by calling `.next()`. It **does not** automatically invoke yielded values or array entries.

If you pass an array of functions, `timeSlice()` will simply iterate those values and discard them, because it only checks for `.done`.

**Correct pattern: execute inside a generator; yield between steps**

```js
import { timeSlice } from "./helpers.js";

function* runSteps(steps) {
  for (const fn of steps) {
    fn();     // you execute work
    yield;    // timeSlice can pause here
  }
}

await timeSlice(runSteps([
  () => console.log("A"),
  () => console.log("B"),
  () => console.log("C"),
]), { mode: "raf", sliceMs: 7 });
```



---

## **2.6 How do I design “yield points” correctly for `timeSlice()`?**

✅ **Confirmed:** `timeSlice()` only yields control **between** `.next()` calls, based on time budget. So your generator must produce `.next()` boundaries frequently enough.

**Good generator: yields often**

```js
function* heavyWork(items) {
  for (let i = 0; i < items.length; i++) {
    // do a small chunk
    items[i].compute();

    // yield every N steps
    if (i % 200 === 0) yield;
  }
}
```

**Bad generator: yields rarely**

```js
function* badWork(items) {
  // huge synchronous block — UI will freeze here
  for (let i = 0; i < 5000000; i++) doExpensiveThing();
  yield;
}
```

> Tip
> Think of `yield` as “give timeSlice a safe checkpoint.” If the work between checkpoints is too big, no scheduler can save you.



---

## **2.7 What does `withBudget(fn)` actually guarantee?**

✅ **Confirmed:** `withBudget()` is a convenience wrapper, not magic.

It does this:

1. Calls `fn()`
2. If the return value is a generator / async generator / iterable / array → delegates to `timeSlice(...)`
3. Otherwise, returns the value directly (fast path)

So `withBudget(() => heavySync())` will still block if `heavySync()` is just a normal synchronous function.

**Correct usage: return an iterator**

```js
import { withBudget } from "./helpers.js";

await withBudget(function* () {
  for (let i = 0; i < 5000; i++) {
    doChunk(i);
    if (i % 100 === 0) yield;
  }
}, { mode: "raf", sliceMs: 8 });
```



---

## **2.8 Is `safeUrl()` a complete URL sanitizer? Why does it allow empty strings?**

✅ **Confirmed:** `safeUrl()` is a **tiny scheme allow‑list**, not a full sanitizer.

It:

* trims the input
* checks for a leading `scheme:` using a regex
* allows `"relative"` (no scheme detected) and a small scheme list

Because `""` (and `"   "`) have **no scheme**, they are treated as `"relative"` and therefore allowed.

**If you want “empty becomes fallback,” wrap it:**

```js
import { safeUrl } from "./helpers.js";

export function safeUrlNonEmpty(url, fallback = "about:blank") {
  const out = safeUrl(url, fallback);
  return out ? out : fallback;
}
```

> Warning
> If you need same-origin guarantees or strict URL normalization, use `new URL(...)` in a wrapper policy (see Chapter 10).



---

## **2.9 Should I use `escapeHtml()` or `escapeAttr()`? What exactly is escaped?**

✅ **Confirmed:** `escapeAttr()` is implemented as `escapeHtml(str)`.

They escape the same set of characters in the same way:

* `& < > " '`

Use them when you must build HTML strings safely:

* `escapeHtml()` for text nodes
* `escapeAttr()` for attribute values (quotes included)

Example:

```js
import { escapeHtml, escapeAttr } from "./helpers.js";

const user = `<b>"hi"</b> & 'ok'`;

const html = `
  <p>${escapeHtml(user)}</p>
  <div title="${escapeAttr(user)}">hover</div>
`;
```



---

## **2.10 How does `once(fn)` memoize results (and what are the traps)?**

✅ **Confirmed behavior:**

`once(fn)` returns a wrapper with three modes:

1. **No arguments**

   * runs `fn()` once, caches the single value forever.

2. **First arg is an object**

   * caches per-object identity using a `WeakMap`
   * different objects get different cached results.

3. **First arg is not an object**

   * runs `fn(first, ...rest)` once and caches **globally** (not per value)

That last case is a common surprise:

```js
import { once } from "./helpers.js";

const f = once((x) => x * 2);

console.log(f(2)); // 4 (computed)
console.log(f(9)); // 4 (cached — NOT recomputed)
```

> Tip
> If you want memoization by primitive key, use `memoWeak()` or an explicit `Map` cache, not `once()`.



---

## **2.11 What’s the difference between `memoWeak(fn)` and `LRU(cap)`?**

✅ **Confirmed:**

### `memoWeak(fn)`

* returns a memoized function
* caches based on **first argument**

  * object keys → `WeakMap` (GC-friendly)
  * non-object keys → `Map` with key `String(first)` (can collide)

Best for:

* caching derived data by DOM node / component instance / object identity

### `LRU(cap)`

* returns a cache object with `get/set/has/delete/...`
* stores entries strongly in a `Map`
* evicts oldest entries when `size > cap`

Best for:

* bounded caching where keys are explicit and you want eviction control

Minimal side-by-side:

```js
import { memoWeak, LRU } from "./helpers.js";

const byNode = memoWeak((el) => el.getBoundingClientRect());

const cache = LRU(100);
cache.set("route:/home", { compiled: true });
```



---

## **2.12 Why is `isSignal()` heuristic, and how should I use it safely?**

✅ **Confirmed:** `isSignal()` checks “signal shape,” not “signal identity.”

It returns `true` for either:

* a function with a `.set` function
* an object with `.get` and `.set` functions

This is useful for loose integration points (DOM bindings, directive parsing), but it can produce false positives.

**Best practice:**

* Use `isSignal()` to decide “should I *treat* this like a signal?”
* Do not use it as a security boundary or a strict type guarantee



---

## **2.13 How does `sleep(ms, signal)` behave on abort?**

✅ **Confirmed:**

* It schedules a timeout.
* If `signal.addEventListener` exists, it listens for `"abort"` once:

  * clears the timeout
  * rejects with `new DOMException("Aborted", "AbortError")`

Two practical caveats:

* It doesn’t check `signal.aborted` up front.
* It assumes `DOMException` exists (true in browsers; may vary elsewhere).

Example:

```js
import { sleep } from "./helpers.js";

const ac = new AbortController();
sleep(10_000, ac.signal).catch((e) => console.log(e.name)); // AbortError

setTimeout(() => ac.abort(), 20);
```



---

## **2.14 What’s the best way to profile a workflow using helpers.js?**

✅ **Confirmed:** Use `measure(name, fn)` for structured profiling, and `stableStringify()` for consistent debug output.

Example:

```js
import { measure, timeSlice, stableStringify } from "./helpers.js";

function* work(n) {
  for (let i = 0; i < n; i++) {
    // some work...
    if (i % 500 === 0) yield;
  }
  return n;
}

const m = await measure("slice-run", () =>
  timeSlice(work(50_000), { mode: "raf", sliceMs: 7 })
);

console.log(stableStringify(m, 300));
```



---

# **3. Summary**

* Most “surprises” in `helpers.js` come from **intentional minimalism**:

  * `timeSlice()` advances iterators; it doesn’t execute values for you.
  * `withBudget()` only cooperates if you return an iterator/array.
  * `safeUrl()` is a scheme allow‑list, not a complete URL policy.
  * `once()` and `memoWeak()` have specific caching semantics you should choose intentionally.
* If you remember one rule: **design your yield points** (generators) and **choose your policy** (`mode`, `sliceMs`) based on UI vs background work.

---

Reply: **“Begin Chapter 13”** to continue.


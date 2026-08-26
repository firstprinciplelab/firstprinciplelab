# **RawNode Reactive — `resources/assets/js/reactive/libs/helpers.js` Documentation**

## **CHAPTER 15 — Performance Characteristics & Optimizations**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

`helpers.js` is not “just utilities” — it’s the module RawNode Reactive relies on to keep UI work **non-blocking**, debug output **predictable**, and caching **lightweight**.

This chapter focuses on:

* **Big‑O behavior** (what’s O(1), what’s O(n), what’s “n log n”)
* **Hot paths** (where time is actually spent)
* **Memory characteristics** (strong vs weak caches; accidental retention)
* **Tuning knobs** (`sliceMs`, scheduling `mode`, yield design)
* **Avoid-this list** (common ways to accidentally regress performance)



---

# **2. The Performance Mental Model**

## **2.1 The core idea: “budgeted slices”**

The module’s main performance strategy is:

> Do work in **small chunks**, and **yield** back to the browser periodically so paint/input aren’t starved.

In `helpers.js`, that philosophy shows up in:

* `timeSlice(work, { sliceMs, mode })`
* `withBudget(fn, { sliceMs, mode })`
* scheduling helpers (`microtask`, `raf`, `idle`, `nextFrame`)

### What’s important (and easy to miss)

`timeSlice()` can only yield **between** iterator steps (`.next()` calls).
So the real performance lever is not only `sliceMs`, but also:

* how much work you do *per step* in your generator/iterator

> Tip
> If you do 10ms of CPU work inside a single `.next()` step, `timeSlice()` cannot interrupt you mid-step — the UI will still jank.



---

## **2.2 Scheduling modes: how yielding behaves**

`ScheduleMode` is one of:

* `"microtask"` (default)
* `"raf"`
* `"idle"`

How to choose:

* **Use `"raf"`** for UI-visible work (DOM creation, layout-affecting work) to align yielding with frames.
* **Use `"idle"`** for best-effort background work (cache warming, precomputation) when `requestIdleCallback` exists.
* **Use `"microtask"`** only for tiny bursts; heavy microtask workloads can starve paint.

> Warning
> Microtask-heavy workflows can “feel fast” in CPU time but still make the page feel unresponsive because the browser may delay rendering while microtasks keep running.



---

# **3. Complexity Cheat Sheet**

The table below describes the dominant cost per call (excluding your own callback work).

| Export                              |    Typical complexity | Notes                                                               |
| ----------------------------------- | --------------------: | ------------------------------------------------------------------- |
| `now()`                             |                  O(1) | `performance.now()` or `Date.now()`                                 |
| `microtask(cb)`                     |                  O(1) | Scheduling cost only                                                |
| `raf(cb)`                           |                  O(1) | Falls back to `setTimeout`                                          |
| `idle(cb)`                          |                  O(1) | Falls back to microtask when idle unsupported                       |
| `nextFrame(cb)`                     |       O(1) scheduling | Two rAFs (or two timeouts)                                          |
| `timeSlice(work)`                   |            O(k) steps | k = number of `.next()` steps until done                            |
| `withBudget(fn)`                    | O(1) + delegated cost | Only time-slices if `fn()` returns iterable/array                   |
| `qs(root, sel)`                     |         DOM-dependent | Underlying querySelector cost depends on selector + DOM size        |
| `qsa(root, sel)`                    |  DOM-dependent + O(m) | m = number of matches (it copies results into an array)             |
| `on(...)` / `off(...)`              |                  O(1) | Listener ops; may be browser-dependent                              |
| `delegate(...)`                     |        O(h) per event | h = ancestor hops from `e.target` up to `root`                      |
| `escapeHtml(str)`                   |                  O(n) | n = string length                                                   |
| `safeUrl(url)`                      |                  O(n) | includes trim + regex scheme match                                  |
| `shallowMerge(a, b)`                |                  O(p) | p = keys copied/assigned                                            |
| `deepMergeShallowLeaf(a, b, depth)` |          O(p) bounded | Bounded by `depth` (but can still be large if structures are large) |
| `stableStringify(x)`                |           ~O(n log n) | sorts keys per object; can be heavy on large graphs                 |
| `once(fn)`                          |     O(1) cache lookup | WeakMap for object keys; global cache for primitives                |
| `memoWeak(fn)`                      |     O(1) cache lookup | WeakMap for object keys; Map for primitives via `String(first)`     |
| `LRU(cap)` methods                  |          O(1) average | Map-based LRU (delete+set)                                          |
| `Ring(cap)` push                    |                  O(1) | fixed array overwrite                                               |
| `Ring(cap)` toArray                 |                  O(k) | k = stored item count                                               |
| `sleep(ms)`                         |       O(1) scheduling | resolves after timeout                                              |
| `measure(name, fn)`                 |         O(1) overhead | plus cost of `fn` (sync/async)                                      |



---

# **4. Hot Paths and How to Tune Them**

## **4.1 `timeSlice()` and your iterator design**

### What `timeSlice()` actually does

* Normalizes `work` into an iterator/async iterator (or wraps a single value)
* Runs `.next()` repeatedly until `sliceMs` elapsed
* Then yields once according to `mode`
* Repeats until `.done === true`

### Performance implication

The hot path is:

* repeated calls to `.next()`
* repeated `now()` checks
* your own generator body cost between yields

### Best practice: keep steps small

Design your generator so that each `.next()` step:

* does bounded work
* reaches a `yield` frequently enough

**Good pattern: yield every N items**

```js
import { timeSlice } from "./helpers.js";

function* work(items) {
  for (let i = 0; i < items.length; i++) {
    // small bounded work
    items[i] = items[i] * 2;

    if (i % 200 === 0) yield;
  }
}

await timeSlice(work(Array.from({ length: 200_000 }, (_, i) => i)), {
  mode: "raf",
  sliceMs: 7,
});
```

**Better pattern: yield based on actual time (adaptive)**

```js
import { timeSlice, now } from "./helpers.js";

function* adaptiveWork(items, maxStepMs = 1.5) {
  let t = now();
  for (let i = 0; i < items.length; i++) {
    items[i] = items[i] * 2;

    // adapt to real cost
    if (now() - t > maxStepMs) {
      t = now();
      yield;
    }
  }
}

await timeSlice(adaptiveWork(Array.from({ length: 200_000 }, (_, i) => i)), {
  mode: "raf",
  sliceMs: 7,
});
```

> Tip
> The adaptive pattern is often more stable across devices (fast laptop vs slow phone) than “yield every 200 items.”



---

## **4.2 `withBudget()` is not a magic chunker**

### What `withBudget()` does (performance-critical)

* Calls `fn()`
* If the return is an iterator/async iterator/array → delegates to `timeSlice`
* Otherwise returns the value directly

**Meaning:** if `fn()` does heavy synchronous work before returning, you already paid the cost.

**Correct usage**
Return a generator (or async generator) that yields:

```js
import { withBudget } from "./helpers.js";

await withBudget(function* () {
  for (let i = 0; i < 50_000; i++) {
    doChunk(i);
    if (i % 250 === 0) yield;
  }
}, { mode: "raf", sliceMs: 8 });
```



---

## **4.3 Choosing `sliceMs`: throughput vs responsiveness**

Think of `sliceMs` as your “UI jank dial”:

* **Smaller slice (4–8ms):**

  * More yielding → smoother UI
  * Lower throughput → takes longer to finish
* **Larger slice (12–20ms):**

  * Fewer yields → faster completion
  * Higher risk of long tasks / dropped frames

> Recommended presets
>
> * **UI rendering / DOM updates:** `mode: "raf"`, `sliceMs: 6–10`
> * **Background compute:** `mode: "idle"`, `sliceMs: 8–14` (best-effort)
> * **Tiny follow-ups:** `mode: "microtask"`, `sliceMs: 4–7` (keep it small)



---

## **4.4 DOM-lite performance: `qs/qsa` and delegation**

### `qsa()` copies NodeList → Array

`qsa(root, sel)` returns a real array by calling `Array.prototype.slice.call(...)`.

That’s a developer-friendly shape, but it’s also an allocation proportional to result count.

**Use it when:**

* you want array methods immediately
* you want a safe SSR fallback (`[]`)

**Avoid in hot loops:**

* Don’t call `qsa()` repeatedly inside a `timeSlice` loop if you can hoist it once.

### `delegate()` scales with DOM depth per event

Delegation walks from `e.target` up the DOM tree until `root`, checking `.matches(selector)`.

**Performance tip:** delegate as close as possible to the event source.

* `delegate(listEl, "click", "button", ...)` is cheaper than delegating at `document` when you can.



---

# **5. Memory Characteristics (What Can Leak and Why)**

## **5.1 Weak vs strong retention**

### `memoWeak(fn)`

* Object first arg → WeakMap (GC-friendly)
* Primitive first arg → Map keyed by `String(first)` (strong retention)

**Implication:** If you memoize many unique primitive keys (like IDs), the cache can grow unbounded unless you wrap it yourself.

### `once(fn)`

* Object first arg → WeakMap per object identity
* Primitive first arg → one global cached value (not per primitive)
* No args → one global cached value

**Implication:** `once()` is not a general-purpose memoizer for primitives.

### `LRU(cap)`

Map-based LRU holds **strong references** to keys and values until evicted or cleared.

**Implication:** Don’t store large DOM trees or huge JSON payloads in an LRU unless you really mean to.

### `Ring(cap)`

Stores up to `cap` values strongly in an internal array.

**Implication:** Great for small traces; avoid storing large objects unless you cap + redact.



---

## **5.2 `stableStringify()` can become your hidden bottleneck**

`stableStringify()` sorts keys for each object encountered and tracks circular references using a WeakSet.

This is fantastic for deterministic logs, but expensive for:

* large nested objects
* huge arrays of objects
* repeated calls per frame

**Optimization pattern:**

* Use the `limit` parameter for logs
* Compute once and reuse (or push into a `Ring` for later inspection)

```js
import { stableStringify, Ring } from "./helpers.js";

const trace = Ring(20);

function log(payload) {
  trace.push(stableStringify(payload, 400));
}
```



---

# **6. Practical Optimization Patterns**

## **6.1 Batch DOM writes inside slices**

When doing UI work, grouping DOM writes per step reduces layout thrash.

```js
import { timeSlice } from "./helpers.js";

function* render(container, items) {
  for (let i = 0; i < items.length; i++) {
    // batch a small group of nodes per yield step
    const frag = document.createDocumentFragment();

    for (let j = 0; j < 50 && i < items.length; j++, i++) {
      const el = document.createElement("div");
      el.textContent = items[i];
      frag.appendChild(el);
    }
    i--; // because outer loop increments once

    container.appendChild(frag);
    yield;
  }
}

await timeSlice(render(document.querySelector("#app"), Array.from({ length: 10_000 }, (_, i) => `Row ${i}`)), {
  mode: "raf",
  sliceMs: 8,
});
```

> Tip
> The fragment approach often improves throughput because it reduces per-node insertion overhead.



---

## **6.2 Prefer delegation to N listeners**

If you have many repeated UI items, delegation is often cheaper than binding per item.

```js
import { delegate } from "./helpers.js";

const stop = delegate(document.querySelector("#list"), "click", "button.remove", (e, btn) => {
  // single listener handles all matching buttons
  btn.closest("li")?.remove();
}, { passive: false });
```



---

## **6.3 Use `measure()` to validate optimizations**

Performance changes should be measured, not guessed.

```js
import { measure, timeSlice } from "./helpers.js";

function* work(n) {
  for (let i = 0; i < n; i++) {
    doChunk(i);
    if (i % 200 === 0) yield;
  }
}

const m = await measure("budgeted work", () => timeSlice(work(200_000), { mode: "raf", sliceMs: 7 }));
console.log(m);
```



---

# **7. Avoid This (Common Performance Footguns)**

* **Using `mode: "microtask"` for long-running work**

  * It can starve paint and input.
* **Expecting `withBudget(() => heavySync())` to chunk**

  * It only slices if you return an iterator/array.
* **Calling `stableStringify()` repeatedly in reactive render loops**

  * It sorts keys; it’s not “free logging”.
* **Using `memoWeak()` with primitive keys expecting uniqueness**

  * Keying is `String(first)`, collisions are possible.
* **Querying the DOM (`qsa`) inside inner loops**

  * Hoist queries; reuse results; cache when reasonable.
* **Using large cache caps by default**

  * `LRU(5000)` and `Ring(5000)` are strong retention; be intentional.



---

# **8. Summary**

* `helpers.js` performance is built around **cooperative scheduling** and **predictable small primitives**.
* The biggest wins usually come from:

  * designing your generator steps to be small
  * using `mode: "raf"` for UI work
  * tuning `sliceMs` thoughtfully
  * avoiding heavy `stableStringify()` usage in hot paths
  * choosing weak vs strong caching intentionally (`memoWeak` vs `LRU/Ring`)

---

Reply: **“Begin Chapter 16”** to continue.


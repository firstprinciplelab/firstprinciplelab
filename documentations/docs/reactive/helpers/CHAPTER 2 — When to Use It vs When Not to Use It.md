# **RawNode Reactive — helpers.js Documentation**

## **CHAPTER 2 — When to Use It vs When Not to Use It**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Decision Guide (Use vs Avoid)**

`helpers.js` is designed to be a **tiny, zero-dependency “foundation layer”** that other RawNode Reactive modules can rely on without pulling in heavier systems.

It intentionally focuses on:

* **Non-blocking scheduling** (microtasks / rAF / idle slices)
* **Safe-by-default string handling** (escaping + small URL allow-list)
* **SSR-safe DOM convenience utilities** (gracefully no-op when `document` doesn’t exist)
* **Small but production-useful utilities** (merge helpers, stable stringify, memoization, small caches)

This chapter helps you decide **when it’s the right tool**, and when you should reach for something more specialized.

---

# **2. When You SHOULD Use helpers.js**

## **2.1 You need cooperative scheduling to avoid UI freezes**

Use the scheduler utilities when you’re doing work that could block the main thread:

* Rendering or updating **large lists**
* Applying changes to **many DOM nodes**
* Running CPU-heavy transforms that can be broken into steps
* Deferring work until **after paint** or **when idle**

✅ Best-fit APIs:

* `timeSlice(work, opts)`
* `withBudget(fn, opts)`
* `raf(cb)`, `idle(cb)`, `microtask(cb)`, `nextFrame(cb)`

### Minimal example: time-sliced processing

```js
import { timeSlice } from "./helpers.js";

// Break a big loop into slices.
// Each `yield` returns control to the scheduler between slices.
async function processLargeArray(arr) {
  function* steps() {
    for (let i = 0; i < arr.length; i++) {
      // step work
      arr[i] = arr[i] * 2;

      // yield one step
      yield;
    }
    return arr.length;
  }

  const processedCount = await timeSlice(steps(), { sliceMs: 7, mode: "raf" });
  console.log("Processed:", processedCount);
}
```

> Tip
> If you can represent your task as a generator (or async generator), `timeSlice()` becomes a clean “cooperative runner” with predictable yielding.

---

## **2.2 You need “good enough” safety utilities, not a full sanitizer**

Use the safety functions for:

* **Escaping text** before putting it into HTML text contexts
* **Escaping attribute values** (same escaping in this module)
* **Preventing obvious dangerous URL schemes** (`javascript:`, `data:`, etc.) via allow-list

✅ Best-fit APIs:

* `escapeHtml(str)`
* `escapeAttr(str)` *(alias of `escapeHtml`)*
* `safeUrl(url, fallback?)`

### Minimal example: safe text rendering

```js
import { escapeHtml } from "./helpers.js";

const userInput = `<img src=x onerror=alert(1)>`;
const safeText = escapeHtml(userInput);

// safeText becomes literal text, not HTML
document.querySelector("#out").textContent = safeText;
```

> Note
> `escapeHtml()` is an **escaping utility**, not an HTML sanitizer. It does not “clean HTML” — it **neutralizes it** by escaping special characters.

---

## **2.3 You want DOM helpers that don’t explode in SSR**

If you need tiny DOM conveniences but want the module to remain **SSR-safe**, use:

* `hasDoc()` for feature-gating
* `qs()`, `qsa()` for simple querying
* `on()`, `off()` for event binding (with safe no-op behavior without `document`)
* `delegate()` for robust event delegation

✅ Best-fit APIs:

* `hasDoc()`
* `qs(root, selector)`, `qsa(root, selector)`
* `on(el, type, fn, opts)`, `off(el, type, fn, opts)`
* `delegate(root, type, selector, handler, opts)`

### Minimal example: SSR-safe event binding

```js
import { on, hasDoc } from "./helpers.js";

const cleanup = on(document.body, "click", (e) => {
  console.log("clicked", e.target);
});

if (hasDoc()) {
  // later
  cleanup();
}
```

> Tip
> `on()` returns a cleanup function even when it cannot bind (SSR / missing element). This makes it safe to call unconditionally.

---

## **2.4 You want lightweight caching and “tiny data structures”**

These are especially useful inside UI systems (routers, list reconcilers, directive engines):

* `memoWeak(fn)` for memoization keyed by first argument
* `LRU(cap)` for bounded caching
* `Ring(cap)` for fixed-size “recent history” buffers

✅ Best-fit APIs:

* `memoWeak(fn)`
* `LRU(cap?)`
* `Ring(cap?)`
* `stableStringify(x, limit?)` *(for stable logging / keys — not cryptographic hashing)*

### Minimal example: LRU cache

```js
import { LRU } from "./helpers.js";

const cache = LRU(2);

cache.set("a", 1).set("b", 2);
cache.get("a"); // "a" becomes most-recent
cache.set("c", 3); // evicts "b" (least-recent)

console.log(cache.has("b")); // false
console.log(cache.get("a")); // 1
```

---

# **3. When You SHOULD NOT Use helpers.js**

## **3.1 Don’t treat `safeUrl()` as a complete URL security solution**

`safeUrl()` is intentionally tiny: it checks the URL scheme using a simple allow-list:

* Allowed: `http`, `https`, `mailto`, `tel`, `ws`, `wss`
* Also allowed: **no scheme** (treated as `"relative"`)

That means some strings you might want to reject in hardened environments can still pass.

### Example: protocol-relative URLs pass

```js
import { safeUrl } from "./helpers.js";

// No scheme => treated as "relative"
console.log(safeUrl("//example.com")); // "//example.com"
```

If your security model requires “only http/https absolute URLs” (or “only same-origin”), you should wrap or replace `safeUrl()` with stricter rules.

✅ Safer wrapper example (http/https only):

```js
import { safeUrl } from "./helpers.js";

function safeHttpUrl(url, fallback = "about:blank") {
  const u = safeUrl(url, fallback);
  // reject protocol-relative URLs and truly relative paths
  if (u.startsWith("//")) return fallback;
  if (u.startsWith("/")) return fallback;
  if (!/^https?:\/\//i.test(u)) return fallback;
  return u;
}
```

> Warning
> Security requirements vary wildly (CSP, same-origin constraints, open-redirect rules, etc.). Treat `safeUrl()` as a **baseline allow-list**, not a compliance-grade sanitizer.

---

## **3.2 Don’t expect `withBudget()` to magically slice arbitrary synchronous work**

`withBudget(fn)` only time-slices if `fn()` returns:

* a generator
* an async generator
* an array (treated as steps)

If `fn()` returns a normal value, it returns immediately — **no cooperative chunking** happens.

### Example: heavy synchronous work still blocks

```js
import { withBudget } from "./helpers.js";

await withBudget(() => {
  // This will still run in one synchronous chunk:
  // there's no built-in loop splitting unless YOU yield via generator.
  let sum = 0;
  for (let i = 0; i < 50_000_000; i++) sum += i;
  return sum;
});
```

✅ Correct approach: yield by design (generator)

```js
import { withBudget } from "./helpers.js";

await withBudget(function* () {
  let sum = 0;
  for (let i = 0; i < 50_000_000; i++) {
    sum += i;
    if (i % 10_000 === 0) yield; // cooperative yield
  }
  return sum;
});
```

---

## **3.3 Don’t use `deepMergeShallowLeaf()` as a “universal deep merge”**

`deepMergeShallowLeaf(a, b, depth)` intentionally merges only up to a specified depth:

* Arrays are copied (shallow)
* Objects merge recursively only while `depth > 0`
* Once depth is exceeded, values are overwritten (leaf replacement)

If you need full schema-aware merging, merge strategies, custom array concatenation rules, etc., use a dedicated merge utility.

---

## **3.4 Be careful with memoization key semantics**

### `once(fn)` is not a general “memoize everything” utility

* Called with **no args**: caches the single result forever
* Called with an **object first argument**: caches per object identity (WeakMap)
* Called with a **primitive first argument**: caches only the first call result (not per primitive value)

This is deliberate, but it can surprise you if you assume “memoize by all args”.

### `memoWeak(fn)` uses `String(first)` for primitive keys

That means different values can collide:

* `1` and `"1"` both map to `"1"`
* Symbols stringify to `"Symbol(desc)"` (not identity-safe)

Use it for **pragmatic caching**, not correctness-critical identity mapping of primitives.

---

## **3.5 If you need cancellation, timeSlice() doesn’t provide it**

`timeSlice()` will run until the iterator completes.

* There is no `AbortController` integration inside `timeSlice()`.
* If you need cancellation, you must build it into your generator/async generator (e.g. check a flag / signal).

✅ Pattern:

```js
import { timeSlice } from "./helpers.js";

let cancelled = false;

function* work() {
  for (let i = 0; i < 1_000_000; i++) {
    if (cancelled) return "cancelled";
    // do step
    yield;
  }
  return "done";
}

const p = timeSlice(work());
cancelled = true;

console.log(await p); // "cancelled"
```

---

# **4. Common Scenarios Matrix**

Use this as a quick “what should I reach for?” lookup:

| Scenario                                           | Use this                              | Why                                                                   |
| -------------------------------------------------- | ------------------------------------- | --------------------------------------------------------------------- |
| Render/update a large list without freezing        | `timeSlice()`                         | Cooperative step runner with slice budget + yielding                  |
| Run “maybe expensive” work if it’s generator-based | `withBudget()`                        | Delegates to `timeSlice()` when it can                                |
| Defer work until next paint                        | `raf()` or `nextFrame()`              | `nextFrame()` uses two rAF ticks to ensure paint has occurred         |
| Prefer idle time when available                    | `idle()`                              | Uses `requestIdleCallback` when present, otherwise microtask fallback |
| Safely escape user-visible text                    | `escapeHtml()`                        | Converts special characters into HTML entities                        |
| Guard obvious unsafe URL schemes                   | `safeUrl()`                           | Allow-list-based scheme filter                                        |
| SSR-safe DOM query + binding                       | `qs()`, `qsa()`, `on()`, `delegate()` | Guards `document` and returns safe fallbacks                          |
| Cache small computed results                       | `memoWeak()`, `LRU()`                 | Minimal caching primitives without dependencies                       |
| Debug durations of async/sync operations           | `measure()`                           | Returns `{ name, durationMs, result }`                                |

---

# **5. Anti-Patterns Checklist (Avoid These)**

### **❌ “I escaped the string so it’s safe HTML now.”**

Escaping is not sanitization. Escaping turns HTML into text.

### **❌ “withBudget() will prevent any heavy function from blocking.”**

Only generator/iterator-based workloads slice cooperatively.

### **❌ “timeSlice() is safe to run forever.”**

Infinite iterators will run forever. Add your own stop conditions.

### **❌ “memoWeak() is safe for primitive identity.”**

Primitive keys are `String(first)`-based — collisions are possible.

### **❌ “safeUrl() blocks all unsafe URLs in all cases.”**

It blocks unsafe schemes, but still allows scheme-less URLs (including `//host`).

---

# **6. Summary**

In production, `helpers.js` shines when you need:

* a **small** and **predictable** shared utility layer
* **non-blocking scheduling** primitives (especially for UI work)
* **SSR-safe DOM helpers** that fail gracefully
* **baseline safety utilities** (escaping + allow-listed URL scheme filtering)
* tiny, dependency-free **caching structures**

It is **not** intended to replace:

* full HTML sanitizers
* hardened URL parsing / policy engines
* general-purpose deep merge libraries
* cancellation-aware schedulers

---

Reply: **“Begin Chapter 3”** to continue.

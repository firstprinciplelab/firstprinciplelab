# **RawNode Reactive — `resources/assets/js/reactive/libs/helpers.js` Documentation**

## **CHAPTER 18 — Complete API Cheat Sheet & Final Reference Tables**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter is the compact, final reference for `helpers.js`.

Use it when you need a fast lookup for:

* every public export
* signatures
* return values
* side effects
* runtime safety
* important gotchas
* default option values

This chapter does **not** introduce new APIs. It consolidates the confirmed behavior documented across the previous chapters into one reference section.

---

# **2. Complete Export Table**

| Export                 | Type           | Category            | Purpose                                                  | Runtime               |
| ---------------------- | -------------- | ------------------- | -------------------------------------------------------- | --------------------- |
| `default`              | object         | Bundle              | Namespace object containing the public API               | SSR-safe              |
| `setHelpersPolicy`     | function       | Policy              | Update shared scheduler defaults                         | SSR-safe              |
| `getHelpersPolicy`     | function       | Policy              | Read scheduler defaults as a copy                        | SSR-safe              |
| `now`                  | function       | Timing              | High-resolution time if available                        | SSR-safe              |
| `raf`                  | function       | Scheduling          | Schedule next animation frame, fallback to timeout       | SSR-safe              |
| `idle`                 | function       | Scheduling          | Schedule idle callback, fallback to microtask            | SSR-safe              |
| `microtask`            | function       | Scheduling          | Schedule callback in microtask                           | SSR-safe              |
| `nextFrame`            | function       | Scheduling          | Run after two animation frames, fallback to two timeouts | SSR-safe              |
| `timeSlice`            | async function | Scheduling          | Drive iterator/async iterator cooperatively              | SSR-safe              |
| `withBudget`           | async function | Scheduling          | Delegate iterable work to `timeSlice()`                  | SSR-safe              |
| `timeSliceFallback`    | async function | Scheduling fallback | Iterate work to completion without yielding              | SSR-safe              |
| `escapeHtml`           | function       | Safety              | Escape HTML-special characters                           | SSR-safe              |
| `escapeAttr`           | function       | Safety              | Attribute-value escaping via `escapeHtml()`              | SSR-safe              |
| `safeUrl`              | function       | Safety              | Allow-list URL schemes                                   | SSR-safe              |
| `noop`                 | function       | Utility             | Empty callable fallback                                  | SSR-safe              |
| `once`                 | function       | Utility             | Once/singleton/per-object memo wrapper                   | SSR-safe              |
| `assert`               | function       | Utility             | Throw `Error` when condition is falsy                    | SSR-safe              |
| `hasDoc`               | function       | DOM-lite            | Return import-time DOM availability                      | SSR-safe              |
| `qs`                   | function       | DOM-lite            | Safe `querySelector`                                     | SSR-safe              |
| `qsa`                  | function       | DOM-lite            | Safe `querySelectorAll` returning array                  | SSR-safe              |
| `on`                   | function       | DOM-lite            | Add event listener, return cleanup                       | SSR-safe              |
| `off`                  | function       | DOM-lite            | Remove event listener                                    | SSR-safe              |
| `delegate`             | function       | DOM-lite            | Capture/passive event delegation                         | SSR-safe              |
| `shallowMerge`         | function       | Objects             | Flat object merge                                        | SSR-safe              |
| `deepMergeShallowLeaf` | function       | Objects             | Depth-limited merge                                      | SSR-safe              |
| `stableStringify`      | function       | Objects             | Sorted-key JSON stringify with circular handling         | SSR-safe              |
| `memoWeak`             | function       | Cache               | Memoize by first object/primitive arg                    | SSR-safe              |
| `LRU`                  | function       | Cache               | Tiny Map-based LRU cache                                 | SSR-safe              |
| `Ring`                 | function       | Cache               | Fixed-size history buffer                                | SSR-safe              |
| `kebabToCamel`         | function       | Strings             | Convert kebab-case to camelCase                          | SSR-safe              |
| `camelToKebab`         | function       | Strings             | Convert camelCase to kebab-case                          | SSR-safe              |
| `trimNullish`          | function       | Strings             | Trim strings; fallback for nullish values                | SSR-safe              |
| `isPromise`            | function       | Type guard          | Detect thenables                                         | SSR-safe              |
| `isNode`               | function       | Type guard          | Detect DOM Node / node-shaped object                     | SSR-aware             |
| `isElement`            | function       | Type guard          | Detect DOM Element / element-shaped object               | SSR-aware             |
| `isSignal`             | function       | Type guard          | Heuristic signal detection                               | SSR-safe              |
| `sleep`                | function       | Timing              | Promise timeout with optional abort                      | SSR-safe with caveats |
| `wait`                 | const alias    | Timing              | Alias of `sleep`                                         | SSR-safe with caveats |
| `measure`              | async function | Timing              | Measure sync/async function duration                     | SSR-safe              |

---

# **3. Policy & Scheduler Reference**

## **3.1 `setHelpersPolicy(p = {})`**

```js
setHelpersPolicy(p = {}) => void
```

| Option    | Type                             |   Default | Behavior                                                  |
| --------- | -------------------------------- | --------: | --------------------------------------------------------- |
| `mode`    | `"microtask" \| "raf" \| "idle"` | unchanged | Updates shared yield mode if valid                        |
| `sliceMs` | `number`                         | unchanged | Updates shared slice budget if `> 0`; coerced with `\| 0` |

### Notes

* Invalid `mode` values are ignored.
* Invalid or non-positive `sliceMs` values are ignored.
* Policy is shared across the loaded module instance.

---

## **3.2 `getHelpersPolicy()`**

```js
getHelpersPolicy() => {
  mode: "microtask" | "raf" | "idle",
  sliceMs: number
}
```

Returns a new object copy of the current policy.

Default:

```js
{
  mode: "microtask",
  sliceMs: 7
}
```

---

## **3.3 `now()`**

```js
now() => number
```

Uses:

1. `performance.now()` when available
2. `Date.now()` fallback

---

## **3.4 `microtask(cb)`**

```js
microtask(cb) => void
```

Schedules `cb` using:

1. `queueMicrotask(cb)`
2. Promise fallback

Use for tiny follow-up work.

---

## **3.5 `raf(cb)`**

```js
raf(cb) => number
```

Uses:

1. `requestAnimationFrame(cb)` when available
2. `setTimeout(() => cb(now()), 0)` fallback

Use for frame-aligned UI work.

---

## **3.6 `idle(cb, opts = {})`**

```js
idle(cb, opts = {}) => number
```

| Option    | Type     | Default | Notes                           |   |     |
| --------- | -------- | ------: | ------------------------------- | - | --- |
| `timeout` | `number` |    `50` | Computed as `(opts.timeout | 0) |   | 50` |

Fallback callback payload:

```js
{
  didTimeout: true,
  timeRemaining: () => 0
}
```

> Warning
> `{ timeout: 0 }` becomes `50`, not `0`.

---

## **3.7 `nextFrame(cb)`**

```js
nextFrame(cb) => number
```

Uses:

```js
requestAnimationFrame(() => requestAnimationFrame(cb))
```

Fallback:

```js
setTimeout(() => setTimeout(cb, 0), 0)
```

Use when you want an “after layout/paint opportunity” boundary.

---

## **3.8 `timeSlice(work, opts = {})`**

```js
timeSlice(work, opts = {}) => Promise<any>
```

| Option    | Type                             |          Default | Notes                         |
| --------- | -------------------------------- | ---------------: | ----------------------------- |
| `sliceMs` | `number`                         | policy `sliceMs` | Time budget per slice         |
| `mode`    | `"microtask" \| "raf" \| "idle"` |    policy `mode` | Yield strategy between slices |

Accepted `work`:

* generator
* async generator
* iterator
* async iterator
* iterable
* async iterable
* array
* function returning one of the above
* function returning a single non-null value

Important behavior:

```js
// timeSlice drives .next()
const r = await next();
if (r.done) return r.value;
```

It does **not** execute yielded values.

Correct pattern:

```js
import { timeSlice } from "./helpers.js";

function* work(items) {
  for (const item of items) {
    item.done = true;
    yield;
  }

  return items.length;
}

const count = await timeSlice(work(items), {
  mode: "raf",
  sliceMs: 7,
});
```

---

## **3.9 `withBudget(fn, opts = {})`**

```js
withBudget(fn, opts = {}) => Promise<any>
```

Behavior:

1. Calls `fn()`
2. If the result is iterable/async iterable/array, delegates to `timeSlice()`
3. Otherwise returns the result directly

> Warning
> `withBudget()` does not automatically split heavy synchronous functions.

---

## **3.10 `timeSliceFallback(work)`**

```js
timeSliceFallback(work) => Promise<void>
```

Runs iterator work to completion with no real yielding.

Use only as a fallback runner.

---

# **4. Safety Reference**

## **4.1 `escapeHtml(str)`**

```js
escapeHtml(str) => string
```

Escapes:

| Character | Output   |
| --------- | -------- |
| `&`       | `&amp;`  |
| `<`       | `&lt;`   |
| `>`       | `&gt;`   |
| `"`       | `&quot;` |
| `'`       | `&#39;`  |

Nullish values become `""`.

Example:

```js
import { escapeHtml } from "./helpers.js";

const html = `<p>${escapeHtml(userInput)}</p>`;
```

---

## **4.2 `escapeAttr(str)`**

```js
escapeAttr(str) => string
```

Equivalent to:

```js
escapeHtml(str)
```

Use for plain attribute values in string-built HTML.

---

## **4.3 `safeUrl(url, fallback = "about:blank")`**

```js
safeUrl(url, fallback = "about:blank") => string
```

Allowed schemes:

* no scheme / `"relative"`
* `http`
* `https`
* `mailto`
* `tel`
* `ws`
* `wss`

Rejected schemes return `fallback`.

Examples:

```js
safeUrl("https://example.com");     // allowed
safeUrl("/dashboard");              // allowed
safeUrl("javascript:alert(1)");     // "about:blank"
safeUrl("data:text/html,<b>x</b>"); // "about:blank"
```

> Warning
> `safeUrl()` is not a full URL sanitizer. It is a scheme allow-list.

---

# **5. Core Utility Reference**

## **5.1 `noop()`**

```js
noop() => undefined
```

Empty function.

Use as a cleanup or callback fallback.

---

## **5.2 `once(fn)`**

```js
once(fn) => wrapped
```

Behavior by call shape:

| Call shape                    | Cache behavior                             |
| ----------------------------- | ------------------------------------------ |
| `wrapped()`                   | Run once globally                          |
| `wrapped(object, ...rest)`    | Cache per object identity using `WeakMap`  |
| `wrapped(primitive, ...rest)` | Run once globally for first primitive call |

Example:

```js
import { once } from "./helpers.js";

const init = once(() => ({ ready: true }));

init(); // computes
init(); // cached
```

Per-object example:

```js
const initEl = once((el) => {
  el.dataset.ready = "1";
  return el;
});

initEl(button);
initEl(button); // cached for same button
```

---

## **5.3 `assert(cond, msg = "Assertion failed")`**

```js
assert(cond, msg = "Assertion failed") => void
```

Throws:

```js
new Error(msg)
```

when `cond` is falsy.

Example:

```js
import { assert } from "./helpers.js";

assert(root, "Root element is required");
```

---

# **6. DOM-lite Reference**

## **6.1 `hasDoc()`**

```js
hasDoc() => boolean
```

Returns whether `document` existed at module import time.

> Warning
> This is a snapshot. Installing JSDOM after importing does not update it.

---

## **6.2 `qs(root, sel)`**

```js
qs(root, sel) => Element | null
```

Returns:

* `null` if no DOM/root/querySelector
* otherwise `root.querySelector(sel)`

Invalid selector errors propagate from the native DOM API.

---

## **6.3 `qsa(root, sel)`**

```js
qsa(root, sel) => Element[]
```

Returns:

* `[]` if no DOM/root/querySelectorAll
* otherwise a real array from `root.querySelectorAll(sel)`

---

## **6.4 `on(el, type, fn, opts)`**

```js
on(el, type, fn, opts) => () => void
```

Adds an event listener and returns cleanup.

If no DOM or invalid element:

```js
() => {}
```

Example:

```js
import { on } from "./helpers.js";

const stop = on(window, "resize", () => {
  console.log("resize");
});

stop();
```

---

## **6.5 `off(el, type, fn, opts)`**

```js
off(el, type, fn, opts) => void
```

Removes an event listener if possible.

Removal is wrapped in `try/catch`.

---

## **6.6 `delegate(root, type, selector, handler, opts)`**

```js
delegate(root, type, selector, handler, opts) => () => void
```

Default attach options:

```js
{
  capture: true,
  passive: true
}
```

Handler call shape:

```js
handler.call(matchedNode, event, matchedNode)
```

Important notes:

* Matches descendants, not the root itself.
* Stops after the first matching ancestor.
* Override `{ passive: false }` when calling `preventDefault()`.

Example:

```js
import { delegate } from "./helpers.js";

const stop = delegate(
  document,
  "click",
  "a[data-spa]",
  (e, a) => {
    e.preventDefault();
    console.log(a.href);
  },
  { passive: false }
);
```

---

# **7. Object & Collection Reference**

## **7.1 `shallowMerge(a, b)`**

```js
shallowMerge(a, b) => object
```

Equivalent to:

```js
Object.assign({}, a || {}, b || {})
```

Nested objects are replaced, not merged.

---

## **7.2 `deepMergeShallowLeaf(a, b, depth = 1)`**

```js
deepMergeShallowLeaf(a, b, depth = 1) => any
```

Rules:

* If `depth <= 0`, returns `b`
* If either side is null/non-object, returns `b`
* Arrays from `b` are copied
* Objects merge recursively while depth remains
* Leaves beyond depth are overwritten

Example:

```js
import { deepMergeShallowLeaf } from "./helpers.js";

const a = { meta: { title: "A", theme: "dark" } };
const b = { meta: { title: "B" } };

deepMergeShallowLeaf(a, b, 2);
// { meta: { title: "B", theme: "dark" } }
```

---

## **7.3 `stableStringify(x, limit?)`**

```js
stableStringify(x, limit) => string
```

Features:

* sorted object keys
* circular references become `"[Circular]"`
* arrays preserve order
* optional truncation with `…`

Example:

```js
import { stableStringify } from "./helpers.js";

const obj = { b: 2, a: 1 };
console.log(stableStringify(obj));
// {"a":1,"b":2}
```

> Warning
> If `limit` truncates output, the result may not be valid JSON.

---

## **7.4 `memoWeak(fn)`**

```js
memoWeak(fn) => memoized
```

Cache behavior:

| First argument | Cache                         |
| -------------- | ----------------------------- |
| object         | `WeakMap`, by object identity |
| primitive      | `Map`, key is `String(first)` |

Rest arguments are not part of the key.

Example:

```js
import { memoWeak } from "./helpers.js";

const readRect = memoWeak((el) => el.getBoundingClientRect());

readRect(node);
readRect(node); // cached
```

> Warning
> Primitive collisions are possible: `1` and `"1"` share the same key.

---

## **7.5 `LRU(cap = 256)`**

```js
LRU(cap = 256) => {
  get(k),
  set(k, v),
  has(k),
  delete(k),
  clear(),
  size(),
  keys()
}
```

Map-based least-recently-used cache.

Example:

```js
import { LRU } from "./helpers.js";

const cache = LRU(2);

cache.set("a", 1);
cache.set("b", 2);
cache.get("a");
cache.set("c", 3);

cache.has("b"); // false
```

---

## **7.6 `Ring(cap = 32)`**

```js
Ring(cap = 32) => {
  push(v),
  toArray(),
  clear(),
  size(),
  capacity()
}
```

Fixed-size ring buffer.

Example:

```js
import { Ring } from "./helpers.js";

const history = Ring(3);

history.push("A");
history.push("B");
history.push("C");
history.push("D");

history.toArray(); // ["B", "C", "D"]
```

---

# **8. String Reference**

## **8.1 `kebabToCamel(s)`**

```js
kebabToCamel(s) => string
```

Transforms `-a` through `-z` into uppercase letters.

```js
kebabToCamel("data-user-id");
// "dataUserId"
```

Does not transform dash-digit or dash-uppercase sequences.

---

## **8.2 `camelToKebab(s)`**

```js
camelToKebab(s) => string
```

Inserts dashes between:

```txt
[a-z0-9][A-Z]
```

Then lowercases.

```js
camelToKebab("backgroundColor");
// "background-color"
```

Acronym handling is intentionally simple.

---

## **8.3 `trimNullish(x, fallback = "")`**

```js
trimNullish(x, fallback = "") => any
```

Behavior:

* `null` / `undefined` → `fallback`
* string → `x.trim()`
* other values → unchanged

---

# **9. Type Guard Reference**

## **9.1 `isPromise(x)`**

```js
isPromise(x) => boolean
```

Returns true for truthy values with a `.then` function.

This detects thenables, not only native Promises.

---

## **9.2 `isNode(x)`**

```js
isNode(x) => boolean
```

Browser path:

```js
x instanceof Node
```

SSR/no-DOM path:

```js
x && typeof x === "object" && "nodeType" in x
```

---

## **9.3 `isElement(x)`**

```js
isElement(x) => boolean
```

Browser path:

```js
x instanceof Element
```

SSR/no-DOM path:

```js
x && typeof x === "object" && x.nodeType === 1
```

---

## **9.4 `isSignal(x)`**

```js
isSignal(x) => boolean
```

Returns true when:

```js
typeof x === "function" && typeof x.set === "function"
```

or:

```js
x &&
typeof x === "object" &&
typeof x.get === "function" &&
typeof x.set === "function"
```

This is heuristic “signal-shaped” detection.

---

# **10. Timing Reference**

## **10.1 `sleep(ms, signal?)`**

```js
sleep(ms, signal?) => Promise<void>
```

Behavior:

* waits `ms | 0` milliseconds
* if `signal.addEventListener` exists:

  * listens once for `"abort"`
  * clears timeout
  * rejects with `DOMException("Aborted", "AbortError")`

Gotchas:

* Does not check `signal.aborted` before registering.
* Abort rejection assumes `DOMException` exists.

---

## **10.2 `wait`**

```js
wait === sleep
```

Back-compat alias.

---

## **10.3 `measure(name, fn)`**

```js
measure(name, fn) => Promise<{
  name: string,
  durationMs: number,
  result: any
}>
```

Behavior:

1. records `now()`
2. runs `fn()`
3. awaits if result is promise-like
4. returns measurement object

Example:

```js
import { measure, sleep } from "./helpers.js";

const m = await measure("demo", async () => {
  await sleep(25);
  return "ok";
});

console.log(m.result); // "ok"
```

---

# **11. Import Patterns**

## **11.1 Named imports**

Recommended for most app and module code:

```js
import {
  timeSlice,
  safeUrl,
  escapeHtml,
  on,
} from "./helpers.js";
```

Benefits:

* clearer dependencies
* easier review
* better tree-shaking potential

---

## **11.2 Namespace/default import**

Useful for integration layers:

```js
import helpers from "./helpers.js";

helpers.timeSlice;
helpers.safeUrl;
helpers.delegate;
```

---

## **11.3 Controlled global bridge**

The module does not attach itself globally, but you can:

```js
import helpers from "./helpers.js";

globalThis.RawNodeHelpers = helpers;
```

Use this only when you intentionally need a script/global bridge.

---

# **12. One-Page Production Checklist**

## **12.1 Scheduling**

* [ ] Large work is represented as a generator or async generator.
* [ ] Generator yields frequently enough.
* [ ] UI-visible work uses `mode: "raf"` where possible.
* [ ] Background work uses `mode: "idle"` only when best-effort behavior is acceptable.
* [ ] `withBudget()` is not used around heavy synchronous functions that return plain values.

---

## **12.2 DOM**

* [ ] DOM code uses `hasDoc()` or DOM-lite helpers when SSR may run it.
* [ ] `on()` and `delegate()` cleanup functions are stored and called.
* [ ] `delegate()` uses `{ passive: false }` when `preventDefault()` is needed.
* [ ] Tests install DOM shims before importing `helpers.js`.

---

## **12.3 Security**

* [ ] Untrusted text in HTML strings uses `escapeHtml()`.
* [ ] Untrusted attribute values use `escapeAttr()`.
* [ ] Untrusted URLs use `safeUrl()` at minimum.
* [ ] Same-origin or stricter URL policies wrap `safeUrl()` with `URL` parsing.
* [ ] `stableStringify()` logs are redacted when sensitive data is possible.

---

## **12.4 Caching**

* [ ] `memoWeak()` is used mainly for object identity keys.
* [ ] Primitive-key caches use `LRU()` or explicit `Map` logic.
* [ ] `LRU()` and `Ring()` capacities are intentionally bounded.
* [ ] Caches containing sensitive data are cleared at session boundaries.

---

# **13. Final Sharp Edges Table**

| Sharp edge                                        | Why it happens                           | Safe pattern                 |
| ------------------------------------------------- | ---------------------------------------- | ---------------------------- |
| `timeSlice([fn])` does not call `fn`              | Iterator values are ignored              | Wrap calls in a generator    |
| `withBudget(() => heavy())` blocks                | Heavy work runs before return            | Return a generator           |
| `safeUrl("")` returns `""`                        | Empty has no scheme, treated as relative | Wrap to enforce non-empty    |
| `delegate()` cannot prevent default by default    | `passive: true`                          | Pass `{ passive: false }`    |
| `delegate()` does not match root                  | Loop stops at root                       | Use `on()` for root itself   |
| `memoWeak(1)` and `memoWeak("1")` collide         | Primitive key is `String(first)`         | Use object keys or `LRU()`   |
| `once(fn)(2)` and `once(fn)(9)` return same value | Primitive mode is global once            | Use `memoWeak()` or `Map`    |
| `hasDoc()` remains false after JSDOM setup        | Import-time snapshot                     | Install DOM before import    |
| `sleep()` does not reject already-aborted signals | It only listens for future abort event   | Check `signal.aborted` first |
| `stableStringify(x, limit)` may not be parseable  | Truncation cuts JSON                     | Use only for logs            |

---

# **14. Final Summary**

`helpers.js` is RawNode Reactive’s shared utility foundation.

It keeps the framework’s lower layers:

* **responsive** through cooperative scheduling
* **safe** through escaping and URL allow-listing
* **SSR-friendly** through guarded DOM helpers
* **predictable** through stable serialization and tiny caches
* **clean** through disposer-returning event helpers
* **portable** through zero dependencies and browser-native primitives

The most important integration rule is simple:

> Use `helpers.js` as a sharp, minimal toolbox—not as a hidden framework.

It does not overreach. It gives you predictable primitives and expects higher-level systems to compose them responsibly.

---

Reply: **“Begin Chapter 19”** to continue.

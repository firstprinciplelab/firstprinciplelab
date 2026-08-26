# **RawNode Reactive — `resources/assets/js/reactive/libs/helpers.js` Documentation**

## **CHAPTER 8 — Strings, Type Guards, and Timing Utilities**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter covers the “small but everywhere” primitives in `helpers.js` that quietly keep larger systems predictable:

* **String casing helpers** for attribute/property naming and directive plumbing

  * `kebabToCamel()`, `camelToKebab()`, `trimNullish()`
* **Type guards** used across DOM + reactivity integration

  * `isPromise()`, `isNode()`, `isElement()`, `isSignal()`
* **Timing helpers** for cooperative async workflows and profiling

  * `sleep()` / `wait`, `measure()`

These functions are intentionally:

* **Zero-dependency**
* **SSR-safe where possible** (notably the Node/Element detection has fallback heuristics)
* **Deterministic** (no hidden global state)



---

# **2. Strings & Casing Helpers**

## **2.1 API Overview**

| Export         | Type     | Purpose                                | Stable?     |
| -------------- | -------- | -------------------------------------- | ----------- |
| `kebabToCamel` | function | Convert `kebab-case` → `camelCase`     | ✅ Confirmed |
| `camelToKebab` | function | Convert `camelCase` → `kebab-case`     | ✅ Confirmed |
| `trimNullish`  | function | Normalize nullish values; trim strings | ✅ Confirmed |



---

## **2.2 `kebabToCamel(s)`**

### **Signature**

```js
kebabToCamel(s) => string
```

### **Behavior (exact)**

* Coerces input via `String(s || "")`
* Replaces occurrences matching: `-([a-z])`

  * Removes the dash
  * Uppercases the following lowercase letter

This means it only “camelizes” **dashes that precede a lowercase a–z**.

### **Examples**

#### Example A — Common DOM mapping (data-attrs, CSS vars, etc.)

```js
import { kebabToCamel } from "./helpers.js";

console.log(kebabToCamel("data-id"));        // "dataId"
console.log(kebabToCamel("aria-label"));     // "ariaLabel"
console.log(kebabToCamel("background-color"));// "backgroundColor"
```

#### Example B — Gotchas (only `-a`..`-z` are transformed)

```js
import { kebabToCamel } from "./helpers.js";

console.log(kebabToCamel("item-1"));    // "item-1"  (dash before digit is NOT removed)
console.log(kebabToCamel("foo-Bar"));   // "foo-Bar" (dash before uppercase is NOT removed)
console.log(kebabToCamel(null));        // ""
```

### **Performance**

* O(n) over the string length



---

## **2.3 `camelToKebab(s)`**

### **Signature**

```js
camelToKebab(s) => string
```

### **Behavior (exact)**

* Coerces input via `String(s || "")`
* Inserts `-` between a lowercase letter or digit and a following uppercase letter using:

  * `/([a-z0-9])([A-Z])/g` → `"$1-$2"`
* Lowercases the entire result

### **Examples**

#### Example A — DOM property → CSS/attr style

```js
import { camelToKebab } from "./helpers.js";

console.log(camelToKebab("backgroundColor")); // "background-color"
console.log(camelToKebab("ariaLabel"));       // "aria-label"
console.log(camelToKebab("x1Value"));         // "x1-value"
```

#### Example B — Gotchas (uppercase runs are not “word-split”)

```js
import { camelToKebab } from "./helpers.js";

// Only inserts a dash where the left side is [a-z0-9] and the right is [A-Z].
console.log(camelToKebab("URLValue")); // "urlvalue" (no dash before "V")
console.log(camelToKebab("fooBAR"));   // "foo-bar"  (dash inserted only at "oB", then lowercased)
```

> Note
> If you need advanced handling of acronyms (e.g. `URLValue → url-value`), you’ll want a more sophisticated transformer. `camelToKebab()` is deliberately tiny.

### **Performance**

* O(n) over the string length



---

## **2.4 `trimNullish(x, fallback = "")`**

### **Signature**

```js
trimNullish(x, fallback = "") => any
```

### **Behavior (exact)**

* If `x == null` (null or undefined) → returns `fallback`
* Else if `x` is a string → returns `x.trim()`
* Else → returns `x` unchanged

This is a practical “normalize then trim” helper used for option parsing and attribute-like inputs.

### **Examples**

#### Example A — Normalize optional string inputs

```js
import { trimNullish } from "./helpers.js";

console.log(trimNullish("  hello  "));     // "hello"
console.log(trimNullish(undefined, "x"));  // "x"
console.log(trimNullish(null));           // ""
```

#### Example B — Non-strings pass through unchanged

```js
import { trimNullish } from "./helpers.js";

console.log(trimNullish(123));            // 123
console.log(trimNullish({ a: 1 }));       // { a: 1 }
```

> Tip
> This is intentionally *not* `String(x).trim()` — it preserves non-string values instead of coercing them.



---

# **3. Type Guards (Promises, DOM, Signals)**

## **3.1 API Overview**

| Export      | Type     | Purpose                                            | Stable?     |
| ----------- | -------- | -------------------------------------------------- | ----------- |
| `isPromise` | function | Detect thenables (`.then`)                         | ✅ Confirmed |
| `isNode`    | function | Detect DOM Nodes (SSR fallback heuristic)          | ✅ Confirmed |
| `isElement` | function | Detect DOM Elements (SSR fallback heuristic)       | ✅ Confirmed |
| `isSignal`  | function | Heuristic signal detection (`.set` or `{get,set}`) | ✅ Confirmed |



---

## **3.2 `isPromise(x)`**

### **Signature**

```js
isPromise(x) => boolean
```

### **Behavior (exact)**

Returns true when:

* `x` is truthy
* and `typeof x.then === "function"`

This is a classic “thenable” check (not strictly a native `Promise` check).

### **Examples**

#### Example A — Works for real Promises

```js
import { isPromise } from "./helpers.js";

console.log(isPromise(Promise.resolve(1))); // true
```

#### Example B — Also true for thenables

```js
import { isPromise } from "./helpers.js";

const thenable = { then(res) { res("ok"); } };
console.log(isPromise(thenable)); // true
```

> Warning
> `isPromise()` does not validate behavior (it doesn’t check `catch`, `finally`, or proper spec compliance). It’s designed for “should I await this?” heuristics.



---

## **3.3 `isNode(x)`**

### **Signature**

```js
isNode(x) => boolean
```

### **Behavior (exact)**

* If DOM is available (`HAS_DOC` true):

  * `return x instanceof Node`
* Otherwise (SSR/no DOM):

  * returns true if `x` is an object and `"nodeType" in x`

### **Examples**

#### Example A — Browser DOM nodes

```js
import { isNode } from "./helpers.js";

console.log(isNode(document.body)); // true
console.log(isNode({}));            // false (in browser path)
```

#### Example B — SSR fallback heuristic

```js
import { isNode } from "./helpers.js";

// In SSR/no DOM, this returns true because it has `nodeType`.
console.log(isNode({ nodeType: 1 })); // true (heuristic)
```

> Warning
> In SSR mode, this is intentionally a **loose heuristic**. Any object with `nodeType` will pass. Use it for compatibility logic, not strict security boundaries.



---

## **3.4 `isElement(x)`**

### **Signature**

```js
isElement(x) => boolean
```

### **Behavior (exact)**

* If DOM is available:

  * `return x instanceof Element`
* Otherwise:

  * returns true if `x` is an object and `x.nodeType === 1`

### **Examples**

#### Example A — Browser elements

```js
import { isElement } from "./helpers.js";

console.log(isElement(document.body)); // true
console.log(isElement(window));        // false
```

#### Example B — SSR fallback heuristic

```js
import { isElement } from "./helpers.js";

console.log(isElement({ nodeType: 1 })); // true (heuristic)
console.log(isElement({ nodeType: 3 })); // false (text nodes)
```



---

## **3.5 `isSignal(x)`**

### **Signature**

```js
isSignal(x) => boolean
```

### **Behavior (exact)**

Returns true if either condition matches:

1. `x` is a function **and** `x.set` is a function
   *(this matches RawNode-style callable signals)*

2. `x` is an object with `get` and `set` functions
   *(this matches a “ref-like” signal object pattern)*

### **Examples**

#### Example A — Callable signal style

```js
import { isSignal } from "./helpers.js";

function fakeSignal() {}
fakeSignal.set = () => {};

console.log(isSignal(fakeSignal)); // true
```

#### Example B — Ref-like `{ get, set }` style

```js
import { isSignal } from "./helpers.js";

const ref = {
  get() { return 1; },
  set(v) { console.log("set", v); }
};

console.log(isSignal(ref)); // true
```

#### Example C — False positives are possible (by design)

```js
import { isSignal } from "./helpers.js";

// Any function with a `.set` function passes, even if it isn't a real signal.
const notARealSignal = () => "hi";
notARealSignal.set = () => {};

console.log(isSignal(notARealSignal)); // true (heuristic)
```

> Note
> This is explicitly documented in-code as a heuristic. Treat it as “signal-shaped?” rather than “guaranteed RawNode signal.”



---

# **4. Timing Utilities (`sleep` / `wait`, `measure`)**

## **4.1 API Overview**

| Export    | Type           | Purpose                                                                  | Stable?     |
| --------- | -------------- | ------------------------------------------------------------------------ | ----------- |
| `sleep`   | function       | Promise-based delay with optional AbortSignal                            | ✅ Confirmed |
| `wait`    | const alias    | Back-compat alias for `sleep`                                            | ✅ Confirmed |
| `measure` | async function | Measure sync/async function duration; returns `{name,durationMs,result}` | ✅ Confirmed |



---

## **4.2 `sleep(ms, signal?)`**

### **Signature**

```js
sleep(ms, signal?) => Promise<void>
```

### **Parameters**

| Parameter | Type               | Required | Default | Meaning                                        |
| --------- | ------------------ | :------: | ------- | ---------------------------------------------- |
| `ms`      | `number`           |    yes   | —       | Delay in milliseconds (coerced with `ms \| 0`) |
| `signal`  | `AbortSignal`-like |    no    | —       | Optional signal; if aborted, sleep rejects     |

### **Behavior (exact)**

* Creates a Promise
* Schedules `setTimeout(res, ms | 0)`
* If `signal` has `addEventListener`, it registers a one-time `"abort"` handler:

  * clears the timeout
  * rejects with `new DOMException("Aborted", "AbortError")`

### **Examples**

#### Example A — Basic delay

```js
import { sleep } from "./helpers.js";

await sleep(50);
console.log("50ms later");
```

#### Example B — Abortable sleep (browser)

```js
import { sleep } from "./helpers.js";

const ac = new AbortController();

sleep(10_000, ac.signal).catch((e) => {
  console.log(e.name); // "AbortError" (in environments with DOMException)
});

// cancel after 25ms
setTimeout(() => ac.abort(), 25);
```

### **Edge cases & gotchas**

* **`ms` is integer-coerced** with `| 0`.

  * `sleep(12.9)` behaves like `sleep(12)`
  * `sleep(NaN)` becomes `sleep(0)`
* **If the signal is already aborted**, `sleep()` does not check `signal.aborted` up front.
  It relies on the abort event firing after listener registration.
* **`DOMException` must exist** for the abort rejection to behave as intended.
  In environments where `DOMException` is not defined, aborting can throw inside the event handler (and the Promise may not reject as expected).

> Tip
> If you need “abort immediately if already aborted,” do this:

```js
import { sleep } from "./helpers.js";

async function sleepStrict(ms, signal) {
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
  return sleep(ms, signal);
}
```



---

## **4.3 `wait` (back-compat alias)**

### **Definition**

`wait` is exported as:

```js
export const wait = sleep;
```

Meaning `wait` and `sleep` are the **same function reference**.

### **Example**

```js
import { wait } from "./helpers.js";

await wait(10);
console.log("done");
```



---

## **4.4 `measure(name, fn)`**

### **Signature**

```js
measure(name, fn) => Promise<{ name: string, durationMs: number, result: any }>
```

### **Parameters**

| Parameter | Type       | Required | Meaning                                                   |   |      |
| --------- | ---------- | :------: | --------------------------------------------------------- | - | ---- |
| `name`    | `any`      |    no    | Label for the measurement; coerced via `String(name       |   | "")` |
| `fn`      | `Function` |    no    | Function to run; may return a value or a Promise/thenable |   |      |

### **Behavior (exact)**

1. Captures start time via `now()`
2. Runs `fn()` (if provided)
3. If result is promise-like (`isPromise(out)`), it awaits it
4. Returns:

```js
{ name: String(name || ""), durationMs: now() - t0, result: resolvedValue }
```

### **Errors / throws**

* If `fn()` throws, `measure()` rejects.
* If `fn()` returns a promise that rejects, `measure()` rejects.
* There is no internal try/catch; errors propagate (this is good for profiling failures).

### **Examples**

#### Example A — Measure sync work

```js
import { measure } from "./helpers.js";

const m = await measure("sum", () => {
  let s = 0;
  for (let i = 0; i < 100_000; i++) s += i;
  return s;
});

console.log(m.name);        // "sum"
console.log(m.durationMs);  // time in ms
console.log(m.result);      // computed sum
```

#### Example B — Measure async work

```js
import { measure, sleep } from "./helpers.js";

const m = await measure("network-ish", async () => {
  await sleep(25);
  return { ok: true };
});

console.log(m); // { name: "network-ish", durationMs: ~25, result: { ok: true } }
```

> Tip
> Because `measure()` uses `isPromise()`, it will also await “thenables” — not just native Promises.



---

# **5. Troubleshooting Matrix (Chapter-Specific)**

| Symptom                                                      | Likely Cause                                                   | Fix                                                                               |
| ------------------------------------------------------------ | -------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `safeUrl()` lets `""` through                                | Scheme-less strings are treated as `"relative"`                | Wrap `safeUrl()` to enforce non-empty (see Chapter 5)                             |
| `camelToKebab("URLValue")` returns `"urlvalue"`              | Acronym runs aren’t split by the simple regex                  | Use a custom transformer if you need acronym splitting                            |
| `sleep(ms, signal)` never rejects on abort in some SSR tests | `DOMException` missing or abort fired before listener attached | Ensure `DOMException` exists, and check `signal.aborted` before calling           |
| `isNode({nodeType: 1})` returns true in SSR                  | SSR path is heuristic                                          | Treat as “node-shaped” only; validate structure if needed                         |
| `isPromise()` returns true for non-Promise objects           | It’s a thenable check                                          | If you need strict `Promise` detection, use `x instanceof Promise` (with caveats) |



---

# **6. Summary**

You now have the complete “small primitives” layer from `helpers.js`:

* **Strings**

  * `kebabToCamel()` and `camelToKebab()` are simple, predictable casing transforms
  * `trimNullish()` is a pragmatic nullish normalizer + string trimmer
* **Type guards**

  * `isPromise()` detects thenables
  * `isNode()` / `isElement()` are DOM-aware with SSR heuristics
  * `isSignal()` is intentionally heuristic: “signal-shaped” detection
* **Timing**

  * `sleep()` / `wait` for delay flows (optionally abortable)
  * `measure()` for lightweight profiling (sync or async)

---

Reply: **“Begin Chapter 9”** to continue.


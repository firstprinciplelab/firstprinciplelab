# **RawNode Reactive — `resources/assets/js/reactive/libs/helpers.js` Documentation**

## **CHAPTER 19 — Testing, Verification, and Maintenance Guide**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter explains how to **test, verify, and maintain integrations** that depend on `helpers.js`.

Because `helpers.js` is a foundational module, bugs here can ripple into:

* DOM utilities
* directive systems
* bindings
* routers
* rendering pipelines
* hydration flows
* debug tooling
* cache layers

The module is small, but it has several behaviors that deserve explicit tests:

* import-time environment snapshots
* scheduler fallbacks
* generator-driven time slicing
* safe string escaping
* URL scheme allow-listing
* event cleanup
* memoization semantics
* bounded cache behavior
* abortable delays

This chapter focuses on **practical tests you can copy into your own suite**.

---

# **2. Testing Philosophy**

`helpers.js` should be tested as a collection of **small deterministic contracts**.

The best tests are:

* **behavior-focused**, not implementation-focused
* **environment-aware**, especially for DOM and scheduler tests
* **explicit about edge cases**
* **safe to run in both browser and SSR-like environments**

The goal is not to prove every browser API works. The goal is to prove that `helpers.js`:

1. calls browser APIs when available,
2. falls back safely when unavailable,
3. returns predictable values,
4. does not invent side effects,
5. preserves its documented sharp edges.

---

# **3. Minimal Test Harness**

If you do not want a test framework, you can create a tiny harness using the module’s own `assert()` helper.

```js
import {
  assert,
  escapeHtml,
  safeUrl,
  shallowMerge,
} from "./helpers.js";

function test(name, fn) {
  try {
    const result = fn();

    if (result && typeof result.then === "function") {
      return result
        .then(() => console.log(`✓ ${name}`))
        .catch((err) => {
          console.error(`✗ ${name}`);
          console.error(err);
        });
    }

    console.log(`✓ ${name}`);
  } catch (err) {
    console.error(`✗ ${name}`);
    console.error(err);
  }
}

test("escapeHtml escapes HTML specials", () => {
  assert(
    escapeHtml(`<b>"x"</b> & 'y'`) ===
      "&lt;b&gt;&quot;x&quot;&lt;/b&gt; &amp; &#39;y&#39;"
  );
});

test("safeUrl blocks javascript scheme", () => {
  assert(safeUrl("javascript:alert(1)") === "about:blank");
});

test("shallowMerge overwrites right-hand keys", () => {
  const out = shallowMerge({ a: 1, b: 2 }, { b: 9 });
  assert(out.a === 1);
  assert(out.b === 9);
});
```

> Tip
> In production code, use your normal test runner. This tiny harness is useful for smoke tests, examples, and debugging isolated behavior.

---

# **4. Testing Scheduling APIs**

Scheduling tests should avoid relying on exact timing. Instead, verify:

* callback eventually runs
* fallback values have the expected shape
* `timeSlice()` resolves final generator return values
* yielded values are not executed automatically

---

## **4.1 Test `microtask()`**

```js
import { microtask, assert } from "./helpers.js";

await new Promise((resolve) => {
  let ran = false;

  microtask(() => {
    ran = true;
  });

  microtask(() => {
    assert(ran === true, "first microtask should have run");
    resolve();
  });
});
```

### What this verifies

* `microtask()` schedules callbacks asynchronously.
* Multiple scheduled microtasks can observe prior microtask effects.

---

## **4.2 Test `raf()` without assuming exact timestamps**

```js
import { raf, assert } from "./helpers.js";

await new Promise((resolve) => {
  raf((ts) => {
    assert(typeof ts === "number", "raf callback should receive a timestamp-like number");
    resolve();
  });
});
```

### What this verifies

* `raf()` eventually calls the callback.
* The fallback path still passes `now()` as a timestamp-like value.

---

## **4.3 Test `idle()` fallback-compatible payload**

```js
import { idle, assert } from "./helpers.js";

await new Promise((resolve) => {
  idle((deadline) => {
    assert(typeof deadline.didTimeout === "boolean");
    assert(typeof deadline.timeRemaining === "function");
    assert(typeof deadline.timeRemaining() === "number");
    resolve();
  });
});
```

### What this verifies

* Whether native `requestIdleCallback` exists or not, the callback receives a deadline-like object.

---

## **4.4 Test `nextFrame()`**

```js
import { nextFrame, assert } from "./helpers.js";

let order = [];

order.push("before");

await new Promise((resolve) => {
  nextFrame(() => {
    order.push("nextFrame");
    resolve();
  });

  order.push("after");
});

assert(order.join(",") === "before,after,nextFrame");
```

### What this verifies

* `nextFrame()` runs asynchronously after the current call stack.

---

# **5. Testing `timeSlice()` Correctly**

`timeSlice()` is the most important scheduling API to test because it is easy to misunderstand.

---

## **5.1 Test final return value**

```js
import { timeSlice, assert } from "./helpers.js";

function* work() {
  yield;
  yield;
  return "done";
}

const result = await timeSlice(work(), {
  mode: "microtask",
  sliceMs: 1,
});

assert(result === "done");
```

### What this verifies

* `timeSlice()` returns the generator’s final `return` value.

---

## **5.2 Test side effects happen inside the generator**

```js
import { timeSlice, assert } from "./helpers.js";

let count = 0;

function* work() {
  count++;
  yield;

  count++;
  yield;

  count++;
  return count;
}

const result = await timeSlice(work());

assert(count === 3);
assert(result === 3);
```

### What this verifies

* Work happens when `.next()` advances the generator.
* `yield` creates checkpoints, not separate executable tasks.

---

## **5.3 Test arrays are iterated but not executed**

```js
import { timeSlice, assert } from "./helpers.js";

let ran = false;

await timeSlice([
  () => {
    ran = true;
  },
]);

assert(ran === false, "timeSlice does not execute array values");
```

### What this verifies

This preserves one of the module’s most important sharp edges:

> `timeSlice()` advances iterators. It does not call yielded values or array entries.

---

## **5.4 Test executable thunk queue wrapper**

If your integration wants queue semantics, test your wrapper—not `timeSlice()`.

```js
import { timeSlice, assert } from "./helpers.js";

function runThunksInSlices(thunks, opts) {
  function* work() {
    for (const fn of thunks) {
      fn();
      yield;
    }
  }

  return timeSlice(work(), opts);
}

let out = [];

await runThunksInSlices([
  () => out.push("A"),
  () => out.push("B"),
  () => out.push("C"),
]);

assert(out.join("") === "ABC");
```

---

# **6. Testing Policy Configuration**

Policy tests should verify:

* defaults
* partial updates
* invalid values ignored
* `sliceMs` coercion

---

## **6.1 Test policy updates**

```js
import {
  setHelpersPolicy,
  getHelpersPolicy,
  assert,
} from "./helpers.js";

setHelpersPolicy({
  mode: "raf",
  sliceMs: 8,
});

let p = getHelpersPolicy();

assert(p.mode === "raf");
assert(p.sliceMs === 8);
```

---

## **6.2 Test partial updates**

```js
import {
  setHelpersPolicy,
  getHelpersPolicy,
  assert,
} from "./helpers.js";

setHelpersPolicy({ mode: "microtask", sliceMs: 7 });
setHelpersPolicy({ mode: "idle" });

const p = getHelpersPolicy();

assert(p.mode === "idle");
assert(p.sliceMs === 7);
```

---

## **6.3 Test invalid values are ignored**

```js
import {
  setHelpersPolicy,
  getHelpersPolicy,
  assert,
} from "./helpers.js";

setHelpersPolicy({ mode: "raf", sliceMs: 9 });

const before = getHelpersPolicy();

setHelpersPolicy({
  mode: "invalid-mode",
  sliceMs: -10,
});

const after = getHelpersPolicy();

assert(after.mode === before.mode);
assert(after.sliceMs === before.sliceMs);
```

---

## **6.4 Test integer coercion**

```js
import {
  setHelpersPolicy,
  getHelpersPolicy,
  assert,
} from "./helpers.js";

setHelpersPolicy({ sliceMs: 7.9 });

assert(getHelpersPolicy().sliceMs === 7);
```

---

# **7. Testing Safety Utilities**

Safety tests should verify exact string behavior.

---

## **7.1 Test `escapeHtml()`**

```js
import { escapeHtml, assert } from "./helpers.js";

assert(escapeHtml(null) === "");
assert(escapeHtml(undefined) === "");
assert(escapeHtml("&") === "&amp;");
assert(escapeHtml("<") === "&lt;");
assert(escapeHtml(">") === "&gt;");
assert(escapeHtml('"') === "&quot;");
assert(escapeHtml("'") === "&#39;");
```

---

## **7.2 Test `escapeAttr()` matches `escapeHtml()`**

```js
import { escapeHtml, escapeAttr, assert } from "./helpers.js";

const input = `<button title="x">`;

assert(escapeAttr(input) === escapeHtml(input));
```

---

## **7.3 Test `safeUrl()` allow-list**

```js
import { safeUrl, assert } from "./helpers.js";

assert(safeUrl("https://example.com") === "https://example.com");
assert(safeUrl("http://example.com") === "http://example.com");
assert(safeUrl("mailto:test@example.com") === "mailto:test@example.com");
assert(safeUrl("tel:+15551234567") === "tel:+15551234567");
assert(safeUrl("ws://example.com") === "ws://example.com");
assert(safeUrl("wss://example.com") === "wss://example.com");
assert(safeUrl("/local/path") === "/local/path");
```

---

## **7.4 Test blocked schemes**

```js
import { safeUrl, assert } from "./helpers.js";

assert(safeUrl("javascript:alert(1)") === "about:blank");
assert(safeUrl("data:text/html,<b>x</b>") === "about:blank");
assert(safeUrl("vbscript:msgbox(1)") === "about:blank");
assert(safeUrl("ftp://example.com") === "about:blank");
```

---

## **7.5 Test custom fallback**

```js
import { safeUrl, assert } from "./helpers.js";

assert(safeUrl("javascript:alert(1)", "#") === "#");
```

---

## **7.6 Test documented empty-string behavior**

```js
import { safeUrl, assert } from "./helpers.js";

assert(safeUrl("") === "");
assert(safeUrl("   ") === "");
assert(safeUrl(null) === "");
```

> Warning
> This is not a bug. Empty input is treated as “relative” because it has no scheme.

---

# **8. Testing DOM-lite Utilities**

DOM tests depend heavily on your environment.

Use two groups:

1. no-DOM tests
2. DOM-present tests

---

## **8.1 No-DOM expectations**

In a true SSR/no-DOM import environment:

```js
import {
  hasDoc,
  qs,
  qsa,
  on,
  off,
  delegate,
  assert,
} from "./helpers.js";

assert(hasDoc() === false);
assert(qs(null, "#app") === null);
assert(Array.isArray(qsa(null, ".x")));
assert(qsa(null, ".x").length === 0);

const cleanup = on(null, "click", () => {});
assert(typeof cleanup === "function");

cleanup();

off(null, "click", () => {});

const stop = delegate(null, "click", "button", () => {});
assert(typeof stop === "function");

stop();
```

> Important
> To test this accurately, import `helpers.js` before any DOM shim is installed—or run the test in a process with no `document`.

---

## **8.2 DOM-present test setup**

In a browser or DOM-enabled test environment:

```html
<div id="app">
  <button class="save">Save</button>
  <button class="remove">Remove</button>
</div>
```

```js
import {
  hasDoc,
  qs,
  qsa,
  on,
  delegate,
  assert,
} from "./helpers.js";

assert(hasDoc() === true);

const app = qs(document, "#app");
assert(app);

const buttons = qsa(app, "button");
assert(buttons.length === 2);
```

---

## **8.3 Test `on()` cleanup**

```js
import { qs, on, assert } from "./helpers.js";

const button = qs(document, ".save");

let count = 0;

const stop = on(button, "click", () => {
  count++;
});

button.click();
assert(count === 1);

stop();

button.click();
assert(count === 1);
```

---

## **8.4 Test `delegate()`**

```js
import { qs, delegate, assert } from "./helpers.js";

const app = qs(document, "#app");

let matched = null;

const stop = delegate(
  app,
  "click",
  "button.remove",
  (e, el) => {
    matched = el;
  },
  { passive: false }
);

const button = qs(app, "button.remove");
button.click();

assert(matched === button);

stop();
```

---

## **8.5 Test `delegate()` does not match root itself**

```js
import { qs, delegate, assert } from "./helpers.js";

const app = qs(document, "#app");

let called = false;

const stop = delegate(app, "click", "#app", () => {
  called = true;
});

app.click();

assert(called === false);

stop();
```

---

# **9. Testing Object Utilities**

---

## **9.1 Test `shallowMerge()`**

```js
import { shallowMerge, assert } from "./helpers.js";

const a = { x: 1, nested: { a: 1 } };
const b = { y: 2, nested: { b: 2 } };

const out = shallowMerge(a, b);

assert(out.x === 1);
assert(out.y === 2);
assert(out.nested.b === 2);
assert(out.nested.a === undefined);
assert(out !== a);
assert(out !== b);
```

---

## **9.2 Test `deepMergeShallowLeaf()` depth behavior**

```js
import { deepMergeShallowLeaf, assert } from "./helpers.js";

const a = {
  meta: {
    title: "A",
    theme: "dark",
  },
};

const b = {
  meta: {
    title: "B",
  },
};

const depth1 = deepMergeShallowLeaf(a, b, 1);
assert(depth1.meta.title === "B");
assert(depth1.meta.theme === undefined);

const depth2 = deepMergeShallowLeaf(a, b, 2);
assert(depth2.meta.title === "B");
assert(depth2.meta.theme === "dark");
```

---

## **9.3 Test array copying**

```js
import { deepMergeShallowLeaf, assert } from "./helpers.js";

const a = { list: [1, 2] };
const b = { list: [9] };

const out = deepMergeShallowLeaf(a, b, 2);

assert(out.list.length === 1);
assert(out.list[0] === 9);
assert(out.list !== b.list);
```

---

## **9.4 Test `stableStringify()` stable keys**

```js
import { stableStringify, assert } from "./helpers.js";

const a = { b: 2, a: 1 };
const b = { a: 1, b: 2 };

assert(stableStringify(a) === stableStringify(b));
assert(stableStringify(a) === '{"a":1,"b":2}');
```

---

## **9.5 Test circular handling**

```js
import { stableStringify, assert } from "./helpers.js";

const obj = { name: "x" };
obj.self = obj;

const out = stableStringify(obj);

assert(out.includes('"self":"[Circular]"'));
```

---

## **9.6 Test truncation**

```js
import { stableStringify, assert } from "./helpers.js";

const out = stableStringify({ message: "0123456789" }, 5);

assert(out.endsWith("…"));
```

---

# **10. Testing Caches**

---

## **10.1 Test `memoWeak()` object-key caching**

```js
import { memoWeak, assert } from "./helpers.js";

let calls = 0;

const memo = memoWeak((obj) => {
  calls++;
  return { value: obj.value };
});

const a = { value: 1 };

const r1 = memo(a);
const r2 = memo(a);

assert(r1 === r2);
assert(calls === 1);
```

---

## **10.2 Test `memoWeak()` primitive collision behavior**

```js
import { memoWeak, assert } from "./helpers.js";

let calls = 0;

const memo = memoWeak((x) => {
  calls++;
  return x;
});

const a = memo(1);
const b = memo("1");

assert(a === 1);
assert(b === 1);
assert(calls === 1);
```

This confirms the documented primitive key behavior:

```js
String(1) === String("1")
```

---

## **10.3 Test `LRU()` eviction**

```js
import { LRU, assert } from "./helpers.js";

const cache = LRU(2);

cache.set("a", 1);
cache.set("b", 2);
cache.get("a");      // make "a" recent
cache.set("c", 3);   // evict "b"

assert(cache.has("a") === true);
assert(cache.has("b") === false);
assert(cache.has("c") === true);
assert(cache.size() === 2);
```

---

## **10.4 Test `Ring()` ordering**

```js
import { Ring, assert } from "./helpers.js";

const ring = Ring(3);

ring.push("A");
ring.push("B");
ring.push("C");
ring.push("D");

const out = ring.toArray();

assert(out.join(",") === "B,C,D");
assert(ring.size() === 3);
assert(ring.capacity() === 3);
```

---

# **11. Testing String Helpers**

---

## **11.1 Test `kebabToCamel()`**

```js
import { kebabToCamel, assert } from "./helpers.js";

assert(kebabToCamel("background-color") === "backgroundColor");
assert(kebabToCamel("data-user-id") === "dataUserId");
assert(kebabToCamel("item-1") === "item-1");
assert(kebabToCamel("foo-Bar") === "foo-Bar");
assert(kebabToCamel(null) === "");
```

---

## **11.2 Test `camelToKebab()`**

```js
import { camelToKebab, assert } from "./helpers.js";

assert(camelToKebab("backgroundColor") === "background-color");
assert(camelToKebab("ariaLabel") === "aria-label");
assert(camelToKebab("URLValue") === "urlvalue");
assert(camelToKebab(null) === "");
```

---

## **11.3 Test `trimNullish()`**

```js
import { trimNullish, assert } from "./helpers.js";

assert(trimNullish("  hello  ") === "hello");
assert(trimNullish(null) === "");
assert(trimNullish(undefined, "fallback") === "fallback");
assert(trimNullish(123) === 123);
```

---

# **12. Testing Type Guards**

---

## **12.1 Test `isPromise()`**

```js
import { isPromise, assert } from "./helpers.js";

assert(isPromise(Promise.resolve()) === true);
assert(isPromise({ then() {} }) === true);
assert(isPromise({}) === false);
assert(isPromise(null) === false);
```

---

## **12.2 Test `isSignal()`**

```js
import { isSignal, assert } from "./helpers.js";

function callableSignal() {}
callableSignal.set = function set() {};

const objectSignal = {
  get() {},
  set() {},
};

assert(isSignal(callableSignal) === true);
assert(isSignal(objectSignal) === true);
assert(isSignal({ get() {} }) === false);
assert(isSignal(() => {}) === false);
```

---

## **12.3 Test `isNode()` and `isElement()` carefully**

In a real browser:

```js
import { isNode, isElement, assert } from "./helpers.js";

assert(isNode(document.body) === true);
assert(isElement(document.body) === true);
assert(isElement(document.createTextNode("x")) === false);
```

In SSR/no-DOM mode, the fallback is heuristic:

```js
import { isNode, isElement, assert } from "./helpers.js";

assert(isNode({ nodeType: 1 }) === true);
assert(isElement({ nodeType: 1 }) === true);
assert(isElement({ nodeType: 3 }) === false);
```

> Warning
> Do not mix these tests in the same module import if your environment snapshot changes. `HAS_DOC` is computed once.

---

# **13. Testing Timing Utilities**

---

## **13.1 Test `sleep()` resolves**

```js
import { sleep, assert, now } from "./helpers.js";

const t0 = now();

await sleep(5);

assert(now() - t0 >= 0);
```

Avoid strict timing assertions like `>= 5` in unstable CI environments. Timers can be clamped or delayed.

---

## **13.2 Test `wait` is alias of `sleep`**

```js
import { sleep, wait, assert } from "./helpers.js";

assert(wait === sleep);
```

---

## **13.3 Test abortable sleep**

```js
import { sleep, assert } from "./helpers.js";

const ac = new AbortController();

const p = sleep(1000, ac.signal)
  .then(() => "resolved")
  .catch((err) => err.name);

ac.abort();

const result = await p;

assert(result === "AbortError");
```

> Note
> This test assumes `DOMException` exists in the runtime.

---

## **13.4 Test `measure()` for sync function**

```js
import { measure, assert } from "./helpers.js";

const m = await measure("sync-test", () => 123);

assert(m.name === "sync-test");
assert(typeof m.durationMs === "number");
assert(m.result === 123);
```

---

## **13.5 Test `measure()` for async function**

```js
import { measure, sleep, assert } from "./helpers.js";

const m = await measure("async-test", async () => {
  await sleep(1);
  return "ok";
});

assert(m.name === "async-test");
assert(m.result === "ok");
```

---

# **14. Testing Default Export Bundle**

The default export should expose the public helpers.

```js
import helpers, {
  timeSlice,
  safeUrl,
  sleep,
  wait,
  assert,
} from "./helpers.js";

assert(typeof helpers === "object");
assert(helpers.timeSlice === timeSlice);
assert(helpers.safeUrl === safeUrl);
assert(helpers.sleep === sleep);
assert(helpers.wait === wait);
```

This verifies:

* namespace import works
* selected named exports match the default bundle properties
* `wait` remains the back-compat alias

---

# **15. Maintenance Guidelines**

## **15.1 Preserve SSR safety**

When adding or modifying helpers:

* never access `document` directly in a function unless guarded
* never assume `window` exists
* prefer `globalThis` when global access is needed
* keep import-time feature detection intentional

Good pattern:

```js
const HAS_FEATURE = typeof globalThis !== "undefined" &&
  typeof globalThis.someFeature === "function";
```

Risky pattern:

```js
// ❌ breaks SSR if window does not exist
const HAS_FEATURE = typeof window.someFeature === "function";
```

---

## **15.2 Preserve no-dependency behavior**

This file is designed as a zero-dependency helper layer.

Avoid adding dependencies for:

* string casing
* object merging
* event helpers
* tiny caches
* timing utilities

If a feature needs a large third-party package, it probably belongs in a higher-level module or optional integration.

---

## **15.3 Keep helpers small and unsurprising**

Each helper should do one clear thing.

Good:

```js
safeUrl(url, fallback)
```

Bad:

```js
safeUrlAndFetchAndCacheAndNavigate(url)
```

The module’s value is composability.

---

## **15.4 Document every sharp edge**

If behavior is intentionally limited, document it near the API.

Examples already present:

* `safeUrl()` is not a full sanitizer
* `timeSlice()` does not execute yielded values
* `once()` primitive mode is global
* `memoWeak()` primitive keys use `String(first)`
* `hasDoc()` is import-time snapshot-based

New utilities should follow the same standard.

---

# **16. Regression Checklist**

Run through this checklist after editing `helpers.js`.

| Area           | Regression question                                             |
| -------------- | --------------------------------------------------------------- |
| ESM exports    | Are named exports still available?                              |
| Default bundle | Was the new/changed export added to `__bundle` if it is public? |
| SSR safety     | Can the file import without `document` and `window`?            |
| Scheduling     | Do fallbacks still work without rAF/rIC?                        |
| `timeSlice()`  | Does it still return generator final values?                    |
| Safety         | Are escaping and URL allow-list behaviors unchanged?            |
| DOM-lite       | Do helpers still return safe fallbacks in SSR?                  |
| Cleanup        | Do event helpers still return callable disposers?               |
| Caches         | Are cache sizes bounded where intended?                         |
| Tests          | Are edge cases included, not just happy paths?                  |

---

# **17. Suggested Test Matrix**

| Environment         | What to verify                                                  |
| ------------------- | --------------------------------------------------------------- |
| Browser             | DOM helpers, event cleanup, delegation, rAF, idle if available  |
| Node without DOM    | SSR-safe imports, no-op DOM helpers, pure utilities             |
| Node with DOM shim  | import-order behavior, `qs/qsa/on/delegate`, `isNode/isElement` |
| Worker-like runtime | no DOM, pure utilities, Promise/microtask scheduling            |
| CI with fake timers | `sleep`, `measure`, scheduler wrappers                          |

---

# **18. Summary**

Testing `helpers.js` is about verifying small, stable contracts:

* scheduling callbacks eventually run
* `timeSlice()` drives iterators but does not execute values
* policy changes are partial and validated
* escaping and URL filtering produce exact strings
* DOM helpers degrade safely without DOM
* caches preserve their expected retention and eviction semantics
* type guards remain heuristic where documented
* timing helpers resolve, reject, and measure as expected

For maintainers, the key rules are:

1. **Do not break SSR import safety.**
2. **Do not add dependencies.**
3. **Do not hide complex behavior inside “helper” APIs.**
4. **Keep every sharp edge documented and tested.**

---

Reply: **“Begin Chapter 20”** to continue.

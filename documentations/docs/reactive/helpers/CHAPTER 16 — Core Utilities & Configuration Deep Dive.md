# **RawNode Reactive — `resources/assets/js/reactive/libs/helpers.js` Documentation**

## **CHAPTER 16 — Core Utilities & Configuration Deep Dive**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter documents the small but important “glue” APIs in `helpers.js` that do not belong exclusively to scheduling, DOM-lite, safety, strings, or collections:

* `noop()`
* `once(fn)`
* `assert(cond, msg?)`
* `default` export bundle

It also consolidates the module’s **configuration model**, especially:

* `setHelpersPolicy(p)`
* `getHelpersPolicy()`
* scheduler presets for production, development, SSR, and UI-heavy workflows

These APIs are tiny, but they shape how higher-level RawNode Reactive modules coordinate scheduling, initialization, fallback behavior, and defensive checks.

---

# **2. Why These Utilities Exist**

`helpers.js` avoids big abstractions, but it still needs a few shared primitives that are useful everywhere.

## **2.1 `noop()` solves “safe callback defaults”**

Many framework internals need a callable fallback:

```js
const cleanup = maybeCleanup || noop;
```

A shared no-op keeps call sites simple and avoids conditional cleanup code.

---

## **2.2 `once()` solves “initialize once” patterns**

RawNode Reactive modules often need to initialize something exactly once:

* install a global listener once
* initialize per DOM node once
* create a singleton resource once
* memoize one result for a specific object identity

`once(fn)` supports multiple “once” modes depending on how it is called.

---

## **2.3 `assert()` solves defensive runtime checks**

`assert()` is intentionally minimal:

```js
assert(condition, "Helpful message");
```

If the condition fails, it throws an `Error`.

This is useful for internal invariants and development-mode guardrails.

---

## **2.4 The default export solves namespace-style imports**

Some environments or coding styles prefer:

```js
import helpers from "./helpers.js";

helpers.timeSlice(...);
helpers.safeUrl(...);
```

The default export bundles the same public API into one object.

---

# **3. API Overview**

| Export             | Type     | Purpose                                                                   | Stable?     |
| ------------------ | -------- | ------------------------------------------------------------------------- | ----------- |
| `noop`             | function | Empty function for safe callback/disposer defaults                        | ✅ Confirmed |
| `once`             | function | Wrap a function so it is called once globally or once per object identity | ✅ Confirmed |
| `assert`           | function | Throw an `Error` when a condition is falsy                                | ✅ Confirmed |
| `default`          | object   | Namespace bundle containing all public exports                            | ✅ Confirmed |
| `setHelpersPolicy` | function | Mutate shared scheduling defaults                                         | ✅ Confirmed |
| `getHelpersPolicy` | function | Read shared scheduling defaults as a copy                                 | ✅ Confirmed |

---

# **4. `noop()`**

## **4.1 Signature**

```js
noop() => undefined
```

## **4.2 Behavior**

`noop()` is an empty function.

It accepts any arguments JavaScript allows, ignores them, performs no work, and returns `undefined`.

## **4.3 Parameters**

None are declared.

Because JavaScript functions can receive extra arguments, calling `noop(anything)` is allowed, but those values are ignored.

## **4.4 Return value**

```js
undefined
```

## **4.5 Side effects**

None.

## **4.6 Throws / errors**

None.

## **4.7 Runtime environment**

SSR-safe. Browser APIs are not used.

---

## **4.8 Examples**

### **Example A — Safe cleanup fallback**

```js
import { noop } from "./helpers.js";

function setup(enabled) {
  if (!enabled) return noop;

  const id = setInterval(() => {
    console.log("tick");
  }, 1000);

  return () => clearInterval(id);
}

const cleanup = setup(false);

// Always safe to call.
cleanup();
```

### **Example B — Optional callback fallback**

```js
import { noop } from "./helpers.js";

function save(data, onDone = noop) {
  // pretend save happened
  onDone(data);
}

save({ ok: true });
save({ ok: true }, (result) => console.log(result));
```

---

# **5. `once(fn)`**

## **5.1 Signature**

```js
once(fn) => function wrapped(first, ...rest)
```

## **5.2 Purpose**

`once(fn)` returns a wrapper that memoizes calls using **different rules depending on the arguments**.

This is not a generic “memoize by all args” utility. It is a compact helper for:

* no-arg singleton initialization
* per-object initialization
* primitive/global “first call wins” initialization

---

# **6. `once(fn)` Behavior Modes**

## **6.1 Mode A — No arguments: run once globally**

When the wrapper is called with **zero arguments**:

```js
const init = once(() => {
  console.log("init");
  return { ready: true };
});

init(); // computes
init(); // returns cached value
```

Behavior:

* First call runs `fn()`.
* Later calls return the cached value.
* The cached value is stored in a local variable inside the wrapper.

---

## **6.2 Mode B — First argument is an object: memoize by object identity**

When the wrapper is called with an object first argument:

```js
const initNode = once((el) => {
  console.log("init", el.id);
  return { el };
});

const a = document.querySelector("#a");
const b = document.querySelector("#b");

initNode(a); // computes for a
initNode(a); // returns cached result for a
initNode(b); // computes for b
```

Behavior:

* A `WeakMap` is created lazily.
* If the first argument is an object:

  * cached by object identity
  * `rest` arguments are used only on the first call for that object
  * later calls with the same first object return the cached value

This is ideal for DOM nodes, component instances, controller instances, and state objects.

---

## **6.3 Mode C — First argument is primitive: run once globally**

When the wrapper is called with a primitive first argument:

```js
const f = once((x) => x * 2);

console.log(f(2)); // 4
console.log(f(9)); // 4, not 18
```

Behavior:

* First primitive call runs `fn(first, ...rest)`.
* Later primitive calls return the same cached value.
* Primitive calls are **not cached per primitive value**.

> Warning
> This is the most important `once()` gotcha: `once()` is not a general primitive-key memoizer. Use `memoWeak()` or your own `Map` if you need per-value primitive caching.

---

# **7. `once(fn)` API Reference**

## **7.1 Parameters**

| Parameter | Type       | Required | Meaning          |
| --------- | ---------- | :------: | ---------------- |
| `fn`      | `Function` |    yes   | Function to wrap |

## **7.2 Wrapped function parameters**

| Parameter | Type    | Required | Meaning                                            |
| --------- | ------- | :------: | -------------------------------------------------- |
| `first`   | `any`   |    no    | First argument used to select the memoization mode |
| `...rest` | `any[]` |    no    | Forwarded to `fn` only on cache miss               |

## **7.3 Return value**

Returns a wrapper function.

The wrapper returns:

* the computed value on cache miss
* the cached value on cache hit

## **7.4 Side effects**

* Creates local cache state.
* Lazily creates a `WeakMap` if called with object arguments.
* Calls `fn` only on cache misses.

## **7.5 Throws / errors**

If `fn` throws, the wrapper call throws.

The implementation does not catch errors.

Important detail:

* If `fn` throws before a cached value is stored, the next call can try again.
* For no-argument and primitive modes, the internal `called` flag is set before `fn()` returns. If `fn()` throws, `called` has already become `true`, and the cached `val` remains whatever it was at that moment (`undefined`). This means later calls can return `undefined` instead of retrying.

> Warning
> Avoid using `once()` around initialization code that may throw unless you intentionally want “first attempt wins” behavior.

## **7.6 Runtime environment**

SSR-safe.

Uses `WeakMap` when object-key memoization is needed.

---

# **8. `once(fn)` Examples**

## **8.1 Example A — Singleton setup**

```js
import { once } from "./helpers.js";

const initRuntime = once(() => {
  console.log("Runtime initialized");

  return {
    startedAt: Date.now(),
  };
});

const a = initRuntime();
const b = initRuntime();

console.log(a === b); // true
```

---

## **8.2 Example B — Per-element initialization**

```js
import { once, on } from "./helpers.js";

const initButton = once((button) => {
  button.dataset.ready = "1";

  const cleanup = on(button, "click", () => {
    console.log("clicked", button.id);
  });

  return cleanup;
});

document.querySelectorAll("button").forEach((button) => {
  initButton(button);
  initButton(button); // no duplicate listener for same button
});
```

---

## **8.3 Example C — Per-object cache ignores later `rest` arguments**

```js
import { once } from "./helpers.js";

const compute = once((obj, multiplier) => {
  return obj.value * multiplier;
});

const state = { value: 10 };

console.log(compute(state, 2));  // 20
console.log(compute(state, 99)); // 20, cached by first object
```

---

## **8.4 Example D — Primitive first argument is global, not per key**

```js
import { once } from "./helpers.js";

const parseOnce = once((source) => {
  console.log("parsing", source);
  return source.toUpperCase();
});

console.log(parseOnce("a")); // "A"
console.log(parseOnce("b")); // "A"
```

> Tip
> For primitive-key memoization, use `LRU()` or a normal `Map`.

---

# **9. `assert(cond, msg = "Assertion failed")`**

## **9.1 Signature**

```js
assert(cond, msg = "Assertion failed") => void
```

## **9.2 Purpose**

`assert()` is a minimal runtime invariant helper.

It improves internal code clarity:

```js
assert(root, "Root element is required");
```

Instead of:

```js
if (!root) throw new Error("Root element is required");
```

---

## **9.3 Parameters**

| Parameter | Type     | Required | Default              | Meaning                               |
| --------- | -------- | :------: | -------------------- | ------------------------------------- |
| `cond`    | `any`    |    yes   | —                    | Condition to test                     |
| `msg`     | `string` |    no    | `"Assertion failed"` | Error message when condition is falsy |

## **9.4 Behavior**

* If `cond` is truthy: does nothing.
* If `cond` is falsy: throws `new Error(msg)`.

## **9.5 Return value**

```js
undefined
```

## **9.6 Side effects**

None unless it throws.

## **9.7 Throws / errors**

Throws an `Error` when `cond` is falsy.

## **9.8 Runtime environment**

SSR-safe.

---

# **10. `assert()` Examples**

## **10.1 Example A — Validate required DOM root**

```js
import { assert, qs } from "./helpers.js";

const root = qs(document, "#app");

assert(root, "#app root is required");

root.textContent = "Ready";
```

---

## **10.2 Example B — Validate options in a tiny module**

```js
import { assert } from "./helpers.js";

function createWidget(opts = {}) {
  assert(typeof opts.name === "string", "createWidget(): opts.name must be a string");

  return {
    name: opts.name,
  };
}

createWidget({ name: "SearchBox" });
```

---

## **10.3 Example C — Development-only assertion wrapper**

```js
import { assert } from "./helpers.js";

const DEV = true;

function devAssert(cond, msg) {
  if (DEV) assert(cond, msg);
}

devAssert(Array.isArray([]), "Expected an array");
```

> Tip
> `assert()` always exists at runtime. If you want production builds to remove assertions, gate them behind your own `DEV` flag or bundler transform.

---

# **11. Default Export Bundle**

## **11.1 Signature**

```js
import helpers from "./helpers.js";
```

The default export is a plain object containing the public helpers.

Conceptually:

```js
helpers.setHelpersPolicy
helpers.getHelpersPolicy
helpers.now
helpers.raf
helpers.idle
helpers.microtask
helpers.nextFrame
helpers.timeSlice
helpers.withBudget
helpers.escapeHtml
helpers.escapeAttr
helpers.safeUrl
helpers.once
helpers.noop
helpers.assert
helpers.hasDoc
helpers.qs
helpers.qsa
helpers.on
helpers.off
helpers.delegate
helpers.shallowMerge
helpers.deepMergeShallowLeaf
helpers.stableStringify
helpers.memoWeak
helpers.LRU
helpers.Ring
helpers.kebabToCamel
helpers.camelToKebab
helpers.trimNullish
helpers.isSignal
helpers.isNode
helpers.isElement
helpers.isPromise
helpers.sleep
helpers.wait
helpers.measure
helpers.timeSliceFallback
```

## **11.2 Purpose**

The default bundle supports namespace-style imports:

```js
import helpers from "./helpers.js";

const html = helpers.escapeHtml("<b>hello</b>");
```

This can be useful when:

* you want one import name for many utilities
* you are passing the helpers namespace into plugins
* you are debugging what the module exposes

---

# **12. Named Imports vs Default Bundle**

## **12.1 Prefer named imports for focused code**

```js
import { timeSlice, safeUrl, delegate } from "./helpers.js";
```

Benefits:

* clearer dependencies
* easier code review
* better tree-shaking potential in bundlers

---

## **12.2 Use default import for integration layers**

```js
import helpers from "./helpers.js";

export function installHelpersBridge(target = globalThis) {
  target.RawNodeHelpers = helpers;
}
```

This pattern is useful if you intentionally want a controlled global bridge.

> Note
> The source creates and exports the bundle. It does not itself assign the bundle to `window`, `globalThis`, or another global name.

---

# **13. Configuration Deep Dive**

`helpers.js` has one shared configuration surface: the **helpers policy**.

It is controlled by:

```js
setHelpersPolicy(p)
getHelpersPolicy()
```

The policy affects the default behavior of:

* `timeSlice()`
* `withBudget()`

It also influences idle yielding internally when `_yieldOnce("idle")` clamps `_policy.sliceMs` for its idle timeout.

---

# **14. Policy Shape**

## **14.1 Current policy**

```js
{
  mode: "microtask",
  sliceMs: 7
}
```

## **14.2 Options table**

| Option    | Type                             |       Default | Meaning                                 | Notes                                     |
| --------- | -------------------------------- | ------------: | --------------------------------------- | ----------------------------------------- |
| `mode`    | `"microtask" \| "raf" \| "idle"` | `"microtask"` | Default yield mode for cooperative work | Invalid values are ignored                |
| `sliceMs` | `number`                         |           `7` | Default time budget per slice           | Must be `> 0`; stored as `p.sliceMs \| 0` |

---

# **15. How Defaults Are Computed**

## **15.1 Initial defaults**

At module initialization:

```js
let _policy = { mode: "microtask", sliceMs: 7 };
```

That means that without any configuration:

```js
await timeSlice(work);
// equivalent defaults:
await timeSlice(work, { mode: "microtask", sliceMs: 7 });
```

---

## **15.2 `setHelpersPolicy()` updates partially**

`setHelpersPolicy()` does not replace the entire policy object. It updates valid fields only.

```js
import { setHelpersPolicy, getHelpersPolicy } from "./helpers.js";

setHelpersPolicy({ mode: "raf" });
console.log(getHelpersPolicy());
// { mode: "raf", sliceMs: 7 }

setHelpersPolicy({ sliceMs: 10 });
console.log(getHelpersPolicy());
// { mode: "raf", sliceMs: 10 }
```

---

## **15.3 Invalid values are ignored**

```js
import { setHelpersPolicy, getHelpersPolicy } from "./helpers.js";

setHelpersPolicy({ mode: "unknown", sliceMs: -1 });

console.log(getHelpersPolicy());
// unchanged
```

---

## **15.4 `sliceMs` is integer-coerced**

```js
import { setHelpersPolicy, getHelpersPolicy } from "./helpers.js";

setHelpersPolicy({ sliceMs: 7.9 });

console.log(getHelpersPolicy().sliceMs);
// 7
```

Because the implementation stores:

```js
_policy.sliceMs = p.sliceMs | 0;
```

> Warning
> Keep `sliceMs` small and realistic. Bitwise coercion uses 32-bit integer behavior, so extremely large numbers can produce surprising results.

---

# **16. Recommended Configuration Presets**

These presets are suggestions based on the module’s confirmed behavior.

They are not additional APIs.

---

## **16.1 Default preset — smallest surprise**

```js
import { setHelpersPolicy } from "./helpers.js";

setHelpersPolicy({
  mode: "microtask",
  sliceMs: 7,
});
```

Use when:

* most cooperative work is small
* you want minimal scheduling delay
* you are not doing heavy DOM work by default

Tradeoff:

* microtask-heavy work can still delay paint.

---

## **16.2 UI-heavy production preset**

```js
import { setHelpersPolicy } from "./helpers.js";

setHelpersPolicy({
  mode: "raf",
  sliceMs: 8,
});
```

Use when:

* list rendering is common
* DOM updates happen in chunks
* you want to align work with frames

Tradeoff:

* total completion may be slower than microtask mode, but responsiveness is usually better.

---

## **16.3 Background warming preset**

```js
import { setHelpersPolicy } from "./helpers.js";

setHelpersPolicy({
  mode: "idle",
  sliceMs: 10,
});
```

Use when:

* warming caches
* precomputing templates
* doing low-priority work after page load

Tradeoff:

* if `requestIdleCallback` is unavailable, idle yielding falls back to microtask behavior.

---

## **16.4 SSR-safe preset**

```js
import { setHelpersPolicy } from "./helpers.js";

setHelpersPolicy({
  mode: "microtask",
  sliceMs: 7,
});
```

Use when:

* running in Node/SSR
* no frames or idle callbacks are meaningful
* you want deterministic async continuation

Tradeoff:

* this does not emulate browser painting; it simply keeps cooperative work async-friendly.

---

## **16.5 Development/debug preset**

```js
import { setHelpersPolicy, getHelpersPolicy } from "./helpers.js";

setHelpersPolicy({
  mode: "raf",
  sliceMs: 4,
});

console.log("[helpers policy]", getHelpersPolicy());
```

Use when:

* testing responsiveness
* intentionally yielding frequently
* trying to reveal scheduling bugs

Tradeoff:

* work completes more slowly.

---

# **17. Configuration Scope and Lifetime**

## **17.1 Policy is module-global**

Within a single loaded copy of `helpers.js`, policy is shared by all importers.

```js
// module-a.js
import { setHelpersPolicy } from "./helpers.js";
setHelpersPolicy({ mode: "raf" });

// module-b.js
import { getHelpersPolicy } from "./helpers.js";
console.log(getHelpersPolicy().mode); // "raf"
```

This is intentional: DOM systems, directives, bindings, and user code can coordinate around one scheduler default.

---

## **17.2 Multiple bundled copies mean multiple policies**

If your build accidentally includes multiple physical copies of `helpers.js`, each copy has its own private `_policy`.

Symptoms:

* one module calls `setHelpersPolicy({ mode: "raf" })`
* another module still sees `{ mode: "microtask", sliceMs: 7 }`

Fix:

* ensure all framework modules import the same file path/module instance
* avoid duplicating RawNode Reactive packages in nested dependency trees

---

# **18. Configuration Gotchas**

## **18.1 Per-call options override policy defaults**

```js
import { timeSlice, setHelpersPolicy } from "./helpers.js";

setHelpersPolicy({ mode: "raf", sliceMs: 8 });

await timeSlice(work, {
  mode: "microtask",
  sliceMs: 2,
});
```

The call above uses `microtask` and `2`, not the policy values.

---

## **18.2 `setHelpersPolicy()` does not validate finite numbers**

The code checks:

```js
typeof p.sliceMs === "number" && p.sliceMs > 0
```

It does not explicitly check `Number.isFinite()`.

So avoid passing:

* `Infinity`
* `NaN`
* extremely large numbers

`NaN > 0` is false, so it is ignored.
`Infinity > 0` is true, but bitwise coercion produces an integer result that is not useful.

Recommended wrapper:

```js
import { setHelpersPolicy } from "./helpers.js";

export function configureHelpersPolicySafe(p = {}) {
  const out = {};

  if (p.mode === "microtask" || p.mode === "raf" || p.mode === "idle") {
    out.mode = p.mode;
  }

  if (Number.isFinite(p.sliceMs) && p.sliceMs > 0) {
    out.sliceMs = Math.max(1, Math.min(50, p.sliceMs | 0));
  }

  setHelpersPolicy(out);
}
```

---

## **18.3 `idle` mode may not be truly idle**

If `requestIdleCallback` is missing, internal idle yielding falls back to `Promise.resolve()`.

That means:

```js
setHelpersPolicy({ mode: "idle" });
```

does not guarantee real idle scheduling in every runtime.

Use environment checks in integrations that require true idle behavior.

---

# **19. Utility API Troubleshooting**

| Symptom                                           | Likely Cause                                                | Fix                                                                            |
| ------------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `once(fn)(2)` and `once(fn)(9)` return same value | Primitive mode is global “first call wins”                  | Use `memoWeak`, `LRU`, or a custom `Map`                                       |
| `once(fn)` returns `undefined` after an error     | No-arg/primitive `called` flag is set before `fn` completes | Don’t wrap throwing initializers with `once`, or wrap `fn` with error handling |
| `assert()` crashes production                     | Assertions are always active                                | Gate calls with your own `DEV` flag                                            |
| `helpers.default` is not on `window`              | This file exports a bundle; it does not attach globally     | Assign it manually if you need a global bridge                                 |
| Policy changes don’t affect another subsystem     | Multiple copies of `helpers.js` may be loaded               | Deduplicate imports/bundles                                                    |

---

# **20. Summary**

This chapter covered the remaining core utilities and the full configuration model:

* `noop()` gives you safe, callable defaults.
* `once(fn)` supports singleton and per-object initialization, but primitive calls are global “first call wins.”
* `assert(cond, msg)` provides tiny runtime invariant checking.
* The default export is a namespace bundle, not a global attach.
* `setHelpersPolicy()` and `getHelpersPolicy()` control shared scheduler defaults for cooperative work.
* Production presets should be chosen based on workload:

  * `"raf"` for UI-heavy work
  * `"idle"` for background work
  * `"microtask"` for tiny/SSR-friendly work

---

Reply: **“Begin Chapter 17”** to continue.

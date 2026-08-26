# **RawNode Reactive Helpers — `resources/assets/js/reactive/libs/helpers.js` Documentation**

## **CHAPTER 11 — Compatibility**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter defines **exactly where `helpers.js` runs safely**, what platform features it expects, and what “SSR-safe” means in this module (based strictly on the implementation).

If you’re shipping RawNode Reactive into multiple environments (SSR, browser, WebViews, tests, WordPress), this chapter is your “does it run?” checklist.

✅ Confirmed behaviors below are taken directly from the module’s runtime guards and fallbacks.
⚠️ Any environment advice that depends on your bundler/runtime configuration is labeled as such.

---

# **2. Supported Runtimes (What This Module Targets)**

## **2.1 Primary Target: Modern Browsers (ESM)** ✅ Confirmed

`helpers.js` is written as **ES modules** (named exports + default export bundle) and assumes an ES2020-capable runtime. It also uses a strict-mode directive at the top of the file. 

In a typical browser (Chrome/Edge/Firefox/Safari modern), you get:

* Microtask scheduling (`queueMicrotask` or Promise fallback) ✅
* `requestAnimationFrame` support when available ✅
* `requestIdleCallback` support when available ✅
* `performance.now()` timing when available ✅

## **2.2 SSR / “No DOM” Environments** ✅ Confirmed

This module is explicitly designed to **avoid crashing when `document` is missing**. It snapshots `HAS_DOC` at module initialization and uses it to turn DOM helpers into safe no-ops. 

This makes it safe to import during SSR as long as you respect one key rule:

> Note: “SSR-safe” here means “won’t touch DOM APIs when `document` is absent,” not “will emulate the DOM for you.”

## **2.3 Web Workers / Service Workers** ✅ Confirmed

The module selects a global object via:

* `globalThis` → else `window` → else `self` → else `{}` ✅

In workers, `self` is typically available and `document` is not—so DOM utilities become no-ops, but schedulers and pure utilities still work.

---

# **3. Feature Requirements (Compatibility Matrix)**

Below is the **actual dependency surface** implied by the code.

## **3.1 Language / Standard Library (Required)** ✅ Confirmed

These features are used directly:

| Feature                | Used By                                             | Why it matters                             |
| ---------------------- | --------------------------------------------------- | ------------------------------------------ |
| `Promise`              | microtask fallback, `timeSlice`, `measure`, `sleep` | core async scheduling and fallbacks        |
| `async` / `await`      | `timeSlice`, `withBudget`, `measure`                | cooperative scheduling + async measurement |
| `Map`                  | `LRU`, `memoWeak` fallback store                    | caching primitives                         |
| `WeakMap`              | `once`, `memoWeak`                                  | object-identity memoization                |
| `WeakSet`              | `stableStringify`                                   | circular tracking without leaks            |
| `Symbol.iterator`      | `timeSlice`, `timeSliceFallback`                    | iterating generators/arrays                |
| `Symbol.asyncIterator` | `timeSlice`                                         | async generators                           |

> Tip: If you need to support older engines, you’ll need a transpilation/polyfill strategy. This module itself does **not** ship polyfills.

## **3.2 Timing & Scheduling APIs (Optional, With Fallbacks)** ✅ Confirmed

| API                     | How it’s detected | Fallback behavior                                                                          |
| ----------------------- | ----------------- | ------------------------------------------------------------------------------------------ |
| `requestAnimationFrame` | `HAS_RAF` check ✅ | `raf(cb)` falls back to `setTimeout(() => cb(now()), 0)` ✅                                 |
| `requestIdleCallback`   | `HAS_RIC` check ✅ | `idle(cb)` falls back to microtask and calls `cb({didTimeout:true,timeRemaining:()=>0})` ✅ |
| `queueMicrotask`        | typeof check ✅    | fallback uses `Promise.resolve().then(fn).catch(() => {})` ✅                               |
| `performance.now`       | runtime check ✅   | falls back to `Date.now()` ✅                                                               |

---

# **4. SSR & Hydration Compatibility Rules**

## **4.1 “SSR-safe” Means Guarded DOM Access** ✅ Confirmed

DOM-related helpers all short-circuit when:

* `document` is not defined
* or the passed element/root doesn’t support the needed DOM method

Examples:

* `qs()` returns `null` if there is no DOM ✅
* `qsa()` returns `[]` if there is no DOM ✅
* `on()` returns a no-op unsubscribe function if there is no DOM ✅

This design is exactly what you want for SSR: you can import the module and call utilities without having to branch everywhere.

## **4.2 Important: `HAS_DOC` Is Snapshotted at Import Time** ✅ Confirmed

`HAS_DOC` is computed once as a top-level constant:

```js
const HAS_DOC = typeof document !== "undefined" && !!document;
```

✅ This means:

* If you import `helpers.js` in an environment **without** `document`, DOM helpers remain disabled (safe).
* If you later add a DOM shim to the same process, `HAS_DOC` **will not update**, because it’s already set. 

> Warning: In SSR test setups, do not import `helpers.js` *before* installing your DOM shim if you expect `qs/qsa/on/delegate` to become active.

### **Recommended SSR/hydration pattern (safe + deterministic)** ⚠️ Needs verification (depends on your app boot)

Use dynamic import on the client/hydration boundary:

```js
// pseudo-entry
if (typeof document !== "undefined") {
  const helpers = await import("./libs/helpers.js");
  // DOM helpers now see HAS_DOC === true
}
```

This isn’t required by the module, but it prevents “imported too early” edge cases.

---

# **5. Node.js, Test Runners, and DOM Shims**

## **5.1 Pure Node (No DOM)** ✅ Confirmed

In Node without DOM globals:

* DOM-lite helpers are no-ops ✅
* schedulers still work (microtasks via Promise fallback) ✅
* time slicing still works for iterators/generators ✅

So this module is safe to use for server-side utilities, logging, stable stringify, memoization, etc.

## **5.2 Partial DOM Shims: The `Node` / `Element` Constructor Trap** ✅ Confirmed

`isNode()` and `isElement()` behave like this:

* If there’s no DOM (`HAS_DOC === false`) → heuristic checks (`nodeType` fields) ✅
* If there *is* a DOM (`HAS_DOC === true`) → strict checks using `instanceof Node` and `instanceof Element` ✅

> Warning: If your test environment defines `document` but does **not** define global `Node` / `Element`, then `x instanceof Node` can throw at runtime.

This is not hypothetical; it follows from the implementation path. ✅

### Practical guidance ⚠️ Needs verification (depends on your test runner)

If you use JSDOM (or similar), ensure your globals are consistent:

* either provide `document`, `Node`, and `Element`
* or avoid setting `document` globally and rely on the heuristic branch

---

# **6. AbortController / AbortSignal Compatibility (`sleep`)**

`sleep(ms, signal)` attaches an `"abort"` listener when the passed signal supports `addEventListener`, and rejects using:

```js
new DOMException("Aborted", "AbortError")
```

✅ Confirmed behavior: it clears the timeout and rejects the promise on abort. 

### Compatibility caveat ✅ Confirmed

This assumes `DOMException` exists in the runtime. 

* In modern browsers: ✅ yes
* In some non-browser runtimes: ⚠️ depends on platform version/config

> Tip: If you use `sleep()` in non-browser runtimes, validate that `DOMException` is available (or avoid passing an abort signal and treat it as a simple timeout promise).

---

# **7. Packaging, Bundling, and CMS Environments (WordPress / RawNode)**

## **7.1 ESM-First Export Shape** ✅ Confirmed

This module provides:

* Named exports (`timeSlice`, `safeUrl`, `delegate`, etc.)
* A default export object `__bundle` that collects all public APIs ✅

That default bundle is useful when you want a single namespace import:

```js
import helpers from "./libs/helpers.js";

await helpers.timeSlice(/* ... */);
```

✅ Confirmed by `export default __bundle;` 

## **7.2 “Tiny UMD attach” Note** ✅ Confirmed (as written), but **no global assignment in this file**

The header comment says “tiny UMD attach at bottom.” ✅
In the provided code, the “UMD attach” section builds `__bundle` and exports it as default, but does **not** assign it onto `globalThis`/`window`. ✅

So, if you need a true global (like `window.Helpers`), that would have to be done by:

* your bundler output format (IIFE/UMD wrapper), or
* your application code (manual global assignment)

⚠️ This is integration behavior, not something `helpers.js` performs itself.

## **7.3 WordPress Constraints (Practical Guidance)** ⚠️ Needs verification (depends on your WP setup)

WordPress environments commonly differ in how scripts are loaded:

* If you can load ESM (`<script type="module">`) → import directly (best).
* If you can’t → bundle `helpers.js` into a format your page can execute (IIFE/UMD), and optionally expose a global yourself.

This module is small and dependency-free, so bundling is straightforward.

---

# **8. Compatibility Pitfalls (Symptom → Cause → Fix)**

| Symptom                                             | Likely cause                                                                                                  | Fix                                                                          |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `qs()` always returns `null` even though DOM exists | Imported `helpers.js` before DOM shim was installed; `HAS_DOC` snapshotted false ✅                            | Import after DOM exists (or dynamic import on client)                        |
| `idle()` never feels idle / runs immediately        | `requestIdleCallback` not available; fallback uses microtask ✅                                                | Don’t rely on idle semantics in unsupported browsers; consider `mode: 'raf'` |
| `isNode()` throws `Node is not defined` in tests    | `document` exists so it takes `instanceof Node`, but `Node` isn’t global ✅                                    | Provide `globalThis.Node` / `globalThis.Element` in your test environment    |
| `sleep(ms, signal)` throws when aborting            | Runtime lacks `DOMException` ✅                                                                                | Ensure DOMException exists, or don’t pass abort signal in that runtime       |
| `timeSlice()` doesn’t yield as expected             | You set `mode: 'idle'` or `mode: 'raf'` but that scheduler is missing; `_yieldOnce` falls back to microtask ✅ | Prefer `mode: 'raf'` in browsers; accept microtask fallback elsewhere        |

---

# **9. Summary**

* `helpers.js` is **ESM-first**, **zero-dependency**, and **safe to import in SSR** because DOM features are guarded by `HAS_DOC`. ✅
* Scheduling gracefully degrades:

  * `raf()` → `setTimeout` fallback ✅
  * `idle()` → microtask fallback with `{didTimeout:true}` payload ✅
* The module assumes modern primitives like `WeakMap`, `WeakSet`, iterators, async/await—so target **modern runtimes or transpile**. ✅
* Be cautious in test environments with partial DOM shims: `isNode/isElement` can become strict and rely on global constructors. ✅

---

## **Reply: “Begin Chapter 12” to continue.**

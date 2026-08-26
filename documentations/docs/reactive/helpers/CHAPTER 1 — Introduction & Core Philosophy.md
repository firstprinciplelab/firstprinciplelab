# **RawNode Reactive — `resources/assets/js/reactive/libs/helpers.js` Documentation**

## **CHAPTER 1 — Introduction & Core Philosophy**

*(Production-Grade, Enterprise-Level Documentation)*

---

### **Full Document Table of Contents (Chapters)**

1. **Introduction & Core Philosophy** *(this chapter)*
2. **When to Use vs Not Use + Quick Start**
3. **Mental Model: Environment Guards, Policy, and Cooperative Scheduling**
4. **Scheduling APIs: `raf`, `idle`, `microtask`, `nextFrame`, `timeSlice`, `withBudget`**
5. **Safety APIs: `escapeHtml`, `escapeAttr`, `safeUrl`**
6. **DOM‑Lite Utilities (SSR‑Safe): `hasDoc`, `qs`, `qsa`, `on`, `off`, `delegate`**
7. **Objects & Collections: `shallowMerge`, `deepMergeShallowLeaf`, `stableStringify`, `memoWeak`, `LRU`, `Ring`**
8. **Strings, Type Guards, Timing: `kebabToCamel`, `camelToKebab`, `trimNullish`, `isPromise`, `isNode`, `isElement`, `isSignal`, `sleep/wait`, `measure`**
9. **Recipes (8+ Real‑World Patterns)**
10. **Performance Characteristics & Optimizations**
11. **Debugging & Troubleshooting**
12. **Security, Compatibility, FAQ, Reference Appendix**

> Note
> This documentation uses status markers:
>
> * **✅ Confirmed** — directly guaranteed by the source code in `helpers.js`
> * **⚠️ Needs verification** — depends on external environment/build tooling or behavior not enforced by the code
> * **🧪 Experimental / optional** — present in code, but clearly positioned as fallback or convenience

---

# **1. Introduction**

`helpers.js` is RawNode Reactive’s **zero-dependency utility backbone**: a compact library of **cooperative schedulers**, **SSRs-safe DOM-lite helpers**, and **security-minded string utilities**—designed to keep UI work *fast, safe, and non-blocking* across the framework. ✅ Confirmed.

At a glance, this module is intentionally “unsexy” in the best way:

* **Zero deps, build-free ergonomics** (ESM-first, no runtime packages). ✅ Confirmed.
* **Non-blocking by default** via cooperative time slicing and yielding. ✅ Confirmed.
* **SSR-safe by design** for DOM-facing functions (guards `document`/DOM APIs). ✅ Confirmed.
* **Safety utilities** for escaping HTML/attributes and allow-list URL sanitization. ✅ Confirmed.
* **“Batteries included” tiny primitives** for caching, merging, stable stringify, timing, and type guards. ✅ Confirmed.

This module is used as a *shared foundation* by higher-level systems (like DOM bindings, directives, list rendering) to enforce two big promises:

1. **Never freeze the UI** (slice long work across frames/idle time/microtasks).
2. **Never accidentally inject unsafe strings** (escape by default, sanitize URLs).

### **What the module exports (high level)**

The header comment in `helpers.js` explicitly groups the public API into categories (Scheduling, Safety, Utilities, DOM-lite, Objects, Strings, Type guards, Timing, Advanced policy controls). ✅ Confirmed.

> Note
> `helpers.js` also provides a **default export object** that bundles all named exports together. ✅ Confirmed.
>
> ⚠️ Needs verification
> The comment mentions a “tiny UMD attach at bottom”, but the source shown **does not assign anything to `window`/`globalThis`**—it only creates `__bundle` and exports it as the ESM `default`. Any *actual* global attach would have to be done by a build wrapper or a different distribution file.

### **Minimal import**

```js
// ESM (recommended)
import helpers, { timeSlice, escapeHtml } from "./helpers.js";

console.log(Object.keys(helpers)); // bundled export object
console.log(escapeHtml("<b>safe</b>"));
```

✅ Confirmed: `default` is `__bundle` containing the listed functions.

---

# **2. What Problem Does helpers.js Solve?**

Modern reactive UI code tends to fail in the same predictable places: main-thread blocking, inconsistent scheduling, accidental unsafe HTML, and environment mismatch (browser vs SSR). `helpers.js` exists to make those problems *boring*.

### **✔ Challenge 1 — “One big loop” freezes the UI**

Rendering or updating large collections synchronously can block paint/input.

**helpers.js answer:** `timeSlice()` runs iterators/steps within a time budget and yields according to a scheduling mode. ✅ Confirmed.

### **✔ Challenge 2 — Schedulers differ across environments**

Not every environment has `requestAnimationFrame` or `requestIdleCallback`.

**helpers.js answer:** `raf()` and `idle()` include fallbacks (raf → `setTimeout`, idle → microtask-style callback). ✅ Confirmed.

### **✔ Challenge 3 — String handling is a security footgun**

Templating and DOM updates can accidentally inject HTML or unsafe URLs.

**helpers.js answer:** `escapeHtml()`, `escapeAttr()`, and `safeUrl()` are tiny and explicit. ✅ Confirmed.

### **✔ Challenge 4 — DOM usage breaks SSR or test environments**

Calling `document.querySelector` or `addEventListener` in SSR contexts can crash.

**helpers.js answer:** DOM-lite helpers return safe defaults (null/[]/noop cleanup) when `document` isn’t available. ✅ Confirmed.

### **✔ Challenge 5 — “Utility drift” across modules**

Without a shared baseline, each subsystem reinvents caching/merging/stringifying differently.

**helpers.js answer:** consistent baseline utilities: stable stringify, merge helpers, tiny LRU/ring buffer, and memoization. ✅ Confirmed.

---

# **3. Core Philosophy: “Cooperate With the Browser”**

`helpers.js` is built around a very practical worldview:

### **1) The browser’s event loop is the scheduler**

If you want smooth UI, you must **yield** and **budget** work instead of hogging the thread.

* A shared policy stores:

  * `mode`: `'microtask' | 'raf' | 'idle'`
  * `sliceMs`: time budget per slice (default **7ms**) ✅ Confirmed.

* That policy is adjustable via `setHelpersPolicy()` and readable via `getHelpersPolicy()`. ✅ Confirmed.

### **2) “Non-blocking” is not optional in reactive systems**

Reactive updates can cascade. If each update does too much synchronously, the system becomes janky.

* `timeSlice()` is explicitly designed as a **non-blocking runner** for iterables/async iterables/arrays/functions producing those. ✅ Confirmed.
* `withBudget()` is a convenience wrapper that delegates to `timeSlice()` when the function returns an iterator/array. ✅ Confirmed.

### **3) Safety primitives should be tiny, obvious, and default**

`escapeHtml()` and `safeUrl()` are deliberately minimal and predictable—not “magic sanitizers”. ✅ Confirmed.

> Warning
> `safeUrl()` is an **allow-list scheme filter**, not a full sanitizer. It allows: `http`, `https`, `mailto`, `tel`, `ws`, `wss`, plus “relative” (no scheme). Anything else falls back to `"about:blank"` (or your fallback argument). ✅ Confirmed.

---

# **4. Relationship to RawNode Reactive**

Even though `helpers.js` is standalone, it is designed to be **shared infrastructure**—especially for:

* **DOM binding layers** and list renderers that need cooperative time slicing
* **Directive systems** that must schedule work consistently
* **Isomorphic workflows** that need SSR-safe guards around DOM operations

✅ Confirmed: the policy is intended to be “kept in sync with DOM/directives/bindings by callers” (i.e., other modules coordinate around this shared policy).

> Tip
> Think of `helpers.js` as “the small standardized toolbox” that prevents every subsystem from inventing its own:
>
> * scheduling rules
> * escape/safety rules
> * micro utilities for caching/merge/stringify

---

# **5. Who Should Use helpers.js?**

You should reach for `helpers.js` if you are:

* Building **reactive DOM updates** that might touch many nodes (chunk work via `timeSlice()` / `withBudget()`). ✅ Confirmed.
* Writing framework-adjacent utilities that must be **SSR-safe** (use `hasDoc()`, `qs()`, `on()`, etc.). ✅ Confirmed.
* Needing **safe-by-default string output** (escape HTML/attrs, allow-list URLs). ✅ Confirmed.
* Implementing **small caching** without dependencies (`memoWeak`, `LRU`, `Ring`). ✅ Confirmed.

---

# **6. When NOT to Use helpers.js**

Don’t force `helpers.js` into roles it is not trying to fill:

* **You need full HTML sanitization** (DOMPurify-class behavior).
  `escapeHtml()` escapes text; it does not sanitize arbitrary HTML. ✅ Confirmed (escape-only behavior).

* **You need complex scheduling and prioritization** (multi-queue task scheduler, priority lanes, cancellation graphs).
  The policy here is intentionally tiny: mode + sliceMs. ✅ Confirmed.

* **You need deep merge semantics for arbitrary structures** beyond a controlled depth.
  `deepMergeShallowLeaf()` merges only up to `depth` and overwrites leaves beyond that depth. ✅ Confirmed.

---

# **7. Summary**

In one sentence: `helpers.js` is RawNode Reactive’s **shared, minimal, production-minded toolbox** for:

* **cooperative scheduling**
* **SSR-safe DOM-lite utilities**
* **safe string/URL handling**
* **small, dependency-free primitives** (merge, memo, caching, timing)

✅ Confirmed by the module header and exports list.

---

Reply: **“Begin Chapter 2”** to continue.


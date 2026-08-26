# **RawNode Reactive — `resources/assets/js/reactive/libs/helpers.js` Documentation**

## **CHAPTER 21 — Optional Addendum: Cross‑Reference Notes, Integration Boundaries, and Documentation Closure**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Addendum**

This chapter is an optional addendum for developers using `helpers.js` as a foundational module inside the wider RawNode Reactive ecosystem.

It does **not** introduce new APIs.

It clarifies:

* how `helpers.js` should be referenced by higher-level modules
* where its responsibilities begin and end
* how to document dependent modules without duplicating this module’s docs
* how to preserve correctness when another module imports these helpers
* what integration claims are safe to make

> Note
> The only source of truth for this module remains `resources/assets/js/reactive/libs/helpers.js`. Any integration behavior from routers, directives, renderers, stores, or compilers must be verified from those modules’ own source code.

---

# **2. Safe Cross‑Reference Language**

When documenting another RawNode Reactive module that imports `helpers.js`, use wording that accurately reflects what this file guarantees.

## **2.1 Safe wording**

These statements are safe because they describe exported behavior from `helpers.js` itself:

```md
This module uses `timeSlice()` from `helpers.js` to cooperatively drive iterator-based work.
```

```md
This module uses `escapeHtml()` from `helpers.js` to escape text before string-based HTML output.
```

```md
This module uses `on()` from `helpers.js` so event listeners return cleanup functions and no-op safely in SSR.
```

```md
This module uses `safeUrl()` from `helpers.js` as a baseline URL scheme allow-list.
```

```md
This module uses `getHelpersPolicy()` / `setHelpersPolicy()` to share scheduler defaults with other RawNode Reactive systems.
```

---

## **2.2 Avoid unsafe wording**

Avoid statements that overclaim beyond what `helpers.js` actually does.

### ❌ Unsafe

```md
`safeUrl()` fully sanitizes URLs.
```

### ✅ Correct

```md
`safeUrl()` performs a small scheme allow-list check. It is not a full URL sanitizer.
```

---

### ❌ Unsafe

```md
`timeSlice()` executes queued functions in chunks.
```

### ✅ Correct

```md
`timeSlice()` advances iterators in chunks. If the iterator yields functions, those functions are not automatically executed.
```

---

### ❌ Unsafe

```md
`escapeHtml()` sanitizes unsafe HTML.
```

### ✅ Correct

```md
`escapeHtml()` escapes HTML-special characters so input is treated as text.
```

---

### ❌ Unsafe

```md
`helpers.js` exposes a browser global automatically.
```

### ✅ Correct

```md
`helpers.js` exports named APIs and a default bundle object. It does not attach itself to `window` or `globalThis`.
```

---

# **3. Integration Boundary Map**

`helpers.js` can support many higher-level systems, but it should remain a low-level module.

```txt
helpers.js
  ├─ scheduling primitives
  ├─ SSR-safe DOM-lite helpers
  ├─ escaping and URL scheme filtering
  ├─ object / cache utilities
  ├─ type heuristics
  └─ timing utilities

Higher-level modules may compose these,
but helpers.js should not know about those modules.
```

---

# **4. Integration Notes by Module Type**

## **4.1 DOM utilities**

A DOM utility module may rely on:

* `hasDoc()`
* `qs()`
* `qsa()`
* `on()`
* `off()`
* `delegate()`
* `nextFrame()`
* `raf()`

Recommended wording:

```md
This DOM module uses `helpers.js` for SSR-safe querying, event cleanup, and frame-aligned scheduling.
```

Important boundary:

```md
`helpers.js` does not provide a virtual DOM, cleanup registry, mutation observer layer, or renderer.
```

---

## **4.2 Directive systems**

A directive engine may rely on:

* `isSignal()`
* `isPromise()`
* `timeSlice()`
* `withBudget()`
* `escapeHtml()`
* `safeUrl()`
* `on()`
* `delegate()`

Recommended wording:

```md
This directive system uses `helpers.js` for signal-shape detection, safe event binding, escaping, and cooperative work slicing.
```

Important boundary:

```md
`helpers.js` does not parse directive syntax, compile templates, track directive ownership, or define directive lifecycle hooks.
```

---

## **4.3 Rendering and hydration flows**

A renderer or hydration layer may rely on:

* `timeSlice()`
* `nextFrame()`
* `microtask()`
* `escapeHtml()`
* `escapeAttr()`
* `qsa()`
* `measure()`

Recommended wording:

```md
This rendering layer uses `helpers.js` for cooperative rendering slices, safe string output, and timing instrumentation.
```

Important boundary:

```md
`helpers.js` does not reconcile DOM trees, diff nodes, hydrate markup, or morph HTML by itself.
```

---

## **4.4 Router and navigation systems**

A router may rely on:

* `delegate()`
* `safeUrl()`
* `on()`
* `Ring()`
* `LRU()`
* `measure()`

Recommended wording:

```md
This router may use `delegate()` for link interception and `safeUrl()` for baseline URL scheme filtering.
```

Important boundary:

```md
`helpers.js` does not implement routing, route matching, history management, guards, prefetching, or scroll restoration.
```

---

## **4.5 Caching and resource modules**

A cache/resource module may rely on:

* `LRU()`
* `Ring()`
* `memoWeak()`
* `stableStringify()`
* `sleep()`
* `measure()`

Recommended wording:

```md
This cache module uses `helpers.js` for small bounded caches, deterministic debug serialization, and timing utilities.
```

Important boundary:

```md
`helpers.js` does not persist data, synchronize offline queues, manage IndexedDB, or define cache invalidation policy.
```

---

# **5. Documentation Reuse Rules**

When documenting another RawNode Reactive module, do **not** copy the full `helpers.js` documentation into that module’s docs.

Instead:

## **5.1 Briefly mention the helper dependency**

```md
This module imports `timeSlice()` from `helpers.js` to avoid blocking the main thread during large updates.
```

## **5.2 Explain only the behavior relevant to that module**

```md
The renderer passes a generator to `timeSlice()`. Each `yield` creates a safe checkpoint where rendering may pause before continuing.
```

## **5.3 Link or refer to the dedicated helpers documentation**

```md
For full scheduling semantics, see the `helpers.js` documentation, Chapter 4.
```

## **5.4 Do not re-document unrelated helpers**

If a module only uses `safeUrl()`, do not include reference sections for `LRU()`, `Ring()`, `memoWeak()`, etc.

---

# **6. Recommended Cross‑Reference Phrases**

Use these snippets to keep docs consistent across the ecosystem.

## **6.1 Scheduling**

```md
Work is represented as an iterator/generator and driven by `timeSlice()`. The generator performs the actual work; `timeSlice()` only advances it and yields between slices.
```

## **6.2 Shared scheduler policy**

```md
When no per-call options are supplied, scheduling uses the shared helpers policy: `{ mode, sliceMs }`.
```

## **6.3 SSR-safe DOM**

```md
DOM helpers from `helpers.js` degrade safely when `document` is unavailable, returning no-op cleanup functions or empty results.
```

## **6.4 Event cleanup**

```md
Event helpers return disposer functions. Store those disposers and call them during teardown.
```

## **6.5 Escaping**

```md
Text inserted into string-built HTML should be escaped with `escapeHtml()` or inserted through DOM APIs like `textContent`.
```

## **6.6 URL handling**

```md
`safeUrl()` blocks unsupported URL schemes but does not enforce same-origin policy. Use a stricter wrapper when same-origin navigation is required.
```

---

# **7. Integration Checklist for Dependent Modules**

Use this checklist when a module imports from `helpers.js`.

| Area       | Question                                               | Expected answer                   |
| ---------- | ------------------------------------------------------ | --------------------------------- |
| Imports    | Are imported helpers actually used?                    | Yes                               |
| Scheduling | If using `timeSlice()`, is work generator-based?       | Yes                               |
| Scheduling | Are yield points frequent enough?                      | Yes                               |
| Policy     | Does the module override global policy unnecessarily?  | Prefer no                         |
| DOM        | Does DOM code tolerate SSR?                            | Yes                               |
| Events     | Are cleanup functions stored and called?               | Yes                               |
| Delegation | Does delegated code call `preventDefault()`?           | If yes, pass `{ passive: false }` |
| Safety     | Is user text escaped or assigned via `textContent`?    | Yes                               |
| URLs       | Is `safeUrl()` wrapped if stricter policy is required? | Yes                               |
| Caching    | Are `LRU()` / `Ring()` capacities bounded?             | Yes                               |
| Debugging  | Is `stableStringify()` redacted for sensitive data?    | Yes                               |

---

# **8. Example: Correctly Documenting a Dependent Module**

Suppose a module imports:

```js
import {
  timeSlice,
  delegate,
  safeUrl,
  Ring,
} from "./helpers.js";
```

A correct dependency section might look like this:

```md
## Dependency Notes

This module imports a small set of primitives from `helpers.js`:

| Helper | Purpose in this module |
|---|---|
| `timeSlice()` | Drives generator-based work in cooperative chunks |
| `delegate()` | Intercepts matching descendant events through one root listener |
| `safeUrl()` | Applies a baseline URL scheme allow-list before navigation |
| `Ring()` | Stores a bounded recent event history for debugging |

`timeSlice()` does not execute queued functions automatically. The module’s generator performs the work and yields at safe checkpoints.

`safeUrl()` is a scheme allow-list, not a same-origin policy. This module applies additional origin checks before performing navigation.
```

This is accurate because it:

* documents only the helpers actually imported
* explains the relevant sharp edges
* avoids claiming behavior from unverified modules
* keeps `helpers.js` as the dependency, not the subject

---

# **9. Example: Incorrect Dependent Module Documentation**

Avoid this style:

```md
This module uses helpers.js, which provides routing, hydration, global event buses, DOM morphing, state persistence, XSS sanitization, and full URL validation.
```

Why it is wrong:

* `helpers.js` does not provide routing.
* It does not hydrate.
* It does not emit global events.
* It does not morph DOM.
* It does not persist state.
* It does not sanitize rich HTML.
* It does not fully validate URLs.

Correct replacement:

```md
This module imports selected primitives from `helpers.js` for scheduling, safe event cleanup, string escaping, URL scheme filtering, and small cache support.
```

---

# **10. Maintaining Documentation Consistency**

When updating this documentation or writing docs for modules that consume `helpers.js`, keep terminology consistent.

## **10.1 Preferred terms**

| Use this term                   | Meaning                                              |
| ------------------------------- | ---------------------------------------------------- |
| “cooperative scheduling”        | Work voluntarily yields between slices               |
| “time-sliced work”              | Iterator/generator work driven by `timeSlice()`      |
| “yield checkpoint”              | A `yield` in user work where `timeSlice()` can pause |
| “DOM-lite”                      | Minimal guarded DOM helpers, not a full DOM library  |
| “scheme allow-list”             | What `safeUrl()` actually performs                   |
| “heuristic signal detection”    | What `isSignal()` actually performs                  |
| “disposer” / “cleanup function” | Function returned by `on()` / `delegate()`           |

---

## **10.2 Avoid these terms unless carefully qualified**

| Avoid / qualify                   | Why                                                        |
| --------------------------------- | ---------------------------------------------------------- |
| “sanitizer”                       | `escapeHtml()` escapes; `safeUrl()` filters schemes        |
| “task queue”                      | `timeSlice()` does not execute queued functions            |
| “global attach”                   | This file exports a bundle but does not attach it globally |
| “deep merge”                      | `deepMergeShallowLeaf()` is depth-limited                  |
| “strict signal type guard”        | `isSignal()` is heuristic                                  |
| “true idle scheduling everywhere” | `idle()` falls back when `requestIdleCallback` is absent   |

---

# **11. Optional Addendum Summary**

This addendum completes the ecosystem-facing documentation for `helpers.js`.

The core guidance is:

1. **Reference helpers precisely.**
2. **Do not overclaim.**
3. **Document only the imported helpers relevant to the dependent module.**
4. **Preserve the module boundary: helpers are primitives, not higher-level systems.**
5. **Call out sharp edges at the integration point.**

`helpers.js` is strongest when other modules treat it as a stable toolbox:

```txt
Import only what you need.
Compose intentionally.
Document the boundary.
Clean up after yourself.
```

---

Reply: **“Begin Chapter 22”** to continue with additional optional appendices.

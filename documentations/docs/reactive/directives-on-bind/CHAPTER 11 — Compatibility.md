# **RawNode Reactive — resources/assets/js/reactive/libs/directives-on-bind.js Documentation**

## **CHAPTER 11 — Compatibility**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Compatibility Overview**

This module is a **browser-first directive binder** for:

* `r-on` style event wiring (`ron`)
* `r-bind` style DOM/property/attribute wiring (`rbind`)
* per-node cleanup (`disposeOnBind`)
* a legacy subtree scanner (`compileOnBind`) 

### ✅ Confirmed runtime intent (from code)

* Designed to run in a DOM environment (Elements, attributes, event listeners, classList, dataset, etc.). 
* Uses modern JS primitives (`WeakMap`, `Map`, `Set`, microtasks). 

### Practical stance

* **Supported:** evergreen browsers (Chrome/Edge/Firefox/Safari modern).
* **Conditionally supported:** SSR/Node *only* if you provide a DOM shim (JSDOM-like) and avoid calling bindings before globals exist.
* **Not supported:** legacy browsers without modern event options / collections / WeakMap.

---

# **2. Module Format & Build Expectations**

## **2.1 ESM-only exports**

This file uses native ESM:

```js
export function ron(...) { ... }
export function rbind(...) { ... }
```

✅ Confirmed. 

### What that means

* **Browser:** load via `<script type="module">` or via bundler.
* **Bundlers:** standard ESM ingestion works (Vite/Rollup/Webpack-esm/etc.).

> Note
> This module does **not** ship its own UMD wrapper in the provided source. If you need classic `<script>` (non-module) usage, you’ll need a bundling step that outputs a compatible format.

---

## **2.2 External runtime symbols required**

This file references:

* `rxEffect(...)`
* `isSignal(...)`

…but does not define or import them.

✅ Confirmed: they are referenced identifiers, not declared in this file. 

### Compatibility requirement

Your runtime must provide these symbols (imported, bundled-in, or otherwise in-scope), or the module will throw at runtime when calling them.

> ⚠️ Needs verification
> Whether “globals on `window/globalThis`” are visible to this module depends on your bundler and how it scopes modules. The code itself only tells us the identifiers must exist at evaluation/runtime.

---

# **3. Browser Platform Requirements**

Below is what the module uses, and what it falls back to.

## **3.1 Core DOM & Element APIs**

| Feature / API                                        | Used for                           |                Required? | Fallback?                                                       |
| ---------------------------------------------------- | ---------------------------------- | -----------------------: | --------------------------------------------------------------- |
| `Element.addEventListener/removeEventListener`       | `ron` binding                      |                      Yes | No                                                              |
| `Element.classList`                                  | `rbind('class', ...)`              |                      Yes | No                                                              |
| `Element.style` + `style.setProperty/removeProperty` | `rbind('style', ...)`              |                      Yes | Partial (string mode sets `cssText`)                            |
| `Element.dataset`                                    | `dataset.*` binding                |                      Yes | No                                                              |
| `Element.setAttribute/removeAttribute`               | attr + aria bindings               |                      Yes | No                                                              |
| `Node.contains`                                      | `outside` modifier logic           |                      Yes | No                                                              |
| `Document.activeElement` + input selection APIs      | preserving cursor on `value` binds | No (but highly expected) | Soft fallback (selection preservation skipped if not available) |

✅ Confirmed usage across binders and event modifiers. 

---

## **3.2 Event options object support**

The module passes **options objects** like:

* `{ passive, capture, once }`

✅ Confirmed. 

### Compatibility implication

Old browsers that only accept the legacy boolean capture argument may:

* ignore `passive` / `once`
* or behave inconsistently

> Tip
> If you must support very old browsers, transpilation is not enough—you’d need event options polyfills or alternate code paths.

---

## **3.3 Shadow DOM support**

The delegated dispatcher and the `outside` modifier use:

* `event.composedPath()` when available
* otherwise a parent-chain fallback

✅ Confirmed. 

### What you can expect

* In Shadow DOM contexts, `composedPath()` improves correctness for delegation and outside-click handling.
* Without it, the fallback walks `parentNode`, which can be “good enough” for light DOM but may be less precise across shadow boundaries.

---

# **4. Scheduling & Non-Blocking Modes**

This module internally batches DOM writes and binding work via a cooperative queue.

## **4.1 Microtask queue support**

It prefers `queueMicrotask` and falls back to:

```js
(fn) => Promise.resolve().then(fn).catch(() => {})
```

✅ Confirmed. 

### Compatibility implication

* Requires `Promise` support.
* `queueMicrotask` is optional.

---

## **4.2 requestAnimationFrame support**

It prefers `requestAnimationFrame` and falls back to `setTimeout(fn, 0)`.

✅ Confirmed. 

### When this matters

* If you set non-blocking mode to `"raf"`, you get frame-aligned flushes when RAF exists.
* Otherwise `"raf"` behaves like a macrotask fallback.

---

## **4.3 requestIdleCallback support (optional)**

Idle scheduling exists only if `requestIdleCallback` exists.

* If you call `setNonBlockingMode('idle')` but `requestIdleCallback` is missing, it falls back to `'microtask'`.

✅ Confirmed. 

> 🧪 Experimental / optional
> `idle` mode depends on platform support and browser heuristics for idle time. Use it when you explicitly want “best-effort background updates,” not for critical UI interactions.

---

# **5. SSR / Node Compatibility**

## **5.1 SSR-safe?**

**No, not generally.** This file is fundamentally DOM-binding code.

### ✅ Confirmed hazards

* Delegation wiring ultimately calls `addEventListener` on `(root || document)`. If `document` is not defined and no root exists, referencing `document` can crash. 
* `rbind` writes to DOM APIs (`textContent`, properties, attributes). 

### ✅ Confirmed limited safety behavior

* Some checks are guarded (e.g., `DEFAULT_ROOT` uses `typeof document !== 'undefined' ? document : null`). 
* `compileOnBind(root, ctx)` returns a no-op if `root` is not an Element (`nodeType === 1`) or Fragment (`nodeType === 11`). 

## **5.2 What *is* viable in SSR contexts**

If you have a DOM shim (like JSDOM) and you create real `Element` instances:

* `rbind` can run against those elements
* `ron` can attach handlers if the shim supports events

> ⚠️ Needs verification
> Exact behavior depends on the DOM shim’s completeness (event model, dataset, classList, etc.). The module itself does not include SSR-adaptation layers.

---

# **6. Compatibility in RawNode / Hydration Workflows**

## **6.1 Hydration-friendly design**

This module does not create or replace DOM wholesale; it binds onto existing nodes:

* event wiring via delegation/direct listeners
* property/attribute/text/class/style writes via `rbind`
* cleanup via `disposeOnBind` 

### Recommended usage in isomorphic apps

* Run `compileOnBind(appRoot, ctx)` **only on trusted SSR output** after hydration/mount.
* Prefer direct `ron/rbind` calls in modern compilation pipelines; keep `compileOnBind` for legacy back-compat. 

---

## **6.2 DOM morphing engines & lifecycle**

If your framework/router replaces subtrees (morph/patch):

* You must call `disposeOnBind(el)` (or the `unbind()` returned by `compileOnBind`) on nodes that are removed.
* Otherwise, delegated event target sets may retain references longer than expected. 

---

# **7. WordPress and “Embedded Widget” Constraints**

When embedding RawNode Reactive widgets into WordPress pages (or similar CMS environments), typical constraints are:

* scripts may load late or in unpredictable order
* multiple libraries may share the page
* DOM may be partially replaced by other plugins

### Compatibility recommendations

1. **Scope event delegation to your widget root**

   ```js
   import { setEventDelegationRoot } from "./directives-on-bind.js";
   setEventDelegationRoot(document.getElementById("my-widget"));
   ```

   ✅ Confirmed API. 

2. **Dispose on teardown**

   * If your widget can be removed/re-rendered, explicitly dispose:

   ```js
   import { disposeOnBind } from "./directives-on-bind.js";
   disposeOnBind(widgetRootEl);
   ```

   ✅ Confirmed API. 

3. **Prefer ESM-friendly loading**

   * WordPress can serve ESM, but many setups still rely on bundling.
   * Bundle this module if your target environment cannot reliably use `<script type="module">`.

---

# **8. Compatibility Gotchas (Quick List)**

* **Delegated events may not show as listeners on elements in DevTools** (listener is on the root). ✅ Confirmed by design. 
* **Some events don’t bubble (`focus`, `blur`)** → use `{ capture:true }` to make delegation work for them. ✅ Confirmed: delegation supports capture. 
* **Passive default for scroll/gesture events** can prevent `preventDefault()` in delegated mode for certain event types. ✅ Confirmed passive allowlist exists. 
* **`idle` mode only works when `requestIdleCallback` exists** (otherwise forced back to microtasks). ✅ Confirmed. 
* **Requires modern JS features** (`WeakMap`, `Map`, `Set`, `Promise`). ✅ Confirmed usage. 

---

# **9. Summary**

`directives-on-bind.js` is compatible with modern, evergreen browsers and typical RawNode Reactive hydration flows.

To stay in the “supported” zone:

* run it in real DOM environments
* provide `rxEffect` and `isSignal` in your build/runtime
* scope delegation roots for embedded apps
* dispose bindings when nodes are removed

That’s the compatibility contract this module actually enforces in code. 

---

Reply: **“Begin Chapter 12”** to continue.

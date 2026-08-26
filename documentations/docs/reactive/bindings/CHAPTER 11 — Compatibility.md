# **RawNode Reactive Bindings — `resources/assets/js/reactive/libs/bindings.js` Documentation**

## **CHAPTER 11 — Compatibility**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Compatibility Overview**

`bindings.js` is designed to be **build-free and dependency-free**, but it is still a **DOM-writing runtime module**: it schedules effects and applies **property/attribute/class/style** mutations onto real `Element` nodes. ✅ Confirmed. 

That makes compatibility mostly about:

* **Where you run it** (browser vs SSR vs tests)
* **Which APIs exist** (ES Modules, `Promise`, `Set`, `classList`, `dataset`, `requestAnimationFrame`, etc.)
* **How you load it** (ESM import vs “global namespace” access)

`bindings.js` includes small fallbacks for timing/scheduling APIs (microtask/RAF/idle), and exposes an **idempotent global namespace** `globalThis.rawnodeReactiveBindings` for `<script type="module">` usage. ✅ Confirmed. 

---

# **2. Runtime Support Matrix**

The table below is the practical compatibility story, strictly derived from the source:

| Runtime / Environment                                            | Works? | Status                | Notes                                                                                                                                                     |
| ---------------------------------------------------------------- | -----: | --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Modern Browser (ES Modules)                                      |      ✅ | ✅ Confirmed           | File contains ESM imports/exports and DOM mutations.                                                                                                      |
| Browser via `<script type="module">`                             |      ✅ | ✅ Confirmed           | The IIFE publishes `rawnodeReactiveBindings` on `globalThis` for easy access.                                                                             |
| Classic `<script>` (no module support)                           |     ⚠️ | ⚠️ Needs verification | This file includes `import ...` statements; classic scripts can’t parse those. You would need a pre-bundled/no-import build (not shown here).             |
| SSR (Node without DOM) — **import only**                         |     ⚠️ | ⚠️ Needs verification | Most top-level code avoids `document` access, but importing is not the same as safely *executing bindings*. DOM APIs are required when you call binders.  |
| SSR (Node without DOM) — calling `bind(() => …)` legacy overload |      ❌ | ✅ Confirmed           | Calls `document.createTextNode("")` without a guard.                                                                                                      |
| Tests with DOM shim (JSDOM / happy-dom)                          |      ✅ | ⚠️ Needs verification | Should work if DOM constructors/properties exist; still subject to the shim’s completeness (selection APIs, `dataset`, etc.).                             |

> Warning
> The **legacy overload** `bind(() => ...)` is **browser-only** unless your SSR/test runtime defines `document.createTextNode`. ✅ Confirmed. 

---

# **3. Required JavaScript Features**

Because the module is ESM-first and uses modern language features, your environment must support (or transpile/polyfill) at least:

### **Hard requirements (parsing/runtime)**

* **ES Modules** (`import`/`export`) ✅ Confirmed. 
* `Promise` (used for microtask fallback) ✅ Confirmed. 
* `Set` (class diffs, plugin registry) ✅ Confirmed. 

### **Soft requirements (performance/quality; module has fallbacks)**

* `queueMicrotask` (preferred; falls back to `Promise.resolve().then`) ✅ Confirmed. 
* `performance.now()` (preferred; falls back to `Date.now()`) ✅ Confirmed. 

---

# **4. Required DOM & Web Platform APIs**

Bindings are fundamentally **DOM write operations**, so these must exist for actual binding work:

### **Core DOM**

* `Element` nodes (module checks `nodeType === 1` before applying) ✅ Confirmed. 
* `setAttribute`, `removeAttribute`, `setAttributeNS`, `removeAttributeNS` ✅ Confirmed. 

### **Common element capabilities**

* `classList.add/remove` ✅ Confirmed (used by `classMap`) 
* `element.style.*` (`cssText`, `setProperty`, `removeProperty`) ✅ Confirmed (used by `styleMap`) 
* `element.dataset` ✅ Confirmed (used by `dataset()` and `bind("dataset.*")`) 

### **Form-related APIs (for `prop("value")` caret safety)**

* `HTMLInputElement` / `HTMLTextAreaElement`-like objects with `.value` ✅ Confirmed. 
* Optional selection APIs: `.selectionStart`, `.selectionEnd`, `.setSelectionRange()` (guarded; best-effort) ✅ Confirmed. 

> Note
> Caret preservation is **best-effort**. If a DOM shim doesn’t implement selection APIs, `bindings.js` will just skip preserving the selection (it is wrapped in `try/catch`). ✅ Confirmed. 

---

# **5. Scheduler Compatibility**

## **5.1 Supported scheduler modes**

Bindings schedule DOM writes via a cooperative scheduler that supports three modes:

* `microtask` (default)
* `raf`
* `idle` (only if `requestIdleCallback` exists)

✅ Confirmed. 

`idle` is only accepted if the environment supports `requestIdleCallback`; otherwise `setBindingScheduler({ mode: "idle" })` will **not** switch you into idle mode. ✅ Confirmed. 

## **5.2 Fallback behavior (important for older browsers & test shims)**

| API                     | Used for                    | If missing                               | Result                                   |
| ----------------------- | --------------------------- | ---------------------------------------- | ---------------------------------------- |
| `queueMicrotask`        | microtask scheduling        | fallback to `Promise.resolve().then(fn)` | still works ✅                            |
| `requestAnimationFrame` | `raf` mode, `postMeasure()` | fallback to `setTimeout(fn, 0)`          | works, less smooth ✅                     |
| `requestIdleCallback`   | `idle` mode                 | `idle` mode cannot be enabled            | falls back to microtask/previous mode ✅  |
| `performance.now`       | timing/metrics              | fallback to `Date.now()`                 | still works ✅                            |

> Tip
> If you’re testing in JSDOM and see weird timing behavior, prefer `microtask` mode explicitly:
>
> ```js
> import { setBindingScheduler } from "./bindings.js";
> setBindingScheduler({ mode: "microtask", sliceMs: 7, defaultPriority: "normal" });
> ```

## **5.3 Directives alignment (RawNode Reactive integration)**

At module initialization time, `bindings.js` reads the directives scheduler policy (`mode` and `budgetMs`) and uses that to seed its defaults (binding slice budget defaults to ~7ms). ✅ Confirmed. 

> Note
> `bindings.js` **copies** the directives policy into its own scheduler defaults during initialization. If your app changes the directive scheduler policy later, you should also call `setBindingScheduler(...)` to keep them aligned. ✅ Confirmed (policy read at init); alignment strategy is best-practice. 

---

# **6. SVG / Namespaced Attribute Compatibility**

`attr()` supports a minimal namespace mapping for colon-prefixed attributes:

* `xlink:*` → `http://www.w3.org/1999/xlink`
* `xml:*` → `http://www.w3.org/XML/1998/namespace`

✅ Confirmed. 

This is enough for common SVG patterns like `xlink:href` (legacy SVG linking) while still working for normal HTML attributes.

> Warning
> Only `xlink:*` and `xml:*` are recognized. Anything else is treated as a normal attribute name. ✅ Confirmed. 

---

# **7. Loading Modes and Global Namespace**

## **7.1 ESM import (recommended)**

```js
import { bind, text, classMap } from "./bindings.js";
```

This is the primary, most predictable loading model. ✅ Confirmed by the presence of ESM exports. 

## **7.2 `<script type="module">` + global namespace**

Even when imported as a module, `bindings.js` publishes a global namespace:

* `globalThis.rawnodeReactiveBindings`

✅ Confirmed. 

Example:

```html
<script type="module">
  import "/assets/js/reactive/libs/bindings.js";

  const { bind, text } = globalThis.rawnodeReactiveBindings;

  const state = { msg: () => "Hello" }; // getter example
  const el = document.querySelector("#out");

  text(el, state.msg);
</script>

<div id="out"></div>
```

## **7.3 Idempotency / multiple loads**

If the namespace already exists, the module does **not** overwrite it. ✅ Confirmed. 

That reduces risk in CMS environments (including WordPress-like setups) where scripts can be enqueued multiple times.

---

# **8. Summary**

Compatibility-wise, `bindings.js` is intentionally conservative:

* **Runs in any modern browser that supports ES Modules**
* **Degrades gracefully** when timing APIs are missing (microtask/RAF fallbacks)
* Requires **real DOM Elements** to actually apply bindings
* The **legacy overload** `bind(() => …)` is **not SSR-safe** without a DOM

Core implementation anchors: scheduler fallbacks and env shims ✅, scheduler mode switching ✅, legacy overload DOM requirement ✅, global exposure ✅.

---

### Source Files

* `resources/assets/js/reactive/libs/bindings.js` 
* `resources/assets/js/reactive/libs/directives.js` (scheduler policy integration) 
* `resources/assets/js/reactive/libs/effect-shim.js` (effect/deferEffects integration) 

---

Reply: **“Begin Chapter 12”** to continue.

# **RawNode Reactive — `resources/assets/js/reactive/libs/domx.js` Documentation**

## **CHAPTER 11 — Compatibility**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Compatibility Goals (What DomX Tries to Guarantee)**

`domx.js` is intentionally designed to be:

* **Build-free in modern browsers** (ES modules, ES2020+ syntax)
* **Defensive in mixed environments** (feature detection + no-throw event bus + fallbacks)
* **Composable inside RawNode Reactive** (cooperates with `helpers.js` scheduling policy and optionally syncs with `directives.js`) 

That said, `domx.js` is a **DOM library**. It can be *imported* in non-DOM environments (SSR/Node) in many cases, but **most DOM-mutating methods require a real `document`**. 

---

# **2. Runtime Environments**

## **2.1 Browser (Primary / Supported)** ✅ Confirmed

DomX is written for the browser:

* Uses DOM APIs (`document`, `Element`, `Node`, `querySelectorAll`, `classList`, `dataset`, etc.)
* Uses browser schedulers (`queueMicrotask`, `requestAnimationFrame`, `requestIdleCallback` when available)
* Uses browser observers (`MutationObserver`, `IntersectionObserver` when available)
* Uses native event facilities (`addEventListener`, `CustomEvent`) 

### Minimum expectation (practical)

* **Evergreen browsers** with ES2020 + standard DOM APIs.

> Note
> DomX **does not require** a virtual DOM, a compiler, or any framework runtime beyond its own imports. It operates directly on real DOM nodes. 

---

## **2.2 SSR / Node (Import-safe with constraints)** ⚠️ Needs correct usage

DomX includes some guards like:

* `HAS_DOC = typeof document !== "undefined" && !!document`
* selector path `toArray(...)` returns `[]` when there is no document
* `configureDomxAutoDispose(...)` returns `false` if no DOM / no MutationObserver 

However:

* Many operations create nodes (`document.createTextNode`, `document.createElement("template")`, etc.)
* Many methods assume DOM globals exist (`window` is referenced in `.onIntersect(...)`) 

### SSR rule of thumb

* ✅ You may import DomX on the server **if you never call DOM-touching methods**
* ✅ You may safely reference exported functions that only update scheduler policy (as long as they don’t touch `document`)
* ❌ Do not call `$()`, `.append()`, `.html()`, `.bindList()`, etc. without a DOM implementation

### SSR-safe import pattern (recommended)

```js
// server.js (or SSR entry)
let $ = null;

export async function getDomx() {
  if (typeof window === "undefined" || typeof document === "undefined") return null;
  if ($) return $;
  const mod = await import("./domx.js");
  $ = mod.default;
  return $;
}
```

> Tip
> If you run SSR with a DOM shim (like JSDOM), DomX may work, but performance characteristics and some observers (e.g. `MutationObserver`, `IntersectionObserver`) may behave differently or be absent.

---

## **2.3 RawNode / WordPress / “Script tag” environments** ✅ Confirmed (with module loading)

DomX is an ES module file. Practically, that means:

* Use `<script type="module">` in the browser, **or**
* Use a bundler that preserves ESM imports

DomX also publishes a small global bridge for plugin ecosystems:

* `globalThis.__DX__` (or `window.__DX__`)
* `globalThis.__DOMX__` aliasing `__DX__` 

This helps when:

* you want **plugin extensions to queue** before DomX loads
* you want devtools or instrumentation to find the active DomX namespace

---

# **3. JavaScript Language Requirements (ES2020+)**

DomX uses modern syntax/features, including:

* ES modules (`import/export`)
* Dynamic `import("./directives.js")` for optional policy sync
* Optional chaining (`?.`) and nullish coalescing (`??`)
* `Map`, `Set`, `WeakMap`
* `Promise` + microtasks 

### What this implies

* Legacy browsers that lack ESM or dynamic import will require transpilation/polyfills.
* In modern browsers, DomX runs natively as-is.

---

# **4. Browser Feature Matrix**

Below is a compatibility matrix derived directly from the module’s feature detection and call sites.

| Feature / API                     | Where DomX uses it                         |                                     Required? | Fallback / Behavior                                                                                 |
| --------------------------------- | ------------------------------------------ | --------------------------------------------: | --------------------------------------------------------------------------------------------------- |
| `document`, `Element`, `Node`     | Nearly all DOM ops                         |                         **Yes** (for DOM use) | Some selection paths return empty when `document` is missing                                        |
| `querySelectorAll`                | `$()`, `.find()`                           |                           Yes (for selectors) | If scope can’t query, returns `[]`                                                                  |
| `queueMicrotask`                  | scheduling (`qMicro`)                      |                                            No | Falls back to `Promise.resolve().then(fn)`                                                          |
| `requestAnimationFrame`           | pipeline scheduling, default pipeline mode |                                            No | Falls back to microtasks for pipeline, or policy chooses microtask                                  |
| `requestIdleCallback`             | optional scheduling mode                   |                                            No | Falls back to microtasks if not available                                                           |
| `MutationObserver`                | auto-dispose                               |                                            No | `configureDomxAutoDispose()` returns `false` if absent                                              |
| `IntersectionObserver`            | `.onIntersect(...)`                        |                                            No | Method becomes a no-op if not supported *(but note: it checks `"IntersectionObserver" in window`)*  |
| Web Animations API (`el.animate`) | `.animate(...)`                            |                                            No | If `el.animate` missing, does nothing                                                               |
| `CustomEvent`                     | `.trigger(...)`                            |                                            No | Wrapped in `try/catch`; will silently do nothing on failure                                         |
| `template` element                | `toNode(..., { unsafe:true })`             | **Effectively yes** for unsafe HTML insertion | Uses `<template>.innerHTML` to parse; no alternative parser in DomX                                 |

---

# **5. Scheduling Compatibility**

DomX coordinates with scheduling in two places:

## **5.1 DomX “policy” scheduler (cooperative work)** ✅ Confirmed

* Internal `POLICY = { mode, sliceMs }`
* Configurable via `configureDomxScheduler({ mode, sliceMs })`
* Attempts to keep `helpers.js` policy in sync by calling `setHelpersPolicy(...)`

### Supported modes

* `"microtask"`
* `"raf"`
* `"idle"` 

## **5.2 Pipeline scheduler (measure → mutate)** ✅ Confirmed

DomX includes a FastDOM-like queue:

* `measure(fn)` queues reads
* `mutate(fn)` queues writes
* `flushDomxPipeline()` drains reads then writes
* Scheduling mode defaults to `"raf"` when available, otherwise `"microtask"` 

> Tip
> If you need DomX to behave predictably in an embedded environment (WordPress admin, webviews), set the pipeline to `"microtask"` to avoid reliance on rAF timing:
>
> ```js
> import { configureDomxPipeline } from "./domx.js";
> configureDomxPipeline({ mode: "microtask", sliceMs: 7 });
> ```

---

# **6. Directive System Interop (Optional Integration)**

DomX performs an **optional dynamic import** of `./directives.js` at module load:

* If that module exports `getDirectiveSchedulerPolicy()`, DomX reads `{ mode, budgetMs }`
* If present, DomX updates its own `POLICY.mode` and `POLICY.sliceMs` accordingly, and tries to sync helpers policy via `setHelpersPolicy(...)`

### What this means for compatibility

* If you ship **DomX + directives**, they will tend to converge on the same cooperative scheduling budget.
* If you ship **DomX alone**, it still works; it just won’t auto-sync from directives.

> Note
> This is intentionally “best-effort” and never throws (errors are swallowed). 

---

# **7. Global Bridge Compatibility (`__DX__` / `__DOMX__`)**

At the end of the module, DomX publishes a global bridge:

* `__DX__` holds:

  * `proto`: the `DomX.prototype` reference (published once)
  * `wait`: queued functions that receive the prototype to patch
  * `domx`: the active `domx` namespace object
* `__DOMX__` aliases the same structure 

## **7.1 Why this matters**

This bridge enables plugin/extender code to run in any load order:

### Patch-before-load example (classic CMS scenario)

```html
<script>
  // Runs before domx.js is loaded.
  window.__DX__ = window.__DX__ || { proto: null, wait: [], domx: null };
  window.__DX__.wait.push((proto) => {
    proto.flash = function () {
      return this.addClass("flash").cleanup(() => this.removeClass("flash"));
    };
  });
</script>

<script type="module" src="/resources/assets/js/reactive/libs/domx.js"></script>
```

When DomX loads, it flushes `wait[]` into `DomX.prototype`. 

## **7.2 Multi-version warning**

Because `proto` is only assigned once (`if (!G.__DX__.proto) ...`), loading multiple DomX versions can create mismatches where:

* `__DX__.proto` points to an older prototype
* `__DX__.domx` may be overwritten by the last-loaded module

> Warning
> Avoid shipping multiple versions of `domx.js` on the same page. If you must, isolate them (iframe, separate realm) or ensure only one publishes the bridge. 

---

# **8. Practical Compatibility Checklist**

Use this checklist when deploying DomX into a real environment:

## **8.1 If you are in a modern browser**

* ✅ Load as ESM (`type="module"` or via bundler)
* ✅ You’re good to go

## **8.2 If you need auto-cleanup for “DOM removed outside DomX”**

* ✅ Ensure `MutationObserver` exists
* ✅ Call:

  ```js
  import { configureDomxAutoDispose } from "./domx.js";
  configureDomxAutoDispose({ enabled: true });
  ```
* If it returns `false`, your environment can’t support auto-dispose. 

## **8.3 If you need `.onIntersect()`**

* ✅ Ensure `IntersectionObserver` exists
* ✅ Ensure a real `window` global exists (don’t call this in SSR) 

## **8.4 If you need non-blocking large list updates**

* ✅ Ensure `helpers.js` is present (it is a direct import)
* ✅ Prefer configuring slice budgets consistent with your app:

  ```js
  import { configureDomxScheduler } from "./domx.js";
  configureDomxScheduler({ mode: "idle", sliceMs: 8 });
  ```

---

# **9. Summary**

DomX compatibility is built around a simple truth:

* **DomX is a DOM-first library** (browser is the primary runtime). 
* It uses **feature detection** and **best-effort fallbacks** for scheduling, observers, events, and animation. 
* It can be imported in SSR, but you must **avoid calling DOM APIs without a DOM**. 
* For CMS-like environments, the `__DX__` / `__DOMX__` bridge enables **load-order-agnostic extension**, but you should avoid multiple DomX versions on the same page. 

---

Reply: **“Begin Chapter 12”** to continue.

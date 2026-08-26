# **RawNode Reactive — `html.js` Documentation**

## **CHAPTER 11 — Compatibility & Runtime Environments**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **11.1 What “Compatible” Means for `html.js`**

`html.js` is **DOM-first**: it creates real DOM nodes, uses `<template>` parsing (`innerHTML` → `template.content`), scans comment anchors with a `TreeWalker`, and mounts directives into the DOM. That makes its compatibility story very clear:

* ✅ **Best fit:** modern browsers (including embedded WebViews) with ES modules and standard DOM APIs.
* ⚠️ **Possible (for tests):** Node-like environments **only if** you provide a DOM shim (e.g., JSDOM) and a `document`.
* ❌ **Not supported:** environments without a DOM (Workers, pure server-side rendering without DOM). `html.js` is not a string renderer. It compiles/binds **DOM**, not HTML strings.  

---

# **11.2 Baseline JavaScript Requirements (Language Level)**

Because `html.js` is written as an **ES module** and uses modern JS syntax and platform features, your runtime must support:

* **ES Modules** (`import` / `export`) — `html.js` imports `reactivity.js`, `effect-shim.js`, `directives.js`, `compile-all.js`, and `directives-on-bind.js`. 
* **Template literal tags** (for `html\`...``and caching against`TemplateStringsArray`)
* **WeakMap** (used as the template cache keyed by `TemplateStringsArray`) 
* **Promises / microtasks** (fallback scheduling uses `Promise.resolve().then(...)`) 
* Modern syntax including things like optional chaining in internal hooks (safe usage of `globalThis.RawNodeReactiveBus?.emit?.(...)`). 

Practical interpretation: **any modern evergreen browser** is fine; legacy browsers without ESM/WeakMap are out-of-scope.

---

# **11.3 DOM + Web API Compatibility Matrix**

`html.js` relies on a specific set of DOM APIs. Some are “hard requirements,” others have built-in fallbacks.

| Feature / API                                                                    |   Required? | Where it’s used                                                       | Fallback behavior                                                         |
| -------------------------------------------------------------------------------- | ----------: | --------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `document.createElement("template")` + `template.innerHTML` + `template.content` |           ✅ | Builds the DOM fragment from cached markup                            | None (core mechanism)                                                     |
| `DocumentFragment`                                                               |           ✅ | Template stamping (`tpl.content`), returning fragment when multi-root | None                                                                      |
| Comment nodes + `document.createTreeWalker(..., NodeFilter.SHOW_COMMENT)`        |           ✅ | Locates `<!--rnr:s i-->` / `<!--rnr:e i-->` anchors                   | None (anchors are fundamental)                                            |
| `querySelector` / `querySelectorAll`                                             |          ⚠️ | Fast attribute-hole lookup and “find all by name”                     | If selector fails, it falls back to TreeWalker + manual attribute checks  |
| `CSS.escape`                                                                     |           ❌ | Escaping attribute selector names (especially with `:`)               | If unavailable, uses a local escape fallback (`cssEsc`/`cssIdent`)        |
| `requestAnimationFrame`                                                          |           ❌ | Cooperative scheduling mode `"raf"`                                   | Falls back to microtasks if absent                                        |
| `requestIdleCallback`                                                            |           ❌ | Cooperative scheduling mode `"idle"`                                  | Falls back to microtasks if absent                                        |
| DOM node “expandos” (custom properties)                                          | ✅ (assumed) | Stores disposers on root node as `.__rnr_dispose`                     | If nodes are non-extensible, cleanup tracking can break                   |

### Why the selector fallback matters

Directive attribute names like `r-on:click` include `:`. `html.js` *tries* to use `querySelector([attr="..."])` for speed, but if the selector is invalid in a given DOM/CSS implementation, it falls back to a TreeWalker that checks attributes manually. This improves compatibility across quirky environments.  

---

# **11.4 Scheduling Compatibility (Long-Task Avoidance Across Browsers)**

`html.js` binds template holes in **chunks** to avoid long blocking tasks:

* It batches hole binding (`BATCH = 64`) and yields between chunks via `scheduleChunk(step)`. 
* `scheduleChunk` consults the shared directive scheduler policy (`getDirectiveSchedulerPolicy()`), then chooses one of:

  * `requestAnimationFrame` (mode `"raf"`)
  * `requestIdleCallback` (mode `"idle"`)
  * `Promise.resolve().then(...)` as a universal fallback (mode `"microtask"` or when APIs are missing) 

### Compatibility implication

Even if a runtime lacks `requestIdleCallback` (many browsers do), `html.js` still works—just with microtask yielding rather than true idle-time scheduling. 

---

# **11.5 SSR and Hydration Compatibility (What Works, What Doesn’t)**

## **11.5.1 `html.js` is not an SSR HTML string renderer**

Everything about `build()` assumes a live `document`:

* Creates a `<template>`
* Assigns `innerHTML`
* Extracts `template.content`
* Searches comment anchors via a DOM tree walker  

So:

* ❌ **You cannot run `html\`...`` on a server without a DOM.**
* ✅ **You can hydrate server-rendered markup in the browser** by running directive compilation over existing DOM.

## **11.5.2 Hydration model used by this stack**

The intended architecture is:

* Server outputs plain HTML (often with `r-*` attributes).
* Client runs compilation/binding over the already-existing DOM.

This aligns with the project’s own “SSR + hydrates” mental model. 

## **11.5.3 Comment-anchor caution (important for CMS sanitizers)**

`html\`...`` uses deterministic comment markers like:

* `<!--rnr:s i-->` and `<!--rnr:e i-->` for non-attribute holes  

If a pipeline **strips HTML comments** (some CMS sanitizers do), then any DOM you *expected* to keep those anchors will not be bindable via hole lookup (because the anchors will be gone).

Practical rule:

* If you’re doing SSR with a sanitizer that removes comments, **don’t depend on anchor comments**. Prefer SSR markup that uses explicit `r-*` attributes and then call compilation/hydration on the client.

---

# **11.6 Shadow DOM, Fragments, and “Non-Element Roots”**

## **11.6.1 `html()` can return a `DocumentFragment`**

If your template has **multiple top-level nodes**, `build()` returns the fragment itself; otherwise it returns the single child node. 

Compatibility implications:

* ✅ DOM insertion works (appending a fragment moves its children into the target).
* ⚠️ If an external tool expects a single `Element` root, you must handle the fragment case.

## **11.6.2 Directive compilation supports fragment-like roots**

`html.js` passes the fragment to `compileAll(...)` and friends. 

`compileAll` is designed to work on roots that are either:

* `nodeType === 1` (Element)
* `nodeType === 11` (DocumentFragment / ShadowRoot-like) 

So compiling inside a `DocumentFragment` or `ShadowRoot` style root is an expected use-case.

---

# **11.7 Loading Modes (Bundlers, `<script type="module">`, and the Global Convenience Export)**

## **11.7.1 ESM is the real loading mechanism**

Because `html.js` uses ESM imports, you must load it as a module:

```html
<script type="module">
  import { html, hydrate } from "/assets/js/reactive/libs/html.js";

  const app = html`<div>Hello</div>`;
  document.body.appendChild(app);
</script>
```

The module imports are not optional; if your environment can’t resolve them, the module won’t load. 

## **11.7.2 Global convenience namespace (`RawNodeReactiveHTML`)**

After loading, `html.js` also attaches a convenience API on `globalThis` (or `window` / `global`) so you can reference it without re-export wiring:

* `RawNodeReactiveHTML.html`
* `RawNodeReactiveHTML.h`
* `RawNodeReactiveHTML.hydrate`
* `RawNodeReactiveHTML.renderInto` 

Important nuance: this does **not** make it a classic “drop-in non-module script.” You still need to load the file as a module (or bundle it).

---

# **11.8 Router + Bus Compatibility Hooks (Optional Integrations)**

## **11.8.1 Router is optional, but supported**

`html(ctx)\`...``will forward`(ctx && ctx.router) || null`into`build(...)`, and `build(...)` forwards the router into directive mounting/compilation calls.  

So compatibility-wise:

* ✅ If you have no router: nothing breaks (router is `null`).
* ✅ If you do: provide it as `ctx.router`.

## **11.8.2 Optional global bus hooks**

`html.js` emits lifecycle events if `globalThis.RawNodeReactiveBus?.emit` exists:

* `onTemplateCreate`
* `onBindStart`
* `onBindEnd`
* `onMountNode`   

If the bus is missing, optional chaining ensures these hooks are simply skipped (no hard dependency).

---

# **11.9 Compatibility Checklist (Production Readiness)**

Use this quick checklist when deploying `html.js` into a new environment (CMS theme, WebView, embedded browser, etc.):

1. **ESM supported** (or you bundle to ESM-compatible output). 
2. `document` exists and supports:

   * `<template>` creation + `template.content` 
   * `TreeWalker` + `NodeFilter.SHOW_COMMENT` 
3. If CSP / Trusted Types are strict:

   * audit use of `innerHTML` / `htmlUnsafe()` usage (especially if injecting raw HTML). 
4. Ensure your pipeline **does not strip comment nodes** if you rely on `html\`...`` hole binding. 
5. If you rely on scheduling modes:

   * expect `requestIdleCallback` to be optional and not universally available (microtask fallback exists). 
6. Confirm DOM nodes allow expando properties for disposal tracking (`.__rnr_dispose`). 

---

Reply: **“Begin Chapter 12”** to continue.

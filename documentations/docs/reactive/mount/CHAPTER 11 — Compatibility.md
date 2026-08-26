# **RawNode Reactive — `resources/assets/js/reactive/component/mount.js` Documentation**

## **CHAPTER 11 — Compatibility**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

`mount.js` is a **browser-side component mounting runtime**. It is designed for modern RawNode Reactive frontends where components are mounted into real DOM roots, updated through the Live DOM adapter, and then bound through RawNode’s directive system.

This chapter documents compatibility across:

* browsers
* ES modules
* SSR and hydration
* RawNode / WordPress / RawPress-style environments
* optional browser APIs
* internal RawNode module integrations

The key rule is simple:

> **`mount.js` is not an SSR renderer. It is the client runtime that mounts or hydrates DOM after a browser document exists.**

---

# **2. Browser Runtime Compatibility**

## **2.1 Required browser environment**

`mount.js` assumes a real DOM environment.

It directly uses:

* `document.querySelector(...)`
* `document.createTextNode(...)`
* `document.createElement("template")`
* `Element.nodeType`
* `Element.querySelectorAll(...)`
* `slot.replaceWith(...)`
* `WeakMap`
* `Map`
* `Set`
* `Promise`

### Compatibility table

| Feature                       |             Required? | Used for                                             | Fallback?                                 |
| ----------------------------- | --------------------: | ---------------------------------------------------- | ----------------------------------------- |
| `document`                    |                 ✅ Yes | Resolving selectors, creating nodes, parsing strings | ❌ No                                      |
| DOM `Element` nodes           |                 ✅ Yes | Mount roots must be elements                         | ❌ No                                      |
| `<template>`                  |                 ✅ Yes | String → DOM conversion                              | ❌ No                                      |
| `Promise`                     |                 ✅ Yes | async render pipeline, microtask yield               | ❌ No                                      |
| `WeakMap`                     |                 ✅ Yes | root → mounted instance registry                     | ❌ No                                      |
| `Map` / `Set`                 |                 ✅ Yes | event buses, lifecycle registries                    | ❌ No                                      |
| `requestAnimationFrame`       |              Optional | `"raf"` scheduler mode                               | ✅ Falls back to microtask behavior        |
| `requestIdleCallback`         |              Optional | `"idle"` scheduler mode                              | ✅ Falls back to microtask behavior        |
| `queueMicrotask`              | Not directly required | Related modules may use it                           | Usually falls back to `Promise.resolve()` |
| `CSSStyleSheet.replace`       |              Optional | scoped styles may use constructable stylesheets      | ✅ `styleScope.js` falls back to `<style>` |
| `ShadowRoot` / `attachShadow` |              Optional | scoped style shadow mode in `styleScope.js`          | ✅ Falls back where unsupported            |

---

# **3. ES Module Compatibility**

`mount.js` is an ES module.

It uses:

```js
import { createLiveDomAdapter } from "../libs/liveDomAdapter.js";
```

and also performs a **top-level dynamic import**:

```js
let setDeferDomPolicy = null;
try {
    ({ setDeferDomPolicy } = await import("../libs/defer-dom.js"));
} catch {}
```

That means it must be loaded in an environment that supports:

* native ES modules
* top-level `await`
* dynamic `import(...)`

## **3.1 Recommended loading mode**

```html
<script type="module">
  import { mount } from "/resources/assets/js/reactive/component/mount.js";
</script>
```

## **3.2 Not compatible with classic script tags directly**

This is **not** valid:

```html
<script src="/resources/assets/js/reactive/component/mount.js"></script>
```

Use ESM instead.

> **Note**
> Some other RawNode modules expose browser globals for script-tag use.
> `mount.js` itself is best treated as a native ES module.

---

# **4. SSR Compatibility**

## **4.1 `mount.js` is not SSR-safe as an executable module**

Although RawNode Reactive supports SSR concepts elsewhere, `mount.js` itself is **not designed to run during server rendering**.

It assumes:

* `document` exists
* DOM nodes can be created
* mount roots are real `Element` instances
* string output can be parsed through `<template>.innerHTML`

So this is not appropriate on the server:

```js
// ❌ Do not run this in a plain Node.js SSR process
mount(App, "#app");
```

## **4.2 What SSR should do instead**

SSR should produce HTML on the server, then the browser should hydrate or mount it.

Conceptually:

```text
Server:
  render HTML string
  send HTML to browser

Browser:
  import mount.js
  mount(Component, "#app", { hydrate: true })
```

---

# **5. Hydration Compatibility**

## **5.1 Hydration mode exists, but has narrow semantics**

`mount()` supports:

```js
mount(App, "#app", {
  hydrate: true,
});
```

Confirmed behavior:

* `Factory.__setup(ctx.props, ctx)` still runs
* the Live DOM adapter’s `hydrate(root, ctx, ...)` path is used
* the directive pass still runs after hydration
* the returned view output is **not inserted into the DOM**

That means hydration is best described as:

> **Attach behavior to existing DOM, then compile directives.**

It is **not** a full reconciliation pass between server HTML and client-rendered output.

---

## **5.2 Good hydration use case**

```html
<div id="app">
  <input x-model="name" />
  <button r-on:click="save">Save</button>
</div>

<script type="module">
  import { mount } from "/resources/assets/js/reactive/component/mount.js";
  import { signal } from "/resources/assets/js/reactive/libs/effect-shim.js";

  const HydratedForm = {
    __rnr: { name: "HydratedForm" },

    __setup(props, ctx) {
      ctx.name = signal(props.name || "");
      ctx.save = () => console.log("Saved:", ctx.name());

      // In hydrate mode this is not inserted.
      return null;
    },
  };

  mount(HydratedForm, "#app", {
    hydrate: true,
    props: { name: "Ada" },
  });
</script>
```

## **5.3 Bad hydration use case**

```js
mount(App, "#app", {
  hydrate: true,
});
```

Where `App.__setup()` returns brand-new DOM you expect to appear.

That will not behave as expected because hydrate mode does not insert the returned view.

> **Warning**
> If you want client output to replace/morph the root contents, use normal mount mode, not `hydrate: true`.

---

# **6. Live DOM Adapter Compatibility**

`mount.js` depends on `createLiveDomAdapter(...)`.

It uses the adapter for two paths:

```js
adapter.replace(root, node, ...)
adapter.hydrate(root, ctx, ...)
```

## **6.1 Replace / morph compatibility**

Normal mount mode uses:

```js
adapter.replace(root, node, {
  schedule: MOUNT_SCHED.mode,
  ctx,
  htmlUnsafe,
  on: ...
});
```

The provided adapter implementation supports a configurable morph engine strategy:

* `"auto"`
* `"dom"`
* `"lis"`
* `"lis-async"`

The adapter chooses the available engine and falls back when optional LIS engines are missing.

## **6.2 Hydration compatibility caveat**

The provided `liveDomAdapter.js` hydration path uses the adapter’s hydrate behavior and directive application. Depending on the exact adapter/morph engine version loaded in your environment, hydration may require the Live DOM morph functions to be present.

Practical guidance:

* Ensure RawNode’s Live DOM engine is loaded before complex hydration workflows.
* Test `hydrate: true` in the target deployment environment.
* For simple directive-only hydration, keep server DOM stable and avoid expecting client view reconciliation.

---

# **7. Scheduler Compatibility**

`mount.js` supports three scheduler modes:

```js
setMountScheduler({
  mode: "microtask", // default
  sliceMs: 7,
});
```

Valid modes:

| Mode          | Requires                | Fallback behavior                      |
| ------------- | ----------------------- | -------------------------------------- |
| `"microtask"` | `Promise`               | Native default                         |
| `"raf"`       | `requestAnimationFrame` | Falls back to microtask if unavailable |
| `"idle"`      | `requestIdleCallback`   | Falls back to microtask if unavailable |

## **7.1 Browser support notes**

### `requestAnimationFrame`

Widely supported in modern browsers.

### `requestIdleCallback`

Not universally supported. `mount.js` safely falls back to a microtask-style yield when unavailable.

### `sliceMs`

Used as a cooperative budget hint. It is not a hard real-time guarantee.

---

# **8. Directive System Compatibility**

After every DOM commit, `mount.js` runs:

```js
compileAll(root, ctx);
applyDirectivesTree(root, ctx);
compileOnBind(root, ctx);
```

This means compatibility depends on the directive modules being present and correctly exported.

## **8.1 Required directive exports**

`mount.js` imports:

```js
import {
  applyDirectivesTree,
  disposeNode,
  getDirectiveSchedulerPolicy,
  setDirectiveSchedulerPolicy
} from "../libs/directives.js";

import { compileOnBind } from "../libs/directives-on-bind.js";
import { compileAll } from "../libs/compile-all.js";
```

For `mount.js` to work correctly, those modules must export the expected symbols.

## **8.2 Directive behavior across builds**

The provided full project files show a richer `directives-on-bind.js` than the empty snippet originally pasted in the user prompt. In compatible builds, `compileOnBind()` supports legacy `r-on` / `r-bind` scanning and per-node disposal.

If your build has an empty or incomplete `directives-on-bind.js`, the import may fail or `compileOnBind` may not exist.

> **Compatibility rule**
> Keep `mount.js`, `compile-all.js`, `directives.js`, `directives-on-bind.js`, `bindings.js`, and `effect-shim.js` from the same RawNode Reactive release/build.

---

# **9. Scoped Styles Compatibility**

Scoped styles are enabled through component metadata:

```js
Factory.__rnr.options.scopedStyles === true
```

When enabled, `mount.js`:

* sets `root.__rnrScope = { name: meta.name }`
* calls `processScopedStyles(root, node, meta.name)`

## **9.1 Browser features used by `styleScope.js`**

`styleScope.js` may use:

* `Document.prototype.adoptedStyleSheets`
* `CSSStyleSheet.prototype.replace`
* `<style>` fallback
* `Element.prototype.attachShadow` for shadow mode
* `requestAnimationFrame`
* `requestIdleCallback`
* `performance.now`

### Compatibility behavior

| Feature                   | If available                                | If unavailable                           |
| ------------------------- | ------------------------------------------- | ---------------------------------------- |
| Constructable stylesheets | Uses `CSSStyleSheet` + `adoptedStyleSheets` | Falls back to `<style>`                  |
| Shadow DOM                | Supports shadow mounting when requested     | Falls back to attr/global style behavior |
| Idle/RAF scheduling       | Time-sliced CSS rewriting                   | Falls back to microtask                  |

## **9.2 CSP compatibility**

`styleScope.js` can support CSP nonces, but `mount.js` calls:

```js
processScopedStyles(root, node, meta.name);
```

Because it passes only a string name, not an options object, `mount.js` does **not** pass a nonce.

If your site has strict CSP requiring nonces for inline styles:

* prefer external CSS files
* avoid component-emitted `<style scoped>` blocks
* or manually manage scoped styles with `styleScope(css, { nonce })`

---

# **10. WordPress / RawPress / CMS Compatibility**

`mount.js` works well in WordPress, RawPress, Laravel Blade-like, and CMS-rendered environments when used as a **progressive enhancement** runtime.

## **10.1 Recommended pattern: island mounting**

Server/CMS output:

```html
<div class="post-card">
  <h2>Article Title</h2>
  <div id="like-widget"></div>
</div>
```

Client mount:

```js
import { mount } from "/resources/assets/js/reactive/component/mount.js";

mount(LikeWidget, "#like-widget", {
  props: {
    postId: 123,
  },
});
```

This is compatible because:

* the server owns the static page
* RawNode Reactive owns only the widget root
* unmounting/remounting stays localized

## **10.2 Recommended pattern: hydrate server-rendered islands**

Server/CMS output:

```html
<div id="newsletter-form">
  <input x-model="email" />
  <button r-on:click="submit">Subscribe</button>
</div>
```

Client hydration:

```js
mount(NewsletterIsland, "#newsletter-form", {
  hydrate: true,
});
```

This is compatible when the server markup is already correct and trusted.

## **10.3 Avoid mounting over CMS-managed DOM unless intentional**

If WordPress/RawPress/another CMS later mutates a DOM subtree that RawNode mounted into, you can get conflicts:

* RawNode may morph the subtree
* CMS scripts may mutate the same nodes
* event listeners may be duplicated or removed unexpectedly

Best practice:

```html
<!-- Good: RawNode owns only this island -->
<div data-rnr-island id="cart-widget"></div>
```

Avoid:

```html
<!-- Risky: CMS and RawNode both mutate the same large region -->
<main id="content">...</main>
```

Unless `#content` is intentionally a RawNode-owned outlet.

---

# **11. Router / SPA / SDSPA Compatibility**

`mount.js` does not implement routing, but it is compatible with router-driven rendering.

A router can call:

```js
mount(PageComponent, outlet, {
  props: routeProps,
});
```

## **11.1 SPA compatibility**

For SPA route changes:

* use the same outlet root
* call `mount()` with the next component
* `mount()` will auto-unmount the previous instance on that root

```js
let current;

async function renderRoute(Factory, route) {
  current = mount(Factory, "#app", {
    props: { route },
  });
}
```

## **11.2 SDSPA compatibility**

For server-driven SPA fallback:

* if a client route is known, mount a component
* if unknown, let the server handle the request
* if server returns HTML, morph/hydrate through the Live DOM adapter or a higher-level router

`mount.js` is compatible with this pattern but does not fetch pages itself.

---

# **12. Import Path Compatibility**

The documented module path is:

```txt
resources/assets/js/reactive/component/mount.js
```

It imports internal modules relative to itself:

```js
../libs/liveDomAdapter.js
../libs/compile-all.js
../libs/directives.js
../libs/directives-on-bind.js
../libs/bindings.js
../libs/effect-shim.js
./styleScope.js
./plugins.js
```

## **12.1 Path constraints**

If you move `mount.js`, you must preserve or rewrite these import paths.

This matters in:

* Laravel asset pipelines
* WordPress plugin asset folders
* Vite/Rollup builds
* static deployments with import maps

## **12.2 Import map example**

```html
<script type="importmap">
{
  "imports": {
    "@rnr/component/mount": "/resources/assets/js/reactive/component/mount.js"
  }
}
</script>

<script type="module">
  import { mount } from "@rnr/component/mount";
</script>
```

---

# **13. Bundler Compatibility**

`mount.js` is build-free, but it can still be bundled.

## **13.1 Bundler requirements**

A bundler must support:

* ESM syntax
* top-level `await`
* dynamic import
* preserving browser globals (`document`, `window`, `requestAnimationFrame`, etc.)

## **13.2 Recommended bundler behavior**

For best compatibility:

* do not transpile away native ESM unless required
* keep internal module boundaries intact
* avoid server-side evaluation of `mount.js`
* mark it as client-only in SSR-capable bundlers/frameworks

Example conceptual rule:

```js
// In SSR frameworks, import mount.js only inside browser/client code.
if (typeof document !== "undefined") {
  const { mount } = await import("/resources/assets/js/reactive/component/mount.js");
  mount(App, "#app");
}
```

---

# **14. Polyfill Guidance**

Most modern browsers already support what `mount.js` needs.

If targeting older browsers, consider polyfills for:

* `Promise`
* `Map`
* `Set`
* `WeakMap`
* `Element.prototype.replaceWith`
* `requestAnimationFrame`

`requestIdleCallback` is optional and should not require a polyfill unless your app explicitly depends on idle scheduling semantics.

> **Note**
> Even with polyfills, very old browsers may still struggle with native ES modules and top-level `await`.

---

# **15. Compatibility Checklist**

Use this before deploying.

### Browser / runtime

* [ ] Loaded via `<script type="module">` or modern ESM bundler
* [ ] `document` exists before calling `mount()`
* [ ] mount target selector resolves to an `Element`
* [ ] `Factory.__rnr` and `Factory.__setup` exist

### Internal RawNode modules

* [ ] `liveDomAdapter.js` is from the same build family
* [ ] `compile-all.js` exists and exports `compileAll`
* [ ] `directives.js` exports `applyDirectivesTree`, `disposeNode`, scheduler helpers
* [ ] `directives-on-bind.js` exports `compileOnBind`
* [ ] `bindings.js` exports `setBindingScheduler`
* [ ] `effect-shim.js` exports `deferEffects`

### Hydration

* [ ] SSR DOM is already correct
* [ ] server output is trusted/sanitized
* [ ] you do not expect client view output to replace DOM in `hydrate: true`

### CMS / WordPress / RawPress

* [ ] mount only into clearly owned island roots
* [ ] avoid mounting over DOM that third-party scripts also mutate
* [ ] always call `dispose()` before removing RawNode-owned roots

### CSP / styles

* [ ] avoid inline scoped styles if strict CSP requires nonces
* [ ] prefer external CSS when deploying to locked-down environments

---

# **16. Summary**

`mount.js` is compatible with modern browser-first RawNode Reactive applications, CMS islands, SPA outlets, and hydration workflows.

The most important compatibility facts are:

* It is **client-only** and requires a real DOM.
* It must be loaded as **ESM**.
* `hydrate: true` means **bind existing DOM**, not “re-render and reconcile”.
* Scheduler modes gracefully degrade when `raf` / `idle` APIs are unavailable.
* Scoped styles work best in modern browsers but include fallbacks.
* WordPress/RawPress/CMS environments are excellent targets when using **island-style mounting**.

---

Reply: **“Begin Chapter 12”** to continue.

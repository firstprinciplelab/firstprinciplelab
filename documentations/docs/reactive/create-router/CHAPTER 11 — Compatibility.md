# **RawNode Reactive — `createRouter.js` Documentation**

## **CHAPTER 11 — Compatibility**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Compatibility Scope**

`createRouter.js` is designed for **modern browser runtimes** and (optionally) **WordPress/RawPress server-driven navigation** (“serverSpa”). It relies on standard Web Platform APIs for:

* URL parsing and history navigation
* DOM mounting/morphing
* Scroll restoration
* Optional cooperative scheduling

This chapter explains what environments are supported, what APIs are required, and what the router will fall back to when optional features are missing.

---

# **2. Supported Runtimes**

## **2.1 Browser-only (primary target)**

`createRouter()` is **not an isomorphic/SSR-safe constructor**: it creates a history controller immediately and wires navigation against the real browser `location/history` state. The router’s history integration is built around browser globals (`location`, `history`, `window` event listeners).

**Practical implication**

* ✅ Supported: client-side execution in modern browsers (evergreen Chromium, Firefox, Safari).
* ❌ Not supported: calling `createRouter()` in a Node.js SSR process without a DOM/history shim.

## **2.2 “SSR/Hydration helpers” are snapshot-only**

The module exposes `getRouterSnapshot()` and `restoreRouterState()` which operate on **module-level snapshot variables** (`_CURRENT_ROUTE`, `_CURRENT_PARAMS`, `_CURRENT_QUERY`).

These helpers are compatible with SSR/hydration *only in the sense that they let you serialize/restore a snapshot object*—they do **not** magically make `createRouter()` executable on the server.

---

# **3. Hard Dependencies (Must Exist)**

These are features the router assumes are present in the runtime when you actually run it in the browser.

## **3.1 Core navigation + URL utilities**

* **`window.location` / `history`** for reading the current URL and writing navigation state.
* **History events** (`popstate`) and (in hash mode) `hashchange` listeners.
* **`URL` + `URLSearchParams`** for parsing and manipulating query strings (e.g., `parseQuery`).

If you need to support very old browsers that lack these APIs, you must provide polyfills (or transpile/build for them).

## **3.2 DOM APIs (mounting + outlet)**

Even without `serverSpa`, the router is fundamentally a DOM/router integration module. In `serverSpa` mode, DOM requirements are stronger (templates, fragment parsing, outlet replacement).

At minimum, you should assume availability of:

* `document`, `document.querySelector`, `document.getElementById`
* `Element` node interfaces and standard DOM manipulation APIs

(See §5 for serverSpa’s additional DOM feature requirements.)

---

# **4. History Mode vs Hash Mode Compatibility**

The router constructs a history controller using:

* `opts.mode` (default `"history"`)
* `opts.hashFallback` (default `true`)
* `opts.base` (optional base path)

## **4.1 History mode (“pretty URLs”)**

History mode uses `history.pushState()` / `replaceState()` when available.

**Server requirement**

* Your server must be configured to serve your app entry for deep links (otherwise refresh on `/some/route` may 404).

## **4.2 Hash mode (or fallback)**

When History API is missing (or you explicitly set `mode: "hash"`), the history implementation can fall back to `location.hash`-based navigation if `hashFallback` is enabled.

**Server requirement**

* Hash mode typically avoids server deep-link configuration because the path portion before `#` stays stable.

---

# **5. Optional Features and Built-in Fallbacks**

This module uses several features opportunistically, with graceful degradation.

## **5.1 Cooperative scheduling: `requestIdleCallback` / `requestAnimationFrame`**

Scheduling is implemented via `scheduleSlice()` and supports:

* `"raf"` (if `requestAnimationFrame` exists)
* `"idle"` (if `requestIdleCallback` exists)
* `"microtask"` fallback via `Promise.resolve().then(fn)`

**What happens if the API is missing?**

* If `"idle"` is requested but `requestIdleCallback` doesn’t exist, the router falls back to microtasks.
* If `"raf"` is requested but `requestAnimationFrame` doesn’t exist, the router falls back to microtasks.

## **5.2 Abortable work: `AbortController`**

When available, the router uses `AbortController` to cancel in-flight navigation work (especially important for `serverSpa` fetch and any async navigation pipeline). If not available, it proceeds without abort signals.

**Important nuance**

* The router also protects against stale navigation commits by tracking a “last URL key” internally, so missing `AbortController` is usually a **performance** issue rather than a correctness issue (you may do extra work, but stale navigations should be ignored).

## **5.3 CSS escaping: `CSS.escape`**

In serverSpa content extraction, the router tries to locate the outlet by id using a selector. If `CSS.escape` exists it will be used; otherwise it falls back to the raw id string.

**Compatibility note**

* If your outlet id contains characters that require CSS escaping (unusual for app roots), missing `CSS.escape` can prevent correct extraction from fetched HTML.

---

# **6. Server-Driven SPA Compatibility (`serverSpa`)**

When `opts.serverSpa` is enabled, the router can fetch server-rendered HTML and morph it into your outlet when no client route matches (or when forced).

## **6.1 Feature requirements specific to `serverSpa`**

### **A) Fetch + HTML parsing**

* Requires `fetch()` to retrieve HTML.
* Requires `<template>` support (`document.createElement("template")` + `.innerHTML`) to parse and manipulate returned markup.

### **B) DOM replacement**

The router may:

* morph children via a Live DOM adapter (preferred), or
* fall back to `outletEl.replaceChildren(...)` (hard dependency for graceful fallback).

If you must support an environment lacking `replaceChildren`, you’ll need a polyfill or you’ll need to avoid serverSpa (or ensure the morph adapter always succeeds).

### **C) Link interception**

If link capture is enabled, the router attaches a capture-phase click handler and requires:

* `Element.closest()` to find ancestor anchors from click targets.

## **6.2 Expected server contract (RawPress / WordPress integration)**

### **Request signaling**

The router modifies only the *request* (not the visible browser URL) by adding a query parameter and sending headers intended to tell the server “return SPA-friendly markup”:

* Query param (default): `__raw_spa_mode=1`
* Header name (default): `X-RawPress-SPA` (value is set by the router)

The values are exposed on the router instance when `serverSpa` is configured, so apps can coordinate with server-side logic if needed.

### **Response parsing conventions**

If the server returns full HTML or a partial fragment, the router:

* Parses response HTML into a `<template>`
* Optionally applies a head update from a `<template id="__RAWPRESS_SPA_HEAD__"> ... </template>` payload (title + link/style nodes) and marks injected nodes with `data-rawpress-spa-head` for cleanup on next navigation.
* Extracts JSON state from a non-executing script node by id (default `__RAWNODE_STATE__`) and merges it into `globalThis.__RAW_STATE__` / `globalThis.__RAWNODE_STATE__`.
* Strips all `<script>` tags from the fetched fragment before inserting it into the outlet (state is captured separately).

## **6.3 WordPress-specific compatibility behavior**

When capturing links, the router deliberately avoids intercepting WordPress admin/auth pages:

* `/wp-admin...`
* `/wp-login...`

It also respects user intent and browser-native behaviors:

* ignores non-left-clicks and modified clicks (ctrl/cmd/shift/alt)
* ignores `download` links
* ignores `target != "_self"`
* ignores anchors with `data-no-spa` or `data-no-reactive`
* ignores cross-origin navigation
* ignores “hash-only” navigation (lets the browser handle scroll-to-anchor)

---

# **7. Scroll Restoration Compatibility**

The router implements its own scroll restoration behavior (configurable via `opts.scrollRestoration`) and uses:

* `document.scrollingElement || document.documentElement` as the scroll root
* `scrollTo(0, 0)` for top resets
* `Element.scrollIntoView()` when navigating to `#hash` anchors (when present)

Additionally, route transitions save/restore scroll positions keyed on a navigation state key (`__rnr_key`) carried in history state.

---

# **8. SSR and Hydration Notes**

## **8.1 What is safe to do (SSR context)**

* You may import the module in SSR *if your bundler/runtime doesn’t execute browser-only code at import time*.
* You may use snapshot helpers (`getRouterSnapshot`, `restoreRouterState`) to serialize/restore the last-known route snapshot—**but only if your SSR environment can load the module safely**.

## **8.2 What is not safe**

* Do **not** call `createRouter()` in SSR without a DOM/history shim; it constructs browser history integration immediately.

## **8.3 Recommended hydration pattern**

* Server renders HTML normally.
* Client loads and calls `createRouter(...).start()` to resolve the initial route and attach navigation listeners.

If you use `serverSpa.fetchOnStart === false` (default behavior implied by `serverSpaFetchOnStart` usage), the router will **not refetch on initial load**, and will treat the already-rendered HTML as authoritative until the first client-side navigation.

---

# **9. Compatibility Checklist**

Use this checklist when deploying to constrained environments (legacy browsers, embedded webviews, strict CSPs, etc.):

* [ ] Browser supports ES Modules (and dynamic `import()` if using `serverSpa` morph adapter).
* [ ] `URL` and `URLSearchParams` exist (or are polyfilled).
* [ ] History mode works (`history.pushState`) **or** you run hash mode/fallback. 
* [ ] If using `serverSpa`: `fetch`, `<template>`, and `replaceChildren` are supported (or polyfilled).
* [ ] If using `serverSpa` link capture: `Element.closest()` exists (or is polyfilled).
* [ ] Optional but recommended: `AbortController` to reduce wasted work on fast navigation. 
* [ ] Optional performance: `requestIdleCallback` / `requestAnimationFrame` for smoother scheduling. 

---

# **10. Quick Feature-Detection Snippet**

You can run this in the console to sanity-check a target environment:

```js
(() => {
  const supports = {
    esModules: typeof document !== "undefined" && !!document.currentScript, // rough signal
    dynamicImport: true, // cannot reliably detect without eval; treat as "depends on bundler"
    url: typeof URL !== "undefined" && typeof URLSearchParams !== "undefined",
    history: !!(window.history && typeof window.history.pushState === "function"),
    fetch: typeof fetch === "function",
    abortController: typeof AbortController !== "undefined",
    template: (() => {
      const t = document.createElement("template");
      return "content" in t;
    })(),
    replaceChildren: !!Element.prototype.replaceChildren,
    closest: !!Element.prototype.closest,
    requestIdleCallback: typeof requestIdleCallback === "function",
    requestAnimationFrame: typeof requestAnimationFrame === "function",
    cssEscape: typeof CSS !== "undefined" && typeof CSS.escape === "function",
  };

  console.log("[createRouter compatibility]", supports);
})();
```

---

Reply: “Begin Chapter 12” to continue.

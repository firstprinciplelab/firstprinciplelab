# **RawNode Reactive — createRouter.js Documentation**

## **CHAPTER 1 — Introduction & Core Philosophy**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

`createRouter.js` is RawNode Reactive’s **native client router factory** — a **zero-dependency**, **browser-first**, **SSR/hydration-aware** routing runtime that turns a simple route table into a full navigation system:

* **Route matching** (static / params / optional params / splats / catch-alls)
* **Nested layouts** (route “chains” rendered inside each other)
* **Async loaders** (per-route data loading with cooperative scheduling)
* **Navigation guards** (global + per-route enter/leave)
* **Prefetch / SWR cache** (TTL-based loader reuse)
* **Scroll restoration** (popstate back/forward support)
* **Hybrid Server-Driven SPA fallback** (“serverSpa” mode for RawPress / WordPress view integration)

It’s designed for developers who want “real router features” **without a build toolchain**, and without pulling in third-party routing libraries — while still supporting **isomorphic workflows** (SSR → hydrate → client navigation).

✅ Confirmed: The module is **browser-targeted** (`/* eslint-env browser */`) and uses `window`, `document`, `history`, `fetch`, and `URL` APIs directly.

---

## **What this module exports**

This file exports **three** public APIs:

* **`createRouter(userRoutes, opts?)`** — creates a router instance with navigation, guards, prefetching, and a reactive route signal.
* **`getRouterSnapshot()`** — returns a small SSR/hydration snapshot of the last committed route/params/query (global state).
* **`restoreRouterState(snapshot)`** — restores the snapshot back into those global variables.

> Note
> `getRouterSnapshot()` / `restoreRouterState()` only manage the module’s **global snapshot variables**. They do **not** re-run matching, mount components, or mutate the router’s internal signal directly. They’re meant as a lightweight “bridge” for SSR/hydration workflows.

---

# **2. Table of Contents**

This documentation is delivered **chapter-by-chapter**.

* **CHAPTER 1** — Introduction & Core Philosophy *(you are here)*
* **CHAPTER 2** — When to Use It vs Not Use It
* **CHAPTER 3** — Mental Model & Internal Flow
* **CHAPTER 4** — Quick Start (Minimal Example)
* **CHAPTER 5** — API Reference (Exhaustive)
* **CHAPTER 6** — Configuration & Options Deep Dive
* **CHAPTER 7** — Recipes (Real-World Patterns)
* **CHAPTER 8** — Performance Characteristics & Optimizations
* **CHAPTER 9** — Debugging & Troubleshooting
* **CHAPTER 10** — Security & Safety Notes
* **CHAPTER 11** — Compatibility
* **CHAPTER 12** — FAQ
* **CHAPTER 13** — Reference Appendix

---

# **3. What Problem Does createRouter.js Solve?**

Modern apps need navigation that is:

* **Fast** (no full reloads)
* **Predictable** (guards, redirects, cancelation)
* **Data-aware** (load data before rendering)
* **Progressive** (works even when “client routes” don’t match)
* **SSR-friendly** (hydration and server state handoff)

`createRouter.js` solves these in a “RawNode way”:

### **✔ Challenge 1 — Routing logic gets complicated fast**

Matching URLs, parsing query strings, nesting layouts, and handling redirects/guards becomes a framework by itself.

✅ Confirmed: `createRouter()` compiles user routes into ranked records and matches URLs with a tiny matcher module.

### **✔ Challenge 2 — Data loading must not block the UI**

A router that awaits large loader chains synchronously can create long tasks and janky navigation.

✅ Confirmed: Route loaders yield cooperatively using a scheduler mode (`microtask` / `raf` / `idle`) and a small time budget.

### **✔ Challenge 3 — You need both SPA and “server navigation”**

In real ecosystems (especially CMS-driven), not every URL is best handled purely on the client.

✅ Confirmed: `serverSpa` mode exists specifically for “server-driven SPA” navigation:

* If **no client route matches**, the router can `fetch()` the URL in a special mode and morph/replace the outlet with server-rendered markup.
* It can also be **forced** even when a client route matches.

### **✔ Challenge 4 — Back/forward navigation should feel native**

Scroll restoration and history correctness are often forgotten until late.

✅ Confirmed: The router saves scroll positions keyed by a history state key and restores them on back/forward.

---

# **4. Why Zero Dependencies?**

RawNode Reactive’s philosophy is:

### **“Ship code, not ecosystems.”**

A router doesn’t need a dependency tree to be powerful. This module relies on browser primitives:

* **History API** (`pushState`, `replaceState`, `popstate`)
* **URL parsing** (`URL`, `URLSearchParams`)
* **Abortable async** (`AbortController`)
* **Network fetch** (`fetch`)
* **Scheduling** (`Promise` microtasks + optional `requestAnimationFrame` / `requestIdleCallback`)
* **DOM mounting** (RawNode Reactive’s internal `mount()`)

✅ Confirmed: The router’s “non-blocking behavior” is achieved by **cooperative yielding**, not a virtual DOM.

> Tip
> This router pairs naturally with RawNode Reactive’s fine-grained signals: the “current route” is stored in a `signal(...)`, enabling reactive views without building a complex global store.

---

# **5. Relationship to the RawNode Reactive Framework**

`createRouter.js` is **single-module scoped**, but it’s designed to integrate deeply with RawNode Reactive’s primitives.

## **5.1 Reactive route state**

✅ Confirmed: The router creates a `routeSig` signal shaped like:

* `path`
* `params`
* `query`
* `chain`
* `data`
* `redirectedFrom`
* `state`

It then “installs” it into the router-signal bridge so other parts of the app can subscribe to route changes.

> Note
> This module does **not** require a component framework. Route components are plain functions returning DOM Nodes (or Promises of Nodes).

## **5.2 Mounting and layout composition**

✅ Confirmed:

* Routes render as a **chain** (parent layouts wrapping child routes).
* Each record can provide:

  * `component` *(leaf or full page)*
  * `layout` *(wrapper layout)*
  * `error` *(error boundary component)*

The router ultimately mounts a single “RouteView” into the configured outlet.

## **5.3 Global navigation bridge**

✅ Confirmed: The router installs global `navigate()` and `preload()` delegates via an internal nav installer so other modules can call navigation functions without directly holding the router instance.

## **5.4 Server-driven SPA integration (“serverSpa”)**

This is the module’s most opinionated integration point.

✅ Confirmed behavior:

* It can **intercept link clicks** (same-origin) and route them through internal navigation.
* If no client route matches, it can fetch the server version and **morph/replace** the outlet with returned markup.
* It can optionally:

  * update `<head>` using a server-sent template hook
  * merge server state JSON into globals
  * call a post-apply hook (`afterApply`) to let RawNode View / MVC systems re-hydrate

🧪 External dependency (optional): the “morph” engine is loaded dynamically via internal imports and/or global adapters. If unavailable, the router falls back to `replaceChildren()`.

---

# **6. Philosophical Goals of createRouter.js**

This router exists to enforce a few non-negotiables.

### **1) Deterministic navigation**

Navigation has a strict lifecycle:

* compute target route
* run guards
* run loaders
* mount or morph
* commit route state
* emit lifecycle events

✅ Confirmed: The router emits navigation events like `navigate:will-leave`, `navigate:will-enter`, `navigate:commit`, and `navigate:end`.

### **2) “Progressive SPA” (SPA when possible, server when needed)**

If client routes match: mount client components.
If they don’t: optionally fall back to server-driven SPA navigation.

✅ Confirmed: This is exactly what `serverSpaEnabled` gates.

### **3) Non-blocking UI**

Loader execution yields between records using a small scheduler slice.

✅ Confirmed: loader loops yield using one of:

* microtasks
* animation frames
* idle callbacks (with timeout)

### **4) No hidden magic**

Everything is plain functions + DOM nodes + browser APIs.

✅ Confirmed: Route components are called directly; their return values are treated as DOM nodes (or Promises resolving to DOM nodes).

---

# **7. Who Should Use createRouter.js?**

You’ll get the most value from this module if you want:

* A **real router** (guards, loaders, nested layouts)
* A **SPA experience** without a dependency-heavy ecosystem
* A **WordPress / RawPress hybrid navigation story** (server-rendered pages with SPA-like transitions)
* A router that **plays well with SSR/hydration** patterns
* A router designed around **fine-grained reactivity**, not re-render loops

You might especially like it if you’re building:

* A dashboard SPA that still needs occasional server pages
* A CMS-powered site that wants SPA navigation *without* rewriting everything
* A RawNode View / Blade-like frontend that uses hydration + reactive updates

---

# **8. Summary**

`createRouter.js` is a router built for the “RawNode reality”:

* **Client routes** are fast and reactive.
* **Server pages** still work when a route isn’t available on the client.
* **Navigation stays deterministic**, guarded, and observable.
* **Data fetching is cooperative**, avoiding UI freezes.
* **SSR/hydration is supported** via safe snapshot exports (without pretending to be a full SSR runtime inside the router itself).

---

## **Reply: “Begin Chapter 2” to continue.**

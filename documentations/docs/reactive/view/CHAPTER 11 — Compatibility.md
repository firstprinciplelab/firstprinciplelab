# **RawNode Reactive View — resources/assets/js/reactive/renderer/view.js Documentation**

## **CHAPTER 11 — Compatibility**

*(Production-Grade, Enterprise-Level Documentation)*

---

> ✅ **Code-truth guarantee:** This chapter documents compatibility strictly from what `resources/assets/js/reactive/renderer/view.js` actually uses and guards for at runtime. 

---

# **1. What “Compatibility” Means for This Module**

`renderer/view.js` is not just a view renderer—it’s a **bundle-like module** exporting:

* Fine-grained reactivity (`createSignal`, `createEffect`, `createMemo`, lifecycle hooks)
* Deep reactive store via `Proxy` (`createStore`)
* Hash router (`createRouter`)
* Async resource primitive (`createResource`)
* HTTP + WebSocket clients (`createClient`, `createSocket`)
* Persistence primitive (`createPersistedSignal`)
* SSR string entry (`renderToString`)
* DOM morphing (`reconcile`)
* Blade-like template renderer (`view`)
* Tagged-template engine (`html`)

So “compatibility” is best understood as:

1. **Environment compatibility** (Browser vs SSR/Node)
2. **Web Platform feature requirements** (DOM APIs, Fetch, WebSocket, etc.)
3. **JS language level** (modern syntax, Proxies)
4. **Framework embedding constraints** (WordPress/RawNode page contexts)

---

# **2. Environment Support Matrix**

## **2.1 High-level environment table**

| Export / Feature                                          | Browser (DOM present) | SSR / Node (no DOM) | Notes                                                                                             |
| --------------------------------------------------------- | --------------------: | ------------------: | ------------------------------------------------------------------------------------------------- |
| `createSignal`, `createEffect`, `createMemo`, `onCleanup` |                     ✅ |                   ✅ | Pure JS; no DOM needed.                                                                           |
| `onMount`                                                 |                     ✅ |           ✅ (no-op) | Guarded by `typeof window !== 'undefined'` before scheduling.                                     |
| `createStore`                                             |                     ✅ |                   ✅ | Requires `Proxy`. No fallback for legacy browsers without Proxy.                                  |
| `createRouter`                                            |                     ✅ |                   ❌ | Uses `window`, `location.hash`, `addEventListener('hashchange')`.                                 |
| `createResource`                                          |                     ✅ |                   ✅ | Requires `Promise`; no DOM requirement.                                                           |
| `createClient` (`HTTPClient`)                             |                     ✅ |          ⚠️ Depends | Requires `fetch`, `AbortController`, `Headers`, and uses `localStorage` for caching when enabled. |
| `createSocket` (`RawSocket`)                              |                     ✅ |          ⚠️ Depends | Requires `WebSocket`. Node needs a WebSocket global/polyfill.                                     |
| `createPersistedSignal`                                   |                     ✅ |      ✅ (falls back) | Returns a normal signal when `window` is missing; in browser uses `localStorage`.                 |
| `renderToString`                                          |                     ✅ |                   ✅ | Executes a component function or returns string; catches errors and returns `""` on failure.      |
| `reconcile`                                               |                     ✅ |           ✅ (no-op) | If `document` is unavailable, it returns `fromNode` unchanged.                                    |
| `view`                                                    |                     ✅ |   ✅ (string output) | If `document` is unavailable, returns **transpiled markup string**, not evaluated DOM.            |
| `html`                                                    |                     ✅ |                   ✅ | Chooses `serverRender` vs `clientRender` based on `typeof document === 'undefined'`.              |

> Note: When you see “⚠️ Depends” above, it means “works if the runtime provides the required web APIs globally.” This module itself does not import polyfills. 

---

# **3. JavaScript Language-Level Requirements**

This file uses modern JavaScript features that imply **modern browsers / modern Node** (or a bundler/transpiler).

## **3.1 Required language features**

| Feature                                           | Where it matters            | Why it matters                                            |
| ------------------------------------------------- | --------------------------- | --------------------------------------------------------- |
| `class` syntax                                    | HTTP/WebSocket clients      | `class HTTPClient`, `class RawSocket`, etc.               |
| `Proxy`                                           | `createStore()`             | Deep reactive store is implemented with `new Proxy(...)`. |
| `WeakMap` / `Map` / `Set`                         | Store + signals + reconcile | Used heavily for caching and dependency tracking.         |
| Arrow functions, template literals, destructuring | Throughout                  | Core authoring style.                                     |
| Optional chaining (`?.`)                          | Socket usage                | e.g. `this._ws?.close()`                                  |

### Practical guidance

* **If you support legacy browsers without Proxy (e.g. IE11):** `createStore()` will not work at all.
* If you need to ship to older browsers, you’ll need a build step that transpiles syntax, but note:

  * **Proxy cannot be polyfilled** to full semantics. Your only real option is “don’t use `createStore` in those environments.”

---

# **4. Web Platform Feature Requirements**

This module conditionally supports SSR by guarding on `window`/`document`, but many exports expect modern Web APIs.

## **4.1 DOM requirements (for rendering features)**

These are required for `view()`, `html()` in client mode, and `reconcile()`:

* `document.createElement('template')`
* `template.innerHTML`
* `DocumentFragment` / `Node.cloneNode(true)`
* `Node` / `Node.nodeType` checks
* DOM tree operations: `appendChild`, `insertBefore`, `removeChild`, `replaceChild`, etc.
* Event system: `addEventListener` (used by `rn-model`, `@event`, router)

If your environment doesn’t provide a DOM (SSR/Node), you can still use:

* reactivity primitives
* `renderToString()`
* `html`` ` serverRender path
* `view(templateStr)` (but returns a **string**, see §5)

---

## **4.2 Networking requirements**

### `createClient()` / `HTTPClient`

The client uses:

* `fetch(...)`
* `AbortController` (for request timeout cancellation)
* `Headers`
* `Promise`
* `setTimeout`
* `localStorage` **only when caching is enabled** (`opts.cache.ttl > 0`)

**Default caching TTL is 0**, so localStorage is not used unless you enable caching. 

> Tip: On SSR/Node, `fetch` is available in modern Node versions, but `localStorage` is not. Keep `cache.ttl = 0` (default) for server usage.

### `createSocket()` / `RawSocket` and `WebSocketClient`

Requires:

* `WebSocket` global

Node does not guarantee a global WebSocket, so SSR usage typically requires a polyfill or a runtime that provides it.

---

## **4.3 Storage requirements**

### `createPersistedSignal()`

Browser-only storage:

* `localStorage.getItem`
* `localStorage.setItem`
* `JSON.parse` / `JSON.stringify`

SSR behavior:

* If `window` is undefined → returns a normal signal and never touches localStorage. 

> Note: In some browsers/modes, `localStorage.setItem` can throw (quota, privacy mode). This module catches and logs errors when parsing/saving.

---

# **5. SSR Behavior Details**

SSR compatibility is a spectrum in this module. Some exports are “SSR-safe” because they **guard** against missing DOM; others are “SSR-hostile” because they assume browser globals.

## **5.1 `html```: SSR output is string concatenation**

When `typeof document === 'undefined'`, `html(strings, ...values)` uses `serverRender()` and returns a string. It unwraps functions by calling them until a non-function value is obtained.

Important SSR behavior:

* `null/undefined/false` → becomes `""`
* Arrays → joined into strings
* It has a special heuristic that avoids serializing function values into `on...="..."` attribute contexts by replacing them with `""` (a pragmatic safety choice). 

**Compatibility implication:** SSR `html`` ` does not require DOM APIs.

---

## **5.2 `renderToString(component)`: SSR entry point**

`renderToString`:

* If `component` is a function → runs it and returns its output
* If `component` is already a string → returns it directly
* On error → logs and returns `""` (fails gracefully) 

**Compatibility implication:** Works in SSR/Node, but depends on what your component does.

---

## **5.3 `view(templateStr, context)`: SSR returns transpiled markup, not evaluated output**

This is critical:

* `view()` transpiles Blade-like directives into placeholder tags/attributes.
* If `document` is undefined, it **returns the transpiled HTML string immediately**.

That means SSR `view()` output contains things like:

* `<rn-text data-expr="..."></rn-text>`
* `<template rn-if="...">...</template>`
* `<template rn-foreach="..." rn-as="...">...</template>`

No expression evaluation happens on the server in this renderer. 

> Warning: If your SSR goal is “final HTML string with data already rendered,” `view()` alone (in this file) does **not** provide that. In practice, SSR output is typically produced via `html`` ` + `renderToString()`, or via a different SSR-aware renderer.

---

## **5.4 `reconcile()`: SSR no-op

`reconcile()` checks for DOM availability:

* If no document → returns `fromNode` as-is
* It does not parse/morph HTML in SSR mode 

This makes it safe to *import* in SSR, but it’s only useful in the browser.

---

# **6. Browser Routing Compatibility**

`createRouter(routes)` is a simple hash router:

* Reads from `window.location.hash`
* Listens on:

  * `hashchange`
  * `load`

**Compatibility implications:**

* Requires a browser environment.
* Does not require History API (`pushState`), only hash navigation.
* Works in static hosting scenarios because everything stays on a single page URL path and changes only the hash. 

> Tip: If you embed RawNode Reactive inside a CMS page (WordPress, etc.), hash routing is often the least invasive because it doesn’t collide with server routing.

---

# **7. Embedding Constraints in WordPress / CMS / Multi-Script Pages**

This module is often used in environments where:

* The page is not a pure SPA
* Other scripts run before/after you
* DOM is partially controlled by server-rendered themes/plugins

Here are the **real constraints** that follow from how this module works.

## **7.1 Load order**

* `view()` and `html`` ` (client mode) require `document` to exist.
* You can create templates before `DOMContentLoaded`, but you cannot safely append into containers that don’t exist yet.

Practical pattern:

```js
document.addEventListener("DOMContentLoaded", () => {
  const root = document.getElementById("app");
  root.appendChild(view("<div>Hello</div>"));
});
```

## **7.2 DOM ownership**

This renderer binds by walking the created DOM tree and attaching effects/listeners.

If another system (a theme, another framework, a CMS plugin) frequently rewrites the same DOM subtree:

* Your reactive bindings may be detached or overwritten
* Event listeners may be removed if nodes are replaced

**Best practice in CMS pages:**

* Mount into a dedicated container: `<div id="rn-app"></div>`
* Avoid letting other scripts “own” that subtree

## **7.3 Multiple instances**

Nothing in this file is global-singleton except what the page runtime already provides. However:

* If you load the module multiple times (e.g., duplicated bundles), you create **separate reactivity graphs** and separate router listeners.
* The hash router registers `hashchange` and `load` listeners when created; multiple routers = multiple listeners. 

**Best practice:** ensure your bundling/asset pipeline loads this module once.

---

# **8. Compatibility Checklist (Copy/Paste for Production Readiness)**

Use this as a deployment gate for `renderer/view.js` apps:

### Browser requirements (for full feature set)

* [ ] Modern JS (supports `class`, `Proxy`, `WeakMap`, optional chaining)
* [ ] DOM available (`document`, `<template>`, `Node`, `DocumentFragment`)
* [ ] `fetch`, `AbortController`, `Headers` (if using `createClient`)
* [ ] `WebSocket` (if using `createSocket` / `WebSocketClient`)
* [ ] `localStorage` available (if using `createPersistedSignal` or HTTP caching)

### SSR / Node requirements (for safe imports + SSR primitives)

* [ ] No router usage (`createRouter`) in SSR
* [ ] No client-only DOM rendering paths (`view()` used only for transpiled strings)
* [ ] Use `renderToString()` + `html`` ` for SSR string output
* [ ] Provide `fetch` if using `createClient` on the server (or avoid)
* [ ] Keep HTTP cache TTL disabled on server (default) to avoid `localStorage`

---

# **9. Summary**

* This module is **browser-first**, with **SSR-safe imports** and several SSR-capable primitives (`html` server mode, `renderToString`, guarded `onMount`, `createPersistedSignal` fallback).
* **Rendering (`view`, `html` client mode, `reconcile`) requires a real DOM.**
* **Routing is browser-only** (hash-based).
* **Networking and persistence features depend on Web APIs** (`fetch`, `WebSocket`, `localStorage`) unless your server runtime provides compatible globals.

---

Reply: **“Begin Chapter 12”** to continue.

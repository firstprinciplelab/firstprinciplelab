# **RawNode Reactive — `router/createRouter.js` Documentation**

## **CHAPTER 10 — Security & Safety Notes**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **10.1 Security Scope (What This Module *Does* vs *Does Not* Do)**

`createRouter()` is a **navigation and rendering orchestrator**. It includes several pragmatic safety measures, but it is **not** a general-purpose security boundary.

### ✅ Confirmed safeguards implemented in this module

**Client navigation / link interception (Server SPA drive):**

* Intercepts only **same-origin** links.
* Ignores links that:

  * use `download`
  * have `target` other than `_self`
  * are marked with `data-no-spa` or `data-no-reactive`
  * point at `/wp-admin…` or `/wp-login…`
  * are “hash-only” changes on the same URL (lets browser handle scrolling)

**Server-driven SPA (“serverSpa”) content application:**

* Fetches HTML with:

  * `credentials: "same-origin"`
  * a configurable header (default: `X-RawPress-SPA: 1`)
  * `X-Requested-With: XMLHttpRequest`
  * `Accept: text/html`
* Extracts JSON state from a **non-executing** DOM node by id (default: `#__RAWNODE_STATE__`) and parses with `JSON.parse(...)`.
* Removes all `<script>` tags from fetched markup before inserting it into the outlet.
* Applies server content via:

  * a morph adapter (`adapter.morph`) when available, with `{ morph: { childrenOnly: true } }`
  * otherwise `outlet.replaceChildren(...)`

### ⚠️ Important: what this module does **not** guarantee

> **Warning**
> This router **does not sanitize HTML**. It strips `<script>` tags from serverSpa responses, but it does *not* remove:
>
> * inline event handlers (e.g. `onclick="..."`)
> * `javascript:` URLs
> * unsafe `<img onerror=...>` payloads
> * malicious CSS
> * dangerous SVG payloads
>
> If you insert untrusted markup, **XSS is still possible**.

---

# **10.2 URL Handling & Navigation Safety**

## **10.2.1 Same-origin enforcement (serverSpa drive)**

When `serverSpa.captureLinks !== false`, the router installs a click-capture handler that **only intercepts same-origin `<a href>` clicks**.

It explicitly checks:

* `new URL(a.href, location.href)` parses successfully
* `u.origin === location.origin`
* and then navigates using `internalNavigate(u.pathname + u.search + u.hash)`

This means:

* `mailto:` / `tel:` / external links are **not** intercepted.
* `target="_blank"` links are **not** intercepted (and should still use `rel="noopener noreferrer"` like any secure app).

## **10.2.2 Programmatic `router.navigate(...)` expects internal URLs**

`router.navigate(path)` ultimately calls the history driver’s `write()` with your `path`.

> **Note**
> The history driver uses `history.pushState` / `history.replaceState` in `mode: "history"`.
> Passing an **absolute cross-origin URL** (like `"https://evil.com"`) is not supported by the browser History API and typically throws a `SecurityError` DOMException.

### Recommended hardening pattern: enforce internal paths

If you expose `router.navigate()` broadly (e.g. as a global), wrap it:

```js
function safeNavigate(router, path, opts) {
  // Allow only internal absolute paths (and optional query/hash).
  // Adjust if you want to support relative navigation.
  if (typeof path !== "string" || !path.startsWith("/")) {
    throw new Error(`[router] Refusing to navigate to non-internal path: ${String(path)}`);
  }
  return router.navigate(path, opts);
}
```

---

# **10.3 Server SPA (“serverSpa”) Content: Safety Model & Real Risks**

## **10.3.1 What the router fetches**

In serverSpa mode, the router fetches the destination URL **as HTML**, but adds a query param **only to the request** (not the visible URL):

* Query param default: `__raw_spa_mode=1`
* Header default: `X-RawPress-SPA: 1`

This allows your backend to:

* detect SPA fetches
* return a partial or an optimized document
* return a JSON state payload for hydration

## **10.3.2 Script stripping is a guardrail, not a sanitizer**

The router removes all `<script>` tags from the fetched fragment before applying it.

That is a strong baseline mitigation against:

* accidentally executing `<script>` tags embedded in the response
* double-loading script bundles in server SPA navigation

But it does **not** prevent XSS if your returned HTML contains:

* inline handler attributes (`onclick`, `onload`, `onerror`, …)
* `javascript:` URLs
* unsafe SVG content
* DOM clobbering attacks (depending on how the rest of your app uses IDs/names)

> **Warning**
> Treat serverSpa responses as **trusted server-rendered HTML**, not as user content.
> If any part of your HTML is user-controlled, sanitize it **server-side**.

## **10.3.3 Outlet extraction limits “blast radius” (recommended)**

If the server returns a full document, the router tries to extract the outlet content using:

1. `serverSpa.extract` selector (if provided)
2. `serverSpa.outlet` selector (if it’s a string)
3. the existing outlet element’s `id`

This is good hygiene:

* it prevents accidental injection of full `<html>`, `<head>`, etc. inside the outlet
* it standardizes DOM insertion boundaries

### Recommended: always set `serverSpa.extract`

```js
import { createRouter } from "./router/createRouter.js";

const router = createRouter([], {
  outlet: "#app",
  serverSpa: {
    enabled: true,
    // Strongest: explicit extraction selector inside fetched HTML
    extract: "#app",
  },
});

router.start();
```

---

# **10.4 `<head>` Mutation Safety (CSS + Title)**

When serverSpa is applying markup, it calls `_applySpaHeadFromTemplate(tpl)`.

This function:

* looks for `#__RAWPRESS_SPA_HEAD__` (a `<template>`)
* removes previously injected nodes marked `[data-rawpress-spa-head]`
* optionally updates `document.title` if a `<title>` is found in that template
* moves only `link` and `style` nodes from the template into `<head>`
* removes the template afterward so it doesn’t end up inside the outlet

### Why this matters

* Moving only `link`/`style` avoids re-inserting scripts into head.
* Updating styles dynamically can still be abused if you allow untrusted CSS.

> **Warning**
> CSS can be a security issue:
>
> * exfiltration attacks are rare but not impossible in complex contexts
> * malicious CSS can visually spoof UI (phishing-style attacks)
>
> Only allow trusted CSS sources and use CSP where possible.

---

# **10.5 JSON State Injection & Global State Exposure**

The router looks for a state element by id (default `#__RAWNODE_STATE__`) inside the fetched HTML and parses its `textContent` as JSON.

It then merges the payload into global variables:

* `globalThis.__RAW_STATE__` ← merges `state.ctx` (if present)
* `globalThis.__RAWNODE_STATE__` ← merges the full payload

### Security implications

* Anything you put in `state.ctx` becomes readable by any script running on the page.
* This is normal for client-side apps—but it means:

  * **Never embed secrets** (passwords, private keys, raw access tokens).
  * Keep state minimal and derived.

> **Tip**
> It’s fine to include public-facing state like:
>
> * the current user’s public profile fields
> * feature flags
> * CSRF token (if your platform already exposes it elsewhere)
>
> But avoid placing privileged API tokens in `__RAW_STATE__`.

### Recommended server response shape (safe baseline)

```html
<!-- Returned HTML from serverSpa fetch -->
<div id="app">
  <!-- page markup -->
</div>

<script id="__RAWNODE_STATE__" type="application/json">
{
  "ctx": { "user": { "id": 123, "name": "Ada" } },
  "signals": { "theme": "dark" },
  "router": { "current": null, "params": {}, "query": {} }
}
</script>
```

> **Note**
> The router does not check `type="application/json"`, it only reads by `id` and parses `textContent`.
> The “non-executing” safety comes from **your markup** (`type="application/json"`) and from the router later stripping `<script>` tags from the DOM fragment before insertion.

---

# **10.6 Guards & Redirect Safety**

Guards can return redirect targets as **strings** (or `{ redirect, replace }` objects via `createGuards()` semantics).

This is powerful, but redirects become an input surface.

### Safe rule: redirects should be internal paths only

```js
router.addGuards({
  beforeEach(to, from) {
    // ✅ allow internal only
    const redirect = "/login?next=" + encodeURIComponent(to.path);
    return redirect;
  },
});
```

### Avoid: returning absolute URLs from guards

```js
router.addGuards({
  beforeEach() {
    // 🚫 DON'T (history.pushState cannot navigate cross-origin)
    return "https://evil.example.com";
  },
});
```

> **Tip**
> If your app needs to send the user to another origin, do it explicitly:
> `window.location.href = "https://…"` (outside router navigation).

---

# **10.7 Link Capture Pitfalls (Event Interception Safety)**

The serverSpa drive installs its click handler with:

* `root.addEventListener("click", onClick, true)` (capture phase)

That means:

* it can run before many bubble listeners
* it respects `e.defaultPrevented`
* it only targets anchors via `closest("a[href]")`

### Opting out safely

Use any of the following patterns (all supported by this module):

#### **A) Per-link opt out**

```html
<a href="/pricing" data-no-spa>Pricing</a>
<a href="/legal" data-no-reactive>Legal</a>
```

#### **B) Use `target="_blank"`**

```html
<a href="https://external.example.com" target="_blank" rel="noopener noreferrer">
  External Docs
</a>
```

#### **C) Disable capture globally**

```js
createRouter(routes, {
  serverSpa: {
    enabled: true,
    captureLinks: false, // disables serverSpa drive link interception
  },
});
```

---

# **10.8 SSR / Hydration Snapshot Helpers: Safety Considerations**

This module exports:

* `getRouterSnapshot()`
* `restoreRouterState(snapshot)`

These work via module-level globals:

* `_CURRENT_ROUTE`
* `_CURRENT_PARAMS`
* `_CURRENT_QUERY`

### Key safety property

> **Warning**
> These snapshot globals are **not per-router-instance**.
> They represent the **last committed navigation** in the currently loaded JS module.

That’s usually correct for a browser app (one router), but consider:

* If you create multiple routers in one page bundle, snapshots reflect whichever navigated last.
* If you use these helpers in SSR, module-level state may be shared across requests **unless** your SSR runtime isolates modules per request.

### Practical guidance

* In the browser: ✅ safe and expected for hydration bridges.
* In SSR: treat as **request-scoped state**, and ensure isolation on the server.

---

# **10.9 Production Hardening Checklist (Recommended Defaults)**

Use this as a production readiness checklist when enabling serverSpa:

### ✅ Markup safety

* [ ] Sanitize/escape any user-generated HTML server-side.
* [ ] Avoid inline event handlers in templates (`onclick=...`).
* [ ] Avoid `javascript:` URLs.

### ✅ Content Security Policy (CSP)

* [ ] Prefer a CSP that disallows inline scripts (`'unsafe-inline'` off).
* [ ] If you must allow inline styles, understand the tradeoffs (serverSpa moves `<style>`).

### ✅ Router configuration safety

* [ ] Provide an explicit `serverSpa.extract` selector to reduce unexpected DOM injection.
* [ ] Use `data-no-spa` on admin/logout/security-sensitive links.
* [ ] Keep `serverSpa.stateId` stable and unique.

### ✅ State safety

* [ ] Never store secrets in `__RAW_STATE__` / `__RAWNODE_STATE__`.
* [ ] Keep JSON state minimal (only what’s needed to render/hydrate).

### ✅ Redirect safety

* [ ] Validate guard redirects to internal paths only (`/…`).
* [ ] Do not redirect to arbitrary strings derived from user input without validation.

---

# **10.10 Summary**

`createRouter()` includes several sensible safety features—especially around same-origin navigation and script stripping in server-driven SPA mode—but it does **not** replace a proper security model:

* It prevents many “accidental” hazards (external link interception, script tag execution during morph).
* It assumes server content is trustworthy.
* It exposes optional global state for hydration, which must remain non-sensitive.
* For true hardening, rely on:

  * server-side escaping/sanitization
  * CSP and secure templating
  * strict redirect validation in guards
  * explicit opt-outs (`data-no-spa`) where needed

---

Reply: **“Begin Chapter 11”** to continue.

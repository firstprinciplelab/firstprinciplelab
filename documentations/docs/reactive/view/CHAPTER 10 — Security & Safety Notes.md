# **RawNode Reactive View — resources/assets/js/reactive/renderer/view.js Documentation**

## **CHAPTER 10 — Security & Safety Notes**

*(Production-Grade, Enterprise-Level Documentation)*

---

> ✅ **Code-truth guarantee:** Everything in this chapter is derived from the actual behavior of `resources/assets/js/reactive/renderer/view.js` (renderer + evaluator + morphing + client/storage/socket primitives). 

---

# **1. Introduction**

This module combines:

* A **string-expression evaluator** (`new Function`) used by `{{ }}`, `@if`, `@foreach`, `rn-model`, `rn-show`, `rn-html`, `@event`, and `:bind`.
* A **DOM renderer** (`view()` + `bind()`) that wires those expressions into fine‑grained reactive `createEffect()` updates.
* A **DOM morphing reconciler** (`reconcile()`) that can parse HTML strings via `innerHTML` and then morph attributes/properties/events onto live nodes.
* A **template literal engine** (`html```) that inserts values into DOM and (on the server) concatenates strings.

Those are extremely powerful primitives—and they come with **sharp edges**. This chapter tells you exactly where the edges are, and how to use the module safely.

---

# **2. Threat Model**

## **2.1 What the module assumes**

### ✅ Confirmed assumptions (by code)

1. **Templates are trusted application code.**
   The module does not sandbox template expressions; it compiles and runs them as JavaScript.

2. **Expressions are trusted application code.**
   Anything inside `{{ expr }}`, `rn-show="expr"`, `@click="expr"`, etc. is executed with `new Function`.

3. **HTML passed to `rn-html`, `innerHTML`, or reconciliation string inputs is trusted.**
   There is **no built‑in sanitization**.

If you violate these assumptions (e.g. you render user-submitted templates or HTML), you are in “you must sandbox/sanitize yourself” territory.

---

## **2.2 What you should treat as untrusted**

Even in a trusted app, treat these as *potentially attacker-controlled* if your app displays/uses them:

* User-generated strings (comments, profiles, CMS fields)
* Query strings / hash / URL parameters
* WebSocket messages
* HTTP responses (especially if proxied or not strictly validated)

The key rule:

> **Untrusted data must never become “code” or “HTML” in this system.**

---

# **3. Security Surface Map**

## **3.1 High-risk features table**

| Feature                                    | Risk type            | Why it’s risky                                                   | Status      |
| ------------------------------------------ | -------------------- | ---------------------------------------------------------------- | ----------- |
| `evaluate(expr, context)` (`new Function`) | Code execution       | Executes the string expression as JS                             | ✅ Confirmed |
| `@event="handlerExpr"`                     | Code execution       | Builds `new Function(..., "$event", ...)` and executes on events | ✅ Confirmed |
| `rn-html="expr"`                           | XSS / DOM injection  | Assigns `node.innerHTML = htmlContent`                           | ✅ Confirmed |
| `reconcile(fromNode, "<html>")`            | XSS / DOM injection  | Parses strings via `template.innerHTML` before morphing          | ✅ Confirmed |
| `reconcile()` attribute/property morphing  | Event/code injection | Copies `onclick`/etc properties & attributes into live DOM       | ✅ Confirmed |
| `html`` (SSR string mode)`                 | XSS in SSR           | Concatenates values into HTML output without escaping            | ✅ Confirmed |
| `:bind` (`:href`, `:src`, etc.)            | URL injection        | Directly sets attributes; no URL scheme checks                   | ✅ Confirmed |
| `createPersistedSignal()`                  | Data exposure        | Stores JSON in `localStorage` (readable by any XSS)              | ✅ Confirmed |
| HTTP client GET caching                    | Data exposure        | Caches responses in `localStorage`                               | ✅ Confirmed |
| WebSocket JSON parsing                     | Data integrity       | Accepts JSON payloads without schema validation                  | ✅ Confirmed |

---

# **4. The Evaluator (`new Function`) — Security & CSP Implications**

## **4.1 Why `new Function` is a security boundary**

Expressions are compiled like:

```js
new Function(...keys, `return (${expr});`)
```

…and run with values from `context`.

### What this means

* If an attacker can control `expr`, they can run arbitrary JS in your page origin.
* If an attacker can control template strings containing expressions, same result.
* This also impacts **CSP**.

## **4.2 CSP: `unsafe-eval` is typically required**

Most strict Content Security Policies block `eval` and `new Function` unless you enable:

* `script-src 'unsafe-eval' ...`

> Warning: Allowing `unsafe-eval` increases your blast radius if any XSS exists elsewhere.

### Safe operational guidance

* **Do not** use RawNode Reactive View in an environment where you cannot allow `unsafe-eval`, unless you completely avoid the expression-based features (which is difficult because the renderer is built around them).
* If you must run in strict CSP, consider using a different rendering layer that does not rely on runtime evaluation.

---

## **4.3 Context key hardening (small but real safety win)**

The evaluator does **not** blindly inject every possible key name:

* `buildEvalArgs()` only accepts keys that match a valid JS identifier.
* Invalid keys are ignored.

This prevents *one specific* injection class (malicious identifiers), but it does **not** sandbox expressions.

> Note: This is helpful, but it is not a security sandbox. Expressions are still arbitrary JavaScript. 

---

# **5. HTML Injection: `rn-html`, `innerHTML`, and Reconciliation**

## **5.1 `rn-html` is explicitly unsafe by nature**

`rn-html="expr"` does:

* Evaluate `expr`
* Unwrap if it returns a function
* Assign: `node.innerHTML = htmlContent`

### Risk

If `htmlContent` contains attacker-controlled HTML, you can get:

* DOM injection
* Inline handler injection (`onclick="..."`)
* Dangerous URLs (`href="javascript:..."`)
* Attribute-based injection

> ✅ Confirmed: There is **no sanitization layer** in the module for `rn-html`. 

### Safe rule

* Use `rn-html` **only** with trusted, server-authored HTML that you control.
* For user-generated content, render it as text using `{{ }}` (and never treat it as HTML).

---

## **5.2 `reconcile()` can parse HTML strings**

`reconcile(fromNode, toNodeOrHtml)` accepts a string and turns it into a DOM node using a `<template>` and `innerHTML`.

### Risk

If you pass untrusted HTML strings into `reconcile()`:

* You have the same risks as `rn-html`
* Plus: reconciliation can copy attributes/properties onto live nodes

### The event/property copying footgun

`morphAttrs()` syncs properties like:

* `onclick`, `oninput`, `onchange`, etc.

If the “to” DOM was created from HTML that includes inline event handlers, those can become active in the live DOM.

> Warning: This is one of the highest-risk paths if you reconcile untrusted HTML. 

---

## **5.3 Recommended hardening pattern: sanitize *before* `rn-html` or reconciliation**

### Best practice: use a proven sanitizer

In production, the safest approach is:

* sanitize with a mature library (e.g., DOMPurify) before inserting HTML.

### Minimal native sanitizer (better than nothing, not bulletproof)

If you cannot add a dependency, here’s a *minimal* defensive sanitizer that:

* Removes `<script>` tags
* Removes inline event handler attributes (`on*`)
* Rejects `javascript:` URLs in `href/src`

```js
function sanitizeHtmlBasic(unsafeHtml) {
  const t = document.createElement("template");
  t.innerHTML = String(unsafeHtml ?? "");

  // Remove scripts
  t.content.querySelectorAll("script").forEach(n => n.remove());

  // Strip inline handlers + dangerous URLs
  t.content.querySelectorAll("*").forEach(el => {
    // remove on* attrs
    [...el.attributes].forEach(attr => {
      const name = attr.name.toLowerCase();
      const value = String(attr.value || "");

      if (name.startsWith("on")) {
        el.removeAttribute(attr.name);
        return;
      }

      if (name === "href" || name === "src") {
        const v = value.trim().toLowerCase();
        if (v.startsWith("javascript:")) el.removeAttribute(attr.name);
      }
    });
  });

  const wrapper = document.createElement("div");
  wrapper.appendChild(t.content.cloneNode(true));
  return wrapper.innerHTML;
}
```

Usage with `rn-html`:

```js
const ctx = {
  safeBioHtml: () => sanitizeHtmlBasic(user.bioHtml)
};

const node = view(`<div rn-html="safeBioHtml"></div>`, ctx);
document.body.appendChild(node);
```

> Warning: This is not a full HTML sanitizer. Use a hardened sanitizer for untrusted content.

---

# **6. Attribute Binding Safety (`:bind`)**

The `:bind` directive sets:

* `node[realName] = val` for `value` / `checked`
* Otherwise: `node.setAttribute(realName, val)`

There is **no built-in allowlist** for attributes and **no URL sanitization**.

## **6.1 Safe URL handling for `href`, `src`, etc.**

If you bind URLs that could contain user-controlled data, enforce a scheme allowlist.

Example allowlist helper:

```js
function safeUrl(url, fallback = "about:blank") {
  const s = String(url ?? "").trim();
  // allow relative URLs (no scheme)
  const m = s.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/);
  const scheme = m ? m[1].toLowerCase() : "relative";

  const ok =
    scheme === "relative" ||
    scheme === "http" || scheme === "https" ||
    scheme === "mailto" || scheme === "tel" ||
    scheme === "ws" || scheme === "wss";

  return ok ? s : fallback;
}
```

Usage:

```js
const ctx = {
  safeProfileLink: () => safeUrl(user.profileUrl)
};

const node = view(`<a :href="safeProfileLink">Profile</a>`, ctx);
document.body.appendChild(node);
```

---

# **7. Event Handling Safety (`@event`)**

## **7.1 `@click="..."` runs code, not data**

The `@event` directive compiles the attribute value as a JavaScript expression and executes it when the event fires.

That means:

* You should only ever write `@click="doThing()"` (trusted code),
* Never something like `@click="userProvidedString"`.

### Safer pattern: bind to functions in context

```js
const ctx = {
  increment() { setCount(c => c + 1); }
};

view(`<button @click="increment()">+</button>`, ctx);
```

This keeps “code” in your JS and the template just calls it.

---

# **8. SSR Safety Notes (`view()` + `html`` + `renderToString`)**

## **8.1 SSR `view()` returns markup, not a DOM tree**

On the server, `view()` returns a string and does **not** run DOM binding.

That means it does not “execute” expressions on the server for this renderer.

However…

## **8.2 SSR `html`` concatenates raw values**

The SSR branch of `html`` returns a string by concatenating template parts and values.

* It does **not** escape HTML.
* It only strips interpolation values specifically when it detects it’s inside an `on*="..."` attribute boundary (to prevent serializing functions into HTML).

> ✅ Confirmed: This is not an output-escaping SSR renderer. You must escape/sanitize untrusted content yourself. 

### Safe SSR rule

* Never inject untrusted strings directly into SSR `html`` output unless you escape them.
* Prefer rendering untrusted data as text nodes on the client, or escape on server.

---

# **9. Storage Safety (`localStorage`)**

This module includes:

* `createPersistedSignal(key, initial)` → stores JSON in `localStorage`
* HTTP client GET caching (optional) → stores response bodies in `localStorage`

## **9.1 Core risk: storage is readable by XSS**

Any attacker who gets XSS can read:

* localStorage
* sessionStorage
* in-memory JS state

So:

> **Never store secrets in localStorage.**

That includes:

* auth tokens (unless your threat model explicitly accepts it)
* refresh tokens
* sensitive user data (PII) if you can avoid it

## **9.2 Safe storage usage guidelines**

* Store only low-risk preferences: theme, UI state, last tab, etc.
* If you cache GET responses, avoid caching:

  * `/me`, `/session`, `/tokens`, `/billing`, etc.
* Use short TTLs and per-user cache prefixes if you must cache.

> Note: The built-in cache key is `prefix + path`. If your app has multi-user sessions on the same origin (shared machine), consider namespacing keys by user id. 

---

# **10. Network Safety (`createClient`, `createSocket`)**

## **10.1 HTTP client: not a security layer**

The HTTP client in this file is:

* a convenience wrapper around `fetch`
* supports retry, timeout, and localStorage caching
* does **not** provide:

  * CSRF protections
  * auth token management
  * request signing
  * response schema validation

Safe guidance:

* Implement CSRF/auth at your application boundary.
* Validate/parse response bodies before rendering into DOM (especially into `rn-html`).

## **10.2 WebSocket: validate message shapes**

The socket client parses JSON and forwards it to listeners.

There is no schema enforcement.

Safe guidance:

* Validate message payloads before using them (especially before rendering).
* Treat socket messages as untrusted input.

---

# **11. Operational Safety (Non-Security, But Still “Safety”)**

These are not “security vulnerabilities,” but they are common safety/robustness pitfalls.

## **11.1 `createEffect()` has no disposer**

In this build, `createEffect(fn)` runs and stays alive as long as its dependencies can trigger it.

There is no return value you can call to dispose it.

Implications:

* If you mount many views dynamically, effects can accumulate unless their dependencies go away.
* `onCleanup()` helps handle re-runs, but not full teardown.

Safe operational pattern:

* Prefer scoping effects to DOM lifetimes using a higher-level lifecycle manager (if your app has one).
* Avoid creating effects in loops without stable teardown.

## **11.2 Prefer delegation for list events**

When lists are reconciled, nodes may be replaced/cloned. Direct per-node listeners can become brittle.

Safer pattern:

* Use delegation on a stable parent node
* Use `data-*` attributes to identify targets

(See Chapter 9 §5.4 for a copy/paste example.)

---

# **12. Summary**

To use `renderer/view.js` safely:

* **Treat templates and expressions as trusted code.**
* **Never evaluate user-controlled expressions** (directly or indirectly).
* Prefer `{{ }}` for user content; avoid `rn-html` unless sanitized/trusted.
* Never reconcile untrusted HTML strings.
* Sanitize URLs when binding `href/src` with `:bind`.
* Don’t store secrets in `localStorage` (persisted signals + HTTP cache).
* Validate network payloads (HTTP + WebSocket) before rendering.

---

Reply: **“Begin Chapter 11”** to continue.

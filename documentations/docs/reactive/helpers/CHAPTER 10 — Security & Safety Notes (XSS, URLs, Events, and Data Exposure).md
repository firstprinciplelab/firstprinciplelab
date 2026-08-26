# **RawNode Reactive — `resources/assets/js/reactive/libs/helpers.js` Documentation**

## **CHAPTER 10 — Security & Safety Notes (XSS, URLs, Events, and Data Exposure)**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

`helpers.js` is a “small primitives” module, but it still touches several security-sensitive areas:

* **HTML & attribute escaping** (`escapeHtml`, `escapeAttr`)
* **URL allow‑listing** (`safeUrl`)
* **Event interception patterns** (`delegate` defaults to capture + passive)
* **Data exposure via logging / serialization** (`stableStringify`)
* **Resource cleanup patterns** (`on`, `delegate`, `sleep` with abort)

This chapter defines what the module **does** (✅ confirmed by code) vs. what it **explicitly does not do**, and provides hardened usage patterns you can apply in RawNode Reactive apps. 

---

# **2. Security Boundary: What helpers.js Guarantees (and What It Doesn’t)**

## **2.1 ✅ Confirmed guarantees**

### **A) HTML escaping is deterministic and tiny**

`escapeHtml()` escapes exactly these characters:

* `& < > " '`

And returns the escaped string. `escapeAttr()` is implemented as `escapeHtml(str)`. 

### **B) URL filtering is allow‑list based**

`safeUrl()`:

* Detects a leading `scheme:` using a regex
* Allows a fixed list of schemes (`http`, `https`, `mailto`, `tel`, `ws`, `wss`, and “relative”)
* Returns `fallback` (default `about:blank`) when disallowed 

### **C) DOM access is guarded**

DOM-lite helpers return safe empties when `document` was not present at import time (SSR-safe). 

---

## **2.2 ❌ What helpers.js is NOT**

> Warning
> These are common misconceptions—avoid designing your security posture around them.

### **A) Not an HTML sanitizer**

`helpers.js` does **not** parse or sanitize HTML.
Escaping is not the same as sanitizing allowed HTML.

### **B) Not a complete URL security solution**

`safeUrl()` is a **minimal scheme allow‑list**, not:

* same-origin enforcement
* open redirect defense
* punycode / IDN / homograph protection
* path traversal prevention
* a full WHATWG URL parser-based validator

### **C) Not a CSP replacement**

These helpers reduce risk, but do not replace:

* Content Security Policy (CSP)
* Trusted Types (if you use them)
* Safe templating discipline

---

# **3. XSS Safety: `escapeHtml()` and `escapeAttr()`**

## **3.1 What these functions protect against**

They protect you when you must build HTML strings and inject them via:

* SSR template output
* `innerHTML` usage (when you escape untrusted values)

Example (safe **text** insertion inside an HTML string):

```js
import { escapeHtml } from "./helpers.js";

const user = `<img src=x onerror=alert(1)>`;
const html = `<p>Hello ${escapeHtml(user)}</p>`;

// The injected tag becomes literal text.
document.querySelector("#out").innerHTML = html;
```

✅ Confirmed: escaping uses a fixed mapping and replaces `[&<>"']`. 

---

## **3.2 What they do NOT protect against**

### **A) Unsafe sinks**

Escaping doesn’t make these safe automatically:

* `<script>const x = "...";</script>` string contexts
* `style="..."` CSS contexts
* `onclick="..."` / other JS-in-attribute contexts

### **B) “Allow some HTML” use cases**

If you want to support user HTML (like markdown output), escaping will *disable* it (by design). You need an explicit sanitizer upstream.

---

## **3.3 Recommended safe-default rule**

> Tip
> If you control the rendering layer, prefer **DOM APIs** over string building:

* Use `textContent` instead of `innerHTML`
* Use `setAttribute` for attributes
* Only use escaped strings when you truly need HTML serialization

Example:

```js
import { safeUrl } from "./helpers.js";

const a = document.createElement("a");
a.textContent = "Profile";
a.href = safeUrl(userProvidedHref); // still validate policies beyond scheme if needed
```

---

# **4. URL Safety: `safeUrl(url, fallback)`**

## **4.1 What it does (✅ Confirmed)**

* Trims input
* Regex matches a leading scheme
* Allows only: `relative`, `http`, `https`, `mailto`, `tel`, `ws`, `wss`
* Otherwise returns fallback (default `about:blank`) 

---

## **4.2 Security gotchas you must know**

### **Gotcha A — Empty string is allowed**

Because “no scheme” → treated as `"relative"` → allowed.

```js
import { safeUrl } from "./helpers.js";

safeUrl("")      // ""
safeUrl("   ")   // ""
```

✅ Confirmed behavior. 

**Hardening wrapper (non-empty URLs only):**

```js
import { safeUrl } from "./helpers.js";

export function safeUrlNonEmpty(url, fallback = "about:blank") {
  const out = safeUrl(url, fallback);
  return out ? out : fallback;
}
```

---

### **Gotcha B — “Relative” includes protocol-relative URLs**

A string like `"//example.com"` has no `scheme:` prefix, so it is treated as `"relative"` and allowed by `safeUrl()`.

Whether you want this depends on your app’s security posture (e.g., protocol-relative URLs can be undesirable).

**Hardening wrapper (deny protocol-relative):**

```js
import { safeUrl } from "./helpers.js";

export function safeUrlNoProtocolRelative(url, fallback = "about:blank") {
  const out = safeUrl(url, fallback);
  if (out.startsWith("//")) return fallback;
  return out;
}
```

---

### **Gotcha C — It’s not origin-aware**

If you’re preventing open redirects or enforcing internal navigation only, `safeUrl()` is insufficient.

**Hardening wrapper (browser-only same-origin):**

```js
import { safeUrl } from "./helpers.js";

export function safeSameOriginUrl(url, fallback = "about:blank") {
  const out = safeUrl(url, fallback);
  if (!out) return fallback;

  try {
    const base = location.href;           // browser-only
    const u = new URL(out, base);
    return u.origin === location.origin ? u.href : fallback;
  } catch {
    return fallback;
  }
}
```

> Note
> This wrapper uses `URL` parsing (stronger than regex). `helpers.js` itself does not do this.

---

# **5. Event Safety: `delegate()` and Listener Defaults**

## **5.1 Delegation attaches with capture + passive (✅ Confirmed)**

`delegate()` attaches like:

* `{ capture: true, passive: true }` merged with your `opts` 

### Security relevance

This is not “security” in the cryptographic sense, but it *does* affect safety and correctness:

* **Capture: true** means your handler runs earlier in the event flow than many bubble-phase handlers.
* **Passive: true** means you cannot reliably call `preventDefault()` for certain events.

If you’re implementing navigation interception (SPA routing), gesture suppression, or form handling, these defaults matter.

---

## **5.2 Hardening patterns for event interception**

### **A) When you need `preventDefault()`**

Override passive:

```js
import { delegate } from "./helpers.js";

const stop = delegate(
  document,
  "click",
  "a",
  (e, a) => {
    // Example: SPA intercept
    e.preventDefault();
    // ...router.navigate(a.href)
  },
  { passive: false } // required if you rely on preventDefault
);
```

✅ Confirmed: `delegate` merges defaults with your opts via `Object.assign(...)`. 

---

### **B) Avoid trusting attributes blindly**

In delegated handlers, never assume DOM attributes are safe:

```js
import { delegate, safeUrl } from "./helpers.js";

delegate(document, "click", "a[data-nav]", (e, a) => {
  const href = a.getAttribute("href");
  const safe = safeUrl(href);

  if (safe === "about:blank") return; // refuse
  // proceed with navigation
});
```

---

## **5.3 Cleanup safety**

`on()` and `delegate()` both return cleanup functions. Detaching listeners prevents:

* memory leaks
* stale handlers acting on removed UI
* accidental double-binding

✅ Confirmed: `on()` returns a disposer; `delegate()` returns a disposer that removes the wrapper listener. 

---

# **6. Data Exposure Safety: `stableStringify()` and Caches**

## **6.1 Logging can leak secrets**

`stableStringify()` will serialize what you give it—deterministically and circular-safe.

That’s great for debugging, but be mindful:

* user tokens
* auth headers
* cookies
* PII fields

**Safer logging pattern (redact first):**

```js
import { stableStringify } from "./helpers.js";

function redact(obj) {
  const o = { ...obj };
  if ("token" in o) o.token = "[REDACTED]";
  if ("password" in o) o.password = "[REDACTED]";
  return o;
}

console.log(stableStringify(redact(payload), 500));
```

✅ Confirmed: stable serialization sorts keys and marks circulars as `"[Circular]"`; optional `limit` truncates with `…`. 

---

## **6.2 Caches can extend the lifetime of sensitive data**

* `LRU()` holds up to `cap` values strongly in memory.
* `Ring()` holds up to `cap` values strongly in memory.
* `memoWeak()` holds values strongly for primitive keys (Map), weakly for object keys (WeakMap).

If you cache sensitive payloads:

* keep caps small
* clear caches on logout/role switch
* prefer object-keyed `memoWeak` where possible (GC-friendly)

✅ Confirmed cache mechanics: `LRU` uses a `Map`, `Ring` stores in an internal array, `memoWeak` uses WeakMap for objects + Map for primitive string keys. 

---

# **7. SSR Safety Notes (Import-Time Snapshots)**

`helpers.js` captures environment capabilities at import time (e.g., `HAS_DOC`, rAF/rIC availability). In SSR/test environments:

* install DOM shims **before** importing `helpers.js`
* install `requestIdleCallback` / `requestAnimationFrame` polyfills **before** importing if you need those modes

✅ Confirmed by module-level `const HAS_DOC = ...`, `HAS_RAF`, `HAS_RIC`. 

---

# **8. Security Checklist (Practical, Copy/Paste)**

Use this when reviewing code that uses `helpers.js`:

### HTML / Attributes

* [ ] Untrusted text inserted into HTML strings is wrapped with `escapeHtml()`
* [ ] Untrusted attribute values in HTML strings use `escapeAttr()`
* [ ] Prefer `textContent` + DOM APIs when possible (avoid string HTML entirely)

### URLs

* [ ] Any untrusted `href/src/action` uses `safeUrl()` at minimum
* [ ] If open redirects matter, enforce same-origin via a wrapper using `new URL(...)`
* [ ] If protocol-relative URLs are unwanted, explicitly deny `//...`
* [ ] If empty URLs are unwanted, wrap `safeUrl()` to enforce non-empty

### Events

* [ ] Delegated handlers override `{ passive: false }` when calling `preventDefault()`
* [ ] Delegated handlers do not blindly trust `dataset`, `href`, `action`
* [ ] Listeners are cleaned up (store and call disposer)

### Debug / Logging

* [ ] `stableStringify()` output is redacted before logging sensitive objects
* [ ] Caches (`LRU`, `Ring`) are cleared when sensitive sessions end

---

# **9. Summary**

* `helpers.js` provides **escape primitives** and a **minimal scheme allow‑list**—useful and safe **when you understand the boundary**.
* Escaping is deterministic and small, but it is not sanitization.
* `safeUrl()` reduces obvious scheme-based risks, but it is not a complete URL policy engine.
* Delegation defaults (capture + passive) are correctness/safety knobs you should override intentionally.
* Logging and caching helpers are powerful—treat them as **data exposure surfaces** in production systems.

---

Reply: **“Begin Chapter 11”** to continue.


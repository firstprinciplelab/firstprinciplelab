# **RawNode Reactive — helpers.js Documentation**

## **CHAPTER 15 — Security Considerations**

*(Production-Grade, Enterprise-Level Documentation)*
*(All guarantees, constraints, and behaviors accurately derived from helpers.js — no invented APIs.)*


---

# **1. Introduction**

RawNode Reactive is built on a **zero-dependency**, **security-first** philosophy.
Because RawNode applications run without third-party sanitizers, without template compilers, and without virtual DOM layers, **helpers.js** is responsible for enforcing *baseline security guarantees* throughout the entire frontend runtime.

This chapter explains:

* Why helper-level security is necessary
* How RawNode protects against HTML/attribute/URL injection
* How SSR and browser environments remain safe
* Best practices for writing secure RawNode code
* What helpers.js *cannot* protect you from (by design)

helpers.js is the **guardrail layer**—the first and last line of defense against major injection vulnerabilities.

---

# **2. RawNode’s Security Philosophy**

RawNode adheres to five strict principles:

### **1. Safe-by-default, unsafe-by-opt-in**

All text, attributes, and URLs are escaped or validated unless explicitly marked unsafe.

### **2. All raw HTML injection must be intentional**

Unsafe operations (`htmlUnsafe`, `{ unsafe: true }`) never occur accidentally.

### **3. Never depend on browser quirks for security**

helpers.js enforces sanitization explicitly—no reliance on DOM parsing heuristics.

### **4. Security must work identically in SSR and browser**

Template hydration, directive processing, and DOM manipulation must be safe in:

* Browser
* Node
* Workers
* Hybrid runtimes

### **5. Zero dependencies = zero supply-chain vulnerabilities**

No third-party sanitizer libraries, no plugins, no code transformers.

---

# **3. Core Security Utilities in helpers.js**

helpers.js provides three essential primitives:

---

## **3.1 escapeHtml(str)**

Prevents HTML injection by escaping:

| Character | Replacement |
| --------- | ----------- |
| `&`       | `&amp;`     |
| `<`       | `&lt;`      |
| `>`       | `&gt;`      |
| `"`       | `&quot;`    |
| `'`       | `&#39;`     |

### **Protects Against:**

* `<script>` injection
* Malicious markup
* DOM-breaking text

### **Used In:**

* Directive: `r-text`
* Safe mode of `r-html`
* DomX `.text()` and `.html()`
* View template interpolation

---

## **3.2 escapeAttr(str)**

Equivalent to escapeHtml, but used specifically for attribute values.

### **Protects Against:**

* Breaking out of attribute boundaries
* Injecting inline event handlers
* Attribute-based XSS

---

## **3.3 safeUrl(url)**

RawNode’s URL allow-list:

Allowed:

```
http://
https://
mailto:
tel:
ws:
wss:
<relative paths>
```

Everything else → **`about:blank`**.

### **Protects Against:**

* `javascript:` URLs
* `data:` URLs
* `vbscript:` URLs
* Protocol handler exploitation

### **Used In:**

* Directive: `r-bind:href`
* DomX attribute binding
* RawNode View rendering

---

# **4. SSR-Safe Security Behavior**

helpers.js follows a strict rule:

> **SSR must be just as safe as the browser environment.**

### **4.1 No DOM assumptions**

In SSR:

* `hasDoc()` returns false
* `qs()`, `qsa()` return harmless values (`null`, `[]`)
* Event handlers (`on`, `delegate`) return no-op cleanup functions

No script execution ever occurs during SSR, regardless of input.

### **4.2 URL validation works identically**

safeUrl enforces the same allow-list in Node as in the browser.

### **4.3 HTML escaping works identically**

escapeHtml and escapeAttr behave the same on the server.

Thus, RawNode’s templates are secure both:

* Before hydration (SSR output)
* After hydration (DOM updates)

---

# **5. Protection Against Common Web Attacks**

helpers.js directly mitigates several major attack vectors.

---

## **5.1 Cross-Site Scripting (XSS)**

### **Escape-based XSS protection**

`escapeHtml` prevents:

```html
<script>alert('XSS')</script>
```

from executing.

### **Attribute-based XSS protection**

`escapeAttr` prevents cases like:

```html
<div title="..." onmouseover="stealCookies()">
```

### **URL-based XSS**

`safeUrl` rejects:

```html
<a href="javascript:alert(1)">
```

### **Reactive and Template-based Binding Safety**

Since RawNode’s directives automatically use escapeHtml unless unsafe mode is enabled, reactive updates cannot introduce HTML injection.

---

## **5.2 DOM Clobbering**

By ensuring all attribute names and values are escaped correctly, helpers.js prevents unsafe attribute transformations that could override:

* `node.id`
* `node.name`
* Global variable shadowing

---

## **5.3 Event Handler Injection**

escapeAttr ensures user content cannot generate:

```html
onclick="evil()"
```

when inserted into attributes.

---

# **6. What helpers.js *Cannot* Protect Against**

helpers.js forms RawNode’s **baseline security layer**, but intentionally remains minimal.

It does *not* attempt to:

### **6.1 Sanitize HTML fragments**

If a developer calls:

```js
htmlUnsafe("<div onclick='hack()'></div>");
```

RawNode does *exactly* what is asked.

This is intentional:
**unsafe operations must remain unsafe, and RawNode never silently modifies developer intent.**

---

### **6.2 Validate internal JavaScript logic**

If you evaluate untrusted JS or inject it into your reactive code, helpers.js cannot prevent logic bugs.

---

### **6.3 Enforce CSP (Content Security Policy)**

CSP is handled at server headers, not in helpers.js.

---

### **6.4 Prevent misuse of `innerHTML` outside DomX**

If you manually call:

```js
element.innerHTML = userInput;
```

RawNode cannot protect you.

---

# **7. Best Practices for Secure RawNode Applications**

---

## **7.1 Never use unsafe HTML with user-provided content**

Bad:

```js
el.htmlUnsafe(userComment);
```

Good:

```js
el.text(userComment);
```

or

```js
el.html(userComment); // safe by default
```

---

## **7.2 Use safeUrl before binding any user-provided URL**

```js
el.attr("href", safeUrl(userInput));
```

---

## **7.3 Avoid dynamic attribute names unless absolutely required**

RawNode safe attributes prevent:

* Attribute clobbering
* Prototype pollution

---

## **7.4 Prefer template bindings for user content**

RawNode View and directives automatically use escaping.

---

## **7.5 Use CSP headers**

While helpers.js protects against many injection methods, CSP further reduces attack vectors.

Minimal recommended setting:

```
Content-Security-Policy:
  default-src 'self';
  script-src 'self';
  object-src 'none';
```

---

# **8. Security in a Reactive System**

Reactive systems repeatedly re-insert content into the DOM.
helpers.js ensures:

* Every re-render remains safe
* No injection occurs via signal values
* URL allow-listing applies on every change
* Attribute/value boundaries are preserved
* Global policies never bypass safety rules

In other words:

> **Reactivity never undermines security.**
> RawNode’s scheduler and templating propagate safety guarantees automatically.

---

# **9. Example Scenarios**

---

## **9.1 Safely displaying user comments**

```js
$("#comment").text(escapeHtml(input));
```

or simply:

```html
<div r-text="comment"></div>
```

---

## **9.2 Preventing malicious URLs**

```js
const url = safeUrl(userInput);
$("#link").attr("href", url);
```

---

## **9.3 Blocking attribute-based injection**

```js
el.attr("data-title", escapeAttr(userProvidedTitle));
```

---

## **9.4 Sanitizing during real-time updates**

```js
nameSignal.set(escapeHtml(user.newName));
```

---

# **10. Summary of helpers.js Security Guarantees**

helpers.js guarantees:

### ✔ Escaped HTML text unless explicitly unsafe

### ✔ Escaped and sanitized attribute values

### ✔ Rejects unsafe URL schemes

### ✔ SSR-safe security behavior

### ✔ Event system that cannot be hijacked via user content

### ✔ Predictable behavior in all environments

### ✔ Full integration with RawNode templates, directives, and DomX

helpers.js **does NOT**:

* Sanitize arbitrary HTML
* Prevent unsafe developer choices
* Replace CSP
* Protect against logical code injection

Those decisions are intentionally left to developer responsibility and application architecture.

---

# **Next Chapter**

If you're ready:

👉 **Begin Chapter 16 — Examples & Recipes**

This chapter provides practical, end-to-end examples showing helpers.js in real application scenarios:

* Safe binding patterns
* Time slicing real workloads
* Reactive URL handling
* DOM-lite event delegation
* LRU and Ring usage
* Worker and SSR examples

Just say **“Begin Chapter 16.”**

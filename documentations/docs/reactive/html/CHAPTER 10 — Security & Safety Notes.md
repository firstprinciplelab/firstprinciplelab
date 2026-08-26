# **RawNode Reactive — html.js Documentation**

## **CHAPTER 10 — Security & Safety Notes**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Security Model (What This Module Guarantees)**

`html.js` is a DOM-first template/tag module. It **creates real DOM nodes**, binds reactive updates using `effect()`, and then hands the subtree to the directives compilers (`compileAll()`, directive registry `compile()`, and legacy `compileOnBind()`).

Because it is DOM-first, the security model is simple:

### ✅ Confirmed: No `eval`, no expression execution

Directive “expressions” are **ctx lookups** (strings → property access), not JavaScript evaluation. This is enforced by the directive layer’s `applyDirectiveAttr()` and `getFromCtx()` (including dotted paths).

### ✅ Confirmed: Safe-by-default interpolation for non-Node values

Interpolated primitive values (strings, numbers, etc.) become **Text nodes**, and strings are HTML-escaped before insertion. That prevents HTML parsing and blocks direct injection via `${value}` in template holes.

### ✅ Confirmed: “Unsafe HTML” is an explicit opt-in

Raw HTML injection only happens if you pass an object with a `__html` property (e.g., via `htmlUnsafe()`).

> **Note**
> This module is a renderer, not a sanitizer. If you opt into raw HTML, sanitization is your responsibility.

---

# **2. The #1 Risk: Raw HTML Injection (`htmlUnsafe`)**

## **2.1 What `htmlUnsafe()` actually does**

`htmlUnsafe(str)` returns `{ __html: "<your string>" }`. When such an object is encountered in a template hole, `html.js` uses `innerHTML` on a temporary `<div>`, moves the resulting nodes into a `DocumentFragment`, and inserts that fragment into the DOM.

That means:

* The browser will **parse** the HTML string.
* Any dangerous HTML you include (event attributes, `javascript:` URLs, malicious SVG payloads, etc.) becomes part of the DOM.
* This is **classic XSS territory** if the string is not fully trusted.

> **Warning**
> Never pass user-generated HTML (comments, bios, markdown output, CMS blobs) into `htmlUnsafe()` unless you sanitize it first.

## **2.2 Safe default (recommended): render as text**

Because `html.js` uses Text nodes for interpolation holes, the safe pattern is simply:

```js
import { signal } from "./reactivity.js";
import { html, renderInto } from "./html.js";

const userInput = signal(`<img src=x onerror="doBadThings()">`);

const view = html({ userInput })`
  <div>
    <h3>User says:</h3>
    <pre>${userInput}</pre>
  </div>
`;

renderInto(document.getElementById("app"), view);
```

✅ Result: the `<img ...>` string is displayed literally and does **not** become an actual `<img>` element, because it is inserted as escaped text.

## **2.3 If you must inject HTML: sanitize externally**

RawNode Reactive stays “zero-dep,” so sanitization is intentionally not bundled here. The secure approach is to sanitize before calling `htmlUnsafe()`:

```js
import { html, htmlUnsafe, renderInto } from "./html.js";

// External sanitizer (not provided by RawNode):
//   - Use a vetted sanitizer suitable for your environment.
function sanitizeHtml(dirty) {
  // Example placeholder: real sanitization must be robust.
  // Return *only* safe HTML.
  return String(dirty).replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "");
}

const dirty = `<p>Hello</p><script>alert(1)</script>`;
const safe = sanitizeHtml(dirty);

const view = html()`<section>${htmlUnsafe(safe)}</section>`;
renderInto(document.getElementById("app"), view);
```

> **Warning**
> “Regex sanitizers” are not sufficient for real-world HTML XSS defense. Use a proven sanitizer for production, especially if you allow rich content.

## **2.4 `__html` is a reserved escape hatch**

Any object with `.__html != null` will be treated as raw HTML by `bindHole()`.

That implies a subtle safety rule:

* If you pass arbitrary objects through your view layer, avoid `__html` keys unless you *intend* unsafe injection.

---

# **3. Directive Attribute Holes Reduce Injection Risk (But Don’t Remove It)**

## **3.1 Why `r-*` attributes are special**

`html.js` detects interpolation points that look like they are inside an `r-*` attribute assignment (e.g., `r-on:click=${handler}`).

Instead of inserting your handler as a string inside HTML, it:

1. Inserts a **sentinel token** into the attribute value in the markup plan.
2. Finds the element by that sentinel.
3. Applies the directive programmatically with a **local ctx overlay**.
4. Removes the attribute before downstream compilation.

✅ This prevents:

* “attribute string injection” into directive expressions
* “expression evaluation” (no eval)
* accidental parsing issues caused by values containing quotes/HTML

> **Note**
> This is one of the most important security-conscious design choices in `html.js`: directive bindings are values, not code strings.

## **3.2 What directive “expressions” really are**

The directive engine resolves `descriptor.expr` by reading from `ctx` (including dotted paths). There is also literal coercion for strings like `"true"`, `"false"`, numeric strings, etc.

This means:

* There is **no JavaScript execution** from directive expressions
* But: if an attacker can inject markup containing directive attributes and control the attribute values, they may be able to “select” keys from your ctx (see §4.2).

---

# **4. “Binding Injection” Risks (When Untrusted Markup Meets `ctx`)**

This is not XSS in the classic “run code by injecting `<script>`” sense — it’s **capability injection**: untrusted markup can try to bind to existing functions/values exposed on your `ctx`.

## **4.1 Where this happens**

During compilation, legacy bindings can do things like:

* `r-on:click="someKey"` → `ctx["someKey"]` becomes the handler
* `r-bind:textContent="someKey"` → `ctx["someKey"]` becomes the source

And `compileOnBind()` (legacy binder) follows the same key-lookup pattern across the tree. (This module calls it automatically during `build()` and `hydrate()`.)

## **4.2 When it becomes dangerous**

This becomes a real issue if **both** are true:

1. You inject **untrusted HTML** into the DOM (via `htmlUnsafe()` or by accepting DOM nodes from untrusted sources), **and**
2. You compile directives/binders on that injected subtree with a powerful ctx (e.g., ctx contains `deleteUser`, `logout`, `purchase`, admin toggles, etc.).

In that scenario, an attacker might inject:

```html
<button r-on:click="deleteUser">Click me</button>
```

…and if your ctx contains a `deleteUser()` function, the binder could wire it.

> **Warning**
> Never compile directives against untrusted markup with a ctx that exposes sensitive capabilities.

## **4.3 Hardening rule: treat `ctx` as a capability boundary**

Best practice:

* Keep ctx **minimal** for any content that might contain user-supplied markup.
* Provide “safe view models” that expose only what the view needs.

Example pattern:

```js
function makeSafeCtx(rawCtx) {
  return {
    // explicitly expose safe-only handlers
    openProfile: rawCtx.openProfile,
    // never expose destructive actions here
  };
}
```

---

# **5. Event Handler Safety (`h()` and Inline Attributes)**

## **5.1 Safe way: `h()` event props**

`h()` implements event binding by writing `r-on:*` attributes with placeholders and stashing real handler functions into a small per-element ctx (`el.__h_ctx`). Then it compiles binders for that node only.

This is safer than string-based inline attributes because:

* You pass real functions, not code strings.
* There is no “eval” step.
* Bindings are resolved in a private object, not global scope.

## **5.2 Avoid inline event attributes (`onclick="..."`)**

`h()` will treat unknown props as plain attributes. If you do:

```js
h("button", { onclick: "doBadThings()" }, "Nope");
```

…the browser may interpret that as an inline event handler attribute in some contexts.

> **Tip**
> Prefer `h("button", { on: { click: fn } })` or `h("button", { "on:click": fn })` instead of any `on*` string attributes.

---

# **6. URL & Attribute Safety (href/src/style are not sanitized)**

`html.js` (and the binder layers it calls) do not attempt to validate or sanitize attribute values like:

* `href`, `src`, `srcdoc`
* CSS `style` strings
* `xlink:href` in SVG

✅ Confirmed behavior: attributes are set as strings when you pass props to `h()` (unless they’re special `on`/`bind` props).

This is normal for a DOM library, but you should harden when values come from users.

### Recommended defensive pattern

Validate URL schemes before binding:

```js
function safeUrl(input) {
  try {
    const u = new URL(String(input), location.origin);
    // allow only safe schemes
    if (u.protocol === "http:" || u.protocol === "https:" || u.protocol === "mailto:") return u.toString();
  } catch {}
  return "#";
}
```

Then:

```js
const link = h("a", { href: safeUrl(userProvidedUrl) }, "Open");
```

---

# **7. Hydration Safety (SSR Output Must Already Be Safe)**

`hydrate(target, view, opts)` compiles directives in place on an existing DOM tree (SSR) and/or mounts a provided view first. It does **not** re-escape or sanitize existing server-rendered HTML — it assumes the DOM you hydrate is already safe.

> **Warning**
> Hydration is not a security layer. If your SSR pipeline outputs unsafe HTML, hydration will happily bind to it.

---

# **8. Security Checklist (Practical Rules)**

### ✅ Safe defaults you should rely on

* Use `${value}` holes for user text — it becomes escaped text, not HTML.
* Use directive attribute holes (`r-on:*=${fn}`, `r-bind:*=${sig}`) instead of trying to interpolate normal attributes manually.

### 🚫 Avoid

* `htmlUnsafe(userGeneratedString)` without sanitization.
* Compiling directives on user-controlled markup with a powerful ctx (capability injection).
* Setting `onclick`, `onerror`, etc. as string attributes.

### ✅ Recommended hardening

* Split ctx into `safeCtx` vs `privilegedCtx`.
* Validate URLs before binding.
* Keep raw HTML injection for trusted templates only.

---

# **9. Chapter Summary**

* `html.js` is **safe-by-default** because interpolations become escaped Text nodes, not parsed HTML.
* `htmlUnsafe()` is a deliberate escape hatch and should be treated like `innerHTML`: powerful, fast, and dangerous if misused.
* The directive system avoids `eval` and resolves values from ctx by key lookup, which reduces injection vectors — but it also means **ctx is a capability boundary** you must manage carefully.

---

Reply: **“Begin Chapter 11”** to continue.

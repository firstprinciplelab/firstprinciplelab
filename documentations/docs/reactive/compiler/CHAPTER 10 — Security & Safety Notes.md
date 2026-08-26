# **RawNode Reactive Compiler — `resources/assets/js/reactive/compiler/Compiler.js` Documentation**

## **CHAPTER 10 — Security & Safety Notes**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Security Posture & Trust Boundaries**

The `Compiler` in `Compiler.js` is a **template-to-JS code generator**:

* Input: an AST representing Blade-like templates (nodes like `TEXT`, `INTERPOLATION`, `DIRECTIVE`, etc.)
* Output: a **JavaScript module string** that exports `render(ctx)` and builds HTML by concatenating strings.

That means your security model has **two hard trust boundaries**:

1. **Template/AST trust boundary**

   * If templates (or the AST) are user-controlled, you are effectively compiling and later executing **user-controlled code**.
   * This is a full code execution boundary (not just HTML injection).

2. **Runtime environment (`ctx.__env`) trust boundary**

   * The compiled output delegates *a lot* of behavior to `ctx.__env`:

     * escaping (`ctx.__env.escape`)
     * includes (`ctx.__env.include*`, `ctx.__env.each`)
     * component rendering (`ctx.__env.renderComponent`, `startComponent`, `endComponent`, slots)
     * stack/push APIs (`push`, `prepend`, `stack`)
     * helpers (`toEntries`, `isEmpty`, etc.)
   * If `ctx.__env` is permissive or accepts untrusted inputs (template names, paths, HTML fragments), security depends on those implementations.

> **Warning**
> Treat templates as **trusted source code**, not as “content”. If you compile and execute templates from untrusted sources, the compiler and downstream evaluation pipeline become a code-execution surface.

---

# **2. Escaping Model: What Is Safe by Default**

## **2.1 Escaped interpolation (`INTERPOLATION`)**

✅ **Confirmed behavior**: `compileInterpolation()` routes expressions through `__escape(...)`:

```js
const expr = this.transform(node.value);
const val = `(typeof (${expr}) === 'function' ? (${expr})() : (${expr}))`;
buffer += __escape(val);
```

And `__escape` is:

* Prefer `ctx.__env.escape` if it exists and is a function
* Otherwise fall back to a built-in HTML escape that replaces: `& < > " '`

This is **good default behavior** for:

* HTML **text node** contexts
* HTML **attribute value** contexts (as far as quote escaping goes)

> **Note**
> The compiler uses **one escape function** for all escaped interpolations. It is *not* context-aware (text vs attribute vs JS vs CSS).

## **2.2 Optional-chaining “safe path” compilation**

✅ **Confirmed behavior**: `transform()` has a fast-path for simple dotted accessors and emits optional chaining:

* `user.name` → `ctx.user?.name`
* `$user.profile.name` → `ctx.user?.profile?.name`
* local variables (in scope) become `item?.name`

This prevents runtime `TypeError` crashes (missing data) and reduces “crash-to-leak” style bugs (where an exception causes partial render).

---

# **3. Where Escaping Is NOT Safe (Context Matters)**

Even with escaping, output can still be unsafe in certain contexts.

## **3.1 Interpolating into `<script>`, event handlers, or CSS**

✅ **Confirmed behavior**: the compiler has no context-sensitive escaping. Escaping only replaces HTML special characters.

That means these patterns are dangerous:

* Putting user-controlled values inside **event handler attributes** (JS context)
* Putting user-controlled values inside `<script>` blocks (JS context)
* Putting user-controlled values inside `<style>` blocks (CSS context)

Example of an **anti-pattern** (JS context, not safe just because it’s escaped):

```html
<button onclick="{{ userSupplied }}">Click</button>
```

**Why:** escaping doesn’t prevent the browser from interpreting the attribute as JavaScript.

> **Tip**
> Treat `{{ ... }}` as “safe for HTML”, not “safe for code”. Never place user-controlled content inside script/style/event-handler contexts.

## **3.2 URLs are not sanitized**

✅ **Confirmed behavior**: `__escape` does not validate URL schemes. So escaping does not stop:

* `javascript:...`
* `data:...` (depending on desired policy)

Example anti-pattern:

```html
<a href="{{ userUrl }}">Link</a>
```

Escaping helps with breaking attributes, but it does not enforce a safe URL scheme.

---

# **4. Explicit Unsafe Surfaces in This Compiler**

This section lists places where the compiler **intentionally** emits raw output or raw code.

## **4.1 Raw interpolation (`RAW_INTERPOLATION`)**

✅ **Confirmed behavior**: `compileRawInterpolation()` inserts the value verbatim:

```js
buffer += (val ?? '');
```

No escaping.

> **Warning**
> Raw interpolation is a direct HTML injection surface. Only use it with trusted HTML, or sanitize before it reaches the template.

### Recommended pattern

* Default to escaped interpolation (`INTERPOLATION`)
* Use raw interpolation only for **trusted, pre-sanitized** HTML fragments

## **4.2 `@json` and `@jsondd` are raw (not escaped)**

✅ **Confirmed behavior**:

```js
buffer += (ctx.__env && ctx.__env.json) ? ctx.__env.json(args) : JSON.stringify(args);
```

and `@jsondd` wraps the same JSON string inside `<pre>...</pre>` **without escaping**.

This is an easy place to accidentally inject HTML:

* `JSON.stringify("</pre><script>...</script>")` still contains `<` characters and will be parsed as tags in HTML.

> **Warning**
> `@json` and `@jsondd` are not safe to output into HTML unless you *also* escape or encode `<`/`>`/`&` (or place the JSON somewhere that isn’t HTML-parsed, like a `textContent` assignment).

### Hardening option: provide `ctx.__env.json`

✅ **Confirmed integration point**: the compiler checks for `ctx.__env.json`.

If you implement it, you can do safe JSON-in-HTML encoding:

```js
const env = {
  json(value) {
    // JSON-in-HTML safe encoding (common approach)
    return JSON.stringify(value)
      .replace(/</g, "\\u003c")
      .replace(/>/g, "\\u003e")
      .replace(/&/g, "\\u0026")
      .replace(/\u2028/g, "\\u2028")
      .replace(/\u2029/g, "\\u2029");
  }
};
```

> **Note**
> This doesn’t make “anywhere injection” safe, but it prevents HTML parsing from treating `<script>`-like substrings as real tags when you embed JSON into HTML.

## **4.3 `@php` injects raw JavaScript into the render function**

✅ **Confirmed behavior**:

* Inline `@php($x = 1)` becomes `this.transform(node.args);` pushed directly as code.
* Block `@php ... @endphp` injects `child.value` lines directly as JS.

This is a deliberate “escape hatch” and must be treated as **code execution**.

> **Warning**
> Do not allow untrusted authors to write templates if `@php` is enabled. This is equivalent to letting them write JavaScript inside your app.

## **4.4 Custom directives can inject code**

✅ **Confirmed behavior**: `compileCustom()` calls your directive handler during compilation:

```js
const output = handler(expr);
buffer += output;
```

If your directive handlers accept arbitrary input and return arbitrary JS strings, you have a compilation-time injection vector (by design).

> **Tip**
> Treat custom directives like compiler plugins: they should be authored and reviewed like production code.

---

# **5. HTML Attribute Injection Risks in Certain Directives**

Some directives produce HTML attributes by string concatenation without escaping.

## **5.1 `@class` outputs raw class names**

✅ **Confirmed behavior**:

* Iterates `Object.entries(_classes)`
* Pushes keys (`cls`) into `_clsList`
* Emits:

```js
buffer += ' class="' + _clsList.join(' ') + '"';
```

No escaping is applied to class names.

### What can go wrong

If class names can contain quotes or angle brackets (from untrusted input), you can break attributes and inject markup.

### Safe practice

* Only generate class keys from trusted sources
* If you must include user-controlled tokens in class names, sanitize them *before* they reach the template (e.g., allow `[A-Za-z0-9_-]` only)

## **5.2 `@style` outputs raw style strings**

✅ **Confirmed behavior**: keys are appended as style declarations:

```js
buffer += ' style="' + _styleList.join('; ') + '"';
```

No escaping, no CSS sanitization.

### Safe practice

* Do **not** pass user-controlled strings as style declarations
* Prefer mapping known-safe style declarations from code

## **5.3 `@island` attribute value is not escaped**

✅ **Confirmed behavior**:

```js
buffer += '<div data-rn-island="' + String(id ?? '') + '">';
```

No escaping for quotes / `<` / `&`.

### Safe practice

* Keep island IDs strictly to safe identifier characters
* If IDs may contain unsafe characters, pre-encode them (e.g. base64url or URI encoding) before passing into templates

---

# **6. Prototype Pollution Risk via `@props`**

`@props` mutates `ctx`:

✅ **Confirmed behavior**:

```js
if (__rn_d[key] === undefined) __rn_d[key] = defaultValue;
```

When keys are dynamic, they are evaluated and used as property keys.

### Why this matters

If an attacker can influence the props key name (e.g. `__proto__`, `constructor`, `prototype`), it can lead to **prototype pollution** in some JavaScript object models.

> **Warning**
> This is only relevant if untrusted values can influence prop keys. In a normal trusted-template system, you control the keys and are safe.

### Hardening recommendations

* Do not use dynamic prop keys derived from untrusted input.
* Consider ensuring your `ctx` objects are created with a null prototype:

```js
const ctx = Object.create(null);
ctx.__env = env;
// assign safe properties after
```

* If you control the compiler pipeline, you can also enforce a denylist on prop keys at parse-time (outside this module).

---

# **7. Secure `ctx.__env`: The Runtime Safety Contract**

The compiler assumes `ctx.__env` is a trusted runtime bridge.

✅ **Confirmed required capabilities** (called by compiled output):

* `escape(v)` (optional)
* `renderComponent(name, props, slots, defaultHtml, ctx)`
* `include(nameOrArgs, ctx)` and related include variants
* `toEntries(x)` used for `@foreach` / `@forelse`
* `isEmpty(x)` used for `@empty`
* Stack APIs: `push`, `prepend`, `stack`
* Form helpers: `csrfField()`, `methodField(method)`
* Component block helpers: `startComponent`, `endComponent`, `startSlot`, `endSlot`
* `docsCode(...)` (docs formatting)

Because these are external, security depends heavily on them:

* **Include safety**: template name resolution must prevent path traversal / arbitrary file reads (if includes map to filesystem).
* **Component safety**: component registries should be whitelisted and not dynamically import arbitrary code from untrusted strings.
* **Escape correctness**: if you override `escape`, ensure it is robust and context-appropriate for your usage.

> **Tip**
> Treat `ctx.__env` as an internal, privileged API. Don’t expose it to userland inputs without validation.

---

# **8. Recommended Hardening Checklist**

Use this as a practical “ship it” list.

## **8.1 Defaults you should keep**

* ✅ Keep escaped interpolation (`INTERPOLATION`) as the default for user-visible data.
* ✅ Prefer `ctx.__env.escape` so you can centrally upgrade escaping without recompiling templates.

## **8.2 Things to avoid**

* ❌ Avoid raw interpolation (`RAW_INTERPOLATION`) for anything user-controlled.
* ❌ Avoid `@jsondd` with untrusted data.
* ❌ Avoid interpolating user-controlled values into:

  * `onclick="..."`
  * `<script>...</script>`
  * `<style>...</style>`

## **8.3 Implement these in `ctx.__env`**

A safe baseline:

```js
export function createSafeEnv() {
  return {
    // Used by {{ ... }} (INTERPOLATION) — HTML escaping
    escape(v) {
      return String(v ?? "").replace(/[&<>"']/g, (c) =>
        c === "&" ? "&amp;" :
        c === "<" ? "&lt;"  :
        c === ">" ? "&gt;"  :
        c === '"' ? "&quot;" : "&#039;"
      );
    },

    // Used by @json / @jsondd if present
    json(v) {
      return JSON.stringify(v)
        .replace(/</g, "\\u003c")
        .replace(/>/g, "\\u003e")
        .replace(/&/g, "\\u0026")
        .replace(/\u2028/g, "\\u2028")
        .replace(/\u2029/g, "\\u2029");
    },

    // Stub these as appropriate for your runtime:
    async include() { return ""; },
    async includeIf() { return ""; },
    async includeWhen() { return ""; },
    async includeUnless() { return ""; },
    async includeFirst() { return ""; },
    async each() { return ""; },

    async renderComponent() { return ""; },
    startComponent() {},
    async endComponent(buf) { return buf; },
    startSlot() {},
    endSlot(buf) { return buf; },

    push() {},
    prepend() {},
    stack(_name, def = "") { return def; },

    csrfField() { return ""; },
    methodField() { return ""; },

    toEntries(x) { return Object.entries(x ?? {}); },
    isEmpty(x) {
      if (x == null) return true;
      if (typeof x === "string") return x.length === 0;
      if (Array.isArray(x)) return x.length === 0;
      if (typeof x === "object") return Object.keys(x).length === 0;
      return false;
    },

    docsCode(...args) { return args.join(""); }
  };
}
```

> **Note**
> This example is intentionally minimal and “copy/paste runnable”. Your production `include()` / `renderComponent()` must enforce your application’s trust model.

---

# **9. Summary**

* The compiler is **safe-by-default for normal interpolations** because it uses `__escape` for `INTERPOLATION`.
* It also has several **explicit power features** that are inherently unsafe if misused:

  * raw interpolation
  * `@json` / `@jsondd` (no escaping)
  * `@php` (raw JS injection)
  * custom directives (arbitrary code emission)
  * `@class` / `@style` / `@island` attribute emission (no escaping)
  * `@props` (mutates `ctx`, potential prototype pollution if keys are untrusted)
* Your strongest security control point is `ctx.__env` (especially `escape()` and `json()`), plus the policy you enforce around template trust.

---

Reply: **“Begin Chapter 11”** to continue.

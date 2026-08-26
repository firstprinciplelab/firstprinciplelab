# **RawNode Reactive — `resources/assets/js/reactive/component/mount.js` Documentation**

## **CHAPTER 10 — Security & Safety Notes**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

`mount.js` is a **DOM-first** runtime: it creates/updates real DOM nodes, optionally hydrates existing server DOM, and then applies directives/bindings.

That means your security posture is mostly determined by:

* **What you feed into the DOM** (strings vs nodes, scoped style blocks, morph inputs)
* **Who controls templates/markup** (server, developer, or users)
* **How you treat “unsafe” HTML** (sanitization + explicit opt-in)

This chapter focuses on:

* DOM injection risks (XSS) and how to avoid them
* safe patterns for rendering user data
* safe plugin usage
* hydration boundaries and “trust zones”
* CSP/Trusted Types gotchas

> **Key principle**
> In RawNode Reactive, **the browser is the framework** — which also means **the browser is the security boundary**.
> If you put untrusted HTML into the DOM, the runtime will not automatically save you.

---

# **2. Trust Boundaries**

Before you talk about “security”, decide what is trusted.

## **2.1 Trusted by default**

✅ **Confirmed**

* Your **component factory code** (`Factory.__setup`) is trusted (you authored it).
* Your **plugins** are trusted (you installed them).
* Your **server-rendered templates** are trusted *only if your server template engine escapes user input correctly*.

## **2.2 Not trusted by default (treat as untrusted)**

* Anything derived from **user input**:

  * comments, usernames, profile bios, CMS fields
  * query params that become content
  * remote API data you do not control
* Any **HTML string** built by concatenation of user data

> **Rule**
> If a value could contain `<` `>` quotes, or event attributes, treat it as untrusted.

---

# **3. XSS & DOM Injection: How `mount.js` Handles Strings**

The core risk is here:

✅ **Confirmed**

* `mount.js` converts **strings** to DOM using:

  * `tpl.innerHTML = v`
  * returns `tpl.content` (a `DocumentFragment`)

This happens for:

* your component view if it returns a string
* slot contents if a slot returns a string

### What that means

If you do this:

```js
__setup(props) {
  // ❌ Dangerous if props.bio is user-controlled
  return `<p>${props.bio}</p>`;
}
```

…and `props.bio` contains HTML, it becomes real DOM.

## **3.1 Safe alternative: return DOM nodes and set `textContent`**

```js
__setup(props) {
  const p = document.createElement("p");
  // ✅ Safe: user text is not interpreted as HTML
  p.textContent = String(props.bio ?? "");
  return p;
}
```

## **3.2 Safe alternative: build a fragment without HTML parsing**

```js
__setup(props) {
  const frag = document.createDocumentFragment();
  frag.append("Bio: ");

  const strong = document.createElement("strong");
  strong.textContent = String(props.bio ?? "");
  frag.appendChild(strong);

  return frag;
}
```

> **Warning**
> `mount.js` itself does **not** sanitize HTML strings.
> If you must accept HTML from outside your code, sanitize it *before* returning it.

---

# **4. Slot Projection Security**

Slots are flexible, but the same rule applies:

✅ **Confirmed**

* Slots are normalized to functions.
* Slot return values are converted by `_toNode(...)`.

So this is unsafe if `content` comes from users:

```js
mount(Panel, "#app", {
  slots: {
    default: () => `<div>${content}</div>`, // ❌ untrusted HTML becomes DOM
  },
});
```

### Safer slot pattern

Return nodes:

```js
mount(Panel, "#app", {
  slots: {
    default: () => {
      const div = document.createElement("div");
      div.textContent = String(content ?? "");
      return div;
    },
  },
});
```

---

# **5. Hydration Safety: Binding to Existing DOM**

Hydration is not “rendering” — it is **adopting** existing markup and binding behavior.

✅ **Confirmed**

* `mount(..., { hydrate: true })` calls `adapter.hydrate(root, ctx, ...)`.
* The directive pass still runs after hydration.

## **5.1 Why hydration can be risky**

If an attacker can inject markup into your server HTML (or CMS content), hydration will:

* keep that markup alive
* bind behaviors based on directive attributes (`r-on:*`, `x-model`, etc.)

Even if injected directives don’t successfully bind (because handlers aren’t present), **the DOM nodes still exist**.

## **5.2 Safe hydration rule**

Hydrate only when:

* your server output is trusted
* user content is escaped/sanitized on the server
* you are not blindly storing raw HTML from users in the DOM

> **Tip**
> For user-generated content pages (comments, forums), prefer:
>
> * server escaping
> * DOM node rendering (`textContent`)
> * or a dedicated sanitizer pipeline
>   …and treat hydration as “behavior only”.

---

# **6. Scoped Styles Safety: CSS Injection & CSP**

If `meta.options.scopedStyles === true`, `mount.js` enables CSS scoping support and calls `processScopedStyles(...)`.

✅ **Confirmed**

* `processScopedStyles(root, node, meta.name)` hoists `<style scoped>` blocks found in the rendered output.
* The scoping system in `styleScope.js` sanitizes **some** dangerous CSS patterns:

  * it explicitly drops `@import` lines containing `javascript:`.

## **6.1 What is still risky**

CSS is not XSS in the same way, but CSS injection can still be dangerous:

* leaking information via side-channels (in some threat models)
* loading remote assets (`@import`, `url(...)`) if allowed by CSP
* altering UI in deceptive ways (phishing-like UI)

✅ **Confirmed**

* `styleScope.js` does **not** claim to sanitize `url(...)` usage or external imports beyond that simple `javascript:` drop.
* Therefore, **do not generate scoped CSS from untrusted input**.

## **6.2 CSP nonce support (important constraint)**

`styleScope.js` supports CSP nonces when you pass `opts.nonce`.
But:

✅ **Confirmed**

* `mount.js` calls `processScopedStyles(root, node, meta.name)` using a **string**, not an options object.
* That means `mount.js` does **not** pass a nonce into scoped style mounting.

### If you require CSP nonces

You have three realistic options:

1. **Don’t use inline `<style>` blocks** in component output. Put CSS in static files.

2. **Manage style scoping yourself** (advanced):

   * disable `meta.options.scopedStyles`
   * call `styleScope(css, { nonce })` manually

3. Patch/wrap your mount pipeline to call `processScopedStyles(root, frag, { name, nonce })`.

> **Note**
> This is not a flaw—just a real constraint in the current module API.

---

# **7. Directives & Expression Safety**

`mount.js` runs directive compilation after commit:

✅ **Confirmed**

* `compileAll(root, ctx)`
* `applyDirectivesTree(root, ctx)`
* `compileOnBind(root, ctx)`

### Security implication

If the HTML template itself is attacker-controlled (it shouldn’t be), directive attributes could attempt to:

* call methods on `ctx` (`r-on:click="submit"`)
* bind to signals (`x-model="name"`)

This is only possible if:

* those methods/signals exist on `ctx`, **and**
* the template is untrusted

So the correct defense is still:

* keep templates trusted
* escape user content in templates

> **Best practice**
> Treat directive attributes as **code** (because they are pointers into runtime behavior).
> Never allow users to edit directive attributes.

---

# **8. Unsafe HTML Controls: What Exists and What’s Actually Enforced**

## **8.1 `mount(..., { htmlUnsafe: true })`**

✅ **Confirmed**

* `mount.js` reads `options.htmlUnsafe === true`
* passes it to `adapter.replace(...)` as `htmlUnsafe`

⚠️ **Needs verification (based on the provided `liveDomAdapter.js`)**

* The adapter implementation you provided does not appear to use `htmlUnsafe` for sanitization or escaping.
* So this flag may be:

  * intended for a different adapter version, or
  * future functionality, or
  * a no-op with the current adapter.

**Security guidance:** Do not rely on `options.htmlUnsafe` as a sanitizer toggle.
Assume **you** are responsible for HTML safety.

## **8.2 The directives system has an explicit unsafe HTML wrapper**

If you use `r-bind:html` / `r-bind:innerHTML` from `directives.js`, it escapes by default unless you wrap with `htmlUnsafe(...)`.

✅ **Confirmed in `directives.js`**

* `rbind(..., "innerHTML", v)`:

  * escapes strings by default
  * only sets `innerHTML` if `v.__htmlUnsafe === true`

Example:

```js
import { htmlUnsafe } from "/resources/assets/js/reactive/libs/directives.js";

// ✅ explicit opt-in for trusted HTML only
ctx.trustedHtml = htmlUnsafe("<strong>OK</strong>");
```

> **Warning**
> This wrapper is **not** a sanitizer. It is an “I know what I’m doing” switch.

---

# **9. Plugin Trust Model**

Plugins can intercept lifecycle events and can veto some operations:

✅ **Confirmed**

* A plugin can veto:

  * legacy `onCreate` (`_legacyPluginCall("onCreate") === false` aborts mount)
  * bus `onBeforeHydrate` (if it returns `false`, hydration is skipped)
  * bus `onDirectivePass` start (if it returns `false`, directive pass is skipped)

### Security implication

Plugins have full access to DOM + `ctx` and can:

* read/modify props
* inject DOM
* attach global event listeners
* suppress hydration or directives

**Therefore:**

* treat plugins as **trusted code**
* do not load third-party plugins without review
* keep security-critical logic out of “optional plugins” unless you enforce plugin presence

> **Safety note**
> Many plugin calls are wrapped in `try/catch` and failures are swallowed.
> If a plugin is “supposed to block” an operation, ensure it **returns `false`** reliably and does not throw.

---

# **10. CSP & Trusted Types Notes**

## **10.1 CSP (Content Security Policy)**

`mount.js` itself does not execute scripts, but it can introduce DOM that:

* includes inline event handler attributes (`onclick="..."`)
* loads remote resources (`<img src=...>`, `<iframe src=...>`)
* includes `<style>` blocks (scoped styles system)

Your CSP should be configured based on your threat model:

* restrict script sources
* restrict `img-src` / `frame-src` / `style-src` as needed

## **10.2 Trusted Types**

`mount.js` uses `template.innerHTML = v` for string views.

In a strict Trusted Types environment, assigning to `innerHTML` may throw unless you use a TrustedHTML policy.

Practical hardening guidance:

* prefer DOM nodes / fragments instead of strings for views/slots
* if your app enforces Trusted Types, treat string templates as “dev-only” or refactor to node construction

---

# **11. Security Hardening Checklist (Recommended Defaults)**

Use this as a deploy-time checklist.

### **HTML & content**

* [ ] Never insert user content via string concatenation.
* [ ] Prefer `textContent` over `innerHTML`.
* [ ] If you must render HTML, sanitize with a proven sanitizer before passing it to the DOM.

### **Hydration**

* [ ] Hydrate only trusted server DOM.
* [ ] Avoid frequent rerenders in hydrate mode unless directive binding is idempotent.

### **Scoped styles**

* [ ] Do not generate CSS from untrusted input.
* [ ] If CSP nonce is required, avoid inline styles or manage style scoping manually.

### **Plugins**

* [ ] Only install trusted plugins.
* [ ] Avoid making security-critical constraints optional via plugins.

### **General**

* [ ] Call `handle.dispose()` on teardown to prevent leaks and lingering behaviors.
* [ ] Use `effect-shim` diagnostics to detect runaway effects if you suspect leaks.

---

# **12. Summary**

* Strings returned from views/slots are parsed as HTML. **Do not feed them untrusted data.**
* Hydration adopts existing DOM; it’s safe only when your server output is safe.
* Scoped styles are powerful but should never be user-generated.
* Plugins are trusted code with significant power—treat them like dependencies.
* `options.htmlUnsafe` should not be treated as “security”. Explicit sanitization is still your job.

---

Reply: **“Begin Chapter 11”** to continue.

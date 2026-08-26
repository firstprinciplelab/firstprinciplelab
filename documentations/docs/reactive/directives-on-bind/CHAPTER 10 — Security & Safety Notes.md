# **RawNode Reactive — resources/assets/js/reactive/libs/directives-on-bind.js Documentation**

## **CHAPTER 10 — Security & Safety Notes**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Security Scope & Threat Model**

This module is a **binding layer**:

* `ron(el, type, spec)` attaches event handlers (often delegated).
* `rbind(el, key, source)` writes into DOM **properties**, **attributes**, **textContent**, **classList**, **style**, **dataset**, and **aria-*`.
* `compileOnBind(root, ctx)` scans a subtree for legacy `r-on*` / `r-bind*` attributes and wires them using `ctx`. 

Because it’s a binding layer, the security story is mostly about:

1. **Where your data comes from** (trusted vs untrusted)
2. **Which DOM sink you bind into** (text vs attribute vs property)
3. **Whether you compile untrusted markup** (especially with `compileOnBind`)

> Note
> This module does **not** evaluate template expressions or run `eval()`. `compileOnBind` treats attribute values as **keys into `ctx`**, not code. That reduces injection risks compared to expression-based directive engines—but it doesn’t remove them if you bind untrusted values into dangerous sinks. 

---

# **2. Safe-by-Default Behaviors (✅ Confirmed)**

## **2.1 Text bindings use `textContent` (not HTML)**

When you bind with:

* `rbind(el, "text")`
* `rbind(el, "textContent")`
* `rbind(el, "")` (empty key)
* `compileOnBind`’s `r-bind` default path (`textContent`)

…the module writes:

```js
el.textContent = v == null ? '' : String(v)
```

This is an inherently safer sink: it does **not** interpret markup as HTML. ✅ Confirmed. 

### Practical takeaway

If a value may contain user input (names, messages, titles), bind it to **text** / **textContent**, not to `innerHTML`.

---

## **2.2 “No expression execution” in legacy scanning**

`compileOnBind(root, ctx)` does not parse expressions like `user.name` or `count + 1`. It does:

* `const ref = ctx ? ctx[val] : null;`
* then passes that `ref` into `ron`/`rbind`. ✅ Confirmed. 

### Practical takeaway

If you see `r-bind="something"` in markup, the only thing it can “reach” is `ctx["something"]`.

---

# **3. Primary Risk Surfaces (Where You Can Hurt Yourself)**

## **3.1 Binding into attributes can create injection or navigation risks**

`rbind` supports explicit attributes:

```js
rbind(el, "attr:href", source)
rbind(el, "attr:src", source)
rbind(el, "attr:*", source)
```

Implementation details:

* nullish → `removeAttribute(name)`
* otherwise → `setAttribute(name, String(v))` ✅ Confirmed. 

### Risks

1. **Untrusted URLs** in `href`, `src`, `xlink:href`, `formaction`, etc.
   A `javascript:` URL (or other unsafe schemes) can become an XSS vector depending on browser/context, or at least a security issue (phishing / forced navigation).

2. **Inline event attributes** like `onclick`, `onerror`, etc.
   Binding user-controlled strings into `attr:onclick` is effectively “code injection” in the browser.

> Warning
> Never bind untrusted strings into `attr:on*` (example: `attr:onclick`, `attr:onerror`). If you need interactivity, always use `ron(...)` with a **real function**, not an inline handler attribute. 

---

## **3.2 Default bindings may write into properties (including dangerous ones)**

For keys that are not matched by a custom binder and are not `text`/`value`/`checked`/`disabled`/`attr:`/`prop:`, the module does:

* If `name in el` → `el[name] = v`
* Else → write/remove attribute ✅ Confirmed. 

### Risks

* Binding to `innerHTML`, `outerHTML`, `srcdoc`, etc. as **properties** can inject markup.
* Binding to event handler properties (`onclick`, `onload`, …) can attach executable handlers.

> Warning
> Treat `rbind(el, "innerHTML", userInput)` and `rbind(el, "attr:onclick", userInput)` as **security bugs** unless the input is trusted and intentionally sanitized.

> ⚠️ Needs verification
> Some browsers coerce certain `on*` property assignments differently when given strings vs functions. Either way: do not feed untrusted strings into event handler sinks.

---

## **3.3 Style bindings can become a “CSS injection” footgun**

The built-in `style` binder supports:

* `null` → removes prior properties
* string → `el.style.cssText = v`
* object → `el.style.setProperty(k, String(v))` / `removeProperty(k)` ✅ Confirmed. 

### Risks

* If you bind **untrusted** style strings (`cssText`), attackers can influence presentation (overlay UI, hide warnings, clickjacking-like effects inside your app).
* CSS itself is not JavaScript, but it can still be used for UI deception and data exfiltration tricks in some contexts.

> Tip
> Prefer **object style bindings** over raw `cssText` strings, and only bind styles derived from trusted application state. 

---

## **3.4 `compileOnBind` + untrusted HTML is not safe**

`compileOnBind(root, ctx)` will:

* scan all elements in the subtree
* look for `r-on` / `r-on:*` and `r-bind` / `r-bind:*`
* use attribute values as keys into `ctx`
* then remove those directive attributes from the DOM ✅ Confirmed. 

### Risk: “Directive wiring” on attacker-controlled markup

If an attacker can inject HTML into your page that includes:

```html
<button r-on:click="deleteAccount">Click me</button>
```

…and you call `compileOnBind` on that subtree with a `ctx` that contains privileged functions, you’ve created a privilege escalation path.

> Warning
> **Never call `compileOnBind` on user-generated or attacker-controlled HTML.** Only compile markup that comes from your own templates/SSR output. 

---

## **3.5 Plugin surfaces are trust boundaries**

This module allows userland code to extend behavior:

* `registerEventModifier(name, wrap)` adds/overrides modifier wrappers. ✅ Confirmed. 
* `registerBinder(matcher, binderFn)` adds custom binders that can write anywhere. ✅ Confirmed. 

### Risk

A malicious modifier or binder can:

* intercept events (including keystrokes)
* alter behavior silently
* write unsafe attributes/properties

> Note
> Treat modifier/binder registration like “installing a plugin”: only do it from trusted code.

---

# **4. Hardening Patterns (Copy/Paste Ready)**

## **4.1 Safe URL binding: allowlist protocols**

The module does not ship a URL sanitizer. If you bind URLs, you should sanitize before writing to `href/src`.

```js
import { rbind } from "./directives-on-bind.js";

function safeUrl(url, fallback = "about:blank") {
  const s = String(url ?? "").trim();

  // Allow relative URLs
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(s)) return s || fallback;

  const scheme = s.split(":")[0].toLowerCase();
  const ok = new Set(["http", "https", "mailto", "tel", "ws", "wss"]);
  return ok.has(scheme) ? s : fallback;
}

rbind(linkEl, "attr:href", () => safeUrl(userProvidedHref));
```

Why this matters: `rbind(..., "attr:href", ...)` writes the attribute verbatim as a string. 

---

## **4.2 Block dangerous keys globally with a “security binder”**

Because `rbind` checks custom binders **first**, you can register a defensive binder that refuses certain keys.

### Example: deny `innerHTML`, `outerHTML`, and all `attr:on*`

```js
import { registerBinder } from "./directives-on-bind.js";

const DENY = new Set(["innerHTML", "outerHTML", "srcdoc"]);

registerBinder((key) => {
  if (!key) return false;
  if (DENY.has(key)) return true;
  if (key.startsWith("attr:")) {
    const name = key.slice(5).toLowerCase();
    if (name.startsWith("on")) return true; // onclick, onerror, ...
  }
  return false;
}, (el, key) => {
  // Intentionally do nothing. Optionally log in dev builds.
  // console.warn("[rbind] blocked dangerous key:", key, el);
  return () => {};
});
```

✅ Confirmed: custom binders are resolved first and “last registered wins” by scanning from the end. 

> Tip
> Register your security binder early during app boot so it’s reliably in effect.

---

## **4.3 Prefer `ron()` over binding `on*` attributes/properties**

Instead of:

```js
// ❌ unsafe pattern if value is ever user-controlled
rbind(btn, "attr:onclick", () => userProvidedString);
```

Do:

```js
import { ron } from "./directives-on-bind.js";

ron(btn, "click", (e) => {
  // Real function handler, no inline JS strings.
  doSomething();
});
```

✅ Confirmed: `ron` expects a function handler (or a signal returning a function), and never evaluates strings as code. 

---

## **4.4 Keep `compileOnBind` scoped to trusted roots only**

A safe hydration approach is:

* only compile the SSR root you own
* never compile an arbitrary container that could include user HTML

```js
import { compileOnBind } from "./directives-on-bind.js";

const appRoot = document.getElementById("app"); // trusted SSR mount point
const unbind = compileOnBind(appRoot, ctx);

// Later on route swap/unmount:
unbind();
```

✅ Confirmed: `compileOnBind` scans the subtree, binds, and returns an `unbind()` that disposes bound nodes. 

---

# **5. Event Interception Pitfalls (Safety & UX)**

Even when not “security” in the strict sense, certain patterns can harm user safety/UX:

## **5.1 Avoid global “prevent everything” handlers**

Because event modifiers wrap handlers, a broad `{ prevent:true }` can prevent defaults more aggressively than intended (depending on wrapper order and your filters). ✅ Confirmed: modifiers are applied through wrapping. 

**Safer pattern:** prevent only after your own checks in the handler:

```js
ron(document.body, "keydown", (e) => {
  if (e.key !== "Enter") return;
  e.preventDefault();
  submit();
});
```

---

## **5.2 Delegation root choice matters**

By default, delegation root is `document` (if available). You can override it. ✅ Confirmed. 

From a safety perspective:

* scoping the root reduces unintended interference with other parts of the page
* reduces “global” event capture risk (especially for keyboard events)

```js
import { setEventDelegationRoot } from "./directives-on-bind.js";

setEventDelegationRoot(document.getElementById("app"));
```

---

# **6. Security Checklist (Production Gate)**

Use this as a deployment checklist:

* [ ] **Text**: all user content is bound via `text`/`textContent` (never `innerHTML`) 
* [ ] **URLs**: `href/src` values are sanitized/allowlisted before binding 
* [ ] **No inline JS**: never bind untrusted values into `attr:on*` or similar sinks 
* [ ] **Trusted compilation only**: `compileOnBind` is only run on trusted SSR/app roots 
* [ ] **Plugin trust**: binder/modifier registration only from trusted internal code 
* [ ] **Scoped delegation**: consider setting a delegation root to reduce side effects 

---

# **7. Summary**

This module is **safe by default for text** and **safer than expression-driven directive systems** because it doesn’t evaluate code-like strings—but it still exposes powerful DOM sinks.

Your security posture depends on:

* choosing safe sinks (`textContent` over HTML sinks)
* sanitizing URLs and attributes
* never compiling untrusted markup
* keeping plugin/binder extensions trusted

Handled with those rules, `directives-on-bind.js` is a strong, low-level binding foundation for production apps. 

---

Reply: **“Begin Chapter 11”** to continue.

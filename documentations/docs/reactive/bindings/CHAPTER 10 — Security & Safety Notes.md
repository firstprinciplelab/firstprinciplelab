# **RawNode Reactive — `resources/assets/js/reactive/libs/bindings.js` Documentation**

## **CHAPTER 10 — Security & Safety Notes**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Security Posture of `bindings.js`**

`bindings.js` is a **DOM mutation layer**: it takes values (usually from signals/getters) and **writes them into the live DOM** via properties, attributes, classList, styles, dataset, and ARIA attributes. ✅ Confirmed.

Because it is intentionally **zero-dependency** and “build-free,” it also intentionally **does not ship an HTML/URL sanitizer** and does not attempt to guess “safe” vs “unsafe” content. In security terms, that means:

* ✅ Confirmed: `text()` writes via `textContent` (safe against HTML injection).
* ✅ Confirmed: `bind()` *by default* prefers **property assignment** if the property exists, otherwise it falls back to `setAttribute`.
* ✅ Confirmed: `attr()` calls `setAttribute(...)` / `setAttributeNS(...)` and does **no validation** of the attribute name/value beyond string conversion and ARIA boolean handling.
* ✅ Confirmed: `styleMap()` can set `style.cssText` when given a string (powerful, but also easy to misuse).

> **Warning**
> `bindings.js` will happily bind user-controlled data into sensitive DOM sinks (e.g. `innerHTML`, `onclick`, `href`, `src`) if you ask it to. That is not a bug — it’s the module’s contract. Your application must enforce what “safe” means.

---

# **2. Attack Surface Map**

The table below highlights the “DOM sinks” you should treat as security-sensitive.

| Binding / Sink                   | How it writes                                     |      Risk level | Why it matters                                                                                                                |
| -------------------------------- | ------------------------------------------------- | --------------: | ----------------------------------------------------------------------------------------------------------------------------- |
| `text()` / `bind(..., "text")`   | `node.textContent = ...`                          |         **Low** | Strings are inserted as text, not parsed HTML. ✅ Confirmed.                                                                   |
| `attr()` / `bind(..., "attr:*")` | `setAttribute(...)` / `setAttributeNS(...)`       |        **High** | Attributes can become event handlers (`on*`), navigation (`href`), loading (`src`), or SVG/XLink (`xlink:href`). ✅ Confirmed. |
| Default `bind(..., key)`         | prefers `el[key] = v` else `setAttribute`         |        **High** | Many properties are dangerous sinks (`innerHTML`, `outerHTML`, `srcdoc`, etc.). ✅ Confirmed.                                  |
| `styleMap()`                     | `style.cssText = ...` or `style.setProperty(...)` | **Medium–High** | CSS can trigger network requests via `url(...)`, and `cssText` can rewrite everything. ✅ Confirmed.                           |
| `classMap()`                     | `classList.add/remove`                            |             Low | Usually safe; main risk is DoS-style churn with huge class sets (see §7). ✅ Confirmed.                                        |
| `dataset()`                      | `node.dataset[k] = ...`                           |      Low–Medium | Data attributes are text, but might be consumed by third-party code in unsafe ways. ✅ Confirmed.                              |
| `aria()`                         | `setAttribute("aria-*", ...)`                     |             Low | Mostly accessibility data. Still: avoid placing secrets into DOM attributes. ✅ Confirmed.                                     |

---

# **3. The Two Big XSS Footguns**

## **3.1 Binding to `innerHTML` / `outerHTML` via default `bind()`**

Because the default `bind()` path prefers property assignment when a key exists, binding `innerHTML` is straightforward:

```js
import { bind } from "./bindings.js";

const el = document.querySelector("#box");

// ❌ UNSAFE if `userHtml()` can contain attacker-controlled HTML
bind(el, "innerHTML", () => userHtml());
```

✅ Confirmed: the default binding tries `el2[key] = v` when `key in el2`.

> **Warning**
> `bindings.js` does not escape or sanitize HTML. If you bind into HTML sinks, **you own the sanitization**.

## **3.2 Binding to event-handler attributes (`attr:onclick`, `attr:onerror`, …)**

Because `attr()` is just `setAttribute(...)`, it can create inline event handlers if you bind `on*` attributes:

```js
import { bind } from "./bindings.js";

const img = document.querySelector("img");

// ❌ UNSAFE: inline handler attributes are script execution sinks
bind(img, "attr:onerror", () => "alert('pwned')");
```

✅ Confirmed: `attr()` uses `setAttribute` / `setAttributeNS` for non-nullish values.

> **Tip**
> Prefer real event listeners (e.g. via `directives.js` `r-on`) rather than event-handler attributes.
>
> `bindings.js` is a mutation layer, not an event system.

---

# **4. URL & Navigation Safety (`href`, `src`, SVG `xlink:href`)**

## **4.1 Why URLs are special**

Binding `href` / `src` can:

* Navigate the browser (user clicks)
* Trigger network requests (image/script/iframe loads)
* Enable “javascript:” style attacks if your app permits them

`bindings.js` does not restrict schemes.

✅ Confirmed: `attr()` will set whatever string you provide.

## **4.2 SVG/XLink gotcha**

`attr()` supports namespace prefixes like `xlink:*` and uses `setAttributeNS` for those. ✅ Confirmed.

That means this is possible:

```js
import { bind } from "./bindings.js";

const use = document.querySelector("use");

// ⚠️ Treat as URL-sensitive too (SVG/XLink)
bind(use, "attr:xlink:href", () => "#icon-check");
```

✅ Confirmed: `nsForAttr()` maps `xlink:*` to the XLink namespace.

---

# **5. Hardening Pattern: “Safe Binders” with `registerBinder()`**

One of the best ways to enforce safety is to **override dangerous keys at the binding layer**, so even accidental usage becomes safe-by-default.

✅ Confirmed: `bind()` checks `findLocalBinder(key)` first, and the local registry is **last-registered-wins** (it iterates from the end).

## **5.1 Block `innerHTML` entirely**

```js
import { registerBinder, text } from "./bindings.js";

/**
 * ❌ Disallow binding to innerHTML by forcing it to textContent instead.
 * This is a strong “default safe” posture.
 */
const unregister = registerBinder("innerHTML", (el, _key, get, opts) => {
  // Force safe output instead of HTML parsing:
  return text(el, () => get(), opts);
});

// Later, if you want to remove the policy:
// unregister();
```

Why this works:

* `bind(el, "innerHTML", ...)` will match your local binder first. ✅ Confirmed.
* You route it to `text()`, which uses `textContent`. ✅ Confirmed.

## **5.2 Allow HTML *only* via an explicit “unsafe” key**

A common enterprise pattern is: **make unsafe behavior noisy and explicit**.

```js
import { registerBinder } from "./bindings.js";

// Policy: block "innerHTML", allow "unsafe:html"
registerBinder("innerHTML", (el) => {
  console.warn("[bindings] innerHTML is blocked by policy:", el);
  return () => {}; // no-op disposer
});

registerBinder("unsafe:html", (el, _key, get) => {
  // Opt-in: you MUST sanitize before returning a string here.
  // This binder intentionally does not sanitize.
  const stop = () => {}; // replace with your own reactive wiring if desired
  el.innerHTML = String(get() ?? "");
  return stop;
});
```

> **Note**
> The second binder above is intentionally “manual.” If you want it reactive, implement it using your app’s signal/effect patterns (or reuse the normal `bind()` path after sanitizing).
>
> `mountReactive()` is internal, so custom binders need to either:
>
> * call exported helpers like `text()`, `attr()`, `prop()`, etc., or
> * implement their own effect wiring.

---

# **6. Plugins & Observability: Security Implications**

`bindings.js` offers a local plugin hook system:

* `useBindingsPlugin({ onBindCreate, onBindUpdate, onBindError, onIdle })` ✅ Confirmed.
* Plugin calls are wrapped in try/catch and never throw. ✅ Confirmed.

This is great for production stability — but security-wise you should treat plugins as:

### **Trusted code with full visibility**

Plugins receive `el`, `key`, and values on updates. ✅ Confirmed (create/update).

That means a plugin can:

* observe sensitive data you bind into DOM
* log it, export it, or mutate it

> **Warning**
> Do not load third-party “bindings plugins” in high-trust environments unless you treat them like internal code and review them.

### **“Silent failure” is part of the runtime**

Scheduling and plugin invocation swallow errors:

* scheduled tasks `fn()` are wrapped in try/catch ✅ Confirmed.
* plugin hooks swallow ✅ Confirmed.

So, if you need strict auditing, add explicit logging in your own plugin:

```js
import { useBindingsPlugin } from "./bindings.js";

useBindingsPlugin({
  onBindCreate({ el, key }) {
    // Detect risky sinks early
    if (key === "innerHTML" || String(key).startsWith("attr:on")) {
      console.warn("[bindings] risky bind created:", key, el);
    }
  },
  onBindUpdate({ el, key, next }) {
    if (key === "href" || key === "src") {
      console.info("[bindings] URL updated:", key, next, el);
    }
  },
  onBindError(err) {
    console.error("[bindings] bind error:", err);
  }
});
```

✅ Confirmed: these hooks exist and are invoked from `mountReactive()` and scheduler idle. 

---

# **7. “Safety” Includes UI Denial-of-Service (DoS) Risks**

Even if you avoid XSS, you can still create a “soft DoS” by binding extremely large sets repeatedly.

`classMap()` is designed to chunk work and schedule it in low priority lanes. ✅ Confirmed.

However, it’s still inherently:

* O(n) to compute diffs for `prev` and `next`
* O(n) DOM calls to add/remove many classes

✅ Confirmed: it builds removal and add arrays and iterates over them.

> **Tip**
> If class names come from untrusted or unbounded input, clamp them:
>
> * max number of classes
> * max length per class
> * allowlist a known set

Similarly, `styleMap()` can accept a raw string and overwrite `cssText`. ✅ Confirmed.

In high-trust apps, consider blocking raw `cssText` use via `registerBinder("style", ...)` unless you explicitly need it.

---

# **8. Recommended Production Hardening Checklist**

These are “enterprise defaults” that pair well with `bindings.js`:

### **8.1 Enforce safe sinks**

* Use `text()` for user-facing content whenever possible. ✅ Confirmed safe sink uses `textContent`.
* Block or sanitize `innerHTML` bindings with `registerBinder()` (see §5). ✅ Confirmed registry exists and is checked first.

### **8.2 Treat URLs as untrusted input**

* Disallow `javascript:` and unexpected schemes
* Consider an allowlist for `href/src`

### **8.3 Use CSP (Content Security Policy)**

Even though `bindings.js` itself does not use `eval()` or dynamic code execution, CSP is still your best safety net against:

* inline event handler attributes (`onclick="..."`)
* injected scripts from unsafe HTML flows

### **8.4 Don’t put secrets into the DOM**

Even “safe” sinks like `textContent` and `dataset` are readable by:

* the user
* browser extensions
* third-party scripts you load

✅ Confirmed: dataset and aria are set as plain strings/attributes.

---

# **9. Chapter Summary**

Security with `bindings.js` comes down to a simple rule:

### **`bindings.js` is powerful, but it is not a sanitizer.**

✅ Confirmed behaviors to rely on:

* `text()` is safe against HTML parsing because it writes `textContent`.
* `attr()` and default `bind()` will set whatever you give them (high power, high responsibility).
* You can enforce safety policies centrally using `registerBinder()` (last registered wins).
* Plugins are safe-from-throwing but should be treated as trusted internal code. 

---

Reply: **“Begin Chapter 11”** to continue.

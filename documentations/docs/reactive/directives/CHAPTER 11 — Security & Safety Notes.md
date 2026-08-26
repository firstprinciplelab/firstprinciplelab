# **RawNode Reactive — resources/assets/js/reactive/libs/directives.js Documentation**

## **CHAPTER 11 — Security & Safety Notes**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

`directives.js` is intentionally safer than many template-binding systems because it avoids evaluating arbitrary JavaScript strings in attributes.

That design choice matters.

This module generally treats attribute values as:

* context lookup keys
* dotted paths
* simple literals
* string constants

It does **not** run attribute values through `eval()`, `new Function()`, or inline JavaScript expression execution.

Still, `directives.js` performs real DOM operations, attaches event listeners, mutates attributes, sets styles, intercepts links, and can inject HTML when explicitly requested. Those behaviors require clear security boundaries.

This chapter documents the confirmed safety properties and the places where developers must be careful.

---

# **2. Security Surface Overview**

| Area                 | Risk Level | APIs / Features                                         | Main Concern                                                      |
| -------------------- | ---------: | ------------------------------------------------------- | ----------------------------------------------------------------- |
| Text binding         |        Low | `rbind(..., "textContent", ...)`                        | Safe text output.                                                 |
| HTML binding default |        Low | `rbind(..., "innerHTML", value)` without `htmlUnsafe()` | Uses text output, not parsed HTML.                                |
| Unsafe HTML          |       High | `htmlUnsafe()`                                          | Direct `innerHTML` injection.                                     |
| Attribute binding    |     Medium | `rbind(el, key, value)`                                 | Dangerous attributes or unexpected URL/protocol values.           |
| Style binding        |     Medium | `rbind(el, "style", value)`                             | Arbitrary CSS values if user-controlled.                          |
| Event binding        |     Medium | `ron()`, `r-on:*`                                       | Preventing defaults, global listeners, duplicate listeners.       |
| Router links         |     Medium | `rlink()`                                               | Intercepted navigation and URL trust.                             |
| Prefetch             |     Medium | `rprefetch()`                                           | Fetching unwanted or attacker-controlled paths.                   |
| Model binding        | Low/Medium | `x-model`, `rmodel()`                                   | User input normalization and parsing.                             |
| List rendering       |     Medium | `rlist()`                                               | Renderer controls DOM creation; unsafe rendering can inject HTML. |
| Cleanup lifecycle    |     Medium | `disposeNode()`, returned disposers                     | Leaks can leave stale privileged handlers active.                 |

---

# **3. No Attribute Expression Evaluation**

A major safety feature is that directive attributes are **not evaluated as JavaScript**.

This:

```html
<div r-show="count > 3"></div>
```

does **not** execute:

```js
count > 3
```

Instead, the registry path tries to resolve:

```js
ctx["count > 3"]
```

If that does not exist, the value falls back to the string:

```js
"count > 3"
```

---

## **3.1 Why This Is Safer**

Because attribute strings are not evaluated, this module avoids a common XSS category:

```html
<div r-bind:text="someInjectedJavaScript()"></div>
```

The string is treated as a key or literal, not executable code.

> Tip
> Put logic in JavaScript values, signals, computed values, or functions stored in `ctx`, not in HTML attributes.

Correct pattern:

```js
import { signal, computed } from "./reactivity.js";

const count = signal(0);

const ctx = {
  countIsLarge: computed(() => count() > 3)
};
```

```html
<div r-show="countIsLarge"></div>
```

---

## **3.2 What This Does Not Protect Against**

This safety model does not protect you if you:

* pass unsafe HTML into `htmlUnsafe()`
* build DOM using unsafe `innerHTML` inside `render()`
* bind untrusted values into dangerous attributes
* implement custom directives that evaluate strings
* pass attacker-controlled URLs to router helpers

The core avoids expression evaluation, but your custom code can still introduce risk.

---

# **4. HTML Injection and XSS**

The most important security boundary in this module is `rbind()` HTML behavior.

---

## **4.1 Safe Default HTML Behavior**

When using:

```js
rbind(el, "html", value);
rbind(el, "innerHTML", value);
```

the module checks whether the value is explicitly marked unsafe:

```js
if (v && v.__htmlUnsafe === true) {
  el.innerHTML = v.html;
} else {
  el.textContent = v == null ? "" : escapeHtml(String(v));
}
```

So by default, values are written through `textContent`, not parsed as HTML.

Example:

```js
import { signal } from "./reactivity.js";
import { rbind } from "./directives.js";

const userText = signal("<script>alert('no')</script>");

rbind(document.getElementById("out"), "innerHTML", userText);
```

This does **not** execute the markup.

> Note
> Because the implementation escapes the string and then assigns it to `textContent`, characters like `<` and `&` may appear as escaped entity text. This is safe, but it may not be the display format you expect for plain text. For normal text output, prefer `textContent`.

Recommended:

```js
rbind(el, "textContent", userText);
```

---

## **4.2 Unsafe HTML Escape Hatch**

`htmlUnsafe()` marks a value as trusted HTML:

```js
import { htmlUnsafe } from "./directives.js";

htmlUnsafe("<strong>Trusted HTML</strong>");
```

Then `rbind()` injects it using:

```js
el.innerHTML = v.html;
```

Example:

```js
import { signal } from "./reactivity.js";
import { rbind, htmlUnsafe } from "./directives.js";

const trustedHtml = signal("<strong>System-rendered content</strong>");

rbind(
  document.getElementById("out"),
  "innerHTML",
  () => htmlUnsafe(trustedHtml())
);
```

---

## **4.3 Unsafe HTML Rules**

> Warning
> Treat `htmlUnsafe()` as a security boundary. It is not a sanitizer.

Only use `htmlUnsafe()` when the string is:

* fully controlled by your application
* generated by a trusted server/template engine
* sanitized by a dedicated sanitizer before it reaches `htmlUnsafe()`

Avoid:

```js
rbind(el, "innerHTML", () => htmlUnsafe(userInput()));
```

Prefer:

```js
rbind(el, "textContent", userInput);
```

or:

```js
rbind(el, "innerHTML", sanitizedTrustedHtml);
```

where `sanitizedTrustedHtml` has already gone through an actual sanitizer in your application layer.

---

# **5. Attribute Binding Safety**

`rbind(el, key, src)` can bind arbitrary properties or attributes.

For unknown keys, the module does:

```js
if (v == null || v === false) {
  el.removeAttribute(key);
} else {
  el.setAttribute(key, String(v === true ? "" : v));
}
```

This is powerful, but it means **you must treat attribute names and values as trusted configuration**, not arbitrary user input.

---

## **5.1 Safe Attribute Binding**

Safe examples:

```js
rbind(button, "disabled", isDisabled);
rbind(input, "placeholder", placeholderText);
rbind(img, "alt", imageAltText);
rbind(panel, "aria-expanded", isOpen);
```

These are generally safe because they do not create executable code.

---

## **5.2 Risky Attribute Binding**

Be careful with:

| Attribute / Property                    | Risk                                                                    |
| --------------------------------------- | ----------------------------------------------------------------------- |
| `href`                                  | Can navigate to unwanted protocols or attacker-controlled destinations. |
| `src`                                   | Can request attacker-controlled resources.                              |
| `srcdoc`                                | Can inject HTML into an iframe.                                         |
| `style`                                 | Can apply arbitrary CSS.                                                |
| `target`                                | Can affect tab/window behavior.                                         |
| Event-like attributes such as `onclick` | Avoid binding these entirely. Use `ron()` instead.                      |

> Warning
> Do not let untrusted users control attribute **names**. Keep `key` static and controlled by your code.

Avoid:

```js
// Dangerous if user controls both name and value
rbind(el, userChosenAttributeName, userChosenValue);
```

Prefer:

```js
// Safer: developer controls attribute name
rbind(el, "aria-label", userText);
```

---

# **6. URL and Navigation Safety**

`directives.js` includes router helpers:

* `rlink(el, router, path, opts)`
* `rprefetch(el, router, path, policy)`

These helpers do not validate URLs. They pass paths to your router.

---

## **6.1 `rlink()` Safety Model**

`rlink()`:

* converts the path with `String(path || "/")`
* intercepts normal clicks
* ignores modifier-key clicks
* respects non-`_self` targets
* calls:

```js
router.navigate(href, { replace: !!opts.replace });
```

It does **not** check:

* whether `href` is same-origin
* whether the protocol is safe
* whether the path is allowed by your route table
* whether the user is authorized

Your router must enforce that.

---

## **6.2 Recommended URL Validation Pattern**

Use a safe router wrapper:

```js
function isSafeInternalPath(path) {
  try {
    const url = new URL(path, window.location.origin);

    if (url.origin !== window.location.origin) return false;
    if (!url.pathname.startsWith("/")) return false;

    return true;
  } catch {
    return false;
  }
}

const router = {
  navigate(path, opts = {}) {
    if (!isSafeInternalPath(path)) {
      console.warn("Blocked unsafe navigation path:", path);
      return;
    }

    history[opts.replace ? "replaceState" : "pushState"]({}, "", path);
  }
};
```

Then:

```js
rlink(anchor, router, "/dashboard");
```

---

## **6.3 SDSPA Fallback Safety**

If a route is not handled client-side, fallback should be explicit:

```js
const router = {
  navigate(path, opts = {}) {
    if (!isSafeInternalPath(path)) {
      console.warn("Blocked unsafe path:", path);
      return;
    }

    if (!clientRoutes.has(path)) {
      window.location.assign(path);
      return;
    }

    history[opts.replace ? "replaceState" : "pushState"]({}, "", path);
  }
};
```

> Warning
> Because `rlink()` calls `preventDefault()` before `router.navigate()`, an unknown route can appear broken if your router does not implement fallback behavior.

---

# **7. Prefetch Safety**

`rprefetch()` calls:

```js
router.prefetch(href).catch(noop)
```

It does not validate `href`, deduplicate requests, enforce same-origin rules, or abort requests.

---

## **7.1 Risks**

Prefetching attacker-controlled or unbounded URLs can cause:

* unnecessary network requests
* private route probing
* load spikes
* accidental fetches to unintended endpoints
* wasted bandwidth on mobile/slow connections

---

## **7.2 Hardened Prefetch Router**

```js
const prefetched = new Set();

function isSafePrefetchPath(path) {
  try {
    const url = new URL(path, window.location.origin);
    return url.origin === window.location.origin && url.pathname.startsWith("/");
  } catch {
    return false;
  }
}

const router = {
  async prefetch(path) {
    if (!isSafePrefetchPath(path)) return;
    if (prefetched.has(path)) return;

    prefetched.add(path);

    // Replace with your real prefetch logic.
    await fetch(path, {
      method: "GET",
      credentials: "same-origin"
    });
  }
};
```

Use:

```js
rprefetch(link, router, "/docs", "hover");
```

---

## **7.3 Prefetch Policy Guidance**

| Policy        | Security/Safety Notes                                               |
| ------------- | ------------------------------------------------------------------- |
| `"hover"`     | Good default; user intent is likely.                                |
| `"visible"`   | Useful for below-the-fold links; may prefetch more than users need. |
| `"immediate"` | Use sparingly; can eagerly fetch routes without user intent.        |

> Note
> The current `cancel()` function in `rprefetch()` is a no-op. If cancellation matters, implement it in your router/cache layer.

---

# **8. Event Binding Safety**

Event directives can change application behavior significantly.

The module supports:

* scanner `r-on:*="methodName"`
* primitive `ron(el, type, handler, opts)`
* registry `r-on` directive

---

## **8.1 Prefer Function References Over Inline Code**

Scanner events only look up a method:

```html
<button r-on:click="save"></button>
```

```js
const ctx = {
  save(e) {
    // controlled code path
  }
};
```

This is safer than inline JS because the attribute value is not executed.

---

## **8.2 Preventing Default Safely**

`ron()` delegated listeners are attached as passive:

```js
document.addEventListener(type, rootHandler, { passive: true });
```

So this may not reliably prevent default:

```js
ron(link, "click", handler, {
  mod: { prevent: true }
});
```

Use direct binding:

```js
ron(link, "click", handler, {
  mod: {
    prevent: true,
    capture: true
  }
});
```

---

## **8.3 Global Event Listener Safety**

Modifiers like:

```js
{ window: true }
{ document: true }
```

attach global listeners.

Example:

```js
ron(document.body, "keydown", closeModal, {
  mod: {
    document: true,
    esc: true
  }
});
```

Always store the cleanup or ensure the owner element is disposed:

```js
const off = ron(document.body, "keydown", closeModal, {
  mod: {
    document: true,
    esc: true
  }
});

// later
off();
```

> Warning
> Leaked global listeners can keep sensitive UI behavior active after a component or route has been removed.

---

## **8.4 Outside Click Safety**

`outside` checks:

```js
if (el.contains(e.target)) return;
```

This is simple and effective for regular DOM trees.

Potential pitfalls:

* Shadow DOM retargeting may behave differently than expected.
* Portaled content outside `el` will count as “outside.”
* Multiple overlays may need coordination.

Best practice:

```js
const offOutside = ron(panel, "click", close, {
  mod: { outside: true }
});
```

Clean it up:

```js
offOutside();
```

---

# **9. Model Binding Safety**

Model binding accepts user input by design.

The module does not validate form values; it only reads, optionally coerces, and writes to signals.

---

## **9.1 `x-model` Scanner Safety**

Scanner `x-model`:

* requires a signal-like function
* writes input values to `.set()`
* converts checkbox to boolean
* converts number input with `Number(value)`

It does not validate:

* email format
* min/max
* required fields
* server authorization
* business rules

---

## **9.2 `rmodel()` Coercion Safety**

`rmodel()` options:

```js
{
  trim,
  number,
  lazy,
  debounce,
  parse
}
```

These are transformations, not validation.

Example safe validation pattern:

```js
import { signal, computed } from "./reactivity.js";
import { rmodel, rbind } from "./directives.js";

const email = signal("");

const emailError = computed(() => {
  const value = email();

  if (!value) return "Email is required.";
  if (!value.includes("@")) return "Enter a valid email.";

  return "";
});

rmodel(document.getElementById("email"), email, {
  trim: true,
  lazy: true
});

rbind(document.getElementById("email-error"), "textContent", emailError);
```

> Warning
> Client-side validation is user experience, not security. Enforce validation and authorization on the server as well.

---

## **9.3 Number Coercion Caveat**

With `number: true`, empty string becomes `0`:

```js
Number("") === 0
```

If `""` and `0` have different meanings in your domain, use a custom parser:

```js
rmodel(input, amount, {
  parse(v) {
    if (v === "") return null;

    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
});
```

---

# **10. List Rendering Safety**

`rlist()` itself converts non-Node render output into text nodes:

```js
asNode(x)
```

If `render()` returns a string, it becomes a text node, not HTML.

That is a safe default.

---

## **10.1 Safe List Rendering**

```js
rlist(host, {
  each: items,
  key: item => item.id,
  render(item) {
    const row = document.createElement("div");
    row.textContent = item.label;
    return row;
  }
});
```

---

## **10.2 Unsafe List Rendering**

Avoid using `innerHTML` with untrusted data:

```js
rlist(host, {
  each: items,
  key: item => item.id,
  render(item) {
    const row = document.createElement("div");

    // Unsafe if item.html is user-controlled
    row.innerHTML = item.html;

    return row;
  }
});
```

Prefer:

```js
row.textContent = item.label;
```

or sanitize before assigning HTML.

---

## **10.3 Key Safety**

Keys are stringified:

```js
String(keyFn(item, index))
```

Security concern is low, but correctness matters.

Avoid attacker-controlled duplicate keys because they can cause unexpected node reuse.

Best practice:

```js
key(item) {
  return item.id;
}
```

where `id` is stable and unique.

---

# **11. Cleanup as a Safety Feature**

Cleanup is not only about performance. It is also about safety.

Stale listeners can keep old behavior alive after UI is removed.

Examples:

* a removed modal still has a global Escape listener
* an old route still reacts to input events
* a stale submit handler posts with outdated state
* a removed link still intercepts navigation

---

## **11.1 Safe Teardown for Scanner Bindings**

```js
const unbind = compile(root, ctx);

// later
unbind();
disposeNode(root);
root.remove();
```

Recommended order:

1. run scanner cleanup
2. run tracked disposers
3. remove DOM

---

## **11.2 Safe Teardown for Direct Primitives**

For `ron()`:

```js
const off = ron(button, "click", handler);

// later
off();
```

For `rlist()`:

```js
const list = rlist(host, spec);

// later
list.dispose();
disposeNode(host);
```

For `rmodel()`, `rbind()`, `rshow()`:

```js
disposeNode(el);
```

because their disposers are tracked against the element.

---

## **11.3 Manual Removal Warning**

Avoid:

```js
root.remove();
```

when the subtree contains directives.

Prefer:

```js
disposeNode(root);
root.remove();
```

or use DomX removal APIs / auto-dispose if your app enables them.

---

# **12. Custom Directive Safety**

Custom directives registered with `registerDirective()` can do anything JavaScript can do, so they should follow strict rules.

---

## **12.1 Safe Custom Directive Pattern**

```js
import { registerDirective } from "./directives.js";

registerDirective("safe-title", () => ({
  mount(el, value) {
    el.setAttribute("title", String(value ?? ""));
  },

  update(el, value) {
    el.setAttribute("title", String(value ?? ""));
  }
}));
```

This is safe because it:

* does not evaluate strings
* does not inject HTML
* keeps behavior narrow

---

## **12.2 Cleanup-Aware Custom Directive Pattern**

```js
registerDirective("document-key", (ctx) => ({
  mount(el, value, args) {
    const key = args.arg || "Escape";

    const handler = (event) => {
      if (event.key === key && typeof value === "function") {
        value(event);
      }
    };

    document.addEventListener("keydown", handler);

    ctx.onCleanup(() => {
      document.removeEventListener("keydown", handler);
    });
  }
}));
```

This is safe because it removes the global listener on cleanup.

---

## **12.3 Dangerous Custom Directive Pattern**

Avoid:

```js
registerDirective("eval", () => ({
  mount(el, value) {
    // Dangerous: executes arbitrary strings
    new Function(String(value))();
  }
}));
```

Avoid:

```js
registerDirective("unsafe-html", () => ({
  update(el, value) {
    // Dangerous if value is not sanitized
    el.innerHTML = String(value ?? "");
  }
}));
```

If you need HTML:

```js
registerDirective("trusted-html", () => ({
  update(el, value) {
    // Only pass sanitized/trusted content to this directive.
    el.innerHTML = String(value ?? "");
  }
}));
```

…and document that boundary clearly in your application.

---

# **13. Hardening Checklist**

Use this checklist before shipping directive-heavy pages.

## **13.1 HTML and Content**

* Prefer `textContent` for user text.
* Use `htmlUnsafe()` only for trusted or sanitized HTML.
* Avoid `innerHTML` inside custom `render()` functions unless sanitized.
* Do not bind untrusted values to `srcdoc`.

---

## **13.2 Attributes and URLs**

* Keep attribute names controlled by developers.
* Validate `href`, `src`, and router paths.
* Prefer same-origin route validation for `rlink()` and `rprefetch()`.
* Keep real `href` attributes on anchors for accessibility and fallback.
* Implement router fallback explicitly for unknown routes.

---

## **13.3 Events**

* Use `ron()` instead of inline event attributes.
* Use direct binding (`capture: true`) when `preventDefault()` must work.
* Clean up global listeners.
* Avoid repeated `compile()` calls without `unbind()`.

---

## **13.4 Forms**

* Treat client validation as UX only.
* Validate all submitted data on the server.
* Be careful with `number: true` and empty strings.
* Use `parse` for domain-specific normalization.
* Avoid trimming fields where whitespace is meaningful.

---

## **13.5 Lists**

* Use stable unique keys.
* Avoid unsafe `innerHTML` in `render()`.
* Dispose list regions when removed.
* Enable or implement cleanup for item nodes that contain listeners/effects.

---

## **13.6 Lifecycle**

* Pair every mount with cleanup.
* Use `disposeNode(root)` before or after manual DOM removal.
* Store returned cleanup functions from `compile()`, `ron()`, and `rlist()`.
* Listen to `directive:error` in development.

---

# **14. Safe Defaults and Explicit Escape Hatches**

`directives.js` has several safety-oriented defaults:

| Feature               | Safe Default                            | Escape Hatch                                        |
| --------------------- | --------------------------------------- | --------------------------------------------------- |
| Attribute expressions | Not evaluated                           | Put logic in `ctx` functions/computed values        |
| HTML binding          | Text output                             | `htmlUnsafe()`                                      |
| String list output    | Text node                               | Return a DOM node manually                          |
| Router navigation     | Preserves modifier-key/new-tab behavior | Router controls final navigation                    |
| Cleanup               | Disposers tracked                       | Manual `disposeNode()` when removing nodes directly |
| Event binding         | Function lookup / handler references    | Custom directives can do more, but must clean up    |

The philosophy is:

> **Safe by default, explicit when dangerous.**

---

# **15. Chapter Summary**

Security in `directives.js` is mostly about respecting boundaries:

* Attribute values are not JavaScript expressions.
* HTML is not parsed unless you explicitly call `htmlUnsafe()`.
* Router helpers do not validate paths; your router must.
* Prefetch helpers do not validate or deduplicate; your router/cache must.
* Event handlers and global listeners must be cleaned up.
* Custom directives must avoid `eval`, unsafe `innerHTML`, and missing teardown.
* Client-side model validation must not replace server-side validation.

The most important production rules are:

```js
// Prefer safe text
rbind(el, "textContent", userText);

// Use unsafe HTML only for trusted/sanitized content
rbind(el, "innerHTML", () => htmlUnsafe(trustedHtml));

// Validate route paths in your router
rlink(anchor, safeRouter, "/dashboard");

// Clean up before removing directive-owned DOM
disposeNode(root);
root.remove();
```

If you follow those rules, `directives.js` gives you a strong safety baseline while keeping the full power of native DOM APIs available when you need it.

---

Reply: **“Begin Chapter 12”** to continue.

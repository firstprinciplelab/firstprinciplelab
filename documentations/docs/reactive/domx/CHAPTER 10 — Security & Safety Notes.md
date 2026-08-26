# **RawNode Reactive — DomX (resources/assets/js/reactive/libs/domx.js) Documentation**

## **CHAPTER 10 — Security & Safety Notes**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Security Posture: What DomX Guarantees vs What It Doesn’t**

DomX is designed to be **safe by default** in the places where frontend libraries most commonly create XSS risks:

* **Strings become `Text` nodes by default** when inserted via DOM-insertion helpers (e.g. `.append("…")`), instead of being treated as HTML.
* `.html()` (safe mode) writes to `textContent`, not `innerHTML`.
* Any “unsafe” behavior is **explicitly opt-in** through flags or “unsafe” APIs. 

### ✅ Confirmed guarantees (from code)

DomX guarantees the following behaviors:

1. **Safe string insertion by default**

   * Insertions convert strings to `Text` nodes unless you explicitly mark them unsafe. 
2. **Unsafe HTML is never silent**

   * You must call `.htmlUnsafe()` / `.html(…, { unsafe:true })`, or pass `{ unsafe:true }` to insertion methods, to get HTML parsing. 
3. **DomX does not throw from its plugin/event bus**

   * Plugin and bus callbacks are wrapped in `try { … } catch {}`; they’re for orchestration/instrumentation, not enforcement. 

### ❗ Non-goals (what DomX intentionally does not do)

DomX does **not**:

* **Sanitize HTML** for you (no dependency, no sanitizer included).
* Validate URL schemes (`href`, `src`) when setting attributes.
* Block unsafe operations via plugins (plugins can observe/log, but cannot reliably prevent an unsafe call). 

> Tip
> Treat DomX like “native DOM APIs with guard rails”: safe defaults, explicit escape hatches, and zero magic.

---

# **2. XSS & HTML Injection Surfaces**

This is the most important part of DomX security: **anything that ends up in `innerHTML` or in HTML parsing** can become an XSS vector if it contains attacker-controlled content.

DomX has **three** main HTML parsing paths.

---

## **2.1 Unsafe HTML APIs (`innerHTML` paths)**

### **A) `.htmlUnsafe(v)` / `.html(v, { unsafe:true })`**

* Writes to `el.innerHTML` directly.
* Runs cleanup for existing descendants first (to prevent reactive/effect leaks).
* Fires plugin hooks `beforeHtml` and `afterHtml` (best-effort). 

```js
import $ from "./domx.js";

const userSuppliedHtml = "<img src=x onerror=alert(1)>"; // DO NOT DO THIS

$("#out").htmlUnsafe(userSuppliedHtml); // unsafe by definition
```

> Warning
> `.htmlUnsafe()` is **never safe** for untrusted strings. DomX does not sanitize and does not attempt to make it safe. 

---

### **B) `.bindHtml(getter, { unsafe:true, sanitize })`**

`bindHtml()` is the reactive version of `.html()`:

* In **safe mode** it writes to `textContent`.
* In **unsafe mode** it writes to `innerHTML`.
* If you provide a `sanitize(next)` function, it runs before injecting HTML. 

```js
import $ from "./domx.js";
import { signal } from "./effect-shim.js";

const html = signal("<b>Hello</b>");

// Example: safest is not using unsafe at all
$("#out").bindHtml(() => html()); // becomes literal text: "<b>Hello</b>"

// If you must render HTML, sanitize it first:
$("#out").bindHtml(() => html(), {
  unsafe: true,
  sanitize: (s) => {
    // Use a real sanitizer in production.
    // Here we *deny* HTML by escaping — safe but removes formatting.
    return String(s).replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));
  }
});
```

> Note
> The `sanitize` hook is the **only built-in place** where DomX transforms HTML before insertion. Plugins do not get to replace the HTML string because DomX ignores plugin return values.  

---

## **2.2 HTML Parsing via insertion helpers (`template.innerHTML` path)**

Many developers forget that “append a string” can become HTML in some libraries. In DomX:

* `.append("…")` is **safe by default** (string → Text node).
* But you can opt into HTML parsing via `{ unsafe:true }` on insertion APIs like:

  * `.append(x, opts)`
  * `.prepend(x, opts)`
  * `.before(x, opts)`
  * `.after(x, opts)`
  * `.replaceWith(x, opts)` 

When `{ unsafe:true }`, DomX parses HTML by:

1. Creating a `<template>`
2. Assigning `tpl.innerHTML = x`
3. Returning `tpl.content` (`DocumentFragment`) to be inserted. 

```js
import $ from "./domx.js";

const untrusted = "<img src=x onerror=alert(1)>";

// Safe (Text node):
$("#out").append(untrusted);

// Unsafe (HTML parsing):
$("#out").append(untrusted, { unsafe: true });
```

> Warning
> **Unsafe insertion is still HTML injection**, even if it’s not called “htmlUnsafe”. The `{ unsafe:true }` option means “treat strings as HTML”. 

### ✅ Confirmed edge case: insert events don’t fire for fragment children

DomX emits `"insert:start"` / `"insert:end"` events only for nodes whose `nodeType === 1` (Elements). If you insert unsafe HTML via a string, DomX inserts a `DocumentFragment` (`nodeType === 11`), so **DomX’s insert-phase events won’t fire for the fragment’s children**. 

If you’re building auditing/instrumentation, this matters.

---

## **2.3 `wrap(wrapper)` can be implicitly unsafe**

`wrap(wrapper)` behaves like:

* If `wrapper` is a DOM node → it is cloned and used.
* Else `wrapper` is coerced to a string and treated as **unsafe HTML** (parsed via the same template mechanism). 

```js
import $ from "./domx.js";

const el = $("#target");

// ✅ Safer: build wrapper as a node
const box = document.createElement("div");
box.className = "box";
el.wrap(box);

// ⚠️ Risky: string wrapper is treated as HTML
el.wrap('<div class="box"></div>');
```

> Warning
> Never pass untrusted input into `wrap("<...>")`. If wrapper markup is user-controlled, build nodes programmatically instead.

---

## **2.4 Risk matrix: what’s safe vs unsafe**

| API surface                                                                   | Default behavior                 | Unsafe trigger         | Risk level    | Safer alternative                                        |
| ----------------------------------------------------------------------------- | -------------------------------- | ---------------------- | ------------- | -------------------------------------------------------- |
| `.text(v)`                                                                    | `textContent = …`                | none                   | Low           | Safe by design                                           |
| `.html(v)`                                                                    | **safe mode** uses `textContent` | `{ unsafe:true }`      | Medium → High | Prefer `.html(v)` safe mode unless you fully control `v` |
| `.htmlUnsafe(v)`                                                              | `innerHTML = …`                  | always                 | High          | Avoid unless `v` is trusted/sanitized                    |
| `.bindHtml(getter)`                                                           | safe mode `textContent`          | `{ unsafe:true }`      | Medium → High | Prefer safe mode; if unsafe, always sanitize             |
| `.append(x)` / `.prepend(x)` / `.before(x)` / `.after(x)` / `.replaceWith(x)` | string → Text node               | `opts.unsafe === true` | Medium → High | Pass Nodes/Fragments you created yourself                |
| `.wrap(wrapper)`                                                              | Node wrapper → safe              | wrapper is a string    | Medium → High | Pass a real DOM node wrapper                             |

(Confirmed from implementation.) 

---

# **3. URL Handling & Attribute Safety**

DomX’s attribute APIs are intentionally “thin”:

* `.attr(name, value)` converts `value` to string and sets it.
* `.bindAttr(name, sig)` sets/removes attributes reactively. 

DomX does **not** sanitize `href`, `src`, or validate URL schemes.

### Recommended hardening: allow-list URL schemes

RawNode’s `helpers.js` provides `safeUrl(url, fallback)` which allow-lists common safe schemes (`http`, `https`, `mailto`, `tel`, `ws`, `wss`, or relative), otherwise returns a fallback like `about:blank`. 

```js
import $ from "./domx.js";
import { signal } from "./effect-shim.js";
import { safeUrl } from "./helpers.js";

const href = signal("javascript:alert(1)"); // malicious input

$("a#link").bindAttr("href", () => safeUrl(href(), "about:blank"));
```

> Tip
> If you bind any user-influenced URL into `href`, `src`, `action`, or `formaction`, wrap it in `safeUrl()` (or your own allow-list validator).  

### Attribute gotcha: `bindAttr()` treats booleans specially

`bindAttr(name, sig)` checks if `name in el` and the property is boolean. For booleans it sets both:

* the property `el[name] = !!v`
* the attribute presence `setAttribute(name, "")` vs `removeAttribute(name)` 

That’s correct for many boolean attributes, but you should still avoid binding untrusted values into security-sensitive attrs.

---

# **4. Event Interception & “Outside Click” Pitfalls**

Events aren’t a traditional XSS vector, but they can cause **security bugs** when your UI relies on event ordering, propagation, or cancellation.

---

## **4.1 `.delegate(selector, type, handler, opts)` uses capture by default**

DomX delegates by walking from `e.target` up to the root and matching `selector`. It installs the listener with `{ capture:true }` by default (though you can override via `opts`). 

Security implication (behavioral, not XSS):

* Capture-phase listeners run earlier than bubble-phase listeners.
* If you rely on other code calling `stopPropagation()` during bubbling to block behavior, capture listeners may still run first.

```js
$("#root").delegate("button.danger", "click", (e, btn) => {
  // runs early if capture:true
  console.log("delegate saw click", btn);
}, { capture: true });
```

> Note
> This is by design for robustness in complex DOM trees. If you need bubble semantics, pass `{ capture:false }`. 

---

## **4.2 `.onClickOutside(handler)` is intentionally deferred**

DomX registers the global click listener via:

```js
setTimeout(() => document.addEventListener("click", fn), 0);
```

This avoids catching the click that created/opened the element (common “immediately closes” bug), but it also means:

* clicks in the same tick may not be observed. 

This is usually correct for UX, but if you’re using outside-click as a security boundary (e.g. to dismiss sensitive UI), don’t assume it’s instantaneous.

---

## **4.3 `.trigger(type, detail)` bubbles and is cancelable**

DomX triggers custom events like:

```js
new CustomEvent(type, { detail, bubbles:true, cancelable:true })
```

If you pass sensitive data in `detail`, any ancestor listener can observe it. 

> Tip
> Treat `detail` like you would treat DOM attributes: don’t embed secrets. Pass identifiers, not private payloads.

---

# **5. Cleanup Safety: Preventing Leaks (and Why It Matters)**

Memory leaks are not “security” in the strictest sense, but they **become security issues** in real apps because they can:

* Keep stale references to sensitive data
* Prevent UI teardown from actually stopping effects
* Increase resource usage until the page becomes unstable

DomX’s cleanup model is strong:

* Any `.on()` listener registered via DomX is tied to the element cleanup bucket.
* Reactive bindings (`bindText`, `bindAttr`, `bindProp`, `bindHtml`, `model`, `bindList`, etc.) register a disposer from `effect()` into the cleanup bucket.  

### Critical safety rule

If you attach anything to an element that must be cleaned up, always register it:

```js
import $ from "./domx.js";

$("#widget").cleanup(() => {
  // close sockets, abort controllers, stop observers, etc.
});
```

---

## **5.1 Auto-dispose via MutationObserver is optional (and best-effort)**

`configureDomxAutoDispose({ enabled:true })` can watch a DOM root and automatically run cleanups when nodes leave the DOM. It also checks `.isConnected` to avoid disposing moved nodes. 

Security relevance:

* Auto-dispose reduces the chance of “dangling effects” that keep old state alive.
* It is not a security boundary and should not be used as one.

> Warning
> Auto-dispose does not “secure” content. It’s about lifecycle hygiene and leak prevention.

---

# **6. Trust Boundaries: Plugins and Global Bridge**

DomX exposes two extensibility surfaces:

1. **Plugin system** via `use(plugin)`
2. **Global bridge** via `globalThis.__DX__` / `globalThis.__DOMX__` 

---

## **6.1 Plugins are trusted code, not sandboxed**

A DomX plugin can run arbitrary JS. DomX also intentionally swallows plugin errors to keep the runtime resilient. 

That means:

* Plugins should be treated like application code (same trust level).
* Plugins cannot reliably enforce security (errors are swallowed, no return-value hooks).

### Useful security pattern: “audit mode” plugin (log + telemetry)

```js
import { use, on } from "./domx.js";

// log whenever unsafe HTML is used
const uninstall = use({
  install(domx) {
    const offStart = on("htmlUnsafe:start", (ctx) => {
      console.warn("[DomX] htmlUnsafe called:", ctx);
    });
    return () => offStart();
  }
});
```

This helps you detect unsafe usage, but it does not prevent it. 

---

## **6.2 Global bridge exposes prototype access**

At module load, DomX publishes:

* `__DX__.proto = DomX.prototype`
* `__DX__.domx = domx`
* `__DOMX__` aliasing `__DX__` 

This is extremely useful for build-free plugin extension, but it also means:

* Any script running on the page can access DomX internals.
* If you allow third-party scripts, you should assume they can call your globals anyway.

> Note
> This is not unique to DomX; it’s the nature of running third-party JS in a shared DOM environment. Still, be aware of it.

---

# **7. Recommended Hardening Checklist (Practical, Production-Oriented)**

Use this as your “DomX security baseline”:

### **7.1 Prefer safe APIs by default**

* Use `.text()` and `.html()` (safe mode) for content.
* Use insertion helpers with **Nodes** you create (`document.createElement`) rather than HTML strings.

### **7.2 Treat unsafe paths as privileged**

* Gate `.htmlUnsafe()` and `{ unsafe:true }` behind “trusted content only”.
* Prefer rendering trusted templates (SSR output you control) rather than user-generated HTML. 

### **7.3 Sanitize when (and only when) you must render HTML**

* For reactive HTML, use `.bindHtml(getter, { unsafe:true, sanitize })`.
* Use a vetted HTML sanitizer (allow-list based) for real user-generated HTML. 

### **7.4 Validate URLs**

* Wrap any user-influenced `href/src/action` values with an allow-list function like `safeUrl()` from helpers. 

### **7.5 Avoid security-by-events**

* Don’t rely on capture vs bubble ordering as an access-control boundary.
* Don’t put secrets into `.trigger()` event `detail`. 

### **7.6 Keep lifecycle clean**

* Register cleanups for observers, timers, and reactive effects.
* Consider enabling auto-dispose if your app removes nodes outside DomX (morphing / template re-renders). 

---

# **8. Summary**

DomX’s security story is straightforward and intentional:

* ✅ Safe by default: strings become text, not HTML.
* ✅ Unsafe behavior is explicit: you have to opt in.
* ❗ No sanitizer: you bring your own if you render HTML.
* ❗ Plugins are not security gates: they’re instrumentation + orchestration.
* ✅ Strong lifecycle cleanup: avoid “stale reactive state” leaks and dangling listeners.

DomX gives you the primitives to build secure UIs—without silently doing risky things behind your back. 

---

Reply: **“Begin Chapter 11”** to continue.

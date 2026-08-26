# **RawNode Reactive HTML — `resources/assets/js/reactive/libs/html.js` Documentation**

## **CHAPTER 2 — When to Use It (and When Not To)**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **2.1 What This Chapter Decides (In Plain Terms)**

RawNode Reactive HTML (`html.js`) is a **DOM-producing template engine** and a **thin runtime bridge** between:

* **Declarative templates** (`html\`...``)
* **Fine-grained reactivity** (`effect()`-driven updates)
* **Directive compilation** (`compileAll`, `directives.js` registry, and legacy `compileOnBind`) 

This chapter helps you choose the right tool for each UI task: **`html` vs `h` vs directives vs direct DOM work**.

---

# **2.2 The “Big Yes / Big No” Decision Tree**

✅ Confirmed behavior (source-truth) is based on how `html.js` builds templates, detects directive attribute holes, escapes text, and compiles directives.  

```txt
Do you want to create DOM nodes from a JS template literal?

            ┌───────────────────────────────┐
            │ Need declarative HTML markup? │
            └───────────────┬───────────────┘
                            │ yes
                            v
          ┌────────────────────────────────────┐
          │ Are your dynamic attributes r-* only │
          │ (e.g. r-on:click= / r-bind:* = ) ?  │
          └───────────────┬────────────────────┘
                          │ yes                          no
                          v                              v
                  Use html`...`                 Prefer h() + bind/on
                 (directive holes)              (or r-bind:* directives)
                          │
                          v
      ┌──────────────────────────────────────────────┐
      │ Need SSR: DOM already exists, just “wire up”? │
      └───────────────┬──────────────────────────────┘
                      │ yes                     no
                      v                         v
              Use hydrate(target, ...)   Use renderInto(target, view)
```

> Note
> `html.js` **does not support arbitrary attribute interpolation** like `class="${x}"`. Only **`r-*` attribute value interpolation** is treated as a special “attribute hole”. Everything else is treated as a *node/text hole*, which cannot be mounted inside an attribute value. 

---

# **2.3 When You Should Use `html.js`**

## **2.3.1 Use `html` when you want real DOM nodes (not VDOM)**

✅ Confirmed: `html\`...``ultimately creates a`<template>`, parses its HTML into a `DocumentFragment`, then binds dynamic holes and compiles directives.  

Choose `html` when you want:

* **HTML-like authoring** with JS interpolation
* **Safe-by-default text output** (strings are escaped by default) 
* **Fine-grained updates** by passing functions/signals in interpolation holes (re-evaluated via `effect()`) 
* **Directive interop** for `r-on:*`, `r-bind:*`, and other directive attributes (compiled via `compileAll` → registry → `compileOnBind`) 

### Example: “Reactive text + directive event” (recommended)

```js
import { html, renderInto } from "./html.js";
import { signal } from "./reactivity.js";

const count = signal(0);

const view = html({ count })`
  <button r-on:click=${() => count.set(c => c + 1)}>
    Count: ${count}
  </button>
`;

renderInto(document.querySelector("#app"), view);
```

Why this works (✅ confirmed):

* `${count}` is a function → `bindHole()` creates an `effect()` and inserts escaped text updates. 
* `r-on:click=${...}` is detected as an **attribute hole** and mounted via `applyDirectiveAttr()` (not left as a string). 

---

## **2.3.2 Use `html(ctx)\`...`` when you want template-scoped “expression resolution”**

✅ Confirmed: `html(ctx)` returns a tag function that builds with `ctx` and automatically passes `(ctx && ctx.router) || null` as the router argument. 

Use `html(ctx)` when you want:

* Consistent access to handlers and signals in one context object
* Directive attributes (`r-*`) to resolve values from that same `ctx`
* Router-aware directive mounting (when `ctx.router` exists)  

---

## **2.3.3 Use `hydrate()` when DOM already exists (SSR or server-rendered HTML)**

✅ Confirmed: `hydrate(target, view, opts)` compiles directives **in-place** on `target` (and optionally mounts a `view` first). It does not recreate the DOM tree for the existing target. 

Use `hydrate()` when:

* Your HTML was produced elsewhere (SSR, Blade-like templating, or server output)
* You want to attach `r-*` directives, `r-on`, and `r-bind` behavior after load

Minimal usage:

```js
import { hydrate } from "./html.js";

hydrate(document.querySelector("#app"), null, {
  ctx: {
    // handlers/signals referenced by directive attributes in the existing DOM
  },
  router: null
});
```

> Note
> `hydrate()` in this module is a **directive/binder wiring pass**: it calls `compileAll`, `compileRegistry`, and `compileOnBind` on the existing DOM. 
> It does **not** parse or reconstruct JavaScript template interpolations (those only exist in JS at runtime).

---

## **2.3.4 Use it when “no-build / global usage” matters**

✅ Confirmed: The module exposes a tiny global namespace `RawNodeReactiveHTML` (idempotently) containing `html`, `h`, `renderInto`, `hydrate`, and `htmlUnsafe`. 

This supports:

* `<script>`-style setups
* “drop-in runtime” demos
* Environments where bundlers aren’t desired

---

# **2.4 When You Should Prefer `h()` (Instead of `html\`...``)**

✅ Confirmed: `h(tag, props, ...children)` is a minimal element factory that:

* Creates an element
* Maps `props.on`, `props["on:*"]`, `props.bind`, `props["bind:*"]` into `r-on:*` / `r-bind:*` attributes and a tiny internal context
* Compiles just that node (fast) via `compileOnBind`, `compileAll`, and `compileRegistry` 

Prefer `h()` when:

### **2.4.1 You need dynamic attributes that are not `r-*`**

Because `html\`...``does **not** support`class="${x}"`, `href="${x}"`, etc. (See §2.5.1). 

### **2.4.2 You want a programmatic builder**

Example:

```js
import { h, renderInto } from "./html.js";
import { signal } from "./reactivity.js";

const cls = signal("primary");

const btn = h(
  "button",
  {
    "bind:class": cls,            // becomes r-bind:class + compiled binder
    "on:click": () => cls.set("secondary")
  },
  "Click me"
);

renderInto(document.querySelector("#app"), btn);
```

✅ Confirmed: `bind:*` and `on:*` are rewritten to `r-bind:*` / `r-on:*` and compiled later. 

---

# **2.5 When You Should NOT Use `html.js`**

## **2.5.1 Anti-pattern: “Normal attribute interpolation”**

This is the single most important “don’t”.

✅ Confirmed: attribute holes are only detected when the preceding static string ends at an **`r-*` attribute assignment boundary**, via `RX_ATTR_SUFFIX` matching only `r-...` names. 

So this will **not work**:

```js
const cls = () => "active";

// ❌ NOT SUPPORTED by html.js
const view = html`<div class="${cls}"></div>`;
```

Why:

* The interpolation is not an `r-*` attribute hole, so the engine inserts **comment anchors** instead.
* Comment anchors are designed for **node/text insertion**, not for attribute values. 

✅ Use this instead:

```js
const cls = () => "active";

// ✅ supported: r-bind:* is a directive attribute hole
const view = html`<div r-bind:class=${cls}></div>`;
```

Or use `h()`:

```js
const view = h("div", { "bind:class": cls });
```

---

## **2.5.2 Don’t use it in non-DOM runtimes (Node-only server execution)**

✅ Confirmed: the module calls DOM globals such as `document.createElement`, `document.createTreeWalker`, and uses `NodeFilter`. This is browser/DOM runtime code.  

If you need SSR HTML generation **on the server**, this module is not a pure string renderer.

Use server-side rendering (your server template engine), then call `hydrate()` in the browser. 

---

## **2.5.3 Anti-pattern: treating it like a diffing renderer**

✅ Confirmed: dynamic holes replace everything between two comment anchors by removing existing nodes and inserting new content. There is no keyed reconciliation in `html.js` holes themselves. 

If you need keyed list diffing, prefer directive-driven list rendering (e.g., `r-for` from directives) rather than repeatedly returning large node sets from a single hole.

---

## **2.5.4 Anti-pattern: unsafe HTML injection without trust boundaries**

✅ Confirmed: `htmlUnsafe(str)` returns `{ __html: "..." }`, which is inserted via `innerHTML` into a temporary `<div>` and then moved into the DOM as nodes.  

If `str` contains untrusted content, you can create XSS risk.

> Warning
> Only use `htmlUnsafe()` with trusted, sanitized HTML. The module’s default behavior is safe (escaping), and `htmlUnsafe` is an explicit escape hatch.  

---

# **2.6 A Practical “Choose the Right Tool” Matrix**

| You want to…                                       | Use                                      | Why                                                                  | Confirmed? |
| -------------------------------------------------- | ---------------------------------------- | -------------------------------------------------------------------- | ---------- |
| Build DOM from readable HTML markup                | `html\`...``                             | Produces real DOM via `<template>` parsing; supports node/text holes | ✅          |
| Bind directive attributes from interpolated values | `html\`...``with`r-*=${...}`             | Special attribute-hole path mounts directives programmatically       | ✅          |
| Bind dynamic non-`r-*` attributes/props            | `h()` + `bind:*` / `on:*`                | `h()` translates to `r-bind:*` / `r-on:*` and compiles               | ✅          |
| Mount a view into a container                      | `renderInto(target, view)`               | Clears target by default and appends view                            | ✅          |
| Wire directives onto existing DOM                  | `hydrate(target, null, { ctx, router })` | Runs directive compilers in place                                    | ✅          |
| Inject raw HTML intentionally                      | `htmlUnsafe(html)`                       | Opt-in raw HTML insertion path                                       | ✅          |

---

# **2.7 Common Scenarios (Good Fits)**

These are “yes, use it” scenarios:

* **Interactive islands**: embed small reactive widgets into server-rendered pages; call `hydrate()` on the page root. 
* **Directive-driven UI**: you prefer `r-on`, `r-bind`, `r-model`, and related directives and want them compiled automatically after building DOM. 
* **Large templates with many holes**: template plans are cached in a `WeakMap`, so repeating the same template is cheaper than rebuilding strings every time. 
* **No framework build step**: you want ESM imports or a global drop-in namespace. 

---

# **2.8 Summary**

* `html.js` is best when you want **DOM-first rendering**, **safe string interpolation**, and **directive-aware binding** without a VDOM layer.  
* Use `html\`...``for **markup-driven views**, but rely on`r-bind:*`/`r-on:*` for **dynamic attributes and events**. 
* Use `h()` when you need **programmatic composition** or **non-`r-*` dynamic attributes** via `bind:*`. 
* Use `hydrate()` to attach directives onto existing DOM (SSR/server output). 

---

**Reply: “Begin Chapter 3” to continue.**

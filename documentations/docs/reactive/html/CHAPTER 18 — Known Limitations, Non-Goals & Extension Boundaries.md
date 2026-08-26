# **RawNode Reactive — `resources/assets/js/reactive/libs/html.js` Documentation**

## **CHAPTER 18 — Known Limitations, Non-Goals & Extension Boundaries**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter documents what `html.js` **intentionally does not do**.

That matters because `html.js` is small, direct, and DOM-first. Its power comes from a focused contract:

* create real DOM from tagged templates
* bind dynamic holes
* interoperate with `r-*` directives
* mount/hydrate browser DOM
* avoid VDOM and build-time compilation

It is **not** a universal template compiler, sanitizer, router, SSR string renderer, or full component lifecycle manager.

Understanding these boundaries helps you design apps that are fast, safe, and easy to debug.

---

# **2. Limitation Summary Table**

| Limitation / Non-goal                             | Confirmed Status | Practical Meaning                                                   | Recommended Pattern                                       |
| ------------------------------------------------- | ---------------- | ------------------------------------------------------------------- | --------------------------------------------------------- |
| No arbitrary attribute interpolation              | ✅ Confirmed      | `class="${x}"` is not supported as a dynamic binding model          | Use `r-bind:class=${x}` or `h()` props                    |
| Browser DOM required                              | ✅ Confirmed      | `html()` uses `document`, `<template>`, `TreeWalker`, and DOM nodes | Use server templates for SSR, then `hydrate()` in browser |
| No virtual DOM diffing                            | ✅ Confirmed      | Dynamic holes replace content between anchors                       | Use directives for lists/hot updates                      |
| `htmlUnsafe()` does not sanitize                  | ✅ Confirmed      | Raw HTML injection is your responsibility                           | Sanitize before calling `htmlUnsafe()`                    |
| Directive cleanup is not fully owned by `html.js` | ✅ Confirmed      | `html.js` only tracks its own hole effects                          | Use directive/DOM cleanup strategy                        |
| `h()` is minimal                                  | ✅ Confirmed      | It creates normal HTML elements and basic bindings                  | Use it for small JS-first widgets                         |
| Attribute-hole detection is heuristic             | ✅ Confirmed      | Only `r-*` directive attribute positions are recognized             | Keep directive attributes simple and explicit             |
| No async template loading                         | ✅ Confirmed      | `html.js` builds from provided template literals/nodes only         | Use other modules/loaders for remote templates            |
| No built-in router                                | ✅ Confirmed      | Router is passed through only as a capability                       | Provide `ctx.router` or `hydrate(..., { router })`        |

---

# **3. Non-Goal: Arbitrary Attribute Interpolation**

## **3.1 What does not work**

This is not a supported pattern:

```js
const active = signal(true);

const view = html`
  <div class="${() => active() ? "active" : ""}">
    Content
  </div>
`;
```

`html.js` only recognizes attribute holes when the interpolation appears at an **`r-*` directive attribute value boundary**.

So this is supported:

```js
const active = signal(true);

const view = html`
  <div r-bind:class=${() => active() ? "active" : ""}>
    Content
  </div>
`;
```

## **3.2 Why this boundary exists**

`html.js` avoids becoming a full HTML compiler.

Instead of parsing every attribute, expression, quote mode, edge case, and browser-specific HTML behavior, it follows a simpler rule:

```txt
Dynamic DOM content  → normal ${...} holes
Dynamic attributes   → r-bind:* directives
Dynamic events       → r-on:* directives
```

That keeps the engine:

* smaller
* safer
* easier to reason about
* compatible with directive interop

## **3.3 Recommended replacements**

| You wanted                | Use instead                                |
| ------------------------- | ------------------------------------------ |
| `class="${dynamicClass}"` | `r-bind:class=${dynamicClass}`             |
| `style="${dynamicStyle}"` | `r-bind:style=${dynamicStyle}`             |
| `href="${url}"`           | `r-bind:href=${url}` or `h("a", { href })` |
| `disabled="${flag}"`      | `r-bind:disabled=${flag}`                  |
| `onclick="${handler}"`    | `r-on:click=${handler}`                    |

---

# **4. Non-Goal: Server-Side HTML String Rendering**

`html.js` is not a pure SSR renderer.

It directly uses browser DOM APIs:

* `document.createElement("template")`
* `template.innerHTML`
* `template.content`
* `document.createTreeWalker(...)`
* `NodeFilter`
* DOM node insertion/removal

So this is **not** the intended server usage:

```js
// ❌ Not the intended model in a DOM-less server runtime
const view = html`<h1>Hello</h1>`;
```

## **4.1 Correct SSR model**

Use your server renderer to emit HTML:

```html
<div id="app">
  <button r-on:click="inc">+</button>
  <span r-bind:textContent="count"></span>
</div>
```

Then hydrate in the browser:

```js
import { signal } from "./reactivity.js";
import { hydrate } from "./html.js";

const count = signal(0);

hydrate(document.getElementById("app"), null, {
  ctx: {
    count,
    inc() {
      count.set((n) => n + 1);
    },
  },
});
```

## **4.2 Why this is good**

This separation keeps each layer clean:

| Layer                  | Responsibility                        |
| ---------------------- | ------------------------------------- |
| Server template engine | Produce safe HTML strings             |
| Browser `hydrate()`    | Attach directives/effects/events      |
| `html()`               | Client-side DOM template construction |

---

# **5. Non-Goal: Virtual DOM Diffing**

`html.js` does not diff virtual trees.

For normal dynamic holes, it uses this model:

```txt
<!--rnr:s i-->
  previous content
<!--rnr:e i-->
```

When the hole updates:

1. remove everything between start/end anchors
2. insert the new output

That is simple and predictable.

## **5.1 When this is perfect**

This is great for:

* small dynamic text
* conditional fragments
* low-frequency subtree swaps
* inserting a real Node or DocumentFragment
* simple island-style widgets

```js
const open = signal(false);

const view = html`
  <button r-on:click=${() => open.set(v => !v)}>
    Toggle
  </button>

  ${() => open()
    ? html`<p>Panel is open.</p>`
    : html`<p>Panel is closed.</p>`
  }
`;
```

## **5.2 When to avoid this model**

Avoid returning large newly-created subtrees from a hot reactive hole:

```js
// ⚠️ Avoid for frequent updates with large arrays
const view = html`
  ${() => {
    const ul = document.createElement("ul");

    for (const item of items()) {
      const li = document.createElement("li");
      li.textContent = item.text;
      ul.appendChild(li);
    }

    return ul;
  }}
`;
```

Prefer directive-based list rendering or stable DOM bindings.

---

# **6. Non-Goal: Built-In Sanitization**

`htmlUnsafe()` is deliberately small:

```js
htmlUnsafe(str);
```

It marks a value as raw HTML:

```js
{ __html: String(str == null ? "" : str) }
```

It does **not** sanitize.

## **6.1 Unsafe pattern**

```js
const view = html`
  <article>
    ${htmlUnsafe(userGeneratedHtml)}
  </article>
`;
```

If `userGeneratedHtml` contains unsafe markup, it can be parsed into real DOM.

## **6.2 Safe pattern**

```js
const safeHtml = sanitizeTrustedHtml(userGeneratedHtml);

const view = html`
  <article>
    ${htmlUnsafe(safeHtml)}
  </article>
`;
```

> Warning
> Use a real sanitizer for production HTML sanitization. `html.js` intentionally does not bundle one because it is a zero-dependency renderer, not a security library.

---

# **7. Non-Goal: Owning Every Cleanup Path**

`html.js` owns cleanup for **reactive holes created by `html()`**.

It attaches:

```js
node.__rnr_dispose = function () {
  // stops hole effects created by bindHole()
};
```

`renderInto()` calls this when you call:

```js
mount.dispose();
```

## **7.1 What this covers**

It covers effects created for function-valued holes:

```js
const view = html`
  <p>${() => count()}</p>
`;
```

## **7.2 What may be outside `html.js` cleanup ownership**

Directive systems may create their own:

* event listeners
* effects
* observers
* transition hooks
* delegated handlers
* per-node cleanup buckets

`html.js` calls directive compilers, but it does not store every compiler cleanup return value in its own disposal list.

## **7.3 Recommended production pattern**

At route/widget boundaries, use a full cleanup strategy:

```js
const mount = renderInto(outlet, view);

// later:
mount.dispose();     // html.js hole effects
outlet.replaceChildren(); // or disposal-aware DOM removal in your app layer
```

If your app uses a directive cleanup utility, call it before removing the root.

---

# **8. Non-Goal: A Full Component System**

`html.js` is a rendering primitive, not a component runtime.

It does not define:

* component classes
* lifecycle hooks like `beforeMount`, `mounted`, `beforeUnmount`
* prop validation
* context providers
* suspense boundaries
* error boundaries

Other RawNode Reactive modules may provide component-level patterns, but `html.js` itself stays focused.

## **8.1 Component-like pattern with plain functions**

You can still write “component-like” functions:

```js
function Counter() {
  const count = signal(0);

  return html`
    <section>
      <button r-on:click=${() => count.set(c => c + 1)}>
        Increment
      </button>

      <span r-bind:textContent=${() => `Count: ${count()}`}></span>
    </section>
  `;
}

renderInto(document.getElementById("app"), Counter());
```

This is valid because components are just functions returning Nodes.

## **8.2 Boundary to remember**

The returned Node may have `__rnr_dispose()`, but there is no automatic component lifecycle object unless you create one.

---

# **9. Non-Goal: A Router**

`html.js` does not implement navigation.

It only forwards a router capability:

```js
const view = html({ router })`
  <a href="/about" r-link=${"/about"}>About</a>
`;
```

The directive layer may use:

```js
router.navigate(...)
router.prefetch(...)
```

But `html.js` does not define those methods.

## **9.1 Minimal compatible router shape**

```js
const router = {
  navigate(href, opts = {}) {
    history.pushState({}, "", href);
  },

  async prefetch(href) {
    // optional
  },
};
```

## **9.2 Safe fallback pattern**

If no router exists, do not add router-only directives:

```js
const view = router
  ? html({ router })`<a href="/about" r-link=${"/about"}>About</a>`
  : html`<a href="/about">About</a>`;
```

This preserves normal navigation in non-SPA contexts.

---

# **10. Non-Goal: SVG-Aware Element Creation in `h()`**

`h(tag, props, ...children)` uses:

```js
document.createElement(tag)
```

That is correct for normal HTML elements.

It is not an SVG factory.

## **10.1 Avoid**

```js
// ⚠️ Not SVG namespace-aware
const icon = h("svg", {}, h("path", { d: "..." }));
```

## **10.2 Use native DOM for SVG**

```js
const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
const path = document.createElementNS("http://www.w3.org/2000/svg", "path");

path.setAttribute("d", "M0 0h10v10H0z");
svg.appendChild(path);
```

Then insert the SVG Node into an `html` hole:

```js
const view = html`
  <div>${svg}</div>
`;
```

---

# **11. Non-Goal: Arbitrary Expression Language**

Directive expressions are not JavaScript code.

This should not be expected to work:

```html
<button r-on:click="() => save()">Save</button>
```

Directive resolution is context/key based.

Use:

```js
const ctx = {
  save() {
    console.log("saved");
  },
};

hydrate(root, null, { ctx });
```

With SSR markup:

```html
<button r-on:click="save">Save</button>
```

Or use a direct attribute hole in client-rendered templates:

```js
html`
  <button r-on:click=${() => console.log("saved")}>
    Save
  </button>
`;
```

---

# **12. Extension Boundary: What Is Safe to Build On**

These are reasonable extension points:

| Extension                                         | Safe? | Notes                                                                                       |
| ------------------------------------------------- | :---: | ------------------------------------------------------------------------------------------- |
| Custom directives registered in directive layer   |   ✅   | Works with `r-your-directive=${value}` if directive can be mounted via `applyDirectiveAttr` |
| Bus instrumentation via `RawNodeReactiveBus.emit` |   ✅   | Optional and guarded                                                                        |
| Wrapper functions around `html` / `renderInto`    |   ✅   | Useful for app-level logging or lifecycle                                                   |
| Scheduler policy tuning via directives layer      |   ✅   | `html.js` reads directive scheduler policy                                                  |
| Reaching into `TPL_CACHE`                         |   ❌   | Not exported                                                                                |
| Depending on internal sentinel names              |   ⚠️  | Useful for debugging, not stable API                                                        |
| Manually calling `__rnr_dispose`                  |  ✅/⚠️ | Works, but `renderInto().dispose()` is preferred                                            |
| Mutating template plan objects from bus events    |   ❌   | Treat as read-only                                                                          |

---

# **13. Upgrade Safety Guide**

When upgrading or editing `html.js`, check these invariants.

## **13.1 Template planning invariants**

* `TemplateStringsArray` identity remains the cache key.
* Normal holes still get start/end comments.
* `r-*` attribute holes still get sentinel values.
* Attribute holes are still removed after programmatic mount.

## **13.2 Binding invariants**

* Node values insert directly.
* Raw HTML objects with `__html` insert via raw HTML path.
* Function values become reactive effects.
* Primitive values become safe text.

## **13.3 Compilation invariants**

The post-build order should remain predictable:

1. advanced / full compile pass
2. registry compile pass
3. legacy `r-on` / `r-bind` compile pass

## **13.4 Cleanup invariants**

* All hole effect disposers should be collected.
* Returned root should receive `__rnr_dispose`.
* `renderInto().dispose()` should call that disposer when present.

---

# **14. Summary**

`html.js` is intentionally not a giant framework runtime.

Its boundaries are what make it useful:

* no VDOM
* no arbitrary expression evaluator
* no hidden compiler
* no sanitizer
* no built-in router
* no server string rendering
* no full component lifecycle

Instead, it gives RawNode Reactive a compact rendering core:

* cached tagged templates
* safe text insertion
* direct DOM node insertion
* fine-grained function/signal holes
* `r-*` directive attribute interop
* browser hydration support
* optional instrumentation

When you respect these boundaries, `html.js` stays predictable, fast, and production-safe.

---

Reply: **“Begin Chapter 19”** to continue.

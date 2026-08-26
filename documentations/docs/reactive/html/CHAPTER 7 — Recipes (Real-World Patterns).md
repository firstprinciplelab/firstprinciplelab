# **RawNode Reactive — `resources/assets/js/reactive/libs/html.js` Documentation**

## **CHAPTER 7 — Recipes (Real-World Patterns)**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. How to Use These Recipes**

This chapter is a set of **copy/paste-ready patterns** showing how `html.js` is typically used in real apps:

* **Declarative templates** with `html\`...`` (safe-by-default string output)
* **Fine-grained live updates** by interpolating functions/signals
* **Directive interop** (events, binding, router helpers) without a Virtual DOM
* **Hydration** for SSR output (`hydrate()`)

> Note
> All recipes assume a **browser environment** (DOM APIs exist). `html.js` creates real DOM nodes (`document.createElement`, `<template>`, TreeWalker). 

---

# **2. Recipe 1 — Live Text Updates Without Any Directives**

## **Scenario**

You want the simplest possible “reactive text” update: interpolate a function (or signal) and let the template engine update the DOM.

## **Code (minimal, runnable)**

```html
<div id="app"></div>

<script type="module">
  import { signal } from "./resources/assets/js/reactive/libs/reactivity.js";
  import { html, renderInto } from "./resources/assets/js/reactive/libs/html.js";

  const now = signal(Date.now());

  // Update the signal every second
  setInterval(() => now.set(Date.now()), 1000);

  const view = html`
    <p>Time: ${() => new Date(now()).toLocaleTimeString()}</p>
  `;

  renderInto(document.getElementById("app"), view);
</script>
```

## **What’s happening (✅ Confirmed)**

* Any interpolation value that is a **function** is treated as **live**: `effect(() => out = value())` runs, and the hole is updated. 
* Returned primitives are inserted as **escaped text** (not HTML). 

## **Gotchas + Best Practices**

* **Don’t return raw HTML strings** from the function if you expect HTML rendering—strings are always escaped.
* Keep “live hole functions” **cheap**: they can re-run frequently if they read signals.

---

# **3. Recipe 2 — Button + Counter Using Directive Attribute Holes**

## **Scenario**

You want an interactive counter:

* click handlers
* live text binding

…but still **no component system** and **no VDOM**.

This recipe shows the **recommended** approach: use **r-*** directive attributes with **interpolated values** (attribute holes), so you can pass real functions/signals directly.

## **Code (runnable)**

```html
<div id="app"></div>

<script type="module">
  import { signal } from "./resources/assets/js/reactive/libs/reactivity.js";
  import { html, renderInto } from "./resources/assets/js/reactive/libs/html.js";

  const count = signal(0);

  const inc = () => count.set((n) => n + 1);
  const dec = () => count.set((n) => n - 1);

  const view = html`
    <div>
      <button r-on:click=${dec}>-</button>
      <strong> ${count} </strong>
      <button r-on:click=${inc}>+</button>
    </div>
  `;

  renderInto(document.getElementById("app"), view);
</script>
```

## **Why this pattern is “the good one” (✅ Confirmed)**

When an interpolation occurs at an **`r-*` attribute value boundary**, `html.js`:

1. Inserts a sentinel token into that attribute value.
2. Finds the element by `[r-on:click="__RNR_ATTR_0__"]`.
3. Builds a descriptor from the **attribute name** (`r-on:click`) and mounts the directive programmatically via `applyDirectiveAttr()`. 

That means:

* You pass the handler function directly (no string lookups).
* You avoid SSR-string “handler name” indirection.

## **Gotchas + Best Practices**

> Tip
> Prefer `r-on:*=${fn}` and `r-bind:*=${signalOrGetter}` in client-rendered templates. This minimizes ambiguity and avoids “ctx name resolution” mistakes.

* If you later remove this view from the DOM, understand that `renderInto(...).dispose()` only disposes **live interpolation effects** (`__rnr_dispose`). It does **not** explicitly run cleanup for every directive compiler/binder path. (This is discussed deeply in the teardown/debug chapters.)   

---

# **4. Recipe 3 — Controlled Raw HTML Injection (XSS-Safe Pattern)**

## **Scenario**

You have trusted HTML (or sanitized HTML) you want rendered **as HTML**, not as escaped text.

`html.js` provides `htmlUnsafe()` for explicit opt-in.

## **Code**

```html
<div id="app"></div>

<script type="module">
  import { signal } from "./resources/assets/js/reactive/libs/reactivity.js";
  import { html, htmlUnsafe, renderInto } from "./resources/assets/js/reactive/libs/html.js";

  const bio = signal("<em>Hello</em> <strong>RawNode</strong>");

  // Very small example sanitizer gate:
  // In real apps, use a real sanitizer (DOMPurify or server-side sanitization).
  const allowOnlyEmStrong = (s) =>
    String(s)
      .replace(/<(?!\/?(em|strong)\b)[^>]*>/gi, "") // strip all tags except em/strong
      .replace(/on\w+="[^"]*"/gi, "");              // strip inline handlers

  const view = html`
    <section>
      <h3>Profile</h3>
      <div>${() => htmlUnsafe(allowOnlyEmStrong(bio()))}</div>
    </section>
  `;

  renderInto(document.getElementById("app"), view);
</script>
```

## **What’s happening (✅ Confirmed)**

* If a hole value is an object with `.__html != null`, `html.js` uses `innerHTML` on a temporary `<div>`, then moves nodes into a `DocumentFragment`. 
* This is an explicit “unsafe” escape hatch; normal strings are escaped.

## **Gotchas + Best Practices**

> Warning
> `htmlUnsafe()` **does not sanitize**. It is only a marker to bypass escaping. If user-controlled content reaches it, you have an XSS risk. 

> Note
> Don’t confuse `htmlUnsafe()` from **`html.js`** (shape: `{ __html: ... }`) with `htmlUnsafe()` from **`directives.js`** (shape: `{ __htmlUnsafe: true, html: ... }`). They are different markers for different pipelines.  

---

# **5. Recipe 4 — Conditional Subtrees by Returning Nodes From a Live Hole**

## **Scenario**

You want “if/else” rendering without a dedicated component system:

* When `open()` is true, render a panel node
* When false, render nothing (or a placeholder)

## **Code**

```html
<div id="app"></div>

<script type="module">
  import { signal } from "./resources/assets/js/reactive/libs/reactivity.js";
  import { html, renderInto } from "./resources/assets/js/reactive/libs/html.js";

  const open = signal(false);

  const view = html`
    <div>
      <button r-on:click=${() => open.set(v => !v)}>
        Toggle
      </button>

      <div>
        ${() => {
          if (!open()) return document.createTextNode("");
          // Return a real Node: html`...` produces a Node/Fragment.
          return html`
            <aside>
              <h4>Panel</h4>
              <p>This subtree is inserted between comment anchors.</p>
            </aside>
          `;
        }}
      </div>
    </div>
  `;

  renderInto(document.getElementById("app"), view);
</script>
```

## **Why it works (✅ Confirmed)**

* Live holes support returning:

  * Nodes (`nodeType != null`)
  * `htmlUnsafe()` objects
  * primitives (escaped text) 
* When a Node is inserted, `html.js` attempts to compile directives inside that subtree asynchronously (`compileAll(out, ctx)` then `compileOnBind(out, ctx)`). 

## **Gotchas + Best Practices**

> Warning
> This pattern **replaces** DOM between anchors. Removed nodes are detached, but `html.js` does not automatically call an unmount hook on them at the template-engine level. Prefer **stable DOM + fine-grained bindings** when possible. 

> Tip
> If you need high-frequency toggling, keep the subtree stable and toggle visibility with bindings (e.g., a directive like `r-show`) rather than recreating nodes repeatedly.

---

# **6. Recipe 5 — “Component-Style” Elements With `h()`**

## **Scenario**

You want to build DOM programmatically (JS-first), but still get:

* event bindings
* reactive children

`h()` is a tiny element factory.

## **Code**

```html
<div id="app"></div>

<script type="module">
  import { signal } from "./resources/assets/js/reactive/libs/reactivity.js";
  import { h, renderInto } from "./resources/assets/js/reactive/libs/html.js";

  const n = signal(0);

  const view = h(
    "div",
    { class: "box" },
    h("button", { on: { click: () => n.set(v => v + 1) } }, "Increment"),
    " ",
    h("span", {}, () => `Value: ${n()}`)
  );

  renderInto(document.getElementById("app"), view);
</script>
```

## **What’s happening (✅ Confirmed)**

* `props.on` and `props["on:click"]` are translated into `r-on:*` attributes with placeholder keys, and handlers are stored on `el.__h_ctx`. Then `compileOnBind(el, el.__h_ctx)` is deferred to wire them. 
* Function children create a text node and attach an `effect()` that updates `textContent`. 

## **Gotchas + Best Practices**

> Warning
> `h()` stores reactive child disposers in `el.__h_disposers`, but `renderInto(...).dispose()` only calls `__rnr_dispose` (the template engine disposer). If you create many short-lived `h()` trees, ensure you have a teardown strategy in your app architecture. 

> Tip
> Use `h()` for small widgets and imperative composition. Use `html\`...`` for “template-first” views where you want deterministic hole anchoring and caching.

---

# **7. Recipe 6 — SPA Navigation + Prefetch + Route Guard + Scroll Restoration**

## **Scenario**

You have (or will have) a router object and want:

* SPA link interception (no full reload)
* prefetch on hover/visible
* route guard (e.g., block navigation unless allowed)
* scroll restoration (scroll to top on navigation)

Even though routing isn’t `html.js`’s job, `html.js` is designed to **pass `router` through** to directive mounting.

## **Code (with a tiny router stub)**

```html
<div id="app"></div>

<script type="module">
  import { signal } from "./resources/assets/js/reactive/libs/reactivity.js";
  import { html, renderInto } from "./resources/assets/js/reactive/libs/html.js";

  const canNavigate = signal(true);

  // Minimal router shape used by directives:
  // - navigate(href, { replace })
  // - prefetch(href) -> Promise
  const router = {
    async prefetch(href) {
      console.log("prefetch:", href);
    },
    navigate(href, { replace } = {}) {
      if (!canNavigate()) {
        console.warn("blocked:", href);
        return;
      }
      console.log("navigate:", href, { replace });
      history[replace ? "replaceState" : "pushState"]({}, "", href);
      window.scrollTo(0, 0);
    },
  };

  const view = html({ router })`
    <nav>
      <label style="display:block;margin-bottom:8px;">
        <input type="checkbox" r-on:change=${(e) => canNavigate.set(e.target.checked)} checked />
        Allow navigation
      </label>

      <a href="/home" r-link=${"/home"} r-prefetch=${"/home"}>Home</a>
      |
      <a href="/about" r-link=${"/about"} r-prefetch.visible=${"/about"}>About (prefetch when visible)</a>
    </nav>
  `;

  renderInto(document.getElementById("app"), view);
</script>
```

## **What’s happening (✅ Confirmed)**

* `html({ router })\`...``passes`router`into`build()` automatically. 
* The `r-link` directive calls `router.navigate(href, { replace })` and `preventDefault()` on normal clicks. 
* The `r-prefetch` directive calls `router.prefetch(href)` based on a policy (hover/visible/immediate). 

## **Gotchas + Best Practices**

> Warning
> Do not mount `r-link` when you **don’t** have a router. The click handler prevents default even if `router.navigate` is missing, which would break normal navigation. 

> Tip
> SDSPA fallback pattern: render plain `<a href="...">` (no `r-link`) when router is absent, and conditionally upgrade to `r-link` only when router exists.

---

# **8. Recipe 7 — Smooth UI Under Load: Scheduler Policy + Progressive Binding**

## **Scenario**

You’re rendering templates with many live holes or doing heavy DOM work. You want to keep the UI responsive by:

* chunking hole binding (`BATCH = 64`)
* scheduling binding waves using a policy: `microtask` | `raf` | `idle`

`html.js` uses the directive scheduler policy to decide how to schedule binding chunks.

## **Code**

```html
<div id="app"></div>

<script type="module">
  import { signal } from "./resources/assets/js/reactive/libs/reactivity.js";
  import { html, renderInto } from "./resources/assets/js/reactive/libs/html.js";
  import { setDirectiveSchedulerPolicy } from "./resources/assets/js/reactive/libs/directives.js";

  // Prefer rAF for chunk scheduling (good for large DOM binding work)
  setDirectiveSchedulerPolicy({ mode: "raf", budgetMs: 7 });

  const items = signal(Array.from({ length: 200 }, (_, i) => `Row ${i + 1}`));

  const view = html`
    <section>
      <h3>Chunked binding demo</h3>
      <ul>
        ${() => {
          // Build a DOM subtree as a Node (one-time)
          const ul = document.createElement("ul");
          for (const s of items()) {
            const li = document.createElement("li");
            li.textContent = s;
            ul.appendChild(li);
          }
          return ul;
        }}
      </ul>
    </section>
  `;

  renderInto(document.getElementById("app"), view);
</script>
```

## **What’s happening (✅ Confirmed)**

* `html.js` binds non-attribute holes in groups of 64 (`BATCH = 64`) and uses `getDirectiveSchedulerPolicy()` to choose scheduling (`microtask` / `raf` / `idle`).  

## **Gotchas + Best Practices**

> Note
> Chunking helps when you have **many holes**, not necessarily when your *hole function* is itself heavy. Keep hole functions lean.

> Tip
> Use `mode: "idle"` for background work (prefetch, large non-critical binds), and `mode: "raf"` for UI-facing incremental work.

---

# **9. Recipe 8 — SSR Hydration: Bind In Place Without Re-Creating DOM**

## **Scenario**

Your server sent HTML (SSR). On the client, you want to:

* keep the existing DOM
* attach bindings and event listeners
* optionally mount additional client-only UI

That’s exactly what `hydrate()` does.

## **Code (SSR markup already exists)**

```html
<!-- Imagine this is SSR output -->
<div id="app">
  <button r-on:click="inc">+</button>
  <span r-bind:textContent="count"></span>
</div>

<script type="module">
  import { signal } from "./resources/assets/js/reactive/libs/reactivity.js";
  import { hydrate } from "./resources/assets/js/reactive/libs/html.js";

  const count = signal(0);
  const inc = () => count.set((n) => n + 1);

  // ctx is used to resolve "inc" and "count" string references during hydration
  const ctx = { inc, count };

  hydrate(document.getElementById("app"), /* view */ null, {
    ctx,
    router: null,
    append: false
  });
</script>
```

## **What’s happening (✅ Confirmed)**

* If `view` is not provided, `hydrate()` **does not mount new DOM**. It only runs compilers against the existing `target`. 
* `hydrate()` defers compilation and runs:

  * `compileAll(target, ctx, router)`
  * `compileRegistry(target, ctx, router)`
  * `compileOnBind(target, ctx)` 

## **Gotchas + Best Practices**

> Tip
> SSR-friendly pattern: use **string references** in attributes (`r-on:click="inc"`, `r-bind:textContent="count"`) and pass those functions/signals via `opts.ctx`.

> Warning
> If you hydrate markup that contains router-driven directives (like `r-link`) but don’t supply a router, you may accidentally disable normal navigation (because the click handler prevents default). Gate those directives behind router availability on the server, or ensure the client provides a router. 

---

# **10. Chapter Summary**

In this chapter you saw eight production-grade patterns:

* Live text updates (no directives required)
* Interactive UI via directive attribute holes
* Safe, explicit raw HTML injection with `htmlUnsafe()`
* Conditional subtree insertion by returning Nodes
* Programmatic DOM composition via `h()`
* Router integration (`r-link`, `r-prefetch`) + guards + scroll restoration
* Scheduler tuning for responsiveness under load
* SSR hydration in-place with `hydrate()`

---

Reply: **“Begin Chapter 8”** to continue.

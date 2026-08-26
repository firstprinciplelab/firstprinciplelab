# **RawNode Reactive — `resources/assets/js/reactive/libs/html.js` Documentation**

## **CHAPTER 20 — Migration Guide & Adoption Strategy**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter explains how to adopt `html.js` safely in an existing RawNode Reactive codebase, legacy DOM project, SSR page, or directive-heavy application.

It focuses on practical migration paths:

* from **manual DOM manipulation** to `html()` / `h()`
* from **static server markup** to `hydrate()`
* from **legacy string-based directive expressions** to direct attribute holes
* from **unsafe HTML injection** to safe-by-default rendering
* from **one-off widgets** to predictable mount/dispose boundaries

The goal is not to rewrite everything at once.

The best adoption strategy is:

> Start with one island, make its state reactive, bind its directives safely, and give it a clean teardown path.

---

# **2. Migration Strategy Overview**

Use this decision table when choosing how to introduce `html.js`.

| Existing pattern                                      | Recommended migration                                                            | Why                                       |
| ----------------------------------------------------- | -------------------------------------------------------------------------------- | ----------------------------------------- |
| Manually creating DOM with `document.createElement()` | Use `h()` for small widgets or `html()` for readable markup                      | Keeps real DOM, reduces boilerplate       |
| Static server-rendered HTML with `r-*` attributes     | Use `hydrate(target, null, { ctx, router })`                                     | Binds in place without recreating DOM     |
| Legacy `r-on:click="method"` markup                   | Keep it for SSR hydration, or migrate client templates to `r-on:click=${method}` | Direct values are safer and clearer       |
| Dynamic strings inserted with `innerHTML`             | Use normal `${value}` text interpolation, or sanitize then `htmlUnsafe()`        | Safe-by-default text prevents injection   |
| Full page rerenders                                   | Use `renderInto(outlet, view)` with disposal                                     | Creates explicit mount lifecycle          |
| Hot text updates                                      | Use `r-bind:textContent=${getter}`                                               | Avoids repeated node replacement in holes |
| Programmatic element creation                         | Use `h(tag, props, ...children)`                                                 | Minimal JS-first factory                  |

---

# **3. Migration Path 1 — Manual DOM → `html()`**

## **3.1 Before: verbose manual DOM**

```js
const root = document.createElement("section");

const title = document.createElement("h1");
title.textContent = "Dashboard";

const button = document.createElement("button");
button.textContent = "Refresh";
button.addEventListener("click", refresh);

root.appendChild(title);
root.appendChild(button);

document.getElementById("app").appendChild(root);
```

This works, but it scatters structure, text, behavior, and mounting across many imperative calls.

---

## **3.2 After: declarative DOM with `html()`**

```js
import { html, renderInto } from "./html.js";

const view = html`
  <section>
    <h1>Dashboard</h1>
    <button r-on:click=${refresh}>Refresh</button>
  </section>
`;

renderInto(document.getElementById("app"), view);
```

## **3.3 What improved**

* Structure is visible as markup.
* Event binding is direct and declarative.
* The result is still real DOM.
* No virtual DOM or compiler is introduced.

> Tip
> Migrate one widget at a time. You can freely mix `html()` output with existing DOM APIs because `html()` returns real nodes.

---

# **4. Migration Path 2 — Manual DOM → `h()`**

Use `h()` when your UI is already highly programmatic or generated from JavaScript control flow.

## **4.1 Before**

```js
const button = document.createElement("button");
button.className = "primary";
button.addEventListener("click", save);
button.textContent = "Save";
```

## **4.2 After**

```js
import { h } from "./html.js";

const button = h(
  "button",
  {
    class: "primary",
    "on:click": save,
  },
  "Save"
);
```

## **4.3 When `h()` is the better migration choice**

Prefer `h()` when:

* you need dynamic tags or props
* you are generating many similar elements
* you want to avoid HTML strings
* you are composing small nodes in plain JavaScript

Prefer `html()` when:

* markup readability matters more
* templates are mostly static
* you want cached template planning
* you are using directive attribute holes heavily

---

# **5. Migration Path 3 — Static SSR Markup → `hydrate()`**

Server-rendered pages often already contain HTML like this:

```html
<div id="counter">
  <button r-on:click="dec">-</button>
  <span r-bind:textContent="count"></span>
  <button r-on:click="inc">+</button>
</div>
```

You do not need to recreate this DOM on the client.

Use `hydrate()`:

```js
import { signal } from "./reactivity.js";
import { hydrate } from "./html.js";

const count = signal(0);

hydrate(document.getElementById("counter"), null, {
  ctx: {
    count,
    inc() {
      count.set((n) => n + 1);
    },
    dec() {
      count.set((n) => n - 1);
    },
  },
});
```

## **5.1 Why this is the correct SSR migration**

`hydrate()`:

* keeps the existing DOM
* runs directive/binder compilation on the target subtree
* uses `ctx` to resolve string references
* avoids a client-side remount

## **5.2 SSR migration rule**

Use **string references** in server HTML:

```html
<button r-on:click="save">Save</button>
```

Use **direct values** in client-authored `html()` templates:

```js
html`
  <button r-on:click=${save}>Save</button>
`;
```

This gives you the best of both worlds:

* SSR-safe static markup
* direct-value binding in client templates

---

# **6. Migration Path 4 — Legacy String Directive Expressions → Attribute Holes**

## **6.1 Legacy style**

```js
const ctx = {
  save() {
    console.log("saved");
  },
};

const view = html(ctx)`
  <button r-on:click="save">Save</button>
`;
```

This can work through compiler lookup, but it relies on the string `"save"` resolving through `ctx`.

---

## **6.2 Preferred client-template style**

```js
const view = html`
  <button r-on:click=${() => console.log("saved")}>
    Save
  </button>
`;
```

Or:

```js
const ctx = {
  save() {
    console.log("saved");
  },
};

const view = html(ctx)`
  <button r-on:click=${ctx.save}>
    Save
  </button>
`;
```

## **6.3 Why migrate**

Direct attribute holes:

* pass actual runtime values
* avoid string lookup mistakes
* avoid pretending directive values are JavaScript expressions
* make refactors safer

> Note
> Keep string directive expressions for SSR markup, because the server cannot serialize client functions into HTML.

---

# **7. Migration Path 5 — `innerHTML` → Safe Text or `htmlUnsafe()`**

## **7.1 Before: unsafe by default**

```js
target.innerHTML = userProvidedHtml;
```

This parses arbitrary HTML.

If `userProvidedHtml` is not trusted and sanitized, this is dangerous.

---

## **7.2 After: safe text interpolation**

```js
import { html, renderInto } from "./html.js";

const view = html`
  <article>
    ${userProvidedHtml}
  </article>
`;

renderInto(target, view);
```

Normal interpolation becomes text, not parsed HTML.

---

## **7.3 When raw HTML is truly required**

```js
import { html, htmlUnsafe } from "./html.js";

const safeHtml = sanitizeHtml(userProvidedHtml);

const view = html`
  <article>
    ${htmlUnsafe(safeHtml)}
  </article>
`;
```

## **7.4 Migration rule**

| Content source                     | Use                                 |
| ---------------------------------- | ----------------------------------- |
| User text                          | normal `${value}` interpolation     |
| Trusted developer-authored HTML    | `htmlUnsafe()`                      |
| CMS / Markdown / rich user content | sanitize first, then `htmlUnsafe()` |
| Unknown content                    | never `htmlUnsafe()`                |

---

# **8. Migration Path 6 — Full Rerenders → Fine-Grained Updates**

## **8.1 Before: replace everything on each change**

```js
function render() {
  app.innerHTML = `
    <button>${count}</button>
  `;
}

render();

button.onclick = () => {
  count++;
  render();
};
```

Problems:

* repeated parsing
* event listeners must be reattached
* focus/selection can be lost
* stateful DOM nodes are recreated

---

## **8.2 After: signal-driven update**

```js
import { signal } from "./reactivity.js";
import { html, renderInto } from "./html.js";

const count = signal(0);

const view = html`
  <button r-on:click=${() => count.set((n) => n + 1)}>
    Count: ${count}
  </button>
`;

renderInto(document.getElementById("app"), view);
```

## **8.3 For hot text, prefer binder-based updates**

```js
const view = html`
  <button r-on:click=${() => count.set((n) => n + 1)}>
    <span r-bind:textContent=${() => `Count: ${count()}`}></span>
  </button>
`;
```

This keeps the element stable and updates the text in place through the binder pipeline.

---

# **9. Migration Path 7 — Route Outlets → `renderInto()` Boundaries**

If you have route-level UI replacement, turn each route into a view factory:

```js
function HomePage() {
  return html`
    <main>
      <h1>Home</h1>
    </main>
  `;
}

function AboutPage() {
  return html`
    <main>
      <h1>About</h1>
    </main>
  `;
}
```

Then manage the outlet:

```js
let currentMount = null;

function mountRoute(view) {
  if (currentMount) currentMount.dispose();

  currentMount = renderInto(
    document.querySelector("[data-router-outlet]"),
    view
  );
}

mountRoute(HomePage());
```

## **9.1 Why this matters**

Every route swap should have a teardown boundary.

At minimum:

* dispose previous `html()` hole effects
* clear/replace the outlet
* let directive cleanup run according to your app’s disposal layer

---

# **10. Migration Path 8 — jQuery-Style Widgets → Reactive Islands**

## **10.1 Before**

```js
const el = $("#profile");
const input = el.find("input");
const output = el.find(".output");

input.on("input", () => {
  output.text(input.val());
});
```

## **10.2 After**

```js
import { signal } from "./reactivity.js";
import { html, renderInto } from "./html.js";

const name = signal("");

const view = html`
  <section id="profile">
    <input r-model=${name} />
    <p class="output" r-bind:textContent=${name}></p>
  </section>
`;

renderInto(document.getElementById("profile-root"), view);
```

## **10.3 What improved**

* State is explicit (`name`)
* View updates automatically
* DOM binding is declarative
* No manual event wiring needed

---

# **11. Migration Risk Matrix**

| Risk                                   | Where it appears                   | How to avoid it                               |
| -------------------------------------- | ---------------------------------- | --------------------------------------------- |
| Dynamic normal attributes not updating | `class="${x}"`, `href="${url}"`    | Use `r-bind:*` or `h()`                       |
| Event handler does not fire            | `r-on:click="() => fn()"`          | Use ctx key (`"fn"`) or direct hole (`${fn}`) |
| Raw HTML XSS                           | `htmlUnsafe(userInput)`            | Sanitize first or render as text              |
| Effects continue after removal         | Route/widget replacement           | Keep mount handles and call `dispose()`       |
| Hydrated SSR remains inert             | Missing `ctx` keys                 | Pass every referenced handler/signal in `ctx` |
| Router links break fallback navigation | `r-link` without router            | Only add `r-link` when router exists          |
| Large updates feel delayed             | Many holes / large directive scans | Tune scheduler policy; split islands          |
| SVG created incorrectly with `h()`     | `h("svg")`                         | Use `createElementNS` for SVG                 |

---

# **12. Incremental Adoption Plan**

## **Step 1 — Pick one low-risk island**

Good candidates:

* counter
* search box
* newsletter form
* settings toggle
* small modal
* SSR-enhanced widget

Avoid starting with:

* full router shell
* complex data grids
* untrusted CMS content
* heavily animated pages

---

## **Step 2 — Introduce signals**

Move local mutable state into signals:

```js
const open = signal(false);
const query = signal("");
const results = signal([]);
```

---

## **Step 3 — Render with `html()` or `h()`**

Use `html()` for readable markup:

```js
const view = html`
  <section>
    ...
  </section>
`;
```

Use `h()` for programmatic widgets:

```js
const view = h("button", { "on:click": toggle }, "Toggle");
```

---

## **Step 4 — Bind behavior with directives**

Use:

```js
r-on:click=${handler}
r-bind:textContent=${getter}
r-model=${signal}
```

Avoid inline JavaScript strings.

---

## **Step 5 — Mount and retain the handle**

```js
const mount = renderInto(target, view);
```

On teardown:

```js
mount.dispose();
```

---

## **Step 6 — Add instrumentation if needed**

```js
globalThis.RawNodeReactiveBus = {
  emit(name, payload) {
    console.debug(name, payload);
  },
};
```

Use this to verify:

* template creation
* directive attribute-hole mounting
* node insertion

---

# **13. Migration Checklist**

Before declaring migration complete:

| Check                                                    | Done |
| -------------------------------------------------------- | :--: |
| Dynamic attributes moved to `r-bind:*` or `h()` props    |   ☐  |
| Events moved to `r-on:*=${fn}` or ctx references for SSR |   ☐  |
| User content rendered as text unless sanitized           |   ☐  |
| Raw HTML usage audited                                   |   ☐  |
| Mount handles stored                                     |   ☐  |
| Route/widget teardown calls cleanup                      |   ☐  |
| Hydrated SSR receives full `ctx`                         |   ☐  |
| Router-aware directives receive router or are omitted    |   ☐  |
| Large pages tested with realistic data sizes             |   ☐  |
| Debug bus tested in development                          |   ☐  |

---

# **14. Summary**

Migrating to `html.js` should be incremental.

The safest path is:

1. start with one small DOM island
2. move state into signals
3. render with `html()` or `h()`
4. bind events and attributes through directives
5. mount with `renderInto()`
6. hydrate existing server markup with `hydrate()`
7. keep teardown explicit

The most important migration rules are:

* normal text interpolation is safe
* raw HTML requires explicit trust
* dynamic attributes belong in `r-bind:*`
* event handlers should be real functions
* SSR hydration uses ctx string references
* every mount needs a cleanup story

Follow those rules and `html.js` can be introduced into existing projects without forcing a rewrite.

---

Reply: **“Begin Chapter 21”** to continue.

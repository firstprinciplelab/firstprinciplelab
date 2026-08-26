# **RawNode Reactive — `resources/assets/js/reactive/libs/html.js` Documentation**

## **CHAPTER 16 — End-to-End Reference Implementation**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter gives you a **single, cohesive “mini app”** that demonstrates the *real* production workflow `html.js` was designed for:

* **Fine-grained reactivity** (`signal()` → live DOM updates)
* **Directive interop** via **attribute holes** (e.g. `r-on:click=${fn}`, `r-bind:textContent=${sig}`, `r-model=${sig}`)
* **List rendering** using the built-in `r-for` directive *mounted programmatically* (so it works without depending on a scanner)
* **Router-aware links** using the `r-link` directive (with a minimal router stub)
* **Non-blocking scheduling** expectations (large DOM / many holes)

> Tip
> This chapter intentionally prefers **directive bindings** (`r-bind:*`) over text holes (`${() => ...}`) for “hot” updates, because binders can update in place and avoid repeated node replacement between anchors.

---

# **2. The Minimal Runtime Requirements**

You need:

* A modern browser
* ES modules (`<script type="module">`)
* The RawNode Reactive files accessible via relative/absolute paths:

  * `reactivity.js`
  * `html.js`
  * (plus the directive modules that `html.js` imports internally)

---

# **3. Copy/Paste Mini App (Client-Only Mount)**

## **3.1 `index.html`**

```html
<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>RawNode Reactive HTML — Mini App</title>
  </head>
  <body>
    <div id="app"></div>

    <script type="module" src="./app.js"></script>
  </body>
</html>
```

---

## **3.2 `app.js`**

This is a single file you can drop next to `index.html`. Adjust import paths to match your project.

```js
import { signal } from "./reactivity.js";
import { html, renderInto } from "./html.js";

/**
 * Optional: install a tiny bus to observe html.js internals.
 * (This is safe: html.js checks for it with optional chaining.)
 */
globalThis.RawNodeReactiveBus ??= {
  emit(name, payload) {
    // keep this fast in real apps
    console.debug(`[RawNodeReactiveBus] ${name}`, payload);
  },
};

/**
 * Minimal router stub (just enough for r-link / r-prefetch style directives).
 * In real apps, pass your actual router instance as ctx.router.
 */
const router = {
  navigate(href, opts = {}) {
    console.log("[router.navigate]", href, opts);
    // Example: window.history.pushState(...)
    // Example: fetch+swap content, etc.
  },
  async prefetch(href) {
    console.log("[router.prefetch]", href);
  },
};

/** Reactive state */
const count = signal(0);
const name = signal("Ada");
const todos = signal([
  { id: "t1", text: "Read docs" },
  { id: "t2", text: "Ship feature" },
]);
const draft = signal("");

/** Actions */
function inc() {
  count.set((c) => c + 1);
}
function dec() {
  count.set((c) => c - 1);
}
function addTodo() {
  const text = String(draft() || "").trim();
  if (!text) return;
  const id = `t_${Math.random().toString(16).slice(2)}`;
  todos.set((arr) => arr.concat({ id, text }));
  draft.set("");
}
function removeTodo(id) {
  todos.set((arr) => arr.filter((t) => t.id !== id));
}

/**
 * r-for spec (directive name is "for", attribute name is r-for)
 * NOTE: We mount it using an attribute hole (r-for=${spec})
 * so it does not rely on a DOM scan to “discover” the directive.
 */
const todoSpec = {
  each: todos,                   // signal => getter returning array
  key: (t) => t.id,              // must be stable string-ish key
  render: (t) => html`
    <li>
      <span>${t.text}</span>
      <button r-on:click=${() => removeTodo(t.id)}>Remove</button>
    </li>
  `,
};

/**
 * Context object
 * - Any functions/signals you want to use in templates can live here.
 * - If you use router-aware directives (r-link / r-prefetch), include ctx.router.
 */
const ctx = {
  router,
  count,
  name,
  draft,
  inc,
  dec,
  addTodo,
  todoSpec,
};

/**
 * View
 * - Uses directive attribute holes for r-on, r-bind, r-model, r-for, r-link.
 * - Uses r-bind for hot text updates (in-place updates).
 */
const view = html(ctx)`
  <main>
    <h1>RawNode Reactive HTML — Mini App</h1>

    <section>
      <h2>Counter</h2>

      <div>
        <button r-on:click=${ctx.dec}>-</button>
        <strong r-bind:textContent=${() => `Count: ${ctx.count()}`}></strong>
        <button r-on:click=${ctx.inc}>+</button>
      </div>
    </section>

    <section>
      <h2>Two-way binding</h2>

      <label>
        Name:
        <input r-model=${ctx.name} placeholder="Type your name..." />
      </label>

      <p>
        Hello,
        <strong r-bind:textContent=${() => ctx.name() || "(anonymous)"}></strong>
      </p>
    </section>

    <section>
      <h2>Router-aware link (directive interop)</h2>

      <!-- r-link uses ctx.router.navigate(...) when clicked -->
      <a href="/about" r-link=${"/about"}>Go to /about</a>
    </section>

    <section>
      <h2>Todos (r-for)</h2>

      <div>
        <input r-model=${ctx.draft} placeholder="New todo..." />
        <button r-on:click=${ctx.addTodo}>Add</button>
      </div>

      <ul>
        <!-- Placeholder node removed by r-for directive; items render between anchors -->
        <li r-for=${ctx.todoSpec}></li>
      </ul>
    </section>
  </main>
`;

/** Mount into #app */
const mount = renderInto(document.getElementById("app"), view);

/**
 * Optional: demonstrate cleanup
 * In a real app you call mount.dispose() when navigating away / replacing the root.
 */
// window.addEventListener("beforeunload", () => mount.dispose());
```

---

# **4. Why This Example Is “The Correct Shape” for `html.js`**

## **4.1 Directive attribute holes are your “direct value” bridge**

When you write:

```html
<button r-on:click=${fn}>...</button>
```

`html.js` mounts the directive **programmatically** by passing the *actual value* (`fn`) to the directive engine, instead of leaving a string expression in the DOM.

That gives you:

* No string-to-function lookup
* No “expression language”
* No eval
* No escaping issues for `:` or modifiers in attribute names

## **4.2 `r-bind:*` is the best choice for hot text**

We used:

```html
<strong r-bind:textContent=${() => `Count: ${count()}`}></strong>
```

This pattern typically gives you:

* in-place updates
* fewer node replacements
* less GC churn on frequent updates

## **4.3 `r-for` is mounted once, then runs its own reactive diffing**

Because we used:

```html
<li r-for=${todoSpec}></li>
```

The “for” directive can:

* track changes to `todoSpec.each` (here: `todos`)
* insert/remove/reorder nodes keyed by `todo.id`

> Note
> If your list items themselves create long-lived effects (e.g. per-item `r-bind` effects), make sure your app’s DOM removal strategy triggers directive cleanup when nodes are removed. (Many setups do this via a disposal-aware DOM layer.)

## **4.4 Router directives only need a small router surface**

The `r-link` directive checks for `router.navigate`. That’s it.

So you can integrate with:

* a full SPA router
* a server-assisted SPA (SDSPA)
* or just a tiny “navigate stub” that delegates to `history.pushState`

---

# **5. Gotchas & Best Practices (Production Rules)**

## **5.1 Don’t interpolate normal attributes like `class="${...}"`**

`html.js` only special-cases **`r-*` attribute holes**. If you need dynamic classes/styles/attrs, use:

* `r-bind:class=${...}`
* `r-bind:style=${...}`
* `h(tag, props)` (props are applied programmatically)

## **5.2 Avoid `htmlUnsafe()` for user-generated content**

If the HTML string is not fully trusted, sanitize it externally before injecting.

## **5.3 Prefer “fewer, larger binds” over “tons of tiny holes”**

`html.js` can chunk binding, but thousands of holes still cost time to wire and can make debugging harder.

## **5.4 Keep `ctx` small and intentional**

Treat `ctx` as a capability boundary:

* expose only what the view needs
* avoid leaking privileged functions into templates that might render untrusted markup

---

# **6. Summary**

You now have a real “reference implementation” showing `html.js` the way it wants to be used:

* `signal()` state
* `html(ctx)\`...`` template rendering
* directive attribute holes for direct-value binding
* in-place updates via `r-bind:*`
* list rendering via `r-for`
* router-aware directives with a minimal router surface
* mount lifecycle via `renderInto(...).dispose()`

---

Reply: **“Begin Chapter 17”** to continue.

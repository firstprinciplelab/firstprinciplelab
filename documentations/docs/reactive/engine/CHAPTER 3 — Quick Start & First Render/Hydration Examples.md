# **RawNode Reactive — Engine.js Documentation**

## **CHAPTER 3 — Quick Start & First Render/Hydration Examples**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter gets you from **zero** to a **working Engine instance** as quickly as possible.

You will learn the first six entry points that matter in real work:

* `render()` with a direct view function
* `compile()` + `importCode()` for literal Blade-ish template strings
* `render()` with a named view
* `renderToString()` for string output
* `hydrateDom()` for existing SSR HTML
* `hydrate()` for existing SSR HTML when you also want the named view loaded

These are not abstract examples. Each one matches the actual runtime behavior in `Engine.js`, `ViewLoader.js`, `Compiler.js`, and the component bridge used by the engine.

---

# **2. Choose the Right Starting Point**

Before writing code, pick the correct entry path.

| Goal                                                       | Use                                                       | Why                                                                   |
| ---------------------------------------------------------- | --------------------------------------------------------- | --------------------------------------------------------------------- |
| Render a quick inline view function                        | `render(viewFn, data)`                                    | Fastest way to get a mounted DOM container                            |
| Render a literal Blade-ish template string                 | `compile()` → `importCode()` → `render(mod.render, data)` | `render("...")` treats strings as view names, not raw template source |
| Render a file-backed view like `pages.home`                | `render("pages.home", data)`                              | Uses `loadView()` with AOT/JIT view resolution                        |
| Get HTML as a string                                       | `renderToString("view.name", data)`                       | Executes the view and returns string output                           |
| Activate already-rendered DOM without a view module        | `hydrateDom(container, data)`                             | Best for PHP/SSR markup already in the page                           |
| Activate already-rendered DOM and also load the named view | `hydrate(container, "view.name", data)`                   | Hydration path that still resolves the view module                    |

> **Important**
>
> `render()` accepts either a **function** or a **string view name**. When you pass a string, the engine calls `loadView(template)`. It does **not** treat the string as raw template source.

---

# **3. Quick Start 1 — The Smallest Useful `render()` Example**

This is the fastest possible way to confirm the engine is working.

## **3.1 HTML**

```html
<div id="app"></div>

<script type="module">
  import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

  const engine = new VanillaBlade();

  const view = (ctx) => `
    <section>
      <h1>Hello ${ctx.name}</h1>
      <p>Welcome to RawNode Reactive.</p>
    </section>
  `;

  const mounted = await engine.render(view, { name: "Ada" });

  document.getElementById("app").appendChild(mounted);
</script>
```

## **3.2 What happens**

When you pass a function to `render()`:

1. the engine uses that function directly,
2. injects `$store` and prepares the proxy-backed context,
3. creates the Blade helper environment via `_setupEnv()`,
4. executes the view through `_executeView()`,
5. wraps the produced HTML in a `DynamicView` component,
6. mounts it into a fresh `<div>`,
7. marks that wrapper with `data-rnr-mounted="true"`,
8. and returns that wrapper container.

## **3.3 Expected result**

Your DOM ends up looking conceptually like this:

```html
<div id="app">
  <div data-rnr-mounted="true">
    <section>
      <h1>Hello Ada</h1>
      <p>Welcome to RawNode Reactive.</p>
    </section>
  </div>
</div>
```

> **Note**
>
> `render()` returns a **wrapper container** created by the engine, not necessarily the first real element from your template.

---

# **4. Quick Start 2 — Rendering a Literal Blade-ish Template String**

This is the correct path when your template exists as a **raw string in JavaScript**.

## **4.1 Why this path exists**

`compile(template)` tokenizes the template with `Lexer`, parses it with `Parser`, compiles it with `Compiler`, caches the generated JS module code in `templateCache`, and returns the JS code string. `importCode(jsCode)` then imports that compiled code either through a Blob URL in the browser or a data URL in non-window environments.

The compiler emits a `render(ctx)` function that returns an `async () => { ... }` thunk, and `_executeView()` is the method that normalizes and runs that output shape.

## **4.2 Example**

```html
<div id="app"></div>

<script type="module">
  import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

  const engine = new VanillaBlade();

  const source = `
    <article>
      <h1>Hello {{ user.name }}</h1>
      <p>{{ user.role }}</p>
    </article>
  `;

  const jsCode = await engine.compile(source);
  const mod = await engine.importCode(jsCode);

  const mounted = await engine.render(mod.render, {
    user: {
      name: "Ada",
      role: "Engineer"
    }
  });

  document.getElementById("app").appendChild(mounted);
</script>
```

## **4.3 Expected behavior**

The interpolations are compiled into executable render logic, then executed through the same runtime pipeline used by named views. The result is a mounted container exactly like the first example, but the view came from compiled Blade-ish source instead of a handwritten function.

> **Warning**
>
> This is the fix for the most common beginner mistake:
>
> ```js
> await engine.render("<h1>Hello</h1>");
> ```
>
> That does **not** render raw HTML source. The engine will treat the string as a **view name** and call `loadView()` with it.

---

# **5. Quick Start 3 — Rendering a Named View**

This is the normal application path when your templates live in view files.

## **5.1 Example view file**

Create a view file such as:

```txt
/resources/views/pages/home.rnv
```

With content like:

```html
<section>
  <h1>Hello {{ user.name }}</h1>
  <p>Status: {{ user.status }}</p>
</section>
```

## **5.2 Example usage**

```html
<div id="app"></div>

<script type="module">
  import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

  const engine = new VanillaBlade();

  const mounted = await engine.render("pages.home", {
    user: {
      name: "Ada",
      status: "Active"
    }
  });

  document.getElementById("app").appendChild(mounted);
</script>
```

## **5.3 How the engine resolves `"pages.home"`**

`loadView(name)` first canonicalizes the name:

* trims it
* decodes encoded segments like `%2F`
* converts backslashes to `/`
* strips common extensions
* converts dot notation to nested directories
* collapses repeated slashes
* resolves `.` and `..` segments
* validates the final path with a conservative allow-list

So:

```txt
pages.home
```

becomes:

```txt
pages/home
```

Then `loadView()` tries:

1. **AOT view imports** from `__RAWNODE_VIEW_BASE__` such as:

   * `${viewBase}/pages/home.js`
   * `${viewBase}/pages/home.mjs`
2. and if those fail, **JIT browser compilation** by fetching:

   * `/resources/views/pages/home.rnv`
   * `/resources/views/pages/home.blade.rnv`
   * `/resources/views/pages/home.blade.php`
   * `/resources/views/pages/home.html`

## **5.4 Why this matters**

This means the same `engine.render("pages.home", data)` call can work in both:

* **production-style AOT setups**, and
* **development-style JIT fallback setups**.

---

# **6. Quick Start 4 — Server State Bootstrapping**

One of the engine’s best “it just works” features is constructor-time server-state seeding.

## **6.1 What the constructor reads**

On startup, the engine checks:

1. legacy `globalThis.__RAW_STATE__`
2. then `<script type="application/json" id="__RAWNODE_STATE__">...</script>`

If the JSON payload contains `{ ctx: { ... } }`, the engine uses `ctx`. If the payload is already a plain object, it accepts that too. It then seeds the store/cache from those entries.

## **6.2 Example HTML**

```html
<script type="application/json" id="__RAWNODE_STATE__">
{
  "ctx": {
    "old": {
      "email": "ada@example.com"
    },
    "errors": {
      "email": ["Email is required"]
    }
  }
}
</script>

<div id="app"></div>
```

## **6.3 Example usage**

```html
<script type="module">
  import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

  const engine = new VanillaBlade();

  const view = (ctx) => `
    <form>
      <input value="${ctx.old("email", "")}">
      <p>${ctx.hasError("email") ? ctx.getError("email") : ""}</p>
    </form>
  `;

  const mounted = await engine.render(view, {});
  document.getElementById("app").appendChild(mounted);
</script>
```

## **6.4 Why this works**

The constructor seeds the internal store from server state, and `_setupEnv()` exposes helper methods like:

* `old(key, fallback)`
* `hasError(field)`
* `getError(field)`

> **Tip**
>
> This is a great first pattern for SSR forms because you can test server-seeded validation output without wiring a custom state adapter first.

---

# **7. Quick Start 5 — `renderToString()`**

Use this when you want **HTML string output** instead of a mounted DOM node.

## **7.1 Example**

```js
import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

const engine = new VanillaBlade();

const html = await engine.renderToString("emails.welcome", {
  user: { name: "Ada" }
});

console.log(html);
```

## **7.2 What it does**

`renderToString()`:

1. resolves the named view through `loadView()`,
2. injects `$store`,
3. creates the proxy,
4. sets up `__env`,
5. executes the view,
6. and returns the result as a string.

## **7.3 Important layout caveat**

If the compiled view returns a layout metadata object, `renderToString()` does **not** load and execute the layout view the way `render()` does.

Instead, it returns:

```js
"\n" + (result.sections["content"] || "")
```

That is the actual behavior in the source.

> **Warning**
>
> Do not assume `renderToString()` and `render()` are layout-equivalent.
>
> * `render()` resolves the layout view and produces final HTML.
> * `renderToString()` returns only the `content` section when layout metadata is present.

---

# **8. Quick Start 6 — Hydrating Existing DOM with `hydrateDom()`**

This is the easiest hydration entry point when the HTML already exists in the page.

## **8.1 Example HTML**

```html
<div id="app">
  <button r-on:click="increment">Increment</button>
  <span id="out">0</span>
</div>
```

## **8.2 Example usage**

```html
<script type="module">
  import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

  const engine = new VanillaBlade();
  const out = document.getElementById("out");

  let count = 0;

  const ctx = await engine.hydrateDom(document.getElementById("app"), {
    increment() {
      count += 1;
      out.textContent = String(count);
    }
  });

  console.log(ctx);
  console.log(document.getElementById("app").getAttribute("data-rnr-mounted"));
</script>
```

## **8.3 What happens**

`hydrateDom(container, data)`:

1. injects `$store` when available,
2. creates the proxy,
3. ensures `__env` exists,
4. hydrates via `window.RawNodeReactiveLiveDomAdapter.createLiveDomAdapter().hydrate(...)` when available,
5. otherwise falls back to `compileAll(container, viewProxy)`,
6. marks the container with `data-rnr-mounted="true"`,
7. and returns the created `viewProxy`.

## **8.4 Why the `r-on:click` attribute is valid**

The compiler emits event bindings in the form:

```html
r-on:event="handler"
```

via `compileOn(...)`.

That same attribute shape is exactly what hydration/directive compilation expects to activate later.

> **Note**
>
> `hydrateDom()` does **not** load or execute a view module. It is the “make this already-existing DOM live” pathway.

---

# **9. Quick Start 7 — Hydrating Existing DOM with `hydrate()`**

Use this when you already have SSR HTML **and** you want the engine to resolve the named view as part of hydration setup.

## **9.1 Example HTML**

```html
<div id="app">
  <button r-on:click="sayHi">Say hi</button>
</div>
```

## **9.2 Example usage**

```html
<script type="module">
  import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

  const engine = new VanillaBlade();

  await engine.hydrate(document.getElementById("app"), "pages.home", {
    sayHi() {
      alert("Hello from hydrated DOM");
    }
  });
</script>
```

## **9.3 What `hydrate()` actually does**

`hydrate(container, template, data)`:

1. loads the view function with `loadView(template)`,
2. injects `$store`,
3. creates the proxy,
4. builds the helper environment,
5. then hydrates the existing DOM **without replacing the HTML** when the live DOM adapter exists,
6. otherwise falls back to `compileAll(container, viewProxy)`.

The comments in `Engine.js` are explicit here: this path is intended to bind directives like `r-on` and `r-model` to existing HTML **without replacing the markup**.

> **Important**
>
> In the current implementation, `hydrate()` loads the view module first, but the method body does not re-execute that loaded view into HTML inside the hydration path. The activation work is driven by the proxy, helper environment, and live DOM adapter or directive fallback.

---

# **10. Quick Start 8 — First Layout-Aware Render**

This example shows the difference between compiled layout metadata and final DOM render.

## **10.1 Child view**

```html
@extends('layouts.app')

@section('content')
  <h1>Hello {{ user.name }}</h1>
@endsection
```

## **10.2 Why this works**

The compiler tracks:

* `sections`
* `layout`

and returns `{ layout, sections }` when a layout is declared.

`render()` then checks for that shape, loads the layout view, creates a layout context with `__sections` and `__env`, and executes the layout before mounting the final HTML.

## **10.3 Example usage**

```js
const mounted = await engine.render("pages.home", {
  user: { name: "Ada" }
});

document.getElementById("app").appendChild(mounted);
```

## **10.4 Why this is different from `renderToString()`**

* `render()` resolves the layout and mounts final output.
* `renderToString()` returns only the content section in the layout case.

---

# **11. Quick Reference — Minimal Patterns**

## **11.1 Inline function render**

```js
const mounted = await engine.render((ctx) => `<h1>${ctx.name}</h1>`, {
  name: "Ada"
});
```

## **11.2 Raw template string render**

```js
const jsCode = await engine.compile(`<h1>{{ user.name }}</h1>`);
const mod = await engine.importCode(jsCode);
const mounted = await engine.render(mod.render, {
  user: { name: "Ada" }
});
```

## **11.3 Named view render**

```js
const mounted = await engine.render("pages.home", {
  user: { name: "Ada" }
});
```

## **11.4 String render**

```js
const html = await engine.renderToString("emails.welcome", {
  user: { name: "Ada" }
});
```

## **11.5 Existing DOM hydration**

```js
await engine.hydrateDom(document.getElementById("app"), {
  save() {
    console.log("saved");
  }
});
```

## **11.6 Existing DOM hydration with named view resolution**

```js
await engine.hydrate(document.getElementById("app"), "pages.home", {
  save() {
    console.log("saved");
  }
});
```

---

# **12. Common Beginner Mistakes**

| Mistake                                                      | What happens                                       | Correct approach                                  |
| ------------------------------------------------------------ | -------------------------------------------------- | ------------------------------------------------- |
| `render("<h1>Hello</h1>")`                                   | The string is treated as a view name               | Use `compile()` + `importCode()` first            |
| Assuming `render()` returns your first real node             | It returns a wrapper `<div>` created by the engine | Append the returned container as-is               |
| Assuming `renderToString()` resolves layouts like `render()` | It does not                                        | Use `render()` for full layout rendering behavior |
| Using `hydrate()` when you do not need a view module         | Extra view load step                               | Use `hydrateDom()`                                |
| Expecting `hydrateDom()` to create markup                    | It only activates existing DOM                     | SSR or pre-render the markup first                |

These behaviors are all directly visible in the current implementation.

---

# **13. Performance Notes for First-Time Usage**

Even the “quick start” paths already expose several important performance characteristics.

## **13.1 Raw template compilation is cached**

`compile(template)` checks `this.templateCache` before tokenizing/parsing/compiling, then stores the generated JS code back into the cache. The constructor creates this cache with persistence enabled and `maxSize: 500`.

## **13.2 Named views are cached separately**

`ViewLoader.js` maintains its own `viewCache`, so named view resolution is cached independently of raw template compilation.

## **13.3 Hydration prefers activation over replacement**

Both `hydrate()` and `hydrateDom()` prefer `RawNodeReactiveLiveDomAdapter` and fall back to directive compilation only when that adapter is missing. They do not rebuild the DOM first.

## **13.4 The component bridge handles DOM mounting**

`render()` does not manually patch the DOM itself. It creates a `DynamicView` component and passes it through `mount()`, which delegates to proper component factories when `.mount()` exists.

---

# **14. Safety Notes for First-Time Usage**

## **14.1 Escaping is built into the engine runtime**

The engine provides an internal escape helper and uses it through `ctx.__env.escape` when the compiler emits interpolations. The compiler also creates a local `__escape` fallback when needed.

## **14.2 JSON output is HTML-safe**

`_setupEnv().json(value)` uses `JSON.stringify()` and then escapes `<`, `>`, and `&` to avoid HTML/script-breaking output.

## **14.3 View load failures degrade visibly**

If a view cannot be loaded in `render()`, the engine returns a container containing a visible red “Error loading view” message instead of failing silently.

## **14.4 Mount failures also degrade visibly**

If the internal `DynamicView` mount fails, the `onError` hook writes a visible red “Render Error” message into the wrapper container.

---

# **15. Summary**

You now have a practical starting set for `Engine.js`:

* **Use `render(viewFn, data)`** for the smallest working example.
* **Use `compile()` + `importCode()`** when your template is a raw string.
* **Use `render("view.name", data)`** for normal view-file rendering through `loadView()`.
* **Use `renderToString()`** when you want string output and understand its layout caveat.
* **Use `hydrateDom()`** to activate existing SSR markup without loading a view module.
* **Use `hydrate()`** when you want hydration plus named view resolution.

The key mental shortcut is this:

> **Functions render immediately, strings name views, raw template strings must be compiled first, and hydration activates existing DOM rather than rebuilding it.**

Reply: **“Begin Chapter 4”** to continue.

# **RawNode Reactive — Engine.js Documentation**

## **CHAPTER 20 — End-to-End Build, Deployment & Application Boot Blueprint**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter shows how to assemble `resources/assets/js/reactive/core/Engine.js` into a complete application workflow.

Previous chapters documented the engine’s individual contracts: compilation, named view loading, SSR state, hydration, components, helpers, safety, debugging, testing, and maintenance. This chapter connects those pieces into production-grade boot flows you can use as application architecture patterns.

The goal is to answer one practical question:

> **How should a real RawNode Reactive app load views, seed state, render or hydrate DOM, and stay predictable across development, production, SSR, and client-only modes?**

The answer depends on whether your application starts with:

* an empty client-side app shell,
* server-rendered HTML,
* raw template source,
* AOT precompiled views,
* JIT development views,
* inline components,
* or a shared RawNode store.

`Engine.js` supports all of those modes, but each one belongs to a different pipeline. This chapter makes those pipelines explicit. 

---

# **2. The Four Production Boot Modes**

Most applications using `Engine.js` fit into one of four boot modes.

| Boot Mode                    | Starting Point                             | Primary Engine Method                     | Best For                           |
| ---------------------------- | ------------------------------------------ | ----------------------------------------- | ---------------------------------- |
| Client-rendered app          | Empty `<div id="app"></div>`               | `render("view.name", data)`               | SPAs, widgets, dashboards          |
| SSR hydration app            | Server-rendered DOM already exists         | `hydrateDom(container, data)`             | RawPress/PHP/SSR pages             |
| Named-view hydration app     | Server-rendered DOM + view identity needed | `hydrate(container, "view.name", data)`   | SSR pages tied to a route/view key |
| Template playground/docs app | Raw template source in JavaScript          | `compile()` → `importCode()` → `render()` | Docs, demos, live editors          |

The important rule is:

```text
empty DOM     → render()
existing DOM  → hydrateDom() or hydrate()
raw source    → compile() + importCode()
view name     → loadView() through render/hydrate/renderToString
```

This is the same distinction established by the source: `render()` treats string input as a named view, `compile()` handles raw template source, and the hydration methods activate existing DOM rather than creating new HTML in their modern paths. 

---

# **3. End-to-End Architecture Diagram**

```text
Server / Build Step
  │
  ├─ AOT compiled views
  │    └─ /build/<id>/views/pages/home.js
  │
  ├─ SSR HTML
  │    └─ <div id="app">...</div>
  │
  └─ SSR state payload
       └─ <script id="__RAWNODE_STATE__" type="application/json">
            { "ctx": { ... } }
          </script>

Client Boot
  │
  ├─ configure named-view globals
  │    ├─ __RAWNODE_VIEW_BASE__
  │    ├─ __RAWNODE_VIEW_AOT__
  │    └─ __RAWNODE_BUILD_ID__
  │
  ├─ create store
  │
  ├─ create VanillaBlade({ store, components, dev/debug })
  │    ├─ reads SSR state
  │    ├─ seeds store.cache
  │    ├─ creates templateCache
  │    └─ creates StyleScoper
  │
  ├─ choose delivery path
  │    ├─ render("view.name")       → fresh DOM
  │    ├─ hydrateDom(root)          → existing DOM activation
  │    ├─ hydrate(root, "view")     → existing DOM + named-view load
  │    └─ compile(source)           → raw source pipeline
  │
  └─ final runtime
       ├─ proxy-backed context
       ├─ Blade runtime helpers
       ├─ components / slots / attributes
       ├─ directives
       ├─ store-backed old/errors
       └─ mounted or hydrated DOM
```

The constructor, `compile()`, `render()`, `hydrate()`, `hydrateDom()`, `renderToString()`, and `ViewLoader` behavior are all visible in the supplied source and are the basis for this architecture.  

---

# **4. Blueprint 1 — Production Client-Rendered App**

# **4.1 Scenario**

The page starts empty:

```html
<div id="app"></div>
```

The browser should load a named view and mount it.

# **4.2 HTML boot shell**

```html
<script>
  window.__RAWNODE_VIEW_BASE__ = "/build/current/views";
  window.__RAWNODE_BUILD_ID__ = "current";
  window.__RAWNODE_VIEW_AOT__ = true;
</script>

<script type="application/json" id="__RAWNODE_STATE__">
{
  "ctx": {
    "user": { "name": "Ada" },
    "old": {},
    "errors": {}
  }
}
</script>

<div id="app"></div>
```

# **4.3 JavaScript boot**

```js
import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";
import { store } from "/resources/assets/js/reactive/core/Store.js";

const engine = new VanillaBlade({
  store,
  dev: false,
  debug: false
});

const mounted = await engine.render("pages.home", {
  user: store.cache.get("user")
});

document.getElementById("app").appendChild(mounted);
```

# **4.4 Why this is correct**

This uses the named-view render path. A string passed to `render()` is resolved through `loadView()`, which normalizes the view name, checks `viewCache`, tries AOT modules from `__RAWNODE_VIEW_BASE__`, and falls back to JIT template compilation only if needed. The engine then creates a proxy-backed context, installs `__env`, executes the view, resolves layout metadata if present, creates a `DynamicView` component, mounts it, marks the wrapper, and returns it.  

# **4.5 Gotchas**

Do not use this pattern when `#app` already contains SSR HTML that should be preserved. `render()` creates fresh mounted DOM; it is not the same as hydration.

---

# **5. Blueprint 2 — Production SSR Hydration App**

# **5.1 Scenario**

The server already rendered the markup. The browser should attach behavior without replacing the HTML.

# **5.2 HTML from server**

```html
<script type="application/json" id="__RAWNODE_STATE__">
{
  "ctx": {
    "user": { "name": "Ada" },
    "old": {
      "email": "ada@example.com"
    },
    "errors": {}
  }
}
</script>

<div id="app">
  <form>
    <input name="email" value="ada@example.com">
    <button r-on:click="save">Save</button>
  </form>
</div>
```

# **5.3 JavaScript boot**

```js
import "/resources/assets/js/reactive/libs/liveDomAdapter.js";
import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";
import { store } from "/resources/assets/js/reactive/core/Store.js";

const engine = new VanillaBlade({
  store,
  dev: false,
  debug: false
});

await engine.hydrateDom(document.getElementById("app"), {
  save(event) {
    event.preventDefault();
    console.log("saved");
  }
});
```

# **5.4 Why this is correct**

`hydrateDom()` does not load or execute a view module. It injects `$store`, creates the proxy-backed context, installs the Blade helper environment, activates existing DOM through `window.RawNodeReactiveLiveDomAdapter` when available, falls back to `compileAll()` otherwise, marks the root with `data-rnr-mounted="true"`, and returns the proxy context. 

The Live DOM adapter itself exposes `createLiveDomAdapter()` and a `hydrate(root, ctx, opts)` method that applies directives to an existing root instead of forcing a fresh HTML replacement. 

# **5.5 Gotchas**

Use this only when DOM already exists. `hydrateDom()` will not create missing markup.

---

# **6. Blueprint 3 — Named-View Hydration App**

# **6.1 Scenario**

The server rendered HTML, but the client boot still wants to associate hydration with a named view key.

# **6.2 JavaScript boot**

```js
import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

const engine = new VanillaBlade();

await engine.hydrate(document.getElementById("app"), "pages.profile", {
  submit(event) {
    event.preventDefault();
    console.log("profile submitted");
  }
});
```

# **6.3 Why this is correct**

`hydrate()` loads the named view first, creates a proxy-backed context, installs `__env`, then hydrates existing DOM through the Live DOM adapter or `compileAll()` fallback. The source comments explicitly describe this as binding `r-on` / `r-model` style behavior to existing HTML without replacing it. 

# **6.4 Current-source caveats**

The current `hydrate()` method loads:

```js
const viewFn = await loadView(template);
```

but does not execute that `viewFn` into HTML later in the method body. Hydration is performed against the existing DOM using the proxy context and adapter/fallback.

Also, the Live DOM adapter branch sets `data-rnr-mounted="true"`, while the fallback branch currently does not set that marker after `compileAll()`. 

---

# **7. Blueprint 4 — Documentation / Playground App**

# **7.1 Scenario**

You want to compile raw template source from a string at runtime.

This is common in:

* documentation examples,
* interactive playgrounds,
* internal template demos,
* design-system previews,
* test harnesses.

# **7.2 JavaScript boot**

```js
import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

VanillaBlade.directive("upper", (expr) => {
  return `String(${expr} ?? "").toUpperCase()`;
});

const engine = new VanillaBlade({
  dev: true,
  components: {
    alert: `
      <div{{ $attributes.class('alert') }}>
        @if($hasTitle)
          <strong>{{ $title }}</strong>
        @endif

        <div>{{ $slot }}</div>
      </div>
    `
  }
});

const source = `
  <x-alert class="success">
    <x-slot name="title">@upper(status)</x-slot>
    Hello {{ user.name }}
  </x-alert>
`;

const code = await engine.compile(source);
const mod = await engine.importCode(code);

const mounted = await engine.render(mod.render, {
  status: "saved",
  user: { name: "Ada" }
});

document.getElementById("app").appendChild(mounted);
```

# **7.3 Why this is correct**

Raw source goes through `compile()`, not `render(string)`. `compile()` forwards `config.libPath` and `VanillaBlade._directives` into `Compiler`, which means custom directives registered before compilation are available in this path. Inline components from `config.components` also compile through `self.compile(html)`, so they inherit this engine-driven compiler configuration. 

# **7.4 Gotchas**

Do not feed untrusted user-authored templates into `compile()` / `importCode()`. Compiled template source becomes executable JavaScript module code.

---

# **8. Blueprint 5 — Hybrid SSR + Client Navigation Shell**

# **8.1 Scenario**

The initial request is server-rendered and hydrated. Later, some sections are client-rendered by named view.

# **8.2 Boot**

```js
import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";
import { store } from "/resources/assets/js/reactive/core/Store.js";

const engine = new VanillaBlade({ store });

const app = document.getElementById("app");

if (app.children.length > 0) {
  await engine.hydrateDom(app, {
    openMenu() {
      document.body.classList.toggle("menu-open");
    }
  });
} else {
  const mounted = await engine.render("pages.home", {
    user: store.cache.get("user")
  });

  app.appendChild(mounted);
}
```

# **8.3 Rendering a later client-only widget**

```js
async function mountWidget(target, viewName, data = {}) {
  const mounted = await engine.render(viewName, data);
  target.textContent = "";
  target.appendChild(mounted);
}

await mountWidget(document.getElementById("sidebar"), "partials.sidebar", {
  user: store.cache.get("user")
});
```

# **8.4 Why this is correct**

This keeps SSR activation and fresh client rendering separate. Initial DOM is activated with `hydrateDom()`. Later empty or replacement regions are rendered with `render()`. That preserves the engine’s source-truth distinction: hydration activates existing DOM, rendering creates new mounted DOM. 

---

# **9. Blueprint 6 — Store-Centered Application Boot**

# **9.1 Scenario**

You want one shared store to back SSR flash state, app state, model state, and view helpers.

# **9.2 Boot**

```js
import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";
import { store } from "/resources/assets/js/reactive/core/Store.js";

const engine = new VanillaBlade({
  store
});
```

# **9.3 Use helpers from SSR state**

```blade
<form method="POST">
  @csrf

  <input name="email" value="{{ old('email', '') }}">

  @if(hasError('email'))
    <p class="error">{{ getError('email') }}</p>
  @endif
</form>
```

# **9.4 Why this is correct**

`Engine.js` only needs a `store.cache` object with `has()`, `get()`, and `set()`. The supplied `Store.js` creates a routed cache that keeps UI-only keys like `notifications`, `errors`, and `old` out of persistent/broadcast state by default while maintaining a single `store.cache` API. That aligns well with the engine’s `old()`, `hasError()`, and `getError()` helpers.  

---

# **10. Build-Time Recommendations**

# **10.1 Prefer AOT for production named views**

Production apps should prefer precompiled named views:

```html
<script>
  window.__RAWNODE_VIEW_BASE__ = "/build/current/views";
  window.__RAWNODE_BUILD_ID__ = "current";
  window.__RAWNODE_VIEW_AOT__ = true;
</script>
```

The loader tries:

```txt
/build/current/views/<canonicalName>.js?v=current
/build/current/views/<canonicalName>.mjs?v=current
```

before falling back to JIT. 

# **10.2 Keep JIT for development**

Development may explicitly disable AOT:

```html
<script>
  window.__RAWNODE_VIEW_AOT__ = false;

  window.$raw = {
    dev: { enabled: true },
    build: { id: "dev" }
  };
</script>
```

This allows `ViewLoader` to fetch source from `/resources/views/...`, compile it in-browser, and optionally log JIT compilation. 

# **10.3 Be careful with custom directives in named JIT views**

The current JIT loader constructs `new Compiler(ast)` without the engine’s custom directive map. Therefore:

```js
VanillaBlade.directive("upper", ...);
await engine.render("pages.uses-upper");
```

does not guarantee that the current named-view JIT path knows about `upper`.

Use AOT compilation or explicit `engine.compile(source)` when directive registration must be honored.  

---

# **11. Runtime Environment Matrix**

| Runtime Context       | Safe Engine Methods                                                            | Avoid / Be Careful                           |
| --------------------- | ------------------------------------------------------------------------------ | -------------------------------------------- |
| Browser client app    | `render()`, `hydrate()`, `hydrateDom()`, `compile()`, `importCode()`           | Hydrating empty roots                        |
| Browser SSR hydration | `hydrateDom()`, `hydrate()`                                                    | Calling `render()` just to bind existing DOM |
| Node-like SSR         | `compile()`, `importCode()` non-window branch, `renderToString()` with caveats | `render()`, `hydrate()`, DOM methods         |
| Playground            | `compile()`, `importCode()`, `render(mod.render)`                              | Untrusted template source                    |
| Legacy morph shell    | `hydrateOLD()`                                                                 | Using it as the default new hydration path   |

`render()` and hydration methods require browser DOM APIs. `compile()` is DOM-free in its method body, while `importCode()` has both browser and non-window branches. `renderToString()` does not create DOM nodes directly, but still depends on `loadView()` and the environment available to that loader. 

---

# **12. Deployment Verification Checklist**

Before deploying an app that uses `Engine.js`, verify:

* [ ] `__RAWNODE_VIEW_BASE__` points to real AOT view modules in production.
* [ ] `__RAWNODE_BUILD_ID__` changes when view modules change.
* [ ] `__RAWNODE_VIEW_AOT__` is not accidentally `false` in production.
* [ ] `#__RAWNODE_STATE__` is valid JSON and appears before engine construction.
* [ ] Private secrets are not serialized into SSR state.
* [ ] The app chooses `render()` only for empty/fresh DOM regions.
* [ ] The app chooses `hydrateDom()` or `hydrate()` for existing SSR DOM.
* [ ] Custom directives are compiled through a path that actually receives them.
* [ ] Inline components are template strings, not component factory objects.
* [ ] Direct JS views call `ctx.escape(...)` for untrusted text.
* [ ] Manual component slots are trusted or sanitized.
* [ ] `renderToString()` layout behavior is understood.
* [ ] Component diagnostics are disabled in public production.
* [ ] Lower-level cleanup is used when manually calling directive binding APIs.

---

# **13. Application Boot Decision Function**

This helper is not an engine API. It is a safe application-level pattern that chooses the correct engine path based on whether DOM already exists.

```js
import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";
import { store } from "/resources/assets/js/reactive/core/Store.js";

export async function bootRawNodeApp({
  root = document.getElementById("app"),
  view = "pages.home",
  data = {},
  components = {},
  hydrate = "auto"
} = {}) {
  if (!root) throw new Error("bootRawNodeApp() requires a root element");

  const engine = new VanillaBlade({
    store,
    components,
    dev: false,
    debug: false
  });

  const hasServerDom = root.children.length > 0 || root.textContent.trim() !== "";

  if (hydrate === true || (hydrate === "auto" && hasServerDom)) {
    const ctx = await engine.hydrateDom(root, data);
    return { engine, root, ctx, mode: "hydrateDom" };
  }

  const mounted = await engine.render(view, data);
  root.textContent = "";
  root.appendChild(mounted);

  return { engine, root, mounted, mode: "render" };
}
```

## **Why this helper is safe**

It does not invent engine behavior. It only chooses between:

* `hydrateDom(root, data)` when DOM already exists,
* and `render(view, data)` when fresh DOM is needed.

Those are the two high-level paths the engine source already defines. 

---

# **14. Recommended Project Layout**

The loader works best when view names map cleanly to files.

```txt
resources/
└── views/
    ├── layouts/
    │   └── app.rnv
    ├── pages/
    │   ├── home.rnv
    │   ├── profile.rnv
    │   └── settings.rnv
    ├── partials/
    │   ├── header.rnv
    │   ├── footer.rnv
    │   └── empty-state.rnv
    └── components/
        ├── alert.rnv
        ├── card.rnv
        └── navigation/
            └── tabs.rnv
```

Recommended view names:

| View Name                    | Canonical Path               |
| ---------------------------- | ---------------------------- |
| `layouts.app`                | `layouts/app`                |
| `pages.home`                 | `pages/home`                 |
| `pages.profile`              | `pages/profile`              |
| `partials.header`            | `partials/header`            |
| `components.alert`           | `components/alert`           |
| `components.navigation.tabs` | `components/navigation/tabs` |

`ViewLoader.normalizeViewName()` converts dot notation to slash paths, strips common extensions, resolves safe `.` / `..` segments, and rejects unsafe names. 

---

# **15. Deployment Anti-Patterns**

## **15.1 Rendering over SSR HTML**

Avoid:

```js
const mounted = await engine.render("pages.home", data);
document.getElementById("app").innerHTML = "";
document.getElementById("app").appendChild(mounted);
```

when the server already rendered the same page.

Prefer:

```js
await engine.hydrateDom(document.getElementById("app"), data);
```

---

## **15.2 Treating JIT as production default**

Avoid relying on browser-side JIT for hot production routes unless you intentionally accept its fetch/compile/runtime execution cost.

Prefer AOT view modules in production.

---

## **15.3 Assuming debug flags configure every subsystem**

Avoid assuming:

```js
new VanillaBlade({ dev: true });
```

turns on every log in the framework.

`dev` / `debug` affect component error diagnostics in `Engine.js`. `ViewLoader` JIT logging reads `$raw.dev.enabled`.  

---

## **15.4 Using raw source with `render()`**

Avoid:

```js
await engine.render(`<h1>{{ title }}</h1>`, { title: "Hello" });
```

Correct:

```js
const code = await engine.compile(`<h1>{{ title }}</h1>`);
const mod = await engine.importCode(code);
await engine.render(mod.render, { title: "Hello" });
```

---

# **16. Operational Summary**

A production deployment should make these choices explicitly:

| Question                      | Recommended Answer                                         |
| ----------------------------- | ---------------------------------------------------------- |
| Are views precompiled?        | Yes, in production                                         |
| Is DOM already present?       | Use `hydrateDom()`                                         |
| Is DOM empty?                 | Use `render()`                                             |
| Is input raw template source? | Use `compile()` + `importCode()`                           |
| Are custom directives used?   | Register before compilation and prefer AOT for named views |
| Is state server-provided?     | Emit `#__RAWNODE_STATE__` before engine construction       |
| Are components inline?        | Provide template strings in `config.components`            |
| Is output user-controlled?    | Escape unless explicitly trusted                           |
| Is cleanup required?          | Use lower-level cleanup-aware APIs directly                |

---

# **17. Final Summary**

This chapter connected the whole `Engine.js` system into application boot and deployment patterns.

The reliable deployment model is:

```text
Production:
  AOT views + SSR state + explicit store + render/hydrate decision

SSR page:
  server HTML + __RAWNODE_STATE__ + hydrateDom()

Client page:
  empty root + render("view.name")

Playground:
  compile(source) + importCode(code) + render(mod.render)
```

The strongest rule is:

> **Do not let boot mode be accidental. Decide whether the browser is creating DOM, activating DOM, or compiling source — then call the engine method that exactly matches that job.**

That keeps RawNode Reactive applications fast, safe, and predictable across local development, production AOT builds, server-rendered pages, and client-rendered experiences.

Reply: **“Begin Chapter 21”** to continue.

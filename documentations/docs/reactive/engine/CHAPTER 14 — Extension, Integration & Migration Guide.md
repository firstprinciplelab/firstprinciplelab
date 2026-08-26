# **RawNode Reactive — Engine.js Documentation**

## **CHAPTER 14 — Extension, Integration & Migration Guide**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter explains how to safely extend and integrate `resources/assets/js/reactive/core/Engine.js` without accidentally fighting the engine.

The goal is not to add new API surface. The goal is to show how the confirmed extension points fit together:

* `VanillaBlade.directive(...)` for compile-time custom directives
* `config.store` for shared state integration
* `config.components` for inline component templates
* `config.libPath` for engine-driven template compilation
* `dev` / `debug` for component diagnostics
* `__RAWNODE_STATE__` and `__RAW_STATE__` for SSR state bootstrapping
* `__RAWNODE_VIEW_BASE__`, `__RAWNODE_VIEW_AOT__`, and build IDs for named-view loading
* `hydrate()` / `hydrateDom()` for SSR activation
* `compileAll()` and the Live DOM adapter for lower-level DOM binding concerns

These are all real surfaces or runtime inputs used by the supplied source. `Engine.js` exports the `VanillaBlade` class, installs the Blade-ish helper environment through `_setupEnv()`, forwards custom directives only through `engine.compile(...)`, resolves named views through `loadView(...)`, and hydrates existing DOM through `RawNodeReactiveLiveDomAdapter` or `compileAll()` fallback.   

---

# **2. Extension Philosophy**

`Engine.js` is extensible, but it is not a plugin host in the same way some adjacent RawNode modules are.

The safest extension strategy is:

```text
Extend at documented seams
  ├─ compile-time directives
  ├─ inline component templates
  ├─ custom store/cache
  ├─ named-view build globals
  ├─ hydration adapter / compileAll fallback
  └─ lower-level directive/component modules when needed

Avoid patching private helpers
  ├─ __rnEscape
  ├─ safeHtml
  ├─ AttributesBag
  ├─ createProxy
  ├─ componentStack
  └─ data.__env internals
```

Private helpers are module-local and not exported. They are powerful, but they are not stable extension APIs. The stable extension approach is to provide inputs that the engine already reads: constructor config, custom directives before compilation, SSR payloads, named-view globals, and hydration roots. 

---

# **3. Extension Surface Map**

| Extension goal                        | Use                                                                     | Confirmed behavior                                                                      |
| ------------------------------------- | ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Add Blade-ish syntax                  | `VanillaBlade.directive(name, callback)`                                | Adds callback to static directive map used by `engine.compile()`                        |
| Share application state               | `new VanillaBlade({ store })`                                           | Constructor uses provided store and merges server state into missing `store.cache` keys |
| Add inline components                 | `new VanillaBlade({ components })`                                      | Component templates are style-scoped, compiled, imported, and executed                  |
| Change engine compile import path     | `new VanillaBlade({ libPath })`                                         | Forwarded into `Compiler` only through `engine.compile()`                               |
| Show component diagnostics            | `new VanillaBlade({ dev: true })` or `{ debug: true }`                  | Component failures render escaped `<details>` diagnostics                               |
| Configure AOT named views             | `__RAWNODE_VIEW_BASE__`, `__RAWNODE_VIEW_AOT__`, `__RAWNODE_BUILD_ID__` | `loadView()` tries precompiled `.js` / `.mjs` modules before JIT                        |
| Seed SSR state                        | `__RAW_STATE__` or `#__RAWNODE_STATE__`                                 | Constructor seeds the engine store from the payload                                     |
| Activate SSR DOM                      | `hydrateDom()` / `hydrate()`                                            | Uses Live DOM adapter or `compileAll()` fallback                                        |
| Control lower-level directive cleanup | direct `compileAll(root, ctx)`                                          | Returns a cleanup function                                                              |

---

# **4. Custom Directive Integration**

# **4.1 What custom directives really are**

`VanillaBlade.directive(name, callback)` registers a **compile-time** directive callback.

The callback is not a runtime DOM hook. It receives a transformed expression string from the compiler and returns JavaScript source that the compiler appends into generated render code. The directive registry is static, so it is shared across `VanillaBlade` instances.  

## **4.2 Correct pattern**

```js
import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

VanillaBlade.directive("upper", (expr) => {
  return `String(${expr} ?? "").toUpperCase()`;
});

const engine = new VanillaBlade();

const jsCode = await engine.compile(`
  <h1>@upper(user.name)</h1>
`);

const mod = await engine.importCode(jsCode);

const mounted = await engine.render(mod.render, {
  user: { name: "Ada Lovelace" }
});

document.body.appendChild(mounted);
```

## **4.3 Why this works**

`engine.compile(template)` passes both `this.config.libPath` and `VanillaBlade._directives` into `new Compiler(...)`. That means directives registered before compilation are available to that compile operation. 

## **4.4 Current-source limitation**

Named-view JIT loading does **not** receive the engine’s static directive registry. `ViewLoader.js` constructs `new Compiler(ast)` without forwarding `VanillaBlade._directives`. 

### **Practical rule**

| Path                                          | Custom directive support                               |
| --------------------------------------------- | ------------------------------------------------------ |
| `engine.compile(rawSource)`                   | Yes                                                    |
| inline components through `config.components` | Yes, because they compile through `self.compile(html)` |
| named AOT views                               | Depends on how AOT compiled them                       |
| named JIT views through `ViewLoader.js`       | No engine directive map in current source              |

> **Warning**
>
> Registering `VanillaBlade.directive(...)` does not automatically teach the current `ViewLoader` JIT path about that directive. For production consistency, prefer AOT compilation when custom directives are part of named views.

---

# **5. Store Integration**

# **5.1 Why store integration matters**

The engine’s helper layer reads from `this.store.cache`, especially for form-related helpers:

* `old(...)`
* `hasError(...)`
* `getError(...)`

The constructor either adopts `config.store` or creates a minimal default store with `cache: createCache()`. If a custom store is provided, server-state keys are merged only when the cache does not already contain those keys. 

## **5.2 Minimum compatible store**

```js
const backing = new Map();

const store = {
  cache: {
    has(key) {
      return backing.has(key);
    },
    get(key) {
      return backing.get(key);
    },
    set(key, value) {
      backing.set(key, value);
      return value;
    }
  }
};

const engine = new VanillaBlade({ store });
```

This matches what the engine actually calls: `store.cache.has(...)`, `store.cache.set(...)`, and `store.cache.get(...)`. 

## **5.3 Recommended RawNode store bridge**

The provided `Store.js` exposes a routed cache that keeps UI-only keys such as `notifications`, `errors`, and `old` out of persistent/broadcast state by default, while keeping a single `store.cache` API. That is a strong fit for `Engine.js`, because the engine expects `errors` and `old` to be readable through `store.cache` but those keys should usually remain flash/UI state. 

```js
import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";
import { store } from "/resources/assets/js/reactive/core/Store.js";

const engine = new VanillaBlade({
  store
});
```

## **5.4 SSR flash-state pattern**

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
```

```js
const engine = new VanillaBlade({ store });

const mounted = await engine.render("forms.profile", {});
```

The constructor reads the payload and the helper environment exposes `old()`, `hasError()`, and `getError()`. 

---

# **6. Inline Component Integration**

# **6.1 What `config.components` accepts**

`config.components` is an inline component **template registry**.

It does not accept component factory objects in this engine path. When `renderComponent()` finds an inline template, it:

1. processes it through the style scoper,
2. injects generated CSS if present,
3. compiles the processed HTML through `self.compile(html)`,
4. imports the compiled module with `self.importCode(code)`,
5. uses `mod.default || mod.render` as the component view. 

## **6.2 Basic inline component library**

```js
const engine = new VanillaBlade({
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
```

## **6.3 Using the component from compiled template source**

```js
const jsCode = await engine.compile(`
  <x-alert class="success">
    <x-slot name="title">Saved</x-slot>
    Profile updated.
  </x-alert>
`);

const mod = await engine.importCode(jsCode);
const mounted = await engine.render(mod.render, {});
document.body.appendChild(mounted);
```

## **6.4 Using the component manually**

```js
const mounted = await engine.render(async (ctx) => {
  return await ctx.renderComponent(
    "alert",
    { class: "success" },
    { title: "Saved" },
    "Profile updated."
  );
}, {});
```

## **6.5 Safety note**

Manual slot strings passed to `renderComponent(...)` are wrapped as safe HTML. This is appropriate for trusted component slot markup, but user-provided strings must be escaped or sanitized before being passed as slot HTML. 

---

# **7. Named View Integration**

Named views are resolved through `loadView(name)`, not through `engine.compile(...)`.

That means named-view behavior is configured outside the constructor, using globals consumed by `ViewLoader.js`. 

## **7.1 AOT production setup**

```html
<script>
  window.__RAWNODE_VIEW_BASE__ = "/build/current/views";
  window.__RAWNODE_BUILD_ID__ = "current";
  window.__RAWNODE_VIEW_AOT__ = true;
</script>
```

```js
const mounted = await engine.render("pages.home", {
  user: { name: "Ada" }
});
```

`loadView("pages.home")` canonicalizes the name, checks its `viewCache`, then tries:

```text
/build/current/views/pages/home.js?v=current
/build/current/views/pages/home.mjs?v=current
```

before falling back to JIT. 

## **7.2 Development JIT setup**

```html
<script>
  window.__RAWNODE_VIEW_AOT__ = false;

  window.$raw = {
    dev: { enabled: true },
    build: { id: "dev" }
  };
</script>
```

When AOT is disabled or unavailable, `loadView()` fetches source from `/resources/views/<canonicalName>` using extensions such as `.rnv`, `.blade.rnv`, `.blade.php`, and `.html`, then lexes, parses, compiles, and converts the generated module into a callable render function. 

## **7.3 View-name compatibility**

Use names that normalize cleanly:

| Input              | Canonical idea     |
| ------------------ | ------------------ |
| `pages.home`       | `pages/home`       |
| `layouts.app`      | `layouts/app`      |
| `components.alert` | `components/alert` |
| `chat%2Fuser`      | `chat/user`        |

`normalizeViewName()` strips common extensions, resolves `.` / `..`, and rejects invalid characters. 

---

# **8. Hydration Integration**

Hydration is where Engine integrations often become confusing. The safe rule is:

```text
DOM already exists → hydrate
DOM does not exist → render
```

## **8.1 Use `hydrateDom()` for server-rendered markup**

```html
<div id="app">
  <button r-on:click="save">Save</button>
</div>

<script type="module">
  import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

  const engine = new VanillaBlade();

  await engine.hydrateDom(document.getElementById("app"), {
    save() {
      console.log("saved");
    }
  });
</script>
```

`hydrateDom()` creates the proxy, installs `__env`, uses `RawNodeReactiveLiveDomAdapter` when present, falls back to `compileAll()`, marks the container, and returns the proxy. 

## **8.2 Use `hydrate()` when named-view loading matters**

```js
await engine.hydrate(document.getElementById("app"), "pages.home", {
  save() {
    console.log("saved");
  }
});
```

`hydrate()` loads the named view first, then hydrates existing DOM through the same adapter/fallback concept. In the current source, it does not execute the loaded `viewFn` into HTML later inside the method body. 

## **8.3 Lower-level cleanup-aware fallback**

When you need an explicit cleanup handle, use `compileAll()` directly:

```js
import { compileAll } from "/resources/assets/js/reactive/libs/compile-all.js";

const cleanup = compileAll(root, ctx);

// later
cleanup();
```

`compileAll()` mounts advanced directives, delegates to the directive registry, optionally attaches page transitions, handles legacy `r-on` / `r-bind` fallback when needed, and returns `unbindAll()`. 

---

# **9. Live DOM Adapter Integration**

`Engine.js` uses the Live DOM adapter by checking:

```js
window.RawNodeReactiveLiveDomAdapter
```

When present, both `hydrate()` and `hydrateDom()` call:

```js
window.RawNodeReactiveLiveDomAdapter
  .createLiveDomAdapter()
  .hydrate(container, viewProxy, { schedule: "microtask" });
```

The adapter provides a non-blocking bridge around DOM hydration/morphing and exposes its own lower-level hooks such as `on(...)`, `off(...)`, `configure(...)`, and `use(...)`. It also applies directives through `applyDirectivesTree(...)` during hydration.  

## **9.1 Recommended integration**

Load or bundle `liveDomAdapter.js` before calling high-level hydration:

```html
<script type="module">
  import "/resources/assets/js/reactive/libs/liveDomAdapter.js";
  import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

  const engine = new VanillaBlade();

  await engine.hydrateDom(document.getElementById("app"), {
    save() {
      console.log("saved");
    }
  });
</script>
```

## **9.2 When to use the adapter directly**

Use the adapter directly only when you need lower-level morph/hydration hooks or custom adapter configuration that `Engine.js` does not expose.

```js
import { createLiveDomAdapter } from "/resources/assets/js/reactive/libs/liveDomAdapter.js";

const adapter = createLiveDomAdapter({
  schedule: "raf",
  morph: {
    engine: "auto",
    budgetMs: 7
  }
});

adapter.on("beforeMorph", (root, to) => {
  console.log("before morph", root, to);
});
```

`Engine.js` hardcodes `{ schedule: "microtask" }` for its hydration calls, so lower-level adapter usage is the right path when you need a different scheduling policy.  

---

# **10. Component Runtime Integration**

`Engine.js` imports `createComponent` and `mount` from the component bridge. In `render()`, it creates a `DynamicView` component whose template resolves HTML, parses it into a `<template>`, and returns `tpl.content`; then it calls `mount(ViewComponent, container, ...)`. 

The bridge’s `mount()` helper delegates directly when the passed app has `.mount(...)`, accepts plain component definitions, and has a last-resort plain render-function path. 

## **10.1 Practical implication**

Do not duplicate the mount pipeline yourself when using `render()`.

Correct:

```js
const mounted = await engine.render("pages.home", data);
document.getElementById("app").appendChild(mounted);
```

Avoid replacing the engine’s `DynamicView` path unless you are intentionally building a lower-level renderer.

---

# **11. Migration from Older Engine Shapes**

The wider codebase includes an older `VanillaBlade.js` style that compiled raw template strings directly in `render(template, data)`, used layout templates from `config.layouts`, ran a reactive morph loop through `effect(...)`, and bound directives after morphing. The current `core/Engine.js` behaves differently: strings passed to `render()` are named views, layouts resolve through `loadView(...)`, current `render()` mounts through the component bridge, and modern hydration is activation-first through `hydrate()` / `hydrateDom()`. 

## **11.1 Old mental model**

```js
await engine.render(`
  <h1>{{ user.name }}</h1>
`, data);
```

## **11.2 Current `Engine.js` equivalent**

```js
const jsCode = await engine.compile(`
  <h1>{{ user.name }}</h1>
`);

const mod = await engine.importCode(jsCode);

const mounted = await engine.render(mod.render, data);
```

## **11.3 Old inline layout config**

Older patterns may expect layouts in constructor config. Current `Engine.js` resolves layout names through `loadView(layoutName)` inside `render()` when the view returns `{ layout, sections }`. 

### **Current pattern**

```blade
@extends('layouts.app')

@section('content')
  <h1>{{ user.name }}</h1>
@endsection
```

```js
const mounted = await engine.render("pages.home", {
  user: { name: "Ada" }
});
```

The layout should be available as a named view such as `layouts.app`, not only as an in-memory `config.layouts` entry.

---

# **12. Migration Checklist**

| Old assumption                                | Current behavior                                              | Migration                                                      |
| --------------------------------------------- | ------------------------------------------------------------- | -------------------------------------------------------------- |
| `render(string)` compiles raw template source | `render(string)` loads a named view                           | Use `compile()` + `importCode()` for raw source                |
| Layouts come from `config.layouts`            | Layouts are loaded by name through `loadView()` in `render()` | Provide layout views through AOT/JIT named-view loading        |
| Hydration means rerender + morph by default   | Modern hydration activates existing DOM                       | Use `hydrateDom()` or `hydrate()`                              |
| Legacy morph loop is primary                  | `hydrateOLD()` is still present but legacy                    | Use only when you intentionally need reactive morph behavior   |
| Custom directives affect every compiler path  | They affect `engine.compile()` but not named JIT views        | Use AOT or explicit `engine.compile()`                         |
| Component templates are only file-backed      | Inline templates can live in `config.components`              | Use strings as template source, not factories                  |
| High-level hydration returns cleanup          | `hydrate()` / `hydrateDom()` do not return cleanup            | Use lower-level `compileAll()` if explicit cleanup is required |

---

# **13. Integration Pattern: RawPress / PHP SSR + Client Hydration**

This is the most natural production integration for server-rendered pages.

## **13.1 Server output**

```html
<script type="application/json" id="__RAWNODE_STATE__">
{
  "ctx": {
    "user": { "name": "Ada" },
    "old": {},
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

## **13.2 Client boot**

```js
import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";
import { store } from "/resources/assets/js/reactive/core/Store.js";

const engine = new VanillaBlade({ store });

await engine.hydrateDom(document.getElementById("app"), {
  save(event) {
    event.preventDefault();
    console.log("save");
  }
});
```

## **13.3 Why this is the recommended shape**

The server owns initial HTML. The engine owns client activation. The constructor seeds store state from the JSON payload, and `hydrateDom()` attaches directive behavior without requiring the view module to be loaded or executed. 

---

# **14. Integration Pattern: Client-Only App Page**

Use this when the page shell is empty and the browser should render the view.

```html
<div id="app"></div>

<script type="module">
  import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

  window.__RAWNODE_VIEW_BASE__ = "/build/current/views";
  window.__RAWNODE_BUILD_ID__ = "current";

  const engine = new VanillaBlade();

  const mounted = await engine.render("pages.home", {
    user: { name: "Ada" }
  });

  document.getElementById("app").appendChild(mounted);
</script>
```

This path builds new DOM. It should not be confused with hydration. `render()` creates a wrapper container and mounts a `DynamicView` component into it. 

---

# **15. Integration Pattern: Documentation / Demo Engine**

Use this when you are building docs pages, playgrounds, or demos that compile literal template strings.

```js
import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

VanillaBlade.directive("badge", (expr) => {
  return `` +
    "`<span class=\"badge\">${" +
    `String(${expr} ?? "")` +
    "}</span>`";
});

const engine = new VanillaBlade({
  dev: true,
  components: {
    "docs/panel": `
      <section{{ $attributes.class('docs-panel') }}>
        @if($hasTitle)
          <h2>{{ $title }}</h2>
        @endif

        {{ $slot }}
      </section>
    `
  }
});

const source = `
  <x-docs.panel>
    <x-slot name="title">Example</x-slot>

    @badge('RawNode')
    {!! docsCode({ lang: 'js', file: 'example.js' }, 'console.log("demo");') !!}
  </x-docs.panel>
`;

const jsCode = await engine.compile(source);
const mod = await engine.importCode(jsCode);
const mounted = await engine.render(mod.render, {});

document.body.appendChild(mounted);
```

## **Why this works**

This pattern uses only engine-confirmed extension seams:

* custom directive registration before `compile()`
* inline component template source
* `docsCode()` helper from `_setupEnv()`
* direct compile/import/render flow

`docsCode()` escapes code content and emits a docs code block with optional `data-lang` and `data-file` attributes. 

---

# **16. Integration Anti-Patterns**

## **16.1 Patching private helpers**

Avoid trying to monkey-patch:

```js
__rnEscape
safeHtml
AttributesBag
createProxy
```

These are module-private and not exported. Build extensions through public seams instead.

---

## **16.2 Assuming all compiler paths are equal**

Bad assumption:

```js
VanillaBlade.directive("foo", ...);

// expecting this to work in named JIT views
await engine.render("pages.uses-foo");
```

Current-source reality:

* `engine.compile(...)` gets directives
* `ViewLoader` JIT does not get the engine directive map

Use AOT or explicit compilation for directive-dependent templates.  

---

## **16.3 Hydrating unknown HTML**

Avoid:

```js
await engine.hydrateDom(userGeneratedContainer, ctx);
```

Hydration activates directive attributes. Only hydrate DOM that your application controls.

---

## **16.4 Reusing one mutable `data` object for unrelated views**

Because `_setupEnv()` attaches `data.__env` once, reusing a data object can also reuse closure-backed helper state such as stacks and `@once` keys. Use fresh data objects for isolated renders. 

---

## **16.5 Treating inline components as factories**

Avoid:

```js
const engine = new VanillaBlade({
  components: {
    alert: {
      render() {
        return "<div>...</div>";
      }
    }
  }
});
```

`config.components` values are processed as template source strings. 

---

# **17. Summary**

`Engine.js` is extensible when you extend it at its real seams:

* **compile-time syntax** through `VanillaBlade.directive(...)`
* **shared state** through `config.store`
* **component templates** through `config.components`
* **literal source compilation** through `compile()` and `importCode()`
* **named views** through `loadView()` and AOT/JIT globals
* **SSR state** through `__RAW_STATE__` or `#__RAWNODE_STATE__`
* **existing DOM activation** through `hydrateDom()` / `hydrate()`
* **explicit cleanup** through lower-level `compileAll()`

The safest migration mindset is:

```text
Do not patch the engine internals.
Feed the engine the right inputs.
Choose the narrowest entry point.
Use AOT for production view consistency.
Use hydration only when DOM already exists.
Use compile/import only for trusted template source.
```

That keeps RawNode Reactive’s Blade runtime predictable, secure, and pleasant to extend.

Reply: **“Begin Chapter 15”** to continue.

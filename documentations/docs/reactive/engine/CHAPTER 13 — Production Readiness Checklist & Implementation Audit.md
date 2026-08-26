# **RawNode Reactive — Engine.js Documentation**

## **CHAPTER 13 — Production Readiness Checklist & Implementation Audit**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter is an operational audit guide for `resources/assets/js/reactive/core/Engine.js`.

Chapters 1–12 documented the engine’s philosophy, API, rendering pipeline, hydration behavior, component system, security model, troubleshooting strategy, and reference appendix. This chapter turns that knowledge into a **production-readiness checklist** you can use before shipping RawNode Reactive views in a real application.

The goal is simple:

> Make sure every `VanillaBlade` deployment has predictable view loading, safe output, stable hydration, correct store bootstrapping, reliable component behavior, and debuggable failure paths.

This chapter does **not** introduce new public APIs. It only organizes confirmed behavior from the supplied source into an audit workflow.

---

# **2. Production Audit Overview**

A production RawNode Reactive Engine setup should be checked across these areas:

| Audit Area            | Why it matters                                                       |
| --------------------- | -------------------------------------------------------------------- |
| View loading          | Prevents runtime missing-view failures                               |
| Compilation path      | Ensures custom directives and `libPath` behave as expected           |
| Store hydration       | Ensures SSR payloads, old input, and validation errors are available |
| Escaping and raw HTML | Prevents accidental XSS                                              |
| Components and slots  | Prevents blank components and unsafe manual slot injection           |
| Hydration             | Ensures SSR DOM becomes interactive without replacement mistakes     |
| Layout handling       | Prevents mismatched browser/string rendering behavior                |
| Cache behavior        | Prevents unnecessary JIT compilation and memory surprises            |
| Debug mode            | Keeps production users from seeing stack traces                      |
| Cleanup and lifecycle | Prevents duplicate bindings and stale effects in custom shells       |

---

# **3. Pre-Deployment Checklist**

Use this checklist before shipping.

## **3.1 Engine construction**

| Check                                                                                        | Expected                                                    |
| -------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `new VanillaBlade(config)` is called once per app boot or intentionally per isolated runtime | Avoid accidental duplicated engines                         |
| `config.store` is compatible if provided                                                     | Must expose `cache.has()`, `cache.get()`, and `cache.set()` |
| `config.dev` / `config.debug` are disabled in public production                              | Prevents visible component stack traces                     |
| SSR state payload exists before engine construction                                          | Constructor reads state only when instance is created       |
| `#__RAWNODE_STATE__` JSON is valid                                                           | Invalid JSON is silently ignored                            |

### **Recommended production construction**

```js
import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";
import { store } from "/resources/assets/js/reactive/core/Store.js";

const engine = new VanillaBlade({
  store,
  dev: false,
  debug: false
});
```

> **Note**
>
> A custom store is optional. If omitted, the engine creates a minimal default store with `cache: createCache()` and seeds it from server state.

---

## **3.2 Named view loading**

| Check                                                       | Expected                                                                       |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `window.__RAWNODE_VIEW_BASE__` is configured for AOT builds | Named views can import precompiled `.js` / `.mjs` modules                      |
| `window.__RAWNODE_BUILD_ID__` or `$raw.build.id` is set     | AOT URLs can be cache-busted                                                   |
| `window.__RAWNODE_VIEW_AOT__` is not accidentally `false`   | AOT remains enabled                                                            |
| View names are canonical and conservative                   | Use names like `pages.home`, `layouts.app`, `components.alert`                 |
| JIT fallback files exist during development                 | `/resources/views/<canonicalName>.rnv`, `.blade.rnv`, `.blade.php`, or `.html` |

### **Recommended AOT globals**

```html
<script>
  window.__RAWNODE_VIEW_BASE__ = "/build/2026-04-22/views";
  window.__RAWNODE_BUILD_ID__ = "2026-04-22";
  window.__RAWNODE_VIEW_AOT__ = true;
</script>
```

### **Recommended named render**

```js
const mounted = await engine.render("pages.home", {
  user: { name: "Ada" }
});

document.getElementById("app").appendChild(mounted);
```

> **Warning**
>
> Named-view JIT compilation in `ViewLoader.js` does not receive `engine.config.libPath` or `VanillaBlade._directives` in the current implementation. Production AOT builds are the safest path when custom compilation behavior matters.

---

## **3.3 Raw template compilation**

| Check                                                         | Expected                                                    |
| ------------------------------------------------------------- | ----------------------------------------------------------- |
| Raw template source uses `engine.compile()`                   | Do not pass raw source directly to `render()`               |
| Custom directives are registered before compilation           | `VanillaBlade.directive()` affects future `compile()` calls |
| Compiled modules are imported once and reused where practical | Avoid repeated compile/import work                          |
| Raw templates are trusted application source                  | `compile()` + `importCode()` is not a sandbox               |

### **Recommended raw-source pattern**

```js
VanillaBlade.directive("upper", (expr) => {
  return `String(${expr} ?? "").toUpperCase()`;
});

const jsCode = await engine.compile(`
  <h1>@upper(user.name)</h1>
`);

const mod = await engine.importCode(jsCode);

const mounted = await engine.render(mod.render, {
  user: { name: "Ada" }
});
```

---

# **4. SSR State Audit**

The engine constructor checks server state in this priority order:

1. `globalThis.__RAW_STATE__`
2. `<script type="application/json" id="__RAWNODE_STATE__">...</script>`
3. empty object fallback

## **4.1 Preferred payload shape**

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
```

## **4.2 Direct object payload**

```html
<script type="application/json" id="__RAWNODE_STATE__">
{
  "user": { "name": "Ada" },
  "old": {},
  "errors": {}
}
</script>
```

## **4.3 Audit questions**

| Question                                                      | Good answer                                 |
| ------------------------------------------------------------- | ------------------------------------------- |
| Is the script tag present before engine construction?         | Yes                                         |
| Is the JSON valid?                                            | Yes                                         |
| Are `old` and `errors` objects included when forms need them? | Yes                                         |
| Does a custom store already contain server-state keys?        | If yes, constructor will not overwrite them |
| Are sensitive secrets excluded from the payload?              | Yes                                         |

> **Warning**
>
> Server state is placed into the client runtime. Do not serialize private secrets into `__RAWNODE_STATE__`.

---

# **5. Output Safety Audit**

Output safety depends on whether the view was compiled or handwritten.

## **5.1 Compiled templates**

Use normal interpolation for untrusted text:

```blade
<p>{{ user.name }}</p>
```

Use raw interpolation only for trusted HTML:

```blade
<div>{!! trustedHtml !!}</div>
```

## **5.2 Direct JavaScript views**

Direct view functions must escape manually:

```js
const view = (ctx) => `
  <p>${ctx.escape(ctx.user.name)}</p>
`;
```

Do **not** do this with user-controlled data:

```js
const view = (ctx) => `
  <p>${ctx.user.name}</p>
`;
```

## **5.3 Safety checklist**

| Check                                                                        | Expected |
| ---------------------------------------------------------------------------- | -------- |
| User text uses `{{ ... }}` in compiled templates                             | Yes      |
| Direct JS views call `ctx.escape(...)`                                       | Yes      |
| `{!! ... !!}` appears only with trusted HTML                                 | Yes      |
| Manual `renderComponent()` slot strings are sanitized or trusted             | Yes      |
| Objects with `toHtml()` are controlled by application code                   | Yes      |
| `json(value)` is used for JSON embedded in HTML                              | Yes      |
| Attribute output goes through `$attributes` / `AttributesBag` where possible | Yes      |

---

# **6. Component Audit**

Components can be inline through `config.components` or file-backed through `loadView()`.

## **6.1 Inline component checklist**

| Check                                               | Expected                      |
| --------------------------------------------------- | ----------------------------- |
| `config.components` values are template strings     | Yes                           |
| Keys use predictable names                          | `alert` or `components/alert` |
| Component templates compile successfully            | Yes                           |
| Dev mode has been used during component development | Yes                           |
| Production mode does not expose diagnostic HTML     | Yes                           |

### **Recommended inline component pattern**

```js
const engine = new VanillaBlade({
  dev: false,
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

## **6.2 Component attribute checklist**

| Check                                                                  | Expected                                      |
| ---------------------------------------------------------------------- | --------------------------------------------- |
| Classes are merged with `$attributes.class(...)`                       | Yes                                           |
| Styles are merged with `$attributes.style(...)` or `.merge({ style })` | Yes                                           |
| Boolean props are passed explicitly                                    | Use `{ disabled: true }` or `disabled="true"` |
| Invalid raw attribute names are avoided                                | Yes                                           |
| Prop and slot names do not collide accidentally                        | Yes                                           |

> **Warning**
>
> Bare boolean component-tag attributes such as `<x-button disabled>` are not reliably captured by the current component prop parser. Prefer quoted values or manual `renderComponent()` props.

## **6.3 Slot checklist**

| Check                                                       | Expected                                     |
| ----------------------------------------------------------- | -------------------------------------------- |
| Default slot is used for main body content                  | Yes                                          |
| Named slots use clear names                                 | `title`, `footer`, `actions`                 |
| Slot names avoid reserved context fields                    | Avoid `slot`, `attributes`, `slots`, `__env` |
| Manual slot strings are trusted                             | Yes                                          |
| `$slots.render(name, def)` is used for optional named slots | Yes                                          |

---

# **7. Hydration Audit**

Hydration should be selected based on whether the DOM already exists.

## **7.1 Choose the right hydration path**

| Scenario                                                      | Recommended method                      |
| ------------------------------------------------------------- | --------------------------------------- |
| Server already rendered HTML and you only need bindings       | `hydrateDom(container, data)`           |
| Server rendered HTML and named-view loading is still required | `hydrate(container, viewName, data)`    |
| You need fresh client-created DOM                             | `render(template, data)`                |
| You need legacy re-render + morph behavior                    | `hydrateOLD(container, template, data)` |

## **7.2 Preferred SSR activation pattern**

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

## **7.3 Hydration checklist**

| Check                                                                             | Expected |
| --------------------------------------------------------------------------------- | -------- |
| DOM exists before hydration call                                                  | Yes      |
| Hydration context contains all handler names used in directives                   | Yes      |
| `window.RawNodeReactiveLiveDomAdapter` is available when preferred                | Yes      |
| Fallback `compileAll()` behavior is acceptable if adapter is missing              | Yes      |
| You understand `hydrate()` loads but does not execute view HTML in current source | Yes      |
| You do not expect `hydrateDom()` to create markup                                 | Yes      |
| You avoid hydrating arbitrary untrusted HTML                                      | Yes      |

> **Warning**
>
> Hydration activates directive attributes on existing DOM. Only hydrate DOM your application controls.

---

# **8. Layout Audit**

Compiled layout views return metadata in the shape:

```js
{
  layout,
  sections
}
```

`render()` and `renderToString()` handle that shape differently.

## **8.1 Browser layout behavior**

`render()` resolves layouts:

```js
const mounted = await engine.render("pages.home", data);
```

If the page view returns `{ layout, sections }`, `render()` loads the layout view and executes it before mounting.

## **8.2 String layout behavior**

`renderToString()` does **not** fully resolve layouts in the current implementation.

```js
const html = await engine.renderToString("pages.home", data);
```

If the view returns layout metadata, the method returns:

```js
"\n" + (result.sections["content"] || "")
```

## **8.3 Layout checklist**

| Check                                                             | Expected |
| ----------------------------------------------------------------- | -------- |
| Browser rendering relies on `render()` for full layout resolution | Yes      |
| SSR/string rendering understands the content-section limitation   | Yes      |
| Layout view names are valid named views                           | Yes      |
| Section names match layout `@yield(...)` names                    | Yes      |
| `@parent` usage is tested in layouts that rely on it              | Yes      |

---

# **9. Cache & Memory Audit**

`Engine.js` uses more than one cache concept.

| Cache           | Owner                     | Key                        | Notes                                   |
| --------------- | ------------------------- | -------------------------- | --------------------------------------- |
| `templateCache` | `VanillaBlade` instance   | raw template source string | Used by `engine.compile()`              |
| `viewCache`     | `ViewLoader.js` module    | canonical view name        | Used by `loadView()`                    |
| `store.cache`   | provided or default store | application state key      | Used by helpers like `old()` / `errors` |

## **9.1 Template cache**

The engine creates a template cache with:

```js
createCache({
  maxSize: 500,
  persist: { driver: "idb", key: "blade_tpl_v2" },
  ttl: 0
});
```

## **9.2 Audit questions**

| Question                                                        | Good answer |
| --------------------------------------------------------------- | ----------- |
| Are raw template strings stable enough to benefit from cache?   | Yes         |
| Are named views loaded through stable canonical names?          | Yes         |
| Is AOT used for hot production screens?                         | Yes         |
| Are one-off generated template strings avoided in loops?        | Yes         |
| Are large include/component trees measured before optimization? | Yes         |
| Are data objects fresh for isolated renders?                    | Yes         |

> **Note**
>
> Reusing the same `data` object across isolated renders can also reuse `data.__env`, including closure-backed stack and `@once` state. Fresh objects are safer for isolated pages.

---

# **10. Debug Mode Audit**

## **10.1 Engine debug flags**

`config.dev` and `config.debug` only affect component error output in `Engine.js`.

```js
const engine = new VanillaBlade({
  dev: true
});
```

When enabled, component failures render escaped diagnostic HTML. In production-like mode, component failures return an empty string after logging to the console.

## **10.2 ViewLoader debug flag**

`ViewLoader.js` JIT logging is controlled separately:

```js
window.$raw = {
  dev: { enabled: true }
};
```

## **10.3 Debug checklist**

| Check                                                                    | Expected |
| ------------------------------------------------------------------------ | -------- |
| `dev` / `debug` disabled in public production                            | Yes      |
| `$raw.dev.enabled` disabled in public production unless logs are desired | Yes      |
| Development uses `dev: true` for component debugging                     | Yes      |
| Component errors are verified before production                          | Yes      |
| ViewLoader JIT logs are used only when debugging view resolution         | Yes      |

---

# **11. Cleanup & Lifecycle Audit**

High-level engine methods do not always return cleanup handles.

| Method                         | Cleanup returned?                              | Notes                                          |
| ------------------------------ | ---------------------------------------------- | ---------------------------------------------- |
| `render()`                     | returns mounted wrapper, not explicit disposer | Component bridge may manage internal lifecycle |
| `hydrate()`                    | no                                             | Uses adapter or `compileAll()` fallback        |
| `hydrateDom()`                 | no, returns proxy                              | Does not expose fallback cleanup               |
| `hydrateOLD()`                 | no                                             | Creates an effect but does not return disposer |
| direct `compileAll(root, ctx)` | yes                                            | Returns `unbindAll()`                          |

## **11.1 When you need explicit cleanup**

Use lower-level binding when you own a custom shell that repeatedly swaps roots:

```js
import { compileAll } from "/resources/assets/js/reactive/libs/compile-all.js";

let cleanup = compileAll(root, ctx);

// later
cleanup();
```

## **11.2 Cleanup checklist**

| Check                                                                        | Expected |
| ---------------------------------------------------------------------------- | -------- |
| Custom shells keep cleanup handles from lower-level APIs                     | Yes      |
| Repeated manual `compileAll()` calls clean up previous bindings              | Yes      |
| `hydrateOLD()` is avoided unless legacy morph behavior is required           | Yes      |
| DOM roots are not repeatedly hydrated without understanding binding behavior | Yes      |

---

# **12. Production Failure Policy**

A production app should define how failures degrade.

## **12.1 Confirmed default failure behavior**

| Failure                                   | Engine behavior                                              |
| ----------------------------------------- | ------------------------------------------------------------ |
| Initial view load failure in `render()`   | Returns an error `<div>`                                     |
| Layout load/execute failure in `render()` | Returns `Layout error: <layoutName>` string into render path |
| Include failure                           | Logs and returns `""`                                        |
| Component failure in production-like mode | Logs and returns `""`                                        |
| Component failure in dev/debug/localhost  | Logs and returns escaped diagnostic `<details>`              |
| Hydration adapter missing                 | Logs warning and falls back to `compileAll()`                |
| `json()` serialization failure            | Returns `"null"`                                             |

## **12.2 Recommended production policy**

| Area       | Recommendation                                                            |
| ---------- | ------------------------------------------------------------------------- |
| Root pages | Surface visible, user-friendly fallback                                   |
| Includes   | Monitor console/logs in development because includes fail soft            |
| Components | Use `dev: true` during QA, `dev: false` in production                     |
| Hydration  | Prefer `hydrateDom()` for SSR activation; test adapter and fallback paths |
| Layouts    | Test layout views independently from page views                           |

---

# **13. Integration Blueprint**

A production-grade app boot can be organized like this:

```html
<script>
  window.__RAWNODE_VIEW_BASE__ = "/build/current/views";
  window.__RAWNODE_BUILD_ID__ = "current";
  window.__RAWNODE_VIEW_AOT__ = true;
</script>

<script type="application/json" id="__RAWNODE_STATE__">
{
  "ctx": {
    "user": null,
    "old": {},
    "errors": {}
  }
}
</script>

<div id="app">
  <!-- SSR-rendered HTML may already exist here -->
</div>

<script type="module">
  import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";
  import { store } from "/resources/assets/js/reactive/core/Store.js";

  const engine = new VanillaBlade({
    store,
    dev: false,
    debug: false,
    components: {
      alert: `
        <div{{ $attributes.class('alert') }}>
          {{ $slot }}
        </div>
      `
    }
  });

  const app = document.getElementById("app");

  if (app.children.length > 0) {
    await engine.hydrateDom(app, {
      save() {
        console.log("save");
      }
    });
  } else {
    const mounted = await engine.render("pages.home", {
      user: store.cache.get("user")
    });

    app.appendChild(mounted);
  }
</script>
```

This blueprint keeps the decision simple:

* if SSR markup exists, activate it;
* otherwise, render a named view;
* use AOT named views;
* keep production diagnostics private;
* provide store integration up front.

---

# **14. Enterprise QA Matrix**

Use this matrix during release testing.

| Test Case                               | Expected Result                                                      |
| --------------------------------------- | -------------------------------------------------------------------- |
| Render direct function view             | Returns wrapper `<div data-rnr-mounted="true">`                      |
| Render named AOT view                   | Imports and mounts precompiled module                                |
| Named view missing                      | Root render shows view-load error container                          |
| Raw template source compiled            | `compile()` returns JS code and `importCode()` loads it              |
| Custom directive in raw template        | Works when registered before `compile()`                             |
| Same custom directive in named JIT view | Does not rely on engine registry in current source                   |
| SSR state script with `old` / `errors`  | Helpers return expected values                                       |
| Malformed SSR JSON                      | Engine does not crash; state is empty                                |
| Component missing in production         | Logs and renders blank                                               |
| Component missing in dev                | Logs and renders diagnostic `<details>`                              |
| `<x-slot name="title">`                 | Exposes `$title`, `title`, `$hasTitle`, `hasTitle`                   |
| Manual slot with user HTML              | Treated as trusted; must be sanitized upstream                       |
| `hydrateDom()` on SSR DOM               | Binds directives and marks root mounted                              |
| `hydrate()` fallback branch             | Binds through `compileAll()` but may not mark root in current source |
| `renderToString()` with layout          | Returns content section only                                         |
| Reused data object                      | Reuses existing `__env`; verify intended behavior                    |
| Lower-level `compileAll()` repeated     | Previous cleanup called before rebinding                             |

---

# **15. Known Implementation Caveats**

These are not necessarily bugs, but they are important confirmed behaviors to design around.

## **15.1 `render()` string input is a view name**

```js
await engine.render("<h1>Hello</h1>");
```

This is interpreted as a named view string, not inline HTML.

Use:

```js
const code = await engine.compile("<h1>Hello</h1>");
const mod = await engine.importCode(code);
await engine.render(mod.render);
```

---

## **15.2 `hydrate()` loads the view but does not execute it into HTML**

`hydrate(container, template, data)` calls `loadView(template)`, then prepares context and hydrates existing DOM. It does not call `_executeView(viewFn, ...)` later in the current method body.

Use `render()` for fresh HTML creation.

---

## **15.3 `renderToString()` is layout-reduced**

It returns the `content` section when layout metadata is produced. It does not load and execute the layout view.

---

## **15.4 `ViewLoader` JIT does not inherit engine compile options**

`engine.compile()` receives `config.libPath` and custom directives. Named-view JIT currently does not.

---

## **15.5 `config.components` values are template source**

They are not component factory objects.

---

## **15.6 `@once`, stacks, and component capture are tied to `data.__env` lifetime**

Since `_setupEnv()` returns early when `data.__env` already exists, reuse of the same `data` object can preserve helper state.

---

## **15.7 `hydrateOLD()` does not return its effect disposer**

The legacy morph loop creates an effect but does not expose cleanup through the method return.

---

# **16. Recommended Production Defaults**

## **16.1 Browser app with AOT views and SSR hydration**

```js
const engine = new VanillaBlade({
  store,
  dev: false,
  debug: false
});
```

```html
<script>
  window.__RAWNODE_VIEW_BASE__ = "/build/current/views";
  window.__RAWNODE_BUILD_ID__ = "current";
  window.__RAWNODE_VIEW_AOT__ = true;
</script>
```

Use:

```js
await engine.hydrateDom(app, data);
```

when SSR markup exists.

---

## **16.2 Development sandbox with inline components**

```js
window.$raw = {
  dev: { enabled: true },
  build: { id: "dev" }
};

const engine = new VanillaBlade({
  dev: true,
  components: {
    alert: `<div{{ $attributes.class('alert') }}>{{ $slot }}</div>`
  }
});
```

Use this setup to see both:

* component diagnostic HTML
* ViewLoader JIT logs

---

## **16.3 Documentation/demo page**

```js
const engine = new VanillaBlade({
  dev: true,
  components: {
    "docs/code-card": `
      <section{{ $attributes.class('docs-card') }}>
        @if($hasTitle)
          <h2>{{ $title }}</h2>
        @endif

        {{ $slot }}
      </section>
    `
  }
});
```

Use `docsCode()` for escaped examples:

```js
const view = (ctx) => `
  ${ctx.docsCode(
    { lang: "js", file: "example.js" },
    'console.log("RawNode Reactive");'
  )}
`;
```

---

# **17. Final Production Checklist**

Before release, confirm:

* [ ] AOT view globals are set where production named views are expected.
* [ ] SSR state payload is valid JSON and contains only safe client-visible data.
* [ ] Custom directives are precompiled or used only through `engine.compile()` paths.
* [ ] Direct JavaScript views manually call `ctx.escape(...)`.
* [ ] Raw `{!! ... !!}` output is limited to trusted HTML.
* [ ] Component failures have been tested with `dev: true`.
* [ ] Production config does not expose component diagnostics.
* [ ] `hydrateDom()` is used for existing SSR DOM where named-view loading is unnecessary.
* [ ] Layouted string rendering does not assume full layout resolution.
* [ ] Lower-level manual binding stores and calls cleanup functions.
* [ ] Reused data objects are intentional and understood.
* [ ] Large include/component trees have been tested for runtime cost.
* [ ] Manual slot strings are sanitized or trusted.
* [ ] View names are canonical and safe.
* [ ] Missing-view behavior is acceptable for the application shell.

---

# **18. Summary**

This chapter turned the full `Engine.js` documentation into a production audit workflow.

The key production rules are:

1. **Use AOT named views for hot production paths.**
2. **Use `hydrateDom()` when SSR HTML already exists.**
3. **Use `compile()` only for trusted template source.**
4. **Register custom directives before compilation.**
5. **Escape direct JS view output manually.**
6. **Treat manual component slots as trusted HTML.**
7. **Do not assume `renderToString()` resolves layouts.**
8. **Keep production debug output private.**
9. **Use fresh data objects for isolated renders.**
10. **Use lower-level cleanup-aware APIs when you need explicit teardown.**

The engine is production-ready when each pipeline boundary is intentional:

```text
trusted template source
  → safe compilation
  → stable view loading
  → proxy-backed context
  → helper-rich execution
  → safe output
  → mounted or hydrated DOM
  → predictable cleanup/debug strategy
```

Reply: **“Begin Chapter 14”** to continue.

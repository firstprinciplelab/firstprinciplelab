# **RawNode Reactive — Engine.js Documentation**

## **CHAPTER 12 — Security, Compatibility, FAQ & Reference Appendix**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This final chapter consolidates the operational reference material for `resources/assets/js/reactive/core/Engine.js`: security boundaries, browser/runtime compatibility, frequently asked questions, glossary terms, helper/event/lifecycle references, and state-shape snapshots.

`Engine.js` is a powerful module because it crosses several sensitive boundaries:

* it compiles template source into executable JavaScript
* it dynamically imports generated modules
* it loads named views through AOT/JIT strategies
* it inserts rendered HTML into DOM containers
* it hydrates existing SSR DOM
* it treats some values as safe HTML
* it exposes Blade-like helpers for forms, slots, attributes, includes, and components

That power is safe and productive when each boundary is understood clearly. This chapter documents those boundaries directly from the module’s behavior and its immediate dependencies. 

---

# **2. Security & Safety Model**

`Engine.js` has a layered safety model:

```text
Template source
  │
  ├─ {{ value }}             → escaped interpolation
  ├─ {!! value !!}           → raw interpolation
  ├─ ctx.__env.escape(value) → runtime escape helper
  ├─ safeHtml(value)         → internal safe wrapper
  ├─ AttributesBag          → filtered/escaped attribute serializer
  ├─ ViewLoader names       → normalized + allow-listed paths
  └─ hydrate/compileAll     → directive activation on existing DOM
```

The important point is that safety depends on **which path you use**. Compiled `{{ ... }}` output is escaped. Direct JavaScript view strings are not automatically escaped. Component slots are treated as safe HTML once they enter the component runtime. JIT templates become executable code. Named view paths are normalized and restricted before loading.   

---

# **3. Escaping & HTML Injection**

# **3.1 Escaped interpolation: `{{ ... }}`**

Compiled normal interpolation uses an escape helper. The compiler emits a local `__escape` function that prefers `ctx.__env.escape` when present, and `Engine.js` installs `escape: __rnEscape` inside `_setupEnv()`.  

```blade
<p>{{ user.name }}</p>
```

This is the safe default for untrusted text.

## **Confirmed behavior**

`__rnEscape(value)`:

* unwraps RawNode signals/computeds first
* returns `""` for `null` / `undefined`
* allows safe HTML / attribute bag objects through
* allows objects with `toHtml()` through
* escapes `&`, `<`, `>`, `"`, and `'` for ordinary values 

---

# **3.2 Raw interpolation: `{!! ... !!}`**

Raw interpolation bypasses escaping.

```blade
<div>{!! trustedHtml !!}</div>
```

Use this only for content that is already trusted or sanitized.

> **Warning**
>
> `{!! ... !!}` is an explicit trust boundary. It is appropriate for trusted framework-generated HTML. It is not safe for arbitrary user input.

---

# **3.3 Direct JavaScript view functions are not auto-escaped**

When you pass a JavaScript function directly to `render()`, you are manually building the final HTML string.

```js
const view = (ctx) => `
  <p>${ctx.escape(userInput)}</p>
`;
```

The engine does not inspect that string and automatically escape interpolated values. You must call `ctx.escape(...)` yourself for untrusted content.

```js
const unsafeView = (ctx) => `
  <p>${ctx.userInput}</p>
`;

const safeView = (ctx) => `
  <p>${ctx.escape(ctx.userInput)}</p>
`;
```

This difference exists because compiler-generated `{{ ... }}` output is handled by `Compiler.js`, while direct view functions are already executable JavaScript.  

---

# **3.4 `safeHtml()` and `toHtml()` objects**

Internally, the engine uses `safeHtml(...)` to wrap slot content and other trusted HTML fragments. Objects marked with `__rnSafeHtml` are treated as already safe. Objects with a `toHtml()` method are also trusted by `__rnEscape()`. 

That is intentionally Laravel-like, but it is also a trust boundary.

```js
const htmlable = {
  toHtml() {
    return "<strong>trusted</strong>";
  }
};
```

If this object reaches `{{ htmlable }}`, the engine treats `toHtml()` output as safe HTML.

> **Warning**
>
> Do not expose user-controlled objects with `toHtml()` methods unless you fully trust and sanitize their output.

---

# **4. Attribute Safety**

`AttributesBag` is the engine’s component attribute serializer.

It is safer than raw string concatenation because it:

* skips `null`, `undefined`, and `false`
* serializes boolean `true` as a bare attribute
* validates attribute names with `__RN_SAFE_ATTR_NAME`
* escapes attribute values
* merges `class` and `style` through specialized helpers 

## **4.1 Safe component usage**

```blade
<button{{ $attributes.merge({ type: 'button' }).class('btn') }}>
  {{ $slot }}
</button>
```

## **4.2 What gets filtered**

```js
{
  class: "btn",
  disabled: true,
  hidden: false,
  "onclick=alert(1)": "bad",
  title: '<unsafe>'
}
```

Conceptually serializes as:

```html
 class="btn" disabled title="&lt;unsafe&gt;"
```

The invalid attribute name is skipped, `hidden: false` is omitted, and `title` is escaped. 

---

# **5. Slot Safety**

Slots are treated as HTML fragments inside component rendering.

`renderComponent()` wraps the default slot and named slot strings in safe HTML wrappers before exposing them as:

* `slot`
* `$slot`
* named slot fields such as `title`
* `$title`
* `slots`
* `$slots` 

This is correct for compiler-generated slot output because ordinary `{{ ... }}` expressions inside those slots were already escaped before becoming slot HTML.

## **5.1 Safe compiled slot**

```blade
<x-card>
  Hello {{ user.name }}
</x-card>
```

The `user.name` interpolation is escaped by the compiler before the slot HTML is passed into the component.

## **5.2 Manual slot strings are trusted**

```js
await ctx.renderComponent(
  "card",
  {},
  { title: userSuppliedHtml },
  bodyHtml
);
```

In this manual form, `userSuppliedHtml` and `bodyHtml` are treated as trusted slot HTML.

> **Warning**
>
> When calling `renderComponent()` manually, sanitize or escape user content yourself before passing it as slot HTML.

---

# **6. JSON Safety**

The helper `json(value)` does more than call `JSON.stringify()`.

It:

1. unwraps signals/computeds
2. stringifies the value
3. escapes `<`, `>`, and `&`
4. returns `'null'` if serialization fails 

This helps prevent JSON output from breaking surrounding HTML/script contexts.

```blade
<script type="application/json">
  {!! json(payload) !!}
</script>
```

> **Note**
>
> `json()` is safer for embedding JSON into HTML than raw `JSON.stringify(...)`, but it is still your responsibility to place it in an appropriate context.

---

# **7. View Name Safety**

Named view loading is delegated to `ViewLoader.js`.

Before loading anything, `normalizeViewName(input)`:

* trims whitespace
* decodes encoded path segments
* converts backslashes to `/`
* strips known extensions
* converts dot notation to nested paths
* collapses repeated slashes
* resolves `.` and `..` segments
* rejects names outside a conservative allow-list 

## **7.1 Safe examples**

```js
await engine.render("pages.home", data);
await engine.render("layouts.app", data);
await engine.render("components.alert", data);
```

## **7.2 Unsafe or rejected examples**

```js
await engine.render("../../secrets", data);
await engine.render("pages/<script>", data);
```

The loader is intentionally conservative. This protects the AOT/JIT path from arbitrary path traversal and malformed names.

---

# **8. JIT Compilation Safety**

When named-view AOT loading fails or is unavailable, `ViewLoader.js` falls back to JIT loading:

1. fetch template source
2. lex
3. parse
4. compile
5. rewrite `export function render`
6. create a callable function with `new Function(...)` 

This means fetched template source becomes executable view logic.

> **Warning**
>
> JIT view loading is for trusted application templates. Do not fetch or compile user-authored templates unless you have a separate sandboxing and sanitization strategy.

---

# **9. Dynamic Import Safety**

`importCode(jsCode)` imports generated JavaScript code:

* through a temporary Blob URL in browsers
* through a base64 `data:` URL in non-window environments 

```js
const jsCode = await engine.compile(source);
const mod = await engine.importCode(jsCode);
```

This is safe when `source` is trusted application template source. It is not a sandbox.

> **Best practice**
>
> Treat `compile()` + `importCode()` as a trusted build/runtime pipeline, not as a way to evaluate untrusted user templates.

---

# **10. Hydration Safety**

Hydration activates existing DOM.

`hydrate()` and `hydrateDom()` use `window.RawNodeReactiveLiveDomAdapter` when available. Otherwise they fall back to importing and running `compileAll(container, viewProxy)`. 

The fallback `compileAll()`:

* normalizes shorthand directive attributes
* mounts advanced directives first
* delegates to the directive registry
* attaches page transitions when a router is provided
* falls back to legacy `r-on` / `r-bind` when needed
* returns an `unbindAll()` cleanup function when called directly 

## **10.1 Risk: activating untrusted DOM**

Hydrating arbitrary HTML can bind handlers or directives if directive attributes are present.

```html
<button r-on:click="deleteAccount">Delete</button>
```

If that DOM is untrusted and the context contains `deleteAccount`, hydration can attach behavior.

> **Warning**
>
> Only hydrate DOM that your application controls. Do not hydrate arbitrary user-provided HTML without sanitizing/removing RawNode directive attributes first.

---

# **11. CSRF and Method Spoofing Helpers**

The engine exposes:

* `csrfToken()`
* `csrfField()`
* `methodField(method)` 

These helpers output hidden form fields:

```blade
<form method="POST">
  @csrf
  @method('PUT')
</form>
```

## **Safety notes**

* `csrfField()` escapes the token before inserting it into the value attribute.
* `methodField(method)` uppercases and escapes the method value.
* The token comes from `data.csrfToken` or `data._csrf`.

> **Important**
>
> These helpers emit fields; they do not validate CSRF server-side. Server validation remains the backend’s responsibility.

---

# **12. Compatibility**

# **12.1 Runtime compatibility summary**

| Feature                        | Required environment                                                |
| ------------------------------ | ------------------------------------------------------------------- |
| `new VanillaBlade()`           | `globalThis`; `document` only needed for JSON SSR script lookup     |
| `compile()`                    | JavaScript runtime with imported `Lexer`, `Parser`, and `Compiler`  |
| `importCode()` browser path    | `window`, `Blob`, `URL.createObjectURL`, dynamic `import()`         |
| `importCode()` non-window path | `Buffer`, dynamic `import()` for `data:` URLs                       |
| `render()`                     | Browser DOM: `document.createElement`, component mount target       |
| `hydrate()`                    | Browser DOM, `window`, optional `RawNodeReactiveLiveDomAdapter`     |
| `hydrateDom()`                 | Browser DOM, optional `RawNodeReactiveLiveDomAdapter`               |
| `hydrateOLD()`                 | Browser DOM, `effect()`, optional `window.rawnodelivedom`           |
| `renderToString()`             | DOM-free method body, but depends on `loadView()` environment       |
| AOT named views                | dynamic `import()` from configured view base                        |
| JIT named views                | `fetch`, compiler modules, `new Function()`                         |
| Component inline styles        | `StyleScoper` behavior and DOM style injection when CSS is produced |

The core class is isomorphic-aware, but not every method is SSR-safe. `render()`, `hydrate()`, `hydrateDom()`, and `hydrateOLD()` are browser DOM methods. `compile()` and parts of `importCode()` are more environment-flexible. 

---

# **12.2 Browser APIs used directly or indirectly**

| API                                             | Used by                                   | Notes                                                       |
| ----------------------------------------------- | ----------------------------------------- | ----------------------------------------------------------- |
| `document.createElement`                        | `render()`, `hydrateOLD()`                | Required for DOM creation/parsing                           |
| `Blob` / `URL.createObjectURL`                  | `importCode()` browser branch             | Blob URL is revoked after import                            |
| `fetch`                                         | `ViewLoader` JIT path                     | Used to fetch `/resources/views/...`                        |
| dynamic `import()`                              | AOT view loading and `importCode()`       | Required for ESM loading                                    |
| `new Function()`                                | `ViewLoader` JIT path                     | Converts generated code into callable render function       |
| `IndexedDB`                                     | cache persistence dependency              | Effective behavior depends on `createCache()` configuration |
| `requestAnimationFrame` / `requestIdleCallback` | adjacent schedulers/adapters              | Used by helper/directive/live DOM systems when available    |
| `MutationObserver`                              | advanced directives/style/morph ecosystem | Used outside `Engine.js` by related modules                 |
| `IntersectionObserver` / `ResizeObserver`       | advanced directives                       | Relevant when hydrated DOM uses those directives            |

`Engine.js` itself imports several modules that may use additional browser features. The engine guards some direct browser access, but browser-only methods still require a browser DOM.   

---

# **12.3 SSR behavior**

## **Confirmed SSR-friendly behavior**

* constructor can read `globalThis.__RAW_STATE__`
* constructor only checks `document` for `#__RAWNODE_STATE__` when `document` exists
* `compile()` does not use DOM APIs directly
* `importCode()` has a non-window branch
* `renderToString()` does not create DOM nodes inside its method body 

## **Browser-only behavior**

* `render()` creates DOM nodes and mounts components
* `hydrate()` uses `window` and DOM nodes
* `hydrateDom()` uses `window` and DOM nodes
* `hydrateOLD()` creates templates, uses effects, and optionally morphs DOM 

## **Important SSR caveat**

`renderToString()` does not fully resolve layouts. If a view returns `{ layout, sections }`, it returns only:

```js
"\n" + (result.sections["content"] || "")
```

This is current-source behavior. 

---

# **12.4 WordPress / RawPress / RawNode environment notes**

The code explicitly supports SSR/CSR payloads and server-rendered DOM activation:

* preferred state payload: `#__RAWNODE_STATE__`
* legacy state global: `globalThis.__RAW_STATE__`
* `hydrateDom()` comment describes existing SSR DOM rendered by RawPress View / PHP
* `hydrate()` comments describe binding `r-on` / `r-model` without replacing HTML 

## **Recommended RawPress pattern**

```html
<script type="application/json" id="__RAWNODE_STATE__">
{
  "ctx": {
    "user": { "name": "Ada" },
    "errors": {},
    "old": {}
  }
}
</script>

<div id="app">
  <!-- server-rendered RawPress / RawNode View HTML -->
</div>

<script type="module">
  import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

  const engine = new VanillaBlade();

  await engine.hydrateDom(document.getElementById("app"), {
    save() {
      console.log("save");
    }
  });
</script>
```

Use `hydrateDom()` when PHP already rendered the DOM and the client only needs directive activation.

---

# **13. FAQ**

# **13.1 Why is the public class called `VanillaBlade` if the file is `Engine.js`?**

Because the file exports:

```js
export class VanillaBlade { ... }
```

`Engine.js` is the module path; `VanillaBlade` is the public class name. 

---

# **13.2 Can I pass raw HTML or Blade source directly to `render()`?**

No. A string passed to `render()` is treated as a **view name** and resolved with `loadView()`.

Use this for raw source:

```js
const jsCode = await engine.compile(source);
const mod = await engine.importCode(jsCode);
const mounted = await engine.render(mod.render, data);
```

Use this for named views:

```js
const mounted = await engine.render("pages.home", data);
```

---

# **13.3 What is the difference between `render()` and `hydrateDom()`?**

`render()` creates new DOM output from a view and mounts it into a wrapper container.

`hydrateDom()` does not create view HTML. It activates an existing DOM subtree with a proxy-backed context and directive bindings. 

---

# **13.4 What is the difference between `hydrate()` and `hydrateDom()`?**

`hydrate()` loads a named view first, prepares the context, then hydrates existing DOM.

`hydrateDom()` skips view loading completely and only hydrates the existing DOM.

In the current implementation, `hydrate()` loads the view but does not execute that loaded view into HTML later inside the method body. 

---

# **13.5 Why does `renderToString()` not return my full layout?**

Because `renderToString()` currently returns only the `content` section when a view returns layout metadata.

`render()` resolves the layout view. `renderToString()` does not. 

---

# **13.6 Are custom directives global or per engine instance?**

They are stored in a static class-level map:

```js
static _directives = new Map();
```

So `VanillaBlade.directive(...)` affects the shared directive registry used by `engine.compile(...)`. 

---

# **13.7 Do custom directives work in named JIT views?**

Not through the current `ViewLoader.js` JIT path.

`engine.compile(...)` forwards `VanillaBlade._directives` into `Compiler`. But `ViewLoader.js` JIT creates `new Compiler(ast)` without forwarding that map.  

---

# **13.8 Does `config.libPath` affect all compilation?**

No.

`config.libPath` affects `engine.compile(...)`, because the engine forwards it into `Compiler`.

Named-view JIT loading in `ViewLoader.js` does not receive `engine.config.libPath` in the current implementation.  

---

# **13.9 What does `config.components` contain?**

It contains inline component **template source strings**, not component factory objects.

When an inline component is found, the engine style-scopes it, compiles it, imports the compiled code, and then executes the resulting view function. 

---

# **13.10 Why does a component render blank in production?**

`renderComponent()` catches component errors and returns `""` in production-like mode to avoid leaking stack traces. In `dev`, `debug`, or localhost mode, it returns an escaped `<details>` diagnostic block. 

Use:

```js
const engine = new VanillaBlade({
  dev: true
});
```

---

# **13.11 Why does `<x-button disabled>` not pass `disabled`?**

The compiler’s component prop parser captures quoted static attributes and dynamic `:prop="..."` attributes. Bare boolean component attributes are not captured by that regex path in the current implementation. Use:

```blade
<x-button disabled="true">
```

or pass props manually through `renderComponent()`.

---

# **13.12 Why does `old("field", fallback)` return the fallback for an empty string?**

Because the helper currently uses logical-OR fallback behavior:

```js
return resolvedValue || fallback;
```

So `""`, `0`, and `false` fall through to the fallback. 

---

# **13.13 Does `hydrateDom()` return cleanup?**

No. It returns the created proxy context.

The lower-level `compileAll()` fallback returns a cleanup function when called directly, but `hydrateDom()` does not expose that disposer.  

---

# **13.14 Is `hydrateOLD()` recommended?**

Use it only for compatibility with the legacy morph-loop behavior.

It creates an `effect(...)`, re-executes the view, morphs DOM when `morph` exists, and re-runs `compileAll()`. The newer `hydrate()` and `hydrateDom()` methods are activation-first hydration paths. 

---

# **13.15 Can I use `Engine.js` without a browser?**

Partially.

`compile()` and the non-window branch of `importCode()` are designed with non-browser use in mind. `renderToString()` is DOM-free in its own method body, but it still depends on `loadView()` and its environment. `render()`, `hydrate()`, `hydrateDom()`, and `hydrateOLD()` are browser DOM methods. 

---

# **13.16 Is `__env` public API?**

`__env` is an internal runtime helper bag, but its helpers are part of the compiled-template runtime contract. You normally access helpers through the view context, not by manually constructing `__env`.

```blade
{{ asset('app.css') }}
{{ old('email') }}
@include('partials.header')
```

The engine installs those helpers through `_setupEnv()`. 

---

# **14. Reference Appendix — Public API Snapshot**

| API                                             | Kind                   | Runtime                      | Return                        |
| ----------------------------------------------- | ---------------------- | ---------------------------- | ----------------------------- |
| `VanillaBlade`                                  | class export           | isomorphic-aware             | engine instance               |
| `VanillaBlade.directive(name, callback)`        | static method          | compile-time extension       | `undefined`                   |
| `new VanillaBlade(config?)`                     | constructor            | mixed                        | engine instance               |
| `engine.compile(template)`                      | instance method        | DOM-free method body         | `Promise<string>`             |
| `engine.importCode(jsCode)`                     | instance method        | browser or non-window branch | `Promise<object>`             |
| `engine.render(template, data?)`                | instance method        | browser DOM                  | `Promise<HTMLDivElement>`     |
| `engine.hydrate(container, template, data?)`    | instance method        | browser DOM                  | `Promise<void>`               |
| `engine.hydrateDom(container, data?)`           | instance method        | browser DOM                  | `Promise<object>` proxy       |
| `engine.hydrateOLD(container, template, data?)` | legacy instance method | browser DOM                  | `Promise<void>`               |
| `engine.renderToString(template, data?)`        | instance method        | string-oriented              | `Promise<any>` usually string |
| `engine._setupEnv(data, viewProxy)`             | internal method        | mixed                        | `undefined`                   |
| `engine._executeView(viewFn, ctx)`              | internal method        | mixed                        | `Promise<any>`                |

---

# **15. Reference Appendix — Constructor Config Snapshot**

| Option       | Type    | Default                     | Confirmed behavior                                                                    |
| ------------ | ------- | --------------------------- | ------------------------------------------------------------------------------------- |
| `store`      | object  | default store object        | Used as `this.store`; server state is merged into `store.cache` only for missing keys |
| `libPath`    | string  | compiler default if omitted | Forwarded into `Compiler` only through `engine.compile()`                             |
| `components` | object  | absent                      | Inline component template registry                                                    |
| `dev`        | boolean | falsy                       | Enables visible component error HTML                                                  |
| `debug`      | boolean | falsy                       | Same practical effect as `dev` for component errors                                   |

Only these options are read directly by `Engine.js`. 

---

# **16. Reference Appendix — Runtime Globals**

| Global / DOM payload                   | Used by                      | Meaning                                                     |
| -------------------------------------- | ---------------------------- | ----------------------------------------------------------- |
| `globalThis.__RAW_STATE__`             | `VanillaBlade` constructor   | Legacy server-state payload                                 |
| `#__RAWNODE_STATE__`                   | `VanillaBlade` constructor   | Preferred JSON SSR/CSR state payload                        |
| `globalThis.__RAWNODE_VIEW_AOT__`      | `ViewLoader.js`              | Disable AOT only when explicitly `false`                    |
| `globalThis.__RAWNODE_VIEW_BASE__`     | `ViewLoader.js`              | Base path for precompiled view modules                      |
| `globalThis.__RAWNODE_BUILD_ID__`      | `ViewLoader.js`              | Cache-busting version query                                 |
| `globalThis.$raw.build.id`             | `ViewLoader.js`              | Fallback build id                                           |
| `globalThis.$raw.dev.enabled`          | `ViewLoader.js`              | Enables JIT compile log                                     |
| `window.rawnodelivedom`                | module-level `morph`         | Legacy morph engine for `hydrateOLD()`                      |
| `window.RawNodeReactiveLiveDomAdapter` | `hydrate()` / `hydrateDom()` | Preferred live DOM hydration adapter                        |
| `window.RawNodeReactive.OfflineQueue`  | `render()` fallback branch   | Used only if `this.store` is absent after manual alteration |

---

# **17. Reference Appendix — Installed `__env` Helpers**

`_setupEnv()` installs the following helper bag on `data.__env`. The proxy exposes these helpers as top-level context properties when they exist. 

## **17.1 General helpers**

| Helper                    | Return   | Purpose                                      |
| ------------------------- | -------- | -------------------------------------------- |
| `asset(path)`             | string   | Root-normalize asset paths                   |
| `old(key, fallback = "")` | any      | Read old input from `store.cache.get("old")` |
| `hasError(field)`         | boolean  | Check `store.cache.get("errors")[field]`     |
| `getError(field)`         | any      | Return first array error or scalar error     |
| `escape(value)`           | string   | HTML escape helper                           |
| `json(value)`             | string   | HTML-safe JSON serialization                 |
| `isEmpty(value)`          | boolean  | Laravel-like emptiness check                 |
| `toEntries(value)`        | iterable | Normalize arrays/maps/sets/objects/iterables |
| `csrfToken()`             | string   | Read `data.csrfToken` or `data._csrf`        |
| `csrfField()`             | string   | Hidden CSRF input HTML                       |
| `methodField(method)`     | string   | Hidden method spoofing input HTML            |

## **17.2 Stack and include helpers**

| Helper                                                     | Return            | Purpose                       |
| ---------------------------------------------------------- | ----------------- | ----------------------------- |
| `push(name, content)`                                      | `undefined`       | Append to stack               |
| `prepend(name, content)`                                   | `undefined`       | Prepend to stack              |
| `stack(name, def = "")`                                    | string            | Render stack or default       |
| `include(viewName, extraData?, baseCtx?)`                  | `Promise<string>` | Load and execute a child view |
| `includeIf(...)`                                           | `Promise<string>` | Fail-soft include             |
| `includeWhen(cond, ...)`                                   | `Promise<string>` | Conditional include           |
| `includeUnless(cond, ...)`                                 | `Promise<string>` | Inverse conditional include   |
| `includeFirst(views, ...)`                                 | `Promise<string>` | Ordered include fallback      |
| `each(viewName, items, as, emptyView, extraData, baseCtx)` | `Promise<string>` | Render child view per item    |

## **17.3 Once and component helpers**

| Helper                      | Return            | Purpose                           |
| --------------------------- | ----------------- | --------------------------------- |
| `startOnce(key, startLen)`  | `undefined`       | Begin `@once` capture             |
| `endOnce(buffer)`           | string            | Suppress duplicate once content   |
| `startComponent(...)`       | `undefined`       | Begin directive component capture |
| `startSlot(name, startLen)` | `undefined`       | Begin slot capture                |
| `endSlot(buffer)`           | string            | Store named slot content          |
| `endComponent(buffer)`      | `Promise<string>` | Render captured component         |
| `renderComponent(...)`      | `Promise<string>` | Resolve and execute component     |
| `docsCode(...args)`         | string            | Render escaped docs code block    |

---

# **18. Reference Appendix — Component Context Shape**

A component rendered through `renderComponent()` receives a context assembled from parent data, optional base context, props, special component fields, named slots, `__env`, and store access. 

```js
{
  // inherited data
  ...data,

  // optional base context
  ...baseCtx,

  // props
  ...props,

  // attributes
  attributes: AttributesBag,
  $attributes: AttributesBag,

  // default slot
  slot: SafeHtml,
  $slot: SafeHtml,

  // named slot bag
  slots: SlotsBag,
  $slots: SlotsBag,

  // shared runtime
  __env: data.__env,
  __store: data.$store,

  // named slots
  title: SafeHtml,
  $title: SafeHtml,
  hasTitle: true,
  $hasTitle: true
}
```

## **Precedence**

Later assignments win. Named slot aliases are added after props, so a slot named `title` can shadow a prop named `title`.

---

# **19. Reference Appendix — `AttributesBag`**

| Method                 | Mutates current bag? | Return                     |
| ---------------------- | -------------------- | -------------------------- |
| `all()`                | No                   | shallow object copy        |
| `has(key)`             | No                   | boolean                    |
| `get(key, def = null)` | No                   | value or default           |
| `forget(key)`          | **Yes**              | same bag                   |
| `only(keys)`           | No                   | new `AttributesBag`        |
| `except(keys)`         | No                   | new `AttributesBag`        |
| `merge(more)`          | No                   | new `AttributesBag`        |
| `class(value)`         | No                   | new `AttributesBag`        |
| `style(value)`         | No                   | new `AttributesBag`        |
| `toString()`           | No                   | serialized HTML attributes |

`class` and `style` receive special merge behavior. Attribute names are validated before serialization. Values are escaped unless boolean `true`. 

---

# **20. Reference Appendix — Slot Bag**

`__rn_createSlotsBag()` attaches these non-enumerable helper methods to the slots object. 

| Method                        | Return    | Meaning                                      |
| ----------------------------- | --------- | -------------------------------------------- |
| `has(name)`                   | boolean   | Slot exists and trimmed content is non-empty |
| `render(name, def = "")`      | safe HTML | Slot content or default                      |
| `any()`                       | boolean   | Any named slot has non-empty content         |
| `fallthrough(name, def = "")` | safe HTML | Empty if slot exists, otherwise default      |
| `forward(name)`               | safe HTML | Slot content if present, otherwise empty     |

---

# **21. Reference Appendix — Layout State Shape**

When the compiler sees layout usage, the generated render function can return:

```js
{
  layout,
  sections
}
```

`render()` checks for that object and resolves the layout view. `renderToString()` returns only the content section in this case.  

## **Typical shape**

```js
{
  layout: "layouts.app",
  sections: {
    content: "<h1>Hello</h1>",
    scripts: "<script src=\"/app.js\"></script>"
  }
}
```

---

# **22. Reference Appendix — Server State Shape**

The constructor accepts these server-state shapes.

## **22.1 Preferred wrapped payload**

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

## **22.2 Direct object payload**

```html
<script type="application/json" id="__RAWNODE_STATE__">
{
  "user": { "name": "Ada" },
  "old": {},
  "errors": {}
}
</script>
```

## **22.3 Legacy global**

```js
globalThis.__RAW_STATE__ = {
  user: { name: "Ada" },
  old: {},
  errors: {}
};
```

The legacy global wins first if it exists and is an object. 

---

# **23. Reference Appendix — Event and Hook Names**

`Engine.js` itself does not expose a formal event emitter. It logs to the console and delegates lifecycle work to adjacent modules.

## **23.1 Engine console events**

| Message                                                     | Source                    |
| ----------------------------------------------------------- | ------------------------- |
| `⚡ VanillaBlade Engine v3 (Isomorphic) Initialized`         | constructor               |
| `View Load Error:`                                          | `render()`                |
| `Layout '<name>' failed:`                                   | `render()`                |
| `Include error '<view>':`                                   | `include()`               |
| `Component error '<name>':`                                 | `renderComponent()`       |
| `View Mount Error:`                                         | `render()` mount callback |
| `💧 Hydrating view:`                                        | `hydrate()`               |
| `LiveDomAdapter not found. Falling back to manual compile.` | `hydrate()` fallback      |

## **23.2 Adjacent directive lifecycle events**

The directives layer can emit DomX bridge events such as directive mount/update/error phases. These are not emitted directly by `Engine.js`, but they matter when hydration activates directives. 

Typical phase names include:

```text
directive:mount:start
directive:mount:end
directive:update:start
directive:update:end
directive:error
```

## **23.3 Live DOM adapter hooks**

The Live DOM adapter supports hook registration around morph/hydration behavior through its `on(...)`, `off(...)`, and plugin APIs. Relevant hook names include morph-stage hooks such as `beforeMorph`, `beforeMatch`, `beforeMorphEl`, `afterMorphEl`, `beforeElUpdated`, `elUpdated`, `beforeElChildrenUpdated`, and `nodeMoved`. 

---

# **24. Reference Appendix — Lifecycle Summary**

| Lifecycle                 | Start                                   | Main work                                             | End                                |
| ------------------------- | --------------------------------------- | ----------------------------------------------------- | ---------------------------------- |
| Compile raw source        | `compile(template)`                     | cache check → Lexer → Parser → Compiler               | JS code cached and returned        |
| Import compiled code      | `importCode(jsCode)`                    | Blob/data URL dynamic import                          | module namespace returned          |
| Render DOM                | `render(template, data)`                | load/execute view → layout → `DynamicView` → mount    | wrapper returned                   |
| Hydrate named DOM         | `hydrate(container, template, data)`    | load view → setup context → adapter or `compileAll()` | existing DOM activated             |
| Hydrate existing DOM only | `hydrateDom(container, data)`           | setup context → adapter or `compileAll()`             | proxy returned                     |
| Legacy hydrate            | `hydrateOLD(container, template, data)` | effect → execute view → morph → `compileAll()`        | no disposer returned               |
| String render             | `renderToString(template, data)`        | load/execute view                                     | string or content section returned |
| Include                   | `include(viewName, locals, baseCtx)`    | load child view → child proxy → execute               | string returned                    |
| Component                 | `renderComponent(...)`                  | inline/file lookup → context shaping → execute        | string returned                    |

---

# **25. Final Quality Gate**

This documentation set includes:

* Table of contents / roadmap ✅
* Quick start ✅
* Full API reference ✅
* Options tables ✅
* More than 8 recipes ✅
* Troubleshooting matrix ✅
* Performance section ✅
* Security and compatibility notes ✅
* FAQ with more than 8 questions ✅
* Reference appendix ✅

---

# **26. Final Summary**

`resources/assets/js/reactive/core/Engine.js` is the Blade-oriented runtime coordinator for RawNode Reactive.

It owns the practical bridge between:

* raw template compilation
* named view loading
* server-state seeding
* proxy-backed view context
* Blade-like runtime helpers
* components, attributes, and slots
* fresh DOM rendering
* SSR hydration
* legacy morph hydration
* and string output

Its power comes from keeping all of those behaviors connected through one consistent execution model: **views execute against a proxy-backed context plus `__env`, then the chosen entry point decides whether the result becomes DOM, hydration, or a string**. 

The safest production rule is:

> **Use compiled `{{ ... }}` for ordinary text, reserve raw HTML for trusted content, hydrate only DOM you control, prefer AOT views in production, and choose the narrowest engine entry point that matches the job.**

Reply: **“Begin Chapter 13”** to continue.

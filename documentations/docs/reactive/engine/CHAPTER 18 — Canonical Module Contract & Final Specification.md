# **RawNode Reactive — Engine.js Documentation**

## **CHAPTER 18 — Canonical Module Contract & Final Specification**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter defines the final canonical contract for `resources/assets/js/reactive/core/Engine.js`.

Earlier chapters explained the engine from multiple angles: philosophy, APIs, compilation, view loading, hydration, SSR, components, performance, debugging, security, production readiness, extension, maintenance, and navigation. This chapter condenses that into one authoritative specification:

* what the module **guarantees**
* what it **does not guarantee**
* what is **public**
* what is **internal**
* what is **legacy**
* what application code may safely depend on
* what maintainers should preserve

This chapter is intentionally strict. It treats the provided source code as the source of truth.

`Engine.js` exports the `VanillaBlade` class, imports the parser/compiler pipeline, imports reactivity helpers, imports directive compilation, imports DOM/morph support, imports style scoping, imports component mounting, imports cache creation, and imports named view loading. The module then coordinates compilation, context creation, helper setup, rendering, hydration, legacy morph hydration, component rendering, and string rendering. 

---

# **2. Canonical Identity**

## **2.1 Module identity**

```txt
Module name: RawNode Reactive Engine
Module path: resources/assets/js/reactive/core/Engine.js
Public class: VanillaBlade
```

## **2.2 Primary role**

`Engine.js` is the **Blade-oriented runtime coordinator** for RawNode Reactive.

It is responsible for:

* compiling raw Blade-ish template source
* dynamically importing compiled template modules
* loading named views through `loadView()`
* seeding runtime state from server payloads
* creating a proxy-backed view context
* installing Blade-like runtime helpers
* rendering mounted browser DOM
* hydrating existing SSR DOM
* rendering components with slots and attributes
* supporting a legacy morph-based hydration path
* returning string output for named views

The module is not the reactive core, not the directive registry, not the router, not the store implementation, and not the component factory implementation. It coordinates those modules. 

---

# **3. Public Contract Summary**

The official public contract of this file is:

```js
import { VanillaBlade } from "./core/Engine.js";
```

Then:

```js
const engine = new VanillaBlade(config);
```

The intended high-level methods are:

```js
VanillaBlade.directive(name, callback);

await engine.compile(templateSource);
await engine.importCode(jsCode);

await engine.render(templateOrViewFn, data);
await engine.hydrate(container, viewName, data);
await engine.hydrateDom(container, data);
await engine.renderToString(viewName, data);
```

The legacy method is:

```js
await engine.hydrateOLD(container, viewName, data);
```

The reachable internal methods are:

```js
engine._setupEnv(data, viewProxy);
await engine._executeView(viewFn, ctx);
```

These internal methods are documented because they are reachable and explain the runtime, but application code should prefer the public methods above. 

---

# **4. Public vs Internal vs Legacy Classification**

| Surface                    | Classification | Depend on it in application code?       | Notes                                        |
| -------------------------- | -------------- | --------------------------------------- | -------------------------------------------- |
| `VanillaBlade`             | Public         | Yes                                     | Main class export                            |
| `VanillaBlade.directive()` | Public         | Yes                                     | Compile-time custom directive registration   |
| `new VanillaBlade(config)` | Public         | Yes                                     | Engine constructor                           |
| `compile()`                | Public         | Yes                                     | Raw source → JS module code                  |
| `importCode()`             | Public         | Yes                                     | JS module code → module namespace            |
| `render()`                 | Public         | Yes                                     | Fresh browser DOM rendering                  |
| `hydrate()`                | Public         | Yes                                     | Existing DOM activation with named-view load |
| `hydrateDom()`             | Public         | Yes                                     | Existing DOM activation without view load    |
| `renderToString()`         | Public         | Yes                                     | Named-view string output                     |
| `hydrateOLD()`             | Legacy         | Only for compatibility                  | Reactive morph loop                          |
| `_setupEnv()`              | Internal       | No, except advanced integration/testing | Installs `data.__env`                        |
| `_executeView()`           | Internal       | No, except advanced integration/testing | Normalizes view execution                    |
| `createProxy()`            | Module-private | No                                      | Not exported                                 |
| `AttributesBag`            | Module-private | No direct import                        | Observable via `$attributes`                 |
| `safeHtml()`               | Module-private | No direct import                        | Observable via slots                         |
| `__rnEscape()`             | Module-private | No direct import                        | Observable via `ctx.escape`                  |
| `__rn_createSlotsBag()`    | Module-private | No direct import                        | Observable via `$slots`                      |

---

# **5. Constructor Contract**

## **5.1 Signature**

```js
new VanillaBlade(config = {})
```

## **5.2 Confirmed constructor behavior**

The constructor:

1. logs engine initialization
2. stores `config` as `this.config`
3. reads server state from `globalThis.__RAW_STATE__`
4. otherwise reads JSON from `#__RAWNODE_STATE__` when `document` exists
5. creates `this.templateCache`
6. uses `config.store` when provided
7. otherwise creates a default store with `cache: createCache()`
8. merges server state into the selected store/cache
9. creates `this.scoper = new StyleScoper()`

All of those steps are visible in the constructor body. 

## **5.3 Constructor options contract**

| Option       | Required? | Confirmed meaning                                  |
| ------------ | --------- | -------------------------------------------------- |
| `store`      | No        | Existing store object with `cache` API             |
| `libPath`    | No        | Forwarded to `Compiler` through `engine.compile()` |
| `components` | No        | Inline component template registry                 |
| `dev`        | No        | Enables visible component error diagnostics        |
| `debug`      | No        | Same practical component diagnostic role as `dev`  |

No other constructor option is read directly by the supplied `Engine.js`.

## **5.4 Store contract**

When a custom store is supplied, it must support:

```js
store.cache.has(key)
store.cache.get(key)
store.cache.set(key, value)
```

The constructor uses `has()` and `set()` while helper functions use `get()` for keys such as `old` and `errors`. 

---

# **6. Compilation Contract**

## **6.1 Raw source compilation**

```js
const jsCode = await engine.compile(templateSource);
```

The input is raw Blade-ish template source.

The method:

1. checks `this.templateCache`
2. tokenizes with `Lexer`
3. parses with `Parser`
4. compiles with `Compiler`
5. passes `this.config.libPath`
6. passes `VanillaBlade._directives`
7. caches generated JS code
8. returns generated JS code

This path is distinct from named-view loading. 

## **6.2 Compiler output contract**

The compiler emits an ESM render function shaped like:

```js
export function render(ctx) {
  return async () => {
    // generated HTML logic
  };
}
```

That output shape is why `_executeView()` calls `viewFn(ctx)` and then calls a returned function when the result is a function.  

## **6.3 Custom directive contract**

```js
VanillaBlade.directive("name", (expr) => {
  return "JavaScript source expression";
});
```

A custom directive callback is a compile-time source emitter.

It is included in `engine.compile()` because `compile()` forwards the static directive map into `Compiler`. Named JIT view loading through `ViewLoader.js` does not receive that map in the current source.  

---

# **7. Dynamic Import Contract**

## **7.1 Signature**

```js
const mod = await engine.importCode(jsCode);
```

## **7.2 Browser behavior**

When `window`, `URL`, and `Blob` exist, the engine:

1. creates a Blob from `jsCode`
2. creates an object URL
3. imports the object URL
4. revokes the object URL in `finally`

## **7.3 Non-window behavior**

When the browser path is unavailable, the engine:

1. base64-encodes the code with `Buffer.from(jsCode)`
2. imports a `data:text/javascript;base64,...` URL

This is an import helper for trusted generated module code, not a sandbox for untrusted code. 

---

# **8. Named View Loading Contract**

`Engine.js` delegates named view resolution to `loadView()`.

## **8.1 String inputs to engine methods**

In these methods, a string is a named view:

```js
await engine.render("pages.home", data);
await engine.hydrate(container, "pages.home", data);
await engine.renderToString("pages.home", data);
```

A string passed to `render()` is **not** raw template source. 

## **8.2 ViewLoader contract**

`ViewLoader.js`:

1. normalizes view names
2. checks a module-level `viewCache`
3. tries AOT imports from `__RAWNODE_VIEW_BASE__`
4. appends build version query from `__RAWNODE_BUILD_ID__` or `$raw.build.id`
5. falls back to JIT fetching `/resources/views/<canonicalName>.<ext>`
6. compiles fetched source with `Lexer → Parser → Compiler`
7. converts ESM output into a callable function with `new Function(...)`
8. caches the resulting view function

This named-view pipeline is independent of `engine.templateCache`. 

## **8.3 Named JIT caveat**

Current named-view JIT compilation uses:

```js
new Compiler(ast)
```

It does not receive:

```js
engine.config.libPath
VanillaBlade._directives
```

That is a confirmed current-source distinction.  

---

# **9. Context Contract**

Every normal render/hydration pathway creates a proxy-backed context.

## **9.1 Proxy rules**

The proxy:

* exposes `$store` from `targetData.__store` when present
* exposes helper names from `targetData.__env`
* unwraps functions with `.set` as signals
* unwraps functions with `._isComputed === true` as computeds
* does **not** call arbitrary functions
* wraps plain objects with `reactive()`
* does not reactive-wrap safe HTML wrappers or attribute bags

These rules are defined in `createProxy()`. 

## **9.2 Practical result**

Inside a compiled or executed view:

```blade
{{ user.name }}
{{ old('email') }}
@include('partials.header')
<x-alert>{{ message }}</x-alert>
```

all resolve against a context that can combine:

* user data
* store access
* unwrapped signals
* reactive objects
* helper methods
* component fields
* slot fields

---

# **10. Runtime Helper Contract**

`_setupEnv(data, viewProxy)` installs `data.__env` if it does not already exist.

## **10.1 Helper lifetime**

The helper bag is installed once per `data` object.

Because `_setupEnv()` returns early when `data.__env` already exists, closure-backed helper state such as stacks, `onceSet`, `onceStack`, and `componentStack` can persist when the same `data` object is reused. 

## **10.2 Helper categories**

| Category         | Helpers                                                                        |
| ---------------- | ------------------------------------------------------------------------------ |
| Paths and forms  | `asset`, `csrfToken`, `csrfField`, `methodField`                               |
| Flash and errors | `old`, `hasError`, `getError`                                                  |
| Output           | `escape`, `json`, `docsCode`                                                   |
| Data shaping     | `isEmpty`, `toEntries`                                                         |
| Stacks           | `push`, `prepend`, `stack`                                                     |
| Includes         | `include`, `includeIf`, `includeWhen`, `includeUnless`, `includeFirst`, `each` |
| Once             | `startOnce`, `endOnce`                                                         |
| Components       | `startComponent`, `startSlot`, `endSlot`, `endComponent`, `renderComponent`    |

These helpers are part of the compiled-template runtime contract because the compiler emits calls into `ctx.__env`.  

---

# **11. Rendering Contract**

## **11.1 Signature**

```js
const container = await engine.render(template, data = {});
```

## **11.2 Accepted `template` values**

| Type       | Meaning                            |
| ---------- | ---------------------------------- |
| `function` | Direct executable view function    |
| `string`   | Named view passed to `loadView()`  |
| other      | Invalid; caught as view load error |

## **11.3 Return value**

`render()` returns a newly created wrapper `<div>`.

On successful render/mount, that wrapper receives:

```html
data-rnr-mounted="true"
```

## **11.4 Normal render flow**

`render()`:

1. resolves `viewFn`
2. injects `data.$store`
3. creates `viewProxy`
4. installs `data.__env`
5. executes the view
6. resolves layout metadata when present
7. creates a `DynamicView` component
8. mounts it into a wrapper container
9. marks the wrapper as mounted
10. returns the wrapper

The mount path uses the component bridge imported from `../component/index.js`.  

## **11.5 Layout behavior**

If the view result is:

```js
{
  layout,
  sections
}
```

then `render()` loads the layout view and executes it with:

```js
layoutCtx.__sections = sections
layoutCtx.__env = data.__env
```

This is the only high-level method in the current source that fully resolves layout views. 

---

# **12. Hydration Contract**

## **12.1 `hydrate()`**

```js
await engine.hydrate(container, viewName, data = {});
```

Confirmed behavior:

1. loads the named view
2. injects `$store`
3. creates `viewProxy`
4. installs `__env`
5. logs hydration start
6. hydrates existing DOM using `RawNodeReactiveLiveDomAdapter` when present
7. otherwise falls back to `compileAll(container, viewProxy)`

Current-source caveat:

* `hydrate()` loads `viewFn` but does not execute it into HTML later inside the method body.
* the fallback branch does not set `data-rnr-mounted="true"` in the current source.



## **12.2 `hydrateDom()`**

```js
const ctx = await engine.hydrateDom(container, data = {});
```

Confirmed behavior:

1. does not load a view
2. injects `$store`
3. creates `viewProxy`
4. installs `__env`
5. hydrates existing DOM through the adapter or `compileAll()`
6. always sets `data-rnr-mounted="true"`
7. returns the proxy context

This is the preferred method when server-rendered HTML already exists and named-view loading is unnecessary. 

## **12.3 `hydrateOLD()`**

```js
await engine.hydrateOLD(container, viewName, data = {});
```

Confirmed behavior:

1. loads the named view
2. creates a proxy
3. creates a reactive effect
4. re-executes the view in that effect
5. parses HTML into a template
6. morphs the container when `morph` exists
7. re-runs `compileAll(container, data)`

This is legacy compatibility behavior. It does not return the effect disposer. 

---

# **13. String Rendering Contract**

## **13.1 Signature**

```js
const html = await engine.renderToString(viewName, data = {});
```

## **13.2 Confirmed behavior**

`renderToString()`:

1. loads a named view with `loadView()`
2. injects `$store`
3. creates `viewProxy`
4. installs `__env`
5. executes the view
6. returns the result

## **13.3 Layout caveat**

If the result is layout metadata, `renderToString()` returns:

```js
"\n" + (result.sections["content"] || "")
```

It does **not** load and execute the layout view. 

---

# **14. Component Contract**

## **14.1 Component entry points**

Components can enter the engine through:

* compiled `<x-*>` tags
* compiled directive-based `@component` / `@slot`
* manual `ctx.renderComponent(...)`

The compiler lowers component tags into runtime calls to `ctx.__env.renderComponent(...)`.  

## **14.2 Component resolution**

`renderComponent()`:

1. normalizes the component name
2. checks inline templates in `config.components`
3. processes inline templates through `this.scoper`
4. compiles inline component HTML through `engine.compile()`
5. imports compiled component module through `engine.importCode()`
6. otherwise tries file-backed views through `loadView()`
7. builds the component context
8. executes the component view through `_executeView()`



## **14.3 Component context**

A component receives:

```js
{
  ...data,
  ...baseCtx,
  ...props,

  attributes,
  $attributes,

  slot,
  $slot,

  slots,
  $slots,

  __env,
  __store,

  // per named slot
  title,
  $title,
  hasTitle,
  $hasTitle
}
```

Named slot fields are generated dynamically based on slot names.

## **14.4 Component error contract**

On component error:

* the engine logs `Component error '<name>':`
* production-like mode returns `""`
* dev/debug/localhost returns escaped diagnostic `<details>` HTML



---

# **15. Output Safety Contract**

## **15.1 Escaped output**

Compiled `{{ ... }}` uses the compiler’s escape helper, which prefers `ctx.__env.escape`.

`Engine.js` installs `escape: __rnEscape`.  

## **15.2 Raw output**

Compiled `{!! ... !!}` appends raw output.

Use only with trusted HTML.

## **15.3 Direct function views**

Direct JavaScript view functions are responsible for escaping:

```js
const view = (ctx) => `<p>${ctx.escape(ctx.userInput)}</p>`;
```

The engine does not parse and escape hand-built JavaScript strings after the fact.

## **15.4 Safe HTML boundaries**

The engine treats the following as trusted:

* internal safe HTML wrappers
* attribute bags
* objects with `toHtml()`
* manual component slot strings after wrapping

These are intentional trust boundaries.

---

# **16. Attribute Contract**

`AttributesBag` is module-private but observable through `$attributes`.

It guarantees:

* safe attribute name filtering
* omission of `null`, `undefined`, and `false`
* boolean `true` as a bare attribute
* escaped attribute values
* special merge behavior for `class`
* special merge behavior for `style`



## **16.1 Recommended use**

```blade
<button{{ $attributes.merge({ type: 'button' }).class('btn') }}>
  {{ $slot }}
</button>
```

## **16.2 Non-guarantee**

`AttributesBag` is not exported from `Engine.js`. Do not import it directly from this module.

---

# **17. Slot Contract**

The slot bag is module-private but observable through `$slots`.

It provides:

```js
$slots.has(name)
$slots.render(name, def)
$slots.any()
$slots.fallthrough(name, def)
$slots.forward(name)
```

Slot outputs are returned as safe HTML wrappers.

Manual slot strings passed to `renderComponent()` are treated as trusted HTML after entering the component runtime. 

---

# **18. Cache Contract**

`Engine.js` uses multiple cache systems.

| Cache           | Owner                  | Key                        |
| --------------- | ---------------------- | -------------------------- |
| `templateCache` | Engine instance        | raw template source string |
| `viewCache`     | `ViewLoader.js` module | canonical view name        |
| `store.cache`   | supplied/default store | application state key      |

## **18.1 Template cache**

The engine creates:

```js
this.templateCache = createCache({
  maxSize: 500,
  persist: { driver: "idb", key: "blade_tpl_v2" },
  ttl: 0
});
```

This is the current call site. As noted earlier, persistence semantics should be verified against the active `createCache()` implementation if persistence behavior is critical. 

## **18.2 View cache**

`ViewLoader.js` defines:

```js
const viewCache = new Map();
```

and stores resolved view functions by canonical name. 

---

# **19. Error Behavior Contract**

| Failure point                                   | Confirmed behavior                                 |
| ----------------------------------------------- | -------------------------------------------------- |
| Constructor malformed `#__RAWNODE_STATE__` JSON | swallowed silently                                 |
| `compile()` lexer/parser/compiler failure       | not caught by `compile()`                          |
| `importCode()` invalid module                   | not caught by `importCode()`                       |
| `render()` invalid type or view-load failure    | logs and returns error `<div>`                     |
| `render()` layout failure                       | logs and returns `Layout error: <layoutName>`      |
| `render()` mount error                          | logs and writes `Render Error: ...` into container |
| `include()` failure                             | logs and returns `""`                              |
| `includeIf()` failure                           | returns `""`                                       |
| `renderComponent()` production failure          | logs and returns `""`                              |
| `renderComponent()` dev/debug/localhost failure | logs and returns escaped diagnostic block          |
| `json()` serialization failure                  | returns `"null"`                                   |
| `hydrate()` adapter missing                     | warns and falls back to `compileAll()`             |



---

# **20. Runtime Environment Contract**

| Method             | Browser DOM required?                             | Notes                                          |
| ------------------ | ------------------------------------------------- | ---------------------------------------------- |
| constructor        | Not strictly, but reads `document` when available | SSR-state script read is guarded               |
| `compile()`        | No direct DOM requirement                         | Uses parser/compiler imports                   |
| `importCode()`     | No direct DOM requirement in fallback branch      | Browser branch uses Blob URL                   |
| `render()`         | Yes                                               | Creates DOM nodes and mounts                   |
| `hydrate()`        | Yes                                               | Uses `window` and DOM container                |
| `hydrateDom()`     | Yes                                               | Uses DOM container and optional global adapter |
| `hydrateOLD()`     | Yes                                               | Creates template nodes and may morph           |
| `renderToString()` | No direct DOM creation                            | Depends on `loadView()` environment            |

This module is isomorphic-aware, but not every entry point is SSR-safe. 

---

# **21. Non-Guarantees**

The current module does **not** guarantee:

* that `render(string)` compiles raw source
* that `renderToString()` resolves full layouts
* that named-view JIT receives engine directives
* that named-view JIT receives `config.libPath`
* that `hydrate()` executes the loaded view into HTML
* that high-level hydration methods return cleanup disposers
* that `hydrateOLD()` returns its effect disposer
* that private helpers are importable
* that manual slot strings are escaped
* that direct JavaScript view functions are auto-escaped
* that component factory objects are accepted in `config.components`
* that `dev: true` enables every debug log in the wider system

These are explicit boundaries of the current implementation.

---

# **22. Canonical Usage Patterns**

## **22.1 Fresh browser render from named view**

```js
const engine = new VanillaBlade();

const mounted = await engine.render("pages.home", {
  user: { name: "Ada" }
});

document.getElementById("app").appendChild(mounted);
```

## **22.2 Raw source compilation**

```js
const code = await engine.compile(`<h1>{{ title }}</h1>`);
const mod = await engine.importCode(code);

const mounted = await engine.render(mod.render, {
  title: "Hello"
});
```

## **22.3 Existing SSR DOM activation**

```js
await engine.hydrateDom(document.getElementById("app"), {
  save() {
    console.log("saved");
  }
});
```

## **22.4 Named-view hydration**

```js
await engine.hydrate(document.getElementById("app"), "pages.home", {
  save() {
    console.log("saved");
  }
});
```

## **22.5 String output**

```js
const html = await engine.renderToString("emails.welcome", {
  user: { name: "Ada" }
});
```

---

# **23. Canonical Anti-Patterns**

## **23.1 Passing raw template source to `render()`**

```js
await engine.render(`<h1>{{ title }}</h1>`, { title: "Hello" });
```

This is wrong because strings are named views.

## **23.2 Using `hydrateDom()` on an empty root**

```js
await engine.hydrateDom(document.getElementById("app"), data);
```

This activates existing DOM. It does not create markup.

## **23.3 Expecting `renderToString()` to output full layout HTML**

```js
const full = await engine.renderToString("pages.home", data);
```

If the view uses a layout, current behavior returns only the content section.

## **23.4 Passing user HTML as manual slot content**

```js
await ctx.renderComponent("card", {}, {}, userHtml);
```

This is unsafe unless `userHtml` is trusted or sanitized.

## **23.5 Depending on private helper imports**

```js
import { AttributesBag } from "./Engine.js";
```

`AttributesBag` is not exported.

---

# **24. Final Contract Checklist**

A project is using `Engine.js` correctly when:

* raw source uses `compile()` and `importCode()`
* named views use `render("view.name")`
* SSR DOM uses `hydrateDom()` or `hydrate()`
* production named views prefer AOT
* custom directives are registered before compilation
* direct JS views escape untrusted content manually
* raw interpolation is reserved for trusted HTML
* manual slot strings are trusted or sanitized
* components use template strings in `config.components`
* form flash state is seeded through store/cache or SSR payload
* layout behavior differences are understood
* hydration cleanup expectations are explicit
* private helpers are not treated as public API

---

# **25. Final Module Specification**

The complete behavior of `Engine.js` can be summarized as this contract:

```text
VanillaBlade(config)
  creates a runtime engine

compile(source)
  transforms trusted template source into JS module code

importCode(code)
  imports generated trusted module code

render(function, data)
  executes a direct view and mounts fresh DOM

render(viewName, data)
  loads a named view, executes it, resolves layout metadata, and mounts fresh DOM

hydrate(container, viewName, data)
  loads a named view, prepares context, and activates existing DOM

hydrateDom(container, data)
  prepares context and activates existing DOM without loading a view

hydrateOLD(container, viewName, data)
  legacy: repeatedly executes view, morphs DOM, and rebinds directives

renderToString(viewName, data)
  loads and executes a named view, returning string output or layout content section

_setupEnv(data, proxy)
  internal: installs the Blade runtime helper bag

_executeView(viewFn, ctx)
  internal: normalizes sync, async, and compiler-thunk execution
```

Everything else in the module exists to support that contract.

---

# **26. Closing Summary**

`resources/assets/js/reactive/core/Engine.js` is the official RawNode Reactive bridge between Blade-like templates and runtime execution.

Its final, source-truth identity is:

```text
A single exported class, VanillaBlade,
that coordinates template compilation,
named view loading,
server-state bootstrapping,
proxy-backed context access,
Blade runtime helpers,
components and slots,
DOM rendering,
SSR hydration,
legacy morph hydration,
and string rendering.
```

The most important final rule is:

> **Keep the pipelines explicit. Compile source. Load named views. Render new DOM. Hydrate existing DOM. Escape untrusted output. Treat raw HTML as trusted.**

That is the contract that makes the engine predictable, safe, and production-ready.

Reply: **“Begin Chapter 19”** to continue.

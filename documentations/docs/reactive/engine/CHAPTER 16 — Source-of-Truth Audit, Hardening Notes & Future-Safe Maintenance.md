# **RawNode Reactive — Engine.js Documentation**

## **CHAPTER 16 — Source-of-Truth Audit, Hardening Notes & Future-Safe Maintenance**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter is for maintainers, framework authors, and senior application developers who need to keep `resources/assets/js/reactive/core/Engine.js` aligned with the rest of the RawNode Reactive stack over time.

The earlier chapters focused on how to **use** the engine. This chapter focuses on how to **maintain it safely**:

* which behaviors are confirmed by source
* where implementation details differ between related modules
* which caveats should be treated as intentional compatibility behavior
* which caveats are candidates for future cleanup
* how to make changes without breaking SSR, hydration, components, or view loading

This chapter does **not** document new public API. It is a source-truth maintenance guide for the current `Engine.js` module and its immediate collaborators. The key files involved are `Engine.js`, `ViewLoader.js`, `Compiler.js`, `compile-all.js`, `liveDomAdapter.js`, `component/index.js`, and `Store.js`.       

---

# **2. Why This Audit Chapter Exists**

`Engine.js` is intentionally central. It touches:

* template compilation
* view loading
* server-state hydration
* store integration
* component rendering
* scoped styles
* slots and attributes
* fresh DOM mounting
* SSR DOM hydration
* legacy morph hydration
* string rendering

That makes the file powerful, but it also means small changes can affect multiple runtime modes at once.

```text
Engine.js change
  ├─ may alter compile() behavior
  ├─ may alter render() behavior
  ├─ may alter SSR hydration
  ├─ may alter component rendering
  ├─ may alter helper behavior
  ├─ may alter security boundaries
  └─ may alter compatibility with ViewLoader / Compiler / Store
```

The purpose of this chapter is to prevent accidental regressions by documenting the current alignment points and mismatch points explicitly.

---

# **3. Source-of-Truth Snapshot**

The following table summarizes the current confirmed responsibilities of each relevant module.

| Module                   | Confirmed responsibility                                                           | Engine relationship                                                           |
| ------------------------ | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `Engine.js`              | Main `VanillaBlade` runtime, helpers, compile/import/render/hydrate/string methods | Primary module being documented                                               |
| `Compiler.js`            | Converts AST into async render module code                                         | Used directly by `engine.compile()` and indirectly by `ViewLoader` JIT        |
| `Lexer.js` / `Parser.js` | Convert template source into tokens and AST                                        | Used by `engine.compile()` and `ViewLoader` JIT                               |
| `ViewLoader.js`          | Normalizes view names, AOT imports, JIT fetch/compile fallback                     | Used by `render()`, `hydrate()`, includes, components, and `renderToString()` |
| `compile-all.js`         | Hydration/directive fallback binder                                                | Used by `hydrate()`, `hydrateDom()`, and `hydrateOLD()`                       |
| `liveDomAdapter.js`      | Preferred DOM activation/morph bridge                                              | Used by `hydrate()` and `hydrateDom()` when globally available                |
| `component/index.js`     | Component bridge and legacy-friendly `mount()`                                     | Used by `render()` to mount `DynamicView`                                     |
| `Store.js`               | Optional shared store with routed app/UI cache                                     | Accepted through `config.store`                                               |

This relationship map is the safest way to approach maintenance: update the module that owns the behavior rather than patching the symptom in another layer.       

---

# **4. Confirmed Alignment Points**

These parts of the stack are well-aligned in the current source.

## **4.1 `Engine.compile()` and `Compiler.compile()` agree on output shape**

`engine.compile(template)` produces JavaScript module code through `Lexer → Parser → Compiler`.

The compiler emits a `render(ctx)` export that returns an async function. `Engine._executeView()` specifically handles that shape by:

1. calling `viewFn(ctx)`
2. awaiting it if needed
3. calling it again if the result is a function
4. returning the final value

This is a strong alignment point. The engine and compiler are intentionally designed to meet at `_executeView()`.  

---

## **4.2 `render()` and component mounting are aligned**

`render()` creates a `DynamicView` component with `createComponent(...)`, then mounts it through `mount(...)`.

The component bridge supports factories with `.mount(...)`, plain component definitions, and last-resort render functions. Since `createComponent(...)` returns a component factory, the engine uses the bridge’s preferred delegation path.  

This means `render()` does not need its own separate DOM mounting engine.

---

## **4.3 Hydration and directive activation are aligned**

Both modern hydration methods prepare a proxy-backed context and install `__env`, then activate existing DOM through:

```js
window.RawNodeReactiveLiveDomAdapter.createLiveDomAdapter().hydrate(...)
```

or fallback to:

```js
compileAll(container, viewProxy)
```

`compileAll()` itself performs advanced directive mounting first, then delegates to the directive registry and legacy `r-on` / `r-bind` fallback behavior.   

This is a strong architectural split:

```text
Engine.js
  owns context + helper setup

liveDomAdapter / compileAll
  own DOM activation
```

---

## **4.4 Store integration is aligned with `Store.js`**

`Engine.js` expects a store with a `cache` object exposing at least:

* `has(key)`
* `get(key)`
* `set(key, value)`

`Store.js` exposes a routed cache object that supports these methods while routing UI-only keys such as `errors` and `old` away from persistent/broadcast app cache. That makes `Store.js` a natural production store for `Engine.js`, especially for SSR form flash data.  

---

# **5. Confirmed Mismatch Points**

The following are real current-source mismatches or asymmetries. They are not necessarily bugs, but maintainers should know them.

---

## **5.1 `Engine.compile()` forwards compiler options; `ViewLoader` JIT does not**

`engine.compile(...)` passes:

```js
{
  libPath: this.config.libPath,
  directives: VanillaBlade._directives
}
```

into `Compiler`.

`ViewLoader.js` JIT creates:

```js
new Compiler(ast)
```

with no forwarded `libPath` and no custom directive map.  

### **Impact**

| Path                                          | Gets `config.libPath`?            | Gets `VanillaBlade.directive()` registry? |
| --------------------------------------------- | --------------------------------- | ----------------------------------------- |
| `engine.compile(source)`                      | Yes                               | Yes                                       |
| inline components through `config.components` | Yes                               | Yes                                       |
| named-view JIT via `ViewLoader`               | No                                | No                                        |
| named AOT views                               | Depends on build-time compilation |                                           |

### **Maintenance recommendation**

If consistency is desired in the future, introduce an explicit loader/compiler configuration bridge rather than silently reaching into `Engine.js` from `ViewLoader.js`.

A future-safe shape could be:

```js
configureViewLoader({
  compilerOptions: {
    libPath,
    directives
  }
});
```

That is a suggested maintenance direction, not a current API.

---

## **5.2 `render()` resolves layouts; `renderToString()` does not**

When a view returns `{ layout, sections }`, `render()` loads and executes the layout view.

`renderToString()` currently returns only:

```js
"\n" + (result.sections["content"] || "")
```



### **Impact**

Browser rendering and string rendering are intentionally or accidentally asymmetric.

| Method             | Layout behavior        |
| ------------------ | ---------------------- |
| `render()`         | full layout resolution |
| `renderToString()` | content section only   |

### **Maintenance recommendation**

Keep this behavior documented until changed. If full string layout resolution is added, it should be treated as a behavior change and tested against existing SSR consumers.

A future-safe addition would be an option, not a silent replacement:

```js
await engine.renderToString("pages.home", data, {
  resolveLayout: true
});
```

That option does not exist today.

---

## **5.3 `hydrate()` loads a view but does not execute it into HTML**

`hydrate(container, template, data)` loads:

```js
const viewFn = await loadView(template);
```

but does not later pass `viewFn` into `_executeView()` inside the method body. Hydration is performed against existing DOM using the proxy and adapter/fallback binding. 

### **Impact**

This can surprise users expecting `hydrate()` to compare SSR HTML against freshly rendered client HTML.

### **Maintenance recommendation**

Do not silently change this behavior without introducing a separate mode.

Possible future naming split:

| Future intent                            | Possible API              |
| ---------------------------------------- | ------------------------- |
| Activate existing DOM only               | `hydrateDom()`            |
| Load view name and activate existing DOM | current `hydrate()`       |
| Render, diff, and hydrate/morph          | separate method or option |

The current behavior is valid and useful, but it should remain explicitly documented.

---

## **5.4 `hydrate()` fallback does not mark mounted**

In the Live DOM adapter branch, `hydrate()` sets:

```js
container.setAttribute("data-rnr-mounted", "true");
```

In the fallback `compileAll()` branch, it does not set that marker in the current source. 

### **Impact**

Code that checks `data-rnr-mounted` can behave differently depending on whether the Live DOM adapter exists.

### **Maintenance recommendation**

This is a good candidate for a low-risk consistency patch:

```js
compileAll(container, viewProxy);
container.setAttribute("data-rnr-mounted", "true");
```

If applied, test both adapter-present and adapter-missing environments.

---

## **5.5 `hydrateOLD()` uses raw `data` for `compileAll()`**

Modern fallback paths use:

```js
compileAll(container, viewProxy)
```

The legacy morph path uses:

```js
compileAll(container, data)
```

after morphing. 

### **Impact**

Legacy bindings may receive the raw data object rather than the proxy-backed view context.

### **Maintenance recommendation**

Because the method is already legacy, avoid patching it unless a real compatibility issue is found. If patched, test older views that rely on raw `data` identity.

---

## **5.6 Template cache persistence configuration may not match cache factory contract**

`Engine.js` creates `templateCache` with:

```js
persist: { driver: "idb", key: "blade_tpl_v2" }
```

Earlier chapters noted that this may not align perfectly with the visible `createCache()` option shape where persistence is commonly represented through boolean `persist` plus separate persistence keys. 

### **Impact**

The intent to persist compiled template code is clear, but the exact effective persistence driver/key should be verified against the actual `createCache()` implementation used at runtime.

### **Maintenance recommendation**

Audit the active `createCache()` import path and normalize the options if needed:

```js
createCache({
  maxSize: 500,
  persist: true,
  persistKey: "blade_tpl_v2",
  ttl: 0
});
```

Only make this change after confirming the real cache factory contract in the target build.

---

# **6. Risk Register**

This section classifies risks by severity and likelihood for production applications.

| Risk                                                                | Severity | Likelihood            | Mitigation                                         |
| ------------------------------------------------------------------- | -------- | --------------------- | -------------------------------------------------- |
| Raw template source compiled from untrusted input                   | Critical | Low if app-controlled | Treat `compile()` / JIT as trusted-template-only   |
| Direct JS views interpolate user data without escaping              | High     | Medium                | Require `ctx.escape(...)` in direct view functions |
| Manual component slots receive user HTML                            | High     | Medium                | Escape/sanitize before passing manual slot strings |
| Named JIT view lacks custom directives                              | Medium   | Medium                | Use AOT or explicit `engine.compile()`             |
| `renderToString()` layout asymmetry surprises SSR users             | Medium   | Medium                | Document and test string-render expectations       |
| `hydrate()` fallback marker mismatch                                | Low      | Medium                | Patch or avoid relying on marker in fallback path  |
| Reused `data.__env` leaks stack/once state between isolated renders | Medium   | Medium                | Use fresh data objects per isolated render         |
| `hydrateOLD()` effect has no returned disposer                      | Medium   | Low for new apps      | Prefer modern hydration paths                      |
| Custom store missing required cache methods                         | High     | Low                   | Validate `store.cache` shape at construction       |

---

# **7. Maintenance Invariants**

When modifying `Engine.js`, preserve these invariants unless intentionally releasing a breaking change.

## **7.1 `render()` string input means named view**

Do not change:

```js
await engine.render("pages.home", data);
```

into raw template compilation behavior.

That would break the primary app view-loading model. Raw source belongs to:

```js
compile() → importCode() → render(mod.render)
```

---

## **7.2 `_executeView()` must support compiler output**

The compiler returns a function that returns an async function. `_executeView()` must continue to support that shape.

```text
viewFn(ctx)
  → Promise?
  → function?
  → final result
```

Breaking this would break compiled templates.

---

## **7.3 `__env` helpers must remain available through the proxy**

The proxy currently exposes helper names from `targetData.__env` before ordinary data values. That is what allows view expressions to use helpers such as:

```blade
{{ asset('app.css') }}
{{ old('email') }}
@include('partials.header')
```

Changing lookup order can alter template behavior. 

---

## **7.4 Safe HTML and attribute bags must not be reactive-wrapped**

`createProxy()` intentionally avoids wrapping safe HTML wrappers and attribute bags with `reactive(...)`.

Preserve this behavior to avoid breaking:

```blade
{{ $slot }}
{{ $attributes }}
```

and named slot rendering.

---

## **7.5 Component context fields are reserved**

Component runtime fields must remain stable:

* `attributes`
* `$attributes`
* `slot`
* `$slot`
* `slots`
* `$slots`
* named slot aliases
* `hasX` / `$hasX`
* `__env`
* `__store`

These are part of the Blade-like component contract. 

---

# **8. Safe Refactoring Strategy**

When refactoring `Engine.js`, use this staged approach.

## **8.1 Stage 1 — Add tests around current behavior**

Before changing implementation, lock down behavior:

```js
// render() string is named view
await engine.render("pages.home", data);

// compile() source emits importable module
const code = await engine.compile("<h1>{{ title }}</h1>");
const mod = await engine.importCode(code);

// hydration activates existing DOM
await engine.hydrateDom(root, ctx);

// renderToString layout caveat
const html = await engine.renderToString("layouted.view", data);
```

## **8.2 Stage 2 — Refactor internals without changing public behavior**

Safe candidates:

* extracting helper creation into a separate internal factory
* extracting component name normalization
* extracting SSR state parsing
* extracting store seeding
* extracting mounted marker handling

## **8.3 Stage 3 — Add new explicit options for changed behavior**

Avoid silent behavior changes. Prefer opt-in flags.

Examples of future opt-in changes:

```js
await engine.renderToString("pages.home", data, {
  resolveLayout: true
});
```

```js
await engine.hydrate(container, "pages.home", data, {
  executeView: false
});
```

These options do not exist today. They are examples of safer future evolution.

---

# **9. Recommended Regression Test Matrix**

Use this matrix after any change to `Engine.js`.

| Area        | Test                                                                    |
| ----------- | ----------------------------------------------------------------------- |
| Constructor | Reads `__RAW_STATE__`                                                   |
| Constructor | Reads `#__RAWNODE_STATE__` with `{ ctx }` wrapper                       |
| Constructor | Reads `#__RAWNODE_STATE__` direct object                                |
| Constructor | Merges server state into custom store without overwriting existing keys |
| Compile     | Compiles basic interpolation                                            |
| Compile     | Uses custom directive registered before compile                         |
| Compile     | Uses `config.libPath`                                                   |
| Import      | Imports compiled module in browser Blob path                            |
| Render      | Direct function view renders                                            |
| Render      | Named view loads through `loadView()`                                   |
| Render      | Invalid template type returns error container                           |
| Render      | Layouted view resolves layout                                           |
| Render      | Returned wrapper has `data-rnr-mounted="true"`                          |
| Hydrate     | Adapter branch hydrates and marks mounted                               |
| Hydrate     | Fallback branch binds directives                                        |
| HydrateDom  | Does not load view                                                      |
| HydrateDom  | Returns proxy                                                           |
| HydrateOLD  | Executes legacy morph loop without crashing                             |
| String      | Basic `renderToString()` returns HTML string                            |
| String      | Layouted `renderToString()` returns content section                     |
| Component   | Inline component renders                                                |
| Component   | File-backed component fallback works                                    |
| Component   | Named slots expose `$title` and `$hasTitle`                             |
| Component   | `$attributes.class()` merges classes                                    |
| Include     | `include()` loads child view                                            |
| Include     | `each()` renders one partial per item                                   |
| Safety      | `{{ ... }}` escapes                                                     |
| Safety      | `{!! ... !!}` remains raw                                               |
| Safety      | `docsCode()` escapes code content                                       |

---

# **10. Recommended Manual QA Script**

A small smoke test can catch many regressions.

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
  @once('demo')
    @push('scripts')
      <script src="{{ asset('demo.js') }}"></script>
    @endpush
  @endonce

  <x-alert class="success">
    <x-slot name="title">@upper(title)</x-slot>
    Hello {{ user.name }}
  </x-alert>
`;

const code = await engine.compile(source);
const mod = await engine.importCode(code);

const mounted = await engine.render(mod.render, {
  title: "saved",
  user: { name: "Ada" }
});

document.body.appendChild(mounted);

console.log("mounted:", mounted.getAttribute("data-rnr-mounted"));
```

This single script tests:

* custom directives
* compilation
* dynamic import
* inline components
* attributes
* named slots
* default slot
* escaping
* `@once`
* `@push`
* mounted marker

---

# **11. Suggested Internal Extraction Points**

These are maintainability improvements that do not require changing public API if done carefully.

## **11.1 SSR state parser**

Current behavior is embedded in the constructor. It could be extracted internally:

```js
function readServerState() {
  // same behavior as constructor today
}
```

Benefits:

* easier unit testing
* clearer constructor
* safer JSON parsing changes

---

## **11.2 Store seeding**

Current behavior is also embedded in the constructor. It could become:

```js
function seedStoreFromServerState(store, serverState, { overwrite = false } = {}) {
  // current custom-store behavior: overwrite false
}
```

Benefits:

* explicit merge policy
* easier future options
* less constructor complexity

---

## **11.3 Component name normalization**

`renderComponent()` currently defines local helpers for dot/slash normalization and prefix stripping.

An internal extraction could make component lookup easier to test:

```js
function normalizeComponentLookup(name) {
  return {
    rawName,
    fallbackViewName,
    componentBare,
    componentViewName,
    candidates
  };
}
```

Benefits:

* fewer bugs in component resolution
* easier compatibility tests for `<x-chat.user-chat />`
* easier directive-based `@component('some.view')` behavior validation

---

## **11.4 Runtime helper bag factory**

`_setupEnv()` is large because it creates the full helper bag.

A careful extraction could look like:

```js
function createBladeEnv(engine, data) {
  return {
    asset,
    old,
    include,
    renderComponent,
    // ...
  };
}
```

Benefits:

* easier helper-specific tests
* smaller engine class
* clearer lifetime of `stacks`, `onceSet`, and `componentStack`

> **Warning**
>
> If this extraction is done, preserve the current `data.__env` lifetime behavior unless intentionally changing it.

---

# **12. Compatibility Preservation Rules**

When evolving the engine, preserve these user-facing expectations.

## **12.1 Existing apps expect named view strings**

```js
await engine.render("pages.home", data);
```

This must remain the standard named-view render path.

## **12.2 Existing compiled templates expect `ctx.__env`**

The compiler prefers `ctx.__env.escape` and emits calls into `ctx.__env` for Blade-style helpers. Do not remove or rename helper fields without compiler updates.  

## **12.3 Existing components expect Blade aliases**

Components expect:

```blade
{{ $slot }}
{{ $attributes }}
{{ $slots.render('footer') }}
{{ $title }}
@if($hasTitle)
```

Keep these aliases stable.

## **12.4 Existing SSR pages expect activation without replacement**

`hydrateDom()` exists specifically for existing DOM rendered by server/PHP/RawPress-style output. It should remain an activation path, not become a render-and-replace path.

## **12.5 Existing production behavior hides component stack traces**

Production component failures currently return `""` after logging. Do not expose diagnostics by default.

---

# **13. Future Hardening Opportunities**

These are not current APIs. They are recommended directions for future versions.

## **13.1 Explicit render string mode**

Today, `render(string)` means named view. Keep that behavior.

If raw string rendering is desired later, use an explicit method:

```js
await engine.renderSource("<h1>{{ title }}</h1>", data);
```

or:

```js
await engine.renderCompiledSource(source, data);
```

This avoids breaking existing named-view applications.

---

## **13.2 Configurable hydration scheduler**

Today, `hydrate()` and `hydrateDom()` pass `{ schedule: "microtask" }`.

A future-safe option could be:

```js
await engine.hydrateDom(root, data, {
  schedule: "raf"
});
```

or constructor-level:

```js
new VanillaBlade({
  hydration: {
    schedule: "idle"
  }
});
```

No such option exists today.

---

## **13.3 Layout-resolved string rendering**

A future option could make string rendering mirror `render()`:

```js
await engine.renderToString("pages.home", data, {
  resolveLayout: true
});
```

This should be opt-in to avoid breaking current consumers that rely on content-section-only output.

---

## **13.4 Shared compiler configuration for `ViewLoader`**

A future loader configuration could align JIT named views with engine compilation:

```js
configureViewLoader({
  compilerOptions: {
    libPath: "/resources/assets/js/reactive/libs",
    directives: VanillaBlade._directives
  }
});
```

This would remove the current mismatch without coupling `ViewLoader` directly to a particular engine instance.

---

## **13.5 Explicit hydration cleanup handles**

Current high-level hydration methods do not return cleanup disposers.

A future shape could be:

```js
const handle = await engine.hydrateDom(root, data, {
  returnHandle: true
});

handle.unmount();
```

This would make high-level hydration more useful in SPA shells that repeatedly swap roots.

---

# **14. Change Impact Checklist**

Before merging any change to `Engine.js`, ask:

* Does it change what `render(string)` means?
* Does it change `compile()` output compatibility?
* Does it change `_executeView()` normalization?
* Does it change helper lookup through `createProxy()`?
* Does it change safe HTML or attribute bag behavior?
* Does it change component context shape?
* Does it change SSR state merge semantics?
* Does it change named-view loading indirectly?
* Does it change hydration from activation to replacement?
* Does it change production error visibility?
* Does it change cleanup/lifecycle expectations?

If the answer to any item is “yes,” treat the change as semver-significant for applications using `Engine.js`.

---

# **15. Maintainer Decision Table**

| Desired change                        | Safest place to implement                                     |
| ------------------------------------- | ------------------------------------------------------------- |
| Add new Blade syntax                  | `Compiler.js` and possibly `Lexer.js` / `Parser.js`           |
| Add new runtime helper                | `_setupEnv()` in `Engine.js`                                  |
| Change view-name behavior             | `ViewLoader.js`                                               |
| Change named AOT/JIT strategy         | `ViewLoader.js`                                               |
| Change inline component behavior      | `renderComponent()` in `Engine.js`                            |
| Change DOM activation behavior        | `liveDomAdapter.js` or `compile-all.js`                       |
| Change fresh render mounting behavior | component bridge / `render()`                                 |
| Change store persistence              | `Store.js` / cache layer                                      |
| Change SSR state payload              | constructor state parser in `Engine.js`                       |
| Change directive binding              | `directives.js`, `directives-on-bind.js`, or `compile-all.js` |

This table keeps responsibilities clean and reduces accidental cross-module coupling.

---

# **16. Final Maintenance Summary**

`Engine.js` is healthiest when its role remains clear:

```text
Engine.js
  owns orchestration, context, helpers, components, and entry methods

Compiler.js
  owns template syntax → executable render code

ViewLoader.js
  owns named view resolution

component/*
  owns mountable component runtime

liveDomAdapter / compileAll
  own DOM activation and directive binding

Store.js
  owns app/UI state routing
```

The safest long-term strategy is:

1. preserve current entry-point meanings,
2. avoid hidden behavior changes,
3. introduce new behavior through explicit options or new methods,
4. keep SSR activation separate from fresh rendering,
5. keep trusted HTML boundaries explicit,
6. test every render mode after changes,
7. and document any intentional asymmetry instead of letting users discover it by accident.

The most important maintainer rule is:

> **Do not make `Engine.js` smarter by making it ambiguous. Keep every pipeline explicit: compile source, load views, render new DOM, hydrate existing DOM, and stringify output.**

Reply: **“Begin Chapter 17”** to continue.

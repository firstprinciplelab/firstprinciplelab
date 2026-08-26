# **RawNode Reactive — Engine.js Documentation**

## **CHAPTER 17 — Master Index, Cross-Reference Map & Documentation Navigation**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter is the navigation layer for the full `resources/assets/js/reactive/core/Engine.js` documentation set.

By this point, the documentation has covered the engine from every major angle:

* philosophy
* mental model
* quick starts
* API reference
* configuration
* compilation
* view loading
* components
* slots
* hydration
* SSR behavior
* recipes
* performance
* debugging
* security
* compatibility
* maintenance
* production readiness
* integration and migration

This chapter gives you a consolidated index so you can quickly find the right section, method, helper, caveat, or pattern without rereading the entire documentation from the beginning.

`Engine.js` exports `VanillaBlade`, and the entire documented runtime revolves around that class: constructor state bootstrapping, `compile()`, `importCode()`, `render()`, `hydrate()`, `hydrateDom()`, `hydrateOLD()`, `renderToString()`, `_setupEnv()`, `_executeView()`, and the Blade-ish helpers installed under `data.__env`. 

---

# **2. Chapter Map**

| Chapter    | Title                                                             | Best used when you need to...                                                                  |
| ---------- | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Chapter 1  | Introduction & Core Philosophy                                    | Understand what `Engine.js` is and why it exists                                               |
| Chapter 2  | Mental Model & Internal Execution Flow                            | Understand the lifecycle from input to output                                                  |
| Chapter 3  | Quick Start & First Render/Hydration Examples                     | Start rendering, compiling, hydrating, and string-rendering quickly                            |
| Chapter 4  | Public API Reference                                              | Look up signatures, parameters, return values, side effects, and runtime requirements          |
| Chapter 5  | Configuration & Options Deep Dive                                 | Understand `store`, `libPath`, `components`, `dev`, and `debug`                                |
| Chapter 6  | Rendering Pipeline, View Loading & Template Compilation           | Understand `Lexer → Parser → Compiler`, AOT/JIT, and `_executeView()`                          |
| Chapter 7  | Components, Slots, Attributes & Blade Runtime Helpers             | Build and debug Blade-like components                                                          |
| Chapter 8  | Hydration, SSR & Isomorphic Behavior                              | Choose between `render()`, `hydrate()`, `hydrateDom()`, `hydrateOLD()`, and `renderToString()` |
| Chapter 9  | Recipes & Real-World Patterns                                     | Copy production-style examples                                                                 |
| Chapter 10 | Performance Characteristics & Optimizations                       | Choose the cheapest correct pipeline                                                           |
| Chapter 11 | Debugging & Troubleshooting                                       | Diagnose view loading, components, hydration, directives, layouts, and helpers                 |
| Chapter 12 | Security, Compatibility, FAQ & Reference Appendix                 | Review safety boundaries and compatibility requirements                                        |
| Chapter 13 | Production Readiness Checklist & Implementation Audit             | Audit an application before release                                                            |
| Chapter 14 | Extension, Integration & Migration Guide                          | Extend the engine safely and migrate older usage                                               |
| Chapter 15 | Consolidated Cheatsheets, Decision Tables & Copy/Paste Blueprints | Use quick reference tables and boot snippets                                                   |
| Chapter 16 | Source-of-Truth Audit, Hardening Notes & Future-Safe Maintenance  | Maintain or evolve `Engine.js` without regressions                                             |
| Chapter 17 | Master Index, Cross-Reference Map & Documentation Navigation      | Locate everything quickly                                                                      |

---

# **3. Public API Index**

This is the compact public surface map for the module.

| API                                             | Kind                   | Primary chapter       | Notes                                                                        |
| ----------------------------------------------- | ---------------------- | --------------------- | ---------------------------------------------------------------------------- |
| `VanillaBlade`                                  | class export           | Chapter 4             | Main engine class                                                            |
| `VanillaBlade.directive(name, callback)`        | static method          | Chapter 4, Chapter 14 | Registers compile-time custom directives                                     |
| `new VanillaBlade(config?)`                     | constructor            | Chapter 4, Chapter 5  | Creates engine instance, reads server state, initializes caches/store/scoper |
| `engine.compile(template)`                      | instance method        | Chapter 4, Chapter 6  | Compiles raw template source into JS module code                             |
| `engine.importCode(jsCode)`                     | instance method        | Chapter 4, Chapter 8  | Dynamically imports generated module code                                    |
| `engine.render(template, data?)`                | instance method        | Chapter 4, Chapter 8  | Fresh DOM render/mount path                                                  |
| `engine.hydrate(container, template, data?)`    | instance method        | Chapter 4, Chapter 8  | Existing DOM activation with named-view load                                 |
| `engine.hydrateDom(container, data?)`           | instance method        | Chapter 4, Chapter 8  | Existing DOM activation without view load                                    |
| `engine.hydrateOLD(container, template, data?)` | legacy instance method | Chapter 4, Chapter 8  | Legacy reactive morph loop                                                   |
| `engine.renderToString(template, data?)`        | instance method        | Chapter 4, Chapter 8  | Named-view string execution with layout caveat                               |
| `engine._setupEnv(data, viewProxy)`             | internal method        | Chapter 4, Chapter 7  | Installs Blade runtime helper bag                                            |
| `engine._executeView(viewFn, ctx)`              | internal method        | Chapter 4, Chapter 6  | Normalizes sync/async/thunk view execution                                   |

`Engine.js` exports the `VanillaBlade` class directly; private helpers such as `safeHtml`, `AttributesBag`, `createProxy`, and slot-bag creation are not exported public APIs even though their behavior is visible through the runtime. 

---

# **4. Constructor Config Index**

Only these constructor options are read directly by `Engine.js`.

| Option       | Chapter                          | Purpose                                            |
| ------------ | -------------------------------- | -------------------------------------------------- |
| `store`      | Chapter 5, Chapter 14            | Provide a shared store/cache object                |
| `libPath`    | Chapter 5, Chapter 6             | Forwarded to `Compiler` through `engine.compile()` |
| `components` | Chapter 5, Chapter 7, Chapter 14 | Inline component template registry                 |
| `dev`        | Chapter 5, Chapter 11            | Enables visible component error diagnostics        |
| `debug`      | Chapter 5, Chapter 11            | Same practical component-error effect as `dev`     |

## **Important config reminders**

* `config.libPath` affects `engine.compile(...)`.
* `config.libPath` does **not** flow into the current `ViewLoader` JIT path.
* `config.components` values are template source strings.
* `config.dev` and `config.debug` affect component error output, not every debug system.
* ViewLoader debug logging is controlled separately by `$raw.dev.enabled`.

`Engine.compile()` passes `libPath` and `VanillaBlade._directives` into `Compiler`; `ViewLoader.js` JIT creates `new Compiler(ast)` without those engine-provided options.  

---

# **5. Runtime Global Index**

These are not constructor options, but they affect the engine ecosystem.

| Global / payload                       | Used by                      | Chapter               | Purpose                                 |
| -------------------------------------- | ---------------------------- | --------------------- | --------------------------------------- |
| `globalThis.__RAW_STATE__`             | constructor                  | Chapter 5, Chapter 8  | Legacy SSR state payload                |
| `#__RAWNODE_STATE__`                   | constructor                  | Chapter 5, Chapter 8  | Preferred SSR/CSR JSON payload          |
| `globalThis.__RAWNODE_VIEW_AOT__`      | `ViewLoader.js`              | Chapter 5, Chapter 8  | Enables/disables AOT named view loading |
| `globalThis.__RAWNODE_VIEW_BASE__`     | `ViewLoader.js`              | Chapter 5, Chapter 8  | Base path for precompiled view modules  |
| `globalThis.__RAWNODE_BUILD_ID__`      | `ViewLoader.js`              | Chapter 5, Chapter 8  | Cache-busting query value               |
| `globalThis.$raw.build.id`             | `ViewLoader.js`              | Chapter 5, Chapter 8  | Fallback build id                       |
| `globalThis.$raw.dev.enabled`          | `ViewLoader.js`              | Chapter 5, Chapter 11 | Enables JIT compile logging             |
| `window.rawnodelivedom`                | module-level morph reference | Chapter 8             | Legacy morph support for `hydrateOLD()` |
| `window.RawNodeReactiveLiveDomAdapter` | hydration methods            | Chapter 8             | Preferred Live DOM hydration adapter    |

The constructor reads SSR state directly, while named-view behavior is delegated to `ViewLoader.js`, which normalizes names, caches view functions, tries AOT modules, and falls back to JIT compilation.  

---

# **6. Helper Index (`data.__env`)**

`_setupEnv()` installs a large helper bag on `data.__env`. The proxy exposes these helpers as top-level context properties when present. 

## **6.1 General helpers**

| Helper                | Main chapter          | Purpose                                      |
| --------------------- | --------------------- | -------------------------------------------- |
| `asset(path)`         | Chapter 7, Chapter 11 | Normalize relative asset paths               |
| `old(key, fallback)`  | Chapter 7, Chapter 12 | Read old input from store cache              |
| `hasError(field)`     | Chapter 7, Chapter 12 | Check validation error presence              |
| `getError(field)`     | Chapter 7, Chapter 12 | Read first/scalar validation error           |
| `escape(value)`       | Chapter 7, Chapter 12 | HTML escaping helper                         |
| `json(value)`         | Chapter 7, Chapter 12 | HTML-safe JSON serialization                 |
| `isEmpty(value)`      | Chapter 7             | Laravel-like emptiness check                 |
| `toEntries(value)`    | Chapter 7             | Normalize arrays/maps/sets/objects/iterables |
| `csrfToken()`         | Chapter 7, Chapter 12 | Read CSRF token from data                    |
| `csrfField()`         | Chapter 7, Chapter 12 | Emit hidden CSRF field                       |
| `methodField(method)` | Chapter 7, Chapter 12 | Emit hidden `_method` field                  |

## **6.2 Stack and include helpers**

| Helper                                                     | Main chapter         | Purpose                     |
| ---------------------------------------------------------- | -------------------- | --------------------------- |
| `push(name, content)`                                      | Chapter 7, Chapter 9 | Append to named stack       |
| `prepend(name, content)`                                   | Chapter 7, Chapter 9 | Prepend to named stack      |
| `stack(name, def)`                                         | Chapter 7, Chapter 9 | Render named stack          |
| `include(viewName, extraData, baseCtx)`                    | Chapter 7, Chapter 9 | Load and execute child view |
| `includeIf(...)`                                           | Chapter 7, Chapter 9 | Fail-soft include           |
| `includeWhen(cond, ...)`                                   | Chapter 7, Chapter 9 | Conditional include         |
| `includeUnless(cond, ...)`                                 | Chapter 7, Chapter 9 | Inverse conditional include |
| `includeFirst(views, ...)`                                 | Chapter 7, Chapter 9 | Ordered include fallback    |
| `each(viewName, items, as, emptyView, extraData, baseCtx)` | Chapter 7, Chapter 9 | Render a view per item      |

## **6.3 Once and component helpers**

| Helper                      | Main chapter         | Purpose                                 |
| --------------------------- | -------------------- | --------------------------------------- |
| `startOnce(key, startLen)`  | Chapter 7, Chapter 9 | Begin `@once` capture                   |
| `endOnce(buffer)`           | Chapter 7, Chapter 9 | Deduplicate `@once` output              |
| `startComponent(...)`       | Chapter 7            | Begin directive-based component capture |
| `startSlot(name, startLen)` | Chapter 7            | Begin slot capture                      |
| `endSlot(buffer)`           | Chapter 7            | Capture named slot content              |
| `endComponent(buffer)`      | Chapter 7            | Render captured directive component     |
| `renderComponent(...)`      | Chapter 7, Chapter 9 | Resolve and render component            |
| `docsCode(...args)`         | Chapter 7, Chapter 9 | Render escaped docs code block          |

---

# **7. Component Runtime Index**

Components are covered most deeply in Chapter 7, with production and integration patterns in Chapters 13–15.

| Concept                  | Where to read         | Key rule                                                      |
| ------------------------ | --------------------- | ------------------------------------------------------------- |
| `<x-*>` tag components   | Chapter 6, Chapter 7  | Compiler lowers tags into `ctx.__env.renderComponent(...)`    |
| `@component` directive   | Chapter 7, Chapter 9  | Uses internal component stack, then calls `renderComponent()` |
| `@slot` directive        | Chapter 7, Chapter 9  | Captures named slot HTML                                      |
| `$attributes`            | Chapter 7             | `AttributesBag` built from props                              |
| `$slot`                  | Chapter 7             | Default slot safe HTML                                        |
| `$slots`                 | Chapter 7             | Slot helper bag                                               |
| `$title`, `title`        | Chapter 7             | Named slot aliases                                            |
| `$hasTitle`, `hasTitle`  | Chapter 7             | Named slot presence booleans                                  |
| Inline components        | Chapter 5, Chapter 7  | `config.components` template source                           |
| File-backed components   | Chapter 7, Chapter 8  | Loaded through `loadView()` candidates                        |
| Component error behavior | Chapter 7, Chapter 11 | Blank in production, diagnostic HTML in dev/debug/localhost   |

`renderComponent()` normalizes names, checks inline templates by multiple key forms, falls back to file-backed `loadView()` candidates, builds attributes and slots, exposes named slot aliases, proxies the component context, and executes the component view. 

---

# **8. View Loading Index**

Named view behavior is owned by `ViewLoader.js`.

| Topic                       | Where to read         | Key rule                                                  |
| --------------------------- | --------------------- | --------------------------------------------------------- |
| View name normalization     | Chapter 6, Chapter 8  | Dot notation becomes slash paths                          |
| Path safety                 | Chapter 6, Chapter 12 | Conservative allow-list prevents unsafe names             |
| `viewCache`                 | Chapter 6, Chapter 10 | Caches by canonical view name                             |
| AOT view loading            | Chapter 6, Chapter 8  | Tries `.js` then `.mjs` from `__RAWNODE_VIEW_BASE__`      |
| JIT fallback                | Chapter 6, Chapter 8  | Fetches templates, compiles in browser                    |
| JIT compile logging         | Chapter 5, Chapter 11 | Controlled by `$raw.dev.enabled`                          |
| JIT custom directive caveat | Chapter 6, Chapter 14 | Current JIT path does not receive engine directive map    |
| JIT `libPath` caveat        | Chapter 5, Chapter 6  | Current JIT path does not receive `engine.config.libPath` |

`normalizeViewName()` strips known extensions, converts dots to slashes, resolves `.` and `..`, and rejects invalid characters before loading. 

---

# **9. Compilation Index**

| Topic                 | Where to read         | Key rule                                                                                        |
| --------------------- | --------------------- | ----------------------------------------------------------------------------------------------- |
| `Lexer`               | Chapter 6             | Tokenizes text, interpolation, directives, and component tags                                   |
| `Parser`              | Chapter 6             | Builds `ROOT`, `TEXT`, `INTERPOLATION`, `RAW_INTERPOLATION`, `COMPONENT`, and `DIRECTIVE` nodes |
| `Compiler`            | Chapter 6             | Emits ESM `render(ctx)` returning an async thunk                                                |
| Custom directives     | Chapter 4, Chapter 14 | Compile-time JavaScript source emitters                                                         |
| Escaped interpolation | Chapter 6, Chapter 12 | `{{ ... }}` goes through escape helper                                                          |
| Raw interpolation     | Chapter 6, Chapter 12 | `{!! ... !!}` appends raw output                                                                |
| Layout metadata       | Chapter 6, Chapter 8  | Compiler returns `{ layout, sections }` when layout is set                                      |
| Component lowering    | Chapter 6, Chapter 7  | Component tags lower to `ctx.__env.renderComponent(...)`                                        |

The compiler’s output shape is the reason `_executeView()` calls the view, awaits promises, and then invokes a returned function when necessary.  

---

# **10. Hydration Index**

| Method / concept                        | Where to read          | Key rule                                                          |
| --------------------------------------- | ---------------------- | ----------------------------------------------------------------- |
| `hydrateDom(container, data)`           | Chapter 8, Chapter 9   | Activate existing DOM without loading a view                      |
| `hydrate(container, template, data)`    | Chapter 8, Chapter 9   | Load named view, then activate existing DOM                       |
| `hydrateOLD(container, template, data)` | Chapter 8, Chapter 10  | Legacy reactive render + morph + rebind loop                      |
| Live DOM adapter                        | Chapter 8, Chapter 14  | Preferred adapter path when global exists                         |
| `compileAll()` fallback                 | Chapter 8, Chapter 11  | Manual directive-binding fallback                                 |
| Mounted marker                          | Chapter 8, Chapter 11  | `hydrateDom()` always sets it; `hydrate()` only in adapter branch |
| Hydration schedule                      | Chapter 5, Chapter 10  | Engine passes `{ schedule: "microtask" }`                         |
| Explicit cleanup                        | Chapter 11, Chapter 13 | Use lower-level `compileAll()` directly when cleanup is required  |

The Live DOM adapter exposes `createLiveDomAdapter()`, supports hydration and morph operations, and `Engine.js` uses it through the global `window.RawNodeReactiveLiveDomAdapter` when present.  

---

# **11. Security Index**

| Security topic         | Main chapter           | Safe default                                |
| ---------------------- | ---------------------- | ------------------------------------------- |
| Escaped interpolation  | Chapter 12             | Use `{{ ... }}` for ordinary text           |
| Raw interpolation      | Chapter 12             | Use `{!! ... !!}` only for trusted HTML     |
| Direct JS views        | Chapter 12             | Call `ctx.escape(...)` manually             |
| Safe HTML wrappers     | Chapter 7, Chapter 12  | Treat as trusted-output markers             |
| `toHtml()` objects     | Chapter 12             | Only use with trusted objects               |
| Component attributes   | Chapter 7, Chapter 12  | Use `$attributes` / `AttributesBag`         |
| Manual component slots | Chapter 7, Chapter 12  | Escape/sanitize user strings before passing |
| View names             | Chapter 8, Chapter 12  | Use canonical application-controlled names  |
| JIT templates          | Chapter 12             | Compile trusted application templates only  |
| Hydration              | Chapter 12             | Hydrate only application-controlled DOM     |
| SSR state              | Chapter 12, Chapter 13 | Do not serialize private secrets            |

The engine’s escape helper treats safe HTML objects, attribute bags, and `toHtml()` objects as trusted. That is useful, but it makes those objects a deliberate trust boundary. 

---

# **12. Performance Index**

| Performance topic      | Main chapter | Best practice                                    |
| ---------------------- | ------------ | ------------------------------------------------ |
| Raw compile cache      | Chapter 10   | Compile stable source once                       |
| Named view cache       | Chapter 10   | Use stable canonical view names                  |
| AOT loading            | Chapter 10   | Prefer AOT for production hot paths              |
| Named JIT cost         | Chapter 10   | Avoid unexpected JIT in production               |
| Direct function render | Chapter 10   | Use for tiny widgets                             |
| Inline components      | Chapter 10   | Keep template strings stable                     |
| `each()` includes      | Chapter 10   | Avoid deep include-per-item trees in hot paths   |
| Hydration              | Chapter 10   | Prefer `hydrateDom()` when DOM already exists    |
| Legacy morph loop      | Chapter 10   | Avoid `hydrateOLD()` for new large dynamic views |
| Helper state lifetime  | Chapter 10   | Use fresh data objects for isolated renders      |

The engine has separate caches for raw template compilation and named view loading. `compile()` uses the instance template cache, while `ViewLoader.js` uses a module-level `viewCache`.  

---

# **13. Debugging Index**

| Symptom                         | Go to      | First check                                                   |
| ------------------------------- | ---------- | ------------------------------------------------------------- |
| View not found                  | Chapter 11 | `loadView()` path, AOT globals, JIT file location             |
| Raw source not rendering        | Chapter 11 | Did you pass raw source to `render()` instead of `compile()`? |
| Component blank                 | Chapter 11 | Enable `dev: true` and check `Component error`                |
| Events not working after SSR    | Chapter 11 | Did `hydrateDom()` / `hydrate()` run?                         |
| Layout missing in string output | Chapter 11 | `renderToString()` layout caveat                              |
| Old input missing               | Chapter 11 | `engine.store.cache.get("old")`                               |
| Errors missing                  | Chapter 11 | exact `errors[field]` key                                     |
| Duplicate bindings              | Chapter 11 | use `compileAll()` cleanup when binding manually              |
| Custom directive missing        | Chapter 11 | registered before compile? named JIT caveat?                  |
| Hydration marker missing        | Chapter 11 | `hydrate()` fallback branch marker caveat                     |

Console outputs such as `View Load Error:`, `Layout '<name>' failed:`, `Include error '<view>':`, `Component error '<name>':`, `View Mount Error:`, and `💧 Hydrating view:` are produced directly by the engine. 

---

# **14. Migration Index**

| Old assumption                              | Current `Engine.js` behavior                            | Main chapter           |
| ------------------------------------------- | ------------------------------------------------------- | ---------------------- |
| `render(string)` compiles raw source        | `render(string)` loads named view                       | Chapter 14             |
| Layouts live in `config.layouts`            | Layout names resolve through `loadView()` in `render()` | Chapter 14             |
| Hydration means rerender + morph            | Modern hydration activates existing DOM                 | Chapter 8, Chapter 14  |
| Custom directives affect every compile path | They affect `engine.compile()`, not current named JIT   | Chapter 6, Chapter 14  |
| Inline components are factories             | Inline components are template source strings           | Chapter 7, Chapter 14  |
| High-level hydration returns cleanup        | It does not; lower-level `compileAll()` does            | Chapter 11, Chapter 14 |

The current `Engine.js` differs from older `VanillaBlade.js` style code where `render(template, data)` compiled template source directly and used a reactive morph loop as the primary render behavior. 

---

# **15. Glossary**

## **AOT view**

A precompiled view module loaded by `ViewLoader.js` from `__RAWNODE_VIEW_BASE__`, usually as `.js` or `.mjs`.

## **Attribute bag**

The `AttributesBag` instance exposed as `attributes` and `$attributes` inside components. It serializes safe HTML attributes, supports merging, and special-cases `class` and `style`.

## **Blade-ish**

The engine’s Laravel Blade-inspired template/runtime style: directives, sections, yields, includes, stacks, slots, components, attributes, escaped interpolation, and raw interpolation.

## **Component context**

The object passed to a component view after merging parent data, base context, props, special slot/attribute fields, named slot aliases, `__env`, and store access.

## **Direct view function**

A JavaScript function passed directly to `render()`. It bypasses template compilation and must manually escape untrusted text.

## **Hydration**

Activation of already-existing DOM. In this engine, modern hydration attaches behavior to the current DOM rather than regenerating HTML inside the method body.

## **Inline component**

A component template string stored in `config.components`.

## **JIT view**

A view fetched from `/resources/views/...` and compiled in the browser by `ViewLoader.js`.

## **Layout metadata**

The object shape `{ layout, sections }` returned by compiled views when layout usage is present.

## **Live DOM adapter**

The preferred hydration/morph bridge exposed as `window.RawNodeReactiveLiveDomAdapter`.

## **Named view**

A string such as `"pages.home"` or `"components.alert"` that is normalized and resolved by `loadView()`.

## **Proxy-backed context**

The view context produced by `createProxy(data)`, which unwraps signals/computeds, exposes helpers, exposes store, and lazily wraps plain objects with `reactive()`.

## **Raw interpolation**

The `{!! ... !!}` syntax, which appends output without escaping.

## **Safe HTML**

An internal wrapper used to mark content as trusted HTML so escaping does not double-escape it.

## **SSR state payload**

Client-visible JSON state read by the constructor from `globalThis.__RAW_STATE__` or `#__RAWNODE_STATE__`.

## **Template cache**

The engine instance cache used by `compile(template)` to avoid recompiling the same raw source string.

## **View cache**

The module-level `viewCache` inside `ViewLoader.js`, keyed by canonical view names.

---

# **16. “Where Do I Find...?” Lookup Table**

| Question                                                         | Go to                 |
| ---------------------------------------------------------------- | --------------------- |
| “How do I instantiate the engine?”                               | Chapter 3, Chapter 4  |
| “What does `render()` accept?”                                   | Chapter 4             |
| “Why does `render('<h1>')` fail?”                                | Chapter 3, Chapter 11 |
| “How do I compile a raw template?”                               | Chapter 3, Chapter 6  |
| “How do custom directives work?”                                 | Chapter 4, Chapter 14 |
| “How are named views resolved?”                                  | Chapter 6, Chapter 8  |
| “How do I use AOT views?”                                        | Chapter 5, Chapter 15 |
| “How do I hydrate SSR HTML?”                                     | Chapter 8, Chapter 15 |
| “What is the difference between `hydrate()` and `hydrateDom()`?” | Chapter 8             |
| “How do components receive `$attributes`?”                       | Chapter 7             |
| “How do named slots become `$title`?”                            | Chapter 7             |
| “Why is a component blank?”                                      | Chapter 11            |
| “How does `renderToString()` handle layouts?”                    | Chapter 8, Chapter 12 |
| “What are the security boundaries?”                              | Chapter 12            |
| “How do I debug directives?”                                     | Chapter 11            |
| “How do I migrate old `VanillaBlade.js` usage?”                  | Chapter 14            |
| “What should I test before production?”                          | Chapter 13            |
| “What should maintainers avoid changing?”                        | Chapter 16            |

---

# **17. Recommended Reading Paths**

## **17.1 For application developers**

Read in this order:

1. Chapter 1 — Introduction
2. Chapter 3 — Quick Start
3. Chapter 4 — API Reference
4. Chapter 7 — Components and Helpers
5. Chapter 8 — Hydration and SSR
6. Chapter 9 — Recipes
7. Chapter 15 — Cheatsheets

## **17.2 For SSR / RawPress integrators**

Read in this order:

1. Chapter 8 — Hydration, SSR & Isomorphic Behavior
2. Chapter 5 — Configuration
3. Chapter 12 — Security and Compatibility
4. Chapter 13 — Production Readiness
5. Chapter 15 — SSR Hydration Blueprint

## **17.3 For component authors**

Read in this order:

1. Chapter 7 — Components, Slots, Attributes
2. Chapter 9 — Recipes 6 and 7
3. Chapter 11 — Component debugging
4. Chapter 12 — Slot and attribute safety
5. Chapter 15 — Inline Component Blueprint

## **17.4 For framework maintainers**

Read in this order:

1. Chapter 2 — Mental Model
2. Chapter 6 — Pipeline
3. Chapter 10 — Performance
4. Chapter 12 — Security
5. Chapter 16 — Source-of-Truth Audit
6. Chapter 17 — Master Index

---

# **18. Single-Screen Engine Mental Model**

```text
VanillaBlade
  │
  ├─ constructor(config)
  │    ├─ reads SSR state
  │    ├─ creates templateCache
  │    ├─ adopts or creates store
  │    └─ creates StyleScoper
  │
  ├─ compile(raw source)
  │    └─ Lexer → Parser → Compiler → JS code
  │
  ├─ importCode(JS code)
  │    └─ Blob URL or data URL dynamic import
  │
  ├─ render(viewFn or viewName)
  │    ├─ direct function or loadView(name)
  │    ├─ createProxy(data)
  │    ├─ _setupEnv(data)
  │    ├─ _executeView(viewFn, ctx)
  │    ├─ resolve layout when present
  │    └─ mount DynamicView into wrapper div
  │
  ├─ hydrate(container, viewName)
  │    ├─ loadView(name)
  │    ├─ createProxy(data)
  │    ├─ _setupEnv(data)
  │    └─ LiveDomAdapter or compileAll()
  │
  ├─ hydrateDom(container)
  │    ├─ createProxy(data)
  │    ├─ _setupEnv(data)
  │    └─ LiveDomAdapter or compileAll()
  │
  ├─ hydrateOLD(container, viewName)
  │    └─ effect → execute view → morph → compileAll()
  │
  └─ renderToString(viewName)
       ├─ loadView(name)
       ├─ createProxy(data)
       ├─ _setupEnv(data)
       └─ execute view
```

That is the entire engine in one diagram.

---

# **19. Final Documentation-Wide Rules**

The full documentation set can be reduced to these high-confidence rules:

1. **Use `render()` when you need new DOM.**
2. **Use `hydrateDom()` when DOM already exists and no view load is needed.**
3. **Use `hydrate()` when DOM already exists and named-view loading still matters.**
4. **Use `compile()` + `importCode()` for raw template source.**
5. **Use named views for application pages and partials.**
6. **Use AOT views for production consistency and speed.**
7. **Use `config.components` for inline component template strings only.**
8. **Register custom directives before compiling.**
9. **Escape direct JS view output manually.**
10. **Treat raw interpolation, manual slots, and `toHtml()` objects as trusted-output boundaries.**
11. **Do not assume `renderToString()` resolves layouts fully.**
12. **Use fresh data objects for isolated renders unless shared `__env` state is intentional.**
13. **Use lower-level `compileAll()` when explicit cleanup is required.**
14. **Do not patch module-private helpers as extension APIs.**
15. **Keep SSR activation separate from fresh rendering.**

---

# **20. Summary**

This chapter provided the master navigation layer for the complete `Engine.js` documentation set.

The key takeaway is that `Engine.js` is best understood as a set of explicit pipelines:

```text
raw source       → compile → import → render
named view       → loadView → execute → render/string
existing DOM     → hydrateDom / hydrate
component tag    → compiler lowering → renderComponent
layout metadata  → render resolves, renderToString reduces
SSR state        → constructor → store.cache → helpers
```

When you keep those pipelines separate, the engine stays predictable, secure, and pleasant to use.

Reply: **“Begin Chapter 18”** to continue.

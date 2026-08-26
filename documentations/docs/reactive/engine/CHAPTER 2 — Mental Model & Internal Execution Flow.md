# **RawNode Reactive — Engine.js Documentation**

## **CHAPTER 2 — Mental Model & Internal Execution Flow**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter explains how `resources/assets/js/reactive/core/Engine.js` actually runs. Chapter 1 established what the module is; Chapter 2 explains **how it thinks**. The goal here is to make the rest of the documentation feel obvious: why `render()` returns a mounted container, why hydration has two modern paths and one legacy path, why compiled views are executed through `_executeView()`, and how Blade-style helpers such as includes, stacks, slots, and component rendering all come from the same runtime environment object. `Engine.js` imports the compiler chain, the reactivity layer, directive compilation, DOM morph support, the style scoper, the component bridge, the cache factory, and the view loader because it is intentionally the coordinator for the entire view lifecycle.

By the end of this chapter, you should be able to look at any Engine entry point—`compile()`, `render()`, `hydrate()`, `hydrateDom()`, `hydrateOLD()`, or `renderToString()`—and predict exactly what the engine will allocate, what it will execute, and what kind of output it will produce.

---

# **2. The Engine in One Sentence**

`VanillaBlade` is a **state-seeding, context-normalizing, helper-injecting, view-executing coordinator** that can deliver the result as:

1. a **mounted DOM container**,
2. a **hydrated existing DOM subtree**, or
3. a **string result** for SSR-oriented use cases.

That is the right mental model. This module is not only a compiler, not only a renderer, and not only a hydrator. It is the runtime layer that binds all three together around a shared context model and a shared Blade-ish helper environment.

---

# **3. The Three Questions the Engine Answers**

Every execution path in this file answers the same three questions:

### **3.1 What is the executable view?**

A raw template string goes through `Lexer → Parser → Compiler` inside `compile()`. A named view goes through `loadView()`, which normalizes the view name, checks a cache, prefers AOT-built modules, and falls back to fetching and compiling template source in the browser when necessary. A direct function can be passed to `render()` without going through `loadView()`.

### **3.2 What is the runtime context?**

The engine creates a proxy over the provided data object. That proxy unwraps true signals and computeds, exposes `__env` helpers, returns `$store`, and lazily wraps accessed objects with `reactive()` unless they are marked as safe HTML or attribute bags. This is the consistency layer that makes root views, includes, and components all behave the same way when they read `ctx`.

### **3.3 Where should the result go?**

The result can be mounted into a fresh container via the component bridge, attached to existing DOM via the live DOM adapter or directive compilation, or returned as a string. Which path is taken depends on the entry method you call, not on the template syntax itself.

---

# **4. Core Runtime Building Blocks**

The following building blocks are the pieces that the rest of the execution flow assembles around. All of them are visible directly in the supplied source code.

| Building Block                                 | Where it comes from        | What it does                                                                                      |
| ---------------------------------------------- | -------------------------- | ------------------------------------------------------------------------------------------------- |
| `templateCache`                                | `VanillaBlade` constructor | Caches compiled JS code for raw template source strings                                           |
| `store` / `store.cache`                        | constructor                | Holds server-hydrated state and helper-visible data like `errors` and `old`                       |
| `viewCache`                                    | `ViewLoader.js`            | Caches resolved view functions by canonical view name                                             |
| `createProxy(data)`                            | private helper             | Normalizes signal/computed reads, `$store`, `__env`, and lazy reactive object access              |
| `data.__env`                                   | `_setupEnv()`              | Exposes Blade-style helpers: escaping, JSON, stacks, includes, components, CSRF helpers, and more |
| `AttributesBag` / slot bag / safe HTML wrapper | private helpers            | Preserve Blade-like semantics for attributes, slots, and intentionally safe output                |
| `DynamicView` component                        | `render()`                 | Converts resolved HTML into a mountable component template                                        |
| `LiveDomAdapter` / `compileAll()`              | hydration methods          | Activates existing DOM without rebuilding it when possible                                        |

> **Note**
>
> The safe HTML wrapper, attribute bag, and slot bag are not public exports, but they are essential to understanding the engine because `createProxy()` and the escaping helpers treat them as special objects. Safe HTML and attribute bags are intentionally not reactive-wrapped and not double-escaped.

---

# **5. Mental Model Diagram**

```text
input
 ├─ raw template string
 ├─ view name
 └─ direct view function
        │
        ▼
VanillaBlade instance
 ├─ constructor hydrates server state into store/cache
 ├─ templateCache stores compiled template JS
 └─ scoper prepared for inline component CSS
        │
        ├─ compile(template source)
        │     └─ Lexer → Parser → Compiler → JS module code
        │
        └─ render / hydrate / renderToString
              │
              ├─ resolve executable view
              │    ├─ direct function
              │    └─ loadView(name)
              │         ├─ normalize canonical name
              │         ├─ try AOT module import
              │         └─ fallback to JIT fetch + compile
              │
              ├─ createProxy(data)
              ├─ _setupEnv(data)
              ├─ _executeView(viewFn, ctx)
              │    └─ handles async view thunks
              │
              ├─ layout object? (render path only)
              │    └─ load layout view and execute it
              │
              └─ delivery
                   ├─ render()      → mounted <div data-rnr-mounted="true">
                   ├─ hydrate()     → existing DOM becomes live
                   ├─ hydrateDom()  → existing DOM becomes live (no view load)
                   ├─ hydrateOLD()  → morph + compile loop
                   └─ renderToString() → string
```

This diagram matches the file’s real structure: constructor bootstrapping, compiler entry, runtime helper setup, view execution, and multiple delivery modes are all implemented in the class itself, while named view resolution is delegated to `loadView()`.

---

# **6. Step-by-Step Execution Flow**

# **6.1 Boot Phase — Constructor Work**

When you instantiate `new VanillaBlade(config)`, the constructor does four meaningful things:

1. stores `config`,
2. reads server state from either the legacy `globalThis.__RAW_STATE__` object or the preferred `#__RAWNODE_STATE__` JSON script payload,
3. creates a persistent template cache with `maxSize: 500`, `persist: { driver: "idb", key: "blade_tpl_v2" }`, and `ttl: 0`,
4. creates or adopts a store, then seeds it with any server state entries that are not already present, and finally creates `this.scoper`.

That means the engine is never “just a renderer.” The constructor already decides how server-provided state becomes visible to views and helpers before any view executes.

### **Boot state snapshot**

| Concern             | Behavior                                                                  |
| ------------------- | ------------------------------------------------------------------------- |
| Server state source | `__RAW_STATE__` first, then `#__RAWNODE_STATE__` JSON                     |
| Template cache      | IDB-backed cache of compiled template JS                                  |
| Store strategy      | Use `config.store` when provided, otherwise build a minimal default store |
| Style scoping       | `this.scoper = new StyleScoper()`                                         |

> **Important**
>
> The constructor only merges server keys into an existing `config.store` when the key is absent from `store.cache`. In other words, server state is a seed, not an unconditional overwrite, for a provided store instance.

---

# **6.2 Compilation Phase — Source Text to Executable JS**

`compile(template)` is the raw-source path. It looks up the raw template string in `this.templateCache`, and on a miss it tokenizes with `Lexer`, parses with `Parser`, compiles with `Compiler`, stores the generated JS code in the cache, and returns that JS code string.

The important detail is the shape of the compiler output. `Compiler.compile()` emits an ESM function with this structure:

```js
export function render(ctx) {
  return async () => {
    let html = '';
    // ...
    if (layout) return { layout, sections };
    return html;
  };
}
```

That is why the engine has `_executeView()`: it first calls `viewFn(ctx)`, then awaits Promises, and if the result is itself a function it calls that too. The compiler is intentionally returning a thunk-like async renderer, and `_executeView()` is the bridge that normalizes direct functions, async functions, and compiled render thunks into one execution model.

> **Tip**
>
> The cache key for `compile()` is the **raw template source string**, not a view name. That is separate from `ViewLoader`’s cache, which keys by canonicalized view name.

---

# **6.3 View Resolution Phase — Named Views Become Functions**

When a method needs a named view, it calls `loadView(name)`. `ViewLoader.js` first canonicalizes the name: it decodes encoded segments, converts backslashes to slashes, strips common extensions, converts dot notation to nested paths, collapses repeated slashes, resolves `.` and `..` segments safely, and rejects names that do not match a conservative allowed-character pattern.

After normalization, `loadView()` checks its own `viewCache`, then prefers AOT-built `.js` or `.mjs` view modules when `__RAWNODE_VIEW_BASE__` is configured. If those imports fail or are disabled, it falls back to fetching template files from `/resources/views/`, then runs the same `Lexer → Parser → Compiler` chain in-browser and converts the ESM `render` export into a locally callable function with `new Function(...)`.

So the engine has **two caches** and **two compile routes**:

* `templateCache` in `Engine.js` for raw template source passed to `compile()`,
* `viewCache` in `ViewLoader.js` for named views loaded by path.

---

# **6.4 Context Normalization Phase — Data Becomes a View Context**

Before views run, the engine wraps your data in `createProxy(targetData)`. This proxy gives the runtime its most important invariant:

### **Signals and computeds read like values**

If a property is a function with `.set`, it is treated as a signal. If it is a function with `._isComputed === true`, it is treated as a computed. In both cases the proxy calls it and returns its current value. If that current value is an object, the proxy passes it through `reactive()` unless it is marked as safe HTML or an attribute bag.

### **Ordinary functions stay ordinary**

The proxy does **not** auto-call arbitrary functions. This is intentional. Only the two readable-reactive signatures above are unwrapped. Every other function remains callable application logic.

### **Objects become lazily reactive on access**

If a property is a plain object, the proxy returns `reactive(val)` on access, again skipping safe HTML and attribute bags. This keeps object access reactive without requiring the caller to pre-wrap everything manually.

### **`$store` and `__env` are privileged**

The proxy exposes `targetData.__store` as `$store` when present and surfaces any helper from `targetData.__env` as if it were part of the context itself. That is why a compiled template can read helper names like `asset`, `stack`, or `csrfField` directly from `ctx`-style access patterns once `_setupEnv()` has run.

---

# **6.5 Runtime Helper Phase — `_setupEnv()` Creates the Blade Runtime**

`_setupEnv(data, viewProxy)` attaches `data.__env` only when it does not already exist. Inside that helper bag, the engine creates closure-backed runtime state for stacks, `@once`, and nested component/slot capture, then publishes a large set of Blade-style helpers:

* asset path normalization,
* old input lookup,
* error bag lookup,
* escape and JSON helpers,
* emptiness and iterable normalization helpers,
* CSRF and method field helpers,
* stack push/prepend/read helpers,
* include helpers,
* iteration helper `each()`,
* `@once` support,
* component/slot capture,
* component rendering,
* `docsCode()`.

This is the real heart of the engine’s “Blade-ish” behavior. The compiler can emit calls into `ctx.__env`, but `_setupEnv()` is the part that turns those calls into a functioning runtime with mutable per-execution state.

> **Warning**
>
> `_setupEnv()` begins with `if (data.__env) return;`. That means the runtime helper bag is attached **once per data object**, not once per render call. If you reuse the same `data` object across isolated renders, you also reuse the same closure-backed `stacks`, `onceSet`, `onceStack`, and `componentStack`. The comments describe them as “per render,” but the actual lifetime is tied to `data.__env` unless you provide a fresh data object.

---

# **6.6 Nested Rendering Phase — Includes, Components, Slots, and Layouts**

Nested view work all flows through `__env`.

## **Includes**

`include()` loads a child view with `loadView()`, merges parent data, optional base context, and extra locals, then creates a fresh proxy for the child context and executes the child view through `_executeView()`. `includeIf`, `includeWhen`, `includeUnless`, `includeFirst`, and `each` are thin control-flow layers built on top of that core include behavior.

## **Directive-based components and slots**

For directive-based component blocks, `_setupEnv()` maintains a `componentStack`. `startComponent()` pushes a frame, `startSlot()` pushes a slot frame, `endSlot()` captures the buffered slot HTML into the parent frame, and `endComponent()` renders the component by calling `data.__env.renderComponent(...)` with props, named slots, the default slot HTML, and optional base context.

## **Component rendering**

`renderComponent()` is the universal component entry point for both `<x-*>` tags and directive-based components. It normalizes Laravel-like component names, checks `config.components` for inline component templates, and if it finds one it runs `self.scoper.process(...)`, injects any scoped CSS, compiles the resulting HTML, dynamically imports the compiled code, and executes that view. If no inline template exists, it tries `loadView()` candidates such as `components/...` first, then a fallback raw view path.

It also constructs the Blade-like runtime context for the component:

* `attributes` and `$attributes` are `AttributesBag`,
* `slot` and `$slot` are safe HTML,
* `slots` and `$slots` are slot bags,
* named slots are exposed under both `title` and `$title`,
* boolean flags are synthesized as `hasTitle` and `$hasTitle`,
* then the whole component context is passed through `createProxy()` before execution.

## **Layouts**

Layouts are not handled inside `_setupEnv()`. They are handled by the caller after the main view executes. In `render()`, if the resolved view returns an object with `layout` and `sections`, the engine loads the layout view, creates a layout context inheriting from the original proxy, injects `__sections` and `__env`, and executes the layout view to produce the final HTML string.

---

# **7. Delivery Paths**

# **7.1 `render()` — Fresh DOM Mount**

`render(template, data = {})` is the “build me a mounted container” path. It accepts either a direct view function or a string view name. If a string is passed, it resolves it through `loadView()`. Then it ensures store access, builds `viewProxy`, calls `_setupEnv()`, executes the view, resolves layouts when the result is a `{ layout, sections }` object, and turns the final HTML string into a `DocumentFragment` inside a `DynamicView` component created with `createComponent(...)`. That component is then mounted into a fresh `<div>` via the component bridge, and the container is marked with `data-rnr-mounted="true"` before being returned.

The reason `render()` uses the component bridge instead of manually calling `compileAll()` is architectural: Engine hands the final HTML fragment to the component system, and `mount()` delegates to the component factory’s own `.mount()` when the object has that method. Since `createComponent(...)` produces exactly that kind of factory, `render()` is effectively routing final DOM delivery through the component runtime rather than implementing its own independent mount layer.

> **Note**
>
> `render()` returns a **wrapper container**, not necessarily the view’s first real element. That wrapper is always a newly created `<div>` with `data-rnr-mounted="true"` after successful mount.

---

# **7.2 `hydrate()` — In-Place Activation with a View Name**

`hydrate(container, template, data = {})` is the “I already have SSR markup, make it live” path that still requires a view name. The method loads the view function with `loadView(template)`, attaches `$store` when available, creates the proxy, runs `_setupEnv()`, then asks `window.RawNodeReactiveLiveDomAdapter` to hydrate the existing DOM subtree using that proxy and a microtask schedule. If the adapter is not present, it falls back to importing `compileAll()` and binding directives manually. The container is then marked as mounted.

There is one subtle but important detail in the current source: after `const viewFn = await loadView(template);`, that `viewFn` is **not executed anywhere else inside `hydrate()`**. The actual hydration path in this method is driven by the proxy, the helper environment, and the live DOM adapter or directive compiler fallback—not by re-running the view to HTML in this method. That is not a guess; it is exactly what the method body does today.

---

# **7.3 `hydrateDom()` — In-Place Activation Without a View Module**

`hydrateDom(container, data = {})` is the lighter SSR activation path. It does not load or execute a view module at all. It attaches `$store` when present, creates the proxy, ensures `__env` exists, then hydrates via `RawNodeReactiveLiveDomAdapter` or falls back to `compileAll()`. Unlike `hydrate()`, this path returns the created `viewProxy` in addition to marking the container as mounted.

This makes `hydrateDom()` the best mental-model fit for PHP-rendered or externally-rendered HTML where the DOM is already the source of truth and the engine’s job is only to attach behavior and helper-backed context.

---

# **7.4 `hydrateOLD()` — Legacy Reactive Morph Loop**

`hydrateOLD(container, template, data = {})` is the older path. It loads a view, creates the proxy, prepares `resolveHtml()`, then creates an `effect(async () => ...)` that repeatedly re-executes the view, parses the result into a template element, morphs the existing container with `window.rawnodelivedom` when available, and re-runs `compileAll()` after each pass, cleaning up the previous compile result first.

That is a very different mental model from the modern hydration paths. The modern paths try to **activate existing DOM**. `hydrateOLD()` keeps a reactive “re-render and morph” loop alive. That is why it belongs in your mental model as a compatibility layer, not the preferred path for new SSR hydration work.

---

# **7.5 `renderToString()` — String Output, With an Important Layout Caveat**

`renderToString(template, data = {})` loads a named view, injects `$store`, creates the proxy, runs `_setupEnv()`, executes the view, and returns the result as a string. But there is one critical divergence from `render()`: if the result is a layout metadata object, `renderToString()` does **not** load and execute the layout view. Instead, it returns a newline plus `result.sections["content"] || ""`.

So the mental model is:

* `render()` resolves layouts into final HTML,
* `renderToString()` returns only the content section when a layout object is produced.

That difference is easy to miss and extremely important when documenting SSR behavior.

---

# **8. Execution Matrix**

| Entry Path         | Input Shape                         | View Loaded? | View Executed?                               | Output                                  |
| ------------------ | ----------------------------------- | ------------ | -------------------------------------------- | --------------------------------------- |
| `compile()`        | raw template source string          | No           | compiler only                                | JS module code string                   |
| `render()`         | direct function or view name string | Sometimes    | Yes                                          | mounted wrapper container               |
| `hydrate()`        | existing container + view name      | Yes          | not in this method’s current body after load | activated existing DOM                  |
| `hydrateDom()`     | existing container                  | No           | No                                           | activated existing DOM + returned proxy |
| `hydrateOLD()`     | existing container + view name      | Yes          | Yes, reactively                              | morph-updated live DOM                  |
| `renderToString()` | view name string                    | Yes          | Yes                                          | string                                  |

This matrix is derived directly from the method bodies in `Engine.js`, the compiler’s emitted `render(ctx) => async () => ...` shape, and `ViewLoader`’s named-view resolution logic.

---

# **9. Minimal Examples That Match the Mental Model**

# **9.1 Signal Unwrapping vs Ordinary Functions**

```js
import { VanillaBlade } from "./Engine.js";
import { signal } from "../libs/reactivity.js";

const engine = new VanillaBlade();

const count = signal(2);

const view = (ctx) => `
  <section>
    <p>${ctx.count}</p>
    <p>${ctx.format(ctx.count)}</p>
  </section>
`;

const container = await engine.render(view, {
  count,
  format: (n) => `Count: ${n}`,
});

document.body.appendChild(container);
```

In this example, `ctx.count` reads like a plain value because the proxy unwraps functions with `.set`, while `ctx.format` remains a normal function because the proxy deliberately avoids auto-calling arbitrary functions. That is the exact distinction implemented in `createProxy()`.

---

# **9.2 Hydrating Existing SSR Markup Without Loading a View**

```js
import { VanillaBlade } from "./Engine.js";

const engine = new VanillaBlade();

const app = document.getElementById("app");

const ctx = await engine.hydrateDom(app, {
  user: { name: "Ada" },
});

console.log(app.getAttribute("data-rnr-mounted")); // "true"
console.log(ctx.user.name); // access through the proxy-backed context
```

This uses the path that skips `loadView()` entirely. The engine only creates the proxy, installs `__env`, activates directives through the live DOM adapter or `compileAll()`, marks the container as mounted, and returns the proxy context.

---

# **10. Edge Cases and Gotchas**

### **10.1 `compile()` and `loadView()` are not the same thing**

`compile()` works on raw template source strings and caches by that string. `loadView()` works on view names, canonicalizes paths, and caches resolved view functions separately. Mixing the two mentally causes a lot of confusion later.

### **10.2 `render()` accepts a direct function, but `hydrate()` and `renderToString()` do not**

`render()` branches on `typeof template === "function"` versus string view name. `hydrate()` and `renderToString()` immediately call `loadView(template)`, so they are written for named views in the current implementation.

### **10.3 `hydrate()` eagerly loads a view, but does not execute it afterward**

That can surprise readers coming from “rehydrate by rerendering” systems. In this implementation, the loaded view module is not fed back into `_executeView()` inside `hydrate()` after the load step.

### **10.4 `renderToString()` does not mirror `render()` for layouts**

`render()` resolves the layout view. `renderToString()` does not; it returns the content section only when layout metadata is produced.

### **10.5 Reusing the same `data` object can reuse helper state**

Because `_setupEnv()` short-circuits when `data.__env` already exists, reusing the same object also reuses the same closure-backed helper bag and its captured stack/once/component state.

### **10.6 Error behavior is intentionally soft in several nested paths**

`include()` returns `""` on failure, `includeIf()` also swallows failures, component rendering returns an empty string in production when it fails, and `render()` returns a red error container if the initial view cannot be loaded. These choices make the engine resilient, but they also mean silent fallbacks are part of the runtime contract.

---

# **11. Performance Notes for the Execution Flow**

The engine contains several performance-friendly choices that shape how it should be used:

### **11.1 Proxy wrapping is lazy**

`createProxy()` does not recursively wrap the entire data tree up front. It only unwraps or calls `reactive()` when a property is accessed. That keeps startup cheaper than eagerly deep-wrapping every value at render entry.

### **11.2 Compilation is cached aggressively**

Raw template compilation uses `templateCache`, and named view resolution uses `viewCache` inside `ViewLoader`. This means repeated renders of the same source or same canonical view name avoid repeated compiler work.

### **11.3 Hydration avoids full DOM replacement when possible**

The modern hydration paths prefer `RawNodeReactiveLiveDomAdapter.createLiveDomAdapter().hydrate(...)`, and only fall back to `compileAll()` if that adapter is missing. They do not rebuild HTML first. That is a direct performance and continuity win for SSR DOM activation.

### **11.4 `render()` hands off DOM delivery to the component runtime**

Instead of doing a manual morph or manual directive scan itself, `render()` creates a `DynamicView` component and mounts it through the component bridge. That centralizes DOM delivery behavior in the component subsystem and avoids having multiple mount engines with different semantics inside the framework.

---

# **12. Safety and Failure Behavior Relevant to the Flow**

The execution model is also shaped by several safety decisions:

### **12.1 Escaping is centralized**

`__rnEscape()` escapes HTML-special characters, safe HTML wrappers bypass that escape intentionally, and `json()` escapes `<`, `>`, and `&` after `JSON.stringify()` to avoid script-breaking output. This is why the engine can safely mix auto-escaped values with explicit safe HTML objects in later render phases.

### **12.2 Attribute emission is filtered**

`AttributesBag.toString()` drops nullish and `false` values, preserves boolean attributes, validates attribute names against a safe regex, and escapes attribute values. That makes attribute bag rendering an explicit, filtered serialization step instead of raw string concatenation.

### **12.3 Component errors are hidden in production but visible in development**

When component rendering fails, the engine checks dev/debug configuration or localhost detection. In production it returns an empty string; in development it returns a visible `<details>` error block with escaped content. That is a deliberate operational safety choice in the nested-render pipeline.

### **12.4 View load and mount failures degrade visibly**

If the initial view cannot be loaded in `render()`, the engine returns a container containing a red “Error loading view” message. If mount-time errors happen during the `DynamicView` mount, the `onError` callback writes a red “Render Error” message into the container. The runtime favors visible failure over silent blank screens at the top level.

---

# **13. Summary**

The most important thing to carry forward is this:

### **`Engine.js` is a pipeline, not a single render function.**

It:

* seeds state from SSR globals,
* caches compilation output,
* normalizes data access through a proxy,
* injects a Blade-style runtime helper bag,
* resolves or compiles views,
* executes async render thunks,
* handles includes, components, slots, and layouts,
* then chooses a delivery mode: mount, hydrate, legacy morph-hydrate, or string output.

That is the internal map you want in your head before reading the API chapter: **views are executed against a proxy-backed context plus `__env`, and every public method is just a different front door into that same runtime.**

Reply: **“Begin Chapter 3”** to continue.

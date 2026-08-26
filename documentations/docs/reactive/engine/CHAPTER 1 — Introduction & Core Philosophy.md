# **RawNode Reactive — Engine.js Documentation**

## **CHAPTER 1 — Introduction & Core Philosophy**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

`resources/assets/js/reactive/core/Engine.js` is the Blade-oriented view runtime for RawNode Reactive. It is the module that pulls together template compilation, view loading, server-state hydration, runtime view helpers, component rendering, DOM mounting, and hydration into one coordinated pipeline. In practical terms, this file is the bridge between **Blade-like template authoring** and **actual browser/SSR execution**. It imports the compiler chain (`Lexer`, `Parser`, `Compiler`), the reactive layer (`effect`, `reactive`), directive compilation (`compileAll`), view resolution (`loadView`), component mounting (`createComponent`, `mount`), and template caching (`createCache`).

> **Note**
>
> Although the file is named `Engine.js`, its public class export is **`VanillaBlade`**. That is the runtime you instantiate. The helper types inside the file—such as the safe HTML wrapper, attribute bag, slot bag, and proxy factory—are **module-private infrastructure**, not separate public exports.

At a high level, this module exists to make one thing feel natural: **write Blade-ish views once, then compile them, execute them, mount them, hydrate them, and feed them a consistent runtime context whether the markup began on the server or in the browser**. That design is visible in the constructor’s server-state bootstrapping, the private `__env` runtime helper object, the component/slot machinery, the DOM-oriented `render()` and `hydrate*()` methods, and the string-oriented `renderToString()` path.

---

# **2. Documentation Roadmap**

This documentation is being delivered chapter by chapter. The full reference will cover:

* **Chapter 1** — Introduction & Core Philosophy
* **Chapter 2** — Mental Model & Internal Execution Flow
* **Chapter 3** — Quick Start & First Render/Hydration Examples
* **Chapter 4** — Public API Reference
* **Chapter 5** — Configuration & Options Deep Dive
* **Chapter 6** — Rendering Pipeline, View Loading, and Template Compilation
* **Chapter 7** — Components, Slots, Attributes, and Blade Runtime Helpers
* **Chapter 8** — Hydration, SSR, and Isomorphic Behavior
* **Chapter 9** — Recipes & Real-World Patterns
* **Chapter 10** — Performance Characteristics & Optimizations
* **Chapter 11** — Debugging & Troubleshooting
* **Chapter 12** — Security, Safety, Compatibility, FAQ, and Appendix

This first chapter establishes the **identity**, **responsibility**, and **design philosophy** of the module so the later API-heavy chapters read like a coherent system rather than a bag of methods.

---

# **3. What `Engine.js` Actually Exports**

The file’s public surface begins with the `VanillaBlade` class and a static directive registry on that class. Inside the class, the source clearly defines lifecycle methods for template compilation, dynamic ESM importing, runtime environment setup, rendering, hydration, legacy hydration, and string rendering. The file does **not** export the helper objects that surround the class; those helpers are there to support the runtime contract of `VanillaBlade`.

## **Module identity at a glance**

| Item                       | Kind                     | What it means                                                   |
| -------------------------- | ------------------------ | --------------------------------------------------------------- |
| `VanillaBlade`             | Public class export      | The engine runtime exposed by `Engine.js`                       |
| `VanillaBlade.directive()` | Static extension point   | Registers compiler directives into the shared directive map     |
| `compile()`                | Instance method          | Compiles raw Blade-ish template source into JS module code      |
| `importCode()`             | Instance method          | Imports compiled JS code as a module                            |
| `_setupEnv()`              | Internal instance method | Builds the per-render Blade runtime helper environment          |
| `render()`                 | Instance method          | Loads a view, executes it, mounts it into a DOM container       |
| `hydrate()`                | Instance method          | Attaches behavior to an SSR-rendered view using a view module   |
| `hydrateDom()`             | Instance method          | Attaches behavior to existing DOM without loading a view module |
| `hydrateOLD()`             | Legacy instance method   | Older morph-based hydration/update path                         |
| `renderToString()`         | Instance method          | Executes a view and returns string output                       |

The same source also shows that `render()` accepts either a **view function** or a **string view name**, whereas `compile()` accepts **raw template source text**. That distinction matters and is easy to miss on a first read.

> **Warning**
>
> `render("...")` does **not** compile a raw template source string directly. When you pass a string to `render()`, the engine treats it as a **view name** and resolves it through `loadView()`. Raw source compilation belongs to `compile()`.

---

# **4. What Problem Does This Module Solve?**

Modern reactive rendering often fragments into too many independent concerns:

* one subsystem compiles templates
* another resolves views
* another hydrates SSR state
* another attaches event/model directives
* another mounts components
* another manages per-view helpers like escaping, slots, stacks, CSRF fields, and error bags

`Engine.js` solves that fragmentation by acting as the **single orchestration layer** for all of those responsibilities. The constructor hydrates or seeds store state from server payloads, the template cache prevents repeated recompilation, `compile()` performs the `Lexer → Parser → Compiler` transformation, `_setupEnv()` injects Blade-ish runtime helpers, `renderComponent()` resolves inline or file-backed components, and `render()` / `hydrate()` / `hydrateDom()` / `renderToString()` expose the major runtime entry points.

That makes the module especially valuable in applications that need all of the following at once:

* **Blade-like authoring ergonomics**
* **Reactive data access**
* **Reusable components with slots and attributes**
* **SSR → hydration continuity**
* **AOT production views with JIT developer fallback**
* **A shared helper environment across root views, includes, and components**

The `ViewLoader` dependency makes the isomorphic intent explicit: it normalizes view names, tries precompiled AOT modules first, and falls back to fetching raw templates and compiling them in-browser when necessary.

---

# **5. Core Philosophy**

## **5.1 Blade is not just syntax here — it is a runtime environment**

This module does not stop at parsing template syntax. It creates a real runtime environment under `data.__env` with helpers such as `asset`, `old`, `hasError`, `getError`, `escape`, `json`, `isEmpty`, `toEntries`, `csrfField`, `methodField`, stack helpers, include helpers, component rendering, and `docsCode`. In other words, Blade-ish behavior is treated as **live runtime capability**, not merely a compile-time macro system.

That is a major philosophical choice. It means views, includes, and components all run against the same helper vocabulary, and the engine can preserve Laravel-like habits even after templates become compiled JavaScript.

## **5.2 One proxy model for everything**

`createProxy()` is one of the file’s most important design choices. It unwraps actual signal/computed readables, leaves ordinary functions alone, exposes `$store` and `__env`, and wraps accessed objects with `reactive()` unless they are marked as safe HTML or attribute bags. That means the engine enforces a **single, consistent context access model** across root views, child includes, and components.

This is why the module feels cohesive: the same access rules apply no matter where template code runs.

## **5.3 Safe-by-default output helpers**

The file’s private helpers are deeply intentional:

* `__rnEscape()` HTML-escapes ordinary values
* `safeHtml()` marks content as already safe
* `AttributesBag` merges and serializes attributes safely
* `__rn_createSlotsBag()` gives named slots helper methods like `has`, `render`, `any`, `fallthrough`, and `forward`

This is not generic string assembly. It is a Blade-inspired output discipline with explicit safe-content escape hatches.

## **5.4 Components are views with Blade semantics, not a separate island**

The engine’s component philosophy is especially clear in `renderComponent()`. It normalizes Laravel-like component names, looks for inline component templates in `config.components`, otherwise falls back to view loading, applies scoped CSS through `this.scoper`, builds attribute and slot bags, exposes Blade-ish `$attributes`, `$slot`, `$slots`, and even synthesizes `hasTitle`/`$hasTitle`-style booleans for named slots.

That means components are not bolted onto the engine later. They are part of the engine’s native mental model.

## **5.5 Isomorphic first, not browser-only afterthought**

The constructor reads initial state from either the legacy `globalThis.__RAW_STATE__` object or the preferred `#__RAWNODE_STATE__` JSON script payload. `importCode()` supports both browser Blob URLs and non-window data-URL importing. `renderToString()` exists alongside DOM render/hydrate methods. The view loader itself tries AOT modules first and uses browser-side JIT fetch/compile only as fallback. Together, these choices show a clear philosophical direction: **the same view system should survive across server rendering, browser hydration, and dynamic client execution**.

## **5.6 Prefer hydration over replacement**

The current hydration paths (`hydrate()` and `hydrateDom()`) prefer attaching behavior to existing DOM through `window.RawNodeReactiveLiveDomAdapter`, with `compileAll()` as a fallback. They do not rebuild markup first. That is an important philosophical statement: when SSR markup already exists, the engine tries to **activate it**, not overwrite it. The older `hydrateOLD()` path still exists, but it uses a morph-based effect loop and reads like a compatibility layer rather than the preferred approach.

## **5.7 Fail-soft in production, fail-loud in development**

When component rendering fails, the engine suppresses details in production but renders a visible `<details>` error block in development or on localhost. That is a healthy enterprise choice: users do not get exposed stack traces, while developers still get immediately visible failure output during local work.

---

# **6. Where This Module Sits in the Rendering Stack**

The engine is best understood as a coordinator:

```text
SSR state / view name / view function / raw template source
                │
                ▼
      VanillaBlade constructor
  (store hydration + template cache setup)
                │
                ├── compile(template source)
                │      ▼
                │   Lexer → Parser → Compiler
                │      ▼
                │   JS module code
                │
                └── render / hydrate / renderToString
                       ▼
                 loadView(name)
          (AOT import first, JIT compile fallback)
                       ▼
                createProxy(ctx) + __env
                       ▼
        includes / components / slots / attribute bags
                       ▼
         createComponent("DynamicView") + mount()
                       ▼
           DOM container or hydrated existing markup
```

This diagram is not decorative; it matches the real responsibilities visible in the source:

* compiler pipeline in `compile()`
* isomorphic module importing in `importCode()`
* view resolution in `loadView()`
* proxy/context normalization in `createProxy()`
* runtime helpers in `_setupEnv()`
* component-based DOM mounting in `render()`
* DOM-first hydration in `hydrate()` and `hydrateDom()`

---

# **7. When to Use This Module**

The following guidance is an inference from the module’s responsibility surface, not marketing language.

## **Use `Engine.js` when you need the full view runtime**

Choose this module when your application needs:

* **Blade-ish view execution**, not just string templating
* **view names resolved through a loader**
* **SSR state merged into the runtime store**
* **shared helpers** like `asset()`, `old()`, `stack()`, include helpers, and CSRF helpers
* **component rendering with attributes and slots**
* **DOM mounting and hydration** as first-class operations
* **string SSR output** through the same engine family

That recommendation follows directly from the module’s constructor, `_setupEnv()`, `renderComponent()`, and render/hydrate entry points.

## **Use lower-level modules instead when you only need one slice of the stack**

You probably do **not** want `Engine.js` as your first tool when you only need:

* raw fine-grained reactivity
* standalone component mounting
* directive compilation on existing DOM
* view loading without the Blade runtime environment

That is because this module imports and coordinates all of those subsystems together rather than exposing itself as a minimal primitive. The import surface alone shows the module is intentionally broad in scope: compiler pieces, reactivity, directive compilation, DOM morph support, component runtime, cache, and view loader are all assembled here.

---

# **8. When Not to Use It**

Do not reach for this file in these situations:

### **8.1 You only need signals and effects**

`Engine.js` imports the reactive system, but it is not the reactive core itself. The dedicated reactivity module describes itself as the fine-grained engine with cooperative scheduling and lifecycle hooks; `Engine.js` is a consumer of that subsystem, not a replacement for it.

### **8.2 You only need DOM directive activation on already-rendered HTML**

If your goal is “scan this DOM and bind directives,” the dedicated directive compiler already exists as `compileAll()`, which mounts advanced directives first and then delegates to the registry/compiler layer. `Engine.js` can do that through hydration, but it is a larger orchestration layer than necessary for that one task.

### **8.3 You only need component mounting**

The component bridge already provides a legacy-friendly `mount()` helper that accepts component factories, plain component definitions, or even plain render functions. `Engine.js` uses that capability internally during `render()`, but the bridge itself is a separate lower-level tool.

### **8.4 You expect private helpers to be public API**

The file contains powerful internals—escaping, safe HTML wrappers, attribute bags, slot bags, and proxy rules—but the public export is the class, not those helpers. Later chapters will document their observable behavior where it affects view authors, but they should not be treated as standalone public module exports based on this file alone.

---

# **9. Confirmed Boundaries vs Uncertain Boundaries**

## **✅ Confirmed from the supplied source**

* The public class export is **`VanillaBlade`**.
* The file implements **compile**, **dynamic code import**, **runtime environment setup**, **render**, **hydrate**, **hydrateDom**, **legacy hydration**, and **renderToString** entry points.
* String view names are resolved through **`loadView()`**, which normalizes names, prefers AOT modules, and falls back to JIT template fetching/compilation.
* Components receive Blade-ish **attributes**, **slots**, **named slot booleans**, and **shared environment access**.
* Current hydration prefers a **Live DOM adapter** path and falls back to `compileAll()` instead of immediately replacing markup.

## **⚠️ Needs verification / limited by supplied material**

* `Engine.js` imports `StyleScoper` from `./StyleScoper.js`, and the engine clearly instantiates it and uses it during inline component rendering. However, the exact class implementation of `StyleScoper` is not fully visible in the supplied `Engine.js` source itself. The available `styleScope.js` material confirms that RawNode’s style scoping subsystem is runtime CSS scoping with non-blocking rewriting and safe CSS handling, but this chapter does not assume that file is a byte-for-byte match for the exact imported class without the class source being shown directly.

## **🧪 Legacy / compatibility path**

* `hydrateOLD()` still exists in the file and uses the older `effect()` + morph + `compileAll()` loop. Its continued presence matters for backward compatibility, but the neighboring `hydrate()` and `hydrateDom()` methods clearly reflect the newer primary hydration direction.

---

# **10. First-Look Examples**

These are orientation examples for Chapter 1. The deeper API contracts come later.

## **10.1 Compiling raw Blade-ish template source**

```js
import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

const engine = new VanillaBlade();

const jsModuleCode = await engine.compile(`
    <section>
        <h1>Hello {{ user.name }}</h1>
    </section>
`);

console.log(jsModuleCode);
```

This works because `compile()` accepts **raw template source text**, tokenizes it with `Lexer`, parses it with `Parser`, compiles it with `Compiler`, and caches the generated JS code in the template cache before returning it.

## **10.2 Rendering a named view into a mounted container**

```js
import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

const engine = new VanillaBlade();

const root = await engine.render("pages.home", {
    user: { name: "Ada" }
});

document.getElementById("app").appendChild(root);
```

This is a different pathway. Here the string `"pages.home"` is a **view name**, not template source. `render()` resolves it through `loadView()`, executes it through the engine runtime, wraps the result in a `DynamicView` component, mounts it, and returns a container marked with `data-rnr-mounted="true"`.

## **10.3 Hydrating existing SSR markup without loading a view module**

```js
import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

const engine = new VanillaBlade();

await engine.hydrateDom(document.getElementById("app"), {
    user: { name: "Ada" }
});
```

This is the “activate existing HTML” path. The engine creates the proxy/context, builds `__env`, then uses the Live DOM adapter when present or falls back to `compileAll()` to attach directives and behavior to the existing subtree.

---

# **11. Summary**

`Engine.js` is not merely a renderer and not merely a compiler. It is the **Blade runtime coordinator** of RawNode Reactive:

* it compiles templates
* resolves views
* hydrates server state
* standardizes context access through a proxy
* injects Blade-style runtime helpers
* renders components with slots and attributes
* mounts DOM
* hydrates SSR markup
* and can still produce string output when needed

That is the core philosophy of this file:

> **One module owns the view lifecycle end to end, so Blade-like templates feel consistent across compile time, render time, and hydration time.**

Reply: **“Begin Chapter 2”** to continue.

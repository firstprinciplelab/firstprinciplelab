# **RawNode Reactive — component/component.js Documentation**

## **CHAPTER 1 — Introduction & Core Philosophy**

*(Production-Grade, Enterprise-Level Documentation)*

---

> **Target module**
>
> `resources/assets/js/reactive/component/component.js`

## **Table of Contents**

1. Introduction
2. What this module actually is
3. What problem this module solves
4. What this module explicitly does **not** do
5. Relationship to the RawNode Reactive stack
6. Core philosophy and design invariants
7. Modern vs legacy operating model
8. High-level mental model
9. First-look examples
10. When to use it vs not use it
11. Chapter summary

---

## **Documentation Roadmap**

This documentation set is designed to be read chapter by chapter.

* **Chapter 1** — Introduction & Core Philosophy
* **Chapter 2** — Mental Model, Lifecycle, and Quick Start
* **Chapter 3** — API Reference: Templating, Helpers, and Default Export
* **Chapter 4** — API Reference: Components, Mounting, Plugins, and Reactivity
* **Chapter 5** — API Reference: SSR, Web Components, and Legacy Compatibility
* **Chapter 6** — Configuration & Options Deep Dive
* **Chapter 7** — Recipes
* **Chapter 8** — Performance, Debugging, Security, Compatibility, FAQ, and Appendix

---

# **1. Introduction**

`component/component.js` is RawNode Reactive’s **public component entry surface**.

It is the file you import when you want a **single, stable, build-free module** that exposes the framework’s component-facing tools in one place:

* declarative templating
* lightweight element creation
* modern component factories
* legacy component compatibility
* mount and unmount helpers
* runtime CSS scoping
* component plugin wiring
* thin reactivity interop
* SSR helpers
* Web Component / island helpers

In other words, this module is not “just another helper file.” It is the **curated contract layer** for the component system.

It is ideal for developers who want:

* one import path instead of many internal deep imports
* a clean bridge between **modern** and **legacy** component authoring
* browser and SSR usage from the same public surface
* a namespace that stays small, readable, and tree-shakable
* the ergonomics of a framework entry point without a heavy runtime wrapper

---

### **Who should use this module?**

Use this module if you are:

* building application-facing components
* migrating older `component(...)` code without breaking it
* exposing RawNode Reactive features to browser code through one stable import
* mixing templating, mounting, SSR, and custom elements in the same codebase

---

### **One-sentence summary**

`component/component.js` is the **official public gateway** into RawNode Reactive’s component layer: **thin by design, broad in surface area, safe by default, and intentionally backward-compatible**.

---

# **2. What This Module Actually Is**

The most important thing to understand in Chapter 1 is this:

# **`component/component.js` is primarily a curated export surface—not the full runtime implementation.**

It gathers behavior from specialized internal modules and republishes them as one public API.

That means this file is intentionally **small in local logic** and **wide in public reach**.

---

### **Public surface at a glance**

| Area                 | Exports surfaced here                                                                                                                                              | Why it exists                                              |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------- |
| Templating           | `html`, `h`, `compileAll`                                                                                                                                          | Build DOM, wire directives, and re-scan subtrees           |
| Ergonomic helpers    | `bind`, `classMap`, `styleMap`                                                                                                                                     | Small adapters for values used by `html`, `h`, and binders |
| Components           | `createComponent`, `component`                                                                                                                                     | Support both modern and legacy component definitions       |
| Mounting             | `mount`, `unmount`                                                                                                                                                 | Legacy mount/unmount path for compatibility                |
| Styling              | `styleScope`                                                                                                                                                       | Runtime CSS scoping without a build step                   |
| Plugins              | `registerPlugin`, `usePlugin`                                                                                                                                      | Global and scoped component plugin hooks                   |
| Reactivity interop   | `signal`, `computed`, `effect`, `batch`, `onCleanup`                                                                                                               | Thin re-export of the reactive layer                       |
| SSR                  | `renderToString`, `renderWebComponentToString`                                                                                                                     | String rendering and SSR island output                     |
| Web Components       | `defineWebComponent`, `defineBladeComponent`, `defineWebComponents`, `getWebComponent`, `hydrateWebComponents`, `createWebComponentClass`, `defineSuspenseElement` | Custom element and SSR-island integration                  |
| Compatibility helper | `slot`                                                                                                                                                             | Legacy placeholder-based composition                       |
| Namespace export     | `default`                                                                                                                                                          | Frozen convenience object mirroring named exports          |

---

### **What logic actually lives inside this file?**

Very little—and that is deliberate.

This entry file mainly does five things:

1. **Imports** focused implementations from other modules.
2. **Re-exports** them under a clean public surface.
3. Defines a few **tiny ergonomic helpers**:

   * `bind()`
   * `classMap()`
   * `styleMap()`
   * `slot()`
4. Builds a **frozen default export object**.
5. Performs a **guarded browser-global attach** when a real browser `document` exists.

---

### **The tiny helpers are intentionally tiny**

This is a subtle but important design choice.

`bind()`, `classMap()`, and `styleMap()` are **not** heavy normalization engines.

They are deliberately small adapters.

| Helper                     | Real behavior                                                                 |
| -------------------------- | ----------------------------------------------------------------------------- |
| `bind(src)`                | Returns `src` unchanged if it is a function; otherwise returns `() => src`    |
| `classMap(value)`          | Returns `{}` for `null`/`undefined`; otherwise returns the original value     |
| `styleMap(value)`          | Returns `{}` for `null`/`undefined`; otherwise returns the original value     |
| `slot(Comp, props, slots)` | Creates a placeholder host and schedules a legacy mount on the next microtask |

This is part of the module’s philosophy:

# **The entry surface should stay light, predictable, and unsurprising.**

---

> **Note**
>
> If you are looking for the *real* template engine, *real* mount pipeline, *real* plugin runtime, or *real* SSR implementation, those live in the specialized modules this file imports. This file exposes them; it does not replace them.

---

# **3. What Problem Does `component/component.js` Solve?**

Modern frontend frameworks often create a different kind of complexity:

* too many import paths
* too many layers of abstraction
* multiple APIs for old and new code
* SSR helpers separated from client helpers
* component APIs split across unrelated files

This module exists to solve that fragmentation.

---

### **✔ Challenge 1 — Import sprawl**

Without a curated entry file, application code tends to look like this:

```js
import { html, h } from "/resources/assets/js/reactive/libs/html.js";
import { compileAll } from "/resources/assets/js/reactive/libs/compile-all.js";
import { createComponent, component } from "/resources/assets/js/reactive/component/createComponent.js";
import { mount, unmount } from "/resources/assets/js/reactive/component/mount.js";
import { styleScope } from "/resources/assets/js/reactive/component/styleScope.js";
import { signal, effect } from "/resources/assets/js/reactive/libs/effect-shim.js";
import { renderToString } from "/resources/assets/js/reactive/component/ssr.js";
```

That works, but it spreads one concept—**component authoring**—across many internal modules.

With the public entry surface:

```js
import {
  html,
  h,
  compileAll,
  createComponent,
  component,
  mount,
  unmount,
  styleScope,
  signal,
  effect,
  renderToString
} from "/resources/assets/js/reactive/component/component.js";
```

Same power. Cleaner contract.

---

### **✔ Challenge 2 — Modern and legacy code need to coexist**

Real projects are rarely greenfield forever.

RawNode Reactive explicitly keeps compatibility with:

* `component(name, setupOrRender, options?)`
* `slot(...)`

while also promoting the newer object-based `createComponent({ ... })` style.

That means teams can evolve gradually instead of rewriting everything at once.

---

### **✔ Challenge 3 — Browser and server workflows should not feel disconnected**

A component-facing public surface should not stop at browser rendering.

This module also exposes:

* string rendering for SSR
* Web Component helpers
* hydration-oriented custom element helpers

That creates a **single conceptual doorway** into client and server component work.

---

### **✔ Challenge 4 — Framework entry points should stay small**

Many frameworks solve convenience by creating a giant top-level runtime object.

This module takes a more disciplined approach:

* named exports remain tree-shakable
* the default export is just a frozen mirror
* local helper logic is tiny
* real work remains in specialized files

So you get convenience **without** turning the entry file into a monolith.

---

### **✔ Challenge 5 — Public APIs should be additive, not destructive**

This file is built around a non-breaking philosophy:

* modern APIs are added
* legacy APIs are preserved
* browser-global publishing is guarded
* default export is additive convenience, not a replacement for named imports

That makes the module especially valuable in long-lived codebases.

---

# **This module solves those problems elegantly**

### **✓ One public import surface**

Application code can think in terms of **components**, not internal folder structure.

### **✓ One place for both new and old styles**

Modern `createComponent()` and legacy `component()` can live side by side.

### **✓ One conceptual bridge from client → SSR → islands**

Templating, mounting, hydration, string rendering, and custom elements all sit behind the same public entry surface.

### **✓ One stable namespace for browser globals**

When imported in a real browser document, the module can publish a frozen API object to `globalThis.RawNodeReactive.component`.

### **✓ One clean boundary between public API and internal mechanics**

This file is what application code should recognize as “the component layer.”
The deeper modules remain focused and specialized.

---

# **4. What This Module Explicitly Does *Not* Do**

Good documentation is not only about what a module does.

It is also about what it **refuses to pretend to be**.

---

### **It is not the template engine**

`html()` and `h()` are surfaced here, but their rendering, interpolation, escaping, directive binding, and reactive hole logic live elsewhere.

This file gives you access to them. It does not *reimplement* them.

---

### **It is not the mount runtime**

`mount()` and `unmount()` are exposed here, but the actual scheduling, directive passes, DOM morphing, plugin bus, and lifecycle handling belong to the underlying mount implementation.

---

### **It is not the reactive core**

`signal`, `computed`, `effect`, `batch`, and `onCleanup` are thin interop exports.

This file does not define a separate reactive model. It republishes the one already used by the rest of RawNode Reactive.

---

### **It is not a universal mount contract**

This is one of the most important misunderstandings to avoid.

> **Warning**
>
> `mount()` is **not** the mount path for every factory exposed by this file.

There are **two distinct component contracts** in play:

* **Modern contract**
  `createComponent({ ... })` returns an object with its **own `.mount(...)` method**

* **Legacy contract**
  `component(name, setupOrRender, options?)` works with the exported top-level `mount(...)`

Do not treat those as interchangeable.

---

### **It does not export every possible internal helper**

Some lower-level features remain outside this entry file on purpose.

Examples include:

* unsafe HTML helpers from the directives layer
* some deeper plugin diagnostics helpers
* broader SSR helpers such as streaming APIs
* internal compiler/runtime utilities

That is a feature, not a limitation: the public surface stays focused.

---

### **It is not perfectly side-effect free in the browser**

This nuance matters.

The file is clearly designed to stay light at import time, but it still contains a **guarded browser attach** that may publish:

```js
globalThis.RawNodeReactive.component
```

when a real browser `document` exists.

So the best mental model is:

# **lightweight at import time, but not literally inert in a browser environment**

On SSR / Node-style imports, that browser-global attach is skipped.

---

# **5. Relationship to the RawNode Reactive Framework**

This file sits at an important architectural boundary.

It is **not the whole framework**.

It is the **component-facing entry surface** into a cluster of specialized runtime modules.

---

### **Dependency relationship map**

| Underlying module        | Why this file pulls it in                               |
| ------------------------ | ------------------------------------------------------- |
| `../libs/html.js`        | Exposes `html` and `h`                                  |
| `../libs/compile-all.js` | Exposes `compileAll`                                    |
| `./createComponent.js`   | Exposes modern `createComponent` and legacy `component` |
| `./mount.js`             | Exposes legacy-compatible `mount` and `unmount`         |
| `./styleScope.js`        | Exposes runtime CSS scoping                             |
| `./webComponent.js`      | Exposes custom element and island helpers               |
| `./plugins.js`           | Exposes plugin registration and scoped use              |
| `../libs/effect-shim.js` | Exposes reactivity interop primitives                   |
| `./ssr.js`               | Exposes SSR string rendering helpers                    |

---

### **What that means architecturally**

This entry module sits above those internals as a **public façade**.

That gives RawNode Reactive three practical advantages:

### **1. Internal specialization**

Each lower-level module can stay focused on one concern.

### **2. Public stability**

Apps can target one public import path instead of many private internals.

### **3. Easier migration**

Legacy and modern surfaces can coexist without making application imports messy.

---

### **How this fits RawNode Reactive’s dual nature**

RawNode Reactive has two broad personalities:

* **opinionated application flow**
* **unopinionated reactive primitives**

`component/component.js` is one of the places where those two personalities meet.

It surfaces:

* low-level primitives such as `signal()` and `effect()`
* medium-level building blocks such as `html()` and `h()`
* higher-level component tools such as `createComponent()`, SSR helpers, and Web Component helpers

That makes this file a **bridge module**.

It does not force you into one single programming style.
It gives you a coherent way to move between styles.

---

# **6. Core Philosophy and Design Invariants**

The philosophy of this module is visible in the code itself.

---

### **1. One public surface, many focused engines**

The entry file should feel simple to application authors even when the underlying runtime is powerful.

That is why this module exports many capabilities but implements almost none of their heavy behavior locally.

This is **intentional restraint**.

---

### **2. Build-free and tree-shakable**

This module is designed for native JavaScript usage.

That means:

* no third-party runtime dependency is required
* named exports can be imported directly
* the default export is convenience, not obligation
* browser-global usage is available without redefining the API surface

The result is a component entry point that still respects modularity.

---

### **3. Safe by default**

The public surface leans toward safe defaults:

* templating escapes by default
* component string output becomes text unless the underlying layer explicitly opts into HTML semantics
* SSR helpers serialize carefully
* CSS scoping is runtime-controlled instead of relying on fragile naming conventions
* browser global attachment is guarded and additive

This is not “magic safety.”
It is deliberate bias toward the least dangerous default behavior.

---

### **4. Non-blocking by delegation**

This module does not itself implement the scheduler, but it consistently points to subsystems that are designed around cooperative execution:

* templating
* directive compilation
* component mounting
* style scoping
* reactivity flushing
* hydration

So the philosophy here is not “do everything now.”
It is:

# **Expose APIs that hand real work to scheduler-aware internals.**

---

### **5. Backward compatibility is a design goal**

The presence of these exports is not accidental:

* `component`
* `mount`
* `unmount`
* `slot`

They exist because the module is trying to move forward **without orphaning earlier code**.

That makes this entry surface especially practical in real applications, where refactors happen over time.

---

### **6. Browser and SSR parity matter**

This entry file is designed so that component-facing code can live in both worlds:

* browser rendering
* SSR rendering
* Web Component SSR islands
* hydration-style rebinding

It is not just a DOM convenience module.

It is part of RawNode Reactive’s broader **isomorphic component story**.

---

### **Confirmed invariants of this file**

| Invariant                                            | Status                                         | Meaning                                                               |
| ---------------------------------------------------- | ---------------------------------------------- | --------------------------------------------------------------------- |
| This file is mainly a public façade                  | ✅ Confirmed                                    | Most exports are direct aliases to focused internal modules           |
| The default export is a frozen convenience object    | ✅ Confirmed                                    | Namespace-style imports mirror named exports                          |
| Browser global attach is guarded                     | ✅ Confirmed                                    | The global bridge is skipped when `document` does not exist           |
| Legacy compatibility is preserved intentionally      | ✅ Confirmed                                    | `component()` and `slot()` are kept as compatibility paths            |
| `classMap()` and `styleMap()` are intentionally thin | ✅ Confirmed                                    | They do not perform heavy transformation in this file                 |
| `mount()` is the universal mount path                | ⚠️ Needs verification by the caller’s contract | It is for legacy factories, not the modern `createComponent()` object |

---

> **Tip**
>
> A good way to think about this file is:
>
> **“public contract first, runtime internals second.”**

---

# **7. Modern vs Legacy Operating Model**

This module exposes two ways to define and mount components.

Understanding that split early will save you time.

---

## **A. Modern style — `createComponent({ ... })`**

This is the forward-looking object-based API.

You describe a component using a definition object and mount it through the returned factory object itself.

### **Why use it?**

* clearer structure
* explicit `template(ctx)` contract
* built-in room for `setup`, `props`, `slots`, `style`, `scheduler`, and plugin-aware behavior
* better match for modern RawNode Reactive architecture

### **Mental shape**

```js
const App = createComponent({
  name: "App",
  template(ctx) {
    return html`<h1>Hello ${ctx.props.name}</h1>`;
  }
});

App.mount(target, props, children, runtime);
```

---

## **B. Legacy style — `component(name, setupOrRender, options?)`**

This is the preserved compatibility API.

It returns a legacy-compatible callable factory that works with the exported `mount(...)` helper.

### **Why keep it?**

Because many real codebases already use it.

The framework chooses additive evolution over forced breakage.

### **Mental shape**

```js
const App = component("App", (props, ctx) => {
  return html`<h1>Hello ${props.name}</h1>`;
});

mount(App, "#app", { props: { name: "World" } });
```

---

## **C. Compatibility helper — `slot(...)`**

`slot(...)` also lives here because legacy composition patterns still exist.

It creates a placeholder host and mounts a component into it on the next microtask.

That makes it useful for compatibility scenarios, but it is not the preferred mental model for new composition work.

> **Warning**
>
> Treat `slot(...)` as a compatibility helper, not as the center of modern component architecture.

---

## **D. Namespace style — default export**

The default export is a frozen object that mirrors the named exports.

That means this is valid:

```js
import ComponentAPI from "/resources/assets/js/reactive/component/component.js";

const count = ComponentAPI.signal(0);
const button = ComponentAPI.h(
  "button",
  { on: { click: () => count.set(count() + 1) } },
  () => `Count: ${count()}`
);

document.body.appendChild(button);
```

This style is ergonomic when you prefer a single namespace object.

---

## **E. Browser-global style**

When this module is imported in a real browser document, it may publish a frozen API to:

```js
globalThis.RawNodeReactive.component
```

This is especially useful for:

* direct browser usage
* non-bundled environments
* integration with script-driven systems
* progressive enhancement scenarios

It is also intentionally **non-destructive**: the attach logic only defines the property when the existing target is missing or effectively empty.

---

# **8. High-Level Mental Model**

To use this module correctly, think in two layers:

1. **Import-time behavior**
2. **Runtime behavior**

---

## **A. Import-time mental model**

```text
import component/component.js
          │
          ├─ re-export templating helpers
          ├─ re-export component factories
          ├─ re-export mount helpers
          ├─ re-export plugin/reactivity/SSR/Web Component helpers
          ├─ define a few tiny local helpers
          ├─ freeze the default namespace object
          └─ if browser + document exists:
                 publish RawNodeReactive.component
```

At import time, this file is mostly acting as a **public dispatcher**.

It does not start mounting your app.
It does not scan the DOM.
It does not render anything by itself.

---

## **B. Runtime mental model**

```text
You call an exported API
        │
        ▼
Specialized internal module takes over
        │
        ├─ html.js              → template building / reactive holes
        ├─ createComponent.js   → component context / lifecycle / hydration path
        ├─ mount.js             → legacy mount pipeline
        ├─ styleScope.js        → CSS scoping
        ├─ plugins.js           → plugin hooks / scoped usage
        ├─ effect-shim.js       → signals / effects / batching
        ├─ ssr.js               → string rendering / SSR island output
        └─ webComponent.js      → custom elements / upgrades / hydration helpers
```

This is why the module feels both **broad** and **lightweight** at the same time.

---

## **C. Why this matters**

Once you understand that this file is a **thin public façade**, several things become clearer:

* why the API surface is large
* why the local helper implementations are tiny
* why named imports stay clean
* why legacy compatibility can coexist with modern APIs
* why this file is the right place for application imports, but not always the place where behavior is implemented

---

# **9. First-Look Examples**

These examples are intentionally small.
They are here to orient you, not to replace the deeper API chapters.

---

### **Example 1 — One clean import surface**

```js
import {
  html,
  createComponent,
  component,
  mount,
  signal,
  renderToString
} from "/resources/assets/js/reactive/component/component.js";
```

This is the most basic value proposition of the file:

**one import path, multiple component-facing capabilities.**

---

### **Example 2 — Modern component usage**

```js
import {
  createComponent,
  html
} from "/resources/assets/js/reactive/component/component.js";

const HelloCard = createComponent({
  name: "HelloCard",
  template(ctx) {
    return html`
      <article class="card">
        <h1>Hello ${ctx.props.name}</h1>
      </article>
    `;
  }
});

HelloCard.mount(document.getElementById("app"), { name: "World" });
```

### **What this shows**

* modern object-based component definition
* direct access to `ctx.props`
* no top-level `mount(...)` helper needed

---

### **Example 3 — Legacy compatibility usage**

```js
import {
  component,
  html,
  mount
} from "/resources/assets/js/reactive/component/component.js";

const HelloCard = component("HelloCard", (props) => {
  return html`
    <article class="card">
      <h1>Hello ${props.name}</h1>
    </article>
  `;
});

mount(HelloCard, "#app", {
  props: { name: "World" }
});
```

### **What this shows**

* older component call shape still works
* legacy mount path is still supported
* migration can be gradual, not disruptive

---

### **Example 4 — Namespace import**

```js
import RNR from "/resources/assets/js/reactive/component/component.js";

const count = RNR.signal(0);

const button = RNR.h(
  "button",
  { on: { click: () => count.set(count() + 1) } },
  () => `Count: ${count()}`
);

document.body.appendChild(button);
```

### **What this shows**

* the default export is ergonomic
* reactivity + DOM creation are available from one namespace
* no virtual DOM is involved

---

### **Example 5 — SSR-oriented usage**

```js
import {
  renderToString
} from "/resources/assets/js/reactive/component/component.js";

const result = renderToString(() => "<h1>Hello from SSR</h1>");

console.log(result.html);
```

### **What this shows**

* the entry surface is not browser-only
* the same public module can participate in server-side rendering workflows

---

### **Example 6 — Browser global bridge**

```html
<script type="module">
  import "/resources/assets/js/reactive/component/component.js";

  const API = globalThis.RawNodeReactive.component;
  const count = API.signal(0);

  const node = API.h(
    "button",
    { on: { click: () => count.set(count() + 1) } },
    () => `Clicks: ${count()}`
  );

  document.body.appendChild(node);
</script>
```

### **What this shows**

* the file can serve script-driven browser environments
* the published global mirrors the public API surface
* the global is convenience, not a separate runtime

---

# **10. When to Use It vs Not Use It**

This module is powerful, but it is not automatically the right choice for every import.

---

## **Use it when…**

### **1. You want the official public component surface**

This is the best default choice for application code.

### **2. You need modern and legacy compatibility in one codebase**

It cleanly supports both.

### **3. You want one entry point for browser, SSR, and Web Component work**

This is one of the module’s biggest strengths.

### **4. You prefer stable named imports over internal deep imports**

Especially useful for teams, documentation, and long-lived projects.

### **5. You want a namespace or browser-global option**

The frozen default export and guarded global attach make that easy.

---

## **Do not use it as your only import when…**

### **1. You need an internal feature that is not exported here**

For example, deeper SSR APIs or lower-level unsafe HTML helpers.

### **2. You are authoring framework internals and intentionally targeting a specialized module**

Internal framework work may legitimately need the lower-level file directly.

### **3. You assume `mount()` works for modern `createComponent()` factories**

It does not. Use the correct contract.

### **4. You expect `classMap()` and `styleMap()` to perform heavy transformation**

In this file, they are intentionally lightweight adapters.

### **5. You want `slot()` to be your main composition model in new code**

It remains available, but it is a compatibility path.

---

### **A practical decision rule**

If you are writing **application-facing component code**, start here.

If you are writing **deep framework internals** or need a helper that is **not surfaced here**, go to the lower-level module directly.

That is exactly the layering this file is designed to support.

---

# **11. Chapter Summary**

`component/component.js` is RawNode Reactive’s **component entry surface**:

* **broad in capability**
* **thin in local implementation**
* **safe by default**
* **scheduler-aware by delegation**
* **SSR-conscious**
* **legacy-compatible**
* **friendly to both named imports and namespace/global usage**

The most important takeaway from Chapter 1 is this:

# **This file is the public doorway, not the whole house.**

It gives application code one coherent place to access:

* templating
* component factories
* mounting
* CSS scoping
* plugins
* reactivity interop
* SSR
* Web Components
* compatibility helpers

without forcing you to understand every internal file up front.

That is why it exists.

---

> **Note**
>
> Everything in this chapter is grounded in the provided source for `component/component.js` and the exact internal modules it re-exports. No API has been invented, and no undocumented behavior has been promoted to a public guarantee.

---

Reply: “Begin Chapter 2” to continue.

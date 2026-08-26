# **RawNode Reactive — `createComponent.js` Documentation**

`Module:` `resources/assets/js/reactive/component/createComponent.js`

## **CHAPTER 1 — Introduction & Core Philosophy**

*(Production-Grade, Enterprise-Level Documentation)*

---

## **Documentation Roadmap**

1. **Chapter 1 — Introduction & Core Philosophy** *(this chapter)*
2. **Chapter 2 — When to Use It vs Not Use It**
3. **Chapter 3 — Mental Model & Internal Flow**
4. **Chapter 4 — Quick Start**
5. **Chapter 5 — Full API Reference**
6. **Chapter 6 — Configuration & Options Deep Dive**
7. **Chapter 7 — Recipes**
8. **Chapter 8 — Performance Characteristics & Optimizations**
9. **Chapter 9 — Debugging & Troubleshooting**
10. **Chapter 10 — Security & Safety Notes**
11. **Chapter 11 — Compatibility**
12. **Chapter 12 — FAQ**
13. **Chapter 13 — Reference Appendix**

---

# **1. Introduction**

`createComponent.js` is RawNode Reactive’s **component authoring runtime**.

It turns a plain definition object into a **small mountable factory** that can:

* create a stable component context
* run `setup(ctx)` before rendering
* materialize a template as a real DOM node, fragment, text node, or async result
* mount into a target element or fragment
* hydrate existing server-rendered DOM
* bind directives after attachment
* expose fine-grained reactive primitives to component code
* unmount with lifecycle cleanup

This file exports three public entry points:

* **`createComponent(definition)`** — the primary factory
* **`createApp(definition)`** — currently the same implementation shape as `createComponent()` in the provided source
* **`component(name, setupOrRender, options?)`** — a legacy compatibility shim that preserves older calling conventions

At a high level, this module is for developers who want **real DOM components without a virtual DOM, without JSX, and without a bundler**. It fits especially well inside RawNode Reactive’s directive-driven and hydration-friendly architecture, where reactivity, DOM morphing, directive compilation, scoped CSS, and plugin hooks are composed from small internal modules rather than hidden behind one giant runtime.     

A smallest-possible component looks like this:

```js
import { createComponent } from "/resources/assets/js/reactive/component/createComponent.js";

const Hello = createComponent({
    name: "Hello",
    template(ctx) {
        return document.createTextNode(`Hello ${ctx.props.name ?? "world"}`);
    }
});

Hello.mount(document.getElementById("app"), { name: "RawNode" });
```

That example already shows the core promise of this file: **plain JavaScript in, real DOM out**.

---

# **2. What Problem Does `createComponent.js` Solve?**

Modern component systems often bundle too many assumptions together:

### **✔ Challenge 1 — You want components without adopting a compiler-first stack**

Many frameworks assume templates must be precompiled, transpiled, or wrapped in a custom file format.

`createComponent.js` does not.

It accepts a plain runtime definition object and works directly with native DOM values.

---

### **✔ Challenge 2 — You want structure, but not a virtual DOM rerender loop**

A lot of component APIs are built around “props changed, rerender everything.”

This module takes a different approach.

It builds a component once, gives you a stable `ctx`, and expects **reactive primitives, effects, directives, and event handlers** to own fine-grained updates after mount.

---

### **✔ Challenge 3 — Hydration should attach behavior, not destroy existing HTML**

Hydration is hard when the runtime clobbers server-rendered markup.

This module explicitly supports a hydrate path and delegates DOM attachment work to the Live DOM adapter, which exists to attach and morph without turning hydration into a destructive full replace.  

---

### **✔ Challenge 4 — Directives need a proper post-mount binding phase**

In RawNode Reactive, a rendered subtree is not “finished” when nodes exist.

It still needs directive binding.

`createComponent.js` mounts or hydrates first, then rebinds through `compileAll()`, which mounts advanced directives first and then the directive registry.  

---

### **✔ Challenge 5 — Component code still needs lifecycle, slots, and dependency injection**

A tiny render callback is not enough for serious UI work.

This file gives components a stable context with:

* lifecycle registration
* `provide()` / `inject()`
* normalized slots
* `signal`, `computed`, `effect`, `memo`, `batch`, and `onCleanup`
* scheduler helpers via `ctx.schedule`

That makes it small, but not toy-sized.

---

### **✔ Challenge 6 — Existing code should not be forced into a rewrite**

The file keeps the older `component(name, setupOrRender, options?)` API alive.

That means new and old code can coexist while you gradually move toward the newer definition-object style.

---

# **3. Public Surface at a Glance**

## **3.1 Export Table**

| Export            | Type     | Purpose                                  | Stable? |
| ----------------- | -------- | ---------------------------------------- | ------- |
| `createComponent` | function | Primary component factory                | Yes     |
| `createApp`       | function | Same factory shape in the current source | Yes     |
| `component`       | function | Legacy compatibility shim                | Yes     |

---

## **3.2 What Each Export Actually Produces**

| Export                          | Returns                               | Main Use                              |
| ------------------------------- | ------------------------------------- | ------------------------------------- |
| `createComponent(definition)`   | factory object                        | New component authoring               |
| `createApp(definition)`         | factory object                        | Naming variant; same current behavior |
| `component(name, fn, options?)` | callable legacy factory with `.mount` | Backward compatibility                |

The factory returned by `createComponent()` / `createApp()` exposes:

* `mount(target, props?, children?, runtime?)`
* `__call__(props?, children?)`
* `name` (getter)

A mounted instance exposes:

* `update(nextProps?)`
* `unmount()`
* `el` (getter)
* `ctx` (getter)

---

## **3.3 Behavioral Truths You Should Know Up Front**

| Topic                               | Reality in the current source                                                                | Status      |
| ----------------------------------- | -------------------------------------------------------------------------------------------- | ----------- |
| `setup()` timing                    | Runs **before** `template()` during `mount()`                                                | ✅ Confirmed |
| String template return              | Becomes a **Text node**, not parsed HTML                                                     | ✅ Confirmed |
| `mount()` in SSR/Node               | Factory creation is import-safe, but `mount()` throws without a DOM                          | ✅ Confirmed |
| `update()` behavior                 | Updates the resolved props signal and fires hooks; it does **not** re-run `template()`       | ✅ Confirmed |
| `__call__()` / legacy callable path | Preview-only path using a fake context; not a full mount pipeline                            | ✅ Confirmed |
| `createApp()` semantics             | No extra “app runtime” behavior is added in this file beyond the same factory implementation | ✅ Confirmed |

> **Warning**
> Do not read `update()` as “rerender.” In this module, it is closer to **“push new props into a reactive context”** than **“rebuild the subtree.”**

> **Note**
> The JSDoc surface mentions fields such as `directives` and `plugins`, and the legacy shim passes those values through. In the provided implementation of `createComponent()` / `createApp()`, those fields are **not consumed directly by this file**. Any effect they have must come from surrounding layers, not from the core factory itself.

---

# **4. Why This Module Feels Different**

`createComponent.js` is opinionated in a very specific way.

It does **not** try to be a full app framework inside one file. Instead, it acts as an **orchestration layer** over a set of focused primitives.

That produces several defining traits.

---

### **1. It works with real DOM values**

A template can return:

* `Node`
* `DocumentFragment`
* `HTMLElement`
* `string`
* `Promise<...>` of those values

That means component authors can stay close to the platform.

There is no required virtual DOM representation in this file.

---

### **2. It is “mount once, react after”**

This is the single most important philosophical point in the module.

The mount path is:

1. create a stable context
2. run `setup(ctx)`
3. run `template(ctx)` once
4. attach or hydrate DOM
5. compile directives
6. let fine-grained reactivity take over

That means the template function is **not the update engine**.

Reactive updates are expected to happen through:

* signals and effects
* directive bindings
* event handlers
* code that reads `ctx.props` reactively
* user-authored DOM mutations

If you approach this file expecting a “component rerenders on every prop change” model, you will misread it.

---

### **3. It is safe-by-default around strings**

If a template returns a string, this file creates a **text node**.

It does not parse HTML.

So this component:

```js
const SafeText = createComponent({
    name: "SafeText",
    template() {
        return "<strong>hello</strong>";
    }
});
```

renders the literal text `<strong>hello</strong>`.

That is a deliberate safety decision.

> **Warning**
> Advanced HTML opt-ins live elsewhere in the stack. For example, the directive layer’s HTML binding path escapes by default and only accepts raw HTML when explicitly marked unsafe. `createComponent.js` itself never turns returned strings into HTML. 

---

### **4. It treats hydration as attachment work**

Hydration here is not “rerender the server DOM and hope it matches.”

It is much closer to:

* keep the DOM that already exists
* attach effects and listeners
* compile directives against that DOM
* continue from there

That philosophy lines up with the Live DOM adapter’s hydration path and with the module header’s stated goal of attaching behavior without clobbering existing DOM. 

---

### **5. It keeps compatibility alive**

The legacy `component()` shim is not an afterthought.

It preserves the older `component(name, setupOrRender, options?)` signature and gives older code a migration bridge into the new factory system instead of demanding a rewrite.

This is one of the quiet strengths of the file: it adds capability without deleting older authoring styles.

---

# **5. Relationship to the RawNode Reactive Stack**

This module is best understood as the **meeting point** of several smaller RawNode Reactive internals.

## **5.1 Internal Collaboration Map**

| Internal Module     | Role in `createComponent.js`                                                              |
| ------------------- | ----------------------------------------------------------------------------------------- |
| `effect-shim.js`    | Supplies `signal`, `computed`, `effect`, `memo`, `batch`, `onCleanup`, and `deferEffects` |
| `liveDomAdapter.js` | Handles non-blocking hydration and morph/replace work                                     |
| `compile-all.js`    | Rebinds directives after mount/hydrate                                                    |
| `directives.js`     | Supplies the shared scheduler policy                                                      |
| `plugins.js`        | Dispatches lifecycle/plugin hooks                                                         |
| `styleScope.js`     | Applies runtime CSS scoping                                                               |

This design matters.

It means the component factory stays compact because it does not try to own reactivity, DOM diffing, directive execution, plugin orchestration, and CSS rewriting all by itself. Those responsibilities are delegated to internal zero-dependency modules that already exist for the rest of the framework.      

---

## **5.2 What That Means in Practice**

### **Reactivity is borrowed, not reinvented**

The component context exposes the effect-shim surface directly. That gives setup and template code access to fine-grained primitives without the component module reimplementing a reactive engine. 

### **DOM attach is delegated to the adapter**

Hydration and morphing are adapter concerns. The adapter itself is non-blocking, scheduler-aware, and designed to bind directives after DOM changes in small slices.  

### **Directive rebinding happens after attach**

`compileAll()` is not a generic utility here; it is a central part of the component lifecycle. It mounts advanced directives first, then delegates to the directive registry, and returns an unbind function used during teardown.  

### **Scoped CSS is runtime CSS, not a build artifact**

When `definition.style` is present and the instance root resolves appropriately, the module uses `styleScope()` for runtime scoping. The style system itself is non-blocking, supports CSP nonces, sanitizes unsafe `@import` patterns, and can fall back from constructable stylesheets to regular `<style>` elements.   

### **Plugins are synchronous taps around lifecycle moments**

The plugin runtime is scoped, scheduler-aware, and error-isolated. `createComponent.js` uses `_callPlugins(...)` to notify lifecycle moments such as creation, mount, update, unmount, hydration, and error flow.  

---

# **6. Who Should Use `createComponent.js`?**

This module is a strong fit for developers who want:

* **component structure without build tooling**
* **fine-grained reactivity** instead of full rerender cycles
* **SSR hydration** that respects existing HTML
* **directive-enabled DOM** after mount
* **plain JavaScript components** that can return native DOM nodes
* **incremental migration** from older RawNode component APIs
* **scoped runtime CSS** without a compile step
* **small runtime abstractions** that stay close to browser primitives

It is especially useful when you are authoring:

* page islands
* progressively enhanced server-rendered views
* embeddable widgets
* directive-heavy UI fragments
* components that need explicit lifecycle hooks and context injection

---

# **7. When Not to Use It**

You should **not** reach for this file first when your mental model depends on behavior it does not provide.

### **Do not use it if you expect rerender-on-props-update semantics**

`instance.update()` does **not** call `template()` again.

If your UI should fully rebuild on prop changes, you need a different pattern or a higher layer on top of this module.

---

### **Do not use it if your template returns HTML strings that must become DOM**

Returned strings are text.

If your authoring style depends on HTML-string rendering, use the appropriate HTML/directive layer or construct real DOM nodes yourself.

---

### **Do not use it if you need the preview/callable path to mirror a real mount**

The `__call__()` path and the legacy callable produced by `component()` use a **fake context**.

That preview path skips the full mount pipeline.

> **Warning**
> Preview-style invocation is not equivalent to mounting. It does not perform DOM insertion, directive compilation, style scoping, hydration, or the normal mounted-instance setup flow.

---

### **Do not use it if you want “app mode” to behave differently from “component mode”**

In the provided source, `createApp()` is not a richer application container.

It is effectively the same implementation pattern as `createComponent()`.

---

# **8. First Mental Model**

If you remember only one diagram from this chapter, remember this one:

```text
ComponentDefinition
  │
  ▼
createComponent(definition)
  │
  ▼
Factory
{ mount(), __call__(), name }
  │
  ├─ mount(target, props, slots, runtime)
  │     │
  │     ├─ create stable ctx
  │     ├─ resolve props into a signal-backed getter
  │     ├─ normalize slots
  │     ├─ seed provide/inject bag
  │     ├─ merge SSR / initial state
  │     ├─ run setup(ctx)
  │     ├─ run template(ctx)
  │     ├─ if string → Text node
  │     ├─ fill <slot> placeholders once
  │     ├─ mount scoped CSS (when applicable)
  │     ├─ hydrate OR attach DOM
  │     ├─ compile directives
  │     └─ mark mounted + fire lifecycle hooks
  │
  ├─ update(nextProps)
  │     └─ replace resolved props + fire update hooks
  │
  └─ unmount()
        └─ unbind directives + unmount style scope + fire teardown hooks
```

---

## **8.1 Stable Context First**

The component context is created before setup and template execution.

That context holds:

* identity (`name`, `uid`)
* mount state (`isMounted`)
* reactive primitives
* props getter
* slot getters
* lifecycle registration methods
* dependency injection methods
* scheduler helpers

This is why the API feels predictable: setup code and template code both work against the same stable object.

---

## **8.2 Setup Before Template**

A mounted instance runs `setup(ctx)` before `template(ctx)`.

That matters because `setup()` is where state, methods, provided values, and optional cleanup registration are prepared.

The source even goes out of its way to ensure `ctx.state` and `ctx.methods` exist before the template runs, so template-time reads do not see `undefined` by default.

> **Tip**
> This is one of the module’s nicest ergonomics: templates can read the prepared component state immediately on first render.

---

## **8.3 Render Once, Then Let Reactivity Own Updates**

This module is not a “keep calling render” loop.

After the initial `template(ctx)` call, the mounted subtree is expected to evolve through reactive bindings and effects.

That means prop changes only matter if your component code actually reads `ctx.props` reactively inside:

* directive expressions
* effects
* event handlers
* manual DOM update logic

This is more like **“mount a live reactive subtree”** than **“rerender a component tree.”**

---

## **8.4 Slots Are Filled Structurally**

Slots are normalized into functions returning arrays of nodes.

Then `<slot>` placeholders in the rendered output are replaced once before directive binding.

That is important philosophically:

* slots are treated as **structural DOM insertion**
* not as a separate template compiler feature
* and not as a rerendering abstraction

---

## **8.5 Hydration and SSR State Are Part of Context Initialization**

The runtime can seed `ctx.state` from:

* `runtime.ssr.state`
* or `runtime.initialState`

Then `setup()` can extend or overwrite parts of that state through a shallow merge.

So the component model is already thinking in SSR/hydration terms before DOM attachment begins.

---

# **9. Early Performance and Safety Notes**

## **9.1 Performance**

This file is intentionally friendly to non-blocking UI work.

It does not rebuild the subtree on every update, which keeps prop updates cheap when the component is written in a fine-grained style.

It also defers expensive DOM-related work through the effect-shim and delegates hydration/morph responsibilities to the Live DOM adapter, which is itself built around cooperative scheduling and chunked work. Runtime style scoping follows the same non-blocking philosophy.   

## **9.2 Safety**

This module’s most important safety decision is simple:

**template-returned strings are text, not HTML.**

That makes the default path conservative and XSS-resistant compared with runtimes that eagerly parse HTML strings.

The CSS scoping layer is also conservative: it supports CSP nonces and sanitizes unsafe `@import` usage instead of blindly trusting all CSS input. 

> **Note**
> Safety here comes from restraint. `createComponent.js` does less magic, which leaves less room for accidental HTML injection.

---

# **10. Summary**

`createComponent.js` is best understood as RawNode Reactive’s **runtime component factory**, not as a full standalone framework.

Its core philosophy is:

* **build-free**
* **DOM-first**
* **fine-grained**
* **safe-by-default**
* **hydration-friendly**
* **backward-compatible**
* **small in surface, serious in capability**

If you approach it with the right mental model, it is wonderfully direct:

* define a component
* mount it once
* let signals, directives, and effects keep it alive

That is the heart of this module.

---

**Reply: “Begin Chapter 2” to continue.**

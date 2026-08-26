# **RawNode Reactive — component/component.js Documentation**

## **CHAPTER 2 — Mental Model, Lifecycle & Quick Start**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

Chapter 1 established **what** `component/component.js` is.

This chapter explains **how it actually behaves at runtime**.

By the end of this chapter, you should be able to answer these questions confidently:

* Which runtime path am I using?
* What really happens when I mount a component?
* What actually causes the DOM to update?
* When do props update reactively vs trigger a rerender?
* What is the safest “new code” starting point?
* Why can the same `component(...)` factory behave differently depending on how it is mounted?

This is the chapter that prevents the most common category of mistakes:

# **assuming all component entry points in this module behave the same way**

They do not.

And that is not a bug—it is the result of intentional compatibility design.

---

# **2. The Three Practical Execution Styles**

Although `component/component.js` looks like one unified API surface, it exposes **three practical execution styles**.

That distinction is the single most important mental model in the entire module.

---

## **2.1 The three styles at a glance**

| Style                                | Authoring API                      | Mount API                                       | Runtime model                                                                            | Best use case                                |
| ------------------------------------ | ---------------------------------- | ----------------------------------------------- | ---------------------------------------------------------------------------------------- | -------------------------------------------- |
| **Modern object component**          | `createComponent({ ... })`         | `Factory.mount(element, props, slots, runtime)` | Fine-grained, signal-driven, no automatic full template rerender                         | New code                                     |
| **Legacy authoring, modern runtime** | `component(name, render, options)` | `Factory.mount(element, props, slots, runtime)` | Same modern runtime as `createComponent`, but with legacy `(props, ctx)` authoring shape | Gradual migration                            |
| **Legacy compatibility runtime**     | `component(name, render, options)` | `mount(Factory, selectorOrElement, options)`    | Compatibility rerender/morph pipeline with selector support and handle methods           | Existing codebases / selector-based mounting |

---

## **2.2 The most important nuance**

`component(name, setupOrRender, options?)` is not “just” a legacy alias.

It returns a callable factory that straddles **two worlds**:

```js
const Hello = component("Hello", (props, ctx) => {
  return html`<h1>Hello ${props.name}</h1>`;
});

// Path A: modern runtime
Hello.mount(document.getElementById("app"), { name: "World" });

// Path B: compatibility runtime
mount(Hello, "#app", { props: { name: "World" } });
```

Those two lines do **not** run through the same lifecycle.

They differ in:

* target type support
* rerender behavior
* prop update behavior
* render callback context shape
* string handling
* lifecycle/update semantics

---

> **Warning**
>
> The returned value from `component(...)` is a compatibility bridge, not a single-runtime abstraction.
>
> That bridge is powerful, but you should choose the mount path deliberately.

---

## **2.3 The actual runtime differences**

| Behavior                                            | `createComponent(...).mount(...)` / `component(...).mount(...)` | `mount(component(...), ...)`                   |
| --------------------------------------------------- | --------------------------------------------------------------- | ---------------------------------------------- |
| Mount target                                        | `Element` or `DocumentFragment`                                 | `Element` **or selector string**               |
| Template/render reruns automatically on prop update | **No**                                                          | **Yes**                                        |
| Prop update API                                     | `instance.update(nextProps)`                                    | `handle.setProps(patch)` / `handle.rerender()` |
| Prop update semantics                               | Replaces/resolves prop object                                   | Merges patch into existing props               |
| Render callback context                             | Modern component context                                        | Compatibility mount context                    |
| Plain string return                                 | Becomes a **Text node**                                         | Parsed as **HTML** via `<template>`            |
| Built-in reactive helpers on `ctx`                  | Yes                                                             | No modern signal helpers on ctx                |
| Fine-grained updates                                | Primary model                                                   | Secondary / incidental                         |
| Selector-based bootstrapping                        | No                                                              | Yes                                            |

---

## **2.4 The fastest decision rule**

### **Use `createComponent({ ... })` when:**

* you are writing new code
* you want predictable fine-grained behavior
* you want the modern `ctx` surface
* you want `setup()` before `template()`

### **Use `component(...).mount(...)` when:**

* you still prefer the legacy `(props, ctx)` authoring shape
* you want the modern runtime anyway

### **Use exported `mount(...)` when:**

* you need selector-based mounting
* you rely on rerender/morph semantics
* you are preserving older compatibility behavior
* you want the returned handle with `setProps()` and `rerender()`

---

# **3. The Core Mental Model**

This module is easiest to reason about when you separate:

1. **authoring shape**
2. **mount path**
3. **update model**

The most common confusion comes from mixing those together.

---

## **3.1 Authoring shape is not the same as runtime**

You can author a component in a legacy-looking way:

```js
const Card = component("Card", (props, ctx) => {
  return html`<article>${props.title}</article>`;
});
```

But the runtime depends on how you mount it:

* `Card.mount(...)` → modern runtime
* `mount(Card, ...)` → compatibility runtime

So the render function looks the same, but the lifecycle underneath it is different.

---

## **3.2 The modern runtime is fine-grained**

In the modern runtime:

* props are stored in a signal-backed getter
* `setup(ctx)` runs before `template(ctx)`
* state and methods are attached to `ctx`
* template output is attached once
* later updates mostly happen through:

  * signals
  * function holes in `html(...)`
  * function children in `h(...)`
  * reactive directives compiled under the mounted root

This is a **bind once, update in place** model.

---

## **3.3 The compatibility runtime is rerender-oriented**

In the compatibility mount runtime:

* the root is selected or resolved first
* your render function is called to produce a new view
* that view is converted into DOM
* the root is replaced/hydrated/morphed
* directives are compiled
* later `setProps()` or `rerender()` runs that pipeline again

This is a **render again, then reconcile** model.

---

## **3.4 Combined flow diagram**

```text
MODERN PATH
(createComponent(...).mount or component(...).mount)
----------------------------------------------------
definition
  -> resolve props
  -> build ctx
  -> setup(ctx)
       -> state / methods / provide merged into ctx
  -> template(ctx)
       -> Node | Fragment | string | Promise
  -> optional style scope mount
  -> fill <slot> placeholders
  -> attach OR hydrate
  -> compileAll(root, ctx)
  -> mounted = true
  -> onMount hooks / plugin hooks

later:
  instance.update(nextProps)
    -> props signal replaced/resolved
    -> reactive readers of ctx.props update
    -> no full template rerun by default

later:
  instance.unmount()
    -> style scope detach
    -> directive unbind
    -> onUnmount hooks / plugin hooks
    -> mounted = false


COMPATIBILITY PATH
(mount(componentFactory, selectorOrElement, options))
-----------------------------------------------------
factory + mount target
  -> build legacy ctx
  -> call Factory.__setup(props, ctx)
  -> Promise? maybe suspense fallback first
  -> convert output to DOM/HTML
  -> project <slot> nodes
  -> process scoped styles
  -> replace OR hydrate root
  -> compileAll + applyDirectivesTree + compileOnBind
  -> mount hooks / plugin hooks

later:
  handle.setProps(patch)
    -> merge props
    -> rerun render pipeline
    -> morph/replace again

later:
  handle.rerender()
    -> rerun render pipeline

later:
  unmount(handle or root)
    -> dispose bindings/listeners/effects
```

---

# **4. Modern Runtime Lifecycle: `createComponent(...).mount(...)`**

This section describes the lifecycle that powers:

* `createComponent({...}).mount(...)`
* `component(...).mount(...)`

The same engine is used in both cases.

---

## **4.1 Factory creation**

When you call `createComponent(definition)`:

1. the definition object is validated
2. `definition.template` must exist and be a function
3. the component name is normalized
4. plugin hook `onBeforeCreate` may run
5. a scheduler is built from:

   * directive scheduler policy
   * `definition.scheduler` overrides

This is intentionally lightweight.

No DOM is touched yet.

---

## **4.2 Mount-time context creation**

When you later call:

```js
Factory.mount(target, props, children, runtime)
```

the runtime builds a component instance with:

* a generated `uid`
* an `isMounted` signal
* a `propsSig` signal
* normalized slots
* a provide/inject bag
* lifecycle hook arrays
* SSR initial state support
* a stable `ctx` object

The modern `ctx` includes:

| Capability             | Available on modern `ctx`                                               |
| ---------------------- | ----------------------------------------------------------------------- |
| Identity               | `name`, `uid`, `el`, `isMounted`                                        |
| Props                  | `ctx.props` getter                                                      |
| Slots                  | `ctx.slots`                                                             |
| Dependency injection   | `provide()`, `inject()`                                                 |
| Reactivity             | `signal`, `computed`, `effect`, `memo`, `batch`, `onCleanup`            |
| Lifecycle registration | `onError`, `onMount`, `onUnmount`, `onBeforeUpdate`, `onUpdate`         |
| Scheduling             | `schedule.setPolicy()`, `schedule.nextTick()`, `schedule.postMeasure()` |

---

## **4.3 `setup(ctx)` runs before `template(ctx)`**

This is a confirmed and important behavior.

If `definition.setup` exists, it runs **before** the template is materialized.

That means the template can safely rely on:

* `ctx.state`
* `ctx.methods`
* methods flattened directly onto `ctx`
* provided values
* setup-driven cleanup registration

### **What `setup()` may return**

The runtime looks for a returned object and merges these keys:

| Key         | Effect                                                                   |
| ----------- | ------------------------------------------------------------------------ |
| `state`     | Merged into `ctx.state`                                                  |
| `methods`   | Stored in `ctx.methods` and flattened onto `ctx` if names do not collide |
| `provide`   | Passed into `ctx.provide()`                                              |
| `onCleanup` | Registered with `onCleanup()`                                            |

---

### **Example**

```js
const Counter = createComponent({
  name: "Counter",
  setup(ctx) {
    const count = ctx.signal(0);
    const inc = () => count.set(count() + 1);

    return {
      state: { count },
      methods: { inc },
      provide: { counterName: "main" }
    };
  },
  template(ctx) {
    return html`
      <button r-on:click=${ctx.inc}>
        Count: ${ctx.state.count}
      </button>
    `;
  }
});
```

In this example:

* `ctx.state.count` exists by the time `template(ctx)` runs
* `ctx.inc` exists by the time `template(ctx)` runs
* the rendered button can immediately bind both

---

## **4.4 Template materialization**

The modern `template(ctx)` may return:

* `Node`
* `DocumentFragment`
* `HTMLElement`
* `string`
* `Promise` resolving to one of the above

The runtime then normalizes that result.

### **Important string behavior**

In the modern runtime:

# **a plain string result becomes a Text node**

It is **not** treated as HTML markup in this path.

```js
const TextOnly = createComponent({
  name: "TextOnly",
  template() {
    return "<strong>Not parsed as HTML here</strong>";
  }
});
```

This mounts as literal text, not a `<strong>` element.

---

> **Note**
>
> Tagged template output from `html\`...`` is different: that helper already returns DOM nodes/fragments, not a plain string.

---

## **4.5 Style scoping and slot filling**

Before final directive binding:

* `definition.style` can create a runtime CSS scope through `styleScope(...)`
* `<slot>` elements in the output are replaced from the provided slot map
* slot replacement happens **before** directive compilation

This is important because directives should see the final subtree, not placeholder slot nodes.

---

## **4.6 Attach vs hydrate**

The modern runtime supports two major attachment modes.

### **Normal mount**

The target receives the rendered subtree.

### **Hydrate**

If `runtime.hydrate === true`, the runtime asks the Live DOM adapter to attach listeners/effects to the **existing DOM** instead of rebuilding it.

There is also a specialized mode:

### **Children-only morph**

If `runtime.childrenOnly === true`, the target element keeps its own attributes while only its children are replaced/morphed.

---

## **4.7 Directive compilation**

After DOM insertion or hydration, the runtime calls:

```js
compileAll(root, ctx)
```

That is the moment when `r-*` directives and related binders are attached to the live subtree.

This compilation step is stored as `unbindAll` and later used during unmount.

---

## **4.8 Mounted state and lifecycle hooks**

Once the attach/hydrate wave completes:

* `mounted.set(true)` runs
* registered `onMount()` hooks run
* plugin hook `onMounted` runs

This happens after the DOM and directive pass are in place.

---

## **4.9 Prop updates in the modern runtime**

The returned instance has:

```js
instance.update(nextProps)
```

That method does **not** rerun the template.

Instead it:

1. runs `onBeforeUpdate` hooks and matching plugin hooks
2. resolves a **new props object**
3. writes it into `propsSig`
4. runs `onUpdate` hooks and plugin hooks

That means only DOM logic already bound reactively to `ctx.props` will update.

---

### **This is the rule to remember**

```js
// Snapshot only
html`<h1>${ctx.props.title}</h1>`

// Reactive
html`<h1>${() => ctx.props.title}</h1>`
```

The first one reads the prop once during template creation.

The second one reads the prop inside a reactive function hole.

That difference determines whether `instance.update(...)` changes the DOM.

---

## **4.10 Unmount in the modern runtime**

The modern instance exposes:

```js
instance.unmount()
```

That unmount is idempotent and performs teardown work such as:

* plugin `onBeforeUnmount`
* style scope detach
* directive unbinding
* lifecycle `onUnmount`
* mounted signal reset
* plugin `onUnmounted`

### **Important**

The implementation does **not** remove the rendered DOM nodes from the target automatically in this path.

It tears down behavior and lifecycle state.

The DOM may remain in place.

---

## **4.11 Error handling**

Errors flow through three levels:

1. registered local `onError()` handlers
2. plugin hook `onError`
3. `console.error(...)`

This means modern components can attach local error handling without silencing global/plugin diagnostics.

---

# **5. Compatibility Runtime Lifecycle: `mount(componentFactory, ...)`**

This section covers the exported top-level `mount(...)` helper from `mount.js`.

This is the compatibility pipeline.

---

## **5.1 What it expects**

The exported `mount(...)` expects:

* a valid root element or selector
* a factory created by `component(...)`

If the root cannot be resolved, it throws:

```js
"[component.mount] invalid mount target"
```

If the factory is not a compatible `component(...)` factory, it throws:

```js
"[component.mount] expected a ComponentFactory created by component()"
```

---

## **5.2 The legacy context shape**

The compatibility runtime builds a different `ctx`.

This is not the same object shape as the modern component context.

| Feature                 | Modern runtime ctx                                              | Compatibility runtime ctx         |
| ----------------------- | --------------------------------------------------------------- | --------------------------------- |
| Props                   | `ctx.props` getter backed by signal                             | `ctx.props` plain object          |
| DI read                 | `inject()`                                                      | `use()`                           |
| DI write                | `provide()`                                                     | `provide()`                       |
| Reactive helpers on ctx | Yes                                                             | No                                |
| Lifecycle hooks         | `onMount`, `onUnmount`, `onError`, `onBeforeUpdate`, `onUpdate` | `onMount`, `onUnmount`, `onError` |
| Event bus               | No built-in `emit/on` pair                                      | Yes: `emit()` and `on()`          |
| Schedule API            | object with methods                                             | string mode only                  |
| Root ref                | `ctx.el`                                                        | `ctx.root`                        |

---

> **Warning**
>
> A `component(name, render)` callback may see **different context capabilities** depending on whether you mount it with `.mount(...)` or exported `mount(...)`.
>
> Do not assume the two `ctx` shapes are interchangeable.

---

## **5.3 Render pipeline**

The compatibility runtime calls:

```js
Factory.__setup(ctx.props, ctx)
```

to produce the view.

That output may be:

* sync
* async
* node-like
* string-like

If it returns a promise and suspense mode is enabled with a `fallback` slot, the runtime can temporarily render the fallback first.

---

## **5.4 String behavior is different here**

In the compatibility runtime, string output is converted using a `<template>` element:

```js
tpl.innerHTML = v;
return tpl.content;
```

So here:

# **a plain string is treated as HTML markup**

That is a major behavioral difference from the modern runtime.

---

## **5.5 Slot projection**

The compatibility runtime replaces `<slot>` nodes by:

1. finding `<slot>` elements
2. selecting the matching slot producer
3. converting the produced value into DOM
4. replacing the `<slot>` node

This is a simple projection mechanism, not browser Shadow DOM slotting.

---

## **5.6 Scoped style processing**

If compatibility metadata marks the component as using scoped styles, the runtime calls `processScopedStyles(...)`.

That extracts inline scoped style blocks from the fragment and mounts a runtime style scope for the root.

---

## **5.7 Attach/hydrate and directive passes**

The compatibility runtime uses the Live DOM adapter for:

* replace
* hydrate
* morph-related behavior

After that it runs a directive pass in phases:

1. `compileAll(...)`
2. `applyDirectivesTree(...)`
3. `compileOnBind(...)`

This phased structure can yield between steps based on the active scheduler.

---

## **5.8 What updates do here**

The returned compatibility handle exposes:

* `rerender()`
* `setProps(patch)`

### **`setProps(patch)` behavior**

It merges the patch into existing props:

```js
ctx.props = Object.assign({}, ctx.props, patch || {})
```

Then it reruns the render pipeline.

### **`rerender()` behavior**

It reruns the render pipeline using the current props.

This is fundamentally different from modern `instance.update(nextProps)`.

---

## **5.9 Teardown**

Compatibility unmount/cleanup goes through the exported `unmount(...)` logic, which:

* fires unmount hooks
* calls plugin hooks
* disposes directive/listener/effect cleanup through `disposeNode(...)`

Like the modern path, this is primarily a teardown of behavior—not necessarily automatic element removal.

---

# **6. What Actually Causes DOM Updates**

This is the most practical section in the chapter.

Different update mechanisms exist in this module, and they are easy to mix up.

---

## **6.1 Modern runtime: updates happen through reactive readers**

In the modern runtime, DOM updates come from things that are already wired reactively.

Examples:

* signal getters inserted into `html` holes
* function holes in `html`
* function children in `h`
* reactive directives compiled with `compileAll`
* effects created in setup or child logic

### **Live examples**

```js
// Live because a signal is a function
html`<span>${ctx.state.count}</span>`

// Live because it is a function hole
html`<span>${() => ctx.props.name}</span>`

// Live because h() treats function children reactively
h("span", {}, ctx.state.count)
```

---

## **6.2 Modern runtime: what does NOT update by itself**

These patterns are snapshots:

```js
html`<span>${ctx.props.name}</span>`
html`<span>${props.name}</span>` // inside component(name, render)
```

Those expressions are evaluated during template creation.

If you later call `instance.update(...)`, the template is not rerun.

So those values do not automatically change.

---

## **6.3 The `props` argument vs `ctx.props` in `component(...).mount(...)`**

This is one of the easiest mistakes to make.

When you author with:

```js
component("Greeting", (props, ctx) => {
  return html`<h1>${() => ctx.props.name}</h1>`;
});
```

`ctx.props` is the right reactive source for the modern runtime.

Why?

Because the `props` argument is just the current value passed into the render callback at template creation time.

If later `instance.update(...)` replaces the prop object, that original `props` variable does not magically point at the new one.

---

### **Incorrect for later fine-grained updates**

```js
component("Greeting", (props) => {
  return html`<h1>${() => props.name}</h1>`;
});
```

### **Correct for later fine-grained updates**

```js
component("Greeting", (props, ctx) => {
  return html`<h1>${() => ctx.props.name}</h1>`;
});
```

---

## **6.4 Compatibility runtime: updates happen through rerendering**

In the compatibility runtime, `setProps()` and `rerender()` rerun the render function and reconcile the root again.

That means snapshot-style template expressions are fine there:

```js
component("Greeting", (props) => {
  return html`<h1>Hello ${props.name}</h1>`;
});
```

If you mount with exported `mount(...)`, later `setProps({ name: "Ada" })` causes a rerender, so the output changes.

---

## **6.5 Modern prop replacement vs compatibility prop merge**

Another critical difference:

| Update API                   | Behavior                                           |
| ---------------------------- | -------------------------------------------------- |
| `instance.update(nextProps)` | Replaces/resolves the prop object from `nextProps` |
| `handle.setProps(patch)`     | Merges `patch` into existing props                 |

### **Implication**

Modern path:

```js
inst.update({ title: "Updated" });
```

If your component had other props, they are re-resolved from defaults or omitted unless you pass them again.

Compatibility path:

```js
handle.setProps({ title: "Updated" });
```

Other existing props remain unless explicitly overwritten.

---

> **Tip**
>
> In the modern runtime, think of `update(nextProps)` as **“set the next prop bag”**, not **“patch the current one.”**

---

# **7. Scheduling & Non-Blocking Behavior**

This module’s component layer is intentionally cooperative.

Heavy work is pushed into scheduler-aware phases.

---

## **7.1 Scheduling modes**

Across the component stack, the dominant modes are:

* `microtask`
* `raf`
* `idle`

These are used by:

* mount phases
* directive compilation
* effect flushing
* style scoping
* plugin scheduling
* hydration/morph flows

---

## **7.2 Modern runtime scheduling**

The modern `ctx.schedule` object exposes:

* `setPolicy(opts)`
* `nextTick(fn)`
* `postMeasure(fn)`

This scheduler is built from directive scheduling defaults and any component-level scheduler override.

### **Meaning of the helpers**

| Helper            | Purpose                                                                     |
| ----------------- | --------------------------------------------------------------------------- |
| `nextTick(fn)`    | Schedule work in the current lane                                           |
| `postMeasure(fn)` | Run after layout/paint, using double `requestAnimationFrame` when available |
| `setPolicy(opts)` | Adjust the scheduler policy for this context                                |

---

## **7.3 Compatibility runtime scheduling**

The compatibility runtime stores the active scheduler mode on `ctx.schedule` as a string and uses yield points between render phases.

It also synchronizes scheduler policy into related subsystems such as:

* directives
* bindings
* deferred DOM behavior

---

## **7.4 Where the code actually yields**

| Phase                        | Non-blocking behavior                           |
| ---------------------------- | ----------------------------------------------- |
| `html()` hole binding        | Binds dynamic holes in batches                  |
| modern mount attach/hydrate  | Wrapped in `deferEffects(...)`                  |
| compatibility directive pass | Runs in phases with yields between them         |
| style scoping                | CSS rewriting and mounting are deferred/chunked |
| plugin runtime               | Own priority/lane scheduler                     |

---

## **7.5 Why this matters in practice**

The component layer is designed so that these operations do not have to happen as one giant blocking wave:

* mount
* hydrate
* rebind directives
* scope CSS
* attach events
* react to signal changes

That is the practical meaning of “non-blocking by default” in this module.

---

# **8. Quick Start — Modern Counter**

This is the best first example for new code.

It uses:

* `createComponent(...)`
* `setup(ctx)`
* signal state
* a method flattened onto `ctx`
* `html` with a reactive signal hole

```html
<div id="app"></div>

<script type="module">
  import {
    createComponent,
    html
  } from "/resources/assets/js/reactive/component/component.js";

  const Counter = createComponent({
    name: "Counter",

    setup(ctx) {
      const count = ctx.signal(0);
      const inc = () => count.set(count() + 1);

      return {
        state: { count },
        methods: { inc }
      };
    },

    template(ctx) {
      return html`
        <button r-on:click=${ctx.inc}>
          Count: ${ctx.state.count}
        </button>
      `;
    }
  });

  Counter.mount(document.getElementById("app"));
</script>
```

---

## **What happens here**

1. `setup(ctx)` runs first
2. `count` and `inc` are attached to the component context
3. `template(ctx)` returns DOM using `html`
4. the button is mounted
5. `r-on:click` is compiled
6. `${ctx.state.count}` is live because a signal is a function
7. clicking the button updates only the bound text node

---

## **Expected behavior**

Each click increments the displayed count without a full component rerender.

---

> **Tip**
>
> This is the cleanest mental model for new components:
>
> **state lives in signals, template holes read signals, handlers mutate signals.**

---

# **9. Quick Start — Modern Prop Updates with `instance.update(...)`**

This example demonstrates the most important rule of the modern runtime:

# **use a reactive reader when you want later prop updates to affect the DOM**

```html
<div id="greeting"></div>

<script type="module">
  import {
    createComponent,
    html
  } from "/resources/assets/js/reactive/component/component.js";

  const Greeting = createComponent({
    name: "Greeting",

    props: {
      name: { default: "World" }
    },

    template(ctx) {
      return html`
        <h1>${() => `Hello ${ctx.props.name}`}</h1>
      `;
    }
  });

  const inst = Greeting.mount(
    document.getElementById("greeting"),
    { name: "World" }
  );

  setTimeout(() => {
    inst.update({ name: "Ada" });
  }, 1000);
</script>
```

---

## **Why this updates**

The hole is a function:

```js
() => `Hello ${ctx.props.name}`
```

That function reads `ctx.props.name` reactively, so when `inst.update(...)` replaces the prop bag, the hole updates.

---

## **What would *not* work the same way**

```js
template(ctx) {
  return html`
    <h1>Hello ${ctx.props.name}</h1>
  `;
}
```

That reads the value once during initial template creation.

---

# **10. Quick Start — Legacy Selector Mount with `setProps()`**

This is the compatibility path.

Use it when selector-based mounting and rerender-style updates matter more than the fine-grained modern lifecycle.

```html
<div id="legacy-app"></div>

<script type="module">
  import {
    component,
    html,
    mount
  } from "/resources/assets/js/reactive/component/component.js";

  const Greeting = component("Greeting", (props) => {
    return html`
      <h1>Hello ${props.name}</h1>
    `;
  });

  const app = mount(Greeting, "#legacy-app", {
    props: { name: "World" }
  });

  setTimeout(() => {
    app.setProps({ name: "Ada" });
  }, 1000);
</script>
```

---

## **Why this still updates**

Here, `setProps()`:

1. merges the patch into current props
2. reruns the render function
3. replaces/morphs the rendered output
4. reruns the directive/binding pass

So snapshot-style `props.name` is totally acceptable in this path.

---

## **Why this is different from the modern path**

Because modern `instance.update(...)` does not rerun the template.

Legacy `handle.setProps(...)` does.

That is the core distinction.

---

# **11. Quick Start — Pure `h()` Without a Component**

You do not need a component factory to get reactive DOM behavior.

The entry surface also exposes `h()` and signal primitives directly.

```html
<div id="raw"></div>

<script type="module">
  import {
    h,
    signal
  } from "/resources/assets/js/reactive/component/component.js";

  const count = signal(0);

  const button = h(
    "button",
    {
      on: {
        click: () => count.set(count() + 1)
      }
    },
    "Clicks: ",
    count
  );

  document.getElementById("raw").appendChild(button);
</script>
```

---

## **What this shows**

* `h()` creates a real element directly
* event props are translated into `r-on:*` bindings internally
* function children are treated as live text bindings
* the signal itself can be used as a child because it is a function getter

This is a great fit for tiny widgets, utility UI, and progressive enhancement.

---

# **12. Common Lifecycle Gotchas**

These are the mistakes most likely to cause confusion.

---

## **12.1 `instance.update(...)` does not rerun the template**

Modern runtime:

```js
inst.update({ title: "New" });
```

This updates the props signal.

It does **not** rebuild the template automatically.

Use function holes, signals, or reactive directives for live updates.

---

## **12.2 `setProps(...)` and `update(...)` do not mean the same thing**

| API                          | Meaning                       |
| ---------------------------- | ----------------------------- |
| `instance.update(nextProps)` | Replace/resolve next prop bag |
| `handle.setProps(patch)`     | Merge patch and rerender      |

---

## **12.3 `component(...).mount(...)` and `mount(component(...), ...)` are not equivalent**

They differ in:

* ctx shape
* prop behavior
* selector support
* string handling
* rerender semantics

---

## **12.4 Plain strings are handled differently by the two runtimes**

| Runtime       | Plain string result  |
| ------------- | -------------------- |
| Modern        | Text node            |
| Compatibility | Parsed HTML fragment |

That difference matters for both safety and rendering expectations.

---

## **12.5 The `props` argument in `component(...).mount(...)` is not your reactive source**

For later updates in the modern runtime, prefer `ctx.props`, not the initially passed `props` argument inside reactive closures.

---

## **12.6 `createComponent(...).mount(...)` does not accept a selector string**

This works:

```js
Factory.mount(document.getElementById("app"));
```

This does not:

```js
Factory.mount("#app");
```

Selector strings belong to the compatibility `mount(...)` helper.

---

## **12.7 Unmounting tears down behavior, not necessarily DOM structure**

The modern `instance.unmount()` path does not automatically remove rendered DOM nodes from the target.

Compatibility `unmount(...)` also focuses on disposal/cleanup.

Plan DOM removal explicitly if your app requires it.

---

## **12.8 `slot(...)` is asynchronous by microtask**

The compatibility `slot(...)` helper returns a host immediately, then schedules mounting on the next microtask.

Do not assume the child component is already mounted synchronously at the moment `slot(...)` returns.

---

## **12.9 `<slot>` here is placeholder replacement, not Shadow DOM slotting**

The component runtime performs simple node projection into `<slot>` tags.

That is useful and practical, but it is not the browser’s native Shadow DOM slot lifecycle.

---

# **13. Chapter Summary**

This chapter gives you the runtime map you need before diving into the API details.

The main takeaways are:

* this module exposes **multiple execution styles**
* `component(...)` is a compatibility bridge, not a single fixed runtime
* the **modern path** is fine-grained and signal-driven
* the **compatibility path** is rerender/morph-oriented
* `instance.update(...)` and `handle.setProps(...)` have different semantics
* plain string handling differs between runtimes
* context shape differs between runtimes
* the safest starting point for new code is still:

# **`createComponent({ ... })` + signal-driven template bindings**

That combination matches the module’s most modern, most predictable lifecycle.

The rest of the documentation will now build on this mental model.

---

Reply: “Begin Chapter 3” to continue.

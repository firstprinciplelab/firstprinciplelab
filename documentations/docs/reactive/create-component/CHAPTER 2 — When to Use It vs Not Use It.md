# **RawNode Reactive — `createComponent.js` Documentation**

`Module:` `resources/assets/js/reactive/component/createComponent.js`

## **CHAPTER 2 — When to Use It vs Not Use It**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

Chapter 1 explained what `createComponent.js` is.

This chapter answers the practical question:

**“Is this the right module for the UI problem I am solving?”**

That matters, because `createComponent.js` is not a generic “component for everything” abstraction. It is designed for a very specific model:

* create a stable component context
* run `setup(ctx)` once
* materialize a template once
* mount or hydrate DOM
* compile directives
* let signals, effects, handlers, and direct DOM bindings keep the subtree alive afterward

That is a great fit for many RawNode Reactive components.

It is the wrong fit for others. 

---

# **2. The Default Recommendation**

Use these rules first:

| Need                                                      | Best choice                                         | Why                                                                                               |
| --------------------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| New component code                                        | `createComponent()`                                 | It is the primary factory and the clearest expression of the current runtime model                |
| Root-level naming symmetry                                | `createApp()`                                       | In this file it behaves like `createComponent()`; the difference is naming, not runtime semantics |
| Migration from older code                                 | `component()`                                       | Preserves the older `component(name, setupOrRender, options?)` authoring style                    |
| Re-render on every prop/state change                      | **Do not use this module as your main abstraction** | `update()` changes props and fires hooks, but does not rerun `template()`                         |
| HTML-string rendering as DOM                              | **Do not use this module for that**                 | Returned strings become `Text` nodes, not parsed HTML                                             |
| Fully synchronous “mount is complete right now” semantics | **Use carefully or use a different layer**          | DOM attach and directive compilation happen in a deferred wave                                    |

All three exports come from the same file, but they are **not equally opinionated**:

* `createComponent()` is the recommended modern entry point.
* `createApp()` is currently the same implementation shape.
* `component()` is a compatibility bridge. 

> **Tip**
> The best mental shortcut is this:
> **Use `createComponent()` when your UI can be mounted once and then updated fine-grained.**

---

# **3. When `createComponent()` Is the Right Tool**

## **3.1 You want a DOM-first component, not a virtual DOM render loop**

`createComponent()` works directly with native DOM outputs.

A component template may return:

* a `Node`
* a `DocumentFragment`
* an `HTMLElement`
* a `string`
* a `Promise` resolving to one of those

That makes it a strong choice for developers who want to stay close to browser primitives rather than authoring virtual node trees or compiler-dependent templates. 

### **Good fit**

```js
import { createComponent } from "/resources/assets/js/reactive/component/createComponent.js";

const Badge = createComponent({
    name: "Badge",
    template(ctx) {
        const el = document.createElement("span");
        el.className = "badge";
        el.textContent = ctx.props.label ?? "Untitled";
        return el;
    }
});

Badge.mount(document.getElementById("app"), { label: "New" });
```

### **Why this fits**

The component returns a real DOM node, mounts into a target, and does not depend on any rerendering engine.

---

## **3.2 You want `setup()` to prepare state and methods before first render**

Mounted instances run `setup(ctx)` **before** `template(ctx)`.

That is one of the file’s most useful guarantees.

It means your template can immediately read:

* `ctx.state`
* `ctx.methods`
* provided values from `setup()`

This is especially useful when the template is written to bind DOM once and let reactive state drive updates afterward. 

### **Good fit**

```js
import { createComponent } from "/resources/assets/js/reactive/component/createComponent.js";

const Counter = createComponent({
    name: "Counter",
    props: {
        start: { default: 0 }
    },

    setup(ctx) {
        const count = ctx.signal(ctx.props.start);

        return {
            state: { count },
            methods: {
                inc() {
                    count.set((v) => v + 1);
                }
            }
        };
    },

    template(ctx) {
        const button = document.createElement("button");
        const onClick = () => ctx.methods.inc();

        ctx.effect(() => {
            button.textContent = `Count: ${ctx.state.count()}`;
        });

        button.addEventListener("click", onClick);
        ctx.onUnmount(() => button.removeEventListener("click", onClick));

        return button;
    }
});

Counter.mount(document.getElementById("app"), { start: 2 });
```

### **Why this fits**

This component is not trying to rerun `template()` on every change.

It builds one button, then uses a signal and an effect to keep the button text current.

That is exactly the model this module is optimized for. 

---

## **3.3 You want fine-grained prop updates, not full rerenders**

`instance.update(nextProps)` resolves new props, fires update hooks, and updates the internal props signal.

That makes `createComponent()` a strong fit when your effects, handlers, or directives read `ctx.props` reactively.

It is **not** a good fit when your architecture expects “props changed, so rerun the entire template.” 

### **Good fit**

```js
import { createComponent } from "/resources/assets/js/reactive/component/createComponent.js";

const Greeting = createComponent({
    name: "Greeting",

    template(ctx) {
        const el = document.createElement("p");

        ctx.effect(() => {
            el.textContent = `Hello ${ctx.props.name ?? "world"}`;
        });

        return el;
    }
});

const inst = Greeting.mount(document.getElementById("app"), { name: "Ada" });

inst.update({ name: "Grace" });
```

### **Why this fits**

The effect reads `ctx.props.name`, so changing props updates the existing DOM node without rerunning `template()` manually. 

---

## **3.4 You want hydration-friendly, server-rendered islands**

This module explicitly supports a hydration path.

When `runtime.hydrate === true`, it delegates to the Live DOM adapter’s hydrate flow, then recompiles directives afterward. That makes it a good choice for progressively enhanced server-rendered UI where the goal is to **attach behavior to existing DOM** instead of replacing it.

### **Good fit scenarios**

* a server-rendered profile card that needs click handlers
* a Blade-rendered form that needs reactive directives after load
* a mostly static page with a few interactive islands

### **Also confirmed in the implementation**

The instance builder seeds `ctx.state` from:

* `runtime.ssr.state`
* or `runtime.initialState`

before `setup()` runs, using a shallow merge model. That is useful when a wrapper, router, or SSR layer already has initial client state ready. 

> **Note**
> `runtime.ssr` and `runtime.initialState` are read by the implementation, even though the public `mount()` JSDoc in this file only lists `parentCtx`, `hydrate`, and `childrenOnly`.
> Treat them as **code-confirmed runtime behavior**.

---

## **3.5 You want directives compiled after mount**

A component subtree is not “done” here when the DOM node exists.

After mount or hydrate, the module runs `compileAll(...)` against the relevant root. That makes `createComponent()` a good fit for directive-heavy UI where `r-*` bindings are expected to come alive after the DOM attach phase. 

### **Good fit scenarios**

* components returning DOM with `r-on`, `r-bind`, `r-model`, `r-show`, or `r-for`
* components authored alongside `html.js` or other directive-aware layers
* hydration flows where listeners and bindings must be reattached after server HTML is already on the page

---

## **3.6 You want lightweight lifecycle hooks and dependency injection**

The component context includes:

* `onMount`
* `onUnmount`
* `onBeforeUpdate`
* `onUpdate`
* `onError`
* `provide`
* `inject`

That makes this module a good fit when you need a small component runtime with explicit lifecycle and parent-child context sharing, but you do not want a much larger framework surface. 

### **Good fit scenarios**

* nested widgets sharing a theme or service through `provide()` / `inject()`
* DOM integrations that need `onMount()` for setup work
* teardown-sensitive code that should unregister listeners in `onUnmount()`

---

## **3.7 You want runtime scheduler control without building your own queue**

Each component context gets a scheduler helper with:

* `setPolicy(...)`
* `nextTick(...)`
* `postMeasure(...)`

Its base policy inherits from the directive scheduler policy and can be overridden with `definition.scheduler`. This is useful when component work should align with the rest of the framework’s cooperative scheduling model.

### **Good fit**

```js
const MeasureBox = createComponent({
    name: "MeasureBox",
    template(ctx) {
        const el = document.createElement("div");
        el.textContent = "Measure me";

        ctx.onMount(() => {
            ctx.schedule.postMeasure(() => {
                console.log(el.getBoundingClientRect());
            });
        });

        return el;
    }
});
```

---

## **3.8 You want scoped runtime CSS and you return a single element root**

If `definition.style` is present, the module lazily creates a style scope and mounts it on first mount when the resolved component root is an `Element`.

That makes `createComponent()` a good choice for self-contained widgets with a clear element root and local styling needs. The underlying style system is runtime-based, non-blocking, and CSP-aware.

### **Good fit**

```js
const Panel = createComponent({
    name: "Panel",
    style: `
        .title { font-weight: 700; }
    `,
    template() {
        const el = document.createElement("section");
        el.innerHTML = `<h2 class="title">Panel</h2>`;
        return el;
    }
});
```

> **Warning**
> In the current implementation, style scoping is mounted only when the resolved root for that instance is an actual `Element`.
> If your template returns a `DocumentFragment`, do not assume scoped CSS will be mounted automatically. 

---

## **3.9 You want async template materialization**

A template may return a `Promise`.

That makes the module a good fit for components whose initial DOM is resolved asynchronously, while still preserving the same mount/hydrate pipeline once the result arrives. 

### **Good fit**

```js
const AsyncText = createComponent({
    name: "AsyncText",
    async template() {
        await new Promise((r) => setTimeout(r, 10));
        return document.createTextNode("Loaded later");
    }
});
```

---

# **4. When `createApp()` Is Appropriate — and What It Is Not**

`createApp()` exists in this file, but in the provided source it is effectively a second copy of the `createComponent()` implementation.

So:

### **Use `createApp()` when**

* you want app-root naming that reads better in your codebase
* you prefer the semantic label “app” for your top-level component factory

### **Do not use `createApp()` because you expect**

* special root-only behavior
* a different lifecycle model
* different hydration semantics
* a different instance surface
* global app services not present in `createComponent()`

Those extra semantics are **not implemented in this file**. 

### **Example**

```js
import { createApp } from "/resources/assets/js/reactive/component/createComponent.js";

const App = createApp({
    name: "App",
    template() {
        const el = document.createElement("main");
        el.textContent = "App shell";
        return el;
    }
});

App.mount(document.getElementById("__app__"));
```

> **Note**
> In this module, `createApp()` is a naming choice, not a richer runtime.

---

# **5. When the Legacy `component()` Shim Is the Better Choice**

Use `component(name, setupOrRender, options?)` when you are:

* migrating older RawNode code
* keeping an established authoring style
* preserving callable factory ergonomics while still gaining `.mount()`

The shim wraps your older `(props, ctx)` function into a definition object and then delegates to `createComponent(...)`. That means its mounted behavior follows the newer runtime model. 

### **Good fit**

```js
import { component } from "/resources/assets/js/reactive/component/createComponent.js";

const Hello = component(
    "Hello",
    (props) => document.createTextNode(`Hello ${props.name ?? "world"}`),
    {
        props: ["name"]
    }
);

Hello.mount(document.getElementById("app"), { name: "RawNode" });
```

### **Important migration note**

The nearby JSDoc comment above `component()` is not fully aligned with the actual implementation.

The implementation forwards these options:

* `props`
* `style`
* `directives`
* `scheduler`
* `setup`
* `plugins`

So when migrating, trust the implementation surface, not the stale option comment. 

---

# **6. When You Should *Not* Use This Module**

## **6.1 Do not use it as a rerender-on-update component system**

This is the single biggest mismatch developers can run into.

`instance.update(nextProps)` does **not** rerun `template()`.

It only:

1. resolves new props
2. fires before-update hooks
3. updates the props signal
4. fires update hooks

So if your DOM only reflects props during the original `template()` call, it will stay stale. 

### **Anti-pattern**

```js
const Greeting = createComponent({
    name: "Greeting",
    template(ctx) {
        const el = document.createElement("p");
        el.textContent = `Hello ${ctx.props.name}`;
        return el;
    }
});

const inst = Greeting.mount(document.getElementById("app"), { name: "Ada" });
inst.update({ name: "Grace" });

// The paragraph does not automatically rerender.
```

### **Use a better pattern**

```js
const Greeting = createComponent({
    name: "Greeting",
    template(ctx) {
        const el = document.createElement("p");

        ctx.effect(() => {
            el.textContent = `Hello ${ctx.props.name}`;
        });

        return el;
    }
});
```

---

## **6.2 Do not use it when returned strings must become HTML**

Returned strings become `Text` nodes.

They are not parsed as markup.

That is a deliberate safety default and one of the file’s core design decisions. 

### **Anti-pattern**

```js
const Htmlish = createComponent({
    name: "Htmlish",
    template() {
        return "<strong>Unsafe?</strong>";
    }
});
```

### **Actual behavior**

The user sees the literal text:

```text
<strong>Unsafe?</strong>
```

### **Choose another path when**

* you truly need HTML parsing
* your content is markup, not text
* your authoring flow depends on HTML-string templating

> **Safety note**
> This default is a feature, not a limitation. It prevents accidental HTML injection at the component boundary.

---

## **6.3 Do not use it when you need strict prop enforcement**

`resolveProps(...)` is intentionally loose:

* array-form props become `undefined` when absent
* object-form props can define defaults
* validators only warn; they do not throw
* extra incoming keys are preserved and copied through

That is convenient for flexible components, but it is not a strict schema system. 

### **Anti-pattern**

```js
const Avatar = createComponent({
    name: "Avatar",
    props: {
        size: {
            default: 48,
            validate: (v) => Number.isInteger(v) && v > 0
        }
    },
    template(ctx) {
        const el = document.createElement("div");
        el.textContent = String(ctx.props.size);
        return el;
    }
});

Avatar.mount(document.getElementById("app"), {
    size: -1,
    unexpected: "still passed through"
});
```

### **Actual behavior**

* invalid `size` can warn
* mount still continues
* `unexpected` still appears in `ctx.props`

Choose a different validation layer if hard failure matters.

---

## **6.4 Do not use it when you require mount completion to be synchronous**

The attach/hydrate/compile phase is wrapped in `deferEffects(...)`, so the component’s DOM work is intentionally scheduled into a deferred wave rather than guaranteed complete in the same synchronous stack frame that called `mount()`.

### **Anti-pattern**

```js
const inst = MyComponent.mount(target);
console.log(target.querySelector(".child")); // fragile assumption
```

### **Better pattern**

Use:

* `ctx.onMount(...)`
* `ctx.schedule.nextTick(...)`
* `ctx.schedule.postMeasure(...)`

when you need work that runs after attachment or after layout/paint.

---

## **6.5 Do not use it when unmount must physically remove DOM**

`unmount()` in this file is a cleanup operation.

It:

* runs plugin unmount taps
* unmounts scoped styles when applicable
* unbinds directives and handlers through the returned unbind function
* runs lifecycle unmount hooks
* flips `isMounted` back to `false`

It does **not** remove the DOM subtree from the target by itself. 

> **Warning**
> If your mental model is “unmount means remove these nodes from the DOM,” this file does not do that for you.

This is a good reason **not** to use it as your only abstraction for ephemeral DOM that must disappear automatically on teardown.

---

## **6.6 Do not use the callable preview path when your template depends on `setup()`**

This is a subtle but extremely important rule.

The factory’s `__call__(props, children)` path uses `makeFakeCtx(...)`.

The legacy callable returned by `component()` also uses a fake context when invoked directly as a function.

That fake context is **not** a mounted instance and does **not** run `setup()`. So preview/callable execution is only safe for templates that do not depend on setup-populated state or methods. 

### **Anti-pattern**

```js
const BrokenPreview = createComponent({
    name: "BrokenPreview",
    setup(ctx) {
        return {
            state: {
                count: ctx.signal(0)
            }
        };
    },
    template(ctx) {
        return document.createTextNode(String(ctx.state.count()));
    }
});

// Calling the preview path is not equivalent to mounting:
BrokenPreview.__call__();
```

### **Why this is wrong**

The fake context used by the callable path does not reproduce the real mount pipeline.

Use `mount()` for anything that relies on:

* `setup()`
* lifecycle hooks
* real `ctx.state`
* real `ctx.methods`
* style scoping
* hydration
* directive compilation

---

## **6.7 Do not assume `definition.directives` or `definition.plugins` change runtime behavior here**

The definition shape and legacy shim both mention fields like:

* `directives`
* `plugins`

But the core `createComponent()` / `createApp()` mount logic in this file does not branch on those fields directly.

So do not choose this module expecting those per-definition fields to automatically alter mount behavior in this file alone. 

> **Note**
> That does not mean those fields are useless in the wider stack.
> It means this file itself does not consume them directly in the core mount path.

---

## **6.8 Do not choose it for fragment-root + scoped-style authoring unless you accept the caveat**

If your template returns a `DocumentFragment`, the current style-scope mount gate checks for an element root before mounting scoped styles.

So fragment-root components are a poor fit when runtime scoped CSS is a hard requirement. 

---

# **7. Scenario Matrix**

## **7.1 Common Scenarios**

| Scenario                                                                 | Recommendation                                   | Why                                                                           |
| ------------------------------------------------------------------------ | ------------------------------------------------ | ----------------------------------------------------------------------------- |
| Small interactive widget inside a server-rendered page                   | **Use `createComponent()`**                      | Hydration and post-attach directive compilation are built into the mount flow |
| Fine-grained counter/form element that updates small DOM parts           | **Use `createComponent()`**                      | Signals/effects fit the “mount once, update live” model                       |
| Root shell component where you want “App” naming                         | **Use `createApp()` if you like the label**      | Same runtime model in the current source                                      |
| Existing legacy component code already written as `(props, ctx) => view` | **Use `component()`**                            | Lowest-friction migration path                                                |
| Component that should rerender its whole template whenever props change  | **Do not use this as-is**                        | `update()` does not rerun `template()`                                        |
| Template that returns raw HTML strings                                   | **Do not use this as-is**                        | Strings become text, not DOM                                                  |
| Need strict prop schemas with hard runtime rejection                     | **Use another validation layer**                 | Validation only warns; extras pass through                                    |
| Need teardown to physically delete mounted DOM                           | **Use another layer or remove DOM yourself**     | `unmount()` cleans up but does not remove nodes                               |
| Need preview-only render without real mount                              | **Use callable preview only for pure templates** | Fake context skips `setup()` and mounted behavior                             |
| Need local runtime CSS on a single-root widget                           | **Use `createComponent()`**                      | Scoped style path is built in for element-root cases                          |

---

## **7.2 “Yes / No” Quick Filter**

### **Use this module when your answer is mostly “yes”**

* Do I want to mount real DOM, not virtual DOM?
* Can I update the component through signals, effects, directives, or handlers after the first render?
* Do I want setup-time state and methods before template execution?
* Do I want lifecycle hooks and lightweight provide/inject?
* Do I benefit from hydration or directive compilation after attach?

### **Do not use this module as your primary abstraction when your answer is mostly “yes” here instead**

* Do I expect full rerendering on `update()`?
* Do I need string HTML to become parsed DOM automatically?
* Do I require strict prop validation with hard failures?
* Do I need `unmount()` to remove DOM nodes?
* Do I need preview/callable execution to behave exactly like a mounted component?

---

# **8. Examples: Good Choice vs Bad Choice**

## **8.1 Good Choice — Preserve a wrapper element and replace only its children**

This module supports a `childrenOnly` runtime mode for the mount path.

That is a good fit when the target element’s attributes, identity, or host semantics must stay intact while its inner content is refreshed. 

```js
const CardBody = createComponent({
    name: "CardBody",
    template() {
        const frag = document.createDocumentFragment();
        const p = document.createElement("p");
        p.textContent = "Only my children replace the target contents";
        frag.appendChild(p);
        return frag;
    }
});

CardBody.mount(
    document.getElementById("card"),
    {},
    {},
    { childrenOnly: true }
);
```

---

## **8.2 Good Choice — Legacy migration without rewriting everything**

```js
const LegacyHello = component(
    "LegacyHello",
    (props) => {
        const el = document.createElement("div");
        el.textContent = `Hello ${props.name ?? "world"}`;
        return el;
    },
    {
        props: ["name"]
    }
);

LegacyHello.mount(document.getElementById("app"), { name: "Migration path" });
```

This is exactly the kind of case the shim exists for. 

---

## **8.3 Bad Choice — Expecting `update()` to rebuild the view**

```js
const StaticGreeting = createComponent({
    name: "StaticGreeting",
    template(ctx) {
        const el = document.createElement("div");
        el.textContent = ctx.props.name;
        return el;
    }
});

const inst = StaticGreeting.mount(document.getElementById("app"), { name: "Ada" });
inst.update({ name: "Grace" }); // does not rebuild the DOM node
```

Bad fit.

The template wrote text once, and nothing reactive was attached afterward. 

---

## **8.4 Bad Choice — Using direct callable mode for setup-driven components**

```js
const NeedsSetup = component(
    "NeedsSetup",
    (props, ctx) => {
        // This function is okay for mounted use,
        // but direct callable preview is not equivalent to real mounting.
        return document.createTextNode(String(props.name ?? "x"));
    },
    {
        setup(ctx) {
            return {
                state: {
                    ready: ctx.signal(true)
                }
            };
        }
    }
);

// NeedsSetup() is not a full mount pipeline.
```

Bad fit when preview must mirror mounted behavior. 

---

# **9. Edge Cases and Gotchas**

## **9.1 `createApp()` is not “more app-like” here**

Confirmed in the provided source. It is not a bigger container or a different runtime tier. 

## **9.2 Unmount is cleanup, not DOM deletion**

Treat it as “stop this component from being live,” not “erase its DOM.” 

## **9.3 Preview paths are intentionally incomplete**

They are useful for legacy or tooling-oriented preview behavior, but not as a replacement for real mounting. 

## **9.4 Prop validation is advisory**

Validators warn, they do not block execution. 

## **9.5 Scheduler-aware mount means delayed assumptions are safer**

Use lifecycle hooks or scheduler helpers when timing matters.

---

# **10. Performance Notes for the Decision**

From a selection standpoint, `createComponent()` is strongest when you want performance characteristics like these:

* one initial materialization step
* cheap prop propagation through signals
* no required full rerender loop
* deferred mount/hydration work that avoids doing everything in one blocking synchronous wave
* scheduler alignment with the directive layer

That makes it especially appealing for:

* interactive islands
* medium-sized widgets
* pages with many small components
* directive-heavy DOM where full rerendering would be wasteful

It is weaker when your intended architecture repeatedly reconstructs the entire subtree on each state change, because that is not the model this file is built around.

---

# **11. Security and Safety Notes for the Decision**

From a “should I use this?” perspective, one of the strongest reasons **to** use this module is its conservative default behavior:

* returned strings are text, not HTML
* hydration aims to attach behavior rather than clobber existing DOM
* scoped style support exists in a runtime layer designed with CSP and sanitization concerns in mind

That makes the module a strong fit for codebases that value safe defaults and explicit opt-ins.

The same behavior is also a reason **not** to use it when your authoring flow fundamentally depends on implicit HTML parsing from strings.

---

# **12. Summary**

Use `createComponent()` when you want:

* a real DOM component
* setup before template
* fine-grained updates after first render
* hydration-friendly behavior
* directive compilation after attach
* small, explicit lifecycle and context primitives

Use `createApp()` only as a naming choice in the current file.

Use `component()` when preserving older call shapes matters.

Do **not** use this module as-is when you need:

* rerender-on-update
* parsed HTML from string returns
* strict prop enforcement
* synchronous mount completion guarantees
* DOM removal on unmount
* preview paths that behave exactly like mounted instances

That decision line is the key to getting joy out of this module instead of fighting it. 

---

**Reply: “Begin Chapter 3” to continue.**

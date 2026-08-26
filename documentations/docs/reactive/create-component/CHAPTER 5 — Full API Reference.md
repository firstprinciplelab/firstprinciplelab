# **RawNode Reactive — `createComponent.js` Documentation**

`Module:` `resources/assets/js/reactive/component/createComponent.js`

## **CHAPTER 5 — Full API Reference**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter is the **authoritative API contract** for `createComponent.js`.

It documents:

* every public export
* every stable returned surface
* the real behavior of `mount()`, `update()`, `unmount()`, and `__call__()`
* the actual `ComponentContext` shape you can depend on
* code-truth quirks where the JSDoc comments and runtime behavior do not fully match

The module exports exactly three public entry points:

* `createComponent(definition)`
* `createApp(definition)`
* `component(name, setupOrRender, options?)`

The exported surface is intentionally small, but the returned factory and instance handles are part of the practical API you will use every day.  

---

# **2. Public API Inventory**

## **2.1 Export Table**

| Export            | Type     | Purpose                                                                      | Stable? |
| ----------------- | -------- | ---------------------------------------------------------------------------- | ------- |
| `createComponent` | function | Primary component factory                                                    | Yes     |
| `createApp`       | function | App-named factory with the same current runtime shape as `createComponent()` | Yes     |
| `component`       | function | Legacy compatibility shim returning a callable factory with `.mount`         | Yes     |

The source validates `createComponent()` and `createApp()` definitions the same way, and `component()` delegates into `createComponent()` after adapting the legacy call shape.   

---

## **2.2 Returned Surfaces You Will Actually Use**

### **Factory surface (`createComponent()` / `createApp()`)**

| Member     | Type     | Purpose                                                           | Stable? |
| ---------- | -------- | ----------------------------------------------------------------- | ------- |
| `mount`    | function | Creates and mounts a fresh instance                               | Yes     |
| `__call__` | function | Preview/legacy-compatible template call path using a fake context | Yes     |
| `name`     | getter   | Returns the normalized component name                             | Yes     |

### **Mounted instance surface**

| Member    | Type     | Purpose                                                  | Stable? |
| --------- | -------- | -------------------------------------------------------- | ------- |
| `update`  | function | Resolves and pushes a new props object into the instance | Yes     |
| `unmount` | function | Cleans up the live instance                              | Yes     |
| `el`      | getter   | Returns the instance root reference                      | Yes     |
| `ctx`     | getter   | Returns the stable component context                     | Yes     |

### **Legacy callable surface (`component(...)`)**

| Member            | Type     | Purpose                                      | Stable? |
| ----------------- | -------- | -------------------------------------------- | ------- |
| callable function | function | Preview-style call path for legacy authoring | Yes     |
| `.mount`          | function | Delegates to the new mount implementation    | Yes     |
| `.__rnr`          | object   | Legacy metadata `{ name, options }`          | Yes     |
| `.__setup`        | function | Original legacy render/setup function        | Yes     |

The returned legacy callable keeps migration friction low, but it is still important to remember that calling it directly is **not** the same as mounting a real instance.  

---

# **3. Shared Type Reference**

## **3.1 `ScheduleMode`**

```ts
type ScheduleMode = "microtask" | "raf" | "idle";
```

This is the scheduler vocabulary used by the component-local scheduler helper and by the directive scheduler policy. The directive policy itself stores `{ mode, budgetMs }`, while the component-local `schedule.setPolicy(...)` API accepts `{ mode, sliceMs }`. That mismatch matters and is documented later in this chapter. 

---

## **3.2 `ComponentDefinition`**

```ts
type ComponentDefinition = {
    name?: string;
    template: (ctx: ComponentContext) =>
        | Node
        | DocumentFragment
        | HTMLElement
        | string
        | Promise<Node | DocumentFragment | HTMLElement | string>;
    setup?: (ctx: ComponentContext) => {
        state?: any;
        methods?: any;
        provide?: Record<string, any>;
    } | void;
    props?: string[] | Record<string, { default?: any; validate?: (v: any) => boolean }>;
    slots?: string[];
    style?: string | (() => string);
    directives?: boolean | Record<string, any>;
    scheduler?: { mode?: ScheduleMode; sliceMs?: number };
    plugins?: any[];
};
```

### **Definition Option Table**

| Option       | Type                     |                         Default | Meaning                                                          | Notes                                                           |
| ------------ | ------------------------ | ------------------------------: | ---------------------------------------------------------------- | --------------------------------------------------------------- |
| `name`       | `string`                 |                   `"Component"` | Logical component name                                           | Used for instance metadata and error labels                     |
| `template`   | `function`               |                        required | Produces the initial view                                        | Must be a function or factory creation throws                   |
| `setup`      | `function`               |                     `undefined` | Prepares state, methods, and provided values before first render | Runs before `template()`                                        |
| `props`      | `string[] \| object`     |                     `undefined` | Prop schema / prop resolution rule                               | Behavior differs by array vs object vs omitted                  |
| `slots`      | `string[]`               |                     `undefined` | Declared slot names                                              | ⚠️ Accepted in the typedef, but not read by this file’s runtime |
| `style`      | `string \| () => string` |                     `undefined` | Runtime-scoped CSS source                                        | Scoped in `attr` mode when the resolved root is an `Element`    |
| `directives` | `boolean \| object`      |                     `undefined` | Directive-related pass-through field                             | ⚠️ Accepted but not consumed directly by this file              |
| `scheduler`  | `{ mode?, sliceMs? }`    | inherited from directive policy | Scheduler hint for the component context                         | `mode` is honored; initial `sliceMs` has a code-truth quirk     |
| `plugins`    | `Array<any>`             |                     `undefined` | Plugin-related pass-through field                                | ⚠️ Accepted but not consumed directly by this file              |

The definition shape comes from the JSDoc in `createComponent.js`, but the runtime only directly reads `name`, `template`, `setup`, `props`, `style`, and `scheduler`. `slots`, `directives`, and `plugins` are accepted fields in the shape, yet this file does not branch on them during mount. 

---

## **3.3 Prop Resolution Modes**

This module has **three distinct prop behaviors**, depending on the shape of `definition.props`.

| `definition.props` form | Behavior                                                                                                         |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `undefined`             | Loose mode: all incoming keys are preserved                                                                      |
| `string[]`              | Whitelist mode: only listed keys are returned; absent keys become `undefined`; extra incoming keys are discarded |
| object spec             | Hybrid mode: declared keys get defaults and optional validation, **and extra incoming keys are still preserved** |

### **Object Prop Rule Table**

| Rule field | Type       |     Default | Meaning                                          | Notes                                                                                 |
| ---------- | ---------- | ----------: | ------------------------------------------------ | ------------------------------------------------------------------------------------- |
| `default`  | `any`      | `undefined` | Value used when the incoming prop key is missing | Applied per key                                                                       |
| `validate` | `function` | `undefined` | Advisory validator for incoming values           | Runs only when the key exists in incoming props; invalid values warn but do not throw |

> **Warning**
> Object-form prop specs are **not strict schemas**. Extra incoming keys still pass through.

> **Note**
> Array-form prop specs are stricter than object-form specs in one specific way: extras are dropped.

This behavior comes directly from `resolveProps(...)` in the source. 

---

## **3.4 `ComponentContext`**

The JSDoc typedef exposes most of the context shape, but the runtime adds two important fields that the typedef omits: `state` and `methods`. The table below documents the **actual runtime surface**. 

| Field                      | Type                           | Meaning                                       | Notes                                                            |
| -------------------------- | ------------------------------ | --------------------------------------------- | ---------------------------------------------------------------- |
| `name`                     | `string`                       | Normalized component name                     | Stable per instance                                              |
| `uid`                      | `string`                       | Generated instance id                         | Generated by `newUid()`                                          |
| `el`                       | `Element \| null`              | Element reference for the live instance       | Falls back to the mount target when possible                     |
| `isMounted`                | signal-like getter/setter      | Mount status signal                           | Starts `false`, becomes `true` after deferred attach/compile     |
| `props`                    | getter                         | Current resolved props object                 | Backed by a signal                                               |
| `slots`                    | `Record<string, () => Node[]>` | Normalized slot producers                     | Always callable getters                                          |
| `state`                    | `object`                       | Runtime state bag                             | ✅ Confirmed in runtime, omitted from the typedef                 |
| `methods`                  | `object`                       | Runtime method bag                            | ✅ Confirmed in runtime, omitted from the typedef                 |
| `provide(key, value)`      | function                       | Stores a provided value in the instance bag   | Child instances inherit through `parentCtx.__bag`                |
| `inject(key, fallback?)`   | function                       | Reads from the bag chain with caching         | Resolved fallback/parent value is cached locally                 |
| `signal`                   | function                       | Reactive signal creator from `effect-shim.js` | Exposed directly on context                                      |
| `computed`                 | function                       | Reactive derived getter                       | Exposed directly on context                                      |
| `effect`                   | function                       | Reactive effect creator                       | Returns a disposer from `effect-shim.js`                         |
| `memo`                     | function                       | Memoized getter helper                        | Exposed directly on context                                      |
| `batch`                    | function                       | Batched reactive update helper                | Exposed directly on context                                      |
| `onCleanup`                | function                       | Reactive cleanup registrar                    | See quirk note later in this chapter                             |
| `onError(fn)`              | function                       | Registers local error handlers                | Invoked by `bubbleError(...)`                                    |
| `onMount(fn)`              | function                       | Registers mount callbacks                     | Fired after attach and directive compilation                     |
| `onUnmount(fn)`            | function                       | Registers teardown callbacks                  | Fired during `unmount()`                                         |
| `onBeforeUpdate(fn)`       | function                       | Registers pre-update callbacks                | Fired synchronously inside `instance.update()`                   |
| `onUpdate(fn)`             | function                       | Registers post-props-update callbacks         | Fired synchronously after props replacement                      |
| `schedule.setPolicy(opts)` | function                       | Changes the component-local scheduler policy  | Accepts `{ mode?, sliceMs? }`                                    |
| `schedule.nextTick(fn)`    | function                       | Schedules work in the active lane             | Uses microtask / `requestAnimationFrame` / `requestIdleCallback` |
| `schedule.postMeasure(fn)` | function                       | Runs work after layout/paint                  | Uses double-rAF when available                                   |

The context directly exposes the reactivity primitives imported from `effect-shim.js`, whose `effect()` API returns a disposer and whose `deferEffects()` API batches and flushes work in a cooperative way.  

---

# **4. `createComponent(definition)`**

## **4.1 Signature**

```js
import { createComponent } from "/resources/assets/js/reactive/component/createComponent.js";

const factory = createComponent(definition);
```

### **Inferred Contract**

```ts
function createComponent(definition: ComponentDefinition): {
    mount(
        target: Element | DocumentFragment,
        props?: Record<string, any>,
        children?: Record<string, any>,
        runtime?: {
            parentCtx?: ComponentContext;
            hydrate?: boolean;
            childrenOnly?: boolean;
            // Code-confirmed but omitted from the JSDoc:
            initialState?: object;
            ssr?: { state?: object };
        }
    ): {
        update(nextProps?: Record<string, any>): void;
        unmount(): void;
        readonly el: Element | DocumentFragment | null;
        readonly ctx: ComponentContext;
    };

    __call__(
        props?: Record<string, any>,
        children?: Record<string, any>
    ): any;

    readonly name: string;
}
```

Factory creation validates that `definition` is an object and that `definition.template` is a function. It then precomputes a scheduler from the directive policy plus `definition.scheduler`, and triggers the `onBeforeCreate` plugin hook if plugins are installed. 

---

## **4.2 Parameters**

| Parameter    | Type                  | Required? | Meaning                          |
| ------------ | --------------------- | --------- | -------------------------------- |
| `definition` | `ComponentDefinition` | Yes       | Full component definition object |

For the fields inside `definition`, use the `ComponentDefinition` table above.

---

## **4.3 Return Value**

`createComponent()` returns a **factory object**, not a mounted instance.

That factory exposes:

* `mount(...)`
* `__call__(...)`
* `name`

The heavy work happens later, inside `mount(...)`. Factory creation itself does not touch the DOM, which keeps it import-safe in Node/SSR environments. Actual DOM requirements begin when `mount()` runs. 

---

## **4.4 Throws / Errors**

### **Throws immediately**

* `TypeError` if `definition` is missing or not an object
* `TypeError` if `definition.template` is not a function

### **Throws later, at mount time**

* `Error` if `mount()` is called without a DOM environment

### **Non-fatal runtime errors**

* `setup()` failures are routed through the instance error channel
* async template rejections are caught and routed through the same error channel
* local `ctx.onError(...)` handlers run first, then plugin `onError` hooks, then `console.error(...)`

The error flow is explicit and layered rather than silent.  

---

## **4.5 Side Effects**

Creating the factory has these side effects:

* invokes `_callPlugins("onBeforeCreate", definition)` if available
* reads the current directive scheduler policy
* stores a lazy `scopeFactory` reference for later CSS scoping

Mounting through the factory later adds more side effects:

* DOM insertion, morphing, or hydration
* directive compilation through `compileAll(...)`
* lifecycle hook registration and dispatch
* optional style scope creation and mount
* plugin hook dispatch at multiple lifecycle moments

The directive compiler returns an `unbindAll` function that the instance stores and later calls during `unmount()`.  

---

## **4.6 Runtime Environment**

| Operation                     | Environment                                                                    |
| ----------------------------- | ------------------------------------------------------------------------------ |
| `createComponent(definition)` | SSR-safe / import-safe                                                         |
| `factory.__call__(...)`       | Depends on your template code; no DOM attach is required by the factory itself |
| `factory.mount(...)`          | Browser DOM required                                                           |
| returned instance methods     | Browser DOM instance lifecycle                                                 |

> **Note**
> “Import-safe on SSR” does **not** mean “fully mountable on SSR.” It means you can define factories without touching the DOM at import time.

---

## **4.7 Example 1 — Minimal Reactive Label**

```js
import { createComponent } from "/resources/assets/js/reactive/component/createComponent.js";

const root = document.createElement("div");
document.body.appendChild(root);

const NameTag = createComponent({
    name: "NameTag",
    props: {
        name: { default: "world" }
    },
    template(ctx) {
        const el = document.createElement("p");

        const stop = ctx.effect(() => {
            el.textContent = `Hello ${ctx.props.name}`;
        });

        ctx.onUnmount(stop);

        return el;
    }
});

const inst = NameTag.mount(root, { name: "Ada" });

setTimeout(() => {
    inst.update({ name: "Grace" });
}, 1000);
```

### **What this proves**

* `createComponent()` returns a factory
* `template(ctx)` runs once
* `update()` works only because the DOM is bound reactively through `ctx.effect(...)`

The effect-disposer pattern here is important because `effect()` returns a cleanup function from `effect-shim.js`. 

---

## **4.8 Example 2 — Async Template**

```js
import { createComponent } from "/resources/assets/js/reactive/component/createComponent.js";

const root = document.createElement("div");
document.body.appendChild(root);

const AsyncCard = createComponent({
    name: "AsyncCard",
    async template() {
        await new Promise((resolve) => setTimeout(resolve, 50));

        const el = document.createElement("article");
        el.textContent = "Loaded asynchronously";
        return el;
    }
});

const inst = AsyncCard.mount(root);

console.log("Returned immediately:", inst.ctx.isMounted()); // false at first
```

### **What this proves**

* `template()` may return a `Promise`
* `mount()` returns the instance **before** async attach completes
* the actual DOM attach happens later in a deferred wave

That deferred behavior exists because the attach phase runs inside `deferEffects(...)`. 

---

# **5. Factory Surface Reference**

## **5.1 `factory.mount(target, props?, children?, runtime?)`**

### **Signature**

```js
const inst = factory.mount(target, props, children, runtime);
```

### **Parameter Table**

| Parameter  | Type                          | Required? | Meaning                  | Notes                                                                        |
| ---------- | ----------------------------- | --------- | ------------------------ | ---------------------------------------------------------------------------- |
| `target`   | `Element \| DocumentFragment` | Yes       | Mount target             | `mount()` throws only when no DOM exists, not for every invalid target shape |
| `props`    | `Record<string, any>`         | No        | Incoming props object    | Resolved by `resolveProps(...)`                                              |
| `children` | `Record<string, any>`         | No        | Slot map                 | Runtime accepts functions, arrays, or single values and normalizes them      |
| `runtime`  | `object`                      | No        | Runtime mounting options | Some fields are code-confirmed but omitted from the JSDoc                    |

### **Runtime Option Table**

| Option         | Type                 |     Default | Meaning                                            | Notes                                        |
| -------------- | -------------------- | ----------: | -------------------------------------------------- | -------------------------------------------- |
| `parentCtx`    | `ComponentContext`   | `undefined` | Parent context for provide/inject inheritance      | Child bag inherits from `parentCtx.__bag`    |
| `hydrate`      | `boolean`            |     `false` | Hydrate existing DOM instead of replacing children | Uses the Live DOM adapter hydrate path       |
| `childrenOnly` | `boolean`            |     `false` | Replace only the target’s children                 | Preserves target element attributes/identity |
| `initialState` | `object`             | `undefined` | Initial state seed for `ctx.state`                 | ✅ Runtime-supported, omitted from the JSDoc  |
| `ssr`          | `{ state?: object }` | `undefined` | SSR state seed for `ctx.state`                     | ✅ Runtime-supported, omitted from the JSDoc  |

`runtime.initialState` and `runtime.ssr.state` are both merged shallowly into `ctx.state` before `setup()` runs. That is real runtime behavior even though the `mount()` JSDoc only lists `parentCtx`, `hydrate`, and `childrenOnly`. 

---

## **5.2 Mount Return Value**

`mount(...)` returns an **instance handle** immediately.

### **Instance Table**

| Member               | Type     | Purpose                            | Notes                                                                                   |
| -------------------- | -------- | ---------------------------------- | --------------------------------------------------------------------------------------- |
| `update(nextProps?)` | function | Replaces the resolved props object | Does not rerun `template()`                                                             |
| `unmount()`          | function | Cleans up the instance             | Idempotent; does not remove DOM nodes                                                   |
| `el`                 | getter   | Root reference                     | ⚠️ Runtime may return a `DocumentFragment` even though the JSDoc says `Element \| null` |
| `ctx`                | getter   | Stable component context           | Primary runtime API surface                                                             |

---

## **5.3 `instance.update(nextProps?)`**

### **Signature**

```js
inst.update(nextProps);
```

### **Behavior**

`update()` does exactly this:

1. resolves the next props with `resolveProps(...)`
2. runs plugin `onBeforeUpdate`
3. runs all local `onBeforeUpdate` hooks
4. replaces the props signal value
5. runs all local `onUpdate` hooks
6. runs plugin `onUpdated`

### **What it does *not* do**

* does not rerun `setup()`
* does not rerun `template()`
* does not rebuild the subtree

### **Return value**

`undefined`

### **Side effects**

* can trigger reactive effects that read `ctx.props`
* can fire lifecycle hooks synchronously

### **Important nuance**

If you call:

```js
inst.update();
```

the runtime treats that as `nextProps || {}` and resolves props again from an empty object. That means defaults may be re-applied and array-form prop specs may reset listed keys back to `undefined`.

---

## **5.4 `instance.unmount()`**

### **Signature**

```js
inst.unmount();
```

### **Behavior**

`unmount()` is a cleanup routine.

It:

* bails out immediately if `isMounted()` is already `false`
* runs plugin `onBeforeUnmount`
* unmounts the style scope when present
* calls the stored `unbindAll()` cleanup from `compileAll(...)`
* runs local `onUnmount` hooks
* flips `isMounted` back to `false`
* runs plugin `onUnmounted`

### **What it does *not* do**

* does not remove the rendered DOM from the target
* does not clear the target
* does not rerender anything

### **Return value**

`undefined`

### **Runtime note**

The directive compiler’s cleanup function is part of what makes `unmount()` meaningful; without it, directive-bound listeners and effects would stay live. 

---

## **5.5 `factory.__call__(props?, children?)`**

### **Signature**

```js
const preview = factory.__call__(props, children);
```

### **Purpose**

This is a **preview / legacy-compatible call path**.

It directly calls:

```js
definition.template(makeFakeCtx(...))
```

using a fake context.

### **What the fake context includes**

* `name`
* `uid: "preview"`
* `el: null`
* `isMounted` signal set to `false`
* `props` getter
* normalized `slots`
* reactive primitives
* empty lifecycle registration stubs
* empty `provide()` / `inject()`

### **What it does *not* include**

* no `setup()` execution
* no `ctx.state`
* no `ctx.methods`
* no style scoping
* no directive compilation
* no hydration
* no DOM attach

> **Warning**
> `__call__()` is safe only for templates that do **not** depend on mounted-instance-only behavior.

This is one of the most important caveats in the entire module. The same caveat applies to the direct callable returned by `component(...)`. 

---

## **5.6 Example — Safe Preview Use**

```js
const PlainPreview = createComponent({
    name: "PlainPreview",
    template(ctx) {
        return document.createTextNode(`Preview: ${ctx.props.label ?? "x"}`);
    }
});

const previewNode = PlainPreview.__call__({ label: "demo" });
document.body.appendChild(previewNode);
```

This works because the template only reads `ctx.props`.

---

## **5.7 Example — Unsafe Preview Use**

```js
const BrokenPreview = createComponent({
    name: "BrokenPreview",
    setup(ctx) {
        return {
            state: {
                count: ctx.signal(1)
            }
        };
    },
    template(ctx) {
        return document.createTextNode(String(ctx.state.count()));
    }
});

// Do not rely on this:
const preview = BrokenPreview.__call__();
```

This is unsafe because the preview path never runs `setup()`, so `ctx.state` is not prepared the way a mounted instance expects.

---

# **6. `createApp(definition)`**

## **6.1 Signature**

```js
import { createApp } from "/resources/assets/js/reactive/component/createComponent.js";

const app = createApp(definition);
```

### **Inferred Contract**

For this file, the contract is the same as `createComponent(definition)`.

---

## **6.2 Parameters**

| Parameter    | Type                  | Required? | Meaning                          |
| ------------ | --------------------- | --------- | -------------------------------- |
| `definition` | `ComponentDefinition` | Yes       | Full component definition object |

---

## **6.3 Return Value**

A factory object with the same surface as `createComponent(...)`:

* `mount(...)`
* `__call__(...)`
* `name`

---

## **6.4 Throws / Errors**

The same as `createComponent(...)`:

* `TypeError` if the definition is invalid
* `TypeError` if `template` is missing or not a function
* `Error` from `mount()` when no DOM is available

---

## **6.5 Side Effects**

The same as `createComponent(...)`:

* `onBeforeCreate` plugin hook at factory creation
* scheduler derivation from directive policy
* lazy style-scope preparation
* deferred mount/hydrate pipeline later during `mount(...)`

---

## **6.6 Runtime Environment**

The same as `createComponent(...)`:

* factory creation is import-safe
* real mounting requires a DOM

---

## **6.7 Important Reality Check**

> **✅ Confirmed**
> In the provided source, `createApp()` does **not** add extra app-only behavior.
> It is a second public factory with the same current runtime structure as `createComponent()`.

Use `createApp()` when the naming reads better in your codebase, not because you expect a different execution model. 

---

## **6.8 Example 1 — App Shell**

```js
import { createApp } from "/resources/assets/js/reactive/component/createComponent.js";

const root = document.createElement("div");
document.body.appendChild(root);

const App = createApp({
    name: "App",
    template() {
        const el = document.createElement("main");
        el.textContent = "Application shell";
        return el;
    }
});

App.mount(root);
```

---

## **6.9 Example 2 — App with Hydration Mode**

```js
import { createApp } from "/resources/assets/js/reactive/component/createComponent.js";

const host = document.createElement("div");
host.innerHTML = `
    <button data-toggle>Open</button>
    <p data-status>Closed</p>
`;
document.body.appendChild(host);

const App = createApp({
    name: "HydratedApp",

    setup(ctx) {
        const open = ctx.signal(false);
        let stop = () => {};

        ctx.onMount(() => {
            const button = ctx.el.querySelector("[data-toggle]");
            const status = ctx.el.querySelector("[data-status]");

            const onClick = () => open.set((v) => !v);
            button.addEventListener("click", onClick);

            stop = ctx.effect(() => {
                button.textContent = open() ? "Close" : "Open";
                status.textContent = open() ? "Open" : "Closed";
            });

            ctx.onUnmount(() => {
                stop();
                button.removeEventListener("click", onClick);
            });
        });

        return { state: { open } };
    },

    template() {
        return document.createDocumentFragment();
    }
});

App.mount(host, {}, {}, { hydrate: true });
```

This example works because `createApp()` uses the same hydration-capable mount pipeline as `createComponent()`. 

---

# **7. `component(name, setupOrRender, options = {})`**

## **7.1 Signature**

```js
import { component } from "/resources/assets/js/reactive/component/createComponent.js";

const LegacyFactory = component(name, setupOrRender, options);
```

### **Actual Contract**

```ts
function component(
    name: string,
    setupOrRender: (props: any, ctx: any) =>
        | Node
        | DocumentFragment
        | HTMLElement
        | string
        | Promise<Node | DocumentFragment | HTMLElement | string>,
    options?: {
        props?: string[] | Record<string, { default?: any; validate?: (v: any) => boolean }>;
        style?: string | (() => string);
        directives?: boolean | Record<string, any>;
        scheduler?: { mode?: ScheduleMode; sliceMs?: number };
        setup?: (ctx: ComponentContext) => any;
        plugins?: any[];
    }
): LegacyCallableFactory
```

> **⚠️ JSDoc mismatch**
> The nearby JSDoc above `component()` says `options` looks like `{ scopedStyles?: boolean, schedule?: ... }` and that `setupOrRender` may return `{ view: ... }`.
> The implementation does **not** unwrap `{ view: ... }`, and it forwards `props`, `style`, `directives`, `scheduler`, `setup`, and `plugins` instead. 

---

## **7.2 Parameters**

| Parameter       | Type       | Required? | Meaning                                                      |   |               |
| --------------- | ---------- | --------- | ------------------------------------------------------------ | - | ------------- |
| `name`          | `string`   | Yes       | Component name, normalized with `String(name                 |   | "Component")` |
| `setupOrRender` | `function` | Yes       | Legacy render function called as `(ctx.props, ctx)`          |   |               |
| `options`       | `object`   | No        | Legacy-compatible options forwarded into a definition object |   |               |

### **Options Table**

| Option       | Type                     |     Default | Meaning                                             | Notes                                                   |
| ------------ | ------------------------ | ----------: | --------------------------------------------------- | ------------------------------------------------------- |
| `props`      | `string[] \| object`     | `undefined` | Prop schema forwarded to `createComponent()`        | Same resolution rules as modern components              |
| `style`      | `string \| () => string` | `undefined` | Runtime-scoped CSS                                  | Forwarded directly                                      |
| `directives` | `boolean \| object`      | `undefined` | Directive-related pass-through                      | Forwarded, but still not consumed directly by this file |
| `scheduler`  | `{ mode?, sliceMs? }`    | `undefined` | Scheduler hint                                      | Same initial `sliceMs` quirk applies                    |
| `setup`      | `function`               | `undefined` | Modern setup hook layered onto the legacy component | Forwarded directly                                      |
| `plugins`    | `Array<any>`             | `undefined` | Plugin-related pass-through                         | Forwarded directly                                      |

---

## **7.3 Return Value**

`component(...)` returns a **callable function**, not the same object shape returned by `createComponent()`.

That callable exposes:

| Member            | Type     | Purpose                                          |
| ----------------- | -------- | ------------------------------------------------ |
| callable function | function | Preview-style template call using a fake context |
| `.mount`          | function | Delegates to the modern mount implementation     |
| `.__rnr`          | object   | Legacy metadata `{ name, options }`              |
| `.__setup`        | function | Original `setupOrRender` reference               |

This design preserves older authoring ergonomics while allowing real instances to use the new mount pipeline under the hood. 

---

## **7.4 Throws / Errors**

### **Throws immediately**

* `TypeError` if `setupOrRender` is not a function

### **Other runtime errors**

Once `.mount(...)` is used, the behavior is the same as the underlying `createComponent()` instance path.

---

## **7.5 Side Effects**

When you create a legacy factory:

1. the shim builds a modern definition object
2. calls `createComponent(def)`
3. copies `.mount` onto the callable
4. attaches `.__rnr` and `.__setup`

When you call the returned function directly:

* it uses `makeFakeCtx(...)`
* it does **not** mount
* it does **not** run the modern setup/mount pipeline

---

## **7.6 Runtime Environment**

| Operation                         | Environment                     |
| --------------------------------- | ------------------------------- |
| `component(...)` factory creation | import-safe / SSR-safe          |
| direct callable execution         | depends on your render function |
| `.mount(...)`                     | browser DOM required            |

---

## **7.7 Example 1 — Legacy Migration**

```js
import { component } from "/resources/assets/js/reactive/component/createComponent.js";

const root = document.createElement("div");
document.body.appendChild(root);

const Hello = component(
    "Hello",
    (props) => {
        const el = document.createElement("p");
        el.textContent = `Hello ${props.name ?? "world"}`;
        return el;
    },
    {
        props: ["name"]
    }
);

Hello.mount(root, { name: "Legacy path" });
```

This is the lowest-friction path for older component code.

---

## **7.8 Example 2 — Legacy Component with Modern `setup` Option**

```js
import { component } from "/resources/assets/js/reactive/component/createComponent.js";

const root = document.createElement("div");
document.body.appendChild(root);

const LegacyCounter = component(
    "LegacyCounter",
    (props, ctx) => {
        const wrap = document.createElement("div");
        const value = document.createElement("span");
        const button = document.createElement("button");

        button.textContent = "+";
        wrap.appendChild(value);
        wrap.appendChild(document.createTextNode(" "));
        wrap.appendChild(button);

        const stop = ctx.effect(() => {
            value.textContent = `Count: ${ctx.state.count()}`;
        });

        const onClick = () => ctx.methods.inc();
        button.addEventListener("click", onClick);

        ctx.onUnmount(() => {
            stop();
            button.removeEventListener("click", onClick);
        });

        return wrap;
    },
    {
        setup(ctx) {
            const count = ctx.signal(0);

            return {
                state: { count },
                methods: {
                    inc() {
                        count.set((v) => v + 1);
                    }
                }
            };
        }
    }
);

LegacyCounter.mount(root);
```

This works because the shim forwards `options.setup` into the modern definition object before delegating to `createComponent()`. 

---

# **8. Code-Truth Corrections & Important Quirks**

This section exists so you can build against the **real runtime**, not just the comments around it.

## **8.1 Confirmed Runtime / JSDoc Mismatches**

| Topic                                           | Code truth                                             | Status                                      |
| ----------------------------------------------- | ------------------------------------------------------ | ------------------------------------------- |
| `ctx.state`                                     | Exists at runtime                                      | ✅ Confirmed                                 |
| `ctx.methods`                                   | Exists at runtime                                      | ✅ Confirmed                                 |
| `runtime.initialState`                          | Supported by `mount()`                                 | ✅ Confirmed                                 |
| `runtime.ssr.state`                             | Supported by `mount()`                                 | ✅ Confirmed                                 |
| `inst.el`                                       | Can be a `DocumentFragment` at runtime                 | ⚠️ JSDoc says `Element \| null`             |
| `definition.slots`                              | Present in typedef, not consumed by this file          | ⚠️ Doc-shape only in current implementation |
| `definition.directives`                         | Present in typedef, not consumed directly by this file | ⚠️ Doc-shape only in current implementation |
| `definition.plugins`                            | Present in typedef, not consumed directly by this file | ⚠️ Doc-shape only in current implementation |
| `component()` JSDoc `options`                   | Stale relative to implementation                       | ⚠️ Confirmed mismatch                       |
| `component()` JSDoc `{ view: ... }` return note | Not implemented here                                   | ⚠️ Confirmed mismatch                       |

---

## **8.2 Initial Scheduler `sliceMs` Quirk**

> **⚠️ Important implementation detail**
> The scheduler typedef says `{ mode?, sliceMs? }`, and `ctx.schedule.setPolicy({ sliceMs })` works later.
> But the initial `buildScheduler(...)` constructor reads `policy.budgetMs`, not `policy.sliceMs`.

Practical result:

* `definition.scheduler.mode` reliably affects the initial scheduler
* `definition.scheduler.sliceMs` is **not** consumed during initial scheduler construction in this file
* later `ctx.schedule.setPolicy({ sliceMs })` does work

This comes from the fact that the directive policy exposes `{ mode, budgetMs }`, while the component-local scheduler API exposes `{ mode, sliceMs }`. 

---

## **8.3 `onBefore...` Plugin Hooks Are Called, But Not Enforced as Vetoes Here**

The plugin runtime supports a `false` return as a veto in its dispatcher. However, this file wraps hook calls in `runPlugins(...)` and ignores the return value. So hooks like `onBeforeUpdate` are called, but this file does not branch on a veto result. 

That means you should treat those hooks as **notification points**, not guaranteed hard veto points, when documenting or designing behavior around this module alone.

---

## **8.4 `setup()` Returning `onCleanup` Is Not the Same as `ctx.onUnmount(...)`**

The implementation accepts:

```js
return {
    onCleanup() { ... }
}
```

from `setup()`, then forwards it to `onCleanup(...)`.

But `onCleanup(...)` in `effect-shim.js` is the reactive cleanup registrar, intended to be used inside a running effect/computed context. `setup()` itself is not run inside an effect in this file. So this return convention should **not** be treated as the primary component teardown API. Use `ctx.onUnmount(...)` for component-level teardown. 

---

## **8.5 `unmount()` Does Not Remove DOM**

This is a feature, not a bug.

The instance teardown path cleans up:

* style scope
* directive bindings
* event/effect cleanup registered through the runtime

It does **not** remove the DOM subtree from the target for you. Design your host/container code accordingly.

---

# **9. Summary**

The API surface of `createComponent.js` is intentionally compact:

* `createComponent(definition)` for modern component factories
* `createApp(definition)` for the same runtime model with app-style naming
* `component(name, setupOrRender, options?)` for legacy migration

The real power comes from the returned surfaces:

* `mount(...)`
* `update(...)`
* `unmount()`
* `ctx`
* and, with care, `__call__()` / legacy direct-call preview behavior

If you build against the code-truth rules documented here, the module is very predictable:

* templates materialize once
* props update through a signal-backed getter
* directives bind after attach
* cleanup is explicit
* strings stay safe as text
* the DOM remains the source of truth

That is the API contract you can rely on.

---

**Reply: “Begin Chapter 6” to continue.**

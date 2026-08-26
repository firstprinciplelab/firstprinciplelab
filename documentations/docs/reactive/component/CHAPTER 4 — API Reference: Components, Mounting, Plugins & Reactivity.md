# **RawNode Reactive — component/component.js Documentation**

## **CHAPTER 4 — API Reference: Components, Mounting, Plugins & Reactivity**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter documents the **runtime-facing** public APIs exported through `resources/assets/js/reactive/component/component.js`:

* `createComponent`
* `component`
* `mount`
* `unmount`
* `styleScope`
* `registerPlugin`
* `usePlugin`
* `signal`
* `computed`
* `effect`
* `batch`
* `onCleanup`

These APIs are where RawNode Reactive stops being “just a template tool” and becomes a real component runtime.

They cover four concerns:

### **Component authoring**

Defining components, shaping props, exposing state, handling setup, slots, and lifecycle.

### **Mounting**

Attaching a component to live DOM, rerendering compatibility components, hydrating pre-rendered output, and tearing everything down safely.

### **Plugins**

Adding cross-cutting behavior such as instrumentation, directive registration, DOM rebinding helpers, and router-aware integrations.

### **Fine-grained reactivity**

Signals, derived values, effects, batching, and cleanup hooks.

This chapter is intentionally exact.

Several APIs in this layer have **declared options that are not currently consumed**, and several hooks have **names that differ between modern and compatibility runtimes**. Those details are documented clearly below so you can build against the real implementation—not just the comments.

---

# **2. API Surface at a Glance**

| Export            | Type     | Purpose                                                             | Stable? |
| ----------------- | -------- | ------------------------------------------------------------------- | ------- |
| `createComponent` | function | Define a modern build-free component factory                        | Yes     |
| `component`       | function | Define a legacy-compatible callable component factory               | Yes     |
| `mount`           | function | Mount a legacy `component(...)` factory into an element or selector | Yes     |
| `unmount`         | function | Dispose a mounted compatibility component by handle or root element | Yes     |
| `styleScope`      | function | Create a runtime CSS scoping handle                                 | Yes     |
| `registerPlugin`  | function | Register a named global component plugin                            | Yes     |
| `usePlugin`       | function | Add plugin(s) to the current plugin scope and get a disposer        | Yes     |
| `signal`          | function | Create a fine-grained reactive signal                               | Yes     |
| `computed`        | function | Create a read-only derived getter                                   | Yes     |
| `effect`          | function | Schedule a reactive effect and return a disposer                    | Yes     |
| `batch`           | function | Coalesce multiple reactive writes into one propagation wave         | Yes     |
| `onCleanup`       | function | Register cleanup inside the currently running effect/computed       | Yes     |

---

> **Warning**
>
> The component layer contains **two different mount contracts**:
>
> * `createComponent(...).mount(...)` and `component(...).mount(...)` use the **modern** runtime.
> * exported `mount(...)` works only with factories created by `component(...)` and uses the **compatibility** runtime.

---

# **3. `createComponent(definition)`**

# **3.1 What it is**

`createComponent(definition)` is the modern component factory API.

It returns a factory object with a `.mount(...)` method that builds a stable component context, runs `setup(ctx)`, materializes the template, optionally mounts scoped styles, fills `<slot>` placeholders, binds directives, and exposes instance methods for prop updates and teardown.

It is the recommended entry point for new component code.

---

# **3.2 Signature**

```js
createComponent(definition)
```

```js
const Factory = createComponent({
  name: "ComponentName",
  template(ctx) {
    return html`...`;
  }
});
```

---

# **3.3 Parameters**

## **Component definition**

| Field        | Type                                                                     | Required | Used now?                    | Meaning                                                                             | Notes                                                            |
| ------------ | ------------------------------------------------------------------------ | -------- | ---------------------------- | ----------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `name`       | `string`                                                                 | Yes      | ✅                            | Component name used in context and diagnostics                                      | Falls back to `"Component"` if falsy                             |
| `template`   | `function`                                                               | Yes      | ✅                            | Produces `Node`, `DocumentFragment`, `HTMLElement`, `string`, or `Promise` of those | Required                                                         |
| `setup`      | `function`                                                               | No       | ✅                            | Runs before `template(ctx)` and can enrich `ctx`                                    | See setup bag below                                              |
| `props`      | `string[] \| Record<string, { default?: any, validate?: (v)=>boolean }>` | No       | ✅                            | Prop declaration and normalization rules                                            | Array and object modes behave differently                        |
| `style`      | `string \| () => string`                                                 | No       | ✅                            | Runtime scoped CSS source                                                           | Only mounts automatically when the rendered root is an `Element` |
| `scheduler`  | `{ mode?: "microtask" \| "raf" \| "idle", sliceMs?: number }`            | No       | ✅                            | Per-factory schedule helper policy                                                  | Shared across all instances from the same factory                |
| `slots`      | `string[]`                                                               | No       | ⚠️ Declared but not consumed | Slot declaration metadata                                                           | Current runtime does not enforce or read it                      |
| `directives` | `boolean \| object`                                                      | No       | ⚠️ Declared but not consumed | Intended directive config pass-through                                              | Current runtime does not read it                                 |
| `plugins`    | `Array<any>`                                                             | No       | ⚠️ Declared but not consumed | Intended per-component plugin list                                                  | Current runtime does not read it                                 |

---

## **Prop resolution behavior**

The `props` option has **two different modes**.

### **Array mode**

```js
props: ["title", "count"]
```

| Behavior                                | Result             |
| --------------------------------------- | ------------------ |
| declared keys present in incoming props | copied through     |
| declared keys missing                   | set to `undefined` |
| undeclared incoming keys                | **dropped**        |

### **Object-spec mode**

```js
props: {
  title: { default: "Untitled" },
  count: { default: 0, validate: (v) => typeof v === "number" }
}
```

| Behavior                     | Result                             |
| ---------------------------- | ---------------------------------- |
| declared keys present        | copied through                     |
| declared keys missing        | `default` used                     |
| validator returns non-`true` | warning only; value still assigned |
| undeclared incoming keys     | **copied through**                 |

> **Note**
>
> Object-spec mode is “loose plus defaults/validators.”
>
> Array mode is “strict declared keys only.”

---

# **3.4 Runtime mount signature**

The returned factory exposes:

```js
Factory.mount(target, props, children, runtime)
```

### **Parameters**

| Parameter  | Type                          | Required | Meaning                                                                |
| ---------- | ----------------------------- | -------- | ---------------------------------------------------------------------- |
| `target`   | `Element \| DocumentFragment` | Yes      | Mount destination                                                      |
| `props`    | `Record<string, any>`         | No       | Initial incoming props                                                 |
| `children` | `Record<string, any>`         | No       | Slot content map                                                       |
| `runtime`  | `object`                      | No       | Parent context, hydration, SSR-state, and children-only morph behavior |

---

## **Runtime options**

| Option         | Type                 |     Default | Meaning                                            | Notes                                                       |
| -------------- | -------------------- | ----------: | -------------------------------------------------- | ----------------------------------------------------------- |
| `parentCtx`    | `ComponentContext`   | `undefined` | Parent dependency-injection source                 | Used by `inject()` inheritance                              |
| `hydrate`      | `boolean`            |     `false` | Attach to existing DOM instead of replacing it     | Uses the Live DOM adapter hydration path                    |
| `childrenOnly` | `boolean`            |     `false` | Preserve target attributes and morph only children | Only relevant when mounting into an element target          |
| `ssr`          | `{ state?: object }` | `undefined` | SSR state bag                                      | `ssr.state` is shallow-merged into `ctx.state` before setup |
| `initialState` | `object`             | `undefined` | Non-SSR initial state fallback                     | Used only when `ssr.state` is absent                        |

---

# **3.5 Return value**

`createComponent()` returns a factory object with this stable public shape:

| Member  | Type     | Meaning                           |
| ------- | -------- | --------------------------------- |
| `mount` | function | Create and attach a live instance |
| `name`  | getter   | Returns the component name        |

The mounted instance returned by `Factory.mount(...)` has this shape:

| Member              | Type       | Meaning                                                | Notes                                                                                                    |
| ------------------- | ---------- | ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| `update(nextProps)` | `function` | Replace/resolve the next prop bag                      | Does **not** rerun the template                                                                          |
| `unmount()`         | `function` | Tear down directives, style scope, and lifecycle state | Idempotent only after mounted state becomes true                                                         |
| `el`                | getter     | Returns the mounted root reference                     | Current implementation can expose a `DocumentFragment` here even though the JSDoc says `Element \| null` |
| `ctx`               | getter     | Returns the component context                          | Stable reference                                                                                         |

---

# **3.6 Component context (`ctx`)**

The modern runtime builds a stable `ctx` object before `setup()` and `template()` run.

| Property                 | Type                           | Meaning                                 | Notes                                                                                          |
| ------------------------ | ------------------------------ | --------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `name`                   | `string`                       | Component name                          | Stable                                                                                         |
| `uid`                    | `string`                       | Generated instance id                   | Stable per instance                                                                            |
| `el`                     | `Element \| null`              | Primary live element reference          | Populated after attach resolution                                                              |
| `isMounted`              | signal-like getter             | Mounted state                           | `true` only after attach + compile pass completes                                              |
| `props`                  | getter                         | Resolved current props object           | Backed by a signal internally                                                                  |
| `slots`                  | `Record<string, () => Node[]>` | Normalized slot producers               | Modern runtime expects function slots to return `Node[]`                                       |
| `state`                  | `object`                       | Mutable state bag                       | Always defined                                                                                 |
| `methods`                | `object`                       | Method bag returned by `setup()`        | Always defined                                                                                 |
| `provide(key, value)`    | function                       | Store a provided value                  | Writes to the instance DI bag                                                                  |
| `inject(key, fallback?)` | function                       | Read from the DI chain                  | Caches inherited fallback/value in the current bag                                             |
| `signal`                 | function                       | Reactive primitive                      | Available directly on `ctx`                                                                    |
| `computed`               | function                       | Derived getter helper                   | Available directly on `ctx`                                                                    |
| `effect`                 | function                       | Reactive effect helper                  | Available directly on `ctx`                                                                    |
| `memo`                   | function                       | Memo helper                             | Available on `ctx`, even though it is **not** a top-level export from `component/component.js` |
| `batch`                  | function                       | Batch helper                            | Available directly on `ctx`                                                                    |
| `onCleanup`              | function                       | Cleanup registrar from reactivity layer | Only meaningful inside a running effect/computed                                               |
| `onError(fn)`            | function                       | Register local error handler            | Errors are isolated                                                                            |
| `onMount(fn)`            | function                       | Register mount callback                 | Fires after attach + compile                                                                   |
| `onUnmount(fn)`          | function                       | Register unmount callback               | Fires during teardown                                                                          |
| `onBeforeUpdate(fn)`     | function                       | Register pre-update callback            | Runs before prop signal update                                                                 |
| `onUpdate(fn)`           | function                       | Register post-update callback           | Runs after prop signal update                                                                  |
| `schedule`               | object                         | Scheduler helper                        | Shared across instances of the same factory                                                    |

---

## **`ctx.schedule`**

```js
ctx.schedule.setPolicy({ mode, sliceMs })
ctx.schedule.nextTick(fn)
ctx.schedule.postMeasure(fn)
```

| Method            | Meaning                                                                    |
| ----------------- | -------------------------------------------------------------------------- |
| `setPolicy(...)`  | Mutate the schedule helper policy                                          |
| `nextTick(fn)`    | Queue work in the active lane                                              |
| `postMeasure(fn)` | Run after layout/paint using double `requestAnimationFrame` when available |

> **Warning**
>
> The scheduler object is created **once per factory**, not once per instance.
>
> Changing `ctx.schedule` policy in one mounted instance changes it for every instance created from the same factory.

---

# **3.7 `setup(ctx)` return bag**

If `definition.setup(ctx)` returns an object, the runtime currently recognizes these keys:

| Key         | Type                  | Applied?                       | Effect                                                                       | Notes                                                            |
| ----------- | --------------------- | ------------------------------ | ---------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `state`     | `object`              | ✅                              | shallow-merged into `ctx.state`                                              | Merges over SSR/initial state                                    |
| `methods`   | `object`              | ✅                              | assigned to `ctx.methods` and flattened onto `ctx` when names do not collide | Useful for direct `r-on:*` handler access                        |
| `provide`   | `Record<string, any>` | ✅                              | each entry is passed into `ctx.provide(...)`                                 | Good for child injection                                         |
| `onCleanup` | `function`            | ⚠️ Attempted, but not reliable | runtime calls reactivity `onCleanup(...)` immediately after setup            | Outside an active reactive consumer, this is effectively a no-op |

> **Warning**
>
> Returning `onCleanup()` from `setup()` does **not** currently register a reliable teardown callback by itself.
>
> Use:
>
> * `ctx.onUnmount(...)` for component teardown
> * or `ctx.effect((cleanup) => { ...; cleanup(fn); })` for reactive cleanup

---

# **3.8 Side effects**

`Factory.mount(...)` is not pure.

It may:

* resolve props with defaults/validators
* run plugin hooks
* mutate `ctx.state`
* attach scoped styles
* replace `<slot>` nodes
* append or morph DOM
* compile directives
* schedule deferred work
* log errors to `console.error`

---

# **3.9 Throws / errors**

## **Factory creation throws**

```js
createComponent(null)
createComponent({})
createComponent({ name: "X" })
```

All throw.

### **Actual conditions**

* definition missing or not an object
* `definition.template` missing or not a function

---

## **Mount-time errors**

### **Guaranteed throw**

* no DOM available: `"[createComponent] mount() requires a DOM"`

### **Potential synchronous throw**

* a synchronous exception from `definition.template(ctx)` is **not** wrapped by the current implementation and can escape `Factory.mount(...)`

### **Caught and reported instead of thrown**

* `setup(ctx)` exceptions
* deferred attach/hydration/compile errors
* lifecycle callback errors

These are routed through:

* local `onError(...)` handlers
* plugin `onError`
* `console.error(...)`

---

# **3.10 Examples**

### **Example 1 — Modern counter with setup state and methods**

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

### **Example 2 — Props with defaults, validation, and reactive prop reads**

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
      name: {
        default: "World",
        validate: (v) => typeof v === "string"
      },
      excited: {
        default: false,
        validate: (v) => typeof v === "boolean"
      }
    },

    template(ctx) {
      return html`
        <h1>
          ${() => `Hello ${ctx.props.name}${ctx.props.excited ? "!" : "."}`}
        </h1>
      `;
    }
  });

  const inst = Greeting.mount(
    document.getElementById("greeting"),
    { name: "Ada", excited: true }
  );

  setTimeout(() => {
    inst.update({ name: "Grace", excited: false });
  }, 1000);
</script>
```

### **Example 3 — Slot projection with the correct modern slot shape**

```html
<div id="panel"></div>

<script type="module">
  import {
    createComponent,
    html
  } from "/resources/assets/js/reactive/component/component.js";

  const Panel = createComponent({
    name: "Panel",
    template() {
      return html`
        <section class="panel">
          <header><slot name="title"></slot></header>
          <div><slot></slot></div>
        </section>
      `;
    }
  });

  const title = document.createElement("strong");
  title.textContent = "Panel title";

  const body = document.createTextNode("Panel body");

  Panel.mount(
    document.getElementById("panel"),
    {},
    {
      title: () => [title],
      default: () => [body]
    }
  );
</script>
```

---

# **3.11 Edge cases & gotchas**

### **`update(nextProps)` replaces the prop bag**

It does not shallow-merge like compatibility `setProps(...)`.

### **Function slot producers should return `Node[]`**

Returning a single `Node` from a modern slot function is not enough. Wrap it:

```js
title: () => [node]
```

### **`style` only auto-mounts when the rendered root is an `Element`**

If your template root is a `DocumentFragment`, style scoping is not auto-mounted.

### **Style cleanup is factory-scoped, not instance-scoped**

The current implementation stores the style-scope handle in the factory closure. Multiple styled instances from the same factory can interfere with each other’s teardown bookkeeping.

### **`ctx.el` and `instance.el` are not identical contracts**

`ctx.el` is normalized toward `Element | null`.
`instance.el` can currently hold a `DocumentFragment`.

### **Calling `unmount()` immediately after `mount()` can race**

The instance is returned before the deferred attach wave finishes. If `isMounted()` is still `false`, `unmount()` currently returns early.

---

# **4. `component(name, setupOrRender, options?)`**

# **4.1 What it is**

`component(...)` is the legacy-compatible component factory helper.

It preserves the older authoring shape:

```js
component(name, (props, ctx) => ...)
```

while still exposing a `.mount(...)` method backed by the modern `createComponent(...)` runtime.

It also returns a **callable function** that can:

* be mounted via exported `mount(...)` in compatibility mode
* be called directly for “initial view” preview behavior
* carry internal metadata used by the compatibility mount pipeline

---

# **4.2 Signature**

```js
component(name, setupOrRender, options = {})
```

```js
const Comp = component("Hello", (props, ctx) => {
  return html`<h1>Hello ${props.name}</h1>`;
});
```

---

# **4.3 Parameters**

| Parameter       | Type       | Required | Meaning                                              |
| --------------- | ---------- | -------- | ---------------------------------------------------- |
| `name`          | `string`   | Yes      | Component name                                       |
| `setupOrRender` | `function` | Yes      | Legacy render callback `(props, ctx) => view`        |
| `options`       | `object`   | No       | Modern-runtime pass-through + compatibility metadata |

---

# **4.4 What it returns**

The returned value is a **function object**, not a plain factory object.

| Member                                  | Type     | Stability | Meaning                                                        |
| --------------------------------------- | -------- | --------- | -------------------------------------------------------------- |
| callable `Comp(userProps?, userSlots?)` | function | Stable    | Returns the initial rendered view using a fake preview context |
| `Comp.mount(...)`                       | function | Stable    | Modern mount path                                              |
| `Comp.__rnr`                            | object   | Internal  | Compatibility metadata used by exported `mount(...)`           |
| `Comp.__setup`                          | function | Internal  | Original legacy render callback used by exported `mount(...)`  |

> **Warning**
>
> `__rnr` and `__setup` are public in JavaScript terms, but they are **internal compatibility fields**, not stable application APIs.

---

# **4.5 Supported return values**

Your render callback should return one of these shapes:

| Return value       | Modern `.mount(...)`  | Compatibility `mount(...)`     |
| ------------------ | --------------------- | ------------------------------ |
| `Node`             | supported             | supported                      |
| `DocumentFragment` | supported             | supported                      |
| `string`           | supported as **Text** | supported as **HTML fragment** |
| `Promise<...>`     | supported             | supported                      |

> **Warning**
>
> The inline JSDoc in `createComponent.js` mentions a `{ view: ... }` shape, but the current implementation does **not** unwrap that object in either runtime.
>
> Treat `{ view: ... }` as unsupported.

---

# **4.6 Option behavior depends on how you mount**

This is the most important part of `component(...)`.

The same factory can go through **two different runtimes**, and different option keys matter in each one.

---

## **Options that matter when you call `Comp.mount(...)`**

These are passed through into the modern `createComponent(...)` definition:

| Option       | Type                     | Used now?                          | Meaning                         | Notes                                   |
| ------------ | ------------------------ | ---------------------------------- | ------------------------------- | --------------------------------------- |
| `props`      | `string[] \| object`     | ✅                                  | modern prop resolution rules    | Same semantics as `createComponent`     |
| `style`      | `string \| () => string` | ✅                                  | modern scoped style source      | Same caveats as `createComponent`       |
| `scheduler`  | `object`                 | ✅                                  | modern schedule helper override | Use `scheduler`, not `schedule`         |
| `setup`      | `function`               | ✅                                  | extra modern `setup(ctx)` hook  | Runs before the template                |
| `directives` | `boolean \| object`      | ⚠️ Passed through but not consumed | Intended directive config       | Current modern runtime does not read it |
| `plugins`    | `Array<any>`             | ⚠️ Passed through but not consumed | Intended per-component plugins  | Current modern runtime does not read it |

---

## **Options that matter when you call exported `mount(Comp, ...)`**

These are read later from `Comp.__rnr.options` by `mount.js`.

| Option         | Type      | Used now?                           | Meaning                                                                  | Notes                                                                                     |
| -------------- | --------- | ----------------------------------- | ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------- |
| `scopedStyles` | `boolean` | ✅                                   | enable inline scoped style extraction                                    | Looks for `<style scoped>` / related scoped markers in the rendered view                  |
| `suspense`     | `boolean` | ✅                                   | allow fallback slot while async render resolves                          | Only used when the render returns a Promise                                               |
| `priority`     | `string`  | ✅ but informational                 | copied into `ctx.priority`                                               | Current mount pipeline does not otherwise act on it                                       |
| `style`        | any       | ⚠️ Not used by compatibility mount  | style option does not auto-scope here                                    | Inline scoped style blocks are the supported path                                         |
| `setup`        | function  | ⚠️ Not used by compatibility mount  | only the original render callback is called                              | Compatibility mount ignores this                                                          |
| `props`        | any       | ⚠️ Not used by compatibility mount  | prop declaration metadata is ignored here                                | Compatibility mount uses `options.props` from the mount call instead                      |
| `scheduler`    | object    | ⚠️ Not used here                    | mount scheduler comes from the **mount call**, not from factory metadata | Use `mount(..., { scheduler })`                                                           |
| `schedule`     | any       | ⚠️ Old JSDoc spelling, not consumed | not read by current code                                                 | Use `scheduler` in modern runtime or `mount(..., { scheduler })` in compatibility runtime |

---

# **4.7 Examples**

### **Example 1 — Legacy authoring with the modern runtime**

```html
<div id="modern-legacy"></div>

<script type="module">
  import {
    component,
    html
  } from "/resources/assets/js/reactive/component/component.js";

  const Greeting = component(
    "Greeting",
    (props, ctx) => html`
      <h1>${() => `Hello ${ctx.props.name}`}</h1>
    `,
    {
      props: {
        name: { default: "World" }
      }
    }
  );

  const inst = Greeting.mount(
    document.getElementById("modern-legacy"),
    { name: "Ada" }
  );

  setTimeout(() => {
    inst.update({ name: "Grace" });
  }, 1000);
</script>
```

### **Example 2 — Same factory through compatibility `mount(...)`**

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
    props: { name: "Ada" }
  });

  setTimeout(() => {
    app.setProps({ name: "Grace" });
  }, 1000);
</script>
```

### **Example 3 — Direct callable preview**

```js
import {
  component,
  html
} from "/resources/assets/js/reactive/component/component.js";

const Badge = component("Badge", (props) => {
  return html`<span class="badge">${props.label}</span>`;
});

const previewNode = Badge({ label: "Draft" });
document.body.appendChild(previewNode);
```

### **What direct calling does**

It returns rendered output only.

It does **not**:

* mount into a root
* run lifecycle hooks meaningfully
* install real teardown
* create a compatibility mount handle

---

# **4.8 Edge cases & gotchas**

### **`props` inside closures vs `ctx.props`**

In the modern `.mount(...)` path, use `ctx.props` for later reactive reads.

### **`setup` in `options` is modern-only**

It does not affect exported `mount(...)`.

### **`style` in `options` is modern-only**

Compatibility mount uses inline scoped style extraction instead.

### **Direct callable preview uses a fake context**

`onMount`, `onUnmount`, and `onError` registrations in that path are no-ops.

---

# **5. `mount(Factory, elOrSelector, options?)`**

# **5.1 What it is**

`mount(...)` is the compatibility mount pipeline exported from `mount.js`.

It exists specifically for factories created by `component(...)`.

It supports:

* selector-based mounting
* shallow prop patching with rerender
* async render fallback behavior
* compatibility DOM replacement/hydration
* local mount bus plugins and listeners

This is the right API for older codebases and selector-driven bootstrapping.

---

# **5.2 Signature**

```js
mount(Factory, elOrSelector, options = {})
```

---

# **5.3 Parameters**

| Parameter      | Type                            | Required | Meaning                                                    |
| -------------- | ------------------------------- | -------- | ---------------------------------------------------------- |
| `Factory`      | legacy `component(...)` factory | Yes      | Must expose internal compatibility metadata                |
| `elOrSelector` | `Element \| string`             | Yes      | Root element or selector                                   |
| `options`      | `object`                        | No       | Props, slots, scheduler, plugins, hydration, and callbacks |

---

# **5.4 Actual guards**

`mount(...)` throws immediately when:

### **Invalid root**

```txt
[component.mount] invalid mount target
```

### **Invalid factory**

```txt
[component.mount] expected a ComponentFactory created by component()
```

So this works:

```js
mount(component("X", () => "..."), "#app")
```

This does not:

```js
mount(createComponent({ name: "X", template() { ... } }), "#app")
```

---

# **5.5 Mount options**

| Option          | Type                                                          |     Default | Meaning                                      | Notes                                                                                                       |
| --------------- | ------------------------------------------------------------- | ----------: | -------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `props`         | `object`                                                      |        `{}` | Initial legacy props bag                     | Stored directly on `ctx.props`                                                                              |
| `slots`         | `object`                                                      |        `{}` | Slot producers or raw slot values            | Compatibility slot functions may return a single node/string directly                                       |
| `context`       | `object`                                                      | `undefined` | Initial DI bag                               | Each key is provided via `ctx.provide(...)`                                                                 |
| `plugins`       | `object[]`                                                    |        `[]` | Local mount-bus plugins                      | Distinct from global `registerPlugin` / `usePlugin`                                                         |
| `scheduler`     | `{ mode?: "microtask" \| "raf" \| "idle", sliceMs?: number }` |   inherited | Configure mount scheduler                    | **Global side effect**: mutates module-level mount scheduler and related directive/binding schedulers       |
| `hydrate`       | `boolean`                                                     |     `false` | Hydrate existing DOM instead of replace      | Uses adapter hydration path                                                                                 |
| `rebindOnMorph` | `boolean`                                                     |      `true` | Intended morph-hook toggle                   | ⚠️ Current forwarded morph hooks are not consumed by the live DOM adapter, so this has no observable effect |
| `htmlUnsafe`    | `boolean`                                                     |     `false` | Intended unsafe-HTML toggle                  | ⚠️ Forwarded but not consumed by the current live DOM adapter path                                          |
| `onMounted`     | `function`                                                    | `undefined` | Called after initial render + directive pass | Receives the compatibility `ctx`                                                                            |

---

> **Warning**
>
> `options.scheduler` is not instance-local.
>
> It updates a module-global scheduler shared by later compatibility mounts and also forwards into directive and binding scheduler configuration.

---

# **5.6 Return value**

`mount(...)` returns a handle with this shape:

| Member            | Type             | Meaning                                                |
| ----------------- | ---------------- | ------------------------------------------------------ |
| `root`            | `Element`        | Resolved mount root                                    |
| `context`         | `object`         | Compatibility context                                  |
| `dispose()`       | `async function` | Convenience alias for `unmount(handle)`                |
| `rerender()`      | `async function` | Rerun the render pipeline with current props           |
| `setProps(patch)` | `async function` | Shallow-merge props and rerender                       |
| `plugin(p)`       | `function`       | Add a local mount-bus plugin and get a disposer        |
| `on(name, fn)`    | `function`       | Subscribe to local mount-bus events and get a disposer |

---

# **5.7 Compatibility context**

The `context` returned by `mount(...)` is not the same as the modern component context.

| Property               | Meaning                                           |
| ---------------------- | ------------------------------------------------- |
| `name`                 | component name                                    |
| `id`                   | generated short id                                |
| `root`                 | mount root element                                |
| `props`                | plain mutable props object                        |
| `slots`                | normalized slot map                               |
| `provide(k, v)`        | store a provided value                            |
| `use(k, fallback)`     | read from the local bag                           |
| `onMount(fn)`          | register mount callback                           |
| `onUnmount(fn)`        | register unmount callback                         |
| `onError(fn)`          | register error callback                           |
| `emit(event, payload)` | emit local context event                          |
| `on(event, fn)`        | listen to local context event                     |
| `schedule`             | current scheduler mode string                     |
| `priority`             | copied from `meta.options.priority` or `"normal"` |

---

# **5.8 Local bus events**

The compatibility mount handle exposes a **local bus** through `handle.on(...)` and `handle.plugin(...)`.

These events are emitted by the current implementation:

| Event             | Status                                 | Payload                             | Notes                                                          |
| ----------------- | -------------------------------------- | ----------------------------------- | -------------------------------------------------------------- |
| `onDirectivePass` | ✅                                      | `{ root, phase: "start" \| "end" }` | Start phase is veto-aware                                      |
| `onBeforeHydrate` | ✅                                      | `{ root, ctx }`                     | Returning `false` cancels hydration                            |
| `onError`         | ✅                                      | `(error, meta)`                     | Emitted for async setup/render Promise rejection path          |
| `onBeforeUnmount` | ✅                                      | `{ root, ctx }`                     | Notification only                                              |
| `onUnmounted`     | ✅                                      | `{ root, ctx }`                     | Notification only                                              |
| `onHydrated`      | ⚠️ Intended but currently not observed | `{ root, ctx }`                     | Forwarded hook is not consumed by the current live DOM adapter |
| `onMorphStart`    | ⚠️ Intended but currently not observed | `{ root, ctx }`                     | Forwarded hook is not consumed by the current live DOM adapter |
| `onMorphEnd`      | ⚠️ Intended but currently not observed | `{ root, ctx, summary }`            | Forwarded hook is not consumed by the current live DOM adapter |

---

# **5.9 Important runtime behavior**

### **String output is parsed as HTML**

The compatibility runtime converts strings with a `<template>` element and `innerHTML`.

That means:

```js
component("Unsafe", () => "<strong>HTML</strong>")
```

produces real elements in compatibility mount mode.

This is very different from the modern runtime.

> **Warning**
>
> Do not return untrusted strings from a compatibility component render function.

---

### **`setProps(patch)` shallow-merges**

Unlike modern `update(nextProps)`, compatibility `setProps(...)` merges into the current `ctx.props` object.

---

### **Initial render is not awaited by `mount(...)`**

The handle is returned immediately.

The render pipeline then continues asynchronously.

---

### **Render/setup errors are not perfectly symmetrical**

Promise rejections in the async branch are routed through `ctx._fireError(...)` and bus `onError`.

A synchronous throw from the render callback can still reject the internal async render task without being normalized the same way.

---

# **5.10 Examples**

### **Example 1 — Selector mount with shallow prop patching**

```html
<div id="profile-card"></div>

<script type="module">
  import {
    component,
    html,
    mount
  } from "/resources/assets/js/reactive/component/component.js";

  const ProfileCard = component("ProfileCard", (props) => {
    return html`
      <article>
        <h2>${props.name}</h2>
        <p>${props.role}</p>
      </article>
    `;
  });

  const handle = mount(ProfileCard, "#profile-card", {
    props: {
      name: "Ada Lovelace",
      role: "Mathematician"
    }
  });

  setTimeout(() => {
    handle.setProps({ role: "Programmer" });
  }, 1000);
</script>
```

### **Example 2 — Async compatibility render with fallback slot**

```html
<div id="async-app"></div>

<script type="module">
  import {
    component,
    html,
    mount
  } from "/resources/assets/js/reactive/component/component.js";

  const AsyncCard = component(
    "AsyncCard",
    async (props) => {
      await new Promise((r) => setTimeout(r, 300));
      return html`<div>Loaded ${props.label}</div>`;
    },
    {
      suspense: true
    }
  );

  mount(AsyncCard, "#async-app", {
    props: { label: "content" },
    slots: {
      fallback: () => html`<div>Loading...</div>`
    }
  });
</script>
```

### **Example 3 — Hydrate an SSR-rendered compatibility root**

```html
<div id="hydrated-app">
  <button r-on:click="increment">Count: 0</button>
</div>

<script type="module">
  import {
    component,
    html,
    mount
  } from "/resources/assets/js/reactive/component/component.js";

  const App = component("App", (props, ctx) => {
    return html`
      <button r-on:click=${() => console.log("clicked")}>
        Count: ${props.count}
      </button>
    `;
  });

  mount(App, "#hydrated-app", {
    props: { count: 0 },
    hydrate: true
  });
</script>
```

---

# **5.11 Edge cases & gotchas**

### **Only `component(...)` factories are accepted**

Modern factories from `createComponent(...)` do not work here.

### **Selector strings are supported only here**

Not in `Factory.mount(...)`.

### **`handle.plugin(p)` can double-fire object hook methods**

The local bus currently both stores the plugin object and subscribes each method name as an event listener.

Use `handle.on(name, fn)` when you need single-invocation semantics.

### **`rebindOnMorph` and `htmlUnsafe` are effectively inert today**

They are forwarded, but the current live DOM adapter path does not read them.

---

# **6. `unmount(target)`**

# **6.1 What it is**

`unmount(...)` is the compatibility teardown helper exported from `mount.js`.

It disposes a compatibility-mounted component by:

* lifecycle teardown
* plugin hooks
* directive/listener disposal through `disposeNode(...)`
* scoped-style cleanup bookkeeping
* instance-record removal

---

# **6.2 Actual signature**

```js
unmount(handleOrRoot)
```

### **Supported inputs**

| Input                                 | Supported? |
| ------------------------------------- | ---------- |
| mount handle returned by `mount(...)` | Yes        |
| root `Element`                        | Yes        |
| selector string                       | No         |
| modern `createComponent` instance     | No         |

> **Note**
>
> The entry-file JSDoc suggests string support, but the actual implementation only resolves:
>
> * a compatibility handle with `.root`
> * or a real `Element`

---

# **6.3 Return value**

```js
Promise<void>
```

If the input is invalid or no instance is found, it simply returns.

This makes it effectively non-throwing for normal application teardown.

---

# **6.4 Examples**

### **Example 1 — Unmount from the returned handle**

```js
import {
  component,
  mount,
  unmount
} from "/resources/assets/js/reactive/component/component.js";

const App = component("App", () => "Hello");

const handle = mount(App, "#app");

// later
await unmount(handle);
```

### **Example 2 — Unmount by root element**

```js
const root = document.getElementById("app");
await unmount(root);
```

---

# **6.5 Gotchas**

### **`unmount("#app")` does nothing**

Pass the actual element, not a selector string.

### **Unmount disposes behavior; it does not promise DOM clearing**

The current implementation focuses on cleanup/disposal, not guaranteed element removal.

---

# **7. `styleScope(cssText, opts?)`**

# **7.1 What it is**

`styleScope(...)` creates a runtime CSS scoping handle.

It gives you a build-free alternative to CSS Modules and similar compile-time scoping tools.

It supports:

* attribute scoping
* global mode
* shadow-root mode
* constructable stylesheets when available
* `<style>` fallback when not
* non-blocking CSS rewriting
* deferred mount/unmount/update waves

This API is more capable than its short entry-file comment suggests.

---

# **7.2 Signature**

```js
styleScope(cssText, opts = {})
```

---

# **7.3 Parameters**

| Parameter | Type     | Required | Meaning                   |
| --------- | -------- | -------- | ------------------------- |
| `cssText` | `string` | Yes      | Raw CSS source            |
| `opts`    | `object` | No       | Mode, name, and CSP nonce |

---

## **Options**

| Option  | Type                             |     Default | Meaning                              | Notes                                        |
| ------- | -------------------------------- | ----------: | ------------------------------------ | -------------------------------------------- |
| `mode`  | `"attr" \| "global" \| "shadow"` |    `"attr"` | Scoping strategy                     | Unknown values fall back to `"attr"`         |
| `name`  | `string`                         |        `""` | Included in the stable scope id hash | Useful for readable determinism              |
| `nonce` | `string`                         | `undefined` | CSP nonce for created `<style>` tags | Used in `<style>` fallback and shadow clones |

---

# **7.4 Return value**

`styleScope(...)` returns a handle object:

| Member                    | Type               | Meaning                                                              |
| ------------------------- | ------------------ | -------------------------------------------------------------------- |
| `id`                      | `string`           | Stable scope id derived from CSS + mode + name                       |
| `mode`                    | `string`           | Requested mode                                                       |
| `attr`                    | `[string, string]` | Scope attribute pair, currently `["data-rn-scope", id]`              |
| `sheet`                   | getter             | Current `CSSStyleSheet` or `null`                                    |
| `cx(...tokens)`           | function           | Join truthy class-like tokens into a space-separated string          |
| `mount(root, mountOpts?)` | function           | Attach the scope to a root                                           |
| `unmount(root)`           | function           | Detach the scope from a root                                         |
| `update(nextCss)`         | function           | Replace the CSS source and update mounted sheets                     |
| `toString()`              | function           | Return the attribute assignment string, e.g. `data-rn-scope="s_xyz"` |

---

## **`mount(root, mountOpts?)`**

The returned handle’s `mount(...)` method accepts an optional second argument in shadow mode:

```js
scope.mount(root, {
  shadow: { open: true }
});
```

| Option        | Type      | Meaning                                                   |
| ------------- | --------- | --------------------------------------------------------- |
| `shadow.open` | `boolean` | Use an open shadow root instead of the default closed one |

---

# **7.5 Runtime behavior**

### **`attr` mode**

Rewrites selectors to a prefix like:

```css
[data-rn-scope="..."] .button
```

and applies the scope attribute to the root element.

### **`global` mode**

Leaves CSS effectively global.

### **`shadow` mode**

Attaches or reuses a shadow root when supported.
If shadow DOM is unavailable, it falls back to `attr` mode.

### **Constructable stylesheet preference**

When the environment supports `adoptedStyleSheets` and `CSSStyleSheet.replace()`, the scope prefers that path. Otherwise it falls back to a real `<style>` tag.

### **Server behavior**

When there is no document, the scope still returns a shallow handle and collects critical CSS internally for SSR helpers in `styleScope.js`.

---

# **7.6 Examples**

### **Example 1 — Manual scoped styles on an element**

```html
<div id="card"></div>

<script type="module">
  import {
    styleScope
  } from "/resources/assets/js/reactive/component/component.js";

  const scope = styleScope(`
    .card {
      padding: 1rem;
      border: 1px solid #ccc;
    }

    .card strong {
      display: block;
      margin-bottom: .5rem;
    }
  `, {
    name: "Card"
  });

  const root = document.getElementById("card");
  root.innerHTML = `
    <div class="card">
      <strong>Scoped card</strong>
      <span>Only this subtree should match.</span>
    </div>
  `;

  scope.mount(root);
</script>
```

### **Example 2 — Update scoped CSS dynamically**

```js
import {
  styleScope
} from "/resources/assets/js/reactive/component/component.js";

const scope = styleScope(`
  .box {
    opacity: 1;
  }
`, {
  name: "Box"
});

const root = document.getElementById("box");
scope.mount(root);

setTimeout(() => {
  scope.update(`
    .box {
      opacity: 0.5;
    }
  `);
}, 1000);
```

### **Example 3 — Shadow mode**

```js
import {
  styleScope
} from "/resources/assets/js/reactive/component/component.js";

const scope = styleScope(`
  :host {
    display: block;
    padding: 1rem;
  }

  .title {
    font-weight: bold;
  }
`, {
  mode: "shadow",
  name: "ShadowCard"
});

const host = document.getElementById("shadow-host");
scope.mount(host, {
  shadow: { open: true }
});
```

---

# **7.7 Edge cases & gotchas**

### **`mount()` and `unmount()` are deferred**

They schedule real work in deferred effect waves and return immediately.

### **Attribute scoping needs an element root**

Mounting on a `DocumentFragment` is technically accepted, but attribute mode has nothing meaningful to write to.

### **`cx(...)` is only a token joiner**

It does not inspect booleans inside objects or arrays.

### **Multiple mounts are reference-counted**

Underlying sheets are cleaned up lazily when their ref count drops to zero.

---

# **8. `registerPlugin(plugin)` and `usePlugin(pluginOrArray)`**

# **8.1 What they are**

These are the entry-surface bridges into the component plugin runtime.

Use them when you want global or scoped cross-cutting behavior such as:

* logging
* instrumentation
* registering directives or binders
* router helpers
* extra DOM rebinding
* custom error sinks

They are distinct from the **local compatibility mount bus** used by `mount(..., { plugins })` and `handle.plugin(...)`.

---

# **8.2 Signatures**

```js
registerPlugin(plugin)
usePlugin(pluginOrArray)
```

```js
const stopUsing = usePlugin(plugin);
```

---

# **8.3 `registerPlugin(plugin)`**

## **Purpose**

Register a **named** plugin globally.

## **Return value**

`void`

## **Requirements**

`plugin.name` is required.

## **Behavior**

* registers the plugin if missing
* overwrites the existing definition if the same name already exists
* keeps the enabled state when overwriting
* runs `setup(pluginCtx)` once on first registration

> **Note**
>
> Re-registering an existing plugin name updates the stored hooks, but the current implementation does **not** rerun `setup()` automatically for that plugin.

---

# **8.4 `usePlugin(pluginOrArray)`**

## **Purpose**

Add one or more plugins to the **current scope** and get a disposer that removes them from that scope.

## **Return value**

```js
() => void
```

## **Behavior**

* accepts a plugin object or array
* auto-registers named plugins if needed
* allows anonymous ephemeral plugins
* runs `setup(pluginCtx)` before adding them to the active scope

> **Warning**
>
> Removing a plugin through the disposer returned by `usePlugin(...)` only removes it from the current scope.
>
> It does **not** unregister a named plugin from the global registry.

---

# **8.5 Plugin object shape**

The plugin runtime is flexible, but this entry surface only guarantees behavior for hooks actually emitted by the component layer.

## **Core plugin fields**

| Field              | Type       | Required                      | Meaning                                             |
| ------------------ | ---------- | ----------------------------- | --------------------------------------------------- |
| `name`             | `string`   | Required for `registerPlugin` | Stable plugin identity                              |
| `priority`         | `number`   | No                            | Higher runs first                                   |
| `capabilities`     | `string[]` | No                            | Enables capability-specific plugin context sections |
| `setup(pluginCtx)` | `function` | No                            | One-time plugin setup                               |

---

## **Hooks actually emitted by the modern component runtime**

| Hook name                               | Called by `createComponent(...).mount(...)`? | Notes                                                      |
| --------------------------------------- | -------------------------------------------- | ---------------------------------------------------------- |
| `onBeforeCreate(definition, pluginCtx)` | ✅                                            | runs at factory creation time                              |
| `onCreate(inst, ctx, pluginCtx)`        | ✅                                            | runs before `setup()`                                      |
| `onAfterHydrate(inst, ctx, pluginCtx)`  | ✅                                            | runs after hydration path                                  |
| `onAfterMountDom(inst, ctx, pluginCtx)` | ✅                                            | runs after non-hydration DOM attach                        |
| `onMounted(inst, ctx, pluginCtx)`       | ✅                                            | runs after `compileAll(...)` and mount lifecycle callbacks |
| `onBeforeUpdate(inst, ctx, pluginCtx)`  | ✅                                            | runs before prop signal replacement                        |
| `onUpdated(inst, ctx, pluginCtx)`       | ✅                                            | runs after prop signal replacement                         |
| `onBeforeUnmount(inst, ctx, pluginCtx)` | ✅                                            | runs at start of teardown                                  |
| `onUnmounted(inst, ctx, pluginCtx)`     | ✅                                            | runs after teardown                                        |
| `onError(inst, ctx, err, pluginCtx)`    | ✅                                            | local and plugin error bridge                              |

---

## **Hooks actually emitted by compatibility `mount(...)`**

| Hook name                               | Called by exported `mount(...)`? | Notes                                                             |
| --------------------------------------- | -------------------------------- | ----------------------------------------------------------------- |
| `onCreate(meta, legacyCtx, pluginCtx)`  | ✅                                | returning `false` short-circuits mount and returns a no-op handle |
| `onMount(meta, legacyCtx, pluginCtx)`   | ✅                                | called after directive pass                                       |
| `onUnmount(meta, legacyCtx, pluginCtx)` | ✅                                | called during unmount                                             |
| `onError(...)`                          | partially                        | errors are less normalized than in the modern runtime             |

---

## **Important naming mismatch**

> **Warning**
>
> The plugin runtime source itself documents hooks like `beforeUpdate` and `afterUpdate`, but the component entry layer currently emits:
>
> * `onBeforeUpdate`
> * `onUpdated`
>
> If you are targeting `component/component.js`, use the names this layer actually calls.

---

# **8.6 Capability-scoped plugin context**

Every plugin hook receives a **plugin context** as its last argument.

| Field                 | Available when                          | Meaning                                                |
| --------------------- | --------------------------------------- | ------------------------------------------------------ |
| `app`                 | always                                  | currently `null`                                       |
| `schedule(fn, opts?)` | always                                  | schedule plugin work cooperatively                     |
| `signals`             | always                                  | `{ signal, computed, effect, memo, batch, onCleanup }` |
| `dom`                 | when `capabilities` includes `"dom"`    | DOM directive/binder/rebind helpers                    |
| `router`              | when `capabilities` includes `"router"` | `navigate`, `preload`, `createRouter`                  |
| `store`               | when `capabilities` includes `"store"`  | currently minimal placeholder object                   |
| `cache`               | when `capabilities` includes `"cache"`  | currently minimal placeholder object                   |
| `ws`                  | when `capabilities` includes `"ws"`     | currently minimal placeholder object                   |
| `ssr`                 | when `capabilities` includes `"ssr"`    | currently minimal placeholder object                   |
| `log(...)`            | always                                  | plugin logger                                          |
| `error(err, meta?)`   | always                                  | plugin error sink                                      |

---

## **DOM capability sub-API**

When `capabilities: ["dom"]` is present, `pluginCtx.dom` exposes:

| Method                             | Meaning                                       |
| ---------------------------------- | --------------------------------------------- |
| `registerDirective(name, factory)` | register a directive and get a disposer       |
| `registerBinder(matcher, binder)`  | register an on-bind binder and get a disposer |
| `rebind(root, ctx?)`               | rerun compile/bind passes under a subtree     |
| `hasDirective(name)`               | check directive presence                      |

---

## **Router capability sub-API**

When `capabilities: ["router"]` is present, `pluginCtx.router` exposes:

| Method                  | Meaning                               |
| ----------------------- | ------------------------------------- |
| `navigate(href, opts?)` | navigate via router bridge            |
| `preload(href)`         | preload a route                       |
| `createRouter(...)`     | create a router via the router bridge |

---

# **8.7 Examples**

### **Example 1 — A logger plugin that works with both runtimes**

```js
import {
  registerPlugin
} from "/resources/assets/js/reactive/component/component.js";

registerPlugin({
  name: "logger",

  onBeforeCreate(definition, pluginCtx) {
    pluginCtx.log("creating factory:", definition.name);
  },

  onCreate(subject, ctx, pluginCtx) {
    pluginCtx.log("created:", ctx && ctx.name);
  },

  onMounted(inst, ctx, pluginCtx) {
    pluginCtx.log("modern mounted:", ctx && ctx.name);
  },

  onMount(meta, legacyCtx, pluginCtx) {
    pluginCtx.log("compat mounted:", legacyCtx && legacyCtx.name);
  },

  onError(subject, ctx, err, pluginCtx) {
    pluginCtx.error(err, { hook: "onError" });
  }
});
```

### **Example 2 — Scoped plugin usage**

```js
import {
  usePlugin
} from "/resources/assets/js/reactive/component/component.js";

const stopUsing = usePlugin({
  name: "audit",
  onCreate(subject, ctx, pluginCtx) {
    pluginCtx.log("audit create:", ctx && ctx.name);
  }
});

// later
stopUsing();
```

### **Example 3 — DOM-capable plugin**

```js
import {
  registerPlugin
} from "/resources/assets/js/reactive/component/component.js";

registerPlugin({
  name: "dom-tools",
  capabilities: ["dom"],

  setup(pluginCtx) {
    if (!pluginCtx.dom) return;

    const undo = pluginCtx.dom.registerDirective("r-log", {
      mount(el, value) {
        console.log("r-log mounted:", value);
      }
    });

    return () => undo();
  }
});
```

---

# **8.8 Edge cases & gotchas**

### **Anonymous plugins are allowed with `usePlugin(...)`**

But their setup lifecycle is harder to manage through the entry surface.

### **Setup cleanup is not fully exposed here**

A `setup()` disposer is stored by the plugin runtime, but this entry surface does not export `unregister(...)`.

### **Modern runtime ignores plugin veto returns**

The modern component path calls plugin hooks but does not act on returned `false` values.

### **Compatibility mount honors `false` from global `onCreate`**

That is the one place where veto is currently meaningful in this entry surface.

### **Modern runtime does not emit `onUnmount`**

It emits `onBeforeUnmount` and `onUnmounted` instead.
That matters if you rely on auto-disposal semantics tied specifically to `onUnmount` in the lower-level plugin runtime.

---

# **9. Reactivity Interop: `signal`, `computed`, `effect`, `batch`, `onCleanup`**

# **9.1 What this layer is**

The component entry file exposes a **thin reactivity surface** from `effect-shim.js`.

These are not unrelated utilities.
They are the same primitives used by the component runtime itself.

---

## **Surface table**

| Export      | Signature                | Returns                | Key behavior                               |
| ----------- | ------------------------ | ---------------------- | ------------------------------------------ |
| `signal`    | `signal(initial, opts?)` | callable signal getter | mutable, fine-grained source               |
| `computed`  | `computed(fn, deps?)`    | read-only getter       | lazy derived value                         |
| `effect`    | `effect(userFn, deps?)`  | disposer function      | asynchronous scheduled effect              |
| `batch`     | `batch(fn)`              | result of `fn()`       | coalesces downstream propagation           |
| `onCleanup` | `onCleanup(fn)`          | `void`                 | registers cleanup on current consumer only |

---

# **9.2 `signal(initial, opts?)`**

## **Signature**

```js
signal(initial, opts?)
```

## **Options**

| Option   | Type                      |          Default | Meaning                                                    |
| -------- | ------------------------- | ---------------: | ---------------------------------------------------------- |
| `name`   | `string`                  |      `undefined` | diagnostic name forwarded to the core signal               |
| `equals` | `(next, prev) => boolean` | default equality | custom equality check controlling whether writes propagate |

## **Return value**

The stable documented contract is a callable getter with `.set(...)`:

```js
const count = signal(0);

count();          // read
count.set(1);     // write
count.set((n) => n + 1);
```

### **Confirmed runtime extras**

Because the shim forwards to the core signal implementation, the returned getter also currently carries:

* `.value` getter/setter
* `.trigger()` force-notify helper

Treat those as real runtime features, but the primary stable contract of this entry layer is still the callable getter plus `.set(...)`.

---

## **Examples**

### **Example 1 — Basic signal**

```js
import {
  signal
} from "/resources/assets/js/reactive/component/component.js";

const count = signal(0);

console.log(count()); // 0
count.set(1);
console.log(count()); // 1
count.set((n) => n + 1);
console.log(count()); // 2
```

### **Example 2 — Custom equality**

```js
import {
  signal
} from "/resources/assets/js/reactive/component/component.js";

const state = signal(
  { page: 1, filter: "all" },
  {
    equals(next, prev) {
      return next.page === prev.page && next.filter === prev.filter;
    }
  }
);

state.set({ page: 1, filter: "all" }); // no propagation
state.set({ page: 2, filter: "all" }); // propagation
```

---

# **9.3 `computed(fn, deps?)`**

## **Signature**

```js
computed(fn, deps?)
```

## **Return value**

A **read-only getter function**.

```js
const double = computed(() => count() * 2);
console.log(double());
```

## **Behavior**

* lazy: computes when read
* memoized: caches until dependencies change
* dependencies can be tracked dynamically or helped with an explicit `deps` array
* the entry-surface wrapper returns a **read-only getter only**

> **Note**
>
> The underlying core supports more advanced computed behavior, but the `computed` export from `component/component.js` intentionally exposes a read-only getter wrapper.

---

## **Examples**

### **Example 1 — Derived count**

```js
import {
  signal,
  computed
} from "/resources/assets/js/reactive/component/component.js";

const count = signal(2);
const double = computed(() => count() * 2);

console.log(double()); // 4
count.set(3);
console.log(double()); // 6
```

### **Example 2 — Explicit dependency list**

```js
import {
  signal,
  computed
} from "/resources/assets/js/reactive/component/component.js";

const first = signal("Ada");
const last = signal("Lovelace");

const fullName = computed(
  () => `${first()} ${last()}`,
  [first, last]
);

console.log(fullName()); // Ada Lovelace
```

---

# **9.4 `effect(userFn, deps?)`**

## **Signature**

```js
effect(userFn, deps?)
```

```js
const dispose = effect((onCleanup) => {
  // reactive work
});
```

## **Return value**

A disposer function.

```js
const stop = effect(...);
stop();
```

## **Behavior**

* scheduled asynchronously through the cooperative scheduler
* tracks dependencies from reads during execution
* optional explicit `deps` array is supported
* cleanup must be registered with the provided callback argument

> **Warning**
>
> Returning a cleanup function directly from the `effect(...)` callback is **not** the contract of this entry-surface shim.
>
> Use the callback argument:
>
> ```js
> effect((onCleanup) => {
>   const id = setInterval(...);
>   onCleanup(() => clearInterval(id));
> });
> ```

---

## **Examples**

### **Example 1 — Log a signal reactively**

```js
import {
  signal,
  effect
} from "/resources/assets/js/reactive/component/component.js";

const count = signal(0);

const stop = effect(() => {
  console.log("count =", count());
});

count.set(1);
count.set(2);

// later
setTimeout(() => stop(), 1000);
```

### **Example 2 — Cleanup with the provided registrar**

```js
import {
  signal,
  effect
} from "/resources/assets/js/reactive/component/component.js";

const enabled = signal(true);

const stop = effect((onCleanup) => {
  if (!enabled()) return;

  const id = setInterval(() => {
    console.log("running...");
  }, 250);

  onCleanup(() => clearInterval(id));
});

setTimeout(() => {
  enabled.set(false);
}, 1000);

setTimeout(() => {
  stop();
}, 1500);
```

---

# **9.5 `batch(fn)`**

## **Signature**

```js
batch(fn)
```

## **Return value**

Returns the value returned by `fn()`.

## **Behavior**

Multiple signal writes inside the batch are coalesced so downstream scheduling happens once after the batch exits.

---

## **Examples**

### **Example 1 — Coalesce updates**

```js
import {
  signal,
  batch
} from "/resources/assets/js/reactive/component/component.js";

const first = signal("Ada");
const last = signal("Lovelace");

batch(() => {
  first.set("Grace");
  last.set("Hopper");
});
```

### **Example 2 — Return a result**

```js
import {
  batch,
  signal
} from "/resources/assets/js/reactive/component/component.js";

const a = signal(1);
const b = signal(2);

const total = batch(() => {
  a.set(3);
  b.set(4);
  return a() + b();
});

console.log(total); // 7
```

---

# **9.6 `onCleanup(fn)`**

## **Signature**

```js
onCleanup(fn)
```

## **What it does**

Registers cleanup on the **currently running effect or computed**.

## **What it does not do**

It does not create a cleanup scope on its own.

If there is no current reactive consumer, it does nothing.

---

## **Examples**

### **Example 1 — Correct usage inside an effect**

```js
import {
  effect,
  onCleanup,
  signal
} from "/resources/assets/js/reactive/component/component.js";

const visible = signal(true);

effect(() => {
  if (!visible()) return;

  const id = setInterval(() => {
    console.log("visible tick");
  }, 200);

  onCleanup(() => clearInterval(id));
});
```

### **Example 2 — Outside a reactive consumer**

```js
import {
  onCleanup
} from "/resources/assets/js/reactive/component/component.js";

// This does nothing in the current implementation:
onCleanup(() => {
  console.log("will not run");
});
```

---

# **10. Common Mistakes & Troubleshooting**

| Symptom                                                              | Likely cause                                                 | Fix                                                                                            |
| -------------------------------------------------------------------- | ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| `mount(...)` says the factory is invalid                             | you passed a modern `createComponent(...)` factory           | use `Factory.mount(...)` for modern factories, or use `component(...)` for compatibility mount |
| `Factory.update(...)` changed props but not the DOM                  | modern runtime does not rerun the template                   | read props reactively with `ctx.props` inside function holes or signals                        |
| slot content did not appear in a modern component                    | slot function returned a single node instead of `Node[]`     | return `[node]` from modern slot producers                                                     |
| scoped styles did not apply in a modern component                    | template root was a fragment/text node                       | return a real element root or mount styles manually                                            |
| `component(..., { setup })` had no effect with exported `mount(...)` | compatibility mount ignores `options.setup`                  | use `Comp.mount(...)` for the modern path                                                      |
| `component(..., { style })` had no effect with exported `mount(...)` | compatibility mount does not auto-use `options.style`        | use inline scoped style tags or switch to modern mount                                         |
| `schedule` option on `component(...)` did nothing                    | current code expects `scheduler`, not `schedule`             | use `scheduler` in the modern path or `mount(..., { scheduler })` in compatibility mode        |
| `handle.plugin(plugin)` seemed to fire hooks twice                   | local bus plugin methods are both stored and subscribed      | prefer `handle.on(name, fn)` for single-subscription behavior                                  |
| `effect(() => () => cleanup())` did not clean up                     | entry-surface effect ignores returned cleanup function       | use the provided `onCleanup` registrar argument instead                                        |
| `onCleanup(...)` did nothing                                         | no active effect/computed was running                        | call it inside `effect(...)` or `computed(...)` execution                                      |
| `unmount("#app")` did nothing                                        | selector strings are not supported by actual `unmount(...)`  | pass the handle or the real root element                                                       |
| plugin `beforeUpdate` / `afterUpdate` never ran                      | component layer emits `onBeforeUpdate` / `onUpdated` instead | implement the hook names actually emitted by this entry surface                                |

---

# **11. Summary**

This chapter covers the operational heart of `component/component.js`.

The most important takeaways are:

### **`createComponent(...)` is the modern component factory**

Use it for new code, fine-grained updates, and explicit setup/template structure.

### **`component(...)` is a compatibility bridge**

It can run in either the modern or compatibility runtime depending on how you mount it.

### **Exported `mount(...)` is compatibility-only**

It supports selectors, rerender-style updates, and local mount-bus hooks.

### **`styleScope(...)` is more than a tiny helper**

It is a real runtime CSS scoping system with mode selection, deferred mounting, and stylesheet reuse.

### **Global plugins and local mount-bus plugins are different systems**

`registerPlugin` / `usePlugin` talk to the global scoped plugin runtime.
`mount(..., { plugins })` and `handle.plugin(...)` talk to the compatibility local bus.

### **The reactivity exports are thin but real**

Signals, computeds, effects, batching, and cleanup are all first-class parts of the component layer.

Most importantly, this chapter also establishes a code-truth rule that matters throughout the rest of the documentation:

# **declared shape and real runtime behavior are not always identical**

This module is powerful, but it is also honest in its source:
some options are used, some are passed through, some are legacy-only, and some are currently inert.

Knowing that is what lets you build against it confidently.

---

Reply: “Begin Chapter 5” to continue.

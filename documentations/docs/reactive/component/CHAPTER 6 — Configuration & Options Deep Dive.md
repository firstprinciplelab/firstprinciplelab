# **RawNode Reactive — component/component.js Documentation**

## **CHAPTER 6 — Configuration & Options Deep Dive**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter is the **configuration map** for `resources/assets/js/reactive/component/component.js`.

By this point in the documentation, you already know:

* what the module exports
* how the modern and compatibility runtimes differ
* where SSR and Web Components fit

What you need now is the precise answer to a different class of question:

# **“Which option actually changes runtime behavior, and which option only looks like it should?”**

That distinction matters a lot in this module.

Some option objects are:

* **fully active**
* **partially active**
* **path-dependent**
* or **declared but not currently consumed**

This chapter documents all of that directly from the implementation.

It covers configuration for:

* modern component definitions
* modern component mount runtime
* legacy bridge options
* compatibility mount runtime
* runtime CSS scoping
* SSR output
* SSR island wrappers
* Web Component class generation
* Web Component hydration
* suspense elements
* reactive tuning surfaces

---

# **2. How Configuration Is Resolved**

The module has **multiple configuration layers**, and each layer applies at a different moment.

---

## **2.1 Configuration layers**

| Layer                           | API                                                               | When it applies                    | Typical purpose                                                              |
| ------------------------------- | ----------------------------------------------------------------- | ---------------------------------- | ---------------------------------------------------------------------------- |
| **Factory definition**          | `createComponent({...})` / `component(..., options)`              | once, when the factory is created  | declare props, template, setup, styles, helper scheduler policy              |
| **Modern mount runtime**        | `Factory.mount(target, props, children, runtime)`                 | per mounted instance               | hydrate, provide parent context, inject SSR state                            |
| **Compatibility mount runtime** | `mount(Factory, rootOrSelector, options)`                         | per mounted compatibility instance | selector mount, rerender flow, props patching, hydration, local plugins      |
| **Style scoping runtime**       | `styleScope(css, opts)` and `scope.mount(root, mountOpts)`        | when CSS is created and mounted    | scoping mode, CSP nonce, shadow behavior                                     |
| **SSR render config**           | `renderToString(view, options)`                                   | per SSR render                     | head/meta/preload/data/CSP payload config                                    |
| **SSR island wrapper config**   | `renderWebComponentToString(tag, innerHTML, options)`             | per island string render           | hydration payload, attrs, shadow wrapper                                     |
| **Custom element class config** | `defineWebComponent(...)` / `createWebComponentClass(...)`        | once per class                     | prop schema, shadow mode, hydration strategy, Blade/view mode, form behavior |
| **Hydration pass config**       | `hydrateWebComponents(root, options)`                             | per upgrade pass                   | scanning, batching, wait-for-define behavior                                 |
| **Async boundary config**       | `defineSuspenseElement(tag, options)`                             | once per class                     | shadow usage, schedule default, engine behavior                              |
| **Reactive tuning**             | `signal(initial, opts)`, `computed(fn, deps)`, `effect(fn, deps)` | per primitive/effect               | equality, dependency hints, cleanup behavior                                 |

---

## **2.2 Precedence rules that matter most**

### **Modern component props**

```text
definition.props
  + incoming mount props
  -> resolveProps(...)
  -> ctx.props
```

Later:

```text
instance.update(nextProps)
  -> resolveProps(definition.props, nextProps)
  -> replace current prop bag
```

This is **replacement**, not patching.

---

### **Modern component state**

```text
runtime.ssr.state
   OR runtime.initialState
      -> ctx.state
      -> setup(ctx).state merges over it
```

So setup state wins over initial state on conflicting keys.

---

### **Compatibility component props**

```text
mount(..., { props })
  -> ctx.props

handle.setProps(patch)
  -> shallow merge into ctx.props
  -> rerender
```

This is **patch + rerender**, not replacement.

---

### **Web Component initial props**

```text
schema defaults
  -> observed attributes
  -> SSR payload props
  -> pre-set property values assigned before connection
```

That final step is very important: pre-set properties win.

---

### **Hydration decision for Web Components**

Default `"auto"` hydration checks, in practice:

1. explicit force-off / force-on
2. SSR payload saying `hydrate: true`
3. `data-rnr-ssr`
4. `data-rnr-hydrate` / `data-rnr-hydrated`
5. meaningful existing children

---

# **3. Status Legend**

This chapter uses three markers:

| Marker                                 | Meaning                                                                                    |
| -------------------------------------- | ------------------------------------------------------------------------------------------ |
| **✅ Confirmed**                        | actively read and used by the current implementation                                       |
| **⚠️ Declared but not fully consumed** | the option exists in the public shape, but current code ignores it or only uses part of it |
| **🧪 Narrow / advanced**               | valid, but only meaningful in specific paths or environments                               |

---

# **4. Modern Component Definition Options — `createComponent({...})`**

# **4.1 Full definition table**

| Option              | Type                             |                                                                  Default | Status                       | Meaning                                  | Code-truth notes                                                                                                                          |
| ------------------- | -------------------------------- | -----------------------------------------------------------------------: | ---------------------------- | ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `name`              | `string`                         |                                                 `"Component"` when falsy | ✅ Confirmed                  | component name                           | used in context and diagnostics                                                                                                           |
| `template`          | `function`                       |                                                                        — | ✅ Confirmed                  | main render function                     | required; factory creation throws without it                                                                                              |
| `setup`             | `function`                       |                                                              `undefined` | ✅ Confirmed                  | pre-template setup hook                  | runs before `template(ctx)`                                                                                                               |
| `props`             | `string[] \| object`             |                                                              `undefined` | ✅ Confirmed                  | prop declaration and normalization rules | array mode and object mode behave differently                                                                                             |
| `style`             | `string \| () => string`         |                                                              `undefined` | ✅ Confirmed                  | runtime CSS scoping source               | only auto-mounted when the rendered root is an `Element`                                                                                  |
| `scheduler.mode`    | `"microtask" \| "raf" \| "idle"` | inherited from directive scheduler policy, falling back to `"microtask"` | ✅ Confirmed                  | seeds `ctx.schedule` helper mode         | does **not** directly control mount/compile timing                                                                                        |
| `scheduler.sliceMs` | `number`                         |                             inherited budget effectively resolves to `7` | ⚠️ Partially consumed        | intended scheduler budget hint           | current factory build path reads `budgetMs`, not `sliceMs`, so this option does not affect the initial helper budget in the current build |
| `slots`             | `string[]`                       |                                                              `undefined` | ⚠️ Declared but not consumed | slot declaration metadata                | current runtime does not read it                                                                                                          |
| `directives`        | `boolean \| object`              |                                                              `undefined` | ⚠️ Declared but not consumed | intended compile-layer config            | current runtime does not read it                                                                                                          |
| `plugins`           | `Array<any>`                     |                                                              `undefined` | ⚠️ Declared but not consumed | intended per-component plugins           | current runtime does not read it                                                                                                          |

---

## **4.2 `props` modes**

### **Array mode**

```js
const Card = createComponent({
  name: "Card",
  props: ["title", "subtitle"],
  template(ctx) {
    return html`<h1>${() => ctx.props.title}</h1>`;
  }
});
```

### **Behavior**

* only declared keys are copied through
* missing declared keys become `undefined`
* undeclared incoming keys are dropped

---

### **Object-spec mode**

```js
const Card = createComponent({
  name: "Card",
  props: {
    title: { default: "Untitled" },
    count: {
      default: 0,
      validate: (v) => typeof v === "number"
    }
  },
  template(ctx) {
    return html`
      <h1>${() => ctx.props.title}</h1>
      <p>${() => ctx.props.count}</p>
    `;
  }
});
```

### **Behavior**

* defaults are applied
* validators warn only; they do not block assignment
* undeclared incoming keys are still preserved

> **Tip**
>
> Use **array mode** when you want a narrow prop surface.
>
> Use **object-spec mode** when you want defaults and validation.

---

## **4.3 `setup(ctx)` return bag**

The runtime currently recognizes these keys from `setup(ctx)`:

| Returned key | Type                  | Status               | Effect                                                                                     |
| ------------ | --------------------- | -------------------- | ------------------------------------------------------------------------------------------ |
| `state`      | `object`              | ✅ Confirmed          | shallow-merged into `ctx.state`                                                            |
| `methods`    | `object`              | ✅ Confirmed          | stored on `ctx.methods` and flattened onto `ctx` when names do not collide                 |
| `provide`    | `Record<string, any>` | ✅ Confirmed          | each entry is passed to `ctx.provide(...)`                                                 |
| `onCleanup`  | `function`            | ⚠️ Not reliable here | passed to reactivity `onCleanup(...)`, which only works inside an active reactive consumer |

> **Warning**
>
> For component teardown, prefer:
>
> * `ctx.onUnmount(...)`
>
> not:
>
> * returning `onCleanup()` from `setup()`

---

## **4.4 The scheduler nuance that surprises people**

`definition.scheduler` is **not** the global mount scheduler.

It only seeds the helper object exposed on `ctx.schedule`.

That means:

* it affects `ctx.schedule.nextTick(...)`
* it affects `ctx.schedule.postMeasure(...)`
* it affects `ctx.schedule.setPolicy(...)`

But it does **not** directly change:

* template attach timing
* hydration timing
* `compileAll(...)`
* directive scheduler policy
* Live DOM adapter scheduling

> **Warning**
>
> In the current implementation, `definition.scheduler.sliceMs` is effectively ignored during factory creation because the helper builder reads `budgetMs`, not `sliceMs`.
>
> This works:
>
> ```js
> ctx.schedule.setPolicy({ sliceMs: 12 });
> ```
>
> This currently does **not** affect the initial helper budget:
>
> ```js
> createComponent({
>   scheduler: { sliceMs: 12 }
> })
> ```

---

## **4.5 Recommended definition presets**

### **Preset A — safest new component**

```js
import {
  createComponent,
  html
} from "/resources/assets/js/reactive/component/component.js";

export const UserCard = createComponent({
  name: "UserCard",
  props: {
    name: { default: "Anonymous" },
    role: { default: "" }
  },
  template(ctx) {
    return html`
      <article>
        <h2>${() => ctx.props.name}</h2>
        <p>${() => ctx.props.role}</p>
      </article>
    `;
  }
});
```

### **Why this preset**

* explicit name
* defaults instead of defensive `|| ""`
* reactive prop reads
* no inert options

---

### **Preset B — setup-first stateful component**

```js
import {
  createComponent,
  html
} from "/resources/assets/js/reactive/component/component.js";

export const Counter = createComponent({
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
```

---

### **Preset C — styled element-root component**

```js
import {
  createComponent,
  html
} from "/resources/assets/js/reactive/component/component.js";

export const Badge = createComponent({
  name: "Badge",

  style: () => `
    .badge {
      display: inline-block;
      padding: .25rem .5rem;
      border-radius: 999px;
      font-size: .875rem;
    }
  `,

  template(ctx) {
    return html`
      <span class="badge">${() => ctx.props.label}</span>
    `;
  }
});
```

> **Note**
>
> This works best when the template root is a real element.
>
> If the root is a fragment, auto style mounting does not happen.

---

# **5. Modern Mount Runtime Options — `Factory.mount(target, props, children, runtime)`**

# **5.1 Runtime table**

| Option         | Type                 |     Default | Status      | Meaning                                             | Notes                                            |
| -------------- | -------------------- | ----------: | ----------- | --------------------------------------------------- | ------------------------------------------------ |
| `parentCtx`    | `ComponentContext`   | `undefined` | ✅ Confirmed | parent injection source                             | used by `ctx.inject(...)` fallback chain         |
| `hydrate`      | `boolean`            |     `false` | ✅ Confirmed | bind to existing DOM in place                       | uses adapter hydration path                      |
| `childrenOnly` | `boolean`            |     `false` | ✅ Confirmed | preserve target element and morph only its children | only used in non-hydrate path                    |
| `ssr`          | `{ state?: object }` | `undefined` | ✅ Confirmed | SSR state bag                                       | shallow-seeded into `ctx.state` before `setup()` |
| `initialState` | `object`             | `undefined` | ✅ Confirmed | non-SSR initial state                               | only used when `ssr.state` is absent             |

---

## **5.2 Important precedence details**

### **State precedence**

```text
ssr.state
  OR initialState
    -> ctx.state
      -> setup().state merges over top
```

### **Attach precedence**

```text
if hydrate === true
  -> hydration path
else if childrenOnly === true
  -> children-only morph
else
  -> normal replace/append attach
```

So `hydrate: true` wins over `childrenOnly`.

---

## **5.3 Modern mount presets**

### **Preset A — child component with parent injection**

```js
const child = Child.mount(root, { title: "Nested" }, {}, {
  parentCtx: parentInstance.ctx
});
```

Use this when you are manually nesting components and want `inject()` to work.

---

### **Preset B — hydrate SSR markup in place**

```js
const inst = App.mount(
  document.getElementById("app"),
  { name: "Ada" },
  {},
  { hydrate: true }
);
```

Use this when the DOM already exists and you want to attach behavior without replacing it.

---

### **Preset C — preserve host attributes but replace only children**

```js
const inst = App.mount(
  document.getElementById("card-host"),
  { title: "Profile" },
  {},
  { childrenOnly: true }
);
```

Use this when your host element contains static attributes you do not want touched.

---

### **Preset D — seed state from the server**

```js
const inst = Dashboard.mount(
  document.getElementById("dashboard"),
  {},
  {},
  {
    ssr: {
      state: {
        loaded: true,
        userCount: 42
      }
    }
  }
);
```

---

# **6. Legacy Bridge Options — `component(name, setupOrRender, options?)`**

This is the most important options object in the compatibility story because **its meaning changes depending on how you mount the returned factory**.

---

## **6.1 Path-by-path option matrix**

| Option on `component(..., options)` | Modern `.mount(...)` path | Compatibility `mount(...)` path | Legacy SSR `renderToString(component, ...)` | Notes                                                                                                                    |
| ----------------------------------- | ------------------------- | ------------------------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `props`                             | ✅ Used                    | ⚠️ Ignored                      | ⚠️ Ignored                                  | compatibility mount gets props from `mount(..., { props })`; legacy SSR gets props from `renderToString(..., { props })` |
| `style`                             | ✅ Used                    | ⚠️ Ignored                      | ⚠️ Ignored                                  | compatibility mount uses inline scoped styles, not `options.style`                                                       |
| `setup`                             | ✅ Used                    | ⚠️ Ignored                      | ⚠️ Ignored                                  | only modern runtime runs it                                                                                              |
| `scheduler`                         | ✅ Partly used             | ⚠️ Ignored                      | ⚠️ Ignored                                  | affects `ctx.schedule` helper mode; `sliceMs` quirk still applies                                                        |
| `schedule`                          | ⚠️ Ignored                | ⚠️ Ignored                      | ✅ Used                                      | legacy SSR only; becomes `ctx.schedule` string in the SSR compatibility context                                          |
| `directives`                        | ⚠️ Ignored                | ⚠️ Ignored                      | ⚠️ Ignored                                  | passed through to modern definition but not consumed                                                                     |
| `plugins`                           | ⚠️ Ignored                | ⚠️ Ignored                      | ⚠️ Ignored                                  | passed through to modern definition but not consumed                                                                     |
| `scopedStyles`                      | ⚠️ Ignored                | ✅ Used                          | ⚠️ Ignored                                  | compatibility mount extracts inline scoped styles when this is `true`                                                    |
| `suspense`                          | ⚠️ Ignored                | ✅ Used                          | ⚠️ Ignored                                  | compatibility mount fallback behavior for async render                                                                   |
| `priority`                          | ⚠️ Ignored                | 🧪 Informational only           | ⚠️ Ignored                                  | copied to compatibility `ctx.priority`, but does not change scheduler behavior                                           |

---

## **6.2 The `schedule` vs `scheduler` trap**

> **Warning**
>
> These are **not** aliases.

### **`scheduler`**

Used by the **modern** runtime.

```js
component("Card", render, {
  scheduler: { mode: "raf" }
});
```

### **`schedule`**

Only affects the **legacy SSR compatibility context**.

```js
component("Card", render, {
  schedule: "raf"
});
```

If you need:

* **modern runtime helper policy** → use `scheduler`
* **legacy SSR compatibility context string** → use `schedule`

---

## **6.3 Recommended bridge presets**

### **Preset A — legacy authoring, modern runtime**

```js
import {
  component,
  html
} from "/resources/assets/js/reactive/component/component.js";

export const Greeting = component(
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
```

Then mount with:

```js
Greeting.mount(document.getElementById("app"), { name: "Ada" });
```

---

### **Preset B — legacy compatibility widget**

```js
import {
  component,
  html
} from "/resources/assets/js/reactive/component/component.js";

export const Widget = component(
  "Widget",
  (props) => html`<div>${props.title}</div>`,
  {
    scopedStyles: true,
    suspense: true,
    priority: "normal"
  }
);
```

Then mount with the compatibility runtime:

```js
mount(Widget, "#widget", {
  props: { title: "Legacy widget" }
});
```

---

# **7. Compatibility Mount Options — `mount(Factory, elOrSelector, options)`**

# **7.1 Full options table**

| Option          | Type                  |     Default | Status                   | Meaning                                 | Code-truth notes                                                                     |
| --------------- | --------------------- | ----------: | ------------------------ | --------------------------------------- | ------------------------------------------------------------------------------------ |
| `props`         | `object`              |        `{}` | ✅ Confirmed              | initial props bag                       | shallow-merged later by `setProps(...)`                                              |
| `slots`         | `object`              |        `{}` | ✅ Confirmed              | compatibility slot map                  | slot functions may return a single node/string directly                              |
| `context`       | `object`              | `undefined` | ✅ Confirmed              | initial DI bag                          | each key is passed into `ctx.provide(...)`                                           |
| `plugins`       | `object[]`            |        `[]` | ✅ Confirmed              | local mount-bus plugins                 | separate from global `registerPlugin` / `usePlugin`                                  |
| `scheduler`     | `{ mode?, sliceMs? }` |   inherited | ✅ Confirmed              | compatibility mount scheduler           | mutates module-level mount scheduler and related directive/binding scheduler state   |
| `hydrate`       | `boolean`             |     `false` | ✅ Confirmed              | hydrate existing DOM instead of replace | view output is ignored structurally in the hydrate branch                            |
| `rebindOnMorph` | `boolean`             |      `true` | ⚠️ Currently ineffective | intended morph hook forwarding toggle   | forwarded adapter call options are not consumed by the current adapter path          |
| `htmlUnsafe`    | `boolean`             |     `false` | ⚠️ Currently ineffective | intended unsafe HTML toggle             | forwarded adapter call option is not consumed by the current adapter path            |
| `onMounted`     | `function`            | `undefined` | ✅ Confirmed              | callback after render + directive pass  | current implementation calls it after **every** render cycle, not just the first one |

---

## **7.2 Scheduler default computation**

Compatibility mount begins with:

1. current directive scheduler policy if available
2. otherwise module default `{ mode: "microtask", sliceMs: 7 }`

Then `options.scheduler` can override that.

> **Warning**
>
> `mount(..., { scheduler })` is not instance-local.
>
> It updates:
>
> * the compatibility mount scheduler
> * directive scheduler policy
> * binding scheduler
> * deferred DOM policy bridge when available

So a late mount can influence later compatibility mounts.

---

## **7.3 Best compatibility mount presets**

### **Preset A — safe legacy selector mount**

```js
import {
  component,
  html,
  mount
} from "/resources/assets/js/reactive/component/component.js";

const App = component("App", (props) => {
  return html`<div>${props.title}</div>`;
});

mount(App, "#app", {
  props: { title: "Hello" },
  scheduler: { mode: "microtask", sliceMs: 7 }
});
```

---

### **Preset B — large async compatibility widget**

```js
mount(Widget, "#widget", {
  props: { page: 1 },
  slots: {
    fallback: () => html`<div>Loading…</div>`
  },
  scheduler: { mode: "idle", sliceMs: 12 }
});
```

Use this when compatibility rerenders may be heavy.

---

### **Preset C — hydrate existing server markup**

```js
mount(App, "#hydrated-root", {
  props: { count: 1 },
  hydrate: true
});
```

> **Note**
>
> In this path, `onMounted` still runs after the compatibility render wave, but hydration is attach-in-place rather than replacement.

---

# **8. Runtime CSS Scoping Options — `styleScope(cssText, opts?)`**

# **8.1 Creation options**

| Option  | Type                             |     Default | Status      | Meaning                                | Notes                                                      |
| ------- | -------------------------------- | ----------: | ----------- | -------------------------------------- | ---------------------------------------------------------- |
| `mode`  | `"attr" \| "global" \| "shadow"` |    `"attr"` | ✅ Confirmed | scoping strategy                       | invalid values fall back to `"attr"`                       |
| `name`  | `string`                         |        `""` | ✅ Confirmed | included in the stable scope id hash   | use a stable name when you want predictable SSR/client ids |
| `nonce` | `string`                         | `undefined` | ✅ Confirmed | CSP nonce for `<style>` fallback paths | only relevant when a real `<style>` tag is used            |

---

## **8.2 Mount-time options**

`scope.mount(root, mountOpts)`

| Option        | Type      | Default | Status      | Meaning                                                                                                          |
| ------------- | --------- | ------: | ----------- | ---------------------------------------------------------------------------------------------------------------- |
| `shadow.open` | `boolean` | `false` | ✅ Confirmed | when mounting in `shadow` mode and no shadow root exists, create an **open** shadow root instead of a closed one |

---

## **8.3 Important configuration notes**

### **Scope id determinism**

The id is derived from:

```text
hash(cssText + "|" + mode + "|" + name)
```

That means changing **name** changes the scope id even if CSS is unchanged.

### **Deferred mount/unmount**

`mount()` and `unmount()` do not return Promises. They schedule their real work through deferred effect waves.

### **Closed shadow nuance**

When using `styleScope(..., { mode: "shadow" })`, mounting can create a closed shadow root unless you pass `{ shadow: { open: true } }`.

---

## **8.4 Recommended presets**

### **Preset A — default build-free scoped CSS**

```js
import {
  styleScope
} from "/resources/assets/js/reactive/component/component.js";

const scope = styleScope(`
  .card {
    padding: 1rem;
    border: 1px solid #ddd;
  }
`, {
  name: "Card"
});

scope.mount(document.getElementById("card"));
```

---

### **Preset B — global stylesheet with the same handle API**

```js
const scope = styleScope(`
  .prose p { line-height: 1.6; }
`, {
  mode: "global",
  name: "Prose"
});
```

---

### **Preset C — shadow-host styling**

```js
const scope = styleScope(`
  :host {
    display: block;
  }
  .title {
    font-weight: bold;
  }
`, {
  mode: "shadow",
  name: "ShadowCard"
});

scope.mount(host, {
  shadow: { open: true }
});
```

---

# **9. SSR Options — `renderToString(view, options?)`**

This API has **two different option realities**:

* **non-legacy string-view path**
* **legacy `component(...)` factory path**

Treat them separately.

---

## **9.1 Non-legacy path options**

| Option              | Type                      |                  Default | Status                   | Meaning                                   | Code-truth notes                                                         |
| ------------------- | ------------------------- | -----------------------: | ------------------------ | ----------------------------------------- | ------------------------------------------------------------------------ |
| `url`               | `string`                  |                    `"/"` | ⚠️ Currently unused here | request/page URL                          | meaningful only on the legacy SSR path                                   |
| `headers`           | `Record<string,string>`   |                     `{}` | ⚠️ Currently unused      | reserved headers bag                      | normalized but not read                                                  |
| `lang`              | `string`                  |                     `""` | ✅ Confirmed              | `<html lang="...">`                       | contributes to full-doc output                                           |
| `dir`               | `string`                  |                     `""` | ✅ Confirmed              | `<html dir="...">`                        | contributes to full-doc output                                           |
| `meta`              | `Array<string \| object>` |                     `[]` | ✅ Confirmed              | extra meta/head strings                   | object entries become `<meta ...>`; string entries are inserted verbatim |
| `links`             | `Array<object>`           |                     `[]` | ✅ Confirmed              | extra `<link>` tags                       | attributes are escaped                                                   |
| `preloads`          | `Array<object>`           |                     `[]` | ✅ Confirmed              | preload links                             | `as: "script"` also emits `modulepreload`                                |
| `nonce`             | `string`                  |                     `""` | ✅ Confirmed              | CSP nonce for SSR scripts                 | applied to the data script and bootstrap script                          |
| `inlineCriticalCss` | `boolean`                 |                  `false` | ✅ Confirmed              | inline extracted scoped CSS into `<head>` | uses `<style data-rn-critical>`, **without** a nonce                     |
| `data`              | `object`                  |                     `{}` | ✅ Confirmed              | JSON payload inserted into `#rnr-data`    | also returned as `data`                                                  |
| `islands`           | `array`                   |                     `[]` | ✅ Confirmed              | island descriptors added to payload       | overrides any existing `data.islands` value in the merged payload        |
| `serialize`         | `function`                | internal safe serializer | ✅ Confirmed              | custom JSON serializer                    | must return already-safe JSON text                                       |

---

## **9.2 Legacy `component(...)` path options**

These only matter when the `view` passed to `renderToString(...)` is a legacy factory from `component(...)`.

| Option  | Type     | Default | Status                 | Meaning                                     | Notes                                            |
| ------- | -------- | ------: | ---------------------- | ------------------------------------------- | ------------------------------------------------ |
| `props` | `object` |    `{}` | ✅ Confirmed            | props for the legacy render callback        | this is how legacy SSR receives props            |
| `slots` | `object` |    `{}` | ✅ Confirmed            | SSR slot map                                | async legacy render uses `fallback` when present |
| `url`   | `string` |   `"/"` | ✅ Confirmed            | becomes `ctx.url` in the legacy SSR context | useful only if the render callback reads it      |
| `ctx`   | `object` |    `{}` | ⚠️ Accepted but unused | reserved context bag                        | current legacy SSR renderer ignores it           |

---

## **9.3 Path comparison**

| Option                                                                                                   | Non-legacy path                          | Legacy component path                    |
| -------------------------------------------------------------------------------------------------------- | ---------------------------------------- | ---------------------------------------- |
| `lang`, `dir`, `meta`, `links`, `preloads`, `nonce`, `inlineCriticalCss`, `data`, `islands`, `serialize` | used                                     | ignored                                  |
| `props`, `slots`, `url`                                                                                  | mostly unused / `url` unused             | used                                     |
| returned `{ head, css, data }`                                                                           | available                                | not returned                             |
| full-page document output                                                                                | yes in practice                          | no                                       |
| scoped CSS handling                                                                                      | extracted, rewritten, optionally inlined | extracted and prepended directly to HTML |

> **Warning**
>
> `renderToString()` is a path-sensitive API.
>
> The same options object does not mean the same thing for:
>
> * a string/function view
> * a legacy `component(...)` factory

---

## **9.4 Recommended SSR presets**

### **Preset A — full page with CSP-safe scripts**

```js
import {
  renderToString
} from "/resources/assets/js/reactive/component/component.js";

const result = renderToString(
  () => `
    <main>
      <h1>Home</h1>
    </main>
  `,
  {
    lang: "en",
    dir: "ltr",
    nonce: "csp-nonce-value",
    meta: [
      { name: "description", content: "Home page" },
      "<title>Home</title>"
    ],
    links: [
      { rel: "stylesheet", href: "/assets/app.css" }
    ],
    data: {
      page: "home"
    }
  }
);
```

---

### **Preset B — strict-CSP page without inline critical CSS**

```js
const result = renderToString(Page, {
  nonce: cspNonce,
  inlineCriticalCss: false
});
```

> **Tip**
>
> Use this when your CSP forbids inline `<style>` tags, because `inlineCriticalCss` does not add a nonce to the generated critical-style block.

---

### **Preset C — legacy component SSR**

```js
const result = renderToString(LegacyCard, {
  props: { title: "Server card" },
  url: "/cards/1"
});
```

---

# **10. SSR Island Wrapper Options — `renderWebComponentToString(tag, innerHTML, options?)`**

# **10.1 Full options table**

| Option    | Type                                                          |     Default | Status      | Meaning                             | Notes                                                             |
| --------- | ------------------------------------------------------------- | ----------: | ----------- | ----------------------------------- | ----------------------------------------------------------------- |
| `props`   | `any`                                                         |        `{}` | ✅ Confirmed | initial props payload               | serialized into `data-rnr-props`                                  |
| `state`   | `any`                                                         |      `null` | ✅ Confirmed | initial SSR state payload           | serialized into `data-rnr-props`                                  |
| `attrs`   | `Record<string, any>`                                         |        `{}` | ✅ Confirmed | host attributes                     | `false`/`null`/`undefined` omitted; `true`/`""` become bare attrs |
| `id`      | `string`                                                      | `undefined` | ✅ Confirmed | convenience host id                 | merged into `attrs.id`                                            |
| `hydrate` | `boolean`                                                     |      `true` | ✅ Confirmed | emit SSR marker + payload script    | when `false`, neither is auto-emitted                             |
| `shadow`  | `boolean \| { mode?: "open" \| "closed", rootAttr?: string }` |     `false` | ✅ Confirmed | emit declarative shadow DOM wrapper | wraps content in `<template shadowrootmode="...">`                |

---

## **10.2 Recommended wrapper presets**

### **Preset A — hydratable open-shadow island**

```js
import {
  renderWebComponentToString
} from "/resources/assets/js/reactive/component/component.js";

const island = renderWebComponentToString(
  "rn-counter",
  "<button>Count: 1</button>",
  {
    props: { count: 1 },
    state: { hydrated: false },
    shadow: { mode: "open" }
  }
);
```

---

### **Preset B — static wrapper only**

```js
const island = renderWebComponentToString(
  "rn-static-box",
  "<div>Static</div>",
  {
    hydrate: false
  }
);
```

Use this when you want the markup wrapper without the client hydration payload.

---

# **11. Web Component Configuration — `defineWebComponent(...)` / `createWebComponentClass(...)`**

This is the largest configuration surface in the module.

---

## **11.1 Shared host options**

| Option                | Type                                                                 |                                         Default | Status                     | Meaning                                          | Notes                                                                                          |
| --------------------- | -------------------------------------------------------------------- | ----------------------------------------------: | -------------------------- | ------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| `props`               | `object \| string[]`                                                 |                                            `{}` | ✅ Confirmed                | prop schema                                      | drives observed attributes, parsing, reflection, and generated properties                      |
| `shadow`              | `boolean \| { mode?: "open" \| "closed", delegatesFocus?: boolean }` |                      `true` / open when omitted | ✅ Confirmed                | shadow DOM strategy                              | omitting it enables open shadow by default                                                     |
| `slots`               | `"native" \| "manual"`                                               | `"native"` when shadow enabled, else `"manual"` | ✅ Confirmed                | slot collection strategy                         | manual mode removes host children into slot buckets                                            |
| `compileSlots`        | `boolean`                                                            |                                         `false` | ✅ Confirmed                | compile directive-bearing slot/light-DOM content | behavior depends on mode                                                                       |
| `style`               | `string \| () => string`                                             |                                     `undefined` | ✅ Confirmed                | component-local CSS                              | closed shadow uses raw `<style>` append instead of `styleScope()`                              |
| `view`                | `string`                                                             |                                     `undefined` | ✅ Confirmed                | switch into Blade/view mode                      | when set, the component definition/factory is ignored                                          |
| `schedule`            | `"microtask" \| "raf" \| "idle"`                                     |                     `"microtask"` in Blade mode | ✅ Confirmed, path-specific | morph scheduling for Blade mode                  | does not control component-backed prop update microtasks                                       |
| `engine`              | `object`                                                             |                                     `undefined` | ✅ Confirmed                | prebuilt Blade engine                            | used only in view mode                                                                         |
| `engineConfig`        | `object`                                                             |                                            `{}` | ✅ Confirmed                | lazy-created Blade engine config                 | only affects the first lazily-created global engine instance if no explicit engine is provided |
| `hydrate`             | `false \| true \| "auto" \| "always"`                                |                                        `"auto"` | ✅ Confirmed                | SSR hydration strategy                           | `true` is normalized to `"auto"`                                                               |
| `consumeSSRProps`     | `boolean`                                                            |                                          `true` | ✅ Confirmed                | remove SSR payload after reading it              | useful for streamed islands                                                                    |
| `devtools`            | `boolean`                                                            |                                          `true` | ✅ Confirmed                | enable devtools tracking                         | emits internal devtools window events                                                          |
| `formAssociated`      | `boolean`                                                            |                                         `false` | ✅ Confirmed                | form-associated custom element support           | only meaningful in supporting browsers                                                         |
| `formValueProp`       | `string`                                                             |                                       `"value"` | ✅ Confirmed                | prop used for form submission value              | used with `ElementInternals.setFormValue(...)`                                                 |
| `formValueSerializer` | `function`                                                           |                                          `null` | ✅ Confirmed                | custom form value serializer                     | errors are swallowed safely                                                                    |

---

## **11.2 Prop schema forms**

### **Array form**

```js
props: ["title", "count"]
```

Creates string-typed props and matching kebab-case attributes.

---

### **Short object form**

```js
props: {
  count: Number,
  enabled: Boolean,
  user: "json"
}
```

---

### **Long form**

```js
props: {
  count: {
    type: Number,
    default: 0,
    reflect: true,
    attr: "count"
  }
}
```

---

## **11.3 Long-form prop fields**

| Field       | Type       |     Default | Status      | Meaning                              |
| ----------- | ---------- | ----------: | ----------- | ------------------------------------ |
| `type`      | any        |     `"any"` | ✅ Confirmed | parse/serialize hint                 |
| `default`   | any        | `undefined` | ✅ Confirmed | initial default value                |
| `reflect`   | `boolean`  |     `false` | ✅ Confirmed | reflect prop writes to the attribute |
| `attr`      | `string`   |     derived | ✅ Confirmed | explicit attribute name              |
| `attribute` | `string`   |     derived | ✅ Confirmed | alias of `attr`                      |
| `parse`     | `function` | `undefined` | ✅ Confirmed | custom attribute parser              |
| `serialize` | `function` | `undefined` | ✅ Confirmed | custom prop-to-attribute serializer  |

---

## **11.4 Default computations that matter**

### **Shadow default**

Omitting `shadow` means:

```js
shadow: true
```

with open mode.

> **Warning**
>
> If you want a light-DOM custom element, set:
>
> ```js
> shadow: false
> ```

---

### **Slot mode default**

Computed from shadow mode:

* shadow enabled → `"native"`
* shadow disabled → `"manual"`

---

### **Hydration default**

Computed as `"auto"` when omitted or set to `true`.

### **Initial prop precedence**

As covered earlier:

```text
defaults -> attributes -> SSR props -> pre-set properties
```

That means this works well:

```js
const el = document.createElement("rn-user-card");
el.user = { name: "Ada" };
document.body.appendChild(el);
```

as long as `user` is declared in the prop schema.

---

## **11.5 Blade/view mode configuration notes**

When `view` is set:

* the component definition/factory is not used
* rendering goes through the Blade engine
* `schedule` affects morph scheduling
* `engineConfig` only matters the first time the lazy global engine is created, unless you pass an explicit `engine`

> **Warning**
>
> Repeated `defineWebComponent("same-tag", ..., newOptions)` calls do not reconfigure the class.
>
> Once the tag is registered, later calls return the existing class.

---

## **11.6 Best Web Component presets**

### **Preset A — component-backed custom element**

```js
import {
  createComponent,
  defineWebComponent,
  html
} from "/resources/assets/js/reactive/component/component.js";

const Counter = createComponent({
  name: "Counter",
  template(ctx) {
    return html`
      <button>Count: ${() => ctx.props.count}</button>
    `;
  }
});

defineWebComponent("rn-counter", Counter, {
  props: {
    count: {
      type: Number,
      default: 0,
      reflect: true
    }
  },
  shadow: true,
  hydrate: "auto",
  consumeSSRProps: true
});
```

---

### **Preset B — light-DOM custom element**

```js
defineWebComponent("rn-hello-card", {
  name: "HelloCard",
  template(ctx) {
    return html`<article>Hello ${() => ctx.props.name}</article>`;
  }
}, {
  props: {
    name: { type: String, default: "World", reflect: true }
  },
  shadow: false,
  slots: "manual"
});
```

---

### **Preset C — Blade-backed custom element**

```js
import {
  defineBladeComponent
} from "/resources/assets/js/reactive/component/component.js";

defineBladeComponent("rn-user-card", "components.user-card", {
  props: {
    user: "json"
  },
  shadow: true,
  schedule: "raf",
  compileSlots: true,
  hydrate: "auto"
});
```

---

### **Preset D — form-associated custom element**

```js
defineWebComponent("rn-value-box", ValueBox, {
  props: {
    value: {
      type: String,
      default: "",
      reflect: true
    }
  },
  formAssociated: true,
  formValueProp: "value",
  shadow: false
});
```

---

# **12. Web Component Upgrade Options — `hydrateWebComponents(root?, options?)`**

# **12.1 Full options table**

| Option          | Type      |            Default | Status      | Meaning                               | Notes                                              |
| --------------- | --------- | -----------------: | ----------- | ------------------------------------- | -------------------------------------------------- |
| `selector`      | `string`  | `"[data-rnr-ssr]"` | ✅ Confirmed | scan selector                         | useful when you want a narrower upgrade target     |
| `includeRoot`   | `boolean` |             `true` | ✅ Confirmed | include the root itself if it matches | only meaningful when `root` is an element          |
| `batchSize`     | `number`  |               `64` | ✅ Confirmed | upgrade chunk size                    | values are floored to integers                     |
| `waitForDefine` | `boolean` |            `false` | ✅ Confirmed | wait for undefined tags to be defined | changes return type from `void` to `Promise<void>` |
| `timeoutMs`     | `number`  |                `0` | ✅ Confirmed | timeout per `whenDefined(...)` wait   | only used when `waitForDefine: true`               |

---

## **12.2 Recommended upgrade presets**

### **Preset A — fire-and-forget after streamed insertion**

```js
import {
  hydrateWebComponents
} from "/resources/assets/js/reactive/component/component.js";

container.insertAdjacentHTML("beforeend", chunkHtml);
hydrateWebComponents(container, {
  batchSize: 32
});
```

---

### **Preset B — wait until definitions are ready**

```js
await hydrateWebComponents(document, {
  waitForDefine: true,
  timeoutMs: 2000,
  batchSize: 32
});
```

> **Note**
>
> In the default non-wait mode, already-defined custom elements upgrade immediately, but undefined tags are effectively skipped until a later pass.

---

# **13. Suspense Element Options — `defineSuspenseElement(tag?, options?)`**

`defineSuspenseElement()` has its own configuration profile.

It is similar to Web Components, but not identical.

---

## **13.1 API options**

| Option            | Type                                                                 |       Default | Status      | Meaning                          | Notes                                                            |
| ----------------- | -------------------------------------------------------------------- | ------------: | ----------- | -------------------------------- | ---------------------------------------------------------------- |
| `shadow`          | `boolean \| { mode?: "open" \| "closed", delegatesFocus?: boolean }` |       `false` | ✅ Confirmed | host shadow strategy             | unlike normal Web Components, suspense defaults to **no shadow** |
| `schedule`        | `"microtask" \| "raf" \| "idle"`                                     | `"microtask"` | ✅ Confirmed | default morph scheduling mode    | can be overridden per element via the `schedule` attribute       |
| `consumeSSRProps` | `boolean`                                                            |        `true` | ✅ Confirmed | remove SSR payload after reading | same payload convention as regular Web Components                |
| `devtools`        | `boolean`                                                            |        `true` | ✅ Confirmed | enable devtools tracking         | same internal devtools system                                    |
| `engine`          | `object`                                                             |   `undefined` | ✅ Confirmed | explicit Blade engine instance   | used for `view="..."`                                            |
| `engineConfig`    | `object`                                                             |          `{}` | ✅ Confirmed | lazy Blade engine config         | same global-engine caveat applies                                |

---

## **13.2 Element attribute configuration**

Once defined, each suspense element is additionally configured by attributes:

| Attribute  | Meaning                                      | Default behavior         |
| ---------- | -------------------------------------------- | ------------------------ |
| `view`     | Blade view name                              | optional                 |
| `module`   | dynamic ESM module path                      | optional                 |
| `export`   | named export to use from the imported module | `"default"`              |
| `props`    | JSON props payload                           | merged with SSR props    |
| `schedule` | per-element scheduling override              | falls back to API option |
| `mode`     | `"morph"` or `"append"`                      | `"morph"`                |

---

## **13.3 Important suspense config notes**

### **Props merge order**

Suspense reads props from:

1. `props` JSON attribute
2. SSR payload script/template

and merges them like this:

```text
attribute props -> SSR props overwrite on conflict
```

There is no prop schema or typed parsing layer here.

### **Mode handling**

Only `"append"` gets append behavior.
Anything else behaves as morph mode.

### **Fallback behavior**

Fallback content comes from:

* `template[data-fallback]`
* `template[slot="fallback"]`
* otherwise the current DOM snapshot

---

## **13.4 Recommended suspense preset**

```js
import {
  defineSuspenseElement
} from "/resources/assets/js/reactive/component/component.js";

defineSuspenseElement("rn-suspense", {
  shadow: false,
  schedule: "raf",
  consumeSSRProps: true
});
```

Usage:

```html
<rn-suspense
  module="/assets/renderUserCard.js"
  export="default"
  props='{"name":"Ada"}'
  mode="morph"
>
  <template data-fallback>
    <div>Loading user card…</div>
  </template>
</rn-suspense>
```

---

# **14. Reactive Tuning Surfaces**

These are not “component options objects,” but they are real configuration surfaces exported by this module.

---

## **14.1 `signal(initial, opts?)`**

| Option   | Type       |                   Default | Status      | Meaning                                                     |
| -------- | ---------- | ------------------------: | ----------- | ----------------------------------------------------------- |
| `name`   | `string`   |               `undefined` | ✅ Confirmed | diagnostic name forwarded to the core signal                |
| `equals` | `function` | internal default equality | ✅ Confirmed | suppress propagation when the new value is considered equal |

### **Recommended preset**

```js
import {
  signal
} from "/resources/assets/js/reactive/component/component.js";

const filters = signal(
  { page: 1, tag: "all" },
  {
    name: "filters",
    equals(next, prev) {
      return next.page === prev.page && next.tag === prev.tag;
    }
  }
);
```

---

## **14.2 `computed(fn, deps?)`**

| Parameter | Type         | Status      | Meaning                       |
| --------- | ------------ | ----------- | ----------------------------- |
| `deps`    | `Array<any>` | ✅ Confirmed | explicit dependency hint list |

Use explicit deps when you want to make dependency shape obvious or stable.

---

## **14.3 `effect(fn, deps?)`**

| Parameter | Type         | Status      | Meaning                       |
| --------- | ------------ | ----------- | ----------------------------- |
| `deps`    | `Array<any>` | ✅ Confirmed | explicit dependency hint list |

> **Warning**
>
> Cleanup is registered through the callback argument or `onCleanup(...)`, not by returning a function directly from the effect body.

---

# **15. Options That Exist but Are Easy to Misread**

This is the “do not rely on the name alone” section.

| Option / field                                       | Reality                                                                            |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `createComponent({ scheduler })`                     | affects `ctx.schedule` helper only; does not directly control mount/compile timing |
| `createComponent({ scheduler: { sliceMs } })`        | current factory creation does not read `sliceMs`                                   |
| `createComponent({ slots })`                         | declared, not consumed                                                             |
| `createComponent({ directives })`                    | declared, not consumed                                                             |
| `createComponent({ plugins })`                       | declared, not consumed                                                             |
| `component(..., { scheduler })`                      | modern runtime helper policy only                                                  |
| `component(..., { schedule })`                       | legacy SSR context only                                                            |
| `component(..., { props/style/setup })`              | modern path only                                                                   |
| `component(..., { scopedStyles/suspense/priority })` | compatibility path only                                                            |
| `mount(..., { rebindOnMorph })`                      | currently ineffective                                                              |
| `mount(..., { htmlUnsafe })`                         | currently ineffective                                                              |
| `mount(..., { onMounted })`                          | runs after every compatibility render cycle, not just the first mount              |
| `renderToString(..., { headers })`                   | currently unused                                                                   |
| `renderToString(nonLegacy, { url })`                 | currently unused                                                                   |
| `renderToString(legacy, { ctx })`                    | accepted but unused                                                                |
| `defineWebComponent(..., { schedule })`              | meaningful in Blade/view mode, not component-backed prop-update microtasks         |
| `defineWebComponent(..., { shadow })` omitted        | shadow DOM is enabled by default                                                   |

---

# **16. Configuration Playbook — Recommended Presets**

This section turns the tables above into practical “good defaults.”

---

## **16.1 New application component**

```js
createComponent({
  name: "ProfileCard",
  props: {
    name: { default: "" },
    role: { default: "" }
  },
  setup(ctx) {
    const expanded = ctx.signal(false);
    return {
      state: { expanded }
    };
  },
  template(ctx) {
    return html`
      <article>
        <h2>${() => ctx.props.name}</h2>
        <p>${() => ctx.props.role}</p>
        <button r-on:click=${() => ctx.state.expanded.set(!ctx.state.expanded())}>
          ${() => ctx.state.expanded() ? "Hide" : "Show"}
        </button>
      </article>
    `;
  }
});
```

### **Why**

* avoids inert options
* uses object-spec props
* uses fine-grained state
* behaves predictably with `update(...)`

---

## **16.2 Legacy app you cannot rewrite yet**

```js
const App = component("App", (props) => {
  return html`<div>${props.title}</div>`;
}, {
  suspense: true,
  scopedStyles: true
});

mount(App, "#app", {
  props: { title: "Legacy app" },
  scheduler: { mode: "idle", sliceMs: 12 }
});
```

### **Why**

* keeps selector mount
* keeps patch-and-rerender semantics
* uses compatibility-specific options where they actually work

---

## **16.3 SSR page with islands**

```js
const result = renderToString(Page, {
  lang: "en",
  dir: "ltr",
  nonce: cspNonce,
  inlineCriticalCss: false,
  data: {
    page: "dashboard"
  },
  islands: [
    {
      selector: "#counter-island",
      module: "/assets/islands/counter.js",
      props: { count: 3 }
    }
  ],
  preloads: [
    { href: "/assets/islands/counter.js", as: "script" }
  ]
});
```

### **Why**

* CSP-safe scripts
* avoids inline-style CSP surprises
* explicit island payload

---

## **16.4 Hydratable custom element island**

```js
defineWebComponent("rn-counter", Counter, {
  props: {
    count: { type: Number, default: 0, reflect: true }
  },
  shadow: true,
  hydrate: "auto",
  consumeSSRProps: true,
  devtools: false
});
```

### **Why**

* stable prop parsing/reflection
* SSR-friendly default hydration
* production-friendly devtools off

---

## **16.5 Blade-backed view element**

```js
defineBladeComponent("rn-dashboard-card", "dashboard.card", {
  props: {
    user: "json"
  },
  shadow: true,
  schedule: "raf",
  compileSlots: true,
  devtools: false
});
```

### **Why**

* good Blade/view-mode defaults
* keeps light-DOM slot directives compiled when needed
* uses `raf` for smoother morphing under larger templates

---

## **16.6 Streamed upgrade pass**

```js
hydrateWebComponents(container, {
  selector: "[data-rnr-ssr]",
  includeRoot: true,
  batchSize: 32,
  waitForDefine: true,
  timeoutMs: 1500
});
```

### **Why**

* deterministic upgrade timing
* avoids one giant synchronous pass
* waits for late-loaded definitions

---

## **16.7 Suspense boundary**

```js
defineSuspenseElement("rn-suspense", {
  shadow: false,
  schedule: "raf",
  consumeSSRProps: true,
  devtools: false
});
```

### **Why**

* light DOM is often easier for async placeholders
* `raf` helps visible morphing feel smoother
* payload is consumed automatically after hydration

---

# **17. Summary**

This module has a rich configuration surface, but it is **not uniform**.

The most important configuration truths are:

### **Modern component definition options are the cleanest**

Use `name`, `template`, `setup`, `props`, and `style` confidently.

### **Not every declared definition option is active**

`slots`, `directives`, and `plugins` are currently declared but not consumed in the modern factory runtime.

### **Modern scheduler config is narrower than it looks**

`definition.scheduler` only seeds `ctx.schedule`, and `sliceMs` does not affect the initial helper budget in the current build.

### **Legacy bridge options are path-sensitive**

The same `component(..., options)` object means different things depending on whether you use:

* `.mount(...)`
* exported `mount(...)`
* or legacy SSR

### **Compatibility mount has real global scheduler side effects**

Its `scheduler` option updates several subsystem schedulers, not just one instance.

### **SSR configuration is split between two render realities**

Non-legacy SSR is document-oriented and payload-aware.
Legacy SSR is compatibility-oriented and much narrower.

### **Web Component options are powerful and worth being explicit about**

Especially:

* `shadow`
* `slots`
* `hydrate`
* `consumeSSRProps`
* `props`
* `devtools`

### **Suspense and hydration have their own small but meaningful config layers**

They are intentionally narrower, but highly useful in SSR and streaming scenarios.

If you keep one practical rule from this chapter, make it this:

# **Configure by runtime path, not by API name alone.**

That is the difference between using this module successfully and fighting invisible assumptions.

---

Reply: “Begin Chapter 7” to continue.

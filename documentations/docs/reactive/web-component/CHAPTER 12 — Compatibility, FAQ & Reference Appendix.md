# **RawNode Reactive — `webComponent.js` Documentation**

## **CHAPTER 12 — Compatibility, FAQ & Reference Appendix**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This final chapter closes the documentation for `resources/assets/js/reactive/component/webComponent.js`.

It collects the long-term operational details you need when shipping RawNode Reactive web components in production:

* browser/runtime compatibility
* SSR behavior
* RawNode / WordPress / RawPress integration constraints
* frequently asked questions
* public API appendix
* option appendix
* event appendix
* lifecycle appendix
* internal state-shape snapshots
* glossary

The goal is to make this chapter useful as a **last-mile reference**: when something is unclear, this is where you check exact names, modes, events, and compatibility assumptions.

---

# **2. Compatibility Overview**

`webComponent.js` is designed to be **import-safe** in non-browser environments, but most of its meaningful behavior is browser-native.

The module can be loaded during SSR, but actual custom-element definition and mounting require DOM APIs.

---

## **2.1 Runtime support matrix**

| Environment                             | Importing module  | Defining elements                     | Mounting/rendering | Notes                                                          |
| --------------------------------------- | ----------------- | ------------------------------------- | ------------------ | -------------------------------------------------------------- |
| Modern browser                          | ✅ Supported       | ✅ Supported                           | ✅ Supported        | Primary target                                                 |
| SSR / Node without DOM                  | ✅ Safe            | `defineWebComponent()` returns `null` | ❌ No real mount    | `createWebComponentClass()` returns an empty class             |
| DOM shim / test environment             | ⚠️ Partial        | Depends on shim                       | Depends on shim    | Needs `HTMLElement`, `customElements`, DOM mutation APIs       |
| WordPress / RawPress frontend           | ✅ Supported       | ✅ Supported                           | ✅ Supported        | Works best when boot code runs after frontend DOM is available |
| Legacy browsers without Custom Elements | ✅ Import may work | ❌ Unsupported                         | ❌ Unsupported      | No polyfill path is implemented in this module                 |

> **Important**
> This file does not ship a Custom Elements polyfill, Shadow DOM polyfill, or `ElementInternals` polyfill. It uses the platform features that exist.

---

# **3. Required Browser APIs**

The following table separates **required for core behavior** from **optional for advanced features**.

| Feature/API                              | Required for                             | Fallback behavior                                                    |
| ---------------------------------------- | ---------------------------------------- | -------------------------------------------------------------------- |
| `globalThis`                             | global registry and shared symbols       | falls back to `{}` when unavailable                                  |
| `window` / `document`                    | actual definition, connection, rendering | no-op / null behavior when absent                                    |
| `HTMLElement`                            | generated custom-element classes         | throws in DOM-like environments where it is missing                  |
| `customElements.define()`                | registering normal custom elements       | `defineWebComponent()` throws if unavailable                         |
| `customElements.get()`                   | idempotent registration / lookup         | internal registry fallback only when `customElements` is unavailable |
| `customElements.upgrade()`               | deterministic SSR upgrade                | `hydrateWebComponents()` returns without work if missing             |
| `customElements.whenDefined()`           | waiting for lazy definitions             | skipped when unavailable                                             |
| `CustomEvent`                            | lifecycle and userland events            | event dispatches are wrapped defensively                             |
| `ShadowRoot` / `attachShadow()`          | shadow rendering                         | use `shadow: false` to avoid                                         |
| `queueMicrotask()`                       | update batching                          | Promise microtask fallback exists in some paths                      |
| `performance.now()`                      | timing counters                          | falls back to `Date.now()`                                           |
| `JSON.parse()` / `JSON.stringify()`      | props, SSR payloads, reflected JSON      | invalid JSON falls back to defaults/null                             |
| dynamic `import()`                       | Blade/suspense lazy imports              | required for those modes                                             |
| `template.innerHTML`                     | Blade/suspense HTML parsing              | required for HTML morph paths                                        |
| `ElementInternals` / `attachInternals()` | form-associated custom elements          | feature degrades to safe no-op behavior                              |

The companion runtime modules follow the same browser-native philosophy: `createComponent()` is DOM-required for mounting, `styleScope()` uses constructable stylesheets when available but falls back to `<style>`, and the Live DOM adapter exposes a schedule-aware morph/hydrate bridge for runtime DOM updates.   

---

# **4. SSR Compatibility**

## **4.1 Import behavior during SSR**

`webComponent.js` is safe to import in SSR code because it guards DOM access.

However:

* `defineWebComponent()` returns `null` when there is no DOM
* `defineBladeComponent()` delegates to `defineWebComponent()`, so it also returns `null`
* `hydrateWebComponents()` returns without work when DOM/custom-element upgrade APIs are absent
* `createWebComponentClass()` returns an empty class when no DOM is available
* `defineSuspenseElement()` returns `null` when no DOM is available

This is deliberate. Server code can share imports without accidentally trying to register browser-only elements.

---

## **4.2 SSR island behavior**

The client runtime expects SSR islands shaped like:

```html
<rn-example data-rnr-ssr>
  ...server-rendered HTML...

  <script type="application/json" data-rnr-props>
    {"props":{"id":1},"state":{"ready":true}}
  </script>
</rn-example>
```

The paired component public entry exposes the web-component APIs and the server-side `renderWebComponentToString()` helper, which is the natural SSR companion for this module. 

---

## **4.3 Hydration compatibility**

Hydration depends on both server markup and browser upgrade timing.

The browser must be able to upgrade the element, and the element must see hydration evidence such as:

* `data-rnr-ssr`
* `data-rnr-hydrate`
* `data-rnr-hydrated`
* SSR payload with `"hydrate": true`
* meaningful existing children

`hydrateWebComponents()` helps with deterministic upgrade timing, but the element’s own connection logic still performs the hydration decision.

---

# **5. Blade View Compatibility**

Blade-backed web components depend on external runtime modules.

`webComponent.js` expects:

| Dependency                  | Expected contract                                                                            |
| --------------------------- | -------------------------------------------------------------------------------------------- |
| `../core/Engine.js`         | exports `VanillaBlade`, `default`, or `Engine`; resulting instance supports `_executeView()` |
| `../core/ViewLoader.js`     | exports `loadView(viewName)`                                                                 |
| `../libs/reactivity.js`     | exports `reactive`, `effect`, and `untrack`                                                  |
| `../libs/compile-all.js`    | exports `compileAll(root, ctx)`                                                              |
| `../libs/liveDomAdapter.js` | exports `createLiveDomAdapter()`                                                             |

`ViewLoader` normalizes dot/slash view names, strips common view extensions, prevents traversal through conservative path normalization, tries AOT imports from `__RAWNODE_VIEW_BASE__`, and falls back to fetching and compiling templates from `/resources/views/...`. 

The Blade engine contains escaping helpers, safe HTML wrappers, attribute bags, slot helpers, environment setup, include/component helpers, and `_executeView(viewFn, ctx)` behavior used by this module’s view-backed rendering path. 

---

# **6. RawNode / WordPress / RawPress Compatibility Notes**

## **6.1 RawNode Reactive frontend**

This module is designed to live inside RawNode Reactive’s component layer.

The component public entry re-exports:

* `defineWebComponent`
* `defineBladeComponent`
* `defineWebComponents`
* `getWebComponent`
* `hydrateWebComponents`
* `createWebComponentClass`

That means application code can import the web-component surface from the component entry instead of importing this file directly when preferred. 

---

## **6.2 RawPress / server-driven pages**

For RawPress-style SSR or server-driven SPA pages, the strongest pattern is:

```text
server emits SSR island
        ↓
client defines the custom element
        ↓
client calls hydrateWebComponents(container)
        ↓
element hydrates or renders based on evidence
```

This works especially well with streamed or incrementally inserted server HTML.

---

## **6.3 WordPress frontend constraints**

When used inside WordPress themes, plugins, or shortcode-rendered markup:

* register elements after the browser has loaded the component module
* avoid defining the same tag from multiple plugin bundles
* use dashed, namespaced tag names such as `rn-product-card` or `rawnode-user-menu`
* prefer `hydrateWebComponents(container)` after AJAX/partial HTML insertion
* avoid placing sensitive PHP data in SSR payloads
* keep Blade view names static or allowlisted

> **Tip**
> In WordPress-like environments, duplicate registration is common when multiple frontend bundles load. `defineWebComponent()` protects you by returning the existing class when the tag is already defined.

---

# **7. Compatibility Presets**

## **7.1 Maximum browser-native encapsulation**

```js
defineWebComponent("rn-widget", Widget, {
  shadow: true,
  slots: "native",
  hydrate: false,
  props: {
    label: { type: String, default: "Widget" }
  }
});
```

Use this for design-system widgets where Shadow DOM is desired.

---

## **7.2 SSR-friendly light-DOM island**

```js
defineWebComponent("rn-island", Island, {
  shadow: false,
  hydrate: "auto",
  consumeSSRProps: true,
  props: {
    payload: "json"
  }
});
```

Use this for server-rendered content that should become reactive after upgrade.

---

## **7.3 Blade-backed RawPress view island**

```js
defineBladeComponent("rn-view-card", "components.view-card", {
  shadow: false,
  hydrate: "auto",
  schedule: "raf",
  props: {
    data: "json"
  }
});
```

Use this when the view file is the source of truth and client updates should morph the rendered subtree.

---

## **7.4 Conservative suspense boundary**

```js
defineSuspenseElement("rn-suspense", {
  shadow: false,
  schedule: "microtask",
  devtools: false
});
```

Use this for async view/module loading when you want ordinary light-DOM inspection and minimal diagnostics overhead.

---

# **8. FAQ**

## **8.1 Is `webComponent.js` safe to import on the server?**

Yes. The module is written to avoid DOM work at import time.

Actual browser work is guarded. For example, `defineWebComponent()` returns `null` when no DOM is available, and `hydrateWebComponents()` returns without work when it cannot access DOM/custom-element upgrade APIs.

---

## **8.2 Why does my component render inside a shadow root by default?**

Because regular web components created through `defineWebComponent()` / `createWebComponentClass()` default to **open Shadow DOM** when `shadow` is omitted.

Use this to render in light DOM:

```js
defineWebComponent("rn-card", Card, {
  shadow: false
});
```

---

## **8.3 Why does `<rn-suspense>` render in light DOM by default?**

Suspense intentionally defaults to `shadow: false`.

That makes fallback content, streamed chunks, and async HTML output easier to inspect and integrate with surrounding markup.

Enable Shadow DOM explicitly:

```js
defineSuspenseElement("rn-suspense", {
  shadow: true
});
```

---

## **8.4 Does `defineWebComponent()` redefine an existing tag?**

No.

If the tag is already defined, `defineWebComponent()` returns the existing class from `customElements.get(tag)`.

That means the first registration wins.

---

## **8.5 Can I pass a plain component object instead of `createComponent()`?**

Yes, as long as it has a `template(ctx)` function.

```js
defineWebComponent("rn-hello", {
  template(ctx) {
    return document.createTextNode(ctx.props.message);
  }
}, {
  props: {
    message: String
  }
});
```

The module wraps that definition with `createComponent()` internally.

---

## **8.6 Can I use `defineWebComponent()` for Blade views?**

Yes.

Use either:

```js
defineBladeComponent("rn-user-card", "components.user-card");
```

or:

```js
defineWebComponent("rn-user-card", null, {
  view: "components.user-card"
});
```

`defineBladeComponent()` is just the clearer shorthand.

---

## **8.7 What wins: attributes, SSR payloads, or JavaScript properties?**

Initial props are collected in this order:

```text
1. defaults
2. attributes
3. SSR payload props
4. pending JavaScript property writes
```

So pre-connected JavaScript property writes have the highest initial priority.

---

## **8.8 Why did my SSR payload disappear from the DOM?**

Because `consumeSSRProps` defaults to `true`.

The runtime removes the JSON payload node after reading it.

Use this while debugging:

```js
defineWebComponent("rn-debug", DebugComponent, {
  consumeSSRProps: false
});
```

---

## **8.9 Does `hydrateWebComponents()` render my components?**

No.

It upgrades existing DOM nodes so their normal custom-element lifecycle can run.

Rendering or hydration happens later inside `connectedCallback()`.

---

## **8.10 Does `hydrateWebComponents()` define missing tags?**

No.

It does not import modules or register elements for you.

If `waitForDefine: true` is enabled, it can wait for `customElements.whenDefined(tag)`, but something else must still define the tag.

---

## **8.11 What is the difference between `rnr:updated`, `rnr:rendered`, and `rnr:hydrated`?**

| Event          | Renderer mode    | Meaning                                                   |
| -------------- | ---------------- | --------------------------------------------------------- |
| `rnr:updated`  | component-backed | a queued prop update flushed through `handle.update(...)` |
| `rnr:hydrated` | Blade-backed     | first Blade pass bound existing SSR DOM in place          |
| `rnr:rendered` | Blade-backed     | Blade rendered/morphed the root after view execution      |

---

## **8.12 Does component-backed hydration emit `rnr:hydrated`?**

No.

`rnr:hydrated` is emitted by the Blade-backed path in this module.

Component-backed elements can hydrate through the runtime object passed into `createComponent()`, but `webComponent.js` does not emit a component-mode `rnr:hydrated` host event.

---

## **8.13 Are strings safe in component templates?**

In the `createComponent()` path, string template output is treated as text rather than parsed HTML.

That is different from Blade mode and suspense mode.

`createComponent()` explicitly documents safe string behavior and hydration through the Live DOM adapter. 

---

## **8.14 Are strings safe in suspense renderers?**

No.

Suspense string output is treated as HTML.

In morph mode, string chunks are parsed through `<template>.innerHTML`.
In append mode, string chunks are inserted with `insertAdjacentHTML(...)`.

Escape untrusted values before returning suspense HTML strings.

---

## **8.15 Can a custom element participate in native forms?**

Yes, if you enable:

```js
formAssociated: true
```

and the browser supports `ElementInternals`.

You can configure which prop becomes the form value:

```js
defineWebComponent("rn-json-field", Field, {
  formAssociated: true,
  formValueProp: "value",
  formValueSerializer(value) {
    return JSON.stringify(value);
  }
});
```

---

## **8.16 Why does `setCustomValidity()` do nothing in some browsers?**

Because it depends on `ElementInternals`.

If `attachInternals()` is unavailable or fails, the module keeps running, but validity helpers degrade to safe no-ops.

---

## **8.17 Can I use closed Shadow DOM?**

Yes.

```js
defineWebComponent("rn-private-card", Card, {
  shadow: { mode: "closed" }
});
```

The runtime keeps a private internal reference for itself.

However, closed shadow roots are harder to debug, and `options.style` uses a direct `<style>` injection branch instead of the normal `styleScope().mount(...)` path.

---

## **8.18 Can I compile directives inside slots?**

Yes, with:

```js
compileSlots: true
```

In component-backed mode, the extra slot compile path is specifically for native-slot scenarios.
In Blade-backed mode, it compiles host light-DOM content using the Blade view proxy.

The main rendered Blade subtree is already compiled after hydrate/morph.

---

## **8.19 Why is my suspense module export not found?**

Suspense resolves the module renderer in this order:

```text
mod[exportName]
mod.default
mod.render
```

If none is a function, it throws.

So a module like this works:

```js
export function render({ props }) {
  return `<p>${props.message}</p>`;
}
```

and this also works:

```js
export default function render({ props }) {
  return `<p>${props.message}</p>`;
}
```

---

## **8.20 Does the module expose a public devtools object?**

Not as a named export.

It emits `window` events named:

```text
rnr:wc:devtools
```

when devtools metadata is enabled.

Use event listeners rather than relying on internal symbols.

---

# **9. Reference Appendix — Public Exports**

| Export                    | Signature                                                           | Return                    | Purpose                                                            |
| ------------------------- | ------------------------------------------------------------------- | ------------------------- | ------------------------------------------------------------------ |
| `defineWebComponent`      | `defineWebComponent(tag, componentOrDefinition, options = {})`      | class or `null`           | Register one RawNode-backed custom element                         |
| `defineBladeComponent`    | `defineBladeComponent(tag, viewName, options = {})`                 | class or `null`           | Register one Blade view-backed custom element                      |
| `defineWebComponents`     | `defineWebComponents(map, commonOptions = {})`                      | `undefined`               | Bulk-register several tags                                         |
| `getWebComponent`         | `getWebComponent(tag)`                                              | class or `null`           | Look up a registered element class                                 |
| `hydrateWebComponents`    | `hydrateWebComponents(root = document, options = {})`               | `void` or `Promise<void>` | Eagerly upgrade SSR-marked elements                                |
| `defineSuspenseElement`   | `defineSuspenseElement(tag = "rn-suspense", options = {})`          | class or `null`           | Register async boundary element                                    |
| `createWebComponentClass` | `createWebComponentClass(tag, componentOrDefinition, options = {})` | class                     | Create the generated `HTMLElement` subclass without registering it |

---

# **10. Reference Appendix — Main Options**

## **10.1 Regular web component options**

| Option                | Type                                  |                       Default | Applies to           |
| --------------------- | ------------------------------------- | ----------------------------: | -------------------- |
| `props`               | `object \| string[]`                  |                          `{}` | component + Blade    |
| `shadow`              | `boolean \| object`                   |                        `true` | component + Blade    |
| `slots`               | `"native" \| "manual"`                |         derived from `shadow` | component            |
| `compileSlots`        | `boolean`                             |                       `false` | component + Blade    |
| `style`               | `string \| () => string`              |                         unset | component + Blade    |
| `view`                | `string`                              |                         unset | Blade mode           |
| `schedule`            | `"microtask" \| "raf" \| "idle"`      | `"microtask"` for morph paths | Blade                |
| `engine`              | object                                |                         unset | Blade                |
| `engineConfig`        | object                                |                          `{}` | Blade                |
| `hydrate`             | `false \| "always" \| "auto" \| true` |                      `"auto"` | component + Blade    |
| `consumeSSRProps`     | `boolean`                             |                        `true` | component + Blade    |
| `devtools`            | `boolean`                             |                        `true` | component + Blade    |
| `formAssociated`      | `boolean`                             |                       `false` | generated class      |
| `formValueProp`       | `string`                              |                     `"value"` | form-associated mode |
| `formValueSerializer` | function                              |                        `null` | form-associated mode |

---

## **10.2 Suspense options**

| Option            | Type                             |       Default | Meaning                          |
| ----------------- | -------------------------------- | ------------: | -------------------------------- |
| `shadow`          | `boolean \| object`              |       `false` | Suspense root strategy           |
| `schedule`        | `"microtask" \| "raf" \| "idle"` | `"microtask"` | Default morph schedule           |
| `consumeSSRProps` | `boolean`                        |        `true` | Remove SSR payload after reading |
| `devtools`        | `boolean`                        |        `true` | Track suspense metadata          |
| `engine`          | object                           |         unset | Explicit Blade engine            |
| `engineConfig`    | object                           |          `{}` | Lazy Blade engine configuration  |

---

## **10.3 Hydration utility options**

| Option          | Type      |            Default | Meaning                                            |
| --------------- | --------- | -----------------: | -------------------------------------------------- |
| `selector`      | `string`  | `"[data-rnr-ssr]"` | Candidate selector                                 |
| `includeRoot`   | `boolean` |             `true` | Include root element itself when matching          |
| `batchSize`     | `number`  |               `64` | Upgrade chunk size                                 |
| `waitForDefine` | `boolean` |            `false` | Return a promise and wait for definitions          |
| `timeoutMs`     | `number`  |                `0` | Maximum wait time for undefined tags in await mode |

---

# **11. Reference Appendix — Prop Definition Forms**

## **11.1 Shorthand forms**

```js
props: ["title", "subtitle"]
```

```js
props: {
  count: Number,
  active: Boolean,
  user: "json"
}
```

## **11.2 Long form**

```js
props: {
  count: {
    type: Number,
    default: 0,
    reflect: true,
    attr: "count"
  },

  user: {
    type: "json",
    default: null,
    parse(raw) {
      return JSON.parse(raw);
    },
    serialize(value) {
      return JSON.stringify(value);
    }
  }
}
```

## **11.3 Long-form fields**

| Field       | Meaning                              |
| ----------- | ------------------------------------ |
| `type`      | built-in parse/serialize hint        |
| `default`   | value or factory function            |
| `reflect`   | enables prop-to-attribute reflection |
| `attr`      | explicit attribute name              |
| `attribute` | alias for `attr`                     |
| `parse`     | custom attribute parser              |
| `serialize` | custom reflection serializer         |

---

# **12. Reference Appendix — Event Names**

## **12.1 Regular web-component events**

| Event              | Mode              | Detail          |
| ------------------ | ----------------- | --------------- |
| `rnr:connected`    | component + Blade | `{ tag }`       |
| `rnr:mounted`      | component + Blade | none            |
| `rnr:updated`      | component         | `{ props, ms }` |
| `rnr:hydrated`     | Blade             | `{ ms }`        |
| `rnr:rendered`     | Blade             | `{ ms }`        |
| `rnr:disconnected` | component + Blade | none            |

## **12.2 Suspense events**

| Event                   | Detail             |
| ----------------------- | ------------------ |
| `rnr:suspense:pending`  | `{ view, module }` |
| `rnr:suspense:resolved` | `{ ms }`           |

## **12.3 Devtools event**

| Event             | Target   | Detail          |
| ----------------- | -------- | --------------- |
| `rnr:wc:devtools` | `window` | `{ type, rec }` |

Possible `type` values:

* `register`
* `update`
* `unregister`

---

# **13. Reference Appendix — Lifecycle Hooks**

## **13.1 Generated regular element lifecycle**

```text
constructor()
  ↓
connectedCallback()
  ↓
attributeChangedCallback(...) as attributes change
  ↓
disconnectedCallback()
```

## **13.2 Form-associated callbacks**

When `formAssociated: true` is active and the platform supports it, the generated class also implements:

| Callback                          | Behavior                                 |
| --------------------------------- | ---------------------------------------- |
| `formAssociatedCallback(form)`    | stores form reference                    |
| `formDisabledCallback(disabled)`  | mirrors disabled state to host attribute |
| `formResetCallback()`             | resets configured value prop             |
| `formStateRestoreCallback(state)` | restores configured value prop           |

## **13.3 Validity helper methods**

| Method                                | Behavior                                                        |
| ------------------------------------- | --------------------------------------------------------------- |
| `setValidity(flags, message, anchor)` | delegates to `ElementInternals.setValidity(...)` when available |
| `setCustomValidity(message)`          | sets/clears custom error state when available                   |

---

# **14. Reference Appendix — SSR Payload Shape**

## **14.1 Preferred payload**

```html
<script type="application/json" data-rnr-props>
  {
    "props": {
      "name": "Ada"
    },
    "state": {
      "ready": true
    },
    "hydrate": true
  }
</script>
```

## **14.2 Accepted minimal payload**

```html
<script type="application/json" data-rnr-props>
  {
    "name": "Ada"
  }
</script>
```

When `props` is absent, the parsed object itself is treated as props.

## **14.3 Accepted node types**

| Node                                              | Accepted?                                  |
| ------------------------------------------------- | ------------------------------------------ |
| `<script type="application/json" data-rnr-props>` | ✅                                          |
| `<template data-rnr-props>`                       | ✅                                          |
| `<script data-rnr-state>`                         | ignored by the payload reader in this file |
| arbitrary JSON elsewhere                          | ignored                                    |

---

# **15. Reference Appendix — Internal State Shape Snapshots**

These are **debugging references only**.
They are not public API.

## **15.1 Component-backed element**

```js
{
  __rnrProps: {},
  __rnrPending: {},
  __rnrMounted: true,
  __rnrAttrSync: false,
  __rnrUpdateQueued: false,
  __rnrShadow: ShadowRootOrNull,
  __rnrRoot: Element,
  __rnrHandle: {
    update(nextProps) {},
    unmount() {}
  },
  __rnrBlade: null,
  __rnrSSR: nullOrPayload,
  __rnrHydrate: trueOrFalse,
  __rnrPerf: {
    mountCount: 1,
    updateCount: 0,
    renderCount: 0,
    lastUpdateMs: 0,
    lastRenderMs: 0,
    lastUpdatedAt: 0,
    lastRenderedAt: 0
  },
  __rnrDevId: "wc_..."
}
```

---

## **15.2 Blade-backed element**

```js
{
  __rnrProps: reactiveDataBag,
  __rnrBlade: {
    data: reactiveDataBag,
    viewProxy: Proxy,
    stop: Function,
    unbind: Function,
    unbindSlots: Function
  },
  __rnrSSR: nullOrPayload,
  __rnrHydrate: trueOrFalse,
  __rnrPerf: {
    renderCount: 1,
    lastRenderMs: 2.4,
    lastRenderedAt: 1710000000000
  }
}
```

---

## **15.3 Suspense element**

```js
{
  __rnrRoot: Element,
  __rnrShadow: ShadowRootOrNull,
  __rnrToken: 1,
  __rnrUnbind: FunctionOrNull,
  __rnrDevId: "wc_...",
  __rnrPerf: {
    renderCount: 1,
    lastRenderMs: 5.2,
    lastRenderedAt: 1710000000000
  }
}
```

> **Warning**
> These fields are useful for diagnostics and learning, but application code should not depend on them.

---

# **16. Reference Appendix — Glossary**

| Term                               | Meaning                                                                                         |
| ---------------------------------- | ----------------------------------------------------------------------------------------------- |
| **custom element**                 | A browser-native element class registered with `customElements.define(...)`                     |
| **host**                           | The custom element instance itself                                                              |
| **render root**                    | The DOM node where rendering happens: host in light DOM, or `[data-rnr-root]` inside shadow DOM |
| **component-backed element**       | A custom element whose renderer is a `createComponent()` factory or plain component definition  |
| **Blade-backed element**           | A custom element whose renderer is selected by `options.view`                                   |
| **suspense element**               | The async boundary element defined by `defineSuspenseElement()`                                 |
| **SSR island**                     | Server-rendered custom-element markup that later upgrades and hydrates on the client            |
| **SSR payload**                    | Embedded JSON carrying props/state for hydration                                                |
| **hydrate**                        | Attach behavior to existing DOM instead of replacing it                                         |
| **morph**                          | Update DOM children by diffing/applying changes rather than full replacement                    |
| **native slots**                   | Real browser `<slot>` projection in Shadow DOM                                                  |
| **manual slots**                   | Runtime-extracted light DOM child buckets passed into component mount                           |
| **reflection**                     | Syncing JavaScript property values back to HTML attributes                                      |
| **form-associated custom element** | A custom element participating in native form lifecycle through `ElementInternals`              |
| **devtools registry**              | Internal zero-dependency map of mounted web-component metadata                                  |
| **AOT view**                       | Precompiled view module loaded from a configured build base                                     |
| **JIT view**                       | Template fetched and compiled in the browser by `ViewLoader`                                    |

---

# **17. Final Production Checklist**

Before shipping a custom element based on this module, confirm:

* the tag name contains a dash
* the element is registered exactly once
* `shadow` is intentionally chosen
* public props are declared in `props`
* only small safe props use `reflect: true`
* SSR payloads contain no secrets
* `hydrate` is either intentionally `auto`, `false`, or `"always"`
* `consumeSSRProps` is restored to `true` after debugging
* Blade view names are static or allowlisted
* suspense module URLs are static or allowlisted
* untrusted text uses DOM text APIs or escaped view output
* form-associated values are validated server-side
* lifecycle events are observed where integration needs timing guarantees
* `devtools: false` is used for sensitive production elements when appropriate

---

# **18. Closing Summary**

`webComponent.js` is the RawNode Reactive module that turns framework UI into **native, reusable, SSR-aware browser elements**.

Across the full documentation, the key truths are:

* `defineWebComponent()` is the primary entry point
* `defineBladeComponent()` is the Blade shorthand
* `createWebComponentClass()` is the low-level class factory
* `hydrateWebComponents()` controls deterministic SSR upgrade timing
* `defineSuspenseElement()` gives you an async boundary element
* regular elements default to open Shadow DOM
* suspense defaults to light DOM
* hydration is evidence-driven by default
* Blade mode hydrates first, then morphs later
* component mode is the cheaper high-frequency update path
* suspense is for meaningful async boundaries, not tiny local updates
* form association is real but platform-dependent
* safety depends on choosing the right rendering path for trusted vs untrusted content

The module’s philosophy is consistent from start to finish:

> **use the browser’s platform primitives**
> **wrap RawNode renderers cleanly**
> **hydrate when SSR evidence exists**
> **lazy-load expensive integrations**
> **clean up predictably**
> **keep the API small but production-grade**

That makes `webComponent.js` a strong foundation for RawNode Reactive applications that need reusable widgets, SSR islands, Blade-backed frontend views, and async rendering boundaries—all while staying build-free and platform-native.

---

## **CHAPTER 12 COMPLETE**

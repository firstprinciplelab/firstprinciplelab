# **RawNode Reactive — `webComponent.js` Documentation**

## **CHAPTER 6 — Configuration & Options Deep Dive**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter is the **practical configuration manual** for `webComponent.js`.

Chapters 4 and 5 documented each public API one by one. This chapter goes deeper into **how the options actually interact** at runtime: which defaults are computed, which values override others, what changes between component-backed mode and Blade-backed mode, how hydration decides what to do, and which combinations are the safest choices in production. `webComponent.js` computes most of its behavior from a small set of option groups: prop schema, DOM topology, hydration/SSR behavior, Blade/view settings, devtools, and form-association controls. Suspense has its own parallel option set and its own default profile.  

> **✅ Confirmed**
> Regular RawNode web components default to **open Shadow DOM** when `shadow` is omitted.
> The built-in suspense element defaults to **light DOM** when `shadow` is omitted.  

---

# **2. Configuration Mental Model**

The easiest way to reason about configuration in this module is to split it into **three layers**.

## **2.1 Layer 1 — Registration-time options**

These are the objects passed to:

* `defineWebComponent(...)`
* `defineBladeComponent(...)`
* `createWebComponentClass(...)`
* `defineSuspenseElement(...)`
* `hydrateWebComponents(...)`

They decide the **shape of the host runtime**:

* whether the host has a shadow root
* how props are parsed
* whether Blade mode is enabled
* whether hydration is allowed
* whether devtools metadata is tracked
* whether the element participates in native forms  

## **2.2 Layer 2 — Instance-time inputs**

Once an element exists in the DOM, instance-level inputs take over:

* HTML attributes
* JavaScript property writes
* live suspense attributes such as `view`, `module`, `schedule`, and `mode`
* slot content
* existing DOM children that may indicate SSR markup  

## **2.3 Layer 3 — SSR payload hints**

If the host contains an embedded payload such as:

```html
<script type="application/json" data-rnr-props>
  {"props":{"name":"Ada"},"state":{"count":1},"hydrate":true}
</script>
```

that payload can override or influence:

* initial props
* initial state passed into hydration-aware runtime paths
* whether hydration is forced on by the payload itself  

## **2.4 The real precedence flow**

```text
registration options
        ↓
host root / renderer mode decided
        ↓
defaults from prop schema
        ↓
HTML attributes
        ↓
SSR payload
        ↓
pre-connected JS property writes
        ↓
connected mount / hydrate
        ↓
runtime updates from props, attrs, or async suspense inputs
```

That precedence is one of the most important things to remember when debugging “why did my element render with this value?”. The initial prop collector explicitly applies defaults first, then attributes, then SSR payload props, then pending explicit property assignments made before connection. 

---

# **3. Default Matrix**

This table is the “read this first” version of the module’s defaults.

| Concern               | Regular Web Component (`defineWebComponent` / `createWebComponentClass`) | Suspense (`defineSuspenseElement`)                       | Notes                                                       |
| --------------------- | ------------------------------------------------------------------------ | -------------------------------------------------------- | ----------------------------------------------------------- |
| `shadow`              | **enabled**, `open`                                                      | **disabled**                                             | biggest default difference in the file                      |
| `slots`               | `"native"` when shadow is enabled, otherwise `"manual"`                  | n/a                                                      | suspense does not use component slot modes                  |
| `compileSlots`        | `false`                                                                  | n/a as registration option                               | suspense always recompiles its rendered chunks              |
| `hydrate`             | `"auto"`                                                                 | n/a as direct option                                     | suspense still reads SSR payload props                      |
| `consumeSSRProps`     | `true`                                                                   | `true`                                                   | payload nodes are removed after reading unless disabled     |
| `devtools`            | `true`                                                                   | `true`                                                   | registers instance metadata and emits devtools events       |
| `formAssociated`      | `false`                                                                  | `false` / unsupported                                    | only regular class factory supports it                      |
| `formValueProp`       | `"value"`                                                                | n/a                                                      | form-associated mode only                                   |
| `formValueSerializer` | `null`                                                                   | n/a                                                      | form-associated mode only                                   |
| `schedule`            | used in Blade morphing                                                   | `"microtask"` default, overridable per element attribute | component-backed prop updates still use microtasks directly |
| renderer selection    | component by default, Blade when `view` is set                           | Blade when `view` is set, module when `module` is set    | in suspense, `view` wins over `module`                      |
| stream mode           | n/a                                                                      | `"morph"` default                                        | exact `"append"` enables append mode                        |

These defaults are not documented guesses. They are computed directly in the option normalization logic for the class factory and suspense factory.  

> **⚠️ Advanced**
> `hydrate: "always"` is supported, but the code comments explicitly frame it as an advanced mode that should only be used when SSR markup is guaranteed to exist. 

---

# **4. Prop Schema Deep Dive (`options.props`)**

`props` is the most important option in the whole module, because it defines the **contract between HTML, JavaScript properties, and runtime state**.

---

## **4.1 Accepted forms**

The class factory accepts all of these shapes:

| Form                  | Example                                                         | Behavior                                                                |
| --------------------- | --------------------------------------------------------------- | ----------------------------------------------------------------------- |
| array shorthand       | `props: ["title", "count"]`                                     | each prop becomes a string-typed prop with kebab-case attribute mapping |
| constructor shorthand | `props: { count: Number, enabled: Boolean }`                    | uses built-in type parsing                                              |
| string shorthand      | `props: { user: "json" }`                                       | especially useful for JSON data                                         |
| full object form      | `props: { count: { type: Number, default: 0, reflect: true } }` | full control over parsing, defaults, reflection, and attribute name     |

Internally, the module normalizes all of these into a `propDefs` map plus `attrToProp` and `propToAttr` lookup tables. It also supports `attribute` as an alias for `attr`. 

---

## **4.2 Long-form prop definition fields**

| Field       | Type            |                 Default | Meaning                                       | Deep note                                                                                                       |
| ----------- | --------------- | ----------------------: | --------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `type`      | any             |                 `"any"` | parse/serialize hint                          | supports constructors like `String`, `Number`, `Boolean`, `Object`, `Array`, plus `"json"` and custom functions |
| `default`   | any or function |                   unset | default prop value                            | function defaults are executed per instance                                                                     |
| `reflect`   | boolean         |                 `false` | mirror property changes back to the attribute | reflection is opt-in                                                                                            |
| `attr`      | string          | derived kebab-case name | explicit attribute name                       | strongest attribute-name field                                                                                  |
| `attribute` | string          |                   unset | alias for `attr`                              | normalized to `attr`                                                                                            |
| `parse`     | function        |                   unset | custom attribute parser                       | if it throws, the module falls back to `default`                                                                |
| `serialize` | function        |                   unset | custom reflection serializer                  | if it throws, the module treats the result as `null`                                                            |

The parser/serializer fallback behavior is especially important: the module does not propagate parser/serializer errors outward during normal prop handling. It silently falls back to the default or to attribute removal semantics. 

---

## **4.3 Attribute naming rules**

If you do **not** provide `attr`, the runtime uses kebab-case.

| Prop       | Default attribute |
| ---------- | ----------------- |
| `userName` | `user-name`       |
| `isOpen`   | `is-open`         |
| `data_id`  | `data-id`         |

That kebab conversion is shared across shorthand and full-form schemas.  

---

## **4.4 Built-in parse rules**

Without a custom `parse()` function, attribute values are interpreted like this:

| Declared type               | Runtime parse rule                                                              |
| --------------------------- | ------------------------------------------------------------------------------- |
| `Boolean` / `"boolean"`     | attribute present → `true`; removed / null → `false` in runtime change handling |
| `Number` / `"number"`       | finite numeric conversion, otherwise `default`                                  |
| `Object`, `Array`, `"json"` | `JSON.parse(...)`, otherwise `default`                                          |
| anything else               | string conversion                                                               |

One subtle detail matters here:

> **Boolean defaults and boolean removals are not the same thing.**

During initial collection, a missing boolean attribute leaves the declared default intact. But during later `attributeChangedCallback()` handling, removing the attribute parses as `false`, because the boolean parser simply checks `raw !== null`. That makes booleans feel native, but it also means “attribute removed” does **not** restore the default automatically.   

---

## **4.5 Built-in serialize rules**

Without a custom `serialize()` function, reflection works like this:

| Declared type               | Reflected attribute result                     |
| --------------------------- | ---------------------------------------------- |
| `Boolean`                   | `""` when truthy, attribute removed when falsy |
| `Object`, `Array`, `"json"` | `JSON.stringify(value)`                        |
| `null` / `undefined`        | attribute removed                              |
| anything else               | `String(value)`                                |

If your custom serializer returns `null` or throws, the reflection path removes the attribute. That behavior comes from the serializer wrapper plus `__reflectPropToAttr()`.  

---

## **4.6 Initial precedence for prop values**

The initial prop collector applies values in this exact order:

```text
1. prop defaults
2. host attributes
3. SSR payload props
4. pending JS property assignments made before connection
```

That means a value set with:

```js
const el = document.createElement("rn-card");
el.count = 5;
document.body.appendChild(el);
```

will beat both the attribute and the SSR payload, because the property write lands in `__rnrPending` and is applied last during first mount. 

---

## **4.7 Example — robust mixed prop schema**

```js
defineWebComponent("rn-filter-chip", {
  template(ctx) {
    const span = document.createElement("span");
    span.textContent = JSON.stringify({
      label: ctx.props.label,
      active: ctx.props.active,
      count: ctx.props.count,
      meta: ctx.props.meta
    });
    return span;
  }
}, {
  props: {
    label: { type: String, default: "All", reflect: true },
    active: { type: Boolean, default: false, reflect: true },
    count: { type: Number, default: 0, reflect: true },
    meta: {
      type: "json",
      default: () => ({ source: "ui" }),
      reflect: false
    }
  },
  shadow: false
});
```

### **Why this is a good production shape**

* strings and numbers remain HTML-friendly
* booleans map naturally to attribute presence
* structured data stays in a non-reflected JSON prop
* defaults are deterministic
* only presentation-friendly props reflect back to the DOM

---

## **4.8 Recommended rules for prop schemas**

### **Use array shorthand only for tiny string-only tags**

```js
props: ["title", "subtitle"]
```

### **Use constructor shorthand when the type is obvious**

```js
props: {
  count: Number,
  active: Boolean
}
```

### **Use long-form schemas for anything public or reusable**

```js
props: {
  count: { type: Number, default: 0, reflect: true },
  user: { type: "json", default: null }
}
```

> **Tip**
> Reserve `reflect: true` for props that are genuinely useful to inspect or control from HTML.
> Reflecting large objects as JSON is valid, but often noisy.

---

# **5. DOM Topology Options**

These options decide **where the element renders** and **how child content is treated**.

---

## **5.1 `shadow`**

`shadow` is normalized by a dedicated helper:

| Input                      | Effective result                                 |
| -------------------------- | ------------------------------------------------ |
| `false`                    | no shadow root                                   |
| `true`                     | enabled, `mode: "open"`, `delegatesFocus: false` |
| `undefined` / omitted      | same as `true` for normal web components         |
| `{ mode: "open" }`         | open shadow root                                 |
| `{ mode: "closed" }`       | closed shadow root                               |
| `{ delegatesFocus: true }` | enabled with focus delegation                    |

Regular web components use `normalizeShadowOption(options.shadow)`, so omitting `shadow` enables open Shadow DOM. Suspense uses `normalizeShadowOption(options.shadow === undefined ? false : options.shadow)`, so omitting `shadow` there disables it.  

### **When to choose each**

| Use                                                        | Recommended `shadow` value               |
| ---------------------------------------------------------- | ---------------------------------------- |
| encapsulated widget / design-system component              | `true`                                   |
| SSR island that should expose ordinary DOM to outside code | `false`                                  |
| private implementation surface                             | `{ mode: "closed" }`                     |
| keyboard-heavy shadow control                              | `{ mode: "open", delegatesFocus: true }` |

---

## **5.2 `slots`**

`slots` controls how **component-backed** elements treat light-DOM children.

| Value      | Meaning                                                                             |
| ---------- | ----------------------------------------------------------------------------------- |
| `"native"` | use real Shadow DOM slots                                                           |
| `"manual"` | extract light DOM nodes into named buckets and pass them into the component runtime |

Computed default:

```text
shadow enabled  → "native"
shadow disabled → "manual"
```

In component mode, the runtime passes `nativeSlots` into `createComponent().mount(...)`, and manual slot extraction uses `takeLightDomSlots(...)` unless hydration is active. During hydration, manual slot extraction is intentionally skipped so SSR DOM is not stripped prematurely.   

---

## **5.3 `compileSlots`**

This option is intentionally narrow:

```js
const compileSlots = options.compileSlots === true;
```

So only **exactly** `true` enables it. Anything else is treated as off. 

### **What it does in component-backed mode**

If:

* `compileSlots === true`, and
* slot mode is `"native"`

then after component mount, the runtime lazily loads `compileAll()` and compiles directives against the host using the mounted component context. That makes directives inside slotted light-DOM content reactive and host-aware. 

### **What it does in Blade-backed mode**

In Blade mode, `options.compileSlots` causes the runtime to run:

```js
compileAll(this, viewProxy)
```

against the host light DOM before the render effect continues. This is a different code path from component mode, but the purpose is similar: make outer light-DOM content directive-aware.  

> **⚠️ Important**
> `compileSlots` is **not** a generic “compile everything always” flag.
> In component mode, it only does extra work for **native-slot** scenarios.

---

## **5.4 `style`**

`style` may be either:

* a CSS string
* a function returning a CSS string

The value is resolved during `connectedCallback()`, not at definition time. 

### **Normal path (light DOM or open shadow)**

In the common path, `webComponent.js` delegates to `styleScope(css, { mode, name: tag })`, then mounts that scope helper on the host. The chosen scope mode is:

* `"shadow"` when shadow is enabled
* `"attr"` when shadow is disabled  

The companion `styleScope()` runtime is worth understanding because it affects what “style” really means here:

* it is build-free
* it supports `attr`, `shadow`, and `global` modes
* attr-mode CSS is selector-rewritten non-blockingly
* shadow-mode uses shadow attachment + adopted stylesheets when possible
* `@import javascript:` is sanitized out
* constructable stylesheets are used when available, with `<style>` fallback otherwise   

### **Closed-shadow special case**

Closed shadow roots are handled differently.
The host injects a raw `<style>` tag directly into the private shadow root instead of calling `styleScope()`. That preserves style isolation, but it also means you are **not** using the normal styleScope sanitization / nonce / rewrite path there. 

> **Warning**
> If you use `shadow: { mode: "closed" }`, treat `options.style` as trusted developer CSS.
> The closed-shadow branch does a direct `style.textContent = css`.

---

## **5.5 Example — two topology presets**

### **A. Encapsulated widget**

```js
defineWebComponent("rn-avatar", AvatarComponent, {
  shadow: true,
  slots: "native",
  style: `
    :host { display: inline-block; }
    img { border-radius: 999px; }
  `
});
```

### **B. SSR-friendly light-DOM island**

```js
defineWebComponent("rn-article-card", ArticleCard, {
  shadow: false,
  slots: "manual",
  hydrate: "auto",
  style: `
    .article-card { display: block; }
  `
});
```

---

# **6. Renderer and View Options**

These options decide whether the host runs a **component renderer** or a **Blade renderer**.

---

## **6.1 `view`**

`view` is the mode switch.

If `options.view` is a non-empty string, the generated class runs in Blade-backed mode. In that case, the component input is not normalized into a `createComponent()` factory at all. If `view` is absent, the runtime expects either a `.mount()` factory or a plain `{ template(ctx) {} }` definition. 

### **Practical consequence**

This is valid:

```js
defineWebComponent("rn-user-card", null, {
  view: "components.user-card"
});
```

because once `view` is present, `componentOrDefinition` is no longer required for the host to know what renderer to use.

---

## **6.2 `engine`**

`engine` is an optional Blade engine instance.

The class only uses it directly when:

* it is an object, and
* it exposes `_executeView`

Otherwise it lazily creates a shared engine instance through the internal `getBladeEngine(...)` path. 

### **Use `engine` when**

* you already own a configured shared Blade engine
* you need a custom engine store or environment wiring
* you want to avoid repeated implicit engine setup

---

## **6.3 `engineConfig`**

`engineConfig` is only used when `engine` is **not** supplied.
It is passed into the lazy engine factory. 

This makes `engineConfig` a “configure the implicit engine” option, not a general render option.

---

## **6.4 `schedule`**

`schedule` is one of the easiest options to misunderstand.

### **Where it matters**

| Mode                              | Does `schedule` matter?                               |
| --------------------------------- | ----------------------------------------------------- |
| component-backed property updates | **No** — those always use `queueMicrotask(...)`       |
| Blade morphing                    | **Yes**                                               |
| suspense morphing                 | **Yes**                                               |
| hydration utility batching        | separate option family in `hydrateWebComponents(...)` |

In Blade mode, `schedule` becomes the scheduling hint passed into the Live DOM adapter when morphing the rendered HTML. In suspense, the registration option sets a default, but the element’s `schedule` **attribute** overrides it per instance.   

### **Supported values**

* `"microtask"`
* `"raf"`
* `"idle"`

> **Tip**
> Use `"microtask"` for correctness-first general UI.
> Use `"raf"` for visible UI transitions or animation-sensitive updates.
> Use `"idle"` only when delayed, lower-priority morphing is acceptable.

---

## **6.5 Blade-mode configuration example**

```js
defineBladeComponent("rn-post-card", "components.post-card", {
  props: {
    post: "json"
  },
  shadow: false,
  hydrate: "auto",
  schedule: "raf",
  compileSlots: true
});
```

### **Why this is a strong Blade preset**

* light DOM is friendly to SSR islands
* auto hydration preserves server HTML when present
* morphing waits for animation frames
* outer light DOM can still get directive compilation

---

# **7. SSR and Hydration Options**

This module is unusually strong in this area, so the hydration-related options deserve careful attention.

---

## **7.1 `hydrate`**

The class factory normalizes `hydrate` into three effective modes:

| Value                        | Effective behavior                                                                      |
| ---------------------------- | --------------------------------------------------------------------------------------- |
| `false`                      | never hydrate; always client-render                                                     |
| `"always"`                   | force hydration path                                                                    |
| `true`, `"auto"`, or omitted | auto-detect hydration                                                                   |
| other strings                | advanced / non-standard; the runtime still falls through its non-forced detection logic |

The source comments explicitly describe `"auto"` as the default, `false` as “always client-render,” and `"always"` as the advanced forced-hydration path. 

### **Auto-detection signals**

In auto mode, the runtime hydrates when it sees evidence such as:

* SSR payload with `hydrate: true`
* `data-rnr-ssr`
* `data-rnr-hydrate`
* `data-rnr-hydrated`
* existing meaningful children that are not just JSON payload scripts

The helper that checks “meaningful children” intentionally ignores comments, blank text nodes, and the embedded JSON payload nodes used for SSR state transfer. 

---

## **7.2 `consumeSSRProps`**

Default:

```js
options.consumeSSRProps !== false
```

So payload consumption is **on** unless you explicitly switch it off. That means payload nodes are removed after the runtime reads them. This is true for regular elements and for suspense.   

### **Use `consumeSSRProps: false` when**

* you are debugging SSR payload issues
* you want the payload node left in the DOM for inspection
* another tool expects to read the same payload later

### **Use the default (`true`) when**

* you want cleaner final DOM
* you do not need to inspect the payload after upgrade
* you want a normal production hydration path

---

## **7.3 SSR payload contract**

The payload reader accepts either:

* `<script type="application/json" data-rnr-props>...</script>`
* `<template data-rnr-props>...</template>`

Supported fields inside that JSON are:

| Field     | Meaning                                          |
| --------- | ------------------------------------------------ |
| `props`   | initial props object                             |
| `state`   | initial SSR state object                         |
| `hydrate` | when strictly `true`, acts as hydration evidence |

A useful nuance: if `parsed.props` is missing entirely, the runtime treats the parsed object itself as the props object. That makes both of these valid:

```json
{"props":{"name":"Ada"}}
```

```json
{"name":"Ada"}
```

The first is the clearer convention, but both are accepted by the reader. 

---

## **7.4 Pairing with the SSR helper**

The server-side helper `renderWebComponentToString(...)` is the natural partner for this runtime. When hydration is enabled server-side, it emits `data-rnr-ssr` by default and embeds a `data-rnr-props` JSON script payload containing props and optional state. That is exactly the shape this client runtime expects during upgrade. 

### **Server-side pattern**

```js
renderWebComponentToString("rn-counter", "<button>1</button>", {
  props: { count: 1 },
  state: { count: 1 },
  hydrate: true
});
```

### **Client-side result**

The host can upgrade in place, read the payload, and hydrate instead of re-rendering from scratch when the rest of the configuration allows it.

---

## **7.5 `hydrateWebComponents(...)` tuning options**

The deterministic upgrader has its own option family:

| Option          |            Default | What it changes                                                                        |
| --------------- | -----------------: | -------------------------------------------------------------------------------------- |
| `selector`      | `"[data-rnr-ssr]"` | which nodes count as hydration candidates                                              |
| `includeRoot`   |             `true` | whether the root element itself is checked when applicable                             |
| `batchSize`     |               `64` | how many nodes are processed per chunk                                                 |
| `waitForDefine` |            `false` | whether the function returns immediately or waits for undefined tags to become defined |
| `timeoutMs`     |                `0` | max wait time in await mode                                                            |

The upgrader batches work to avoid long tasks. When `waitForDefine` is off, it chunks on microtasks. When it is on, it waits for definition promises in batches. 

> **Tip**
> For streamed HTML, call `hydrateWebComponents(container)` on the newly updated container instead of rescanning the full document over and over.

---

## **7.6 Suspense prop precedence is different**

In suspense, prop merging happens like this:

```js
Object.assign({}, fromAttr || {}, fromSSR || {})
```

So if both sources provide the same key, the **SSR payload wins**, not the `props` attribute JSON. That is a small but important difference from what many people expect. 

---

## **7.7 Example — keep payload nodes for debugging**

```js
defineBladeComponent("rn-debug-card", "components.debug-card", {
  props: {
    user: "json"
  },
  shadow: false,
  hydrate: "auto",
  consumeSSRProps: false
});
```

This is useful during integration work when you want to inspect the payload node after connection and verify exactly what the server emitted.

---

# **8. Diagnostics and Form Options**

---

## **8.1 `devtools`**

`devtools` is enabled unless you explicitly set:

```js
devtools: false
```

When enabled, the runtime registers per-instance metadata in a global devtools registry and emits `window`-level `CustomEvent`s named:

```text
rnr:wc:devtools
```

The tracked metadata includes instance id, tag, counts for mount/update/render, timing fields, props snapshots, state snapshots, and mode (`component`, `blade`, or `suspense`). The helper also exposes a `snapshot()` method internally for tooling.  

### **Recommended usage**

| Environment            | Recommendation                                   |
| ---------------------- | ------------------------------------------------ |
| local development      | leave enabled                                    |
| profiling/debug builds | leave enabled                                    |
| production             | disable if you want the leanest bookkeeping path |

> **Note**
> This is already a cheap, zero-dependency system. Disabling it is an optimization choice, not a correctness requirement.

---

## **8.2 `formAssociated`**

When `formAssociated: true`, the generated class opts into native form-associated custom-element behavior and tries to call `attachInternals()` in the constructor. If the platform supports it, the element can participate in form submission, reset, restore, and validity APIs.  

### **Related options**

| Option                |   Default | Purpose                                                                 |
| --------------------- | --------: | ----------------------------------------------------------------------- |
| `formAssociated`      |   `false` | enable form-associated behavior                                         |
| `formValueProp`       | `"value"` | which prop is mirrored into the form value                              |
| `formValueSerializer` |    `null` | custom function that turns the prop value into the submitted form value |

### **Default serialization**

If you do not provide a serializer:

* `null` / `undefined` → `null`
* `string` → unchanged
* `number` / `boolean` → stringified
* object / array → JSON when possible, otherwise `String(value)` 

### **Reset and restore behavior**

* `formResetCallback()` resets the chosen prop to its declared default, or `null`
* `formStateRestoreCallback(state)` writes the restored browser state into the chosen prop
* `setValidity(...)` and `setCustomValidity(...)` delegate to `ElementInternals` when available, otherwise they are safe no-ops 

### **Graceful degradation**

If the browser lacks `attachInternals()`, the class still exists, but native form integration helpers effectively degrade to no-ops. That is an intentional compatibility choice in the implementation. 

---

## **8.3 Example — custom form serializer**

```js
defineWebComponent("rn-range-field", {
  template(ctx) {
    const output = document.createElement("output");
    output.textContent = `${ctx.props.min}-${ctx.props.max}`;
    return output;
  }
}, {
  props: {
    min: { type: Number, default: 0 },
    max: { type: Number, default: 100 },
    value: {
      type: Object,
      default: () => ({ min: 0, max: 100 })
    }
  },
  formAssociated: true,
  formValueProp: "value",
  formValueSerializer(value) {
    return JSON.stringify(value);
  },
  shadow: false
});
```

This pattern is appropriate when the public interactive state is structured, but the form payload still needs to be deterministic.

---

# **9. Suspense Configuration Deep Dive**

Suspense has a two-part configuration model:

* **registration-time options**
* **live instance attributes**

---

## **9.1 Registration-time options**

| Option            |       Default | Effect                                      |
| ----------------- | ------------: | ------------------------------------------- |
| `shadow`          |       `false` | light DOM by default                        |
| `schedule`        | `"microtask"` | fallback scheduling policy for morphing     |
| `consumeSSRProps` |        `true` | remove payload node after reading           |
| `devtools`        |        `true` | track instance metadata                     |
| `engine`          |         unset | explicit Blade engine                       |
| `engineConfig`    |          `{}` | configuration for the implicit Blade engine |

These defaults are computed in `defineSuspenseElement()` before the element class is created. 

---

## **9.2 Live suspense attributes**

| Attribute  |              Default | Deep behavior                                      |
| ---------- | -------------------: | -------------------------------------------------- |
| `view`     |                unset | if present, Blade mode wins                        |
| `module`   |                unset | used only when `view` is absent                    |
| `export`   |          `"default"` | preferred module export name                       |
| `props`    |                 `{}` | parsed as JSON, then merged with SSR payload props |
| `schedule` | registration default | per-instance override                              |
| `mode`     |            `"morph"` | exact `"append"` switches to append mode           |

Suspense re-renders when any observed attribute changes, because its class observes all six of these attributes and simply calls `__render()` from `attributeChangedCallback()`.  

---

## **9.3 Suspense precedence rules**

### **Rule 1 — `view` beats `module`**

If `view` is present, the runtime does not fall through to module rendering. Blade mode wins. 

### **Rule 2 — SSR payload props beat `props` JSON**

As noted earlier, suspense merges explicit `props` JSON first, then overlays SSR payload props. 

### **Rule 3 — attribute `schedule` beats registration option**

The runtime uses:

```js
this.getAttribute("schedule") || scheduleDefault
```

So instance markup wins over the registration-time default. 

### **Rule 4 — only exact `"append"` enables append mode**

Any other `mode` value effectively falls back to morph mode. 

### **Rule 5 — fallback content priority**

Suspense chooses fallback content in this order:

1. `<template data-fallback>`
2. `<template slot="fallback">`
3. snapshot of current root DOM 

---

## **9.4 Recommended suspense presets**

### **Default async boundary**

```js
defineSuspenseElement("rn-suspense");
```

### **Animation-friendly morphing**

```js
defineSuspenseElement("rn-suspense", {
  schedule: "raf"
});
```

### **Shadow-isolated suspense boundary**

```js
defineSuspenseElement("rn-suspense", {
  shadow: true
});
```

### **Debuggable SSR payload inspection**

```js
defineSuspenseElement("rn-suspense", {
  consumeSSRProps: false
});
```

---

# **10. Recommended Configuration Presets**

These are the most useful “real project” presets for this module.

---

## **10.1 Preset A — Encapsulated design-system widget**

Use when the element is a reusable UI primitive and should be visually isolated.

```js
defineWebComponent("rn-button-pill", ButtonPill, {
  shadow: true,
  slots: "native",
  compileSlots: false,
  hydrate: false,
  devtools: true,
  props: {
    label: { type: String, default: "Button" },
    disabled: { type: Boolean, default: false, reflect: true }
  },
  style: `
    :host { display: inline-block; }
    button { border-radius: 999px; }
  `
});
```

### **Why this preset works**

* native slot projection
* strong style isolation
* no hydration ambiguity
* reflected boolean stays HTML-friendly  

---

## **10.2 Preset B — Light-DOM SSR island**

Use when HTML may already be server-rendered and external scripts or CSS need to see the actual DOM.

```js
defineWebComponent("rn-article-card", ArticleCard, {
  shadow: false,
  slots: "manual",
  hydrate: "auto",
  consumeSSRProps: true,
  devtools: false,
  props: {
    article: "json"
  }
});
```

### **Why this preset works**

* light DOM keeps the server output inspectable
* auto hydration uses markers and existing content
* payload cleanup leaves cleaner final markup
* devtools bookkeeping is disabled for production-like islands  

---

## **10.3 Preset C — Blade-backed reactive island**

Use when the UI source of truth is a Blade view.

```js
defineBladeComponent("rn-profile-card", "components.profile-card", {
  shadow: false,
  hydrate: "auto",
  schedule: "raf",
  compileSlots: true,
  props: {
    user: "json"
  }
});
```

### **Why this preset works**

* Blade is the renderer, not an afterthought
* hydration preserves SSR HTML when available
* RAF morphing feels smoother for visible content
* optional light-DOM compilation keeps host content useful  

---

## **10.4 Preset D — Form-associated hidden logic field**

Use when the element should submit through a native form.

```js
defineWebComponent("rn-state-field", StateField, {
  shadow: false,
  formAssociated: true,
  formValueProp: "value",
  formValueSerializer: (value) => JSON.stringify(value),
  props: {
    value: {
      type: Object,
      default: () => ({ step: 1 })
    }
  }
});
```

### **Why this preset works**

* native form submission support
* deterministic JSON wire format
* no UI isolation overhead when the element is mostly logical state  

---

## **10.5 Preset E — Streaming suspense boundary**

Use when async content arrives progressively.

```js
defineSuspenseElement("rn-suspense", {
  schedule: "microtask",
  shadow: false,
  devtools: true
});
```

```html
<rn-suspense
  module="/stream/profile.js"
  export="render"
  mode="append"
>
  <template data-fallback>
    <p>Loading stream…</p>
  </template>
</rn-suspense>
```

### **Why this preset works**

* append mode preserves earlier chunks
* fallback is explicit and maintainable
* microtask scheduling keeps the stream responsive
* devtools visibility is useful while tuning streamed content  

---

# **11. Configuration Gotchas**

| Symptom                                                                   | Root cause                                                              | Fix                                                                        |
| ------------------------------------------------------------------------- | ----------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| “My element is rendering into a shadow root and I didn’t ask for one”     | normal web components default to `shadow: true`                         | set `shadow: false` explicitly                                             |
| “Why is suspense in light DOM?”                                           | suspense defaults to `shadow: false`                                    | pass `shadow: true` when defining suspense                                 |
| “`compileSlots` didn’t seem to do anything”                               | in component mode it only adds a compile pass for native-slot scenarios | use native slots, or use Blade mode’s broader host compile pass            |
| “Changing `schedule` didn’t change normal component prop updates”         | component-backed updates still use `queueMicrotask(...)`                | use `schedule` for Blade/suspense morphing, not for standard prop batching |
| “My SSR payload disappeared after connect”                                | `consumeSSRProps` defaults to `true`                                    | set `consumeSSRProps: false` while debugging                               |
| “A removed boolean attribute didn’t restore the prop default”             | runtime boolean parsing treats attribute absence as `false`             | set the prop explicitly if you want the default again                      |
| “I passed both a component factory and `view`, but the factory never ran” | `view` switches the host into Blade mode                                | choose one renderer per host                                               |
| “Closed-shadow styling works, but my style-scope features seem different” | closed shadow roots bypass `styleScope()` and inject raw `<style>`      | prefer open shadow when you want the normal styleScope path                |
| “My suspense `props` attribute was ignored by SSR data”                   | suspense overlays SSR payload props on top of `props` JSON              | avoid duplicate keys, or disable payload consumption/debug the merge       |
| “Form validity helpers do nothing in my browser”                          | form-associated custom elements depend on `ElementInternals` support    | feature-test your target browsers                                          |

These are all behaviors directly implied by the implementation, not generic custom-element advice.    

---

# **12. Summary**

The configuration system in `webComponent.js` is compact, but it is not shallow.

The highest-value ideas to remember are:

1. **`props` is your public contract**
   It controls defaults, parsing, reflection, and the boundary between HTML and runtime state. 

2. **`shadow` changes more than DOM visibility**
   It changes slot strategy defaults, styling behavior, and the overall ergonomics of the element.  

3. **`view` is a renderer switch**
   Once it is present, the host is no longer component-backed. 

4. **Hydration is evidence-driven by default**
   SSR payloads, markers, and existing meaningful DOM all feed into the decision. 

5. **Suspense is configured differently on purpose**
   It has light-DOM defaults, live render attributes, and its own precedence rules.  

In practice, most production choices come down to four questions:

* Do I want **light DOM or shadow DOM**?
* Is this **component-backed or Blade-backed**?
* Should SSR content be **hydrated or replaced**?
* Is this a **stable widget** or an **async boundary**?

Once those are answered, the rest of the options tend to fall into place.

---

## **CHAPTER 6 COMPLETE**

Reply: “Begin Chapter 7” to continue.

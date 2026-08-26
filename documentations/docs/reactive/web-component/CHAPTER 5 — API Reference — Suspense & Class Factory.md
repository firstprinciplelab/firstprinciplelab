# **RawNode Reactive — `webComponent.js` Documentation**

## **CHAPTER 5 — API Reference — Suspense & Class Factory**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter covers the two remaining public exports from `webComponent.js`:

* **`createWebComponentClass()`**
* **`defineSuspenseElement()`**

These APIs are part of the official component public surface, alongside the registration APIs covered in Chapter 4. `createWebComponentClass()` is the low-level class factory behind `defineWebComponent()`, while `defineSuspenseElement()` is the module’s built-in async boundary element. 

This chapter focuses on:

* exact signatures
* return values
* runtime behavior
* generated instance surface
* suspense attribute contract
* lifecycle events
* error and edge-case behavior
* practical examples

---

# **2. API Surface Overview**

| Export                    | Type     | Purpose                                                 | Stable?     |
| ------------------------- | -------- | ------------------------------------------------------- | ----------- |
| `createWebComponentClass` | function | Create an `HTMLElement` subclass without registering it | ✅ Confirmed |
| `defineSuspenseElement`   | function | Define a built-in async boundary custom element         | ✅ Confirmed |

## **Key difference**

| Question                                 | `createWebComponentClass()`            | `defineSuspenseElement()`                         |
| ---------------------------------------- | -------------------------------------- | ------------------------------------------------- |
| Do you register the class yourself?      | Yes                                    | No, the function defines it for you when possible |
| Main job                                 | create a reusable custom-element class | create an async loading / streaming boundary      |
| Default shadow behavior                  | **enabled** (`open`)                   | **disabled**                                      |
| Supports form-associated custom elements | Yes                                    | No                                                |
| Supports component-backed rendering      | Yes                                    | No                                                |
| Supports Blade-backed rendering          | Yes                                    | Yes                                               |
| Supports dynamic module rendering        | No                                     | Yes                                               |
| Supports streamed `AsyncIterable` chunks | No built-in stream API                 | Yes                                               |

> **Tip**
> Reach for `createWebComponentClass()` when you want manual control over the class itself. Reach for `defineSuspenseElement()` when you want async rendering, fallback UI, or streamed chunk handling.

---

# **3. `createWebComponentClass()`**

## **3.1 Signature**

```js
createWebComponentClass(tag, componentOrDefinition, options = {})
```

## **3.2 What it does**

`createWebComponentClass()` creates the underlying `HTMLElement` subclass used by the higher-level registration APIs.

Unlike `defineWebComponent()`, it does **not** call `customElements.define(...)` for you. It gives you the class so you can:

* register it manually
* subclass it
* inspect it
* conditionally define it later
* build advanced wrappers around it

It is the real “class factory” layer of the module. In DOM environments it creates a full host runtime with prop accessors, lifecycle handling, hydration logic, optional Blade mode, optional form association, and built-in lifecycle events. In non-DOM environments it returns a harmless empty class instead of `null`.  

---

## **3.3 Parameters**

| Parameter               | Type     | Required                                      | Meaning                                                                                 |
| ----------------------- | -------- | --------------------------------------------- | --------------------------------------------------------------------------------------- |
| `tag`                   | `string` | Yes                                           | Logical tag name used for diagnostics, styling scope naming, and generated class naming |
| `componentOrDefinition` | `any`    | Yes in component mode, optional in Blade mode | Either a `createComponent()` factory, or a plain object with `template(ctx)`            |
| `options`               | `object` | No                                            | Same runtime options family used by `defineWebComponent()`                              |

---

## **3.4 Return value**

| Environment / state                              | Return                           |
| ------------------------------------------------ | -------------------------------- |
| no DOM available                                 | `class {}`                       |
| DOM available and input valid                    | generated `HTMLElement` subclass |
| invalid component input in component-backed mode | throws `TypeError`               |

> **Important**
> This API returns a **class constructor**, not a mounted instance and not a registration result.

---

## **3.5 Runtime environment**

| Environment                                | Behavior               |
| ------------------------------------------ | ---------------------- |
| Browser DOM + `HTMLElement`                | fully supported        |
| DOM-like environment without `HTMLElement` | throws                 |
| SSR / Node / no real DOM                   | returns an empty class |

This is a subtle but important difference from `defineWebComponent()`, which returns `null` on the server. `createWebComponentClass()` instead stays class-shaped even in non-DOM environments.

---

## **3.6 Throws / errors**

| Condition                                                                                        | Behavior                                                            |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------- |
| `HTMLElement` is unavailable in a DOM environment                                                | throws `Error`                                                      |
| component-backed mode receives neither a `.mount()` factory nor a `{ template() {} }` definition | throws `TypeError`                                                  |
| later runtime mount failures                                                                     | logged internally; not re-thrown from connection code in most paths |

### **About runtime failures**

The generated class is intentionally defensive.

* Component-backed mount failures are caught and logged.
* Blade mount failures are caught inside the async Blade bootstrap and logged.
* Many lifecycle internals intentionally swallow cleanup errors.

That means most failures during element lifetime show up as **console errors or missing behavior**, not as synchronous throws during `connectedCallback()`.

---

## **3.7 Option surface**

`createWebComponentClass()` uses the same main option family documented in Chapter 4, but these defaults and behaviors are especially important at the class-factory level.

## **Primary options**

| Option                | Type                                                               |                                                 Default | Meaning                                               | Notes                                                       |
| --------------------- | ------------------------------------------------------------------ | ------------------------------------------------------: | ----------------------------------------------------- | ----------------------------------------------------------- |
| `props`               | `object \| string[]`                                               |                                                    `{}` | Declares observed props and attribute parsing         | Each declared prop becomes an instance property             |
| `shadow`              | `boolean \| { mode?: "open"\|"closed", delegatesFocus?: boolean }` |                                         `true` (`open`) | Controls host root strategy                           | **Default is open Shadow DOM**                              |
| `slots`               | `"native" \| "manual"`                                             | `"native"` when shadow is enabled, otherwise `"manual"` | Slot handling mode                                    | Native mode preserves real `<slot>` behavior                |
| `compileSlots`        | `boolean`                                                          |                                                 `false` | Compile directives in light-DOM slot content          | Behavior differs slightly by renderer mode                  |
| `style`               | `string \| (() => string)`                                         |                                                    none | Applies scoped or inline CSS on connect               | Closed shadow roots use a direct `<style>` fallback         |
| `view`                | `string`                                                           |                                                   unset | Enables Blade-backed mode                             | When present, `componentOrDefinition` is no longer required |
| `schedule`            | `"microtask" \| "raf" \| "idle"`                                   |                   `"microtask"` in Blade morphing paths | Scheduling hint for Blade morph work                  | Not used for component-backed prop batching                 |
| `engine`              | `object`                                                           |                                                   unset | Explicit Blade engine instance                        | Must expose `_executeView()`                                |
| `engineConfig`        | `object`                                                           |                                                    `{}` | Config for lazily created shared Blade engine         | Used only when `engine` is not supplied                     |
| `hydrate`             | `false \| "always" \| "auto" \| true`                              |                                                `"auto"` | Controls SSR hydration behavior                       | `true` normalizes to `"auto"`                               |
| `consumeSSRProps`     | `boolean`                                                          |                                                  `true` | Remove embedded SSR JSON payload after reading        | Useful when you do not want payload nodes left in DOM       |
| `devtools`            | `boolean`                                                          |                                                  `true` | Enables devtools/perf bookkeeping                     | Disables cheap instance metadata when `false`               |
| `formAssociated`      | `boolean`                                                          |                                                 `false` | Enables native form-associated custom-element support | Requires platform support                                   |
| `formValueProp`       | `string`                                                           |                                               `"value"` | Prop mirrored into submitted form value               | Used only in form-associated mode                           |
| `formValueSerializer` | `function`                                                         |                                                  `null` | Custom serializer for form submission state           | Used only in form-associated mode                           |

## **`shadow` object fields**

| Field            | Type                 |  Default | Meaning                            |
| ---------------- | -------------------- | -------: | ---------------------------------- |
| `mode`           | `"open" \| "closed"` | `"open"` | Shadow root openness               |
| `delegatesFocus` | `boolean`            |  `false` | Forward focus into the shadow tree |

> **Note**
> The default here is different from suspense.
> `createWebComponentClass()` defaults to **open Shadow DOM**, while `defineSuspenseElement()` defaults to **light DOM**.

---

# **4. Generated Class Contract**

The class returned by `createWebComponentClass()` is not a blank shell. It ships with a meaningful public instance surface.

## **4.1 Static surface**

| Surface              | Kind            | Behavior                                |
| -------------------- | --------------- | --------------------------------------- |
| `observedAttributes` | static getter   | Derived from the normalized prop schema |
| `formAssociated`     | static property | Added when `formAssociated: true`       |

### **Observed attributes**

Every declared prop becomes part of the observed-attribute map, even when `reflect` is not enabled. Reflection controls **prop → attribute** sync. Observation controls **attribute → prop** parsing.

---

## **4.2 Instance surface**

| Surface                                 | Kind                | Availability                                        | Behavior                                                                        |
| --------------------------------------- | ------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------- |
| declared props                          | instance properties | always for each declared prop                       | Reads and writes go through the internal prop pipeline                          |
| `emit(type, detail, init?)`             | function property   | always                                              | Dispatches a `CustomEvent` with `bubbles: true` and `composed: true` by default |
| `setValidity(flags, message?, anchor?)` | method              | form-associated mode when `ElementInternals` exists | Safe no-op otherwise                                                            |
| `setCustomValidity(message?)`           | method              | form-associated mode when `ElementInternals` exists | Safe no-op otherwise                                                            |

### **`emit()` defaults**

The generated `emit()` helper is intentionally more “userland-friendly” than the built-in `rnr:*` events.

Its defaults are:

* `bubbles: true`
* `composed: true`
* `cancelable: false`

That makes it suitable for app-level event APIs on your element instances.

---

## **4.3 Browser lifecycle callbacks implemented by the class**

| Callback                                             | Implemented? | Purpose                                                                   |
| ---------------------------------------------------- | ------------ | ------------------------------------------------------------------------- |
| `connectedCallback()`                                | Yes          | Build root, apply styles, collect props, decide hydration, mount renderer |
| `disconnectedCallback()`                             | Yes          | Unmount / stop / unbind / unregister                                      |
| `attributeChangedCallback(name, oldValue, newValue)` | Yes          | Parse observed attribute changes into prop updates                        |
| `formAssociatedCallback(form)`                       | Yes          | Store native form reference                                               |
| `formDisabledCallback(disabled)`                     | Yes          | Mirror disabled state to the host attribute                               |
| `formResetCallback()`                                | Yes          | Reset the form value prop back to its declared default or `null`          |
| `formStateRestoreCallback(state)`                    | Yes          | Restore the form value prop from browser state                            |

> **Tip**
> If you subclass the generated class and override lifecycle callbacks, call `super.connectedCallback()`, `super.disconnectedCallback()`, and the relevant form callbacks unless you deliberately want to replace the built-in behavior.

---

## **4.4 Built-in custom events emitted by generated instances**

These events use:

* `bubbles: false`
* `composed: false`

So they are host-local diagnostics and lifecycle events, not broad DOM application events.

| Event              | When                                                        | Detail          |
| ------------------ | ----------------------------------------------------------- | --------------- |
| `rnr:connected`    | after initial connection setup                              | `{ tag }`       |
| `rnr:mounted`      | after component mount, or after Blade async setup completes | none            |
| `rnr:updated`      | after a component-backed microtask update                   | `{ props, ms }` |
| `rnr:hydrated`     | Blade mode, first in-place SSR hydration pass               | `{ ms }`        |
| `rnr:rendered`     | Blade mode, after a morph/render pass                       | `{ ms }`        |
| `rnr:disconnected` | after teardown                                              | none            |

### **Renderer-specific event notes**

* `rnr:updated` is **component-backed only**
* `rnr:hydrated` and `rnr:rendered` are **Blade-backed only**
* `rnr:mounted` exists in both modes, but its timing differs:

  * immediate after component mount
  * later, after async Blade bootstrap succeeds

---

# **5. Prop, Attribute, and Form Behavior**

## **5.1 Initial prop precedence**

Initial props are collected in this order:

```text
1. declared defaults
2. matching attributes
3. embedded SSR payload props
4. pre-connected JS property writes
```

That makes the class safe for all of these authoring styles:

* declarative HTML
* server-rendered islands
* imperative element creation before connection

---

## **5.2 Runtime write behavior**

### **Component-backed mode**

```text
property write
  ↓
internal prop bag updated
  ↓
optional reflection
  ↓
optional form sync
  ↓
one microtask update queued
```

### **Blade-backed mode**

```text
property write
  ↓
reactive data bag updated directly
  ↓
optional reflection
  ↓
optional form sync
  ↓
Blade effect system rerenders
```

This means component-backed elements batch updates with `queueMicrotask(...)`, while Blade-backed elements route updates into the reactive data object immediately. 

---

## **5.3 Form-associated behavior**

When `formAssociated: true` is enabled and `attachInternals()` is available, the class:

* creates `ElementInternals`
* syncs the chosen value prop into native form submission state
* supports native form reset and restore callbacks
* exposes validity helpers

### **Default serialization**

Without a custom serializer:

* `null` / `undefined` → `null`
* `string` → unchanged
* `number` / `boolean` → stringified
* objects / arrays → `JSON.stringify(...)` when possible, else `String(value)`

### **Reset behavior**

On `formResetCallback()` the chosen value prop is reset to:

* its declared `default`, if present
* otherwise `null`

### **Validity helpers**

* `setValidity(flags, message, anchor)` delegates to `ElementInternals.setValidity(...)`
* `setCustomValidity(message)` uses `{ customError: true }` when message is non-empty

If the platform does not support the required internals API, these methods safely do nothing.

---

# **6. Styling Behavior**

If `options.style` is supplied, the class applies styling during connection.

## **6.1 Open shadow root or light DOM**

In the common cases, the class uses the companion `styleScope()` runtime to mount scoped CSS. That runtime is build-free, supports `attr` and `shadow` modes, and uses constructable stylesheets when available with a `<style>` fallback otherwise.  

## **6.2 Closed shadow root**

Closed shadow roots are handled specially.

Because `styleScope()` cannot rely on `host.shadowRoot` in closed mode, the class directly appends a literal `<style>` tag into the private shadow root instead of using the normal scope-mount path. 

> **Practical meaning**
> `style` still works in closed shadow mode, but it uses a simpler direct injection path instead of the normal scoped-style helper flow.

---

# **7. `createWebComponentClass()` Examples**

## **Example 1 — Manual registration with light DOM**

```html
<div id="app"></div>

<script type="module">
  import { createWebComponentClass } from "/resources/assets/js/reactive/component/webComponent.js";

  const HelloElement = createWebComponentClass(
    "rn-hello-manual",
    {
      template(ctx) {
        const p = document.createElement("p");
        p.textContent = `Hello ${ctx.props.name}!`;
        return p;
      }
    },
    {
      props: {
        name: { type: String, default: "World", reflect: true }
      },
      shadow: false
    }
  );

  customElements.define("rn-hello-manual", HelloElement);

  document.getElementById("app").innerHTML = `
    <rn-hello-manual name="Ada"></rn-hello-manual>
  `;
</script>
```

### **Why use this pattern**

Use it when you want the generated class directly, rather than the convenience of `defineWebComponent()`.

---

## **Example 2 — Subclass the generated class**

```js
import { createWebComponentClass } from "/resources/assets/js/reactive/component/webComponent.js";

const BaseBadgeElement = createWebComponentClass(
  "rn-badge",
  {
    template(ctx) {
      const span = document.createElement("span");
      span.textContent = ctx.props.label || "Badge";
      return span;
    }
  },
  {
    props: {
      label: { type: String, default: "Badge" }
    },
    shadow: false
  }
);

class BadgeElement extends BaseBadgeElement {
  connectedCallback() {
    super.connectedCallback();
    this.setAttribute("data-ready", "true");
  }

  resetLabel() {
    this.label = "Badge";
  }
}

customElements.define("rn-badge", BadgeElement);
```

### **Why this is useful**

This pattern is ideal when you want to add:

* custom imperative methods
* analytics hooks
* compatibility shims
* extra lifecycle behavior

without rewriting the RawNode web-component runtime yourself.

---

## **Example 3 — Form-associated element**

```html
<form id="demo-form">
  <rn-hidden-token name="token"></rn-hidden-token>
</form>

<script type="module">
  import { createWebComponentClass } from "/resources/assets/js/reactive/component/webComponent.js";

  const HiddenTokenElement = createWebComponentClass(
    "rn-hidden-token",
    {
      template() {
        return document.createComment("form-associated token field");
      }
    },
    {
      props: {
        value: { type: String, default: "", reflect: true }
      },
      shadow: false,
      formAssociated: true,
      formValueProp: "value"
    }
  );

  customElements.define("rn-hidden-token", HiddenTokenElement);

  const field = document.querySelector("rn-hidden-token");
  field.value = "abc123";
  field.setCustomValidity("");

  const formData = new FormData(document.getElementById("demo-form"));
  console.log(formData.get("token"));
</script>
```

### **Expected behavior**

In browsers that support form-associated custom elements, the submitted form value comes from the host’s `value` prop.

> **Warning**
> Form-associated custom elements depend on platform support for `ElementInternals` and the related custom-elements form APIs.

---

# **8. `createWebComponentClass()` Edge Cases and Gotchas**

| Situation                                                           | What happens                                | Recommended action                                            |
| ------------------------------------------------------------------- | ------------------------------------------- | ------------------------------------------------------------- |
| you omit `shadow`                                                   | the class uses **open Shadow DOM**          | set `shadow: false` if you want light DOM                     |
| you set `view` and also pass a component factory                    | Blade mode wins                             | do not expect the component factory to be used                |
| you expect undeclared properties to participate in prop syncing     | they do not                                 | declare props explicitly                                      |
| you expect `rnr:updated` in Blade mode                              | it is not emitted there                     | listen for `rnr:hydrated` / `rnr:rendered` instead            |
| you override lifecycle callbacks in a subclass and skip `super.*()` | the built-in host runtime is bypassed       | call `super` unless replacement is intentional                |
| you rely on closed-shadow style scoping internals                   | closed roots use direct `<style>` injection | prefer open shadow mode if you need easier inspection/tooling |

---

# **9. `defineSuspenseElement()`**

## **9.1 Signature**

```js
defineSuspenseElement(tag = "rn-suspense", options = {})
```

## **9.2 What it does**

`defineSuspenseElement()` defines a built-in async boundary custom element.

This element can:

* render a **Blade view** from a `view` attribute
* render a **dynamic module** from a `module` attribute
* show **fallback content** while waiting
* progressively consume **streamed `AsyncIterable` chunks**
* morph or append chunks into the DOM
* re-run RawNode directive binding after every applied chunk

It is a purpose-built async rendering element, not a general component factory. The implementation observes `view`, `module`, `export`, `props`, `schedule`, and `mode` attributes, uses token-based invalidation to ignore stale async work, and dispatches `rnr:suspense:pending` and `rnr:suspense:resolved` events around each render cycle. 

---

## **9.3 Return value**

| Environment / state                      | Return                                              |
| ---------------------------------------- | --------------------------------------------------- |
| no DOM available                         | `null`                                              |
| tag already defined                      | existing custom-element class                       |
| normal browser with `customElements`     | newly defined class                                 |
| DOM environment without `customElements` | class is returned and stored in the module registry |

This is another subtle distinction:

* `defineWebComponent()` throws when `customElements` is missing
* `defineSuspenseElement()` does **not** require `customElements` to exist in order to return the class

That said, without `customElements`, the browser still cannot auto-upgrade the tag in normal DOM usage.

---

## **9.4 Throws / errors**

| Condition                                        | Behavior                   |
| ------------------------------------------------ | -------------------------- |
| `tag` does not contain `-`                       | throws `Error`             |
| `HTMLElement` is unavailable                     | throws `Error`             |
| module renderer cannot resolve a callable export | throws inside async render |
| module import / Blade view execution fails       | async render rejects       |

> **Important**
> There is **no built-in `rnr:suspense:error` event** in this file.
> Errors in the async render path are not converted into a dedicated suspense error event.

---

## **9.5 Default behavior**

| Setting                        | Default           |
| ------------------------------ | ----------------- |
| tag name                       | `"rn-suspense"`   |
| shadow mode                    | **off** (`false`) |
| scheduling default             | `"microtask"`     |
| SSR payload consumption        | `true`            |
| devtools bookkeeping           | `true`            |
| stream mode attribute fallback | `"morph"`         |
| export attribute fallback      | `"default"`       |

> **Very important**
> Suspense defaults to **light DOM**, not Shadow DOM.

---

# **10. Suspense Options vs Attributes**

A common source of confusion is that suspense uses **both constructor options** and **live HTML attributes**.

## **10.1 Options object**

These are fixed when you call `defineSuspenseElement()`.

| Option            | Type                                                               |       Default | Meaning                                           | Notes                                                        |
| ----------------- | ------------------------------------------------------------------ | ------------: | ------------------------------------------------- | ------------------------------------------------------------ |
| `shadow`          | `boolean \| { mode?: "open"\|"closed", delegatesFocus?: boolean }` |       `false` | Controls whether suspense renders into shadow DOM | Default differs from normal web components                   |
| `schedule`        | `"microtask" \| "raf" \| "idle"`                                   | `"microtask"` | Default scheduling hint for morphing              | Can be overridden per instance with the `schedule` attribute |
| `consumeSSRProps` | `boolean`                                                          |        `true` | Remove SSR JSON payload after reading             | Applies to embedded payload nodes                            |
| `devtools`        | `boolean`                                                          |        `true` | Enable internal devtools/perf bookkeeping         | Disables instance metadata tracking when `false`             |
| `engine`          | `object`                                                           |         unset | Explicit Blade engine instance                    | Must expose `_executeView()`                                 |
| `engineConfig`    | `object`                                                           |          `{}` | Config for lazily created Blade engine            | Used only when `engine` is not supplied                      |

## **10.2 Observed HTML attributes**

These are live instance inputs.

| Attribute  | Type                             |         Default | Meaning                               | Notes                                                              |
| ---------- | -------------------------------- | --------------: | ------------------------------------- | ------------------------------------------------------------------ |
| `view`     | `string`                         |           unset | Blade view name to render             | Takes precedence over `module` when both are present               |
| `module`   | `string`                         |           unset | Dynamic import specifier              | Used only when `view` is absent                                    |
| `export`   | `string`                         |     `"default"` | Preferred export name for module mode | Falls back to `default` or `render` if the named export is missing |
| `props`    | JSON string                      |            `{}` | Explicit prop payload                 | Merged with SSR payload props                                      |
| `schedule` | `"microtask" \| "raf" \| "idle"` | options default | Per-instance morph scheduling hint    | Attribute wins over the registration option                        |
| `mode`     | `"morph" \| "append"`            |       `"morph"` | Chunk application mode                | Only exact `"append"` enables append behavior                      |

---

# **11. Suspense Data and Fallback Rules**

## **11.1 Props precedence**

Suspense collects props in this order:

```text
1. JSON from the `props` attribute
2. SSR payload props from embedded JSON/template
```

Because the merge is:

```js
Object.assign({}, fromAttr || {}, fromSSR || {})
```

the **SSR payload wins** when both provide the same key.

That is the opposite of what many developers assume.

---

## **11.2 SSR payload format**

Suspense uses the same SSR payload convention as the normal web-component path:

```html
<rn-suspense>
  <script type="application/json" data-rnr-props>
    {"props":{"name":"Ada"}}
  </script>
</rn-suspense>
```

A `<template data-rnr-props>` payload also works.

---

## **11.3 Fallback selection order**

When a suspense render starts, fallback content is chosen like this:

```text
1. <template data-fallback>
2. <template slot="fallback">
3. snapshot of current rendered DOM
```

That third rule is especially useful: on later rerenders, the currently displayed DOM becomes the temporary fallback while the next async result is loading.

---

# **12. Suspense Rendering Contract**

## **12.1 Blade view mode**

When `view` is present:

1. the element resolves a Blade engine
2. loads the named view
3. builds a render context from `{ $host, $el, ...props }`
4. executes the view
5. applies the result into the root

## **12.2 Module mode**

When `module` is present and `view` is absent:

1. the element dynamically imports the module
2. resolves the callable export in this order:

   * `mod[exportName]`
   * `mod.default`
   * `mod.render`
3. calls that function with:

```js
{ props, host: element, el: element }
```

4. awaits the result if it is promise-like

## **12.3 Supported renderer outputs**

The resolved output may be:

* a `string`
* a `Node`
* a `DocumentFragment`
* a `Promise` of one of the above
* an `AsyncIterable` yielding chunks

### **Chunk behavior**

| Mode     | String chunk                                        | Node chunk            | Other value                                   |
| -------- | --------------------------------------------------- | --------------------- | --------------------------------------------- |
| `append` | appended via `insertAdjacentHTML("beforeend", ...)` | appended directly     | converted to `Text` node                      |
| `morph`  | parsed as HTML and morphed                          | morphed as a fragment | stringified and parsed through a `<template>` |

> **Security note**
> In suspense, strings are treated as **HTML**, not plain text. This is intentional, but it means your view/module output must be trusted.

---

# **13. Suspense Events**

## **13.1 Built-in events**

| Event                   | When                                                          | Detail             |
| ----------------------- | ------------------------------------------------------------- | ------------------ |
| `rnr:suspense:pending`  | after fallback is shown and before async render work proceeds | `{ view, module }` |
| `rnr:suspense:resolved` | after the final chunk is applied                              | `{ ms }`           |

These events use:

* `bubbles: false`
* `composed: false`

## **13.2 Directive bridge events**

After each applied chunk, suspense re-runs directive binding and passes this helper into the directive context:

```js
$emit(name, detail)
```

That helper dispatches host events for directive-driven interactions. This is not a separate top-level export, but it is part of the runtime contract inside the suspense boundary.

## **13.3 No built-in error event**

There is no dedicated `rnr:suspense:error` event in this file.

If you want custom error UX, build it at a higher layer.

---

# **14. Suspense Lifecycle and Concurrency Model**

A suspense instance uses a token-based invalidation model.

## **14.1 Render token flow**

```text
attribute change / connect
        ↓
increment token
        ↓
start async render
        ↓
if a newer render starts first
        ↓
old render becomes stale
        ↓
stale chunks are ignored
```

This is how the element avoids “late async result overwrites newer state” problems.

## **14.2 Disconnect behavior**

On `disconnectedCallback()` suspense:

* increments the token
* unbinds the current directive pass
* unregisters devtools metadata

That means in-flight async work effectively becomes stale after disconnect.

---

# **15. `defineSuspenseElement()` Examples**

## **Example 1 — Smallest module-based suspense boundary**

```html
<rn-suspense
  module="/demo/hello-module.js"
  export="render"
  props='{"name":"Ada"}'
>
  <p>Loading…</p>
</rn-suspense>

<script type="module">
  import { defineSuspenseElement } from "/resources/assets/js/reactive/component/webComponent.js";
  defineSuspenseElement();
</script>
```

```js
// /demo/hello-module.js
export async function render({ props }) {
  await new Promise((resolve) => setTimeout(resolve, 300));
  return `<p>Hello ${props.name}</p>`;
}
```

### **What happens**

* fallback content is shown immediately
* the module is imported
* `render({ props, host, el })` is called
* the returned HTML string is applied in morph mode
* `rnr:suspense:resolved` fires when done

---

## **Example 2 — Streaming chunks with append mode**

```html
<rn-suspense
  module="/demo/stream-module.js"
  export="render"
  mode="append"
>
  <p>Preparing stream…</p>
</rn-suspense>

<script type="module">
  import { defineSuspenseElement } from "/resources/assets/js/reactive/component/webComponent.js";
  defineSuspenseElement();
</script>
```

```js
// /demo/stream-module.js
export async function* render() {
  yield "<p>Chunk 1</p>";
  await new Promise((resolve) => setTimeout(resolve, 250));

  yield "<p>Chunk 2</p>";
  await new Promise((resolve) => setTimeout(resolve, 250));

  yield "<p>Chunk 3</p>";
}
```

### **Why append mode matters**

In append mode, each string chunk is inserted at the end of the root with `insertAdjacentHTML(...)`, making it suitable for progressive server-style chunk streams.

> **Warning**
> Append mode is cumulative. It does not replace earlier content.

---

## **Example 3 — Blade-backed suspense boundary**

```html
<rn-suspense view="components.profile-card" props='{"name":"Grace"}'>
  <template data-fallback>
    <p>Loading profile card…</p>
  </template>
</rn-suspense>

<script type="module">
  import { defineSuspenseElement } from "/resources/assets/js/reactive/component/webComponent.js";

  defineSuspenseElement("rn-suspense", {
    schedule: "raf"
  });
</script>
```

### **Why this is useful**

This pattern is a good fit when:

* the final UI is view-driven
* you want a clear loading placeholder
* you want morph work aligned with animation frames

---

# **16. `defineSuspenseElement()` Edge Cases and Gotchas**

| Situation                                                    | What happens                                    | Recommended action                                              |
| ------------------------------------------------------------ | ----------------------------------------------- | --------------------------------------------------------------- |
| both `view` and `module` are present                         | `view` wins                                     | do not assume module mode runs as a fallback                    |
| `export="foo"` but `foo` is missing and `default` exists     | `default` is used                               | remember that `export` is a preference, not a strict lock       |
| `mode="anything-else"`                                       | behavior falls back to morph mode               | use only `"morph"` or `"append"`                                |
| `props` contains invalid JSON                                | ignored safely                                  | provide valid JSON or use SSR payload props                     |
| SSR payload contains invalid JSON and consumption is enabled | payload may still be removed                    | disable `consumeSSRProps` if you need to inspect the node later |
| renderer throws                                              | no built-in error event is dispatched           | wrap higher-level logic or use a surrounding error strategy     |
| module path is not runtime-resolvable                        | dynamic import fails                            | ensure the URL/specifier exists in the final app                |
| very small streaming chunks                                  | repeated morph/compile passes can get expensive | prefer fewer, larger chunks when possible                       |

---

# **17. Performance Notes**

## **17.1 `createWebComponentClass()`**

* component-backed updates are microtask-coalesced
* Blade internals are lazy-loaded only when Blade mode is actually used
* native slots avoid manual slot extraction
* hydration avoids unnecessary DOM replacement when SSR markup already exists

## **17.2 `defineSuspenseElement()`**

* token invalidation prevents stale async work from clobbering fresh UI
* `append` mode is typically cheaper than repeated full morphing for long streams
* every applied chunk triggers directive rebinding, which is powerful but not free
* per-attribute changes rerun the whole suspense render path

> **Practical advice**
> Use suspense for meaningful async boundaries, not as a generic high-frequency reactive container.

---

# **18. Security & Safety Notes**

## **18.1 Class factory path**

For normal component-backed and Blade-backed custom elements, the underlying renderer handles DOM generation according to its own runtime rules. Prop parsing is schema-driven, and attribute reflection is explicit.

## **18.2 Suspense path**

Suspense deserves extra caution:

* string results are treated as **HTML**
* append mode uses `insertAdjacentHTML(...)`
* morph mode parses string output through `<template>.innerHTML`

So this API assumes your view output or module renderer output is trusted.

## **18.3 Dynamic module paths**

Suspense loads modules from the `module` attribute using a runtime dynamic import. Treat that attribute as configuration, not untrusted user input.

---

# **19. Choosing Between These APIs**

| Choose this                 | When you need                                                                           | Avoid when                                                           |
| --------------------------- | --------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `createWebComponentClass()` | manual class control, subclassing, custom registration timing, form-associated elements | you just want a normal registration helper                           |
| `defineSuspenseElement()`   | async fallback UI, dynamic module rendering, streamed chunks, Blade loading boundaries  | you need a standard reusable component host with prop-driven updates |

### **Simple rule**

* **Reusable widget tag** → `defineWebComponent()` or `createWebComponentClass()`
* **Async loading boundary** → `defineSuspenseElement()`

---

# **20. Summary**

`createWebComponentClass()` is the low-level power tool of the module.

It gives you the full host runtime as a class:

* prop accessors
* lifecycle integration
* optional Blade mode
* optional form association
* hydration support
* lifecycle events

`defineSuspenseElement()` is the async specialist.

It gives you:

* fallback UI
* view or module rendering
* streamed chunks
* morph/append strategies
* stale-render protection

Together, these two APIs complete the top-level public surface of `webComponent.js`.

They also reveal the module’s design philosophy very clearly:

> **normal custom elements are for stable reusable hosts**
> **suspense elements are for async boundaries**

---

## **CHAPTER 5 COMPLETE**

Reply: “Begin Chapter 6” to continue.

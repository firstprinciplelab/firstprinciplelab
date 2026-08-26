# **RawNode Reactive — `webComponent.js` Documentation**

## **CHAPTER 4 — API Reference — Registration APIs**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter documents the **registration and lookup surface** of `webComponent.js`.

It covers these public exports:

* `defineWebComponent()`
* `defineBladeComponent()`
* `defineWebComponents()`
* `getWebComponent()`
* `hydrateWebComponents()`

These are the APIs that define, discover, and eagerly upgrade RawNode Reactive custom elements in the browser. The component public entry re-exports this exact surface, which confirms they are part of the official supported API. 

> **Note**
> `createWebComponentClass()` and `defineSuspenseElement()` are intentionally deferred to **Chapter 5**, because they deserve their own deeper reference treatment.

---

# **2. Registration Surface Overview**

## **2.1 API table**

| Export                 | Type     | Purpose                                                                                                 | Stable?     |
| ---------------------- | -------- | ------------------------------------------------------------------------------------------------------- | ----------- |
| `defineWebComponent`   | function | Define one custom element from a RawNode component factory, plain definition object, or Blade view mode | ✅ Confirmed |
| `defineBladeComponent` | function | Convenience wrapper for Blade-backed custom elements                                                    | ✅ Confirmed |
| `defineWebComponents`  | function | Bulk-register several tags with one shared options object                                               | ✅ Confirmed |
| `getWebComponent`      | function | Look up a defined custom-element class                                                                  | ✅ Confirmed |
| `hydrateWebComponents` | function | Eagerly upgrade SSR-rendered web components in existing DOM                                             | ✅ Confirmed |

## **2.2 Signature summary**

```js
defineWebComponent(tag, componentOrDefinition, options = {})
defineBladeComponent(tag, viewName, options = {})
defineWebComponents(map, commonOptions = {})
getWebComponent(tag)
hydrateWebComponents(root = document, options = {})
```

## **2.3 Responsibility boundaries**

| Job                                    | Best API                 |
| -------------------------------------- | ------------------------ |
| define one component-backed tag        | `defineWebComponent()`   |
| define one Blade-backed tag            | `defineBladeComponent()` |
| define many tags at once               | `defineWebComponents()`  |
| check whether a tag is already defined | `getWebComponent()`      |
| upgrade SSR islands already in the DOM | `hydrateWebComponents()` |

---

# **3. `defineWebComponent()`**

## **3.1 Signature**

```js
defineWebComponent(tag, componentOrDefinition, options = {})
```

## **3.2 What it does**

`defineWebComponent()` is the primary registration API.

It validates the tag, returns `null` when no browser DOM is available, reuses an already-registered class when the tag already exists, otherwise builds a class through `createWebComponentClass()` and registers it with `customElements.define(...)`. 

That means it is both:

* a **definition API**
* an **idempotent lookup shortcut** when the tag is already registered

---

## **3.3 Parameters**

| Parameter               | Type     | Required                           | Meaning                                                                                                              |
| ----------------------- | -------- | ---------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `tag`                   | `string` | Yes                                | Custom element tag name. Must include a dash.                                                                        |
| `componentOrDefinition` | `any`    | Yes, unless `options.view` is used | Either a `createComponent()` factory, or a plain definition object with `template(ctx)`.                             |
| `options`               | `object` | No                                 | Runtime configuration for props, Shadow DOM, hydration, styling, form association, Blade mode, and related behavior. |

---

## **3.4 Accepted `componentOrDefinition` shapes**

| Shape                                          | Accepted? | Behavior                                                         |
| ---------------------------------------------- | --------- | ---------------------------------------------------------------- |
| object with `mount()`                          | ✅         | Treated as an already-created component factory                  |
| object with `template()`                       | ✅         | Wrapped internally with `createComponent()`                      |
| anything else                                  | ❌         | Throws `TypeError` in component-backed mode                      |
| `null` / invalid value with `options.view` set | ✅         | Allowed because Blade mode skips component factory normalization |

This behavior comes from the class factory path: if `options.view` is not a non-empty string, the runtime insists on either a `.mount()` factory or a `{ template(ctx){...} }` object, otherwise it throws. 

---

## **3.5 Return value**

| Situation                 | Return                             |
| ------------------------- | ---------------------------------- |
| no DOM available          | `null`                             |
| tag already defined       | existing custom-element class      |
| new registration succeeds | newly defined custom-element class |

> **Important**
> This function never returns a mounted instance. It returns the **class constructor**.

---

## **3.6 Throws / errors**

| Condition                                                 | Error behavior                  |
| --------------------------------------------------------- | ------------------------------- |
| `tag` does not contain `-`                                | throws `Error`                  |
| browser environment lacks `customElements`                | throws `Error`                  |
| component-backed mode receives an invalid component input | throws `TypeError`              |
| `customElements.define(...)` fails                        | native browser error propagates |

---

## **3.7 Runtime environment**

| Environment                                   | Behavior                                               |
| --------------------------------------------- | ------------------------------------------------------ |
| Browser with DOM + `customElements`           | fully supported                                        |
| SSR / Node / non-DOM runtime                  | safe import, but `defineWebComponent()` returns `null` |
| Browser-like runtime without `customElements` | throws                                                 |

This API is **SSR-safe to import**, but registration itself is a browser concern. 

---

## **3.8 Side effects**

Calling `defineWebComponent()` may:

* register a new custom element globally
* add the class to the module’s internal registry map
* make future matching DOM nodes upgradable by the browser
* cause later inserted nodes of that tag to upgrade automatically

It does **not** mount anything immediately by itself. Mounting happens when instances are created and connected.

---

## **3.9 `options` reference**

This is the full options surface supported through the registration path.

### **Main options**

| Option                | Type                                                               |                                                 Default | Meaning                                                                                | Notes                                                                             |
| --------------------- | ------------------------------------------------------------------ | ------------------------------------------------------: | -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `props`               | `object \| string[]`                                               |                                                    `{}` | Declares props, attribute mappings, parsing, defaults, and optional reflection         | All declared props become observed attributes                                     |
| `shadow`              | `boolean \| { mode?: "open"\|"closed", delegatesFocus?: boolean }` |                               `true` → open shadow root | Controls whether the element renders in Shadow DOM                                     | This default surprises many people: **omitting `shadow` enables open Shadow DOM** |
| `slots`               | `"native" \| "manual"`                                             | `"native"` when shadow is enabled, otherwise `"manual"` | Slot handling strategy                                                                 | Primarily relevant to component-backed mode                                       |
| `compileSlots`        | `boolean`                                                          |                                                 `false` | Re-run directive compilation on slot/light-DOM content                                 | Works in both component-backed and Blade-backed paths, with different timing      |
| `style`               | `string \| (() => string)`                                         |                                                    none | CSS applied through `styleScope()` or inline `<style>` fallback in closed shadow roots | CSS string is evaluated on connection                                             |
| `view`                | `string`                                                           |                                                   unset | Enables Blade-backed mode                                                              | When set, component input is ignored                                              |
| `schedule`            | `"microtask" \| "raf" \| "idle"`                                   |                   `"microtask"` in Blade morphing paths | Scheduling hint for Live DOM morph work                                                | Ignored in normal component-backed updates                                        |
| `engine`              | `any`                                                              |                                                   unset | Explicit Blade engine instance                                                         | Must expose `_executeView()` to be used directly                                  |
| `engineConfig`        | `object`                                                           |                                                    `{}` | Config passed when lazily creating the shared Blade engine                             | Code-supported, even though it is not called out in the top JSDoc block           |
| `hydrate`             | `false \| "always" \| "auto" \| true`                              |                                                `"auto"` | Controls hydration vs client render                                                    | `true` is normalized to `"auto"`                                                  |
| `consumeSSRProps`     | `boolean`                                                          |                                                  `true` | Remove SSR JSON payload after reading it                                               | Applies to embedded `<script data-rnr-props>` / `<template data-rnr-props>`       |
| `devtools`            | `boolean`                                                          |                                                  `true` | Enables internal instance registration + perf metadata                                 | Disables internal devtools bookkeeping when `false`                               |
| `formAssociated`      | `boolean`                                                          |                                                 `false` | Enables native form-associated custom-element behavior                                 | Requires platform support for `attachInternals()`                                 |
| `formValueProp`       | `string`                                                           |                                               `"value"` | Which prop is mirrored into the form value                                             | Used only when `formAssociated: true`                                             |
| `formValueSerializer` | `function`                                                         |                                                  `null` | Custom serializer for submitted form value                                             | Used only when `formAssociated: true`                                             |

### **`shadow` object fields**

| Field            | Type                 |  Default | Meaning                       |
| ---------------- | -------------------- | -------: | ----------------------------- |
| `mode`           | `"open" \| "closed"` | `"open"` | Shadow root openness          |
| `delegatesFocus` | `boolean`            |  `false` | Passed to `attachShadow(...)` |

### **Prop schema forms**

| Form                   | Example                                                         | Meaning                                                                    |
| ---------------------- | --------------------------------------------------------------- | -------------------------------------------------------------------------- |
| string array           | `props: ["title", "count"]`                                     | Each prop is treated like a string prop, with kebab-case attribute mapping |
| short constructor form | `props: { count: Number, enabled: Boolean }`                    | Type-driven parsing                                                        |
| short keyword form     | `props: { user: "json" }`                                       | Useful for JSON payload props                                              |
| long form              | `props: { count: { type: Number, default: 0, reflect: true } }` | Full control                                                               |

### **Long-form prop definition fields**

| Field       | Type                        |              Default | Meaning                                   | Notes                                                                                                       |
| ----------- | --------------------------- | -------------------: | ----------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `type`      | `any`                       |              `"any"` | Parsing/serialization hint                | Supports `String`, `Number`, `Boolean`, `Object`, `Array`, `"json"`, custom functions, or arbitrary markers |
| `default`   | `any \| () => any`          |                unset | Default prop value                        | Function defaults are executed per instance                                                                 |
| `reflect`   | `boolean`                   |              `false` | Reflect prop writes back to the attribute | Attribute observation happens even when `reflect` is `false`                                                |
| `attr`      | `string`                    | kebab-case prop name | Explicit attribute name                   | Highest-priority attribute name field                                                                       |
| `attribute` | `string`                    |                unset | Alias for `attr`                          | Normalized into `attr`                                                                                      |
| `parse`     | `(raw) => any`              |                unset | Custom attribute-to-prop parser           | Overrides built-in parsing logic                                                                            |
| `serialize` | `(value) => string \| null` |                unset | Custom prop-to-attribute serializer       | Overrides built-in reflection logic                                                                         |

---

## **3.10 Built-in prop parsing behavior**

When no custom `parse()` is provided, declared props parse like this:

| Prop type                   | Attribute value behavior                                              |
| --------------------------- | --------------------------------------------------------------------- |
| `Boolean` / `"boolean"`     | attribute presence → `true`, absence/removal → default or falsy state |
| `Number` / `"number"`       | finite numeric conversion or fallback to `default`                    |
| `Object`, `Array`, `"json"` | `JSON.parse(...)` or fallback to `default`                            |
| anything else               | coerced to string                                                     |

When no custom `serialize()` is provided, reflection behaves like this:

| Prop type                   | Reflected attribute value            |
| --------------------------- | ------------------------------------ |
| `Boolean`                   | `""` when truthy, removed when falsy |
| `Object`, `Array`, `"json"` | `JSON.stringify(...)`                |
| `null` / `undefined`        | attribute removed                    |
| anything else               | `String(value)`                      |

> **Tip**
> Reflection is **opt-in**. Observation is automatic for declared props, but prop-to-attribute sync only happens when `reflect: true`.

---

## **3.11 Examples**

### **Example 1 — plain definition object**

```html
<rn-greeting name="Ada"></rn-greeting>

<script type="module">
  import { defineWebComponent } from "/resources/assets/js/reactive/component/webComponent.js";

  defineWebComponent(
    "rn-greeting",
    {
      template(ctx) {
        const p = document.createElement("p");
        p.textContent = `Hello ${ctx.props.name}!`;
        return p;
      }
    },
    {
      props: {
        name: { type: String, default: "World" }
      },
      shadow: false
    }
  );
</script>
```

### **Example 2 — factory input + reflected props**

```js
import { createComponent } from "/resources/assets/js/reactive/component/createComponent.js";
import { defineWebComponent } from "/resources/assets/js/reactive/component/webComponent.js";

const ToggleCard = createComponent({
  template(ctx) {
    const div = document.createElement("div");
    div.textContent = `enabled=${ctx.props.enabled}, count=${ctx.props.count}`;
    return div;
  }
});

defineWebComponent("rn-toggle-card", ToggleCard, {
  props: {
    enabled: { type: Boolean, reflect: true },
    count: { type: Number, default: 0, reflect: true }
  },
  shadow: false
});

const el = document.createElement("rn-toggle-card");
el.enabled = true;
el.count = 3;
document.body.appendChild(el);

// Later:
// <rn-toggle-card enabled count="3"></rn-toggle-card>
```

### **Example 3 — Blade mode without the shorthand**

```js
import { defineWebComponent } from "/resources/assets/js/reactive/component/webComponent.js";

defineWebComponent("rn-user-card", null, {
  view: "components.user-card",
  props: {
    user: "json"
  },
  shadow: true
});
```

This is valid because `view` switches the runtime into Blade-backed mode, so `componentOrDefinition` is no longer required.

---

## **3.12 Edge cases and gotchas**

### **First registration wins**

```js
const A = defineWebComponent("rn-note", { template(){ return document.createTextNode("A"); } }, { shadow: false });
const B = defineWebComponent("rn-note", { template(){ return document.createTextNode("B"); } }, { shadow: true });

console.log(A === B); // true
```

The second call does **not** redefine the tag. It simply returns the existing class.

### **Default Shadow DOM is on**

If you omit `shadow`, the generated element uses **open Shadow DOM**.
If you want light DOM, say so explicitly:

```js
defineWebComponent("rn-light-card", definition, { shadow: false });
```

### **`tag` must be a valid autonomous custom-element name**

`"card"` is invalid.
`"rn-card"` is valid.

---

# **4. `defineBladeComponent()`**

## **4.1 Signature**

```js
defineBladeComponent(tag, viewName, options = {})
```

## **4.2 What it does**

`defineBladeComponent()` is a convenience wrapper around:

```js
defineWebComponent(tag, null, { ...options, view: viewName })
```

So it is not a separate runtime.
It is just the clearer, intention-revealing way to register a Blade-backed custom element. 

---

## **4.3 Parameters**

| Parameter  | Type     | Required | Meaning                                                                               |
| ---------- | -------- | -------- | ------------------------------------------------------------------------------------- |
| `tag`      | `string` | Yes      | Custom element tag name, must contain a dash                                          |
| `viewName` | `string` | Yes      | Blade view identifier passed into the lazy view loader                                |
| `options`  | `object` | No       | Same options surface as `defineWebComponent()`, with `view` overwritten by `viewName` |

> **Important**
> If you pass `options.view`, `viewName` still wins, because the wrapper assigns `{ view: viewName }` last.

---

## **4.4 Return value**

Same as `defineWebComponent()`:

* `null` in non-DOM environments
* existing class when already defined
* newly defined class on success

---

## **4.5 Throws / errors**

Same error rules as `defineWebComponent()`, except there is no component-input validation step because the wrapper always drives Blade mode through `viewName`.

Possible errors still include:

* invalid tag name
* missing `customElements`
* downstream runtime failures during later Blade mount, view load, or engine execution

---

## **4.6 Runtime environment**

Browser registration API, SSR-safe to import, but returns `null` without DOM.

---

## **4.7 Side effects**

Same as `defineWebComponent()`, except the defined class will run in Blade-backed mode when instances connect.

---

## **4.8 Examples**

### **Example 1 — smallest Blade-backed registration**

```js
import { defineBladeComponent } from "/resources/assets/js/reactive/component/webComponent.js";

defineBladeComponent("rn-profile-card", "components.profile-card", {
  props: {
    name: { type: String, default: "Guest" }
  }
});
```

Because `shadow` defaults to open Shadow DOM, this element renders into a shadow root unless you override it.

### **Example 2 — light DOM Blade island with hydration**

```js
import { defineBladeComponent } from "/resources/assets/js/reactive/component/webComponent.js";

defineBladeComponent("rn-article-preview", "components.article-preview", {
  props: {
    article: "json"
  },
  shadow: false,
  hydrate: "auto",
  compileSlots: true,
  schedule: "raf"
});
```

This is a good shape when:

* server HTML may already exist
* you want Blade rerenders to morph on `requestAnimationFrame`
* you want light-DOM directive compilation as part of the element lifecycle

---

## **4.9 When to prefer this over `defineWebComponent(..., { view })`**

Prefer `defineBladeComponent()` when you want code that immediately tells the reader:

> “This tag is view-backed, not component-factory-backed.”

That clarity matters in larger codebases.

---

# **5. `defineWebComponents()`**

## **5.1 Signature**

```js
defineWebComponents(map, commonOptions = {})
```

## **5.2 What it does**

`defineWebComponents()` bulk-defines several custom elements from a plain object map:

```js
{
  "rn-foo": FooComponent,
  "rn-bar": { template(ctx) { ... } }
}
```

If `map` is missing or not an object, it returns early.
Otherwise it loops every key and calls `defineWebComponent(tag, map[tag], commonOptions)` for each one. 

---

## **5.3 Parameters**

| Parameter       | Type     | Required | Meaning                                                                                                           |
| --------------- | -------- | -------- | ----------------------------------------------------------------------------------------------------------------- |
| `map`           | `object` | Yes      | Object whose keys are custom-element tags and whose values are component factories or plain component definitions |
| `commonOptions` | `object` | No       | One shared options object applied to every definition                                                             |

---

## **5.4 Return value**

`undefined`

This function is for side effects only.

---

## **5.5 Throws / errors**

`defineWebComponents()` does not wrap individual registrations in `try/catch`.

So if any entry fails, the error propagates and the loop stops at that point.

That means bulk definition is convenient, but not transactional.

---

## **5.6 Runtime environment**

Because it delegates to `defineWebComponent()`, it is also safe to call in non-DOM environments: each internal call becomes a no-op returning `null`, and the bulk function itself returns `undefined`.

---

## **5.7 Side effects**

* defines multiple global custom elements
* shares one options object across every entry
* stops on the first thrown registration error

---

## **5.8 Examples**

### **Example 1 — shared light-DOM options**

```js
import { defineWebComponents } from "/resources/assets/js/reactive/component/webComponent.js";

defineWebComponents(
  {
    "rn-title": {
      template() {
        const h1 = document.createElement("h1");
        h1.textContent = "Title";
        return h1;
      }
    },

    "rn-subtitle": {
      template() {
        const h2 = document.createElement("h2");
        h2.textContent = "Subtitle";
        return h2;
      }
    }
  },
  {
    shadow: false
  }
);
```

### **Example 2 — mixed factories and plain definitions**

```js
import { createComponent } from "/resources/assets/js/reactive/component/createComponent.js";
import { defineWebComponents } from "/resources/assets/js/reactive/component/webComponent.js";

const CounterBadge = createComponent({
  template(ctx) {
    const span = document.createElement("span");
    span.textContent = `Count: ${ctx.props.count}`;
    return span;
  }
});

defineWebComponents(
  {
    "rn-counter-badge": CounterBadge,

    "rn-static-note": {
      template() {
        const p = document.createElement("p");
        p.textContent = "Static note";
        return p;
      }
    }
  },
  {
    props: {
      count: { type: Number, default: 0 }
    },
    shadow: false
  }
);
```

---

## **5.9 Gotcha: no per-entry options**

This API does **not** support:

```js
defineWebComponents({
  "rn-a": { component: A, options: {...} },
  "rn-b": { component: B, options: {...} }
});
```

The map values are treated as **component inputs**, not as configuration envelopes.

If tags need different options, call `defineWebComponent()` separately.

---

# **6. `getWebComponent()`**

## **6.1 Signature**

```js
getWebComponent(tag)
```

## **6.2 What it does**

`getWebComponent()` looks up a custom-element class.

In normal browser environments it calls `customElements.get(tag)` and converts an undefined result to `null`.
If `customElements` does not exist, it falls back to the module’s internal registry map. 

That gives you a single lookup API instead of manually checking two places.

---

## **6.3 Parameters**

| Parameter | Type     | Required | Meaning             |
| --------- | -------- | -------- | ------------------- |
| `tag`     | `string` | Yes      | Tag name to look up |

---

## **6.4 Return value**

| Situation     | Return               |
| ------------- | -------------------- |
| class exists  | constructor function |
| nothing found | `null`               |

> **Important**
> This API returns `null`, not `undefined`, when a tag is not found.

---

## **6.5 Throws / errors**

None intentionally.
There is no explicit validation of `tag`.

Passing an invalid or unknown tag simply returns `null`.

---

## **6.6 Runtime environment**

| Environment                          | Behavior                 |
| ------------------------------------ | ------------------------ |
| browser with `customElements`        | checks browser registry  |
| environment without `customElements` | checks internal registry |
| no registration happened             | usually returns `null`   |

---

## **6.7 Examples**

### **Example 1 — guard before registering**

```js
import {
  getWebComponent,
  defineWebComponent
} from "/resources/assets/js/reactive/component/webComponent.js";

if (!getWebComponent("rn-alert")) {
  defineWebComponent("rn-alert", {
    template() {
      const div = document.createElement("div");
      div.textContent = "Alert";
      return div;
    }
  }, {
    shadow: false
  });
}
```

### **Example 2 — inspect the class after registration**

```js
import {
  defineWebComponent,
  getWebComponent
} from "/resources/assets/js/reactive/component/webComponent.js";

defineWebComponent("rn-badge", {
  template() {
    const span = document.createElement("span");
    span.textContent = "Badge";
    return span;
  }
}, {
  shadow: false
});

const BadgeClass = getWebComponent("rn-badge");

console.log(typeof BadgeClass); // "function"
console.log(BadgeClass === customElements.get("rn-badge")); // true
```

---

## **6.8 Best use cases**

Use `getWebComponent()` when you need to:

* avoid double-registration in modular app boot code
* inspect whether a feature module has already registered a tag
* retrieve the class constructor for diagnostics or controlled instance creation

---

# **7. `hydrateWebComponents()`**

## **7.1 Signature**

```js
hydrateWebComponents(root = document, options = {})
```

## **7.2 What it does**

`hydrateWebComponents()` eagerly upgrades SSR-rendered RawNode Reactive custom elements already present in the DOM.

It exists for cases like streamed or incrementally injected HTML, where you want deterministic upgrade timing instead of waiting for the browser’s normal custom-element upgrade queue. By default it scans `[data-rnr-ssr]`, which is the same marker emitted by the paired SSR helper `renderWebComponentToString()`.  

This API does **not** render the elements itself.
It upgrades matching nodes so their normal `connectedCallback()` logic can mount or hydrate in place.

---

## **7.3 Parameters**

| Parameter | Type                                                           | Required | Meaning                                                                                 |
| --------- | -------------------------------------------------------------- | -------- | --------------------------------------------------------------------------------------- |
| `root`    | `Document \| Element \| DocumentFragment \| null \| undefined` | No       | Root to scan. Defaults to `document` when available.                                    |
| `options` | `object`                                                       | No       | Controls selector, batching, whether to await undefined elements, and timeout behavior. |

---

## **7.4 `options` reference**

| Option          | Type      |            Default | Meaning                                                                                  | Notes                                                              |
| --------------- | --------- | -----------------: | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `selector`      | `string`  | `"[data-rnr-ssr]"` | CSS selector used to find candidates                                                     | Pass a broader selector if your markup uses a different SSR marker |
| `includeRoot`   | `boolean` |             `true` | Whether to include `root` itself when it is an `Element` and matches the selector        | Does not apply to `Document` or `DocumentFragment` roots           |
| `batchSize`     | `number`  |               `64` | How many nodes to process per chunk                                                      | Floored to an integer when valid and positive                      |
| `waitForDefine` | `boolean` |            `false` | Whether to return a `Promise` that waits for discovered undefined tags to become defined | When `false`, work is fire-and-forget                              |
| `timeoutMs`     | `number`  |                `0` | Maximum wait time used in the promise path for undefined tags                            | Does **not** cancel later eventual upgrade                         |

---

## **7.5 Return value**

| Situation                                                   | Return                   |
| ----------------------------------------------------------- | ------------------------ |
| `waitForDefine: false`                                      | `void`                   |
| `waitForDefine: true`                                       | `Promise<void>`          |
| no DOM / invalid root / no `customElements.upgrade` support | `void`                   |
| no matching nodes + `waitForDefine: true`                   | resolved `Promise<void>` |

---

## **7.6 Runtime environment**

Browser-only upgrade utility.

If there is no DOM, no root, or no `customElements.upgrade`, it simply returns without work.

---

## **7.7 Internal algorithm**

The runtime does this in order:

1. normalize defaults
2. collect candidates from:

   * the root itself, if allowed and matching
   * `root.querySelectorAll(selector)`
3. de-duplicate nodes while preserving order
4. for each node:

   * derive the lowercase tag name
   * ignore anything without a dash
   * upgrade immediately if already defined
   * otherwise use `customElements.whenDefined(tag)` when available
5. process in batches to avoid long tasks

When `waitForDefine` is `false`, batches are scheduled on microtasks and the function returns immediately. When `waitForDefine` is `true`, the function awaits batch promises and yields between chunks. 

---

## **7.8 Important behavior notes**

### **It upgrades; it does not define**

If a tag is not registered yet, `hydrateWebComponents()` will not import or define it for you.

At most, it waits for a future definition if `customElements.whenDefined()` exists.

### **Default selector is intentionally narrow**

Out of the box, it scans only:

```css
[data-rnr-ssr]
```

That is deliberate. It is tuned for SSR-island hydration, not “upgrade every custom element on the page.”

### **Timeout is not cancellation**

If `timeoutMs` resolves first in the await path, the original `whenDefined(...).then(upgrade)` chain still exists.
So timeout limits how long **this call waits**; it does not prevent a later eventual upgrade.

### **Already-defined tags upgrade synchronously**

If a discovered tag is already defined, the runtime calls `customElements.upgrade(el)` immediately.

---

## **7.9 Examples**

### **Example 1 — hydrate the whole SSR page**

```js
import {
  defineWebComponent,
  hydrateWebComponents
} from "/resources/assets/js/reactive/component/webComponent.js";

defineWebComponent("rn-hello", {
  template(ctx) {
    const p = document.createElement("p");
    p.textContent = `Hello ${ctx.props.name}`;
    return p;
  }
}, {
  props: {
    name: { type: String, default: "World" }
  },
  shadow: false
});

// Later, after initial server-rendered HTML exists:
hydrateWebComponents();
```

This uses the default `document` root and the default `[data-rnr-ssr]` selector.

### **Example 2 — hydrate streamed HTML inserted into a container**

```js
import {
  defineWebComponent,
  hydrateWebComponents
} from "/resources/assets/js/reactive/component/webComponent.js";

defineWebComponent("rn-message", {
  template(ctx) {
    const p = document.createElement("p");
    p.textContent = ctx.props.text;
    return p;
  }
}, {
  props: {
    text: { type: String, default: "" }
  },
  shadow: false
});

const container = document.getElementById("stream-target");

container.insertAdjacentHTML("beforeend", `
  <rn-message data-rnr-ssr>
    <p>From the server</p>
    <script type="application/json" data-rnr-props>
      {"props":{"text":"From the server"},"hydrate":true}
    </script>
  </rn-message>
`);

hydrateWebComponents(container);
```

### **Example 3 — wait for lazy definition**

```js
const shell = document.getElementById("shell");

shell.innerHTML = `
  <rn-profile-card data-rnr-ssr>
    <p>Loading SSR profile...</p>
    <script type="application/json" data-rnr-props>
      {"props":{"name":"Ada"},"hydrate":true}
    </script>
  </rn-profile-card>
`;

const job = hydrateWebComponents(shell, {
  waitForDefine: true,
  timeoutMs: 2000
});

// Somewhere else, possibly from a lazy module:
import("/boot/profile-card.js");

// Await the upgrade attempt:
await job;
```

### **Example 4 — custom selector + larger batches**

```js
hydrateWebComponents(document.body, {
  selector: "[data-rnr-ssr], [data-rnr-hydrate]",
  batchSize: 128,
  includeRoot: false
});
```

Use this when your app mixes several hydration marker conventions.

---

## **7.10 Best practices**

* Keep the default selector unless your SSR contract truly differs.
* Use `waitForDefine: true` only when the caller actually needs a completion signal.
* Increase `batchSize` only when you have measured a bottleneck.
* Prefer container-scoped hydration after streaming chunks instead of rescanning the full document repeatedly.

---

# **8. Registration API Comparison**

## **8.1 Decision matrix**

| Need                              | API                      | Why                           |
| --------------------------------- | ------------------------ | ----------------------------- |
| one tag from a component          | `defineWebComponent()`   | full control, most direct     |
| one tag from a Blade view         | `defineBladeComponent()` | clearer intent, same runtime  |
| many tags sharing the same config | `defineWebComponents()`  | concise bulk registration     |
| a safe class lookup               | `getWebComponent()`      | null-returning lookup wrapper |
| eager upgrade after SSR/streaming | `hydrateWebComponents()` | deterministic upgrade timing  |

## **8.2 Common sequence patterns**

### **Pattern A — normal app boot**

```js
defineWebComponent("rn-card", Card, options);
defineWebComponent("rn-modal", Modal, options);
```

### **Pattern B — feature module with duplicate-safe boot**

```js
if (!getWebComponent("rn-toast")) {
  defineWebComponent("rn-toast", Toast, { shadow: true });
}
```

### **Pattern C — server HTML arrives later**

```js
container.insertAdjacentHTML("beforeend", htmlChunk);
hydrateWebComponents(container);
```

---

# **9. Common Mistakes**

| Mistake                                                          | What happens                                            | Fix                                           |
| ---------------------------------------------------------------- | ------------------------------------------------------- | --------------------------------------------- |
| forgetting the dash in the tag                                   | registration throws                                     | use names like `rn-card`                      |
| assuming `defineWebComponent()` mounts immediately               | nothing appears until an instance connects              | add the element to the DOM                    |
| forgetting that `shadow` defaults to `true`                      | rendered DOM “disappears” into a shadow root            | set `shadow: false` for light DOM             |
| expecting `defineWebComponents()` to support per-entry options   | shared options apply to all entries                     | register special cases individually           |
| expecting `hydrateWebComponents()` to import missing definitions | unresolved tags stay unresolved until defined elsewhere | ensure the tag is registered separately       |
| expecting later `defineWebComponent()` calls to update options   | existing class is returned unchanged                    | treat the first registration as authoritative |

---

# **10. Summary**

The registration surface of `webComponent.js` is intentionally small, but it is very expressive.

* `defineWebComponent()` is the main entry point.
* `defineBladeComponent()` is the Blade shorthand.
* `defineWebComponents()` is the batch helper.
* `getWebComponent()` is the null-safe lookup wrapper.
* `hydrateWebComponents()` is the deterministic SSR-upgrade utility.

The most important behavior to remember is this:

> **definition is idempotent, hydration is explicit, and the first registration wins.**

That design keeps the browser-facing contract predictable, which is exactly what you want from production custom elements.

---

## **CHAPTER 4 COMPLETE**

Reply: “Begin Chapter 5” to continue.

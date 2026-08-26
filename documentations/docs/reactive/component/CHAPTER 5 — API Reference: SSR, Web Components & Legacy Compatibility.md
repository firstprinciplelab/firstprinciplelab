# **RawNode Reactive — component/component.js Documentation**

## **CHAPTER 5 — API Reference: SSR, Web Components & Legacy Compatibility**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter covers the part of `resources/assets/js/reactive/component/component.js` where RawNode Reactive crosses three important boundaries:

* **server → string HTML**
* **HTML → custom elements**
* **old compatibility patterns → modern runtime surfaces**

The exports in this chapter are:

* `renderToString`
* `renderWebComponentToString`
* `defineWebComponent`
* `defineBladeComponent`
* `defineWebComponents`
* `getWebComponent`
* `hydrateWebComponents`
* `createWebComponentClass`
* `defineSuspenseElement`
* `slot`

The single most important mindset for this chapter is:

# **the SSR APIs here are string-oriented, while the Web Component APIs here are DOM-oriented**

That distinction matters a lot.

For example:

* `renderToString()` does **not** serialize DOM nodes produced by `html()`
* `renderWebComponentToString()` does **not** render a component for you—it wraps **already rendered HTML**
* `createWebComponentClass()` and `defineWebComponent()` are browser runtime APIs that mount and hydrate in live DOM
* `slot()` is a **legacy microtask helper**, not a modern composition primitive

This chapter is based on the actual exported entry surface in `component/component.js` plus the real implementations in `ssr.js` and `webComponent.js`. The SSR surface re-exported here is only `renderToString` and `renderWebComponentToString`; lower-level `renderToStream()` and page-level `hydrate()` exist in `ssr.js` but are not re-exported from this entry module.  

---

# **2. API Surface at a Glance**

| Export                       | Type     | Purpose                                                                        | Stable?                  |
| ---------------------------- | -------- | ------------------------------------------------------------------------------ | ------------------------ |
| `renderToString`             | function | Synchronous string-oriented SSR entry point                                    | Yes                      |
| `renderWebComponentToString` | function | Wrap already-rendered HTML into a hydratable Web Component island              | Yes                      |
| `defineWebComponent`         | function | Define a custom element backed by a component or Blade view                    | Yes                      |
| `defineBladeComponent`       | function | Shorthand for view-backed custom elements                                      | Yes                      |
| `defineWebComponents`        | function | Bulk-register multiple custom elements                                         | Yes                      |
| `getWebComponent`            | function | Look up a defined custom element class                                         | Yes                      |
| `hydrateWebComponents`       | function | Eagerly upgrade SSR-rendered Web Component islands already in the DOM          | Yes                      |
| `createWebComponentClass`    | function | Build a custom element class without registering it                            | Yes                      |
| `defineSuspenseElement`      | function | Define an async boundary custom element (`<rn-suspense>`)                      | Yes                      |
| `slot`                       | function | Legacy microtask helper that mounts a legacy component into a placeholder host | Deprecated but preserved |

---

# **3. Mental Model for This Layer**

```text
SERVER SIDE
-----------
string-producing view
  -> renderToString()
       -> optional scoped CSS extraction
       -> head/data/bootstrap injection
       -> final HTML document string

already-rendered island HTML
  -> renderWebComponentToString()
       -> <rn-*> wrapper
       -> JSON payload script
       -> optional declarative shadow DOM template


BROWSER SIDE
------------
component factory or view name
  -> defineWebComponent() / createWebComponentClass()
       -> custom element class
       -> connectedCallback()
       -> collect props / SSR payload
       -> hydrate existing markup OR mount fresh runtime
       -> dispatch lifecycle events

SSR-rendered <rn-*> markup already in DOM
  -> hydrateWebComponents()
       -> query matching nodes
       -> customElements.upgrade(...)
       -> connectedCallback() runs immediately for connected elements

LEGACY COMPATIBILITY
--------------------
component(...) factory
  -> slot(...)
       -> create placeholder div
       -> next microtask: mount(factory, host, ...)
       -> return host immediately
```

---

# **4. `renderToString(view, options?)`**

# **4.1 What it is**

`renderToString()` is the synchronous SSR entry point re-exported by `component/component.js`.

It is designed for **string-first rendering**, not DOM serialization.

That means it works best when `view` is:

* a plain HTML string
* a function that returns an HTML string synchronously
* a legacy `component(...)` factory whose render path also produces string HTML

It is **not** a DOM serializer for `Node`, `DocumentFragment`, or `html\`...``output. In the non-legacy path, values are converted with`String(...)`; in the legacy path, the compatibility renderer also treats output as string HTML and falls back to the `fallback`slot or`""` for async legacy renders instead of awaiting them.  

---

# **4.2 Signature**

```js
renderToString(view, options = {})
```

---

# **4.3 Supported `view` Shapes**

| `view` shape                           | Supported?                         | Actual behavior                                           |
| -------------------------------------- | ---------------------------------- | --------------------------------------------------------- |
| `string`                               | Yes                                | used directly as HTML source                              |
| synchronous function `(ctx) => string` | Yes                                | called synchronously, then stringified                    |
| legacy `component(...)` factory        | Yes                                | uses the legacy SSR compatibility path                    |
| `createComponent(...)` factory         | No practical SSR support here      | stringifies to `"[object Object]"` in the non-legacy path |
| `Promise` or async function            | Not awaited in the non-legacy path | stringifies if returned directly                          |
| DOM `Node` / `DocumentFragment`        | Not serialized structurally        | converted with `String(...)`                              |

> **Warning**
>
> `renderToString()` is not the SSR twin of `html()`.
>
> `html()` builds live DOM.
> `renderToString()` expects or derives **strings**.

---

# **4.4 Return Value**

## **Non-legacy path**

```js
{
  html: string,
  head?: string,
  css?: string,
  data?: Record<string, any>
}
```

## **Legacy `component(...)` factory path**

```js
{
  html: string
}
```

That asymmetry is real.

When a legacy factory is detected, the function returns early with only `{ html }`. The richer `head`, `css`, and `data` fields are not returned on that path.  

---

# **4.5 Options**

## **General options (non-legacy path)**

| Option              | Type                                                                 |                  Default | Used now?                          | Meaning                                         | Notes                                                       |
| ------------------- | -------------------------------------------------------------------- | -----------------------: | ---------------------------------- | ----------------------------------------------- | ----------------------------------------------------------- |
| `url`               | `string`                                                             |                    `"/"` | ⚠️ only meaningful for legacy path | request URL / page URL                          | not embedded in the non-legacy output                       |
| `headers`           | `Record<string,string>`                                              |                     `{}` | ⚠️ currently unused                | reserved request headers bag                    | normalized but not read later                               |
| `lang`              | `string`                                                             |                     `""` | ✅                                  | `<html lang="...">` value                       | only used in non-legacy full-doc output                     |
| `dir`               | `"ltr" \| "rtl" \| string`                                           |                     `""` | ✅                                  | `<html dir="...">` value                        | only used in non-legacy full-doc output                     |
| `meta`              | `Array<string \| Record<string,string>>`                             |                     `[]` | ✅                                  | extra `<meta>` tags                             | strings are inserted verbatim                               |
| `links`             | `Array<Record<string,string>>`                                       |                     `[]` | ✅                                  | extra `<link>` tags                             | attributes are escaped                                      |
| `preloads`          | `Array<{href:string, as:string, type?:string, crossorigin?:string}>` |                     `[]` | ✅                                  | emits preload links                             | also emits `modulepreload` when `as === "script"`           |
| `nonce`             | `string`                                                             |                     `""` | ✅                                  | CSP nonce                                       | applied to the `#rnr-data` JSON script and bootstrap script |
| `inlineCriticalCss` | `boolean`                                                            |                  `false` | ✅                                  | inline extracted scoped CSS in `<head>`         | current non-streaming path uses `data-rn-critical`          |
| `data`              | `Record<string, any>`                                                |                     `{}` | ✅                                  | JSON payload inserted into `#rnr-data`          | also returned as `data`                                     |
| `islands`           | `Array<any>`                                                         |                     `[]` | ✅                                  | island descriptors merged into the JSON payload | intended for later page hydration                           |
| `serialize`         | `(data:any) => string`                                               | built-in safe serializer | ✅                                  | custom serializer for `#rnr-data`               | inserted verbatim; must return safe JSON text               |

---

## **Legacy compatibility options**

These are not part of the normal SSROptions typedef, but the actual legacy path accepts them when `view` is a legacy `component(...)` factory.

| Option  | Type     | Default | Used now?              | Meaning                                          | Notes                                                                 |
| ------- | -------- | ------: | ---------------------- | ------------------------------------------------ | --------------------------------------------------------------------- |
| `props` | `object` |    `{}` | ✅ legacy only          | props bag passed into the legacy render callback | ignored in non-legacy path                                            |
| `slots` | `object` |    `{}` | ✅ legacy only          | SSR slot map                                     | slot values are stringified; async render uses `fallback` if provided |
| `url`   | `string` |   `"/"` | ✅ legacy only          | assigned to the legacy SSR context               | available as `ctx.url` in the legacy compatibility context            |
| `ctx`   | `object` |    `{}` | ⚠️ accepted but unused | reserved context bag                             | destructured but not read by current legacy renderer                  |

---

# **4.6 Exact Runtime Behavior**

## **A. Non-legacy path**

1. normalize the general options object
2. convert `view` into HTML with `toHtml(...)`
3. extract `<style scoped>` / `<style data-scope>` blocks from the resulting string
4. rewrite their selectors using the stable `data-rn-scope` id strategy
5. build `<head>` markup
6. build `#rnr-data` JSON script
7. build an inline event-capture bootstrap script
8. return a document string plus optional `head`, `css`, and `data`

### **Important current reality**

Although the code contains a “fragment mode” branch, the current head builder always emits at least:

* `<meta charset="utf-8">`
* `<meta name="viewport" content="width=device-width, initial-scale=1">`

So the practical non-legacy output today is **always a full HTML document string**, not a bare fragment.  

---

## **B. Legacy `component(...)` path**

1. detect the legacy factory via `__rnr` and `__setup`
2. build a minimal SSR-only legacy context
3. call the original legacy render callback
4. if it returns a Promise, use `slots.fallback()` or `""`
5. extract scoped CSS from the returned string
6. prepend `<style data-rnr-scope="ComponentName">...</style>` when scoped CSS exists
7. return `{ html }`

This path does **not** emit:

* a full document wrapper
* `head`
* `#rnr-data`
* bootstrap event-capture script
* returned `css` or `data` fields

---

# **4.7 Scoped CSS Behavior**

`renderToString()` extracts:

* `<style scoped>...</style>`
* `<style data-scope>...</style>`

from the HTML string, removes those blocks from the HTML, computes the same stable scope id that `styleScope()` would use on the client, and rewrites selectors to target:

```css
[data-rn-scope="..."] ...
```

That is useful, but there is an important caveat:

> **Warning**
>
> `renderToString()` rewrites and returns scoped CSS, but it does **not** automatically stamp the matching `data-rn-scope="..."` attribute onto arbitrary HTML roots in the returned string.
>
> In practice, this means scoped CSS is most reliable when:
>
> * the HTML already contains the expected scope attribute
> * or the client runtime will apply the same scope during mount/hydration

This is one of the most important code-truth nuances in the current SSR implementation.

---

# **4.8 Security Notes**

### **Default string behavior**

The non-legacy `toHtml()` path uses your returned string as HTML. It does **not** escape or sanitize it for you.

### **Safe JSON payload**

The built-in JSON serializer escapes:

* `<`
* `-->`
* `U+2028`
* `U+2029`

to protect the embedded `#rnr-data` script.

### **Custom `serialize()`**

If you provide `options.serialize`, its returned string is inserted directly into the JSON script tag. That makes it powerful, but also easy to misuse.

> **Warning**
>
> Only return already-safe JSON text from `serialize()`.

---

# **4.9 Examples**

### **Example 1 — Plain function returning a full page string**

```js
import {
  renderToString
} from "/resources/assets/js/reactive/component/component.js";

function Page(ctx) {
  return `
    <main>
      <h1>Hello SSR</h1>
      <p>Current island count: ${(ctx.islands || []).length}</p>
    </main>
  `;
}

const result = renderToString(Page, {
  lang: "en",
  dir: "ltr",
  meta: [
    { name: "description", content: "SSR demo" }
  ],
  links: [
    { rel: "stylesheet", href: "/assets/app.css" }
  ],
  data: {
    page: "home"
  },
  islands: [
    { selector: "#counter", module: "/assets/counter.js", props: { count: 1 } }
  ]
});

console.log(result.html);
console.log(result.head);
console.log(result.data);
```

---

### **Example 2 — Scoped CSS extraction in the non-legacy path**

```js
import {
  renderToString
} from "/resources/assets/js/reactive/component/component.js";

const result = renderToString(() => `
  <section>
    <style scoped>
      .hero { font-weight: bold; }
    </style>

    <h1 class="hero">Scoped title</h1>
  </section>
`, {
  inlineCriticalCss: true
});

console.log(result.html);
console.log(result.css);
```

### **What to expect**

* the `<style scoped>` block is removed from the body markup
* rewritten CSS is available as `result.css`
* when `inlineCriticalCss: true`, the non-streaming path inlines that CSS into `<head>`

---

### **Example 3 — Legacy `component(...)` factory SSR**

```js
import {
  component,
  renderToString
} from "/resources/assets/js/reactive/component/component.js";

const Card = component("Card", (props) => {
  return `
    <article class="card">
      <style scoped>
        .card { border: 1px solid #ddd; padding: 1rem; }
      </style>
      <h2>${props.title}</h2>
    </article>
  `;
});

const result = renderToString(Card, {
  props: { title: "Hello from legacy SSR" }
});

console.log(result.html);
```

### **What to expect**

* the legacy compatibility path is used
* only `{ html }` is returned
* no page-level head/data/bootstrap structure is added

---

### **Example 4 — Async legacy SSR with fallback slot**

```js
import {
  component,
  renderToString
} from "/resources/assets/js/reactive/component/component.js";

const AsyncCard = component("AsyncCard", async (props) => {
  await new Promise((r) => setTimeout(r, 100));
  return `<div>${props.label}</div>`;
});

const result = renderToString(AsyncCard, {
  props: { label: "Loaded" },
  slots: {
    fallback: () => `<div>Loading…</div>`
  }
});

console.log(result.html);
```

### **What to expect**

The current legacy SSR path does **not** await the Promise. It uses `slots.fallback()` instead.

---

# **4.10 Common Mistakes**

| Symptom                                                      | Cause                                                                           | Fix                                                                                            |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| output became `"[object Object]"`                            | you passed a modern `createComponent()` factory or other non-string object      | use a string-producing function, or use a legacy `component(...)` factory that returns strings |
| async function output became `"[object Promise]"`            | non-legacy path does not await                                                  | keep it synchronous, or use a lower-level streaming/async SSR API                              |
| expected only a fragment, got a full HTML document           | current head builder always emits meta tags                                     | treat the current non-legacy output as a full document                                         |
| `headers` had no effect                                      | current code normalizes but never reads `headers`                               | do not rely on `headers` in this API today                                                     |
| scoped CSS existed but did not visually apply on first paint | CSS was rewritten to `[data-rn-scope="..."]` but the HTML lacked that attribute | stamp the attribute yourself or rely on matching client-side scope application                 |

---

# **5. `renderWebComponentToString(tag, innerHTML?, options?)`**

# **5.1 What it is**

`renderWebComponentToString()` is the SSR helper for Web Component islands.

It does **not** render a component definition or factory directly.

Instead, it wraps **already rendered HTML** inside a custom element tag such as:

```html
<rn-counter>...</rn-counter>
```

and embeds the initial JSON payload expected by the Web Component runtime. It defaults `hydrate` to `true`, adds `data-rnr-ssr` automatically when hydrating, embeds `<script type="application/json" data-rnr-props>...</script>`, and can emit declarative shadow DOM markup when `options.shadow` is enabled.  

---

# **5.2 Signature**

```js
renderWebComponentToString(tag, innerHTML = "", options = {})
```

---

# **5.3 Parameters**

| Parameter   | Type     | Required | Meaning                                                               |
| ----------- | -------- | -------- | --------------------------------------------------------------------- |
| `tag`       | `string` | Yes      | custom element tag name; must contain a dash                          |
| `innerHTML` | `string` | No       | already-rendered HTML to place inside the custom element              |
| `options`   | `object` | No       | props, state, attrs, id, hydrate, and optional declarative shadow DOM |

---

# **5.4 Options**

| Option    | Type                                                          |     Default | Meaning                             | Notes                                                                  |
| --------- | ------------------------------------------------------------- | ----------: | ----------------------------------- | ---------------------------------------------------------------------- |
| `props`   | `any`                                                         |        `{}` | initial props payload               | serialized into the JSON payload script                                |
| `state`   | `any`                                                         |      `null` | initial SSR state payload           | serialized into the JSON payload script                                |
| `attrs`   | `Record<string, any>`                                         |        `{}` | host attributes                     | `false`/`null`/`undefined` omitted, `true`/`""` become bare attributes |
| `id`      | `string`                                                      | `undefined` | convenience host id                 | merged into `attrs.id`                                                 |
| `hydrate` | `boolean`                                                     |      `true` | include payload and SSR marker      | when `false`, no payload script is emitted automatically               |
| `shadow`  | `boolean \| { mode?: "open" \| "closed", rootAttr?: string }` |     `false` | emit declarative shadow DOM wrapper | wraps content in `<template shadowrootmode="...">`                     |

---

# **5.5 Return Value**

```js
string
```

Always a string containing the wrapped island markup.

---

# **5.6 Exact Runtime Behavior**

## **Without `shadow`**

```html
<rn-card data-rnr-ssr>
  ...innerHTML...
  <script type="application/json" data-rnr-props>...</script>
</rn-card>
```

## **With `shadow`**

```html
<rn-card data-rnr-ssr>
  <template shadowrootmode="open">
    <div data-rnr-root>
      ...innerHTML...
    </div>
  </template>
  <script type="application/json" data-rnr-props>...</script>
</rn-card>
```

### **Notes**

* the `hydrate` flag is represented primarily by the host marker `data-rnr-ssr`
* the JSON payload includes `{ props, state }`
* `rootAttr` is validated; invalid custom values fall back to `data-rnr-root`

> **Note**
>
> The payload script does **not** currently embed `hydrate: true`.
>
> Hydration is inferred from:
>
> * host markers such as `data-rnr-ssr`
> * or the presence of meaningful SSR children
> * or explicit hydrate options on the client custom element class

---

# **5.7 Examples**

### **Example 1 — Basic island wrapper**

```js
import {
  renderWebComponentToString
} from "/resources/assets/js/reactive/component/component.js";

const html = `
  <button>Count: 1</button>
`;

const island = renderWebComponentToString("rn-counter", html, {
  props: { count: 1 },
  state: { hydrated: false },
  id: "counter-island"
});

console.log(island);
```

---

### **Example 2 — Declarative shadow DOM island**

```js
import {
  renderWebComponentToString
} from "/resources/assets/js/reactive/component/component.js";

const island = renderWebComponentToString("rn-profile-card", `
  <article class="card">
    <h2>Ada Lovelace</h2>
  </article>
`, {
  props: { name: "Ada Lovelace" },
  shadow: {
    mode: "open",
    rootAttr: "data-rnr-root"
  },
  attrs: {
    class: "hydrated-card"
  }
});

console.log(island);
```

---

### **Example 3 — Pure wrapper without automatic hydration**

```js
import {
  renderWebComponentToString
} from "/resources/assets/js/reactive/component/component.js";

const island = renderWebComponentToString("rn-static-box", "<div>Static</div>", {
  hydrate: false
});

console.log(island);
```

### **What changes**

* no automatic `data-rnr-ssr` host attribute is added
* no JSON payload script is emitted automatically

---

# **5.8 Throws / Errors**

`renderWebComponentToString()` throws when `tag` is empty or does not contain a dash.

That matches the browser custom-element naming rule.

---

# **6. Web Component Definition APIs**

This section covers:

* `defineWebComponent`
* `defineBladeComponent`
* `defineWebComponents`
* `getWebComponent`
* `hydrateWebComponents`
* `createWebComponentClass`

These are closely related and are easiest to understand as one family.

---

## **6.1 Family overview**

| API                            | What it does                                   | Registers immediately? |
| ------------------------------ | ---------------------------------------------- | ---------------------- |
| `createWebComponentClass(...)` | builds the class only                          | No                     |
| `defineWebComponent(...)`      | builds and registers one custom element        | Yes                    |
| `defineBladeComponent(...)`    | shorthand for a view-backed element            | Yes                    |
| `defineWebComponents(...)`     | bulk register many elements                    | Yes                    |
| `getWebComponent(...)`         | fetch a registered class                       | No registration        |
| `hydrateWebComponents(...)`    | eagerly upgrade SSR islands already in the DOM | No registration        |

---

# **7. Shared Web Component Options**

`defineWebComponent(...)` forwards its options into `createWebComponentClass(...)`, so this table applies to both APIs.

| Option                | Type                                                                 |                                                                                       Default | Used in mode                    | Meaning                                             | Notes                                                                               |
| --------------------- | -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------: | ------------------------------- | --------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `props`               | `object \| string[]`                                                 |                                                                                          `{}` | all                             | prop schema                                         | drives `observedAttributes`, parsing, reflection, and generated instance properties |
| `shadow`              | `boolean \| { mode?: "open" \| "closed", delegatesFocus?: boolean }` | `true` in `normalizeShadowOption(undefined)` for class creation; `false` default for suspense | all                             | shadow DOM strategy                                 | `true` means open shadow by default                                                 |
| `slots`               | `"native" \| "manual"`                                               |                                               `"native"` when shadow enabled, else `"manual"` | component-backed mode           | slot strategy                                       | ignored for Blade view mode                                                         |
| `compileSlots`        | `boolean`                                                            |                                                                                       `false` | all                             | compile directive-bearing light DOM slot content    | behavior differs by mode                                                            |
| `style`               | `string \| () => string`                                             |                                                                                   `undefined` | all                             | element-local styles                                | closed shadow falls back to a literal `<style>` append                              |
| `view`                | `string`                                                             |                                                                                   `undefined` | Blade mode                      | Blade view name to load                             | when set, the component definition/factory is ignored                               |
| `schedule`            | `"microtask" \| "raf" \| "idle"`                                     |                                                                                 `"microtask"` | Blade mode / suspense morphing  | morph scheduling mode                               | does not control component-backed prop update batching                              |
| `engine`              | object                                                               |                                                                                   `undefined` | Blade mode / suspense view mode | prebuilt Blade engine instance                      | must expose `_executeView(...)`                                                     |
| `engineConfig`        | object                                                               |                                                                                          `{}` | Blade mode / suspense view mode | config for lazy-created Blade engine                | used when no engine instance is passed                                              |
| `hydrate`             | `false \| true \| "auto" \| "always"`                                |                                                                                      `"auto"` | all                             | SSR hydration decision mode                         | `true` is normalized to `"auto"`                                                    |
| `consumeSSRProps`     | `boolean`                                                            |                                                                                        `true` | all                             | remove SSR payload script/template after reading it | useful when hydrating streamed islands                                              |
| `devtools`            | `boolean`                                                            |                                                                                        `true` | all                             | enable devtools instance tracking                   | emits `rnr:wc:devtools` window events internally                                    |
| `formAssociated`      | `boolean`                                                            |                                                                                       `false` | all                             | form-associated custom element mode                 | adds `formAssociated = true` when supported                                         |
| `formValueProp`       | `string`                                                             |                                                                                     `"value"` | all                             | prop used for form value sync                       | used with `ElementInternals.setFormValue(...)`                                      |
| `formValueSerializer` | `function`                                                           |                                                                                        `null` | all                             | custom value serializer for forms                   | falls back to string / JSON serialization                                           |

---

# **8. Prop Schema for Web Components**

The `props` schema is richer than the short entry comment suggests.

## **8.1 Supported schema shapes**

### **Array form**

```js
props: ["title", "count"]
```

This creates String-typed props with kebab-cased attributes:

* `title` ↔ `title`
* `count` ↔ `count`

---

### **Short object form**

```js
props: {
  count: Number,
  enabled: Boolean,
  user: "json"
}
```

Supported short-form prop types are:

* `String`
* `Number`
* `Boolean`
* `Object`
* `Array`
* custom constructor/function
* `"json"`

---

### **Long form**

```js
props: {
  count: {
    type: Number,
    default: 0,
    reflect: true,
    attr: "count",
    parse(raw) {
      return Number(raw);
    },
    serialize(value) {
      return String(value);
    }
  }
}
```

---

## **8.2 Long-form prop fields**

| Field       | Type                        |     Default | Meaning                                   |
| ----------- | --------------------------- | ----------: | ----------------------------------------- |
| `type`      | `any`                       |     `"any"` | runtime parse/serialize hint              |
| `default`   | `any`                       | `undefined` | initial default value                     |
| `reflect`   | `boolean`                   |     `false` | reflect prop writes back to the attribute |
| `attr`      | `string`                    |     derived | explicit attribute name                   |
| `attribute` | `string`                    |     derived | alias for `attr`                          |
| `parse`     | `(raw) => any`              | `undefined` | custom attribute parser                   |
| `serialize` | `(value) => string \| null` | `undefined` | custom prop-to-attribute serializer       |

If `reflect: true` is set and no explicit `attr` is provided, the attribute name defaults to kebab-case.

---

## **8.3 Built-in parse behavior**

| Type                          | Attribute parsing rule                    |
| ----------------------------- | ----------------------------------------- |
| `Boolean` / `"boolean"`       | attribute presence becomes `true`         |
| `Number` / `"number"`         | finite numeric conversion, else `default` |
| `Object` / `Array` / `"json"` | `JSON.parse(...)`, else `default`         |
| other                         | `String(raw)`                             |

---

## **8.4 Built-in serialization behavior**

| Type                          | Prop-to-attribute rule                             |
| ----------------------------- | -------------------------------------------------- |
| `Boolean` / `"boolean"`       | `true` → empty attribute, falsy → remove attribute |
| `Object` / `Array` / `"json"` | `JSON.stringify(...)` or remove on failure         |
| `null` / `undefined`          | remove attribute                                   |
| other                         | `String(value)`                                    |

---

## **8.5 Initial prop precedence**

When the element first connects, initial props are collected in this order:

1. schema defaults
2. observed attributes
3. SSR payload props from `data-rnr-props`
4. pre-set properties assigned on the element before connection

That order is one of the most useful code-truth guarantees in this API. The runtime reads defaults, then attributes, then embedded SSR props, then any pending property assignments made before the element connected. 

---

# **9. `defineWebComponent(tag, componentOrDefinition, options?)`**

# **9.1 What it is**

`defineWebComponent()` is the convenience registration API.

It validates the tag, builds the class via `createWebComponentClass(...)`, registers it with `customElements.define(...)`, stores it in an internal registry, and returns the class. In a non-DOM environment it returns `null`, and if the tag is already defined it simply returns the existing registration.  

---

# **9.2 Signature**

```js
defineWebComponent(tag, componentOrDefinition, options = {})
```

---

# **9.3 Accepted `componentOrDefinition` values**

| Input                                        | Supported? | Meaning                                               |
| -------------------------------------------- | ---------- | ----------------------------------------------------- |
| `createComponent(...)` factory               | Yes        | used directly                                         |
| plain definition object with `template(ctx)` | Yes        | wrapped internally with `createComponent(...)`        |
| `null` with `options.view`                   | Yes        | Blade view mode                                       |
| anything else without `options.view`         | No         | throws `TypeError` via `createWebComponentClass(...)` |

---

# **9.4 Return Value**

| Environment                      | Return           |
| -------------------------------- | ---------------- |
| browser with `customElements`    | registered class |
| browser without `customElements` | throws           |
| no DOM / SSR import path         | `null`           |

---

# **9.5 Throws / Errors**

It throws when:

* `tag` does not contain a dash
* `customElements` is unavailable in a DOM environment
* `componentOrDefinition` is invalid and `options.view` is not being used

---

# **9.6 Examples**

### **Example 1 — Component-backed custom element**

```html
<script type="module">
  import {
    createComponent,
    defineWebComponent,
    html
  } from "/resources/assets/js/reactive/component/component.js";

  const Counter = createComponent({
    name: "Counter",
    props: {
      count: { default: 0 }
    },
    template(ctx) {
      return html`
        <button>
          Count: ${() => ctx.props.count}
        </button>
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
    shadow: true
  });
</script>

<rn-counter count="3"></rn-counter>
```

---

### **Example 2 — Definition object without prebuilding the factory**

```html
<script type="module">
  import {
    defineWebComponent,
    html
  } from "/resources/assets/js/reactive/component/component.js";

  defineWebComponent("rn-hello-card", {
    name: "HelloCard",
    template(ctx) {
      return html`
        <article>Hello ${() => ctx.props.name}</article>
      `;
    }
  }, {
    props: {
      name: { type: String, default: "World", reflect: true }
    },
    shadow: false
  });
</script>

<rn-hello-card name="Ada"></rn-hello-card>
```

---

# **10. `defineBladeComponent(tag, viewName, options?)`**

# **10.1 What it is**

`defineBladeComponent()` is a shorthand:

```js
defineWebComponent(tag, null, { ...options, view: viewName })
```

It exists purely for clarity when you are defining a view-backed custom element.

---

# **10.2 Signature**

```js
defineBladeComponent(tag, viewName, options = {})
```

---

# **10.3 Blade-mode behavior**

In Blade mode:

* the element lazily loads the Blade engine if none is supplied
* it loads the view via `ViewLoader`
* it creates a reactive data bag from the initial props
* it runs the view inside an effect
* it morphs the root children on each re-render
* it calls `compileAll(...)` after each render
* when hydrating SSR markup, the first render establishes dependencies and binds the existing DOM in place instead of morphing it away

---

# **10.4 Example**

```html
<script type="module">
  import {
    defineBladeComponent
  } from "/resources/assets/js/reactive/component/component.js";

  defineBladeComponent("rn-user-card", "components.user-card", {
    props: {
      user: "json"
    },
    shadow: true,
    schedule: "raf"
  });
</script>

<rn-user-card user='{"name":"Ada"}'></rn-user-card>
```

---

# **11. `defineWebComponents(map, commonOptions?)`**

# **11.1 What it is**

`defineWebComponents()` is the bulk-registration helper.

It loops over the keys of `map` and calls `defineWebComponent(tag, map[tag], commonOptions)` for each entry.

---

# **11.2 Signature**

```js
defineWebComponents(map, commonOptions = {})
```

---

# **11.3 Behavior**

| Behavior                       | Result                                                     |                                                     |
| ------------------------------ | ---------------------------------------------------------- | --------------------------------------------------- |
| `map` missing or not an object | returns immediately                                        |                                                     |
| valid map                      | registers every entry using the same shared options object |                                                     |
| mixed per-tag option needs     | not supported here                                         | call `defineWebComponent(...)` individually instead |

---

# **11.4 Example**

```js
import {
  createComponent,
  defineWebComponents,
  html
} from "/resources/assets/js/reactive/component/component.js";

const Hello = createComponent({
  name: "Hello",
  template(ctx) {
    return html`<p>Hello ${() => ctx.props.name}</p>`;
  }
});

const Badge = createComponent({
  name: "Badge",
  template(ctx) {
    return html`<span>${() => ctx.props.label}</span>`;
  }
});

defineWebComponents({
  "rn-hello": Hello,
  "rn-badge": Badge
}, {
  shadow: true
});
```

---

# **12. `getWebComponent(tag)`**

# **12.1 What it is**

`getWebComponent()` looks up an existing custom element class.

It first checks the browser `customElements` registry when available, then falls back to the module’s internal registry map.

---

# **12.2 Signature**

```js
getWebComponent(tag)
```

---

# **12.3 Return Value**

```js
CustomElementConstructor | null
```

---

# **12.4 Example**

```js
import {
  getWebComponent
} from "/resources/assets/js/reactive/component/component.js";

const Klass = getWebComponent("rn-counter");

if (Klass) {
  console.log("registered");
}
```

---

# **13. `hydrateWebComponents(root?, options?)`**

# **13.1 What it is**

`hydrateWebComponents()` eagerly upgrades SSR-rendered Web Component islands already present in the DOM.

Its primary purpose is deterministic upgrade timing after streamed or incrementally inserted HTML. It scans for `[data-rnr-ssr]` by default, upgrades already-defined custom elements synchronously, and can optionally wait for `customElements.whenDefined(...)` in batch-controlled chunks.  

---

# **13.2 Signature**

```js
hydrateWebComponents(root = document, options = {})
```

---

# **13.3 Parameters**

| Parameter | Type                                              | Required | Meaning                                      |
| --------- | ------------------------------------------------- | -------- | -------------------------------------------- |
| `root`    | `Document \| Element \| DocumentFragment \| null` | No       | subtree to scan                              |
| `options` | `object`                                          | No       | selector, batching, and define-wait behavior |

---

# **13.4 Options**

| Option          | Type      |            Default | Meaning                                              | Notes                                     |
| --------------- | --------- | -----------------: | ---------------------------------------------------- | ----------------------------------------- |
| `selector`      | `string`  | `"[data-rnr-ssr]"` | scan selector                                        | can target a custom subset                |
| `includeRoot`   | `boolean` |             `true` | include `root` itself if it matches                  | only meaningful when `root` is an element |
| `batchSize`     | `number`  |               `64` | upgrade chunk size                                   | chunked via microtasks                    |
| `waitForDefine` | `boolean` |            `false` | wait for undefined custom elements to become defined | changes return type                       |
| `timeoutMs`     | `number`  |                `0` | timeout for each `whenDefined(...)` wait             | only relevant when `waitForDefine: true`  |

---

# **13.5 Return Value**

| `waitForDefine` | Return type     |
| --------------- | --------------- |
| `false`         | `void`          |
| `true`          | `Promise<void>` |

When `waitForDefine` is `false`, the function schedules chunked upgrades and returns immediately.

---

# **13.6 Examples**

### **Example 1 — After streaming HTML into a container**

```js
import {
  hydrateWebComponents
} from "/resources/assets/js/reactive/component/component.js";

container.insertAdjacentHTML("beforeend", streamedChunk);
hydrateWebComponents(container);
```

---

### **Example 2 — Wait until all discovered tags are defined**

```js
import {
  hydrateWebComponents
} from "/resources/assets/js/reactive/component/component.js";

await hydrateWebComponents(document, {
  waitForDefine: true,
  timeoutMs: 2000,
  batchSize: 32
});
```

---

# **13.7 Common Mistakes**

| Symptom                               | Cause                                                                      | Fix                                                      |
| ------------------------------------- | -------------------------------------------------------------------------- | -------------------------------------------------------- |
| nothing happened                      | environment lacks `customElements.upgrade` or the selector matched nothing | call it in a compatible browser and verify your selector |
| return value was `undefined`          | `waitForDefine` defaults to `false`                                        | set `waitForDefine: true` if you need a Promise          |
| upgrades happened later than expected | you used the non-await mode and some tags were not defined yet             | either define earlier or use `waitForDefine: true`       |

---

# **14. `createWebComponentClass(tag, componentOrDefinition, options?)`**

# **14.1 What it is**

`createWebComponentClass()` is the low-level class-builder behind `defineWebComponent(...)`.

Use it when you want to:

* create the class without registering it immediately
* manually choose when/how to call `customElements.define(...)`
* inspect or wrap the class
* opt into form-associated custom elements or other class-level behavior explicitly

It returns an `HTMLElement` subclass in the browser, and returns `class {}` when no DOM is available so the module stays SSR-safe at import time. 

---

# **14.2 Signature**

```js
createWebComponentClass(tag, componentOrDefinition, options = {})
```

---

# **14.3 Return Value**

| Environment      | Return                      |
| ---------------- | --------------------------- |
| browser with DOM | `class extends HTMLElement` |
| no DOM available | `class {}`                  |

---

# **14.4 Public Class/Instance Surface**

The class and its instances expose more than the entry file suggests.

## **Static members**

| Member               | Meaning                                                                 |
| -------------------- | ----------------------------------------------------------------------- |
| `observedAttributes` | derived from the prop schema                                            |
| `formAssociated`     | set to `true` only when `options.formAssociated === true` and supported |

## **Generated instance properties**

For every declared prop key, the instance gets a real property accessor unless that key already exists on the instance.

```js
el.count = 3;
console.log(el.count);
```

## **Public instance methods**

| Method                                  | Meaning                                                             |
| --------------------------------------- | ------------------------------------------------------------------- |
| `emit(type, detail, init?)`             | dispatch a `CustomEvent` from the host                              |
| `setValidity(flags, message?, anchor?)` | forward to `ElementInternals.setValidity(...)` when form-associated |
| `setCustomValidity(message)`            | convenience validity helper                                         |

## **Standard lifecycle callbacks**

The class also implements:

* `connectedCallback()`
* `disconnectedCallback()`
* `attributeChangedCallback(...)`

and the form-associated callbacks when relevant:

* `formAssociatedCallback(...)`
* `formDisabledCallback(...)`
* `formResetCallback()`
* `formStateRestoreCallback(...)`

---

# **14.5 Rendering Modes**

## **A. Component-backed mode**

Used when:

* `componentOrDefinition` is a `createComponent(...)` factory
* or a plain definition object with `template(ctx)`

### **What happens**

1. build host root or shadow root
2. optionally mount styles
3. collect initial props
4. decide whether to hydrate existing SSR markup
5. mount the component factory
6. on prop changes, queue a microtask and call `handle.update(nextProps)`
7. dispatch lifecycle events such as `rnr:connected`, `rnr:mounted`, and `rnr:updated`

### **Important**

`options.schedule` does **not** control those prop update microtasks.
Updates are always queued via `queueMicrotask(...)` in this mode.

---

## **B. Blade-view mode**

Used when `options.view` is a non-empty string.

### **What happens**

1. lazily import/load the Blade engine and view
2. create a reactive data bag from props
3. run the view in an effect
4. morph the root children on each rerender
5. compile directives after every render
6. in hydration mode, compile the existing SSR DOM in place on the first pass instead of morphing it away

### **Events**

Blade mode can dispatch:

* `rnr:connected`
* `rnr:mounted`
* `rnr:hydrated`
* `rnr:rendered`
* `rnr:disconnected`

---

# **14.6 Slot Modes**

## **`slots: "native"`**

Default when shadow DOM is enabled.

* leaves real `<slot>` tags for Shadow DOM slotting
* does not extract light DOM nodes into manual slot buckets
* if `compileSlots: true`, the host’s light DOM slot content is compiled separately

## **`slots: "manual"`**

Default when shadow DOM is disabled.

* groups host child nodes by their `slot` attribute
* ignores empty whitespace text nodes
* removes those nodes from the host
* passes them into the component runtime as slot producers

### **Hydration nuance**

When hydrating SSR markup, manual slot extraction is skipped so existing server markup is preserved.

---

# **14.7 SSR / Hydration Decision Rules**

The class decides whether to hydrate in this order:

1. `options.hydrate === false` → never hydrate
2. `options.hydrate === "always"` → always hydrate
3. SSR payload says `hydrate: true`
4. host has `data-rnr-ssr`
5. host has `data-rnr-hydrate` or `data-rnr-hydrated`
6. root already contains meaningful children

That default `"auto"` strategy is one of the reasons the API works well for SSR islands.  

---

# **14.8 Prop Writes After Connection**

## **Before connection**

Property writes are stored in a pending bag and applied later.

## **After connection in component-backed mode**

Property writes:

1. update the internal props bag
2. optionally reflect to attributes
3. queue a microtask
4. call `handle.update(nextProps)`

## **After connection in Blade mode**

Property writes update the reactive data bag immediately and let the view effect rerender.

---

# **14.9 Styling Behavior**

If `options.style` is provided:

* in **closed shadow** mode, a literal `<style>` tag is appended into the shadow root
* otherwise `styleScope(...)` is used with:

  * `mode: "shadow"` when shadow DOM is enabled
  * `mode: "attr"` when it is not

This makes `options.style` workable even in closed shadow mode, but the implementation path differs.

---

# **14.10 Form-Associated Behavior**

When `formAssociated: true`:

* the class is marked form-associated
* `attachInternals()` is attempted
* the prop named by `formValueProp` is serialized into the form value
* `setValidity(...)` and `setCustomValidity(...)` become meaningful helpers

If you do not supply a custom serializer:

* strings stay strings
* numbers and booleans become strings
* objects/arrays are JSON-stringified when possible

---

# **14.11 Events**

## **Common host events**

| Event              | Mode                     | Meaning                                      |
| ------------------ | ------------------------ | -------------------------------------------- |
| `rnr:connected`    | all                      | host connected and setup started             |
| `rnr:mounted`      | component-backed + Blade | first live mount completed                   |
| `rnr:updated`      | component-backed         | props were pushed into the mounted component |
| `rnr:hydrated`     | Blade only               | existing SSR DOM was bound in place          |
| `rnr:rendered`     | Blade only               | morph/render cycle completed                 |
| `rnr:disconnected` | all                      | host disconnected and teardown ran           |

## **Devtools event**

When `devtools !== false`, internal devtools metadata updates can also emit a window-level event:

```js
rnr:wc:devtools
```

That is useful for tooling, but it is not required for normal application code.

---

# **14.12 Examples**

### **Example 1 — Manual class creation and registration**

```html
<script type="module">
  import {
    createComponent,
    createWebComponentClass,
    html
  } from "/resources/assets/js/reactive/component/component.js";

  const Badge = createComponent({
    name: "Badge",
    template(ctx) {
      return html`<span>${() => ctx.props.label}</span>`;
    }
  });

  const BadgeElement = createWebComponentClass("rn-badge", Badge, {
    props: {
      label: {
        type: String,
        default: "New",
        reflect: true
      }
    },
    shadow: true
  });

  customElements.define("rn-badge", BadgeElement);
</script>

<rn-badge label="Beta"></rn-badge>
```

---

### **Example 2 — Form-associated custom element**

```html
<script type="module">
  import {
    createComponent,
    createWebComponentClass,
    html
  } from "/resources/assets/js/reactive/component/component.js";

  const ValueBox = createComponent({
    name: "ValueBox",
    template(ctx) {
      return html`
        <div>Current value: ${() => ctx.props.value}</div>
      `;
    }
  });

  const ValueBoxElement = createWebComponentClass("rn-value-box", ValueBox, {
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

  customElements.define("rn-value-box", ValueBoxElement);
</script>

<form id="demo-form">
  <rn-value-box id="box" value="hello"></rn-value-box>
</form>

<script>
  const box = document.getElementById("box");
  box.value = "updated";
</script>
```

### **What this demonstrates**

* generated `value` property
* attribute reflection
* form-associated value syncing

---

### **Example 3 — Blade-backed class with SSR auto-hydration**

```html
<script type="module">
  import {
    defineWebComponent
  } from "/resources/assets/js/reactive/component/component.js";

  defineWebComponent("rn-dashboard-card", null, {
    view: "dashboard.card",
    props: {
      user: "json"
    },
    hydrate: "auto",
    shadow: true,
    schedule: "raf"
  });
</script>

<rn-dashboard-card data-rnr-ssr user='{"name":"Ada"}'>
  <article><h2>Ada</h2></article>
  <script type="application/json" data-rnr-props>{"props":{"user":{"name":"Ada"}},"state":{"loaded":true}}</script>
</rn-dashboard-card>
```

---

# **14.13 Gotchas**

| Symptom                                                           | Cause                                                                                                     | Fix                                                                                            |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `ctx.$host` was missing inside a component-backed custom element  | the component-backed path does not expose host helpers on component `ctx` as a documented public contract | pass what you need via props or use Blade mode if you need `$host`/`$emit` in the view context |
| prop updates happened in microtasks even with `schedule: "raf"`   | component-backed updates are microtask-queued                                                             | `schedule` mainly affects Blade morphing and suspense rendering                                |
| manual slots disappeared before mount                             | `slots: "manual"` removes host children and converts them into slot producers                             | use `slots: "native"` with shadow DOM if you need browser-native slotting                      |
| `options.view` seemed to ignore the component definition argument | that is intentional                                                                                       | use `defineBladeComponent(...)` or remember that `view` switches the element into Blade mode   |
| styles in closed shadow mode did not use `styleScope(...)`        | closed shadow falls back to appending a raw `<style>` element                                             | this is expected                                                                               |

---

# **15. `defineSuspenseElement(tag?, options?)`**

# **15.1 What it is**

`defineSuspenseElement()` defines a built-in async boundary custom element, defaulting to:

```html
<rn-suspense>
```

It can render:

* a Blade view via `view="..."`
* a dynamically imported module via `module="..."`
* a streamed `AsyncIterable` result
* fallback content while work is pending

It observes `view`, `module`, `export`, `props`, `schedule`, and `mode`, reads props from either the `props` attribute or SSR payload script/template, and dispatches `rnr:suspense:pending` and `rnr:suspense:resolved` around each render cycle.  

---

# **15.2 Signature**

```js
defineSuspenseElement(tag = "rn-suspense", options = {})
```

---

# **15.3 Options**

| Option            | Type                                                                 |       Default | Meaning                          | Notes                                                         |
| ----------------- | -------------------------------------------------------------------- | ------------: | -------------------------------- | ------------------------------------------------------------- |
| `shadow`          | `boolean \| { mode?: "open" \| "closed", delegatesFocus?: boolean }` |       `false` | host shadow strategy             | unlike general web components, suspense defaults to no shadow |
| `schedule`        | `"microtask" \| "raf" \| "idle"`                                     | `"microtask"` | morph scheduling mode            | can be overridden per-element with the `schedule` attribute   |
| `consumeSSRProps` | `boolean`                                                            |        `true` | remove SSR payload after reading | same payload convention as normal web components              |
| `devtools`        | `boolean`                                                            |        `true` | enable devtools tracking         | same internal devtools system                                 |
| `engine`          | object                                                               |   `undefined` | Blade engine instance            | used when `view="..."`                                        |
| `engineConfig`    | object                                                               |          `{}` | lazy Blade engine config         | used when no engine instance is supplied                      |

---

# **15.4 Observed Attributes**

| Attribute  | Meaning                                                               |
| ---------- | --------------------------------------------------------------------- |
| `view`     | Blade view name to execute                                            |
| `module`   | ESM module path to import dynamically                                 |
| `export`   | named export to use from the imported module; defaults to `"default"` |
| `props`    | JSON props payload                                                    |
| `schedule` | per-element scheduling mode                                           |
| `mode`     | render mode: `"morph"` or `"append"`                                  |

---

# **15.5 Rendering Behavior**

## **Fallback selection**

The element looks for:

* `template[data-fallback]`
* `template[slot="fallback"]`

and if neither exists, it snapshots the current DOM as fallback content.

## **Renderer resolution**

* `view="..."` → load Blade engine + view, then execute it
* `module="..."` → dynamic `import(...)`, then use:

  * named export from `export="..."`
  * or `default`
  * or `render`

## **Output modes**

* `mode="morph"` → morph the root children in place
* `mode="append"` → append incoming chunks progressively

## **Streaming**

If the renderer returns an `AsyncIterable`, suspense consumes it chunk by chunk and recompiles directives after each chunk.

---

# **15.6 Events**

| Event                   | Detail             | Meaning                    |
| ----------------------- | ------------------ | -------------------------- |
| `rnr:suspense:pending`  | `{ view, module }` | async work started         |
| `rnr:suspense:resolved` | `{ ms }`           | final resolution completed |

> **Warning**
>
> There is no dedicated public `rnr:suspense:error` event in the current implementation.
>
> Errors from view/module loading can reject the async render task instead of being surfaced as a normalized element event.

---

# **15.7 Examples**

### **Example 1 — Fallback + module render**

```html
<script type="module">
  import {
    defineSuspenseElement
  } from "/resources/assets/js/reactive/component/component.js";

  defineSuspenseElement();
</script>

<rn-suspense module="/assets/renderUserCard.js" props='{"name":"Ada"}'>
  <template data-fallback>
    <div>Loading user card…</div>
  </template>
</rn-suspense>
```

Where `/assets/renderUserCard.js` might export:

```js
export default async function ({ props }) {
  await new Promise((r) => setTimeout(r, 300));
  return `<article><h2>${props.name}</h2></article>`;
}
```

---

### **Example 2 — Streaming async iterable in append mode**

```html
<script type="module">
  import {
    defineSuspenseElement
  } from "/resources/assets/js/reactive/component/component.js";

  defineSuspenseElement();
</script>

<rn-suspense
  module="/assets/streamFeed.js"
  mode="append"
  props='{"count":3}'
>
  <template data-fallback>
    <p>Preparing feed…</p>
  </template>
</rn-suspense>
```

Where `/assets/streamFeed.js` might export:

```js
export async function* defaultExport({ props }) {
  for (let i = 0; i < props.count; i++) {
    await new Promise((r) => setTimeout(r, 150));
    yield `<p>Chunk ${i + 1}</p>`;
  }
}
```

And the element could target it with:

```html
<rn-suspense module="/assets/streamFeed.js" export="defaultExport"></rn-suspense>
```

---

### **Example 3 — Blade view suspense**

```html
<script type="module">
  import {
    defineSuspenseElement
  } from "/resources/assets/js/reactive/component/component.js";

  defineSuspenseElement("rn-view-suspense", {
    schedule: "raf"
  });
</script>

<rn-view-suspense
  view="widgets.profile"
  props='{"name":"Ada"}'
>
  <template data-fallback>
    <div>Loading profile…</div>
  </template>
</rn-view-suspense>
```

---

# **16. Legacy Compatibility: `slot(Comp, props?, slots?)`**

# **16.1 What it is**

`slot(...)` is the old compatibility helper preserved in `component/component.js`.

It creates a placeholder host node, schedules a legacy compatibility mount on the **next microtask**, and returns the host immediately. It uses the exported compatibility `mount(...)` path internally, so `Comp` must be a legacy factory created by `component(...)`, not a modern `createComponent(...)` factory. On failure it only logs to `console.error(...)`; it does not throw. 

---

# **16.2 Signature**

```js
slot(Comp, props = {}, slots = {})
```

---

# **16.3 Parameters**

| Parameter | Type                            | Required | Meaning                                       |
| --------- | ------------------------------- | -------- | --------------------------------------------- |
| `Comp`    | legacy `component(...)` factory | Yes      | component to mount                            |
| `props`   | `object`                        | No       | initial props                                 |
| `slots`   | `object`                        | No       | slot map passed to compatibility `mount(...)` |

---

# **16.4 Return Value**

| Environment             | Return                                                 |
| ----------------------- | ------------------------------------------------------ |
| browser with `document` | a real `<div>` host element                            |
| no `document` available | a stub object with `{ nodeType: 1, appendChild() {} }` |

That means the JSDoc says `HTMLElement`, but the SSR/no-DOM path actually returns a plain stub object.

---

# **16.5 Exact Behavior**

1. create a host placeholder
2. schedule `mount(Comp, host, { props, slots })` in a resolved Promise microtask
3. swallow mount failures and log them
4. return the host immediately

### **Implications**

* the returned host is initially empty
* the child component is not mounted synchronously
* there is no returned disposer
* because it uses compatibility `mount(...)`, string output from the legacy component is treated as HTML there

---

# **16.6 Example**

```html
<div id="app"></div>

<script type="module">
  import {
    component,
    html,
    slot
  } from "/resources/assets/js/reactive/component/component.js";

  const UserChip = component("UserChip", (props) => {
    return html`
      <span class="chip">${props.name}</span>
    `;
  });

  const host = slot(UserChip, {
    name: "Ada"
  });

  document.getElementById("app").appendChild(host);
</script>
```

---

# **16.7 When to Use It vs Not Use It**

## **Use it when**

* you are preserving old `slot(...)`-based composition code
* you need a placeholder host right away and can tolerate microtask mounting

## **Do not use it when**

* you are writing new code
* you want a disposer/instance handle
* you are working with modern `createComponent(...)` factories
* you need synchronous mount semantics

> **Tip**
>
> In new code, prefer:
>
> * `html\`...``
> * `h(...)`
> * direct component composition
> * or explicit mount handles

---

# **17. Common Mistakes Across This Chapter**

| Symptom                                                              | Cause                                                                                             | Fix                                                                                    |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `renderToString(createComponent(...))` produced garbage text         | modern factories are not a supported SSR input for this API                                       | pass a string-producing view or a legacy `component(...)` factory that returns strings |
| `renderWebComponentToString()` did not render the component for me   | it only wraps already-rendered HTML                                                               | render the inner HTML yourself first                                                   |
| `defineWebComponent()` returned `null` during SSR import             | no DOM was available                                                                              | define/register custom elements only in the browser                                    |
| custom element props did not hydrate from SSR                        | no `data-rnr-ssr` marker or meaningful SSR children were present, and hydrate mode was not forced | add SSR marker/payload or set `hydrate: "always"` only when appropriate                |
| `schedule: "raf"` had no effect on component-backed prop updates     | those updates are microtask-queued                                                                | reserve `schedule` for Blade mode or suspense morphing expectations                    |
| manual slots consumed my host children                               | that is the contract of `slots: "manual"`                                                         | use shadow + native slots if you want real slotting                                    |
| `slot(createComponent(...))` failed                                  | `slot(...)` expects a legacy `component(...)` factory                                             | wrap legacy factories with `component(...)`, or use modern composition instead         |
| expected a Promise from `hydrateWebComponents()` and got `undefined` | `waitForDefine` was left `false`                                                                  | pass `{ waitForDefine: true }`                                                         |

---

# **18. Summary**

This chapter covers the part of `component/component.js` where RawNode Reactive becomes:

* **server-aware**
* **custom-element-aware**
* **legacy-aware**

The key truths are:

### **`renderToString()` is synchronous and string-oriented**

It is best for string-producing SSR, not DOM serialization.

### **`renderWebComponentToString()` is an island wrapper**

It wraps already-rendered HTML and embeds the props/state payload needed for client-side upgrade and hydration.

### **`defineWebComponent()` and `createWebComponentClass()` are the real browser runtime**

They build custom elements that can mount fresh, hydrate SSR markup, reflect props, support shadow DOM, and even act as form-associated elements.

### **`defineBladeComponent()` is just a clearer name for view-backed custom elements**

It is a convenience alias with no extra runtime of its own.

### **`hydrateWebComponents()` is the deterministic SSR-upgrade helper**

It is especially useful for streamed or incrementally inserted island markup.

### **`defineSuspenseElement()` is a real async boundary**

It supports Blade views, dynamic modules, progressive async-iterable chunking, fallback rendering, and directive rebinding after each chunk.

### **`slot(...)` is intentionally old**

It is still there for compatibility, but it belongs to the legacy side of the API, not the future-facing side.

The cleanest modern architecture for this part of the module is:

```text
server string rendering
  -> renderWebComponentToString(...)
  -> streamed or inserted HTML
  -> hydrateWebComponents(...)
  -> defineWebComponent(...) / createWebComponentClass(...)
```

And when you are not building SSR islands, the simpler path is still:

```text
defineWebComponent(...)
  -> browser custom element
  -> props / shadow / hydration / events
```

This is the chapter where RawNode Reactive’s component layer stops being “just components” and becomes a full bridge between SSR, islands, browser-native custom elements, and legacy compatibility.

---

Reply: “Begin Chapter 6” to continue.

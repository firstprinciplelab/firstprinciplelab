# **RawNode Reactive — `resources/assets/js/reactive/libs/html.js` Documentation**

## **CHAPTER 19 — Type Contracts & Public API Cheat Sheet**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter is a compact, developer-facing reference for the **actual callable shapes** exposed by `html.js`.

It gives you:

* TypeScript-style signatures inferred from the implementation
* public export summaries
* accepted value shapes
* option object contracts
* return value contracts
* internal-but-observable node metadata

> Note
> `html.js` itself is plain JavaScript. The types below are **documentation types**, not exported TypeScript declarations.

---

# **2. Public Export Map**

`html.js` exports exactly these public APIs:

```js
export function html(ctxOrStrings, ...restValues) { ... }

export function htmlUnsafe(str) { ... }

export function h(tag, props = {}, ...children) { ... }

export function renderInto(target, view, opts = {}) { ... }

export function hydrate(target, view, opts = {}) { ... }
```

It also publishes an optional browser global:

```js
globalThis.RawNodeReactiveHTML = {
  html,
  h,
  renderInto,
  hydrate,
  htmlUnsafe
};
```

---

# **3. Shared Documentation Types**

These types are used throughout the API reference.

## **3.1 DOM return type**

```ts
type HtmlReturn = Node | DocumentFragment;
```

`html()` may return:

* the single child node if the template has exactly one top-level child
* the full `DocumentFragment` if the template has multiple top-level children

---

## **3.2 Template context**

```ts
type HtmlContext = Record<string, any> & {
  router?: any;
};
```

`ctx` is passed into directive compilation and directive mounting.

If `ctx.router` exists when using `html(ctx)`, it is forwarded into the build pipeline as the router capability.

---

## **3.3 Raw HTML marker**

```ts
type HtmlUnsafeValue = {
  __html: string;
};
```

This is the shape returned by:

```js
htmlUnsafe(str);
```

Any hole value with `value.__html != null` is treated as raw HTML.

> Warning
> This is intentionally unsafe. It is not sanitized.

---

## **3.4 Dynamic hole value**

```ts
type HtmlHoleValue =
  | null
  | undefined
  | string
  | number
  | boolean
  | bigint
  | symbol
  | Node
  | DocumentFragment
  | HtmlUnsafeValue
  | (() => any);
```

Runtime behavior:

| Value kind                  | Behavior                                    |
| --------------------------- | ------------------------------------------- |
| `null` / `undefined`        | Empty text                                  |
| primitive                   | Escaped text                                |
| `Node` / `DocumentFragment` | Inserted directly                           |
| `{ __html }`                | Parsed as raw HTML and inserted             |
| `function`                  | Bound with `effect()` and re-run reactively |

---

## **3.5 Disposer function**

```ts
type Disposer = () => void;
```

Disposers are used to stop effects created by reactive holes.

---

## **3.6 Returned root with internal disposer**

```ts
type HtmlRoot = HtmlReturn & {
  __rnr_dispose?: () => void;
};
```

`html()` attaches `__rnr_dispose` to its returned root node or fragment.

`renderInto()` uses this hook if present.

---

# **4. `html` Type Contract**

## **4.1 Overload signatures**

```ts
function html(
  strings: TemplateStringsArray,
  ...values: HtmlHoleValue[]
): HtmlRoot;
```

```ts
function html(
  ctx: HtmlContext
): (
  strings: TemplateStringsArray,
  ...values: HtmlHoleValue[]
) => HtmlRoot;
```

## **4.2 Usage forms**

### Direct tag form

```js
const view = html`
  <h1>Hello</h1>
`;
```

### Contextual tag form

```js
const ctx = {
  count,
  inc,
  router
};

const view = html(ctx)`
  <button r-on:click=${ctx.inc}>
    Count: ${ctx.count}
  </button>
`;
```

---

## **4.3 Parameter table**

| Parameter    | Type                   | Required | Meaning                                          |
| ------------ | ---------------------- | :------: | ------------------------------------------------ |
| `strings`    | `TemplateStringsArray` |     ✅    | Static template literal parts                    |
| `...values`  | `any[]`                |     ❌    | Dynamic interpolation values                     |
| `ctx`        | `object`               |     ❌    | Context passed to directive mounting/compilation |
| `ctx.router` | `any`                  |     ❌    | Router capability forwarded into directive paths |

---

## **4.4 Return value**

```ts
HtmlRoot
```

The returned value is:

* a DOM `Node`, when the template produces exactly one root node
* otherwise, a `DocumentFragment`

It also receives:

```js
node.__rnr_dispose = function () { ... };
```

This disposer stops live effects created for function-valued holes.

---

## **4.5 Supported interpolation examples**

### Text

```js
html`<p>${"Hello"}</p>`;
```

Renders safe text.

---

### Signal / function

```js
html`<p>${count}</p>`;
```

If `count` is a callable signal, it becomes reactive.

Equivalent explicit form:

```js
html`<p>${() => count()}</p>`;
```

---

### DOM Node

```js
const badge = document.createElement("strong");
badge.textContent = "New";

html`<p>${badge}</p>`;
```

The node is inserted directly.

---

### Raw HTML marker

```js
html`<div>${htmlUnsafe("<strong>Trusted</strong>")}</div>`;
```

The string is parsed as HTML.

---

### Directive attribute hole

```js
html`
  <button r-on:click=${() => console.log("clicked")}>
    Click
  </button>
`;
```

The handler is passed directly to the directive system.

---

# **5. `htmlUnsafe` Type Contract**

## **5.1 Signature**

```ts
function htmlUnsafe(str: any): HtmlUnsafeValue;
```

## **5.2 Runtime behavior**

```js
htmlUnsafe(null);      // { __html: "" }
htmlUnsafe(undefined); // { __html: "" }
htmlUnsafe(123);       // { __html: "123" }
```

All inputs are normalized with:

```js
String(str == null ? "" : str)
```

## **5.3 Parameter table**

| Parameter | Type  | Required | Default behavior                                                 |
| --------- | ----- | :------: | ---------------------------------------------------------------- |
| `str`     | `any` |     ❌    | `null` / `undefined` become `""`; everything else is stringified |

## **5.4 Return value**

```ts
{
  __html: string;
}
```

## **5.5 Example**

```js
const view = html`
  <article>
    ${htmlUnsafe("<h2>Trusted heading</h2>")}
  </article>
`;
```

> Warning
> `htmlUnsafe()` does not sanitize. Treat it like `innerHTML`.

---

# **6. `h` Type Contract**

## **6.1 Signature**

```ts
function h(
  tag: string,
  props?: HProps,
  ...children: HChild[]
): HTMLElement;
```

Actual runtime creates:

```js
document.createElement(tag)
```

So the returned node is an HTML element created in the normal HTML namespace.

---

## **6.2 `HProps` documentation type**

```ts
type HProps = Record<string, any> & {
  on?: Record<string, EventListenerLike>;
  bind?: any;
};
```

More precisely, `h()` recognizes several special prop forms:

```ts
type HProps = {
  [key: string]: any;

  on?: Record<string, EventListenerLike>;

  /**
   * "on:eventName"
   * Example: { "on:click": handler }
   */
  [eventShortcut: `on:${string}`]: EventListenerLike;

  /**
   * "bind"
   * Equivalent target: textContent
   */
  bind?: any;

  /**
   * "bind:key"
   * Example: { "bind:value": signal }
   */
  [bindShortcut: `bind:${string}`]: any;
};
```

```ts
type EventListenerLike = (event: Event) => void;
```

---

## **6.3 `HChild` documentation type**

```ts
type HChild =
  | null
  | undefined
  | string
  | number
  | boolean
  | Node
  | DocumentFragment
  | (() => any);
```

Runtime behavior:

| Child kind                  | Behavior                                           |
| --------------------------- | -------------------------------------------------- |
| `null` / `undefined`        | skipped                                            |
| `Node` / `DocumentFragment` | appended directly                                  |
| `function`                  | creates a text node and updates it with `effect()` |
| primitive                   | appended as escaped text                           |

---

## **6.4 Prop behavior table**

| Prop shape              | Behavior                                                         |
| ----------------------- | ---------------------------------------------------------------- |
| `{ on: { click: fn } }` | Creates `r-on:click` placeholder and stores `fn` in `el.__h_ctx` |
| `{ "on:click": fn }`    | Same as above for one event                                      |
| `{ bind: value }`       | Creates `r-bind:textContent` placeholder                         |
| `{ "bind:value": sig }` | Creates `r-bind:value` placeholder                               |
| `{ disabled: true }`    | Sets boolean attribute `disabled=""`                             |
| `{ disabled: false }`   | Does not set the attribute                                       |
| `{ id: "x" }`           | Sets `id="x"`                                                    |
| `{ value: null }`       | Does not set the attribute                                       |

---

## **6.5 Examples**

### Event shortcut

```js
const button = h(
  "button",
  { "on:click": () => console.log("clicked") },
  "Click"
);
```

---

### Multi-event object

```js
const input = h("input", {
  on: {
    input(event) {
      console.log(event.target.value);
    },
    focus() {
      console.log("focused");
    },
  },
});
```

---

### Reactive child

```js
const label = h(
  "span",
  {},
  () => `Count: ${count()}`
);
```

---

### Binding shortcut

```js
const input = h("input", {
  "bind:value": name,
});
```

---

# **7. `renderInto` Type Contract**

## **7.1 Signature**

```ts
function renderInto(
  target: Node,
  view: Node,
  opts?: RenderIntoOptions
): RenderHandle;
```

## **7.2 Options type**

```ts
type RenderIntoOptions = {
  append?: boolean;
};
```

## **7.3 Options table**

| Option   | Type      | Default | Meaning                                                              |
| -------- | --------- | ------: | -------------------------------------------------------------------- |
| `append` | `boolean` | `false` | If `true`, preserve existing target children before appending `view` |

## **7.4 Return type**

```ts
type RenderHandle = {
  dispose(): void;
};
```

## **7.5 Runtime behavior**

```js
if (!target) throw new Error("renderInto: target is required");
```

Then:

* if `opts.append !== true`, remove every existing child from `target`
* append `view`
* if `view.__rnr_dispose` exists, register it
* return an object with `dispose()`

## **7.6 Example**

```js
const view = html`
  <h1>Hello</h1>
`;

const mount = renderInto(document.getElementById("app"), view);

// later:
mount.dispose();
```

---

# **8. `hydrate` Type Contract**

## **8.1 Signature**

```ts
function hydrate(
  target: Node,
  view?: Node | null,
  opts?: HydrateOptions
): HydrateHandle;
```

## **8.2 Options type**

```ts
type HydrateOptions = {
  ctx?: Record<string, any>;
  router?: any;
  append?: boolean;
};
```

## **8.3 Options table**

| Option   | Type      | Default | Meaning                                        |
| -------- | --------- | ------: | ---------------------------------------------- |
| `ctx`    | `object`  |    `{}` | Context used by directive/binder compilers     |
| `router` | `any`     |  `null` | Router capability forwarded into compile paths |
| `append` | `boolean` | `false` | Used only if `view` is provided                |

## **8.4 Return type**

```ts
type HydrateHandle = {
  dispose(): void;
};
```

## **8.5 Runtime behavior**

```js
if (!target) throw new Error("hydrate: target is required");
```

Then:

* if `view` exists, call `renderInto(target, view, { append })`
* defer compile passes over `target`:

  * `compileAll(target, ctx, router)`
  * `compileRegistry(target, ctx, router)`
  * `compileOnBind(target, ctx)`
* return `{ dispose() }`

## **8.6 Example: SSR-style bind-in-place**

```html
<div id="app">
  <button r-on:click="inc">+</button>
  <span r-bind:textContent="count"></span>
</div>
```

```js
import { signal } from "./reactivity.js";
import { hydrate } from "./html.js";

const count = signal(0);

hydrate(document.getElementById("app"), null, {
  ctx: {
    count,
    inc() {
      count.set((n) => n + 1);
    },
  },
});
```

---

# **9. Internal Observable Metadata**

These fields are not formal public APIs, but they are useful for debugging and are written by the module.

## **9.1 `__rnr_dispose`**

```ts
type RnrDisposableNode = Node & {
  __rnr_dispose?: () => void;
};
```

Written by:

* `html()` / internal `build()`

Used by:

* `renderInto()`

Purpose:

* stop live effects created by reactive holes

---

## **9.2 `__h_ctx`**

```ts
type HContextElement = HTMLElement & {
  __h_ctx?: Record<string, any>;
};
```

Written by:

* `h()`

Purpose:

* stores placeholder values for generated `r-on:*` and `r-bind:*` attributes

Example internal shape:

```js
{
  __h_on_click: function onClick() {},
  __h_bind_value: nameSignal
}
```

---

## **9.3 `__h_disposers`**

```ts
type HDisposableElement = HTMLElement & {
  __h_disposers?: Array<() => void>;
};
```

Written by:

* `h()`, when a child is a function

Purpose:

* stores stop functions returned by `effect()` for reactive text children

> Warning
> The module stores these disposers, but `renderInto().dispose()` only knows about `__rnr_dispose`. If you rely heavily on `h()` with function children, make sure your app has a cleanup strategy.

---

# **10. Complete Pseudo-Declaration File**

This is a consolidated `.d.ts`-style reference you can adapt for editor tooling.

```ts
export type HtmlUnsafeValue = {
  __html: string;
};

export type HtmlContext = Record<string, any> & {
  router?: any;
};

export type HtmlHoleValue =
  | null
  | undefined
  | string
  | number
  | boolean
  | bigint
  | symbol
  | Node
  | DocumentFragment
  | HtmlUnsafeValue
  | (() => any);

export type HtmlRoot = (Node | DocumentFragment) & {
  __rnr_dispose?: () => void;
};

export declare function html(
  strings: TemplateStringsArray,
  ...values: HtmlHoleValue[]
): HtmlRoot;

export declare function html(
  ctx: HtmlContext
): (
  strings: TemplateStringsArray,
  ...values: HtmlHoleValue[]
) => HtmlRoot;

export declare function htmlUnsafe(str: any): HtmlUnsafeValue;

export type EventListenerLike = (event: Event) => void;

export type HProps = Record<string, any> & {
  on?: Record<string, EventListenerLike>;
  bind?: any;
};

export type HChild =
  | null
  | undefined
  | string
  | number
  | boolean
  | Node
  | DocumentFragment
  | (() => any);

export declare function h(
  tag: string,
  props?: HProps,
  ...children: HChild[]
): HTMLElement;

export type RenderIntoOptions = {
  append?: boolean;
};

export type RenderHandle = {
  dispose(): void;
};

export declare function renderInto(
  target: Node,
  view: Node,
  opts?: RenderIntoOptions
): RenderHandle;

export type HydrateOptions = {
  ctx?: Record<string, any>;
  router?: any;
  append?: boolean;
};

export type HydrateHandle = {
  dispose(): void;
};

export declare function hydrate(
  target: Node,
  view?: Node | null,
  opts?: HydrateOptions
): HydrateHandle;
```

---

# **11. Summary**

This chapter distilled `html.js` into practical type contracts:

* `html()` is an overloaded template tag / tag factory
* `htmlUnsafe()` returns `{ __html }`
* `h()` is an HTML element factory with event/bind shortcuts
* `renderInto()` mounts and returns a disposal handle
* `hydrate()` compiles existing DOM in place
* internal metadata (`__rnr_dispose`, `__h_ctx`, `__h_disposers`) is useful but should be treated carefully

Use these contracts as your API quick reference when building templates, creating wrappers, or adding editor typings.

---

Reply: **“Begin Chapter 20”** to continue.

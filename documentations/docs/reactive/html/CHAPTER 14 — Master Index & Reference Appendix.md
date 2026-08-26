# **RawNode Reactive — `resources/assets/js/reactive/libs/html.js` Documentation**

## **CHAPTER 14 — Master Index & Reference Appendix**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **14.1 Purpose of This Chapter**

This chapter is designed for **fast lookup** and **documentation search**.

It provides:

* A **complete index** of `html.js` public exports
* A **cross-reference map** to the chapters where each feature is explained in depth
* A **reference appendix** for:

  * emitted instrumentation events
  * disposal lifecycle surfaces
  * “what is safe vs unsafe”
  * SSR constraints (based on actual runtime assumptions)

> Note
> This chapter intentionally focuses on **navigation and accuracy**, not long explanations.

---

# **14.2 Top-Level Exports Index**

These are the **only public exports** from `html.js` (plus the optional global bridge).

| Export                           | Type                         | Purpose                                                                           | Stable?     |
| -------------------------------- | ---------------------------- | --------------------------------------------------------------------------------- | ----------- |
| `html`                           | Function (tag + tag factory) | Template tag for cached HTML templates with reactive holes                        | ✅ Confirmed |
| `htmlUnsafe`                     | Function                     | Explicit raw HTML injection wrapper (`{ __html: string }`)                        | ✅ Confirmed |
| `h`                              | Function                     | Minimal element factory with reactive children + binder/event shortcuts           | ✅ Confirmed |
| `renderInto`                     | Function                     | Mount a rendered view into a target node, optionally clearing first               | ✅ Confirmed |
| `hydrate`                        | Function                     | Bind directives/binders in-place (SSR hydration) and optionally mount a view      | ✅ Confirmed |
| `globalThis.RawNodeReactiveHTML` | Global object (optional)     | Convenience global bridge exposing `{ html, h, renderInto, hydrate, htmlUnsafe }` | ✅ Confirmed |

**Where things are fully explained (cross-reference):**

| Topic                                                      | Primary Reference    |
| ---------------------------------------------------------- | -------------------- |
| Template tag overloads (`html\`...``vs`html(ctx)`...``)    | Chapter 5            |
| Hole binding model (text, Node, function/signal, raw HTML) | Chapter 3, Chapter 5 |
| Attribute-hole directive mounting (`r-on:*=${...}` etc.)   | Chapter 3, Chapter 5 |
| `h()` props mapping (`on`, `on:*`, `bind`, `bind:*`)       | Chapter 5, Chapter 7 |
| Disposal lifecycle (`__rnr_dispose`, disposer cascades)    | Chapter 5, Chapter 9 |
| Security/XSS hard rules (`htmlUnsafe`)                     | Chapter 10           |
| Compatibility/SSR constraints                              | Chapter 11           |

---

# **14.3 Template Tag Index**

## **14.3.1 `html`**

**Forms:**

1. **Direct tag usage**

```js
const node = html`<div>Hello</div>`;
```

2. **Contextful tag factory**

```js
const ctx = { /* bindings, router, etc. */ };
const view = html(ctx)`<div>Hello</div>`;
```

**Observed behaviors (what the code guarantees):**

| Capability                    | Behavior                                                                            |
| ----------------------------- | ----------------------------------------------------------------------------------- |
| Template caching              | Static markup skeleton cached per `TemplateStringsArray` via `WeakMap`              |
| Hole markers                  | Non-attribute holes use paired comment markers `<!--rnr:s i-->...<!--rnr:e i-->`    |
| Safe-by-default interpolation | Primitive values become **Text nodes** with escaping                                |
| Reactive interpolation        | If a hole value is a **function**, it is bound via `effect()` and updates in-place  |
| Node interpolation            | If a hole value is a DOM Node (has `nodeType`), it is inserted directly             |
| Raw HTML interpolation        | Only if a hole value is `htmlUnsafe(...)` (`{ __html: ... }`)                       |
| Directive interop             | `r-*` attribute-value holes (like `r-on:click=${...}`) are mounted programmatically |

**Cross-reference:**

* Full `html()` API and edge cases → Chapter 5
* Internal mental model & pipeline diagram → Chapter 3
* Performance characteristics (batching holes) → Chapter 8

---

## **14.3.2 `htmlUnsafe(str)`**

**Purpose:** explicitly opt into raw HTML injection.

```js
import { htmlUnsafe, html } from "./html.js";

const unsafe = htmlUnsafe("<b>Raw HTML</b>");
const view = html`<div>${unsafe}</div>`;
```

**Guarantee:** raw HTML is injected by setting `innerHTML` on a temporary `<div>`, then moved into a `DocumentFragment`.

> Warning
> `htmlUnsafe()` does **no sanitization**. If you pass untrusted strings, you can create XSS.
> See Chapter 10 for the safety model.

---

# **14.4 Element Factory Index**

## **14.4.1 `h(tag, props?, ...children)`**

**What it does:**

* Creates a real DOM element via `document.createElement(tag)`
* Applies props:

  * attributes (default)
  * binder shortcuts (`bind`, `bind:*`)
  * event shortcuts (`on`, `on:*`) → expressed internally as `r-on:*` attributes + a private context
* Appends children:

  * Nodes inserted directly
  * Primitives become escaped text
  * Functions become reactive text bindings via `effect()`

**Props mapping index:**

| Props key            | Meaning                  | What `h()` generates                                              |
| -------------------- | ------------------------ | ----------------------------------------------------------------- |
| `on:click`           | single handler           | `r-on:click="__h_on_click"` + `el.__h_ctx.__h_on_click = handler` |
| `on:keydown`         | single handler           | same pattern for any event                                        |
| `on:...`             | any event                | same pattern                                                      |
| `on: { click, ... }` | multi-handler map        | multiple `r-on:*` attributes + values in `__h_ctx`                |
| `bind`               | bind textContent         | `r-bind:textContent="__h_bind_textContent"`                       |
| `bind:value`         | bind a property/attr key | `r-bind:value="__h_bind_value"`                                   |
| `bind:class`         | bind class               | `r-bind:class="__h_bind_class"`                                   |
| `disabled: true`     | boolean attribute        | `disabled=""`                                                     |
| `id: "x"`            | normal attribute         | `id="x"`                                                          |

**Child mapping index:**

| Child kind | Behavior                                                             |
| ---------- | -------------------------------------------------------------------- |
| `Node`     | appended as-is                                                       |
| `function` | bound reactively to a Text node (`t.textContent = escapeText(fn())`) |
| primitive  | appended as escaped Text node                                        |

**Cross-reference:**

* Full `h()` API and realistic patterns → Chapter 7
* Disposal and lifecycle gotchas → Chapter 9

---

# **14.5 Mounting & Hydration Index**

## **14.5.1 `renderInto(target, view, opts?)`**

**Options observed:**

| Option   | Type    | Default | Meaning                                      |
| -------- | ------- | ------: | -------------------------------------------- |
| `append` | boolean | `false` | If not `true`, clears target before mounting |

**Return shape:**

| Property    | Type     | Meaning                                                                  |
| ----------- | -------- | ------------------------------------------------------------------------ |
| `dispose()` | Function | Calls any tracked disposers (currently: `view.__rnr_dispose` if present) |

**Key behaviors:**

* Throws if `target` is falsy
* Clears existing children unless `opts.append === true`
* Appends the view node
* If `view.__rnr_dispose` exists, it is registered for cleanup

---

## **14.5.2 `hydrate(target, view?, opts?)`**

**Options observed:**

| Option   | Type    | Default | Meaning                                                |
| -------- | ------- | ------: | ------------------------------------------------------ |
| `ctx`    | object  |    `{}` | Context passed into compile steps                      |
| `router` | any     |  `null` | Router forwarded to compile steps that accept it       |
| `append` | boolean | `false` | Passed through to `renderInto()` if `view` is provided |

**Return shape:**

| Property    | Type     | Meaning                                                     |
| ----------- | -------- | ----------------------------------------------------------- |
| `dispose()` | Function | Disposes mounted view (if one was mounted via `renderInto`) |

**Key behaviors:**

* Throws if `target` is falsy
* If `view` is provided: mounts it via `renderInto(target, view, { append })`
* Always compiles/binds **in place** on `target` using a deferred batch (`deferEffects(...)`)

---

# **14.6 Disposal & Lifecycle Surfaces Index**

This module intentionally exposes disposal via **conventional properties** on returned nodes.

## **14.6.1 `node.__rnr_dispose()`**

**Where it comes from:**

* `build()` attaches `__rnr_dispose` to the returned root node/fragment.

**What it does:**

* Calls all disposer functions collected while binding reactive holes.

**Important nuance:**

* If `html\`...``returns a **DocumentFragment**, the code attempts to attach`__rnr_dispose` to it (works; fragments are objects).
* If it returns a single element, it attaches to that element.

## **14.6.2 `h()` disposal surface**

`h()` stores child-reactive disposers in:

* `el.__h_disposers` (array of disposer fns) — used internally
* but **does not** automatically attach them to `__rnr_dispose`

So disposal for `h()` trees is typically expected to happen via directive/binder disposal tooling, or by the parent integration layer.

> Note
> ✅ Confirmed: `h()` creates effects for functional children and stores stop functions.
> ⚠️ Needs verification: whether a higher-level cleanup mechanism auto-runs `__h_disposers` (not shown in `html.js`).

---

# **14.7 Directive Interop Index**

`html.js` integrates with directive systems in two ways:

## **14.7.1 Attribute-hole directive mounting (programmatic)**

**When it happens:**

* If an interpolation occurs at an `r-*="...${value}..."` boundary in a template string.

**Examples (conceptual):**

```js
html(ctx)`<button r-on:click=${ctx.onClick}>Click</button>`
```

**What `html.js` does internally:**

* Inserts a sentinel string into the attribute value during template plan creation.

* Finds the element by `[attr="sentinel"]`.

* Creates a temporary key like `__rnr_val_0__` in a shallow context overlay.

* Builds a descriptor using:

  * `parseAttrDescriptor(attrName, exprKey)`
  * `applyDirectiveAttr(el, desc, localCtx, { router })`

* Removes the attribute afterward to avoid double-processing.

## **14.7.2 Post-mount compile passes**

After building/binding holes, `html.js` calls (deferred):

* `compileAll(root, ctx, router)`
* `compileRegistry(root, ctx, router)`
* `compileOnBind(root, ctx)`

> Note
> ✅ Confirmed: these calls are made in that order inside a `deferEffects(...)` flush.
> ⚠️ Needs verification: in the provided `directives.js` snippet, `compile()` currently delegates to a legacy binder that only handles `r-on:*` and `x-model`. If your full codebase includes a more complete compiler, behavior may be broader than what’s visible in the snippet.

**Scheduler policy adoption:**

* `html.js` reads `getDirectiveSchedulerPolicy()` (if present) to decide whether to chunk binding via:

  * microtasks (default)
  * `requestAnimationFrame`
  * `requestIdleCallback`

---

# **14.8 Global Bridge Index**

`html.js` optionally defines a global bridge:

```js
globalThis.RawNodeReactiveHTML = {
  html,
  h,
  renderInto,
  hydrate,
  htmlUnsafe
};
```

**Properties:**

* Defined only if a global object exists (`globalThis`, `window`, or `global`)
* **Idempotent**: does not overwrite if `RawNodeReactiveHTML` already exists

**When to use:**

* For `<script type="module">` demos or no-build environments where importing is inconvenient.

**When not to use:**

* In modular apps where ESM imports are already the norm (prefer explicit imports for tree-shaking and clarity).

---

# **14.9 Instrumentation Events Index**

This module emits optional instrumentation events if a global event bus exists:

`globalThis.RawNodeReactiveBus?.emit?.(eventName, payload)`

## **14.9.1 `onTemplateCreate`**

Emitted when a template plan is built and cached.

**Payload:**

```js
{
  strings, // TemplateStringsArray
  plan: { markup: string, attrHoles: Array<{ name, sentinel, index }> }
}
```

## **14.9.2 `onMountNode`**

Emitted when a constant DOM Node is inserted into a hole.

**Payload:**

* the inserted node itself (passed as the second argument to `emit`)

## **14.9.3 `onBindStart`**

Emitted before applying a programmatic directive attribute hole.

**Payload:**

```js
{
  el,     // target element
  desc,   // result of parseAttrDescriptor(...)
  value   // the resolved hole value from the localCtx key
}
```

## **14.9.4 `onBindEnd`**

Emitted after directive mounting finishes (even if attribute removed afterward).

**Payload:**

```js
{
  el,
  desc
}
```

> Tip
> These hooks are ideal for devtools, profiling, and tracing directive mount order without modifying core code.

---

# **14.10 Safety & XSS Summary Index**

## **Safe by default**

* Primitive interpolations become escaped Text nodes.
* `h()` escapes primitive children and reactive child outputs.

## **Unsafe by design**

* `htmlUnsafe(str)` injects raw HTML into the DOM (no sanitization).
* Returning `{ __html: ... }` from a reactive hole function injects raw HTML.

> Warning
> If the string can contain user input, **sanitize before calling** `htmlUnsafe()`.
> This module intentionally does not ship a sanitizer to remain zero-dependency.

---

# **14.11 SSR & Compatibility Summary Index**

## **Runtime assumptions (confirmed)**

This module uses:

* `document.createElement(...)`
* `<template>` parsing (`template.innerHTML`)
* `document.createTreeWalker(...)`
* DOM Node types (`nodeType`)
* `requestAnimationFrame` / `requestIdleCallback` (optional)

**Therefore:**

* **Browser-only** for rendering/building views.
* SSR usage should be limited to **shipping HTML strings from the server**, then calling `hydrate()` on the client.

> Note
> `hydrate()` itself still requires DOM APIs. It is not SSR-safe when executed in Node.

---

# **14.12 Glossary**

| Term               | Meaning in `html.js`                                                                                  |
| ------------------ | ----------------------------------------------------------------------------------------------------- |
| **Template plan**  | Cached record `{ markup, attrHoles }` derived from a `TemplateStringsArray`                           |
| **Hole**           | A dynamic interpolation position in a template literal                                                |
| **Anchor markers** | Comment nodes `<!--rnr:s i-->` and `<!--rnr:e i-->` used to locate and replace hole content           |
| **Attribute hole** | Interpolation detected inside an `r-*="..."` attribute value boundary                                 |
| **Sentinel**       | A temporary attribute value token like `__RNR_ATTR_0__` used to find the correct element              |
| **Disposer**       | A cleanup function (usually returned by `effect(...)`) stored and later executed by `__rnr_dispose()` |
| **Compile pass**   | A post-processing step that scans/binds directives or legacy binders                                  |

---

# **14.13 Summary**

This chapter gave you a searchable, cross-referenced map of:

* Every public export in `html.js`
* The disposal and lifecycle surfaces you can rely on
* The directive integration points (attribute-hole mounting + compile passes)
* The global bridge and instrumentation hooks
* The safety model and SSR constraints

---

Reply: **“Begin Chapter 15”** to continue.

# **RawNode Reactive — `resources/assets/js/reactive/libs/html.js` Documentation**

## **CHAPTER 5 — API Reference (Part 1): `html` Template Tag + `htmlUnsafe`**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter is the **start of the official API reference** for `html.js` — the module that turns template literals into **real DOM** (no VDOM), with **fine‑grained reactivity** and **directive interop**.

In this chapter you will learn (✅ confirmed by the source):

* The complete behavior of the **`html`** template tag (including its overload `html(ctx)\`...``).
* How **`htmlUnsafe()`** opts into **raw HTML injection** (and what it *does not* do).
* Which interpolation types are supported (**Node**, **function/signal**, **primitive**, **raw HTML object**) and what they become at runtime.

> Note
> This chapter intentionally focuses on **two exports**: `html` and `htmlUnsafe`.
> The remaining exports (`h`, `renderInto`, `hydrate`) are documented in the next API chapters.

---

# **2. Public API Surface (Module Index)**

Even though this chapter only deep-dives `html` + `htmlUnsafe`, here is the **complete export list** for `html.js` so you can see the full surface area in one place.

| Export       | Type                      | Purpose                                                                                       | Stable?     |
| ------------ | ------------------------- | --------------------------------------------------------------------------------------------- | ----------- |
| `html`       | Template tag (overloaded) | Build DOM from template literals; binds holes; compiles directives                            | ✅ Confirmed |
| `htmlUnsafe` | Function                  | Explicitly opt into inserting raw HTML (no escaping)                                          | ✅ Confirmed |
| `h`          | Function                  | Minimal element factory (`document.createElement`) with reactive children + bind/on shortcuts | ✅ Confirmed |
| `renderInto` | Function                  | Append/mount a DOM node into a target (optionally clearing first)                             | ✅ Confirmed |
| `hydrate`    | Function                  | Hydrate SSR DOM in place (and optionally mount a provided view)                               | ✅ Confirmed |

---

# **3. `htmlUnsafe(str)`**

## **3.1 Signature**

```js
htmlUnsafe(str): { __html: string }
```

✅ Confirmed: `htmlUnsafe()` returns an object shaped like `{ __html: "..."}`
which is recognized by the `html` binding logic as “raw HTML”.

## **3.2 Parameters**

| Parameter | Type  | Required | Default | Meaning                                           |
| --------- | ----- | :------: | ------- | ------------------------------------------------- |
| `str`     | `any` |    No    | `""`    | Value converted to string (null/undefined → `""`) |

Implementation detail (observable behavior): it always stringifies `str` and normalizes `null`/`undefined` to empty string.

## **3.3 Return Value**

* Returns a plain object: `{ __html: "<string>" }`
* This object is **not** a DOM node.
* This object is only meaningful when consumed by `html` hole binding.

## **3.4 Side Effects**

None.

## **3.5 Throws / Errors**

None explicitly.

## **3.6 Runtime Environment**

* Browser / DOM-capable environment (because it is *used* by DOM insertion paths), but calling `htmlUnsafe()` itself is environment‑agnostic.

## **3.7 How `html` Treats `htmlUnsafe()`**

When a hole is bound to a `{ __html: ... }` object, `html` will:

* Create a temporary `<div>`
* Assign `div.innerHTML = __html`
* Move the created DOM nodes into a `DocumentFragment`
* Insert that fragment into the hole location

✅ Confirmed behavior (raw injection path exists for both constant holes and function-returned holes).

> Warning — XSS / injection risk
> `htmlUnsafe()` is an explicit escape hatch. If you pass untrusted input, you can create XSS vulnerabilities.
> This module does **not** sanitize HTML for you. (No sanitizer is called anywhere in the raw insertion path.)

## **3.8 Examples**

### Example A — Default behavior is safe (escaped text)

```html
<div id="app"></div>

<script type="module">
  import { html, renderInto } from "./reactive/libs/html.js";

  const userInput = `<img src=x onerror=alert("xss") />`;

  // Because this is a normal interpolation, it becomes a TEXT node (escaped).
  const view = html`<div>User said: ${userInput}</div>`;

  renderInto(document.querySelector("#app"), view);
</script>
```

Expected behavior:

* The `<img ...>` appears as **text**, not as an element.

### Example B — Opt into raw HTML

```html
<div id="app"></div>

<script type="module">
  import { html, htmlUnsafe, renderInto } from "./reactive/libs/html.js";

  const trustedHtml = `<strong>Hello</strong> <em>world</em>`;

  const view = html`<div>${htmlUnsafe(trustedHtml)}</div>`;

  renderInto(document.querySelector("#app"), view);
</script>
```

Expected behavior:

* A real `<strong>` and `<em>` are inserted into the DOM.

> Note
> Raw HTML inserted this way is “just DOM insertion”.
> It is not automatically “made reactive” unless *you* insert reactive directives/nodes via `html(...)` or `h(...)` (see §4.7).

---

# **4. `html` (Template Tag)**

## **4.1 What `html` Is**

`html` is the primary rendering primitive in this module:

* It is a **template literal tag** that produces **real DOM nodes**
* It binds interpolations (“holes”) with:

  * escaped text by default
  * raw HTML only when explicitly wrapped in `htmlUnsafe()`
  * fine-grained updates when you pass functions/signals
* It supports directive interop for `r-*` attributes (not arbitrary attributes).

✅ Confirmed: It is **overloaded**: `html\`...``or`html(ctx)`...``.

---

## **4.2 Signature (Overloads)**

### Overload A — Direct template tag

```js
html(strings, ...values) => Node | DocumentFragment
```

Used like:

```js
const node = html`<div>Hello</div>`;
```

✅ Confirmed: When called with a `TemplateStringsArray`, `html()` routes to the internal build pipeline with `ctx = null` and `router = null`.

---

### Overload B — Contextual tag factory

```js
html(ctx) => (strings, ...values) => Node | DocumentFragment
```

Used like:

```js
const view = html(ctx)`<div>...</div>`;
```

✅ Confirmed: the returned tag function builds with:

* `ctx || {}` as context
* `ctx.router || null` passed as `router` to directive mounting paths

---

## **4.3 Parameters**

### For `html\`...``

| Parameter   | Type                   | Required | Meaning                                     |
| ----------- | ---------------------- | :------: | ------------------------------------------- |
| `strings`   | `TemplateStringsArray` |     ✅    | The literal string segments of the template |
| `...values` | `any[]`                |     —    | Interpolated values (“holes”)               |

### For `html(ctx)\`...``

| Parameter    | Type     | Required | Meaning                                                          |
| ------------ | -------- | :------: | ---------------------------------------------------------------- |
| `ctx`        | `object` |     ✅    | Context used by directive compilation and directive value lookup |
| `ctx.router` | `any`    |     ❌    | If present, passed down to directive application as `router`     |

> Tip
> Use `html(ctx)` when you want directives that resolve values by name (e.g. legacy `r-on:click="handlerName"` patterns) to have a known lookup context, and when you want router-aware directives to receive `router`.

---

## **4.4 Return Value**

`html` returns one of:

* **A single DOM node** (Element/Text/etc.) if the template has exactly one top-level node
* Otherwise, the **`DocumentFragment`** generated from the `<template>`’s `content`

It also attaches a non-standard property:

* `node.__rnr_dispose(): void` — a disposer that stops reactive hole effects created during binding

> Note
> `__rnr_dispose` is an internal contract used by `renderInto()` to support cleanup. It is not a DOM standard.
> It is present on the node returned by `html` (or fragment) when hole binders created disposers.

---

## **4.5 Supported Hole Value Types**

When you interpolate a value into `html\`...``, the runtime handles it as follows:

### A) **DOM Node values** (constant)

If the value is a DOM node (`value && value.nodeType != null`):

* It is inserted directly into the hole.
* No reactive binding is created for that hole.

(There is also an optional bus emit for mount instrumentation.)

### B) **Raw HTML object** (`htmlUnsafe()`)

If the value looks like:

```js
{ __html: string }
```

* It is inserted as parsed HTML nodes (see §3.7).

### C) **Functions / signals** (live binding)

If the value is a function:

* `html` creates a fine-grained `effect()` that re-runs the function and updates the hole output whenever tracked dependencies change (signals, computeds, etc.).

The function may return:

* a **Node** → inserted directly (and the inserted subtree is compiled in a deferred flush)
* a `{ __html }` object → raw injected HTML
* anything else → converted to escaped text

### D) **Primitives** (constant text)

Anything else becomes escaped text (or empty text for null/undefined).

---

## **4.6 Directive Attribute Holes (`r-*` only)**

### The big rule

`html` supports interpolation into **directive attribute values** only for attributes that start with `r-...`.

Example:

```js
html`<button r-on:click=${onClick}>Click</button>`
```

✅ Confirmed: The template planner detects “attribute holes” using a regex that only matches attribute names beginning with `r-` (and optional `:arg` and `.mods`).

### What happens when you use an `r-*` attribute hole?

If a hole is detected as an `r-*` attribute value boundary:

1. A sentinel token is inserted into the markup during template planning.
2. During build, the engine finds the element with that sentinel attribute value.
3. It mounts the directive programmatically by:

   * creating a temp key in a shallow context overlay
   * calling `parseAttrDescriptor(attrName, tempKey)`
   * calling `applyDirectiveAttr(el, desc, localCtx, { router })`
4. Finally, it removes the original `r-*` attribute so downstream compilers don’t reprocess it.

**Practical result:** you can pass real functions/signals directly into directives without needing string-based expression lookup.

> Tip — Prefer “direct” directive values
> Instead of this (string lookup, legacy-style):
> `html(ctx)\`<button r-on:click="inc">``
>
> Prefer this (direct value, no lookup ambiguity):
> `html\`<button r-on:click=${inc}>``
>
> The second form is the one this module optimizes for via attribute holes.

---

## **4.7 Important Gotcha: “Normal attribute interpolation” is not supported**

Because attribute-hole detection is **intentionally scoped to `r-*`**, interpolating into a normal attribute like this:

```js
html`<div class="${someValue}">...</div>`
```

…is **not a supported binding pattern** in this module.

What you should do instead:

* Use directives: `r-bind:class=${...}` (directive attribute hole)
* Or use `h()` (element factory) for non-template construction

✅ Confirmed: The attribute hole regex only recognizes `r-*` names, not `class=`, `id=`, etc.

> Warning
> If you try to interpolate normal attributes, you may end up with literal marker strings inside the attribute value, and the hole will not be bound the way you expect.
> In RawNode Reactive HTML, **dynamic attributes are directive-driven**.

---

## **4.8 Side Effects**

Calling `html`:

* Creates DOM nodes using `<template>` parsing (`document.createElement("template")` + `innerHTML`).
* May schedule reactive `effect()` watchers for function holes.
* Defers directive compilation using `deferEffects(...)` (batching and non-blocking flush).
* May emit optional instrumentation events if `globalThis.RawNodeReactiveBus?.emit` exists:

  * `onTemplateCreate`
  * `onMountNode`
  * `onBindStart`
  * `onBindEnd`

---

## **4.9 Throws / Errors**

`html` does not explicitly throw application errors during compilation, because most internal compilation calls are wrapped in `try { ... } catch {}` blocks.

However:

* If `document` is not available, `html` will fail at runtime (DOM-only API usage).
* Directive mounting errors for attribute holes are caught and logged with:

```js
console.error(`[${rec.name}] mount error`, e);
```



---

## **4.10 Runtime Environment**

* **Browser / DOM required** (uses `document`, `NodeFilter`, `<template>`, `TreeWalker`, etc.).
* “SSR” in this framework means “server renders HTML strings”, while `hydrate()` runs in the browser (documented in a later chapter).

---

# **5. `html` Examples (Minimal → Realistic)**

## **5.1 Minimal: build a node and mount it**

```html
<div id="app"></div>

<script type="module">
  import { html, renderInto } from "./reactive/libs/html.js";

  const view = html`<h1>Hello RawNode Reactive</h1>`;

  renderInto(document.querySelector("#app"), view);
</script>
```

Expected behavior:

* `<h1>` is appended into `#app`.

---

## **5.2 Fine-grained reactive text (signal as a hole)**

```html
<div id="app"></div>

<script type="module">
  import { html, renderInto } from "./reactive/libs/html.js";
  import { signal } from "./reactive/libs/reactivity.js";

  const count = signal(0);

  const view = html`
    <div>
      <p>Count: ${count}</p>
      <button r-on:click=${() => count.set(c => c + 1)}>
        Increment
      </button>
    </div>
  `;

  renderInto(document.querySelector("#app"), view);
</script>
```

What’s happening:

* `${count}` is a function → `html` binds it with an `effect()` and updates the text whenever `count.set(...)` runs.
* `r-on:click=${...}` is an **attribute hole** → mounted as a directive directly, then the attribute is removed to avoid double-processing.

---

## **5.3 Dynamic subtree insertion (function returns DOM)**

```html
<div id="app"></div>

<script type="module">
  import { html, renderInto } from "./reactive/libs/html.js";
  import { signal } from "./reactive/libs/reactivity.js";

  const on = signal(true);

  const view = html`
    <section>
      <button r-on:click=${() => on.set(v => !v)}>
        Toggle
      </button>

      ${() => on()
        ? html`<p><strong>Now you see me.</strong></p>`
        : html`<p><em>Now you don’t.</em></p>`
      }
    </section>
  `;

  renderInto(document.querySelector("#app"), view);
</script>
```

Why this works:

* The hole is bound to a function, so it re-runs inside an `effect()`.
* When the function returns a DOM node, `html` inserts it and then defers directive compilation on the inserted subtree.

---

## **5.4 Contextual templates (`html(ctx)\`...``) with router-aware directives**

```html
<div id="app"></div>

<script type="module">
  import { html, renderInto } from "./reactive/libs/html.js";

  // Minimal router stub: directives typically call router.navigate(...)
  const router = {
    navigate(href, opts) {
      console.log("navigate:", href, opts);
    }
  };

  const ctx = { router };

  const view = html(ctx)`
    <a r-link=${"/about"}>Go to About</a>
  `;

  renderInto(document.querySelector("#app"), view);
</script>
```

✅ Confirmed: `html(ctx)` passes `ctx.router` as the `router` argument for directive application paths.

> Note
> Router directives (`r-link`, `r-prefetch`, etc.) are defined outside this module (in the directives layer).
> `html.js` only guarantees it forwards `router` when present.

---

# **6. Edge Cases & Best Practices (For `html` + `htmlUnsafe`)**

## **6.1 Prefer directive attribute holes for dynamic “attributes”**

Instead of:

```js
html`<div class="${dynamicClass}"></div>`
```

Do:

```js
html`<div r-bind:class=${dynamicClass}></div>`
```

This aligns with what `html.js` *actually* detects and mounts (only `r-*` attribute value holes).

---

## **6.2 Raw HTML does not imply “compiled directives”**

If you do:

```js
html`<div>${htmlUnsafe('<button r-on:click="x">X</button>')}</div>`
```

Those directives are just attributes on new nodes; whether they get compiled depends on *when and how* you compile/bind that subtree.

**Best practice:** if you want dynamic injected content to be reactive/directive-aware, return a node built by `html` or `h` instead of raw HTML.

---

## **6.3 Cleanup expectations**

`html` attaches `__rnr_dispose()` to the returned root/fragment that stops reactive hole effects created by function holes.

> Note
> `__rnr_dispose()` is invoked by `renderInto()` (documented later), but it is *not* a general “dispose everything in the subtree” contract.
> It specifically tracks the disposers registered during hole binding in `html.js` itself.

---

# **7. Chapter Summary**

In this chapter you now have a precise mental and practical reference for:

* **`htmlUnsafe(str)`**: the explicit opt-in for raw HTML insertion (`{ __html: ... }`).
* **`html`**: the real DOM template tag with:

  * overload `html\`...``and`html(ctx)`...``
  * escaped-by-default interpolations
  * function/signal-driven reactive holes via `effect()`
  * special handling for **`r-*` directive attribute holes** (the only attribute interpolation it supports).

---

Reply: **“Begin Chapter 6”** to continue.

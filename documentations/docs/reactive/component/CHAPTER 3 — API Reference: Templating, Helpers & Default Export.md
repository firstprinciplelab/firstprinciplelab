# **RawNode Reactive — component/component.js Documentation**

## **CHAPTER 3 — API Reference: Templating, Helpers & Default Export**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter documents the **templating-facing** public exports from `resources/assets/js/reactive/component/component.js`:

* `html`
* `h`
* `compileAll`
* `bind`
* `classMap`
* `styleMap`
* the module’s **default export**

These APIs form the “front porch” of the component system:

* `html()` builds DOM from tagged templates
* `h()` builds DOM imperatively, one element at a time
* `compileAll()` rebinds directives on an existing subtree
* `bind()`, `classMap()`, and `styleMap()` are tiny ergonomics helpers
* the default export provides a frozen namespace mirror of the whole module

The most important principle in this chapter is:

# **the public names are friendly, but the runtime behavior is intentionally exact and minimal**

That means some helper names sound more powerful than they really are.

For example:

* `classMap()` is **not** a heavy class serializer
* `styleMap()` is **not** a CSS compiler
* `bind()` is **not** a reactivity creator
* `html()` only treats a specific class of attribute interpolations as true attribute holes
* `h()` is deliberately small and does not implement every convenience you might expect from a JSX-style factory

The underlying `html()` engine uses cached template plans, recognizes `r-*` attribute holes specially, binds non-attribute holes in small batches, and installs cleanup on the returned node or fragment. The underlying `compileAll()` rescans a subtree, mounts advanced directives first, delegates to the registry, and returns an unbind function.    

---

# **2. API Surface at a Glance**

| Export       | Type                                  | Purpose                                                        | Stable? |
| ------------ | ------------------------------------- | -------------------------------------------------------------- | ------- |
| `html`       | overloaded function / tagged template | Build DOM with fine-grained hole binding and directive interop | Yes     |
| `h`          | function                              | Minimal element factory with event/bind shorthands             | Yes     |
| `compileAll` | function                              | Re-scan and bind directives under an existing subtree          | Yes     |
| `bind`       | function                              | Normalize primitive/getter into a getter-like value            | Yes     |
| `classMap`   | function                              | Nullish-safe pass-through helper for class binding shapes      | Yes     |
| `styleMap`   | function                              | Nullish-safe pass-through helper for style binding shapes      | Yes     |
| `default`    | frozen object                         | Namespace mirror of the module’s public API                    | Yes     |

---

### **Important external dependency note**

The underlying templating engine also exports `htmlUnsafe()` from `resources/assets/js/reactive/libs/html.js`, but **`component/component.js` does not re-export it**.

That matters because `html()` supports raw HTML objects of the shape returned by `htmlUnsafe()`, but obtaining that object requires importing from the lower-level HTML module directly. In this entry surface, raw HTML is **not** a first-class named export. 

---

# **3. Mental Model for This Layer**

There are two rendering paths here:

---

## **3.1 Declarative path: `html`**

```text
template strings
   ↓
template plan cache
   ↓
stamp DOM skeleton
   ↓
mount r-* attribute holes
   ↓
bind text/node holes
   ↓
defer compile passes
   ↓
return Node or DocumentFragment
```

---

## **3.2 Imperative path: `h`**

```text
tag + props + children
   ↓
create element
   ↓
translate on/bind props to directive placeholders
   ↓
append static or live children
   ↓
defer compile passes on that element
   ↓
return Element
```

---

## **3.3 Rebinding path: `compileAll`**

```text
existing subtree
   ↓
mount advanced directives
   ↓
run registry compile
   ↓
optionally attach router page transitions
   ↓
fallback legacy r-on / r-bind wiring
   ↓
return unbind function
```

---

## **3.4 Helper path: `bind`, `classMap`, `styleMap`**

These helpers do **almost no heavy work**.

That is deliberate.

| Helper            | Real behavior                                                              |
| ----------------- | -------------------------------------------------------------------------- |
| `bind(src)`       | returns `src` unchanged if it is a function; otherwise returns `() => src` |
| `classMap(value)` | returns `{}` for `null`/`undefined`; otherwise returns `value` unchanged   |
| `styleMap(value)` | returns `{}` for `null`/`undefined`; otherwise returns `value` unchanged   |

> **Note**
>
> These are **adapter helpers**, not transformation engines.

---

# **4. `html`**

# **4.1 What `html` is**

`html` is the module’s declarative DOM template builder.

It is **not** a string renderer and **not** a virtual DOM layer.

It stamps real DOM using a cached template plan, then wires live holes and directive behavior around that DOM.

The current implementation caches a `TemplateStringsArray` plan in a `WeakMap`, trims the static template skeleton before parsing, treats only `r-*` attribute value interpolations as attribute holes, binds non-attribute holes in small batches, and attaches a `__rnr_dispose()` cleanup function to the returned root node or fragment.   

---

# **4.2 Signature**

```js
html`...`
```

```js
html(ctx)`...`
```

---

# **4.3 Overloads**

| Form              | Meaning                                                                               | When to use                                                             |
| ----------------- | ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `` html`...` ``   | Build a template with no explicit directive context object                            | Small self-contained views                                              |
| `html(ctx)\`...`` | Curry a context object into directive resolution and optional `ctx.router` forwarding | Components, router-aware templates, context-bound directive expressions |

---

# **4.4 Parameters**

### **Direct tagged-template form**

| Parameter   | Type                   | Required | Meaning                                       |
| ----------- | ---------------------- | -------- | --------------------------------------------- |
| `strings`   | `TemplateStringsArray` | Yes      | Static template fragments                     |
| `...values` | `any[]`                | Yes      | Hole values inserted between static fragments |

### **Curried form**

| Parameter            | Type                   | Required | Meaning                                              |
| -------------------- | ---------------------- | -------- | ---------------------------------------------------- |
| `ctx`                | `object`               | Yes      | Directive-resolution context passed into the builder |
| returned `strings`   | `TemplateStringsArray` | Yes      | Static template fragments                            |
| returned `...values` | `any[]`                | Yes      | Hole values for the template instance                |

---

# **4.5 Return Value**

| Case                               | Return value             |
| ---------------------------------- | ------------------------ |
| Exactly one child node after build | that single `Node`       |
| Multiple child nodes               | `DocumentFragment`       |
| Zero child nodes                   | empty `DocumentFragment` |

This is important because the return type is **not always an `Element`**.

A template can legitimately return:

* an `Element`
* a `Text` node
* a `Comment`-anchored fragment
* an empty `DocumentFragment`

---

# **4.6 Runtime Environment**

`html()` is a **DOM builder**.

It requires a real browser-like DOM environment when you call it:

* `document.createElement("template")`
* `document.createTreeWalker(...)`
* comment-node anchors
* DOM insertion/replacement

So the accurate contract is:

### **Import: generally safe**

### **Execution: DOM required**

For server-side string rendering, use the module’s SSR exports instead of `html()`.

---

# **4.7 Exact Runtime Behavior**

## **Step 1 — Build or reuse the template plan**

The engine stores a per-template-plan cache keyed by the original `TemplateStringsArray`.

That cache contains:

* the static markup skeleton
* the list of detected attribute holes

The cache is about the **template shape**, not the rendered output.

---

## **Step 2 — Detect attribute holes**

Only holes whose preceding static fragment ends at an `r-*` attribute assignment are treated as true attribute holes.

That includes shapes like:

```html
<button r-on:click=${handler}></button>
<div r-bind:text=${count}></div>
<div r-bind:class.active=${value}></div>
```

By inspection of the current regex, the recognized contract is specifically:

* `r-foo=...`
* `r-foo:arg=...`
* `r-foo.mod=...`
* `r-foo:arg.mod=...`

and similar `r-*` variations.

> **Warning**
>
> Do **not** assume arbitrary attribute interpolation is part of the guaranteed contract here.
>
> The current planner only special-cases interpolation points that land at an `r-*` attribute boundary.

That means this is a supported pattern:

```js
html`<button r-on:click=${save}>Save</button>`
```

But this is **not** something this implementation explicitly guarantees:

```js
html`<div class="${classes}"></div>`
```

Use `r-bind:*` or `h()` for dynamic attribute/property work instead.

---

## **Step 3 — Stamp the markup skeleton**

The static markup skeleton is parsed through a `<template>` element, producing a live `DocumentFragment`.

A subtle but real behavior:

> **Note**
>
> The static markup skeleton is `trim()`ed before parsing.
>
> So leading and trailing whitespace around the root-level template content is **not preserved**.

---

## **Step 4 — Mount `r-*` attribute holes synchronously**

Detected attribute holes are resolved immediately.

For each one, the engine:

1. finds the sentinel-bearing element safely
2. creates a shallow local context
3. stores the real runtime value under a temporary key
4. parses the attribute name into a directive descriptor
5. applies the directive programmatically
6. removes the temporary directive attribute so later compilers do not process it again

This happens **before** the later compile passes.

That ordering is intentional.

---

## **Step 5 — Bind non-attribute holes**

Everything not treated as an attribute hole becomes a normal hole between comment anchors.

These holes are bound in batches of **64** using a scheduler informed by directive policy. 

Each hole can be:

| Hole value                  | Behavior                   |
| --------------------------- | -------------------------- |
| `Node` / `DocumentFragment` | inserted directly          |
| `{ __html: ... }` object    | inserted as raw HTML       |
| function / signal           | live effect-driven binding |
| primitive                   | escaped text               |

---

## **Step 6 — Defer compile passes**

After stamping and hole wiring, `html()` schedules three compile passes in a deferred effect wave:

1. `compileAll(frag, ctx, router)`
2. registry `compile(frag, ctx, router)`
3. `compileOnBind(frag, ctx)`

This is why a template can use directive holes and directive-bearing subtrees without a separate manual compile call. 

---

# **4.8 Escaping and Safety**

`html()` escapes plain text content by default.

That includes:

* primitive hole values
* function-hole results that are not nodes or raw-HTML objects
* static text content added via the template itself

The underlying `html.js` exposes `htmlUnsafe()` to create raw HTML objects, but that function is **not** re-exported by `component/component.js`. Raw HTML is therefore an **external dependency path**, not a direct entry-surface API here. 

---

# **4.9 Examples**

### **Example 1 — Minimal text template**

```html
<div id="app"></div>

<script type="module">
  import { html } from "/resources/assets/js/reactive/component/component.js";

  const view = html`
    <p>Hello ${"World"}</p>
  `;

  document.getElementById("app").appendChild(view);
</script>
```

### **What happens**

* `"World"` is inserted as escaped text
* the template returns a real DOM node or fragment
* no virtual DOM is involved

---

### **Example 2 — Live signal hole**

```html
<div id="app"></div>

<script type="module">
  import {
    html,
    signal
  } from "/resources/assets/js/reactive/component/component.js";

  const count = signal(0);

  const view = html`
    <button r-on:click=${() => count.set(count() + 1)}>
      Count: ${count}
    </button>
  `;

  document.getElementById("app").appendChild(view);
</script>
```

### **Why this is live**

`count` is a function-backed signal getter.

The hole binder treats function values as reactive/live holes, so the text node updates when `count.set(...)` runs.

---

### **Example 3 — Curried context form**

```html
<div id="app"></div>

<script type="module">
  import {
    html,
    signal
  } from "/resources/assets/js/reactive/component/component.js";

  const count = signal(0);

  const ctx = {
    count,
    inc() {
      count.set(count() + 1);
    }
  };

  const view = html(ctx)`
    <button r-on:click=${ctx.inc}>
      Count: ${ctx.count}
    </button>
  `;

  document.getElementById("app").appendChild(view);
</script>
```

### **Why this form exists**

It gives directive resolution and nested compile passes access to a context object without requiring a component factory first.

---

# **4.10 Edge Cases & Gotchas**

> **Warning**
>
> Only `r-*` attribute holes are explicitly supported as attribute holes.
>
> For dynamic attributes, prefer:
>
> * `r-bind:*` in `html()`
> * `bind:*` props in `h()`

---

### **`false` is not treated as “render nothing”**

Current behavior:

* `null` → empty text
* `undefined` → empty text
* `false` → literal text `"false"`

That is true in both `html()` and `h()` child rendering.

Use `null` or `undefined` when you want absence.

---

### **Node holes insert by reference**

If you pass a `Node`, it is inserted directly.

It is **not cloned**.

So reusing the same DOM node instance in multiple places will move it.

---

### **Root-edge whitespace is trimmed**

Because the cached markup skeleton is `trim()`ed before parsing, root-level leading/trailing whitespace is not preserved.

---

### **Raw HTML is opt-in and external**

The raw HTML path exists, but the helper that creates raw HTML objects lives in the lower-level HTML module, not this entry file.

Treat that path as trusted-input only.

---

# **5. `h`**

# **5.1 What `h` is**

`h()` is the entry surface’s minimal imperative element factory.

It creates **one real element**, maps a few prop conventions into directive-style bindings, appends children, then defers compile passes for that element.

It is much smaller than a JSX runtime and intentionally does **not** emulate one completely.

The current implementation maps `on` / `on:*` and `bind` / `bind:*` props to directive placeholders, turns function children into live text effects, and then defers `compileOnBind`, `compileAll`, and registry compilation for the element.  

---

# **5.2 Signature**

```js
h(tag, props = {}, ...children)
```

---

# **5.3 Parameters**

| Parameter     | Type     | Required | Meaning                                  |
| ------------- | -------- | -------- | ---------------------------------------- |
| `tag`         | `string` | Yes      | Element tag name                         |
| `props`       | `object` | No       | Attribute/binding/event conventions      |
| `...children` | `any[]`  | No       | Child values appended to the new element |

---

# **5.4 Return Value**

```js
Element
```

Always a real DOM element created with:

```js
document.createElement(tag)
```

---

# **5.5 `props` Conventions**

| Prop shape                                          | Meaning                    | Runtime behavior                                           |
| --------------------------------------------------- | -------------------------- | ---------------------------------------------------------- |
| `on: { click: fn, input: fn }`                      | event map                  | converted to `r-on:*` placeholders and compiled            |
| `"on:click": fn`                                    | single event shorthand     | converted to `r-on:click` placeholder and compiled         |
| `bind: value`                                       | text binding shorthand     | converted to `r-bind:textContent` placeholder and compiled |
| `"bind:text": src`                                  | specific binding shorthand | converted to `r-bind:text` placeholder and compiled        |
| any other prop with value `true`                    | boolean attribute          | attribute added as empty string                            |
| any other prop with non-null, non-`false` value     | plain attribute            | value stringified with `String(v)`                         |
| any other prop with `null`, `undefined`, or `false` | omitted                    | attribute not added                                        |

---

## **What `h()` does *not* special-case**

By inspection of the current prop branches, plain `class` and `style` object values are **not** normalized specially here.

That means this:

```js
h("div", { class: { active: true } })
```

is not part of the guaranteed object-class contract.

Use one of these instead:

```js
h("div", { class: "active" })
```

or:

```js
h("div", { "bind:class": () => ({ active: true }) })
```

or:

```js
h("div", { "bind:style": () => ({ color: "red" }) })
```

> **Warning**
>
> Despite the intent hinted at by helper names like `classMap()` and `styleMap()`, the current `h()` implementation does **not** interpret plain object-valued `class` or `style` props specially.
>
> For map-based binding, use `bind:class` and `bind:style`.

---

# **5.6 Child Handling**

| Child shape                 | Behavior                       |
| --------------------------- | ------------------------------ |
| `null` / `undefined`        | skipped                        |
| `Node` / `DocumentFragment` | appended directly              |
| function / signal           | live text effect               |
| other primitive / object    | escaped text via `String(...)` |

---

## **Important child behavior details**

### **Function children are live**

If a child is a function, `h()` creates a text node and a reactive effect that updates that text node.

### **Non-function children are not live**

A primitive child is converted once into escaped text.

### **Arrays are not flattened**

An array child is not specially handled here. It falls through to normal text conversion unless you expand it yourself.

### **`false` becomes text**

Just like `html()`, a child value of `false` becomes the literal text `"false"`.

---

# **5.7 Examples**

### **Example 1 — Minimal imperative button**

```html
<div id="app"></div>

<script type="module">
  import {
    h,
    signal
  } from "/resources/assets/js/reactive/component/component.js";

  const count = signal(0);

  const button = h(
    "button",
    {
      on: {
        click: () => count.set(count() + 1)
      }
    },
    () => `Count: ${count()}`
  );

  document.getElementById("app").appendChild(button);
</script>
```

### **What happens**

* `on.click` becomes a compiled `r-on:click` binding
* the function child becomes a live text effect
* clicking updates only the text content

---

### **Example 2 — Reactive class and style maps with `bind:*`**

```html
<div id="app"></div>

<script type="module">
  import {
    h,
    signal,
    classMap,
    styleMap
  } from "/resources/assets/js/reactive/component/component.js";

  const active = signal(true);

  const card = h(
    "div",
    {
      "bind:class": () => classMap({
        card: true,
        active: active()
      }),
      "bind:style": () => styleMap({
        opacity: active() ? 1 : 0.5,
        cursor: "pointer"
      }),
      on: {
        click: () => active.set(!active())
      }
    },
    "Toggle me"
  );

  document.getElementById("app").appendChild(card);
</script>
```

### **Why this is the correct pattern**

`classMap()` and `styleMap()` are only helpers.

The actual class/style application logic comes from the binding layer reached through `bind:class` and `bind:style`.

---

### **Example 3 — Static attributes vs reactive children**

```js
import { h, signal } from "/resources/assets/js/reactive/component/component.js";

const name = signal("World");

const node = h(
  "p",
  {
    id: "greeting",
    title: "Static title"
  },
  "Hello ",
  () => name()
);
```

### **Meaning**

* `id` and `title` are plain attributes
* `"Hello "` is static escaped text
* `() => name()` is live text

---

# **5.8 Edge Cases & Gotchas**

> **Note**
>
> `h()` returns an element, not a component instance and not a disposer object.

---

### **There is no public disposer returned by `h()`**

Function-child effects are stored internally, but `h()` itself does not expose a public cleanup API on the returned element.

That is fine for normal mounted DOM usage, but it is worth knowing if you are creating and discarding many detached nodes manually.

---

### **Plain objects are stringified unless they go through a binding channel**

This is the single most common `h()` mistake.

Use:

* `class: "card active"` for static classes
* `style: "color:red"` for static style text
* `"bind:class"` for reactive/object class binding
* `"bind:style"` for reactive/object style binding

---

### **Children arrays are not a special contract**

Write:

```js
h("ul", {}, ...items.map(item => h("li", {}, item)))
```

not:

```js
h("ul", {}, items.map(item => h("li", {}, item)))
```

unless you explicitly want array stringification behavior.

---

# **6. `compileAll`**

# **6.1 What `compileAll` is**

`compileAll()` is the rebind/rescan utility for an already-existing subtree.

Use it after:

* manual DOM insertion
* HTML fetched from the server
* morphing or patching outside the standard component mount path
* inserting directive-bearing nodes after initial render

The current implementation:

* accepts only `Element` or `DocumentFragment` roots at runtime
* mounts advanced directives first
* delegates to the registry compiler
* optionally attaches router page transitions once per root
* optionally wires legacy `r-on*` / `r-bind*` fallbacks
* returns an `unbindAll()` cleanup function   

---

# **6.2 Actual Signature**

```js
compileAll(root, ctx = {}, router = null)
```

---

# **6.3 Important discrepancy with the entry-file JSDoc**

The entry file documents:

```js
compileAll(root, ctx?)
```

and its JSDoc suggests `Element | Document | DocumentFragment`.

But the actual underlying implementation checks only:

* `nodeType === 1` → `Element`
* `nodeType === 11` → `DocumentFragment`

So:

> **Warning**
>
> `compileAll(document, ctx)` is **not** part of the current working runtime contract.
>
> In the current implementation, passing `document` results in a no-op because `Document` is `nodeType === 9`.

Use:

* `document.body`
* a specific container element
* a `DocumentFragment`

instead.

---

# **6.4 Parameters**

| Parameter | Type                          | Default | Meaning                                                       | Notes                                                                |
| --------- | ----------------------------- | ------- | ------------------------------------------------------------- | -------------------------------------------------------------------- |
| `root`    | `Element \| DocumentFragment` | —       | subtree root to scan                                          | current runtime ignores invalid roots and returns a no-op cleanup    |
| `ctx`     | `object`                      | `{}`    | context object used to resolve directive expressions/handlers | passed into advanced directives and registry compilers               |
| `router`  | `any`                         | `null`  | optional router handle                                        | enables page-transition attachment and router-aware compile behavior |

---

# **6.5 Return Value**

```js
() => void
```

An unbind function that attempts to clean up:

* registry-installed directives
* advanced directive disposers
* router page-transition attachment
* on-bind disposal for the root

---

# **6.6 What it scans**

## **Advanced directives first**

The uploaded implementation explicitly mounts these first when present:

* `r-transition`
* `r-animate`
* `r-portal`
* `r-intersect`
* `r-resize`
* `r-defer`
* `r-idle`
* `r-hotkey`
* `r-scroll`
* `r-suspense`

As it mounts them, it removes the corresponding directive attributes from the elements.

---

## **Registry compile next**

After advanced directives, the registry compiler runs over the subtree.

---

## **Optional router page transitions**

If a `router` is provided and the root has not already been marked, `compileAll()` auto-attaches page transitions once per root using:

* `root.__rnr_page_transitions__ = true`
* `[data-router-outlet]` if present
* otherwise the root itself

---

## **Legacy fallback for `r-on` and `r-bind`**

If the registry does **not** currently have an `on` or `bind` directive registered, the function falls back to legacy `r-on*` / `r-bind*` wiring and removes those attributes as it binds them.

That keeps older integration points working.

---

# **6.7 Examples**

### **Example 1 — Compile a fragment inserted manually**

```html
<div id="app"></div>

<script type="module">
  import {
    compileAll
  } from "/resources/assets/js/reactive/component/component.js";

  const host = document.getElementById("app");

  const frag = document.createDocumentFragment();
  const btn = document.createElement("button");

  btn.setAttribute("r-on:click", "save");
  btn.textContent = "Save";

  frag.appendChild(btn);
  host.appendChild(frag);

  const unbind = compileAll(host, {
    save() {
      console.log("Saved");
    }
  });

  // later:
  // unbind();
</script>
```

---

### **Example 2 — Rebind after manual morph/update**

```js
import { compileAll } from "/resources/assets/js/reactive/component/component.js";

container.innerHTML = `
  <div>
    <button r-on:click="openPanel">Open</button>
    <p r-bind:text="message"></p>
  </div>
`;

const unbind = compileAll(container, {
  message: () => "Ready",
  openPanel() {
    console.log("open");
  }
});
```

---

### **Example 3 — Router-aware rebinding**

```js
import { compileAll } from "/resources/assets/js/reactive/component/component.js";

const unbind = compileAll(outlet, ctx, router);
```

Use this when a subtree depends on router-aware directives or transition attachment.

---

# **6.8 Side Effects**

`compileAll()` is not a pure scanner.

It may:

* mutate the subtree by removing consumed directive attributes
* attach transition behavior to the root
* establish directive/event/binding subscriptions
* return cleanup that you are expected to call if you need explicit teardown

---

# **7. `bind`**

# **7.1 What `bind` is**

`bind()` is a tiny normalization helper.

It exists to make it ergonomic to pass either:

* a getter/signal
* or a plain value

into a place that expects a getter-like function.

---

# **7.2 Signature**

```js
bind(src)
```

```js
bind<T>(src: T | (() => T)) => (() => T)
```

---

# **7.3 Exact Behavior**

| Input         | Return value      |
| ------------- | ----------------- |
| function      | the same function |
| anything else | `() => src`       |

That means:

* signals remain signals
* getters remain getters
* primitives become constant getters

---

# **7.4 Return Value**

A getter-like function.

> **Note**
>
> `bind()` does **not** make a value reactive.
>
> It only wraps or preserves a getter shape.

---

# **7.5 Examples**

### **Example 1 — Signal passthrough**

```js
import {
  bind,
  h,
  signal
} from "/resources/assets/js/reactive/component/component.js";

const count = signal(0);

const node = h("span", {}, bind(count));
```

Because `count` is already a function signal, `bind(count)` returns the same live getter.

---

### **Example 2 — Primitive normalization**

```js
import {
  bind,
  h
} from "/resources/assets/js/reactive/component/component.js";

const node = h("span", {}, bind("Ready"));
```

This becomes a constant getter returning `"Ready"`.

It is convenient when code paths sometimes produce signals and sometimes produce literals.

---

### **Example 3 — Consistent child contract**

```js
import {
  bind,
  h,
  signal
} from "/resources/assets/js/reactive/component/component.js";

const title = signal("Dashboard");

function maybeSignal(flag) {
  return flag ? title : "Fallback";
}

const value = maybeSignal(true);
const node = h("h1", {}, bind(value));
```

---

# **7.6 Gotchas**

* `bind(123)` is still effectively static
* `bind({})` returns a constant getter returning the same object
* `bind()` is about shape normalization, not conversion to tracked state

---

# **8. `classMap`**

# **8.1 What `classMap` is**

`classMap()` is a nullish-safe pass-through helper.

That is all.

It does **not** serialize, merge, flatten, diff, or compile classes by itself.

---

# **8.2 Signature**

```js
classMap(value)
```

```js
classMap(
  value: Record<string, boolean> | string | string[] | null | undefined
) => Record<string, boolean> | string | string[]
```

---

# **8.3 Exact Behavior**

| Input                | Output                   |
| -------------------- | ------------------------ |
| `null` / `undefined` | `{}`                     |
| anything else        | original value unchanged |

---

# **8.4 Why it still exists**

Because it gives a readable, intentional call site:

```js
classMap({ card: true, active: isActive() })
```

instead of passing the raw shape directly.

It is a semantic helper, not a transformation helper.

---

# **8.5 Examples**

### **Example 1 — With `html()` and `r-bind:class`**

```html
<div id="app"></div>

<script type="module">
  import {
    html,
    classMap,
    signal
  } from "/resources/assets/js/reactive/component/component.js";

  const active = signal(true);

  const view = html`
    <div r-bind:class=${() => classMap({
      card: true,
      active: active()
    })}>
      Card
    </div>
  `;

  document.getElementById("app").appendChild(view);
</script>
```

---

### **Example 2 — With `h()` and `bind:class`**

```js
import {
  h,
  classMap,
  signal
} from "/resources/assets/js/reactive/component/component.js";

const visible = signal(true);

const node = h(
  "div",
  {
    "bind:class": () => classMap({
      panel: true,
      hidden: !visible()
    })
  },
  "Panel"
);
```

---

# **8.6 Gotchas**

> **Warning**
>
> `classMap()` does **not** make plain `h({ class: ... })` object syntax work.
>
> For object/array class binding with `h()`, use:
>
> * `"bind:class": ...`
>
> not:
>
> * `class: ...`

---

# **9. `styleMap`**

# **9.1 What `styleMap` is**

`styleMap()` is the style equivalent of `classMap()`.

It is a nullish-safe pass-through helper for style binding values.

---

# **9.2 Signature**

```js
styleMap(value)
```

```js
styleMap(
  value: Record<string, string | number> | string | null | undefined
) => Record<string, string | number> | string
```

---

# **9.3 Exact Behavior**

| Input                | Output                   |
| -------------------- | ------------------------ |
| `null` / `undefined` | `{}`                     |
| anything else        | original value unchanged |

---

# **9.4 Examples**

### **Example 1 — With `html()` and `r-bind:style`**

```html
<div id="app"></div>

<script type="module">
  import {
    html,
    styleMap,
    signal
  } from "/resources/assets/js/reactive/component/component.js";

  const dim = signal(false);

  const view = html`
    <div r-bind:style=${() => styleMap({
      opacity: dim() ? 0.5 : 1,
      padding: "1rem"
    })}>
      Styled box
    </div>
  `;

  document.getElementById("app").appendChild(view);
</script>
```

---

### **Example 2 — With `h()` and `bind:style`**

```js
import {
  h,
  styleMap,
  signal
} from "/resources/assets/js/reactive/component/component.js";

const large = signal(true);

const node = h(
  "div",
  {
    "bind:style": () => styleMap({
      fontSize: large() ? "20px" : "14px",
      lineHeight: 1.4
    })
  },
  "Adaptive text"
);
```

---

# **9.5 Gotchas**

* `styleMap()` does not serialize objects into CSS text by itself
* `styleMap()` does not normalize property casing
* plain `style: { ... }` in `h()` is not the documented object-style path here
* for object styles in `h()`, use `"bind:style"`

---

# **10. Default Export**

# **10.1 What the default export is**

The module’s default export is a **frozen namespace object** that mirrors the named exports.

Its purpose is ergonomics, not new behavior.

That means:

* it does not add hidden methods
* it does not wrap the individual APIs
* it is simply a stable object containing the same public surfaces

Because it is frozen, treat it as **read-only**.

---

# **10.2 Namespace Contents**

The default export contains these groups of APIs:

| Category             | Keys                                                                                                                                                               |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Templating & helpers | `html`, `h`, `compileAll`, `bind`, `classMap`, `styleMap`                                                                                                          |
| Component APIs       | `createComponent`, `component`, `mount`, `unmount`, `styleScope`, `slot`                                                                                           |
| Plugin APIs          | `registerPlugin`, `usePlugin`                                                                                                                                      |
| Reactivity interop   | `signal`, `computed`, `effect`, `batch`, `onCleanup`                                                                                                               |
| SSR                  | `renderToString`, `renderWebComponentToString`                                                                                                                     |
| Web Components       | `defineWebComponent`, `defineBladeComponent`, `defineWebComponents`, `getWebComponent`, `hydrateWebComponents`, `createWebComponentClass`, `defineSuspenseElement` |

This chapter documents the first group in detail.
The rest are covered in later chapters.

---

# **10.3 Namespace Import Example**

```js
import RNR from "/resources/assets/js/reactive/component/component.js";

const count = RNR.signal(0);

const button = RNR.h(
  "button",
  {
    on: {
      click: () => count.set(count() + 1)
    }
  },
  () => `Count: ${count()}`
);

document.body.appendChild(button);
```

---

# **10.4 When to use the default export**

Use it when you want:

* one compact namespace in a script-heavy environment
* browser-global-like ergonomics without relying on globals
* a convenient API bag for demos, prototypes, and glue code

Prefer named imports when you want:

* clearer dependency visibility
* best tree-shaking readability
* a more explicit application code style

---

# **10.5 Browser Global Bridge**

The same frozen API object is also used for the guarded browser-global attach.

In a real browser document, the entry module attempts to expose:

```js
globalThis.RawNodeReactive.component
```

### **Behavioral guarantees from the entry file**

* guarded by `typeof document !== "undefined"`
* skipped on SSR / Node import paths
* never throws intentionally
* only defines `RawNodeReactive.component` when it is missing or effectively empty
* writes the frozen API object

So the browser-global bridge is:

### **additive**

### **guarded**

### **idempotent enough for practical use**

---

### **Example**

```html
<script type="module">
  import "/resources/assets/js/reactive/component/component.js";

  const API = globalThis.RawNodeReactive.component;
  const node = API.h("p", {}, "Hello from the browser namespace");

  document.body.appendChild(node);
</script>
```

---

# **11. Common Mistakes in This Layer**

| Symptom                                                                     | Cause                                                        | Fix                                                           |
| --------------------------------------------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------- |
| `classMap({ active: true })` became `"[object Object]"` on an `h()` element | used plain `class:` prop with an object                      | use `"bind:class"` or a static class string                   |
| `styleMap({ color: "red" })` became `"[object Object]"`                     | used plain `style:` prop with an object                      | use `"bind:style"` or a CSS string                            |
| `compileAll(document, ctx)` did nothing                                     | current runtime accepts only `Element` or `DocumentFragment` | use `document.body` or a container element                    |
| `false` showed up in the DOM                                                | `false` is rendered as text in this layer                    | use `null` or `undefined` to render nothing                   |
| `<div class="${...}">` behaved strangely or was not bound                   | only `r-*` attribute holes are specially recognized          | use `r-bind:class`, other directive bindings, or `h()`        |
| raw HTML was escaped                                                        | `html()` escapes by default                                  | use the lower-level `htmlUnsafe()` path only for trusted HTML |
| reactive object class/style did not work in plain `h()` props               | `h()` does not special-case object `class`/`style` props     | route those values through `"bind:class"` / `"bind:style"`    |

---

# **12. Summary**

This chapter covers the **templating face** of `component/component.js`.

The key truths are:

* `html()` is a DOM template builder with cached template plans, live holes, and deferred compile passes
* `h()` is a deliberately small imperative element factory
* `compileAll()` is the subtree rescan/rebind utility and returns cleanup
* `bind()` only normalizes getter shape
* `classMap()` and `styleMap()` are intentionally tiny pass-through helpers
* the default export is a **frozen convenience namespace**, not a separate runtime

The most important practical rules to remember are:

### **Use `html()` for declarative template blocks**

### **Use `h()` for small imperative element creation**

### **Use `compileAll()` after manual DOM insertion or mutation**

### **Use `bind:class` / `bind:style` for map-based class/style binding**

### **Do not assume plain attribute interpolation is universally supported in `html()`**

### **Do not assume helper names imply heavy normalization**

That exactness is a strength.

The surface stays small, predictable, and easy to reason about.

---

Reply: “Begin Chapter 4” to continue.

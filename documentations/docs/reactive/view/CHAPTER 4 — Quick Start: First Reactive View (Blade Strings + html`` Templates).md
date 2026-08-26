# **RawNode Reactive — `resources/assets/js/reactive/renderer/view.js` Documentation**

## **CHAPTER 4 — Quick Start: First Reactive View (Blade Strings + html`` Templates)**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter gets you to a **working, reactive UI** in the browser using:

* **`view(templateStr, ctx)`** → Blade-like strings (`{{ }}`, `@if`, `@foreach`, `rn-*`, `@click`, `:bind`)
* **`html\`...``** → template-literal DOM builder with reactive “holes” (text/node holes + attribute holes)

Everything below is grounded strictly in the module source. 

---

# **2. Minimal Browser Setup**

## **2.1 The smallest working page (ES Modules, no build step)**

> Note
> The import path depends on how you serve `resources/assets/…` in your app. The example uses an absolute path that matches the module location you provided.

```html
<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>RawNode Reactive View — Quick Start</title>
  </head>
  <body>
    <div id="app"></div>

    <script type="module">
      import { createSignal, view } from "/resources/assets/js/reactive/renderer/view.js";

      const [count, setCount] = createSignal(0);

      const template = `
        <div>
          <button @click="setCount(c => c + 1)">+</button>
          <button @click="setCount(c => c - 1)">-</button>

          <p>Count: {{ count }}</p>
        </div>
      `;

      const node = view(template, { count, setCount });
      document.querySelector("#app").append(node);
    </script>
  </body>
</html>
```

### **Expected behavior**

* The `<p>` text updates automatically when you click `+` / `-`.
* No manual DOM updates.
* No virtual DOM.

✅ Confirmed: `{{ count }}` unwraps functions (signals) by calling them inside a reactive effect.
✅ Confirmed: `@click="..."` registers an event listener and runs the expression with your `ctx` variables available.

---

# **3. Quick Start Using `view()` (Blade-Like Strings)**

## **3.1 What `view()` actually returns**

`view(templateStr, ctx)` returns:

* On the **server (no `document`)**: a **string** (the transpiled template)
* In the **browser**: a **DOM Node** if there’s 1 root child, otherwise a **DocumentFragment**

✅ Confirmed: `view()` returns the transpiled string immediately if `typeof document === 'undefined'`.
✅ Confirmed: browser mode builds a `<template>`, clones it, then binds directives/effects.

---

## **3.2 “Hello, reactivity” (Interpolation + event)**

```js
import { createSignal, view } from "/resources/assets/js/reactive/renderer/view.js";

const [name, setName] = createSignal("Ada");

const ui = view(
  `
    <section>
      <h1>Hello {{ name }}</h1>

      <button @click="setName('Grace')">Set to Grace</button>
      <button @click="setName(n => n + '!')">Add !</button>
    </section>
  `,
  { name, setName }
);

document.querySelector("#app").append(ui);
```

### Why this works

* `{{ name }}` evaluates to the `name` getter function from context
* The renderer **unwraps** functions by calling them (`name()`) inside a `createEffect(...)`
* Calling `setName(...)` triggers signal subscribers → effects re-run → DOM updates

---

## **3.3 Conditional rendering in 15 seconds (`@if`)**

```js
import { createSignal, view } from "/resources/assets/js/reactive/renderer/view.js";

const [open, setOpen] = createSignal(false);

const ui = view(
  `
    <div>
      <button @click="setOpen(v => !v)">
        Toggle
      </button>

      @if (open)
        <p rn-show="open">Now you see me.</p>
      @endif
    </div>
  `,
  { open, setOpen }
);

document.querySelector("#app").append(ui);
```

✅ Confirmed: `@if (cond)` is transpiled to `<template rn-if="cond">...</template>` and then bound reactively.

> Warning
> The current implementation creates reactive effects when the `@if` block is first shown, but the module **does not expose a disposer/stop API for effects**.
> Practically: toggling visibility won’t “stop” the effects created inside that subtree; it removes nodes from the DOM, but effects remain alive in memory. (This is addressed more deeply in later chapters.)

---

# **4. Quick Start Using `html\`...`` (Template-Literal DOM)**

If you prefer **no Blade-like parsing** (no `@if`, no `@foreach`, no `{{ }}`), `html\`...`` gives you:

* Real DOM nodes (client)
* Strings (SSR)
* Reactive interpolation via functions/signals

## **4.1 Minimal `html\`...`` counter**

```html
<div id="app"></div>

<script type="module">
  import { createSignal, html } from "/resources/assets/js/reactive/renderer/view.js";

  const [count, setCount] = createSignal(0);

  const ui = html`
    <div>
      <button onclick=${() => setCount(c => c + 1)}>+</button>
      <button onclick=${() => setCount(c => c - 1)}>-</button>

      <p>Count: ${count}</p>
    </div>
  `;

  document.querySelector("#app").append(ui);
</script>
```

✅ Confirmed: when you interpolate a function (like `count`) into a node-hole, `html` binds it with `createEffect` and replaces the DOM content at that marker.

---

## **4.2 Attribute holes vs node holes (mental shortcut)**

In `html\`...`` templates:

* **Node hole**: `${value}` placed in content position
* **Attribute hole**: `${value}` placed immediately after an `attr=` boundary

Examples:

```js
import { createSignal, html } from "/resources/assets/js/reactive/renderer/view.js";

const [enabled, setEnabled] = createSignal(true);

const ui = html`
  <button disabled=${() => !enabled()}>
    Disabled when enabled=false
  </button>

  <div>
    Status: ${() => (enabled() ? "enabled" : "disabled")}
  </div>
`;
```

✅ Confirmed behavior:

* For attribute holes: if the value is a function → it becomes reactive, and the attribute is added/removed
* For node holes: arrays become multiple nodes; Nodes insert directly; strings become Text nodes

---

# **5. Blade-Style Feature Cheat Sheet (First Day Usability)**

This is the **quick-start** cheat sheet for the Blade-like string renderer (`view()`).

| Syntax                                     |                      What it does | Reactive? | Notes                                                            |
| ------------------------------------------ | --------------------------------: | --------: | ---------------------------------------------------------------- |
| `{{ expr }}`                               | Inserts text (or swaps in a Node) |         ✅ | Functions are auto-unwrapped (`val()`), errors log + become `""` |
| `@if (cond)` … `@endif`                    | Conditional subtree mount/unmount |         ✅ | `cond` can be function; auto-unwrapped                           |
| `@foreach (list as $item)` … `@endforeach` |          Repeats subtree per item |         ✅ | `list` can be function; auto-unwrapped; non-arrays become `[]`   |
| `rn-show="expr"`                           |           Toggles `style.display` |         ✅ | `expr` can be function; auto-unwrapped                           |
| `rn-html="expr"`                           |               Assigns `innerHTML` |         ✅ | **Unsafe** with untrusted content                                |
| `rn-model="expr"`                          |             Two-way input binding |         ✅ | Requires a callable getter/setter function (explained below)     |
| `@click="expr"`                            |               Adds event listener |       n/a | Expression-only (not a statement block); `$event` is available   |
| `:attr="expr"`                             |       Binds attributes/properties |         ✅ | `:value` and `:checked` bind as DOM properties                   |

---

# **6. The `ctx` Object Rules (So Your Expressions Actually Work)**

## **6.1 Context keys become variables**

The renderer evaluates expressions by generating a function like:

```js
new Function(...keys, `return (${expr});`)
```

Where `keys` come from your `ctx` object.

### **Rules**

✅ Confirmed:

* Only keys that look like valid JS identifiers are included:
  `^[A-Za-z_$][A-Za-z0-9_$]*$`
* Each key is added **once** (duplicates ignored)
* Every key is **aliased in both directions**:

  * `ctx.user` makes `$user` available
  * `ctx.$user` makes `user` available

Practical examples:

```js
const ctx = {
  user: { name: "Ada" },    // exposes user and $user
  $role: "admin",           // exposes $role and role
  "not-valid-key!": 123     // ignored (not a valid identifier)
};
```

---

## **6.2 Event handlers are expressions (not statement blocks)**

An event directive is compiled as:

```js
new Function(...keys, "$event", `return (${handlerExpr});`)
```

So these work:

```html
<button @click="setCount(c => c + 1)">+</button>
<button @click="console.log($event.type)">Log</button>
```

But if you need multiple statements, wrap them in an IIFE:

```html
<button @click="(() => { setCount(c => c + 1); console.log('clicked'); })()">
  Multi-step
</button>
```

---

# **7. Two-Way Binding Quick Start (`rn-model`)**

## **7.1 The important detail: `rn-model` expects a callable getter/setter**

Inside `rn-model`, the code:

* **Writes** by calling `signal(newVal)`
* **Reads** by calling `signal()` inside a reactive effect

So your model binding must be a function that supports **both** call shapes:

* `model()` → get
* `model(next)` → set

### **Recommended pattern: wrap a `[get, set]` signal pair**

```js
import { createSignal, view } from "/resources/assets/js/reactive/renderer/view.js";

const [name, setName] = createSignal("Ada");

// A callable model function: getter when no args, setter when args present
function nameModel(v) {
  if (arguments.length) setName(v);
  return name();
}

const ui = view(
  `
    <div>
      <input rn-model="nameModel" />
      <p>Hello {{ nameModel }}</p>
    </div>
  `,
  { nameModel }
);

document.querySelector("#app").append(ui);
```

> Tip
> This “callable model” shape is the safest way to use `rn-model` with the current module, because `createSignal()` itself returns a tuple, not a single combined accessor.

---

# **8. SSR Quick Start (What Works Today)**

This module includes **two different SSR stories**, and it’s important not to mix them up.

## **8.1 `html\`...`` is SSR-capable**

✅ Confirmed: `html\`...``returns a **string** when`document` is not available, and it automatically unwraps function values.

Example (Node/server):

```js
import { createSignal, html, renderToString } from "/resources/assets/js/reactive/renderer/view.js";

const [count] = createSignal(5);

const out = renderToString(() => html`
  <div>SSR Count: ${count}</div>
`);

console.log(out); // "<div>SSR Count: 5</div>"
```

✅ Confirmed: SSR strips event handler interpolations at attribute boundaries (it detects `on...=` and replaces the interpolated value with `""`).

---

## **8.2 `view(templateStr)` on the server returns a transpiled skeleton**

✅ Confirmed: `view()` returns `transpile(templateStr)` when there is no `document`.

That means:

* You get `<rn-text data-expr="..."></rn-text>` placeholders
* You get `<template rn-if="...">` blocks
* You do **not** get evaluated HTML from those expressions on the server

> Note
> `view()` is “SSR-safe” in the sense that it won’t crash without `document`, but it is not a full server-side evaluator in this module version.

---

# **9. Quick Start Gotchas (Read Once, Save Hours)**

## **9.1 `rn-html` is unsafe by design**

✅ Confirmed: `rn-html` assigns directly to `node.innerHTML`.

If `expr` contains untrusted content, this is an XSS risk.

**Safe-by-default option:** prefer `{{ expr }}` which inserts text nodes (stringified) rather than HTML.

---

## **9.2 Key your `@foreach` rows for stable updates**

The list renderer uses `reconcile(...)`, which prefers keys like:

* `wire:key`
* `data-key`
* `id`

✅ Confirmed: default key lookup checks `wire:key`, `data-key`, then `node.id`.

Example:

```html
@foreach (users as $user)
  <div :data-key="$user.id">
    {{ $user.name }}
  </div>
@endforeach
```

This keeps DOM reuse stable when the array order changes.

---

## **9.3 Heads-up: `childrenOnly` is passed, but not implemented**

Inside `@foreach`, the module calls:

```js
reconcile(listContainer, newNodes, { childrenOnly: true })
```

✅ Confirmed: the `reconcile()` implementation in this file only reads `options.getNodeKey` and does not reference `childrenOnly`.

Practical implication: `reconcile` may also morph attributes/styles on the container element (not just children). If your container relies on specific inline styles/attrs, make sure the “to” node carries them too.

---

# **10. Summary**

You now have two production-friendly ways to render reactive UI using this module:

1. **`view()`** for Blade-like strings with directives (`{{ }}`, `@if`, `@foreach`, `rn-*`, `@click`, `:bind`)
2. **`html\`...``** for direct DOM templating with reactive holes (and better SSR behavior)

Next, we’ll start the **exhaustive public API reference**, with precise signatures, behaviors, edge cases, and runtime notes.

---

Reply: **“Begin Chapter 5”** to continue.

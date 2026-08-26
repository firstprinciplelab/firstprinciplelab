# **RawNode Reactive View — resources/assets/js/reactive/renderer/view.js Documentation**

## **CHAPTER 12 — FAQ**

*(Production-Grade, Enterprise-Level Documentation)*

---

> ✅ **Code-truth guarantee:** Every answer below is derived directly from `resources/assets/js/reactive/renderer/view.js` as provided. 

---

# **1. FAQ Overview**

This FAQ focuses on the real-world questions that show up when you ship `view.js` into production:

* **Rendering:** `view()` vs `html`` `, SSR output, Node insertion, whitespace quirks
* **Reactivity:** how unwrapping works, why functions may run, cleanup expectations
* **Directives:** `{{ }}`, `@if`, `@foreach`, `rn-model`, `rn-show`, `rn-html`, `@click`, `:bind`
* **Morphing:** what `reconcile()` does / doesn’t preserve
* **Security:** what is (not) sanitized, what is “safe by default”

---

# **2. FAQ — View Rendering, Reactivity, and Directives**

## **2.1 “What’s the difference between `view()` and `html`` `?”**

**Answer: they solve different problems.**

* `view(templateStr, context)` is a **Blade-like** template string renderer:

  * Transpiles `{{ }}`, `@if/@endif`, `@foreach/@endforeach`
  * Walks the DOM and binds directives (`rn-model`, `rn-show`, `rn-html`, `@event`, `:bind`)
  * Runs reactive updates via `createEffect()` when expressions depend on signals/functions


* `html\`...`` is a **tagged template engine**:

  * On **server**: returns a string (and unwraps function values)
  * On **client**: returns DOM nodes with marker-based binding
  * Binds attributes and node holes without the Blade-like directive syntax


**Rule of thumb**

* Use **`view()`** when you want Blade-like ergonomics (`@if`, `@foreach`, `{{ expr }}`).
* Use **`html`` `** when you want a “JS-first” template style (interpolations as values/nodes).

---

## **2.2 “Does `view()` work in SSR (Node)?”**

**Answer: partially — it returns *transpiled markup string* only.**

If `document` is not available:

```js
const out = view("<p>Hello {{ name }}</p>", { name: "Ada" });
// SSR result is a STRING (transpiled), not evaluated DOM.
```

In SSR mode, `view()` does:

1. `transpile(templateStr)` (replaces Blade syntax with `<rn-text>` / `<template rn-if>` / `<template rn-foreach>`)
2. Immediately returns the transpiled HTML string


So **it does not evaluate expressions** on the server in this implementation.

If you need SSR “final HTML”, use `renderToString()` + `html`` ` style rendering (or another SSR renderer), not `view()` alone. 

---

## **2.3 “Why does `{{ someFunction }}` run my function?”**

**Answer: because `view()` intentionally unwraps functions by calling them.**

In multiple places, `view()` does:

* Interpolation: `if (typeof val === 'function') val = val();`
* `rn-show`: unwraps if function
* `rn-html`: unwraps if function
* `:bind`: unwraps if function


That means **any expression evaluating to a function** is treated as “signal-like getter”.

### Best practice

Only return functions that are safe to call with **no arguments**, e.g.:

```js
const [count, setCount] = createSignal(0);

view("<p>{{ count }}</p>", { count }); // ✅ count() is safe
```

### Anti-pattern

Don’t interpolate “imperative” functions:

```js
function doDangerousThing() { /* side effects */ }

view("<p>{{ doDangerousThing }}</p>", { doDangerousThing }); // ⚠️ will be invoked
```

---

## **2.4 “Can interpolation (`{{ }}`) insert real DOM Nodes?”**

**Answer: yes — if the evaluated result is a `Node`, it swaps into the DOM.**

`RN-TEXT` placeholders are replaced with a `TextNode` initially, then inside an effect:

* If value is a `Node`, it replaces the current node
* Otherwise it updates the text node’s `nodeValue`


### Example: returning a node

```js
const makeNode = () => {
  const el = document.createElement("strong");
  el.textContent = "I am a real node";
  return el;
};

document.body.appendChild(
  view("<p>{{ makeNode }}</p>", { makeNode })
);
```

> Note: returning a *new* Node every time can cause frequent replacements. Prefer reusing nodes if possible.

---

## **2.5 “How do I make both `$user` and `user` work in expressions?”**

**Answer: the evaluator automatically aliases both directions.**

`buildEvalArgs(context)` adds keys/values such that:

* `ctx.user` makes `$user` available
* `ctx.$user` makes `user` available


So these both work:

```js
view("<p>{{ user.name }}</p>", { user: { name: "Ada" } });
view("<p>{{ $user.name }}</p>", { user: { name: "Ada" } });
```

And inside `@foreach`, the item context is explicitly duplicated in both forms as well. 

---

## **2.6 “Is `evaluate(expr, context)` sandboxed?”**

**Answer: no — it uses `new Function(...)` and is not a sandbox.**

`evaluate` compiles:

```js
new Function(...keys, `return (${expr});`)
```

So expressions can access:

* provided context bindings
* global scope (e.g., `Math`, `Date`, etc.)
* and anything reachable in runtime scope

It catches errors, logs, and returns `""` on failure. 

> Warning: Do **not** feed untrusted templates/expressions into `view()` unless you treat it as executing code.

---

## **2.7 “Why does `@if` sometimes wrap multiple nodes in a `<div>`?”**

**Answer: because template content can contain multiple top-level nodes.**

When `@if` becomes `<template rn-if="...">...</template>`:

* If the cloned content has **one child**, that becomes the inserted node
* Otherwise, it creates a `<div>`, appends the content, and inserts the wrapper


### Implication

If you care about exact DOM structure, keep `@if` blocks to a single root node.

---

## **2.8 “Why aren’t my `@foreach` list items reactive / why don’t events fire?”**

**Answer: because `@foreach` builds a bound subtree, then `reconcile()` clones it again — and cloning does not preserve `addEventListener` listeners or reactive effects.**

Inside `@foreach` effect:

1. It creates `clone = node.content.cloneNode(true)`
2. It calls `bind(clone, itemContext)` to attach effects/listeners into that clone
3. It appends the clone into `newNodes`
4. Then it calls `reconcile(listContainer, newNodes, ...)`


But in `reconcile()`, when inserting new nodes, it does:

* `const clone = curTo.cloneNode(true);`
* then `morphEl(clone, curTo)` which copies **some properties** (like `onclick`) but not listeners attached with `addEventListener()`


### Practical result (✅ confirmed from code)

* DOM structure appears
* but bindings attached to the original `curTo` nodes may not exist on the inserted clones

### Workarounds (within current implementation)

* Prefer list rendering patterns that **don’t clone bound nodes** (e.g., build list directly in-place).
* If you control the runtime, adjust the renderer strategy so inserted nodes are **moved**, not cloned, or re-run `bind()` after insertion.

> Note: This is an implementation detail of this specific bundled `view.js`. If you later swap in a different reconciler or a revised `@foreach` strategy, this behavior may change.

---

## **2.9 “What is the `childrenOnly: true` option passed into `reconcile()`?”**

**Answer: in this file, it is currently unused.**

`@foreach` calls:

```js
reconcile(listContainer, newNodes, { childrenOnly: true });
```

But `reconcile(fromNode, toNodeOrHtml, options)` only reads:

* `options.getNodeKey` (or default key getter)

There is no `childrenOnly` logic in `reconcile()` in this file. 

### Implication

`reconcile()` will also morph attributes/styles between the two roots, not just children.

---

## **2.10 “How does keyed morphing work? How do I keep list items stable?”**

**Answer: `reconcile()` uses a key function that reads:**

* `wire:key`
* or `data-key`
* or `id`


So you can stabilize nodes like:

```html
<li wire:key="user-42">...</li>
<!-- or -->
<li data-key="user-42">...</li>
<!-- or -->
<li id="user-42">...</li>
```

**What it buys you**

* Node reuse/moves instead of remove+insert
* Less DOM churn during updates

---

## **2.11 “Is `rn-html` safe? Does it sanitize?”**

**Answer: it does not sanitize — it assigns directly to `innerHTML`.**

`rn-html="expr"` runs an effect:

* evaluates expression
* unwraps if function
* assigns `node.innerHTML = htmlContent`


> Warning: Only bind trusted HTML. If you must render user content, sanitize before returning it.

---

## **2.12 “Why did my whitespace disappear?”**

**Answer: both `view()` and `html`` ` remove empty text nodes at the root level.**

After binding, they run a cleanup:

* For each `childNode`:

  * if it’s a text node (`nodeType === 3`) and `!nodeValue.trim()`, it’s removed. 

This is intentional to avoid template indentation producing stray text nodes.

---

## **2.13 “How should I use `rn-model` with `createSignal()`?”**

**Answer: you usually need a small adapter, because `createSignal()` returns `[read, write]`, but `rn-model` expects a single function it can both call for reads and call with a value for writes.**

`rn-model` behavior:

* On input, it calls `signal(newVal)` (it assumes the target is callable as a setter)
* In an effect, it tries to read `signal()` (it assumes callable as a getter)


### Adapter pattern (recommended)

```js
const [name, setName] = createSignal("");

// Adapter supports:
// - model()        -> read
// - model("Ada")   -> write
function nameModel(v) {
  if (arguments.length) setName(v);
  return name();
}

const tpl = `<input rn-model="nameModel"><p>{{ name }}</p>`;
document.body.appendChild(view(tpl, { name, nameModel }));
```

This matches what `rn-model` actually does.

---

## **2.14 “When do `onCleanup()` and `onMount()` run?”**

**Answer:**

* `onCleanup(fn)` registers cleanup functions **for the currently running effect** (warns if called outside reactive context). Cleanups run before the effect re-runs. 
* `onMount(fn)` schedules `fn` with `setTimeout(fn, 0)` **only when `window` exists** (browser-only guard). 

### Example

```js
createEffect(() => {
  const id = setInterval(() => console.log("tick"), 1000);

  onCleanup(() => clearInterval(id)); // ✅ will run before re-run
});

onMount(() => {
  console.log("Mounted (browser only)");
});
```

---

# **3. Summary**

* `view()` is Blade-like and reactive, but **SSR returns transpiled strings**.
* Any value that is a **function** is treated as a “getter” and may be invoked automatically.
* `rn-html` is **unsafe by default** (direct `innerHTML`).
* `@foreach` + `reconcile()` currently has real-world pitfalls due to **cloning bound nodes**.
* The evaluator is **not sandboxed**—treat templates as code.

---

Reply: **“Begin Chapter 13”** to continue.

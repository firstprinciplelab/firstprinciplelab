# **RawNode Reactive View — `resources/assets/js/reactive/renderer/view.js` Documentation**

## **CHAPTER 15 — Template Syntax & Expression Semantics (Blade-like `view()` Engine)**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter is a **precise reference** for RawNode Reactive View’s **Blade-like template syntax** and **runtime expression semantics**, as implemented by:

* `transpile()` (Blade-ish → internal markers)
* `evaluate()` + `buildEvalArgs()` (expression runtime)
* `bind()` (DOM binding layer for directives and interpolation)
* `view()` (SSR-safe wrapper that returns either a string or DOM nodes)

It’s the chapter you come back to when you need to answer questions like:

* “Why does `{{ user }}` work but `{{ user.name }}` throws?”
* “How are `$user` and `user` both available?”
* “What exactly does `rn-model` expect?”
* “How do I key a `@foreach` list so reconcile can reuse DOM nodes?”

✅ Confirmed: everything here is derived directly from the module source. 

---

# **2. Blade-like Syntax: What `transpile()` Recognizes**

RawNode Reactive View supports a **minimal Blade-inspired syntax**, converted into custom nodes/attributes that `bind()` understands.

## **2.1 Supported Constructs**

| Syntax                    | Meaning                 | Transpiled Output                           |
| ------------------------- | ----------------------- | ------------------------------------------- |
| `{{ expr }}`              | Text interpolation      | `<rn-text data-expr="expr"></rn-text>`      |
| `@if (cond)`              | Conditional block start | `<template rn-if="cond">`                   |
| `@endif`                  | Conditional block end   | `</template>`                               |
| `@foreach (list as item)` | Loop block start        | `<template rn-foreach="list" rn-as="item">` |
| `@endforeach`             | Loop block end          | `</template>`                               |

✅ Confirmed. 

---

## **2.2 Syntax Notes and Hard Limits**

### **Interpolation is regex-based, not a real parser**

The transpiler uses regex replacements. That means:

* `{{ ... }}` is matched by a non-greedy `(.+?)`.
* `@if(...)` and `@foreach(... as ...)` also use regex capture groups.

> Warning
> If your expression contains tricky nested parentheses or `}}`-like sequences, behavior may be surprising because this is not an AST parser. The module does not “understand” JavaScript—only regex patterns. 

### **No `@else`, `@elseif`, `@forelse`, `@switch`, etc.**

Only `@if/@endif` and `@foreach/@endforeach` exist in this implementation. Everything else must be modeled using normal expressions and DOM structure. 

---

# **3. Expression Evaluation Model**

Expressions inside:

* `{{ expr }}`
* `rn-if="expr"`
* `rn-foreach="expr"`
* `rn-show="expr"`
* `rn-html="expr"`
* `:attr="expr"`
* event handlers: `@click="expr"`

…are evaluated by:

* `evaluate(expr, context)`

## **3.1 How Context Variables Are Injected**

`evaluate()` builds a `Function` dynamically:

```js
const fn = new Function(...keys, `return (${expr});`);
return fn(...values);
```

Where `keys` and `values` are built by `buildEvalArgs(context)`.

✅ Confirmed. 

---

## **3.2 `$var` and `var` Are Both Available (Automatic Aliasing)**

For each key in `context`:

* If `ctx.user` exists, then `$user` is also injected.
* If `ctx.$user` exists, then `user` is also injected.

This is **bidirectional aliasing**.

### Example

```js
const ctx = {
  user: { name: "Ada" }
};

// In templates, BOTH are valid:
{{ user.name }}
{{ $user.name }}
```

✅ Confirmed. 

---

## **3.3 Only Valid JavaScript Identifiers Become Parameters**

Context keys are only injected if they match:

```
/^[A-Za-z_$][A-Za-z0-9_$]*$/
```

So these **will NOT** be injected as function parameters:

* `user-name`
* `user.name`
* `items[0]`
* `foo bar`

> Note
> You can still access them indirectly (e.g., via an object you inject under a valid identifier), but the keys themselves will not become top-level variables. 

---

## **3.4 Error Behavior**

If expression compilation or execution fails:

* An error is logged to the console:

  * Prefix: `[View] Eval Error in "{{ expr }}":`
  * It logs `e.message`
* The expression result becomes an empty string (`""`).

✅ Confirmed. 

---

# **4. Reactive Unwrapping Rules (Signals-as-Functions Convention)**

A major behavior of this module is:

> If an evaluated value is a function, the renderer often calls it to “unwrap” it.

This is how “signals” are expected to behave in this engine: **functions returning the current value**.

## **4.1 Where Unwrapping Happens**

| Feature             | Unwrap rule                                     |
| ------------------- | ----------------------------------------------- |
| `{{ expr }}`        | If result is `function`, call it: `val = val()` |
| `rn-if="cond"`      | If result is `function`, call it                |
| `rn-foreach="list"` | If result is `function`, call it                |
| `rn-show="expr"`    | If result is `function`, call it                |
| `rn-html="expr"`    | If result is `function`, call it                |
| `:attr="expr"`      | If result is `function`, call it                |

✅ Confirmed. 

---

## **4.2 Where Unwrapping Does NOT Happen**

### **Event handler expressions (`@click="..."`)**

The handler expression is evaluated at event time via `new Function(...keys, "$event", "return (...)")`.

There is **no auto-unwrapping** layer here. If you want to call a signal setter or a method, do it explicitly.

✅ Confirmed. 

### Example: count display + click increment

```js
import { createSignal, view } from "./renderer/view.js";

const [count, setCount] = createSignal(0);

const el = view(`
  <button @click="setCount(c => c + 1)">
    Count: {{ count }}
  </button>
`, { count, setCount });

document.body.appendChild(el);
```

* `{{ count }}` unwraps by calling `count()`
* `@click="setCount(...)"` explicitly calls the setter

✅ Confirmed behavior. 

---

# **5. DOM Return Semantics (What `{{ ... }}` Can Produce)**

## **5.1 Interpolation Can Return a DOM Node**

Inside `{{ expr }}`:

* If the evaluated (and unwrapped) value is a `Node`, it will replace the current node in-place.
* If it is not a `Node`, it becomes text (`String(val)`), with `null/undefined → ""`.

✅ Confirmed. 

### Example: return a DOM node

```js
import { view } from "./renderer/view.js";

const el = view(`<div>Here: {{ makeNode }}</div>`, {
  makeNode: () => {
    const b = document.createElement("b");
    b.textContent = "I am a <b> node";
    return b;
  }
});

document.body.appendChild(el);
```

---

## **5.2 `view()` Return Type (Client vs SSR)**

| Environment                   | Return                                                               |
| ----------------------------- | -------------------------------------------------------------------- |
| Browser (`document` exists)   | `Node` (an `Element` if single root, otherwise a `DocumentFragment`) |
| SSR (`document` is undefined) | **string** (the transpiled HTML string)                              |

✅ Confirmed. 

> Warning
> SSR mode returns the **transpiled** string (with `<rn-text ...>` and `<template rn-if ...>` markers). It does **not** execute expressions server-side. If you need actual SSR evaluation, you must use the module’s `html\```system +`renderToString()` pipeline instead. 

---

# **6. Directive Semantics Reference**

This chapter only documents directives that belong to the **`view()` binder** (not the newer `r-*` directive registry).

## **6.1 `rn-show="expr"`**

* Evaluates `expr`
* If result is a function → calls it
* Sets:

```js
node.style.display = shouldShow ? "" : "none";
```

✅ Confirmed. 

### Example

```js
import { createSignal, view } from "./renderer/view.js";
const [open, setOpen] = createSignal(true);

document.body.appendChild(view(`
  <button @click="setOpen(v => !v)">Toggle</button>
  <div rn-show="open">Now you see me</div>
`, { open, setOpen }));
```

---

## **6.2 `rn-html="expr"`**

* Evaluates `expr`
* If result is a function → calls it
* Assigns directly:

```js
node.innerHTML = htmlContent;
```

✅ Confirmed. 

> Warning (XSS)
> `rn-html` is raw HTML injection. No sanitization is performed here. Treat any untrusted content as unsafe. 

---

## **6.3 `@event="expr"`**

* Attribute name starts with `@`, e.g. `@click`, `@input`, `@keydown`
* Creates a listener:

  * Builds a new `Function` at event time
  * Exposes `$event` inside expression

✅ Confirmed. 

### Example: prevent default

```js
import { view } from "./renderer/view.js";

document.body.appendChild(view(`
  <a href="https://example.com"
     @click="$event.preventDefault(); console.log('blocked nav')">
     Click me
  </a>
`, {}));
```

---

## **6.4 `:attr="expr"`**

* Attribute name starts with `:`
* Real attribute name is `attr.slice(1)`
* Evaluates expression reactively
* If attr is `value` or `checked`, assigns as a property:

```js
node[realName] = val;
```

Otherwise:

```js
node.setAttribute(realName, val);
```

✅ Confirmed. 

> Note
> This binder does not automatically remove attributes for `false/null/undefined`. If you need conditional presence, prefer a ternary that returns `""` or a meaningful value, or use conditional rendering via `@if`. 

---

## **6.5 `rn-model="signalName"`**

`rn-model` is a “two-way” binding directive for form elements.

### What it does

1. It evaluates `signalName` in the context.
2. On user input, it calls:

```js
signal(newVal)
```

3. In a reactive effect, it attempts to read current value by calling:

```js
val = signal()
```

…and writes it into `node.value` or `node.checked`.

✅ Confirmed implementation. 

### Critical semantic requirement

To behave correctly, `rn-model` expects a **dual-mode function**:

* Called with **no arguments** → returns current value
* Called with **one argument** → sets next value

This file does **not** export such a helper automatically; you build it yourself from `createSignal()`.

### Correct pattern (recommended)

```js
import { createSignal, view } from "./renderer/view.js";

const [name, setName] = createSignal("Ada");

// Dual getter/setter wrapper for rn-model:
function nameModel(next) {
  if (arguments.length === 0) return name();
  setName(next);
}

document.body.appendChild(view(`
  <input rn-model="nameModel" />
  <p>Hello, {{ name }}</p>
`, { name, setName, nameModel }));
```

> Tip
> In templates, use `{{ name }}` to display a signal (it will be unwrapped automatically). Use `setName(...)` in event handlers. Use `nameModel` specifically for `rn-model`. 

---

# **7. Keyed Lists and `reconcile()` Integration**

The `@foreach` binder updates list DOM via `reconcile(fromNode, toNode)`.

## **7.1 Keys: How Nodes Are Matched**

`reconcile()` identifies node keys in this priority order:

1. `wire:key` attribute
2. `data-key` attribute
3. `id` attribute (or `node.id`)

✅ Confirmed. 

### Example: stable keyed loop

```js
import { createSignal, view } from "./renderer/view.js";

const [users, setUsers] = createSignal([
  { id: 1, name: "Ada" },
  { id: 2, name: "Linus" }
]);

document.body.appendChild(view(`
  <ul>
    @foreach (users as $user)
      <li :data-key="$user.id">
        {{ $user.name }}
      </li>
    @endforeach
  </ul>

  <button @click="setUsers(u => [...u].reverse())">
    Reverse
  </button>
`, { users, setUsers }));
```

* `:data-key="$user.id"` ensures stable identity across reorders.
* Reconcile will reuse and move existing DOM nodes instead of recreating them.

✅ Confirmed behavior. 

---

## **7.2 Opt-Out: `wire:ignore`**

If an element has `wire:ignore`, reconcile skips morphing it.

Use this when:

* A third-party widget mutates a subtree (date pickers, editors, charts)
* You want reconcile to leave that subtree untouched

✅ Confirmed. 

---

# **8. Edge Cases & Gotchas Matrix (Template Layer)**

| Symptom                                              | Likely Cause                                                                    | Fix                                                                                                       |
| ---------------------------------------------------- | ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `{{ expr }}` renders empty string                    | `evaluate()` caught an error and returned `""`                                  | Check console for `[View] Eval Error...` and ensure context keys are valid identifiers                    |
| `@click="handler()"` throws “handler is not defined” | `handler` not present (or not a valid injected key) in context                  | Provide it in `context` under a valid identifier name                                                     |
| `rn-html` inserts unsafe content                     | `rn-html` uses `innerHTML` directly                                             | Sanitize in your expression before returning HTML                                                         |
| `rn-model` doesn’t update state                      | Bound value isn’t a dual-mode getter/setter function                            | Provide a wrapper: `model(v){ if(args.length) set(v); else return get(); }`                               |
| Loop items reorder but lose identity/state           | No stable key attributes                                                        | Add `:data-key="item.id"` or `:wire:key="item.id"`                                                        |
| List container unexpectedly becomes a normal `<div>` | `@foreach` uses `reconcile(listContainer, newNodes)` which may sync root styles | If you rely on `display: contents`, ensure the “to” node carries it too, or use keys + accept the wrapper |

✅ Confirmed from implementation behavior and reconcile’s attribute/style morphing. 

---

# **9. Summary**

You now have the exact rules for:

* What syntax `view()` supports (`{{ }}`, `@if`, `@foreach`)
* How expression context is built (identifier-only + `$` aliasing)
* Where “function values” are auto-unwrapped (most bindings) vs not (events)
* How to correctly use setters (`@click="setX(...)"`) and `rn-model` (dual wrapper)
* How to key lists so `reconcile()` can reuse DOM nodes

This chapter is the “spec sheet” for writing templates that behave predictably and perform well. 

---

Reply: **“Begin Chapter 16”** to continue.

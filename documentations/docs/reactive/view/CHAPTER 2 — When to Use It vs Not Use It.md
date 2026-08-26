# **RawNode Reactive View — `resources/assets/js/reactive/renderer/view.js` Documentation**

## **CHAPTER 2 — When to Use It vs Not Use It**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. When You Should Use `view()`**

RawNode Reactive View is best when you want **Blade-like templates in the browser** with a **small, predictable directive set**, and you’re happy to treat template expressions as plain JavaScript evaluated against a provided `context`. ✅ Confirmed via `transpile()` (Blade-like transforms) and `evaluate()` (JS expression evaluation).

Use it when you want:

### **1.1 “Small reactive UI blocks” without a build step**

* You have a template string and a context object.
* You want `{{ ... }}` to update automatically using reactive primitives (effects + signals).
* You want a minimal directive set (`@if`, `@foreach`, attribute directives).

✅ Confirmed: `view()` transpiles, creates a `<template>`, clones its content, then calls `bind(...)` to attach reactive effects.

---

### **1.2 Safe-by-default interpolation (Text nodes, not HTML)**

If your expression returns a **string/number/boolean**, it is inserted as a **Text node**. That’s “safe by default” compared to HTML injection.

✅ Confirmed: `RN-TEXT` placeholders are replaced with `document.createTextNode(...)` and updated by an effect, using text node updates (or node replacement when necessary).

> Tip
> Prefer `{{ ... }}` for user-provided data. It renders via Text nodes, which avoids accidental HTML injection.

---

### **1.3 Conditional blocks that *mount and unmount DOM***

Use `@if (...) ... @endif` when you want the block to exist only when the condition is true.

✅ Confirmed: `@if` becomes `<template rn-if="...">`, then `bind()` replaces it with an anchor and conditionally inserts/removes the cloned content.

---

### **1.4 Lists that update via DOM reconciliation (not naive re-render)**

Use `@foreach (...) ... @endforeach` for collections that change over time.

✅ Confirmed:

* The foreach block creates a `listContainer` (`<div style="display: contents">`) and uses an effect to rebuild “to DOM” and then calls `reconcile(listContainer, newNodes, ...)`.
* Reconciliation supports keyed movement using `wire:key`, `data-key`, or `id` as default keys. (Integration point: `reconcile()`’s key function.)

> Tip
> If you are rendering reorderable lists, add a stable key per row (`wire:key="..."` or `data-key="..."`) so `reconcile()` can move nodes instead of replacing them.

---

### **1.5 “Directive attributes” for simple interactivity**

Use these when you want lightweight, template-driven bindings:

* `rn-show="expr"` toggles `display: none` based on a reactive expression. ✅ Confirmed.
* `rn-html="expr"` assigns `innerHTML` from a reactive expression. ✅ Confirmed.
* `@click="..."` / `@input="..."` etc attach event handlers, evaluated with `$event`. ✅ Confirmed.
* `:class="..."`, `:title="..."`, etc bind attributes reactively. ✅ Confirmed.

---

# **2. When You Should *Not* Use `view()`**

RawNode Reactive View is intentionally minimal. It is not trying to be Vue/Svelte/React.

### **2.1 Don’t use it for “full Blade compatibility”**

✅ Confirmed: the transpiler only recognizes:

* `{{ ... }}`
* `@if (...)` and `@endif`
* `@foreach (list as item)` and `@endforeach`

There is **no** evidence in this module of:

* `@else`, `@elseif`
* `@switch`, `@case`
* `@include`, layouts, sections
* Blade escaping modes / filters

If you need those, you need a different layer (server-side Blade, or a richer client compiler).

---

### **2.2 Don’t use it with untrusted templates**

✅ Confirmed: expression evaluation uses `new Function(...keys, 'return (' + expr + ');')`, meaning expressions are executed as JavaScript.

This is great for developer-authored templates, but it is **not safe** for templates or expressions that come from users.

> Warning
> Never evaluate user-supplied template strings or user-supplied expressions with this module. `new Function(...)` executes code.

---

### **2.3 Don’t use `rn-html` for untrusted content**

✅ Confirmed: `rn-html` does `node.innerHTML = htmlContent` with no sanitization.

If `htmlContent` contains attacker-controlled HTML, you have an XSS vector.

> Warning
> Treat `rn-html` as **unsafe by default**. Only use it for trusted HTML (or sanitize before returning).

---

### **2.4 Don’t use it when you need “template-level disposal / unmount cleanup”**

This build’s reactive engine runs effects but does **not** expose a disposer/stop function for `createEffect(...)`.

✅ Confirmed: `createEffect(fn)` constructs an effect, runs it, and returns nothing (no `return` value).

That means:

* Once a template has bound effects, there’s no built-in “unmount” API in the view layer to stop them.
* Removing DOM nodes does not, by itself, imply effect teardown.

> Note
> You *do* have `onCleanup(...)`, but this module’s `bind(...)` logic does not register cleanup hooks for DOM removals; it simply creates effects.

(We’ll cover practical mitigation patterns later in the Troubleshooting + Recipes chapters.)

---

### **2.5 Don’t use it for extremely large lists without keys**

While `@foreach` uses reconciliation, unkeyed list updates can still be costly because the algorithm has to match or insert nodes across children. ✅ Confirmed: the reconciler prioritizes key matches, otherwise falls back to node-name reuse or inserts clones.

If you’re rendering 1,000+ items and frequently reordering:

* **Key every row** (`wire:key`, `data-key`, or `id`) to help `reconcile()` reuse/move nodes.

---

# **3. A Practical “Decision Checklist”**

Use this as a quick filter before committing to RawNode Reactive View.

| Decision Point                                                  |  Use `view()` |           Avoid `view()` |
| --------------------------------------------------------------- | ------------: | -----------------------: |
| You want Blade-like `{{ }}`, `@if`, `@foreach` in the browser   |             ✅ |                          |
| You want safe-by-default interpolation (Text nodes)             |             ✅ |                          |
| You need full Blade feature parity (`@else`, includes, layouts) |               |                        ✅ |
| Your templates or expressions might be user-controlled          |               |       ✅ (`new Function`) |
| You need built-in unmount/dispose for template bindings         |               | ✅ (no disposer returned) |
| You want to render trusted HTML fragments                       | ✅ (`rn-html`) |                          |
| You want to render untrusted HTML                               |               |                        ✅ |

---

# **4. “Fit” Inside RawNode Reactive**

This module is designed to sit naturally between:

### **4.1 Reactive values → template expressions**

Expressions are evaluated with a “context arg list” built from the context object, including `$alias` support.

✅ Confirmed:

* Context keys are filtered to valid JS identifiers.
* Each key gets a `$key` alias (and vice versa).

This is what makes both syntaxes work:

```js
view(`<p>{{ user.name }}</p><p>{{ $user.name }}</p>`, { user });
```

(As long as `user` is a valid identifier key.)

---

### **4.2 Signals → automatic unwrapping (in multiple places)**

In multiple bindings, the code checks `typeof val === 'function'` and then calls it to unwrap.

✅ Confirmed:

* Text interpolation unwraps functions (`val = val()`).
* `rn-show` and `rn-html` unwrap functions before applying. 
* `@if` and `@foreach` unwrap functions before branching/looping. 

---

### **4.3 Lists → `reconcile()` for patching**

`@foreach` uses `reconcile()` to patch DOM instead of blindly replacing the list container.

✅ Confirmed: `reconcile(listContainer, newNodes, ...)` is called on each list effect run.

---

# **5. SSR / Non-DOM Environments (What You Get and What You Don’t)**

`view()` has a hard environment guard:

* If `document` is not available, `view()` returns the **transpiled HTML string** (with `rn-text` placeholders and template directives), and does **not** evaluate or bind anything. ✅ Confirmed.

This is “SSR-safe” in the sense that it won’t crash in Node, but it is **not** “SSR-rendered values” by itself.

> Note
> If you want string SSR output with evaluated expressions, you’ll typically use `html\```+`renderToString(...)`(different submodule in the same build).`view()`alone returns the transpiled form when`document` is missing.

---

# **6. Summary**

In plain terms:

* **Use RawNode Reactive View** for **developer-authored** templates that need lightweight directives and reactive updates. ✅ Confirmed by `transpile()` + `bind()` + `createEffect()` usage.
* **Avoid it** for untrusted templates, full Blade parity, or situations where you need built-in teardown semantics. ✅ Confirmed by `new Function` evaluation and the lack of a `createEffect` disposer.

---

Reply: **“Begin Chapter 3”** to continue.

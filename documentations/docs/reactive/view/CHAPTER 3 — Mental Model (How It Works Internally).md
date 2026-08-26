# **RawNode Reactive View — `resources/assets/js/reactive/renderer/view.js` Documentation**

## **CHAPTER 3 — Mental Model (How It Works Internally)**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. What This Chapter Gives You**

This chapter explains **how `view()` actually turns a Blade-like template string into live, reactive DOM**—and how updates propagate from state → effects → DOM changes.

You’ll learn:

* The **two-phase pipeline**: *transpile → bind*
* How expressions are **evaluated** (and what variables exist in scope)
* How the view layer wires **fine-grained reactivity** into text, conditionals, lists, attributes, and events
* How list rendering uses a **DOM morph/reconciliation algorithm** (not a VDOM) and what that implies

Everything here is derived strictly from the module’s source. 

---

# **2. The Big Picture Flow**

At runtime, RawNode Reactive View is a small compiler + binder:

1. **Transpile** a Blade-ish template string into HTML that contains markers (`<rn-text>`, `<template rn-if>`, `<template rn-foreach>`)
2. **Parse** that HTML into real DOM nodes
3. **Bind** those nodes by installing reactive effects that:

   * evaluate expressions against your `context`
   * update DOM when dependencies change

✅ Confirmed behavior: `view(templateStr, context)` calls `transpile()`, then (in the browser) parses into a `<template>`, clones, `bind(root, context)`, trims whitespace-only text nodes, and returns either a single node or a fragment. 

### **2.1 ASCII Pipeline Diagram**

```txt
templateStr (Blade-ish)
   │
   ▼
transpile()
   │   - {{ expr }}        → <rn-text data-expr="expr"></rn-text>
   │   - @if (cond)        → <template rn-if="cond">
   │   - @foreach (xs as x)→ <template rn-foreach="xs" rn-as="x">
   │
   ├─────────────── SSR Guard ───────────────┐
   │   if no document: return html string     │
   └──────────────────────────────────────────┘
   │
   ▼
DOM parse (template.innerHTML) + clone
   │
   ▼
bind(root, context)
   │   - install createEffect() watchers
   │   - attach events / attribute bindings
   │   - reconcile lists
   ▼
Return Node or DocumentFragment
```



---

# **3. Reactive Runtime Model (Signals, Effects, Cleanup)**

Even though this file is “renderer/view.js”, it **includes** the fine-grained reactive engine that the view binder relies on.

## **3.1 Signals: “A value + a subscriber set”**

A signal created by `createSignal(initialValue)` has:

* a private `value`
* a `subscribers: Set<Effect>`
* a getter `read()` that:

  * returns `value`
  * **registers the current running effect** as a subscriber (if an effect is executing)
* a setter `write(next)` that:

  * updates `value`
  * re-runs all subscribed effects

✅ Confirmed: dependency registration happens inside `read()` by attaching the running effect to the signal’s subscriber set, and storing that subscriber set in the effect’s dependency list. 

## **3.2 Effects: “A re-runnable function with dependency cleanup”**

`createEffect(fn)` creates an internal `effect` object with:

* `deps: Set<Set<Effect>>` — the dependency sets this effect is registered in
* `userCleanups: Function[]` — cleanup hooks registered via `onCleanup()`
* `execute()` — runs cleanups, unsubscribes from previous deps, then runs `fn()` with tracking enabled

### **What happens on every re-run**

1. Run the previous pass’s **user cleanups**
2. Remove the effect from all previous signal subscriber sets
3. Push the effect onto a global `context` stack (so signal reads can “see” it)
4. Run the effect body
5. Pop the effect off the stack

✅ Confirmed: effect cleanup happens before each run, and dependency links are rebuilt each run (“dynamic dependency graph”). 

> Note
> This engine is “Solid-style”: **what you read determines what you subscribe to**. If an effect stops reading a signal, it stops being subscribed on the next run.

## **3.3 `onCleanup(fn)` and why it matters in templates**

`onCleanup(fn)` registers `fn` onto the currently running effect.

* If called outside an effect, it warns and does nothing.

✅ Confirmed: `onCleanup()` pushes into `effect.userCleanups` when an effect is running; otherwise logs a warning. 

### **How `view()` benefits**

This is especially relevant for async resources (`createResource`) and any effect that needs “cancel previous work” semantics.

> Important
> The `view()` binder itself creates many effects, but **it does not automatically dispose** them when nodes are removed. (There is no “stop effect” returned by this engine’s `createEffect()`.) ✅ Confirmed by `createEffect()` returning `undefined`. 

## **3.4 `onMount(fn)`**

`onMount(fn)` schedules `fn` via `setTimeout(fn, 0)` **only in the browser** (`typeof window !== 'undefined'`).

✅ Confirmed: `onMount()` is guarded by a window check to avoid SSR execution. 

---

# **4. Template Language Model (Transpile Step)**

The view layer is intentionally simple: it recognizes only a few patterns and rewrites them into DOM-friendly markers.

## **4.1 Interpolation: `{{ expr }}` → `<rn-text data-expr="...">`**

* Every interpolation becomes a custom element placeholder:

  * `data-expr` holds the expression string
  * double quotes in the expression are HTML-escaped (`&quot;`) during transpile

✅ Confirmed: interpolation uses a regex replacement and emits `<rn-text data-expr="...">`. 

## **4.2 Conditionals: `@if (...) ... @endif`**

* `@if (cond)` becomes `<template rn-if="cond">`
* `@endif` becomes `</template>`

✅ Confirmed: transpiler rewrites `@if`/`@endif` into a `<template>` with `rn-if`. 

## **4.3 Loops: `@foreach (list as item) ... @endforeach`**

* `@foreach (list as item)` becomes:

  * `<template rn-foreach="list" rn-as="item">`
* `@endforeach` becomes `</template>`

✅ Confirmed: transpiler rewrites `@foreach`/`@endforeach` into a `<template>` with `rn-foreach` + `rn-as`. 

> Note
> This module does not implement other Blade directives (like `@else` / `@elseif`) in the transpiler. ✅ Confirmed: only the listed regex replacements exist. 

---

# **5. Expression Evaluation Model**

Every directive ultimately evaluates JavaScript expressions against a provided `context` object.

## **5.1 Context-to-Expression Binding (`buildEvalArgs`)**

To evaluate an expression, the module builds:

* `keys: string[]` (argument names)
* `values: any[]` (argument values)

It only includes keys that match a valid JS identifier pattern:

```txt
^[A-Za-z_$][A-Za-z0-9_$]*$
```

✅ Confirmed: invalid identifiers are skipped; duplicates are prevented. 

## **5.2 `$` aliasing: both directions**

For each context key:

* If you provide `user`, you also get `$user`
* If you provide `$user`, you also get `user`

This makes template expressions tolerant of Blade-like `$variable` style.

✅ Confirmed: aliasing is explicitly applied both ways when building eval args. 

## **5.3 Evaluation is `new Function(...)`**

`evaluate(expr, context)` does:

* `new Function(...keys, 'return (' + expr + ');')`
* runs it with `...values`
* on error: logs and returns an empty string

✅ Confirmed: errors are caught; message is logged; return is `""`. 

> Warning
> Because expressions run through `new Function`, templates/expressions must be **developer-authored**, not user-provided. (Security details are covered later in the dedicated Security chapter.)

---

# **6. Binding Model (How Directives Become Live DOM)**

After parsing the transpiled HTML into DOM, `bind(node, context)` walks the tree and attaches behavior.

### **Key idea**

`bind()` is both:

* a **compiler pass** (rewriting markers into real nodes/anchors)
* a **reactive wiring pass** (installing `createEffect()` watchers)

✅ Confirmed: `bind()` detects special nodes, rewrites or attaches listeners, and then recursively binds children. 

## **6.1 Interpolation Nodes (`<rn-text>`)**

When `bind()` sees `<rn-text data-expr="...">`:

1. It replaces the `<rn-text>` element with an initial empty **Text node**
2. It creates an effect:

   * evaluate the expression
   * if the result is a function, it calls it (signal unwrapping)
   * if the result is a `Node`, it replaces the current node with that node
   * otherwise, it stringifies and writes into a Text node

✅ Confirmed: interpolation can render either Text **or** real Nodes, and unwraps function results. 

### **Mental model**

* `{{ expr }}` is “live”: it updates whenever `expr` reads reactive signals inside an effect.
* Returning a DOM `Node` allows “component-like” insertion at interpolation sites.

## **6.2 `@if` blocks (`<template rn-if="cond">`)**

For an `rn-if` template:

* A Text node anchor is inserted before the template
* The template is removed
* An effect runs:

  * evaluate condition (unwrap if function)
  * if truthy and no element currently mounted:

    * clone template content
    * bind it
    * insert it before anchor
  * if falsy and mounted:

    * remove mounted node(s)

✅ Confirmed: `@if` is implemented as mount/unmount around a stable anchor. 

> Note
> If the `@if` template produces multiple root nodes, the binder wraps them in a `<div>` and mounts that wrapper. ✅ Confirmed. 

## **6.3 `@foreach` blocks (`<template rn-foreach="list" rn-as="item">`)**

For an `rn-foreach` template:

* It inserts:

  * an anchor Text node
  * a `listContainer` `<div style="display: contents">` before the anchor
* The template is removed
* An effect runs:

  * evaluate list expression (unwrap if function)
  * normalize to `[]` if not an array
  * build a fresh “to DOM” tree (`newNodes`)
  * for each `item`:

    * clone template content
    * create `itemContext` that includes `itemName → item`
    * ensures both `$item` and `item` work regardless of the `rn-as` name
    * bind the cloned subtree
    * append into `newNodes`
  * call `reconcile(listContainer, newNodes, ...)`

✅ Confirmed: loop rendering is “rebuild desired tree → reconcile into existing container”. 

### **Important nuance: `childrenOnly` is not implemented**

The foreach code passes `{ childrenOnly: true }` into `reconcile(...)`, but the reconciler in this module **does not read or branch on a `childrenOnly` option**.

✅ Confirmed: `reconcile()` only consumes `options.getNodeKey` (and otherwise ignores unknown options). 

> Warning
> Because `childrenOnly` is ignored, `reconcile()` may also morph the container’s attributes/styles to match `newNodes`—not just its children. This is an implementation detail you should be aware of when styling the list container. 

## **6.4 Attribute & Event Directive Binding**

For standard elements (`node.nodeType === 1`), `bind()` iterates attributes and supports:

### **`rn-model="signalName"`**

* Attaches input/change listeners that call `signal(newValue)`
* Creates an effect that reads `signal()` and keeps input value/checked in sync

✅ Confirmed: `rn-model` assumes the evaluated binding is a **callable function** used for both read and write. 

> Note
> This is a very specific contract: `rn-model` expects a “dual” callable (getter when called with no args, setter when called with one arg). This is different from the raw `[read, write]` tuple returned by `createSignal()` in this same file. The docs will cover recommended patterns for compatible model signals in the Recipes chapter. 

### **`rn-show="expr"`**

* Effect evaluates expression (unwrap if function)
* Toggles `node.style.display` between `''` and `'none'`

✅ Confirmed. 

### **`rn-html="expr"`**

* Effect evaluates expression (unwrap if function)
* Assigns `node.innerHTML = htmlContent`

✅ Confirmed. 

### **`@event="handlerExpr"`**

* `@click="..."`, `@input="..."`, etc
* Uses `addEventListener(eventName, ...)`
* Evaluates `handlerExpr` with context variables + `$event`

✅ Confirmed: handler evaluation includes `$event` as an extra argument. 

### **`:attr="expr"`**

* `:class="..."`, `:title="..."`, etc
* Effect evaluates expression (unwrap if function)
* If `realName` is `value` or `checked`, assigns to DOM property
* Else, `setAttribute(realName, val)`

✅ Confirmed. 

---

# **7. DOM Reconciliation Model (How Lists Patch Efficiently)**

The reconciler is a **direct DOM morphing algorithm**:

* It compares and morphs elements in place
* It supports “keyed” movement
* It patches:

  * attributes
  * certain DOM properties (including event handler *properties*)
  * styles
  * text nodes

✅ Confirmed: `reconcile(fromNode, toNodeOrHtml, options)` parses strings into elements (browser-only), compares node names, then morphs attributes + children. 

## **7.1 Keys (default)**

Default key lookup prefers:

1. `wire:key`
2. `data-key`
3. `id`

✅ Confirmed: `getNodeKeyDefault()` checks those attributes/fields. 

## **7.2 “wire:ignore” escape hatch**

If an element has `wire:ignore`, it will not be morphed.

✅ Confirmed: early-return guard exists in `morphEl`. 

## **7.3 Event behavior: property handlers vs listeners**

`morphAttrs()` copies properties like `onclick`, `oninput`, etc (and `value`, `checked`) from `toEl` → `fromEl`.

✅ Confirmed: the reconciler explicitly syncs a hard-coded list of properties. 

> Note
> `@click="..."` in the view binder uses `addEventListener`, not `onclick`. That means the reconciler’s “event sync” is **about DOM event properties**, not about copying listeners added via `addEventListener`. (This distinction becomes important in certain advanced list reuse patterns; we’ll address it in Troubleshooting + Recipes.) 

---

# **8. Integration Points (How This Module Fits Into the App)**

Even though this documentation is scoped to this file, the file itself exposes integration hooks and primitives you’ll commonly combine.

## **8.1 Router → View**

`createRouter(routes)` returns a function that chooses a component function by hash path and returns a DOM node.

✅ Confirmed: router is hash-based (`window.location.hash`) and expects route handlers to return DOM nodes. 

**Mental model**: a route component can be as simple as:

```js
const Home = () => view(`<h1>{{ title() }}</h1>`, { title });
```

## **8.2 SSR guard**

`view()` returns a **string** (the transpiled HTML) if `document` is unavailable.

✅ Confirmed: early return when `typeof document === 'undefined'`. 

**Implication**: `view()` is “SSR-safe” (won’t crash), but not “SSR-evaluated” (it doesn’t render expression values on the server by itself).

---

# **9. Summary: The Core Mental Model**

If you remember only one thing:

> **`view()` is not a VDOM.**
> It’s **transpile + real DOM + fine-grained effects**.

* Signals track who reads them
* Effects re-run when signals they read change
* The view binder turns template markers into effects that mutate real DOM
* Lists “render” by building a desired subtree and morphing the existing DOM to match

✅ Confirmed across the transpiler, binder, reactivity core, and reconciler in this module. 

---

Reply: **“Begin Chapter 4”** to continue.

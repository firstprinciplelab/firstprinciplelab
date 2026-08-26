# **RawNode Reactive — Compiler.js Documentation**

## **CHAPTER 2 — When to Use It vs Not Use It**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter helps you decide whether `Compiler.js` is the right tool for your job.

You’ll learn:

* What kinds of apps/templates it’s designed for
* What assumptions it makes about **inputs** (AST shape) and **runtime** (`ctx.__env`)
* Where it is intentionally **not** a fit (security, parsing complexity, and runtime expectations)

> Note
> This chapter is **decision-focused**. The full exported API and directive-by-directive behavior is documented later (see Chapter 5 and beyond).

---

# **2. When You SHOULD Use the RawNode Reactive Compiler**

## **2.1 You have a Blade-like template AST and want a JS render function**

✅ Confirmed: This compiler consumes an AST whose nodes are expected to be shaped like:

* `TEXT`
* `INTERPOLATION`
* `RAW_INTERPOLATION`
* `COMPONENT`
* `DIRECTIVE`

…and turns it into a JavaScript module string that exports:

```js
export function render(ctx) {
  return async () => { /* builds html */ };
}
```

✅ Confirmed: The generated renderer returns either:

* `html` (string), or
* `{ layout, sections }` if `@extends(...)` was used in the template (layout compilation sets `layout`)

This design makes it ideal when you want a *portable “template → JS renderer”* step, and your runtime can supply the environment hooks described below. 

---

## **2.2 You want “isomorphic-safe” property access for simple paths**

✅ Confirmed: `transform()` has a fast-path for **simple dotted paths** like:

* `user.name`
* `$user.profile.name`
* `user->profile->name` (Blade arrow `->` is normalized to `.`)

For these, it rewrites to **optional chaining** so missing data doesn’t throw:

* `user.profile.name` → `ctx.user?.profile?.name`
* `$item.name` (when local) → `item?.name`

This is explicitly intended to prevent runtime crashes when data is absent (especially useful in CSR hydration / JIT execution). 

---

## **2.3 You want directive-driven layouts, sections, and stacks**

✅ Confirmed: The compiler includes first-class support for a Blade-style layout system:

* `@extends(name)`
* `@section(name) ... @endsection` (plus `@append` / `@show`-style behavior via `node.closer`)
* `@yield(name, default?)`
* `@parent` (inserts a token that gets replaced by the parent section)
* `@push`, `@prepend`, `@stack`

This is ideal for **server-first** page composition where a template can emit either a final HTML string *or* a `{ layout, sections }` payload that a layout renderer can consume. 

---

## **2.4 You use components and slots via a runtime environment**

✅ Confirmed: There are **two** component-related mechanisms:

1. **AST node type `COMPONENT`**:
   Renders a component by calling:

   ```js
   await ctx.__env.renderComponent(name, props, slots, defaultSlotHtml, ctx)
   ```

2. **Directive `@component(...) ... @endcomponent`**:
   Uses:

   * `ctx.__env.startComponent(...)`
   * `ctx.__env.endComponent(html)`

…and supports `@slot(...) ... @endslot` blocks plus slot introspection directives. 

Use this compiler when you want the template to remain **runtime-agnostic**, and inject the actual component system through `ctx.__env`.

---

## **2.5 You want “signal-friendly” values without committing to a full reactive runtime**

✅ Confirmed: Many emitted expressions use a consistent pattern:

```js
(typeof expr === 'function' ? expr() : expr)
```

That means if your runtime uses “signals as functions” (common in fine-grained reactivity), templates can read them naturally, and the compiler will unwrap them automatically.

This is used for:

* interpolations (`{{ ... }}`)
* raw interpolations
* dynamic component props (`:prop="expr"`)
* directive conditions (`@if`, `@unless`, etc.)

You should use this compiler when your data model includes a mix of:

* plain values, and
* callable getters (signals / computed getters) 

---

# **3. When You Should NOT Use It**

## **3.1 If template expressions are untrusted (security boundary)**

✅ Confirmed: The compiler directly emits JavaScript code from:

* directive arguments (`node.args`)
* `@php(...)` and `@php ... @endphp` blocks
* `@do(expr)`
* general expressions in interpolation nodes (`node.value`)

There is **no sandboxing** here: if untrusted template authors can write expressions, they can cause arbitrary code execution in the environment where the compiled renderer runs.

> Warning
> Treat templates (and their embedded expressions) as **trusted code**, not user input.
> If you need untrusted templating, you need a sandboxed expression evaluator—not a JS code generator. 

---

## **3.2 If you need a true JavaScript parser/transpiler**

✅ Confirmed: `transform()` is **regex-based** rewriting, not an AST-level JS transform.

It handles many real-world cases well, but it is not guaranteed correct for *all* JavaScript syntax edge cases.

### Examples of “risky complexity” (anti-fit)

* Very complex nested template literals with embedded backticks
* Exotic syntax that a regex rewriter can misread
* Extremely complex object literals where you rely on precise identifier detection
* Unusual combinations of arrow functions inside directive argument lists

> Note
> The compiler is explicitly “best-effort” for identifier rewriting. If your expressions look like “mini programs”, you’ll get more predictable results by precomputing values in your controller/view-model and keeping template expressions simple. 

---

## **3.3 If you require synchronous rendering**

✅ Confirmed: `compile()` emits:

```js
export function render(ctx) {
  return async () => { ... };
}
```

So your runtime must do:

```js
const out = await render(ctx)();
```

This is required because includes/components may be async:

* `await ctx.__env.include(...)`
* `await ctx.__env.renderComponent(...)`

Don’t use this compiler if your rendering pipeline must be purely synchronous. 

---

## **3.4 If you expect “every Blade directive exists” automatically**

✅ Confirmed: Directive support is implemented via a **switch** on `node.name`. If it’s not in the switch (or not provided as a custom directive), it won’t compile.

⚠️ Needs verification (but strongly suggested by this file alone):
`compileError()` exists, but `processNodes()` (in the provided source) does not include a `case 'error': ...` mapping. That implies `@error(...)` will **not** compile unless:

* the file is different in your runtime than the one provided, or
* your AST uses a different directive name, or
* you register `error` as a custom directive in `options.directives`.

Similarly, `compileOn()` exists but is not wired in the directive switch in the provided code.

If your team depends on directives like `@error` or `@on`, verify they are actually routed by your parser → AST → compiler pipeline. 

---

# **4. Practical Decision Guide**

Use this quick decision flow:

```
Do you have a Blade-like AST already?
        |
       yes
        |
Do you have (or can you implement) ctx.__env hooks?
        |
   +----+----+
   |         |
  yes       no  ---> Not a fit (you need an env adapter)
   |
Are templates trusted code (not user-generated)?
   |
   +----+----+
   |         |
  yes       no  ---> Not a fit (no sandbox)
   |
Do you need async includes/components?
   |
   +----+----+
   |         |
  yes      no  ---> Still fine; async wrapper remains (small overhead)
   |
✅ Use Compiler.js
```

---

# **5. Common “Good Fit” Scenarios**

## **5.1 Isomorphic SSR → Hydration, with safe reads**

You want templates that won’t crash if the client hydrates with partial state.

**Template intent** (conceptual):

```blade
<h1>{{ user.profile.name }}</h1>
```

**Why Compiler.js is a fit:**

* simple dotted paths become optional-chained (`ctx.user?.profile?.name`)
* interpolations escape by default (via `ctx.__env.escape` or fallback escaper) 

---

## **5.2 Component-driven view rendering with slots**

You want:

* `<Button :label="label" />`-style components (AST `COMPONENT`)
* `@component('x') ... @endcomponent` blocks (directive form)
* Slots and default slot HTML

Compiler.js emits a predictable runtime call surface (`ctx.__env.renderComponent`, `startComponent/endComponent`, slot APIs). 

---

## **5.3 Laravel-like layouts: extends/sections/yields**

You want classic Blade layout inheritance, but inside a JS renderer pipeline.

Compiler.js emits:

* `sections` accumulation
* `layout` detection
* `@parent` token replacement logic

…and returns `{ layout, sections }` when a layout is present. 

---

# **6. Common Anti-Patterns**

## **6.1 “Business logic in templates”**

Avoid writing heavy logic in directive args, `@php`, or interpolations.

Instead, compute in your controller/view-model and pass the final values into `ctx`.

Why:

* makes `transform()` rewriting more predictable
* makes templates safer and easier to review
* improves performance (less runtime branching inside render)

✅ Confirmed: The compiler happily emits arbitrary JS; that’s power, but also a maintainability hazard. 

---

## **6.2 Overusing `@php` blocks**

✅ Confirmed: `compilePhp()`:

* If inline args exist: emits the transformed JS statement.
* If block form: only emits raw `TEXT` children as JS code lines.

That means any non-`TEXT` AST nodes inside `@php ... @endphp` won’t be emitted as code by this method.

Use `@php` blocks only when you control the parser behavior and know what nodes will appear inside. 

---

## **6.3 Treating raw interpolation as “safe enough”**

`RAW_INTERPOLATION` emits unescaped output:

```js
buffer += (val ?? '');
```

This is correct when you’re intentionally injecting trusted HTML, but it’s an XSS footgun if the data can contain markup.

> Warning
> Use raw output only for **trusted HTML**, and prefer escaped interpolation for user content. 

---

# **7. Summary**

`Compiler.js` is the right tool when you want:

* A build-time or runtime compilation step from **Blade-like AST → async render function**
* A consistent environment contract through `ctx.__env`
* Safe-by-default interpolation escaping
* Signal-friendly unwrapping
* Layouts/sections/stacks + component/slot composition

It is not the right tool when you need:

* sandboxed/untrusted templating
* a full JS parser-level transform
* synchronous-only rendering
* “all Blade directives” without verifying what your AST/compiler switch actually supports

---

Reply: **“Begin Chapter 3”** to continue.

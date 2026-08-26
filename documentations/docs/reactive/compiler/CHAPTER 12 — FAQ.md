# **RawNode Reactive — Compiler.js Documentation**

## **CHAPTER 12 — FAQ**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. FAQ Overview**

This chapter answers the “day 2” questions that come up once you’re actively compiling Blade-like templates into RawNode Reactive render functions:

* Why some expressions are rewritten to `ctx.*`
* Why the generated renderer is `async`
* How signals/functions are unwrapped automatically
* How layout sections and `@parent` composition works
* How `@props`, slots, and component rendering behave
* What is (and is not) supported out-of-the-box

> Note
> All answers below are **✅ Confirmed** unless explicitly labeled otherwise, and are grounded in the behavior of `resources/assets/js/reactive/compiler/Compiler.js`. 

---

# **2. FAQ — Execution Model & Reactivity**

## **Q1 — Why is the generated `render(ctx)` function async?**

✅ Confirmed.

The compiler generates:

* `export function render(ctx) { return async () => { ... } }`

It *must* be async because the compiled template can `await`:

* Includes (`ctx.__env.include*`)
* Components (`ctx.__env.renderComponent(...)`)
* Component directives (`ctx.__env.endComponent(...)`)
* Captured blocks used by `@push`/`@prepend` (async IIFEs that build HTML)

### What you write

```blade
@include('partials.nav')

<MyCard :title="$title">
  <slot name="footer">...</slot>
</MyCard>
```

### What the compiler guarantees

* Includes/components may be asynchronous.
* Your caller must `await` the returned renderer.

```js
const out = await render(ctx)(); // ✅ this is the correct call shape
```

---

## **Q2 — Do I need to call signals manually (like `count()`) in templates?**

✅ Confirmed.

No. Most value sites in the generated code use the pattern:

```js
(typeof expr === 'function' ? expr() : expr)
```

That means a signal-style getter function (or any function) is auto-invoked.

### Example: interpolation

```blade
Count: {{ count }}
```

* If `ctx.count` is a number → outputs the number.
* If `ctx.count` is a function (signal getter) → calls it and outputs the result.

### Where this auto-unwrap happens

* `{{ ... }}` (`compileInterpolation`)
* `{!! ... !!}` / raw interpolation (`compileRawInterpolation`)
* `@if`, `@elseif`, `@unless`
* `:dynamic="..."` props on component tags (in `parseProps`)
* `@class` / `@style` values (they call a function value to get truthiness)

> Warning
> Because **any function** is invoked, don’t pass “callable values” you don’t want executed. If you need a function *as data*, wrap it (e.g. `() => myFn`) and unwrap intentionally in your own code.

---

## **Q3 — Why does `user.name` become `ctx.user?.name` (optional chaining)?**

✅ Confirmed.

The `transform()` function has an **isomorphic fast-path**:

* If the expression is a *simple dotted path* (no operators/calls)
* It rewrites it with **optional chaining** so missing data won’t throw

### Example

```blade
{{ user.name }}
{{ user->profile->name }}
```

Becomes (conceptually):

```js
ctx.user?.name
ctx.user?.profile?.name
```

This is designed so CSR evaluation won’t explode when data is missing, matching SSR expectations.

> Tip
> Only the simple “path-only” shape gets optional chaining. If you write complex expressions (calls/operators), you’re responsible for null-safety.

---

## **Q4 — Why do some expressions still throw when data is missing?**

✅ Confirmed.

Optional chaining is only applied for the “simple path” regex. Anything outside that goes through the **fallback identifier rewriter**, which:

* prefixes identifiers with `ctx.*`
* does **not** insert optional chaining

### Risky example

```blade
{{ user.name.toUpperCase() }}
```

If `ctx.user` is `null`/`undefined`, this can throw at runtime.

### Safer alternatives

```blade
{{ user?.name?.toUpperCase?.() }}
```

or compute safely in `ctx`:

```js
ctx.upperName = () => (ctx.user?.name || "").toUpperCase();
```

then:

```blade
{{ upperName }}
```

---

# **3. FAQ — Variable Rewriting & Scope**

## **Q5 — Do I need to write `ctx.foo` everywhere in templates?**

✅ Confirmed.

No. The compiler rewrites identifiers to `ctx.*` automatically unless:

* you already wrote `ctx.*`
* the identifier is considered **reserved**
* the identifier is in the configured **globals Set**
* the identifier is a **local** in the current scope (`@foreach`, `@forelse`, `@macro` params, etc.)

### Example

```blade
{{ title }}
```

Compiles as if you wrote:

```js
ctx.title
```

---

## **Q6 — How do I stop an identifier from being rewritten to `ctx.*`?**

✅ Confirmed.

You have three supported strategies:

### 1) Use `ctx.` explicitly (always respected)

```blade
{{ ctx.title }}
```

### 2) Mark it as a global (compiler option)

When creating the compiler:

```js
const globals = new Set([
  ...DEFAULT_GLOBALS, // if you mirror the default behavior
  "myGlobalFn",
  "SomeSDK",
]);

const c = new Compiler(ast, { globals });
```

Then `myGlobalFn()` won’t rewrite to `ctx.myGlobalFn()`.

### 3) Ensure it’s a local (scope-managed)

Locals come from:

* loop variables in `@foreach` / `@forelse`
* macro parameters in `@macro`

There is **no public “declare local” directive** in this module.

> Note
> `@php` does **not** register locals into `scopeStack`. If you want a value usable later in template expressions, assign it onto `ctx`.

---

## **Q7 — Why do `@foreach` variables work as both `$item` and `item`?**

✅ Confirmed.

When compiling `@foreach (...) as $item`, the compiler:

* extracts variable names
* pushes them into the local scope set as:

  * `"$item"`
  * `"item"`

So these both work inside the loop:

```blade
@foreach(items as $item)
  {{ $item.name }}
  {{ item.name }}
@endforeach
```

---

# **4. FAQ — Layout, Sections, Includes**

## **Q8 — How do `@extends`, `@section`, `@yield`, `@parent`, and `@show` compose?**

✅ Confirmed.

This compiler implements a layout/sections model with:

* `layout` (a string/expression) set by `@extends`
* a local `sections = {}` map built by `@section`
* a special internal token for `@parent` (string placeholder)
* resolution via `@yield` and `@show` using both:

  * local `sections[...]` (parent-side)
  * `ctx.__sections[...]` (child override injection)

### Key behaviors

* `@section('name') ... @endsection` sets `sections[name]`
* `@section('name') ... @append` concatenates
* `@parent` injects a placeholder token into output
* `@yield('name', 'default')` chooses:

  1. child section (if provided and non-empty)
  2. else parent section
  3. else default expression
* If the child section contains the `@parent` token, it is replaced with the parent content

> Tip
> Because composition uses string replacement, `@parent` is only meaningful in section strings (not structured AST merges).

---

## **Q9 — Do includes inherit the current scope/context?**

✅ Confirmed.

Includes are emitted as:

```js
buffer += await ctx.__env.include(<args>, ctx)
```

That explicit `ctx` pass is intentional: includes see the same context object.

### Practical implication

If your environment implements `ctx.__env.include(view, ctx)` as a nested render, it receives:

* the view identifier(s) / arguments
* the same `ctx` object (including any values you assigned during the render)

---

# **5. FAQ — Components, Slots, and `@props`**

## **Q10 — What’s the difference between component tags and `@component(...)`?**

✅ Confirmed.

This module supports **two component systems**:

### A) Component AST nodes (`node.type === 'COMPONENT'`)

These compile to a direct call:

```js
buffer += await ctx.__env.renderComponent(name, props, slots, defaultSlot, ctx)
```

Slot content is built by:

* scanning children for `<slot ...>` component nodes
* capturing each slot into its own HTML string via async IIFEs
* capturing non-slot children into a “default slot” string

### B) Blade-like directives: `@component`, `@slot`, `@endcomponent`

These compile to an environment-driven capture API:

* `ctx.__env.startComponent(...)`
* `ctx.__env.startSlot(...)`
* `ctx.__env.endSlot(...)`
* `ctx.__env.endComponent(...)`

> Note
> Both approaches depend on your **external runtime environment** (`ctx.__env.*`). This module defines the *compiler output shape*, not the runtime implementation.

---

## **Q11 — How does `@props(...)` work, and what syntaxes are supported?**

✅ Confirmed.

`@props(...)` is parsed (best-effort, non-AST parsing) into key/value pairs, and compiled into:

* “default assignment” on `ctx` (only if missing)
* removal of consumed keys from attribute bags

### Supported input shapes

#### 1) Object literal

```blade
@props({ title: 'Hello', count: 0 })
```

#### 2) Blade/PHP-style array with `=>`

```blade
@props(['title' => 'Hello', 'count' => 0])
```

#### 3) Array with bare keys (defaults to `null`)

```blade
@props(['title', 'theme' => 'dark'])
```

#### 4) Blade-ish nicety: unquoted identifiers inside arrays become static string keys

```blade
@props([title, theme => 'dark'])
```

This behaves like:

```blade
@props(['title' => null, 'theme' => 'dark'])
```

#### 5) Computed/dynamic keys

```blade
@props({ [someExpr]: 123 })
@props([[someExpr] => 123])
```

### Default assignment rule

For each prop pair:

* If `ctx[key] === undefined`, assign the default.
* If an attribute bag exists, forget that key:

```js
if (ctx.$attributes?.__rnAttrBag) ctx.$attributes.forget(key);
if (ctx.attributes?.__rnAttrBag) ctx.attributes.forget(key);
```

> Tip
> This matches the “props consume attributes” pattern: a prop should stop appearing in `$attributes` once it becomes a prop.

---

# **6. FAQ — Styling Directives**

## **Q12 — Why does `@class(...)` only support “class → boolean”, not “class → value”?**

✅ Confirmed.

The compiler expects an object:

* keys: class names
* values: booleans or signal-like functions returning booleans

```blade
@class(['active' => isActive, 'disabled' => isDisabled])
```

It outputs:

```html
 class="active disabled"
```

### Gotcha: duplicate `class=""`

`@class` appends a ` class="..."` chunk into the output buffer. If your tag already has a `class="..."`, you can end up with duplicate attributes.

> Best practice
> Prefer one `class` source. If you need static + conditional, include static classes as always-true entries:
>
> ```blade
> @class(['btn' => true, 'btn-primary' => isPrimary])
> ```

---

## **Q13 — Why does `@style(...)` ignore values and only output keys?**

✅ Confirmed.

Unlike Blade/Laravel’s richer style helpers, this implementation treats the **object key** as the final CSS snippet.

So you do:

```blade
@style(['color: red' => isDanger, 'font-weight: bold' => isStrong])
```

Not:

```blade
@style(['color' => 'red']) <!-- ❌ won't do what you expect here -->
```

> Warning
> Like `@class`, `@style` appends a whole ` style="..."` attribute string. Avoid combining it with an existing static `style=""` unless you accept duplicate attributes.

---

# **7. FAQ — Custom Directives & “Missing” Directives**

## **Q14 — How do custom directives work? What must my handler return?**

✅ Confirmed.

If you pass `options.directives` as a `Map`, `processNodes()` will call `compileCustom()` for unknown directive names that exist in the map.

Your handler:

* receives the **transformed args** string
* must return a JS expression string that evaluates to a string at runtime

### Example

```js
const directives = new Map();

directives.set("upper", (expr) => `String(${expr} ?? "").toUpperCase()`);

const compiler = new Compiler(ast, { directives });
```

Template:

```blade
@upper($name)
```

Compiles roughly into:

```js
html += String(ctx.name ?? "").toUpperCase();
```

> Tip
> A safe pattern is to return expressions like `JSON.stringify("...")`, `String(...)`, or template literals—anything that is valid JS and results in a string.

---

## **Q15 — Does `@error(...)` work? I see a `compileError()` method.**

✅ Confirmed (with an important limitation).

Yes, a `compileError(node, buffer)` method exists, but the directive dispatch switch does **not** route `case 'error'` to it.

That means:

* `@error('field') ... @enderror` is **not compiled by default** in this module’s current switch table.
* You have two options:

### Option A) Add it as a custom directive (simple, but not the same behavior)

You can implement `@error` yourself via `options.directives`, but you won’t automatically get the module’s internal `$message` local unless you recreate it.

### Option B) Patch the compiler’s directive switch (full behavior)

Add:

```js
case 'error': return this.compileError(node, buffer);
```

> Note
> If you do patch it, `compileError` injects a `$message` variable and registers it as a local so `{{ $message }}` and `{{ message }}` do not rewrite to `ctx.message`.

---

# **8. FAQ — SSR/CSR Compatibility & Safety**

## **Q16 — Is the compiled output SSR-safe?**

✅ Confirmed (with caveats).

The compiled renderer:

* builds an HTML string
* does not directly use DOM APIs

So in principle, it can run in SSR as long as:

* your `ctx.__env.*` functions are SSR-safe
* your template expressions don’t reference browser-only globals **unless you provide them**

### Caveat: globals behavior

By default, the compiler treats many names as “do not rewrite” globals (including `window`/`document`). If your template references `window` on the server, it will stay as `window` and can throw.

**SSR best practices:**

* Avoid browser-only globals in templates, or
* Override `options.globals` to rewrite `window`/`document` to `ctx.window`/`ctx.document` and provide safe stubs in SSR.

---

## **Q17 — What’s the default escaping behavior for `{{ ... }}`? Can I override it?**

✅ Confirmed.

Inside the generated renderer:

* `{{ ... }}` uses `__escape(...)`
* `__escape` comes from `ctx.__env.escape` if provided
* otherwise it uses a built-in HTML escape that replaces: `& < > " '`

Raw interpolation (`compileRawInterpolation`) outputs unescaped content.

> Warning
> Raw interpolation is an XSS foot-gun if you pass untrusted user content. Prefer `{{ ... }}` unless you fully control the string.

---

# **9. Chapter Summary**

In this chapter you learned:

* Why compiled templates are `async`
* How signals/functions are auto-unwrapped in most expression contexts
* How `transform()` rewrites variables (and when it uses optional chaining)
* How sections/layout composition works (including `@parent` token replacement)
* How component tags differ from `@component` directives
* The exact semantics of `@props`, `@class`, and `@style`
* How to plug in custom directives safely
* Which features exist in code but may not be wired into the directive dispatcher (`compileError`)

---

Reply: **“Begin Chapter 13”** to continue.

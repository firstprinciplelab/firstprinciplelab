# **RawNode Reactive — `resources/assets/js/reactive/compiler/Compiler.js` Documentation**

## **CHAPTER 3 — Mental Model & Compilation Pipeline**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. What the Compiler Actually Produces**

At a high level, `Compiler` takes a **template AST** (already parsed elsewhere) and emits **JavaScript module source code** that exports a single function:

```js
export function render(ctx) { ... }
```

When called, that `render(ctx)` returns an **async renderer** that builds HTML via string concatenation and returns either:

* a **final HTML string**, or
* a **layout payload** `{ layout, sections }` when `@extends(...)` is used.

This design is the reason the compiler emits an `async () => { ... }` renderer: many directives are compiled as `await ctx.__env.*(...)` calls. 

---

# **2. Pipeline Overview**

The mental model is easiest to understand as a two-phase pipeline:

1. **Compile-time (build step / pre-render step)**

   * Input: AST
   * Output: JS module code (a string)

2. **Run-time (SSR or CSR render)**

   * Input: `ctx` object (plus `ctx.__env`)
   * Output: HTML string OR `{ layout, sections }`

### **ASCII Flow Diagram**

```
Template source (Blade-ish)
        |
        v
   Parser (external)
        |
        v
 AST (nodes tree)
        |
        v
new Compiler(ast, options).compile()
        |
        v
JS module source code:
  export function render(ctx) { return async () => {...} }
        |
        v
Runtime loads module -> calls render(ctx) -> awaits returned function
        |
        +-----------------------------+
        |                             |
        v                             v
   html string                   { layout, sections }
                                        |
                                        v
                         runtime renders layout using child sections
```

> Note: The parser and module loader are **external** to this file. `Compiler.js` only concerns itself with **AST → JS string**. 

---

# **3. AST Contract: Node Types and Required Fields**

The compiler’s `processNodes()` walks `this.ast.children` and dispatches on `node.type`. The AST must use these node kinds (spelling matters):

## **3.1 `TEXT`**

Used for raw template text.

* **Required fields**

  * `node.type === "TEXT"`
  * `node.value: string`

Compilation behavior:

* Text is appended using a JS template literal:

  * backslashes are escaped
  * backticks are escaped
  * `${` is escaped to prevent accidental JS interpolation

```js
html += `...safe text...`;
```

## **3.2 `INTERPOLATION`**

Used for escaped output (e.g. `{{ ... }}` in Blade-like syntax).

* **Required fields**

  * `node.type === "INTERPOLATION"`
  * `node.value: string` (expression source)

Compilation behavior:

* The expression is passed through `transform()`
* The result is “signal-safe”: if it’s a function, it is invoked
* It is escaped with `__escape(...)`

```js
html += __escape((typeof (expr) === 'function' ? (expr)() : (expr)));
```

## **3.3 `RAW_INTERPOLATION`**

Used for unescaped output (e.g. `{!! ... !!}` semantics).

* **Required fields**

  * `node.type === "RAW_INTERPOLATION"`
  * `node.value: string`

Compilation behavior:

* Same signal-safe unwrap
* **No escaping**
* `null/undefined` becomes empty string via `?? ''`

```js
html += ((typeof (expr) === 'function' ? (expr)() : (expr)) ?? '');
```

> Warning: Raw interpolation is an intentional “escape hatch”. If you output user-controlled strings here, you can create XSS. See Chapter 10 for hardening patterns. 

## **3.4 `COMPONENT`**

Represents component-like tags in the AST.

* **Common fields observed**

  * `node.type === "COMPONENT"`
  * `node.name: string`
  * `node.attrs: string` (attribute text, e.g. `foo="bar" :count="n"`)
  * `node.children: Node[]`

Special handling exists for a child “slot component”:

* If a component’s child is also `type === "COMPONENT"` and `child.name === "slot"`, it is treated as a named slot.

Slot name resolution order:

1. `child.slotName` (if present)
2. `name="..."` found inside `child.attrs`
3. default `"slot"`

## **3.5 `DIRECTIVE`**

Represents `@directive(...)` nodes.

* **Common fields observed**

  * `node.type === "DIRECTIVE"`
  * `node.name: string`
  * `node.args: string` (raw directive args)
  * `node.children?: Node[]`
  * `node.emptyChildren?: Node[]` (used by `@forelse`)
  * `node.closer?: string` (used by `@section` for modes like `append` / `show`)

Dispatch is done via a large `switch(node.name)` in `processNodes()`. 

---

# **4. Runtime Contract: What `ctx` Must Provide**

The compiler intentionally delegates runtime behavior to `ctx.__env`. The generated module does **not** import helpers; instead it calls `ctx.__env.*`.

### **4.1 Required `ctx.__env` Integration Points**

Below are **capabilities** this compiler expects at runtime (because it emits direct calls).

| Feature Area                | Compiler Emits Calls To                                                                       |
| --------------------------- | --------------------------------------------------------------------------------------------- |
| Escaping                    | `ctx.__env.escape` (optional)                                                                 |
| Components (tag form)       | `ctx.__env.renderComponent(name, props, slots, defaultSlot, ctx)`                             |
| Loops                       | `ctx.__env.toEntries(collection)`                                                             |
| Includes                    | `ctx.__env.include(...)`, `includeIf`, `includeWhen`, `includeUnless`, `includeFirst`, `each` |
| CSRF & method fields        | `csrfField()`, `methodField(method)`                                                          |
| Sections & stacks           | `push(name, html)`, `prepend(name, html)`, `stack(name, default)`                             |
| Slots (directive form)      | `startSlot(...)`, `endSlot(...)`                                                              |
| Components (directive form) | `startComponent(...)`, `endComponent(...)`                                                    |
| Once blocks                 | `startOnce(key, pos)`, `endOnce(buffer)`                                                      |
| “Empty” checks              | `isEmpty(value)`                                                                              |
| JSON formatting             | `json(value)` (optional; falls back to `JSON.stringify`)                                      |
| Docs rendering              | `docsCode(...)`                                                                               |

> Note: Many of these calls are emitted with `await`. If your env returns a plain string (sync), `await` still works (it wraps non-promises). 

### **4.2 `ctx` also participates directly**

The compiler references additional fields on `ctx` in specific directives:

* `ctx.__sections` — used by `@yield` and `@hasSection` to read child-provided section content
* `ctx.$slots` / `ctx.slots` — used by slot-related directives (`@hasslot`, etc.)
* `ctx.$attributes` / `ctx.attributes` — used by `@props` for “attribute bag” cleanup via `.forget(key)`, but only when the bag signals itself via `.__rnAttrBag`

These are not created by the compiler; they must come from the runtime environment. 

---

# **5. Buffer Model: Everything Is “Append to a String”**

The compiler builds HTML with a simple buffer:

```js
let html = '';
html += '...';
```

Many directives create **nested buffers** by generating fresh local variables:

* section buffers (`__secBuf_*`)
* slot buffers (`__slot_*`)
* include buffers (`__push_*`, `__prepend_*`)
* macro output buffers (`_out`)

This is why the compiler has `nextVar(prefix)`—to generate unique names and avoid collisions with user variables. 

---

# **6. Escaping Model: How `{{ ... }}` stays safe**

The generated renderer defines an internal escape function:

* Prefer `ctx.__env.escape` if it exists and is a function
* Else use a built-in escape that replaces: `& < > " '`

That function is stored as `__escape`.

### **6.1 Escaped Interpolation**

`INTERPOLATION` nodes compile to:

* `transform(expression)`
* “signal unwrap” (`typeof fn === "function" ? fn() : value`)
* escape via `__escape(...)`

### **6.2 Raw Interpolation**

`RAW_INTERPOLATION` nodes compile to the same unwrap but skip escape:

```js
html += (val ?? '');
```

> Tip: If your runtime needs stricter escaping (e.g. also escaping backticks or handling Trusted Types), implement `ctx.__env.escape` and the compiler will automatically use it. 

---

# **7. The Most Important Concept: `transform()` and Context Rewriting**

RawNode Reactive templates allow writing expressions like:

```blade
{{ user.name }}
{{ $user->profile->name }}
{{ store.cart.total }}
```

But at runtime, the compiler wants expressions to reference a single context object:

```js
ctx.user?.name
ctx.user?.profile?.name
ctx.$store?.cart?.total
```

That mapping is performed by `transform(code)`.

## **7.1 What `transform()` does (confirmed behavior)**

`transform()` performs three major operations:

### **(A) Blade arrow normalization: `->` becomes `.` (outside strings)**

```txt
user->profile->name  =>  user.profile.name
```

This replacement is done with a regex that tries to avoid touching string literals and template literals. 

### **(B) “Isomorphic fast-path” for simple dotted paths**

If the expression is a “simple dotted path” like:

* `user.name`
* `$user.profile.name`
* `item.title` (local)
* `store.cart.total`

…then the compiler rewrites it with **optional chaining**:

* `ctx.user?.name`
* `ctx.user?.profile?.name`
* `item?.title` (if `item` is local)
* `ctx.$store?.cart?.total`

This is explicitly designed to avoid runtime throws in CSR/SSR when intermediate objects are missing. 

> Tip: If you want the “never throw” behavior, keep interpolations as simple dotted paths whenever possible. The fast-path is intentionally conservative. 

### **(C) Fallback rewriting for complex expressions**

If the expression contains operators, function calls, ternaries, etc., the compiler uses a regex-based identifier rewriter that:

* leaves strings unchanged
* does not rewrite `.property` accesses
* does not rewrite object literal keys (`key:`)
* prefixes identifiers with `ctx.` unless:

  * the identifier is reserved (`this.reserved`)
  * the identifier is in `this.globals`
  * the identifier is `ctx` itself
  * the identifier is known local (see §8)

Special case:

* identifier `store` is rewritten to `ctx.$store`

> Warning: This is **not a full JavaScript parser**. It is intentionally “best effort” rewriting. If you embed advanced JS syntax inside directives, verify the emitted code (Chapter 9 covers debugging strategies). 

---

# **8. Scope Model: How Locals Work (`$item` vs `item`)**

Templates often introduce local variables via directives like `@foreach(...)` or macros.

The compiler tracks locals using:

```js
this.scopeStack = [new Set()];
```

Each scope is a `Set` containing both:

* the `$name` form
* the `name` form

## **8.1 `pushScope(names)` behavior**

For each name:

* adds the exact name
* if it begins with `$`, it also adds the “bare” name without `$`

So pushing `"$item"` effectively registers both `"$item"` and `"item"`.

## **8.2 `isLocal(name)` behavior**

`isLocal()` checks every scope in the stack and returns true if any contains:

* the exact name, or
* the `$`-stripped name

## **8.3 Where scopes are introduced (confirmed from code)**

Locals are pushed during compilation for:

* `@foreach(...)` (key/value vars become locals)
* `@forelse(...)` (key/value vars become locals)
* `@macro(...)` (macro params become locals)
* special internal block scopes (e.g. the compiler adds locals for macro names themselves)

> Note: Not every directive creates locals. For example, `@for(...)` does not attempt to parse and register new local declarations. If you need “locals,” use directives that explicitly manage scope (like `@foreach` / `@macro`), or rely on `ctx` state. 

---

# **9. Layout + Sections: `@extends`, `@section`, `@yield`, `@parent`**

This compiler implements Blade-like layout composition using:

* `layout` variable (string / expression result)
* `sections` object (string map)
* a special parent marker token: `\u0000__RN_PARENT__\u0000`

## **9.1 `@extends(...)`**

Sets:

```js
layout = <expression>;
```

At the end of rendering:

* if `layout` is truthy, the renderer returns `{ layout, sections }`
* otherwise returns the final HTML string

## **9.2 `@section(name, inline?) ... @endsection / @append / @show`**

A section compiles into:

* resolve section name as a string
* render section contents into a temporary buffer
* store in `sections[name]`

  * overwrite by default
  * append when the closer indicates append mode
* if closer is `show`, output the resolved section immediately

## **9.3 `@yield(name, default?)`**

Yield resolves in this priority order:

1. `ctx.__sections[name]` if it exists and is non-empty (child overrides)
2. else `sections[name]` (parent/default content)
3. else `default` expression

If the child content includes the parent token, it is replaced with the parent string (supports `@parent`). 

---

# **10. `@props(...)`: Parsing Without a Real Parser**

The compiler supports a Blade-ish props directive that can accept:

* object-literal-like syntax: `@props({ key: value })`
* array-like Blade syntax: `@props(['key' => value])`
* shorthand array keys: `@props([size, theme => 'dark'])`
* bare args: `@props(foo, bar)` (treated as dynamic keys defaulting to `null`)

Internally, props parsing is handled by `__rn_parsePropsPairs(raw)`:

* It splits top-level CSV while respecting nesting and quoted strings
* It detects `:` vs `=>` carefully:

  * prefers `=>` only inside `[...]` to avoid confusion with JS arrow functions inside object literal values
* It classifies each pair as either:

  * `staticKey: true` (quoted or identifier in object/array shorthand)
  * `staticKey: false` (computed / expression key)

At runtime, compiled `@props` code:

* sets defaults onto `ctx` only if the property is `undefined`
* removes that key from an attribute bag if present (`ctx.$attributes` or `ctx.attributes`) and marked as `.__rnAttrBag` 

> Tip: Use `@props([size, theme => 'dark'])` when you want Blade ergonomics without quotes; the compiler explicitly supports this in array mode. 

---

# **11. Summary: The Compiler’s “Operating Principles”**

By the time you finish Chapter 3, you should treat `Compiler.js` as:

* A **string code generator**: AST → ESM JS source string
* A **runtime delegator**: it leans on `ctx.__env.*` for includes/components/stacks/etc.
* A **safe-by-default renderer** for `{{ ... }}` via `__escape`, with explicit raw escape hatches
* A **scope-aware expression rewriter** (`transform`) built for isomorphic safety (optional chaining fast-path)
* A **layout engine** powered by `sections` + `ctx.__sections` + a parent token

Formatting baseline reference: 

---

Reply: “Begin Chapter 4” to continue.

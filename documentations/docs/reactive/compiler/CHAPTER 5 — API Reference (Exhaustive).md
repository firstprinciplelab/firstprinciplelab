# **RawNode Reactive — `resources/assets/js/reactive/compiler/Compiler.js` Documentation**

## **CHAPTER 5 — API Reference (Exhaustive)**

*(Production-Grade, Enterprise-Level Documentation)*

---

### In this chapter

* **1. Export Surface**
* **2. `Compiler` Class**
* **3. Constructor**
* **4. `compile()`**
* **5. AST Node Contract (What the Compiler Consumes)**
* **6. Expression Rewriting (`transform()` / `unwrap()` / scopes)**
* **7. Built-in Directive Compilers (Blade-like)**
* **8. Custom Directives (`options.directives`)**
* **9. Runtime Contract (`ctx` and `ctx.__env`)**
* **10. Summary**

---

# **1. Export Surface**

This module exports exactly **one** public symbol:

| Export     | Type    | Purpose                                                                     | Stable?     |
| ---------- | ------- | --------------------------------------------------------------------------- | ----------- |
| `Compiler` | `class` | Compiles a Blade-like AST into an ESM module string exporting `render(ctx)` | ✅ Confirmed |

> Note
> The file contains many helper functions and constants (`DEFAULT_GLOBALS`, `__rn_parsePropsPairs`, etc.), but they are **not exported**. They are implementation details of the compiler.

---

# **2. `Compiler` Class**

## **2.1 What it does**

`Compiler` takes an AST (already parsed elsewhere) and generates **JavaScript source code** (a string). That string is an **ES module** containing:

```js
export function render(ctx) {
  return async () => {
    // builds `html`, possibly `sections` and `layout`
  };
}
```

✅ Confirmed behaviors from the generated code:

* The returned render function’s inner closure is **`async`** (so includes/components can be awaited).
* It always builds a string buffer (`let html = ''`).
* It defines `__escape` using `ctx.__env.escape` if available; otherwise uses a built-in HTML escape fallback.
* It supports layout mode:

  * If `@extends(...)` was encountered, it returns `{ layout, sections }` instead of `html`.

---

## **2.2 Primary usage pattern**

* Create compiler: `new Compiler(ast, options)`
* Generate module source: `compiler.compile()`
* Evaluate/import that source to get `render(ctx)`
* Call `render(ctx)` → receives an `async` function → `await` it to get HTML or `{ layout, sections }`

---

# **3. Constructor**

## **3.1 Signature**

```js
new Compiler(ast, options?)
```

## **3.2 Parameters**

### `ast`

* **Type:** `object`
* **Required:** ✅ yes
* **Minimum required shape:** must have `ast.children` as an array (the compiler calls `this.ast.children`).

> ✅ Confirmed
> The compiler never validates AST shape. If `ast.children` is missing or not iterable, compilation will throw at runtime.

### `options`

* **Type:** `object`
* **Required:** no
* **Default:** `{}`

### Options table

| Option       | Type                                    |           Default | Meaning                                               | Notes                                                          |
| ------------ | --------------------------------------- | ----------------: | ----------------------------------------------------- | -------------------------------------------------------------- |
| `libPath`    | `string`                                |         `"/libs"` | Stored on `this.libPath`                              | ⚠️ Currently unused in this file (no effect on output).        |
| `directives` | `Map<string, (expr: string) => string>` |       `new Map()` | Custom directive registry used by `compileCustom()`   | ✅ Used in `processNodes()` when directive name isn’t built-in. |
| `globals`    | `Set<string>`                           | `DEFAULT_GLOBALS` | Identifiers that must **not** be rewritten to `ctx.*` | ✅ Used by `transform()` rewrite rules.                         |

---

## **3.3 Side effects of construction**

* Initializes:

  * `this.code = []` (output buffer of source lines)
  * `this.imports = new Map()` (⚠️ present but unused in this file)
  * `this.scopeStack = [new Set()]` (scope tracking for locals)
  * `this.varCount = 0` (unique variable suffix generator)
* Creates internal sets:

  * `this.reserved`: a set of **some** reserved-ish identifiers (mostly JS literals + builtins)
  * `this.globals`: from `options.globals` or default `DEFAULT_GLOBALS`

> Warning
> `this.reserved` (used by `transform()`) does **not** include many JavaScript keywords like `let`, `const`, `var`, `if`, `for`. If you pass full JS statements through `transform()` (directly or via directives that call it), those keywords may be rewritten to `ctx.let`, etc.
> This is not speculation: it follows directly from `transform()`’s identifier rewriting + the contents of `this.reserved`.

---

# **4. `compile()`**

## **4.1 Signature**

```js
compile() -> string
```

## **4.2 Return value**

* Returns a **string** containing ES module source.
* The generated module exports a single function: `render(ctx)`.

## **4.3 Side effects**

* Appends lines to `this.code`.
* Calls `this.processNodes(this.ast.children, 'html')` to emit code for all AST nodes.

## **4.4 Thrown errors**

* `compile()` itself does not `throw` intentionally, but it can throw if:

  * `this.ast.children` is missing / not iterable
  * `processNodes()` hits unexpected node shapes and your runtime later evaluates invalid generated code

## **4.5 Runtime environment**

* The compiler **runs in any JS environment** (Node, browser).
* The **generated output** assumes a JS runtime that can execute async functions and template literals.

---

## **4.6 Example 1 — Compile and run (no `ctx.__env` needed)**

This example uses only `TEXT` + escaped interpolation, which does not require any `ctx.__env` methods.

```js
import { Compiler } from "./Compiler.js";

async function demo() {
  const ast = {
    children: [
      { type: "TEXT", value: "<p>Hello, " },
      { type: "INTERPOLATION", value: "name" },
      { type: "TEXT", value: "!</p>" },
    ],
  };

  const compiler = new Compiler(ast);
  const moduleSrc = compiler.compile();

  // `compile()` outputs `export function render(ctx) { ... }`
  // For a copy/paste demo, strip the `export` so we can eval it.
  const js = moduleSrc.replace("export function render", "function render");

  const render = new Function(`${js}\nreturn render;`)();

  const ctx = { name: "Ada" };
  const html = await render(ctx)();

  console.log(html);
}

demo();
```

Expected output:

```html
<p>Hello, Ada!</p>
```

---

## **4.7 Example 2 — Signals (function values auto-unwrapped)**

Interpolations use the generated `unwrap` pattern:

```js
(typeof (expr) === 'function' ? (expr)() : (expr))
```

So if `ctx.name` is a function, it will be called.

```js
import { Compiler } from "./Compiler.js";

async function demo() {
  const ast = {
    children: [
      { type: "TEXT", value: "User: " },
      { type: "INTERPOLATION", value: "name" },
    ],
  };

  const compiler = new Compiler(ast);
  const js = compiler.compile().replace("export function render", "function render");
  const render = new Function(`${js}\nreturn render;`)();

  const ctx = {
    name: () => "Grace", // “signal-like” getter
  };

  console.log(await render(ctx)());
}

demo();
```

Expected output:

```
User: Grace
```

---

# **5. AST Node Contract**

The compiler assumes an AST with nodes shaped like the following (as far as **this module** uses them).

> ✅ Confirmed
> These shapes are inferred strictly from property reads in `processNodes()` and the compile methods.

## **5.1 Node types**

### **Text node**

```ts
{ type: "TEXT", value: string }
```

* Output: appended as a template literal into the active buffer.

### **Escaped interpolation**

```ts
{ type: "INTERPOLATION", value: string } // `value` is the expression
```

* Output: evaluated, auto-unwrapped if function, then passed to `__escape(...)`.

### **Raw interpolation**

```ts
{ type: "RAW_INTERPOLATION", value: string }
```

* Output: evaluated + unwrapped if function, then appended without escaping.

> Warning
> Raw interpolation is intentionally unsafe (XSS risk) if you render untrusted strings.

### **Component node**

```ts
{
  type: "COMPONENT",
  name: string,
  attrs?: string,      // raw attribute string like: `foo="bar" :count="n"`
  children?: Node[],
  slotName?: string    // used only when name === "slot"
}
```

* Output: compiled to `await ctx.__env.renderComponent(...)`.

### **Directive node**

```ts
{
  type: "DIRECTIVE",
  name: string,          // e.g. "if", "foreach", "section"
  args?: string,         // directive argument source
  children?: Node[],     // block contents
  emptyChildren?: Node[],// used by "forelse"
  closer?: string        // used by "section" to determine append/show/overwrite
}
```

* Output: varies by directive.

---

# **6. Expression Rewriting and Scopes**

This is the core “reactive template” behavior: the compiler rewrites identifiers so template expressions naturally read from `ctx`.

## **6.1 `transform(code)`**

### Signature

```js
transform(code: string) -> string
```

### What it does

`transform()` rewrites identifiers so that:

* `foo` becomes `ctx.foo`
* `$foo` becomes `ctx.foo`
* `store` becomes `ctx.$store` (special case)

It does **not** rewrite:

* string literals (`'...'`, `"..."`, `` `...` ``)
* property accesses (`.foo`)
* object literal keys (`foo: ...`)
* identifiers in the configured globals set (`this.globals`)
* identifiers in the reserved set (`this.reserved`)
* identifiers that are “locals” in the current scope (`scopeStack`)

It also normalizes Blade arrow access:

* `user->name` becomes `user.name` (only outside strings)

### Simple-path fast path (optional chaining)

If `code` is a “simple dotted path” (like `user.profile.name`), it outputs:

* `ctx.user?.profile?.name`

> Warning
> This optional-chaining fast path does **not** unwrap signals at intermediate segments.
> If `ctx.user` is a signal function returning an object, `ctx.user?.profile` will **not** call it.
> Workaround: write an expression that is **not** a simple dotted path, such as `user().profile.name`, so it goes through the fallback rewrite path.

### Example

```js
const c = new Compiler({ children: [] });

c.transform("count");        // "ctx.count"
c.transform("$count");       // "ctx.count"
c.transform("store.userId"); // "ctx.$store?.userId"   (note optional chaining)
c.transform("user->name");   // "ctx.user?.name"
```

---

## **6.2 `unwrap(expr)`**

### Signature

```js
unwrap(expr: string) -> string
```

### Output

Returns a JS expression string:

```js
(typeof (expr) === 'function' ? (expr)() : (expr))
```

This pattern appears throughout generated code for:

* interpolations
* conditionals
* some directive arguments

---

## **6.3 Scope APIs (`pushScope`, `popScope`, `isLocal`)**

### `pushScope(names = [])`

Registers locals so they won’t be rewritten to `ctx.*`.

* For each name:

  * Adds `name`
  * If name starts with `$`, also adds the “bare” version (without `$`)

Used by:

* `@foreach` / `@forelse` loop variables
* `@macro` parameters
* some internal directive temp variables (via direct scopeStack pushes in `compileError`)

### `popScope()`

Pops the latest scope, but **never** removes the base scope:

```js
if (this.scopeStack.length > 1) this.scopeStack.pop();
```

### `isLocal(name)`

Checks across **all** scopes (not just top):

* Treats `$x` and `x` as equivalent for lookup.

---

## **6.4 Variable generation: `nextVar(prefix)`**

### Signature

```js
nextVar(prefix: string) -> string
```

Returns:

```js
`${prefix}_${this.varCount++}`
```

Used to create collision-free internal variables like:

* `__props_0`, `__slots_1`, `__entries_2`, etc.

---

# **7. Built-in Directive Compilers**

`processNodes()` is the dispatcher. For `node.type === "DIRECTIVE"`, it routes by `node.name` to a `compileX()` method.

> ✅ Confirmed
> The directive set below is exactly what appears in `processNodes()`’s switch statement.

## **7.1 Layout + sections**

| Directive                      | Method              | Output                                                         | Notes                                                             |
| ------------------------------ | ------------------- | -------------------------------------------------------------- | ----------------------------------------------------------------- |
| `@extends(...)`                | `compileExtends`    | sets `layout = <expr>`                                         | Causes final return to be `{ layout, sections }` instead of HTML. |
| `@section(name[, inline]) ...` | `compileSection`    | writes `sections[name] = ...`                                  | Supports `closer` modes like `append` and `show`.                 |
| `@yield(name[, default])`      | `compileYield`      | resolves from `ctx.__sections[name]` or local `sections[name]` | Handles `@parent` token replacement.                              |
| `@hasSection(name)`            | `compileHasSection` | conditional render                                             | Checks both `ctx.__sections` and local `sections`.                |
| `@parent`                      | `compileParent`     | appends a hidden token                                         | Token is later replaced by the parent section content.            |

---

## **7.2 Stacks**

| Directive                 | Method           | Runtime dependency                 |
| ------------------------- | ---------------- | ---------------------------------- |
| `@push(name) ...`         | `compilePush`    | `ctx.__env.push(name, content)`    |
| `@prepend(name) ...`      | `compilePrepend` | `ctx.__env.prepend(name, content)` |
| `@stack(name[, default])` | `compileStack`   | `ctx.__env.stack(name, default)`   |

---

## **7.3 Includes**

All include-like directives are emitted as `await` calls and explicitly pass `ctx` so the included template inherits scope/context.

| Directive             | Method                 | Emitted call                                 |
| --------------------- | ---------------------- | -------------------------------------------- |
| `@include(...)`       | `compileInclude`       | `await ctx.__env.include(<args>, ctx)`       |
| `@includeIf(...)`     | `compileIncludeIf`     | `await ctx.__env.includeIf(<args>, ctx)`     |
| `@includeWhen(...)`   | `compileIncludeWhen`   | `await ctx.__env.includeWhen(<args>, ctx)`   |
| `@includeUnless(...)` | `compileIncludeUnless` | `await ctx.__env.includeUnless(<args>, ctx)` |
| `@includeFirst(...)`  | `compileIncludeFirst`  | `await ctx.__env.includeFirst(<args>, ctx)`  |
| `@each(...)`          | `compileEach`          | `await ctx.__env.each(<args>, ctx)`          |

---

## **7.4 Control flow**

| Directive       | Method            | Behavior                                   |
| --------------- | ----------------- | ------------------------------------------ |
| `@if(expr)`     | `compileIf`       | `if (unwrap(transform(expr))) { ... }`     |
| `@elseif(expr)` | `compileElseIf`   | `} else if (unwrap(transform(expr))) {`    |
| `@else`         | `compileElse`     | `} else {`                                 |
| `@unless(expr)` | `compileUnless`   | `if (!(unwrap(transform(expr)))) { ... }`  |
| `@switch(expr)` | `compileSwitch`   | `switch (unwrap(transform(expr))) { ... }` |
| `@case(expr)`   | `compileCase`     | `case unwrap(transform(expr)):`            |
| `@default`      | `compileDefault`  | `default:`                                 |
| `@break`        | `compileBreak`    | `break;`                                   |
| `@continue`     | `compileContinue` | `continue;`                                |

---

## **7.5 Loops**

### `@foreach(collection as $value)` and `@foreach(collection as $key => $value)`

* Uses runtime helper: `ctx.__env.toEntries(collection)`
* Registers `$key/$value` (and bare versions) as locals in scope

### `@forelse(...) ... @empty ...`

* Same as foreach, but tracks whether any item was iterated
* If none, renders `node.emptyChildren`

### `@for(expr)` and `@while(expr)`

* Compiles directly to JS loops using `transform(expr)`

> Warning
> Because `transform()` rewrites many identifiers, avoid using JS declaration keywords inside directive expressions unless you are sure they are in `reserved`/`globals`.
> Safer pattern: assign to `ctx` properties (e.g. `i = 0` becomes `ctx.i = 0`), or write raw JS in `@php ... @endphp`.

---

## **7.6 Data helpers**

| Directive        | Method          | Output                                |
| ---------------- | --------------- | ------------------------------------- |
| `@csrf`          | `compileCsrf`   | `ctx.__env.csrfField()`               |
| `@method('PUT')` | `compileMethod` | `ctx.__env.methodField(method)`       |
| `@isset(expr)`   | `compileIsset`  | truthy check against `undefined/null` |
| `@empty(expr)`   | `compileEmpty`  | `ctx.__env.isEmpty(expr)`             |

---

## **7.7 HTML attribute helpers**

These directives are intended to be used inside tag openings to inject ` class="..."` / ` style="..."` fragments into the output.

| Directive       | Method         | Notes                                                                                                                          |
| --------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `@class([...])` | `compileClass` | Converts `=>` to `:` and wraps `[...]` into `{...}`. Appends one `class="..."` attribute if any entries are truthy.            |
| `@style([...])` | `compileStyle` | Similar conversion; pushes the **key string** when value is truthy (`'font-weight: bold' => cond`). Appends one `style="..."`. |

> Note
> `@style` does not build `prop: value` pairs. It pushes the **property string** when the value expression is truthy.

---

## **7.8 Components and slots**

There are **two** component systems compiled here:

### A) `<Component ...>` AST nodes (`node.type === "COMPONENT"`)

Compiled via `compileComponent()` to:

```js
buffer += await ctx.__env.renderComponent(name, props, slots, defaultSlotHtml, ctx)
```

* Attributes are parsed by `parseProps(attrs)`
* Slot children are discovered as nested component nodes with `child.name === "slot"`
* Each slot becomes an async IIFE that returns HTML for that slot

### B) Blade-style `@component` / `@slot` directives

| Directive                              | Method                      | Runtime dependency                                               |   |            |
| -------------------------------------- | --------------------------- | ---------------------------------------------------------------- | - | ---------- |
| `@component(...) ...`                  | `compileComponentDirective` | `ctx.__env.startComponent(...)` / `ctx.__env.endComponent(html)` |   |            |
| `@slot(name) ...`                      | `compileSlot`               | `ctx.__env.startSlot(...)` / `ctx.__env.endSlot(html)`           |   |            |
| `@slotdefault(name, default)`          | `compileSlotDefault`        | checks `ctx.$slots                                               |   | ctx.slots` |
| `@hasslot(name)` / `@slotexists(name)` | `compileHasSlot`            | checks `ctx.$slots                                               |   | ctx.slots` |
| `@unlessslot(name)`                    | `compileUnlessSlot`         | negated `has`                                                    |   |            |
| `@hasanyslot`                          | `compileHasAnySlot`         | checks `.any()`                                                  |   |            |

---

## **7.9 Props + macros + once**

| Directive                     | Method         | Behavior                                                                                                  |
| ----------------------------- | -------------- | --------------------------------------------------------------------------------------------------------- |
| `@props(...)`                 | `compileProps` | Sets defaults on `ctx` if missing; removes consumed keys from attribute bags if present.                  |
| `@once(key?) ...`             | `compileOnce`  | `ctx.__env.startOnce(key, html.length)` / `endOnce(html)`                                                 |
| `@macro(name, ...params) ...` | `compileMacro` | Defines an **async function** in the compiled scope, returns HTML string. Adds macro name to local scope. |
| `@call(expr)`                 | `compileCall`  | Appends `await (expr)` into buffer.                                                                       |

---

## **7.10 Islands + docs**

| Directive               | Method                  | Output                                                                               |
| ----------------------- | ----------------------- | ------------------------------------------------------------------------------------ |
| `@island(id)`           | `compileIsland`         | Wraps children in `<div data-rn-island="...">...</div>`                              |
| `@islandfallback(expr)` | `compileIslandFallback` | Appends expression result                                                            |
| `@docscode(...)`        | `compileDocsCode`       | Captures raw child text into a template literal, passes to `ctx.__env.docsCode(...)` |
| `@verbatim`             | `compileVerbatim`       | Just processes children normally (no escaping changes).                              |

---

## **7.11 JSON + PHP**

| Directive                | Method          | Notes                                                               |
| ------------------------ | --------------- | ------------------------------------------------------------------- |
| `@json(expr)`            | `compileJson`   | Uses `ctx.__env.json(expr)` if present, else `JSON.stringify(expr)` |
| `@jsondd(expr)`          | `compileJsondd` | Same but wrapped in `<pre>...</pre>`                                |
| `@php(...)` inline       | `compilePhp`    | Emits `transform(args);` as a statement                             |
| `@php ... @endphp` block | `compilePhp`    | Injects child TEXT values directly as code lines (no transform)     |

> Tip
> If you need real JS statements (`let`, `const`, `return`, etc.), prefer **block** `@php ... @endphp` because inline `@php(...)` runs through `transform()`.

---

## **7.12 Methods present but not wired**

These methods exist on the class but are **not dispatched** by `processNodes()`:

* `compileError(...)` *(unused by the directive switch)*
* `compileOn(...)` *(unused by the directive switch)*

🧪 Treat them as internal/experimental unless your AST generator calls them explicitly.

---

# **8. Custom Directives (`options.directives`)**

## **8.1 Contract**

If a directive name is not recognized by the built-in switch, the compiler checks:

```js
if (this.directives && this.directives.has(node.name))
  return this.compileCustom(node, buffer);
```

### Handler type

```ts
type CustomDirectiveHandler = (expr: string) => string;
```

* The compiler calls `transform(node.args)` first.
* The handler receives the **transformed** argument string.
* The handler must return a JS **expression string** that evaluates to something appendable (usually a string).

The compiler emits:

```js
buffer += <handlerOutput>;
```

## **8.2 Example — `@upper(...)`**

```js
import { Compiler } from "./Compiler.js";

async function demo() {
  const ast = {
    children: [
      { type: "TEXT", value: "Name: " },
      { type: "DIRECTIVE", name: "upper", args: "name" },
    ],
  };

  const directives = new Map([
    ["upper", (expr) => `String(${expr} ?? "").toUpperCase()`],
  ]);

  const compiler = new Compiler(ast, { directives });
  const js = compiler.compile().replace("export function render", "function render");
  const render = new Function(`${js}\nreturn render;`)();

  console.log(await render({ name: "rawnode" })());
}

demo();
```

Expected output:

```
Name: RAWNODE
```

> Warning
> `compileCustom()` catches errors in the **compiler-time handler invocation** and logs to `console.error`, but it does not validate that your returned expression is valid JS. If you return invalid JS, the generated module will fail when evaluated.

---

# **9. Runtime Contract (`ctx` and `ctx.__env`)**

The compiled templates treat `ctx` as the primary data container. Many features require `ctx.__env` to exist.

## **9.1 Minimal ctx (text + interpolation only)**

For templates that only use:

* `TEXT`
* `INTERPOLATION`
* `RAW_INTERPOLATION`
* basic `@if/@unless/@switch` (no env helpers)

You can render with:

```js
const ctx = { ...data };
```

No `__env` required (escape fallback exists).

## **9.2 `ctx.__env` required methods (by feature)**

> ✅ Confirmed
> These are referenced directly in emitted code.

### Components

* `ctx.__env.renderComponent(name, props, slots, defaultHtml, ctx)` **(async)**

### Includes

* `ctx.__env.include(...)` **(async)**
* `ctx.__env.includeIf(...)` **(async)**
* `ctx.__env.includeWhen(...)` **(async)**
* `ctx.__env.includeUnless(...)` **(async)**
* `ctx.__env.includeFirst(...)` **(async)**
* `ctx.__env.each(...)` **(async)**

### Iteration helpers

* `ctx.__env.toEntries(x)`
  Used by `@foreach` and `@forelse`. Must return something iterable of `[key, value]`.

### Layout stacks

* `ctx.__env.push(name, html)`
* `ctx.__env.prepend(name, html)`
* `ctx.__env.stack(name, default)`

### Security fields

* `ctx.__env.csrfField()`
* `ctx.__env.methodField(method)`

### Misc

* `ctx.__env.isEmpty(x)` used by `@empty`
* `ctx.__env.docsCode(...)` used by `@docscode`
* `ctx.__env.json(x)` optional (falls back to `JSON.stringify`)

### Once/component slots (Blade-style)

* `ctx.__env.startOnce(key, offset)`
* `ctx.__env.endOnce(html)`
* `ctx.__env.startComponent(...)`
* `ctx.__env.endComponent(html)`
* `ctx.__env.startSlot(name, offset)`
* `ctx.__env.endSlot(html)`

## **9.3 Layout rendering contract**

When `@extends(...)` is used:

* The compiled render returns:

```js
{ layout, sections }
```

Where:

* `layout` is the evaluated `@extends(...)` expression result
* `sections` is the object built by `@section(...)`

To render a layout, the runtime is expected to:

1. compile/load the layout template
2. call its `render({ ...ctx, __sections: childSections })`
3. within layout, `@yield` resolves overrides via `ctx.__sections`

---

# **10. Summary**

In this module, the “public API” is small and intentional:

* **Exported:** `Compiler` ✅
* **Primary entrypoint:** `compile()` ✅
* **Core internal guarantees:**

  * async rendering pipeline (supports awaited includes/components)
  * expression rewriting to `ctx.*`
  * scoped locals for loops/macros
  * Blade-like sections/layout tokens (`@parent`)

If you are integrating this compiler into a build step or runtime loader, focus on:

* feeding it a valid AST (`ast.children`)
* providing a compatible `ctx.__env` for the directives you use
* understanding `transform()` rewriting rules (globals/reserved/locals)

---

Reply: **“Begin Chapter 6”** to continue.

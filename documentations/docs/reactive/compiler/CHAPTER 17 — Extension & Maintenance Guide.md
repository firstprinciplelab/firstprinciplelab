# **RawNode Reactive Compiler — `resources/assets/js/reactive/compiler/Compiler.js` Documentation**

## **CHAPTER 17 — Extension & Maintenance Guide**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **17.1 Purpose of This Chapter**

This chapter is for maintainers who want to extend `Compiler.js` safely.

The compiler is intentionally compact, but it has several internal conventions that must be respected if you want to add:

* new built-in directives
* custom directive handlers
* better scope tracking
* additional runtime hooks
* parser/compiler integration fixes
* safer expression rewriting
* production diagnostics

This chapter focuses on **how to change or extend the compiler without breaking its core contract**:

```text
AST → JavaScript module source string → render(ctx) → async render closure
```

---

# **17.2 What Is Safe to Extend?**

The module exposes only one public export:

```js
export class Compiler { ... }
```

Everything else is internal.

However, maintainers can safely extend the compiler in several ways.

| Extension Point          | Supported Without Editing Source? | Best For                                                 |
| ------------------------ | --------------------------------: | -------------------------------------------------------- |
| `options.directives`     |                             ✅ Yes | Simple inline output directives                          |
| `options.globals`        |                             ✅ Yes | Controlling expression rewriting                         |
| `ctx.__env.*`            |                             ✅ Yes | Runtime behavior: includes, components, stacks, escaping |
| Subclassing `Compiler`   |                       ⚠️ Possible | Advanced framework customization                         |
| Editing `processNodes()` |                    ✅ Source-level | Adding built-in directives                               |
| Editing `transform()`    |                      ⚠️ High risk | Expression language changes                              |
| Editing helper parsers   |                    ⚠️ Medium risk | `@props`, CSV splitting, directive args                  |

> Warning
> The safest extension points are `options.directives`, `options.globals`, and `ctx.__env`. Editing `transform()` or directive structure should be done with regression tests because it affects many features at once.

---

# **17.3 Extension Path 1 — Add a Custom Inline Directive**

The simplest supported extension point is `options.directives`.

A custom directive handler:

```ts
(expr: string) => string
```

receives the already-transformed argument expression and returns a JavaScript expression string.

The compiler emits:

```js
buffer += <handlerOutput>;
```

## **17.3.1 Example: `@money(amount)`**

```js
import { Compiler } from "./Compiler.js";

const directives = new Map([
  [
    "money",
    (expr) => `
      new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD"
      }).format(${expr})
    `,
  ],
]);

const ast = {
  children: [
    { type: "TEXT", value: "<p>Total: " },
    { type: "DIRECTIVE", name: "money", args: "cart.total" },
    { type: "TEXT", value: "</p>" },
  ],
};

const compiler = new Compiler(ast, { directives });
const source = compiler.compile();
```

If `cart.total` is rewritten through the simple path fast-path, the directive receives something like:

```js
ctx.cart?.total
```

and returns an expression using it.

## **17.3.2 Custom directive rules**

A custom directive handler must return an **expression**, not a statement.

### ✅ Good

```js
directives.set("upper", (expr) => `String(${expr} ?? "").toUpperCase()`);
```

### ❌ Bad

```js
directives.set("upper", (expr) => `const value = ${expr}; value.toUpperCase()`);
```

That fails because the compiler injects it as:

```js
html += const value = ctx.name; value.toUpperCase();
```

which is invalid JavaScript.

---

# **17.4 Extension Path 2 — Add a Built-In Directive**

A built-in directive requires two changes:

1. Add a new `case` inside `processNodes()`
2. Implement a `compileX(node, buffer)` method

## **17.4.1 Recommended pattern**

```js
processNodes(nodes, buffer = "html") {
  nodes.forEach((node) => {
    // existing node handling...

    if (node.type !== "DIRECTIVE") return;

    switch (node.name) {
      // existing cases...

      case "upper":
        return this.compileUpper(node, buffer);

      default:
        if (this.directives && this.directives.has(node.name)) {
          return this.compileCustom(node, buffer);
        }
        return;
    }
  });
}

compileUpper(node, buffer) {
  const expr = this.transform(node.args || "''");
  const val = this.unwrap(expr);

  this.code.push(`    ${buffer} += String(${val} ?? '').toUpperCase();`);
}
```

## **17.4.2 Why this pattern is safe**

It follows existing compiler conventions:

* directive args are transformed through `transform(...)`
* signal-like values are unwrapped through `unwrap(...)`
* output is appended to the active buffer
* indentation matches the generated render function body

---

# **17.5 Extension Path 3 — Wire Existing Methods That Are Not Dispatched**

The source includes methods that exist but are not currently reachable through `processNodes()`.

Two important examples:

* `compileError(node, buffer)`
* `compileOn(node, buffer)`

## **17.5.1 Enabling `@error(...)`**

`compileError()` already implements an error block pattern:

* checks `ctx.__env.hasError(fieldName)`
* defines local `$message`
* registers `$message` and `message` as locals
* processes children

To enable it, add this to `processNodes()`:

```js
case "error":
  return this.compileError(node, buffer);
```

Then your runtime must provide:

```js
ctx.__env.hasError(fieldName)
ctx.__env.getError(fieldName)
```

### Example runtime adapter

```js
const ctx = {
  __env: {
    hasError(field) {
      return field === "email";
    },

    getError(field) {
      return field === "email" ? "Email is required." : "";
    },
  },
};
```

### Example AST

```js
const ast = {
  children: [
    {
      type: "DIRECTIVE",
      name: "error",
      args: "'email'",
      children: [
        { type: "TEXT", value: "<p class=\"error\">" },
        { type: "INTERPOLATION", value: "$message" },
        { type: "TEXT", value: "</p>" },
      ],
    },
  ],
};
```

## **17.5.2 Enabling `@on(...)`**

`compileOn()` exists and emits an attribute-like fragment:

```html
 r-on:event="handler"
```

The method reads args in the form:

```js
(event, handler)
```

To enable it, add:

```js
case "on":
  return this.compileOn(node, buffer);
```

Example AST:

```js
const ast = {
  children: [
    { type: "TEXT", value: "<button" },
    {
      type: "DIRECTIVE",
      name: "on",
      args: "('click', 'save')",
    },
    { type: "TEXT", value: ">Save</button>" },
  ],
};
```

Expected emitted HTML fragment:

```html
<button r-on:click="save">Save</button>
```

> Warning
> `compileOn()` does not escape the event or handler values. Only use it with parser-controlled or trusted directive arguments.

---

# **17.6 Adding a Block Directive Correctly**

A block directive wraps children.

Examples already in the compiler include:

* `@if`
* `@foreach`
* `@unless`
* `@section`
* `@macro`
* `@island`

## **17.6.1 Simple block directive example: `@wrap(tag)`**

Goal:

```blade
@wrap('section')
  Hello
@endwrap
```

Output:

```html
<section>Hello</section>
```

## **17.6.2 Implementation**

```js
compileWrap(node, buffer) {
  const tagExpr = this.unwrap(this.transform(node.args || "'div'"));
  const tagVar = this.nextVar("__tag");

  this.code.push(`    {`);
  this.code.push(`      const ${tagVar} = String(${tagExpr} ?? 'div');`);
  this.code.push(`      ${buffer} += '<' + ${tagVar} + '>';`);

  this.processNodes(node.children || [], buffer);

  this.code.push(`      ${buffer} += '</' + ${tagVar} + '>';`);
  this.code.push(`    }`);
}
```

Add dispatch:

```js
case "wrap":
  return this.compileWrap(node, buffer);
```

## **17.6.3 Important block directive conventions**

When writing block directives:

* use `node.children || []`
* call `this.processNodes(...)`
* preserve the active `buffer`
* use `nextVar(...)` for internal variable names
* avoid hard-coded names like `const tag = ...` that could collide with other emitted code
* wrap local logic in `{ ... }` when possible to limit generated variable scope

---

# **17.7 Adding a Directive That Creates Locals**

Some directives introduce variables that should **not** be rewritten to `ctx.*`.

Examples:

* `@foreach(items as $item)`
* `@forelse(items as $item)`
* `@macro(name, $param)`

These use the scope stack.

## **17.7.1 Local tracking pattern**

```js
this.pushScope(["$item", "item"]);
this.processNodes(node.children || [], buffer);
this.popScope();
```

If you push `$item`, `pushScope()` automatically also adds `item`.

So this is enough:

```js
this.pushScope(["$item"]);
```

## **17.7.2 Example: `@with($user)`**

Imagine a directive that exposes a local `$value`.

Conceptual template:

```blade
@with(user)
  {{ $value.name }}
@endwith
```

Compiler implementation:

```js
compileWith(node, buffer) {
  const expr = this.unwrap(this.transform(node.args || "undefined"));

  this.code.push(`    {`);
  this.code.push(`      const value = ${expr};`);

  this.pushScope(["$value"]);
  this.processNodes(node.children || [], buffer);
  this.popScope();

  this.code.push(`    }`);
}
```

Add dispatch:

```js
case "with":
  return this.compileWith(node, buffer);
```

Inside the block:

```blade
{{ $value.name }}
```

will compile as local access:

```js
value?.name
```

not:

```js
ctx.value?.name
```

---

# **17.8 Adding Runtime Hooks Safely**

Many directives delegate to `ctx.__env`.

When adding a directive that needs framework behavior, prefer adding an environment hook instead of baking behavior directly into the compiler.

## **17.8.1 Example: `@asset('app.css')`**

Bad approach:

```js
compileAsset(node, buffer) {
  // Hard-coded CDN/path behavior in compiler
}
```

Better approach:

```js
compileAsset(node, buffer) {
  const expr = this.unwrap(this.transform(node.args || "''"));
  this.code.push(`    ${buffer} += ctx.__env.asset(${expr});`);
}
```

Runtime:

```js
const ctx = {
  __env: {
    asset(path) {
      return `/assets/${String(path).replace(/^\/+/, "")}`;
    },
  },
};
```

Why this is better:

* the compiler stays environment-neutral
* apps can define their own asset URL rules
* SSR and CSR can use different asset strategies
* tests can stub `asset(...)`

---

# **17.9 Maintaining `transform()` Safely**

`transform()` is the highest-risk method to change.

It affects:

* interpolations
* directive args
* conditions
* includes
* dynamic props
* JSON output
* loops
* macros
* custom directive inputs

## **17.9.1 Current transform responsibilities**

`transform(code)` currently does four major things:

1. Converts Blade arrow access:

   ```js
   user->profile
   ```

   into:

   ```js
   user.profile
   ```

2. Uses a fast-path for simple dotted paths:

   ```js
   user.profile.name
   ```

   into:

   ```js
   ctx.user?.profile?.name
   ```

3. Rewrites free identifiers:

   ```js
   name + count
   ```

   into:

   ```js
   ctx.name + ctx.count
   ```

4. Special-cases:

   ```js
   store
   ```

   into:

   ```js
   ctx.$store
   ```

## **17.9.2 Regression tests before touching `transform()`**

Before changing it, test at least these cases:

```js
const c = new Compiler({ children: [] });

console.assert(c.transform("name") === "ctx.name");
console.assert(c.transform("$name") === "ctx.name");
console.assert(c.transform("user.name") === "ctx.user?.name");
console.assert(c.transform("user.profile.name") === "ctx.user?.profile?.name");
console.assert(c.transform("store.count") === "ctx.$store?.count");
console.assert(c.transform("Math.max(a, b)") === "Math.max(ctx.a, ctx.b)");
console.assert(c.transform("{ label: name }") === "{ label: ctx.name }");
console.assert(c.transform("'name'") === "'name'");
console.assert(c.transform('"name"') === '"name"');

c.pushScope(["$item"]);
console.assert(c.transform("$item.name") === "item?.name");
c.popScope();
```

> Note
> Exact formatting can vary if you intentionally change whitespace generation. Test semantic strings or normalize whitespace if needed.

---

# **17.10 Maintaining `@props(...)` Safely**

`@props(...)` is one of the more complex parser-adjacent features in this module.

It supports:

* object-style syntax
* array-style Blade syntax
* `=>` delimiters
* `:` delimiters
* bare keys
* computed keys
* default values

## **17.10.1 Cases that must remain supported**

```blade
@props({ title: 'Untitled' })

@props(['title' => 'Untitled'])

@props(['size'])

@props([size, theme => 'dark'])

@props({ [dynamicKey]: value })

@props([[dynamicKey] => value])

@props(foo, bar)
```

## **17.10.2 Why delimiter handling matters**

The helper prefers `=>` only when the outer container is `[...]`.

That prevents this object-form value from being misread:

```blade
@props({
  handler: (event) => submit(event)
})
```

If `=>` were always preferred, the arrow function could be mistaken for the key/value delimiter.

## **17.10.3 Recommended tests**

```js
const cases = [
  "({ title: 'Untitled' })",
  "(['title' => 'Untitled'])",
  "(['size'])",
  "([size, theme => 'dark'])",
  "({ [dynamicKey]: value })",
  "([[dynamicKey] => value])",
  "(foo, bar)",
];
```

For each case, compile a tiny component AST with `@props(...)` and inspect generated source.

---

# **17.11 Maintaining Component Compilation Safely**

`compileComponent(node, buffer)` is responsible for `COMPONENT` AST nodes.

It does four important things:

1. Parses attributes into a props object.
2. Extracts named slots from child components named `"slot"`.
3. Captures non-slot children as the default slot.
4. Calls:

```js
ctx.__env.renderComponent(name, props, slots, defaultHtml, ctx)
```

## **17.11.1 Component contract to preserve**

Runtime implementers expect this call shape:

```js
await ctx.__env.renderComponent(
  componentName,
  propsObject,
  slotsObject,
  defaultHtml,
  ctx
)
```

Do not change argument order without coordinating with runtime adapters.

## **17.11.2 Slot extraction rules to preserve**

A child becomes a named slot if:

```js
child.type === "COMPONENT" && child.name === "slot"
```

Slot name resolution order:

1. `child.slotName`
2. `name="..."` inside `child.attrs`
3. fallback `"slot"`

## **17.11.3 Attribute parsing rules to preserve**

`parseProps(attrs)` recognizes:

```html
title="Hello"
:count="count"
wire:model.live="name"
@click="save"
x-on:click="save"
data-id="123"
aria-label="Close"
```

Dynamic props begin with `:` and are transformed + unwrapped.

Static props are emitted as string literals.

---

# **17.12 Maintaining Layout Semantics Safely**

Layout support depends on three pieces:

* `layout`
* `sections`
* `__RN_PARENT_TOKEN`

## **17.12.1 Contract to preserve**

At the end of the generated renderer:

```js
if (layout) return { layout, sections };
return html;
```

This means the runtime must handle the two return shapes.

## **17.12.2 `@parent` behavior**

`@parent` appends a sentinel token.

`@yield` and `@section ... @show` check whether child section content includes the token.

If yes, they replace the token with the parent content.

## **17.12.3 Avoid changing the token casually**

The token is currently:

```js
'\u0000__RN_PARENT__\u0000'
```

It uses null characters to reduce collision risk.

Changing it can break compatibility with already-compiled templates if your system caches compiled output.

---

# **17.13 Development-Time Validation Helpers**

The compiler itself silently ignores unknown directives.

For production-quality developer experience, add validation before compiling.

## **17.13.1 Known directive set**

```js
const BUILT_INS = new Set([
  "extends", "section", "yield", "hasSection", "parent",
  "push", "prepend", "stack",
  "include", "includeIf", "includeWhen", "includeUnless", "includeFirst", "each",
  "csrf", "method",
  "if", "elseif", "else", "foreach", "forelse", "for", "while", "isset", "empty",
  "continue", "break", "do", "unless",
  "switch", "case", "default",
  "php", "json", "jsondd",
  "class", "style",
  "component", "props",
  "slot", "slotdefault", "hasslot", "slotexists", "unlessslot", "hasanyslot",
  "once", "macro", "call",
  "island", "islandfallback",
  "verbatim", "docscode",
]);
```

## **17.13.2 AST validation**

```js
function validateAst(ast, options = {}) {
  const custom = options.directives instanceof Map
    ? new Set(options.directives.keys())
    : new Set();

  const warnings = [];

  function walk(nodes, path = "root") {
    for (let i = 0; i < (nodes || []).length; i++) {
      const node = nodes[i];
      const here = `${path}.children[${i}]`;

      if (!node || typeof node !== "object") {
        warnings.push(`${here}: node is not an object`);
        continue;
      }

      if (node.type === "DIRECTIVE") {
        if (!BUILT_INS.has(node.name) && !custom.has(node.name)) {
          warnings.push(`${here}: unknown directive @${node.name}`);
        }
      }

      if (Array.isArray(node.children)) {
        walk(node.children, here);
      }

      if (Array.isArray(node.emptyChildren)) {
        walk(node.emptyChildren, `${here}.emptyChildren`);
      }
    }
  }

  walk(ast.children || []);

  return warnings;
}
```

## **17.13.3 Usage**

```js
const warnings = validateAst(ast, { directives });

for (const warning of warnings) {
  console.warn("[RawNode Compiler]", warning);
}
```

This prevents silent no-op directives from reaching production unnoticed.

---

# **17.14 Recommended Maintainer Test Suite**

A small but powerful test suite should cover:

## **17.14.1 Core output**

```js
compile TEXT
compile INTERPOLATION
compile RAW_INTERPOLATION
render returns html string
render returns { layout, sections } with @extends
```

## **17.14.2 Expression rewriting**

```js
name → ctx.name
$name → ctx.name
user.name → ctx.user?.name
store.count → ctx.$store?.count
loop local $item.name → item?.name
object literal keys remain unprefixed
strings remain unchanged
```

## **17.14.3 Directives**

```js
@if / @elseif / @else
@unless
@foreach key/value locals
@forelse emptyChildren
@section / @yield / @parent
@push / @prepend / @stack
@include variants
@props supported syntaxes
@macro / @call
@component / @slot directive form
COMPONENT node form
@json / @jsondd
@class / @style
@island
@docscode
```

## **17.14.4 Runtime hooks**

```js
missing toEntries throws for @foreach
missing include throws for @include
missing renderComponent throws for COMPONENT nodes
custom escape is used
custom json is used
```

## **17.14.5 Safety**

```js
INTERPOLATION escapes HTML
RAW_INTERPOLATION does not escape
@json env hook can encode < and >
@class does not escape class keys
@style does not sanitize CSS declarations
```

---

# **17.15 Maintainer Checklist Before Merging Compiler Changes**

Use this checklist before changing `Compiler.js`.

| Check                                           | Why                                              |
| ----------------------------------------------- | ------------------------------------------------ |
| Generated output still exports `render(ctx)`    | Public compiled module contract                  |
| `render(ctx)` still returns async closure       | Includes/components rely on `await`              |
| `layout` return shape unchanged                 | Layout runtime depends on `{ layout, sections }` |
| Existing directives still dispatched            | Avoid accidental no-op regressions               |
| New directives use `nextVar(...)` for internals | Avoid generated variable collisions              |
| New locals use `pushScope/popScope`             | Avoid incorrect `ctx.*` rewriting                |
| Runtime features delegate to `ctx.__env`        | Keeps compiler environment-neutral               |
| `transform()` tests pass                        | Prevent expression regressions                   |
| `@props` syntax tests pass                      | Prevent component API regressions                |
| Security notes updated                          | Raw output/codegen changes affect safety         |
| Debug/error messages are actionable             | Improves developer experience                    |

---

# **17.16 Summary**

`Compiler.js` is easy to extend when you respect its core design:

```text
Compile-time:
  walk AST → emit JS source lines

Runtime:
  render(ctx) → async closure → append strings / call ctx.__env
```

The safest changes:

* add custom inline directives through `options.directives`
* add runtime behavior through `ctx.__env`
* add built-in directives with `compileX(node, buffer)` and a `processNodes()` case
* use `pushScope/popScope` for locals
* use `nextVar(prefix)` for internal variables
* keep `transform()` changes rare and heavily tested

When extended carefully, the compiler remains small, predictable, and powerful enough to support RawNode’s Blade-like isomorphic rendering model.

---

Reply: **“Begin Chapter 18”** to continue.

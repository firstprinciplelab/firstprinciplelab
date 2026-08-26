# **RawNode Reactive Compiler — `resources/assets/js/reactive/compiler/Compiler.js` Documentation**

## **CHAPTER 15 — Reference Appendix**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **15.1 Glossary**

This chapter is a “single source of truth” appendix: vocabulary, node shapes, directive mapping, runtime contracts, and internal sentinels used by the compiler.

### **Core terms**

* **AST (Abstract Syntax Tree)**
  A tree of nodes representing your template. `Compiler` consumes this and emits JavaScript source code.

* **Node**
  An object in `ast.children` with a `type` (e.g. `TEXT`, `DIRECTIVE`). The compiler dispatches each node to a `compile*()` method. 

* **Directive**
  A node with `type: 'DIRECTIVE'` and a `name` (e.g. `if`, `foreach`, `section`). Directives generate control flow and/or call into `ctx.__env`. 

* **Interpolation**
  An expression node rendered into HTML:

  * `INTERPOLATION` is **escaped** via `__escape(...)`
  * `RAW_INTERPOLATION` is **not escaped** (raw string insertion)

* **`ctx`**
  The data context you render with. The compiler rewrites most identifiers to `ctx.<name>` unless the identifier is local, reserved, or global. 

* **`ctx.__env`**
  The rendering “environment” contract. Includes helpers for includes, stacks, CSRF fields, component rendering, etc. The compiler expects these methods at runtime when related directives are present. 

* **Local variables**
  Names introduced by loops (`@foreach`), macros (`@macro` params), or internal helper injections. Locals are tracked in `scopeStack` so they are *not* rewritten to `ctx.*`. 

* **Parent section token**
  The sentinel string `\u0000__RN_PARENT__\u0000` used to implement `@parent` substitution inside sections/yields. 

---

# **15.2 AST Shape Reference (✅ Confirmed)**

The compiler assumes an AST with a top-level object containing `children: Node[]`. It iterates `this.ast.children` in `compile()` → `processNodes(...)`. 

> Note
> The compiler is *not* a parser. It does not validate AST structure deeply; missing properties usually become `undefined` and may lead to invalid output or runtime errors.

## **15.2.1 Node types**

| `type`              | Minimal shape                                                        | Used fields (by compiler)                                      | Meaning                                                 |
| ------------------- | -------------------------------------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------- |
| `TEXT`              | `{ type:'TEXT', value:string }`                                      | `value`                                                        | Literal template text appended to output.               |
| `INTERPOLATION`     | `{ type:'INTERPOLATION', value:string }`                             | `value`                                                        | Escaped expression append.                              |
| `RAW_INTERPOLATION` | `{ type:'RAW_INTERPOLATION', value:string }`                         | `value`                                                        | Raw (unescaped) expression append.                      |
| `COMPONENT`         | `{ type:'COMPONENT', name:string, attrs?:string, children?:Node[] }` | `name`, `attrs`, `children`, *(optional)* `slotName`           | Component render via `ctx.__env.renderComponent(...)`.  |
| `DIRECTIVE`         | `{ type:'DIRECTIVE', name:string, args?:string, children?:Node[] }`  | `name`, `args`, `children`, *(some)* `closer`, `emptyChildren` | Blade-like control flow / helpers.                      |

## **15.2.2 Directive-only optional fields**

Some directives read extra properties:

* `node.closer`
  Used by `@section` to select behavior like `append` and `show`. 

* `node.emptyChildren`
  Used by `@forelse` as the “empty” branch body.  *(the node property itself is referenced later in the method body)*

* `node.children`
  Common across block directives (`@if`, `@foreach`, `@switch`, etc.). 

---

# **15.3 Supported Directives Matrix (✅ Confirmed)**

This is the authoritative list of directive `name`s dispatched by `processNodes()`.

> Warning
> If a directive name is **not in this table**, it will be ignored unless you registered it in `options.directives` (custom directive map). 

## **15.3.1 Built-in directive dispatch table**

| Directive `name` | Compiled by                 | High-level behavior                                                                          |   |               |
| ---------------- | --------------------------- | -------------------------------------------------------------------------------------------- | - | ------------- |
| `extends`        | `compileExtends`            | Sets `layout = <expr>`; render returns `{ layout, sections }` if layout set.                 |   |               |
| `section`        | `compileSection`            | Captures section body into `sections[name]` (overwrite or append). Supports `@show`.         |   |               |
| `yield`          | `compileYield`              | Outputs child section if provided via `ctx.__sections`, else parent section, else default.   |   |               |
| `hasSection`     | `compileHasSection`         | Conditional render if parent/child section exists (non-empty).                               |   |               |
| `parent`         | `compileParent`             | Inserts special parent token for later substitution.                                         |   |               |
| `push`           | `compilePush`               | Pushes captured block into `ctx.__env.push(name, content)`.                                  |   |               |
| `prepend`        | `compilePrepend`            | Prepends captured block via `ctx.__env.prepend(...)`.                                        |   |               |
| `stack`          | `compileStack`              | Outputs `ctx.__env.stack(name, default)`.                                                    |   |               |
| `include`        | `compileInclude`            | `await ctx.__env.include(expr, ctx)` (ctx passed for scope).                                 |   |               |
| `includeIf`      | `compileIncludeIf`          | `await ctx.__env.includeIf(...)`.                                                            |   |               |
| `includeWhen`    | `compileIncludeWhen`        | `await ctx.__env.includeWhen(...)`.                                                          |   |               |
| `includeUnless`  | `compileIncludeUnless`      | `await ctx.__env.includeUnless(...)`.                                                        |   |               |
| `includeFirst`   | `compileIncludeFirst`       | `await ctx.__env.includeFirst(...)`.                                                         |   |               |
| `each`           | `compileEach`               | `await ctx.__env.each(...)`.                                                                 |   |               |
| `csrf`           | `compileCsrf`               | Outputs `ctx.__env.csrfField()`.                                                             |   |               |
| `method`         | `compileMethod`             | Outputs `ctx.__env.methodField(method)`.                                                     |   |               |
| `if`             | `compileIf`                 | `if (unwrap(cond)) { ... }`.                                                                 |   |               |
| `elseif`         | `compileElseIf`             | `} else if (...) {`.                                                                         |   |               |
| `else`           | `compileElse`               | `} else {`.                                                                                  |   |               |
| `foreach`        | `compileForeach`            | Iterates `ctx.__env.toEntries(collection)`; scopes `$key/$value`.                            |   |               |
| `forelse`        | `compileForelse`            | Like foreach + empty branch if no entries.                                                   |   |               |
| `for`            | `compileFor`                | Emits JS `for (<expr>) { ... }`.                                                             |   |               |
| `while`          | `compileWhile`              | Emits JS `while (<expr>) { ... }`.                                                           |   |               |
| `isset`          | `compileIsset`              | Checks a temp var is not `undefined`/`null`.                                                 |   |               |
| `empty`          | `compileEmpty`              | Uses `ctx.__env.isEmpty(expr)` to gate content.                                              |   |               |
| `continue`       | `compileContinue`           | Emits `continue;`.                                                                           |   |               |
| `break`          | `compileBreak`              | Emits `break;`.                                                                              |   |               |
| `do`             | `compileDo`                 | Emits an expression statement: `<transformed expr>;`.                                        |   |               |
| `unless`         | `compileUnless`             | Inverted condition: `if (!(cond)) { ... }`.                                                  |   |               |
| `switch`         | `compileSwitch`             | Emits `switch(unwrap(val)) { ... }`.                                                         |   |               |
| `case`           | `compileCase`               | Emits `case <unwrap(val)>:`.                                                                 |   |               |
| `default`        | `compileDefault`            | Emits `default:`.                                                                            |   |               |
| `php`            | `compilePhp`                | Inline JS statement(s), or block passthrough of TEXT nodes.                                  |   |               |
| `json`           | `compileJson`               | Uses `ctx.__env.json` if present, else `JSON.stringify`.                                     |   |               |
| `jsondd`         | `compileJsondd`             | JSON pretty output wrapped in `<pre>...</pre>`.                                              |   |               |
| `class`          | `compileClass`              | Builds `class="..."` from object entries (truthy values).                                    |   |               |
| `style`          | `compileStyle`              | Builds `style="..."` from object entries (truthy values).                                    |   |               |
| `component`      | `compileComponentDirective` | Starts/ends a component capture via `ctx.__env.*Component(...)`.                             |   |               |
| `props`          | `compileProps`              | Assign defaults into `ctx` and forget from attribute bag if present.                         |   |               |
| `slot`           | `compileSlot`               | Slot capture via `ctx.__env.startSlot/endSlot`.                                              |   |               |
| `slotdefault`    | `compileSlotDefault`        | Outputs fallback if slot is absent (`ctx.$slots                                              |   | ctx.slots`).  |
| `hasslot`        | `compileHasSlot`            | Conditional render when slot exists.                                                         |   |               |
| `slotexists`     | `compileSlotExists`         | Alias of hasslot.                                                                            |   |               |
| `unlessslot`     | `compileUnlessSlot`         | Conditional render when slot does **not** exist.                                             |   |               |
| `hasanyslot`     | `compileHasAnySlot`         | Conditional render when slot bag has `.any()`.                                               |   |               |
| `once`           | `compileOnce`               | Once-capture via `ctx.__env.startOnce/endOnce`.                                              |   |               |
| `macro`          | `compileMacro`              | Defines an async function macro in scope.                                                    |   |               |
| `call`           | `compileCall`               | `buffer += await (<expr>);`.                                                                 |   |               |
| `island`         | `compileIsland`             | Wraps subtree with `<div data-rn-island="...">`.                                             |   |               |
| `islandfallback` | `compileIslandFallback`     | Outputs expression directly (fallback content).                                              |   |               |
| `verbatim`       | `compileVerbatim`           | Pass-through: compiles children without special handling.                                    |   |               |
| `docscode`       | `compileDocsCode`           | Captures literal children text into a template literal and calls `ctx.__env.docsCode(...)`.  |   |               |

## **15.3.2 Custom directives (✅ Confirmed)**

If `options.directives` is a `Map` where keys are directive names and values are `(expr: string) => string`, the compiler calls your handler and appends the returned JavaScript expression into the buffer. 

> Warning
> Your custom directive handler runs at **compile time** (inside the compiler process), not at runtime. If it throws, compilation logs an error and the directive contributes nothing. 

## **15.3.3 “Present but not dispatched” methods (✅ Confirmed)**

These exist in the class but are not reachable via the built-in `processNodes()` switch:

* `compileError(...)` exists, but there is **no `case 'error'`** in `processNodes()`. The only way it would run is if some upstream parser emits a different name (not shown) or you route it via custom directive logic (not directly possible without changing compiler). 

* `compileOn(...)` exists, but there is **no `case 'on'`** in `processNodes()` either. (So `@on(...)` is not compiled by default.) 

---

# **15.4 Runtime Contract Appendix: `ctx` + `ctx.__env`**

The compiler’s output is an **ES module** that exports:

* `export function render(ctx) { return async () => { ... } }` 

Because the inner closure is **`async`**, the environment hooks can return Promises and the compiler can `await` them (components, includes, etc.). 

## **15.4.1 Minimum `ctx` expectations**

| Property                             | Type             | Required?                    | Used by                                   | Meaning                                                                                           |
| ------------------------------------ | ---------------- | ---------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `ctx.__env`                          | object           | Required for most directives | many                                      | Env contract object (see next table).                                                             |
| `ctx.__sections`                     | object or `null` | Optional                     | `@yield`, `@section @show`, `@hasSection` | Child-provided sections (typically from layout composition).                                      |
| `ctx.$slots` / `ctx.slots`           | slot bag         | Optional                     | slot directives                           | Slot bag with `has(name)` and optional `any()`.                                                   |
| `ctx.$attributes` / `ctx.attributes` | attribute bag    | Optional                     | `@props`                                  | If it looks like an “attribute bag” (`.__rnAttrBag` + `.forget(k)`), props removal is attempted.  |

## **15.4.2 `ctx.__env` methods used by the compiler**

| Method                                                  | Required?                                | Called from      | Expected behavior                                                                                    |
| ------------------------------------------------------- | ---------------------------------------- | ---------------- | ---------------------------------------------------------------------------------------------------- |
| `escape(v)`                                             | Optional                                 | interpolation    | If present, used for HTML escaping; otherwise the compiler injects a fallback escaper.               |
| `renderComponent(name, props, slots, defaultHtml, ctx)` | Required if using `<Component>` nodes    | component nodes  | Must return a string (or string-like) that becomes part of the HTML output. Awaited.                 |
| `toEntries(collection)`                                 | Required if using `@foreach/@forelse`    | loops            | Must return iterable of `[key, value]` entries. Used with `for (const [k,v] of entries)`.            |
| `include(expr, ctx)`                                    | Required if using `@include`             | include          | Must return string; awaited. `ctx` is forwarded explicitly to preserve scope.                        |
| `includeIf/When/Unless/First(expr, ctx)`                | Required if used                         | include variants | Same as include; awaited.                                                                            |
| `each(expr, ctx)`                                       | Required if used                         | `@each`          | Returns string; awaited.                                                                             |
| `csrfField()`                                           | Required if used                         | `@csrf`          | Returns HTML string to append.                                                                       |
| `methodField(method)`                                   | Required if used                         | `@method`        | Returns HTML string to append.                                                                       |
| `isEmpty(value)`                                        | Required if used                         | `@empty`         | Returns boolean-like.                                                                                |
| `push(name, content)`                                   | Required if used                         | `@push`          | Adds content to a named stack.                                                                       |
| `prepend(name, content)`                                | Required if used                         | `@prepend`       | Adds content to start of stack.                                                                      |
| `stack(name, default)`                                  | Required if used                         | `@stack`         | Resolves stack content (or default).                                                                 |
| `startComponent(...)` / `endComponent(buffer)`          | Required if using `@component` directive | `@component`     | Implements capture-based components (buffer slicing). `endComponent` returns the new buffer string.  |
| `startSlot(name, at)` / `endSlot(buffer)`               | Required if using `@slot` directive      | `@slot`          | Slot capture for `@component` blocks. `endSlot` returns updated buffer.                              |
| `startOnce(key, at)` / `endOnce(buffer)`                | Required if using `@once`                | `@once`          | Once-only capture for repeated render paths.                                                         |
| `docsCode(...)`                                         | Required if using `@docscode`            | `@docscode`      | Formats docs code content; signature supports 1 or 2 args.                                           |
| `json(value)`                                           | Optional                                 | `@json/@jsondd`  | If present, used instead of `JSON.stringify`.                                                        |

> Warning
> If you render a template that uses a directive requiring a missing `ctx.__env` method, the compiled render function will throw at runtime (or reject, since it’s async). The compiler does not polyfill most env hooks. 

---

# **15.5 Identifier Rewrite & Optional-Chaining Cheatsheet**

`transform(code)` is the critical compiler bridge between Blade-ish template expressions and safe JS access.

## **15.5.1 Blade arrow normalization (`->` → `.`)**

Before anything else, the compiler rewrites Blade’s property access `->` into JS dot access **outside of strings**. 

```js
// Template expression
$user->profile->name

// After normalization + rewriting
ctx.user?.profile?.name
```

## **15.5.2 “Simple dotted path” fast-path (✅ Confirmed)**

If your expression is just a dotted chain like `a.b.c` (no operators, no calls), the compiler emits optional chaining for **isomorphic safety**:

* `user.name` → `ctx.user?.name`
* `user.profile.name` → `ctx.user?.profile?.name`

Locals also get optional chaining:

* `$item.name` where `$item` is local → `item?.name` 

This only triggers for expressions matching `SIMPLE_PATH` (letters/digits/`_`/`$` + dots). 

## **15.5.3 Reserved & global identifiers**

The transformer avoids rewriting if the identifier is:

* `ctx` itself
* in `this.reserved` (compiler’s reserved set)
* in `this.globals` (defaults to `DEFAULT_GLOBALS` unless overridden via `options.globals`) 

## **15.5.4 Locals (`scopeStack`)**

If an identifier is in scope (tracked in `scopeStack`), it is **not** rewritten to `ctx.*`. This is how `$key`, `$value`, macro params, and injected locals behave. 

## **15.5.5 Special case: `store` → `ctx.$store`**

If you reference `store`, it becomes `ctx.$store` (not `ctx.store`). This is explicitly hard-coded both in the simple-path fast-path and in the general rewrite pass. 

---

# **15.6 Sections, Layouts, and the Parent Token**

The compiler supports layout composition via:

* `@extends(...)` → sets a runtime `layout` variable
* `@section(...)` → populates `sections[name]`
* `@yield(...)` → emits final content based on child overrides + defaults
* `@parent` → inserts a placeholder token to be replaced later

## **15.6.1 Layout return mode (✅ Confirmed)**

If `layout` is set, the compiled render returns:

```js
{ layout, sections }
```

instead of the HTML string. 

## **15.6.2 Parent token substitution logic (✅ Confirmed)**

* `@parent` outputs the sentinel token. 
* `@yield` and `@section @show` detect that token inside `__child` and replace it with the parent content. 

This makes classic Blade-style behavior possible:

```blade
@section('content')
  Base content
@endsection

{{-- child --}}
@section('content')
  Before @parent After
@endsection
```

At runtime, the `@parent` token is replaced with the base section string.

---

# **15.7 Islands & Documentation Code Blocks**

## **15.7.1 `@island(id)` markers (✅ Confirmed)**

`@island(...)` wraps output with a deterministic attribute marker:

```html
<div data-rn-island="ID"> ... </div>
```

The ID is stringified at runtime from the expression. 

> Note
> The compiler itself does not hydrate islands. It only emits the DOM marker; hydration is external.

## **15.7.2 `@docscode` literal capture (✅ Confirmed)**

`@docscode` collects raw child text and escapes it for safe embedding in a template literal, then calls `ctx.__env.docsCode(...)`. 

This is important because it prevents accidental `${...}` interpolation inside the compiled template literal (it escapes `${` sequences). 

---

# **15.8 Error Handling & Safety Behaviors**

This module mixes two kinds of “safety”:

1. **Output safety** (escaping)
2. **Runtime exception safety** (try/catch around certain directives)

## **15.8.1 Escaping behavior (✅ Confirmed)**

* The compiled render defines `__escape` as:

  * `ctx.__env.escape` if it exists and is a function
  * otherwise, a built-in replacement that escapes `& < > " '` 

* `INTERPOLATION` appends `__escape(unwrap(expr))`.

* `RAW_INTERPOLATION` appends `unwrap(expr) ?? ''` (no escaping).

> Warning
> `RAW_INTERPOLATION` is intentionally unsafe. Only use it when you control the HTML string.

## **15.8.2 Directive-level try/catch (✅ Confirmed)**

* `@class` and `@style` compilation emits a `try { ... } catch (e) { console.error(...) }` guard around evaluating the expression/object. (This prevents a broken class/style expression from aborting the entire render.) 

* Most other directives do **not** wrap runtime evaluation in try/catch. If an expression throws, the async render function rejects.

## **15.8.3 `compileError` is “implemented but unreachable by default”**

`compileError` is implemented with a local `$message/message` scope injection. 

However, because `processNodes()` does not dispatch a directive named `error`, this behavior will not be used unless the compiler is modified. 

---

# **15.9 Internal Compiler State Snapshot**

A `Compiler` instance has these key fields:

* `ast`: the input AST
* `directives`: `Map` of custom directive handlers
* `code`: array of emitted JS source lines
* `scopeStack`: stack of `Set`s for local identifiers
* `reserved`: instance-level reserved identifiers
* `globals`: either `options.globals` (Set) or `DEFAULT_GLOBALS`
* `varCount`: counter used by `nextVar(prefix)` to produce unique names 

The compiler’s “variable generator” is intentionally simple:

```js
nextVar(prefix) {
  return `${prefix}_${this.varCount++}`;
}
```



> Note
> `libPath` and `imports` exist on the instance but are not used in the shown compilation output paths (they appear to be reserved for future expansion).

---

# **15.10 End-to-End Compilation Flow (ASCII Diagram)**

```text
Template AST
  |
  |  new Compiler(ast, options)
  v
compiler.compile()
  |
  |  emits JS source:
  |    export function render(ctx) { return async () => { ... } }
  v
Compiled Module (string)
  |
  |  import + call render(ctx)
  v
Async render closure
  |
  |  processNodes(ast.children)
  |     - TEXT             -> append literal
  |     - INTERPOLATION     -> __escape(unwrap(transform(expr)))
  |     - DIRECTIVE         -> emit control flow / ctx.__env calls
  |     - COMPONENT         -> await ctx.__env.renderComponent(...)
  v
HTML string  OR  { layout, sections }
```

The “layout return mode” is the only branch that changes the return type of the render closure. 

---

# **15.11 Summary**

This appendix gives you the hard edges you need for production:

* ✅ Confirmed AST node shapes and which properties are read
* ✅ Confirmed directive dispatch list (and what is *not* dispatched)
* ✅ Confirmed rewrite rules (`transform`) including optional chaining fast-path and `store → ctx.$store`
* ✅ Confirmed layout/sections/parent-token mechanics
* ✅ Confirmed `ctx.__env` method contract expectations



---

Reply: **“Begin Chapter 16”** to continue.

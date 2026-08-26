# **RawNode Reactive — `resources/assets/js/reactive/compiler/Compiler.js` Documentation**

## **CHAPTER 13 — Reference Appendix**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Glossary (Module-Specific Terms)**

This appendix defines the terms you’ll see repeatedly across the compiler’s code-generation pipeline. All definitions below are based strictly on what `Compiler.js` reads/writes at runtime and during compilation. 

| Term                       | Meaning in `Compiler.js`                                                                                                       | Confirmed by                                                                                     |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| **AST**                    | An object with at least `{ children: Node[] }`, where each node is a structured representation of parsed template content.     | `compile()` calls `this.processNodes(this.ast.children, 'html')`.                                |
| **Node**                   | One of: `TEXT`, `INTERPOLATION`, `RAW_INTERPOLATION`, `COMPONENT`, `DIRECTIVE`.                                                | `processNodes()` dispatches by `node.type`.                                                      |
| **Buffer**                 | A string variable name (usually `"html"`) that receives generated HTML fragments via `+=`.                                     | The compiler emits lines like `${buffer} += ...` throughout.                                     |
| **`ctx`**                  | The render context object passed into `render(ctx)`. All data access is rewritten to `ctx.*` unless local.                     | Generated code is `export function render(ctx) { return async () => { ... } }`.                  |
| **`ctx.__env`**            | “Environment” object: provides helper methods used by generated code (includes, stacks, components, etc.).                     | Generated code calls `ctx.__env.*` in multiple directives.                                       |
| **Signal / “signal-like”** | Any value that is a function: the compiler “unwraps” it by calling it; otherwise uses the value directly.                      | `unwrap(expr)` produces `(typeof (expr) === 'function' ? (expr)() : (expr))` and is used widely. |
| **Local**                  | An identifier that should *not* be rewritten to `ctx.*`. Locals come from loop variables, macro params, and scoped injections. | `scopeStack` + `isLocal()` are used by `transform()`.                                            |
| **`scopeStack`**           | Array of `Set`s representing nested scopes of locals.                                                                          | Initialized and consulted via `isLocal()`.                                                       |
| **Directive**              | An AST node with `type: 'DIRECTIVE'` and `name` (e.g. `if`, `foreach`, `section`, …).                                          | `processNodes()` uses `switch (node.name)`.                                                      |
| **Component node**         | An AST node with `type: 'COMPONENT'` and `name`. The compiler compiles it via `ctx.__env.renderComponent(...)`.                | `processNodes()` routes `COMPONENT` → `compileComponent()`.                                      |
| **Slot (component child)** | A child component with `child.name === 'slot'` that becomes an entry in a generated `slots` object.                            | `compileComponent()` extracts slots from component children.                                     |
| **`__RN_PARENT_TOKEN`**    | A sentinel string injected by `@parent` to later merge child and parent sections.                                              | Used by `compileParent()` and checked in `@yield` / `@section ... @show`.                        |

---

# **2. AST Shape Snapshots**

These are not “official types” exported by the module; they are **the minimum shapes the compiler consumes**.

> Note
> ✅ Confirmed means “the compiler reads these fields.”
> ⚠️ Needs verification means “your upstream parser may require more fields, but `Compiler.js` doesn’t care.”

## **2.1 Root AST**

```ts
type AstRoot = {
  children: Node[];
};
```

✅ Confirmed: `compile()` accesses `this.ast.children`. 

## **2.2 Node Union**

```ts
type Node =
  | TextNode
  | InterpolationNode
  | RawInterpolationNode
  | ComponentNode
  | DirectiveNode;
```

✅ Confirmed: `processNodes()` dispatches exactly these. 

### **Text**

```ts
type TextNode = {
  type: "TEXT";
  value: string;
};
```

✅ Confirmed: `compileText()` uses `node.value`. 

### **Escaped interpolation**

```ts
type InterpolationNode = {
  type: "INTERPOLATION";
  value: string; // JS-like expression string
};
```

✅ Confirmed: `compileInterpolation()` transforms `node.value` and escapes it. 

### **Raw interpolation**

```ts
type RawInterpolationNode = {
  type: "RAW_INTERPOLATION";
  value: string; // JS-like expression string
};
```

✅ Confirmed: `compileRawInterpolation()` transforms `node.value` and appends without escaping. 

### **Component**

```ts
type ComponentNode = {
  type: "COMPONENT";
  name: string;        // component name (string literal in generated call)
  attrs?: string;      // raw attribute string to parse into props
  children?: Node[];   // children to become default slot
  // Optional: used only if your parser sets it for <slot> children
  slotName?: string;
};
```

✅ Confirmed: `compileComponent()` reads `name`, `attrs`, `children`, and optionally `slotName`. 

### **Directive**

```ts
type DirectiveNode = {
  type: "DIRECTIVE";
  name: string;           // directive name, e.g. "if", "section", "foreach"
  args?: string;          // raw args string (compiler parses/splits it)
  children?: Node[];      // body nodes (when directive “wraps” content)
  emptyChildren?: Node[]; // @forelse empty block
  closer?: string;        // used by @section closer modes (append/show/etc.)
};
```

✅ Confirmed: the compiler reads `name`, `args`, `children`, `emptyChildren`, `closer` in different directives.

## **2.3 Structural expectations (important)**

The compiler **does not validate** directive structure for correctness. It emits JS fragments assuming your AST sequence forms valid JS.

Example: `@if`, `@elseif`, `@else` are emitted as `if (...) {`, `} else if (...) {`, `} else {` respectively—so they must appear in a structurally valid order or you’ll generate invalid JS. ✅ Confirmed by the emitted fragments in `processNodes()` routing. 

---

# **3. Built-in Directive Index**

This is the authoritative list of directive names recognized by the default `processNodes()` switch.

✅ Confirmed: these `case` branches exist.

## **3.1 Directive table (name → meaning)**

| Directive `node.name`                                                               | Category          | Emits output to buffer? | Notes                                                          |   |              |
| ----------------------------------------------------------------------------------- | ----------------- | ----------------------- | -------------------------------------------------------------- | - | ------------ |
| `extends`                                                                           | Layout            | ❌                       | Sets `layout` variable.                                        |   |              |
| `section`                                                                           | Layout            | ✅ (sometimes)           | Stores section; `@show` also outputs immediately.              |   |              |
| `yield`                                                                             | Layout            | ✅                       | Outputs resolved section (child overrides parent).             |   |              |
| `hasSection`                                                                        | Layout            | ✅ (conditional)         | Renders children only if section exists.                       |   |              |
| `parent`                                                                            | Layout            | ✅                       | Injects `__RN_PARENT_TOKEN`.                                   |   |              |
| `push` / `prepend` / `stack`                                                        | Stacks            | `stack` ✅, others ❌     | Calls `ctx.__env.push/prepend/stack`.                          |   |              |
| `include` / `includeIf` / `includeWhen` / `includeUnless` / `includeFirst` / `each` | Includes          | ✅                       | All include paths call `ctx.__env.*(…, ctx)` to inherit scope. |   |              |
| `csrf` / `method`                                                                   | Forms             | ✅                       | Calls `csrfField()` / `methodField()`.                         |   |              |
| `if` / `elseif` / `else` / `unless`                                                 | Conditionals      | ✅ (via children)        | Generates control flow; structure must be valid.               |   |              |
| `foreach` / `forelse` / `for` / `while`                                             | Loops             | ✅ (via children)        | `foreach/forelse` use `ctx.__env.toEntries(...)`.              |   |              |
| `continue` / `break`                                                                | Loop flow         | ❌                       | Emits JS statements.                                           |   |              |
| `do`                                                                                | JS statement      | ❌                       | Emits transformed expression as a statement.                   |   |              |
| `isset` / `empty`                                                                   | Checks            | ✅ (via children)        | `empty` delegates to `ctx.__env.isEmpty`.                      |   |              |
| `switch` / `case` / `default`                                                       | Switch            | ✅ (via children)        | Emits `switch (...) { ... }`.                                  |   |              |
| `php`                                                                               | Raw JS            | ❌                       | Injects raw JS lines or inline statement(s).                   |   |              |
| `json` / `jsondd`                                                                   | Debug/encoding    | ✅                       | Uses `ctx.__env.json` if present else `JSON.stringify`.        |   |              |
| `class` / `style`                                                                   | Attribute helpers | ✅                       | Runtime `try/catch` with `console.error`.                      |   |              |
| `component`                                                                         | Component blocks  | ✅                       | Uses `startComponent()` + `endComponent()`.                    |   |              |
| `props`                                                                             | Component props   | ❌                       | Sets defaults onto `ctx` and “forgets” from attribute bag.     |   |              |
| `slot` / `slotdefault` / `hasslot` / `slotexists` / `unlessslot` / `hasanyslot`     | Slots             | ✅ (some)                | All read `ctx.$slots                                           |   | ctx.slots`.  |
| `once`                                                                              | Control           | ✅                       | Uses `startOnce()` / `endOnce()`.                              |   |              |
| `macro` / `call`                                                                    | Macros            | `call` ✅                | `macro` creates async function returning string.               |   |              |
| `island` / `islandfallback`                                                         | Islands           | ✅                       | Wraps children in `<div data-rn-island="...">`.                |   |              |
| `verbatim`                                                                          | Pass-through      | ✅                       | Just compiles children normally.                               |   |              |
| `docscode`                                                                          | Docs rendering    | ✅                       | Calls `ctx.__env.docsCode(...)`.                               |   |              |

## **3.2 Custom directives**

If `this.directives` is a `Map`, and it has a handler for `node.name`, the compiler routes to `compileCustom()`. ✅ Confirmed. 

---

## **3.3 “Present in file, but not wired” (important edge)**

There are methods implemented in the class that **are not reachable** from the built-in `switch (node.name)` list.

### **`compileError()` is implemented, but `@error` is not in the switch**

✅ Confirmed: `compileError()` exists. 
✅ Confirmed: No `case 'error'` appears in the `processNodes()` switch excerpt shown.

> Warning
> As shipped in this file, a directive node `{ type: 'DIRECTIVE', name: 'error' }` will **not** invoke `compileError()` unless you modify `processNodes()` (or your parser emits a different directive name that *is* handled).

---

# **4. `ctx` / `ctx.__env` Runtime Contract Reference**

This module does not export types, but the generated render function calls a specific surface area on `ctx` and `ctx.__env`.

✅ Confirmed: the following are referenced directly by generated code.

## **4.1 `ctx` fields that may be read**

| Field                                | Used by                      | Expected type      | Notes                                                |
| ------------------------------------ | ---------------------------- | ------------------ | ---------------------------------------------------- |
| `ctx.__env`                          | Almost everything            | object             | Required for most directives.                        |
| `ctx.__sections`                     | layout/sections              | object (map-like)  | Used as “child sections” override source.            |
| `ctx.$slots` / `ctx.slots`           | slot directives              | `Map`-like         | Must have `.has(name)`; optional `.any()`.           |
| `ctx.$attributes` / `ctx.attributes` | `@props`                     | attribute-bag-like | Must have `.__rnAttrBag` truthy and `.forget(key)`.  |
| Any data properties                  | interpolations & expressions | any                | `transform()` rewrites identifiers to `ctx.*`.       |

## **4.2 `ctx.__env` methods/properties used**

| `ctx.__env.*`                                                                                       | Called from           | Sync/Async             | Purpose                                                             |
| --------------------------------------------------------------------------------------------------- | --------------------- | ---------------------- | ------------------------------------------------------------------- |
| `escape` (optional)                                                                                 | interpolations        | sync                   | Escapes interpolation output; fallback escapes `&<>"'`.             |
| `renderComponent(name, props, slots, defaultHtml, ctx)`                                             | component nodes       | **awaited**            | Renders a component by name.                                        |
| `toEntries(collection)`                                                                             | `foreach` / `forelse` | sync                   | Converts arrays/objects/iterables to `[k,v]` entries.               |
| `push(name, content)`                                                                               | `@push`               | sync/async-safe        | Pushes content onto a named stack.                                  |
| `prepend(name, content)`                                                                            | `@prepend`            | sync/async-safe        | Prepends content onto a named stack.                                |
| `stack(name, defaultValue)`                                                                         | `@stack`              | sync                   | Returns resolved stack HTML.                                        |
| `include(...)` / `includeIf(...)` / `includeWhen(...)` / `includeUnless(...)` / `includeFirst(...)` | include directives    | **awaited**            | Include rendering; **always receives `ctx`** for scope inheritance. |
| `each(...)`                                                                                         | `@each`               | **awaited**            | Repeats a partial for each item (Laravel-like).                     |
| `csrfField()`                                                                                       | `@csrf`               | sync                   | Returns a hidden CSRF input HTML string.                            |
| `methodField(method)`                                                                               | `@method`             | sync                   | Returns a hidden method spoofing input.                             |
| `isEmpty(value)`                                                                                    | `@empty`              | sync                   | Defines framework “emptiness”.                                      |
| `startComponent(...)` / `endComponent(html)`                                                        | `@component`          | `endComponent` awaited | Manages component block capture.                                    |
| `startSlot(name, startIndex)` / `endSlot(html)`                                                     | `@slot`               | sync                   | Captures a slot region within current buffer.                       |
| `startOnce(key, startIndex)` / `endOnce(html)`                                                      | `@once`               | sync                   | Ensures region renders once per key.                                |
| `docsCode(...)`                                                                                     | `@docscode`           | sync                   | Formats docs code blocks.                                           |
| `json` (optional)                                                                                   | `@json`, `@jsondd`    | sync                   | Custom JSON formatting; fallback is `JSON.stringify`.               |

> Tip
> Because the generated render closure is `async`, your `__env` methods can safely return Promises even when not explicitly awaited—**but only the ones the compiler actually `await`s are guaranteed to be sequenced** (e.g. includes, component rendering).

---

# **5. Generated Output Contracts (What `render(ctx)` Returns)**

## **5.1 Render function signature**

The compiler emits a module-level function:

```js
export function render(ctx) {
  return async () => {
    let html = '';
    // ...
    if (layout) return { layout, sections };
    return html;
  };
}
```

✅ Confirmed: `compile()` literally pushes those lines, including the layout return override. 

## **5.2 Two possible return shapes**

### **A) Normal template (no `@extends`)**

Returns:

```ts
type RenderResult = string;
```

✅ Confirmed: when `layout` remains `null`, it returns `html`. 

### **B) Layout template (`@extends(...)` present)**

Returns:

```ts
type RenderResult = { layout: any; sections: Record<string, string> };
```

✅ Confirmed: `compileExtends()` sets `layout`, and `compile()` checks `if (layout) return { layout, sections }`. 

> Note
> The compiler does **not** apply the layout itself. It returns `{ layout, sections }` so your runtime can perform a second-phase render of the layout with `ctx.__sections = sections` (or similar). ✅ Confirmed by the existence of `ctx.__sections` lookups in layout-related directives. 

---

# **6. `@parent` Token Semantics (String-Based Section Merging)**

## **6.1 What the compiler actually does**

1. `@parent` injects a sentinel token into the section output buffer.
2. When `@yield` (or `@section ... @show`) resolves a child section, it checks if the child content contains that token.
3. If yes, it replaces token occurrences with the parent section’s content.

✅ Confirmed: `compileParent()` appends `__RN_PARENT_TOKEN`. 

## **6.2 The practical consequence**

This is pure **string substitution**. There’s no AST-level merge.

> Warning
> Because it’s string-based, **if user content accidentally contains the token**, it could affect merges. The token includes NUL characters to reduce collision risk, but it’s still technically possible. ✅ Confirmed by token definition and insertion. 

---

# **7. Expression Transformer Cheat Sheet (`transform()` rules)**

This is the “rewrite engine” that makes Blade-ish expressions behave like `ctx`-scoped JS.

✅ Confirmed: expressions are passed through `transform()` in interpolations and directive args. 

## **7.1 High-level rules (in order)**

1. **Blade arrow normalization:** `->` becomes `.` outside string literals.
2. **Simple dotted path fast-path:** `foo.bar.baz` becomes optional-chained access on `ctx` (or local):
   `ctx.foo?.bar?.baz` (or `foo?.bar?.baz` if `foo` is local).
3. **Fallback token rewriting:** Identifiers not in locals/reserved/globals are rewritten to `ctx.<name>`.
4. **Special-case:** identifier `store` becomes `ctx.$store`.

✅ Confirmed: the transformer includes a “simple path” regex and optional chaining output, and special-cases `store`.

## **7.2 Examples**

| Input                                      | Output (conceptual) | Why                                        |
| ------------------------------------------ | ------------------- | ------------------------------------------ |
| `user.name`                                | `ctx.user?.name`    | Simple path → optional chaining.           |
| `$user.name`                               | `ctx.user?.name`    | `$` stripped; still ctx-scoped.            |
| `store.count`                              | `ctx.$store?.count` | `store` → `ctx.$store`.                    |
| `$item.name` (where `$item` is loop local) | `item?.name`        | Locals are not ctx-prefixed; `$` stripped. |
| `{ foo: bar }`                             | `{ foo: ctx.bar }`  | Object keys aren’t rewritten; values are.  |
| `obj.foo`                                  | `ctx.obj.foo`       | `.foo` property token is not rewritten.    |

> Tip
> “Local” means **present in `scopeStack`**—loop variables and macro parameters are registered as locals so they don’t become `ctx.*`.

---

# **8. Debug Strings & Log Signatures (for Grepping)**

These are the exact strings you can search for in logs.

## **8.1 Runtime log messages (in generated render code)**

| Location | Log prefix                   | When it triggers                                       |
| -------- | ---------------------------- | ------------------------------------------------------ |
| `@class` | `Error in @class directive:` | Runtime error inside the generated attribute builder.  |
| `@style` | `Error in @style directive:` | Runtime error inside the generated attribute builder.  |

## **8.2 Compile-time log messages (during compilation)**

| Location          | Log prefix                                        | When it triggers                               |
| ----------------- | ------------------------------------------------- | ---------------------------------------------- |
| `compileCustom()` | `Blade: Error compiling custom directive @<name>` | Your directive handler threw while compiling.  |

---

# **9. Internal State Snapshot (Compiler Instance)**

This is the state you can inspect if you’re extending the compiler or debugging compilation output.

✅ Confirmed: the constructor initializes these fields. 

```ts
class Compiler {
  ast: AstRoot;
  libPath: string;              // default "/libs"
  directives: Map<string, Function>;
  code: string[];               // generated JS lines
  imports: Map<any, any>;       // initialized, not used elsewhere in this file
  scopeStack: Set<string>[];    // locals tracking
  reserved: Set<string>;        // reserved identifiers for transform()
  globals: Set<string>;         // defaults to DEFAULT_GLOBALS, overridable via options.globals
  varCount: number;             // for nextVar()
}
```

> Note
> `imports` is created in the constructor but (as of the code shown) there are no other references to it in this module. ✅ Confirmed initialization. 

---

# **10. Summary (What this Appendix Gives You)**

You now have:

* The **minimum AST contract** the compiler consumes.
* The **directive name index** that the compiler recognizes by default.
* The **runtime contract** (`ctx` + `ctx.__env`) required for generated templates to execute.
* The **string-token semantics** for layout section merging via `@parent`.
* A **transform() cheat sheet** to predict how expressions will be rewritten.
* The **exact log strings** to search for in debugging sessions.

---

# 🎉 **CHAPTER 13 COMPLETE**

Reply: **“Begin Chapter 14”** to continue.

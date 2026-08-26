# **RawNode Reactive Compiler — `resources/assets/js/reactive/compiler/Compiler.js` Documentation**

## **CHAPTER 6 — Configuration & Options Deep Dive**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter documents **every configurable surface** of `Compiler.js`, strictly based on what the code actually does at runtime.

The compiler has **two layers of configuration**:

1. **Compile-time options** (passed to `new Compiler(ast, options)`), controlling how template expressions are rewritten and how custom directives compile.
2. **Runtime environment hooks** (provided via `ctx.__env` when the compiled `render(ctx)` executes), controlling escaping, includes, components, stacks, CSRF fields, etc.

> Note
> The compiler stores some values (like `libPath`) that are not currently used anywhere else in this module. Those are documented as “stored but unused” to avoid inventing behavior.

---

# **2. Compile-Time vs Runtime Configuration**

### **2.1 Compile-time (constructor options)** ✅ Confirmed

Constructor signature:

```js
new Compiler(ast, options?)
```

Compile-time options influence:

* which identifiers are rewritten to `ctx.*`
* which identifiers are treated as “globals” (never rewritten)
* whether unknown directives are compiled via a user-provided directive map

These options affect only the **generated code string**.

---

### **2.2 Runtime (execution context `ctx`)** ✅ Confirmed

The compiler generates:

* `export function render(ctx) { return async () => { ... } }`

So runtime configuration happens when you call:

```js
const out = await render(ctx)();
```

At runtime, `ctx.__env` is consulted for optional hooks like `escape()` and `json()` and for required rendering features like `include()` and `renderComponent()` (depending on which directives your template uses).

---

# **3. Constructor Options Reference**

## **3.1 Options Table (Exhaustive)** ✅ Confirmed

| Option       | Type                                    |                        Default | Meaning                                                               | Notes                                                                                    |
| ------------ | --------------------------------------- | -----------------------------: | --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `libPath`    | `string`                                |                      `"/libs"` | Stored on `compiler.libPath`.                                         | ⚠️ Stored but not used by this module’s codegen.                                         |
| `directives` | `Map<string, (expr: string) => string>` |                    `new Map()` | Custom compiler directives for unknown `@name` directives.            | Must support `.has()` and `.get()`. Block directives are **not** supported by this hook. |
| `globals`    | `Set<string>`                           | internal `DEFAULT_GLOBALS` set | Allowlist of identifiers that **must never be rewritten** to `ctx.*`. | Must be a real `Set`, otherwise compiler falls back to default.                          |

The constructor behavior is:

```js
this.libPath = options.libPath || "/libs";
this.directives = options.directives || new Map();
this.globals = (options && options.globals instanceof Set) ? options.globals : DEFAULT_GLOBALS;
```

---

# **4. Option Deep Dive: `directives` (Custom Compiler Directives)**

## **4.1 What `directives` really is** ✅ Confirmed

`directives` is a `Map`:

* key: directive name (e.g. `"upper"` for `@upper(...)`)
* value: a function `(expr: string) => string` that returns a **JavaScript expression string**

When the compiler encounters a directive node whose name is not built-in, it checks:

* `this.directives.has(node.name)` → if yes, it calls `compileCustom(node, buffer)`

Inside `compileCustom()`:

* `node.args` is first passed through `transform()` (so identifiers become `ctx.*` unless local)
* your directive handler receives that transformed expression string
* the handler returns a JS expression string
* the compiler emits:

```js
buffer += <handlerOutput>;
```

> Warning
> Your directive handler runs **at compile time** (it returns code).
> The code it returns runs **at render time** (in the generated template function).

---

## **4.2 What custom directives can and cannot do** ✅ Confirmed

### ✅ Supported

* “inline” directives that produce a value to append into the output buffer
  Example mental model: “compile `@foo(x)` into `${buffer} += SOME_EXPRESSION;`”

### ❌ Not supported (by this hook)

* Block directives that need to compile their children (because `compileCustom()` does not call `processNodes(node.children)`)

So this works:

```blade
@upper($name)
```

But this kind of block directive cannot be implemented through `directives` alone:

```blade
@myblock
  <div>...</div>
@endmyblock
```

---

## **4.3 Example: `@upper()` custom directive (copy/paste runnable)** ✅ Confirmed

This example:

* creates a tiny AST by hand
* adds a custom directive
* compiles to JS code
* executes it by stripping the `export` keyword (only for the demo runner)

```js
import { Compiler } from "./Compiler.js";

// Minimal AST shape that Compiler expects:
// ast.children is an array of nodes
const ast = {
  children: [
    { type: "TEXT", value: "Hello " },
    { type: "DIRECTIVE", name: "upper", args: "name" },
    { type: "TEXT", value: "!" },
  ],
};

// directives: Map<name, handler>
const directives = new Map([
  [
    "upper",
    // expr is already transformed (e.g. "ctx.name")
    (expr) => `String(${expr} ?? "").toUpperCase()`,
  ],
]);

const compiler = new Compiler(ast, { directives });
const code = compiler.compile();

// --- Demo runner: turn "export function render" into "function render"
const render = new Function(
  code.replace("export function render", "function render") + "\nreturn render;"
)();

const ctx = { name: "rawnode" };
const out = await render(ctx)();
console.log(out); // -> "Hello RAWNODE!"
```

> Tip
> In a real app, you typically write the compiled output to an ESM file and import it normally.
> The “strip export” trick above is only a small self-contained demo.

---

## **4.4 Built-in directives always win** ✅ Confirmed

Custom directives only run if the directive name is not handled by the compiler’s built-in directive switch.

That means you **cannot override** built-ins like:

* `@if`, `@foreach`, `@section`, `@props`, `@json`, etc.

If you register `"if"` in your map, it will never be used.

---

## **4.5 Gotcha: `directives` must be Map-like** ✅ Confirmed

The compiler calls:

* `this.directives.has(name)`
* `this.directives.get(name)`

So passing a plain object like `{ upper() {} }` will break compilation.

✅ Use:

```js
const directives = new Map([
  ["upper", (expr) => `String(${expr}).toUpperCase()`],
]);
```

---

# **5. Option Deep Dive: `globals` (No-Rewrite Identifier Allowlist)**

## **5.1 What `globals` does** ✅ Confirmed

`globals` is a `Set<string>` used by `transform()` to decide which identifiers should **never** be rewritten to `ctx.*`.

This affects both:

* the “simple dotted path” fast-path (adds optional chaining)
* the general token-based rewrite fallback

If an identifier is in `globals`, it stays as-is.

Examples:

| Input expression in template | With `globals` containing `Math` | Output                  |
| ---------------------------- | -------------------------------- | ----------------------- |
| `Math.random()`              | ✅ yes                            | `Math.random()`         |
| `console.log(name)`          | ✅ yes (`console`)                | `console.log(ctx.name)` |
| `fetch('/api')`              | ✅ yes (`fetch`)                  | `fetch('/api')`         |

---

## **5.2 Default globals list** ✅ Confirmed

If you do not pass `options.globals` (or you pass something that is not a `Set`), the compiler uses its internal `DEFAULT_GLOBALS` set.

These are the default entries (verbatim behavior):

```js
const DEFAULT_GLOBALS = new Set([
  // JS builtins
  "Object", "Array", "Function", "Promise", "Symbol", "BigInt", "Number", "String", "Boolean", "RegExp", "Date",
  "Math", "JSON", "Intl", "Map", "Set", "WeakMap", "WeakSet",
  "Error", "TypeError", "RangeError", "ReferenceError", "SyntaxError", "URIError",

  // Timers
  "setTimeout", "clearTimeout", "setInterval", "clearInterval", "queueMicrotask",

  // URL / Fetch
  "URL", "URLSearchParams", "fetch", "Request", "Response", "Headers",

  // Browser-ish globals
  "window", "document", "globalThis", "location", "history", "navigator", "localStorage", "sessionStorage",
  "console", "performance", "Event", "CustomEvent",
]);
```

> Note
> This list is an allowlist for “don’t rewrite to ctx.*”.
> It is not a statement about what exists in every runtime.

---

## **5.3 Important: `globals` must be a `Set`** ✅ Confirmed

This is **not** accepted:

```js
new Compiler(ast, { globals: ["Math", "Date"] }); // ❌ ignored, falls back to default
```

This is accepted:

```js
new Compiler(ast, { globals: new Set(["Math", "Date"]) }); // ✅ used
```

---

## **5.4 Recommended presets**

### **Preset A — Browser / CSR (default behavior)** ✅ Confirmed

Use the default unless you have a specific reason to change it:

```js
const compiler = new Compiler(ast);
```

This is the most ergonomic for client-side templates that may reference `window`, `document`, `fetch`, etc.

---

### **Preset B — SSR-friendly “push browser globals through ctx”** ✅ Confirmed (pattern derived from transform behavior)

If you want SSR execution to be more defensive, you can **remove browser-ish globals** from the allowlist so they get rewritten into `ctx.*` (and can benefit from optional chaining in simple dotted paths).

A practical way is to build your own set without `window/document/...`.

```js
const SSR_GLOBALS = new Set([
  // Builtins
  "Object", "Array", "Function", "Promise", "Symbol", "BigInt", "Number", "String", "Boolean", "RegExp", "Date",
  "Math", "JSON", "Intl", "Map", "Set", "WeakMap", "WeakSet",
  "Error", "TypeError", "RangeError", "ReferenceError", "SyntaxError", "URIError",

  // Timers
  "setTimeout", "clearTimeout", "setInterval", "clearInterval", "queueMicrotask",

  // URL / Fetch (only include if your SSR runtime provides them)
  "URL", "URLSearchParams", "fetch", "Request", "Response", "Headers",

  // Node/SSR globals you actually want to stay global
  "process",
]);

const compiler = new Compiler(ast, { globals: SSR_GLOBALS });
```

Now an expression like:

```blade
{{ window.location.href }}
```

will tend to compile into a `ctx.window?.location?.href`-style access (when it matches the compiler’s simple dotted path fast-path), which is **much safer** when `window` is missing on the server.

> Warning
> This changes semantics: in the browser, `window` will no longer be read from the real global unless you provide `ctx.window = window`.
> Use this preset only when you are intentionally standardizing on `ctx.*` for isomorphic execution.

---

### **Preset C — Keyword safety patch (workaround)** ✅ Confirmed (based on actual transform allowlist checks)

The compiler has an internal `this.reserved` set, but it does **not** include many JavaScript keywords (even though the file also contains an unused top-level `RESERVED` constant).

That means expressions using keywords like `typeof` can be accidentally rewritten unless you protect them.

A safe workaround is to add such tokens into `globals`:

```js
const KEYWORD_SAFE = new Set([
  // Start from a SSR_GLOBALS or browser globals list, then add keywords:
  "Object", "Array", "Function", "Promise", "Symbol", "BigInt", "Number", "String", "Boolean", "RegExp", "Date",
  "Math", "JSON", "Intl", "Map", "Set", "WeakMap", "WeakSet",
  "Error", "TypeError", "RangeError", "ReferenceError", "SyntaxError", "URIError",
  "setTimeout", "clearTimeout", "setInterval", "clearInterval", "queueMicrotask",
  "URL", "URLSearchParams", "fetch", "Request", "Response", "Headers",
  "console",

  // keyword patch (treat as no-rewrite identifiers)
  "typeof", "instanceof", "new", "in", "of", "void", "delete",
  "return", "await", "async", "throw", "try", "catch", "finally",
]);

const compiler = new Compiler(ast, { globals: KEYWORD_SAFE });
```

This prevents the transformer from turning `typeof` into `ctx.typeof` inside complex expressions.

---

# **6. Option Deep Dive: `libPath` (Stored, Currently Unused)**

## **6.1 What the module does with `libPath`** ✅ Confirmed

The constructor sets:

```js
this.libPath = options.libPath || "/libs";
```

…but **this module never reads `this.libPath` again**.

### Practical implications

* ✅ You can set it.
* ✅ You can read it from the compiler instance (e.g. for tooling/debugging).
* ⚠️ It does **not** change generated output (in this module).

> Note
> There is also `this.imports = new Map()` in the constructor, but this module does not emit import statements in `compile()`.

---

# **7. Runtime Configuration Hooks (via `ctx.__env`)**

This section is included because it materially changes output behavior and is a real, supported configuration surface in the generated code.

## **7.1 Custom escaping: `ctx.__env.escape(v)`** ✅ Confirmed

In compiled output, the renderer defines:

* `__escape = ctx.__env.escape` if it exists and is a function
* otherwise it uses an internal fallback that escapes: `& < > " '`

So you can override HTML escaping policy:

```js
const ctx = {
  name: "<Admin>",
  __env: {
    escape(v) {
      // Example: minimal “escape < and & only” policy
      return String(v ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;");
    }
  }
};
```

> Warning
> This only affects normal `{{ ... }}` interpolation.
> Raw interpolation (`{!! ... !!}`) and other “raw output” paths bypass `__escape`.

---

## **7.2 JSON formatting: `ctx.__env.json(value)`** ✅ Confirmed

The directives:

* `@json(...)`
* `@jsondd(...)`

compile into:

* `ctx.__env.json(args)` if available
* otherwise `JSON.stringify(args)`

If you need stable ordering / pretty output / special handling:

```js
const ctx = {
  data: { b: 2, a: 1 },
  __env: {
    json(v) {
      return JSON.stringify(v, null, 2); // pretty print
    }
  }
};
```

---

# **8. Configuration Gotchas & Best Practices**

## **8.1 Don’t pass arrays for `globals`** ✅ Confirmed

If it’s not a `Set`, it is ignored and you silently get defaults.

✅ Always pass `new Set([...])`.

---

## **8.2 Don’t pass plain objects for `directives`** ✅ Confirmed

It must be `Map`-like (`.has()`, `.get()`), or compilation can throw.

✅ Always pass `new Map([...])`.

---

## **8.3 Custom directives are output-only** ✅ Confirmed

They always compile into:

```js
buffer += <your expression>;
```

So design them as “string-producing” expressions (or `Node`-to-string conversions if your runtime supports it).

---

## **8.4 Decide early: “globals” vs “ctx.* everywhere”** ✅ Confirmed (architectural choice)

* **Default globals** are ergonomic in CSR.
* **SSR preset** can reduce server runtime crashes by routing browser-only identifiers through `ctx`.

Pick a policy per build target (or compile two outputs).

---

# **9. Chapter Summary**

In this module, configuration is intentionally minimal and high-leverage:

* `directives` lets you extend the compiler with **inline output directives**.
* `globals` is your main control surface for **how expressions are rewritten** (and whether browser/Node identifiers remain global or become `ctx.*`).
* `libPath` exists but is currently **stored only**, not used by the codegen shown here.
* Runtime behavior can be tuned via `ctx.__env.escape()` and `ctx.__env.json()` (and additional `__env` hooks depending on which directives your templates use).

---

Reply: **“Begin Chapter 7”** to continue.

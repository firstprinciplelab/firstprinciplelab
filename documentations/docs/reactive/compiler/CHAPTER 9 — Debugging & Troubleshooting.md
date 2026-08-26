# **RawNode Reactive — `resources/assets/js/reactive/compiler/Compiler.js` Documentation**

## **CHAPTER 9 — Debugging & Troubleshooting**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Debugging Philosophy for the RawNode Reactive Compiler**

This compiler is best debugged by thinking in **two layers**:

1. **Compile-time (Compiler layer)**
   The `Compiler` takes an AST and generates a JavaScript **ES module as a string** (containing `export function render(ctx) { ... }`). If something is wrong here, your debug target is the *generated code string*.

2. **Runtime (Renderer + Env layer)**
   The generated module expects a `ctx` object (data scope) and—optionally but often critically—`ctx.__env` (environment hooks for includes/components/layout/stacks/etc). Many issues surface only when the generated code executes. The renderer is explicitly `async`.

> Tip
> If you can reproduce the issue with a **5-line AST** and a **tiny `ctx.__env` stub**, you can debug *everything* deterministically.

---

# **2. The Fastest Way to Reproduce Any Template Bug**

The fastest debug loop is:

1. Create a minimal AST containing only what you need.
2. Compile it to code string.
3. Load it as a module (Blob URL) and execute `render(ctx)()` with `await`.

## **2.1 Minimal “Hello + Interpolation” harness**

```js
import { Compiler } from "./Compiler.js";

// Minimal AST: "Hello {{ name }}"
const ast = {
  children: [
    { type: "TEXT", value: "Hello " },
    { type: "INTERPOLATION", value: "name" },
  ],
};

const compiler = new Compiler(ast);

// 1) Get the generated ESM source (string)
const src = compiler.compile();

// 2) Turn it into a module you can import in-browser
const url = URL.createObjectURL(new Blob([src], { type: "text/javascript" }));
const mod = await import(url);

// 3) Execute renderer
const ctx = { name: "Ada" }; // __env not required for basic escaping
const html = await mod.render(ctx)();

console.log(html); // => "Hello Ada" (escaped)
```

✅ Confirmed behavior: `render(ctx)` returns an **async function** that builds `html` and returns it—unless a layout was set, in which case it returns `{ layout, sections }`.

## **2.2 Debugging “layout result is not HTML”**

If your template includes `@extends(...)`, the compiled render returns metadata:

```js
const out = await mod.render(ctx)();

if (typeof out === "string") {
  console.log("HTML:", out);
} else {
  console.log("LAYOUT:", out.layout);
  console.log("SECTIONS:", out.sections);
}
```

✅ Confirmed behavior: if `layout` is truthy, renderer returns `{ layout, sections }` instead of `html` string.

---

# **3. Inspecting the Generated Module Like a Pro**

## **3.1 Print with line numbers (copy/paste helper)**

```js
function printWithLines(src) {
  src.split("\n").forEach((line, i) => {
    console.log(String(i + 1).padStart(4, " "), line);
  });
}

printWithLines(src);
```

## **3.2 Give the module a stable “sourceURL” name**

Blob-imported modules are usually anonymous. You can append a devtools-friendly label:

```js
const namedSrc = `${src}\n//# sourceURL=rawnode-template:debug`;
const url = URL.createObjectURL(new Blob([namedSrc], { type: "text/javascript" }));
const mod = await import(url);
```

> Note
> This doesn’t change runtime behavior. It only improves stack traces + devtools navigation.

## **3.3 Know what you’re looking at**

Every compiled template is structured roughly like:

* `export function render(ctx) { return async () => { ... } }`
* `let html = ''`
* an `__escape` function (either `ctx.__env.escape` or built-in escape fallback)
* template body generation (`html += ...`)
* `return html` or `{ layout, sections }`

This is explicitly emitted by `compile()`.

---

# **4. Debugging Variable Rewriting (`transform()`)**

Most “mysterious” bugs come from `transform()`, because it rewrites identifiers into `ctx.*` lookups.

## **4.1 What `transform()` is supposed to do**

* Convert Blade-ish `$name` and `name` into `ctx.name` (unless local)
* Preserve known globals (a curated `DEFAULT_GLOBALS` Set)
* Special-case `store` → `ctx.$store`
* For *simple dotted paths*, emit optional chaining (`ctx.user?.profile?.name`) for “isomorphic safety”

## **4.2 Test rewriting in isolation**

Because `transform()` is a public method on the instance, you can inspect it directly:

```js
const compiler = new Compiler({ children: [] });

console.log(compiler.transform("user.name"));
// expected: ctx.user?.name  (simple-path optional chaining)

console.log(compiler.transform("$item.name"));
// expected: item?.name (if $item is considered local in the current scope)
```

✅ Confirmed: simple dotted paths are detected and compiled with optional chaining, *unless* the head is `ctx`, a reserved token, or a configured global.

## **4.3 “Why did it prefix `ctx.` onto something I didn’t want?”**

There are only three reasons:

1. The identifier was **not a local** in `scopeStack`.
2. The identifier was **not in** `options.globals` (or the default globals set).
3. The identifier was **not in** `this.reserved`.

### Locals are purely compile-time scoped

Loop variables and macro params are pushed to `scopeStack` so they won’t be rewritten to `ctx.*` inside the loop/macro body (e.g., `@foreach($items as $item) {{ $item.name }}`).

✅ Confirmed: `@foreach` pushes `$key/$val` names (and their bare forms) into scope before emitting the loop body.

✅ Confirmed: `@macro` registers the macro name into the base scope and pushes macro params as locals inside the macro body.

### Globals are configurable

The compiler chooses globals like this:

* If `options.globals` is a `Set`, it uses it
* Otherwise it uses the internal `DEFAULT_GLOBALS` set

So if you want to *prevent* `transform()` from rewriting a helper identifier (like `formatDate`), you must include it in `options.globals`.

```js
const globals = new Set(["formatDate", "Math", "Date", "console"]);
const compiler = new Compiler(ast, { globals });
```

> Warning
> If you pass a custom `globals` set, you are **replacing** the default behavior, not extending it. Make sure you include anything you rely on (e.g., `Math`, `Date`, etc.).

## **4.4 A sharp edge: inline `@php(...)` uses `transform()`**

Inline `@php($x = 1)` is compiled as transformed JS code.

This can be surprising because `transform()` is not a full JS parser—it's a regex-based rewriter. If you include identifiers that look like keywords or declarations, rewriting can break your code.

✅ Confirmed: the compiler’s `reserved` set is relatively small (builtins + literals), and is not obviously a full keyword list (`const`, `let`, `return`, etc. are not included).

> Tip
> If you need “real JS” (declarations, returns, complex blocks), prefer the **block** form:
>
> * Inline: `@php(...)` → transformed (risky for JS syntax)
> * Block: `@php ... @endphp` → raw text injected (no transform applied)

---

# **5. Debugging the `ctx.__env` Contract**

A large portion of “runtime errors” happen because `ctx.__env` is missing functions that the compiled template calls.

## **5.1 The compiler *directly* emits calls into `ctx.__env`**

Examples (confirmed in code generation):

* `ctx.__env.include(..., ctx)` (includes pass ctx explicitly)
* `ctx.__env.renderComponent(name, props, slots, defaultHtml, ctx)`
* `ctx.__env.toEntries(collection)` for loops
* `ctx.__env.csrfField()` / `ctx.__env.methodField(...)`
* `ctx.__env.startComponent(...)` / `endComponent(...)`
* `ctx.__env.startSlot(...)` / `endSlot(...)`
* `ctx.__env.startOnce(...)` / `endOnce(...)`

If any of these are missing, you will get runtime `TypeError: ... is not a function`.

## **5.2 Wrap `__env` with a debug proxy (high signal, low effort)**

```js
function debugEnv(env) {
  return new Proxy(env, {
    get(target, prop) {
      const v = target[prop];
      if (typeof v === "function") {
        return (...args) => {
          console.log(`[__env.${String(prop)}]`, ...args);
          return v(...args);
        };
      }
      return v;
    },
  });
}

// Usage:
ctx.__env = debugEnv(ctx.__env);
```

This shows:

* which env hooks your template actually uses
* argument shapes (especially important for includes/components/stacks)

> Tip
> You can use this technique even in production behind a debug flag, because it’s non-invasive and easy to remove.

---

# **6. Troubleshooting Matrix (Symptom → Cause → Fix)**

Use this table as a rapid “first-pass” debugger.

| Symptom                                                                            | Most likely cause                                                                                  | Fix (copy/paste level)                                                                                                               |
| ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Output is a **function** instead of HTML                                           | You called `render(ctx)` but didn’t invoke the returned closure                                    | `const html = await mod.render(ctx)();`                                                                                              |
| Output is a **Promise** / you see `"[object Promise]"`                             | You didn’t `await` the async renderer                                                              | `const html = await mod.render(ctx)();`                                                                                              |
| Output is `"[object Object]"`                                                      | Template used `@extends`, so output is `{ layout, sections }`                                      | Handle both cases: `typeof out === "string" ? out : out.sections`                                                                    |
| `TypeError: ctx.__env.include is not a function`                                   | Missing env adapter for includes                                                                   | Provide `ctx.__env.include(...)` implementation (or remove `@include`)                                                               |
| `TypeError: ctx.__env.toEntries is not a function` inside `@foreach/@forelse`      | Env lacks `toEntries()` for loop normalization                                                     | Implement `toEntries()` or transform collections to arrays before passing into ctx                                                   |
| `Error in @class directive:` logged                                                | The expression didn’t evaluate to an object; `Object.entries()` threw                              | Ensure `@class(...)` yields an object (or returns `{}`); check console logs                                                          |
| `Error in @style directive:` logged                                                | Same as `@class`, but for styles                                                                   | Ensure object-like value; avoid `null/undefined`                                                                                     |
| `ReferenceError: foo is not defined`                                               | `transform()` treated `foo` as local or global (not `ctx.foo`) but it’s not defined at runtime     | Either pass `foo` on `ctx`, or make it a real local (loop/macro param), or add to `options.globals` if it’s a true global            |
| Property access crashes (e.g. `Cannot read properties of undefined (reading 'x')`) | Your expression wasn’t compiled via the “simple dotted path” optional-chaining fast-path           | Rewrite as a simple path (`user.profile.name`), or manually use optional chaining in the template expression (`user?.profile?.name`) |
| A directive is silently ignored                                                    | `processNodes()` doesn’t dispatch it and it’s not in `options.directives`                          | Verify directive name is in the switch-case list; otherwise register it as a custom directive (single-expression only)               |
| `@error(...)` block does nothing                                                   | ✅ Confirmed: `compileError()` exists, but `processNodes()` does **not** route an `error` directive | Patch `processNodes()` to include `case 'error': return this.compileError(...)` (framework-level fix)                                |
| `@on(...)` / event attribute directive does nothing                                | ✅ Confirmed: `compileOn()` exists but is not dispatched by `processNodes()`                        | Same fix pattern: add a `case 'on'` in dispatcher (framework-level)                                                                  |
| Custom directive throws “Blade: Error compiling custom directive”                  | Your directive handler threw during compile phase                                                  | Wrap handler logic / validate args; remember handler returns a JS **code string** to append to buffer                                |
| `TypeError: ctx.__env.renderComponent is not a function`                           | You compiled a `<Component>` AST node but env lacks component rendering                            | Provide `ctx.__env.renderComponent(...)` or avoid component nodes                                                                    |

---

# **7. How to Inspect Internal Compiler State (When You’re Deep Debugging)**

The `Compiler` instance keeps useful state you can inspect mid-debug:

## **7.1 Inspect scope and locals**

```js
console.log(compiler.scopeStack);
// Expected after a clean compile: [ Set(...) ]
```

Scopes are pushed/popped by loops and macros (and a few internal patterns). If you see the scope stack growing unexpectedly, you likely have a compile-time path that forgets to pop a scope.

✅ Confirmed: `popScope()` will not pop below the base scope (`length > 1` guard).

## **7.2 Inspect emitted code incrementally**

`compiler.code` is an array of emitted lines. You can dump it before `join("\n")`:

```js
const compiler = new Compiler(ast);
compiler.processNodes(ast.children, "html"); // if you want to isolate a subset
console.log(compiler.code);
```

## **7.3 Track variable name generation collisions**

Generated variables use `nextVar(prefix)` and an incrementing counter.

If you ever suspect a naming collision, log `compiler.varCount` before/after compile.

---

# **8. Summary**

Debugging this module is straightforward once you embrace the fact that:

* You are generating a normal ES module string (`render(ctx) → async () → html`).
* Most errors are either:

  * **identifier rewriting** issues (`transform()`), or
  * missing **`ctx.__env`** methods used by compiled directives/components.
* A few directives are currently **implemented but not dispatched** (notably `compileError()` and `compileOn()`), so they can appear “broken” even though code exists.

---

Reply: **“Begin Chapter 10”** to continue.

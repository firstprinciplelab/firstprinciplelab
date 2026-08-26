# **RawNode Reactive Compiler — Compiler.js Documentation**

## **CHAPTER 14 — Troubleshooting, Pitfalls, Anti-Patterns & Debugging Techniques**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **14.1 Debugging Mindset: “Compile-Time vs Render-Time”**

The `Compiler` is a **code generator**: it takes an AST and emits a JavaScript module string that exports `render(ctx)`, where `render(ctx)` returns an **async function** that builds an `html` string (or layout metadata). 

That means problems tend to fall into two buckets:

### **A) Compile-time failures (during `compiler.compile()`)**

These happen while walking the AST and assembling JS lines into `this.code`.

Common triggers:

* AST nodes missing fields that compiler methods assume exist (e.g. `node.args.trim()` in some directives). 
* Malformed directive argument strings that break simple parsing helpers (CSV splitting, `=>` detection, etc.). 

### **B) Render-time failures (during `await render(ctx)()`)**

These happen when the compiled code is executed.

Common triggers:

* `ctx.__env` is missing, or a required method is missing (`include`, `toEntries`, `renderComponent`, etc.). 
* Expressions compiled by `transform()` evaluate differently than expected (globals rewritten, locals not recognized, unsafe property access, etc.). 
* Async expectations: forgetting to `await` the returned function. 

> Note: The compiled function is always `async () => { ... }`, even for templates that look “sync”. If you treat it like a sync render, you’ll see `Promise` output or missing HTML. 

---

# **14.2 Troubleshooting Matrix (Symptom → Cause → Fix)**

| Symptom                                                                                 | Likely Cause                                                                   | Fix                                                                                            | Where to Look                                                 |                                                              |                                               |
| --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------ | --------------------------------------------- |
| `TypeError: render(...).then is not a function` or you see `[object Promise]` in output | You forgot to `await` the async renderer                                       | `const html = await render(ctx)();`                                                            | `compile()` emits `return async () =>`                        |                                                              |                                               |
| `TypeError: Cannot read properties of undefined (reading 'include')`                    | `ctx.__env` missing, or missing a method used by directives                    | Provide `ctx.__env` with required methods (`include`, `toEntries`, etc.)                       | `compileInclude*`, `compileForeach`, `compileComponent`       |                                                              |                                               |
| A directive “does nothing” (no output, no error)                                        | Directive name not recognized and not registered as custom                     | Fix directive name or register it in `options.directives` Map                                  | `processNodes` default path silently returns                  |                                                              |                                               |
| `SyntaxError` in generated code like `ctx.let` / `ctx.const`                            | `transform()` rewrote JS keywords because they aren’t in `reserved/globals`    | Avoid `let/const` inside directive args; use block `@php` or add keywords to `options.globals` | `transform()` rewrites identifiers; `globals` is configurable |                                                              |                                               |
| Function props fire immediately (event handler runs “during render”)                    | Dynamic props & interpolations call functions automatically (signal semantics) | Wrap function references: `:onClick="() => onClick"` (double function)                         | `parseProps()` uses `(typeof expr==='function'?expr():expr)`  |                                                              |                                               |
| `Cannot read properties of undefined (reading 'name')` from complex expressions         | Optional chaining fast-path only applies to “simple dotted paths”              | Use simple dotted paths when possible, or add `?.` / guards manually                           | `transform()` SIMPLE_PATH optional chaining                   |                                                              |                                               |
| `@props([ ... ])` mis-parses when values contain arrow functions                        | The parser treats `=>` as a delimiter inside array form                        | Use object form `@props({ ... })` when values include arrow functions                          | `__rn_parsePropsPairs()` delimiter selection                  |                                                              |                                               |
| Slots not rendering / `__slots.has is not a function`                                   | Slot directives expect `ctx.$slots                                             |                                                                                                | ctx.slots` to behave like a Map                               | Ensure component runtime provides a Map-like slots container | `compileSlotDefault/HasSlot` checks `.has()`  |

---

# **14.3 Pitfall 1 — Forgetting the Double Call + `await`**

### **What happens**

You call `render(ctx)` and expect a string, but `render(ctx)` returns a function, and that function is `async`.

### ✅ Correct

```js
// compiled module exports: render(ctx)
const run = render(ctx);      // returns async function
const html = await run();     // execute it
console.log(html);
```

### ❌ Anti-pattern

```js
const html = render(ctx); // this is a function, not HTML
```

**Why:** the compiler emits:

* `export function render(ctx) {`
* `  return async () => { ... }` 

---

# **14.4 Pitfall 2 — Missing `ctx.__env` (Most Common Runtime Failure)**

A huge portion of template features are implemented as calls into `ctx.__env`, including:

* `include*`, `each`, `toEntries`
* component rendering (`renderComponent`, `startComponent/endComponent`, `startSlot/endSlot`)
* stacks (`push`, `prepend`, `stack`)
* security helpers (`escape`, `csrfField`, `methodField`)
* utilities (`isEmpty`, `json`, `docsCode`, `startOnce/endOnce`)

## **Minimal “Debug Env” Stub**

When debugging compilation independently, you can stub a minimal `__env` so rendering doesn’t crash:

```js
const ctx = {
  __env: {
    escape: (v) =>
      String(v ?? "").replace(/[&<>"']/g, (c) =>
        c === "&" ? "&amp;" :
        c === "<" ? "&lt;" :
        c === ">" ? "&gt;" :
        c === '"' ? "&quot;" : "&#039;"
      ),

    // Used by @foreach / @forelse
    toEntries: (value) => {
      if (value == null) return [];
      if (value instanceof Map) return value.entries();
      if (Array.isArray(value)) return value.entries();
      if (typeof value === "object") return Object.entries(value);
      return [];
    },

    // Used by @include
    include: async (name, _ctx) => `<!-- include:${name} -->`,

    // Used by <Component> nodes
    renderComponent: async (name, props, slots, def) => {
      const slotNames = Object.keys(slots || {});
      return `<${name} data-props="${slotNames.length}">${def}</${name}>`;
    },

    // Provide safe defaults for other directives you’re not testing
    isEmpty: (v) => v == null || v === "" || (Array.isArray(v) && v.length === 0),
    csrfField: () => "",
    methodField: () => "",
    push: () => {},
    prepend: () => {},
    stack: (_name, def = "") => def,
  },
};
```

This stub reflects the **call shapes** used by the compiler (what arguments are passed and what is expected to be returned), without claiming to be the full framework runtime.

> Warning: Some methods (like `endComponent`, `startSlot`, `endSlot`, `startOnce/endOnce`) are required only if your template uses those directives. Missing methods are fine until you hit the directive at runtime.

---

# **14.5 Pitfall 3 — Unknown Directives Fail Silently**

If the AST contains a directive name that is not in the compiler’s `switch(node.name)`, the compiler does **not** throw. It will only compile it if:

* it matches a built-in `case`, or
* `options.directives` is a `Map` that contains the name (custom directive), or
* otherwise it does nothing (`return;`).

### ✅ Fix: Detect this early in dev

If you control the AST creation step, add validation:

* assert that every `DIRECTIVE` node name is either built-in or registered custom
* log unknown directives with node location info (if parser supports it)

### ✅ Fix: Register a custom directive

```js
const directives = new Map([
  ["datetime", (expr) => `new Date(${expr}).toISOString()`],
]);

const compiler = new Compiler(ast, { directives });
```

If your handler throws during compile, it will be caught and logged (`Blade: Error compiling custom directive @name`). 

---

# **14.6 Pitfall 4 — `transform()` Is Regex-Based (Keywords Can Be Rewritten)**

`transform()` rewrites identifiers into `ctx.<name>`, unless they are:

* locals (tracked via `scopeStack`)
* in `reserved`
* in `globals` (configurable, defaults to `DEFAULT_GLOBALS`)

### **Why this matters**

If you write statement-like JS inside directive args (especially with keywords), the transformer may produce invalid JS.

#### ❌ Example: `@for(let i = 0; i < 3; i++)`

Because `let` is not in the compiler’s `reserved` set, it can be rewritten to `ctx.let` (syntax error).

### ✅ Best fixes

1. **Prefer expression-like directive args**

* use `@php` block for raw JS statements (see below)

2. **Use block `@php` when you need real JS**
   Block `@php ... @endphp` injects text lines directly into the generated code (no `transform()`), so keywords are safe. 

3. **Harden `globals` in dev**
   You can pass your own Set for `options.globals` (the compiler uses it if it’s a `Set`). 

Example dev-hardening set:

```js
const DEV_GLOBALS = new Set([
  // include defaults, then add keywords you want to preserve
  ...DEFAULT_GLOBALS,
  "let", "const", "var", "return", "typeof", "instanceof", "new",
]);

const compiler = new Compiler(ast, { globals: DEV_GLOBALS });
```

> Note: `DEFAULT_GLOBALS` exists inside the module; in external code you’d typically recreate the Set (or import it if you expose it elsewhere). The compiler only checks that `options.globals` is a `Set`. 

---

# **14.7 Pitfall 5 — “Signals Are Functions” Means Functions Get Invoked**

The compiler uses the same “signal unwrapping” pattern in multiple places:

* interpolations call functions (`{{ foo }}` calls `foo()` if `foo` is a function) 
* dynamic component props call functions (`:count="count"` calls `count()` if `count` is a function) 
* conditions do the same (`@if(foo)` calls `foo()` if it’s a function) 

### **Symptom**

You pass a function to a component and it runs immediately.

### ✅ Fix: Wrap it (double function)

```html
<MyButton :onClick="() => handleClick">
  Click
</MyButton>
```

Because the compiler sees the prop expression is a function, it invokes it, and the return value is your actual handler function. 

### ✅ Fix: If you intended “computed value”, keep it as signal function

```html
<MyPrice :value="priceSignal" />
```

`priceSignal()` will be called and the numeric/string result is passed. 

---

# **14.8 Pitfall 6 — Optional Chaining Is Only Guaranteed for SIMPLE dotted paths**

`transform()` has a special fast-path:

If the expression is strictly:

* `ident.ident.ident` (with optional whitespace)
* no calls, operators, brackets, or parentheses

…it compiles it with optional chaining (`ctx.user?.profile?.name`) to avoid throwing on missing intermediate objects. 

### ✅ Safe (fast-path applies)

```blade
{{ user.profile.name }}
```

### ⚠️ Not guaranteed safe (falls back to full rewriter)

```blade
{{ user.profile.name.toUpperCase() }}
{{ user.profile?.name }}            {{-- explicit optional chaining is safest --}}
{{ (user.profile.name || '').trim() }}
```

If you need safe access in non-simple expressions:

* write `?.` explicitly, or
* guard (`user && user.profile && ...`) or
* restructure into simple access first, then use the value. 

---

# **14.9 Pitfall 7 — `@props([ ... ])` and Arrow Functions**

`@props(...)` supports both:

* object literal form: `@props({ key: value })`
* array form (Blade/PHP-ish): `@props([ 'key' => value ])` 

Internally, when the outer container is `[ ... ]`, the parser prefers `=>` as the delimiter. 

### **Symptom**

A value containing an arrow function inside the array-form causes mis-parsing.

### ✅ Fix: Use object form when values include arrow functions

```blade
@props({
  onClick: (e) => doSomething(e),
  theme: 'dark'
})
```

Because object form prefers `:` as the delimiter, it avoids confusing arrow functions with “pair delimiter” logic. 

---

# **14.10 Pitfall 8 — Slots: Two Different Slot Shapes Exist**

There are **two slot systems** visible in this module:

### **A) `<Component>...</Component>` nodes**

The compiler gathers child `<slot>` nodes into an **object literal**:

* `{ "header": "<html...>", "footer": "<html...>" }`
* plus a computed default slot string
* then calls `ctx.__env.renderComponent(name, props, slotsObj, defaultHtml, ctx)` 

**Pitfall:** duplicate slot names collide (last one wins), because it becomes an object literal with repeated keys. 

### **B) `@slot`, `@slotdefault`, `@hasslot` directives**

These expect:

* `ctx.$slots || ctx.slots` exists
* it supports Map-like `.has(name)`
* optionally `.any()` for `@hasanyslot` 

**Pitfall:** if your runtime passes slots as a plain object, `@hasslot` will fail because objects don’t have `.has()`.

✅ Fix: ensure the component runtime normalizes slots into a Map-like object for component templates that use the slot directives. 

---

# **14.11 Debugging Techniques That Work Immediately**

## **Technique 1 — Print the compiled source with line numbers**

Because the compiler returns a single JS string, you can output it and find exactly where a syntax/runtime error originates.

```js
const source = compiler.compile();

console.log(
  source
    .split("\n")
    .map((line, i) => String(i + 1).padStart(4, " ") + " | " + line)
    .join("\n")
);
```

This is the fastest way to debug:

* malformed directive output
* unexpected `ctx.` rewriting
* missing braces from directive generation 

## **Technique 2 — Evaluate the compiled module in dev (without ESM)**

The compiled output uses `export function render(ctx)`, which is ESM syntax. For quick debugging in environments that don’t support ESM eval, you can temporarily strip `export`.

```js
const src = compiler
  .compile()
  .replace("export function render", "function render");

const render = new Function(src + "\nreturn render;")();
const htmlOrMeta = await render(ctx)();
console.log(htmlOrMeta);
```

> Warning: This is a debugging technique. In production, treat compiled templates as code and load them via a real module pipeline. 

## **Technique 3 — Trace `ctx.__env` calls**

Wrap your environment in a Proxy to detect which directive call happens right before a failure.

```js
ctx.__env = new Proxy(ctx.__env, {
  get(target, prop) {
    const v = target[prop];
    if (typeof v === "function") {
      return (...args) => {
        console.log("[__env]", String(prop), args);
        return v(...args);
      };
    }
    return v;
  },
});
```

This is especially useful for:

* include chains (`includeFirst`, `includeWhen`, etc.) 
* component boundaries (`renderComponent`, `startComponent/endComponent`)

## **Technique 4 — Unit-test `transform()` directly**

When output HTML is “wrong”, the cause is often identifier rewriting.

```js
console.log(compiler.transform("user.name"));      // expects ctx.user?.name fast-path
console.log(compiler.transform("$item.name"));     // expects item?.name if $item is local
console.log(compiler.transform("store.count"));    // becomes ctx.$store?.count
```

The optional chaining behavior is only guaranteed for SIMPLE dotted paths. 

---

# **14.12 Anti-Patterns (What to Avoid)**

## **Anti-pattern 1 — Statement-heavy logic inside directive args**

Avoid pushing complex JS statements into directive args that expect expressions.

✅ Prefer:

* `@php ... @endphp` for “real code” blocks (raw injection) 
* `@do(expr)` for short expressions (but keep it expression-only) 

## **Anti-pattern 2 — Passing raw functions as dynamic props**

Because dynamic props auto-invoke functions, passing a handler directly often runs it too early. 

## **Anti-pattern 3 — Relying on unknown directives without registering them**

Unknown directives are silently ignored unless registered in `options.directives`.

---

# **14.13 Summary**

If you remember nothing else from this chapter, remember these four rules:

1. **Always `await render(ctx)()`** (two calls, async). 
2. **`ctx.__env` is a required runtime contract** for most directives and component features.
3. **Unknown directives are silent no-ops** unless registered as custom directives. 
4. **`transform()` is powerful but not a full parser**—keep directive expressions “expression-like”, and use `@php` blocks for statement-heavy logic.

---

Reply: **“Begin Chapter 15”** to continue.

# **RawNode Reactive Compiler — `resources/assets/js/reactive/compiler/Compiler.js` Documentation**

## **CHAPTER 18 — Final Production Checklist & Operational Runbook**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **18.1 Purpose of This Chapter**

This chapter is the final operational runbook for shipping `Compiler.js` in production.

Previous chapters documented:

* the compiler’s public API
* AST input requirements
* expression rewriting
* built-in directives
* runtime environment hooks
* performance characteristics
* security boundaries
* debugging workflows
* production integration
* extension and maintenance strategy

This chapter turns that knowledge into a practical checklist you can use before releasing a RawNode Reactive compiler integration.

The goal is simple:

```text
No silent directives.
No unsafe template trust.
No missing ctx.__env hooks.
No repeated hot-path compilation.
No unclear layout handling.
No surprise async behavior.
```

---

# **18.2 Final Integration Contract**

A production RawNode Reactive compiler integration should satisfy this full contract:

```text
Input:
  AST with children[]

Compiler:
  new Compiler(ast, options).compile()

Output:
  ESM source string exporting render(ctx)

Runtime:
  render(ctx) returns async function

Render result:
  string
  OR
  { layout, sections }

Environment:
  ctx.__env implements every hook required by the directives used in that template
```

The essential call shape remains:

```js
const source = new Compiler(ast, compilerOptions).compile();
const mod = await importCompiledModule(source);

const result = await mod.render(ctx)();
```

> Warning
> Do not call `mod.render(ctx)` and expect HTML. The generated `render(ctx)` returns an async function. You must call and await the returned function.

---

# **18.3 Production Readiness Checklist**

Use this checklist before shipping.

## **18.3.1 Compiler Input Checklist**

| Check                                                | Status                         | Why it matters                                                    |   |      |
| ---------------------------------------------------- | ------------------------------ | ----------------------------------------------------------------- | - | ---- |
| AST root has `children: []`                          | Required                       | `compile()` processes `this.ast.children`.                        |   |      |
| All nodes use known `type` values                    | Required                       | Unknown node types are ignored unless handled elsewhere.          |   |      |
| Directive names are validated                        | Strongly recommended           | Unknown directives become silent no-ops unless registered custom. |   |      |
| `@if/@elseif/@else` structure is valid               | Required                       | These directives emit raw JS block fragments.                     |   |      |
| `@switch/@case/@default` structure is valid          | Required                       | These also emit raw JS control-flow fragments.                    |   |      |
| `@forelse` nodes include `emptyChildren` when needed | Required for empty branch      | The compiler reads `node.emptyChildren                            |   | []`. |
| Component nodes have stable `name` strings           | Required for component runtime | Passed directly to `ctx.__env.renderComponent(...)`.              |   |      |
| Component attrs use supported quoted syntax          | Required                       | `parseProps()` scans `key="value"` / `key='value'`.               |   |      |

---

## **18.3.2 Compiler Options Checklist**

| Check                                                 | Status                         | Why it matters                                   |
| ----------------------------------------------------- | ------------------------------ | ------------------------------------------------ |
| `options.directives` is a `Map`                       | Required for custom directives | The compiler calls `.has()` and `.get()`.        |
| Custom directives return expressions, not statements  | Required                       | The compiler emits `buffer += <output>;`.        |
| Custom directive names do not conflict with built-ins | Required                       | Built-ins win in `processNodes()`.               |
| `options.globals` is a `Set` if provided              | Required                       | Non-Set values are ignored in favor of defaults. |
| Custom `globals` includes everything you expect       | Required                       | Passing a custom set replaces default behavior.  |
| `libPath` is not relied on for output                 | Required                       | It is stored but unused in this file.            |

---

## **18.3.3 Runtime `ctx.__env` Checklist**

Every production runtime should implement at least the hooks used by its templates.

| Hook                                        | Needed When            | Required Behavior                           |
| ------------------------------------------- | ---------------------- | ------------------------------------------- |
| `escape(value)`                             | Escaped interpolation  | Return safe HTML text.                      |
| `json(value)`                               | `@json`, `@jsondd`     | Return JSON safe for your output context.   |
| `toEntries(value)`                          | `@foreach`, `@forelse` | Return iterable `[key, value]` pairs.       |
| `isEmpty(value)`                            | `@empty`               | Return framework-defined emptiness boolean. |
| `include(...)`                              | `@include`             | Return included HTML, awaited.              |
| `includeIf(...)`                            | `@includeIf`           | Return included HTML or `""`, awaited.      |
| `includeWhen(...)`                          | `@includeWhen`         | Conditional include, awaited.               |
| `includeUnless(...)`                        | `@includeUnless`       | Negated conditional include, awaited.       |
| `includeFirst(...)`                         | `@includeFirst`        | Resolve first available include, awaited.   |
| `each(...)`                                 | `@each`                | Render repeated partials, awaited.          |
| `renderComponent(...)`                      | `COMPONENT` nodes      | Render component by name, awaited.          |
| `startComponent(...)` / `endComponent(...)` | `@component`           | Capture/render directive component blocks.  |
| `startSlot(...)` / `endSlot(...)`           | `@slot`                | Capture slot content.                       |
| `push(...)`                                 | `@push`                | Store stack content.                        |
| `prepend(...)`                              | `@prepend`             | Prepend stack content.                      |
| `stack(...)`                                | `@stack`               | Return resolved stack content.              |
| `csrfField()`                               | `@csrf`                | Return hidden CSRF field HTML.              |
| `methodField(method)`                       | `@method`              | Return hidden method override field HTML.   |
| `startOnce(...)` / `endOnce(...)`           | `@once`                | Implement once-only block behavior.         |
| `docsCode(...)`                             | `@docscode`            | Render documentation code blocks.           |

> Tip
> You do not need to implement every hook for every app. You only need the hooks used by the templates you render. In development, missing hooks should fail loudly.

---

# **18.4 Security Release Checklist**

Because `Compiler.js` generates executable JavaScript, production security starts with a strict trust model.

## **18.4.1 Template Trust**

| Rule                                     | Required? | Explanation                                                               |
| ---------------------------------------- | --------- | ------------------------------------------------------------------------- |
| Templates are trusted code               | ✅ Yes     | Expressions, `@php`, `@do`, and custom directives can emit executable JS. |
| User-generated templates are rejected    | ✅ Yes     | This compiler is not a sandbox.                                           |
| Unknown directives are blocked or logged | ✅ Yes     | Silent no-ops can hide template mistakes.                                 |
| `@php` usage is restricted               | ✅ Yes     | It injects JavaScript into generated output.                              |
| Custom directives are reviewed like code | ✅ Yes     | They generate JS source strings.                                          |

---

## **18.4.2 Output Safety**

| Surface               | Risk                               | Production rule                          |
| --------------------- | ---------------------------------- | ---------------------------------------- |
| `INTERPOLATION`       | HTML injection if escaping is weak | Provide a robust `ctx.__env.escape`.     |
| `RAW_INTERPOLATION`   | Direct HTML injection              | Use only for trusted HTML strings.       |
| `@json` / `@jsondd`   | HTML parsing of JSON strings       | Provide safe `ctx.__env.json`.           |
| `@class`              | Raw class key insertion            | Only use trusted class keys.             |
| `@style`              | Raw CSS declaration insertion      | Only use trusted style declarations.     |
| `@island`             | Raw attribute value insertion      | Use safe island IDs.                     |
| `@props` dynamic keys | Prototype pollution if untrusted   | Avoid untrusted prop keys.               |
| Includes              | Path/view traversal                | Use registry-based include resolution.   |
| Components            | Arbitrary component loading        | Use registry-based component resolution. |

---

## **18.4.3 Recommended Safe Environment Baseline**

```js
export function createProductionEnv() {
  const stacks = new Map();

  return {
    escape(value) {
      return String(value ?? "").replace(/[&<>"']/g, (c) =>
        c === "&" ? "&amp;" :
        c === "<" ? "&lt;" :
        c === ">" ? "&gt;" :
        c === '"' ? "&quot;" :
        "&#039;"
      );
    },

    json(value) {
      return JSON.stringify(value)
        .replace(/</g, "\\u003c")
        .replace(/>/g, "\\u003e")
        .replace(/&/g, "\\u0026")
        .replace(/\u2028/g, "\\u2028")
        .replace(/\u2029/g, "\\u2029");
    },

    toEntries(value) {
      if (value == null) return [];
      if (Array.isArray(value)) return value.entries();
      if (value instanceof Map) return value.entries();
      if (typeof value === "object") return Object.entries(value);
      return [];
    },

    isEmpty(value) {
      if (value == null) return true;
      if (value === false) return true;
      if (typeof value === "string") return value.length === 0;
      if (Array.isArray(value)) return value.length === 0;
      if (value instanceof Map || value instanceof Set) return value.size === 0;
      if (typeof value === "object") return Object.keys(value).length === 0;
      return false;
    },

    push(name, content) {
      const key = String(name ?? "");
      stacks.set(key, (stacks.get(key) || "") + String(content ?? ""));
    },

    prepend(name, content) {
      const key = String(name ?? "");
      stacks.set(key, String(content ?? "") + (stacks.get(key) || ""));
    },

    stack(name, fallback = "") {
      const key = String(name ?? "");
      return stacks.has(key) ? stacks.get(key) : fallback;
    },
  };
}
```

This is not a complete framework runtime, but it provides safe defaults for:

* escaping
* JSON output
* iteration
* emptiness checks
* stacks

---

# **18.5 Performance Release Checklist**

## **18.5.1 Compile-Time**

| Check                                                          | Why                                                 |
| -------------------------------------------------------------- | --------------------------------------------------- |
| Compile views once when possible                               | Avoid repeated AST walking and string generation.   |
| Cache generated module source                                  | Useful for debugging and rebuild detection.         |
| Cache imported modules                                         | Avoid duplicate ESM module instances.               |
| Cache compiled components                                      | Component rendering may happen many times per page. |
| Avoid compiling inside `renderComponent()` without memoization | Hot-path component renders can become expensive.    |

---

## **18.5.2 Render-Time**

| Check                                | Why                                                            |
| ------------------------------------ | -------------------------------------------------------------- |
| `toEntries()` is allocation-light    | Loops depend on it.                                            |
| Include resolution is cached         | Includes can dominate render time.                             |
| Component lookup is cached           | Component-heavy templates call `renderComponent()` repeatedly. |
| `escape()` is efficient              | Interpolations call it frequently.                             |
| Avoid heavy expressions inside loops | Expressions compile to runtime JS inside each iteration.       |
| Prefer simple dotted paths           | They compile to optional-chained access.                       |

---

# **18.6 Debugging Runbook**

When something fails in production or staging, follow this order.

## **Step 1 — Determine Result Shape**

```js
const result = await mod.render(ctx)();

if (typeof result === "string") {
  console.log("HTML result");
} else {
  console.log("Layout result:", result.layout, result.sections);
}
```

If you expected HTML but got `{ layout, sections }`, your template used `@extends(...)`.

---

## **Step 2 — Print Generated Source**

```js
function printSource(source) {
  console.log(
    source
      .split("\n")
      .map((line, i) => `${String(i + 1).padStart(4)} | ${line}`)
      .join("\n")
  );
}
```

Use this for:

* syntax errors
* unexpected `ctx.*` rewrites
* missing braces from malformed directive structure
* custom directive output bugs

---

## **Step 3 — Proxy `ctx.__env`**

```js
function traceEnv(env) {
  return new Proxy(env, {
    get(target, prop) {
      const value = target[prop];

      if (typeof value !== "function") {
        return value;
      }

      return (...args) => {
        console.log(`[ctx.__env.${String(prop)}]`, args);
        return value(...args);
      };
    },
  });
}

ctx.__env = traceEnv(ctx.__env);
```

Use this for:

* missing include/component hooks
* unexpected stack calls
* verifying `toEntries()` input shape
* checking `renderComponent()` props/slots/default HTML

---

## **Step 4 — Test `transform()` Directly**

```js
const compiler = new Compiler({ children: [] });

console.log(compiler.transform("user.name"));
console.log(compiler.transform("$item.name"));
console.log(compiler.transform("store.cart.total"));
console.log(compiler.transform("{ label: title }"));
```

This isolates expression rewriting without rendering a full template.

---

# **18.7 Common Production Incidents**

## **Incident 1 — A view renders empty content**

### Likely causes

* Unknown directive was silently ignored.
* `@extends(...)` returned `{ layout, sections }`, but layout resolution was not run.
* `@yield(...)` name does not match child `@section(...)` name.
* Include returned an empty string.

### Fix

* Validate directives before compile.
* Detect layout result objects.
* Trace `ctx.__env.include`.
* Print `sections` when layout mode is active.

---

## **Incident 2 — `@foreach` crashes**

### Likely cause

`ctx.__env.toEntries` is missing or returns a non-iterable.

### Fix

Provide:

```js
toEntries(value) {
  if (value == null) return [];
  if (Array.isArray(value)) return value.entries();
  if (value instanceof Map) return value.entries();
  if (typeof value === "object") return Object.entries(value);
  return [];
}
```

---

## **Incident 3 — A function prop fires during render**

### Likely cause

Dynamic props auto-unwrap functions:

```html
<MyButton :onClick="handleClick">
```

If `handleClick` is a function, it is invoked.

### Fix

Wrap function references:

```html
<MyButton :onClick="() => handleClick">
```

The wrapper is invoked, returning the actual handler function.

---

## **Incident 4 — SSR crashes on `window` or `document`**

### Likely cause

The default globals set treats browser-ish names as globals, so they are not rewritten to `ctx.window` or `ctx.document`.

### Fix options

* Avoid browser globals in SSR templates.
* Guard explicitly in the template expression.
* Provide a custom `globals` set that excludes browser globals.
* Provide SSR-safe stubs through `ctx`.

---

## **Incident 5 — JSON output breaks HTML**

### Likely cause

`@json` falls back to `JSON.stringify`, which does not HTML-encode `<`, `>`, or `&`.

### Fix

Provide `ctx.__env.json`:

```js
json(value) {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}
```

---

# **18.8 Recommended CI Test Matrix**

A robust compiler integration should test both generated source and rendered output.

## **18.8.1 Compile tests**

```text
TEXT compiles
INTERPOLATION compiles
RAW_INTERPOLATION compiles
COMPONENT compiles
DIRECTIVE dispatch compiles
unknown directive warning works
custom directive compiles
```

## **18.8.2 Render tests**

```text
escaped interpolation escapes HTML
raw interpolation does not escape
signal-like function values unwrap
simple dotted paths tolerate missing data
foreach renders arrays
forelse renders empty branch
layout returns metadata
layout renderer consumes metadata
component receives props/slots/default content
```

## **18.8.3 Security tests**

```text
{{ value }} escapes <script>
{!! value !!} does not escape
@json encodes < as \u003c when env.json is provided
@class rejects or sanitizes untrusted keys in runtime policy
include names are restricted
component names are restricted
```

## **18.8.4 Regression tests for expression rewriting**

```js
const c = new Compiler({ children: [] });

[
  ["name", "ctx.name"],
  ["$name", "ctx.name"],
  ["user.name", "ctx.user?.name"],
  ["user.profile.name", "ctx.user?.profile?.name"],
  ["store.cart.total", "ctx.$store?.cart?.total"],
  ["{ label: title }", "{ label: ctx.title }"],
  ["Math.max(a, b)", "Math.max(ctx.a, ctx.b)"],
].forEach(([input, expected]) => {
  const actual = c.transform(input);

  if (actual !== expected) {
    throw new Error(`transform(${input}) expected ${expected}, got ${actual}`);
  }
});
```

> Note
> If you intentionally change `transform()` formatting, normalize whitespace in tests.

---

# **18.9 Operational Monitoring Suggestions**

The compiler does not emit telemetry itself, but your runtime can.

Useful metrics:

| Metric                        | Why it helps                            |
| ----------------------------- | --------------------------------------- |
| compile count per view        | Detect accidental hot-path compilation. |
| render duration per view      | Identify slow templates.                |
| include count per render      | Detect include explosions.              |
| component count per render    | Detect component-heavy pages.           |
| missing env hook errors       | Catch incomplete runtime contracts.     |
| unknown directive warnings    | Catch parser/template mismatches.       |
| layout depth                  | Detect accidental recursive layouts.    |
| raw interpolation usage count | Audit XSS risk.                         |

Example wrapper:

```js
async function timedRenderView(name, data, options) {
  const start = performance.now();

  try {
    return await renderView(name, data, options);
  } finally {
    const ms = performance.now() - start;
    console.log(`[render:${name}] ${ms.toFixed(2)}ms`);
  }
}
```

For SSR environments without `performance.now()`, use the runtime’s timing API or `Date.now()`.

---

# **18.10 Final “Do / Don’t” Summary**

## **Do**

* Use `new Compiler(ast, options).compile()` only after validating AST structure.
* Always execute compiled views as async renderers.
* Provide a strong `ctx.__env`.
* Cache compiled modules.
* Use escaped interpolation for user-visible content.
* Use registry-based includes and components.
* Keep template expressions simple.
* Prefer simple dotted paths for optional-chaining safety.
* Test custom directives as code generators.
* Audit `@php`, `@do`, raw interpolation, and JSON output.

## **Don’t**

* Don’t compile untrusted templates.
* Don’t rely on unknown directives doing anything.
* Don’t assume `render(ctx)` returns HTML directly.
* Don’t render `@extends` output without layout resolution.
* Don’t use raw interpolation for user content.
* Don’t resolve includes from arbitrary user strings.
* Don’t dynamically import components from unvalidated names.
* Don’t put complex statement-heavy JavaScript into directive args.
* Don’t change `transform()` without regression tests.

---

# **18.11 Final Summary**

`Compiler.js` is production-ready when it is treated as a precise, focused code generator inside a larger, well-defined rendering system.

Its strength is its simplicity:

```text
AST in.
ES module source out.
Async render function at runtime.
ctx.__env for framework behavior.
```

A reliable production integration depends on everything around it being equally deliberate:

* a validated AST
* a known directive set
* a hardened environment object
* a layout resolver
* safe include/component registries
* cache-aware compilation
* strict template trust rules
* strong tests around `transform()` and directive output

Follow this runbook and the compiler becomes a dependable foundation for RawNode Reactive’s Blade-like, isomorphic rendering pipeline.

---

Reply: **“Begin Chapter 19”** to continue.

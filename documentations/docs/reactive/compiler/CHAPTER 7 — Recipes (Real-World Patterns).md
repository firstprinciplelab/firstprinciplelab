# **RawNode Reactive Compiler — `resources/assets/js/reactive/compiler/Compiler.js` Documentation**

## **CHAPTER 7 — Recipes (Real-World Patterns)**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter is a **pattern library** for the `Compiler` module: practical, copy/paste-ready ways to use it in real projects.

Because `Compiler` is **an AST → JS compiler**, recipes focus on:

* Producing a minimal AST shape the compiler understands (`TEXT`, `INTERPOLATION`, `RAW_INTERPOLATION`, `DIRECTIVE`, `COMPONENT`)
* Compiling to an ESM module string (`export function render(ctx) { ... }`)
* Executing that compiled module in a test harness
* Implementing the minimum `ctx.__env` runtime hooks required by specific directives (includes, loops, components, sections, etc.)

> Note
> This module **does not** parse template strings into an AST. In production, you typically pair it with a separate parser that outputs nodes matching the shapes used here.

---

# **2. Shared Example Harness (Used by All Recipes)**

This harness does three things:

1. Builds small AST node objects (helper functions)
2. Calls `new Compiler(ast).compile()` to get ESM JS source
3. Dynamically imports that module from a string and runs `render(ctx)()`

```js
// ✅ Example-only helpers (NOT part of Compiler.js)

import { Compiler } from "./Compiler.js";

export const T = (value) => ({ type: "TEXT", value });
export const I = (value) => ({ type: "INTERPOLATION", value });
export const R = (value) => ({ type: "RAW_INTERPOLATION", value });

export const D = (name, args = "", children = [], extra = {}) => ({
  type: "DIRECTIVE",
  name,
  args,
  children,
  ...extra,
});

export const C = (name, attrs = "", children = [], extra = {}) => ({
  type: "COMPONENT",
  name,
  attrs,
  children,
  ...extra,
});

// Browser-friendly: import an ESM module from a string via Blob URL.
export async function importFromString(js) {
  const blob = new Blob([js], { type: "text/javascript" });
  const url = URL.createObjectURL(blob);
  try {
    return await import(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Compile + run one AST.
export async function compileAndRender(ast, ctx, compilerOptions) {
  const code = new Compiler(ast, compilerOptions).compile();
  const mod = await importFromString(code);
  return await mod.render(ctx)(); // NOTE: render(ctx) returns an async function
}
```

> Warning
> Importing from `blob:` URLs can be blocked by strict CSP rules. In production builds, you’ll typically **write the compiled output to a real `.js` module file** and import it normally.

---

# **3. Recipe 1 — Compile & Execute a Minimal “Hello + Escaped Interpolation” Template**

## Scenario

You want the smallest possible end-to-end loop:

* Build AST
* Compile
* Execute
* Confirm interpolation is **escaped by default**

## Code

```js
import { T, I, compileAndRender } from "./harness.js";

const ast = {
  children: [
    T("Hello, "),
    I("user.name"),
    T("!"),
  ],
};

const ctx = {
  user: { name: `Ada <b>Lovelace</b>` },
};

// No ctx.__env required for basic interpolation
const html = await compileAndRender(ast, ctx);

console.log(html);
// → Hello, Ada &lt;b&gt;Lovelace&lt;/b&gt;!
```

## Explanation

* `INTERPOLATION` compiles to `__escape(val)` where `__escape` is:

  * `ctx.__env.escape` if provided, otherwise
  * a built-in HTML escape function for `& < > " '`
* `transform("user.name")` uses a **simple dotted-path fast-path** and compiles it with optional chaining (`ctx.user?.name`) for safety.

## Gotchas & Best Practices

* If you need raw HTML output, use `RAW_INTERPOLATION` (see Recipe 3 + Recipe 8). That bypasses escaping.

---

# **4. Recipe 2 — Using Signals / Getter Functions in `ctx` Without Writing `()`**

## Scenario

RawNode Reactive signals are typically functions (e.g. `count()` reads, `count.set()` writes). This compiler supports “signal-like” values by auto-unwrapping:

```js
(typeof expr === "function" ? expr() : expr)
```

You want `{{ count }}` to work when `ctx.count` is a signal/getter.

## Code

```js
import { T, I, compileAndRender } from "./harness.js";

const ast = {
  children: [
    T("Count: "),
    I("count"), // 👈 NOT "count()"
  ],
};

// A signal-like getter function
const count = () => 42;

const html = await compileAndRender(ast, { count });
console.log(html);
// → Count: 42
```

## Explanation

* `compileInterpolation()` wraps the transformed expression with:

  * `typeof (expr) === 'function' ? (expr)() : (expr)`
* So if `ctx.count` is a function, it will be invoked automatically.

## Gotchas & Best Practices

* **Prefer `{{ count }}` over `{{ count() }}`** for signals/getters.

  * If you write `count()`, the compiler will embed the function call inside an expression that may be repeated in the generated code (it emits the expression multiple times in the unwrap pattern).
  * With pure signals this is usually OK, but don’t rely on side effects inside getters.

---

# **5. Recipe 3 — Isomorphic-Safe Dotted Paths (Optional Chaining Fast-Path)**

## Scenario

You want expressions like `user.profile.name` to never throw, even if `user` or `profile` is missing (SSR/hydration friendliness).

## Code

```js
import { T, I, compileAndRender } from "./harness.js";

const ast = {
  children: [
    T("Name: "),
    I("user.profile.name"),
  ],
};

// user is missing → should not throw
const html = await compileAndRender(ast, { user: null });

console.log(html);
// → Name:
```

## Explanation

For expressions that match a simple dotted identifier path, the compiler transforms:

* `user.profile.name` → `ctx.user?.profile?.name`
* `$user.profile.name` → `ctx.user?.profile?.name`
* Local paths (inside loops/macros) become `local?.prop?.deep` (no `ctx.` prefix)

Because interpolation uses the escape function `String(v ?? '')...`, `undefined` becomes an empty string.

## Gotchas & Best Practices

* The fast-path only triggers for **simple dotted paths** (no calls, operators, array indexing, etc.).
* If you need logic like `user.age > 18`, that will use the general identifier rewrite path (still safe, but not optional-chained automatically).

---

# **6. Recipe 4 — Nested `@if / @elseif / @else` Chains (How to Structure the AST)**

## Scenario

You want `@if/@elseif/@else` branching.

This compiler’s control-flow directives work best when your AST is structured like:

* A single `if` directive node whose `.children` contains:

  * the “if body” nodes,
  * marker directive nodes for `elseif` / `else`,
  * followed by the body nodes for each branch.

## Code

```js
import { T, D, compileAndRender } from "./harness.js";

const ast = {
  children: [
    D("if", "isAdmin", [
      // IF body:
      T("<p>Admin</p>"),

      // ELSEIF marker:
      D("elseif", "isEditor"),
      // ELSEIF body:
      T("<p>Editor</p>"),

      // ELSE marker:
      D("else"),
      // ELSE body:
      T("<p>User</p>"),
    ]),
  ],
};

console.log(await compileAndRender(ast, { isAdmin: true,  isEditor: false }));
// → <p>Admin</p>

console.log(await compileAndRender(ast, { isAdmin: false, isEditor: true }));
// → <p>Editor</p>

console.log(await compileAndRender(ast, { isAdmin: false, isEditor: false }));
// → <p>User</p>
```

## Explanation

* `@if` opens the block and processes its children.
* `@elseif` emits `} else if (...) {`
* `@else` emits `} else {`
* The closing brace that finalizes the chain is emitted by `compileIf()` after all children are processed.

## Gotchas & Best Practices

* Don’t model `else` as having its own `.children` expecting the compiler to process it automatically—`compileElse()` is a **marker**. The body should be “the nodes that follow” inside the parent `if` node’s children list.
* Keep branch conditions as **simple identifiers** (signals/getters) when possible to avoid repeated evaluation.

---

# **7. Recipe 5 — `@foreach` with Key/Value and Correct Local Scoping**

## Scenario

You want a loop where both:

* `$item` and `item` work inside the loop
* `$key` and `key` work if you declare them
* loop locals are **not rewritten to `ctx.*`**

This compiler supports that via a scope stack (`pushScope()` / `isLocal()`).

## Code

```js
import { T, I, D, compileAndRender } from "./harness.js";

const ast = {
  children: [
    T("<ul>"),
    D("foreach", "items as $i => $item", [
      T("<li>#"),
      I("$i"),
      T(" — "),
      I("$item.name"),
      T("</li>"),
    ]),
    T("</ul>"),
  ],
};

// Minimal runtime hook required by @foreach:
const __env = {
  toEntries(collection) {
    if (collection == null) return [];
    if (Array.isArray(collection)) return collection.map((v, i) => [i, v]);
    return Object.entries(collection);
  },
};

const html = await compileAndRender(
  ast,
  { items: [{ name: "A" }, { name: "B" }], __env }
);

console.log(html);
// → <ul><li>#0 — A</li><li>#1 — B</li></ul>
```

## Explanation

* The compiler parses `items as $i => $item` and registers locals:

  * `$i` and `i`
  * `$item` and `item`
* While those locals are in scope, `transform()` will **not** rewrite them as `ctx.i` / `ctx.item`.

## Gotchas & Best Practices

* If you omit `$i =>` (key), the compiler will generate an internal key variable name, but it is **not exposed** as a template local. Declare a key variable if you need one.
* The loop iterates over `ctx.__env.toEntries(...)`, so your runtime must provide it.

---

# **8. Recipe 6 — Layouts + Sections + `@parent` Token Replacement**

## Scenario

You want Blade-like layouts:

* Child view uses `@extends('layoutName')`
* Child defines `@section('content') ...`
* Layout uses `@yield('content')` or `@section('content') ... @show`
* Child can embed `@parent` to include layout defaults

## Code (Minimal Layout Runtime + Example)

```js
import { Compiler } from "./Compiler.js";
import { T, I, D, compileAndRender, importFromString } from "./harness.js";

// Helper: run AST and return either string HTML or { layout, sections }
async function evalAst(ast, ctx) {
  const code = new Compiler(ast).compile();
  const mod = await importFromString(code);
  return await mod.render(ctx)();
}

async function renderWithLayout(viewAst, layoutsByName, ctx) {
  const out = await evalAst(viewAst, ctx);

  // If the view declared @extends(...), the compiler returns metadata:
  if (out && typeof out === "object" && out.layout) {
    const layoutAst = layoutsByName[out.layout];
    const layoutCtx = { ...ctx, __sections: out.sections };
    return await evalAst(layoutAst, layoutCtx);
  }

  return out;
}

// --- Layout AST ---
const layoutAst = {
  children: [
    T("<main>"),
    // Use @section(..., closer='show') to define defaults AND output them here:
    D("section", "'content'", [
      T("<p>Layout default body.</p>"),
    ], { closer: "show" }),
    T("</main>"),
  ],
};

// --- Child View AST ---
const viewAst = {
  children: [
    D("extends", "'mainLayout'"),

    D("section", "'content'", [
      T("<p>Child header</p>"),
      D("parent"), // inserts a special token
      T("<p>Child footer</p>"),
    ]),
  ],
};

const html = await renderWithLayout(
  viewAst,
  { mainLayout: layoutAst },
  {}
);

console.log(html);
// → <main><p>Child header</p><p>Layout default body.</p><p>Child footer</p></main>
```

## Explanation

* `@extends(...)` sets `layout = ...`
* When `layout` is set, the compiled render returns `{ layout, sections }` instead of HTML
* `@parent` emits a hidden token string into the child section
* `@yield` and `@section(... @show)` resolve child vs parent, and if the child contains the token, it replaces it with the parent section content

## Gotchas & Best Practices

* Your application must implement “layout resolution”:

  * the compiler **does not** automatically run the layout for you
* Treat section content as **HTML strings**. If user-generated content is inserted into sections, escape it first.

---

# **9. Recipe 7 — Async Partials with `@include*` (Scope Inheritance)**

## Scenario

You want partials like:

* `@include('partials.greeting', { who: user.name })`
* `@includeIf(...)`, `@includeWhen(...)`, etc.
* Included templates should inherit the parent scope (`ctx`) by default.

The compiler explicitly calls:

```js
await ctx.__env.include(..., ctx)
```

So your runtime can merge/chain contexts.

## Code

```js
import { Compiler } from "./Compiler.js";
import { T, I, D, importFromString } from "./harness.js";

// Registry: name -> AST (in real projects, you likely compile these once)
const partials = {
  greeting: { children: [T("<p>Hello, "), I("who"), T("</p>")] },
};

async function evalAst(ast, ctx) {
  const code = new Compiler(ast).compile();
  const mod = await importFromString(code);
  return await mod.render(ctx)();
}

const __env = {
  async include(name, data, parentCtx) {
    const ast = partials[name];
    if (!ast) return "";

    // Inherit parent scope; override with passed data
    const childCtx = Object.assign(Object.create(parentCtx), data || {});
    childCtx.__env = parentCtx.__env; // keep env available inside the partial

    return await evalAst(ast, childCtx);
  },
};

const mainAst = {
  children: [
    T("<div>"),
    D("include", "'greeting', { who: user.name }"),
    T("</div>"),
  ],
};

const html = await evalAst(mainAst, {
  user: { name: "Ada" },
  __env,
});

console.log(html);
// → <div><p>Hello, Ada</p></div>
```

## Explanation

* `@include` is compiled as an awaited call.
* Your include runtime can be async (fetch templates remotely, hit caches, etc.).
* The compiler passes the original `ctx` as the final argument so you can implement “inherit scope” semantics.

## Gotchas & Best Practices

* If `include()` merges objects, prefer `Object.create(parentCtx)` + `Object.assign(...)` to preserve access to parent values without copying everything.
* Consider caching compiled partial modules instead of compiling on every include (build step or memoization).

---

# **10. Recipe 8 — Components + Slots + `@props` Defaults**

## Scenario

You want:

* Component invocation via `COMPONENT` nodes (e.g. `<Card ...>...</Card>`)
* Named slots via `<slot name="header">...</slot>`
* Default slot content (non-slot children)
* Component templates to define prop defaults via `@props(...)`

This compiler supports:

* `COMPONENT` nodes compiled into:

  * `ctx.__env.renderComponent(name, props, slots, defaultHtml, ctx)`
* `@props(...)` directive compiled into “set defaults on ctx + forget from attribute bags”

## Code (Component Runtime + Example)

```js
import { Compiler } from "./Compiler.js";
import { T, I, R, D, C, importFromString } from "./harness.js";

// Compile+run helper
async function evalAst(ast, ctx) {
  const code = new Compiler(ast).compile();
  const mod = await importFromString(code);
  return await mod.render(ctx)();
}

// Component registry (name -> AST)
const components = {
  Card: {
    children: [
      // Prop defaults + attribute bag cleanup
      D("props", "(['title' => 'Untitled'])"),

      T(`<article class="card">`),

      // Header slot (raw HTML string)
      T(`<header>`),
      R(`slots.get('header') || ''`),
      T(`</header>`),

      // Default slot content
      T(`<section>`),
      R(`default || ''`),
      T(`</section>`),

      // Footer uses escaped interpolation
      T(`<footer>`),
      I(`title`),
      T(`</footer>`),

      T(`</article>`),
    ],
  },
};

function makeSlots(slotsObj) {
  const m = new Map(Object.entries(slotsObj || {}));
  // compiler's slot-check directives expect `.has()` and sometimes `.any()`
  m.any = () => m.size > 0;
  return m;
}

const __env = {
  async renderComponent(name, props, slotsObj, defaultHtml, parentCtx) {
    const ast = components[name];
    if (!ast) return "";

    const slots = makeSlots(slotsObj);

    // Component ctx: inherit parent, overlay props, provide slots+default
    const ctx = Object.assign(Object.create(parentCtx), props || {});
    ctx.slots = slots;      // so `slots` becomes ctx.slots (works with transform)
    ctx.$slots = slots;     // also supported by compileSlotDefault/HasSlot
    ctx.default = defaultHtml;
    ctx.__env = parentCtx.__env;

    // Optional attribute bag (so @props can "forget" keys)
    ctx.$attributes = {
      __rnAttrBag: true,
      forget(k) { /* drop k from bag */ },
    };

    return await evalAst(ast, ctx);
  },
};

// Parent template uses <Card :title="title"> + slot + default content
const parentAst = {
  children: [
    C("Card", `:title="title"`, [
      C("slot", `name="header"`, [
        T("<h2>"),
        I("title"),
        T("</h2>"),
      ]),
      T("<p>This is the default slot body.</p>"),
    ]),
  ],
};

const html = await evalAst(parentAst, { title: "Welcome", __env });

console.log(html);
/*
<article class="card">
  <header><h2>Welcome</h2></header>
  <section><p>This is the default slot body.</p></section>
  <footer>Welcome</footer>
</article>
*/
```

## Explanation

* The parent `COMPONENT` node builds:

  * a props object (dynamic `:title="title"` is transformed and auto-unwrapped)
  * a slots object (`{ "header": "<h2>...</h2>" }`)
  * a default HTML string (non-slot children)
* The runtime `renderComponent()` decides how to:

  * resolve component templates
  * create a component context
  * inject slots and default content
* `@props(...)` runs inside the component template to set defaults on `ctx`.

## Gotchas & Best Practices

* Slot HTML is a **string** produced by compiling child nodes into `html`. If you output it, use **raw output** (`RAW_INTERPOLATION`) or ensure your runtime inserts it safely.
* `@props(...)` can remove keys from `ctx.$attributes` / `ctx.attributes` **only if** they look like the expected attribute bag (`.__rnAttrBag` + `.forget()`).
* If your component system uses different conventions (`props`, `slots`, etc.), implement the mapping inside `ctx.__env.renderComponent`.

---

# **11. Recipe 9 — Build a Macro Library with `@macro` + `@call`**

## Scenario

You want reusable template functions that return HTML strings, like Blade macros.

This compiler provides:

* `@macro(name, ...params)` → defines `const name = async (...) => { ... return _out }`
* `@call(expr)` → appends `await (expr)` to the output buffer

## Code

```js
import { T, I, D, compileAndRender } from "./harness.js";

const ast = {
  children: [
    // Define a macro: greet($name)
    D("macro", "'greet', $name", [
      T("<p>Hello, "),
      I("$name"),
      T("</p>"),
    ]),

    // Call it
    D("call", "greet('Ada')"),
  ],
};

const html = await compileAndRender(ast, {});
console.log(html);
// → <p>Hello, Ada</p>
```

## Explanation

* Macro names are registered as locals, so `transform()` won’t rewrite `greet` to `ctx.greet`.
* Macro parameters are locals too, so both `name` and `$name` work.

## Gotchas & Best Practices

* Macros are compiled as `async` functions (by design), so always call them via `@call(...)` (which awaits).
* Prefer macros for template-level string assembly, not for heavy computation.

---

# **12. Recipe 10 — Custom Directives via `options.directives`**

## Scenario

You want to introduce your own directive name (e.g. `@upper(...)`) without modifying the compiler.

This module supports custom directives through:

* `new Compiler(ast, { directives: new Map([['name', handler]]) })`
* If a directive isn’t built-in but exists in the map, `compileCustom()` is used.

## Code

```js
import { Compiler } from "./Compiler.js";
import { T, D, importFromString } from "./harness.js";

const directives = new Map([
  [
    "upper",
    (expr) => `String(${expr} ?? '').toUpperCase()` // must return a JS expression string
  ],
]);

const ast = {
  children: [
    T("<p>"),
    D("upper", "user.name"),
    T("</p>"),
  ],
};

const code = new Compiler(ast, { directives }).compile();
const mod = await importFromString(code);

const html = await mod.render({ user: { name: "Ada" } })();
console.log(html);
// → <p>ADA</p>
```

## Explanation

* The directive handler runs at **compile time**, not runtime.
* It receives the **already-transformed** argument string (e.g. `ctx.user?.name`).
* Whatever expression string you return is embedded directly into the compiled output as:

  * `html += <yourExpression>;`

## Gotchas & Best Practices

* Your handler must return a **JS expression**, not a statement block.

  * ✅ `(...) => 'String(' + expr + ')'`
  * ❌ `(...) => '{ ... }'`
* If your directive emits HTML, it will be inserted into the output buffer as-is. Escape if needed.

---

# **13. Summary**

In this chapter you now have proven working patterns for:

* Compiling and executing `Compiler` output as an ESM module
* Safely rendering with escaped interpolation (and when to use raw output)
* Using signal-like getters in `ctx`
* Structuring AST correctly for `@if/@elseif/@else`
* Implementing the minimal `ctx.__env` hooks for:

  * loops (`toEntries`)
  * includes (`include`)
  * components (`renderComponent`)
* Building reusable macros (`@macro` + `@call`)
* Extending the language safely with custom directives

Source: `resources/assets/js/reactive/compiler/Compiler.js` 

---

Reply: “Begin Chapter 8” to continue.

# **RawNode Reactive Compiler — `Compiler.js` Documentation**

## **CHAPTER 4 — Quick Start: Compile → Import → Render**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Quick Start Goal**

By the end of this chapter you will be able to:

* Take an **AST** (the compiler’s input)
* Generate a **JavaScript ES module string** (the compiler’s output)
* Dynamically **import** that module
* Call the exported `render(ctx)` function to get an **async renderer**
* `await` the renderer to produce:

  * **HTML string** *(most templates)*, or
  * **Layout metadata** `{ layout, sections }` *(when `@extends(...)` is used)*

This is the smallest, real end-to-end loop for this module.

---

# **2. The Output Contract (What `compile()` Produces)**

`Compiler#compile()` generates **source code** (a string) that exports a single function:

* `export function render(ctx) { ... }`

That `render(ctx)` returns an **async function** that builds an internal `html` buffer and finally returns:

* `html` *(string)*, **or**
* `{ layout, sections }` *(object)* if `layout` was set by `@extends(...)`

This is not a guess—this is exactly how the module scaffolds the compiled output. 

### **2.1 Render signature (runtime shape)**

Conceptually, the compiled module behaves like:

```js
// compiled-template.mjs (generated string)
export function render(ctx) {
  return async () => {
    // build up html...
    return html; // OR return { layout, sections }
  };
}
```

Key behaviors baked into the generated wrapper:

* **Always async** (`return async () => { ... }`) even if your template doesn’t use async features. 
* A built-in `__escape` function is created:

  * Uses `ctx.__env.escape` when present
  * Falls back to a minimal HTML escape for `& < > " '` 

> Note
> You do **not** call `render(ctx)` and get HTML immediately.
> You call `render(ctx)` and get an **async function**, then `await` that function. 

---

# **3. Minimal Working Example: TEXT + `{{ interpolation }}`**

This is the smallest useful AST: raw text nodes plus an interpolation node.

### **3.1 Minimal AST**

```js
const ast = {
  children: [
    { type: "TEXT", value: "<h1>Hello " },
    { type: "INTERPOLATION", value: "name" },
    { type: "TEXT", value: "</h1>" },
  ],
};
```

* `TEXT` nodes append literal template text into the output buffer. 
* `INTERPOLATION` nodes:

  * transform the expression (rewriting identifiers to `ctx.*`)
  * unwrap signal-like functions
  * escape the resulting value through `__escape` 

### **3.2 Compile → import → render (browser / modern runtimes)**

```js
import { Compiler } from "./Compiler.js";

// 1) Create AST
const ast = {
  children: [
    { type: "TEXT", value: "<h1>Hello " },
    { type: "INTERPOLATION", value: "name" },
    { type: "TEXT", value: "</h1>" },
  ],
};

// 2) Compile to an ES module string
const js = new Compiler(ast).compile();

// 3) Dynamic import from a Blob URL
const url = URL.createObjectURL(new Blob([js], { type: "text/javascript" }));
const mod = await import(url);
URL.revokeObjectURL(url);

// 4) Runtime ctx (no __env required for this example)
const ctx = { name: "RawNode" };

// 5) render(ctx) returns an async function
const render = mod.render(ctx);

// 6) Await the async function to get HTML
const html = await render();

console.log(html); // "<h1>Hello RawNode</h1>"
```

### **3.3 Expected behavior**

* If `ctx.name = "<b>unsafe</b>"`, the output will be escaped because interpolation uses `__escape(...)`. 

> Warning
> Raw output is handled by a different node type (`RAW_INTERPOLATION`) and **does not escape**. Use it only when you control the content. 

---

# **4. Null-Safe Paths: Why `user.profile.name` Doesn’t Throw**

The compiler has an **isomorphic fast-path**:

* If an expression is a “simple dotted path” like `user.profile.name`,
* it compiles it using **optional chaining**:

  * `ctx.user?.profile?.name` (or `item?.name` for locals)

This prevents runtime throws when nested objects are missing. 

### **4.1 Example (missing data becomes empty string)**

```js
import { Compiler } from "./Compiler.js";

const ast = {
  children: [
    { type: "TEXT", value: "<p>Name: " },
    { type: "INTERPOLATION", value: "user.profile.name" },
    { type: "TEXT", value: "</p>" },
  ],
};

const js = new Compiler(ast).compile();
const url = URL.createObjectURL(new Blob([js], { type: "text/javascript" }));
const mod = await import(url);
URL.revokeObjectURL(url);

const ctx = { user: null }; // profile missing
const html = await mod.render(ctx)();

console.log(html); // "<p>Name: </p>"
```

Why the output is empty:

* The optional chain yields `undefined`
* The escape function uses `String(v ?? '')`, converting `undefined` to `""` 

---

# **5. Quick Start Control Flow: `@if` + `@foreach`**

This compiler does **not** parse template text directly—it compiles a provided AST.
So the “Quick Start” way to understand directives is:

* you create `DIRECTIVE` nodes with:

  * `name` (e.g. `"foreach"`)
  * `args` (directive argument string)
  * `children` (nested nodes)

### **5.1 `@if` directive (AST)**

`@if` compiles by transforming the condition and then emitting a JavaScript `if (...) { ... }`. 

```js
const ast = {
  children: [
    { type: "TEXT", value: "<div>" },
    {
      type: "DIRECTIVE",
      name: "if",
      args: "isAdmin",
      children: [{ type: "TEXT", value: "admin" }],
    },
    { type: "TEXT", value: "</div>" },
  ],
};
```

### **5.2 `@foreach` directive (AST)**

`@foreach` expects args in the form:

* `collection as $value`
* or `collection as $key => $value`

It compiles into:

* `const __entries = ctx.__env.toEntries(collection)`
* `for (const [key, value] of __entries) { ... }` 

That means your `ctx` must include:

* `ctx.__env.toEntries(...)` for `@foreach`/`@forelse` to work.

#### Minimal `toEntries` helper

```js
function toEntries(x) {
  if (!x) return [];
  if (Array.isArray(x)) return x.entries();          // yields [index, value]
  if (x instanceof Map) return x.entries();          // yields [key, value]
  if (typeof x === "object") return Object.entries(x);
  return [];
}
```

#### Full runnable example

```js
import { Compiler } from "./Compiler.js";

const ast = {
  children: [
    { type: "TEXT", value: "<ul>" },
    {
      type: "DIRECTIVE",
      name: "foreach",
      args: "$items as $item",
      children: [
        { type: "TEXT", value: "<li>" },
        { type: "INTERPOLATION", value: "$item.name" },
        { type: "TEXT", value: "</li>" },
      ],
    },
    { type: "TEXT", value: "</ul>" },
  ],
};

const js = new Compiler(ast).compile();
const url = URL.createObjectURL(new Blob([js], { type: "text/javascript" }));
const mod = await import(url);
URL.revokeObjectURL(url);

const ctx = {
  items: [{ name: "A" }, { name: "B" }],
  __env: { toEntries },
};

console.log(await mod.render(ctx)());
// "<ul><li>A</li><li>B</li></ul>"
```

Why `$item.name` works without `ctx.`:

* `@foreach` registers `$item` as a **local**
* the transformer avoids rewriting locals to `ctx.*` 

---

# **6. First Async Feature: `@include(...)`**

Includes are compiled as:

```js
html += await ctx.__env.include(<expr>, ctx);
```

Two important consequences:

1. The compiled renderer must be `async` (it is). 
2. Your runtime must provide `ctx.__env.include`. 

### **6.1 Runnable include example**

```js
import { Compiler } from "./Compiler.js";

const ast = {
  children: [
    { type: "TEXT", value: "<main>" },
    { type: "DIRECTIVE", name: "include", args: "'partials.header'" },
    { type: "TEXT", value: "<p>Body</p>" },
    { type: "TEXT", value: "</main>" },
  ],
};

const js = new Compiler(ast).compile();
const url = URL.createObjectURL(new Blob([js], { type: "text/javascript" }));
const mod = await import(url);
URL.revokeObjectURL(url);

const ctx = {
  __env: {
    include: async (view, childCtx) => {
      // view is already transformed when needed; string literals pass through
      return `<header data-view="${view}">Hello</header>`;
    },
  },
};

console.log(await mod.render(ctx)());
// "<main><header data-view="partials.header">Hello</header><p>Body</p></main>"
```

> Note
> Includes are passed the **same `ctx`** explicitly so they can “inherit scope”. That is a deliberate design choice in the codegen. 

---

# **7. Components Quick Start: `COMPONENT` Nodes + Slots**

There are two distinct “component” systems in this compiler:

1. **AST node type:** `COMPONENT`
   Compiled by `compileComponent(node)` and rendered through `ctx.__env.renderComponent(...)`. 

2. **Directive:** `@component(...) ... @endcomponent`
   Compiled by `compileComponentDirective(node)` and rendered through `ctx.__env.startComponent/endComponent`. 

This section is about the **AST `COMPONENT` node type** (the simplest to demonstrate).

### **7.1 How `COMPONENT` compilation works (mental model)**

For a `COMPONENT` node:

* props are parsed from `node.attrs` into an object literal string (`parseProps(...)`). 
* children are split into:

  * **named slots**: child components where `child.name === "slot"` 
  * **default content**: all other children 
* named slots become `{ "slotName": "<html>" }` (values are pre-rendered strings)
* default content becomes a pre-rendered HTML string
* finally, it emits:

```js
html += await ctx.__env.renderComponent(name, props, slots, defaultHtml, ctx);
```



### **7.2 Attribute parsing rules (`parseProps`)**

`parseProps(attrs)` recognizes attributes like:

* `title="Hello"` → static string prop
* `:count="count"` → dynamic expression prop (rewritten through `transform(...)`)
* It supports permissive key names (including `data-*`, `aria-*`, `wire:model.live`, `@click`, etc.) via regex. 

Dynamic values are unwrapped:

* if the expression evaluates to a function, it is called
* otherwise the value is used directly 

### **7.3 Runnable component example (with one named slot)**

```js
import { Compiler } from "./Compiler.js";

const ast = {
  children: [
    {
      type: "COMPONENT",
      name: "Alert",
      // static + dynamic props
      attrs: `title="Heads up" :kind="kind"`,
      children: [
        // named slot: <slot name="header">...</slot>
        {
          type: "COMPONENT",
          name: "slot",
          attrs: `name="header"`,
          children: [{ type: "TEXT", value: "<strong>Important:</strong>" }],
        },

        // default slot content (non-slot children)
        { type: "TEXT", value: " " },
        { type: "INTERPOLATION", value: "message" },
      ],
    },
  ],
};

const js = new Compiler(ast).compile();
const url = URL.createObjectURL(new Blob([js], { type: "text/javascript" }));
const mod = await import(url);
URL.revokeObjectURL(url);

const ctx = {
  kind: "warning",
  message: "Read the docs.",
  __env: {
    renderComponent: async (name, props, slots, defaultHtml) => {
      // Minimal demo renderer (your real system will do more)
      const header = slots.header ?? "";
      return `<div class="c-${name}" data-kind="${props.kind}">
        <div class="header">${header}</div>
        <div class="body">${defaultHtml}</div>
      </div>`;
    },
  },
};

console.log(await mod.render(ctx)());
```

> Tip
> If you want to pass a function **as a value** to a dynamic prop, remember that dynamic props auto-call functions.
> Wrap it: `:onClick="() => handler"` so the unwrap calls the wrapper and yields your real function. This follows directly from the dynamic prop unwrapping logic. 

---

# **8. Custom Directives Quick Start (Minimal, Real)**

You can provide `options.directives` as a `Map<string, (expr: string) => string>`.

At compile time:

* the compiler transforms the directive arguments (`transform(node.args)`)
* calls your directive handler with the transformed string
* appends `buffer += <handler output>;` into generated code 

### **8.1 Minimal `@upper(...)` directive**

```js
import { Compiler } from "./Compiler.js";

const directives = new Map();
directives.set("upper", (expr) => `String(${expr} ?? "").toUpperCase()`);

const ast = {
  children: [
    { type: "TEXT", value: "<p>" },
    { type: "DIRECTIVE", name: "upper", args: "name" },
    { type: "TEXT", value: "</p>" },
  ],
};

const js = new Compiler(ast, { directives }).compile();
const url = URL.createObjectURL(new Blob([js], { type: "text/javascript" }));
const mod = await import(url);
URL.revokeObjectURL(url);

console.log(await mod.render({ name: "rawnode" })());
// "<p>RAWNODE</p>"
```

> Note
> Your handler must return a **JavaScript expression string** (not a statement), because it is injected into `buffer += <output>;`. 

---

# **9. Quick Start Gotchas (The Ones That Bite Early)**

### **9.1 “Why do I get a function instead of HTML?”**

Because:

* the compiled module exports `render(ctx)`
* `render(ctx)` returns an **async function**
* you must call and await it 

Correct:

```js
const html = await mod.render(ctx)();
```

### **9.2 “My `@foreach` crashes with `toEntries is not a function`”**

Because `@foreach` is compiled against `ctx.__env.toEntries(...)`. 

Fix:

* Provide `ctx.__env.toEntries` (see §5.2)

### **9.3 “My include/component methods aren’t found”**

Because directives/components are compiled against runtime hooks:

* `ctx.__env.include(...)` for `@include` 
* `ctx.__env.renderComponent(...)` for `COMPONENT` nodes 

Fix:

* Provide a minimal `__env` stub while prototyping
* Integrate with RawNode’s real environment in production

### **9.4 “I used raw interpolation and got unsafe HTML”**

`RAW_INTERPOLATION` explicitly does **no escaping**. 

If you didn’t intend that, use `INTERPOLATION` instead.

---

# **10. Summary**

You now have a complete, real loop:

1. Build an AST (`TEXT`, `INTERPOLATION`, `DIRECTIVE`, `COMPONENT`)
2. `new Compiler(ast).compile()` → ES module string 
3. Import module → call `render(ctx)` → `await` renderer
4. Add minimal `ctx.__env` only when the template needs it (includes, loops, components)

In the next chapter we’ll formalize this into a strict API reference, including every export and the full option surface—without inventing anything.

---

Reply: **“Begin Chapter 5”** to continue.

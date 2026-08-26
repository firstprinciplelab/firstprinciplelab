# **RawNode Reactive Compiler — `resources/assets/js/reactive/compiler/Compiler.js` Documentation**

## **CHAPTER 8 — Performance Characteristics & Optimizations**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction: What “Performance” Means for This Module**

The `Compiler` has **two performance profiles**, and you’ll get the best results when you optimize the right one:

1. **Compile-time performance**
   How fast the `Compiler` can walk your AST and emit a JavaScript module string (`compile()` → code string). ✅ Confirmed

2. **Render-time performance**
   How fast the **compiled `render(ctx)` function** can build HTML at runtime (string concatenation, directive logic, awaited includes/components, etc.). ✅ Confirmed: compiled output builds `html` via `+=`, and always returns an `async` closure

> Note
> This chapter focuses on optimizations you can apply **without changing the compiler’s source code**: template authoring patterns, environment (`ctx.__env`) implementation, and realistic expectations for “hot paths”.

---

# **2. Complexity Model (Big‑O) You Can Actually Use**

Below is a practical “what scales with what” map. (This is based directly on the implementation style: linear scans, per-node visits, regex passes, and small per-directive helpers.)

## **2.1 Compile-time: what scales with template size**

✅ Confirmed behavior: `compile()` calls `processNodes(this.ast.children)` and `processNodes()` visits nodes via `nodes.forEach(...)` exactly once per call frame.

| Compile Operation              |              Scales With | Typical Complexity | Notes                                                                                   |
| ------------------------------ | -----------------------: | -----------------: | --------------------------------------------------------------------------------------- |
| `processNodes(nodes)` dispatch |      number of AST nodes |           **O(N)** | One switch dispatch per directive node, direct calls for TEXT/INTERPOLATION/etc.        |
| `transform(expr)`              | expression string length |           **O(L)** | One “fast-path” check + optional rewrite, otherwise regex rewrite over the whole string |
| `__rn_splitTopLevelCSV(args)`  |   argument string length |           **O(L)** | Repeated top-level comma scans; still effectively linear for normal inputs              |
| `parseProps(attrs)`            |  attribute string length |           **O(L)** | Regex scan over `key="value"` pairs; dynamic values call `transform()` too              |
| Scope checks (`isLocal`)       |              scope depth |           **O(D)** | Called frequently inside `transform()` (locals vs `ctx.*`)                              |

## **2.2 Render-time: what scales with data size**

Render-time costs depend heavily on which directives you use:

| Runtime Pattern         |                      Scales With |        Typical Complexity | Why                                                                                  |
| ----------------------- | -------------------------------: | ------------------------: | ------------------------------------------------------------------------------------ |
| Text + interpolations   |                      output size | ~**O(total HTML length)** | HTML is built via repeated `html += ...` pushes                                      |
| `@foreach` / `@forelse` |              items in collection |                  **O(M)** | Emits a `for..of` loop over `ctx.__env.toEntries(...)`                               |
| `@class` / `@style`     |                   keys in object |                  **O(K)** | Emits `Object.entries(...)` + conditional push loops (runtime work)                  |
| `@include*`             |    includes count + include cost |                  variable | Compiler emits `await ctx.__env.include*(...)` so cost depends on env implementation |
| `<Component>` nodes     | component count + component cost |                  variable | Compiler emits `await ctx.__env.renderComponent(...)`                                |

> Tip
> If your app is “slow”, first determine whether you’re seeing **compile-time slowness** (template build pipeline) or **render-time slowness** (runtime HTML generation + includes/components).

---

# **3. Compile-Time Hot Paths (Where Time Goes)**

## **3.1 `transform()` is the core CPU consumer**

Most directives call `transform()` on their expression args (conditions, interpolation bodies, loop expressions, props values, etc.). ✅ Confirmed: `compileInterpolation`, `compileIf`, `compileForeach`, `compileJson`, etc. invoke `this.transform(...)`.

### Why `transform()` is hot

`transform()` does two things:

1. **Normalizes Blade arrow `->` to `.` outside strings** (a regex pass). ✅ Confirmed

2. **Rewrites identifiers to `ctx.*`** unless they’re:

   * reserved words
   * globals (from `options.globals` or `DEFAULT_GLOBALS`)
   * locals (from scope stack: loops/macros)
     ✅ Confirmed

### The “fast path” you can intentionally hit

If your expression is a **simple dotted path**, `transform()` takes the isomorphic fast path and emits **optional chaining** (safer and typically smaller code). ✅ Confirmed: SIMPLE_PATH detection + `?.` emission

Example (what the compiler promises):

* `user.profile.name` → `ctx.user?.profile?.name` ✅ Confirmed
* `$item.name` inside a loop local → `item?.name` ✅ Confirmed

**Optimization takeaway:** write expressions as clean dotted paths when possible.

---

## **3.2 `__rn_splitTopLevelCSV()` and friends are “cheap parsing” (but still linear)**

Many directives split args like `@section(name, inline)` or `@yield(name, default)` using a top-level comma finder that tracks bracket depth and quote states. ✅ Confirmed: top-level comma scanning and splitting

This is much faster than a full JS parser, but:

* Very large argument payloads still cost **O(L)** each time you split.
* Complex nested expressions can cause more scanning (still linear).

---

## **3.3 `parseProps(attrs)` is linear and runs on every component tag**

Component nodes call `parseProps(node.attrs)` and it regex-scans the attribute string. ✅ Confirmed

Dynamic props (`:foo="expr"`) call `transform(expr)` too, so the total cost becomes:

**O(attrs length + sum(dynamic expr lengths))**.

---

# **4. Render-Time Hot Paths (Where Runtime Time Goes)**

## **4.1 Rendering is always `async`**

The compiler emits:

* `export function render(ctx) { return async () => { ... } }` ✅ Confirmed

Even if your template has no includes/components, the render closure is still async (so you always pay the Promise boundary).

**Optimization takeaway:** in application code, treat render as:

```js
const html = await render(ctx)();
```

…and avoid wrapping it in unnecessary extra `await` layers.

---

## **4.2 HTML building is incremental string concatenation**

All output directives add to a buffer via `+=`:

* text nodes: `` html += `...` `` ✅ Confirmed
* escaped interpolation: `html += __escape(val)` ✅ Confirmed
* raw interpolation: `html += (val ?? '')` ✅ Confirmed

> Note
> JS engines usually optimize incremental concatenation well, but **very large pages** still scale with total HTML size.

---

## **4.3 Loops depend on `ctx.__env.toEntries()`**

`@foreach` emits:

* `const entries = ctx.__env.toEntries(collectionExpr);`
* `for (const [k, v] of entries) { ... }` ✅ Confirmed

And `@forelse` emits the same, plus a boolean “has any” flag. ✅ Confirmed

**Optimization takeaway:** make `toEntries()` return an efficient iterable for your data type.

---

## **4.4 Includes/components are awaited (your env implementation dominates)**

* `@include`: `html += await ctx.__env.include(..., ctx)` ✅ Confirmed
* `<Component>` nodes: `html += await ctx.__env.renderComponent(...)` ✅ Confirmed

This means render performance is often dominated by:

* template lookup
* cache hits/misses
* IO (if you do any)
* component runtime

**Optimization takeaway:** your “fastest compiler” can still render slowly if `include()` or `renderComponent()` are slow.

---

# **5. Practical Optimizations (Template Authoring Patterns)**

## **5.1 Prefer “simple dotted paths” in interpolations and conditions**

This triggers the optional-chaining fast path in `transform()`. ✅ Confirmed behavior

### ✅ Prefer

```blade
{{ user.profile.name }}
@if(user.isAdmin)
  ...
@endif
```

### 🚫 Avoid when you can

```blade
{{ user && user.profile && user.profile.name }}
@if(user && user.isAdmin)
  ...
@endif
```

The “avoid” version is still valid, but it forces the more general rewrite path.

---

## **5.2 In loops, keep loop-variable usage “local” (don’t bounce through ctx)**

The compiler explicitly registers `$key`/`$value` (and their bare versions) as locals for `@foreach` / `@forelse`. ✅ Confirmed: locals are pushed to scope, and later `transform()` respects locals

### ✅ Best practice

```blade
@foreach(items as $item)
  <li>{{ $item.name }}</li>
@endforeach
```

This compiles to local access (`item?.name`) rather than `ctx.item?.name`.

---

## **5.3 Use `@macro` for repeated blocks (reduces repeated emitted code in templates)**

`@macro` compiles a single async function and registers its name as a local so calls aren’t rewritten to `ctx.*`. ✅ Confirmed

### Example

```blade
@macro('badge', $text)
  <span class="badge">{{ $text }}</span>
@endmacro

@call(badge('New'))
@call(badge('Hot'))
@call(badge('Sale'))
```

You pay the block compilation once, and call it many times.

---

## **5.4 Be mindful with `@class` / `@style` in very large lists**

These emit runtime loops over `Object.entries(...)`. ✅ Confirmed for `@style` (and `@class` is analogous)

In a `@foreach` of 5,000 items, a heavy `@class([...])` per item can dominate runtime.

### Optimization pattern

* Move stable class logic to static markup when possible.
* Keep conditional class objects small.

---

## **5.5 Avoid `@jsondd` (pretty debugging output) in production paths**

`@jsondd` always emits a `<pre>` wrapper and JSON output. ✅ Confirmed

Use it intentionally, and remove it from hot UI paths.

---

# **6. Practical Optimizations (Implementing `ctx.__env` Efficiently)**

This module is designed so “heavy stuff” is delegated to `ctx.__env`:

* `escape` (optional)
* `include*`
* `renderComponent`
* `toEntries`
* `isEmpty`
* stack helpers (`push`, `prepend`, `stack`)
* etc. ✅ Confirmed by the codegen calls in directive compilers

## **6.1 Make `toEntries()` allocation-light**

If you return a fresh `Array` of entries every time, you allocate a lot under heavy loops.

Prefer returning:

* the array’s built-in iterator (`arr.entries()`)
* a cached entries array (when safe)
* or a generator for objects (if you can do it cheaply)

---

## **6.2 Cache `include()` and component lookups**

Even if each include render must run, the lookup of *which template function to call* should be cacheable.

> Tip
> If you can memoize “template name → compiled render fn”, includes become far cheaper.

---

## **6.3 Provide `ctx.__env.escape` for faster escapes (optional)**

If `ctx.__env.escape` exists, compiled code uses it; otherwise it falls back to a default replacement function. ✅ Confirmed

If you’re rendering lots of interpolations, a tuned escape can help.

---

# **7. Memory Characteristics & “Avoid This” List**

## **7.1 Compile-time memory**

* The compiler stores output lines in `this.code` (array), then `join('\n')`. ✅ Confirmed
* Variable names are created by incrementing a counter (`varCount`). ✅ Confirmed

This is generally linear in output size.

## **7.2 Render-time memory**

* Render builds one big string.
* Some directives allocate temporary strings (sections buffers, slot buffers, push/prepend buffers). ✅ Confirmed: `@push`/`@prepend` render nested content into a temporary `html` string inside an async IIFE
* Components build slot/default HTML buffers via async IIFEs. ✅ Confirmed

## **7.3 Avoid-this checklist**

* 🚫 Extremely large inline strings inside `@docscode` (it escapes and embeds raw blocks) ✅ Confirmed: `compileDocsCode` builds a template literal from child text
* 🚫 Massive `@props([...])` declarations with very complex expressions (linear parsing + many transforms) ✅ Confirmed: `__rn_parsePropsPairs` + per-pair transform
* 🚫 Deeply nested loops with heavy expressions (scope checks + repeated transforms)

---

# **8. Benchmarking Recipes (Copy/Paste Friendly)**

## **8.1 Measure compile time + render time (browser, ES modules)**

```js
import { Compiler } from "./Compiler.js";

// Minimal AST: "Hello {{ user.name }}"
const ast = {
  children: [
    { type: "TEXT", value: "Hello " },
    { type: "INTERPOLATION", value: "user.name" },
  ],
};

const compiler = new Compiler(ast);

const t0 = performance.now();
const code = compiler.compile();
const t1 = performance.now();

// Load the generated module from a Blob URL
const url = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
const { render } = await import(url);
URL.revokeObjectURL(url);

const ctx = { user: { name: "Ada" } };

const t2 = performance.now();
const html = await render(ctx)(); // IMPORTANT: render(ctx) returns an async function
const t3 = performance.now();

console.log(html); // "Hello Ada"
console.log({
  compileMs: (t1 - t0).toFixed(3),
  loadMs: (t2 - t1).toFixed(3),
  renderMs: (t3 - t2).toFixed(3),
});
```

✅ Confirmed details used here:

* `compile()` returns an ES module string with `export function render(ctx)` ✅ Confirmed
* `render(ctx)` returns an `async` closure ✅ Confirmed
* simple dotted path `user.name` compiles safely ✅ Confirmed

---

## **8.2 Benchmark loop rendering (with a minimal `__env.toEntries`)**

If your template uses `@foreach`, you must supply `ctx.__env.toEntries`.

```js
import { Compiler } from "./Compiler.js";

// AST equivalent to:
// @foreach(items as $item)
//   {{ $item.name }}
// @endforeach
const ast = {
  children: [
    {
      type: "DIRECTIVE",
      name: "foreach",
      args: "items as $item",
      children: [
        { type: "INTERPOLATION", value: "$item.name" },
        { type: "TEXT", value: "\n" },
      ],
    },
  ],
};

const code = new Compiler(ast).compile();
const url = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
const { render } = await import(url);
URL.revokeObjectURL(url);

const ctx = {
  items: Array.from({ length: 10000 }, (_, i) => ({ name: `Item ${i}` })),
  __env: {
    toEntries(coll) {
      // For arrays: iterator of [index, value]
      if (Array.isArray(coll)) return coll.entries();
      // For objects: array of [key, value]
      return Object.entries(coll ?? {});
    },
  },
};

const t0 = performance.now();
const out = await render(ctx)();
const t1 = performance.now();

console.log(out.slice(0, 60) + "...");
console.log("renderMs:", (t1 - t0).toFixed(2));
```

✅ Confirmed: `@foreach` loop is emitted using `ctx.__env.toEntries(...)` + `for (const [k,v] of entries)`

---

# **9. Summary**

* Compile-time is largely linear in:

  * number of AST nodes (`processNodes`)
  * expression string lengths (`transform`)
  * directive arg lengths (`__rn_splitTopLevelCSV`, `__rn_parsePropsPairs`)
    ✅ Confirmed by implementation style

* Render-time performance is dominated by:

  * output size (`html += ...`)
  * loop sizes (`@foreach`, `@forelse`)
  * env implementations (`include`, `renderComponent`, `toEntries`, `escape`)
    ✅ Confirmed by generated patterns

* The easiest “free win” is authoring expressions as **simple dotted paths** so `transform()` takes the optional-chaining fast path. ✅ Confirmed

---

Reply: **“Begin Chapter 9”** to continue.

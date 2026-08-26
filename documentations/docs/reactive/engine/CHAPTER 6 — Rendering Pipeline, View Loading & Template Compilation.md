# **RawNode Reactive — Engine.js Documentation**

## **CHAPTER 6 — Rendering Pipeline, View Loading & Template Compilation**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter explains the **full execution pipeline** behind `resources/assets/js/reactive/core/Engine.js`.

By the time `VanillaBlade` returns a mounted container, hydrates existing SSR markup, or produces a string, several distinct stages may already have run:

1. template source may be **lexed**
2. tokens may be **parsed**
3. AST may be **compiled** into a JS module
4. a named view may be **resolved** through AOT or JIT loading
5. the resulting view may be **normalized and executed**
6. the output may then be **mounted**, **hydrated**, or **returned as a string**

This is the chapter that turns the engine from “a class with several methods” into a predictable mental model. Once you understand this flow, the behavior of `render()`, `hydrate()`, `hydrateDom()`, `renderToString()`, includes, layouts, and inline components becomes much easier to reason about.

---

# **2. The Pipeline at a Glance**

There are **three major input routes** into the engine, and they do **not** all follow the same compilation path.

| Input kind                 | Entry point                                                      | Compiler path                                                                      | Cache           | Final executable shape |
| -------------------------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------- | --------------- | ---------------------- |
| Raw template source string | `engine.compile(template)`                                       | `Lexer → Parser → Compiler` inside `Engine.js`                                     | `templateCache` | JS module code string  |
| Named view                 | `loadView(name)` via `render()`, `hydrate()`, `renderToString()` | AOT import first, otherwise JIT `Lexer → Parser → Compiler` inside `ViewLoader.js` | `viewCache`     | callable view function |
| Direct view function       | `render(viewFn, data)`                                           | none                                                                               | none            | callable view function |

That split is visible directly in the code:

* `Engine.compile()` runs `new Lexer(...).tokenize()`, `new Parser(...).parse()`, and `new Compiler(ast, { libPath, directives })`, then caches and returns JS code.
* `render()` accepts either a direct function or a string view name; when it receives a string it calls `loadView(template)`.
* `loadView()` normalizes the view name, checks `viewCache`, tries AOT `.js` / `.mjs` modules first, then falls back to browser-side fetch + compile + `new Function(...)` JIT conversion.

```text
Raw template string
   │
   ├─ engine.compile()
   │    └─ Lexer → Parser → Compiler → JS code
   │
   └─ engine.importCode()
        └─ imported module → render(ctx)

Named view
   │
   └─ loadView(name)
        ├─ normalizeViewName()
        ├─ AOT import (.js / .mjs)
        └─ or JIT fetch → Lexer → Parser → Compiler → new Function → render(ctx)

Direct view function
   │
   └─ render(viewFn, data)
        └─ _executeView(viewFn, ctx)

All executable views
   │
   └─ _executeView()
        ├─ sync return
        ├─ Promise return
        └─ compiler-style thunk return
```

> **Important**
>
> The most common misconception is thinking that `render("...")` compiles raw source strings. It does not. A string passed to `render()` is treated as a **view name** and sent to `loadView()`. Raw source compilation belongs to `compile()`.

---

# **3. Stage 1 — Lexing (Template Source → Tokens)**

The lexer is the engine’s first structural step when raw source is being compiled. `Lexer.tokenize()` scans the input and emits tokens for escaped text, normal interpolations, raw interpolations, component tags, directives, and plain text segments.

## **3.1 Token categories recognized by the lexer**

| Syntax                              | Token behavior               |
| ----------------------------------- | ---------------------------- |
| `@@`                                | treated as literal `@` text  |
| `@{{`                               | treated as literal `{{` text |
| `{!! expr !!}`                      | `RAW_INTERPOLATION`          |
| `{{ expr }}`                        | `INTERPOLATION`              |
| `<x-foo>` / `<x:foo>`               | `COMPONENT_OPEN`             |
| `</x-foo>` / `</x:foo>`             | `COMPONENT_CLOSE`            |
| `@if(...)`, `@component(...)`, etc. | `DIRECTIVE`                  |
| everything else                     | `TEXT`                       |

That behavior is explicit in `tokenize()`, which checks each of those forms in order before falling back to `_readText()`.

## **3.2 Blade-like escapes**

The lexer includes Blade-style convenience escapes:

```blade
@@if
@{{ user.name }}
```

These do **not** become directives or interpolations. They are emitted as text. That is why you can safely show Blade syntax literally inside documentation or code examples without forcing the compiler to interpret it.

## **3.3 Raw blocks that stop inner lexing**

Some directives deliberately switch the lexer into a raw-text mode until an end directive is found:

* `@verbatim ... @endverbatim`
* `@docscode ... @enddocscode`
* block `@php ... @endphp` when `@php` has no inline args

This matters because it means inner `{{ ... }}`, `@if`, or `<x-...>` sequences are **not tokenized normally** inside those blocks.

## **3.4 Special backend sugar for `@island(...).fallback(...)`**

The lexer also contains a special helper for:

```blade
@island(...).fallback(...)
```

When it sees that suffix chain, it injects synthetic `islandfallback` and `endisland` directives so the parser/compiler can treat the fallback as a real block structure later.

## **3.5 Component-tag lexing**

Component tags are not parsed as ordinary HTML. The lexer has dedicated readers for:

* `<x-foo>`
* `<x:foo>`
* `</x-foo>`
* `</x:foo>`

It captures:

* component name
* raw attribute string
* whether the opening tag is self-closing

That dedicated tokenization step is the foundation for the component-lowering phase that appears later in the compiler.

### **Example**

```blade
<x-alert kind="success" :count="items.length">
    <x-slot name="title">Saved</x-slot>
    Profile updated
</x-alert>
```

At the lexer level, this becomes a component-open token for `alert`, nested component-open / component-close tokens for `slot`, plus text/interpolation/directive tokens inside the children. The compiler does not discover components by parsing generic HTML strings later; it receives component nodes because the lexer created specialized component tokens first.

> **Note**
>
> If the lexer cannot find a closing `}}` or `!!}`, it treats the remainder as plain text rather than throwing immediately. That is a fault-tolerant behavior, not a hard syntax-error path in the lexer itself.

---

# **4. Stage 2 — Parsing (Tokens → AST)**

The parser turns lexer output into a tree. Its root node is always:

```js
{ type: "ROOT", children: [...] }
```

From there, it walks tokens and emits a small, predictable AST vocabulary: `TEXT`, `INTERPOLATION`, `RAW_INTERPOLATION`, `COMPONENT`, and `DIRECTIVE`.

## **4.1 Core AST node types**

| Node type           | Meaning                                              |
| ------------------- | ---------------------------------------------------- |
| `ROOT`              | top-level document root                              |
| `TEXT`              | literal text segment                                 |
| `INTERPOLATION`     | escaped `{{ ... }}` expression                       |
| `RAW_INTERPOLATION` | unescaped `{!! ... !!}` expression                   |
| `COMPONENT`         | `<x-...>` style component node with attrs + children |
| `DIRECTIVE`         | `@if`, `@section`, `@foreach`, etc.                  |

That is the actual node universe the compiler consumes in the current pipeline.

## **4.2 Block directives are defined by explicit closer maps**

The parser uses a `BLOCK_CLOSERS` table to decide which directives own nested children. This includes control-flow blocks and Blade-ish structural blocks such as:

* `if`, `unless`, `foreach`, `forelse`, `for`, `while`, `isset`, `empty`, `switch`
* `section`, `push`, `prepend`, `once`, `macro`
* `component`, `slot`
* `hasslot`, `slotexists`, `unlessslot`, `hasanyslot`
* `hasSection`
* `island`, `verbatim`, `docscode`, `php`

That means the compiler does not guess block structure heuristically. It receives already-grouped node trees.

## **4.3 Component nodes are tree-structured, not string-based**

When the parser encounters a `COMPONENT_OPEN` token, it builds a node like:

```js
{
  type: "COMPONENT",
  name,
  attrs,
  children: []
}
```

If the tag is self-closing, the node has no children. Otherwise the parser keeps walking until it finds the matching `COMPONENT_CLOSE` with the same name. This is why nested component tags work predictably in the compiler stage later on.

## **4.4 `@forelse` is a special parse form**

`@forelse` is not just another block with one child list. It produces:

* `children`
* `emptyChildren`

The parser switches from `children` to `emptyChildren` when it reaches a bare `@empty`, then closes the structure on `@endforelse`. That special structure is created in `_parseForelse(...)`, not patched in later by the compiler.

### **AST sketch**

A small template like this:

```blade
@if(user)
  <x-badge>{{ user.name }}</x-badge>
@endif
```

parses conceptually into:

```js
ROOT
└── DIRECTIVE(name="if")
    └── COMPONENT(name="badge")
        └── INTERPOLATION("user.name")
```

This is why later compiler logic can simply dispatch by `node.type` and `node.name` instead of re-parsing strings. The parser has already resolved the structure for it.

> **Tip**
>
> The parser is intentionally conservative. Unknown structures do not produce a large, framework-specific AST taxonomy. That keeps the compiler easier to reason about and makes the Engine pipeline more inspectable.

---

# **5. Stage 3 — Compilation (AST → Executable Module Code)**

The compiler turns that AST into JavaScript source code for a render module.

## **5.1 Constructor options that affect compilation**

`Compiler` accepts an options object with at least two engine-relevant knobs:

* `libPath`
* `directives`

If omitted, `libPath` defaults to `"/libs"` and `directives` defaults to a new empty `Map()`. `Engine.compile()` forwards both of these from the engine (`this.config.libPath` and `VanillaBlade._directives`).

## **5.2 The compiler’s output shape**

The compiler emits a module that looks like this at the top level:

```js
export function render(ctx) {
  return async () => {
    let html = '';
    const __escape = ...;
    const sections = {};
    let layout = null;

    // generated output logic

    if (layout) return { layout, sections };
    return html;
  };
}
```

That structure is not incidental. It is the reason `_executeView()` exists in `Engine.js`: the engine must normalize the compiler’s “function returning async function” output shape so compiled views behave like normal executable views at runtime.

## **5.3 How text and interpolation compile**

The compiler treats source forms differently:

| Source form    | Compiler behavior                                                  |
| -------------- | ------------------------------------------------------------------ |
| text           | appended as escaped template literal text                          |
| `{{ expr }}`   | transformed, unwrapped if callable, then passed through `__escape` |
| `{!! expr !!}` | transformed, unwrapped if callable, then appended raw              |

That distinction is visible in `compileText()`, `compileInterpolation()`, and `compileRawInterpolation()`.

### **Practical meaning**

```blade
<p>{{ user.name }}</p>
<p>{!! user.bioHtml !!}</p>
```

becomes:

* escaped output for `user.name`
* unescaped output for `user.bioHtml`

That is one of the most important safety boundaries in the whole view pipeline.

## **5.4 Section/layout compilation**

The compiler tracks two internal outputs during render generation:

* `sections`
* `layout`

`@section` writes into `sections[name]`.
`@yield` resolves between parent and child sections, including `@parent` token replacement.
`@extends(...)` simply sets `layout = ...`.

That means layouts are not rendered by the compiler itself. The compiler only returns **metadata** describing the chosen layout and accumulated section content. `Engine.render()` later detects that metadata and loads the actual layout view for execution.

## **5.5 Component-tag lowering**

When the compiler sees a parsed component node, it does not try to render component markup inline. Instead it lowers the component into a runtime call:

```js
buffer += await ctx.__env.renderComponent(name, props, slots, defaultSlot, ctx);
```

To get there, it:

1. parses the component’s raw attrs into a props object,
2. extracts nested `<slot>` children into named slot entries,
3. renders all non-slot children into a default slot buffer,
4. emits the `ctx.__env.renderComponent(...)` call.

This is the exact bridge between compile-time component syntax and runtime component execution.

## **5.6 Attribute parsing rules for component tags**

The compiler’s `parseProps(attrs)` is more permissive than a minimal HTML-only parser. It accepts keys such as:

* `data-*`
* `aria-*`
* `wire:model.live`
* `@click`
* `x-on:click`

It also distinguishes between:

* static props like `title="Saved"`
* dynamic props like `:count="items.length"`

Static values become string literals in the generated props object. Dynamic values are transformed as expressions and unwrapped if they are callable.

## **5.7 Expression transformation is doing real work**

`Compiler.transform()` is one of the most important hidden pieces in the entire pipeline.

It does at least four things that matter for runtime behavior:

1. rewrites Blade-style `->` into `.`
2. rewrites simple dotted paths with **optional chaining** for safer CSR/JIT behavior
3. preserves locally-scoped identifiers when they belong to loop variables or component locals
4. prefixes other identifiers through `ctx` access rules

### **Example mental model**

```blade
{{ user->profile->name }}
```

is normalized before runtime so missing nested data does not immediately explode in the common simple-path case. That is a deliberate isomorphic convenience in the compiler, not a browser runtime accident.

## **5.8 Custom directives are compile-time source emitters**

When you register a custom directive through `VanillaBlade.directive(name, callback)`, the compiler eventually calls that callback in `compileCustom(node, buffer)`. The callback receives the **transformed argument expression** and must return a **JavaScript source string**, which the compiler then appends into the generated output logic.

That means custom directives are part of the compilation pipeline, not part of runtime string post-processing.

> **Important**
>
> `Engine.compile()` forwards the engine’s current custom directive registry into `Compiler`. That is true for raw template compilation and for inline component templates that route through `self.compile(html)`.

---

# **6. Stage 4 — Named View Loading (`loadView`)**

Once you move from raw source strings to named views, the pipeline changes. Compilation may still happen—but now it is controlled by `ViewLoader.js`.

## **6.1 View-name normalization**

Before any loading happens, `normalizeViewName(input)` canonicalizes the provided name by:

* trimming whitespace
* decoding encoded segments like `%2F`
* converting backslashes to `/`
* stripping common template extensions
* converting dot notation to nested directories
* collapsing repeated slashes
* resolving `.` and `..` segments safely
* rejecting names that do not match a conservative allowed-character regex

### **Examples**

| Input                       | Canonical output            |
| --------------------------- | --------------------------- |
| `pages.home`                | `pages/home`                |
| `layouts.app`               | `layouts/app`               |
| `chat%2Fuser`               | `chat/user`                 |
| `components.chat.user-chat` | `components/chat/user-chat` |

This normalization is a real safety feature, not just naming convenience.

## **6.2 View cache**

After normalization, `loadView(name)` checks an internal `viewCache`. If the canonical name already exists, it returns the cached callable view immediately.

This cache is completely separate from `Engine.templateCache`, which is keyed by raw source strings rather than canonical view names.

## **6.3 AOT first, then JIT**

`loadView()` prefers AOT view modules when possible:

* AOT is enabled unless `globalThis.__RAWNODE_VIEW_AOT__ === false`
* the base directory comes from `globalThis.__RAWNODE_VIEW_BASE__`
* versioning comes from `__RAWNODE_BUILD_ID__` or `$raw.build.id`
* candidate module URLs are:

  * `${viewBase}/${canonicalName}.js`
  * `${viewBase}/${canonicalName}.mjs`

If a candidate imports successfully and exports a function under `render` or `default`, that function is cached and returned.

## **6.4 JIT fallback path**

If AOT loading is disabled, unavailable, or fails, `loadView()` falls back to browser-side JIT:

1. fetch one of:

   * `.rnv`
   * `.blade.rnv`
   * `.blade.php`
   * `.html`
2. tokenize with `Lexer`
3. parse with `Parser`
4. compile with `Compiler`
5. rewrite `export function render` to `function render`
6. wrap the generated code in `new Function(...)`
7. return the resulting callable render function

This is the engine’s dev-friendly in-browser compilation path for named views.

## **6.5 A critical pipeline divergence**

> **✅ Confirmed from the current source**

Named-view JIT compilation inside `ViewLoader.js` uses:

```js
const compiler = new Compiler(ast);
```

with **no forwarded `libPath`** and **no forwarded custom directive map**.

That is a meaningful divergence from `Engine.compile()`, which uses:

```js
new Compiler(ast, {
  libPath: this.config.libPath,
  directives: VanillaBlade._directives
});
```

and therefore **does** forward both options.

### **What this means in practice**

| Path                                                    | Gets `config.libPath`? | Gets `VanillaBlade._directives`? |
| ------------------------------------------------------- | ---------------------- | -------------------------------- |
| `engine.compile(rawTemplate)`                           | Yes                    | Yes                              |
| inline components compiled through `self.compile(html)` | Yes                    | Yes                              |
| named-view JIT via `loadView()`                         | No                     | No                               |

This is one of the most important implementation nuances in the whole module.

### **Practical consequence**

If you rely on runtime-registered custom directives or a custom `libPath`, those settings definitely affect:

* `engine.compile(...)`
* inline component templates in `config.components`

But they do **not** flow into the current `ViewLoader` JIT path for named views. AOT behavior depends on however those views were compiled ahead of time, which is outside `Engine.js` itself.

> **Warning**
>
> This is why a template that works through `engine.compile()` can behave differently from a named JIT-loaded view in development if it depends on engine-time custom directives or a non-default compiler library path.

---

# **7. Stage 5 — Execution Normalization (`_executeView`)**

Once the engine has a callable view function, it still has one more problem to solve: not all view functions return values in the same shape.

`_executeView(viewFn, ctx)` fixes that by handling three cases:

1. direct synchronous return
2. `Promise` return
3. compiler-style thunk return (`function` returned by the first function call)

## **7.1 Why the thunk case exists**

The compiler emits:

```js
export function render(ctx) {
  return async () => { ... };
}
```

So the engine must:

1. call `viewFn(ctx)`
2. await it if needed
3. then, if the result is itself a function, call that too and await again

Without `_executeView()`, compiler-generated render functions and hand-written view functions would require different runtime handling everywhere else in the engine.

## **7.2 Example**

```js
const directView = (ctx) => `<h1>${ctx.title}</h1>`;

const compiledLikeView = (ctx) => {
  return async () => `<h1>${ctx.title}</h1>`;
};
```

Both can be normalized by the same `_executeView()` contract because the engine explicitly handles both shapes.

---

# **8. Stage 6 — Delivery (DOM Mount, Hydration, or String Output)**

After execution, the engine chooses a delivery path.

## **8.1 `render()` → mounted DOM wrapper**

`render()` is the full DOM creation path:

1. resolve the executable view
2. inject `$store`
3. create `viewProxy`
4. install `__env`
5. execute the view
6. if the result is `{ layout, sections }`, load and execute the layout view
7. create a `DynamicView` component
8. mount it into a fresh `<div>`
9. set `data-rnr-mounted="true"`
10. return the wrapper container

A particularly important detail is the `DynamicView` component template:

```js
template: async () => {
  const html = await resolveHtml();
  const tpl = document.createElement("template");
  tpl.innerHTML = html;
  return tpl.content;
}
```

So `render()` does not hand raw HTML strings directly to the page. It routes them through the component bridge and mounts a fragment-based template result into a wrapper container.

## **8.2 `hydrate()` → activate existing SSR DOM**

`hydrate()` is the “named view + existing DOM” path. It:

1. loads the named view
2. injects `$store`
3. creates `viewProxy`
4. installs `__env`
5. calls the Live DOM adapter when present
6. otherwise falls back to importing and running `compileAll()`

### **Important current-source nuance**

The method loads:

```js
const viewFn = await loadView(template);
```

but the current method body does **not** later execute that `viewFn`. Hydration here is driven by the proxy context plus the Live DOM adapter or directive fallback, not by re-rendering HTML in this method body.

## **8.3 `hydrateDom()` → activate existing DOM without loading a view**

`hydrateDom()` skips `loadView()` entirely. It:

1. injects `$store`
2. creates `viewProxy`
3. installs `__env`
4. hydrates through the Live DOM adapter or `compileAll()`
5. marks the container
6. returns the proxy

This is the cleanest path when server-rendered HTML already exists and you only need client-side binding/activation.

## **8.4 `hydrateOLD()` → legacy reactive morph loop**

`hydrateOLD()` is the older pipeline:

1. load the named view
2. create proxy + `__env`
3. create an `effect(async () => ...)`
4. re-run the view on changes
5. morph the DOM with `window.rawnodelivedom`
6. re-run `compileAll()` after each pass

This is clearly the legacy morphing path, not the preferred modern hydration strategy.

## **8.5 `renderToString()` → string output**

`renderToString()` loads a named view, injects `$store`, creates the proxy, installs `__env`, executes the view, and returns the result. But if the result is a layout metadata object, it does **not** load the layout the way `render()` does. Instead it returns:

```js
"\n" + (result.sections["content"] || "")
```

That difference is explicit in the method body.

### **Delivery comparison**

| Method             | Loads named view?     | Executes view?                        | Mounts DOM?         | Uses existing DOM? | Layout resolution             |
| ------------------ | --------------------- | ------------------------------------- | ------------------- | ------------------ | ----------------------------- |
| `render()`         | if template is string | Yes                                   | Yes                 | No                 | Yes                           |
| `hydrate()`        | Yes                   | not in current method body after load | No                  | Yes                | No                            |
| `hydrateDom()`     | No                    | No                                    | No                  | Yes                | No                            |
| `hydrateOLD()`     | Yes                   | Yes, reactively                       | morphs existing DOM | Yes                | inherited from re-render path |
| `renderToString()` | Yes                   | Yes                                   | No                  | No                 | content section only          |

---

# **9. Nested Rendering During the Pipeline**

The engine’s pipeline is not limited to root views. Includes, loops, components, and nested slots all re-enter the same execution machinery.

## **9.1 Includes**

Helpers like:

* `include`
* `includeIf`
* `includeWhen`
* `includeUnless`
* `includeFirst`
* `each`

all live inside `data.__env`, and all eventually call `loadView(...)` plus `_executeView(...)` on child contexts built from merged parent data, locals, and shared `__env` / store access.

That means nested partials do **not** bypass the engine runtime. They use the same view loader, the same proxy rules, and the same helper environment.

## **9.2 Directive-based components**

Directive-based component blocks are not magic either. `_setupEnv()` maintains a `componentStack` and exposes:

* `startComponent(...)`
* `startSlot(...)`
* `endSlot(buffer)`
* `endComponent(buffer)`

These helpers capture buffered HTML, assemble named/default slots, and eventually call `data.__env.renderComponent(...)`.

## **9.3 Runtime component rendering**

`renderComponent(...)` then takes over:

1. normalize the component name
2. check inline templates in `config.components`
3. if inline, scope styles, compile via `self.compile(html)`, import the code, and use that render function
4. otherwise try file-backed component views through `loadView()`
5. build attribute and slot bags
6. expose named slots and `hasTitle`-style flags
7. proxy the component context
8. execute the component view via `_executeView()`

This is why components feel native inside the engine: they reuse the same compile/load/execute pipeline instead of inventing an unrelated runtime.

> **See Chapter 7**
>
> Chapter 7 focuses entirely on the component layer: attributes, safe HTML, slot bags, named slot exposure, inline component templates, and the exact runtime shape seen by component views.

---

# **10. Practical Examples**

# **10.1 Raw template source → compile → import → render**

```js
import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

const engine = new VanillaBlade();

const source = `
  <section>
    <h1>Hello {{ user.name }}</h1>
    <p>{!! user.bioHtml !!}</p>
  </section>
`;

const jsCode = await engine.compile(source);
const mod = await engine.importCode(jsCode);

const mounted = await engine.render(mod.render, {
  user: {
    name: "Ada",
    bioHtml: "<strong>Engineer</strong>"
  }
});

document.body.appendChild(mounted);
```

This path uses:

* `Lexer`
* `Parser`
* `Compiler`
* `templateCache`
* `importCode()`
* `_executeView()`
* `render()` DOM delivery

---

# **10.2 Named view → `loadView()` → AOT or JIT**

```html
<script>
  window.__RAWNODE_VIEW_BASE__ = "/build/abc123/views";
  window.__RAWNODE_BUILD_ID__ = "abc123";
</script>

<script type="module">
  import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

  const engine = new VanillaBlade();

  const mounted = await engine.render("pages.home", {
    user: { name: "Ada" }
  });

  document.getElementById("app").appendChild(mounted);
</script>
```

With those globals present, `loadView("pages.home")` first tries:

* `/build/abc123/views/pages/home.js?v=abc123`
* `/build/abc123/views/pages/home.mjs?v=abc123`

If those imports fail, it falls back to fetching source from `/resources/views/pages/home.*` and compiling it in-browser.

---

# **10.3 Custom directive that works through `engine.compile()`**

```js
import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

VanillaBlade.directive("upper", (expr) => `String(${expr} ?? "").toUpperCase()`);

const engine = new VanillaBlade();

const jsCode = await engine.compile(`
  <p>@upper(name)</p>
`);

const mod = await engine.importCode(jsCode);
const mounted = await engine.render(mod.render, {
  name: "Ada Lovelace"
});

document.body.appendChild(mounted);
```

This works because `engine.compile()` forwards `VanillaBlade._directives` into `Compiler`.

> **Warning**
>
> In the current source, the same directive is **not automatically forwarded into the named-view JIT path** inside `ViewLoader.js`, because `loadView()` constructs `new Compiler(ast)` without the engine’s directive map.

---

# **10.4 Existing SSR DOM → activation only**

```html
<div id="app">
  <button r-on:click="save">Save</button>
</div>

<script type="module">
  import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

  const engine = new VanillaBlade();

  await engine.hydrateDom(document.getElementById("app"), {
    save() {
      console.log("saved");
    }
  });
</script>
```

This path skips `loadView()` entirely and uses the Live DOM adapter or `compileAll()` fallback to bind the existing DOM subtree to the proxy-backed context.

---

# **11. Edge Cases & Gotchas**

## **11.1 `render("...")` is not raw compilation**

A string passed to `render()` is a view key, not template source. Use `compile()` first when the source exists as a literal string in JavaScript.

## **11.2 Named JIT views do not inherit engine compile options**

This is the biggest pipeline gotcha in the current code:

* `engine.compile()` forwards `libPath` and custom directives
* `loadView()` JIT does not

## **11.3 `hydrate()` loads a view but does not execute it later in the method**

That is real current-source behavior, not speculation. The method loads `viewFn`, prepares context/helpers, then hydrates existing DOM through the adapter or fallback without calling `_executeView(viewFn, ...)` in that method body afterward.

## **11.4 `renderToString()` is layout-reduced, not layout-complete**

If a view returns `{ layout, sections }`, `renderToString()` returns the `content` section only. `render()` is the method that loads and executes the layout view for full DOM output.

## **11.5 Unterminated interpolation becomes text**

If the lexer cannot find the closing `}}` or `!!}`, it treats the rest of the input as text instead of hard-failing immediately.

## **11.6 Reusing the same `data` object can preserve helper state**

`_setupEnv()` returns early if `data.__env` already exists, which means the helper bag—and its closure-backed runtime state—can persist across reuse of the same data object. That matters for stacks, `@once`, and component-stack behavior if you intentionally recycle the exact same object between distinct render sessions.

---

# **12. Performance Notes**

## **12.1 Direct function views are the cheapest path**

A direct function passed to `render()` skips:

* lexing
* parsing
* compilation
* named-view normalization
* AOT/JIT view lookup

That makes it the lowest-overhead path for simple inline rendering experiments or runtime-generated view functions.

## **12.2 There are two separate caches**

* `templateCache` caches compiled JS by raw template string
* `viewCache` caches resolved named views by canonical view name

This is a strong design choice because raw-source compilation and named-view resolution are separate workloads.

## **12.3 AOT avoids the full browser-side JIT path**

When AOT succeeds, the engine avoids:

* template fetch
* Lexer/Parser/Compiler work in the browser
* `new Function(...)` evaluation

That is the most efficient named-view pipeline the current module supports.

## **12.4 Modern hydration avoids replacing HTML first**

`hydrate()` and `hydrateDom()` are activation paths. They prefer the Live DOM adapter and only fall back to directive compilation. They are not full “render to string then replace DOM” flows in the current implementation.

---

# **13. Security & Safety Notes**

## **13.1 View-name normalization is a real hardening step**

`normalizeViewName()` strips dangerous extension noise, resolves `.` / `..`, normalizes slashes, and rejects invalid characters using a conservative allow-list. That reduces path-traversal and malformed-view risks before any fetch or import happens.

## **13.2 JIT compilation should only run on trusted application templates**

The JIT path ultimately wraps compiled code with:

```js
new Function(`${jsCode}; return render;`)
```

That is acceptable for trusted framework templates in your own app pipeline, but it means fetched view source is treated as executable template code, not as untrusted user content.

## **13.3 Raw interpolation is intentionally unsafe**

`compileRawInterpolation()` appends the transformed value without `__escape`. Use `{!! ... !!}` only when the HTML is already trusted or explicitly sanitized upstream.

## **13.4 Escaped interpolation stays escaped by default**

Standard `{{ ... }}` goes through `__escape`, which prefers `ctx.__env.escape` when available. In `Engine.js`, that escape helper knows how to treat safe HTML wrappers and attribute bags specially instead of blindly double-escaping them.

---

# **14. Summary**

The rendering pipeline of `Engine.js` is not one monolithic action. It is a layered system:

* **Lexer** turns source text into meaningful tokens
* **Parser** turns tokens into a compact AST
* **Compiler** turns AST into an executable render module with section/layout metadata support
* **ViewLoader** normalizes and resolves named views through AOT or JIT strategies
* **`_executeView()`** normalizes sync, async, and thunk-style view execution
* **`render()` / `hydrate()` / `hydrateDom()` / `renderToString()`** deliver the result into DOM activation, mounted output, legacy morphing, or string form

The single most important rule from this chapter is:

> **Raw template compilation and named-view loading are related, but they are not the same pipeline.**

That distinction explains nearly every advanced behavior in the engine—especially caching, directives, `libPath`, AOT/JIT resolution, hydration, and why inline components can inherit engine compile settings while named JIT views currently do not.

Reply: **“Begin Chapter 7”** to continue.

# **RawNode Reactive — Engine.js Documentation**

## **CHAPTER 9 — Recipes & Real-World Patterns**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter is the practical companion to the earlier reference chapters.

`Engine.js` has a small public API, but it supports a surprisingly broad set of real-world workflows once you combine rendering, view loading, layout metadata, helper injection, components, includes, slots, stacks, SSR state, and hydration. The recipes below are all grounded in the actual runtime and compiler behavior of `Engine.js`, `Compiler.js`, `ViewLoader.js`, and the directive-binding fallback used during hydration.

A few rules are worth keeping in mind before you start:

* `render("...")` treats a string as a **view name**, not raw template source.
* raw template source belongs to `compile()` + `importCode()`.
* direct JavaScript view functions are **not auto-escaped**; compiler-generated `{{ ... }}` output is.
* `hydrateDom()` activates existing DOM without loading a view, while `hydrate()` still loads the named view first.

---

# **2. Recipe 1 — Render a Small Widget with a Direct JavaScript View**

## **2.1 Scenario**

You want the smallest possible working render path, without creating a view file or compiling a template string first.

## **2.2 Code**

```html
<div id="app"></div>

<script type="module">
  import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

  const engine = new VanillaBlade();

  const view = (ctx) => `
    <section class="profile-card">
      <h1>${ctx.escape(ctx.user.name)}</h1>
      <p>${ctx.escape(ctx.user.role)}</p>
    </section>
  `;

  const mounted = await engine.render(view, {
    user: {
      name: "Ada Lovelace",
      role: "Engineer"
    }
  });

  document.getElementById("app").appendChild(mounted);
</script>
```

## **2.3 Why this works**

`render()` accepts either a function or a string. When the first argument is a function, the engine uses it directly as `viewFn`, injects `$store`, creates `viewProxy`, installs `__env`, executes the function through `_executeView()`, then mounts the final HTML through a `DynamicView` component into a wrapper `<div>` that gets `data-rnr-mounted="true"`.

The call to `ctx.escape(...)` is important here. In direct JavaScript string views, **you** control the final HTML string. The compiler’s `__escape(...)` behavior only applies to compiled `{{ ... }}` template interpolations, not to hand-written template literals inside JavaScript functions.

## **2.4 Gotchas + best practices**

Use `ctx.escape(...)` for any text that is not already trusted. A direct JS view is the fastest path to a working render, but it also bypasses the compiler’s automatic escaping model. Also remember that the returned value is a **wrapper container**, not necessarily the first real node from your template.

---

# **3. Recipe 2 — Compile a Literal Blade-ish Template String Once and Reuse It**

## **3.1 Scenario**

You want to author template source inline, but still use the real Blade-ish compiler pipeline.

## **3.2 Code**

```html
<div id="app"></div>

<script type="module">
  import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

  const engine = new VanillaBlade();

  const source = `
    <article class="user-card">
      <h2>{{ user.name }}</h2>
      <p>{{ user.role }}</p>
    </article>
  `;

  const jsCode = await engine.compile(source);
  const mod = await engine.importCode(jsCode);

  const mounted = await engine.render(mod.render, {
    user: {
      name: "Ada Lovelace",
      role: "Engineer"
    }
  });

  document.getElementById("app").appendChild(mounted);
</script>
```

## **3.3 Why this works**

`compile(template)` caches by the raw template string, then runs `Lexer → Parser → Compiler` and returns a JS module string. `importCode(jsCode)` imports that generated module either through a Blob URL in the browser or a data URL in non-window environments. The imported module exposes `render(ctx)`, and `_executeView()` knows how to normalize the compiler’s async thunk-like return shape during `render()`.

## **3.4 Gotchas + best practices**

This is the correct solution when your template exists as a **literal source string**. Do **not** pass the raw HTML/Blade string directly to `render("...")`, because `render()` treats strings as named views and routes them into `loadView()`.

If you compile the same literal string repeatedly, the engine’s `templateCache` avoids recompiling it every time, which makes this pattern practical for docs tooling, playgrounds, and dynamic demo environments.

---

# **4. Recipe 3 — Render Named Views with AOT First and JIT as Fallback**

## **4.1 Scenario**

You want the normal app flow: call `render("pages.home", data)` and let the loader handle resolution.

## **4.2 Code**

```html
<script>
  window.__RAWNODE_VIEW_BASE__ = "/build/abc123/views";
  window.__RAWNODE_BUILD_ID__ = "abc123";
</script>

<div id="app"></div>

<script type="module">
  import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

  const engine = new VanillaBlade();

  const mounted = await engine.render("pages.home", {
    user: { name: "Ada Lovelace" }
  });

  document.getElementById("app").appendChild(mounted);
</script>
```

## **4.3 Why this works**

`render()` treats `"pages.home"` as a named view and calls `loadView(template)`. `ViewLoader.normalizeViewName()` converts dot notation to nested directories, strips known extensions, resolves `.` / `..` safely, and rejects invalid view names. `loadView()` then checks `viewCache`, tries AOT module imports from `__RAWNODE_VIEW_BASE__`, and only falls back to browser-side fetch + compile if AOT does not resolve the view. 

## **4.4 Gotchas + best practices**

A very important current-source nuance: named-view JIT compilation inside `ViewLoader.js` uses `new Compiler(ast)` with **no forwarded `libPath`** and **no forwarded custom directive map**. That means engine-time custom directives and `config.libPath` definitely affect `engine.compile(...)`, but they do **not** flow into the current named-view JIT path automatically.

Use AOT precompiled views when you want the most predictable named-view behavior across environments.

---

# **5. Recipe 4 — Build SSR Form Pages with `old()`, Errors, `@csrf`, and `@method`**

## **5.1 Scenario**

You want a form page that preserves old input, shows validation errors, and emits hidden CSRF / method fields.

## **5.2 Code**

```html
<script type="application/json" id="__RAWNODE_STATE__">
{
  "ctx": {
    "old": {
      "email": "ada@example.com"
    },
    "errors": {
      "email": ["Email is required"]
    }
  }
}
</script>

<div id="app"></div>

<script type="module">
  import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

  const engine = new VanillaBlade();

  const source = `
    <form method="POST" action="{{ asset('profile') }}">
      @csrf
      @method('PUT')

      <label>Email</label>
      <input name="email" value="{{ old('email', '') }}">

      @if(hasError('email'))
        <p class="error">{{ getError('email') }}</p>
      @endif
    </form>
  `;

  const jsCode = await engine.compile(source);
  const mod = await engine.importCode(jsCode);
  const mounted = await engine.render(mod.render, {});

  document.getElementById("app").appendChild(mounted);
</script>
```

## **5.3 Why this works**

The constructor reads SSR state from `#__RAWNODE_STATE__`, accepts either `{ ctx: ... }` or a direct object payload, then merges that state into the store. Later, `_setupEnv()` exposes `old()`, `hasError()`, `getError()`, `csrfField()`, and `methodField()` through `data.__env`, and the compiler expands `@csrf` / `@method(...)` into calls to those helpers. 

## **5.4 Gotchas + best practices**

`old(key, fallback)` uses logical-OR fallback behavior in the current implementation. That means a stored empty string, `0`, or `false` will fall through to the fallback rather than being preserved as-is. Design around that if your forms intentionally use falsy values.

Use this pattern when you want Blade-like server/client continuity without building a custom form-state bridge.

---

# **6. Recipe 5 — Compose Pages with `@include`, `@includeFirst`, and `@each`**

## **6.1 Scenario**

You want to break a page into partials and iterate over item views the Blade way.

## **6.2 Code**

```blade
<section class="catalog">
  <h1>Products</h1>

  <ul class="products">
    @each('partials.product-row', products, 'item', 'partials.empty-products')
  </ul>

  <footer>
    @includeFirst(['partials.mobile-footer', 'partials.footer'])
  </footer>
</section>
```

Example row partial:

```blade
<li class="product-row">
  <strong>{{ item.name }}</strong>
  <span>{{ item.price }}</span>
</li>
```

Example empty partial:

```blade
<li class="empty-state">No products found.</li>
```

## **6.3 Why this works**

The compiler does not inline includes directly. It emits helper calls like `await ctx.__env.include(...)`, `includeFirst(...)`, and `each(...)`. At runtime, `include()` resolves the child view through `loadView()`, merges inherited data, parent/base context, and locals, then creates a proxy for the child context and executes the child view through `_executeView()`. `each()` iterates with `toEntries(items)` and can optionally render an empty-state view when no items are present.

## **6.4 Gotchas + best practices**

`include()` catches failures and returns an empty string. That is resilient, but it can also hide view-name mistakes if you are not watching the console. Keep partial names consistent and prefer `includeFirst(...)` only when you genuinely want ordered fallback behavior.

`each()` is clean and expressive, but it still executes a child view once per entry. It is not a magical batching layer.

---

# **7. Recipe 6 — Create an Inline Component Library with `<x-*>`, `$attributes`, and Slots**

## **7.1 Scenario**

You want reusable components without creating separate component view files.

## **7.2 Code**

```html
<div id="app"></div>

<script type="module">
  import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

  const engine = new VanillaBlade({
    components: {
      card: `
        <article{{ $attributes.class('card') }}>
          @if($hasTitle)
            <h2>{{ $title }}</h2>
          @endif

          <div class="body">
            {{ $slot }}
          </div>
        </article>
      `
    }
  });

  const jsCode = await engine.compile(`
    <x-card class="shadow">
      <x-slot name="title">Profile</x-slot>
      Hello {{ user.name }}
    </x-card>
  `);

  const mod = await engine.importCode(jsCode);
  const mounted = await engine.render(mod.render, {
    user: { name: "Ada Lovelace" }
  });

  document.getElementById("app").appendChild(mounted);
</script>
```

## **7.3 Why this works**

The compiler lowers `<x-card>` into `await ctx.__env.renderComponent(...)`, separating named `<x-slot>` children from the default slot content. At runtime, `renderComponent()` checks `config.components`, style-scopes and compiles inline component templates, creates an `AttributesBag`, wraps the default slot with `safeHtml()`, builds a slot bag, and injects aliases like `$title`, `title`, `$hasTitle`, and `hasTitle` into the component context before executing it. 

## **7.4 Gotchas + best practices**

`config.components` values are **template source**, not component factory objects. The engine runs them through style scoping, `compile()`, and `importCode()` before use.

Also note that component-tag prop parsing only matches quoted attributes like `class="shadow"` or dynamic `:count="items.length"`. Bare boolean component-tag attrs such as `<x-card disabled>` are not captured by the current `parseProps()` regex. Use quoted values or call `renderComponent()` manually with `{ disabled: true }` when you need that behavior.

---

# **8. Recipe 7 — Use Directive-Based Components with `@component` and `@slot`**

## **8.1 Scenario**

You prefer directive syntax or need compatibility with older Blade-style component patterns.

## **8.2 Code**

```blade
@component('alert', { kind: 'success' })
  @slot('title')
    Saved
  @endslot

  Profile updated successfully.
@endcomponent
```

Inline component template:

```blade
<div{{ $attributes.class('alert') }}>
  @if($hasTitle)
    <strong>{{ $title }}</strong>
  @endif

  <div>{{ $slot }}</div>
</div>
```

## **8.3 Why this works**

The compiler translates `@component(...)` into `ctx.__env.startComponent(...)`, captures output into the current buffer, and then finalizes it with `ctx.__env.endComponent(...)`. Likewise, `@slot(...)` is compiled into `startSlot(...)` / `endSlot(...)`. The runtime uses a closure-backed `componentStack` to capture slot HTML, attach it to the correct parent component frame, and eventually delegate to the same `renderComponent()` method used by `<x-*>` tags. 

## **8.4 Gotchas + best practices**

Directive-based components are not a separate rendering system. They end up in the **same** `renderComponent()` runtime as tag-based components, so they receive the same `$attributes`, `$slot`, `$slots`, slot aliases, and error behavior. Use the style your codebase prefers, but know that both pathways converge on the same runtime contract.

One nice Blade-like detail: when nested component frames exist, `endComponent()` inherits unused named slots from the parent component frame before rendering the child. That can be useful, but it also means slot propagation is more dynamic than simple string replacement. 

---

# **9. Recipe 8 — Deduplicate and Aggregate Markup with `@once`, `@push`, `@prepend`, and `@stack`**

## **9.1 Scenario**

You want partials or components to contribute scripts, styles, or head fragments without duplicating them across repeated renders.

## **9.2 Code**

Layout:

```blade
<!doctype html>
<html>
  <head>
    @stack('head')
  </head>
  <body>
    @yield('content')
    @stack('scripts')
  </body>
</html>
```

Partial:

```blade
@once('chart-lib')
  @push('scripts')
    <script src="{{ asset('vendor/chart.js') }}"></script>
  @endpush
@endonce

<div class="chart-card">...</div>
```

## **9.3 Why this works**

The compiler lowers `@push`, `@prepend`, and `@stack` into `ctx.__env.push(...)`, `prepend(...)`, and `stack(...)`. It lowers `@once` into `ctx.__env.startOnce(...)` and `endOnce(...)`. At runtime, `push()` and `prepend()` append or prepend strings into the closure-backed `stacks` object, `stack()` renders the joined content or a default, and `endOnce()` suppresses repeated output using `onceSet`, keyed either by the explicit `@once(key)` value or the captured content itself. 

## **9.4 Gotchas + best practices**

`_setupEnv()` only installs `data.__env` once per data object. That means the closure-backed `stacks`, `onceSet`, and `componentStack` live as long as that helper bag does. For isolated render sessions, prefer a **fresh `data` object** rather than intentionally reusing one across unrelated renders. 

Also note that `stack(name, def)` uses `out || def`, so an explicitly empty stack string falls back to the default value.

---

# **10. Recipe 9 — Hydrate Existing SSR DOM in Place with `hydrateDom()`**

## **10.1 Scenario**

Your server already rendered the HTML and you only need to attach directives, events, and model bindings on the client.

## **10.2 Code**

```html
<div id="app">
  <button r-on:click="save">Save</button>
  <input r-bind:value="email">
</div>

<script type="module">
  import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

  const engine = new VanillaBlade();

  const ctx = await engine.hydrateDom(document.getElementById("app"), {
    email: "ada@example.com",
    save() {
      console.log("saved");
    }
  });

  console.log(ctx);
</script>
```

## **10.3 Why this works**

`hydrateDom()` does not load or execute a view module at all. It injects `$store`, creates `viewProxy`, installs `__env`, then uses `window.RawNodeReactiveLiveDomAdapter.createLiveDomAdapter().hydrate(...)` when available. If the adapter is missing, it falls back to `compileAll(container, viewProxy)`. The method always sets `data-rnr-mounted="true"` and returns the created proxy context. 

## **10.4 Gotchas + best practices**

Use `hydrateDom()` only when the DOM already exists. It is an activation API, not a creation API. It is also the cleaner choice over `hydrate()` when you do not actually need named-view resolution as part of the client boot flow. 

When fallback binding goes through `compileAll(...)`, that function returns an unbind/cleanup function in its own API, but `hydrateDom()` does not return that disposer. If you need custom teardown orchestration at that level, call `compileAll()` directly in lower-level code instead of going through this high-level engine method. 

---

# **11. Recipe 10 — Hydrate Existing SSR DOM by Named View with `hydrate()`**

## **11.1 Scenario**

You want hydration to be tied to a named view key, even though the server already produced the HTML.

## **11.2 Code**

```html
<div id="app">
  <button r-on:click="submit">Submit</button>
</div>

<script type="module">
  import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

  const engine = new VanillaBlade();

  await engine.hydrate(document.getElementById("app"), "forms.profile", {
    submit() {
      console.log("submitted");
    }
  });
</script>
```

## **11.3 Why this works**

`hydrate()` still loads the named view with `loadView(template)`, injects `$store`, creates the proxy, installs `__env`, and then activates the existing DOM through the Live DOM adapter or the `compileAll(container, viewProxy)` fallback. The method comment explicitly describes this as binding directives to existing HTML **without replacing the HTML**. 

## **11.4 Gotchas + best practices**

A critical current-source nuance: the method loads `viewFn`, but after that, it does **not** execute `viewFn` again inside its body. Hydration here is driven by the context proxy plus the adapter/fallback, not by regenerating HTML in the method itself. 

Also note that the fallback branch does **not** set `data-rnr-mounted="true"` in the current implementation, while the Live DOM adapter branch does. If you depend on that attribute, be aware of the branch difference. 

---

# **12. Recipe 11 — Use Layouted Views in the Browser, but Understand `renderToString()`**

## **12.1 Scenario**

You have Blade-style layouts and sections and need to decide between browser rendering and string rendering.

## **12.2 Code**

Child view:

```blade
@extends('layouts.app')

@section('content')
  <h1>Hello {{ user.name }}</h1>
@endsection
```

Browser render:

```js
const mounted = await engine.render("pages.home", {
  user: { name: "Ada Lovelace" }
});
```

String render:

```js
const html = await engine.renderToString("pages.home", {
  user: { name: "Ada Lovelace" }
});
```

## **12.3 Why this works**

The compiler emits layout metadata instead of final layout HTML when `@extends(...)` is used. Its generated render function returns `{ layout, sections }` when a layout is set. `render()` detects that object, loads the layout view, injects `__sections` and `__env`, and executes the layout before mounting final HTML. `renderToString()`, however, does **not** resolve the layout view in the current source; it returns only `"\n" + (result.sections["content"] || "")` when layout metadata is present. 

## **12.4 Gotchas + best practices**

Do not assume `render()` and `renderToString()` are layout-equivalent. Use `render()` when you want full browser-side layout resolution. Use `renderToString()` when section-only output is acceptable or intentionally desired in your pipeline. 

---

# **13. Recipe 12 — Render Escaped Documentation Examples with `@docscode` or `ctx.docsCode()`**

## **13.1 Scenario**

You are building docs pages or demo UIs and want a safe way to render code examples as HTML blocks.

## **13.2 Code**

Blade-ish template version:

```blade
@docscode({ lang: 'js', file: 'demo.js' })
console.log("Hello from RawNode Reactive");
@enddocscode
```

Direct JS view version:

```js
const view = (ctx) => `
  <section>
    <h2>Example</h2>
    ${ctx.docsCode(
      { lang: "js", file: "demo.js" },
      'console.log("Hello from RawNode Reactive");'
    )}
  </section>
`;
```

## **13.3 Why this works**

The compiler lowers `@docscode` into `ctx.__env.docsCode(...)`. At runtime, `docsCode(...args)` accepts either an object-style `{ lang, file }` argument or positional arguments, escapes the content with `__rnEscape(...)`, and returns a `<pre class="docs-code"><code>...</code></pre>` block with optional `data-lang` and `data-file` attributes. 

## **13.4 Gotchas + best practices**

This helper is for safe code-block output, not syntax highlighting by itself. Any highlighting, tabs, or copy buttons belong to surrounding CSS/JS. The important engine guarantee is that the code content itself is escaped before insertion. 

---

# **14. Summary**

These recipes show the real range of `Engine.js` in production-like usage:

* **direct JS views** for the smallest render path
* **literal template compilation** with cache-backed `compile()` + `importCode()`
* **named views** through safe canonicalization and AOT/JIT loading
* **SSR form continuity** via constructor store seeding and helper methods
* **partials and iterative rendering** through `include*()` and `each()`
* **components and slots** through both tag-based and directive-based paths
* **fragment deduplication and aggregation** through `@once`, `@push`, `@prepend`, and `@stack`
* **SSR activation** through `hydrateDom()` and `hydrate()`
* **layout-aware rendering differences** between `render()` and `renderToString()`
* **safe docs/demo code blocks** through `docsCode()`

The most useful practical takeaway is this:

> **`Engine.js` is at its best when you choose the right entry path for the job.**
> Use direct functions for tiny widgets, `compile()` for literal source, named views for app pages, components for reusable presentation units, and hydration APIs only when the DOM already exists.

Reply: **“Begin Chapter 10”** to continue.

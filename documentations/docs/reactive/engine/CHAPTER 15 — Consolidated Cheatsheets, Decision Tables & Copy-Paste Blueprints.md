# **RawNode Reactive — Engine.js Documentation**

## **CHAPTER 15 — Consolidated Cheatsheets, Decision Tables & Copy/Paste Blueprints**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter is a fast operational companion for `resources/assets/js/reactive/core/Engine.js`.

The earlier chapters documented the engine deeply. This chapter compresses that reference into practical, copy/paste-friendly material:

* decision tables
* safe defaults
* production boot patterns
* development boot patterns
* hydration blueprints
* component blueprints
* custom directive blueprints
* layout caveats
* troubleshooting shortcuts
* release verification tables

Use this chapter when you already understand the engine and need to make the right choice quickly.

---

# **2. Engine Entry Point Decision Table**

The most important decision is choosing the correct entry method.

| Goal                                   | Use                                     | Creates DOM?        | Loads view? | Executes view?                        | Best for                                 |
| -------------------------------------- | --------------------------------------- | ------------------- | ----------- | ------------------------------------- | ---------------------------------------- |
| Compile raw Blade-ish source           | `compile(template)`                     | No                  | No          | No                                    | Playgrounds, docs, inline templates      |
| Import compiled JS code                | `importCode(jsCode)`                    | No                  | No          | No                                    | Turning compiled code into an ESM module |
| Fresh browser render                   | `render(template, data)`                | Yes                 | If string   | Yes                                   | Client-rendered pages/widgets            |
| Hydrate existing DOM with named view   | `hydrate(container, template, data)`    | No                  | Yes         | Not after load in current method body | SSR pages tied to a view key             |
| Hydrate existing DOM without view load | `hydrateDom(container, data)`           | No                  | No          | No                                    | PHP/RawPress SSR activation              |
| Legacy morph hydration                 | `hydrateOLD(container, template, data)` | Morphs existing DOM | Yes         | Yes, reactively                       | Compatibility only                       |
| String output                          | `renderToString(template, data)`        | No                  | Yes         | Yes                                   | SSR/string pipelines with layout caveat  |

---

# **3. Input Type Decision Table**

`Engine.js` treats input types carefully.

| Input                                      | Correct API                                         | Wrong API                              | Why                                                     |
| ------------------------------------------ | --------------------------------------------------- | -------------------------------------- | ------------------------------------------------------- |
| Raw Blade-ish source string                | `compile()` → `importCode()` → `render(mod.render)` | `render(source)`                       | `render(string)` treats strings as view names           |
| Named view path                            | `render("pages.home")`                              | `compile("pages.home")`                | `compile()` expects template source                     |
| Direct JS view function                    | `render(viewFn, data)`                              | `renderToString(viewFn)`               | `renderToString()` calls `loadView(template)`           |
| Existing SSR HTML                          | `hydrateDom(root, data)`                            | `render()`                             | `render()` creates fresh DOM                            |
| Existing SSR HTML + named view association | `hydrate(root, "view.name", data)`                  | `hydrateDom()` if view loading matters | `hydrateDom()` intentionally skips view loading         |
| Layouted browser page                      | `render("pages.home")`                              | `renderToString()`                     | `render()` resolves layout; `renderToString()` does not |

---

# **4. Minimal Production Boot Blueprint**

Use this when production views are precompiled and server state is available.

```html
<script>
  window.__RAWNODE_VIEW_BASE__ = "/build/current/views";
  window.__RAWNODE_BUILD_ID__ = "current";
  window.__RAWNODE_VIEW_AOT__ = true;
</script>

<script type="application/json" id="__RAWNODE_STATE__">
{
  "ctx": {
    "user": null,
    "old": {},
    "errors": {}
  }
}
</script>

<div id="app"></div>

<script type="module">
  import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";
  import { store } from "/resources/assets/js/reactive/core/Store.js";

  const engine = new VanillaBlade({
    store,
    dev: false,
    debug: false
  });

  const mounted = await engine.render("pages.home", {
    user: store.cache.get("user")
  });

  document.getElementById("app").appendChild(mounted);
</script>
```

## **Why this is production-friendly**

* named views prefer AOT modules
* build ID provides cache-busting
* server state is available at constructor time
* `dev` / `debug` do not expose component diagnostics
* a shared store is provided explicitly

---

# **5. Minimal SSR Hydration Blueprint**

Use this when the server already produced HTML and the client only needs to activate directives.

```html
<script type="application/json" id="__RAWNODE_STATE__">
{
  "ctx": {
    "user": { "name": "Ada" },
    "old": {},
    "errors": {}
  }
}
</script>

<div id="app">
  <button r-on:click="save">Save</button>
</div>

<script type="module">
  import "/resources/assets/js/reactive/libs/liveDomAdapter.js";
  import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";
  import { store } from "/resources/assets/js/reactive/core/Store.js";

  const engine = new VanillaBlade({ store });

  await engine.hydrateDom(document.getElementById("app"), {
    save(event) {
      event.preventDefault();
      console.log("saved");
    }
  });
</script>
```

## **Why `hydrateDom()` is the right default here**

The DOM already exists. `hydrateDom()` skips named-view loading, creates the proxy-backed context, installs `__env`, activates directives through the Live DOM adapter or `compileAll()` fallback, marks the root with `data-rnr-mounted="true"`, and returns the proxy.

---

# **6. Named-View Hydration Blueprint**

Use this when hydration should still be tied to a named view.

```html
<div id="app">
  <button r-on:click="submit">Submit</button>
</div>

<script type="module">
  import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

  const engine = new VanillaBlade();

  await engine.hydrate(document.getElementById("app"), "forms.profile", {
    submit(event) {
      event.preventDefault();
      console.log("submitted");
    }
  });
</script>
```

## **Confirmed current behavior**

✅ `hydrate()` loads the named view.

✅ `hydrate()` creates the same proxy/helper environment used by render paths.

✅ `hydrate()` activates existing DOM through the Live DOM adapter or `compileAll()` fallback.

⚠️ In the current source, `hydrate()` does **not** execute the loaded `viewFn` into HTML after loading it.

⚠️ In the fallback branch, `hydrate()` does not set `data-rnr-mounted="true"` after `compileAll()`.

---

# **7. Raw Template Compilation Blueprint**

Use this when the template source lives directly in JavaScript.

```js
import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

const engine = new VanillaBlade();

const source = `
  <section>
    <h1>{{ user.name }}</h1>
    <p>{{ user.role }}</p>
  </section>
`;

const jsCode = await engine.compile(source);
const mod = await engine.importCode(jsCode);

const mounted = await engine.render(mod.render, {
  user: {
    name: "Ada",
    role: "Engineer"
  }
});

document.body.appendChild(mounted);
```

## **Use this path for**

* documentation examples
* playgrounds
* inline demos
* trusted runtime-authored templates
* templates that need `VanillaBlade.directive(...)`

## **Do not use this path for**

* untrusted user-authored templates
* arbitrary CMS content
* raw HTML that should not become executable template logic

---

# **8. Custom Directive Blueprint**

Custom directives are compile-time source emitters.

```js
import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

VanillaBlade.directive("upper", (expr) => {
  return `String(${expr} ?? "").toUpperCase()`;
});

const engine = new VanillaBlade();

const jsCode = await engine.compile(`
  <h1>@upper(user.name)</h1>
`);

const mod = await engine.importCode(jsCode);

const mounted = await engine.render(mod.render, {
  user: { name: "Ada Lovelace" }
});

document.body.appendChild(mounted);
```

## **Directive rules**

| Rule                             | Meaning                                                                        |
| -------------------------------- | ------------------------------------------------------------------------------ |
| Register before compiling        | The directive map is read during `compile()`                                   |
| Return JavaScript source         | The callback result is inserted into generated code                            |
| Shared registry                  | `VanillaBlade._directives` is static                                           |
| Works through `engine.compile()` | Confirmed                                                                      |
| Works for inline components      | Confirmed when they compile through `self.compile(html)`                       |
| Not forwarded to named JIT views | Current `ViewLoader` JIT creates `new Compiler(ast)` without engine directives |

---

# **9. Inline Component Blueprint**

Use this when you want component templates in application boot code.

```js
import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

const engine = new VanillaBlade({
  dev: true,
  components: {
    alert: `
      <div{{ $attributes.class('alert') }}>
        @if($hasTitle)
          <strong>{{ $title }}</strong>
        @endif

        <div>{{ $slot }}</div>
      </div>
    `
  }
});

const jsCode = await engine.compile(`
  <x-alert class="success">
    <x-slot name="title">Saved</x-slot>
    Profile updated.
  </x-alert>
`);

const mod = await engine.importCode(jsCode);
const mounted = await engine.render(mod.render, {});

document.body.appendChild(mounted);
```

## **Component rules**

| Rule                                                                | Meaning                                        |
| ------------------------------------------------------------------- | ---------------------------------------------- |
| `config.components` values are template source                      | Not component factory objects                  |
| Inline templates are style-scoped first                             | `self.scoper.process(...)` runs before compile |
| Inline templates compile through `engine.compile()`                 | They inherit engine directives and `libPath`   |
| Props become `$attributes`                                          | Props are wrapped in `AttributesBag`           |
| Default slot becomes `$slot`                                        | Wrapped as safe HTML                           |
| Named slots become `$title`, `title`, `$hasTitle`, `hasTitle`, etc. | Generated per named slot                       |
| Component errors are hidden in production                           | Empty string unless dev/debug/localhost        |

---

# **10. Manual Component Render Blueprint**

Use this when writing a direct JS view function.

```js
const mounted = await engine.render(async (ctx) => {
  return await ctx.renderComponent(
    "alert",
    { class: "success", role: "status" },
    { title: "Saved" },
    "Profile updated."
  );
}, {});
```

## **Safety warning**

Manual slot strings are treated as trusted HTML once passed into `renderComponent()`.

Safe:

```js
await ctx.renderComponent("alert", {}, {}, "Plain trusted message");
```

Unsafe unless sanitized:

```js
await ctx.renderComponent("alert", {}, {}, userSuppliedHtml);
```

For untrusted content in direct JS views, escape first:

```js
await ctx.renderComponent("alert", {}, {}, ctx.escape(userText));
```

---

# **11. Layout Blueprint**

## **11.1 Child view**

```blade
@extends('layouts.app')

@section('content')
  <h1>{{ user.name }}</h1>
@endsection
```

## **11.2 Browser render**

```js
const mounted = await engine.render("pages.home", {
  user: { name: "Ada" }
});

document.getElementById("app").appendChild(mounted);
```

`render()` resolves layout metadata by loading the layout view, injecting `__sections`, and executing the layout view.

## **11.3 String render caveat**

```js
const html = await engine.renderToString("pages.home", {
  user: { name: "Ada" }
});
```

⚠️ If the view returns layout metadata, `renderToString()` returns only:

```js
"\n" + (result.sections["content"] || "")
```

It does **not** load and execute the layout view in the current implementation.

---

# **12. Form + SSR Flash Data Blueprint**

Use this for validation-heavy pages.

```html
<script type="application/json" id="__RAWNODE_STATE__">
{
  "ctx": {
    "old": {
      "email": "ada@example.com"
    },
    "errors": {
      "email": ["Email is required"]
    },
    "_csrf": "token-value"
  }
}
</script>
```

```blade
<form method="POST" action="{{ asset('profile') }}">
  @csrf
  @method('PUT')

  <label>Email</label>
  <input name="email" value="{{ old('email', '') }}">

  @if(hasError('email'))
    <p class="error">{{ getError('email') }}</p>
  @endif
</form>
```

## **Helper behavior**

| Helper                | Reads from                       |
| --------------------- | -------------------------------- |
| `old(key, fallback)`  | `store.cache.get("old")`         |
| `hasError(field)`     | `store.cache.get("errors")`      |
| `getError(field)`     | `store.cache.get("errors")`      |
| `csrfToken()`         | `data.csrfToken` or `data._csrf` |
| `csrfField()`         | escaped token                    |
| `methodField(method)` | uppercased, escaped method       |

> **Warning**
>
> `old()` uses logical-OR fallback behavior in this revision. Stored values such as `""`, `0`, and `false` fall through to the fallback.

---

# **13. Include and Partial Blueprint**

```blade
<section>
  @include('partials.header')

  @includeWhen(user, 'partials.user-card', { user })

  @includeFirst(['partials.footer-custom', 'partials.footer'])
</section>
```

## **List partials**

```blade
<ul>
  @each('partials.product-row', products, 'item', 'partials.empty-products')
</ul>
```

## **Runtime behavior**

| Helper            | Behavior                                                |
| ----------------- | ------------------------------------------------------- |
| `include()`       | Loads a child view, merges context, executes child view |
| `includeIf()`     | Calls `include()` and returns `""` on failure           |
| `includeWhen()`   | Includes only when condition unwraps truthy             |
| `includeUnless()` | Includes only when condition unwraps falsy              |
| `includeFirst()`  | Tries candidates in order                               |
| `each()`          | Runs an include once per item; optional empty view      |

---

# **14. Stack and Once Blueprint**

Use this for deduplicated scripts/styles.

## **14.1 Layout**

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

## **14.2 Partial**

```blade
@once('chart-lib')
  @push('scripts')
    <script src="{{ asset('vendor/chart.js') }}"></script>
  @endpush
@endonce
```

## **Runtime notes**

* `push()` appends to a named stack
* `prepend()` prepends to a named stack
* `stack()` joins stack entries or returns a default
* `@once` dedupes by explicit key or captured content
* helper state is tied to the lifetime of `data.__env`

> **Best practice**
>
> Use fresh data objects for isolated render sessions so stacks and `@once` state do not leak between unrelated renders.

---

# **15. Development Boot Blueprint**

Use this for local debugging.

```html
<script>
  window.$raw = {
    dev: { enabled: true },
    build: { id: "dev" }
  };

  window.__RAWNODE_VIEW_AOT__ = false;
</script>

<div id="app"></div>

<script type="module">
  import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

  const engine = new VanillaBlade({
    dev: true,
    debug: true,
    components: {
      alert: `
        <div{{ $attributes.class('alert') }}>
          {{ $slot }}
        </div>
      `
    }
  });

  const mounted = await engine.render("pages.home", {});
  document.getElementById("app").appendChild(mounted);
</script>
```

## **What this enables**

| Setting                        | Effect                                              |
| ------------------------------ | --------------------------------------------------- |
| `dev: true`                    | Component failures render escaped diagnostic HTML   |
| `debug: true`                  | Same practical effect as `dev` for component errors |
| `$raw.dev.enabled`             | Enables ViewLoader JIT compile logs                 |
| `__RAWNODE_VIEW_AOT__ = false` | Forces named-view JIT fallback                      |

---

# **16. Production Boot Blueprint**

Use this for stable precompiled named views.

```html
<script>
  window.__RAWNODE_VIEW_BASE__ = "/build/v1/views";
  window.__RAWNODE_BUILD_ID__ = "v1";
  window.__RAWNODE_VIEW_AOT__ = true;
</script>

<div id="app"></div>

<script type="module">
  import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";
  import { store } from "/resources/assets/js/reactive/core/Store.js";

  const engine = new VanillaBlade({
    store,
    dev: false,
    debug: false
  });

  const mounted = await engine.render("pages.home", {});
  document.getElementById("app").appendChild(mounted);
</script>
```

## **Production expectations**

| Concern                          | Expected setup                                |
| -------------------------------- | --------------------------------------------- |
| View loading                     | AOT modules available                         |
| Debug UI                         | Disabled                                      |
| Custom directives in named views | Precompiled into AOT output                   |
| Store                            | Explicit app store preferred                  |
| SSR state                        | Provided before engine construction           |
| Hydration                        | Prefer `hydrateDom()` when DOM already exists |

---

# **17. Security Cheatsheet**

| Situation                      | Safe default                      | Dangerous path                        |
| ------------------------------ | --------------------------------- | ------------------------------------- |
| User text in compiled template | `{{ user.name }}`                 | `{!! user.name !!}`                   |
| User text in direct JS view    | `${ctx.escape(user.name)}`        | `${user.name}`                        |
| Trusted HTML                   | `{!! trustedHtml !!}`             | user-controlled raw HTML              |
| JSON in HTML                   | `json(payload)`                   | raw `JSON.stringify(payload)` in HTML |
| Component attributes           | `$attributes.merge(...)`          | manual string concatenation           |
| Manual slots                   | escape/sanitize first             | passing raw user HTML                 |
| View names                     | canonical names like `pages.home` | user-controlled arbitrary paths       |
| JIT template source            | trusted application files only    | user-authored templates               |
| Hydration                      | app-controlled DOM only           | arbitrary user HTML with directives   |

---

# **18. Performance Cheatsheet**

| Performance goal                                     | Best move                                                    |
| ---------------------------------------------------- | ------------------------------------------------------------ |
| Avoid repeated raw compilation                       | Compile once, reuse `mod.render`                             |
| Avoid named JIT overhead                             | Use AOT modules                                              |
| Avoid unnecessary view loading during SSR activation | Use `hydrateDom()`                                           |
| Avoid large reactive morph loops                     | Avoid `hydrateOLD()` for new work                            |
| Keep component rendering fast                        | Use stable inline template strings or file-backed components |
| Reduce include overhead                              | Avoid deep `@each()` + include trees on hot paths            |
| Keep helper state isolated                           | Use fresh data objects                                       |
| Avoid long directive binding passes                  | Prefer Live DOM adapter; use lower-level cleanup when needed |

---

# **19. Debugging Cheatsheet**

| Symptom                                  | First place to check                                      |
| ---------------------------------------- | --------------------------------------------------------- |
| View load error                          | `loadView()` path, AOT globals, JIT file existence        |
| Raw template string not rendering        | You passed source to `render()` instead of `compile()`    |
| Component blank in production            | Enable `dev: true` and inspect component error            |
| Events not working after SSR             | Confirm `hydrateDom()` / `hydrate()` ran                  |
| `hydrate()` did not change markup        | It activates existing DOM; use `render()` for creation    |
| Layout missing in string output          | `renderToString()` does not resolve layout views          |
| Old input missing                        | Check `engine.store.cache.get("old")`                     |
| Errors missing                           | Check exact `errors[field]` key                           |
| Custom directive missing in named JIT    | Current ViewLoader JIT does not receive engine directives |
| Duplicate event handlers in custom shell | Use cleanup returned by lower-level `compileAll()`        |

---

# **20. Common Mistake → Correct Pattern**

## **20.1 Raw template passed to `render()`**

Wrong:

```js
await engine.render(`<h1>{{ title }}</h1>`, { title: "Hello" });
```

Correct:

```js
const code = await engine.compile(`<h1>{{ title }}</h1>`);
const mod = await engine.importCode(code);
await engine.render(mod.render, { title: "Hello" });
```

---

## **20.2 Hydrating when you meant rendering**

Wrong:

```js
await engine.hydrateDom(document.getElementById("app"), data);
```

when `#app` is empty.

Correct:

```js
const mounted = await engine.render("pages.home", data);
document.getElementById("app").appendChild(mounted);
```

---

## **20.3 Rendering when you meant hydrating**

Wrong:

```js
const mounted = await engine.render("pages.home", data);
document.getElementById("app").innerHTML = "";
document.getElementById("app").appendChild(mounted);
```

when the server already rendered the page.

Correct:

```js
await engine.hydrateDom(document.getElementById("app"), data);
```

---

## **20.4 Expecting `renderToString()` to resolve layouts**

Wrong assumption:

```js
const fullPage = await engine.renderToString("pages.home", data);
```

Correct expectation:

```js
const contentOnly = await engine.renderToString("pages.home", data);
```

If the view uses a layout, current behavior returns the content section only.

---

## **20.5 Using component factory objects in `config.components`**

Wrong:

```js
const engine = new VanillaBlade({
  components: {
    alert: {
      render() {
        return "<div>Alert</div>";
      }
    }
  }
});
```

Correct:

```js
const engine = new VanillaBlade({
  components: {
    alert: `<div>{{ $slot }}</div>`
  }
});
```

---

# **21. Release Verification Checklist**

Before shipping, verify each item.

| Check                               | Pass condition                                                     |
| ----------------------------------- | ------------------------------------------------------------------ |
| Engine initializes once             | Constructor log appears once per intended app boot                 |
| SSR state is valid                  | `engine.store.cache.get("old")` and `errors` match server payload  |
| AOT view base exists                | Named views import from expected build path                        |
| JIT fallback disabled or acceptable | Production does not rely unexpectedly on JIT                       |
| Custom directives compiled          | Directive-dependent views are compiled through correct path        |
| Components render in dev            | No hidden component errors before production                       |
| Production debug disabled           | `dev: false`, `debug: false`                                       |
| Hydration root exists               | `hydrateDom()` or `hydrate()` receives a real element              |
| Mounted marker appears              | `data-rnr-mounted="true"` where expected                           |
| Direct JS views escape text         | `ctx.escape(...)` used for untrusted data                          |
| Raw HTML audited                    | `{!! ... !!}` and manual slot HTML are trusted                     |
| Layout behavior tested              | `render()` and `renderToString()` expectations are different       |
| Cleanup strategy known              | Lower-level `compileAll()` used when explicit teardown is required |
| Data object reuse intentional       | No accidental shared `__env` state across unrelated renders        |

---

# **22. Suggested File Organization**

This is not enforced by `Engine.js`, but it matches the loader and component conventions.

```txt
resources/
└── views/
    ├── layouts/
    │   └── app.rnv
    ├── pages/
    │   ├── home.rnv
    │   └── profile.rnv
    ├── partials/
    │   ├── header.rnv
    │   └── footer.rnv
    └── components/
        ├── alert.rnv
        ├── card.rnv
        └── chat/
            └── user-chat.rnv
```

Named views then map naturally:

| View call                   | Canonical path              |
| --------------------------- | --------------------------- |
| `pages.home`                | `pages/home`                |
| `layouts.app`               | `layouts/app`               |
| `partials.header`           | `partials/header`           |
| `components.alert`          | `components/alert`          |
| `components.chat.user-chat` | `components/chat/user-chat` |

---

# **23. Recommended Naming Conventions**

| Thing                 | Recommended naming                              |
| --------------------- | ----------------------------------------------- |
| Views                 | dot notation: `pages.home`, `layouts.app`       |
| Component files       | `components.alert`, `components.chat.user-chat` |
| Inline component keys | `alert` or `components/alert`                   |
| Slots                 | `title`, `footer`, `actions`, `meta`            |
| Stack names           | `head`, `scripts`, `styles`                     |
| SSR state keys        | `user`, `old`, `errors`, `_csrf`                |
| Handler methods       | verbs: `save`, `submit`, `toggleMenu`           |
| Custom directives     | lowercase names: `upper`, `money`, `datetime`   |

Avoid slot/prop names that collide with engine-provided component fields:

```txt
attributes
$attributes
slot
$slot
slots
$slots
__env
__store
```

---

# **24. Operational “Golden Path”**

For a production SSR + hydration app, the cleanest path is:

```text
Server
  ├─ render HTML
  ├─ emit #__RAWNODE_STATE__
  └─ serve AOT view modules

Client
  ├─ set __RAWNODE_VIEW_BASE__
  ├─ create VanillaBlade({ store })
  ├─ hydrate existing DOM with hydrateDom()
  └─ use render() only for client-created pages/widgets
```

For a production client-rendered app:

```text
Client
  ├─ set __RAWNODE_VIEW_BASE__
  ├─ create VanillaBlade({ store })
  ├─ render named view with render("pages.home")
  └─ append returned wrapper container
```

For a documentation/playground app:

```text
Client
  ├─ create VanillaBlade({ dev: true, components })
  ├─ register custom directives
  ├─ compile literal source
  ├─ import compiled code
  └─ render mod.render
```

---

# **25. Summary**

This chapter condensed the full `Engine.js` documentation into decision-ready material.

The most important operational rules are:

1. **Strings passed to `render()` are view names.**
2. **Raw template source must go through `compile()` and `importCode()`.**
3. **Use `hydrateDom()` when SSR DOM already exists and no view load is needed.**
4. **Use `hydrate()` only when named-view loading matters during hydration.**
5. **Use AOT views for production consistency.**
6. **Use `ctx.escape(...)` in direct JS view functions.**
7. **Treat manual slots and raw interpolation as trusted HTML.**
8. **Remember that `renderToString()` does not fully resolve layouts in this revision.**
9. **Keep debug output disabled in public production.**
10. **Use lower-level cleanup APIs when explicit teardown is required.**

The simplest mental model remains:

```text
compile source when you have source
load views when you have names
render when you need new DOM
hydrate when DOM already exists
escape unless content is explicitly trusted
```

Reply: **“Begin Chapter 16”** to continue.

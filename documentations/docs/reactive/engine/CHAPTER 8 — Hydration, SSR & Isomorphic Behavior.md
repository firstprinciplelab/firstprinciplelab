# **RawNode Reactive — Engine.js Documentation**

## **CHAPTER 8 — Hydration, SSR & Isomorphic Behavior**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter explains how `resources/assets/js/reactive/core/Engine.js` behaves across the server/client boundary.

`VanillaBlade` is not only a browser renderer. The module is clearly designed to operate in an **isomorphic** workflow where:

* server-rendered state can be injected into the client at boot,
* named views can resolve through **AOT** or **JIT** strategies,
* existing SSR HTML can be **hydrated in place**,
* and views can still be executed to **string output** when needed.

This is one of the most important chapters in the whole reference, because `Engine.js` contains **four different “render-like” delivery modes** that look similar at first glance but behave very differently in practice:

* `render()`
* `hydrate()`
* `hydrateDom()`
* `hydrateOLD()`
* `renderToString()`

---

# **2. What “Isomorphic” Means in This Module**

In `Engine.js`, “isomorphic” does **not** mean “one giant universal runtime that does everything the same way everywhere.”

It means the engine keeps a **shared view model** across environments:

* the same Blade-ish helper bag (`__env`)
* the same proxy-backed context rules
* the same named-view resolution system
* the same compiler output shape
* the same layout metadata contract (`{ layout, sections }`)

But the **delivery** layer changes depending on context:

| Environment goal                                                   | Engine path        |
| ------------------------------------------------------------------ | ------------------ |
| Build live browser DOM from a view                                 | `render()`         |
| Attach behavior to already-rendered SSR DOM using a named view     | `hydrate()`        |
| Attach behavior to already-rendered SSR DOM without loading a view | `hydrateDom()`     |
| Keep re-running a reactive morph loop over DOM                     | `hydrateOLD()`     |
| Return HTML as a string                                            | `renderToString()` |

That separation is visible in the method bodies themselves, not inferred from comments alone.

---

# **3. SSR Boot Sequence — How Client State Is Seeded**

# **3.1 Constructor-time server state detection**

The constructor begins by reading initial server state from two supported sources:

1. legacy global `globalThis.__RAW_STATE__`
2. preferred JSON payload in `<script type="application/json" id="__RAWNODE_STATE__">...</script>`

It accepts both of these payload shapes:

```json
{ "ctx": { ... } }
```

and:

```json
{ ... }
```

because the constructor first checks `parsed.ctx` and otherwise accepts the parsed object directly when it is still an object. Invalid JSON is swallowed silently in the current implementation.

## **3.2 Store hydration strategy**

After reading server state, the constructor creates the template cache and either:

* merges server state into a provided `config.store`, only for keys that do **not** already exist, or
* creates a default store with `cache: createCache()` and writes all server keys into that new cache.

That means SSR state acts as:

* a **backfill** for a custom store,
* or an **initial seed** for the engine-created store.

## **3.3 Why this matters**

This constructor step is what makes helpers like:

* `old()`
* `hasError()`
* `getError()`

work immediately on the client without separate manual bootstrap code, because those helpers read from `self.store.cache` later inside `_setupEnv()`.

## **3.4 Minimal SSR payload example**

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
```

```js
import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

const engine = new VanillaBlade();

const mounted = await engine.render((ctx) => `
  <form>
    <input value="${ctx.escape(ctx.old('email', ''))}">
    <p>${ctx.escape(ctx.getError('email') || '')}</p>
  </form>
`, {});

document.body.appendChild(mounted);
```

The constructor performs the SSR-state read, the store receives the values, and `_setupEnv()` exposes the helper methods to the view context.

> **Note**
>
> The constructor comment says this hydration step “makes PHP variables available as JS Signals immediately,” but the concrete code shown in `Engine.js` only demonstrates **store/cache seeding**. Signal restoration itself is handled elsewhere in the broader codebase, not directly inside this file.

---

# **4. Delivery Modes Compared**

The table below is the clearest possible summary of the engine’s SSR/CSR entry points.

| Method             | Needs named view?              | Builds new DOM?     | Uses existing DOM? | Executes view HTML in method body?       | Layout handling                   |
| ------------------ | ------------------------------ | ------------------- | ------------------ | ---------------------------------------- | --------------------------------- |
| `render()`         | only if `template` is a string | Yes                 | No                 | Yes                                      | full layout resolution            |
| `hydrate()`        | Yes                            | No                  | Yes                | not after `loadView()` in current source | none in method body               |
| `hydrateDom()`     | No                             | No                  | Yes                | No                                       | none                              |
| `hydrateOLD()`     | Yes                            | morphs existing DOM | Yes                | Yes, reactively                          | inherited from repeated execution |
| `renderToString()` | Yes                            | No                  | No                 | Yes                                      | content section only              |

That table is grounded directly in the method bodies in `Engine.js`. `render()` resolves HTML and mounts it into a wrapper, `hydrate()` and `hydrateDom()` bind to existing DOM, `hydrateOLD()` reruns a morph loop, and `renderToString()` returns a string result without executing a layout view when layout metadata is present.

---

# **5. `render()` — Fresh Client Render, Not Hydration**

`render()` is the browser-side “fresh DOM” path.

## **5.1 What it actually does**

`render()`:

1. accepts a direct function or a named view string,
2. loads a named view through `loadView()` when needed,
3. injects `$store`,
4. creates `viewProxy`,
5. runs `_setupEnv()`,
6. executes the view via `_executeView()`,
7. if the result is `{ layout, sections }`, loads and executes the layout view,
8. creates a `DynamicView` component,
9. mounts that component into a fresh wrapper `<div>`,
10. sets `data-rnr-mounted="true"` on the wrapper,
11. returns the wrapper container.

## **5.2 Why this is not hydration**

The `DynamicView` component template explicitly does:

```js
const tpl = document.createElement("template");
tpl.innerHTML = html;
return tpl.content;
```

and then mounts that new fragment through the component bridge. This is a **fresh render/mount pipeline**, not an “attach to existing SSR DOM” pipeline.

## **5.3 Layout resolution happens here**

If the main view returns layout metadata, `render()` loads `layoutName`, creates `layoutCtx` from `Object.create(viewProxy)`, injects `__sections` and `__env`, and executes the layout view to obtain final HTML before mounting. That is the engine’s complete browser-side layout path.

### **Example**

```js
import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

const engine = new VanillaBlade();

const mounted = await engine.render("pages.home", {
  user: { name: "Ada" }
});

document.getElementById("app").appendChild(mounted);
```

If `pages.home` returns `{ layout, sections }`, `render()` resolves the layout before mounting the final DOM output.

---

# **6. `hydrate()` — Named-View SSR Hydration**

`hydrate(container, template, data = {})` is the engine’s named-view hydration path.

## **6.1 What the method does**

The method body is very explicit:

1. load the named view with `loadView(template)`
2. inject `$store`
3. create `viewProxy`
4. call `_setupEnv(data, viewProxy)`
5. hydrate the **existing DOM** through `window.RawNodeReactiveLiveDomAdapter`
6. otherwise fall back to `compileAll(container, viewProxy)`

The method comments also say the intent directly: bind `r-on` / `r-model` and related behavior to existing HTML **without replacing the HTML**.

## **6.2 Current-source nuance: the loaded view is not executed later in this method**

> **⚠️ Confirmed current-source behavior**

`hydrate()` eagerly loads:

```js
const viewFn = await loadView(template);
```

but after that line, the method never calls `_executeView(viewFn, ...)` inside its own body. The actual hydration work is driven by:

* `viewProxy`
* `data.__env`
* `RawNodeReactiveLiveDomAdapter`
* or `compileAll(...)` as fallback

This is one of the most important details in the entire module, because it means `hydrate()` is not a rerender-to-string path in the current revision.

## **6.3 Live DOM adapter branch**

When `window.RawNodeReactiveLiveDomAdapter` exists, the engine calls:

```js
await window.RawNodeReactiveLiveDomAdapter
  .createLiveDomAdapter()
  .hydrate(container, viewProxy, { schedule: 'microtask' });
```

and then marks the container with `data-rnr-mounted="true"`.

The adapter itself is a feature-rich bridge that defaults to `schedule: "microtask"`, `pauseObservers: true`, `rebootstrap: true`, and morph settings such as `preserveFocus: true`, `preserveActiveValue: true`, and `engine: "auto"`. It also exposes a `hydrate(root, ctx, opts)` method on the created adapter and attaches `RawNodeReactiveLiveDomAdapter` globally via `globalThis`.

## **6.4 What the adapter’s hydration is responsible for**

The adapter’s `hydrate(...)` method uses deferred work and applies directives to an existing root rather than rebuilding the root markup in that method body. That matches the intent of `Engine.hydrate()` exactly: **activate existing SSR DOM instead of recreating it first**.

## **6.5 Fallback branch**

If the global adapter is missing, `hydrate()` warns and then imports `../libs/compile-all.js`, calling:

```js
compileAll(container, viewProxy);
```

That fallback path binds directives and legacy event/bind attributes directly on the existing DOM subtree.

> **⚠️ Current-source nuance**
>
> In the fallback branch, `hydrate()` does **not** set `data-rnr-mounted="true"` afterward. That attribute is only written in the Live DOM adapter branch in the current implementation.

## **6.6 Example**

```html
<div id="app">
  <button r-on:click="save">Save</button>
</div>

<script type="module">
  import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

  const engine = new VanillaBlade();

  await engine.hydrate(document.getElementById("app"), "pages.settings", {
    save() {
      console.log("saved");
    }
  });
</script>
```

This path keeps the HTML already in `#app`, builds the helper-backed context, and attaches behavior in place.

---

# **7. `hydrateDom()` — Existing SSR DOM Without Loading a View**

`hydrateDom(container, data = {})` is the leaner SSR activation path.

## **7.1 What it does**

The method:

1. injects `$store`
2. creates `viewProxy`
3. installs `__env`
4. uses `RawNodeReactiveLiveDomAdapter` if available
5. otherwise falls back to `compileAll(container, viewProxy)`
6. always sets `data-rnr-mounted="true"`
7. returns the created `viewProxy`

## **7.2 Why this path exists**

The method-level comment explains the target use case clearly: existing SSR DOM already rendered by something like RawPress View / PHP, where the client only needs directive, event, and model bindings—not view loading or string rendering first.

## **7.3 When to prefer it over `hydrate()`**

Use `hydrateDom()` when:

* the HTML already exists,
* you do not need `loadView(template)` for any surrounding workflow,
* and your goal is only to activate bindings against the existing subtree.

That recommendation is grounded in the method bodies: `hydrateDom()` skips `loadView()` entirely, while `hydrate()` still loads the named view first even though it does not execute it later in the current method body.

## **7.4 Example**

```html
<div id="app">
  <input r-model="email">
  <button r-on:click="submit">Submit</button>
</div>

<script type="module">
  import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

  const engine = new VanillaBlade();

  const ctx = await engine.hydrateDom(document.getElementById("app"), {
    email: "ada@example.com",
    submit() {
      console.log("submit", this.email);
    }
  });

  console.log(ctx);
</script>
```

Because `hydrateDom()` returns the proxy context, it is especially useful when you want to keep a handle to the exact context object the DOM was bound against.

---

# **8. `hydrateOLD()` — Legacy Reactive Morph Hydration**

`hydrateOLD()` is still present and still callable, but its strategy is very different from the modern hydration APIs.

## **8.1 What it does**

The method:

1. loads the named view,
2. injects store,
3. creates `viewProxy`,
4. defines `resolveHtml()` using `_setupEnv()` and `_executeView()`,
5. creates an `effect(async () => ...)`,
6. reruns the view on reactive changes,
7. parses the result into a `<template>`,
8. morphs the existing container via `window.rawnodelivedom` when available,
9. re-runs `compileAll(...)` after each pass, cleaning up the previous compile result first.

This is a **reactive rerender + morph** strategy, not a “bind behavior to SSR markup once” strategy.

## **8.2 The morph engine it uses**

At module scope, `Engine.js` captures:

```js
const morph = (typeof window !== "undefined" && window.rawnodelivedom) || null;
```

and `../libs/dom.js` attaches `window.rawnodelivedom` globally for backward compatibility. That morph engine requires a browser DOM and defaults to behaviors such as `childrenOnly: false`, `staticAttr: "data-rn-nomorph"`, `preserveFocus: true`, `preserveActiveValue: true`, and `diffClass: true`.

In `hydrateOLD()`, the morph call uses `{ childrenOnly: true }`, meaning it morphs the subtree children rather than swapping the root container itself.

## **8.3 Current-source nuance: `compileAll(container, data)`**

> **⚠️ Confirmed current-source quirk**

The modern methods call `compileAll(container, viewProxy)`.
`hydrateOLD()` instead does:

```js
cleanup = compileAll(container, data);
```

after morphing.

That means the fallback binder in this legacy path receives the raw `data` object rather than the proxy-backed `viewProxy`. Since `compileAll()` looks up handlers from `ctx` and returns an unbind disposer, this difference is real and observable in the current source even if it works acceptably for many cases.

## **8.4 Why it is legacy**

The naming alone signals it, but the neighboring API design confirms it:

* `hydrate()` and `hydrateDom()` are activation-first APIs
* `hydrateOLD()` is a rerender/morph loop with effect-driven updates

Mark this path as **legacy compatibility**, not the preferred hydration strategy for new SSR flows.

---

# **9. `renderToString()` — SSR-Oriented String Output**

`renderToString(template, data = {})` is the engine’s named-view string execution path.

## **9.1 What it does**

The method:

1. loads the named view through `loadView(template)`
2. injects `$store`
3. creates `viewProxy`
4. installs `__env`
5. executes the view through `_executeView()`
6. returns either:

   * the final result, or
   * `"\n" + (result.sections["content"] || "")` when the result is a layout metadata object

## **9.2 Critical layout caveat**

This is one of the most important SSR caveats in the module:

> **`renderToString()` does not mirror `render()` for layouts.**

* `render()` loads and executes the layout view when the child view returns `{ layout, sections }`.
* `renderToString()` does **not** load the layout. It returns only the `content` section in that case.

## **9.3 Why this happens**

The compiler emits layout metadata rather than final layout HTML:

```js
if (layout) return { layout, sections };
```

That contract is produced by `Compiler.compile()`, and then different engine entry points choose what to do with it. `render()` resolves the layout. `renderToString()` currently does not.

## **9.4 Example**

```js
import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

const engine = new VanillaBlade();

const html = await engine.renderToString("emails.welcome", {
  user: { name: "Ada" }
});

console.log(html);
```

This is the correct string-output pathway when you want execution through the Engine runtime rather than direct DOM mounting.

> **Warning**
>
> If you need fully layout-resolved HTML, `renderToString()` is not equivalent to `render()` in the current source. That difference should be designed around, not ignored.

---

# **10. Named View Loading Across SSR/CSR — AOT, JIT & Safety**

`Engine.js` delegates named view resolution to `ViewLoader.js`, and that loader is central to the module’s isomorphic story.

## **10.1 Safe canonicalization**

Before anything is imported or fetched, `normalizeViewName(input)`:

* trims,
* decodes encoded segments like `%2F`,
* converts backslashes to `/`,
* strips common extensions,
* converts dot notation to slashes,
* collapses repeated slashes,
* resolves `.` and `..`,
* and rejects characters outside a conservative allow-list.

That is both a convenience feature and a safety measure.

## **10.2 AOT-first strategy**

`loadView(name)` first checks `viewCache`, then tries the AOT path when enabled:

* AOT stays on unless `globalThis.__RAWNODE_VIEW_AOT__ === false`
* base path comes from `globalThis.__RAWNODE_VIEW_BASE__`
* versioning comes from `__RAWNODE_BUILD_ID__` or `$raw.build.id`
* candidate modules are `${viewBase}/${canonicalName}.js${v}` and `.mjs${v}`

If an imported module exposes `render` or `default` as a function, the loader caches and returns it.

## **10.3 JIT browser fallback**

If AOT cannot satisfy the request, the loader fetches one of:

* `.rnv`
* `.blade.rnv`
* `.blade.php`
* `.html`

from `/resources/views/${canonicalName}${ext}`, then runs `Lexer → Parser → Compiler`, rewrites the `export function render` declaration, and converts it to a callable function via `new Function(...)`.

## **10.4 Current-source nuance: JIT named views do not inherit engine compile options**

> **⚠️ Confirmed current-source behavior**

`Engine.compile()` creates the compiler like this:

```js
new Compiler(ast, {
  libPath: this.config.libPath,
  directives: VanillaBlade._directives
});
```

But `ViewLoader` JIT uses:

```js
const compiler = new Compiler(ast);
```

with no forwarded options at all.

That means:

| Path                                                    | Receives `config.libPath`? | Receives custom directives? |
| ------------------------------------------------------- | -------------------------- | --------------------------- |
| `engine.compile(rawTemplate)`                           | Yes                        | Yes                         |
| inline components compiled through `self.compile(html)` | Yes                        | Yes                         |
| named-view JIT via `loadView()`                         | No                         | No                          |

This matters a lot in SSR/CSR development environments, because a template that works through explicit engine compilation may behave differently when loaded as a named JIT view.

---

# **11. `importCode()` — Isomorphic Module Import Strategy**

The engine also has an isomorphic import helper for compiled template code.

## **11.1 Browser path**

When `window`, `URL`, and `Blob` are available, `importCode(jsCode)` creates a temporary Blob URL, imports it, then revokes the URL in a `finally` block.

## **11.2 Non-window path**

Otherwise it base64-encodes the code with `Buffer.from(jsCode)` and imports it through a `data:text/javascript;base64,...` URL.

## **11.3 Why this matters**

This is what lets the engine keep the same “compile raw template source into executable module code” story even when the environment changes. It does not make the entire module universally environment-agnostic, but it does make compiled-template import behavior intentionally cross-environment in design.

---

# **12. Hydration & SSR Examples**

# **12.1 Existing SSR markup + `hydrateDom()`**

```html
<div id="app">
  <button r-on:click="sayHi">Say hi</button>
</div>

<script type="module">
  import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

  const engine = new VanillaBlade();

  const ctx = await engine.hydrateDom(document.getElementById("app"), {
    sayHi() {
      console.log("Hello from hydrated DOM");
    }
  });

  console.log(ctx);
</script>
```

This is the simplest “server rendered the HTML; client binds behavior” path. No named view is loaded here.

---

# **12.2 Existing SSR markup + `hydrate()`**

```html
<div id="app">
  <input r-model="email">
  <button r-on:click="submit">Submit</button>
</div>

<script type="module">
  import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

  const engine = new VanillaBlade();

  await engine.hydrate(document.getElementById("app"), "forms.signup", {
    email: "ada@example.com",
    submit() {
      console.log("submit");
    }
  });
</script>
```

This is the named-view hydration path. It still loads the view module first, then binds behavior to the existing DOM in place.

---

# **12.3 String rendering with the layout caveat**

```js
import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

const engine = new VanillaBlade();

const html = await engine.renderToString("pages.home", {
  user: { name: "Ada" }
});

console.log(html);
```

This returns a string, but in the layout case it returns only the `content` section rather than a fully resolved layout document in the current implementation.

---

# **12.4 Raw template compilation + import in an isomorphic-friendly way**

```js
import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

const engine = new VanillaBlade();

const jsCode = await engine.compile(`
  <section>
    <h1>Hello {{ user.name }}</h1>
  </section>
`);

const mod = await engine.importCode(jsCode);
const mounted = await engine.render(mod.render, {
  user: { name: "Ada" }
});
```

This is the explicit compile/import route. It is different from named-view JIT loading and does inherit `config.libPath` and registered directives through `engine.compile()`.

---

# **13. Edge Cases & Gotchas**

## **13.1 `hydrate()` loads a view but does not re-execute it later in the method**

That is a current-source fact, not an interpretation. The loaded `viewFn` is not passed to `_executeView()` inside `hydrate()` after load time.

## **13.2 `hydrateDom()` is the cleanest SSR activation API**

If you already have the HTML and only want bindings, `hydrateDom()` is simpler than `hydrate()` because it avoids the extra `loadView(template)` step entirely.

## **13.3 `renderToString()` is layout-reduced**

Do not assume it produces the same final document structure as `render()`. It currently returns the `content` section only when the view reports a layout object.

## **13.4 `hydrateOLD()` uses the raw `data` object for `compileAll()`**

Modern paths use `viewProxy`. `hydrateOLD()` currently uses `data` in its post-morph compile step.

## **13.5 View-name normalization is strict by design**

Malformed or traversal-like names are normalized conservatively and may throw if they fail the allow-list check. That is an intended safety behavior in `ViewLoader.js`.

## **13.6 `render()` is browser-only even though parts of the module are isomorphic**

`render()` creates DOM nodes, uses `document.createElement("div")`, and mounts a component. So while `compile()` and `importCode()` have cross-environment design traits, `render()` itself is still browser runtime code.

---

# **14. Performance Notes**

## **14.1 Modern hydration is activation-first**

`hydrate()` and `hydrateDom()` prefer `RawNodeReactiveLiveDomAdapter` and do not rebuild HTML inside their method bodies. That is the key performance win for SSR activation in this module.

## **14.2 The Live DOM adapter is non-blocking by design**

Its defaults include `schedule: "microtask"`, and it carries a broader morph configuration with `budgetMs: 7` and `engine: "auto"` in its default config object. That design strongly suggests cooperative client activation rather than one giant synchronous rebinding pass.

## **14.3 `compileAll()` returns cleanup**

The fallback binder returns an `unbindAll()` function that disposes registry bindings, advanced directive disposers, page-transition hooks, and `disposeOnBind(root)`. This is especially relevant for legacy or custom hydration orchestration outside the main Engine pathways.

## **14.4 AOT named views avoid browser-side compiler work**

When `loadView()` resolves through AOT imports, the browser skips the fetch → lex → parse → compile → `new Function(...)` path entirely. That is the fastest named-view loading strategy present in the current module set.

---

# **15. Security & Safety Notes**

## **15.1 SSR payload parsing is permissive but not validating**

The constructor accepts both `{ ctx: ... }` and plain-object JSON payloads from `#__RAWNODE_STATE__`, and silently ignores malformed JSON. That is tolerant, but it also means this boot payload should be treated as trusted application-generated data, not arbitrary user content.

## **15.2 JIT named-view compilation executes fetched template code**

The JIT fallback in `ViewLoader` ultimately uses `new Function(...)` on generated compiler output. That is appropriate for trusted application templates, but it is not a sandbox for untrusted user-authored content.

## **15.3 Direct JS view strings are not auto-escaped**

Compiled templates have `{{ ... }}` escaping baked into compiler output, but hand-written view functions used with `render()` are plain strings and must call `ctx.escape(...)` explicitly when printing untrusted text. This matters in SSR and CSR alike.

## **15.4 Morph-based legacy hydration preserves focus/value intentionally**

The morph engine used by the legacy path defaults to `preserveFocus: true` and `preserveActiveValue: true`, which is a good safety/usability default for form-heavy UI updates.

---

# **16. Summary**

`Engine.js` supports a genuinely multi-mode isomorphic workflow:

* **constructor boot** reads SSR state and seeds the store
* **named views** resolve through safe canonicalization plus AOT/JIT loading
* **fresh client DOM** is produced by `render()` and fully layout-resolved
* **existing SSR DOM** is activated by `hydrate()` or `hydrateDom()` without a full HTML replacement path in those methods
* **legacy morph hydration** remains available through `hydrateOLD()`
* **string output** comes from `renderToString()`, with the important current limitation that layout results are reduced to the `content` section only

The single most important rule from this chapter is:

> **In `Engine.js`, SSR and hydration are not one thing. `render()` builds, `hydrate()` / `hydrateDom()` activate, `hydrateOLD()` morphs reactively, and `renderToString()` serializes.**

Reply: **“Begin Chapter 9”** to continue.

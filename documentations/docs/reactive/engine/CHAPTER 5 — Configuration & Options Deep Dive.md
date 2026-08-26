# **RawNode Reactive — Engine.js Documentation**

## **CHAPTER 5 — Configuration & Options Deep Dive**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter answers a deceptively important question:

## **What is actually configurable in `Engine.js`, and what only looks configurable?**

`VanillaBlade` accepts a `config` object, but the real constructor-level surface is intentionally small. In the supplied `Engine.js`, only a handful of keys are read directly: `store`, `libPath`, `components`, `dev`, and `debug`. Many other behaviors that affect the engine—server-state bootstrapping, AOT/JIT view loading, build-versioning, and some dev logging—come from **runtime globals** or **fixed internal defaults**, not from `new VanillaBlade(config)`.

That distinction matters in real projects. It tells you which knobs belong in application boot code, which belong in SSR markup, which belong in a shared store object, and which are hardcoded inside the engine today.

---

# **2. What Counts as “Configuration” in This Module?**

The easiest way to understand `Engine.js` configuration is to split it into four layers.

| Layer                   | How it is provided                      | Is it real `Engine.js` config? | Examples                                                            |
| ----------------------- | --------------------------------------- | ------------------------------ | ------------------------------------------------------------------- |
| Constructor config      | `new VanillaBlade(config)`              | **Yes**                        | `store`, `libPath`, `components`, `dev`, `debug`                    |
| Runtime globals         | `globalThis`, `window`, SSR script tags | **No**                         | `__RAW_STATE__`, `__RAWNODE_STATE__`, `__RAWNODE_VIEW_BASE__`       |
| Per-call inputs         | method arguments                        | **No**                         | `render(template, data)`, `hydrate(container, template, data)`      |
| Fixed internal defaults | hardcoded inside source                 | **No**                         | template cache size, hydration schedule, wrapper container behavior |

This is not interpretation-by-convention; it is what the source does. The constructor reads SSR state, cache policy, and `config.store`; `compile()` reads `config.libPath`; `renderComponent()` reads `config.components`; and only the component-error branch checks `config.dev` or `config.debug`. View loading behavior beyond that is controlled by `ViewLoader.js`, which reads globals such as `__RAWNODE_VIEW_AOT__`, `__RAWNODE_VIEW_BASE__`, `__RAWNODE_BUILD_ID__`, and `$raw.dev.enabled`.

> **Note**
>
> In the supplied code, everything else you place on `config` is simply stored on `this.config` and ignored by `Engine.js` itself unless another dependency reads it through some indirect path. There is no hidden options parser in this file.

---

# **3. Confirmed Constructor Options**

## **3.1 Supported `config` keys**

| Option       | Type      | Default                         | Used by                                           | What it changes                                   |
| ------------ | --------- | ------------------------------- | ------------------------------------------------- | ------------------------------------------------- |
| `store`      | `object`  | engine-created default store    | constructor, render/hydrate flows, helper lookups | Store injection and server-state merge behavior   |
| `libPath`    | `string`  | delegated to `Compiler` default | `compile()`                                       | Library import base for engine-driven compilation |
| `components` | `object`  | absent                          | `renderComponent()`                               | Inline component template resolution              |
| `dev`        | `boolean` | falsy                           | component error rendering                         | Shows verbose component error HTML                |
| `debug`      | `boolean` | falsy                           | component error rendering                         | Same practical effect as `dev` here               |

These are the only confirmed config keys read directly inside `Engine.js`. `store` is consumed during constructor bootstrapping, `libPath` is forwarded into `Compiler`, `components` is consulted during inline component resolution, and `dev` / `debug` are only checked in the component-render error path.

## **3.2 Unsupported-but-harmless extra keys**

You can technically put more keys on `config`, because the constructor stores the whole object as `this.config`. But `Engine.js` itself does not inspect other keys. That means extra fields are only useful if you read them in your own code or if a downstream custom extension inspects `engine.config` explicitly.

---

# **4. `config.store`**

## **4.1 What `store` is for**

`config.store` lets you bring your own shared store/cache object instead of using the engine’s built-in minimal default store. During construction, the engine assigns `this.store = config.store` and merges server-hydrated state into `store.cache` only for keys that are not already present. If no store is provided, the engine creates a default one with `cache: createCache()` plus a convenience `get(k)` method, then seeds that cache from server state unconditionally.

## **4.2 Minimum contract for a custom store**

From the perspective of `Engine.js`, a custom store must support the following:

| Member                        | Required?               | Why                                                                           |
| ----------------------------- | ----------------------- | ----------------------------------------------------------------------------- |
| `store.cache.has(key)`        | Yes                     | constructor checks whether server-state keys already exist                    |
| `store.cache.set(key, value)` | Yes                     | constructor merges server state into the cache                                |
| `store.cache.get(key)`        | Yes                     | helpers such as `old()`, `hasError()`, and `getError()` read from the cache   |
| `store.get(key)`              | No for Engine.js itself | provided by the default store, but not required by documented engine behavior |

This contract is grounded directly in the constructor and helper code. The constructor uses `cache.has()` and `cache.set()`, while `_setupEnv()` reads `self.store.cache.get("old")` and `self.store.cache.get("errors")`. The engine-created default store includes a top-level `get(k)` convenience, but the helper runtime itself reads from `store.cache`, not `store.get()`.

## **4.3 How server-state merging works**

The merge rule is intentionally asymmetric:

* with a **custom store**, server state only fills missing keys;
* with the **default store**, server state is written into the new cache directly because the store starts empty.

That means a pre-populated application store wins over SSR payloads for overlapping keys, while the engine-created store behaves like a fresh SSR seed. This is a very good default for applications that keep long-lived client state and only want server payloads to backfill missing data.

## **4.4 Where the store is used at runtime**

Once the store exists, the engine injects it into render and hydration flows by assigning `data.$store = this.store`, and the helper environment uses it for `old()`, `hasError()`, and `getError()`. In other words, `store` is not only a boot-time dependency; it is part of the view runtime contract too.

## **4.5 Minimal custom store example**

```js
import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

const backing = new Map();

const store = {
  cache: {
    has(key) {
      return backing.has(key);
    },
    get(key) {
      return backing.get(key);
    },
    set(key, value) {
      backing.set(key, value);
    }
  }
};

const engine = new VanillaBlade({ store });
```

This is enough for the engine’s own constructor and helper runtime. It is the smallest custom-store shape that matches the code-paths documented above.

## **4.6 Recommended store preset**

For most real applications, the safest choice is to pass a store whose `cache` is already backed by RawNode’s `createCache()` or a compatible abstraction. That gives you the same `get` / `set` / `has` semantics the engine expects, while keeping your application state unified across views, hydration, models, and other subsystems.

> **Warning**
>
> A custom store that omits `cache.has`, `cache.get`, or `cache.set` will fail in constructor or helper code. This is not optional behavior in the current implementation.

---

# **5. `config.libPath`**

## **5.1 What it does**

`config.libPath` is forwarded into `new Compiler(ast, { libPath: this.config.libPath, directives: ... })` inside `engine.compile()`. The compiler itself defaults `options.libPath` to `'/libs'` when the engine does not provide one. So the engine-level meaning is simple:

* set `config.libPath` when you want engine-driven compilation to emit imports relative to a custom library base;
* omit it when the compiler’s default `'/libs'` is correct for your runtime layout.

## **5.2 What it does *not* do**

A very important limitation:

## **`config.libPath` does not affect JIT named-view compilation inside `ViewLoader.js`.**

When `loadView()` falls back to browser-side JIT compilation, it constructs `new Compiler(ast)` with no options object at all. That means the JIT path uses the compiler’s own default `'/libs'`, not `engine.config.libPath`. By contrast, inline component templates *do* inherit `config.libPath`, because inline components are compiled through `self.compile(html)`, which is the engine method that forwards the config option.

This is one of the most useful configuration facts in the whole module, because it explains why a `libPath` override may work for raw template compilation and inline components but appear to do nothing for `render("pages.home")` in JIT mode.

## **5.3 Example**

```js
import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

const engine = new VanillaBlade({
  libPath: "/resources/assets/js/reactive/libs"
});

const jsCode = await engine.compile(`
  <section>
    <h1>Hello {{ user.name }}</h1>
  </section>
`);

console.log(jsCode);
```

This is the right place to use `libPath`: engine-driven compilation that you control directly.

> **Note**
>
> Treat `libPath` as a **compile-time wiring option**, not a global engine mode switch. It is narrow by design in the supplied code.

---

# **6. `config.components`**

## **6.1 What it is**

`config.components` is an **inline component registry**. When the engine needs to render a component, it checks this registry before falling back to file-based `loadView()` resolution. If an inline template is found, the engine runs it through the style scoper, injects any generated CSS, compiles the processed HTML, imports the generated module code, and then executes the resulting component view function.

That means `config.components` values are treated as **template source**, not prebuilt component factories. The engine passes them through `self.scoper.process(...)`, then `self.compile(...)`, then `self.importCode(...)`.

## **6.2 Lookup strategy**

The engine checks up to four key forms when resolving an inline component:

| Lookup step                   | Meaning                                                    |
| ----------------------------- | ---------------------------------------------------------- |
| raw name                      | whatever was originally passed in                          |
| normalized fallback view name | raw name with dots/slashes normalized                      |
| canonical component view name | `components/<bare-name>`                                   |
| bare component name           | stripped of `x-`, `components/`, or `components.` prefixes |

This is the behavior encoded by `__rawName`, `__fallbackViewName`, `__componentBare`, and `__componentViewName`, followed by the `__getInlineComponent(...)` lookup sequence. That makes `config.components` flexible enough to accept both terse keys like `alert` and canonical keys like `components/chat/user-chat`.

## **6.3 File fallback behavior**

If no inline component template is found, the engine tries file-backed component views next. It prefers the canonical `components/...` candidate first, then falls back to the raw normalized view path for directive-based component flexibility. If neither resolves, it throws a component-not-found error and then enters the component error handler described later in this chapter.

## **6.4 Recommended key styles**

The engine accepts several shapes, but two styles are the most predictable:

* **bare names** for small local component libraries, such as `alert`
* **canonical component paths** for larger libraries, such as `components/chat/user-chat`

Both styles map cleanly to the actual lookup algorithm, and both remain understandable when the component set grows.

## **6.5 Example: inline component library**

```js
import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

const engine = new VanillaBlade({
  components: {
    alert: `
      <div class="alert alert-{{ kind }}">
        <strong>{{ title }}</strong>
        <div>{{ $slot }}</div>
      </div>
    `,
    "components/card": `
      <article class="card">
        <h2>{{ heading }}</h2>
        <div>{{ $slot }}</div>
      </article>
    `
  }
});

const view = async (ctx) => `
  <main>
    ${await ctx.renderComponent("alert", {
      kind: "success",
      title: "Saved"
    }, {}, "Profile updated")}
  </main>
`;

const mounted = await engine.render(view, {});
document.body.appendChild(mounted);
```

This example matches the real pipeline: inline component template lookup, style scoping, engine compilation, dynamic import, and then component execution.

> **Tip**
>
> `config.components` is an excellent fit for documentation sites, small design systems, sandbox environments, and situations where you want component portability without separate view files.

> **Warning**
>
> Do not treat `config.components` values as JavaScript component objects or render functions in this module. The engine treats them as template source and sends them through the compilation pipeline.

---

# **7. `config.dev` and `config.debug`**

## **7.1 What they change**

In the supplied `Engine.js`, `config.dev` and `config.debug` are only consulted in **one place**: the `catch` branch of `renderComponent()`. If either flag is truthy, or the hostname is `localhost` / `127.0.0.1`, component failures render an escaped `<details>` block showing the component name and error details. In production-like mode, the component error path returns an empty string instead of exposing the failure to end users.

So the real meaning is:

* `dev: true` → visible component error details
* `debug: true` → same practical effect here
* localhost → implicit dev mode even without those flags

## **7.2 What they do *not* change**

These flags do **not** configure the following in `Engine.js`:

* template cache policy
* hydration schedule
* named-view AOT/JIT selection
* ViewLoader dev logging

That last point is easy to miss. `ViewLoader.js` uses `globalThis.$raw?.dev?.enabled` for its JIT log message, not `engine.config.dev`. So `new VanillaBlade({ dev: true })` enables component error HTML, but it does not automatically turn on `[ViewLoader] Compiled JIT view: ...` logging by itself.

## **7.3 Example**

```js
import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

const engine = new VanillaBlade({
  dev: true
});
```

This is enough to make component render failures visible as escaped HTML diagnostics in non-localhost environments too.

> **Note**
>
> `dev` and `debug` are effectively aliases in this file. There is no separate “verbose mode” branch for one versus the other inside `Engine.js`.

---

# **8. Runtime Inputs That Affect the Engine But Are Not Constructor Options**

## **8.1 SSR state sources**

The engine constructor reads server state from two places:

| Source                                                    | Purpose                   | Priority |
| --------------------------------------------------------- | ------------------------- | -------- |
| `globalThis.__RAW_STATE__`                                | legacy global SSR payload | first    |
| `<script id="__RAWNODE_STATE__" type="application/json">` | preferred SSR/CSR payload | second   |

For the preferred JSON script, the engine accepts either a wrapped `{ ctx: { ... } }` shape or a plain object payload. Invalid JSON is ignored silently in the current implementation.

### **Example**

```html
<script type="application/json" id="__RAWNODE_STATE__">
{
  "ctx": {
    "old": { "email": "ada@example.com" },
    "errors": { "email": ["Email is required"] }
  }
}
</script>
```

This does not go into `config`; it is runtime boot input consumed by the constructor itself.

## **8.2 ViewLoader globals**

When the engine resolves named views, `loadView()` reads several globals:

| Global                  | Meaning                                             |
| ----------------------- | --------------------------------------------------- |
| `__RAWNODE_VIEW_AOT__`  | disables AOT only when explicitly set to `false`    |
| `__RAWNODE_VIEW_BASE__` | base directory for precompiled `.js` / `.mjs` views |
| `__RAWNODE_BUILD_ID__`  | version string appended as `?v=...`                 |
| `$raw.build.id`         | fallback build id                                   |
| `$raw.dev.enabled`      | enables JIT compile log output in `ViewLoader`      |

These are not constructor options, but they materially affect `render("view.name")`, `hydrate(container, "view.name")`, and `renderToString("view.name")`, because all three eventually rely on `loadView()` for named-view resolution.

### **Example**

```html
<script>
  window.__RAWNODE_VIEW_BASE__ = "/build/abc123/views";
  window.__RAWNODE_BUILD_ID__ = "abc123";
  window.__RAWNODE_VIEW_AOT__ = true;

  window.$raw = {
    dev: { enabled: true },
    build: { id: "abc123" }
  };
</script>
```

This is the right layer for AOT/JIT view-loading configuration. It does not belong inside `new VanillaBlade(config)`.

---

# **9. Internal Defaults and Non-Configurable Behavior**

## **9.1 Fixed template-cache setup**

`Engine.js` hardcodes its `templateCache` creation like this:

* `maxSize: 500`
* `ttl: 0`
* `persist: { driver: "idb", key: "blade_tpl_v2" }`

There is no constructor option in `Engine.js` to override these values today.

## **9.2 Important cache-shape mismatch**

> **⚠️ Needs verification**

The cache intent in `Engine.js` is clear, but the supplied `createCache()` API documents `persist` as a **boolean** and `persistKey` as the actual namespace field. In `createCache()`, the persistence policy is normalized with `persist: !!_opts.persist` and `persistKey: _opts.persistKey || "rnr-cache"`. That means the object-shaped `persist: { driver: "idb", key: "blade_tpl_v2" }` passed by `Engine.js` is truthy, but `createCache()` itself does not read that object as a structured `{ driver, key }` config payload in the supplied code. So `maxSize: 500` and `ttl: 0` are unambiguous, but the exact effective persistence namespace/driver for `templateCache` is not perfectly aligned at the call site based on the code shown here.

That is not a guess; it is a genuine cross-module configuration mismatch visible in the provided source. It may still work acceptably in practice, but the exact persistence semantics deserve verification in the full application runtime.

## **9.3 Default store-cache policy**

When you do **not** provide `config.store`, the engine builds its default store with `cache: createCache()` and no options. In the supplied `createCache()` implementation, that means defaults such as:

* `ttl: 0`
* `dedupeInterval: 200`
* `schedule.mode: "microtask"`
* `schedule.sliceMs: 7`
* `persist: false`
* `maxSize: 1000`
* `evictOnInit: true`

So the engine has **two different cache defaults** in play:

* the fixed template cache for compiled templates
* the default store cache created when no custom store is passed

## **9.4 Fixed hydration scheduling**

Both modern hydration methods use a hardcoded microtask schedule:

* `hydrate()` passes `{ schedule: 'microtask' }`
* `hydrateDom()` passes `{ schedule: "microtask" }`

There is no constructor option in `Engine.js` to change that schedule today.

This is one of the clearest examples of a runtime behavior that looks like it might be configurable but is not, at least in this module revision.

---

# **10. Recommended Presets**

These are not invented APIs. They are practical combinations of the real options and runtime inputs documented above.

## **10.1 Preset: local component debugging**

```js
const engine = new VanillaBlade({
  dev: true,
  components: {
    alert: `<div class="alert">{{ $slot }}</div>`
  }
});

globalThis.$raw = {
  dev: { enabled: true }
};
```

Use this when you want both:

* visible component error HTML from `Engine.js`
* JIT compile logs from `ViewLoader.js`

## **10.2 Preset: production AOT views**

```html
<script>
  window.__RAWNODE_VIEW_BASE__ = "/build/abc123/views";
  window.__RAWNODE_BUILD_ID__ = "abc123";
  window.__RAWNODE_VIEW_AOT__ = true;
</script>
```

```js
const engine = new VanillaBlade({
  store
});
```

Use this when named views should resolve through precompiled AOT modules first, with build-version query strings attached automatically.

## **10.3 Preset: inline component library**

```js
const engine = new VanillaBlade({
  components: {
    alert: `<div class="alert">{{ $slot }}</div>`,
    "components/card": `<article class="card">{{ $slot }}</article>`
  }
});
```

Use this when component definitions should live next to application boot code instead of separate view files.

## **10.4 Preset: SSR form pages with old/errors support**

```html
<script type="application/json" id="__RAWNODE_STATE__">
{
  "ctx": {
    "old": { "email": "ada@example.com" },
    "errors": { "email": ["Email is required"] }
  }
}
</script>
```

```js
const engine = new VanillaBlade();
```

Use this when server-rendered pages need `old()`, `hasError()`, and `getError()` to be available immediately without additional bootstrapping code.

---

# **11. Common Configuration Mistakes**

## **11.1 Assuming `dev` turns on every kind of debug behavior**

It does not. In this file, `dev` / `debug` only affect component error HTML. `ViewLoader` logging uses `$raw.dev.enabled` instead.

## **11.2 Assuming `libPath` affects named JIT views**

It does not. Named JIT views are compiled inside `ViewLoader.js` with `new Compiler(ast)` and no forwarded `libPath`. `libPath` only affects engine-driven compilation paths such as `compile()` and inline components that route through `self.compile(html)`.

## **11.3 Passing a custom store without a real cache API**

The constructor and helper runtime require `cache.has`, `cache.set`, and `cache.get`. A plain object without those methods is not enough for the documented engine behavior.

## **11.4 Treating `config.components` values as component factories**

The engine treats them as template source and compiles them. Supplying already-built component objects is not what this path is written for.

## **11.5 Expecting template-cache persistence to be cleanly configurable**

It is not constructor-configurable in `Engine.js`, and the supplied call shape does not perfectly match the documented `createCache()` option contract. Verify persistence behavior before relying on `blade_tpl_v2` as the effective namespace in production workflows.

---

# **12. Summary**

The real configuration story of `Engine.js` is disciplined and compact:

* **true constructor options**: `store`, `libPath`, `components`, `dev`, `debug`
* **external runtime inputs**: SSR payload globals and `ViewLoader` globals
* **fixed internal defaults**: template-cache policy, default store-cache policy, hydration schedule

The most important practical takeaways are these:

1. **`store` is the main integration point** if you want shared application state and predictable SSR backfilling.
2. **`libPath` is narrower than it first appears**; it does not govern ViewLoader’s named JIT path.
3. **`components` is a template registry**, not a component factory registry.
4. **`dev` / `debug` only change component error output** in this module revision.
5. **Several important behaviors are not constructor-configurable at all**, especially hydration scheduling and the engine’s internal template-cache setup.

Reply: **“Begin Chapter 6”** to continue.

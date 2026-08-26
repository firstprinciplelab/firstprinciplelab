# **RawNode Reactive — Engine.js Documentation**

## **CHAPTER 11 — Debugging & Troubleshooting**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

Debugging `resources/assets/js/reactive/core/Engine.js` is mostly about identifying **which pipeline stage failed**.

The engine has several distinct phases:

1. construction and server-state seeding
2. template compilation
3. dynamic code import
4. named view loading
5. proxy/context setup
6. helper environment setup
7. view execution
8. layout resolution
9. component rendering
10. DOM mounting
11. hydration / directive binding

Each phase has different symptoms and different fixes. A failure in `loadView()` looks very different from a failure in `renderComponent()`, and a hydration issue is not the same as a compiler issue. The module’s source helps here because it logs several key failure points directly: view load errors, layout errors, include errors, component errors, view mount errors, hydration warnings, and the constructor boot message. 

This chapter gives you a practical debugging playbook for production and development work.

---

# **2. Debugging Mental Model**

When something breaks, ask one question first:

## **“Did the engine fail before HTML existed, while HTML was being produced, or after HTML already existed?”**

That divides almost every issue into one of three categories.

| Category               | Typical failing area                                     | Common symptoms                                                              |
| ---------------------- | -------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Before HTML exists     | `loadView()`, `compile()`, `importCode()`                | missing view, syntax error, invalid view name, failed dynamic import         |
| While HTML is produced | `_executeView()`, helpers, includes, components, layouts | blank partials, layout errors, component error details, wrong context values |
| After HTML exists      | `mount()`, `hydrate()`, `hydrateDom()`, `compileAll()`   | DOM appears but events/models/directives do not work                         |

That model matches the source structure. `compile()` produces JS code, `loadView()` produces callable view functions, `_executeView()` normalizes execution, `render()` mounts fresh DOM, and `hydrate()` / `hydrateDom()` activate existing DOM through the Live DOM adapter or `compileAll()` fallback.   

---

# **3. Built-In Logging Signals**

`Engine.js` does not expose a formal logger API, but it does emit useful console output.

## **3.1 Engine lifecycle logs**

| Console output                                              | Where it comes from         | Meaning                                                               |
| ----------------------------------------------------------- | --------------------------- | --------------------------------------------------------------------- |
| `⚡ VanillaBlade Engine v3 (Isomorphic) Initialized`         | constructor                 | A `VanillaBlade` instance was created                                 |
| `💧 Hydrating view: ...`                                    | `hydrate()`                 | Named-view hydration started                                          |
| `LiveDomAdapter not found. Falling back to manual compile.` | `hydrate()` fallback branch | Hydration is using `compileAll()` instead of the Live DOM adapter     |
| `View Load Error:`                                          | `render()` view-load catch  | `render()` could not resolve or accept the template input             |
| `Layout '<name>' failed:`                                   | `render()` layout catch     | The child view returned layout metadata, but layout resolution failed |
| `Include error '<view>':`                                   | `__env.include()` catch     | A partial/include failed to load or execute                           |
| `Component error '<name>':`                                 | `renderComponent()` catch   | Component lookup, compilation, import, or execution failed            |
| `View Mount Error:`                                         | `render()` mount `onError`  | The component bridge failed while mounting the generated view         |

These logs are directly present in the current `Engine.js` implementation. 

## **3.2 ViewLoader development log**

`ViewLoader.js` can also log:

```txt
[ViewLoader] Compiled JIT view: <canonicalName>
```

That log appears only when `globalThis.$raw?.dev?.enabled` is truthy. It is not controlled by `new VanillaBlade({ dev: true })`. `dev` / `debug` in `Engine.js` affect component error rendering, while `$raw.dev.enabled` affects this ViewLoader JIT log.  

### **Example**

```html
<script>
  window.$raw = {
    dev: { enabled: true },
    build: { id: "dev" }
  };
</script>
```

```js
const engine = new VanillaBlade({ dev: true });
```

This enables:

* visible component error details from the engine
* JIT compile logs from `ViewLoader`

---

# **4. Fast Inspection Checklist**

When debugging a page, inspect these things first.

## **4.1 Confirm the engine was created**

```js
const engine = new VanillaBlade();

console.log(engine.config);
console.log(engine.store);
console.log(engine.templateCache);
```

The constructor always stores `config`, creates `templateCache`, creates or adopts `store`, seeds server state, and creates `scoper`. 

## **4.2 Confirm the returned render container is mounted**

```js
const mounted = await engine.render("pages.home", data);

console.log(mounted.tagName); // usually "DIV"
console.log(mounted.getAttribute("data-rnr-mounted"));
```

Successful `render()` sets `data-rnr-mounted="true"` on the wrapper container before returning it. 

## **4.3 Confirm hydration marked the existing container**

```js
await engine.hydrateDom(document.getElementById("app"), data);

console.log(document.getElementById("app").getAttribute("data-rnr-mounted"));
```

`hydrateDom()` always sets `data-rnr-mounted="true"` before returning the proxy context. In contrast, `hydrate()` sets that attribute only in the Live DOM adapter branch in the current implementation. 

## **4.4 Confirm helpers exist**

```js
const data = {};

const mounted = await engine.render((ctx) => {
  console.log(typeof ctx.asset);
  console.log(typeof ctx.escape);
  console.log(typeof ctx.renderComponent);

  return `<p>debug</p>`;
}, data);
```

The proxy exposes helper names from `data.__env`, and `_setupEnv()` installs helpers like `asset`, `old`, `hasError`, `getError`, `escape`, `json`, `include`, `renderComponent`, and `docsCode`. 

## **4.5 Confirm directive binding happened**

For hydration or fallback binding issues, inspect whether directive attributes were removed or whether `_rnr_bound` / shorthand-normalization flags appeared. `compileAll()` normalizes shorthands once, mounts advanced directives, delegates to the directive registry, optionally attaches page transitions, handles legacy `r-on` / `r-bind`, and returns an `unbindAll()` cleanup function. 

---

# **5. Troubleshooting Matrix**

## **5.1 View loading and rendering**

| Symptom                                                         | Likely cause                                                               | Fix                                                                                                               |
| --------------------------------------------------------------- | -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `Error loading view: pages.home` appears in the DOM             | `render("pages.home")` could not load the named view                       | Check normalized view path, AOT globals, and fallback files under `/resources/views/pages/home.*`                 |
| Console shows `View Load Error:`                                | `template` was an invalid type or `loadView()` rejected                    | Pass a function or valid string view name to `render()`                                                           |
| `render("<h1>Hello</h1>")` does not render HTML                 | Strings passed to `render()` are treated as view names                     | Use `compile()` + `importCode()` for raw template source                                                          |
| View works through `engine.compile()` but not as named JIT view | ViewLoader JIT does not receive engine `libPath` or custom directive map   | Use AOT compilation or avoid relying on engine-time directives in named JIT views                                 |
| View name throws `Invalid view name`                            | `normalizeViewName()` rejected unsafe characters                           | Use conservative names with letters, numbers, `_`, `-`, `.`, and `/`                                              |
| AOT view is ignored and JIT fallback runs                       | `__RAWNODE_VIEW_BASE__` missing, AOT disabled, or import candidates failed | Set `window.__RAWNODE_VIEW_BASE__`, keep `__RAWNODE_VIEW_AOT__ !== false`, and verify `.js` / `.mjs` build output |

`render()` treats strings as named views, and `ViewLoader.js` canonicalizes names, checks `viewCache`, tries AOT imports, then fetches and compiles JIT templates.  

---

## **5.2 Compilation and custom directives**

| Symptom                                                                    | Likely cause                                                                  | Fix                                                                                  |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Custom directive output is missing                                         | Directive was registered after compilation                                    | Call `VanillaBlade.directive(...)` before `engine.compile(...)`                      |
| Custom directive works in literal compiled template but not named JIT view | `ViewLoader` JIT creates `new Compiler(ast)` without the engine directive map | Precompile through AOT or compile the template through `engine.compile()`            |
| Template interpolation renders unexpectedly as text                        | Lexer treated malformed interpolation as plain text                           | Check for missing closing `}}` or `!!}`                                              |
| Raw HTML appears where escaped text was expected                           | Template used `{!! ... !!}` or direct JS view inserted raw string             | Use `{{ ... }}` in compiled templates or call `ctx.escape(...)` manually in JS views |

`Engine.compile()` passes `VanillaBlade._directives` into `Compiler`; `ViewLoader` JIT does not. The lexer also treats unterminated interpolation as text rather than throwing immediately.   

---

## **5.3 Context, signals, and data**

| Symptom                                                  | Likely cause                                                                | Fix                                                                                       |
| -------------------------------------------------------- | --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| A normal function was not called automatically in a view | `createProxy()` unwraps only signals and computeds, not arbitrary functions | Call ordinary functions explicitly                                                        |
| Signal value appears stale or unexpected                 | Data was not passed through the proxy path you expected                     | Use `render()`, `hydrate()`, or `hydrateDom()` normally so `createProxy(data)` is created |
| `$store` is missing or unexpected                        | Store not provided or data object altered manually                          | Use `new VanillaBlade({ store })` or rely on constructor-created default store            |
| `old()` or `getError()` returns fallback                 | Store cache lacks `old` / `errors`, or key path is missing                  | Seed `#__RAWNODE_STATE__` or set values in `store.cache`                                  |
| `old()` falls back for `""`, `0`, or `false`             | Current helper uses logical-OR fallback                                     | Avoid relying on falsy old-input values as preserved values in this revision              |

The proxy unwraps functions with `.set` as signals and functions with `._isComputed === true` as computeds. It exposes `$store` and helper names from `__env`, and `_setupEnv()` reads `old` / `errors` from `self.store.cache`. 

---

## **5.4 Components, slots, and attributes**

| Symptom                                        | Likely cause                                                                   | Fix                                                                                  |
| ---------------------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| Component renders nothing in production        | `renderComponent()` caught an error and production mode returned `""`          | Enable `dev: true` or test on localhost to see the diagnostic block                  |
| Console shows `Component error '<name>':`      | Inline lookup, file-backed lookup, compilation, import, or execution failed    | Check component name normalization and `config.components` keys                      |
| `<x-button disabled>` does not pass `disabled` | Component prop parser captures quoted or dynamic attrs, not bare boolean attrs | Use `disabled="true"` or call `renderComponent()` manually with `{ disabled: true }` |
| `$title` / `hasTitle` is missing               | Named slot was empty or not captured under the expected name                   | Check `<x-slot name="title">...</x-slot>` syntax and non-empty content               |
| Prop named `title` appears overwritten         | Named slot aliases are assigned after props                                    | Avoid naming collisions between props and named slots                                |
| `$attributes` prints strange output            | Attribute values include unsupported types or invalid attribute names          | Use strings, booleans, arrays/objects for class/style, and safe attribute names      |

`renderComponent()` checks inline templates in several key forms, falls back to file-backed component views, creates `AttributesBag`, wraps slots with safe HTML, exposes named slot aliases, then executes the component through `_executeView()`. 

---

## **5.5 Layouts and sections**

| Symptom                                                  | Likely cause                                                                    | Fix                                                                                                        |
| -------------------------------------------------------- | ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Browser render shows `Layout error: layouts.app`         | Layout view failed to load or execute                                           | Verify layout view name and AOT/JIT availability                                                           |
| `renderToString()` returns only content, not full layout | Current implementation returns only `sections["content"]` for layout metadata   | Use `render()` for layout-resolved browser output, or add a custom SSR layout-resolution wrapper           |
| `@parent` output is wrong                                | Section/yield parent-token replacement did not receive expected section content | Confirm section names and layout yield names match exactly                                                 |
| Layout has helpers missing                               | Layout context did not receive expected data                                    | Remember `render()` creates `layoutCtx` inheriting from `viewProxy`, then injects `__sections` and `__env` |

The compiler returns `{ layout, sections }` when a layout is set. `render()` resolves layouts, but `renderToString()` returns only the content section for layout metadata in the current source.  

---

## **5.6 Hydration and directives**

| Symptom                                             | Likely cause                                                          | Fix                                                                                 |
| --------------------------------------------------- | --------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| SSR HTML appears, but clicks/models do nothing      | Hydration did not run, adapter missing, or fallback binding failed    | Call `hydrateDom()` or `hydrate()` and inspect console warnings                     |
| `hydrate()` logs fallback warning                   | `window.RawNodeReactiveLiveDomAdapter` is missing                     | Ensure `liveDomAdapter.js` is loaded globally or use fallback knowingly             |
| `hydrate()` does not mark container as mounted      | Current fallback branch does not set `data-rnr-mounted`               | Use `hydrateDom()` or set your own marker after fallback if needed                  |
| `hydrate()` loads a view but does not update markup | Current method loads view but does not execute it into HTML           | Use `render()` for fresh DOM generation or `hydrateOLD()` for legacy morph behavior |
| `@click` / `:value` shorthands fail in existing DOM | Shorthand normalization did not run or root already marked normalized | Use `compileAll()` / hydration path on the correct root                             |
| Events duplicate after repeated manual binding      | Lower-level `compileAll()` was called repeatedly without cleanup      | Keep and call the disposer returned by `compileAll()` when using it directly        |

`hydrate()` and `hydrateDom()` activate existing DOM through `RawNodeReactiveLiveDomAdapter` or fallback to `compileAll()`. `compileAll()` returns a cleanup function, but the high-level engine hydration methods do not return that cleanup.   

---

# **6. Debugging by Pipeline Stage**

# **6.1 Constructor and SSR state**

## **What to inspect**

```js
const engine = new VanillaBlade();

console.log(engine.store.cache.get("old"));
console.log(engine.store.cache.get("errors"));
```

## **Common causes**

* `#__RAWNODE_STATE__` script is missing
* JSON is invalid and silently ignored
* payload shape is not `{ ctx: { ... } }` or a plain object
* custom store already had the key, so constructor did not overwrite it

The constructor checks legacy `globalThis.__RAW_STATE__` first, then preferred `#__RAWNODE_STATE__`, then merges server keys into a provided store only when the cache does not already contain the key. 

## **Fix**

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

Use valid JSON and place the script before creating the engine instance.

---

# **6.2 Named view loading**

## **What to inspect**

```js
window.$raw = {
  dev: { enabled: true },
  build: { id: "dev" }
};

window.__RAWNODE_VIEW_BASE__ = "/build/dev/views";
window.__RAWNODE_VIEW_AOT__ = true;
```

Then call:

```js
const mounted = await engine.render("pages.home", data);
```

## **Common causes**

* the view name normalizes differently than expected
* the AOT file is not at `${viewBase}/${canonicalName}.js`
* `__RAWNODE_VIEW_AOT__` is explicitly `false`
* fallback view file does not exist under `/resources/views`
* view name contains invalid characters

`ViewLoader` normalizes names and tries AOT `.js` / `.mjs` modules before JIT fallback files such as `.rnv`, `.blade.rnv`, `.blade.php`, and `.html`. 

## **Fix**

Prefer canonical names:

```js
await engine.render("pages.home", data);
// resolves conceptually to pages/home
```

Avoid passing filenames with odd characters. Let `normalizeViewName()` handle dot-to-slash conversion.

---

# **6.3 Literal template compilation**

## **What to inspect**

```js
const source = `<h1>{{ user.name }}</h1>`;

const jsCode = await engine.compile(source);
console.log(jsCode);

const mod = await engine.importCode(jsCode);
console.log(mod.render);
```

## **Common causes**

* custom directive registered after `compile()`
* invalid generated JS
* import environment lacks `Blob` / `URL` and also lacks suitable `Buffer`
* raw source accidentally passed to `render()` instead of `compile()`

`importCode()` uses Blob URLs in browsers and a base64 `data:` import path otherwise. 

## **Fix**

```js
VanillaBlade.directive("upper", (expr) => `String(${expr}).toUpperCase()`);

const jsCode = await engine.compile(`@upper(name)`);
const mod = await engine.importCode(jsCode);
const mounted = await engine.render(mod.render, { name: "Ada" });
```

Register first, compile second, render third.

---

# **6.4 View execution**

## **What to inspect**

```js
const result = await engine._executeView((ctx) => {
  console.log(ctx);
  return `<p>${ctx.escape(ctx.name)}</p>`;
}, {
  name: "Ada",
  __env: {
    escape: (v) => String(v)
  }
});

console.log(result);
```

`_executeView()` calls the view, awaits Promises, then calls and awaits a returned function when the first result is a function. This is why compiler-shaped views and direct JS functions both work. 

## **Common causes**

* view returns a function that throws
* view returns an object unexpectedly
* compiled view depends on a helper that was not installed
* direct JS view forgets to escape output

## **Fix**

Use the public render path unless you are intentionally testing engine internals:

```js
const mounted = await engine.render((ctx) => {
  return `<p>${ctx.escape(ctx.name)}</p>`;
}, { name: "Ada" });
```

---

# **6.5 Component resolution**

## **What to inspect**

```js
const engine = new VanillaBlade({
  dev: true,
  components: {
    alert: `<div class="alert">{{ $slot }}</div>`
  }
});
```

Then render:

```js
const mounted = await engine.render(async (ctx) => {
  return await ctx.renderComponent("alert", {}, {}, "Hello");
}, {});
```

## **Common causes**

* inline key does not match any lookup form
* file-backed candidate does not exist
* inline template compiles incorrectly
* slot or prop name collides with generated component fields
* production mode hides component details by returning an empty string

`renderComponent()` tries inline keys in multiple forms, then file-backed candidates. On failure, it logs to console and shows escaped error HTML only in dev/debug or localhost mode. 

## **Fix**

Use predictable keys:

```js
const engine = new VanillaBlade({
  dev: true,
  components: {
    "components/alert": `<div>{{ $slot }}</div>`,
    alert: `<div>{{ $slot }}</div>`
  }
});
```

And test with `dev: true` during component development.

---

# **6.6 DOM mount**

## **What to inspect**

```js
const mounted = await engine.render("pages.home", data);

console.log(mounted);
console.log(mounted.innerHTML);
```

## **Common causes**

* view returned invalid HTML for the browser parser
* `mount()` rejected the component shape
* `DynamicView` template threw during async resolution
* layout resolution returned a literal layout error string

`render()` creates a `DynamicView` component using `createComponent()`, then calls `mount(ViewComponent, container, ...)`. The component bridge delegates to factories with `.mount()` and reports mount failures through the `onError` callback passed by the engine.  

## **Fix**

Test the view result separately with a direct render function or `renderToString()` where appropriate, then isolate whether the failure happens before or during mount.

---

# **6.7 Hydration**

## **What to inspect**

```js
console.log(window.RawNodeReactiveLiveDomAdapter);

const ctx = await engine.hydrateDom(document.getElementById("app"), {
  save() {
    console.log("saved");
  }
});

console.log(ctx);
```

## **Common causes**

* wrong root element
* missing Live DOM adapter global
* directive attributes do not match expected `r-*` forms
* handlers are not present on the context object
* repeated manual fallback binding without cleanup

The Live DOM adapter exposes `createLiveDomAdapter()` and a `hydrate(root, ctx, opts)` method; the engine uses that global when present and falls back to `compileAll()`.  

## **Fix**

For already-rendered HTML, prefer:

```js
await engine.hydrateDom(document.getElementById("app"), {
  save() {
    console.log("saved");
  }
});
```

Use `hydrate()` only when named-view resolution is part of your workflow.

---

# **7. Inspecting Internal State Safely**

Some engine internals are reachable but should be treated carefully.

## **7.1 Inspect `engine.store.cache`**

```js
console.log(engine.store.cache.get("errors"));
console.log(engine.store.cache.get("old"));
```

This is safe and useful because the engine’s own helpers read these keys. 

## **7.2 Inspect `engine.templateCache`**

```js
const jsCode = await engine.compile(source);
console.log(engine.templateCache.get(source));
```

The template cache is used directly by `compile()`. This is useful when verifying whether repeated raw-template compilation is hitting cache. 

## **7.3 Inspect `data.__env` after render setup**

```js
const data = { name: "Ada" };

await engine.render((ctx) => {
  console.log(data.__env);
  return `<p>${ctx.escape(ctx.name)}</p>`;
}, data);

console.log(Object.keys(data.__env));
```

`_setupEnv()` mutates the `data` object by adding `__env`. That is useful for debugging but also a reminder that reusing the same data object reuses the same helper environment. 

## **7.4 Inspect component dev failures**

```js
const engine = new VanillaBlade({
  dev: true
});
```

With `dev: true`, component failures return a visible escaped `<details>` block instead of an empty string. This does not change view loading, JIT logging, or hydration scheduling. 

---

# **8. Debugging Helper Functions**

## **8.1 `asset(path)`**

### **Symptom**

Asset URLs have unexpected leading slashes.

### **Cause**

`asset(path)` returns:

* `""` for falsy path
* original path if it starts with `/` or `http`
* otherwise `"/" + path`

### **Fix**

Pass root-relative or absolute URLs intentionally:

```blade
<img src="{{ asset('images/logo.svg') }}">
<img src="{{ asset('/images/logo.svg') }}">
<img src="{{ asset('https://cdn.example.com/logo.svg') }}">
```

The behavior is defined directly in `_setupEnv()`. 

---

## **8.2 `old(key, fallback)`**

### **Symptom**

`old("user.email")` returns fallback.

### **Cause**

`old()` reads `self.store.cache.get("old")` and walks dot-separated keys.

### **Fix**

Seed matching old input:

```json
{
  "ctx": {
    "old": {
      "user": {
        "email": "ada@example.com"
      }
    }
  }
}
```

Remember that current fallback logic uses `|| fallback`, so falsy stored values fall through. 

---

## **8.3 `hasError(field)` and `getError(field)`**

### **Symptom**

Validation error does not appear.

### **Cause**

`hasError(field)` checks `errors[field]`, and `getError(field)` returns the first item when the stored error is an array.

### **Fix**

Use exact field keys:

```json
{
  "ctx": {
    "errors": {
      "email": ["Email is required"]
    }
  }
}
```

Then:

```blade
@if(hasError('email'))
  <p>{{ getError('email') }}</p>
@endif
```

These helpers are exact-key lookups, not dot-path traversal helpers. 

---

## **8.4 `json(value)`**

### **Symptom**

JSON output becomes `"null"`.

### **Cause**

The helper catches serialization errors and returns `'null'`.

### **Fix**

Avoid circular values:

```js
const safeData = {
  user: {
    name: "Ada"
  }
};
```

`json()` calls `JSON.stringify()` after signal/computed unwrapping, then escapes `<`, `>`, and `&`. 

---

## **8.5 `include(viewName, extraData, baseCtx)`**

### **Symptom**

Include returns blank output.

### **Cause**

`include()` catches errors, logs `Include error '<viewName>':`, and returns `""`.

### **Fix**

Watch the console, verify view names, and test the partial directly:

```js
const html = await engine.renderToString("partials.header", data);
console.log(html);
```

The include helper loads a view, creates a child proxy, and executes the child view; failures are intentionally fail-soft. 

---

# **9. Debugging Directive Binding**

`Engine.js` delegates directive activation to external binding layers during hydration and some component/mount flows.

## **9.1 Know which binder ran**

| Path                                 | Binder                                                              |
| ------------------------------------ | ------------------------------------------------------------------- |
| `hydrate()` with Live DOM adapter    | `RawNodeReactiveLiveDomAdapter.createLiveDomAdapter().hydrate(...)` |
| `hydrate()` fallback                 | `compileAll(container, viewProxy)`                                  |
| `hydrateDom()` with Live DOM adapter | same adapter path                                                   |
| `hydrateDom()` fallback              | `compileAll(container, viewProxy)`                                  |
| manual lower-level binding           | direct `compileAll(root, ctx)`                                      |

The Live DOM adapter imports `applyDirectivesTree()` and calls it during hydration. `compileAll()` normalizes shorthand attributes, mounts advanced directives first, then delegates to the directive registry and legacy `r-on` / `r-bind` paths when needed.  

## **9.2 Check handler names**

```html
<button r-on:click="save">Save</button>
```

```js
await engine.hydrateDom(app, {
  save() {
    console.log("saved");
  }
});
```

If `save` is missing from the hydration context, the event will not have a callable handler.

## **9.3 Keep cleanup when using lower-level APIs**

```js
import { compileAll } from "/resources/assets/js/reactive/libs/compile-all.js";

const cleanup = compileAll(root, ctx);

// later
cleanup();
```

`compileAll()` returns `unbindAll()`. The high-level engine hydration methods do not return that disposer, so direct usage is the right debugging path when cleanup control matters. 

---

# **10. Debugging Layout Output**

## **10.1 Confirm the child view returns layout metadata**

The compiler emits a render function that can return:

```js
{ layout, sections }
```

when `layout` is set. `render()` knows how to resolve this object; `renderToString()` currently returns only the content section.  

## **10.2 Test layout and child separately**

```js
const child = await engine.renderToString("pages.home", data);
console.log(child);

const layout = await engine.renderToString("layouts.app", {
  __sections: {
    content: child
  }
});
console.log(layout);
```

This helps isolate whether the child view failed, the layout view failed, or the layout metadata path behaved differently than expected.

## **10.3 Watch for `Layout '<name>' failed:`**

If `render()` logs this, the child view executed, returned layout metadata, and then the layout load/execute phase failed. Verify the layout name exactly as passed to `loadView()`. 

---

# **11. Debugging Components**

## **11.1 Turn on component debug output**

```js
const engine = new VanillaBlade({
  dev: true
});
```

Component failures are always logged to the console. In dev/debug mode or on localhost, the engine also returns escaped diagnostic HTML. In production-like mode, it returns an empty string to avoid leaking error details. 

## **11.2 Verify inline component keys**

`renderComponent()` checks `config.components` by multiple keys:

* raw name
* fallback normalized view name
* canonical `components/...` name
* bare component name

So this is often useful during debugging:

```js
const engine = new VanillaBlade({
  dev: true,
  components: {
    alert: `<div>{{ $slot }}</div>`,
    "components/alert": `<div>{{ $slot }}</div>`
  }
});
```

This removes uncertainty about which key form matched. 

## **11.3 Verify slot names**

```blade
<x-card>
  <x-slot name="title">Profile</x-slot>
  Body
</x-card>
```

Inside the component, inspect:

```blade
@if($hasTitle)
  <h2>{{ $title }}</h2>
@endif

{{ $slot }}
```

`renderComponent()` exposes named slots under both `title` and `$title`, and exposes booleans such as `hasTitle` and `$hasTitle`. 

## **11.4 Attribute debugging**

In a component template:

```blade
<pre>{{ json($attributes.all()) }}</pre>
```

`AttributesBag` provides `all()`, `has()`, `get()`, `forget()`, `only()`, `except()`, `merge()`, `class()`, `style()`, and `toString()`. Invalid attribute names are skipped during serialization, and false/null/undefined values are omitted. 

---

# **12. Common Mistakes and Exact Fixes**

# **12.1 Mistake: Passing raw template source to `render()`**

```js
await engine.render(`<h1>{{ title }}</h1>`, { title: "Hello" });
```

## **Why it fails**

The string is treated as a view name.

## **Correct**

```js
const jsCode = await engine.compile(`<h1>{{ title }}</h1>`);
const mod = await engine.importCode(jsCode);
const mounted = await engine.render(mod.render, { title: "Hello" });
```

---

# **12.2 Mistake: Expecting `hydrateDom()` to create HTML**

```js
await engine.hydrateDom(document.getElementById("app"), data);
```

## **Why it fails**

`hydrateDom()` activates existing DOM. It does not load a view or create markup.

## **Correct**

Use `render()` to create markup:

```js
const mounted = await engine.render("pages.home", data);
document.getElementById("app").appendChild(mounted);
```

Or SSR the HTML first, then call `hydrateDom()`.

---

# **12.3 Mistake: Expecting `hydrate()` to re-render markup**

## **Why it fails**

`hydrate()` loads the named view but does not execute that view into HTML in its current method body. It activates existing DOM through the adapter or `compileAll()`. 

## **Correct**

Use `render()` for fresh HTML generation, or `hydrateOLD()` only when you intentionally need the legacy morph loop.

---

# **12.4 Mistake: Assuming `renderToString()` resolves layouts**

## **Why it fails**

When a view returns layout metadata, `renderToString()` returns only the `content` section.

## **Correct**

Use `render()` for layout-resolved browser output, or implement a custom string layout resolver if your SSR pipeline requires full layout output. 

---

# **12.5 Mistake: Reusing the same `data` object across isolated renders**

## **Why it fails**

`_setupEnv()` returns early when `data.__env` already exists. The helper bag closes over runtime state such as stacks, once keys, and component frames.

## **Correct**

Use a fresh data object for each isolated render:

```js
await engine.render("pages.one", { ...baseData });
await engine.render("pages.two", { ...baseData });
```

---

# **12.6 Mistake: Expecting `dev: true` to affect ViewLoader logs**

## **Why it fails**

`dev` / `debug` affect component error HTML. ViewLoader JIT logging reads `$raw.dev.enabled`.

## **Correct**

```js
window.$raw = {
  dev: { enabled: true }
};

const engine = new VanillaBlade({ dev: true });
```

---

# **13. Debugging Checklist by Symptom**

## **13.1 Blank page**

Check:

1. console for `View Load Error:`
2. whether `render()` returned the error wrapper
3. whether the wrapper was appended to the DOM
4. whether the view returned an empty string
5. whether component failures were hidden in production mode

```js
const mounted = await engine.render("pages.home", data);
console.log(mounted.outerHTML);
```

---

## **13.2 Markup appears but events do not work**

Check:

1. did you call `hydrateDom()` / `hydrate()`?
2. is `window.RawNodeReactiveLiveDomAdapter` present?
3. did fallback `compileAll()` run?
4. does the context contain the handler name?
5. are directive attributes valid `r-*` attributes?

```js
await engine.hydrateDom(app, {
  save() {
    console.log("save");
  }
});
```

---

## **13.3 Component is missing**

Check:

1. console for `Component error`
2. enable `dev: true`
3. verify `config.components` keys
4. verify file-backed component path under `components/...`
5. verify inline component template compiles

```js
const engine = new VanillaBlade({
  dev: true,
  components: {
    alert: `<div>{{ $slot }}</div>`
  }
});
```

---

## **13.4 Partial include is blank**

Check:

1. console for `Include error`
2. view name canonicalization
3. whether `includeWhen()` condition is truthy
4. whether `includeFirst()` first candidate failed silently through `include()`

```blade
@include('partials.header')
```

Then test:

```js
console.log(await engine.renderToString("partials.header", data));
```

---

## **13.5 Form helpers show nothing**

Check:

1. SSR payload exists before engine construction
2. `old` and `errors` are present in `engine.store.cache`
3. exact field names match
4. falsy values are not being replaced by fallback

```js
console.log(engine.store.cache.get("old"));
console.log(engine.store.cache.get("errors"));
```

---

# **14. Debugging Hooks and Events in Adjacent Modules**

`Engine.js` itself does not expose a plugin/event bus, but it integrates with modules that do.

## **14.1 Live DOM adapter hooks**

The Live DOM adapter has hook-style methods including `on(name, fn)`, `off(name, fn)`, `configure(next)`, and `use(plugin)`. It emits hook points around morphing such as `beforeMorph`, `beforeMatch`, `beforeMorphEl`, `afterMorphEl`, `beforeElUpdated`, `elUpdated`, `beforeElChildrenUpdated`, and `nodeMoved` in its morph path. 

Use this lower layer when debugging morph/hydration behavior outside the high-level engine wrapper.

## **14.2 Directive lifecycle events**

The directives layer emits directive lifecycle events through a DomX bridge in newer code paths, including `directive:mount:start`, `directive:mount:end`, `directive:update:start`, `directive:update:end`, and `directive:error` style phases. 

These are not emitted directly by `Engine.js`, but they are relevant when `hydrate()` / `hydrateDom()` activates existing DOM through directive compilation.

## **14.3 `compileAll()` cleanup**

When you call `compileAll()` directly, keep the returned disposer:

```js
const cleanup = compileAll(root, ctx);

// later
cleanup();
```

This is useful for debugging duplicate handlers, stale effects, or manual page teardown. 

---

# **15. Minimal Debug Utilities**

## **15.1 Wrap a render call**

```js
async function debugRender(engine, template, data = {}) {
  console.group("[debugRender]");
  console.log("template:", template);
  console.log("data:", data);

  try {
    const mounted = await engine.render(template, data);
    console.log("mounted:", mounted);
    console.log("mounted attr:", mounted.getAttribute("data-rnr-mounted"));
    return mounted;
  } catch (err) {
    console.error("render failed:", err);
    throw err;
  } finally {
    console.groupEnd();
  }
}
```

## **15.2 Test a named view load through render**

```js
const mounted = await debugRender(engine, "pages.home", {
  user: { name: "Ada" }
});

document.getElementById("app").appendChild(mounted);
```

## **15.3 Test raw template compilation**

```js
async function debugCompile(engine, source) {
  console.group("[debugCompile]");
  try {
    const code = await engine.compile(source);
    console.log(code);

    const mod = await engine.importCode(code);
    console.log("exports:", Object.keys(mod));

    return mod;
  } finally {
    console.groupEnd();
  }
}
```

## **15.4 Test hydration**

```js
async function debugHydrateDom(engine, root, data = {}) {
  console.group("[debugHydrateDom]");
  console.log("root before:", root);
  console.log("adapter:", window.RawNodeReactiveLiveDomAdapter);

  const ctx = await engine.hydrateDom(root, data);

  console.log("ctx:", ctx);
  console.log("mounted:", root.getAttribute("data-rnr-mounted"));
  console.groupEnd();

  return ctx;
}
```

These helpers do not rely on invented engine APIs. They only wrap public methods and inspect public or reachable state.

---

# **16. Production Debugging Strategy**

In production, avoid exposing internals to users.

## **16.1 Keep component errors hidden**

By default, component errors return an empty string in production-like mode after logging to console. That is a safe default because stack traces are not rendered into user-facing pages. 

## **16.2 Enable targeted diagnostics only where needed**

Use `dev: true` in controlled environments:

```js
const engine = new VanillaBlade({
  dev: true
});
```

Do not enable debug-style component error HTML in public production unless you intentionally want those details visible.

## **16.3 Prefer lower-level cleanup control for custom shells**

If your app shell manually swaps DOM roots, use lower-level cleanup-aware APIs such as `compileAll()` directly, because `hydrateDom()` does not return the fallback cleanup function. 

## **16.4 Log view names after normalization**

Because `ViewLoader` normalizes dot notation and strips common extensions, keep logs around route/controller output before passing view names into the engine. Invalid or surprising view names are easier to fix before they reach `loadView()`. 

---

# **17. Summary**

Debugging `Engine.js` is easiest when you follow the pipeline:

1. **Constructor** — did server state seed the store?
2. **View loading** — did `loadView()` resolve the name through AOT or JIT?
3. **Compilation** — did `Lexer → Parser → Compiler` produce valid JS?
4. **Import** — did `importCode()` load the module?
5. **Context** — did `createProxy()` expose values/helpers as expected?
6. **Execution** — did `_executeView()` return HTML or layout metadata?
7. **Layout** — did `render()` resolve the layout view?
8. **Components** — did `renderComponent()` find, compile, and execute the component?
9. **Mounting** — did the component bridge mount the dynamic view?
10. **Hydration** — did the Live DOM adapter or `compileAll()` activate existing DOM?

The most useful rule is:

> **Do not debug the whole engine at once. Identify the stage, inspect the exact handoff, and then apply the fix at that layer.**

Reply: **“Begin Chapter 12”** to continue.

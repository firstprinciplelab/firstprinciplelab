# **RawNode Reactive — Engine.js Documentation**

## **CHAPTER 4 — Public API Reference**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter is the authoritative API reference for `resources/assets/js/reactive/core/Engine.js`.

The module itself exports exactly one class: **`VanillaBlade`**. In real usage, though, the practical API is the class plus its static directive hook, instance methods, and a small number of reachable-but-internal members that exist because the class uses normal JavaScript methods rather than `#private` fields. This chapter documents all of those surfaces, while clearly separating **supported entry points**, **internal helpers**, and the **legacy hydration path**.

> **Note**
>
> Stability labels in this chapter are inferred from the source itself:
>
> * **Yes** = clearly intended runtime entry point in the current file
> * **Internal** = callable today, but underscore naming or placement suggests engine-internal use
> * **Legacy** = still present, but clearly superseded by a newer path in the same module

---

# **2. API Surface Summary**

The table below enumerates every reachable surface exposed by the exported class in the current source, including instance state that the constructor assigns directly onto `this`.

| Export                      | Type              | Purpose                                                                                   | Stable?  |
| --------------------------- | ----------------- | ----------------------------------------------------------------------------------------- | -------- |
| `VanillaBlade`              | class             | Main Blade-oriented rendering and hydration engine                                        | Yes      |
| `VanillaBlade.directive()`  | static method     | Registers custom compiler directives in a shared static registry                          | Yes      |
| `new VanillaBlade(config?)` | constructor       | Creates an engine instance, seeds store state, and prepares caches/scoping                | Yes      |
| `engine.config`             | instance property | Stores the original config object                                                         | Internal |
| `engine.templateCache`      | instance property | Caches compiled template JS strings                                                       | Internal |
| `engine.store`              | instance property | Store/cache object used by render helpers and SSR state hydration                         | Internal |
| `engine.scoper`             | instance property | Style scoping helper used for inline component templates                                  | Internal |
| `engine.compile()`          | instance method   | Compiles raw Blade-ish template source into JS module code                                | Yes      |
| `engine.importCode()`       | instance method   | Dynamically imports JS module code                                                        | Yes      |
| `engine.render()`           | instance method   | Resolves/executes a view and returns a mounted wrapper container                          | Yes      |
| `engine.hydrate()`          | instance method   | Hydrates existing SSR DOM using a named view and a live DOM adapter or directive fallback | Yes      |
| `engine.hydrateDom()`       | instance method   | Hydrates existing SSR DOM without loading/executing a view module                         | Yes      |
| `engine.hydrateOLD()`       | instance method   | Legacy reactive morph-and-rebind hydration loop                                           | Legacy   |
| `engine.renderToString()`   | instance method   | Resolves/executes a named view and returns string output                                  | Yes      |
| `engine._setupEnv()`        | instance method   | Installs the Blade runtime helper bag on `data.__env`                                     | Internal |
| `engine._executeView()`     | instance method   | Normalizes sync/async/thunk-like view execution                                           | Internal |

---

# **3. `VanillaBlade` Class**

## **3.1 Signature**

```js
export class VanillaBlade {
  static _directives = new Map();

  static directive(name, callback) {}

  constructor(config = {}) {}

  async compile(template) {}
  async importCode(jsCode) {}
  _setupEnv(data, viewProxy) {}
  async _executeView(viewFn, ctx) {}
  async render(template, data = {}) {}
  async hydrate(container, template, data = {}) {}
  async hydrateDom(container, data = {}) {}
  async hydrateOLD(container, template, data = {}) {}
  async renderToString(template, data = {}) {}
}
```

This is the exact class-level shape exposed by the current file. The class stores a shared directive registry, constructor-assigned instance state, and the rendering/hydration methods documented below.

---

## **3.2 Constructor**

### **Signature**

```js
new VanillaBlade(config = {})
```

### **Parameters**

| Parameter | Type     | Required | Default | Meaning                     |
| --------- | -------- | -------- | ------- | --------------------------- |
| `config`  | `object` | No       | `{}`    | Engine configuration object |

### **Recognized `config` options in this file**

Only the following config keys are actually read inside `Engine.js` itself. That is the code-truth boundary for this module. `libPath` is passed into the compiler, `components` is used during inline component resolution, and `dev` / `debug` are used only for dev-mode component error output. `store` is used immediately during constructor bootstrapping.

| Option       | Type      |                               Default | Meaning                                   | Notes                                                                                                               |
| ------------ | --------- | ------------------------------------: | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `store`      | `object`  | internal store created by constructor | Existing store/cache object to reuse      | Must expose `cache.has()`, `cache.set()`, and `cache.get()` based on how the constructor and runtime helpers use it |
| `libPath`    | `string`  |           `undefined` at engine level | Passed into `Compiler` during `compile()` | If falsy, `Compiler` falls back to `'/libs'` internally                                                             |
| `components` | `object`  |                           `undefined` | Inline component template map             | Used by component resolution before file-based `loadView()` fallback                                                |
| `dev`        | `boolean` |                                 falsy | Enables verbose component error HTML      | Checked only in component render error handling                                                                     |
| `debug`      | `boolean` |                                 falsy | Same practical effect as `dev` here       | Also checked only in component render error handling                                                                |

### **Return value**

A new `VanillaBlade` instance.

### **Side effects**

The constructor:

* logs `⚡ VanillaBlade Engine v3 (Isomorphic) Initialized`,
* reads server state from `globalThis.__RAW_STATE__` or `#__RAWNODE_STATE__`,
* creates `this.templateCache`,
* creates or adopts `this.store`,
* merges server state into the store cache,
* creates `this.scoper`.

### **Failure behavior**

Malformed JSON inside `#__RAWNODE_STATE__` is silently ignored because the parse happens inside a `try { ... } catch {}` block. The constructor itself does not explicitly throw for bad SSR state payloads in this file.

### **Runtime environment**

The constructor is **isomorphic-leaning but browser-aware**:

* it guards access to `document`,
* uses `globalThis`,
* and delegates storage/scoping to imported helpers.
  It is not written as a pure browser-only constructor, but full environment compatibility still depends on imported modules such as `createCache()` and `StyleScoper`.

### **Reachable instance state created by the constructor**

| Property        | Type                   | Meaning                                             | Notes                                                                         |
| --------------- | ---------------------- | --------------------------------------------------- | ----------------------------------------------------------------------------- |
| `config`        | `object`               | Original config object                              | Stored verbatim                                                               |
| `templateCache` | cache-like object      | Compiled template cache                             | Created with `maxSize: 500`, IDB persistence key `blade_tpl_v2`, and `ttl: 0` |
| `store`         | object                 | Store/cache used by helpers and render paths        | Either provided `config.store` or a minimal default store                     |
| `scoper`        | `StyleScoper` instance | Style scoping helper for inline component templates | Used later by `renderComponent()`                                             |

### **Examples**

#### **Example 1 — Default construction**

```js
import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

const engine = new VanillaBlade();

console.log(engine.config);         // {}
console.log(engine.templateCache);  // cache object
console.log(engine.store);          // default store object
```

#### **Example 2 — Custom store + inline component config**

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

const engine = new VanillaBlade({
  store,
  libPath: "/resources/assets/js/reactive/libs",
  dev: true,
  components: {
    alert: `
      <div class="alert">
        {{ $slot }}
      </div>
    `
  }
});
```

> **Important**
>
> If you provide `config.store`, the engine merges server state into it only when a key is missing. It does **not** blindly overwrite existing store entries.

---

# **4. `VanillaBlade.directive(name, callback)`**

## **4.1 Signature**

```js
VanillaBlade.directive(name, callback)
```

### **Parameters**

| Parameter  | Type       | Required | Meaning                                               |
| ---------- | ---------- | -------- | ----------------------------------------------------- |
| `name`     | `string`   | Yes      | Directive name, without the leading `@`               |
| `callback` | `function` | Yes      | Compiler hook that returns a JavaScript source string |

### **Return value**

`undefined`.

### **What the callback actually receives**

The current compiler contract is:

* the directive name is matched by `node.name`,
* the compiler transforms directive args first,
* then calls your registered handler with that transformed expression string,
* then appends the returned JavaScript source directly into the output buffer as `buffer += <your returned code>;`.

That means the callback should return **JavaScript source code**, not a final evaluated value.

### **Side effects**

This method writes into the class-level static directive registry:

```js
static _directives = new Map();
```

Because that registry is static, directives are shared across all instances of `VanillaBlade`.

### **Failure behavior**

`directive()` itself does not validate inputs or catch errors. Later, during compilation, `Compiler.compileCustom()` catches directive callback errors and logs them with `console.error("Blade: Error compiling custom directive ...")` instead of throwing from that point in the compiler path.

### **Runtime environment**

Compile-time extension point. No DOM access in this method.

### **Examples**

#### **Example 1 — Uppercase directive**

```js
import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

VanillaBlade.directive("upper", (expr) => `String(${expr} ?? "").toUpperCase()`);

const engine = new VanillaBlade();

const jsCode = await engine.compile(`
  <p>@upper(name)</p>
`);

const mod = await engine.importCode(jsCode);
const mounted = await engine.render(mod.render, { name: "Ada Lovelace" });

document.body.appendChild(mounted);
```

#### **Example 2 — Boolean formatter directive**

```js
import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

VanillaBlade.directive("yesno", (expr) => `((${expr}) ? "Yes" : "No")`);

const engine = new VanillaBlade();

const jsCode = await engine.compile(`
  <p>Published: @yesno(published)</p>
`);

const mod = await engine.importCode(jsCode);
const mounted = await engine.render(mod.render, { published: true });

document.body.appendChild(mounted);
```

> **Note**
>
> Directives are captured when you call `compile()`, because `compile()` passes the current static directive map into `Compiler`. Register the directive **before** compiling templates that use it.

---

# **5. `engine.compile(template)`**

## **5.1 Signature**

```js
await engine.compile(template)
```

### **Parameters**

| Parameter  | Type     | Required | Default | Meaning                       |
| ---------- | -------- | -------- | ------- | ----------------------------- |
| `template` | `string` | Yes      | —       | Raw Blade-ish template source |

### **Return value**

`Promise<string>` — the compiled JavaScript module code.

### **What it does**

`compile()`:

1. checks `this.templateCache`,
2. tokenizes the raw template with `Lexer`,
3. parses tokens with `Parser`,
4. compiles the AST with `Compiler`,
5. passes `this.config.libPath` and `VanillaBlade._directives` into the compiler,
6. caches the resulting JS string,
7. returns the JS string.

The generated compiler output is an ESM module that exports `render(ctx)` and returns an async thunk that eventually yields either an HTML string or `{ layout, sections }` metadata.

### **Side effects**

Writes compiled JS to `this.templateCache`.

### **Throws / rejects**

This method does not catch lexer/parser/compiler failures. Invalid source or downstream compiler errors will reject the returned promise.

### **Runtime environment**

Method body itself is **DOM-free**. It depends on imported compiler pieces, not browser APIs.

### **Examples**

#### **Example 1 — Compile a literal template string**

```js
import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

const engine = new VanillaBlade();

const jsCode = await engine.compile(`
  <section>
    <h1>Hello {{ user.name }}</h1>
  </section>
`);

console.log(jsCode);
```

#### **Example 2 — Compile after registering a custom directive**

```js
import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

VanillaBlade.directive("yesno", (expr) => `((${expr}) ? "Yes" : "No")`);

const engine = new VanillaBlade();

const jsCode = await engine.compile(`
  <p>Enabled: @yesno(enabled)</p>
`);

console.log(jsCode);
```

---

# **6. `engine.importCode(jsCode)`**

## **6.1 Signature**

```js
await engine.importCode(jsCode)
```

### **Parameters**

| Parameter | Type     | Required | Meaning                          |
| --------- | -------- | -------- | -------------------------------- |
| `jsCode`  | `string` | Yes      | JavaScript module code to import |

### **Return value**

`Promise<object>` — the imported module namespace object.

In common engine usage, you typically read `mod.render` or `mod.default` from this returned object afterward.

### **What it does**

* In browsers with `window.URL` and `window.Blob`, it creates a Blob URL, imports it, and revokes the URL in a `finally` block.
* Otherwise it base64-encodes the code with `Buffer.from(jsCode)` and imports a `data:text/javascript;base64,...` URL.

### **Side effects**

* Allocates a temporary Blob URL in browser environments.
* Revokes that Blob URL after import completes or fails.

### **Throws / rejects**

No explicit catch exists here. Invalid JS module code or unsupported runtime import behavior will reject.

### **Runtime environment**

Requires one of the following:

* **browser path**: `window`, `Blob`, and `URL.createObjectURL`
* **non-window path**: `Buffer` plus runtime support for `import("data:text/javascript;base64,...")`

### **Examples**

#### **Example 1 — Import the result of `compile()`**

```js
import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

const engine = new VanillaBlade();

const jsCode = await engine.compile(`<h1>{{ title }}</h1>`);
const mod = await engine.importCode(jsCode);

console.log(typeof mod.render); // "function"
```

#### **Example 2 — Import a hand-written module string**

```js
import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

const engine = new VanillaBlade();

const jsCode = [
  "export function render(ctx) {",
  "  return async () => `<h1>${ctx.title}</h1>`;",
  "}"
].join("\n");

const mod = await engine.importCode(jsCode);
const mounted = await engine.render(mod.render, { title: "Manual module" });

document.body.appendChild(mounted);
```

---

# **7. `engine.render(template, data = {})`**

## **7.1 Signature**

```js
await engine.render(template, data = {})
```

### **Parameters**

| Parameter  | Type                 | Required | Default | Meaning                                                 |
| ---------- | -------------------- | -------- | ------- | ------------------------------------------------------- |
| `template` | `function \| string` | Yes      | —       | Direct view function or named view key                  |
| `data`     | `object`             | No       | `{}`    | Data object used to build the proxy-backed view context |

### **Return value**

`Promise<HTMLDivElement>` in normal browser usage.

The method always creates a wrapper `<div>` with `document.createElement("div")`, then returns that wrapper. When view loading fails, it still returns a `<div>` — but filled with an error message instead of mounted content.

### **What it does**

`render()`:

1. accepts either a direct function or a string view name,
2. when given a string, resolves it through `loadView()`,
3. injects `$store` into `data`,
4. creates `viewProxy`,
5. runs `_setupEnv(data, viewProxy)`,
6. executes the view via `_executeView()`,
7. if the result is `{ layout, sections }`, loads and executes the layout view,
8. creates a `DynamicView` component through `createComponent(...)`,
9. mounts that component into a fresh wrapper container via `mount(...)`,
10. sets `data-rnr-mounted="true"` on the wrapper,
11. returns the wrapper container.

### **Parameters in detail**

When `template` is a string, the value is treated as a **view name**, not raw template source. That string is normalized and resolved by `loadView()`, which prefers AOT imports and falls back to JIT fetching/compilation from `/resources/views/...` when needed.

### **Side effects**

* Mutates `data.$store`
* loads one or more views
* creates DOM nodes
* mounts a component
* marks the wrapper with `data-rnr-mounted="true"`

### **Failure behavior**

`render()` has several distinct failure modes:

* invalid `template` type or view load failure → returns an error `<div>` with `Error loading view: ...`
* layout load failure → returns literal string content `Layout error: <layoutName>` inside the mounted path
* view mount errors inside the component runtime → handled by the `onError` callback that writes `Render Error: ${err.message}` into the wrapper container

Other unexpected exceptions in the body are not explicitly wrapped by an outer `catch`.

### **Runtime environment**

**Browser-only.** The method directly uses `document.createElement(...)` and mounts live DOM content.

### **Examples**

#### **Example 1 — Render a direct view function**

```js
import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

const engine = new VanillaBlade();

const view = (ctx) => `
  <section>
    <h1>Hello ${ctx.name}</h1>
    <p>Status: ${ctx.status}</p>
  </section>
`;

const mounted = await engine.render(view, {
  name: "Ada",
  status: "Active"
});

document.getElementById("app").appendChild(mounted);
```

#### **Example 2 — Render a named view**

```js
import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

const engine = new VanillaBlade();

const mounted = await engine.render("pages.home", {
  user: {
    name: "Ada",
    role: "Engineer"
  }
});

document.getElementById("app").appendChild(mounted);
```

> **Important**
>
> `_executeView()` allows `render()` to work with:
>
> * direct synchronous view functions,
> * async view functions,
> * and compiled render functions that return an async thunk.
>   That behavior is intentional and is the reason compiled modules can be passed directly as `mod.render`.

> **Note**
>
> Under normal construction, `this.store` always exists because the constructor assigns it in both the provided-store and default-store branches. That means the `render()` fallback branch that creates `$queue` only matters if the instance has been manually altered after construction.

---

# **8. `engine.hydrate(container, template, data = {})`**

## **8.1 Signature**

```js
await engine.hydrate(container, template, data = {})
```

### **Parameters**

| Parameter   | Type      | Required | Default | Meaning                                          |
| ----------- | --------- | -------- | ------- | ------------------------------------------------ |
| `container` | `Element` | Yes      | —       | Existing DOM root to hydrate                     |
| `template`  | `string`  | Yes      | —       | Named view key                                   |
| `data`      | `object`  | No       | `{}`    | Context data for directive/event/model hydration |

### **Return value**

`Promise<void>`.

### **What it does**

`hydrate()`:

1. loads the named view with `loadView(template)`,
2. injects `$store` when available,
3. creates `viewProxy`,
4. installs `data.__env`,
5. logs `💧 Hydrating view: <template>`,
6. uses `window.RawNodeReactiveLiveDomAdapter.createLiveDomAdapter().hydrate(...)` when available,
7. otherwise falls back to dynamically importing `compileAll()` and binding directives manually.

### **Side effects**

* may mutate `data.$store`
* logs to the console
* binds directive/event/model behavior to existing DOM
* sets `data-rnr-mounted="true"` **only in the Live DOM adapter branch**

### **Failure behavior**

This method has no local `try/catch`. Errors from `loadView()`, the live DOM adapter, or `compileAll()` reject the promise.

### **Runtime environment**

**Browser-only.** It references `window`, existing DOM nodes, and hydration infrastructure directly.

### **Examples**

#### **Example 1 — Hydrate SSR markup with event handlers**

```html
<div id="app">
  <button r-on:click="sayHi">Say hi</button>
</div>

<script type="module">
  import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

  const engine = new VanillaBlade();

  await engine.hydrate(document.getElementById("app"), "pages.home", {
    sayHi() {
      console.log("Hello from hydrated SSR DOM");
    }
  });
</script>
```

#### **Example 2 — Hydrate SSR markup with model-like context**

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
      console.log("submitting");
    }
  });
</script>
```

> **Warning**
>
> The current method body loads `const viewFn = await loadView(template);` but does not use `viewFn` again later in the method. Hydration is driven by the proxy/context plus the live DOM adapter or the `compileAll()` fallback, not by executing the loaded view inside this method body.

> **Warning**
>
> In the fallback branch, `hydrate()` currently calls `compileAll(container, viewProxy)` but does **not** set `data-rnr-mounted="true"` afterward. Only the live DOM adapter branch sets that attribute in the current implementation.

---

# **9. `engine.hydrateDom(container, data = {})`**

## **9.1 Signature**

```js
await engine.hydrateDom(container, data = {})
```

### **Parameters**

| Parameter   | Type      | Required | Default | Meaning                                          |
| ----------- | --------- | -------- | ------- | ------------------------------------------------ |
| `container` | `Element` | Yes      | —       | Existing DOM root to hydrate                     |
| `data`      | `object`  | No       | `{}`    | Context data for directive/event/model hydration |

### **Return value**

`Promise<object>` — specifically the proxy-backed `viewProxy` created from `data`.

### **What it does**

`hydrateDom()` is the lighter DOM-activation path. It does **not** load or execute a view module. It injects `$store`, creates `viewProxy`, installs `data.__env`, hydrates via `RawNodeReactiveLiveDomAdapter` when present, falls back to `compileAll()` otherwise, marks the container, and returns the proxy.

### **Side effects**

* may mutate `data.$store`
* binds directive/event/model behavior to existing DOM
* always sets `data-rnr-mounted="true"`
* returns the created proxy

### **Failure behavior**

No local `try/catch`. Adapter or fallback failures reject the promise.

### **Runtime environment**

**Browser-only.** Uses DOM and optional `window.RawNodeReactiveLiveDomAdapter`.

### **Examples**

#### **Example 1 — Activate existing DOM**

```html
<div id="app">
  <button r-on:click="increment">Increment</button>
  <span id="count">0</span>
</div>

<script type="module">
  import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

  const engine = new VanillaBlade();
  let n = 0;

  await engine.hydrateDom(document.getElementById("app"), {
    increment() {
      n += 1;
      document.getElementById("count").textContent = String(n);
    }
  });
</script>
```

#### **Example 2 — Reuse the returned proxy**

```js
import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

const engine = new VanillaBlade();

const ctx = await engine.hydrateDom(document.getElementById("app"), {
  user: { name: "Ada" }
});

console.log(ctx.user.name);
console.log(document.getElementById("app").getAttribute("data-rnr-mounted")); // "true"
```

---

# **10. `engine.hydrateOLD(container, template, data = {})`**

## **10.1 Signature**

```js
await engine.hydrateOLD(container, template, data = {})
```

### **Parameters**

| Parameter   | Type      | Required | Default | Meaning           |
| ----------- | --------- | -------- | ------- | ----------------- |
| `container` | `Element` | Yes      | —       | Existing DOM root |
| `template`  | `string`  | Yes      | —       | Named view key    |
| `data`      | `object`  | No       | `{}`    | Context data      |

### **Return value**

`Promise<void>`.

### **What it does**

This is the older hydration/update strategy:

1. loads the named view,
2. creates `viewProxy`,
3. builds `resolveHtml()`,
4. registers an `effect(async () => ...)`,
5. re-executes the view on reactive changes,
6. parses the HTML into a `<template>`,
7. morphs `container` with `window.rawnodelivedom` when available,
8. re-runs `compileAll()` after each pass.

### **Side effects**

* creates a long-lived reactive effect
* repeatedly re-renders and morphs DOM
* repeatedly compiles directives
* mutates `data.$store`

### **Failure behavior**

No local `try/catch`.

### **Runtime environment**

**Browser-only.** Requires DOM, and morphing only happens when `window.rawnodelivedom` exists.

### **Important limitation**

`effect()` returns a disposer function in the reactivity module, but `hydrateOLD()` does not capture or return that disposer. So this API gives you no direct cleanup handle for the effect it creates.

### **Example**

```js
import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

const engine = new VanillaBlade();

await engine.hydrateOLD(document.getElementById("app"), "pages.live-counter", {
  count: 1
});
```

> **Note**
>
> Use `hydrate()` or `hydrateDom()` for new code. `hydrateOLD()` is still callable, but the name and neighboring APIs make its legacy status clear in the current file.

---

# **11. `engine.renderToString(template, data = {})`**

## **11.1 Signature**

```js
await engine.renderToString(template, data = {})
```

### **Parameters**

| Parameter  | Type     | Required | Default | Meaning           |
| ---------- | -------- | -------- | ------- | ----------------- |
| `template` | `string` | Yes      | —       | Named view key    |
| `data`     | `object` | No       | `{}`    | View context data |

### **Return value**

In the normal compiled-view path: `Promise<string>`.

More precisely, the method returns whatever `_executeView()` returns unless that result is a layout metadata object, in which case it returns `"\n" + (result.sections["content"] || "")`.

### **What it does**

* loads the named view,
* injects `$store`,
* creates `viewProxy`,
* installs `data.__env`,
* executes the view,
* returns the string result, or the `content` section if layout metadata is returned.

### **Side effects**

Mutates `data.$store` when needed and loads the named view.

### **Failure behavior**

No local `try/catch`.

### **Runtime environment**

String-oriented and **DOM-free in this method body**, but still dependent on the view-loading environment supplied by `loadView()`.

### **Examples**

#### **Example 1 — Render a named view to HTML**

```js
import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

const engine = new VanillaBlade();

const html = await engine.renderToString("emails.welcome", {
  user: { name: "Ada" }
});

console.log(html);
```

#### **Example 2 — Layout caveat**

```js
import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

const engine = new VanillaBlade();

const html = await engine.renderToString("pages.home", {
  user: { name: "Ada" }
});

console.log(html);
// In a layout-producing view, this is the "content" section string,
// not the fully rendered layout HTML.
```

> **Warning**
>
> `renderToString()` is **not** layout-equivalent to `render()`.
>
> * `render()` resolves the layout view and mounts final HTML.
> * `renderToString()` returns only the `content` section when layout metadata is returned.

---

# **12. Internal-but-Reachable APIs**

These methods are callable on the current class instance, but the underscore naming and usage patterns clearly place them on the engine-internal side of the contract.

---

## **12.1 `engine._setupEnv(data, viewProxy)`**

### **Signature**

```js
engine._setupEnv(data, viewProxy)
```

### **Parameters**

| Parameter   | Type     | Required | Meaning                              |
| ----------- | -------- | -------- | ------------------------------------ |
| `data`      | `object` | Yes      | Mutable render-context source object |
| `viewProxy` | `any`    | Yes      | Proxy-backed view context            |

### **Return value**

`undefined`.

### **What it does**

If `data.__env` is missing, `_setupEnv()` installs the Blade runtime helper bag onto `data.__env`. That helper bag contains escaping, JSON, stacks, includes, CSRF helpers, `@once`, component/slot orchestration, and `docsCode()` support. If `data.__env` already exists, the method returns early and leaves it untouched.

### **Side effects**

Mutates `data` by assigning `data.__env`.

### **Runtime environment**

Helper installation itself is lightweight, but many installed helpers become async and may load views or components later.

### **Important note**

In the current implementation, `_setupEnv()` never reads `viewProxy` inside its body. The parameter is present, but all actual work is driven by `data` and closure state. That makes this method clearly internal and subject to cleanup/refactoring in future revisions.

### **Installed `data.__env` helper surface**

The compiler actively targets many of these helper names through `ctx.__env.*`, so this bag is part of the compiler/runtime contract, not just an incidental convenience object.

#### **General helpers**

| Helper                | Kind     | Purpose                                                        |
| --------------------- | -------- | -------------------------------------------------------------- |
| `asset(path)`         | function | Normalizes relative asset paths to absolute-from-root paths    |
| `old(key, fallback)`  | function | Reads `old` input data from the store                          |
| `hasError(field)`     | function | Checks whether a field has an error                            |
| `getError(field)`     | function | Returns the first or only stored error for a field             |
| `escape(value)`       | function | HTML-escapes values                                            |
| `json(value)`         | function | HTML-safe JSON serialization                                   |
| `isEmpty(value)`      | function | Laravel-like emptiness check                                   |
| `toEntries(value)`    | function | Converts arrays/maps/sets/objects/iterables to entry iterators |
| `csrfToken()`         | function | Reads `csrfToken` or `_csrf` from data                         |
| `csrfField()`         | function | Returns hidden CSRF input markup                               |
| `methodField(method)` | function | Returns hidden `_method` input markup                          |
| `docsCode(...args)`   | function | Renders escaped docs code blocks                               |

#### **Stack/include/flow helpers**

| Helper                                                     | Kind           | Purpose                                                |
| ---------------------------------------------------------- | -------------- | ------------------------------------------------------ |
| `push(name, content)`                                      | function       | Push content onto a named stack                        |
| `prepend(name, content)`                                   | function       | Prepend content onto a named stack                     |
| `stack(name, def)`                                         | function       | Render a named stack or default                        |
| `include(viewName, extraData, baseCtx)`                    | async function | Load and execute a child view                          |
| `includeIf(...)`                                           | async function | Include only if view resolution succeeds               |
| `includeWhen(cond, ...)`                                   | async function | Conditional include on truthy condition                |
| `includeUnless(cond, ...)`                                 | async function | Conditional include on falsy condition                 |
| `includeFirst(views, ...)`                                 | async function | Try multiple view names in order                       |
| `each(viewName, items, as, emptyView, extraData, baseCtx)` | async function | Include a view once per entry with optional empty view |
| `startOnce(key, startLen)`                                 | function       | Begin `@once` capture                                  |
| `endOnce(buffer)`                                          | function       | End `@once` capture and suppress duplicate output      |

#### **Component/slot helpers**

| Helper                                                             | Kind           | Purpose                                                          |
| ------------------------------------------------------------------ | -------------- | ---------------------------------------------------------------- |
| `startComponent(...)`                                              | function       | Begin directive-based component capture                          |
| `startSlot(name, startLen)`                                        | function       | Begin slot capture                                               |
| `endSlot(buffer)`                                                  | function       | Finish slot capture                                              |
| `endComponent(buffer)`                                             | async function | Finish component capture and render                              |
| `renderComponent(name, props, slotsOrSlotHtml, slotHtml, baseCtx)` | async function | Resolve and render a component with Blade-style slots/attributes |

---

## **12.2 `engine._executeView(viewFn, ctx)`**

### **Signature**

```js
await engine._executeView(viewFn, ctx)
```

### **Parameters**

| Parameter | Type       | Required | Meaning                               |
| --------- | ---------- | -------- | ------------------------------------- |
| `viewFn`  | `function` | Yes      | Executable view function              |
| `ctx`     | `any`      | Yes      | View context passed into the function |

### **Return value**

`Promise<any>` — normalized execution result.

### **What it does**

`_executeView()` is the small but crucial normalizer:

1. calls `viewFn(ctx)`,
2. awaits it if it returns a `Promise`,
3. if the awaited value is itself a `function`, calls that function and awaits it too,
4. returns the final value.

This is why the engine can handle both:

* hand-written views like `(ctx) => "<h1>...</h1>"`, and
* compiler output shaped like `render(ctx) { return async () => { ... } }`.

### **Examples**

#### **Example 1 — Direct view function**

```js
const result = await engine._executeView(
  (ctx) => `<h1>${ctx.title}</h1>`,
  { title: "Hello" }
);

console.log(result); // "<h1>Hello</h1>"
```

#### **Example 2 — Compiler-shaped thunk**

```js
const compiledLikeView = (ctx) => {
  return async () => `<h1>${ctx.title}</h1>`;
};

const result = await engine._executeView(compiledLikeView, {
  title: "Thunk-based view"
});

console.log(result); // "<h1>Thunk-based view</h1>"
```

> **Note**
>
> You normally do not call `_executeView()` directly. It exists so the engine can present one execution model to `render()`, includes, components, and `renderToString()`.

---

# **13. Summary**

The public API of `Engine.js` is compact in export count but broad in runtime behavior:

* **one exported class**: `VanillaBlade`
* **one static extension hook**: `VanillaBlade.directive()`
* **five primary runtime entry points**:

  * `compile()`
  * `importCode()`
  * `render()`
  * `hydrate()` / `hydrateDom()`
  * `renderToString()`
* **one legacy compatibility path**: `hydrateOLD()`
* **two reachable internals** that explain how the engine works:

  * `_setupEnv()`
  * `_executeView()`

If you want the shortest rule of thumb from this chapter, it is this:

> **Use `compile()` for raw template strings, `render()` for mounted DOM, `hydrate()` / `hydrateDom()` for existing SSR markup, and `renderToString()` for string output. Use `_setupEnv()` and `_executeView()` only when you are intentionally extending engine internals.**

Reply: **“Begin Chapter 5”** to continue.

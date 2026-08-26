# **RawNode Reactive Compiler — `resources/assets/js/reactive/compiler/Compiler.js` Documentation**

## **CHAPTER 16 — Production Integration Blueprint**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **16.1 Purpose of This Chapter**

This chapter shows how to wire `Compiler.js` into a production-style rendering pipeline.

`Compiler.js` itself does **one job**:

```text
AST  →  JavaScript module source string
```

It does **not**:

* parse template strings
* load files
* cache compiled modules
* resolve layouts
* implement includes
* implement components
* sanitize raw HTML
* hydrate islands
* mount DOM nodes

Those responsibilities belong to the surrounding RawNode runtime.

This chapter documents a clean, practical integration model that respects the actual compiler API and runtime contract.

---

# **16.2 The Production Pipeline at a Glance**

A complete rendering pipeline usually looks like this:

```text
Template name
   |
   v
View loader / resolver
   |
   v
Template source
   |
   v
Parser / Lexer
   |
   v
AST
   |
   v
new Compiler(ast, options).compile()
   |
   v
ES module source string
   |
   v
Module cache / dynamic import / build artifact
   |
   v
render(ctx)
   |
   v
async render closure
   |
   v
HTML string
   |
   +-----------------------------+
   |
   v
{ layout, sections }   when @extends(...) was used
   |
   v
Layout resolver renders parent with ctx.__sections
```

The compiler participates only in the center:

```js
const js = new Compiler(ast, options).compile();
```

Everything before and after that is runtime architecture.

---

# **16.3 Minimal Production Roles**

A production integration should separate these responsibilities clearly.

| Role               | Responsibility                         | Provided by `Compiler.js`?                  |
| ------------------ | -------------------------------------- | ------------------------------------------- |
| Template resolver  | Maps view names to source/AST          | ❌ No                                        |
| Parser             | Converts source into AST               | ❌ No                                        |
| Compiler           | Converts AST into JS module source     | ✅ Yes                                       |
| Module loader      | Loads/evaluates generated JS           | ❌ No                                        |
| Render environment | Implements `ctx.__env.*` hooks         | ❌ No                                        |
| Layout renderer    | Resolves `{ layout, sections }`        | ❌ No                                        |
| Component runtime  | Implements `renderComponent(...)`      | ❌ No                                        |
| Include runtime    | Implements `include(...)` and variants | ❌ No                                        |
| Security policy    | Escaping, JSON safety, raw HTML rules  | Partly: escaped interpolation fallback only |

> Note
> `Compiler.js` is intentionally small and environment-neutral. It emits calls into `ctx.__env`, allowing different runtimes to provide different behavior without changing the compiler.

---

# **16.4 Production Integration Skeleton**

The following code is a compact but realistic integration skeleton.

It is **not** part of `Compiler.js`. It shows one safe way to surround the compiler with:

* AST lookup
* compilation caching
* ESM loading
* layout resolution
* a minimal `ctx.__env`

```js
import { Compiler } from "./Compiler.js";

/**
 * Example-only registry.
 *
 * In production, this could come from:
 * - precompiled AST files
 * - a build pipeline
 * - server-side parser output
 * - a ViewLoader abstraction
 */
const views = new Map();

/**
 * Register an AST by name.
 */
export function registerView(name, ast) {
  views.set(name, ast);
}

/**
 * Cache compiled modules by view name.
 */
const moduleCache = new Map();

/**
 * Browser ESM loader for generated compiler output.
 *
 * In production, you may instead:
 * - write compiled output to disk
 * - serve it as a normal .js module
 * - bundle it
 * - compile server-side
 */
async function importModuleFromSource(source, debugName = "rawnode-view") {
  const namedSource = `${source}\n//# sourceURL=${debugName}`;
  const blob = new Blob([namedSource], { type: "text/javascript" });
  const url = URL.createObjectURL(blob);

  try {
    return await import(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Compile a named view once and cache its module.
 */
async function getCompiledView(name, compilerOptions = {}) {
  if (moduleCache.has(name)) {
    return moduleCache.get(name);
  }

  const ast = views.get(name);

  if (!ast) {
    throw new Error(`View not found: ${name}`);
  }

  const source = new Compiler(ast, compilerOptions).compile();
  const mod = await importModuleFromSource(source, `rawnode-view:${name}`);

  moduleCache.set(name, mod);

  return mod;
}

/**
 * Create a minimal runtime environment.
 *
 * This object implements the methods that compiled templates may call.
 */
function createEnv(options = {}) {
  const stacks = new Map();

  const env = {
    escape(value) {
      return String(value ?? "").replace(/[&<>"']/g, (c) =>
        c === "&" ? "&amp;" :
        c === "<" ? "&lt;" :
        c === ">" ? "&gt;" :
        c === '"' ? "&quot;" :
        "&#039;"
      );
    },

    json(value) {
      return JSON.stringify(value)
        .replace(/</g, "\\u003c")
        .replace(/>/g, "\\u003e")
        .replace(/&/g, "\\u0026")
        .replace(/\u2028/g, "\\u2028")
        .replace(/\u2029/g, "\\u2029");
    },

    toEntries(value) {
      if (value == null) return [];
      if (value instanceof Map) return value.entries();
      if (Array.isArray(value)) return value.entries();
      if (typeof value === "object") return Object.entries(value);
      return [];
    },

    isEmpty(value) {
      if (value == null) return true;
      if (value === false) return true;
      if (typeof value === "string") return value.length === 0;
      if (Array.isArray(value)) return value.length === 0;
      if (value instanceof Map || value instanceof Set) return value.size === 0;
      if (typeof value === "object") return Object.keys(value).length === 0;
      return false;
    },

    push(name, content) {
      const key = String(name ?? "");
      const current = stacks.get(key) || "";
      stacks.set(key, current + String(content ?? ""));
    },

    prepend(name, content) {
      const key = String(name ?? "");
      const current = stacks.get(key) || "";
      stacks.set(key, String(content ?? "") + current);
    },

    stack(name, fallback = "") {
      const key = String(name ?? "");
      return stacks.has(key) ? stacks.get(key) : fallback;
    },

    csrfField() {
      const token = options.csrfToken ?? "";
      return `<input type="hidden" name="_token" value="${env.escape(token)}">`;
    },

    methodField(method) {
      return `<input type="hidden" name="_method" value="${env.escape(method)}">`;
    },

    docsCode(...args) {
      const code = args.length === 1 ? args[0] : args[1];
      return `<pre><code>${env.escape(code)}</code></pre>`;
    },
  };

  return env;
}

/**
 * Render a named view.
 *
 * This resolves layout return values recursively.
 */
export async function renderView(name, data = {}, options = {}) {
  const env = options.env || createEnv(options);

  const ctx = {
    ...data,
    __env: env,
  };

  const out = await renderViewOnce(name, ctx, options);

  return out;
}

async function renderViewOnce(name, ctx, options) {
  const mod = await getCompiledView(name, options.compilerOptions);
  const result = await mod.render(ctx)();

  if (
    result &&
    typeof result === "object" &&
    Object.prototype.hasOwnProperty.call(result, "layout") &&
    Object.prototype.hasOwnProperty.call(result, "sections")
  ) {
    const layoutCtx = {
      ...ctx,
      __sections: result.sections,
    };

    return await renderViewOnce(result.layout, layoutCtx, options);
  }

  return result;
}
```

---

# **16.5 Example: Register and Render a Simple View**

This example uses only:

* `TEXT`
* `INTERPOLATION`

So the runtime needs no special hooks beyond the escape fallback.

```js
registerView("hello", {
  children: [
    { type: "TEXT", value: "<h1>Hello, " },
    { type: "INTERPOLATION", value: "user.name" },
    { type: "TEXT", value: "</h1>" },
  ],
});

const html = await renderView("hello", {
  user: {
    name: "Ada <Admin>",
  },
});

console.log(html);
```

Expected output:

```html
<h1>Hello, Ada &lt;Admin&gt;</h1>
```

Why this works:

* `user.name` is rewritten as a context path.
* Escaped interpolation uses `ctx.__env.escape` when provided.
* The example `createEnv()` provides a production-safe baseline escape function.

---

# **16.6 Example: Layout Resolution with `@extends` and `@section`**

When a compiled template uses `@extends(...)`, the renderer returns:

```js
{ layout, sections }
```

The compiler does **not** render the layout automatically.

Your integration must detect this result and render the layout with:

```js
ctx.__sections = result.sections;
```

## **16.6.1 Register a layout**

```js
registerView("layouts.app", {
  children: [
    { type: "TEXT", value: "<!doctype html><html><body>" },

    {
      type: "DIRECTIVE",
      name: "yield",
      args: "'content'",
    },

    { type: "TEXT", value: "</body></html>" },
  ],
});
```

## **16.6.2 Register a child view**

```js
registerView("pages.home", {
  children: [
    {
      type: "DIRECTIVE",
      name: "extends",
      args: "'layouts.app'",
    },

    {
      type: "DIRECTIVE",
      name: "section",
      args: "'content'",
      children: [
        { type: "TEXT", value: "<main>" },
        { type: "INTERPOLATION", value: "title" },
        { type: "TEXT", value: "</main>" },
      ],
    },
  ],
});
```

## **16.6.3 Render the child**

```js
const html = await renderView("pages.home", {
  title: "Dashboard",
});

console.log(html);
```

Expected output:

```html
<!doctype html><html><body><main>Dashboard</main></body></html>
```

## **16.6.4 Why the integration matters**

The compiled child view itself does not output the layout HTML.

It returns metadata:

```js
{
  layout: "layouts.app",
  sections: {
    content: "<main>Dashboard</main>"
  }
}
```

Then the integration renders `layouts.app` with:

```js
ctx.__sections = childResult.sections;
```

The layout’s `@yield('content')` reads that child section and appends it.

---

# **16.7 Example: Includes with Scope Inheritance**

`@include(...)` compiles into a call to:

```js
await ctx.__env.include(..., ctx)
```

That final `ctx` argument is important: it lets includes inherit the parent render context.

## **16.7.1 Add include support to `createEnv()`**

The previous `createEnv()` did not include `include()`.

Here is an extended version:

```js
function createEnvWithIncludes(options = {}) {
  const env = createEnv(options);

  env.include = async function include(viewName, parentCtx) {
    const childCtx = {
      ...parentCtx,
      __env: parentCtx.__env,
    };

    return await renderViewOnce(String(viewName), childCtx, options);
  };

  env.includeIf = async function includeIf(viewName, parentCtx) {
    if (!views.has(String(viewName))) return "";
    return await env.include(viewName, parentCtx);
  };

  env.includeWhen = async function includeWhen(condition, viewName, parentCtx) {
    return condition ? await env.include(viewName, parentCtx) : "";
  };

  env.includeUnless = async function includeUnless(condition, viewName, parentCtx) {
    return !condition ? await env.include(viewName, parentCtx) : "";
  };

  env.includeFirst = async function includeFirst(names, parentCtx) {
    for (const name of names || []) {
      if (views.has(String(name))) {
        return await env.include(name, parentCtx);
      }
    }

    return "";
  };

  return env;
}
```

## **16.7.2 Register an included partial**

```js
registerView("partials.user", {
  children: [
    { type: "TEXT", value: "<p>User: " },
    { type: "INTERPOLATION", value: "user.name" },
    { type: "TEXT", value: "</p>" },
  ],
});
```

## **16.7.3 Register a page using `@include`**

```js
registerView("pages.profile", {
  children: [
    { type: "TEXT", value: "<section>" },
    {
      type: "DIRECTIVE",
      name: "include",
      args: "'partials.user'",
    },
    { type: "TEXT", value: "</section>" },
  ],
});
```

## **16.7.4 Render it**

```js
const env = createEnvWithIncludes();

const html = await renderView(
  "pages.profile",
  {
    user: { name: "Grace" },
  },
  { env }
);

console.log(html);
```

Expected output:

```html
<section><p>User: Grace</p></section>
```

---

# **16.8 Example: Component Runtime Adapter**

`COMPONENT` AST nodes compile to:

```js
await ctx.__env.renderComponent(name, props, slots, defaultHtml, ctx)
```

The compiler builds:

* `props` from `node.attrs`
* `slots` from child components named `"slot"`
* `defaultHtml` from all non-slot children

Your runtime decides what a component name means.

## **16.8.1 Component registry**

```js
const components = new Map();

export function registerComponent(name, ast) {
  components.set(name, ast);
}
```

## **16.8.2 Slot bag helper**

Slot-related directives like `@hasslot`, `@unlessslot`, and `@slotdefault` expect:

```js
ctx.$slots || ctx.slots
```

to be Map-like.

```js
function createSlotBag(slotsObject = {}) {
  const map = new Map(Object.entries(slotsObject));

  map.any = function any() {
    return map.size > 0;
  };

  return map;
}
```

## **16.8.3 Component-aware env**

```js
function createEnvWithComponents(options = {}) {
  const env = createEnvWithIncludes(options);

  env.renderComponent = async function renderComponent(
    name,
    props,
    slotsObject,
    defaultHtml,
    parentCtx
  ) {
    const componentAst = components.get(String(name));

    if (!componentAst) {
      throw new Error(`Component not found: ${name}`);
    }

    const slots = createSlotBag(slotsObject);

    const componentCtx = {
      ...parentCtx,
      ...props,

      default: defaultHtml,
      slots,
      $slots: slots,

      __env: parentCtx.__env,

      $attributes: {
        __rnAttrBag: true,
        forget() {},
      },
    };

    const source = new Compiler(componentAst, options.compilerOptions).compile();
    const mod = await importModuleFromSource(source, `rawnode-component:${name}`);

    return await mod.render(componentCtx)();
  };

  return env;
}
```

> Note
> This example compiles components on demand. A production implementation should cache compiled component modules exactly like named views.

---

# **16.9 Example: Component with `@props` and Slots**

## **16.9.1 Register a component AST**

```js
registerComponent("Panel", {
  children: [
    {
      type: "DIRECTIVE",
      name: "props",
      args: "(['title' => 'Untitled'])",
    },

    { type: "TEXT", value: "<article class=\"panel\">" },

    { type: "TEXT", value: "<header>" },
    {
      type: "RAW_INTERPOLATION",
      value: "slots.get('header') || ''",
    },
    { type: "TEXT", value: "</header>" },

    { type: "TEXT", value: "<section>" },
    {
      type: "RAW_INTERPOLATION",
      value: "default || ''",
    },
    { type: "TEXT", value: "</section>" },

    { type: "TEXT", value: "<footer>" },
    { type: "INTERPOLATION", value: "title" },
    { type: "TEXT", value: "</footer>" },

    { type: "TEXT", value: "</article>" },
  ],
});
```

## **16.9.2 Register a view using the component**

```js
registerView("pages.panel-demo", {
  children: [
    {
      type: "COMPONENT",
      name: "Panel",
      attrs: ':title="pageTitle"',
      children: [
        {
          type: "COMPONENT",
          name: "slot",
          attrs: 'name="header"',
          children: [
            { type: "TEXT", value: "<h2>" },
            { type: "INTERPOLATION", value: "pageTitle" },
            { type: "TEXT", value: "</h2>" },
          ],
        },

        { type: "TEXT", value: "<p>Panel body.</p>" },
      ],
    },
  ],
});
```

## **16.9.3 Render it**

```js
const env = createEnvWithComponents();

const html = await renderView(
  "pages.panel-demo",
  {
    pageTitle: "Welcome",
  },
  { env }
);

console.log(html);
```

Expected output:

```html
<article class="panel"><header><h2>Welcome</h2></header><section><p>Panel body.</p></section><footer>Welcome</footer></article>
```

---

# **16.10 Production Caching Strategy**

The compiler is deterministic for a given AST and options.

That means you should avoid compiling the same AST repeatedly in hot render paths.

## **16.10.1 Recommended cache levels**

| Cache           | Key                               | Value                     | When to invalidate              |
| --------------- | --------------------------------- | ------------------------- | ------------------------------- |
| AST cache       | view name / file path             | parsed AST                | source file changed             |
| Compile cache   | view name + compiler options hash | JS source string          | AST or compiler options changed |
| Module cache    | view name + compiler options hash | imported module           | JS source changed               |
| Component cache | component name + options hash     | imported component module | component AST changed           |

## **16.10.2 Practical cache key**

```js
function compilerOptionsKey(options = {}) {
  const globals =
    options.globals instanceof Set
      ? Array.from(options.globals).sort().join(",")
      : "default-globals";

  const directives =
    options.directives instanceof Map
      ? Array.from(options.directives.keys()).sort().join(",")
      : "no-custom-directives";

  return JSON.stringify({
    globals,
    directives,
  });
}
```

> Warning
> Custom directive handlers are functions. The compiler cannot automatically know whether their implementation changed. If you cache compiled output while changing directive handlers, you must invalidate the cache yourself.

---

# **16.11 Production Error Handling**

A production renderer should convert low-level errors into helpful framework-level diagnostics.

## **16.11.1 Wrap rendering**

```js
export async function renderViewSafe(name, data = {}, options = {}) {
  try {
    return await renderView(name, data, options);
  } catch (error) {
    const wrapped = new Error(`Failed to render view "${name}": ${error.message}`);
    wrapped.cause = error;
    throw wrapped;
  }
}
```

## **16.11.2 Wrap compilation**

```js
async function getCompiledViewSafe(name, compilerOptions = {}) {
  try {
    return await getCompiledView(name, compilerOptions);
  } catch (error) {
    const wrapped = new Error(`Failed to compile view "${name}": ${error.message}`);
    wrapped.cause = error;
    throw wrapped;
  }
}
```

## **16.11.3 Store generated source in development**

In development, keep generated source available for debugging:

```js
const sourceCache = new Map();

async function getCompiledViewDev(name, compilerOptions = {}) {
  if (moduleCache.has(name)) return moduleCache.get(name);

  const ast = views.get(name);
  if (!ast) throw new Error(`View not found: ${name}`);

  const source = new Compiler(ast, compilerOptions).compile();

  sourceCache.set(name, source);

  const mod = await importModuleFromSource(source, `rawnode-view:${name}`);

  moduleCache.set(name, mod);

  return mod;
}

export function getCompiledSource(name) {
  return sourceCache.get(name) || "";
}
```

Then when a render fails:

```js
console.log(
  getCompiledSource("pages.home")
    .split("\n")
    .map((line, index) => `${String(index + 1).padStart(4)} | ${line}`)
    .join("\n")
);
```

---

# **16.12 Production Security Checklist**

Because the compiler emits JavaScript source code, production integrations should enforce strict rules.

## **16.12.1 Template trust**

Templates should be treated as **trusted code**.

Do not compile user-authored templates unless you have a separate sandboxing system.

Dangerous features include:

* expression interpolation
* `@php`
* `@do`
* custom directives
* raw interpolation
* include/component names that can affect runtime resolution

## **16.12.2 Include resolution**

If include names eventually map to files, prevent path traversal.

✅ Recommended:

```js
const allowedViews = new Set([
  "partials.user",
  "partials.nav",
  "layouts.app",
]);

env.include = async function include(name, parentCtx) {
  const key = String(name);

  if (!allowedViews.has(key)) {
    throw new Error(`Include not allowed: ${key}`);
  }

  return await renderViewOnce(key, parentCtx, options);
};
```

🚫 Avoid:

```js
env.include = async (name) => {
  return await fetch(`/views/${name}.html`).then(r => r.text());
};
```

unless `name` is strictly validated.

## **16.12.3 Component resolution**

Use a component registry, not arbitrary dynamic imports from user-controlled names.

✅ Recommended:

```js
if (!components.has(name)) {
  throw new Error(`Unknown component: ${name}`);
}
```

🚫 Avoid:

```js
await import(`/components/${name}.js`);
```

unless `name` is fully controlled and validated.

## **16.12.4 Raw slot output**

Slots and default component content are HTML strings.

If component templates render slot HTML with `RAW_INTERPOLATION`, that is intentional but should be treated as trusted internal HTML.

---

# **16.13 Production Performance Checklist**

## **16.13.1 Compile once, render many**

Do:

```js
const mod = await getCompiledView("pages.home");
const htmlA = await mod.render(ctxA)();
const htmlB = await mod.render(ctxB)();
```

Avoid:

```js
const html = await new Compiler(ast).compile(); // repeated inside every request/render
```

The compiler is lightweight, but it is still unnecessary work in hot paths.

## **16.13.2 Cache components**

If components are rendered frequently, cache their compiled modules:

```js
const componentModuleCache = new Map();

async function getCompiledComponent(name, options = {}) {
  if (componentModuleCache.has(name)) {
    return componentModuleCache.get(name);
  }

  const ast = components.get(name);
  if (!ast) throw new Error(`Component not found: ${name}`);

  const source = new Compiler(ast, options.compilerOptions).compile();
  const mod = await importModuleFromSource(source, `rawnode-component:${name}`);

  componentModuleCache.set(name, mod);

  return mod;
}
```

Then update `renderComponent`:

```js
env.renderComponent = async function renderComponent(
  name,
  props,
  slotsObject,
  defaultHtml,
  parentCtx
) {
  const mod = await getCompiledComponent(String(name), options);

  const slots = createSlotBag(slotsObject);

  const componentCtx = {
    ...parentCtx,
    ...props,
    default: defaultHtml,
    slots,
    $slots: slots,
    __env: parentCtx.__env,
  };

  return await mod.render(componentCtx)();
};
```

## **16.13.3 Avoid duplicate module imports from Blob URLs**

Blob imports are useful for examples and development, but they create unique module identities.

For production:

* emit static `.js` files
* import by stable URL
* or use server-side module caching

---

# **16.14 Recommended Integration Presets**

## **16.14.1 Development preset**

```js
const devOptions = {
  compilerOptions: {
    directives: new Map([
      [
        "debug",
        (expr) => `'<pre>' + __escape(JSON.stringify(${expr}, null, 2)) + '</pre>'`,
      ],
    ]),
  },

  env: createEnvWithComponents({
    csrfToken: "dev-token",
  }),
};
```

Recommended dev behavior:

* keep compiled source available
* log `ctx.__env` calls when debugging
* throw clear errors for missing views/components
* allow debug-only custom directives

---

## **16.14.2 Production preset**

```js
const productionOptions = {
  compilerOptions: {
    directives: new Map(),
  },

  env: createEnvWithComponents({
    csrfToken: window.__CSRF_TOKEN__,
  }),
};
```

Recommended production behavior:

* precompile views when possible
* cache compiled modules
* restrict includes/components to registries
* provide hardened `escape()` and `json()`
* avoid debug directives like `@jsondd`

---

# **16.15 Quality Gate for an Integration**

Before shipping a `Compiler.js` integration, verify these items:

| Check                                            | Why it matters                                 |
| ------------------------------------------------ | ---------------------------------------------- |
| `render(ctx)()` is always awaited                | The generated renderer is async.               |
| `ctx.__env.escape` is provided                   | Centralized escaping policy.                   |
| `ctx.__env.json` is provided                     | Safer JSON output in HTML.                     |
| `ctx.__env.toEntries` handles arrays and objects | Required for `@foreach` / `@forelse`.          |
| Includes are registry-based or validated         | Prevents arbitrary view/path resolution.       |
| Components are registry-based or validated       | Prevents arbitrary component loading.          |
| Layout result objects are handled                | `@extends` returns `{ layout, sections }`.     |
| Compiled modules are cached                      | Avoids repeated compile/import work.           |
| Unknown directives are detected in development   | Prevents silent no-op directives.              |
| Raw interpolation is audited                     | Prevents accidental XSS.                       |
| `@php` usage is restricted                       | Prevents unsafe code injection from templates. |

---

# **16.16 Summary**

A production RawNode Reactive compiler integration should treat `Compiler.js` as a focused, deterministic code generator:

```text
AST → ESM source → render(ctx) → async HTML/layout result
```

The surrounding runtime must provide:

* module loading
* caching
* `ctx.__env`
* include resolution
* component resolution
* layout rendering
* security policy
* diagnostics

When those responsibilities are separated cleanly, `Compiler.js` becomes a powerful foundation for a Blade-like, isomorphic rendering pipeline while staying small, predictable, and framework-adaptable.

---

Reply: **“Begin Chapter 17”** to continue.

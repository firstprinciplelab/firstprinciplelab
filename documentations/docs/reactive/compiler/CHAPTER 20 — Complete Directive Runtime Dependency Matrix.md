# **RawNode Reactive Compiler — `resources/assets/js/reactive/compiler/Compiler.js` Documentation**

## **CHAPTER 20 — Complete Directive Runtime Dependency Matrix**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **20.1 Purpose of This Chapter**

This chapter gives you a practical, production-focused matrix for answering one question quickly:

> “If my template uses this directive, what runtime support must exist?”

`Compiler.js` is not only a compiler. It is also a contract generator.

When it compiles directives, it emits JavaScript that may depend on:

* `ctx`
* `ctx.__env`
* `ctx.__sections`
* `ctx.$slots`
* `ctx.slots`
* `ctx.$attributes`
* `ctx.attributes`
* local variables created by loops/macros
* generated temporary variables

This chapter groups every compiler-supported feature by its runtime dependencies so you can build, test, and audit a complete RawNode Reactive rendering environment.

---

# **20.2 Runtime Dependency Categories**

Every feature emitted by the compiler falls into one of these categories.

| Category                           | Meaning                                                          |   |                  |
| ---------------------------------- | ---------------------------------------------------------------- | - | ---------------- |
| **No external runtime dependency** | Works with plain `ctx`, or even no special `ctx` data.           |   |                  |
| **Uses `ctx` data**                | Reads values from the render context after expression rewriting. |   |                  |
| **Uses `ctx.__env`**               | Requires one or more environment methods.                        |   |                  |
| **Uses `ctx.__sections`**          | Participates in layout/section inheritance.                      |   |                  |
| **Uses slot bag**                  | Reads `ctx.$slots                                                |   | ctx.slots`.      |
| **Uses attribute bag**             | Reads/mutates `ctx.$attributes                                   |   | ctx.attributes`. |
| **Emits raw JavaScript**           | Can execute code directly in the generated render function.      |   |                  |
| **Security-sensitive output**      | Emits unescaped HTML/attributes/JSON/etc.                        |   |                  |

---

# **20.3 Features That Work Without `ctx.__env`**

These are the simplest compiler features. They do not require environment hooks.

They may still read values from `ctx`, but they do not call `ctx.__env.*`.

| Feature               | Node / Directive            |                  Needs `ctx.__env`? | Notes                                                              |
| --------------------- | --------------------------- | ----------------------------------: | ------------------------------------------------------------------ |
| Literal text          | `TEXT`                      |                                ❌ No | Appends escaped JS template literal text into `html`.              |
| Escaped interpolation | `INTERPOLATION`             |                     ❌ Optional only | Uses `ctx.__env.escape` if present, else built-in escape fallback. |
| Raw interpolation     | `RAW_INTERPOLATION`         |                                ❌ No | Appends unescaped value. Security-sensitive.                       |
| `@if`                 | `DIRECTIVE: if`             |                                ❌ No | Reads condition from transformed `ctx` expression.                 |
| `@elseif`             | `DIRECTIVE: elseif`         |                                ❌ No | Marker that emits `} else if (...) {`.                             |
| `@else`               | `DIRECTIVE: else`           |                                ❌ No | Marker that emits `} else {`.                                      |
| `@unless`             | `DIRECTIVE: unless`         |                                ❌ No | Negated `if`.                                                      |
| `@switch`             | `DIRECTIVE: switch`         |                                ❌ No | Emits native JS `switch`.                                          |
| `@case`               | `DIRECTIVE: case`           |                                ❌ No | Emits native JS `case`.                                            |
| `@default`            | `DIRECTIVE: default`        |                                ❌ No | Emits native JS `default:`.                                        |
| `@break`              | `DIRECTIVE: break`          |                                ❌ No | Emits `break;`.                                                    |
| `@continue`           | `DIRECTIVE: continue`       |                                ❌ No | Emits `continue;`.                                                 |
| `@do`                 | `DIRECTIVE: do`             |                                ❌ No | Emits transformed expression as statement.                         |
| `@for`                | `DIRECTIVE: for`            |                                ❌ No | Emits native JS `for (...)`.                                       |
| `@while`              | `DIRECTIVE: while`          |                                ❌ No | Emits native JS `while (...)`.                                     |
| `@isset`              | `DIRECTIVE: isset`          |                                ❌ No | Checks expression is not `undefined` and not `null`.               |
| `@extends`            | `DIRECTIVE: extends`        |                                ❌ No | Sets local `layout`; integration must later resolve layout result. |
| `@section`            | `DIRECTIVE: section`        |                                ❌ No | Stores content in local `sections`.                                |
| `@yield`              | `DIRECTIVE: yield`          | ❌ No, but may read `ctx.__sections` | Resolves local section / child section / default.                  |
| `@parent`             | `DIRECTIVE: parent`         |                                ❌ No | Emits hidden parent token string.                                  |
| `@macro`              | `DIRECTIVE: macro`          |                                ❌ No | Defines async local function.                                      |
| `@call`               | `DIRECTIVE: call`           |                                ❌ No | Awaits expression and appends result.                              |
| `@island`             | `DIRECTIVE: island`         |                                ❌ No | Emits `<div data-rn-island="...">`.                                |
| `@islandfallback`     | `DIRECTIVE: islandfallback` |                                ❌ No | Appends expression result.                                         |
| `@verbatim`           | `DIRECTIVE: verbatim`       |                                ❌ No | Processes children normally.                                       |
| `@php` block          | `DIRECTIVE: php`            |                                ❌ No | Injects raw JS from `TEXT` children. Security-sensitive.           |

> Warning
> “Does not require `ctx.__env`” does **not** mean “safe for untrusted templates.” Directives like `@php`, `@do`, raw interpolation, and complex expressions can still execute arbitrary JavaScript in the render environment.

---

# **20.4 Features That Optionally Use `ctx.__env`**

These features have a built-in fallback, but can be customized by `ctx.__env`.

| Feature               | Runtime hook              | Fallback                             | Notes                                    |
| --------------------- | ------------------------- | ------------------------------------ | ---------------------------------------- |
| Escaped interpolation | `ctx.__env.escape(value)` | Built-in HTML escape for `& < > " '` | Used by `INTERPOLATION`.                 |
| `@json`               | `ctx.__env.json(value)`   | `JSON.stringify(value)`              | Fallback is not HTML-safe JSON encoding. |
| `@jsondd`             | `ctx.__env.json(value)`   | `JSON.stringify(value)`              | Output wrapped in `<pre>...</pre>`.      |

## **20.4.1 Recommended production implementation**

```js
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
};
```

> Tip
> Always provide `ctx.__env.json` in production if `@json` or `@jsondd` can render into HTML.

---

# **20.5 Features That Require `ctx.__env`**

The following directives will call `ctx.__env.*` directly.

If the method is missing, rendering will throw.

---

## **20.5.1 Loop runtime**

| Feature    | Required hook                     | Required return                  |
| ---------- | --------------------------------- | -------------------------------- |
| `@foreach` | `ctx.__env.toEntries(collection)` | Iterable of `[key, value]` pairs |
| `@forelse` | `ctx.__env.toEntries(collection)` | Iterable of `[key, value]` pairs |

### Production-ready `toEntries()`

```js
function toEntries(value) {
  if (value == null) return [];

  if (Array.isArray(value)) {
    return value.entries();
  }

  if (value instanceof Map) {
    return value.entries();
  }

  if (value instanceof Set) {
    return Array.from(value).map((item, index) => [index, item]);
  }

  if (typeof value === "object") {
    return Object.entries(value);
  }

  return [];
}
```

> Note
> `@foreach` and `@forelse` do not iterate collections directly. They always go through `ctx.__env.toEntries(...)`.

---

## **20.5.2 Include runtime**

| Feature          | Required hook                       | Awaited? | Notes                                         |
| ---------------- | ----------------------------------- | -------: | --------------------------------------------- |
| `@include`       | `ctx.__env.include(..., ctx)`       |    ✅ Yes | Passes `ctx` explicitly for inherited scope.  |
| `@includeIf`     | `ctx.__env.includeIf(..., ctx)`     |    ✅ Yes | Runtime decides if include exists.            |
| `@includeWhen`   | `ctx.__env.includeWhen(..., ctx)`   |    ✅ Yes | Runtime receives compiled args.               |
| `@includeUnless` | `ctx.__env.includeUnless(..., ctx)` |    ✅ Yes | Runtime receives compiled args.               |
| `@includeFirst`  | `ctx.__env.includeFirst(..., ctx)`  |    ✅ Yes | Runtime resolves first available view.        |
| `@each`          | `ctx.__env.each(..., ctx)`          |    ✅ Yes | Runtime implements repeated partial behavior. |

### Minimal include adapter

```js
function createIncludeEnv(viewRegistry, renderView) {
  return {
    async include(name, parentCtx) {
      return await renderView(String(name), parentCtx);
    },

    async includeIf(name, parentCtx) {
      return viewRegistry.has(String(name))
        ? await renderView(String(name), parentCtx)
        : "";
    },

    async includeWhen(condition, name, parentCtx) {
      return condition
        ? await renderView(String(name), parentCtx)
        : "";
    },

    async includeUnless(condition, name, parentCtx) {
      return !condition
        ? await renderView(String(name), parentCtx)
        : "";
    },

    async includeFirst(names, parentCtx) {
      for (const name of names || []) {
        if (viewRegistry.has(String(name))) {
          return await renderView(String(name), parentCtx);
        }
      }

      return "";
    },

    async each(viewName, collection, itemName, emptyView, parentCtx) {
      const entries = parentCtx.__env.toEntries(collection);
      let html = "";
      let any = false;

      for (const [, item] of entries) {
        any = true;

        const childCtx = {
          ...parentCtx,
          [itemName || "item"]: item,
        };

        html += await renderView(String(viewName), childCtx);
      }

      if (!any && emptyView) {
        html += await renderView(String(emptyView), parentCtx);
      }

      return html;
    },
  };
}
```

> Note
> The exact argument shape for include-like directives depends on how the template writes the directive args. The compiler forwards the transformed argument list and `ctx`; the runtime owns final interpretation.

---

## **20.5.3 Stack runtime**

| Feature    | Required hook                         | Return value |
| ---------- | ------------------------------------- | ------------ |
| `@push`    | `ctx.__env.push(name, content)`       | ignored      |
| `@prepend` | `ctx.__env.prepend(name, content)`    | ignored      |
| `@stack`   | `ctx.__env.stack(name, defaultValue)` | string       |

### Stack adapter

```js
function createStackEnv() {
  const stacks = new Map();

  return {
    push(name, content) {
      const key = String(name ?? "");
      stacks.set(key, (stacks.get(key) || "") + String(content ?? ""));
    },

    prepend(name, content) {
      const key = String(name ?? "");
      stacks.set(key, String(content ?? "") + (stacks.get(key) || ""));
    },

    stack(name, fallback = "") {
      const key = String(name ?? "");
      return stacks.has(key) ? stacks.get(key) : fallback;
    },
  };
}
```

---

## **20.5.4 Form helper runtime**

| Feature   | Required hook                   | Expected output |
| --------- | ------------------------------- | --------------- |
| `@csrf`   | `ctx.__env.csrfField()`         | HTML string     |
| `@method` | `ctx.__env.methodField(method)` | HTML string     |

### Safe implementation

```js
function createFormEnv({ csrfToken } = {}) {
  const escape = (value) =>
    String(value ?? "").replace(/[&<>"']/g, (c) =>
      c === "&" ? "&amp;" :
      c === "<" ? "&lt;" :
      c === ">" ? "&gt;" :
      c === '"' ? "&quot;" :
      "&#039;"
    );

  return {
    csrfField() {
      return `<input type="hidden" name="_token" value="${escape(csrfToken)}">`;
    },

    methodField(method) {
      return `<input type="hidden" name="_method" value="${escape(method)}">`;
    },
  };
}
```

---

## **20.5.5 Empty-check runtime**

| Feature  | Required hook              | Expected output |
| -------- | -------------------------- | --------------- |
| `@empty` | `ctx.__env.isEmpty(value)` | boolean-like    |

### Recommended implementation

```js
function isEmpty(value) {
  if (value == null) return true;
  if (value === false) return true;
  if (typeof value === "string") return value.length === 0;
  if (Array.isArray(value)) return value.length === 0;
  if (value instanceof Map || value instanceof Set) return value.size === 0;
  if (typeof value === "object") return Object.keys(value).length === 0;

  return false;
}
```

---

# **20.6 Component Runtime Dependencies**

`Compiler.js` has two component mechanisms.

They are similar in goal but different in emitted runtime calls.

---

## **20.6.1 Component node form**

This is used when the AST node itself is:

```js
{
  type: "COMPONENT",
  name: "Card",
  attrs: "...",
  children: [...]
}
```

The compiler emits a call to:

```js
ctx.__env.renderComponent(name, props, slots, defaultHtml, ctx)
```

| Runtime hook                     | Awaited? | Required when                |
| -------------------------------- | -------: | ---------------------------- |
| `ctx.__env.renderComponent(...)` |    ✅ Yes | Any `COMPONENT` node appears |

### Runtime signature

```ts
renderComponent(
  name: string,
  props: Record<string, any>,
  slots: Record<string, string>,
  defaultHtml: string,
  ctx: object
): string | Promise<string>
```

### Minimal implementation

```js
const env = {
  async renderComponent(name, props, slots, defaultHtml, ctx) {
    if (name === "Card") {
      return `
        <article class="card">
          <header>${slots.header || ""}</header>
          <section>${defaultHtml}</section>
        </article>
      `;
    }

    throw new Error(`Unknown component: ${name}`);
  },
};
```

---

## **20.6.2 Directive component form**

This is used for Blade-like component blocks:

```blade
@component(...)
  @slot(...)
  @endslot
@endcomponent
```

The compiler emits calls to:

```js
ctx.__env.startComponent(...)
ctx.__env.endComponent(buffer)
ctx.__env.startSlot(...)
ctx.__env.endSlot(buffer)
```

| Feature      | Required hook                                    |
| ------------ | ------------------------------------------------ |
| `@component` | `startComponent(...)`, `endComponent(buffer)`    |
| `@slot`      | `startSlot(name, startIndex)`, `endSlot(buffer)` |
| `@once`      | `startOnce(key, startIndex)`, `endOnce(buffer)`  |

> Note
> These hooks are capture-oriented. The compiler passes buffer positions so the runtime can decide what range was captured and how to replace it.

---

# **20.7 Slot Runtime Dependencies**

Slot directives do not call `ctx.__env`.

Instead, they inspect:

```js
ctx.$slots || ctx.slots
```

The expected value is Map-like.

| Feature                       | Required slot bag behavior |
| ----------------------------- | -------------------------- |
| `@slotdefault(name, default)` | `.has(name)`               |
| `@hasslot(name)`              | `.has(name)`               |
| `@slotexists(name)`           | `.has(name)`               |
| `@unlessslot(name)`           | `.has(name)`               |
| `@hasanyslot`                 | `.any()`                   |

## **20.7.1 Slot bag implementation**

```js
function createSlotBag(slots = {}) {
  const map = new Map(Object.entries(slots));

  map.any = function any() {
    return map.size > 0;
  };

  return map;
}
```

## **20.7.2 Component context example**

```js
const componentCtx = {
  ...parentCtx,
  ...props,
  default: defaultHtml,

  slots: createSlotBag(slotsObject),
  $slots: createSlotBag(slotsObject),

  __env: parentCtx.__env,
};
```

> Tip
> Use the same slot bag instance for both `slots` and `$slots` if possible.

---

# **20.8 Attribute Bag Runtime Dependencies**

`@props(...)` may read and mutate:

```js
ctx.$attributes
ctx.attributes
```

Only objects marked with `.__rnAttrBag` are treated as attribute bags.

| Required property | Meaning                                            |
| ----------------- | -------------------------------------------------- |
| `__rnAttrBag`     | Truthy marker that this is a RawNode attribute bag |
| `forget(key)`     | Removes a consumed prop from the bag               |

## **20.8.1 Minimal attribute bag**

```js
function createAttributeBag(attrs = {}) {
  const data = { ...attrs };

  return {
    __rnAttrBag: true,

    forget(key) {
      delete data[key];
    },

    all() {
      return { ...data };
    },
  };
}
```

## **20.8.2 Component context example**

```js
const componentCtx = {
  ...parentCtx,
  ...props,

  $attributes: createAttributeBag(props),
  attributes: createAttributeBag(props),

  __env: parentCtx.__env,
};
```

> Note
> `@props` only assigns defaults when `ctx[key] === undefined`. Existing prop values are preserved.

---

# **20.9 Layout Runtime Dependencies**

The compiler supports layouts internally, but the runtime must complete the layout resolution.

## **20.9.1 Compiler output behavior**

If a template uses:

```blade
@extends('layouts.app')
```

the compiled render returns:

```js
{
  layout,
  sections
}
```

instead of HTML.

## **20.9.2 Runtime responsibility**

Your renderer must detect this object and render the layout with:

```js
ctx.__sections = sections;
```

## **20.9.3 Layout resolver**

```js
async function renderWithLayouts(viewName, ctx, loadView) {
  const mod = await loadView(viewName);
  const result = await mod.render(ctx)();

  if (
    result &&
    typeof result === "object" &&
    "layout" in result &&
    "sections" in result
  ) {
    return await renderWithLayouts(
      result.layout,
      {
        ...ctx,
        __sections: result.sections,
      },
      loadView
    );
  }

  return result;
}
```

## **20.9.4 Prevent recursive layouts**

Production integrations should guard against infinite layout loops.

```js
async function renderWithLayouts(viewName, ctx, loadView, seen = new Set()) {
  if (seen.has(viewName)) {
    throw new Error(`Recursive layout detected: ${viewName}`);
  }

  seen.add(viewName);

  const mod = await loadView(viewName);
  const result = await mod.render(ctx)();

  if (
    result &&
    typeof result === "object" &&
    "layout" in result &&
    "sections" in result
  ) {
    return await renderWithLayouts(
      result.layout,
      {
        ...ctx,
        __sections: result.sections,
      },
      loadView,
      seen
    );
  }

  return result;
}
```

---

# **20.10 Security-Sensitive Directive Matrix**

These features should be audited carefully.

| Feature               | Why sensitive                         | Recommended policy                 |
| --------------------- | ------------------------------------- | ---------------------------------- |
| `RAW_INTERPOLATION`   | Outputs unescaped HTML                | Only trusted/sanitized HTML.       |
| `@php`                | Emits executable JS                   | Trusted templates only.            |
| `@do`                 | Emits transformed JS statement        | Trusted templates only.            |
| `@json`               | Fallback JSON is not HTML-encoded     | Provide `ctx.__env.json`.          |
| `@jsondd`             | Same as `@json`, inside `<pre>`       | Dev/debug only or safe JSON hook.  |
| `@class`              | Class keys are raw strings            | Use trusted class keys only.       |
| `@style`              | Style keys are raw CSS snippets       | Use trusted CSS snippets only.     |
| `@island`             | Attribute value is raw stringified ID | Use safe IDs only.                 |
| `@props` dynamic keys | Can mutate arbitrary `ctx` keys       | Avoid untrusted dynamic prop keys. |
| Custom directives     | Emit JS source strings                | Review like compiler plugins.      |
| Includes              | Names may resolve templates/files     | Use allowlisted registries.        |
| Components            | Names may resolve code/templates      | Use allowlisted registries.        |

---

# **20.11 Minimal Complete `ctx.__env` for Broad Compatibility**

This implementation covers most non-component, non-capture directives.

It is suitable as a development baseline.

```js
export function createCompilerEnv(options = {}) {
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
      if (Array.isArray(value)) return value.entries();
      if (value instanceof Map) return value.entries();
      if (value instanceof Set) {
        return Array.from(value).map((item, index) => [index, item]);
      }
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
      stacks.set(key, (stacks.get(key) || "") + String(content ?? ""));
    },

    prepend(name, content) {
      const key = String(name ?? "");
      stacks.set(key, String(content ?? "") + (stacks.get(key) || ""));
    },

    stack(name, fallback = "") {
      const key = String(name ?? "");
      return stacks.has(key) ? stacks.get(key) : fallback;
    },

    csrfField() {
      return `<input type="hidden" name="_token" value="${env.escape(options.csrfToken ?? "")}">`;
    },

    methodField(method) {
      return `<input type="hidden" name="_method" value="${env.escape(method)}">`;
    },

    docsCode(...args) {
      const code = args.length === 1 ? args[0] : args[1];
      return `<pre><code>${env.escape(code)}</code></pre>`;
    },

    async include() {
      throw new Error("ctx.__env.include is not configured.");
    },

    async includeIf() {
      return "";
    },

    async includeWhen(condition, ...args) {
      return condition ? await env.include(...args) : "";
    },

    async includeUnless(condition, ...args) {
      return !condition ? await env.include(...args) : "";
    },

    async includeFirst(names, ctx) {
      for (const name of names || []) {
        try {
          return await env.include(name, ctx);
        } catch {
          // keep trying
        }
      }

      return "";
    },

    async each() {
      throw new Error("ctx.__env.each is not configured.");
    },

    async renderComponent(name) {
      throw new Error(`ctx.__env.renderComponent is not configured for component: ${name}`);
    },
  };

  return env;
}
```

---

# **20.12 Dependency Audit Checklist**

Use this checklist per template or view group.

## **20.12.1 If template uses loops**

Required:

```text
ctx.__env.toEntries
```

Test:

```js
await render({
  items: [],
  __env: createCompilerEnv(),
})();
```

---

## **20.12.2 If template uses includes**

Required:

```text
ctx.__env.include
ctx.__env.includeIf
ctx.__env.includeWhen
ctx.__env.includeUnless
ctx.__env.includeFirst
ctx.__env.each
```

Best practice:

```text
include names must resolve through an allowlisted view registry
```

---

## **20.12.3 If template uses components**

Required for component nodes:

```text
ctx.__env.renderComponent
```

Required for directive components:

```text
ctx.__env.startComponent
ctx.__env.endComponent
ctx.__env.startSlot
ctx.__env.endSlot
```

Required for slot directives inside component templates:

```text
ctx.$slots or ctx.slots
```

---

## **20.12.4 If template uses layout inheritance**

Required integration behavior:

```text
detect { layout, sections }
render layout with ctx.__sections = sections
prevent recursive layouts
```

---

## **20.12.5 If template uses props**

Optional but recommended:

```text
ctx.$attributes or ctx.attributes as RawNode attribute bag
```

Required shape:

```js
{
  __rnAttrBag: true,
  forget(key) {}
}
```

---

# **20.13 Summary**

This chapter gives you the runtime dependency map for every major `Compiler.js` feature.

The key production lesson is:

```text
The compiler emits JavaScript.
The runtime must provide the environment the emitted JavaScript expects.
```

A stable RawNode Reactive compiler integration depends on:

* knowing which directives your templates use
* validating unknown directives early
* implementing only the `ctx.__env` hooks you need
* hardening security-sensitive output paths
* resolving layouts intentionally
* normalizing slots and attributes for components
* caching compiled modules
* auditing raw output surfaces

Once this matrix is satisfied, templates compiled by `Compiler.js` can render predictably across SSR, CSR, and isomorphic RawNode environments.

---

Reply: **“Begin Chapter 21”** to continue.

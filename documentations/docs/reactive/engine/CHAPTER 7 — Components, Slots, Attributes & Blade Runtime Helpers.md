# **RawNode Reactive — Engine.js Documentation**

## **CHAPTER 7 — Components, Slots, Attributes & Blade Runtime Helpers**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter covers the part of `Engine.js` that makes RawNode Reactive feel **Blade-like instead of string-template-like**.

In this module, components are not a separate mini-framework. They are the result of a single coordinated system:

* the compiler lowers component tags into `ctx.__env.renderComponent(...)`
* the runtime resolves inline or file-backed component views
* props become an `AttributesBag`
* default and named slots become safe HTML wrappers plus a slot helper bag
* the final component context is passed through the same proxy model used by root views and includes

That design is why Blade-style concepts such as `$attributes`, `$slot`, `$slots`, named slots, `@component`, `@slot`, `@once`, `include()`, `old()`, `csrfField()`, and `stack()` all live in one place: the per-render `data.__env` helper bag created by `_setupEnv()`.

---

# **2. What This Layer Solves**

Without this layer, component rendering in RawNode Reactive would be awkward in at least four ways:

* component tags would need their own runtime unrelated to views
* attributes would be plain objects instead of mergeable Blade-like bags
* slots would just be strings with no helper API
* helper behavior would differ between root views, partials, and components

`Engine.js` solves that by introducing a small set of runtime primitives:

| Primitive                     | Responsibility                                                                       |
| ----------------------------- | ------------------------------------------------------------------------------------ |
| `safeHtml()` / `__RNSafeHtml` | mark trusted HTML so it is not escaped again                                         |
| `AttributesBag`               | hold and merge component attributes with Blade-like ergonomics                       |
| `__rn_createSlotsBag()`       | expose `has()`, `render()`, `any()`, `fallthrough()`, and `forward()` on named slots |
| `createProxy()`               | unify helper access, signal/computed unwrapping, and safe-object handling            |
| `data.__env`                  | host all Blade-style runtime helpers, including components and includes              |

All of these live directly in `Engine.js` and are wired together by `_setupEnv()` and `renderComponent()`.

---

# **3. Mental Model**

The component/runtime-helper pipeline is easiest to understand like this:

```text
<x-alert> ... </x-alert>
@component(...) ... @slot(...) ... @endcomponent
include(...)
stack(...)
old(...)
csrfField(...)
        │
        ▼
Compiler emits runtime helper calls
        │
        ├─ ctx.__env.renderComponent(...)
        ├─ ctx.__env.include(...)
        ├─ ctx.__env.stack(...)
        ├─ ctx.__env.escape(...)
        └─ ctx.__env.docsCode(...)
        │
        ▼
Engine._setupEnv() creates helper bag
        │
        ├─ componentStack / onceSet / stacks
        ├─ AttributesBag(props)
        ├─ slotsBag(namedSlots)
        ├─ safeHtml(defaultSlot / namedSlotHtml)
        └─ child contexts via createProxy(...)
        │
        ▼
_component view executes with:
  attributes / $attributes
  slot / $slot
  slots / $slots
  title / $title / hasTitle / $hasTitle
  shared __env and $store
```

The compile-time handoff is explicit: component nodes are lowered into `await ctx.__env.renderComponent(name, props, slots, defaultSlot, ctx)`, and at runtime `renderComponent()` turns that data into a real component context with Blade-ish fields and helper access.

---

# **4. Safe HTML, Escaping & Proxy Behavior**

# **4.1 Core rules**

The rules below come from `__rnUnwrap`, `__rnEscape`, `safeHtml`, `AttributesBag`, the slot bag helper, and `createProxy()`.

| Value shape                                  | What the engine does                      |
| -------------------------------------------- | ----------------------------------------- |
| signal/computed function                     | unwraps it first                          |
| `null` / `undefined`                         | becomes empty string in escaping contexts |
| plain string / scalar                        | HTML-escaped by `__rnEscape()`            |
| object with `__rnSafeHtml`                   | treated as already safe                   |
| `AttributesBag`                              | treated as safe and stringified directly  |
| object with `toHtml()`                       | `toHtml()` result is used directly        |
| plain object read through proxy              | wrapped with `reactive()` on access       |
| safe HTML / attribute bag read through proxy | **not** reactive-wrapped                  |

The two most important implications are:

1. **safe objects bypass escaping**
2. **safe objects are also excluded from the proxy’s reactive wrapping**

## **4.2 Why this matters**

This is what makes these Blade-like patterns work correctly:

* `{{ $attributes }}` does not get escaped into text
* `{{ $slot }}` can render real HTML produced by child template output
* named slots can be exposed as `$title` or `title` without being mangled
* helper-generated HTML such as `csrfField()` can be returned safely as markup

## **4.3 Direct function views are different**

A crucial distinction:

> **Compiled templates get automatic escaping for `{{ ... }}`. Direct JavaScript view functions do not.**

The compiler emits `__escape(...)` for normal interpolations, but a direct function passed to `render()` just returns whatever string you build manually, and `render()` inserts that HTML into a `<template>` element without adding any extra escaping layer. Use `ctx.escape(...)` explicitly in hand-written JS view functions when you are printing untrusted text.

## **4.4 Example — manual escaping in a direct view**

```js
import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

const engine = new VanillaBlade();

const view = (ctx) => `
  <section>
    <p>${ctx.escape('<em>unsafe user text</em>')}</p>
  </section>
`;

const mounted = await engine.render(view, {});
document.body.appendChild(mounted);
```

The `<em>` tags are rendered as text here because the direct view explicitly called `ctx.escape(...)`. Without that call, a hand-written JS string view would insert raw HTML into the DOM.

> **Warning**
>
> Any object with a `toHtml()` method is also treated as trusted output by `__rnEscape()`. That is convenient for Htmlable-style objects, but it also means the trust boundary is **behavioral**, not type-checked. Keep `toHtml()` objects under your control.

---

# **5. `AttributesBag`**

`AttributesBag` is the engine’s Blade-style attribute container. It is marked both as an attribute bag and as safe HTML, so it can flow through `{{ $attributes }}` without being escaped into plain text.

## **5.1 Available methods**

The methods below are defined directly on `AttributesBag`.

| Method                 | Returns             | Behavior                                              |
| ---------------------- | ------------------- | ----------------------------------------------------- |
| `all()`                | plain object        | shallow copy of all attributes                        |
| `has(key)`             | boolean             | key existence check                                   |
| `get(key, def = null)` | any                 | value lookup with default                             |
| `forget(key)`          | same bag            | mutates current bag by deleting keys                  |
| `only(keys)`           | new `AttributesBag` | keeps only selected keys                              |
| `except(keys)`         | new `AttributesBag` | removes selected keys                                 |
| `merge(more)`          | new `AttributesBag` | merges attributes, special-casing `class` and `style` |
| `class(value)`         | new `AttributesBag` | shorthand for `merge({ class: value })`               |
| `style(value)`         | new `AttributesBag` | shorthand for `merge({ style: value })`               |
| `toString()`           | string              | serializes to HTML attributes                         |

## **5.2 Mutable vs immutable behavior**

This is a subtle but important distinction:

* `forget()` **mutates** the current bag and returns `this`
* `only()`, `except()`, `merge()`, `class()`, and `style()` return **new** bags

That means method chains like:

```blade
{{ $attributes.merge({ type: 'button' }).class('btn') }}
```

are safe and non-destructive, while:

```blade
{{ $attributes.forget('id') }}
```

changes the current bag instance.

## **5.3 Class merging rules**

Class merging is handled by `__rn_normClass()` and `__rn_mergeClass()`. It supports:

* strings: split on whitespace
* arrays: flatten recursively
* objects: include keys whose values are truthy after `__rnUnwrap()`
* duplicate removal while preserving first-seen order

### **Examples of accepted class input**

| Input                            | Resulting normalized classes |
| -------------------------------- | ---------------------------- |
| `"btn primary"`                  | `["btn", "primary"]`         |
| `["btn", ["primary", "lg"]]`     | `["btn", "primary", "lg"]`   |
| `{ btn: true, disabled: false }` | `["btn"]`                    |

## **5.4 Style merging rules**

Style merging is handled by `__rn_normStyle()` and `__rn_mergeStyle()`. It supports:

* CSS strings like `"color:red; font-weight:bold"`
* arrays of style inputs merged left to right
* objects whose nullish/false values are skipped, with remaining values coerced to strings after `__rnUnwrap()`

Later entries override earlier ones because the merge step builds `{ ...A, ...B }`.

## **5.5 Serialization rules**

`AttributesBag.toString()`:

* skips `null`, `undefined`, and `false`
* skips invalid attribute names that do not match the safe-name regex
* prints boolean `true` as a bare attribute
* escapes all non-boolean values with `__rnEscape()`

This means:

```js
new AttributesBag({
  class: "btn",
  disabled: true,
  hidden: false,
  title: '<unsafe>'
})
```

serializes conceptually as:

```html
 class="btn" disabled title="&lt;unsafe&gt;"
```

## **5.6 Example — attribute merging in a component**

```js
import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

const engine = new VanillaBlade({
  components: {
    button: `
      <button{{ $attributes.merge({ type: 'button' }).class('btn') }}>
        {{ $slot }}
      </button>
    `
  }
});

const view = async (ctx) => `
  <div>
    ${await ctx.renderComponent(
      "button",
      { class: "primary", disabled: true },
      {},
      "Save profile"
    )}
  </div>
`;

const mounted = await engine.render(view, {});
document.body.appendChild(mounted);
```

In this example:

* `type="button"` is injected by `merge(...)`
* `class="primary"` and `"btn"` are merged without duplication
* `disabled: true` becomes a bare boolean attribute on output

> **Tip**
>
> Because `toString()` includes leading spaces before each emitted attribute, Blade-style usage like `<button{{ $attributes }}>` is the most natural pattern in component templates.

---

# **6. Slots**

The slot system in `Engine.js` has both a **compile-time** part and a **runtime** part.

## **6.1 Compile-time lowering of component slots**

When the compiler sees a component node, it separates child `<x-slot>` nodes from ordinary children:

* named slot children become entries in a `slots` object
* all remaining children become the **default slot**
* the compiler then emits `await ctx.__env.renderComponent(name, props, slots, defaultSlot, ctx)`

That means component slots are not parsed later out of raw HTML strings. They are structured deliberately during compilation.

## **6.2 Runtime slot bag API**

At runtime, named slot content is wrapped with `__rn_createSlotsBag(slotsObj)`. That object receives helper methods via `Object.defineProperties(...)`.

| Method                        | Return type | Meaning                                               |
| ----------------------------- | ----------- | ----------------------------------------------------- |
| `has(name)`                   | boolean     | slot exists and trimmed content is non-empty          |
| `render(name, def = '')`      | safe HTML   | render slot or default                                |
| `any()`                       | boolean     | at least one named slot has non-empty content         |
| `fallthrough(name, def = '')` | safe HTML   | render empty string if slot exists, otherwise default |
| `forward(name)`               | safe HTML   | render slot if present, else empty string             |

All of these methods trim slot HTML before testing or returning it, and the returned content is wrapped as safe HTML. That is why `{{ $slots.render('footer') }}` behaves like real slot output instead of escaped text.

## **6.3 Directive-based component and slot capture**

Blade directive components use an internal `componentStack` inside `data.__env`:

* `startComponent(...)` pushes a component frame
* `startSlot(name, startLen)` pushes a slot frame
* `endSlot(buffer)` trims and stores the captured slot HTML in the parent component frame
* `endComponent(buffer)` captures the default slot, resolves the component, and replaces the buffered region with rendered HTML

A particularly Blade-like behavior appears in `endComponent(...)`: if a parent component frame already has named slots, unused ones are inherited into the child component frame before rendering. That is explicit in the parent-slot copy loop.

## **6.4 What a component receives**

When `renderComponent()` builds the component context, it injects:

| Field                        | Meaning                                     |
| ---------------------------- | ------------------------------------------- |
| `attributes` / `$attributes` | `AttributesBag` built from props            |
| `slot` / `$slot`             | default slot HTML wrapped with `safeHtml()` |
| `slots` / `$slots`           | slot bag helper object                      |
| `title` / `$title`           | named slot content as safe HTML             |
| `hasTitle` / `$hasTitle`     | boolean for named slot presence             |

That named-slot aliasing happens in the loop that adds both `$title` and `title`, plus `hasTitle` and `$hasTitle`, for every named slot key.

## **6.5 Example — named slots with component tags**

```js
import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

const engine = new VanillaBlade({
  components: {
    card: `
      <article{{ $attributes.class('card') }}>
        @if($hasTitle)
          <h2>{{ $title }}</h2>
        @endif

        <div class="body">{{ $slot }}</div>
        <footer>{{ $slots.render('footer', 'No footer provided') }}</footer>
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
  user: { name: "Ada" }
});

document.body.appendChild(mounted);
```

This demonstrates the full handoff:

1. `<x-card>` is compiled as a component call
2. `<x-slot name="title">` becomes a named slot entry
3. the remaining child content becomes the default slot
4. the component receives `$title`, `$slot`, and `$slots.render(...)` at runtime

## **6.6 A very important trust boundary**

`renderComponent()` wraps both the default slot string and each named slot string with `safeHtml(...)` before exposing them to the component. That is correct for compiler-generated slot HTML, because the compiler has already escaped ordinary `{{ ... }}` content inside those slot buffers. But it also means:

> **When you call `ctx.renderComponent(...)` manually and pass raw strings for slots, those strings are treated as already-safe HTML inside the receiving component.**

So this is safe:

```js
await ctx.renderComponent("card", {}, {}, "Hello")
```

But this is only safe if you trust the HTML:

```js
await ctx.renderComponent("card", {}, { title: userSuppliedHtml }, bodyHtml)
```

## **6.7 Example — manual slot rendering**

```js
import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

const engine = new VanillaBlade({
  components: {
    alert: `
      <section{{ $attributes.class('alert') }}>
        @if(hasTitle)
          <h2>{{ title }}</h2>
        @endif

        <div>{{ $slot }}</div>
      </section>
    `
  }
});

const view = async (ctx) => `
  ${await ctx.renderComponent(
    "alert",
    { role: "status" },
    { title: "<strong>Saved</strong>" }, // trusted HTML only
    "Profile updated"
  )}
`;

const mounted = await engine.render(view, {});
document.body.appendChild(mounted);
```

Because `title` is wrapped through `safeHtml(...)`, the `<strong>` markup is preserved inside the component instead of being escaped as text.

---

# **7. Component Resolution & Context Shaping**

## **7.1 Name normalization**

`renderComponent()` normalizes component names in a Laravel-like way:

* strips `x-`
* strips `components/` or `components.`
* converts dots to slashes
* builds both a fallback raw view name and a canonical `components/...` name

### **Normalization examples**

| Input name           | Fallback view name   | Canonical component view name |
| -------------------- | -------------------- | ----------------------------- |
| `"alert"`            | `"alert"`            | `"components/alert"`          |
| `"x-chat.user-chat"` | `"x-chat/user-chat"` | `"components/chat/user-chat"` |
| `"components.alert"` | `"components/alert"` | `"components/alert"`          |
| `"some.view"`        | `"some/view"`        | `"components/some/view"`      |

This dual-resolution strategy is what lets tag-based components prefer `components/...` while still allowing directive-based `@component('some.view')` usage to fall back to a raw view path when needed.

## **7.2 Inline component lookup order**

If `config.components` exists, `renderComponent()` checks it in this order:

1. raw name
2. normalized fallback view name
3. canonical component view name
4. bare component name

If an inline template is found, the engine:

1. runs `this.scoper.process(...)`
2. injects scoped CSS when returned
3. compiles the processed HTML through `engine.compile(...)`
4. imports the generated module through `engine.importCode(...)`
5. uses `mod.default || mod.render` as the component view

> **Note**
>
> From the perspective of `Engine.js`, inline component templates are **template source**, not JavaScript component factories. The engine preprocesses, compiles, and imports them before execution.

## **7.3 File-backed fallback**

If no inline component exists, the engine tries file-backed views in this order:

1. canonical `components/...`
2. fallback raw view name

If none resolve, `renderComponent()` throws a component-not-found error and enters its error handler.

## **7.4 Component context precedence**

The component context is assembled in this order:

1. root/inherited `data`
2. optional `baseCtx`
3. `props`
4. special injected fields (`attributes`, `$attributes`, `slot`, `$slot`, `slots`, `$slots`, `__env`, `__store`)
5. named slot aliases (`title`, `$title`, `hasTitle`, `$hasTitle`, etc.)

That means later layers win over earlier ones.

### **Practical precedence table**

| Priority | Source                   |
| -------- | ------------------------ |
| highest  | named slot aliases       |
| high     | special component fields |
| medium   | explicit props           |
| lower    | `baseCtx`                |
| lowest   | inherited root data      |

This is a very useful rule to remember when debugging collisions.

## **7.5 Reserved names inside components**

Because the engine injects these fields automatically, treat them as reserved component-context names:

* `attributes`, `$attributes`
* `slot`, `$slot`
* `slots`, `$slots`
* every named slot key
* every generated `hasX` / `$hasX` flag
* helper names surfaced from `__env` such as `asset`, `renderComponent`, `docsCode`, etc., because the proxy exposes helper names before ordinary data properties

### **Gotcha**

If you create a slot named `title`, it will override any inherited or prop-level `title` field when accessed as `title` inside the component, because the slot alias assignment happens **after** props are spread into `rawCompCtx`.

## **7.6 Error behavior**

When component rendering throws:

* the error is always logged to the console
* in production-like mode, the engine returns an empty string
* in dev/debug mode or on `localhost` / `127.0.0.1`, it returns an escaped `<details>` block containing the component name and stack/message

That is a strong operational default:

* end users do not see raw stack traces
* developers still get visible component-level diagnostics when working locally or in explicit debug mode

---

# **8. Blade Runtime Helpers (`data.__env`)**

`_setupEnv()` installs the helper bag exactly once per `data` object and stores helper state such as `stacks`, `onceSet`, `onceStack`, and `componentStack` in closures around that bag. The helper surface below is what powers compiled directives and what the proxy exposes as top-level `ctx.*` functions.

## **8.1 Data, formatting & form helpers**

These helpers are defined in `_setupEnv()` and are available to root views, includes, and component views alike.

| Helper                | Purpose                                                 |
| --------------------- | ------------------------------------------------------- |
| `asset(path)`         | normalize relative asset paths to absolute-from-root    |
| `old(key, fallback)`  | read old input data from store                          |
| `hasError(field)`     | truthy check against `errors` bag                       |
| `getError(field)`     | first error string or scalar error                      |
| `escape(value)`       | HTML escaping helper                                    |
| `json(value)`         | HTML-safe JSON serialization                            |
| `isEmpty(value)`      | Laravel-like emptiness check                            |
| `toEntries(value)`    | normalize arrays/maps/sets/objects/iterables to entries |
| `csrfToken()`         | read `csrfToken` or `_csrf`                             |
| `csrfField()`         | hidden `_token` input                                   |
| `methodField(method)` | hidden `_method` input                                  |

## **8.2 Stack, include & flow helpers**

The helper bag also provides stack management, includes, iteration helpers, `@once`, and component orchestration.

| Helper                                                                          | Purpose                                   |
| ------------------------------------------------------------------------------- | ----------------------------------------- |
| `push(name, content)`                                                           | append to stack                           |
| `prepend(name, content)`                                                        | prepend to stack                          |
| `stack(name, def)`                                                              | render stack contents or default          |
| `include(view, extraData, baseCtx)`                                             | load and execute a child view             |
| `includeIf(...)`                                                                | include or return empty string on failure |
| `includeWhen(cond, ...)`                                                        | conditional include                       |
| `includeUnless(cond, ...)`                                                      | inverse conditional include               |
| `includeFirst(views, ...)`                                                      | try view names in order                   |
| `each(viewName, items, as, emptyView, extraData, baseCtx)`                      | render a partial per item                 |
| `startOnce(key, startLen)` / `endOnce(buffer)`                                  | `@once` capture and dedupe                |
| `startComponent(...)` / `startSlot(...)` / `endSlot(...)` / `endComponent(...)` | directive-based component orchestration   |
| `renderComponent(...)`                                                          | component resolution + execution          |
| `docsCode(...)`                                                                 | escaped docs code-block HTML              |

## **8.3 Example — form helper usage**

```js
import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

const engine = new VanillaBlade();

const view = (ctx) => `
  <section>
    <form action="${ctx.asset('posts/1')}" method="POST">
      ${ctx.csrfField()}
      ${ctx.methodField('PUT')}

      <input
        name="email"
        value="${ctx.escape(ctx.old('email', ''))}"
      >

      <p>${ctx.escape(ctx.getError('email') || '')}</p>
    </form>
  </section>
`;

const mounted = await engine.render(view, {});
document.body.appendChild(mounted);
```

This example shows the correct pattern for direct JS view functions: use the helper bag, but call `ctx.escape(...)` yourself when inserting untrusted text into the string output. The helper implementations come directly from `_setupEnv()`.

## **8.4 Example — `docsCode()` helper**

```js
import { VanillaBlade } from "/resources/assets/js/reactive/core/Engine.js";

const engine = new VanillaBlade();

const view = (ctx) => `
  <section>
    <h2>Example</h2>
    ${ctx.docsCode(
      { lang: "js", file: "demo.js" },
      'console.log("Hello from RawNode Reactive");'
    )}
  </section>
`;

const mounted = await engine.render(view, {});
document.body.appendChild(mounted);
```

`docsCode()` supports both object-style and positional argument forms, escapes the code content, and emits a `<pre class="docs-code"><code>...</code></pre>` block with optional `data-lang` and `data-file` attributes.

---

# **9. Integration with `render()` and Hydration**

The component/helper layer is not only used during fresh renders.

`render()` creates a `DynamicView` component, resolves the HTML, and mounts it while passing `{ $store: viewProxy.$store, __env: data.__env }` into the component runtime context. That keeps helper access and store access aligned with the rest of the engine.

The hydration paths do the same setup step before activating existing DOM:

* `hydrate()` loads the named view, creates the proxy, runs `_setupEnv()`, then hydrates existing DOM via the Live DOM adapter or `compileAll()` fallback
* `hydrateDom()` skips view loading but still creates the same proxy and helper bag before binding behavior to the DOM

That means helper-driven templates and component-bound directives do not depend on whether the DOM was freshly rendered or server-rendered first.

---

# **10. Edge Cases & Gotchas**

## **10.1 Bare boolean attributes on `<x-...>` tags are not parsed by `parseProps()`**

The component-tag prop parser only matches quoted `key="value"` and `:key="expr"` patterns. A bare attribute like:

```blade
<x-button disabled>
```

is not captured by the current regex-based parser path. Prefer quoted or dynamic attributes on component tags, or call `renderComponent()` manually with `{ disabled: true }`.

## **10.2 Manual `renderComponent()` slot strings are trusted**

Compiler-generated slot HTML is safe because the child template already escaped ordinary interpolations during code generation. But manual slot strings passed straight into `renderComponent()` are wrapped with `safeHtml(...)` and treated as trusted markup inside the component. Sanitize them yourself when needed.

## **10.3 `old()` and `stack()` use logical-OR fallback behavior**

Both helpers use `... || fallback/default`, which means stored values like `""`, `0`, or `false` will fall through to the fallback instead of being preserved. That is the actual behavior of the current implementation.

## **10.4 `data.__env` is installed once per data object**

`_setupEnv()` returns early when `data.__env` already exists. If you intentionally reuse the exact same `data` object across unrelated render sessions, you also reuse the same closure-backed helper state for stacks, `@once`, and component capture. Fresh data objects are the safest default for isolated renders.

## **10.5 `renderComponent()` has a back-compat comment with a current-source quirk**

The function contains a back-compat branch intended for `renderComponent(name, props, slotHtml)`, but the parameter list defaults `slotHtml = ""`, while the branch checks `slotHtml === undefined`. In normal omitted-argument calls, that condition does not become true. Treat the modern `renderComponent(name, props, slots, slotHtml, baseCtx)` shape as the reliable contract in this revision.

## **10.6 Slot names can collide with component context fields**

Because named slot aliases are assigned after props and inherited data, slot names can shadow existing fields such as `title`, `slot`, or even `attributes` if you choose those names. Avoid reserved-field collisions in component design.

---

# **11. Performance Notes**

## **11.1 Safe wrappers avoid unnecessary reactive wrapping**

`createProxy()` skips `reactive()` wrapping for safe HTML wrappers and attribute bags. That keeps special render-only objects lightweight and avoids turning them into reactive proxies that would be useless or harmful for output formatting.

## **11.2 Inline components pay a compile/import cost**

Inline templates from `config.components` are processed, optionally style-scoped, compiled, and imported at runtime. That is flexible and powerful, but it is heavier than resolving an already-available function. The compile path still benefits from `engine.templateCache`, because inline component templates eventually route through `engine.compile(...)`.

## **11.3 Includes and `each()` reuse the same helper/proxy model**

Child includes and repeated partial rendering do not spin up a separate runtime architecture; they reuse `loadView()`, `createProxy()`, and `_executeView()`. That keeps the mental model simple, but it also means very large include-heavy trees still pay view execution cost per include item. `each()` is convenient, not magically batched.

## **11.4 Modern hydration keeps helpers without re-rendering HTML first**

The helper bag is prepared before `hydrate()` and `hydrateDom()` bind directives. That keeps component/helper semantics available in hydrated DOM while avoiding a full string-to-DOM replacement step in the modern hydration path.

---

# **12. Security & Safety Notes**

## **12.1 `AttributesBag` filters attribute names**

Only keys matching the safe attribute-name regex are emitted by `toString()`. Invalid names are skipped silently, and values are escaped unless they are boolean true. This is a meaningful hardening measure in the component-attribute path.

## **12.2 Direct JS string views are your responsibility**

Compiled `{{ ... }}` expressions are escaped automatically. Direct string-building view functions are not. Use `ctx.escape(...)` when writing hand-authored JS views that interpolate untrusted content.

## **12.3 `toHtml()` objects and manual slot strings are trust boundaries**

Both of these bypass normal escaping:

* objects with `toHtml()`
* strings passed directly into `renderComponent()` slots and therefore wrapped as safe HTML

Only use them for trusted markup or after sanitization.

## **12.4 Dev-mode component errors are escaped before rendering**

When the engine renders component error details in debug mode, it escapes the component name and stack/message before placing them into the `<details>` block. That prevents the debug UI itself from becoming an injection surface.

---

# **13. Summary**

This chapter covered the subsystem that gives `Engine.js` its Blade-like runtime identity:

* **safe HTML wrappers** and escape rules determine what is trusted and what is escaped
* **`AttributesBag`** gives components mergeable, serializable Blade-style attributes
* **slot bags** provide a real runtime API for named slots, not just string fragments
* **the compiler** lowers component tags into runtime helper calls
* **`renderComponent()`** resolves components, shapes context, exposes `$attributes`, `$slot`, `$slots`, named slot aliases, and executes the component view
* **`_setupEnv()`** makes those same capabilities available across root views, includes, components, and hydration flows

The most important rule to remember is this:

> **Components in `Engine.js` are not a separate rendering island. They are a specialized view execution path built on the same helper bag, proxy model, and output-safety rules as the rest of the engine.**

Reply: **“Begin Chapter 8”** to continue.

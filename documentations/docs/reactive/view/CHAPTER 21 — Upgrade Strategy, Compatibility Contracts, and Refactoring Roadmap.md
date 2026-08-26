# **RawNode Reactive View — `resources/assets/js/reactive/renderer/view.js` Documentation**

## **CHAPTER 21 — Upgrade Strategy, Compatibility Contracts, and Refactoring Roadmap**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter explains how to safely evolve `renderer/view.js` without breaking applications that depend on it.

The module is compact, but it contains many interconnected subsystems:

* reactivity
* template evaluation
* directive binding
* DOM reconciliation
* routing
* async resources
* HTTP utilities
* WebSocket utilities
* persisted state
* SSR helpers

Because these systems live in one export surface, a small implementation change can affect many application behaviors.

This chapter defines:

* what should be treated as a **compatibility contract**
* what should be treated as **implementation detail**
* which changes are safe
* which changes are breaking
* how to refactor the module into smaller pieces without changing runtime behavior

---

# **2. Compatibility Contract Overview**

A compatibility contract is a behavior that application code can reasonably rely on.

For this module, the strongest contracts are the exported APIs and the visible behavior of the supported directives.

## **2.1 Strong public contracts**

These should be preserved unless you are intentionally releasing a breaking change:

| Contract                              | Expected Behavior                                          |
| ------------------------------------- | ---------------------------------------------------------- |
| `createSignal(initial)`               | Returns `[read, write]`                                    |
| `read()`                              | Returns current value and tracks dependency inside effects |
| `write(value)`                        | Updates value and re-runs subscribers when value changes   |
| `write(fn)`                           | Supports functional updates                                |
| `createEffect(fn)`                    | Runs immediately and re-runs when dependencies change      |
| `createEffect(fn)` return             | Returns `undefined`; no disposer in this build             |
| `createMemo(fn)`                      | Returns a getter function                                  |
| `view(template, ctx)` in browser      | Returns a `Node` or `DocumentFragment`                     |
| `view(template, ctx)` on server       | Returns a transpiled string                                |
| `html`` ` in browser                  | Returns a `Node` or `DocumentFragment`                     |
| `html`` ` on server                   | Returns a string                                           |
| `reconcile(from, to, opts)`           | Returns the updated/replaced root node                     |
| `createRouter(routes)`                | Returns a route-rendering function                         |
| `createResource(fetcher)`             | Returns `[data, { loading, error }]`                       |
| `createPersistedSignal(key, initial)` | Returns a signal tuple                                     |
| `createClient(baseURL, options)`      | Returns an `HTTPClient` instance                           |
| `createSocket(url, options)`          | Returns a `RawSocket` instance                             |

---

# **3. Directive Compatibility Contracts**

The following directive behaviors should be considered public API.

## **3.1 `{{ expr }}`**

Contract:

* expression is evaluated against `context`
* functions are unwrapped by calling them
* `null` and `undefined` render as empty string
* non-Node values render as text
* `Node` values are inserted as real DOM nodes

Breaking changes would include:

* no longer unwrapping functions
* inserting strings as HTML instead of text
* removing Node insertion support
* changing error fallback from `""` to thrown exceptions

---

## **3.2 `@if (expr)`**

Contract:

* condition is evaluated reactively
* function results are unwrapped
* truthy condition inserts template content
* falsy condition removes inserted content

Breaking changes would include:

* keeping hidden content mounted instead of removing it
* changing multi-root wrapper behavior without warning
* not binding cloned conditional content

---

## **3.3 `@foreach (list as item)`**

Contract:

* list expression is evaluated reactively
* function results are unwrapped
* non-array results become `[]`
* loop locals are available under both `$item` and `item` forms
* output is patched through `reconcile()`

Breaking changes would include:

* throwing on non-array list values
* removing `$` alias behavior
* switching list identity behavior without preserving keyed reuse expectations

---

## **3.4 `rn-show="expr"`**

Contract:

* expression is reactive
* function results are unwrapped
* truthy value sets `style.display = ""`
* falsy value sets `style.display = "none"`

Breaking changes would include:

* using class toggles instead of inline display
* removing function unwrapping
* using DOM removal instead of CSS hiding

---

## **3.5 `rn-html="expr"`**

Contract:

* expression is reactive
* function results are unwrapped
* result is assigned to `innerHTML`
* no sanitization is performed by the module

Breaking changes would include:

* escaping HTML instead of assigning it
* sanitizing silently without an explicit option
* changing it to text rendering

> Warning
> Making `rn-html` safer by default is desirable, but changing its behavior silently would break applications that intentionally bind trusted HTML. Prefer a new directive or an explicit sanitizer wrapper.

---

## **3.6 `rn-model="expr"`**

Contract:

* expression evaluates to a callable accessor
* normal inputs write `e.target.value`
* checkbox/radio inputs write `e.target.checked`
* state-to-DOM sync reads by calling the accessor with no arguments

Breaking changes would include:

* expecting `[get, set]` tuple directly
* changing checkbox/radio values to strings
* removing read synchronization

A future upgrade may add tuple support, but it should preserve callable accessor support.

---

## **3.7 `@event="expr"`**

Contract:

* attribute name after `@` becomes event name
* listener is registered with `addEventListener`
* `$event` is available in expression scope
* expression is evaluated at event time

Breaking changes would include:

* removing `$event`
* changing handlers from expressions to statement strings without compatibility
* using property handlers instead of `addEventListener` in a way that changes listener composition

---

## **3.8 `:attr="expr"`**

Contract:

* attribute name after `:` is the real target name
* `value` and `checked` are assigned as DOM properties
* other names use `setAttribute`
* function results are unwrapped

Breaking changes would include:

* removing falsey attributes automatically
* treating every binding as a property
* changing attribute value stringification rules

---

# **4. What Is Implementation Detail?**

Implementation details are behaviors that exist today but should not be depended on unless documented as contracts.

## **4.1 Internal marker names**

These are implementation details:

```html
<rn-text data-expr="..."></rn-text>
<template rn-if="..."></template>
<template rn-foreach="..." rn-as="..."></template>
```

Applications should not manually author these unless they intentionally target the current binder internals.

Prefer authoring:

```blade
{{ expr }}
@if (expr)
@endforeach
```

or directive attributes.

---

## **4.2 Internal effect object shape**

This internal shape is not public API:

```js
{
  execute,
  deps,
  userCleanups
}
```

Apps should not introspect effects. There is no exported effect handle.

---

## **4.3 Template cache internals**

The `html`` ` renderer caches template structures in a `WeakMap`.

That caching is an optimization detail.

Applications can rely on `html`` ` returning the correct output, but should not rely on cache size, cache timing, or internal marker names.

---

## **4.4 `childrenOnly` option**

The `@foreach` implementation passes:

```js
{ childrenOnly: true }
```

to `reconcile()`, but the provided reconciler does not implement that option.

Until implemented, `childrenOnly` should be treated as **not part of the public API**.

---

# **5. Safe Non-Breaking Changes**

The following changes are usually safe if behavior remains equivalent.

## **5.1 Internal file splitting**

It is safe to split the bundle into files like:

```txt
core/reactivity.js
core/store.js
renderer/view.js
renderer/html.js
renderer/reconcile.js
core/router.js
core/resource.js
core/client.js
core/socket.js
core/storage.js
server/render.js
```

as long as the final public export surface remains compatible.

## **5.2 Better internal naming**

Safe:

```js
function evaluateExpression(expr, context) { ... }
```

instead of:

```js
function evaluate(expr, context) { ... }
```

as long as public behavior remains the same.

## **5.3 Additional warning messages**

Safe if they do not throw or alter runtime behavior.

Example:

```js
console.warn("[View] rn-html received null; rendering empty string.");
```

## **5.4 Optional app-level wrappers**

Safe:

```js
export function browserView(template, ctx) {
  const result = view(template, ctx);
  if (typeof result === "string") {
    throw new Error("browserView requires a DOM.");
  }
  return result;
}
```

This does not change the raw module.

## **5.5 New exports**

Adding new exports is usually safe if existing exports remain unchanged.

Example:

```js
export function createModel(get, set) {
  return function model(next) {
    if (arguments.length) return set(next);
    return get();
  };
}
```

This would help `rn-model` users without breaking the existing callable accessor contract.

---

# **6. Breaking Changes That Need a Major Version**

These changes should be treated as major-version changes.

## **6.1 Changing `createSignal()` shape**

Breaking:

```js
const count = createSignal(0);
count();
count.set(1);
```

instead of:

```js
const [count, setCount] = createSignal(0);
```

Many examples and templates depend on the tuple shape.

---

## **6.2 Making `createEffect()` return a disposer without care**

Adding a return value is not necessarily breaking, but changing effect timing or cleanup order would be.

Current timing:

1. effect runs immediately
2. cleanup runs before next re-run
3. dependencies are cleared and rebuilt per run

A future disposer should preserve those semantics.

---

## **6.3 Changing `view()` SSR behavior**

Currently, server-side `view()` returns the transpiled string.

Changing it to evaluate expressions server-side would be a major semantic change unless introduced under a new API.

Prefer adding:

```js
renderViewToString(template, context)
```

instead of changing `view()`.

---

## **6.4 Removing `new Function()` evaluation**

This would be a security improvement, but it would change expression semantics dramatically.

If introduced, prefer one of:

```js
view(template, context, { evaluator })
```

or:

```js
compileView(template)
```

But do not silently alter existing expression behavior.

---

## **6.5 Sanitizing `rn-html` by default**

This may break trusted HTML rendering.

Prefer:

```html
<div rn-safe-html="expr"></div>
```

or:

```js
view(template, context, {
  sanitizeHtml(html) {
    return DOMPurify.sanitize(html);
  }
});
```

The current module does not accept such an options object, so this would be a future API addition.

---

# **7. Recommended Refactoring Roadmap**

If this file grows further, refactor in phases.

## **7.1 Phase 1 — Split without behavior changes**

Goal: improve maintainability without changing public API.

Recommended file map:

```txt
reactive/
  core/
    reactivity.js
    store.js
    resource.js
    storage.js
    router.js
    client.js
    socket.js

  renderer/
    view.js
    html.js
    reconcile.js

  server/
    render.js

  index.js
```

`index.js` re-exports the same symbols as the current bundle.

```js
export {
  createSignal,
  createEffect,
  createMemo,
  onCleanup,
  onMount
} from "./core/reactivity.js";

export { createStore } from "./core/store.js";
export { createResource } from "./core/resource.js";
export { createPersistedSignal } from "./core/storage.js";
export { createRouter } from "./core/router.js";
export { createClient, HTTPClient, HTTPError, CircuitOpenError, WebSocketClient } from "./core/client.js";
export { createSocket, RawSocket } from "./core/socket.js";
export { reconcile } from "./renderer/reconcile.js";
export { view } from "./renderer/view.js";
export { html } from "./renderer/html.js";
export { renderToString } from "./server/render.js";
```

## **7.2 Phase 2 — Add compatibility tests**

Before changing behavior, add tests for:

* signal read/write
* effect cleanup order
* memo updates
* store nested reactivity
* `view()` interpolation
* `@if`
* `@foreach`
* `rn-model`
* `rn-show`
* `rn-html`
* `@event`
* `:bind`
* `html`` ` client behavior
* `html`` ` SSR behavior
* `reconcile()` keyed movement
* `createResource()` stale request protection

## **7.3 Phase 3 — Add optional improvements behind new APIs**

Recommended non-breaking additions:

| Improvement                   | Safer API                                           |
| ----------------------------- | --------------------------------------------------- |
| Effect disposal               | `createRoot(fn)` or `effect(fn)` returning disposer |
| Model helper                  | `createModel(get, set)`                             |
| Safe HTML                     | `rn-safe-html` or sanitizer option                  |
| SSR evaluated views           | `renderViewToString(template, context)`             |
| Router teardown               | `router.dispose()` or returned object               |
| HTTP cache naming             | `rnCache` instead of `cache`                        |
| Reconciler children-only mode | implement documented `childrenOnly`                 |

## **7.4 Phase 4 — Deprecate sharp edges gradually**

Do not remove immediately.

Use warnings first:

```js
console.warn("[View] opts.cache object may conflict with Fetch cache. Prefer rnCache in future versions.");
```

Then document the migration path.

---

# **8. Future-Friendly API Additions**

These are suggested additions that align with the current design without breaking it.

## **8.1 `createModel(get, set)`**

Problem:

`rn-model` expects a dual-mode callable accessor, but `createSignal()` returns `[get, set]`.

Addition:

```js
function createModel(get, set) {
  return function model(next) {
    if (arguments.length) return set(next);
    return get();
  };
}
```

Usage:

```js
const [name, setName] = createSignal("");
const nameModel = createModel(name, setName);
```

This is fully compatible with existing `rn-model`.

---

## **8.2 `safeView()` or `browserView()`**

Problem:

`view()` returns a string on the server.

Addition:

```js
function browserView(template, context = {}) {
  const result = view(template, context);

  if (typeof result === "string") {
    throw new Error("browserView() requires document.");
  }

  return result;
}
```

This helps application code that must always return DOM.

---

## **8.3 `renderViewToString()`**

Problem:

server-side `view()` returns transpiled markup, not evaluated final HTML.

Addition:

```js
function renderViewToString(template, context = {}) {
  // Future implementation:
  // evaluate supported directives and interpolation without DOM.
}
```

This should be a new function, not a changed `view()` behavior.

---

## **8.4 `createEffect()` disposer**

Problem:

effects cannot be stopped.

Potential addition:

```js
const stop = createEffect(() => {
  console.log(count());
});

stop();
```

This is desirable, but it must be designed carefully.

A safe implementation must:

* remove the effect from all dependency sets
* run pending cleanup callbacks
* prevent future executions
* avoid breaking existing code that ignores the return value

---

## **8.5 Router object API**

Problem:

`createRouter()` installs listeners but exposes no cleanup.

Potential addition:

```js
const router = createRouter(routes);

router.view();    // render current route
router.dispose(); // remove listeners
```

Backward-compatible approach:

```js
const RouterView = createRouter(routes);
RouterView.dispose?.();
```

This preserves callability while adding cleanup.

---

# **9. Migration Strategy for Existing Apps**

## **9.1 Audit template usage**

Search for:

```txt
rn-html
@foreach
rn-model
@click
:href
:src
```

These are the highest-impact areas.

## **9.2 Add wrapper helpers first**

Before changing the core module, add:

```js
model()
browserView()
safeUrl()
sanitizeHtml()
createApiClient()
createValidatedSocket()
```

This reduces risk immediately.

## **9.3 Convert fragile patterns**

### From direct list events:

```html
@foreach(items as $item)
  <button @click="remove($item.id)">Remove</button>
@endforeach
```

### To delegated list events:

```html
@foreach(items as $item)
  <button :data-remove-id="$item.id">Remove</button>
@endforeach
```

```js
root.addEventListener("click", (event) => {
  const button = event.target.closest("[data-remove-id]");
  if (!button) return;
  remove(Number(button.dataset.removeId));
});
```

## **9.4 Convert repeated view creation**

### From:

```js
function render() {
  outlet.replaceChildren(view(template, ctx));
}
```

### To:

```js
const node = view(template, ctx);
outlet.replaceChildren(node);
```

Then update through signals.

---

# **10. Refactor Safety Checklist**

Before merging a refactor, verify:

## **10.1 Public exports**

* [ ] All previous exports still exist.
* [ ] Export names are unchanged.
* [ ] Class names are unchanged.
* [ ] Return shapes are unchanged.

## **10.2 Rendering**

* [ ] `view()` browser output remains `Node | DocumentFragment`.
* [ ] `view()` server output remains a string.
* [ ] `html`` ` browser output remains `Node | DocumentFragment`.
* [ ] `html`` ` server output remains a string.
* [ ] Root whitespace cleanup behavior is preserved.

## **10.3 Reactivity**

* [ ] `createEffect()` still runs immediately.
* [ ] Signal writes still update synchronously.
* [ ] Cleanup order is unchanged.
* [ ] `createMemo()` still returns a getter.

## **10.4 Directives**

* [ ] `{{ }}` still unwraps functions.
* [ ] `@if` still mounts/removes content.
* [ ] `@foreach` still aliases locals both ways.
* [ ] `rn-model` still supports callable accessors.
* [ ] `rn-show` still toggles inline display.
* [ ] `rn-html` still writes raw HTML.
* [ ] `@event` still receives `$event`.
* [ ] `:value` and `:checked` still bind as properties.

## **10.5 Security posture**

* [ ] No new HTML injection paths are added accidentally.
* [ ] No user-controlled expression path is introduced.
* [ ] `rn-html` remains clearly documented as unsafe.
* [ ] SSR string output is reviewed for escaping assumptions.

---

# **11. Summary**

The safest way to evolve `renderer/view.js` is to separate **contracts** from **implementation details**.

Preserve these contracts:

* signal tuple shape
* immediate effect execution
* function unwrapping in templates
* Blade-like syntax support
* `view()` browser/server return distinction
* directive behavior
* keyed reconciliation strategy
* exported names and return shapes

Treat these as areas for careful future work:

* effect disposal
* evaluated SSR for `view()`
* safer HTML binding
* router teardown
* `childrenOnly` reconciliation
* HTTP cache naming
* richer parser support

Refactor in stages, test each behavior, and prefer additive APIs over silent semantic changes.

That approach lets RawNode Reactive View grow while preserving the small, direct, browser-native runtime that makes it valuable.

---

Reply: **“Begin Chapter 22”** to continue.

# **RawNode Reactive View — `resources/assets/js/reactive/renderer/view.js` Documentation**

## **CHAPTER 20 — Final Reference Cheat Sheet & Production Decision Tables**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter condenses the full documentation into a **fast, operational reference** for production developers.

Use it when you need to quickly decide:

* which export to use
* which rendering path fits the job
* which directive is safest
* which patterns to avoid
* which runtime behaviors are guaranteed by this module
* which features require wrapping or app-level hardening

This chapter does not introduce new APIs. It is a final “field guide” for using `renderer/view.js` correctly.

---

# **2. The One-Screen Mental Model**

RawNode Reactive View is:

```txt
Signals / Stores / Resources
        │
        ▼
Reactive Effects
        │
        ▼
view() / html`` / reconcile()
        │
        ▼
Real DOM updates
```

It is **not** a virtual DOM framework.

It is a small runtime that:

* creates reactive values
* tracks reads inside effects
* updates DOM directly
* evaluates trusted template expressions
* patches lists with a DOM reconciler
* provides small app utilities for routing, HTTP, persistence, and sockets

---

# **3. Export Decision Table**

| Need                              | Use                            | Avoid                                                   |
| --------------------------------- | ------------------------------ | ------------------------------------------------------- |
| Scalar reactive value             | `createSignal()`               | `createStore()` for one primitive value                 |
| Derived value                     | `createMemo()`                 | Repeating complex expressions in every template binding |
| Side effect from reactive reads   | `createEffect()`               | Creating effects repeatedly in event handlers           |
| Cleanup before effect re-run      | `onCleanup()`                  | Treating it as a full unmount hook                      |
| Browser next-tick callback        | `onMount()`                    | Using it as a DOM-ready replacement                     |
| Deep object state                 | `createStore()`                | Destructuring store values outside reactive contexts    |
| Blade-like browser templates      | `view()`                       | User-controlled templates                               |
| CSP-friendlier JS-first templates | `html`` `                      | `view()` when `unsafe-eval` is disallowed               |
| Patch existing DOM                | `reconcile()`                  | Passing untrusted HTML strings                          |
| SSR string rendering              | `html`` ` + `renderToString()` | `view()` for final evaluated SSR HTML                   |
| Hash routing                      | `createRouter()`               | Server-side routing / History API routing               |
| Async loading state               | `createResource()`             | Manually duplicating `data/loading/error` signals       |
| Persisted UI preference           | `createPersistedSignal()`      | Secrets, tokens, private data                           |
| HTTP requests                     | `createClient()`               | Treating it as a full auth/security layer               |
| WebSocket event packets           | `createSocket()` / `RawSocket` | Unvalidated server messages                             |

---

# **4. Rendering Path Decision Table**

## **4.1 `view()` vs `html`` ` vs `reconcile()`**

| Use Case                                              | Best Choice                    | Why                                   |
| ----------------------------------------------------- | ------------------------------ | ------------------------------------- |
| Blade-like syntax with `{{ }}`, `@if`, `@foreach`     | `view()`                       | This is its primary purpose           |
| Reactive text + attributes using JS template literals | `html`` `                      | No string expression evaluator needed |
| SSR string output                                     | `html`` ` + `renderToString()` | `html`` ` has a server-render branch  |
| Client-side DOM patching                              | `reconcile()`                  | Updates existing nodes in place       |
| Existing server HTML morph                            | `reconcile(existing, next)`    | Accepts DOM node or HTML string       |
| User-generated text                                   | `{{ value }}` in `view()`      | Text-node output by default           |
| Trusted HTML injection                                | `rn-html`                      | Direct `innerHTML` binding            |
| Untrusted HTML injection                              | Do not use raw module directly | Sanitize externally first             |

---

# **5. Directive Decision Table**

| Template Need             | Directive / Syntax                  | Production Notes                                    |
| ------------------------- | ----------------------------------- | --------------------------------------------------- |
| Reactive text             | `{{ expr }}`                        | Safe default for text; functions are auto-unwrapped |
| Conditional mount/unmount | `@if (expr)` / `@endif`             | Good for rare structural changes                    |
| Frequent show/hide        | `rn-show="expr"`                    | Better than repeated mount/unmount                  |
| List rendering            | `@foreach (list as $item)`          | Always key reorderable rows                         |
| Raw HTML                  | `rn-html="expr"`                    | Trusted/sanitized HTML only                         |
| Two-way input binding     | `rn-model="modelAccessor"`          | Requires dual getter/setter function                |
| Event handler             | `@click="expr"`                     | Expression gets `$event`; keep logic small          |
| Dynamic attribute         | `:href="expr"`                      | Validate URLs if data-controlled                    |
| Dynamic value/checked     | `:value="expr"` / `:checked="expr"` | Sets DOM property, not attribute                    |

---

# **6. Safety Decision Table**

## **6.1 Trusted vs Untrusted Data**

| Data Source              | Safe with `{{ }}` | Safe with `rn-html` | Notes                             |
| ------------------------ | ----------------: | ------------------: | --------------------------------- |
| Hardcoded app strings    |                 ✅ |                   ✅ | Trusted by application code       |
| User comment text        |                 ✅ |                   ❌ | Use text interpolation            |
| CMS HTML field           |                ⚠️ |                  ⚠️ | Sanitize unless server is trusted |
| API response text        |                 ✅ |                   ❌ | Validate before display           |
| API response HTML        |                ⚠️ |                  ⚠️ | Sanitize first                    |
| WebSocket message text   |                 ✅ |                   ❌ | Validate message shape            |
| URL query/hash parameter |                 ✅ |                   ❌ | Never evaluate as template/code   |

---

## **6.2 Code Execution Boundaries**

| Feature                   |        Executes string as JS? |                             Safe for user-controlled input? |
| ------------------------- | ----------------------------: | ----------------------------------------------------------: |
| `{{ expr }}`              |                             ✅ |                                                           ❌ |
| `@if (expr)`              |                             ✅ |                                                           ❌ |
| `@foreach (expr as item)` |                             ✅ |                                                           ❌ |
| `rn-show="expr"`          |                             ✅ |                                                           ❌ |
| `rn-html="expr"`          | ✅ expression + HTML injection |                                                           ❌ |
| `@click="expr"`           |                             ✅ |                                                           ❌ |
| `:attr="expr"`            |                             ✅ |                                                           ❌ |
| `html`` `${value}`        |         ❌ no string evaluator | Safer, but values still need escaping/sanitizing by context |

---

# **7. Performance Decision Table**

| Situation                  | Recommended Pattern      | Avoid                                      |
| -------------------------- | ------------------------ | ------------------------------------------ |
| Frequently toggled UI      | `rn-show`                | Repeated `@if` mount/unmount               |
| Large reorderable list     | `@foreach` + stable keys | Unkeyed rows                               |
| Interactive large list     | Event delegation         | One `@click` per volatile row              |
| Derived display value      | `createMemo()`           | Repeating expensive template expressions   |
| High-frequency text update | `{{ signal }}`           | `rn-html`                                  |
| Persisted text input       | Debounce or save on blur | Writing localStorage on every keystroke    |
| Route navigation           | Cache route nodes        | Recreating route views on every navigation |
| Debugging reactive state   | Temporary trace effects  | Leaving debug effects in production        |

---

# **8. Common Production Recipes in One Page**

## **8.1 Model accessor for `rn-model`**

```js
function model(get, set) {
  return function accessor(next) {
    if (arguments.length) return set(next);
    return get();
  };
}
```

Usage:

```js
const [name, setName] = createSignal("Ada");
const nameModel = model(name, setName);

view(`
  <input rn-model="nameModel" />
  <p>{{ name }}</p>
`, {
  name,
  nameModel
});
```

---

## **8.2 Keyed list**

```html
<ul>
  @foreach(users as $user)
    <li :data-key="$user.id">
      {{ $user.name }}
    </li>
  @endforeach
</ul>
```

The default reconciler key strategy recognizes:

* `wire:key`
* `data-key`
* `id`

---

## **8.3 Event delegation for lists**

```js
const root = view(`
  <ul id="users">
    @foreach(users as $user)
      <li :data-key="$user.id">
        <span>{{ $user.name }}</span>
        <button :data-remove-id="$user.id">Remove</button>
      </li>
    @endforeach
  </ul>
`, {
  users
});

document.body.append(root);

document.querySelector("#users").addEventListener("click", (event) => {
  const button = event.target.closest("[data-remove-id]");
  if (!button) return;

  removeUser(Number(button.getAttribute("data-remove-id")));
});
```

---

## **8.4 Cached route nodes**

```js
function defineRoute(template, ctx = {}) {
  const node = view(template, ctx);
  return () => node;
}

const Home = defineRoute(`<h1>Home</h1>`);
const About = defineRoute(`<h1>About</h1>`);

const router = createRouter({
  "/": Home,
  "/about": About,
  "404": defineRoute(`<h1>Not Found</h1>`)
});

createEffect(() => {
  outlet.replaceChildren(router());
});
```

---

## **8.5 SSR string rendering**

```js
const htmlOut = renderToString(() => html`
  <main>
    <h1>Hello ${() => "Ada"}</h1>
  </main>
`);
```

Use this for evaluated server strings.

Do not expect `view()` to produce evaluated server HTML in this implementation.

---

# **9. “Do This / Not That” Reference**

## **9.1 Views**

### ✅ Do this

```js
const app = view(`<p>{{ count }}</p>`, { count });
root.append(app);

setCount(c => c + 1);
```

### ❌ Avoid this in hot paths

```js
button.addEventListener("click", () => {
  root.replaceChildren(view(`<p>{{ count }}</p>`, { count }));
});
```

Reason: every call to `view()` creates new bindings/effects.

---

## **9.2 Lists**

### ✅ Do this

```html
@foreach(items as $item)
  <li :data-key="$item.id">{{ $item.name }}</li>
@endforeach
```

### ❌ Avoid this

```html
@foreach(items as $item)
  <li>{{ $item.name }}</li>
@endforeach
```

For static lists this is acceptable. For reorderable or frequently changing lists, use keys.

---

## **9.3 HTML**

### ✅ Do this for user text

```html
<p>{{ commentText }}</p>
```

### ❌ Avoid this for user text

```html
<div rn-html="commentText"></div>
```

Reason: `rn-html` assigns raw `innerHTML`.

---

## **9.4 Forms**

### ✅ Do this

```js
const [email, setEmail] = createSignal("");
const emailModel = model(email, setEmail);

view(`<input rn-model="emailModel" />`, { emailModel });
```

### ❌ Avoid this

```js
const [email, setEmail] = createSignal("");

view(`<input rn-model="email" />`, { email });
```

Reason: `email` is only a getter, not a dual getter/setter model accessor.

---

## **9.5 SSR**

### ✅ Do this

```js
renderToString(() => html`<p>${() => "Hello"}</p>`);
```

### ❌ Avoid relying on this for evaluated SSR

```js
view(`<p>{{ message }}</p>`, { message: "Hello" });
```

Reason: server-side `view()` returns the transpiled template string.

---

# **10. Production Wrapper Starter**

A small wrapper module makes production usage safer and more consistent.

```js
// rawnode-view-runtime.js
export {
  createSignal,
  createEffect,
  createMemo,
  createStore,
  createResource,
  createPersistedSignal,
  html,
  renderToString,
  reconcile
} from "/resources/assets/js/reactive/renderer/view.js";

import {
  view,
  createClient,
  createSocket
} from "/resources/assets/js/reactive/renderer/view.js";

export { view };

export function model(get, set) {
  return function accessor(next) {
    if (arguments.length) return set(next);
    return get();
  };
}

export function browserView(template, context = {}) {
  const result = view(template, context);

  if (typeof result === "string") {
    throw new Error("browserView() requires a DOM environment.");
  }

  return result;
}

export function createApiClient(baseURL = "/api", options = {}) {
  const client = createClient(baseURL, {
    timeout: 10000,
    retries: 1,
    ...options
  });

  client.useRequest(({ url, options }) => {
    // Prevent custom RawNode cache config from leaking into fetch().
    if (options.cache && typeof options.cache === "object") {
      delete options.cache;
    }

    return { url, options };
  });

  return client;
}

export function createValidatedSocket(url, options = {}) {
  const socket = createSocket(url, options);

  return {
    socket,

    on(event, validator, handler) {
      return socket.on(event, (payload) => {
        if (!validator(payload)) return;
        handler(payload);
      });
    }
  };
}
```

---

# **11. Final Production Acceptance Checklist**

Before declaring an app production-ready, verify:

## **11.1 Runtime**

* [ ] The module is loaded as an ES module.
* [ ] The app mounts into a dedicated DOM container.
* [ ] Views are created intentionally, not repeatedly in hot paths.
* [ ] Browser-only exports are not executed on the server.

## **11.2 Templates**

* [ ] Templates are developer-authored and trusted.
* [ ] Expression strings are not user-controlled.
* [ ] Unsupported Blade directives are not used.
* [ ] Complex logic is moved into helpers or memos.

## **11.3 Reactivity**

* [ ] Signals are updated through setters.
* [ ] Store values are read inside effects/templates when reactivity is expected.
* [ ] `createEffect()` usage is long-lived and intentional.
* [ ] Debug effects are removed.

## **11.4 Lists**

* [ ] Reorderable rows use `data-key`, `wire:key`, or `id`.
* [ ] Interactive large lists use event delegation.
* [ ] `wire:ignore` is used for third-party DOM-controlled subtrees.

## **11.5 Forms**

* [ ] `rn-model` uses dual getter/setter accessors.
* [ ] Numeric values are parsed explicitly.
* [ ] Checkbox/radio behavior is tested.

## **11.6 Security**

* [ ] User text is rendered with `{{ }}`.
* [ ] `rn-html` receives only trusted or sanitized HTML.
* [ ] Bound URLs are validated if data-controlled.
* [ ] WebSocket and HTTP payloads are validated before rendering.
* [ ] localStorage does not store secrets.

## **11.7 SSR**

* [ ] `html`` ` + `renderToString()` are used for evaluated SSR strings.
* [ ] `view()` SSR output is understood as transpiled markup.
* [ ] Router/socket/browser APIs are not invoked in server code.

## **11.8 Networking**

* [ ] HTTP interceptors are configured for auth/headers as needed.
* [ ] Custom cache options are prevented from leaking into native `fetch()`.
* [ ] Cached GET responses are treated as JSON-oriented.
* [ ] Socket messages are schema-checked before use.

---

# **12. Final Summary**

`renderer/view.js` gives RawNode Reactive a compact, browser-native runtime:

* fine-grained signals and effects
* deep proxy stores
* Blade-like client templates
* reactive directives
* tagged template rendering
* DOM reconciliation
* SSR string support through `html`` `
* lightweight router/resource/client/socket utilities

The safest production posture is:

```txt
Trusted templates
Stable views
Signals for updates
Keyed lists
Delegated list events
Sanitized HTML
Validated network data
Explicit SSR boundaries
```

Used with those guardrails, RawNode Reactive View remains small, predictable, and powerful enough to support everything from embedded widgets to SPA-style RawNode interfaces.

---

Reply: **“Begin Chapter 21”** to continue.

# **RawNode Reactive View — `resources/assets/js/reactive/renderer/view.js` Documentation**

## **CHAPTER 18 — Deployment, Runtime Policy, and Production Readiness**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter turns the module’s implementation details into a **production deployment policy**.

It answers:

* How should `renderer/view.js` be loaded in real apps?
* Which exports are safe in browser-only code vs SSR code?
* What Content Security Policy constraints matter?
* What should be verified before shipping?
* How should teams wrap the module for safer long-term use?

This chapter does **not** introduce new APIs. It documents deployment patterns based on the actual exported module behavior.

---

# **2. Deployment Mental Model**

`renderer/view.js` is an ES module-style runtime bundle that exports many features from one file.

At deployment time, treat it as a **browser-first reactive runtime** with selected SSR-safe utilities.

```txt
Browser App
  │
  ├─ import { view, createSignal, createEffect, ... } from "./view.js"
  │
  ├─ create state
  │
  ├─ create views once
  │
  ├─ mount into dedicated DOM container
  │
  └─ update through signals/stores/resources

SSR / Node Boundary
  │
  ├─ import SSR-safe exports only
  │
  ├─ prefer html`` + renderToString()
  │
  └─ avoid browser-only exports such as createRouter()
```

The safest production posture is:

> **Use `view()` as a browser-side template/runtime layer. Use `html`` ` + `renderToString()` for server string rendering.**

---

# **3. Loading the Module in Browser Apps**

## **3.1 Recommended browser import**

```html
<div id="rn-app"></div>

<script type="module">
  import {
    createSignal,
    view
  } from "/resources/assets/js/reactive/renderer/view.js";

  const [message, setMessage] = createSignal("Ready");

  const app = view(`
    <main>
      <h1>{{ message }}</h1>
      <button @click="setMessage('Updated')">Update</button>
    </main>
  `, {
    message,
    setMessage
  });

  document.querySelector("#rn-app").append(app);
</script>
```

## **3.2 Why `type="module"` matters**

The file uses ES module exports:

```js
export {
  createSignal,
  createEffect,
  createMemo,
  createStore,
  createRouter,
  createResource,
  createClient,
  createSocket,
  createPersistedSignal,
  onMount,
  onCleanup,
  renderToString,
  reconcile,
  view,
  html
};
```

That means browser usage should load it as an ES module, usually through:

```html
<script type="module">
```

or through a bundler that understands ESM.

---

# **4. Recommended Mount Policy**

## **4.1 Always mount into a dedicated container**

Use a dedicated DOM island:

```html
<div id="rn-app"></div>
```

Then:

```js
const root = document.querySelector("#rn-app");
root.replaceChildren(app);
```

## **4.2 Why this matters**

The module binds directly to real DOM nodes. If a CMS, server template, plugin, or another frontend framework rewrites the same subtree, it can remove nodes that RawNode Reactive effects still expect to update.

A dedicated container creates clear ownership:

```txt
<body>
  ├─ CMS / server-rendered layout
  ├─ third-party widgets
  └─ #rn-app          ← RawNode Reactive owns this subtree
```

## **4.3 Production rule**

One RawNode Reactive app should own one stable subtree.

Avoid this:

```js
document.body.innerHTML = "";
document.body.append(view(...));
```

Prefer this:

```js
document.querySelector("#rn-app").replaceChildren(view(...));
```

---

# **5. Load Order and DOM Availability**

## **5.1 If your mount container already exists**

Place the module script after the container:

```html
<div id="rn-app"></div>

<script type="module">
  import { view } from "/resources/assets/js/reactive/renderer/view.js";

  document.querySelector("#rn-app").append(
    view(`<p>Mounted</p>`)
  );
</script>
```

## **5.2 If your script is loaded in `<head>`**

Wait for DOM readiness:

```html
<head>
  <script type="module">
    import { view } from "/resources/assets/js/reactive/renderer/view.js";

    document.addEventListener("DOMContentLoaded", () => {
      document.querySelector("#rn-app").append(
        view(`<p>Mounted after DOMContentLoaded</p>`)
      );
    });
  </script>
</head>

<body>
  <div id="rn-app"></div>
</body>
```

## **5.3 `onMount()` is not a DOM-ready replacement**

`onMount(fn)` schedules:

```js
setTimeout(fn, 0)
```

only when `window` exists.

It is useful after a view is already mounted, but it does not find or create your mount container.

Use `DOMContentLoaded` for page readiness. Use `onMount()` for next-tick browser work after setup.

---

# **6. Browser-Only vs SSR-Safe Export Policy**

## **6.1 Browser-only exports**

These should be used only in browser code paths:

| Export                                             | Why browser-only                                                                      |
| -------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `view()` client binding path                       | Creates templates, DOM nodes, event listeners, and effects when `document` exists     |
| `createRouter()`                                   | Uses `window.location.hash`, `window.addEventListener`, and `document.createTextNode` |
| `reconcile()` meaningful behavior                  | Requires DOM nodes and `document` for HTML string parsing                             |
| `createSocket()` / `RawSocket`                     | Requires `WebSocket` unless your runtime provides one                                 |
| `WebSocketClient`                                  | Requires `WebSocket`                                                                  |
| `createPersistedSignal()` browser persistence path | Uses `localStorage` when `window` exists                                              |
| HTTP caching in `createClient()`                   | Uses `localStorage` when `opts.cache.ttl > 0`                                         |

## **6.2 SSR-safe or SSR-capable exports**

| Export                    | SSR behavior                                                        |
| ------------------------- | ------------------------------------------------------------------- |
| `createSignal()`          | Pure JavaScript                                                     |
| `createEffect()`          | Pure JavaScript, though effects execute immediately                 |
| `createMemo()`            | Pure JavaScript                                                     |
| `onCleanup()`             | Works inside effects                                                |
| `onMount()`               | No-op when `window` is undefined                                    |
| `createStore()`           | Pure JavaScript with `Proxy`                                        |
| `createResource()`        | Pure JavaScript async primitive, depends on the fetcher you provide |
| `createPersistedSignal()` | Falls back to a normal signal when `window` is undefined            |
| `html`` `                 | Returns a string when `document` is undefined                       |
| `renderToString()`        | Calls function components or returns strings                        |
| `view()`                  | Returns transpiled markup string when `document` is undefined       |

## **6.3 SSR deployment rule**

For server-rendered output:

```js
import {
  html,
  renderToString
} from "/resources/assets/js/reactive/renderer/view.js";

const out = renderToString(() => html`
  <main>
    <h1>Hello</h1>
  </main>
`);
```

Avoid relying on `view()` for final evaluated SSR HTML, because server-side `view()` returns the transpiled template string rather than running the DOM binder.

---

# **7. Content Security Policy Policy**

## **7.1 `view()` requires runtime expression evaluation**

The Blade-like renderer evaluates expressions with `new Function(...)`.

This affects CSP.

A strict CSP that blocks dynamic code evaluation will usually block this pattern unless it allows `unsafe-eval`.

## **7.2 Practical CSP matrix**

| Usage                                                         |                                      Requires `unsafe-eval`? | Why                                      |
| ------------------------------------------------------------- | -----------------------------------------------------------: | ---------------------------------------- |
| `view()` interpolation `{{ expr }}`                           |                                                  Usually yes | Expressions use `new Function`           |
| `view()` directives (`rn-show`, `rn-html`, `@click`, `:bind`) |                                                  Usually yes | Directive expressions use `new Function` |
| `html`` ` with direct JS interpolations                       |                   No from this module’s expression evaluator | It does not compile string expressions   |
| `createSignal()` / `createEffect()`                           |                                                           No | Pure JS runtime                          |
| `createStore()`                                               |                                                           No | Proxy-based                              |
| `reconcile()`                                                 | No `unsafe-eval`, but can use `innerHTML` for string targets | HTML parsing risk, not eval risk         |

## **7.3 Production choices**

If your application can allow `unsafe-eval`:

* `view()` is usable as implemented.
* Keep templates developer-authored and trusted.

If your application cannot allow `unsafe-eval`:

* Avoid `view()` expression features.
* Prefer `html`` ` for UI construction.
* Keep dynamic behavior in JavaScript functions rather than string expressions.

## **7.4 CSP-safe-ish `html`` ` example**

```js
import {
  createSignal,
  html
} from "/resources/assets/js/reactive/renderer/view.js";

const [count, setCount] = createSignal(0);

document.querySelector("#app").append(
  html`
    <button onclick=${() => setCount(c => c + 1)}>
      Count: ${count}
    </button>
  `
);
```

This still creates DOM and event handlers, but it does not evaluate string expressions with `new Function`.

---

# **8. Asset Versioning Policy**

## **8.1 No runtime version export exists**

The module header contains a build timestamp comment, but the runtime does not export a `version` constant.

That means application code cannot reliably do:

```js
import { version } from "./view.js";
```

No such export exists.

## **8.2 Recommended versioning strategy**

Version the asset at the delivery layer.

Examples:

```html
<script type="module" src="/resources/assets/js/reactive/renderer/view.js?v=2025-12-15"></script>
```

or, for imports:

```js
import { view } from "/resources/assets/js/reactive/renderer/view.js?v=2025-12-15";
```

A bundler or server asset pipeline can also fingerprint the file:

```txt
view.8f3a1c4.js
```

## **8.3 Why versioning matters**

This module includes several tightly coupled systems:

* evaluator
* binder
* reactivity engine
* reconciler
* networking primitives

A small change can affect application behavior. Cache-busting should be explicit during deployments.

---

# **9. Observability and Production Logging**

## **9.1 Built-in console messages**

The module logs several messages directly:

| Area                     | Message style                                                                         | Production meaning                                         |
| ------------------------ | ------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| View evaluator           | `[View] Eval Error in "{{ expr }}": ...`                                              | Template expression failed                                 |
| Router                   | `[Router] Initializing...`, `[Router] Hash changed...`, `[Router] Rendering route...` | Router debug output                                        |
| Router missing route     | `No route found...`                                                                   | No route and no `404` handler                              |
| SSR                      | `SSR Error:`                                                                          | Component failed during `renderToString()`                 |
| localStorage persistence | `Error parsing localStorage key...`, `Error saving...`                                | Storage read/write failed                                  |
| RawSocket                | `Invalid Socket Message:`                                                             | Incoming message did not match expected JSON packet format |
| `onCleanup()`            | `onCleanup() called outside of a reactive context.`                                   | Cleanup was registered outside an effect                   |

## **9.2 Production recommendation**

For production apps, decide whether these logs are acceptable.

If router logs are too noisy, wrap router creation or patch logging at the application layer. The module does not expose a debug flag.

Example wrapper:

```js
import { createRouter } from "/resources/assets/js/reactive/renderer/view.js";

export function createAppRouter(routes) {
  const originalLog = console.log;

  try {
    console.log = (...args) => {
      if (String(args[0] || "").startsWith("[Router]")) return;
      originalLog(...args);
    };

    return createRouter(routes);
  } finally {
    console.log = originalLog;
  }
}
```

> Note
> This wrapper suppresses logs only during router creation. It does not suppress later route render logs if the returned router function logs during use. For full suppression, prefer a source-level debug flag in a future build.

---

# **10. Production Smoke Test**

Before shipping a page that imports `renderer/view.js`, run a smoke test that verifies:

* module import works
* signals update DOM
* events run
* `rn-show` responds
* `@foreach` renders arrays
* no mount container collision exists

## **10.1 Copy/paste browser smoke test**

```html
<div id="rn-smoke-test"></div>

<script type="module">
  import {
    createSignal,
    view
  } from "/resources/assets/js/reactive/renderer/view.js";

  const root = document.querySelector("#rn-smoke-test");

  const [count, setCount] = createSignal(0);
  const [visible, setVisible] = createSignal(true);
  const [items, setItems] = createSignal([
    { id: 1, label: "A" },
    { id: 2, label: "B" }
  ]);

  const app = view(`
    <section>
      <h2>Smoke Test</h2>

      <p id="count">Count: {{ count }}</p>

      <button id="inc" @click="setCount(c => c + 1)">
        Increment
      </button>

      <button id="toggle" @click="setVisible(v => !v)">
        Toggle
      </button>

      <p id="visibility" rn-show="visible">
        Visible region
      </p>

      <ul id="items">
        @foreach(items as $item)
          <li :data-key="$item.id">{{ $item.label }}</li>
        @endforeach
      </ul>
    </section>
  `, {
    count,
    setCount,
    visible,
    setVisible,
    items,
    setItems
  });

  root.replaceChildren(app);

  document.querySelector("#inc").click();

  const countText = document.querySelector("#count").textContent;
  if (!countText.includes("1")) {
    throw new Error("Smoke test failed: count did not update.");
  }

  document.querySelector("#toggle").click();

  const display = document.querySelector("#visibility").style.display;
  if (display !== "none") {
    throw new Error("Smoke test failed: rn-show did not hide.");
  }

  console.log("RawNode Reactive View smoke test passed.");
</script>
```

## **10.2 What this catches**

This smoke test catches:

* broken import path
* missing ES module support
* expression evaluation failure
* broken event binding
* broken signal effects
* broken `rn-show`
* broken list rendering

It does not fully test:

* reconciliation identity
* WebSocket behavior
* HTTP client behavior
* localStorage persistence
* SSR output

Those need separate tests.

---

# **11. Deployment Profiles**

## **11.1 Small widget profile**

Use this for embedded widgets, CMS blocks, and static pages.

Recommended:

```js
import {
  createSignal,
  view
} from "/resources/assets/js/reactive/renderer/view.js";
```

Use:

* `view()`
* `createSignal()`
* `createMemo()` when needed
* `rn-show` for visibility
* no router
* no socket unless required

Avoid:

* `rn-html` with user content
* repeated view creation
* large `@foreach` lists

---

## **11.2 SPA profile**

Use this for single-page app islands.

Recommended:

```js
import {
  createSignal,
  createStore,
  createEffect,
  createRouter,
  createResource,
  createClient,
  createPersistedSignal,
  view
} from "/resources/assets/js/reactive/renderer/view.js";
```

Use:

* one router
* one outlet
* cached route nodes
* keyed lists
* `createResource()` for async loading
* `createPersistedSignal()` for safe preferences only

Avoid:

* route views recreated on every navigation
* multiple routers on one page
* storing sensitive data in persisted signals

---

## **11.3 SSR profile**

Use this for server-side string output.

Recommended:

```js
import {
  html,
  renderToString,
  createSignal,
  createMemo
} from "/resources/assets/js/reactive/renderer/view.js";
```

Use:

* `html`` `
* `renderToString()`
* signals/memos for computed values

Avoid:

* `createRouter()`
* browser-only DOM operations
* `view()` for evaluated SSR output
* localStorage cache in server code

---

# **12. Team-Level Guardrails**

For production teams, the most effective strategy is to create a small local wrapper module.

## **12.1 Example app wrapper**

```js
// app-runtime.js
export {
  createSignal,
  createEffect,
  createMemo,
  createStore,
  createResource,
  createPersistedSignal,
  view,
  html,
  renderToString
} from "/resources/assets/js/reactive/renderer/view.js";

export function model(get, set) {
  return function accessor(next) {
    if (arguments.length) return set(next);
    return get();
  };
}

export function safeText(value) {
  return value == null ? "" : String(value);
}
```

Then app code imports from your wrapper:

```js
import {
  createSignal,
  model,
  view
} from "./app-runtime.js";
```

## **12.2 Why wrappers help**

A wrapper lets your team standardize:

* model accessors for `rn-model`
* safe URL helpers
* sanitizer integration
* HTTP client interceptors
* socket validation
* route caching conventions

Without modifying the source module.

---

# **13. Final Production Checklist**

## **13.1 Import and mount**

* [ ] Module is loaded as ESM.
* [ ] Import path matches deployed asset path.
* [ ] App mounts into a dedicated container.
* [ ] Mount container exists before code appends into it.

## **13.2 Runtime environment**

* [ ] Browser code does not run in SSR.
* [ ] SSR code avoids `createRouter()`.
* [ ] `html`` ` is used for evaluated SSR strings.
* [ ] `view()` SSR behavior is understood as transpiled output only.

## **13.3 Security policy**

* [ ] Templates are trusted application code.
* [ ] CSP allows the required runtime behavior, or `view()` is avoided.
* [ ] `rn-html` is restricted to trusted/sanitized HTML.
* [ ] URL attributes are validated when data-controlled.
* [ ] localStorage does not contain secrets.

## **13.4 Performance policy**

* [ ] Views are created once and updated through state.
* [ ] Large lists are keyed.
* [ ] Interactive list events are delegated when needed.
* [ ] `rn-show` is used for frequent toggles.
* [ ] `rn-html` is not used in hot update paths.

## **13.5 Operational policy**

* [ ] Router debug logs are acceptable or wrapped.
* [ ] Smoke test passes in target browsers.
* [ ] Asset versioning/cache-busting is configured.
* [ ] Team wrapper module exists for common patterns.

---

# **14. Summary**

Production deployment of `renderer/view.js` is straightforward when the runtime policy is explicit:

* load as an ES module
* mount into a dedicated DOM island
* keep browser-only features out of SSR
* prefer `html`` ` + `renderToString()` for evaluated SSR strings
* understand CSP requirements for `view()`
* create views once and drive them through reactive state
* protect `rn-html`, URL bindings, storage, and network inputs

With these rules in place, RawNode Reactive View can be deployed as a compact, browser-native reactive runtime while still remaining predictable in SSR, CMS, and SPA environments.

---

Reply: **“Begin Chapter 19”** to continue.

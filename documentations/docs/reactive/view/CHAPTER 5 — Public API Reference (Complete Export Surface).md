# **RawNode Reactive — `resources/assets/js/reactive/renderer/view.js` Documentation**

## **CHAPTER 5 — Public API Reference (Complete Export Surface)**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. What This Chapter Covers**

This chapter is the **authoritative API reference** for everything this module exports.

You will find:

* A complete **export index** (every public symbol)
* Exact **signatures**, **runtime behavior**, **side effects**, and **edge cases**
* Practical examples you can copy/paste (≥2 per major API)

> Note
> This module is a **single bundled file** that exports multiple subsystems (reactivity, view engine, HTML template tags, router, HTTP/WebSocket clients, persistence utilities). The exports are the source of truth. 

---

# **2. Export Index**

## **2.1 API Surface Table**

| Export                  | Type           | Purpose                                                                     | Stable?                |
| ----------------------- | -------------- | --------------------------------------------------------------------------- | ---------------------- |
| `createSignal`          | function       | Fine-grained reactive state primitive (`[get,set]`)                         | ✅ Confirmed            |
| `createEffect`          | function       | Reactive effect runner (auto-subscribes via signal reads)                   | ⚠️ Caveat: no disposer |
| `createMemo`            | function       | Derived reactive getter with caching                                        | ✅ Confirmed            |
| `onCleanup`             | function       | Register cleanup for the *currently running* effect                         | ✅ Confirmed            |
| `onMount`               | function       | Schedule a callback “next tick” **in browser only**                         | ✅ Confirmed            |
| `createStore`           | function       | Deep reactive proxy store (signals per property)                            | ✅ Confirmed            |
| `createRouter`          | function       | Hash-based router that returns a reactive route component                   | 🧪 Minimal router      |
| `createResource`        | function       | Async resource primitive (`data`, `loading`, `error`) with cancellation     | ✅ Confirmed            |
| `createPersistedSignal` | function       | localStorage-backed signal (SSR-safe fallback)                              | ✅ Confirmed            |
| `renderToString`        | function       | SSR helper: render component to HTML string (best-effort)                   | ✅ Confirmed            |
| `reconcile`             | function       | DOM morphing (diff-ish) between existing node and target                    | ✅ Confirmed            |
| `view`                  | function       | Blade-like string template renderer w/ directives and bindings              | ✅ Confirmed            |
| `html`                  | function (tag) | Template-literal renderer (SSR string + client DOM)                         | ✅ Confirmed            |
| `createClient`          | function       | Factory returning an `HTTPClient`                                           | ✅ Confirmed            |
| `HTTPClient`            | class          | Fetch-based HTTP client w/ retries, caching, interceptors, reactive `state` | ✅ Confirmed            |
| `WebSocketClient`       | class          | WebSocket client with message queue + reconnect                             | 🧪 Minimal client      |
| `HTTPError`             | class          | Error thrown on non-2xx HTTP responses                                      | ✅ Confirmed            |
| `CircuitOpenError`      | class          | Error type (declared; circuit breaker not fully implemented)                | ⚠️ Partial feature     |
| `createSocket`          | function       | Factory returning a `RawSocket`                                             | ✅ Confirmed            |
| `RawSocket`             | class          | Simple evented WebSocket wrapper (auto-connect + reconnect)                 | ✅ Confirmed            |

> Legend for “Stable?”
> This module does not encode semantic versioning in code. The labels above reflect **what the code guarantees today** and known caveats (e.g., missing disposal APIs), not a promise of future compatibility. 

---

# **3. Reactivity Core**

## **3.1 `createSignal(initialValue)`**

### **Signature**

```js
createSignal(initialValue) => [read, write]
```

### **Parameters**

| Param          | Type | Required |     Default | Meaning              |
| -------------- | ---- | -------: | ----------: | -------------------- |
| `initialValue` | any  |        ❌ | `undefined` | Initial stored value |

### **Returns**

A tuple:

* `read(): any`
  Returns the current value and **registers dependency** if called inside an active effect.

* `write(next: any | (prev:any)=>any): void`
  Sets a value (supports functional updates). If the value changes (`!==`), all subscribed effects re-run.

### **Side effects**

* Maintains an internal subscriber set per signal.
* When written to, executes each subscriber effect’s `execute()` method.

### **Runtime environment**

* ✅ Works in browser and SSR (no `window`/`document` access).

### **Examples**

#### **Example A — Basic counter**

```js
import { createSignal, createEffect } from "/resources/assets/js/reactive/renderer/view.js";

const [count, setCount] = createSignal(0);

createEffect(() => {
  console.log("count =", count());
});

setCount(1);           // logs: count = 1
setCount(c => c + 10); // logs: count = 11
```

#### **Example B — Signals as derived inputs**

```js
import { createSignal, createMemo, createEffect } from "/resources/assets/js/reactive/renderer/view.js";

const [first, setFirst] = createSignal("Ada");
const [last, setLast] = createSignal("Lovelace");

const full = createMemo(() => `${first()} ${last()}`);

createEffect(() => {
  console.log(full());
});

setLast("Byron"); // logs: "Ada Byron"
```

---

## **3.2 `createEffect(fn)`**

### **Signature**

```js
createEffect(fn) => void
```

### **Parameters**

| Param | Type         | Required | Meaning                                                       |
| ----- | ------------ | -------: | ------------------------------------------------------------- |
| `fn`  | `() => void` |        ✅ | Runs immediately and re-runs whenever any read signal changes |

### **Return value**

* `undefined` (no disposer is returned)

### **What it does**

* Executes `fn()` immediately once.
* Tracks any signals read during execution.
* Re-runs when any of those signals change.
* Before each re-run:

  1. Runs user cleanup hooks registered via `onCleanup(...)`
  2. Removes itself from previous signal dependency sets
  3. Re-collects dependencies during the new run

### **Side effects**

* Creates a persistent “effect node” stored in internal reactive context.

> Warning
> This implementation has **no public way to dispose/stop** an effect. Effects are designed to live for the lifetime of the app/page once created. Build DOM patterns accordingly (see Troubleshooting & Performance chapters later). 

### **Runtime environment**

* ✅ Works in browser and SSR.

### **Examples**

#### **Example A — Reactive logging**

```js
import { createSignal, createEffect } from "/resources/assets/js/reactive/renderer/view.js";

const [n, setN] = createSignal(0);

createEffect(() => {
  console.log("n changed:", n());
});

setN(1);
setN(2);
```

#### **Example B — Using `onCleanup()` for teardown between runs**

```js
import { createSignal, createEffect, onCleanup } from "/resources/assets/js/reactive/renderer/view.js";

const [query, setQuery] = createSignal("initial");

createEffect(() => {
  // This cleanup runs before the *next* re-run of this same effect.
  onCleanup(() => {
    console.log("cleanup for query:", query());
  });

  console.log("effect run for query:", query());
});

setQuery("next");
// logs cleanup from previous run, then logs the new run
```

---

## **3.3 `onCleanup(fn)`**

### **Signature**

```js
onCleanup(fn) => void
```

### **Parameters**

| Param | Type         | Required | Meaning                                          |
| ----- | ------------ | -------: | ------------------------------------------------ |
| `fn`  | `() => void` |        ✅ | Cleanup to run before the current effect re-runs |

### **Behavior**

* If called **inside** a running effect: stores `fn` and runs it at the start of the next effect execution.
* If called **outside** of any reactive context: logs a warning.

### **Runtime environment**

* ✅ Works in browser and SSR.

### **Examples**

#### **Example A — Canceling async work (pattern)**

```js
import { createSignal, createEffect, onCleanup } from "/resources/assets/js/reactive/renderer/view.js";

const [url, setUrl] = createSignal("/api/a");

createEffect(() => {
  let cancelled = false;
  onCleanup(() => { cancelled = true; });

  fetch(url())
    .then(r => r.json())
    .then(data => {
      if (!cancelled) console.log("data:", data);
    });
});

setUrl("/api/b"); // cancels "a" handler path logically
```

#### **Example B — Removing event listeners between runs**

```js
import { createSignal, createEffect, onCleanup } from "/resources/assets/js/reactive/renderer/view.js";

const [enabled, setEnabled] = createSignal(true);

createEffect(() => {
  if (!enabled()) return;

  const onResize = () => console.log("resize");
  window.addEventListener("resize", onResize);

  onCleanup(() => window.removeEventListener("resize", onResize));
});

// Later:
setEnabled(false); // removes the listener via cleanup
```

---

## **3.4 `onMount(fn)`**

### **Signature**

```js
onMount(fn) => void
```

### **Behavior**

* Schedules `fn` via `setTimeout(fn, 0)` **only if** `typeof window !== "undefined"`.

This is a “next tick” helper that is explicitly **browser-only**.

### **Runtime environment**

* ✅ Browser-safe
* ✅ SSR-safe (no-op on server)

### **Examples**

#### **Example A — DOM measurement after initial render**

```js
import { onMount, view } from "/resources/assets/js/reactive/renderer/view.js";

const ui = view(`<div id="box">Hi</div>`);
document.body.append(ui);

onMount(() => {
  const box = document.querySelector("#box");
  console.log("width:", box.getBoundingClientRect().width);
});
```

#### **Example B — Focus an input after insertion**

```js
import { onMount, view } from "/resources/assets/js/reactive/renderer/view.js";

const ui = view(`<input id="name" />`);
document.body.append(ui);

onMount(() => document.querySelector("#name").focus());
```

---

## **3.5 `createMemo(fn)`**

### **Signature**

```js
createMemo(fn) => read
```

### **Parameters**

| Param | Type        | Required | Meaning                                             |
| ----- | ----------- | -------: | --------------------------------------------------- |
| `fn`  | `() => any` |        ✅ | Computes a derived value from reactive dependencies |

### **Returns**

* `read(): any` — a getter that updates when dependencies change.

### **Behavior**

* Computes `fn()` inside an effect.
* Only writes/updates downstream subscribers if the new value is different from the cached value (`!==`).

### **Runtime environment**

* ✅ Works in browser and SSR.

### **Examples**

#### **Example A — Derived formatting**

```js
import { createSignal, createMemo, createEffect } from "/resources/assets/js/reactive/renderer/view.js";

const [price, setPrice] = createSignal(10);

const formatted = createMemo(() => `$${price().toFixed(2)}`);

createEffect(() => console.log(formatted()));

setPrice(10.5); // logs "$10.50"
```

#### **Example B — Memo used in templates**

```js
import { createSignal, createMemo, view } from "/resources/assets/js/reactive/renderer/view.js";

const [count, setCount] = createSignal(1);
const doubled = createMemo(() => count() * 2);

document.body.append(
  view(`<p>{{ doubled }}</p><button @click="setCount(c=>c+1)">+</button>`, {
    doubled,
    setCount,
  })
);
```

---

# **4. Deep State: `createStore(initialState)`**

## **4.1 `createStore(initialState = {})`**

### **Signature**

```js
createStore(initialState?) => proxy
```

### **Parameters**

| Param          | Type   | Required | Default | Meaning              |
| -------------- | ------ | -------: | ------: | -------------------- |
| `initialState` | object |        ❌ |    `{}` | Initial nested state |

### **Returns**

* A **Proxy** wrapping your object, with deep reactive getters/setters.

### **Key behavior (confirmed)**

* Each accessed property gets its own underlying signal (stored in a per-object `Map`).
* Reading a property inside an effect subscribes that effect.
* Setting a property triggers subscribers.
* Nested objects are recursively wrapped when read.
* Deleting a property triggers a write of `undefined` for listeners and removes its signal.

### **Runtime environment**

* ✅ Works in browser and SSR.

### **Examples**

#### **Example A — Reactive object state**

```js
import { createStore, createEffect } from "/resources/assets/js/reactive/renderer/view.js";

const state = createStore({ user: { name: "Ada" }, online: true });

createEffect(() => {
  console.log("name:", state.user.name);
});

state.user.name = "Grace"; // logs: name: Grace
```

#### **Example B — Add/delete properties**

```js
import { createStore, createEffect } from "/resources/assets/js/reactive/renderer/view.js";

const s = createStore({});

createEffect(() => {
  console.log("token:", s.token);
});

s.token = "abc";   // logs: token: abc
delete s.token;    // logs: token: undefined
```

> Note
> Property tracking is **per-key**. Reading `state.user` subscribes to `user`, then reading `state.user.name` subscribes to `name` on that nested proxy once it’s accessed. 

---

# **5. View Engine: `view(templateStr, ctx)`**

## **5.1 `view(templateStr, context = {})`**

### **Signature**

```js
view(templateStr, context?) => Node | DocumentFragment | string
```

### **Parameters**

| Param         | Type   | Required | Default | Meaning                                |
| ------------- | ------ | -------: | ------: | -------------------------------------- |
| `templateStr` | string |        ✅ |       — | Blade-like markup string               |
| `context`     | object |        ❌ |    `{}` | Variables available inside expressions |

### **Returns**

* **SSR / no `document`**: a **string** (transpiled template output)
* **Browser**: a DOM **Node** if one root element, else a **DocumentFragment**

### **Supported syntax (confirmed)**

#### **Interpolation**

* `{{ expr }}` → replaces with a reactive text/node binding

#### **Conditionals**

* `@if (cond)` ... `@endif` → conditionally mounts/unmounts block

#### **Loops**

* `@foreach (list as $item)` ... `@endforeach` → repeats block

#### **Directives & bindings**

* `rn-show="expr"` → toggles `style.display`
* `rn-html="expr"` → sets `innerHTML` (unsafe if untrusted)
* `rn-model="signalName"` → two-way binding to a *callable getter/setter*
* `@click="expr"` / `@input="expr"` ... → event handler expression (`$event` available)
* `:attr="expr"` → reactive attribute/property binding (`value` / `checked` bind as properties)

### **Security model**

> Warning
> Expressions are evaluated via `new Function(...)`. Treat templates and context as **trusted code** only. This is powerful, but it is not a sandbox. 

### **Examples**

#### **Example A — Minimal template with interpolation + event**

```js
import { createSignal, view } from "/resources/assets/js/reactive/renderer/view.js";

const [count, setCount] = createSignal(0);

document.body.append(
  view(
    `
      <button @click="setCount(c=>c+1)">+</button>
      <p>Count: {{ count }}</p>
    `,
    { count, setCount }
  )
);
```

#### **Example B — Loop + keying + conditional**

```js
import { createSignal, view } from "/resources/assets/js/reactive/renderer/view.js";

const [users, setUsers] = createSignal([
  { id: 1, name: "Ada" },
  { id: 2, name: "Grace" }
]);

document.body.append(
  view(
    `
      @if (users().length)
        <ul>
          @foreach (users as $u)
            <li :data-key="$u.id">{{ $u.name }}</li>
          @endforeach
        </ul>
      @endif

      <button @click="setUsers([])">Clear</button>
    `,
    { users, setUsers }
  )
);
```

---

# **6. Template Literal Renderer: `html\`...``**

## **6.1 `html(strings, ...values)`**

### **Signature**

```js
html`...${value}...` => Node | DocumentFragment | string
```

### **Behavior**

* **SSR / no `document`** → returns an HTML string
* **Browser** → returns DOM nodes, with reactive bindings if any interpolations are functions

### **Interpolation rules (confirmed)**

* **Node holes**: `${value}` in content position becomes:

  * Node → inserted directly
  * DocumentFragment → inserts its children
  * Array → inserts each item
  * Primitive → becomes a Text node

* **Attribute holes** (client):

  * If `${value}` appears at the end of an attribute assignment boundary, it binds as:

    * `on*` → assigns as a property (event handler)
    * `value` / `checked` → binds as property (reactive if function)
    * other attributes → sets/removes attribute (reactive if function)

* **Server-side event stripping**:

  * If a string chunk ends with `on...=`, the interpolated value is forced to `""` on SSR.

### **Examples**

#### **Example A — Reactive hole**

```js
import { createSignal, html } from "/resources/assets/js/reactive/renderer/view.js";

const [count, setCount] = createSignal(0);

document.body.append(
  html`
    <div>
      <button onclick=${() => setCount(c => c + 1)}>+</button>
      <p>Count: ${count}</p>
    </div>
  `
);
```

#### **Example B — Attribute removal via falsey**

```js
import { createSignal, html } from "/resources/assets/js/reactive/renderer/view.js";

const [enabled, setEnabled] = createSignal(true);

document.body.append(
  html`
    <button disabled=${() => !enabled()}>
      Disabled when enabled=false
    </button>
  `
);

// toggle later
setTimeout(() => setEnabled(false), 1000);
```

---

# **7. DOM Morphing: `reconcile(fromNode, toNodeOrHtml, options?)`**

## **7.1 `reconcile(fromNode, toNodeOrHtml, options = {})`**

### **Signature**

```js
reconcile(fromNode, toNodeOrHtml, options?) => Node
```

### **Parameters**

| Param          | Type             | Required | Default | Meaning                                  |
| -------------- | ---------------- | -------: | ------: | ---------------------------------------- |
| `fromNode`     | `Node`           |        ✅ |       — | Existing DOM node to update in-place     |
| `toNodeOrHtml` | `Node \| string` |        ✅ |       — | Target DOM node, or HTML string to parse |
| `options`      | object           |        ❌ |    `{}` | Optional keying behavior                 |

### **Options**

| Option       | Type                             |  Default | Meaning                                 | Notes                                        |
| ------------ | -------------------------------- | -------: | --------------------------------------- | -------------------------------------------- |
| `getNodeKey` | `(node: Node) => string \| null` | built-in | Key extractor for stable child matching | Default uses `wire:key`, `data-key`, or `id` |

> ⚠️ Needs verification
> The caller in `@foreach` passes `{ childrenOnly: true }`, but `reconcile()` does not read this option in the current implementation. Do not rely on `childrenOnly` behavior here. 

### **Behavior summary (confirmed)**

* Skips if no DOM (`document` missing): returns `fromNode` unchanged.
* If root node names differ: replaces the root node.
* Otherwise:

  * Morphs attributes (including some event-ish properties like `onclick`)
  * Morphs children with a key-aware algorithm:

    * Prefer exact key matches
    * Reuse same-nodeName nodes when unkeyed
    * Clone new nodes if needed
    * Remove leftovers
* Respects `wire:ignore` on elements (skips morphing that subtree).

### **Examples**

#### **Example A — Replace children efficiently**

```js
import { reconcile } from "/resources/assets/js/reactive/renderer/view.js";

const host = document.createElement("div");
host.innerHTML = `<p data-key="a">A</p><p data-key="b">B</p>`;
document.body.append(host);

const next = document.createElement("div");
next.innerHTML = `<p data-key="b">B!</p><p data-key="c">C</p>`;

reconcile(host, next); // updates in place, reorders/reuses by keys
```

#### **Example B — Custom keying**

```js
import { reconcile } from "/resources/assets/js/reactive/renderer/view.js";

const getNodeKey = (n) => n.nodeType === 1 ? n.getAttribute("data-id") : null;

reconcile(existingListEl, nextListEl, { getNodeKey });
```

---

# **8. SSR Helper: `renderToString(component)`**

## **8.1 `renderToString(component)`**

### **Signature**

```js
renderToString(component) => string
```

### **Parameters**

| Param       | Type                 | Required | Meaning                                                |
| ----------- | -------------------- | -------: | ------------------------------------------------------ |
| `component` | `Function \| string` |        ✅ | Either a function that returns HTML, or an HTML string |

### **Behavior**

* If `component` is a function → calls it and returns its result.
* If `component` is already a string → returns it.
* If an error occurs → logs and returns `""`.

### **Examples**

#### **Example A — SSR with `html\`...``**

```js
import { createSignal, html, renderToString } from "/resources/assets/js/reactive/renderer/view.js";

const [count] = createSignal(5);

const out = renderToString(() => html`<p>Count: ${count}</p>`);
console.log(out);
```

#### **Example B — Passing an already rendered string**

```js
import { renderToString } from "/resources/assets/js/reactive/renderer/view.js";

console.log(renderToString("<h1>Hello</h1>"));
```

---

# **9. Router: `createRouter(routes)`**

## **9.1 `createRouter(routes)`**

### **Signature**

```js
createRouter(routes) => () => Node
```

### **Parameters**

| Param    | Type                         | Required | Meaning                                                      |
| -------- | ---------------------------- | -------: | ------------------------------------------------------------ |
| `routes` | `Record<string, () => Node>` |        ✅ | Map of hash paths (`"/"`, `"/about"`) to component functions |

### **Behavior (confirmed)**

* Reads `window.location.hash` and normalizes empty hash to `"/"`.
* Uses an internal signal for current path.
* Attaches listeners:

  * `hashchange` → update path signal
  * `load` → update path signal
* Returned function:

  * Picks `routes[currentPath]` or `routes["404"]`
  * If missing → returns a Text node `404: ... not found`
  * Logs debug messages to console.

### **Runtime environment**

* ❌ Browser-only (uses `window`, `document`)

### **Examples**

#### **Example A — Basic router**

```js
import { createRouter, view } from "/resources/assets/js/reactive/renderer/view.js";

const Router = createRouter({
  "/": () => view(`<h1>Home</h1>`),
  "/about": () => view(`<h1>About</h1>`),
  "404": () => view(`<h1>Not Found</h1>`)
});

document.body.append(Router());
```

#### **Example B — Use with a reactive “outlet” effect**

```js
import { createRouter, createEffect } from "/resources/assets/js/reactive/renderer/view.js";

const Router = createRouter({
  "/": () => document.createTextNode("Home"),
  "/x": () => document.createTextNode("X"),
  "404": () => document.createTextNode("Missing")
});

const outlet = document.createElement("main");
document.body.append(outlet);

createEffect(() => {
  outlet.replaceChildren(Router());
});
```

> Warning
> `createRouter()` installs event listeners but does not expose a teardown API. If you mount/unmount routers dynamically, you’ll want to wrap this module with your own lifecycle management. 

---

# **10. Async Resource: `createResource(fetcher)`**

## **10.1 `createResource(fetcher)`**

### **Signature**

```js
createResource(fetcher) => [data, { loading, error }]
```

### **Parameters**

| Param     | Type                 | Required | Meaning                                 |
| --------- | -------------------- | -------: | --------------------------------------- |
| `fetcher` | `() => Promise<any>` |        ✅ | Async function to run; may read signals |

### **Returns**

A tuple:

* `data(): any` — getter for resolved data (initially `undefined`)
* `loading(): boolean` — true while pending
* `error(): any` — error object (initially `null`)

### **Behavior (confirmed)**

* Runs inside an effect:

  * Sets `loading(true)` and `error(null)`
  * Starts the fetch
  * If dependencies change and the effect re-runs, previous request is **logically cancelled** via `isCancelled`
  * Only the latest run can set `data/loading/error`

> Warning
> If `fetcher()` throws synchronously (before returning a promise), that throw is **not** caught by the `.catch(...)` chain (because it happens before `Promise.resolve(...)` runs). In practice: ensure your `fetcher` returns a Promise and does not throw synchronously. 

### **Examples**

#### **Example A — Fetch with reactive dependency**

```js
import { createSignal, createResource, createEffect } from "/resources/assets/js/reactive/renderer/view.js";

const [userId, setUserId] = createSignal(1);

const [user, meta] = createResource(() =>
  fetch(`/api/users/${userId()}`).then(r => r.json())
);

createEffect(() => {
  console.log("loading:", meta.loading(), "error:", meta.error(), "user:", user());
});

setUserId(2); // cancels previous run logically and fetches new
```

#### **Example B — Render loading/error/data states**

```js
import { createResource, view } from "/resources/assets/js/reactive/renderer/view.js";

const [data, meta] = createResource(() => fetch("/api/status").then(r => r.json()));

document.body.append(
  view(
    `
      <div rn-show="meta.loading">Loading...</div>
      <div rn-show="meta.error">Error: {{ meta.error }}</div>
      <pre rn-show="!meta.loading() && !meta.error()">{{ JSON.stringify(data(), null, 2) }}</pre>
    `,
    { data, meta }
  )
);
```

---

# **11. Persistence: `createPersistedSignal(key, initialValue)`**

## **11.1 `createPersistedSignal(key, initialValue)`**

### **Signature**

```js
createPersistedSignal(key, initialValue) => [read, write]
```

### **Parameters**

| Param          | Type   | Required | Meaning                              |
| -------------- | ------ | -------: | ------------------------------------ |
| `key`          | string |        ✅ | localStorage key                     |
| `initialValue` | any    |        ✅ | Default value when nothing is stored |

### **Behavior (confirmed)**

* On SSR / `window` undefined → behaves like a normal `createSignal(initialValue)`.
* In browser:

  * Loads initial value from localStorage (JSON.parse) if present
  * Creates a signal for the value
  * Creates an effect that writes JSON.stringify(value) back to localStorage whenever it changes

### **Runtime environment**

* ✅ SSR-safe (fallback)
* ✅ Browser supported
* ⚠️ Requires localStorage availability in browser mode

### **Examples**

#### **Example A — Remember theme**

```js
import { createPersistedSignal, view } from "/resources/assets/js/reactive/renderer/view.js";

const [theme, setTheme] = createPersistedSignal("theme", "light");

document.body.append(
  view(
    `
      <p>Theme: {{ theme }}</p>
      <button @click="setTheme('light')">Light</button>
      <button @click="setTheme('dark')">Dark</button>
    `,
    { theme, setTheme }
  )
);
```

#### **Example B — Persisted checkbox**

```js
import { createPersistedSignal, view } from "/resources/assets/js/reactive/renderer/view.js";

const [flag, setFlag] = createPersistedSignal("flag", false);

// Create a callable getter/setter for rn-model (see Chapter 4 §7)
function flagModel(v) {
  if (arguments.length) setFlag(v);
  return flag();
}

document.body.append(
  view(`<input type="checkbox" rn-model="flagModel" /> <span>{{ flag }}</span>`, {
    flag,
    flagModel
  })
);
```

---

# **12. HTTP Client: `createClient()` + `HTTPClient` + related exports**

## **12.1 `createClient(baseURL, options)`**

### **Signature**

```js
createClient(baseURL?, options?) => HTTPClient
```

### **Parameters**

| Param     | Type   | Required | Default | Meaning                            |
| --------- | ------ | -------: | ------: | ---------------------------------- |
| `baseURL` | string |        ❌ |    `""` | Prefix for all requests            |
| `options` | object |        ❌ |    `{}` | Default options merged into client |

This is a convenience factory that returns `new HTTPClient(baseURL, options)`.

---

## **12.2 `HTTPClient` (class)**

### **Constructor**

```js
new HTTPClient(baseURL = "", defaultOptions = {})
```

### **Instance properties (important)**

| Property                | Type        | Meaning                                         |
| ----------------------- | ----------- | ----------------------------------------------- |
| `baseURL`               | string      | Request URL prefix                              |
| `defaultOptions`        | object      | Merged defaults (see below)                     |
| `interceptors.request`  | array       | Request interceptors                            |
| `interceptors.response` | array       | Response interceptors                           |
| `state`                 | Proxy store | Reactive store `{ pending, lastError, online }` |
| `cacheDefaults`         | object      | `{ prefix: "rn_cache_", ttl: 0 }`               |

### **Default request options**

`DEFAULT_OPTIONS` is embedded in the module and merged with your overrides:

| Option            | Type    |                                                        Default | Meaning                                                     |
| ----------------- | ------- | -------------------------------------------------------------: | ----------------------------------------------------------- |
| `headers`         | object  |                                                           `{}` | Additional headers                                          |
| `retries`         | number  |                                                            `1` | Retry count (attempts after first failure)                  |
| `retryDelay`      | number  |                                                         `1000` | Base delay in ms                                            |
| `timeout`         | number  |                                                        `10000` | Abort timeout in ms                                         |
| `backoffStrategy` | string  |                                                `"exponential"` | Present but not conditionally used (delay uses exponential) |
| `backoffFactor`   | number  |                                                            `2` | Present but delay uses `2^attempt`                          |
| `circuitBreaker`  | object  | `{ enabled:false, failureThreshold:5, recoveryTimeout:60000 }` | Declared; circuit logic not implemented here                |
| `metricsEnabled`  | boolean |                                                        `false` | Declared; not used in current code                          |

### **Methods**

#### **Interceptors**

```js
client.useRequest(fn) => client
client.useResponse(fn) => client
```

* Request interceptor receives `{ url, options }` and may return a new object (or falsy to keep).
* Response interceptor receives a `ResponseWrapper` and may return a new one.

#### **Core request**

```js
await client.request(method, path, data?, opts?) => ResponseWrapper
```

Side effects:

* Increments `client.state.pending` before request; decrements in `finally`.

Caching:

* For `GET` only, if `opts.cache.ttl > 0`, reads/writes localStorage.
* Cache key: `prefix + path` (note: *path only*, not query params unless included in `path` string)

Retries:

* Retries up to `options.retries`, waiting `retryDelay * 2^(attempt-1)` each time.

Timeout:

* Uses `AbortController` and aborts after `options.timeout`.

Errors:

* On non-OK response, throws `HTTPError(response, dataTextOrNull)`.

> Warning
> Cache-hit responses are wrapped with a response-like object that does **not** provide `.clone()` or `.text()` in the stub. If your code calls `wrapper.clone()` on a cached response, it may throw. Treat cache hits as “json-first” in this version. 

#### **Verb helpers**

```js
client.get(path, opts?)
client.post(path, data, opts?)
client.put(path, data, opts?)
client.delete(path, opts?)
```

#### **WebSocket helper**

```js
client.ws(path, protocols?) => WebSocketClient
```

* Builds a ws URL by replacing leading `http` with `ws` on `baseURL` (or `window.location.origin`).

> Note
> `WebSocketClient` does not auto-connect in its constructor. You must call `.connect()` yourself (see below). 

---

## **12.3 `ResponseWrapper` (internal return type)**

You will receive instances of `ResponseWrapper` from HTTP requests.

It provides:

```js
wrapper.ok        // boolean
wrapper.status    // number
wrapper.headers   // Headers
wrapper.clone()   // ResponseWrapper (wraps response.clone())
wrapper.json()    // Promise<any>
wrapper.text()    // Promise<string>
wrapper.abort()   // aborts the underlying AbortController
```

---

## **12.4 `HTTPError` (class)**

### **Signature**

```js
new HTTPError(response, data)
```

### **Properties**

| Property   | Meaning                                |
| ---------- | -------------------------------------- |
| `name`     | `"HTTPError"`                          |
| `response` | The Response object                    |
| `data`     | Response text (or null if read failed) |

---

## **12.5 `CircuitOpenError` (class)**

Declared error type:

```js
new CircuitOpenError(path)
```

> ⚠️ Needs verification
> The circuit breaker configuration exists in defaults, but no circuit open/close logic is implemented in `request()` in this file version. Expect `CircuitOpenError` to be unused unless external code throws it. 

---

### **HTTP Client Examples**

#### **Example A — Basic JSON GET + reactive pending**

```js
import { createClient, createEffect } from "/resources/assets/js/reactive/renderer/view.js";

const api = createClient("https://example.com");

createEffect(() => {
  console.log("pending:", api.state.pending);
});

(async () => {
  const res = await api.get("/api/hello");
  const data = await res.json();
  console.log(data);
})();
```

#### **Example B — Add an auth header with interceptor**

```js
import { createClient } from "/resources/assets/js/reactive/renderer/view.js";

const api = createClient("/");

api.useRequest(({ url, options }) => {
  return {
    url,
    options: {
      ...options,
      headers: { ...options.headers, Authorization: "Bearer TOKEN" }
    }
  };
});

const res = await api.get("/api/me");
console.log(await res.json());
```

---

# **13. WebSockets: `WebSocketClient`, `RawSocket`, `createSocket()`**

## **13.1 `WebSocketClient` (class)**

### **Constructor**

```js
new WebSocketClient(url, protocols?, { metricsEnabled = false } = {})
```

### **Key methods**

| Method       | Signature                                     | Meaning                                 |
| ------------ | --------------------------------------------- | --------------------------------------- |
| `connect`    | `() => void`                                  | Opens the connection and binds handlers |
| `send`       | `(msg:any) => void`                           | Sends if open; otherwise queues         |
| `on`         | `(event:string, fn:(data:any)=>void) => void` | Subscribes to internal bus              |
| `flushQueue` | `() => void`                                  | Sends queued messages when open         |

### **Events emitted (strings)**

* `"open"` — when websocket opens
* `"message"` — parsed JSON if possible, else raw data
* `"close"` — on close
* `"error"` — on error

### **Behavior notes**

* Auto-reconnect: on close, `setTimeout(connect, reconnectInterval)` if `shouldReconnect` is true.
* Queue: stores up to `maxQueueLength` messages.

### **Examples**

#### **Example A — Connect and listen**

```js
import { WebSocketClient } from "/resources/assets/js/reactive/renderer/view.js";

const ws = new WebSocketClient("wss://example.com/ws");

ws.on("open", () => console.log("connected"));
ws.on("message", (data) => console.log("msg:", data));

ws.connect();
```

#### **Example B — Offline send queues until connected**

```js
import { WebSocketClient } from "/resources/assets/js/reactive/renderer/view.js";

const ws = new WebSocketClient("wss://example.com/ws");

ws.send({ type: "hello" }); // queued (not connected yet)
ws.connect();               // queue flushes on open
```

---

## **13.2 `RawSocket` (class)**

`RawSocket` is a smaller, more “event-emitter” styled wrapper that uses a simple `[event, data]` JSON packet format.

### **Constructor**

```js
new RawSocket(url, opts?)
```

### **Options**

| Option              | Type    | Default | Meaning                            |
| ------------------- | ------- | ------: | ---------------------------------- |
| `autoConnect`       | boolean |  `true` | Connect immediately                |
| `reconnectInterval` | number  |  `2000` | Reconnect delay in ms (0 disables) |

### **Key methods**

| Method       | Signature                                           | Meaning                                |
| ------------ | --------------------------------------------------- | -------------------------------------- |
| `connect`    | `() => void`                                        | Connect if not already open/connecting |
| `disconnect` | `() => void`                                        | Closes and disables reconnect          |
| `emit`       | `(event:string, data:any) => void`                  | Sends `JSON.stringify([event,data])`   |
| `on`         | `(event:string, fn:(data:any)=>void) => () => void` | Subscribe; returns cleanup             |
| `off`        | `(event:string, fn) => void`                        | Unsubscribe                            |

### **Built-in events**

* `"connect"` — when WS opens
* `"disconnect"` — when WS closes
* Any custom event received from `[event, data]`

### **Examples**

#### **Example A — Basic usage + cleanup return**

```js
import { createSocket } from "/resources/assets/js/reactive/renderer/view.js";

const sock = createSocket("wss://example.com/ws", { autoConnect: true });

const off = sock.on("connect", () => console.log("connected"));
sock.on("chat", (msg) => console.log("chat:", msg));

// Later:
off(); // unsubscribes "connect" listener
```

#### **Example B — Emit custom events**

```js
import { RawSocket } from "/resources/assets/js/reactive/renderer/view.js";

const sock = new RawSocket("wss://example.com/ws");
sock.on("connect", () => sock.emit("hello", { t: Date.now() }));
```

---

# **14. Chapter Summary**

You now have the complete reference for:

* The fine-grained reactivity core (`createSignal`, `createEffect`, `createMemo`, lifecycle hooks)
* Deep proxy state (`createStore`)
* Rendering systems (`view`, `html`, `reconcile`, `renderToString`)
* Navigation (`createRouter`)
* Data primitives (`createResource`, `createPersistedSignal`)
* Networking (`createClient` / `HTTPClient` / `HTTPError`)
* Sockets (`WebSocketClient`, `RawSocket`, `createSocket`)

In the next chapter, we’ll go deeper into **Configuration & Options** (defaults, computed defaults, recommended presets, and safe production settings), including a dedicated hardening section for **expression evaluation** and **`rn-html`** usage.

---

Reply: **“Begin Chapter 6”** to continue.

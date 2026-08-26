# **RawNode Reactive View — resources/assets/js/reactive/renderer/view.js Documentation**

## **CHAPTER 13 — Reference Appendix**

*(Production-Grade, Enterprise-Level Documentation)*

---

This appendix is a **quick, searchable reference** for `resources/assets/js/reactive/renderer/view.js`. 

It includes:

* A glossary of module-specific terms
* All “event-like” names and channels used by the module (DOM + socket/event buses)
* Lifecycle hook semantics (`onCleanup`, `onMount`) as implemented here
* Concrete state snapshots for the major primitives and returned objects

---

# **1. Glossary**

> ✅ **Confirmed:** Every definition here maps to a real function, directive, or data shape in this file. 

| Term                                        | Meaning in this module                                                                                                                                                | Where it appears                                                        |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| **Signal**                                  | A pair of functions returned by `createSignal(initial)`: **getter** `read()` + **setter** `write(next)`; effects subscribe to getters and re-run when setters change. | `createSignal`, used across router/resource/store/view/html             |
| **Effect**                                  | A reactive computation created by `createEffect(fn)` that re-runs when dependent signals change. Effects have **dependency tracking** + **user cleanups**.            | `createEffect`, heavily used in `view()` bindings and `html()` bindings |
| **Running Effect / Context Stack**          | The module tracks “currently executing effect” via a stack (`context[]`). Signal reads attach the running effect as a subscriber.                                     | `context`, `getRunningEffect()`                                         |
| **Dependency Set**                          | Each signal owns a `Set` of subscribed effects; each effect owns a `Set` of those dependency sets for cleanup.                                                        | `subscribers` inside `createSignal`, `effect.deps` in `createEffect`    |
| **User Cleanup**                            | Cleanup functions registered via `onCleanup(fn)` while an effect is running. They run **before the effect re-runs**.                                                  | `onCleanup`, `createEffect`                                             |
| **Memo**                                    | A derived read-only getter created by `createMemo(fn)`; caches the last computed value and only propagates when the value changes.                                    | `createMemo`                                                            |
| **Store**                                   | A deep reactive proxy created by `createStore(initialState)`; uses per-property signals stored in a `Map`.                                                            | `createStore`, `wrap()`                                                 |
| **Transpile**                               | Converts Blade-like syntax (`{{ }}`, `@if`, `@foreach`) into DOM markers (`<rn-text>`, `<template rn-if>`, `<template rn-foreach>`).                                  | `transpile()`                                                           |
| **Bind**                                    | DOM-walk that attaches effects and event listeners for interpolation + directives.                                                                                    | `bind(node, context)`                                                   |
| **Interpolation Placeholder (`<rn-text>`)** | A marker element created during transpilation, replaced with a live-updating TextNode (or Node).                                                                      | `transpile`, `bind` (RN-TEXT)                                           |
| **Directive Attribute**                     | Template-time attributes recognized by `bind()` (`rn-model`, `rn-show`, `rn-html`, `@event`, `:bind`).                                                                | `bind()`                                                                |
| **Reconcile / Morph**                       | DOM diffing function that morphs an existing node tree into a target node tree (or HTML string).                                                                      | `reconcile()`                                                           |
| **Keyed Node**                              | A node with an identity key used by `reconcile()` for stable reordering. Defaults to `wire:key`, `data-key`, or `id`.                                                 | `getNodeKeyDefault()`, `reconcile()`                                    |
| **Server Render**                           | When `document` is undefined: `renderToString()` runs components and returns strings; `html`` ` returns strings too.                                                  | `renderToString`, `html()`                                              |
| **Client Render**                           | When `document` exists: `view()` and `html`` ` return DOM Nodes/Fragments and bind effects.                                                                           | `view()`, `clientRender()`                                              |

---

# **2. Directive Syntax Reference**

This module supports **two templating styles**:

1. **Blade-like strings** via `view(templateStr, context)`
2. **Tagged templates** via `html\`...``

Both coexist in the same file. 

---

## **2.1 Blade-like directives (`view()`)**

### **Interpolation**

```html
<p>Hello {{ user.name }}</p>
```

* Becomes `<rn-text data-expr="user.name"></rn-text>` during transpile.
* At bind time, it becomes a **TextNode** that updates reactively.
* If expression evaluates to a **Node**, it swaps the node in-place.

### **Conditional blocks**

```html
@if (isOpen)
  <div>Open</div>
@endif
```

* Becomes `<template rn-if="isOpen">...</template>`
* The `<template>` is removed and replaced by:

  * the single child node, or
  * a wrapper `<div>` if the template produced multiple top-level nodes.

### **Loops**

```html
@foreach (users as $user)
  <p>{{ $user.name }}</p>
@endforeach
```

* Becomes `<template rn-foreach="users" rn-as="$user">...</template>`
* Inserts a `display: contents` container `<div>` that holds loop output.
* Each iteration merges `item` into the context and adds both aliases:

  * `$user` and `user`

> Warning: In this implementation, loop output is finalized by `reconcile()`, which inserts **clones** of nodes. Cloning does **not** preserve `addEventListener` bindings. Only property handlers like `onclick` can be copied by the reconciler. 

---

## **2.2 Attribute directives (`bind()`)**

### **`rn-model="expr"`**

Two-way binding for inputs.

* For text-like inputs: listens to **`input`**
* For checkbox/radio: listens to **`change`**
* The expression must evaluate to a **callable function**, because `rn-model`:

  * calls `signal()` to read, and
  * calls `signal(next)` to write

**Adapter pattern (recommended):**

```js
const [name, setName] = createSignal("");

function nameModel(v) {
  if (arguments.length) setName(v);
  return name();
}

document.body.appendChild(
  view(`<input rn-model="nameModel"><p>{{ name }}</p>`, { name, nameModel })
);
```



---

### **`rn-show="expr"`**

Toggles visibility by setting `style.display` to `''` or `'none'`.

* If the evaluated value is a function, it’s called (signal unwrapping).

---

### **`rn-html="expr"`**

Sets `innerHTML` directly.

* If the evaluated value is a function, it’s called (signal unwrapping).

> Warning: `rn-html` performs **no sanitization**. Only bind trusted HTML. 

---

### **`@event="expr"`**

Shorthand event binding.

Example:

```html
<button @click="count(count() + 1)">+</button>
```

* Registers a DOM listener for `eventName` (`click`, `input`, etc.).
* Evaluates the handler expression using `new Function(...keys, "$event", ...)`.

---

### **`:attr="expr"`**

Reactive attribute/property binding.

Example:

```html
<input :value="name" :disabled="isLocked">
```

* For `value` and `checked`, sets the **property** (`node.value = val`)
* Otherwise uses `setAttribute(realName, val)`

---

# **3. Event Names and Event Channels**

This file uses several “event-like” systems:

1. **Native browser events** (DOM + History/Hash)
2. **An internal event bus inside WebSocketClient**
3. **An internal event bus inside RawSocket**

All of these are present in the single bundled module. 

---

## **3.1 Native DOM events bound by directives**

### **`rn-model` input events**

| Input type       | DOM event |
| ---------------- | --------- |
| checkbox / radio | `change`  |
| everything else  | `input`   |

### **`@event` directive**

Any attribute starting with `@` becomes:

* event name = attribute name without `@`

Examples:

* `@click="..."` → `click`
* `@keydown="..."` → `keydown`
* `@submit="..."` → `submit`

---

## **3.2 Router navigation events**

`createRouter()` attaches:

* `hashchange`
* `load`

These update the internal `path` signal and trigger a rerender of the router component function. 

---

## **3.3 `WebSocketClient` internal events**

`WebSocketClient` maintains a simple event bus:

```js
client.on(eventName, fn)
client.trigger(eventName, data)
```

Built-in event names triggered by the class:

* `open`
* `message`
* `close`
* `error`

(`message` attempts JSON parsing, otherwise passes raw text.) 

---

## **3.4 `RawSocket` internal events**

`RawSocket` has:

```js
socket.on(eventName, fn) -> returns cleanup function
socket.emit(eventName, data)
```

Built-in lifecycle events fired by the socket:

* `connect`
* `disconnect`

Custom events:

* When messages arrive as JSON arrays `[event, data]`, the `event` string becomes the event name fired. 

---

# **4. Lifecycle Hooks**

This module implements two lifecycle primitives:

* `onCleanup(fn)`
* `onMount(fn)`

They are **not component lifecycle hooks**; they are reactive-scope hooks. 

---

## **4.1 `onCleanup(fn)`**

### **What it does**

Registers a cleanup callback on the **currently running effect**.

### **When it runs**

* **Before** the effect re-runs (i.e., on the next dependency-triggered execution).

### **Important behavior**

* If called outside an executing effect:

  * it does not throw
  * it logs a warning to the console

### **What it does not do**

* It does **not** provide “unmount cleanup” for DOM nodes, because effects created by `createEffect()` here have **no disposer API**. 

---

## **4.2 `onMount(fn)`**

### **What it does**

Schedules a callback for “next tick”:

* `setTimeout(fn, 0)`

### **Environment guard**

* Runs **only if `window` exists**
* In SSR environments, it does nothing (no throw). 

---

# **5. State Shape Snapshots**

These are **representative shapes** of the core objects and return values, based on the code.

> Note: These are not TypeScript types; they are “what exists at runtime.” 

---

## **5.1 `createSignal(initialValue)`**

**Returns**

```js
const [read, write] = createSignal(123);

// read(): number
// write(next): void
```

**Setter accepts either**

* `write(nextValue)`
* `write(prev => nextValue)` (functional update)

---

## **5.2 Internal effect record used by `createEffect(fn)`**

```js
effect = {
  execute: Function,       // runs cleanups, clears deps, runs fn in context stack
  deps: Set<Set>,          // each Set is a signal’s subscriber set
  userCleanups: Function[] // collected via onCleanup()
}
```

Key ordering inside `execute()`:

1. run user cleanups
2. remove dependencies (unsubscribe)
3. run the effect function in `context` stack


---

## **5.3 `createMemo(fn)`**

**Returns**

* a getter function: `() => cachedValue`

Internals:

* memo uses a private signal internally and writes only when the computed value changes. 

---

## **5.4 `createStore(initialState)`**

**Returns**

* a Proxy around your object
* nested objects are also wrapped on access

Internals (conceptually):

```js
proxyCache: WeakMap<object, proxy>
signals: Map<propKey, [read, write]>
```

Reactive behavior:

* reading `store.foo` registers dependency
* writing `store.foo = next` triggers effects
* deleting `delete store.foo` writes `undefined` and removes the signal entry


---

## **5.5 `createResource(fetcher)` return shape**

```js
const [data, meta] = createResource(fetcher);

data()        // -> any (initially undefined)
meta.loading()// -> boolean (initially true)
meta.error()  // -> any|null (initially null)
```

Cancellation behavior:

* Each effect run creates a new `isCancelled` flag
* `onCleanup()` sets the previous flag true so old promises don’t overwrite new data


---

## **5.6 `createRouter(routes)` return shape**

```js
const RouterView = createRouter({
  "/": () => document.createTextNode("Home"),
  "404": () => document.createTextNode("Not found")
});

// RouterView is a component-like function:
const node = RouterView();
```

Notes:

* This router is hash-based (`window.location.hash`)
* It logs debug messages to the console
* It does not expose a cleanup API for its `hashchange` / `load` listeners


---

## **5.7 `createPersistedSignal(key, initialValue)`**

**SSR behavior**

* When `window` is undefined, it returns a normal `createSignal(initialValue)`.

**Client behavior**

* Reads from `localStorage.getItem(key)` and JSON parses
* Creates a signal
* Creates an effect that writes back to localStorage on changes


---

## **5.8 `HTTPClient` key fields**

Created by `createClient(baseURL, options)`.

```js
client = {
  baseURL: string,
  defaultOptions: object,
  interceptors: {
    request: Function[],
    response: Function[]
  },
  _circuit: { state, failureCount, lastFailureTime },

  // reactive store
  state: {
    pending: number,
    lastError: any,
    online: boolean
  },

  cacheDefaults: { prefix: string, ttl: number },

  request(method, path, data?, opts?): Promise<ResponseWrapper>,
  get/post/put/delete(...): Promise<ResponseWrapper>,
  ws(path, protocols?): WebSocketClient
}
```

Errors thrown by `request()` may include:

* `HTTPError`
* `CircuitOpenError` (declared; full circuit behavior is not fully implemented here)


---

## **5.9 `RawSocket` key fields**

Created by `createSocket(url, options)`.

```js
socket = {
  url: string,
  opts: { autoConnect: true, reconnectInterval: 2000, ... },
  status: "idle" | "connecting" | "open" | "closed",
  _ws: WebSocket|null,
  _listeners: Map<string, Set<Function>>,

  connect(): void,
  disconnect(): void,
  emit(event, data): void,
  on(event, fn): () => void,   // cleanup function
  off(event, fn): void
}
```



---

## **5.10 `reconcile(fromNode, toNodeOrHtml, options)` internal state**

Key data structures:

```js
fromLookup = {
  [key: string]: Node
}
getNodeKey(node) -> string|null
```

Default key strategy:

1. `wire:key`
2. `data-key`
3. `node.id`


---

# **6. Console Messages and Error Strings**

These strings are useful for grepping logs and debugging:

| Source                    | Message fragment                                                          | Meaning                                                |
| ------------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------ |
| `evaluate()`              | `"[View] Eval Error"`                                                     | Expression compilation/execution failed; returns `""`  |
| `onCleanup()`             | `"called outside of a reactive context"`                                  | You invoked `onCleanup()` without an active effect     |
| `createRouter()`          | `"[Router] Initializing"` / `"[Router] Rendering route"`                  | Router debug logging                                   |
| `createRouter()`          | `"No route found"`                                                        | Missing route + no `404` handler                       |
| `renderToString()`        | `"SSR Error"`                                                             | Component function threw during SSR string render      |
| `createPersistedSignal()` | `"Error parsing localStorage key"` / `"Error saving to localStorage key"` | JSON parse/stringify or storage write failure          |
| `RawSocket`               | `"Invalid Socket Message"`                                                | Incoming WS payload was not valid `[event, data]` JSON |

All of these appear in the module’s source exactly as logged. 

---

# **7. Appendix Summary**

* You now have a compact reference for:

  * supported template syntax (`view()` + `html`` `)
  * directive and binding semantics
  * event channels and their names
  * lifecycle hook behavior as implemented in this file
  * runtime state “shapes” for key objects and primitives

This chapter is designed to be the “last-mile” reference you keep open while shipping UI.

---

Reply: **“Begin Chapter 14”** to continue.
